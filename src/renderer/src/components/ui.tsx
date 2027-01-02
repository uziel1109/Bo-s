// Componentes base de la interfaz.
import { useEffect, useState, type ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight, Info, MoreHorizontal, X, XCircle, type LucideIcon } from 'lucide-react';
import type { Claim, ClaimKind } from '@shared/types';

export function Card({ title, icon, hint, actions, children, className = '', tight }: { title?: ReactNode; icon?: ReactNode; hint?: ReactNode; actions?: ReactNode; children?: ReactNode; className?: string; tight?: boolean }) {
  return (
    <section className={`card ${tight ? 'tight' : ''} ${className}`}>
      {(title || actions) && (
        <div className="card-head">
          <div className="title">
            {icon}
            {title}
          </div>
          <div className="row">
            {hint && <span className="hint">{hint}</span>}
            {actions}
          </div>
        </div>
      )}
      {children}
    </section>
  );
}

export function Stat({ label, value, unit, foot, icon, testId }: { label: ReactNode; value: ReactNode; unit?: string; foot?: ReactNode; icon?: ReactNode; testId?: string }) {
  return (
    <div className="stat" data-testid={testId}>
      <div className="label">
        {icon}
        {label}
      </div>
      <div className="value">
        {value}
        {unit && <span className="unit">{unit}</span>}
      </div>
      {foot && <div className="foot">{foot}</div>}
    </div>
  );
}

export function Bar({ value, max, color = 'var(--accent)', over = 'var(--warn)' }: { value: number; max: number; color?: string; over?: string }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  const isOver = max > 0 && value > max * 1.05;
  return (
    <div className="bar">
      <div style={{ width: `${pct}%`, background: isOver ? over : color }} />
    </div>
  );
}

export function Ring({ value, max, size = 120, stroke = 10, color = 'var(--accent)', children }: { value: number; max: number; size?: number; stroke?: number; color?: string; children?: ReactNode }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = max > 0 ? Math.min(1, value / max) : 0;
  return (
    <div className="ring-wrap" style={{ width: size, height: size }}>
      <svg width={size} height={size}>
        <circle cx={size / 2} cy={size / 2} r={r} stroke="var(--surface-3)" strokeWidth={stroke} fill="none" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={color}
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - pct)}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
          style={{ transition: 'stroke-dashoffset 0.8s cubic-bezier(.2,.8,.2,1)' }}
        />
      </svg>
      <div className="ring-center">{children}</div>
    </div>
  );
}

const KIND: Record<ClaimKind, { label: string; cls: string }> = {
  dato: { label: 'Dato', cls: 'info' },
  estimacion: { label: 'Estimación', cls: 'warn' },
  hipotesis: { label: 'Hipótesis', cls: '' },
  recomendacion: { label: 'Recomendación', cls: 'accent' },
};

export function KindBadge({ kind }: { kind: ClaimKind }) {
  return <span className={`badge ${KIND[kind].cls}`}>{KIND[kind].label}</span>;
}

export function Claims({ items }: { items: Claim[] }) {
  if (!items.length) return <p className="muted">Sin información todavía.</p>;
  return (
    <div className="claims">
      {items.map((c, i) => (
        <div className="claim" key={i}>
          <KindBadge kind={c.kind} />
          <div>{c.text}</div>
        </div>
      ))}
    </div>
  );
}

export function Alert({ kind = 'info', children }: { kind?: 'info' | 'warn' | 'danger' | 'ok'; children: ReactNode }) {
  const Icon = kind === 'danger' ? XCircle : kind === 'warn' ? AlertTriangle : kind === 'ok' ? CheckCircle2 : Info;
  return (
    <div className={`alert ${kind}`}>
      <Icon />
      <div>{children}</div>
    </div>
  );
}

export function Modal({ title, onClose, children, footer, wide, sheet }: { title: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean; sheet?: boolean }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onClose]);
  return (
    <div className={`modal-back ${sheet ? 'sheet-back' : ''}`} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? 'wide' : ''} ${sheet ? 'sheet' : ''}`} role="dialog">
        {sheet && <span className="sheet-grip" aria-hidden />}
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="btn ghost icon" onClick={onClose} aria-label="Cerrar">
            <X />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

export function Field({ label, help, children }: { label: ReactNode; help?: ReactNode; children: ReactNode }) {
  return (
    <div className="field">
      <label>{label}</label>
      {children}
      {help && <span className="help">{help}</span>}
    </div>
  );
}

export function NumInput({ value, onChange, suffix, step = 'any', min, max, placeholder, testId, disabled }: { value: number | null | undefined; onChange: (v: number | null) => void; suffix?: string; step?: string | number; min?: number; max?: number; placeholder?: string; testId?: string; disabled?: boolean }) {
  return (
    <div className="input-wrap">
      <input
        className="input mono"
        type="number"
        inputMode="decimal"
        step={step}
        min={min}
        max={max}
        placeholder={placeholder}
        disabled={disabled}
        data-testid={testId}
        value={value ?? ''}
        onChange={(e) => {
          const v = e.target.value;
          onChange(v === '' ? null : Number(v));
        }}
      />
      {suffix && <span className="suffix">{suffix}</span>}
    </div>
  );
}

export function Seg<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: ReactNode }[]; onChange: (v: T) => void }) {
  return (
    <div className="seg">
      {options.map((o) => (
        <button key={o.value} className={o.value === value ? 'on' : ''} onClick={() => onChange(o.value)} type="button">
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Tabs<T extends string>({ value, tabs, onChange, sub }: { value: T; tabs: { value: T; label: ReactNode }[]; onChange: (v: T) => void; sub?: boolean }) {
  return (
    <div className={`tabs ${sub ? 'sub' : ''}`}>
      {tabs.map((t) => (
        <button key={t.value} className={t.value === value ? 'on' : ''} onClick={() => onChange(t.value)}>
          {t.label}
        </button>
      ))}
    </div>
  );
}

export function Chips<T extends string | number>({ value, options, onChange, multi = true }: { value: T[]; options: { value: T; label: ReactNode }[]; onChange: (v: T[]) => void; multi?: boolean }) {
  return (
    <div className="chips">
      {options.map((o) => {
        const on = value.includes(o.value);
        return (
          <button
            type="button"
            key={String(o.value)}
            className={`chip ${on ? 'on' : ''}`}
            onClick={() => onChange(multi ? (on ? value.filter((v) => v !== o.value) : [...value, o.value]) : [o.value])}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}

export function PageHead({ title, sub, actions }: { title: ReactNode; sub?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="page-head">
      <div>
        <h1>{title}</h1>
        {sub && <div className="sub">{sub}</div>}
      </div>
      {actions && <div className="row">{actions}</div>}
    </div>
  );
}

export function MacroBar({ label, color, value, target, unit = 'g', overOk = false }: { label: string; color: string; value: number; target: number; unit?: string; overOk?: boolean }) {
  return (
    <div className="macro-row">
      <div className="row nowrap" style={{ gap: 8 }}>
        <span className="dot" style={{ background: color }} />
        {label}
      </div>
      <Bar value={value} max={target} color={color} over={overOk ? color : undefined} />
      <div className="right mono">
        <b>{Math.round(value)}</b>
        <span className="muted">
          {' '}
          / {Math.round(target)} {unit}
        </span>
      </div>
    </div>
  );
}

export function fmt(n: number | null | undefined, d = 0, fallback = '—'): string {
  if (n == null || Number.isNaN(n)) return fallback;
  return n.toLocaleString('es-MX', { minimumFractionDigits: d, maximumFractionDigits: d });
}

export function Toasts({ items }: { items: { id: string; msg: string; kind: 'ok' | 'error' }[] }) {
  return (
    <div className="toasts">
      {items.map((t) => (
        <div key={t.id} className={`toast ${t.kind}`} role="status">
          {t.kind === 'error' ? <XCircle color="var(--danger)" /> : <CheckCircle2 color="var(--ok)" />}
          <div>{t.msg}</div>
        </div>
      ))}
    </div>
  );
}

export function ConfirmButton({ onConfirm, children, confirmText = '¿Confirmar?', className = 'btn', testId }: { onConfirm: () => void; children: ReactNode; confirmText?: string; className?: string; testId?: string }) {
  return (
    <button
      className={className}
      data-testid={testId}
      onClick={() => {
        if (window.confirm(confirmText)) onConfirm();
      }}
    >
      {children}
    </button>
  );
}

/** En modo sencillo, avisa que hay información técnica oculta y permite mostrarla. */
export function DetailsHint({ what = 'fórmulas, desgloses y evidencia' }: { what?: string }) {
  return (
    <button
      type="button"
      className="details-hint simple-only"
      onClick={() => window.dispatchEvent(new CustomEvent('bodyos:details', { detail: 'on' }))}
    >
      Mostrar detalles técnicos ({what})
    </button>
  );
}

export interface HubSection<T extends string> {
  key: T;
  label: string;
  hint?: ReactNode;
  icon?: LucideIcon;
  render: () => ReactNode;
}

/**
 * Pantalla sencilla: título, lo principal a la vista y una lista corta de lo demás.
 * Cada renglón abre su sección con un botón para regresar (en lugar de muchas pestañas).
 */
export function Hub<T extends string>({ title, actions, main, sections, open, onOpen, pinned = [] }: { title: ReactNode; actions?: ReactNode; main?: ReactNode; sections: HubSection<T>[]; open: T | null; onOpen: (k: T | null) => void; pinned?: T[] }) {
  const cur = sections.find((s) => s.key === open);
  useEffect(() => {
    document.querySelector('.main')?.scrollTo({ top: 0 });
  }, [open]);
  if (cur)
    return (
      <div className="hub-section" data-testid={`hub-open-${cur.key}`}>
        <div className="hub-head">
          <button className="btn hub-back" onClick={() => onOpen(null)} data-testid="hub-back" aria-label={`Regresar a ${typeof title === 'string' ? title : 'inicio'}`}>
            <ChevronLeft /> {title}
          </button>
        </div>
        <h1 className="hub-title">{cur.label}</h1>
        {cur.render()}
      </div>
    );
  return (
    <div className="hub">
      <div className="hub-top">
        <h1 className="hub-title">{title}</h1>
        {actions && <div className="row">{actions}</div>}
      </div>
      {pinned.length > 0 && (
        <div className="hub-pins">
          {pinned.map((k) => {
            const s = sections.find((x) => x.key === k);
            return s ? (
              <button key={k} className="btn" onClick={() => onOpen(k)} data-testid={`hub-pin-${k}`}>
                {s.icon && <s.icon size={18} />} {s.label}
              </button>
            ) : null;
          })}
        </div>
      )}
      {main}
      {sections.length > 0 && (
        <div className="hub-list">
          {sections.map((s) => (
            <button key={s.key} className="hub-row" onClick={() => onOpen(s.key)} data-testid={`hub-${s.key}`}>
              {s.icon && (
                <span className="hub-ico">
                  <s.icon size={20} />
                </span>
              )}
              <span className="hub-label">{s.label}</span>
              {s.hint != null && <span className="hub-hint">{s.hint}</span>}
              <ChevronRight className="hub-chev" size={20} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Menú «⋯» para acciones poco frecuentes. */
export function MoreMenu({ items, label = 'Más opciones' }: { items: { label: string; icon?: LucideIcon; onClick: () => void; testid?: string }[]; label?: string }) {
  const [open, setOpen] = useState(false);
  if (!items.length) return null;
  return (
    <span className="more-menu">
      <button className="btn sm ghost icon" onClick={() => setOpen((o) => !o)} aria-label={label} aria-expanded={open} title={label}>
        <MoreHorizontal />
      </button>
      {open && (
        <>
          <span className="more-menu-back" onClick={() => setOpen(false)} />
          <span className="more-menu-list" role="menu">
            {items.map((it) => (
              <button
                key={it.label}
                role="menuitem"
                data-testid={it.testid}
                onClick={() => {
                  setOpen(false);
                  it.onClick();
                }}
              >
                {it.icon && <it.icon size={16} />} {it.label}
              </button>
            ))}
          </span>
        </>
      )}
    </span>
  );
}
