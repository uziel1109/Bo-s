import { useMemo, useState, type ReactNode } from 'react';
import { AlertTriangle, Brain, Camera, Check, CheckCircle2, Droplets, Dumbbell, Footprints, Lightbulb, Moon, Scale, UtensilsCrossed } from 'lucide-react';
import { useApp, withBonus } from '../store';
import { Alert, Card, Claims, fmt } from '../components/ui';
import { WeightTrendChart } from '../components/charts';
import { BodyLogModal, RecoveryModal, StepsInput } from '../components/QuickLogs';
import { JourneyBar } from '../components/visual';
import { weightTrend } from '@shared/analytics/trend';
import { dailyCoach } from '@shared/assistant/assistant';
import { addDays, DAY_NAMES, daysBetween, formatDateLong, uid } from '@shared/utils';
import { stepsTarget } from '@shared/cardio/cardio';
import { noTrainingActive } from '@shared/engine';
import { realPace } from '@shared/body/realPace';
import { etaWithBreaks, nearGoal } from '@shared/nutrition/phases';
import { DayKindBadge } from '../components/PhasesPanel';
import { ChallengesCard } from '../components/Challenges';
import { NoTrainingBanner } from '../components/NoTraining';
import { PastDayButton } from '../components/PastDay';
import { navigate } from '../App';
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
export function Plate({ pct, color, icon: Icon, done }: { pct: number; color: string; icon: typeof Scale; done?: boolean }) {
  const size = 64;
  const r = 27;
  const c = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(1, pct));
  return (
    <span className={`wplate ${done ? 'done' : ''}`} style={{ ['--pc' as string]: color }} aria-hidden>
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

function TodayRow({ plate, title, detail, children, testId }: { plate: ReactNode; title: ReactNode; detail?: ReactNode; children?: ReactNode; testId?: string }) {
  return (
    <div className="today-row" data-testid={testId}>
      {plate}
      <div className="today-text">
        <div className="today-title">{title}</div>
        {detail && <div className="today-detail">{detail}</div>}
      </div>
      {children && <div className="today-actions">{children}</div>}
    </div>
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

      <header className="today-head">
        <div className="today-date cap-first">{formatDateLong(today)}</div>
        <h1 className="today-h1">{headline}</h1>
        <div className="today-goals">
          Tu meta de hoy: {fmt(t.kcal)} kcal y {t.protein} g de proteína <DayKindBadge kind={st.dayPlan.kind} label={st.dayPlan.label} />
        </div>
      </header>

      <section className="today-list" aria-label="Lo de hoy">
        <TodayRow
          testId="today-food"
          plate={<Plate pct={kcalPct} color="var(--p-yellow)" icon={UtensilsCrossed} done={!nextSlot} />}
          title={
            <>
              Comida: <span data-testid="dash-kcal">{fmt(intake?.kcal ?? 0)}</span> de <span data-testid="dash-kcal-target">{fmt(t.kcal)}</span> kcal
            </>
          }
          detail={
            nextSlot ? (
              planned ? (
                <>
                  Sigue {MEAL_LABEL[nextSlot].toLowerCase()}: <b>{planned.title}</b>
                </>
              ) : (
                <>Sigue {MEAL_LABEL[nextSlot].toLowerCase()}. Proteína: {fmt(intake?.protein ?? 0)} de {t.protein} g</>
              )
            ) : (
              <>Ya registraste todas tus comidas. Proteína: {fmt(intake?.protein ?? 0)} de {t.protein} g</>
            )
          }
        >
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
        </TodayRow>

        <TodayRow
          testId="today-training"
          plate={<Plate pct={doneToday ? 1 : 0} color="var(--p-red)" icon={todayDay ? Dumbbell : Moon} done={doneToday} />}
          title={todayDay ? (doneToday ? `${todayDay.name}: completado` : todayDay.name) : 'Descanso de pesas'}
          detail={todayDay ? (doneToday ? (nextDay ? `Próximo: ${nextDay.name}, ${DAY_NAMES[nextDay.weekday].toLowerCase()}` : 'Buen trabajo.') : `${todayDay.exercises.length} ejercicios, unos ${todayDay.estMinutes} min`) : nextDay ? `Camina o haz cardio suave. Próximo: ${nextDay.name}, ${DAY_NAMES[nextDay.weekday].toLowerCase()}` : 'Camina o haz cardio suave.'}
        >
          {todayDay && !doneToday && (
            <button className="btn primary" onClick={() => navigate('entrenamiento')} data-testid="today-start">
              <Dumbbell /> Empezar
            </button>
          )}
          {(!todayDay || doneToday) && (
            <button className="btn" onClick={() => navigate('entrenamiento')}>
              Ver entreno
            </button>
          )}
        </TodayRow>

        <TodayRow
          testId="today-water"
          plate={<Plate pct={st.hydration.totalMl ? water / st.hydration.totalMl : 0} color="var(--p-blue)" icon={Droplets} done={water >= st.hydration.totalMl} />}
          title={`Agua: ${fmt(water)} de ${fmt(st.hydration.totalMl)} ml`}
          detail={water >= st.hydration.totalMl ? 'Meta cumplida.' : `Te faltan unos ${Math.ceil((st.hydration.totalMl - water) / 250)} vasos.`}
        >
          <button className="btn" onClick={() => addWater(250)} data-testid="dash-water">
            <Droplets /> +1 vaso
          </button>
        </TodayRow>

        <TodayRow
          testId="today-steps"
          plate={<Plate pct={steps.target ? stepsToday / steps.target : 0} color="var(--p-green)" icon={Footprints} done={stepsToday >= steps.target} />}
          title={`Pasos: ${fmt(stepsToday)} de ${fmt(steps.target)}`}
          detail={showSteps ? <StepsInput /> : 'Anótalos al final del día (los ves en tu reloj o teléfono).'}
        >
          {!showSteps && (
            <button className="btn" onClick={() => setShowSteps(true)} data-testid="today-steps-open">
              Anotar pasos
            </button>
          )}
        </TodayRow>

        <TodayRow
          testId="today-weight"
          plate={<Plate pct={weighedToday ? 1 : 0} color="var(--p-ink)" icon={Scale} done={weighedToday} />}
          title={weighedToday ? `Peso de hoy: ${fmt(st.currentWeight, 1)} kg` : 'Pésate en ayunas'}
          detail={weighedToday ? 'Listo. La app usa tu tendencia, no el número de un solo día.' : 'Al despertar, después de ir al baño. Tarda un minuto.'}
        >
          <button className={`btn ${weighedToday ? '' : 'primary'}`} onClick={() => setModal('peso')} data-testid="dash-log-weight">
            <Scale /> {weighedToday ? 'Corregir' : 'Registrar peso'}
          </button>
        </TodayRow>
      </section>

      <div className="today-more">
        <PastDayButton />
        <button className="btn sm ghost" onClick={() => setModal('recuperacion')}>
          <Moon size={15} /> Cómo dormiste
        </button>
      </div>

      <h2 className="today-h2">Cómo vas</h2>
      <section className="progress-strip">
        <div className="stat" data-testid="dash-weight">
          <div className="stat-label">Peso</div>
          <div className="stat-value">
            {fmt(st.currentWeight, 1)}
            <span className="unit">kg</span>
          </div>
          <div className="stat-foot">
            <span className={weightDelta <= 0 ? 'delta-down' : 'delta-up'}>
              {weightDelta > 0 ? '+' : ''}
              {fmt(weightDelta, 1)} kg
            </span>{' '}
            desde que empezaste
          </div>
        </div>
        <div className="stat" data-testid="dash-bf">
          <div className="stat-label">{comp.bf.isMeasured ? 'Grasa corporal (medida)' : 'Grasa corporal (estimado)'}</div>
          <div className="stat-value">
            {fmt(comp.bf.value, 1)}
            <span className="unit">%</span>
          </div>
          <div className="stat-foot">Meta: {profile.targetBodyFat} %</div>
        </div>
        <div className="stat">
          <div className="stat-label">Llegas a tu meta</div>
          <div className="stat-value small-value cap-first">{realEtaDate ? monthYear(realEtaDate) : planEtaDate ? monthYear(planEtaDate) : 'Ya llegaste'}</div>
          <div className="stat-foot">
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
        </div>
      </section>
      <div className="mb16">
        <JourneyBar start={st.initialComposition.bf.value} current={comp.bf.value} goal={profile.targetBodyFat} />
      </div>

      <div className="grid g2 mb16">
        <CoachCard coach={coach} pending={data.adjustments.filter((a) => a.status === 'pendiente').length} />
        <ChallengesCard />
      </div>

      <Card title="Tu peso" hint="Últimos 90 días" className="mb16">
        <WeightTrendChart data={trend} goal={comp.goalWeight} />
      </Card>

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
