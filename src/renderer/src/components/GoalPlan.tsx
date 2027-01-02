// Plan hacia la meta de físico: reinicio con medidas de hoy, etapas de 4 semanas y día de regreso.
import { useMemo, useState } from 'react';
import { Flag, RotateCcw, Target } from 'lucide-react';
import { useApp } from '../store';
import { api } from '../api';
import { Field, fmt, Modal, NumInput, Seg } from './ui';
import { navigate } from '../App';
import { compositionSnapshot } from '@shared/body/composition';
import { realPace } from '@shared/body/realPace';
import { comeback, currentStage, PHYSIQUE_GOALS, PHYSIQUE_PRIORITY, plannedWeeks, STAGE_WEEKS, stageProgress, suggestedDays, type GoalPlan } from '@shared/analytics/goalPlan';
import { generateRoutine } from '@shared/training/generator';
import { daysBetween, formatDateShort, uid } from '@shared/utils';

export const GOAL_PLAN_KEY = 'goal_plan';

export function useGoalPlan(): GoalPlan | null {
  const { settings } = useApp();
  return (settings[GOAL_PLAN_KEY] as GoalPlan | undefined) ?? null;
}

const monthsLabel = (weeks: number) => (weeks <= 6 ? `${weeks} semanas` : `unos ${Math.round(weeks / 4.35)} meses`);

/** Hoja para armar (o rehacer) el plan con las medidas de hoy. */
export function GoalPlanSheet({ onClose }: { onClose: () => void }) {
  const { data, state: st, profile, today, saveProfile, setSetting, reload, toast, pausedRoutine } = useApp();
  const plan = useGoalPlan();
  const todayLog = data.bodyLogs.find((l) => l.date === today);
  const [weight, setWeight] = useState<number | null>(todayLog?.weight ?? null);
  const [waist, setWaist] = useState<number | null>(todayLog?.waist ?? null);
  const [neck, setNeck] = useState<number | null>(todayLog?.neck ?? st.latestMeasures.neck ?? profile.neckCm ?? null);
  const [bf, setBf] = useState(String(plan?.targetBf ?? (PHYSIQUE_GOALS.some((g) => g.bf === profile.targetBodyFat) ? profile.targetBodyFat : 12)));
  const [days, setDays] = useState(String(Math.max(2, Math.min(6, profile.trainingDays.length || 4))));
  const [minutes, setMinutes] = useState(String([45, 60, 75].includes(profile.sessionMinutes) ? profile.sessionMinutes : 60));
  const [chest, setChest] = useState(true);
  const [busy, setBusy] = useState(false);

  const preview = useMemo(() => {
    if (!weight) return null;
    const snap = compositionSnapshot({ ...profile, targetBodyFat: Number(bf) }, { weight, waist, neck, hip: st.latestMeasures.hip });
    const weeks = plannedWeeks(weight, snap.goalWeight);
    return { snap, weeks, stages: Math.max(1, Math.ceil(weeks / STAGE_WEEKS)) };
  }, [weight, waist, neck, bf, profile, st.latestMeasures.hip]);

  const save = async () => {
    if (!weight || weight < 30 || weight > 300) return toast('Escribe tu peso de hoy.', 'error');
    if (!waist) return toast('Mide tu cintura a la altura del ombligo.', 'error');
    if (!preview) return;
    setBusy(true);
    try {
      const cur = data.bodyLogs.find((l) => l.date === today);
      await api.upsert('body_logs', { ...cur, id: cur?.id ?? uid('b_'), date: today, weight, waist, neck });
      const n = Number(days);
      const next = {
        ...profile,
        weightKg: weight,
        waistCm: waist,
        neckCm: neck ?? profile.neckCm,
        targetBodyFat: Number(bf),
        trainingDays: profile.trainingDays.length === n ? profile.trainingDays : suggestedDays(n),
        sessionMinutes: Number(minutes),
        priorityMuscles: chest ? [...new Set([...profile.priorityMuscles, ...PHYSIQUE_PRIORITY])] : profile.priorityMuscles.filter((m) => !PHYSIQUE_PRIORITY.includes(m)),
      };
      await saveProfile(next);
      if (!pausedRoutine) {
        const id = uid('r_');
        await api.upsert('routines', { id, created_at: new Date().toISOString(), active: 1, data: { ...generateRoutine(next), id: undefined } });
        await api.setActive('routines', id);
      }
      const gp: GoalPlan = { start: today, startWeight: weight, startWaist: waist, targetBf: Number(bf), goalWeight: preview.snap.goalWeight };
      await setSetting(GOAL_PLAN_KEY, gp);
      await reload();
      toast('¡Plan listo! Tu rutina y tus calorías ya están ajustadas.');
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      sheet
      title={plan ? 'Actualiza tu plan' : 'Tu plan hacia tu físico meta'}
      onClose={onClose}
      footer={
        <button className="btn primary block" onClick={save} disabled={busy} data-testid="gp-save">
          {plan ? 'Rehacer mi plan' : 'Crear mi plan'}
        </button>
      }
    >
      <div className="col" style={{ gap: 18 }} data-testid="goal-plan-sheet">
        <p className="muted" style={{ margin: 0 }}>
          Mídete hoy en la mañana, antes de desayunar. Con esto la app recalcula tus calorías, tu rutina y tus metas.
        </p>
        <div className="grid g3">
          <Field label="Peso de hoy">
            <NumInput value={weight} onChange={setWeight} suffix="kg" step="0.1" testId="gp-weight" />
          </Field>
          <Field label="Cintura" help="A la altura del ombligo">
            <NumInput value={waist} onChange={setWaist} suffix="cm" step="0.5" testId="gp-waist" />
          </Field>
          <Field label="Cuello" help="Debajo de la manzana">
            <NumInput value={neck} onChange={setNeck} suffix="cm" step="0.5" testId="gp-neck" />
          </Field>
        </div>
        <div>
          <div className="label">Tu meta</div>
          <div className="goal-pick">
            {PHYSIQUE_GOALS.map((g) => (
              <button key={g.bf} className={`goal-opt ${String(g.bf) === bf ? 'on' : ''}`} onClick={() => setBf(String(g.bf))} data-testid={`gp-bf-${g.bf}`}>
                <b>{g.label}</b>
                <span>{g.detail}</span>
                <span className="tiny">~{g.bf} % de grasa</span>
              </button>
            ))}
          </div>
        </div>
        <div className="row" style={{ gap: 24 }}>
          <div>
            <div className="label">Días de pesas por semana</div>
            <Seg value={days} onChange={setDays} options={['2', '3', '4', '5'].map((v) => ({ value: v, label: v }))} />
          </div>
          <div>
            <div className="label">Minutos por sesión</div>
            <Seg value={minutes} onChange={setMinutes} options={['45', '60', '75'].map((v) => ({ value: v, label: v }))} />
          </div>
        </div>
        <label className="row nowrap" style={{ gap: 10 }}>
          <input type="checkbox" checked={chest} onChange={(e) => setChest(e.target.checked)} data-testid="gp-chest" />
          <span>Dar prioridad a pecho y hombros (una serie extra y al inicio de la sesión)</span>
        </label>
        {preview && (
          <div className="gp-preview" data-testid="gp-preview">
            <div>
              Hoy: <b>~{fmt(preview.snap.bf.value, 0)} % de grasa</b> (estimado, ±{fmt(preview.snap.bf.error, 0)} puntos).
            </div>
            <div>
              Peso aproximado en tu meta: <b>{fmt(preview.snap.goalWeight, 1)} kg</b>, conservando tu músculo.
            </div>
            <div>
              {preview.weeks > 0 ? (
                <>
                  A 0.75 % por semana: <b>{monthsLabel(preview.weeks)}</b> en {preview.stages} etapa{preview.stages > 1 ? 's' : ''} de 4 semanas.
                </>
              ) : (
                <>Ya estás en tu meta de grasa: toca ganar músculo.</>
              )}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}

/** Casilla de Hoy: etapa actual con su meta de peso y cintura. */
export function GoalTile() {
  const { data, state: st, today } = useApp();
  const plan = useGoalPlan();
  const [open, setOpen] = useState(false);
  if (!plan)
    return (
      <section className="tile tile-plan tile-plan-empty" data-testid="goal-tile">
        <div className="tile-top">
          <Target size={28} />
          <div>
            <h3 className="tile-title">Arma tu plan hacia tu físico meta</h3>
            <div className="tile-detail">Tus medidas de hoy, tu meta y etapas de 4 semanas con fecha.</div>
          </div>
        </div>
        <div className="tile-actions">
          <button className="btn primary" onClick={() => setOpen(true)} data-testid="goal-plan-open">
            Armar mi plan
          </button>
        </div>
        {open && <GoalPlanSheet onClose={() => setOpen(false)} />}
      </section>
    );
  const stg = currentStage(plan, today);
  // La tendencia tarda unos días en reflejar el peso nuevo: la primera semana se usa el último pesaje.
  const weight = daysBetween(plan.start, today) < 7 ? st.currentWeight : (st.trendWeight ?? st.currentWeight);
  const waist = [...data.bodyLogs].filter((l) => l.waist && l.date >= stg.start).sort((a, b) => b.date.localeCompare(a.date))[0]?.waist ?? null;
  const pw = stageProgress(stg.fromWeight, stg.targetWeight, weight);
  const pc = stg.targetWaist != null && stg.fromWaist != null ? stageProgress(stg.fromWaist, stg.targetWaist, waist) : null;
  const pace = realPace(data.bodyLogs, today, st.currentWeight, plan.goalWeight);
  const done = weight <= plan.goalWeight;
  return (
    <section className="tile tile-plan" data-testid="goal-tile">
      <div className="row between">
        <h3 className="tile-title">
          <Flag size={18} /> {done ? 'Llegaste a tu meta de grasa' : `Etapa ${stg.index} de ${stg.total}`}
        </h3>
        <span className="tile-detail">{done ? '' : `Semana ${stg.week} de 4 · hasta el ${formatDateShort(stg.end)}`}</span>
      </div>
      <div className="plan-bars">
        <PlanBar label="Peso" now={weight} target={stg.targetWeight} unit="kg" p={pw} />
        {pc != null && <PlanBar label="Cintura" now={waist} target={stg.targetWaist!} unit="cm" p={pc} hint={waist == null ? 'Mídela el domingo' : undefined} />}
      </div>
      <div className="tile-detail">
        Meta final ~{fmt(plan.goalWeight, 1)} kg ({plan.targetBf} % de grasa):{' '}
        {pace.status === 'ok' && pace.etaDate ? <b>a tu ritmo real, {formatDateShort(pace.etaDate)}</b> : <b>según el plan, {formatDateShort(stg.planEta)}</b>}
      </div>
      <div className="tile-actions">
        <button className="btn sm" onClick={() => setOpen(true)} data-testid="goal-plan-open">
          Actualizar medidas
        </button>
      </div>
      {open && <GoalPlanSheet onClose={() => setOpen(false)} />}
    </section>
  );
}

function PlanBar({ label, now, target, unit, p, hint }: { label: string; now: number | null; target: number; unit: string; p: number; hint?: string }) {
  return (
    <div className="plan-bar">
      <div className="row between small">
        <span>{label}</span>
        <span className="muted">
          {now != null ? `${fmt(now, 1)} → ` : ''}
          <b style={{ color: 'var(--text)' }}>
            {fmt(target, 1)} {unit}
          </b>
        </span>
      </div>
      <div className="bar">
        <span style={{ width: `${Math.round(p * 100)}%` }} />
      </div>
      {hint && <div className="tiny muted">{hint}</div>}
    </div>
  );
}

/** Aviso de regreso: tras 2+ días sin registrar, un día fácil; tras 3+ semanas, rehacer el plan. */
export function ComebackBanner() {
  const { data, today } = useApp();
  const cb = comeback(data, today);
  const [open, setOpen] = useState(false);
  if (!cb.mode) return null;
  if (cb.mode === 'reinicio')
    return (
      <div className="comeback" data-testid="comeback">
        <RotateCcw size={28} />
        <div className="grow">
          <b>Volvamos a empezar. Pasaron {cb.missed} días y está bien.</b>
          <div className="muted">Mídete hoy y la app rehace tus calorías, tu rutina y tus metas desde donde estás ahora.</div>
        </div>
        <button className="btn primary" onClick={() => setOpen(true)} data-testid="comeback-restart">
          Empezar de nuevo
        </button>
        {open && <GoalPlanSheet onClose={() => setOpen(false)} />}
      </div>
    );
  return (
    <div className="comeback" data-testid="comeback">
      <RotateCcw size={28} />
      <div className="grow">
        <b>Día de regreso</b>
        <div className="muted">Llevas {cb.missed} días sin registrar. Hoy solo tres cosas: pésate, registra una comida y entrena (o camina 20 min).</div>
      </div>
      <button className="btn" onClick={() => navigate('entrenamiento')}>
        Entrenar
      </button>
    </div>
  );
}
