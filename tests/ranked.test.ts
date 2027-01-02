import { describe, expect, it } from 'vitest';
import { computeXp, MISSED_DAY_PL, RANKS, rankFor, XP_RULES } from '../src/shared/analytics/xp';
import type { AppData } from '../src/shared/engine';
import { defaultProfile } from '../src/shared/profileDefaults';
import { addDays } from '../src/shared/utils';
import type { BodyLog, FoodLog } from '../src/shared/types';

const TODAY = '2026-12-29';
const profile = { ...defaultProfile(), mealsPerDay: 2 };
const opts = { waterGoalMl: 2500, stepsGoal: 7000 };
const empty = (): AppData => ({ profile, bodyLogs: [], foodLogs: [], waterLogs: [], cardioLogs: [], stepsLogs: [], recoveryLogs: [], sessions: [], routine: null, plan: null, adjustments: [] });
const food = (d: string, meal: FoodLog['meal']): FoodLog => ({ id: d + meal, date: d, meal, name: 'x', grams: 1, kcal: 1, protein: 1, carbs: 1, fat: 1, fiber: 0 });
const weigh = (d: string): BodyLog => ({ id: d, date: d, weight: 90 });

describe('Ranked: ligas y divisiones', () => {
  it('va de Hule IV a Leyenda en orden y sin huecos', () => {
    expect(RANKS[0].name).toBe('Hule IV');
    expect(RANKS[3].name).toBe('Hule I');
    expect(RANKS[4].name).toBe('Bronce IV');
    expect(RANKS.at(-2)!.name).toBe('Maestro');
    expect(RANKS.at(-1)!.name).toBe('Leyenda');
    for (let i = 1; i < RANKS.length; i++) expect(RANKS[i].min).toBe(RANKS[i - 1].max);
  });
  it('ubica los puntos en su división con el avance hacia la siguiente', () => {
    expect(rankFor(0).rank.name).toBe('Hule IV');
    const r = rankFor(225);
    expect(r.rank.name).toBe('Hule III');
    expect(r.progress).toBeCloseTo(0.5);
    expect(r.toNext).toBe(75);
    expect(rankFor(1e7).rank.name).toBe('Leyenda');
  });
});

describe('Ranked: puntos de liga', () => {
  it('suma por pesarte, cada comida y el día completo', () => {
    const d = empty();
    d.bodyLogs.push(weigh(TODAY));
    d.foodLogs.push(food(TODAY, 'desayuno'), food(TODAY, 'comida'), food(TODAY, 'comida'));
    const x = computeXp(d, TODAY, opts);
    expect(x.today).toBe(XP_RULES.weight.xp + 2 * XP_RULES.meal.xp + XP_RULES.fullDay.xp);
    expect(x.streak).toBe(1);
  });
  it('un día sin registrar nada resta puntos y hoy aún no cuenta como perdido', () => {
    const d = empty();
    for (let i = 5; i >= 3; i--) d.bodyLogs.push(weigh(addDays(TODAY, -i)));
    // días -2 y -1 sin registros; hoy tampoco (aún puede registrar)
    const x = computeXp(d, TODAY, opts);
    expect(x.missedDays).toBe(2);
    expect(x.pl).toBe(Math.max(0, 3 * XP_RULES.weight.xp - 2 * MISSED_DAY_PL));
    expect(x.streak).toBe(0);
  });
  it('los puntos nunca bajan de 0 y la racha de 7 días da bono', () => {
    const d = empty();
    d.bodyLogs.push(weigh(addDays(TODAY, -40)));
    expect(computeXp(d, TODAY, opts).pl).toBe(0);
    const w = empty();
    for (let i = 6; i >= 0; i--) w.bodyLogs.push(weigh(addDays(TODAY, -i)));
    const x = computeXp(w, TODAY, opts);
    expect(x.streak).toBe(7);
    expect(x.pl).toBe(7 * XP_RULES.weight.xp + XP_RULES.week.xp);
  });
});
