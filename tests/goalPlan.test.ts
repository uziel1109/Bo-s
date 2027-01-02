import { describe, expect, it } from 'vitest';
import { comeback, currentStage, plannedWeeks, stageProgress, suggestedDays, type GoalPlan } from '../src/shared/analytics/goalPlan';

const empty = { bodyLogs: [], foodLogs: [], waterLogs: [], stepsLogs: [], cardioLogs: [], sessions: [] } as never;

describe('plan hacia la meta de físico', () => {
  it('calcula semanas al 0.75 % semanal', () => {
    expect(plannedWeeks(90, 90)).toBe(0);
    // 90 → 80 kg: ln(80/90)/ln(0.9925) ≈ 15.6 → 16 semanas
    expect(plannedWeeks(90, 80)).toBe(16);
  });

  it('divide el plan en etapas de 4 semanas con metas de peso y cintura', () => {
    const plan: GoalPlan = { start: '2027-01-04', startWeight: 90, startWaist: 100, targetBf: 12, goalWeight: 80 };
    const s1 = currentStage(plan, '2027-01-04');
    expect(s1).toMatchObject({ index: 1, total: 4, week: 1, fromWeight: 90, fromWaist: 100 });
    expect(s1.targetWeight).toBeCloseTo(87.3, 1);
    expect(s1.targetWaist).toBeCloseTo(97.3, 1);
    const s2 = currentStage(plan, '2027-02-10');
    expect(s2.index).toBe(2);
    expect(s2.week).toBe(2);
    expect(s2.fromWeight).toBe(s1.targetWeight);
    // Nunca pasa de la última etapa ni baja del peso meta.
    const late = currentStage(plan, '2028-01-01');
    expect(late.index).toBe(4);
    expect(late.targetWeight).toBe(80);
  });

  it('mide el avance de una etapa', () => {
    expect(stageProgress(90, 87, 90)).toBe(0);
    expect(stageProgress(90, 87, 88.5)).toBeCloseTo(0.5);
    expect(stageProgress(90, 87, 86)).toBe(1);
    expect(stageProgress(90, 87, null)).toBe(0);
  });

  it('propone día de regreso tras 2 días y reinicio tras 3 semanas', () => {
    expect(comeback(empty, '2027-01-10').mode).toBeNull();
    const w = (date: string) => ({ ...(empty as object), bodyLogs: [{ id: date, date, weight: 90 }] }) as never;
    expect(comeback(w('2027-01-09'), '2027-01-10').mode).toBeNull();
    expect(comeback(w('2027-01-07'), '2027-01-10')).toMatchObject({ missed: 2, mode: 'regreso' });
    expect(comeback(w('2026-10-15'), '2027-01-10').mode).toBe('reinicio');
  });

  it('sugiere días repartidos en la semana', () => {
    expect(suggestedDays(3)).toEqual([1, 3, 5]);
    expect(suggestedDays(9)).toHaveLength(6);
  });
});
