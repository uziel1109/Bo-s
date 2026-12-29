import { useEffect, useState } from 'react';
import { Activity, Brain, CalendarDays, Droplets, Dumbbell, HeartPulse, LineChart, MoreHorizontal, Pill, Settings as SettingsIcon, Sun, User, UtensilsCrossed, type LucideIcon } from 'lucide-react';
import { useStore } from './store';
import { Toasts } from './components/ui';
import { AnimDebug } from './components/ExerciseAnimation';
import { MilestoneCelebration } from './components/Milestones';
import { PromotionCelebration } from './components/Ranked';
import { Onboarding } from './pages/Onboarding';
import { Dashboard } from './pages/Dashboard';
import { Body } from './pages/Body';
import { Nutrition } from './pages/Nutrition';
import { Training } from './pages/Training';
import { Cardio } from './pages/Cardio';
import { Supplements } from './pages/Supplements';
import { Hydration } from './pages/Hydration';
import { Progress } from './pages/Progress';
import { AI } from './pages/AI';
import { CalendarPage } from './pages/Calendar';
import { Settings } from './pages/Settings';

export type PageKey = 'dashboard' | 'cuerpo' | 'nutricion' | 'entrenamiento' | 'cardio' | 'suplementos' | 'hidratacion' | 'progreso' | 'ia' | 'calendario' | 'config';

/** Secciones principales: lo que se usa a diario. El resto vive en «Más». */
const PRIMARY: { key: PageKey; label: string; icon: LucideIcon }[] = [
  { key: 'dashboard', label: 'Hoy', icon: Sun },
  { key: 'nutricion', label: 'Comer', icon: UtensilsCrossed },
  { key: 'entrenamiento', label: 'Entrenar', icon: Dumbbell },
  { key: 'progreso', label: 'Progreso', icon: LineChart },
];
const SECONDARY: { key: PageKey; label: string; icon: LucideIcon; hint: string }[] = [
  { key: 'cuerpo', label: 'Mi cuerpo', icon: User, hint: 'Peso, medidas y fotos' },
  { key: 'hidratacion', label: 'Agua', icon: Droplets, hint: 'Vasos del día' },
  { key: 'cardio', label: 'Cardio', icon: HeartPulse, hint: 'Caminatas y sesiones' },
  { key: 'suplementos', label: 'Suplementos', icon: Pill, hint: 'Qué tomar y cuándo' },
  { key: 'ia', label: 'Coach', icon: Brain, hint: 'Ajustes y revisión semanal' },
  { key: 'calendario', label: 'Calendario', icon: CalendarDays, hint: 'Tu semana de un vistazo' },
  { key: 'config', label: 'Ajustes', icon: SettingsIcon, hint: 'Perfil, tema y respaldo' },
];

export function navigate(p: PageKey) {
  window.dispatchEvent(new CustomEvent('bodyos:nav', { detail: p }));
}

export function App() {
  const store = useStore();
  const [page, setPage] = useState<PageKey>('dashboard');
  const [moreOpen, setMoreOpen] = useState(false);
  const choose = (k: PageKey) => {
    setPage(k);
    setMoreOpen(false);
    document.querySelector('.main')?.scrollTo({ top: 0 });
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMoreOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    const h = (e: Event) => setPage((e as CustomEvent<PageKey>).detail);
    window.addEventListener('bodyos:nav', h);
    return () => window.removeEventListener('bodyos:nav', h);
  }, []);

  if (location.hash.startsWith('#anim-debug')) return <AnimDebug />;
  if (store.loading)
    return (
      <div style={{ display: 'grid', placeItems: 'center', height: '100%' }}>
        <div className="row muted">
          <Activity /> Cargando BODY OS…
        </div>
      </div>
    );
  if (store.error)
    return (
      <div className="page">
        <div className="card">
          <h2>No se pudo abrir la base de datos local</h2>
          <p className="muted mt8">{store.error}</p>
        </div>
      </div>
    );
  if (!store.profile)
    return (
      <>
        <Onboarding />
        <Toasts items={store.toasts} />
      </>
    );
  if (!store.state)
    return (
      <div className="page">
        <div className="card">No fue posible calcular tu estado. Revisa tu perfil en Configuración.</div>
        <Settings />
      </div>
    );

  const Page = { dashboard: Dashboard, cuerpo: Body, nutricion: Nutrition, entrenamiento: Training, cardio: Cardio, suplementos: Supplements, hidratacion: Hydration, progreso: Progress, ia: AI, calendario: CalendarPage, config: Settings }[page];
  const pending = store.data?.adjustments.filter((a) => a.status === 'pendiente').length ?? 0;

  const inMore = SECONDARY.some((n) => n.key === page);
  const navBtn = (n: { key: PageKey; label: string; icon: LucideIcon }, extra = '') => (
    <button key={n.key} className={`nav-item ${extra} ${page === n.key ? 'active' : ''}`} onClick={() => choose(n.key)} data-testid={`nav-${n.key}`} aria-current={page === n.key ? 'page' : undefined}>
      <n.icon className="nav-ico" aria-hidden />
      <span className="nav-label">{n.label}</span>
      {n.key === 'ia' && pending > 0 && <span className="nav-dot" aria-label={`${pending} ajustes por revisar`} />}
    </button>
  );

  return (
    <div className="app">
      <nav className="sidebar" data-testid="sidebar" aria-label="Secciones">
        <div className="brand" title={store.profile.name ? `Hola, ${store.profile.name}` : 'BODY OS'}>
          <span className="brand-mark" aria-hidden>
            <svg viewBox="0 0 32 32" width="30" height="30">
              <circle cx="16" cy="16" r="15" className="bm-plate" />
              <circle cx="16" cy="16" r="5" className="bm-hub" />
            </svg>
          </span>
          <span className="brand-name">Body OS</span>
        </div>
        <div className="nav-primary">
          {PRIMARY.map((n) => navBtn(n))}
          <button className={`nav-item nav-more ${inMore || moreOpen ? 'active' : ''}`} onClick={() => setMoreOpen((v) => !v)} data-testid="nav-more" aria-expanded={moreOpen}>
            <MoreHorizontal className="nav-ico" aria-hidden />
            <span className="nav-label">Más</span>
            {pending > 0 && <span className="nav-dot" />}
          </button>
        </div>
        <div className="nav-secondary">{SECONDARY.map((n) => navBtn(n, 'sm'))}</div>
      </nav>
      {moreOpen && (
        <>
          <div className="nav-backdrop" onClick={() => setMoreOpen(false)} aria-hidden />
          <div className="more-sheet" role="dialog" aria-label="Más secciones" data-testid="more-sheet">
            {SECONDARY.map((n) => (
              <button key={n.key} className={`more-item ${page === n.key ? 'active' : ''}`} onClick={() => choose(n.key)} data-testid={`more-${n.key}`}>
                <n.icon aria-hidden />
                <span>
                  <b>{n.label}</b>
                  <small>{n.hint}</small>
                </span>
                {n.key === 'ia' && pending > 0 && <span className="badge accent">{pending}</span>}
              </button>
            ))}
            <p className="more-foot">Tus datos se guardan solo en este dispositivo. Esto no sustituye una valoración médica.</p>
          </div>
        </>
      )}
      <main className="main">
        <Page key={page} />
      </main>
      <MilestoneCelebration />
      <PromotionCelebration />
      <Toasts items={store.toasts} />
    </div>
  );
}
