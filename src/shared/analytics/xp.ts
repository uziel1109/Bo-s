// Experiencia (XP), rangos y racha: convierte seguir el plan en un juego.
// Todo se calcula a partir de lo que ya registras (no se guarda aparte), así nunca se desincroniza
// y registrar un día anterior también suma.
import type { AppData } from '../engine';
import { addDays } from '../utils';

export const XP_RULES = {
  weight: { xp: 10, label: 'Pesarte' },
  meal: { xp: 5, label: 'Registrar una comida' },
  fullDay: { xp: 15, label: 'Registrar todas tus comidas del día' },
  workout: { xp: 50, label: 'Terminar un entreno' },
  cardio: { xp: 20, label: 'Hacer cardio' },
  water: { xp: 10, label: 'Cumplir tu meta de agua' },
  steps: { xp: 10, label: 'Llegar a tus pasos' },
  week: { xp: 50, label: 'Cada 7 días seguidos de racha' },
} as const;
export type XpKind = keyof typeof XP_RULES;

/** Puntos que se pierden por cada día sin ningún registro (después de tu primer registro). */
export const MISSED_DAY_PL = 25;

export type Tier = 'hule' | 'bronce' | 'plata' | 'oro' | 'platino' | 'diamante' | 'maestro' | 'leyenda';

/** Ligas: las seis primeras tienen 4 divisiones (IV → I); Maestro y Leyenda, una sola. */
export const LEAGUES: { tier: Tier; name: string; divisionSize: number; divisions: number }[] = [
  { tier: 'hule', name: 'Hule', divisionSize: 150, divisions: 4 },
  { tier: 'bronce', name: 'Bronce', divisionSize: 200, divisions: 4 },
  { tier: 'plata', name: 'Plata', divisionSize: 300, divisions: 4 },
  { tier: 'oro', name: 'Oro', divisionSize: 400, divisions: 4 },
  { tier: 'platino', name: 'Platino', divisionSize: 500, divisions: 4 },
  { tier: 'diamante', name: 'Diamante', divisionSize: 600, divisions: 4 },
  { tier: 'maestro', name: 'Maestro', divisionSize: 3000, divisions: 1 },
  { tier: 'leyenda', name: 'Leyenda', divisionSize: Infinity, divisions: 1 },
];
const ROMAN = ['IV', 'III', 'II', 'I'];

export interface Rank {
  tier: Tier;
  league: string;
  /** 'IV' … 'I', o '' en Maestro y Leyenda. */
  division: string;
  name: string;
  /** PL donde empieza esta división. */
  min: number;
  /** PL donde empieza la siguiente (Infinity en Leyenda). */
  max: number;
}

/** Todas las divisiones en orden, de Hule IV a Leyenda. */
export const RANKS: Rank[] = (() => {
  const out: Rank[] = [];
  let min = 0;
  for (const l of LEAGUES) {
    for (let d = 0; d < l.divisions; d++) {
      const division = l.divisions > 1 ? ROMAN[d] : '';
      out.push({ tier: l.tier, league: l.name, division, name: division ? `${l.name} ${division}` : l.name, min, max: min + l.divisionSize });
      min += l.divisionSize;
    }
  }
  return out;
})();

export interface DayXp {
  date: string;
  xp: number;
  /** Día sin registros: PL perdidos (negativo). */
  missed?: boolean;
  items: { kind: XpKind; xp: number; count: number }[];
}

export interface XpSummary {
  total: number;
  today: number;
  week: number;
  days: DayXp[];
  /** Puntos de liga: lo ganado menos los días perdidos (nunca menos de 0). */
  pl: number;
  rank: Rank;
  next: Rank | null;
  /** Cambio de PL de hoy (y de ayer si hoy aún no registras). */
  missedDays: number;
  /** 0–1 del rango actual al siguiente. */
  progress: number;
  toNext: number;
  /** Días seguidos con al menos un registro, contando hoy si ya registraste algo (si no, hasta ayer). */
  streak: number;
  bestStreak: number;
}

export function rankFor(total: number): { rank: Rank; next: Rank | null; progress: number; toNext: number } {
  const i = Math.max(0, RANKS.findIndex((r) => total >= r.min && total < r.max));
  const rank = RANKS[i];
  const next = RANKS[i + 1] ?? null;
  const progress = Number.isFinite(rank.max) ? (total - rank.min) / (rank.max - rank.min) : 1;
  return { rank, next, progress, toNext: Number.isFinite(rank.max) ? rank.max - total : 0 };
}

export function computeXp(data: AppData, today: string, opts: { waterGoalMl: number; stepsGoal: number }): XpSummary {
  const meals = Math.max(1, data.profile.mealsPerDay ?? 4);
  const byDay = new Map<string, Map<XpKind, number>>();
  const add = (date: string, kind: XpKind, n = 1) => {
    if (date > today) return;
    const m = byDay.get(date) ?? new Map<XpKind, number>();
    m.set(kind, (m.get(kind) ?? 0) + n);
    byDay.set(date, m);
  };

  for (const l of data.bodyLogs) if (l.weight) add(l.date, 'weight');
  const slots = new Map<string, Set<string>>();
  for (const f of data.foodLogs) {
    const s = slots.get(f.date) ?? new Set<string>();
    s.add(f.meal);
    slots.set(f.date, s);
  }
  for (const [d, s] of slots) {
    add(d, 'meal', Math.min(s.size, meals));
    if (s.size >= meals) add(d, 'fullDay');
  }
  for (const s of data.sessions) if (s.completed) add(s.date, 'workout');
  for (const c of data.cardioLogs) add(c.date, 'cardio');
  const water = new Map<string, number>();
  for (const w of data.waterLogs) water.set(w.date, (water.get(w.date) ?? 0) + w.ml);
  for (const [d, ml] of water) if (ml >= opts.waterGoalMl) add(d, 'water');
  for (const s of data.stepsLogs) if (s.steps >= opts.stepsGoal) add(s.date, 'steps');

  // Racha: días consecutivos con algo registrado.
  const active = [...byDay.keys()].sort();
  let best = 0;
  let run = 0;
  let prev: string | null = null;
  for (const d of active) {
    run = prev && addDays(prev, 1) === d ? run + 1 : 1;
    if (run % 7 === 0) add(d, 'week');
    best = Math.max(best, run);
    prev = d;
  }
  let streak = 0;
  let cur = byDay.has(today) ? today : addDays(today, -1);
  while (byDay.has(cur)) {
    streak++;
    cur = addDays(cur, -1);
  }

  const gained: DayXp[] = [...byDay.entries()].map(([date, m]) => {
    const items = [...m.entries()].map(([kind, count]) => ({ kind, count, xp: XP_RULES[kind].xp * count }));
    return { date, items, xp: items.reduce((a, i) => a + i.xp, 0) };
  });
  // Días sin nada entre tu primer registro y ayer: restan PL (hoy todavía puedes registrar).
  const missed: DayXp[] = [];
  if (active.length) {
    for (let d = active[0]; d < today; d = addDays(d, 1)) if (!byDay.has(d)) missed.push({ date: d, xp: -MISSED_DAY_PL, items: [], missed: true });
  }
  const days = [...gained, ...missed].sort((a, b) => (a.date < b.date ? -1 : 1));
  let pl = 0;
  for (const d of days) pl = Math.max(0, pl + d.xp);
  const total = gained.reduce((a, d) => a + d.xp, 0);
  const weekFrom = addDays(today, -6);
  days.reverse();
  return {
    total,
    pl,
    today: days.find((d) => d.date === today)?.xp ?? 0,
    week: days.filter((d) => d.date >= weekFrom).reduce((a, d) => a + d.xp, 0),
    days,
    ...rankFor(pl),
    missedDays: missed.length,
    streak,
    bestStreak: best,
  };
}
