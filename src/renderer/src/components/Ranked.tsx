// Ranked: liga, división y puntos de liga (PL) por seguir el plan.
import { useEffect, useMemo, useState } from 'react';
import { ChevronRight, Flame, TrendingDown } from 'lucide-react';
import { useApp, withBonus } from '../store';
import { Modal } from './ui';
import { computeXp, LEAGUES, MISSED_DAY_PL, RANKS, XP_RULES, type Tier, type XpSummary } from '@shared/analytics/xp';
import { stepsTarget } from '@shared/cardio/cardio';
import { formatDateLong } from '@shared/utils';
import { pendingMilestones } from '@shared/analytics/milestones';
import { MILESTONES_SEEN_KEY, useMilestones } from './Milestones';

const MEDALS = import.meta.glob('../assets/ranks/*.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
export const medalUrl = (tier: Tier) => MEDALS[`../assets/ranks/${tier}.webp`];

export function Medal({ tier, size = 72, dim }: { tier: Tier; size?: number; dim?: boolean }) {
  const url = medalUrl(tier);
  return url ? <img src={url} width={size} height={size} alt="" className={`medal ${dim ? 'dim' : ''}`} draggable={false} /> : null;
}

export function useXp(): XpSummary {
  const { data, state: st, today, settings } = useApp();
  return useMemo(() => {
    const steps = withBonus(stepsTarget(data.stepsLogs, today), settings.steps_bonus).target;
    return computeXp(data, today, { waterGoalMl: st.hydration.totalMl, stepsGoal: steps });
  }, [data, st.hydration.totalMl, today, settings.steps_bonus]);
}

/** Casilla de Hoy: medalla, liga y barra de PL hacia la siguiente división. */
export function RankTile() {
  const x = useXp();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="tile tile-rank" onClick={() => setOpen(true)} data-testid="rank-tile" style={{ ['--rc' as string]: `var(--tier-${x.rank.tier})` }}>
        <div className="rank-row">
          <Medal tier={x.rank.tier} size={84} />
          <div className="rank-text">
            <div className="tile-label">Tu rango</div>
            <div className="rank-name" data-testid="rank-name">
              {x.rank.name}
            </div>
            <div className="tile-detail">
              {x.pl.toLocaleString('es-MX')} PL{x.today > 0 ? <b className="pl-up"> +{x.today} hoy</b> : null}
            </div>
          </div>
          <ChevronRight className="rank-chev" aria-hidden />
        </div>
        <div className="rank-bar" aria-hidden>
          <span style={{ width: `${Math.round(x.progress * 100)}%` }} />
        </div>
        <div className="rank-foot">
          <span>{x.next ? `${x.toNext} PL para ${x.next.name}` : 'Rango máximo'}</span>
          <span className="streak">
            <Flame size={15} /> {x.streak} {x.streak === 1 ? 'día' : 'días'}
          </span>
        </div>
      </button>
      {open && <RankModal x={x} onClose={() => setOpen(false)} />}
    </>
  );
}

export function RankModal({ x, onClose }: { x: XpSummary; onClose: () => void }) {
  const recent = x.days.slice(0, 14);
  return (
    <Modal title="Tu rango" onClose={onClose} wide>
      <div className="rank-hero" style={{ ['--rc' as string]: `var(--tier-${x.rank.tier})` }}>
        <Medal tier={x.rank.tier} size={150} />
        <div>
          <div className="rank-name big">{x.rank.name}</div>
          <div className="muted">
            {x.pl.toLocaleString('es-MX')} PL · racha de {x.streak} {x.streak === 1 ? 'día' : 'días'} (mejor: {x.bestStreak})
          </div>
          <div className="rank-bar mt8">
            <span style={{ width: `${Math.round(x.progress * 100)}%` }} />
          </div>
          <div className="small muted mt8">{x.next ? `${x.toNext} PL para ${x.next.name}` : 'Llegaste al rango máximo.'}</div>
        </div>
      </div>

      <h3 className="mt16">Cómo ganas puntos</h3>
      <div className="pl-rules">
        {Object.entries(XP_RULES).map(([k, r]) => (
          <div key={k} className="pl-rule">
            <span>{r.label}</span>
            <b>+{r.xp}</b>
          </div>
        ))}
        <div className="pl-rule lose">
          <span>Un día sin registrar nada</span>
          <b>−{MISSED_DAY_PL}</b>
        </div>
      </div>
      <p className="small muted mt8">Cada división pide más puntos que la anterior. Si pierdes puntos puedes bajar de división, pero nunca de 0. Registrar un día anterior que olvidaste recupera esos puntos.</p>

      <h3 className="mt16">Ligas</h3>
      <div className="league-list" data-testid="league-list">
        {LEAGUES.map((l) => {
          const first = RANKS.find((r) => r.tier === l.tier)!;
          const reached = x.pl >= first.min;
          const current = x.rank.tier === l.tier;
          return (
            <div key={l.tier} className={`league ${current ? 'current' : ''} ${reached ? '' : 'locked'}`}>
              <Medal tier={l.tier} size={56} dim={!reached} />
              <div className="grow">
                <b>{l.name}</b>
                <div className="small muted">{first.min.toLocaleString('es-MX')} PL{l.divisions > 1 ? ' · divisiones IV a I' : ''}</div>
              </div>
              {current && <span className="badge accent">Tú</span>}
            </div>
          );
        })}
      </div>

      <h3 className="mt16">Últimos días</h3>
      <div className="pl-history">
        {recent.length === 0 && <p className="small muted">Registra algo hoy para ganar tus primeros puntos.</p>}
        {recent.map((d) => (
          <div key={d.date} className={`pl-day ${d.missed ? 'lose' : ''}`}>
            <span className="cap-first">{formatDateLong(d.date)}</span>
            <span className="small muted grow">{d.missed ? 'Sin registros' : d.items.map((i) => XP_RULES[i.kind].label.toLowerCase() + (i.count > 1 ? ` ×${i.count}` : '')).join(', ')}</span>
            <b>
              {d.missed ? <TrendingDown size={14} /> : null}
              {d.xp > 0 ? `+${d.xp}` : d.xp}
            </b>
          </div>
        ))}
      </div>
    </Modal>
  );
}

const SEEN = 'rank_seen';

/** Celebración al subir de división o de liga (como un ascenso en ranked). */
export function PromotionCelebration() {
  const { settings, setSetting } = useApp();
  const x = useXp();
  // Una celebración a la vez: primero los hitos, luego el ascenso.
  const milestonesPending = pendingMilestones(useMilestones(), settings[MILESTONES_SEEN_KEY] as string[] | undefined).length > 0;
  const idx = RANKS.findIndex((r) => r.name === x.rank.name);
  const seen = settings[SEEN] as number | undefined;
  const [busy, setBusy] = useState(false);
  // Primera vez o descenso: se actualiza sin celebración.
  useEffect(() => {
    if (seen === undefined || idx < seen) void setSetting(SEEN, idx);
  }, [seen, idx]);
  if (seen === undefined || idx <= seen || busy || milestonesPending) return null;
  const prev = RANKS[seen];
  const newLeague = prev && prev.tier !== x.rank.tier;
  const close = async () => {
    setBusy(true);
    await setSetting(SEEN, idx);
    setBusy(false);
  };
  return (
    <div className="celebrate-back promo" data-testid="rank-promo" style={{ ['--rc' as string]: `var(--tier-${x.rank.tier})` }}>
      <div className="promo-card">
        <div className="promo-medal">
          <Medal tier={x.rank.tier} size={200} />
        </div>
        <div className="promo-kicker">{newLeague ? 'Nueva liga' : 'Subiste de división'}</div>
        <h2 className="rank-name big">{x.rank.name}</h2>
        <p className="muted">
          {prev ? `Antes: ${prev.name}. ` : ''}
          {x.next ? `Siguiente: ${x.next.name} en ${x.toNext} PL.` : 'Llegaste al rango máximo.'}
        </p>
        <button className="btn primary lg" onClick={close} data-testid="rank-promo-ok">
          Seguir
        </button>
      </div>
    </div>
  );
}
