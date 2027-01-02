import { useMemo, useState, type ReactNode } from 'react';
import { AlertTriangle, Brain, Camera, Check, CheckCircle2, Droplets, Dumbbell, Footprints, Lightbulb, Moon, Scale, UtensilsCrossed } from 'lucide-react';
import { useApp, withBonus } from '../store';
import { Alert, Card, fmt } from '../components/ui';
import { WeightTrendChart } from '../components/charts';
import { BodyLogModal, RecoveryModal, StepsInput } from '../components/QuickLogs';
import { JourneyBar } from '../components/visual';
import { weightTrend } from '@shared/analytics/trend';
import { dailyCoach } from '@shared/assistant/assistant';
import { addDays, DAY_NAMES, daysBetween, formatDateLong, uid } from '@shared/utils';
import { stepsTarget } from '@shared/cardio/cardio';
import { noTrainingActive } from '@shared/engine';
import { getExercise } from '@shared/training/exercises';
import { ExerciseAnimation } from '../components/ExerciseAnimation';
import { RankTile } from '../components/Ranked';
import { realPace } from '@shared/body/realPace';
import { etaWithBreaks, nearGoal } from '@shared/nutrition/phases';
import { DayKindBadge } from '../components/PhasesPanel';
import { ChallengesCard } from '../components/Challenges';
import { NoTrainingBanner } from '../components/NoTraining';
import { PastDayButton } from '../components/PastDay';
import { navigate } from '../App';
import { ComebackBanner, GoalTile } from '../components/GoalPlan';
import { api } from '../api';
import { FoodPhotoModal, plannedMeal } from '../components/FoodPhoto';
import { MEAL_LABEL, mealSlots } from '@shared/nutrition/targets';
import type { MealSlot } from '@shared/types';

/** Comida más probable según la hora. */
function slotForNow(mealsPerDay: number): MealSlot {
  const h = new Date().getHours();
  const guess: MealSlot = h < 11 ? 'desayuno' : h < 13 ? 'colacion1' : h < 17 ? 'comida' : h < 19 ? 'colacion2' : 'cena';
  const slots = mealSlots(mealsPerDay);
  return slots.includes(guess) ? guess : guess === 'colacion1' ? (slots.includes('desayuno') ? 'desayuno' : 'comida') : slots.includes('comida') ? 'comida' : slots[0];
}

/** Disco de pesa: anillo de progreso con el centro hueco (el elemento visual de la lista de hoy). */
export function Plate({ pct, color, icon: Icon, done, big }: { pct: number; color: string; icon: typeof Scale; done?: boolean; big?: boolean }) {
  const size = 64;
  const r = 27;
  const c = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(1, pct));
  return (
    <span className={`wplate ${big ? 'big' : ''} ${done ? 'done' : ''}`} style={{ ['--pc' as string]: color }} aria-hidden>
      <svg width={size} height={size} viewBox="0 0 64 64">
        <circle cx="32" cy="32" r="31" className="wplate-face" />
        <circle cx="32" cy="32" r={r} className="wplate-track" />
        <circle cx="32" cy="32" r={r} className="wplate-fill" strokeDasharray={c} strokeDashoffset={c * (1 - p)} transform="rotate(-90 32 32)" />
        <circle cx="32" cy="32" r="16" className="wplate-hub" />
      </svg>
      <span className="wplate-icon">{done ? <CheckCircle2 size={20} /> : <Icon size={20} />}</span>
    </span>
  );
}

/** Casilla del bento: disco de avance, título, detalle y acciones. */
function Tile({ className = '', plate, title, detail, children, testId, color }: { className?: string; plate?: ReactNode; title: ReactNode; detail?: ReactNode; children?: ReactNode; testId?: string; color?: string }) {
  return (
    <section className={`tile ${className}`} data-testid={testId} style={color ? { ['--tc' as string]: color } : undefined}>
      <div className="tile-top">
        {plate}
        <div className="tile-text">
          <h3 className="tile-title">{title}</h3>
          {detail && <div className="tile-detail">{detail}</div>}
        </div>
      </div>
      {children && <div className="tile-actions">{children}</div>}
    </section>
  );
}

export function Dashboard() {
  const { data, state: st, profile, today, reload, toast, settings, mealPlan } = useApp();
  const [modal, setModal] = useState<'peso' | 'recuperacion' | null>(null);
  const [photo, setPhoto] = useState(false);
  const [showSteps, setShowSteps] = useState(false);
  const intake = st.intake.get(today);
  const t = st.todayTargets;
  const water = data.waterLogs.filter((w) => w.date === today).reduce((a, w) => a + w.ml, 0);
  const trend = useMemo(() => weightTrend(data.bodyLogs).filter((x) => x.date >= addDays(today, -90)), [data.bodyLogs, today]);
  const coach = useMemo(() => dailyCoach(data, st), [data, st]);
  const dow = new Date(today + 'T12:00:00').getDay();
  const todayDay = data.routine?.days.find((d) => d.weekday === dow);
  const nextDay = data.routine ? [1, 2, 3, 4, 5, 6, 7].map((i) => data.routine!.days.find((x) => x.weekday === (dow + i) % 7)).find(Boolean) : null;
  const doneToday = data.sessions.some((s) => s.date === today && s.completed);
  const steps = withBonus(stepsTarget(data.stepsLogs, today), settings.steps_bonus);
  const stepsToday = data.stepsLogs.find((s) => s.date === today)?.steps ?? 0;
  const comp = st.composition;
  const weightDelta = st.currentWeight - st.initialWeight;
  const weighedToday = data.bodyLogs.some((l) => l.date === today && l.weight);
  const urgent = st.flags.filter((f) => f.level === 'urgente');
  const proj = st.projections[profile.scenario];
  const real = realPace(data.bodyLogs, today, st.trendWeight ?? st.currentWeight, comp.goalWeight);
  const brk = data.phases?.dietBreak;
  const realEtaDate = real.etaDate ? etaWithBreaks(brk, today, real.etaDate).eta : null;
  const planEtaDate = proj.reached && proj.weeksToGoal != null ? etaWithBreaks(brk, today, addDays(today, proj.weeksToGoal * 7)).eta : null;
  const monthYear = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString('es-MX', { month: 'long', year: 'numeric' });

  // Siguiente comida: la primera del día que aún no registras (o la de la hora).
  const slots = mealSlots(profile.mealsPerDay);
  const loggedSlots = new Set(data.foodLogs.filter((l) => l.date === today).map((l) => l.meal));
  const nextSlot = slots.find((s) => !loggedSlots.has(s)) ?? null;
  const planned = nextSlot ? plannedMeal(mealPlan, nextSlot, today) : null;
  const kcalPct = t.kcal ? (intake?.kcal ?? 0) / t.kcal : 0;

  const addWater = async (ml: number) => {
    const now = new Date();
    await api.upsert('water_logs', { id: uid('w_'), date: today, time: `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`, ml, context: 'general' });
    await reload();
    toast(`+${ml} ml registrados.`);
  };
  const logPlanned = async () => {
    if (!planned || !nextSlot) return;
    await api.bulkUpsert('food_logs', planned.items.map((it) => ({ id: uid('f_'), date: today, meal: nextSlot, food_id: it.foodId, name: it.name, grams: it.grams, ...it.macros, created_at: new Date().toISOString() })));
    await reload();
    toast(`${MEAL_LABEL[nextSlot]} registrado: ${planned.title}.`);
  };

  const firstEx = todayDay?.exercises[0] ? getExercise(todayDay.exercises[0].exerciseId) : undefined;
  const headline = doneToday ? 'Entreno listo' : todayDay ? `Hoy toca ${todayDay.name.toLowerCase()}` : data.noTraining && noTrainingActive(data.noTraining, today) ? 'Hoy: solo comer bien y moverte' : 'Hoy descansas de pesas';

  return (
    <div className="page today">
      {urgent.map((f) => (
        <div className="mb16" key={f.id}>
          <Alert kind="danger">
            <b>{f.title}.</b> {f.detail}
          </Alert>
        </div>
      ))}
      {!data.phases?.maintenance && nearGoal(comp.bf.value, profile.targetBodyFat, st.trendWeight ?? st.currentWeight, comp.goalWeight) && (
        <div className="mb16">
          <Alert kind="ok">
            <b>Estás muy cerca de tu meta.</b> Prepara tu fase de mantenimiento para no recuperar grasa: Comida → Fases y eventos.
          </Alert>
        </div>
      )}
      <div className="mb16">
        <NoTrainingBanner />
      </div>
      <ComebackBanner />

      <div className="bento">
        {/* Casilla principal: escenario con el primer ejercicio del día en 3D */}
        <section className="tile tile-hero" data-testid="today-training">
          <div className="stage">
            <div className="stage-date cap-first">{formatDateLong(today)}</div>
            {todayDay && firstEx && !doneToday ? (
              <ExerciseAnimation exerciseId={firstEx.id} size={300} />
            ) : (
              <Plate pct={doneToday ? 1 : 0} color="var(--p-red)" icon={todayDay ? Dumbbell : Moon} done={doneToday} big />
            )}
          </div>
          <div className="stage-copy">
            <h1 className="today-h1">{headline}</h1>
            <p className="hero-detail">
              {todayDay
                ? doneToday
                  ? nextDay
                    ? `Próximo: ${nextDay.name}, ${DAY_NAMES[nextDay.weekday].toLowerCase()}`
                    : 'Buen trabajo'
                  : `${todayDay.exercises.length} ejercicios · unos ${todayDay.estMinutes} min`
                : `Camina o haz cardio suave${nextDay ? `. Próximo: ${nextDay.name}, ${DAY_NAMES[nextDay.weekday].toLowerCase()}` : ''}`}
            </p>
            {todayDay && !doneToday && (
              <div className="ex-thumbs" aria-label="Ejercicios de hoy">
                {todayDay.exercises.slice(0, 6).map((e) => (
                  <span key={e.exerciseId} className="ex-thumb" title={getExercise(e.exerciseId)?.name}>
                    <ExerciseAnimation exerciseId={e.exerciseId} size={64} still />
                  </span>
                ))}
              </div>
            )}
          </div>
        </section>

        <Tile
          className="tile-food"
          testId="today-food"
          plate={<Plate pct={kcalPct} color="var(--p-yellow)" icon={UtensilsCrossed} done={!nextSlot} />}
          title={
            <>
              <span data-testid="dash-kcal">{fmt(intake?.kcal ?? 0)}</span> <span className="of">de <span data-testid="dash-kcal-target">{fmt(t.kcal)}</span> kcal</span>
            </>
          }
          detail={
            <>
              Proteína: {fmt(intake?.protein ?? 0)} de {t.protein} g <DayKindBadge kind={st.dayPlan.kind} label={st.dayPlan.label} />
            </>
          }
        >
          <ul className="meal-steps" aria-label="Comidas de hoy">
            {slots.map((m) => {
              const kc = data.foodLogs.filter((l) => l.date === today && l.meal === m).reduce((acc, l) => acc + l.kcal, 0);
              const done = loggedSlots.has(m);
              return (
                <li key={m} className={done ? 'done' : m === nextSlot ? 'next' : ''}>
                  <span className="ms-dot">{done ? <Check size={14} /> : null}</span>
                  <span className="grow">{MEAL_LABEL[m]}</span>
                  <span className="ms-kcal">{done ? `${fmt(kc)} kcal` : m === nextSlot ? 'Sigue' : ''}</span>
                </li>
              );
            })}
          </ul>
          {nextSlot && planned && (
            <div className="next-meal">
              <div className="next-meal-label">Sigue {MEAL_LABEL[nextSlot].toLowerCase()}</div>
              <div className="next-meal-title">{planned.title}</div>
            </div>
          )}
          <div className="row nowrap" style={{ gap: 8 }}>
            {planned && (
              <button className="btn primary" onClick={logPlanned} data-testid="today-log-meal">
                <Check /> Ya me lo comí
              </button>
            )}
            <button className="btn" onClick={() => navigate('nutricion')} data-testid="dash-go-nutrition">
              {planned ? 'Comí otra cosa' : 'Registrar comida'}
            </button>
            <button className="btn icon" onClick={() => setPhoto(true)} title="Foto de tu comida" aria-label="Foto de tu comida" data-testid="dash-photo">
              <Camera />
            </button>
          </div>
        </Tile>

        <GoalTile />

        <Tile
          className="tile-sm"
          testId="today-water"
          plate={<Plate pct={st.hydration.totalMl ? water / st.hydration.totalMl : 0} color="var(--p-blue)" icon={Droplets} done={water >= st.hydration.totalMl} />}
          title={
            <>
              {fmt(water / 1000, 1)} <span className="of">de {fmt(st.hydration.totalMl / 1000, 1)} L</span>
            </>
          }
          detail={water >= st.hydration.totalMl ? 'Meta de agua cumplida.' : `Agua: te faltan unos ${Math.ceil((st.hydration.totalMl - water) / 250)} vasos.`}
        >
          <button className="btn" onClick={() => addWater(250)} data-testid="dash-water">
            <Droplets /> +1 vaso
          </button>
        </Tile>

        <Tile
          className="tile-sm"
          testId="today-steps"
          plate={<Plate pct={steps.target ? stepsToday / steps.target : 0} color="var(--p-green)" icon={Footprints} done={stepsToday >= steps.target} />}
          title={
            <>
              {fmt(stepsToday)} <span className="of">de {fmt(steps.target)}</span>
            </>
          }
          detail={showSteps ? <StepsInput /> : 'Pasos de hoy.'}
        >
          {!showSteps && (
            <button className="btn" onClick={() => setShowSteps(true)} data-testid="today-steps-open">
              Anotar pasos
            </button>
          )}
        </Tile>

        <Tile
          className="tile-sm"
          testId="today-weight"
          plate={<Plate pct={weighedToday ? 1 : 0} color="var(--p-ink)" icon={Scale} done={weighedToday} />}
          title={
            <span data-testid="dash-weight">
              {fmt(st.currentWeight, 1)} <span className="of">kg</span>
            </span>
          }
          detail={
            <>
              <span className={weightDelta <= 0 ? 'delta-down' : 'delta-up'}>
                {weightDelta > 0 ? '+' : ''}
                {fmt(weightDelta, 1)} kg
              </span>{' '}
              desde que empezaste
            </>
          }
        >
          <button className={`btn ${weighedToday ? '' : 'primary'}`} onClick={() => setModal('peso')} data-testid="dash-log-weight">
            <Scale /> {weighedToday ? 'Corregir' : 'Pésate hoy'}
          </button>
        </Tile>

        <RankTile />

        <section className="tile tile-goal" data-testid="dash-bf">
          <div className="tile-label">{comp.bf.isMeasured ? 'Grasa corporal (medida)' : 'Grasa corporal (estimado)'}</div>
          <div className="goal-row">
            <div className="stat-value">
              {fmt(comp.bf.value, 1)}
              <span className="unit">%</span>
            </div>
            <div className="goal-to">
              meta <b>{profile.targetBodyFat} %</b>
            </div>
          </div>
          <JourneyBar start={st.initialComposition.bf.value} current={comp.bf.value} goal={profile.targetBodyFat} />
        </section>

        <section className="tile tile-eta">
          <div className="tile-label">Llegas a tu meta</div>
          <div className="stat-value small-value cap-first">{realEtaDate ? monthYear(realEtaDate) : planEtaDate ? monthYear(planEtaDate) : 'Ya llegaste'}</div>
          <div className="tile-detail">
            {real.status === 'ok' ? (
              <span data-testid="dash-real-eta">A tu ritmo real: ~{Math.round(daysBetween(today, realEtaDate!) / 7)} sem</span>
            ) : real.status === 'sin_perdida' ? (
              'A tu ritmo real aún no bajas'
            ) : planEtaDate ? (
              `Si sigues el plan: ~${Math.round(daysBetween(today, planEtaDate) / 7)} sem`
            ) : (
              'Mantén lo logrado'
            )}
          </div>
        </section>

        <div className="tile-wrap tile-coach">
          <CoachCard coach={coach} pending={data.adjustments.filter((a) => a.status === 'pendiente').length} />
        </div>
        <div className="tile-wrap tile-challenges">
          <ChallengesCard />
        </div>

        <section className="tile tile-chart">
          <div className="row between">
            <h3 className="tile-title">Tu peso</h3>
            <span className="tile-detail">Últimos 90 días</span>
          </div>
          <WeightTrendChart data={trend} goal={comp.goalWeight} />
        </section>
      </div>

      <div className="today-more">
        <PastDayButton />
        <button className="btn sm ghost" onClick={() => setModal('recuperacion')}>
          <Moon size={15} /> Cómo dormiste
        </button>
      </div>

      <div className="fab-bar">
        {todayDay && !doneToday ? (
          <button className="btn fab" onClick={() => navigate('entrenamiento')} data-testid="today-start">
            Iniciar entreno
          </button>
        ) : !weighedToday ? (
          <button className="btn fab" onClick={() => setModal('peso')}>
            Registra tu peso
          </button>
        ) : (
          <button className="btn fab" onClick={() => navigate('nutricion')}>
            Registra comida
          </button>
        )}
        <button className="btn fab-round" onClick={() => setPhoto(true)} aria-label="Foto de tu comida" title="Foto de tu comida">
          <Camera />
        </button>
      </div>

      {modal === 'peso' && <BodyLogModal onClose={() => setModal(null)} />}
      {modal === 'recuperacion' && <RecoveryModal onClose={() => setModal(null)} />}
      {photo && <FoodPhotoModal date={today} slot={nextSlot ?? slotForNow(profile.mealsPerDay)} onClose={() => setPhoto(false)} />}
    </div>
  );
}

/** Lo esencial del coach en una sola tarjeta: primero lo urgente, luego qué mejorar y un logro. */
function CoachCard({ coach, pending }: { coach: ReturnType<typeof dailyCoach>; pending: number }) {
  const items = [
    ...coach.attention.filter((c) => c.kind !== 'estimacion').slice(0, 1).map((c) => ({ ...c, tone: 'var(--m-red)', Icon: AlertTriangle })),
    ...coach.improve.slice(0, 2).map((c) => ({ ...c, tone: 'var(--m-amber)', Icon: Lightbulb })),
    ...coach.good.slice(0, 1).map((c) => ({ ...c, tone: 'var(--m-green)', Icon: CheckCircle2 })),
  ];
  return (
    <Card title="Tu coach" icon={<Brain />} actions={<button className="btn sm" onClick={() => navigate('ia')}>{pending ? `Revisar ajustes (${pending})` : 'Más'}</button>}>
      <div className="col" style={{ gap: 10 }} data-testid="dash-coach">
        {items.length === 0 && <p className="small muted">Registra unos días para recibir recomendaciones.</p>}
        {items.map((c, i) => (
          <div key={i} className="row nowrap small" style={{ gap: 10, alignItems: 'flex-start' }}>
            <c.Icon size={16} color={c.tone} style={{ flex: 'none', marginTop: 2 }} />
            <span>{c.text}</span>
          </div>
        ))}
      </div>
    </Card>
  );
}
