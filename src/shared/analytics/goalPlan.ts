// Plan hacia la meta de físico: etapas de 4 semanas, fecha estimada, reinicio y día de regreso.
import type { AppData } from '../engine';
import type { Muscle } from '../types';
import { addDays, daysBetween, round } from '../utils';

/** Plan guardado en ajustes (`goal_plan`). */
export interface GoalPlan {
  start: string; // fecha de inicio
  startWeight: number;
  startWaist: number | null;
  targetBf: number;
  goalWeight: number; // peso aproximado al % meta con la masa magra de ese día
}

/** Ritmo planeado: 0.75 % del peso por semana (dentro del rango de 0.5–1 % que conserva músculo). */
export const PLAN_PCT_PER_WEEK = 0.75;
export const STAGE_WEEKS = 4;
/** Días sin registrar nada a partir de los cuales conviene volver a medir todo. */
export const RESTART_DAYS = 21;
/** Prioridades para un físico de pecho y hombros marcados. */
export const PHYSIQUE_PRIORITY: Muscle[] = ['pecho', 'hombro_lateral'];

export const PHYSIQUE_GOALS = [
  { bf: 10, label: 'Muy marcado', detail: 'Abdomen completo visible' },
  { bf: 12, label: 'Marcado', detail: 'Abdomen de arriba y pecho definidos' },
  { bf: 15, label: 'Atlético', detail: 'Cintura plana, se insinúa el abdomen' },
] as const;

/** Semanas al ritmo planeado para ir de `from` a `to` kg. */
export function plannedWeeks(from: number, to: number, pct = PLAN_PCT_PER_WEEK): number {
  if (from <= to) return 0;
  return Math.ceil(Math.log(to / from) / Math.log(1 - pct / 100));
}

export interface Stage {
  index: number; // 1..total
  total: number;
  week: number; // 1..4 dentro de la etapa
  start: string;
  end: string;
  targetWeight: number;
  targetWaist: number | null;
  /** Peso esperado al inicio de la etapa (meta de la anterior). */
  fromWeight: number;
  fromWaist: number | null;
  planEta: string;
}

/** Etapa actual del plan. La cintura baja aprox. 1 cm por kg perdido (regla práctica, varía por persona). */
export function currentStage(plan: GoalPlan, today: string): Stage {
  const weeksTotal = Math.max(1, plannedWeeks(plan.startWeight, plan.goalWeight));
  const total = Math.max(1, Math.ceil(weeksTotal / STAGE_WEEKS));
  const elapsed = Math.max(0, daysBetween(plan.start, today));
  const index = Math.min(total, Math.floor(elapsed / (STAGE_WEEKS * 7)) + 1);
  const week = Math.min(STAGE_WEEKS, Math.floor((elapsed % (STAGE_WEEKS * 7)) / 7) + 1);
  const at = (k: number) => Math.max(plan.goalWeight, plan.startWeight * Math.pow(1 - PLAN_PCT_PER_WEEK / 100, k * STAGE_WEEKS));
  const waistAt = (w: number) => (plan.startWaist == null ? null : round(plan.startWaist - (plan.startWeight - w), 1));
  const target = at(index);
  const from = at(index - 1);
  const start = addDays(plan.start, (index - 1) * STAGE_WEEKS * 7);
  return {
    index,
    total,
    week,
    start,
    end: addDays(start, STAGE_WEEKS * 7 - 1),
    targetWeight: round(target, 1),
    targetWaist: waistAt(target),
    fromWeight: round(from, 1),
    fromWaist: waistAt(from),
    planEta: addDays(plan.start, weeksTotal * 7),
  };
}

/** Avance de 0 a 1 entre el inicio y la meta de la etapa. */
export function stageProgress(from: number, target: number, current: number | null | undefined): number {
  if (current == null || from === target) return current != null && current <= target ? 1 : 0;
  return Math.max(0, Math.min(1, (from - current) / (from - target)));
}

/** Fechas en las que registraste algo (peso, comida, agua, pasos, cardio o entreno terminado). */
function activeDates(data: Pick<AppData, 'bodyLogs' | 'foodLogs' | 'waterLogs' | 'stepsLogs' | 'cardioLogs' | 'sessions'>): Set<string> {
  const s = new Set<string>();
  for (const l of data.bodyLogs) s.add(l.date);
  for (const l of data.foodLogs) s.add(l.date);
  for (const l of data.waterLogs) s.add(l.date);
  for (const l of data.stepsLogs) s.add(l.date);
  for (const l of data.cardioLogs) s.add(l.date);
  for (const l of data.sessions) if (l.completed) s.add(l.date);
  return s;
}

export interface Comeback {
  /** Días seguidos sin registrar nada antes de hoy. */
  missed: number;
  lastActive: string | null;
  /** 'reinicio': conviene medir todo de nuevo; 'regreso': un día fácil para retomar; null: vas bien. */
  mode: 'reinicio' | 'regreso' | null;
}

export function comeback(data: Pick<AppData, 'bodyLogs' | 'foodLogs' | 'waterLogs' | 'stepsLogs' | 'cardioLogs' | 'sessions'>, today: string): Comeback {
  const dates = activeDates(data);
  const past = [...dates].filter((d) => d < today).sort();
  const lastActive = past[past.length - 1] ?? null;
  if (!lastActive) return { missed: 0, lastActive: null, mode: null };
  const missed = daysBetween(lastActive, today) - 1;
  if (dates.has(today)) return { missed, lastActive, mode: missed >= RESTART_DAYS ? 'reinicio' : null };
  return { missed, lastActive, mode: missed >= RESTART_DAYS ? 'reinicio' : missed >= 2 ? 'regreso' : null };
}

/** Días de la semana sugeridos para N días de entreno (0=Dom). */
export function suggestedDays(n: number): number[] {
  const MAP: Record<number, number[]> = { 2: [1, 4], 3: [1, 3, 5], 4: [1, 2, 4, 5], 5: [1, 2, 3, 5, 6], 6: [1, 2, 3, 4, 5, 6] };
  return MAP[Math.max(2, Math.min(6, n))];
}
