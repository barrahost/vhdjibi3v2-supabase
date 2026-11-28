import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import type { ChecklistProgress } from '../../types/culteBrief.types';

// Petites briques d'interface partagées par le module « Cultes » (brief, contrôle, débrief, actions).

/** Apparence d'un champ, sans largeur : à utiliser dans une ligne flex avec sa propre largeur
 * (un `w-full` en plus d'un `w-28` l'emporterait et ferait déborder la ligne sur mobile). */
export const inputBaseCls =
  'px-3 py-2 border border-[#D8D1C4] rounded-[10px] bg-white text-sm focus:ring-[#0E4D3F] focus:border-[#0E4D3F] disabled:bg-gray-50 disabled:text-gray-500';
export const inputCls = `w-full ${inputBaseCls}`;
export const labelCls = 'block text-sm font-medium text-gray-700 mb-1';
export const primaryBtn =
  'inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 text-sm font-semibold text-white bg-[#0E4D3F] hover:bg-[#0A3A30] rounded-xl disabled:opacity-50';
export const secondaryBtn =
  'inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 text-sm font-semibold text-[#0E4D3F] bg-white border-[1.5px] border-[#0E4D3F] hover:bg-[#E3EEE9] rounded-xl disabled:opacity-50';

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`bg-white rounded-2xl border border-[#E7E1D6] shadow-sm ${className}`}>{children}</section>;
}

export function CardHeader({ title, subtitle, action }: { title: ReactNode; subtitle?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 px-4 pt-4 pb-2">
      <div className="min-w-0">
        <h2 className="text-base font-semibold text-gray-900">{title}</h2>
        {subtitle && <p className="text-xs text-gray-500 mt-0.5">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

type Tone = 'gray' | 'green' | 'red' | 'amber' | 'blue' | 'brand';

const TONES: Record<Tone, string> = {
  // Statuts de la charte : à faire, terminé/prêt, en retard, à arbitrer, en cours
  gray: 'bg-[#F1EEE8] text-[#3F4744]',
  green: 'bg-[#E3F3E9] text-[#1E6B3F]',
  red: 'bg-[#FDE8E6] text-[#B42318]',
  amber: 'bg-[#FBF1DC] text-[#8A5A0B]',
  blue: 'bg-[#E6EEF9] text-[#1F5FAD]',
  brand: 'bg-[#E3EEE9] text-[#0E4D3F]',
};

export function Pill({ tone = 'gray', children, title }: { tone?: Tone; children: ReactNode; title?: string }) {
  return (
    <span title={title} className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium whitespace-nowrap ${TONES[tone]}`}>
      {children}
    </span>
  );
}

/** Barre de progression du contrôle : vert (OK), rouge (non OK), gris (restant). */
export function ProgressBar({ progress }: { progress: ChecklistProgress }) {
  if (progress.total === 0) return <div className="h-2 rounded-full bg-gray-100" />;
  const pct = (n: number) => `${(n / progress.total) * 100}%`;
  return (
    <div
      className="flex h-2 rounded-full overflow-hidden bg-gray-100"
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={progress.total}
      aria-valuenow={progress.ok}
      aria-label={`${progress.ok} sur ${progress.total} points OK`}
    >
      <div className="bg-green-500" style={{ width: pct(progress.ok) }} />
      <div className="bg-red-500" style={{ width: pct(progress.nok) }} />
    </div>
  );
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <div className="bg-white rounded-xl border border-dashed border-gray-300 p-8 text-center text-sm text-gray-500">{children}</div>;
}

export function Spinner({ label = 'Chargement…' }: { label?: string }) {
  return <div className="text-center py-10 text-sm text-gray-500">{label}</div>;
}

/** Message affiché quand le script SQL du module n'a pas encore été exécuté. */
export function ModuleNotReady() {
  return (
    <div className="max-w-xl mx-auto bg-amber-50 border border-amber-200 rounded-xl p-6 text-sm text-amber-800 space-y-2">
      <p className="font-semibold">Le module « Cultes » n'est pas encore activé.</p>
      <p>
        Il faut d'abord exécuter le script <code className="bg-white/70 px-1 rounded">supabase_culte_brief_debrief.sql</code> dans
        l'éditeur SQL de Supabase, puis recharger cette page.
      </p>
    </div>
  );
}

/**
 * Bulle d'aide « ? » : un appui l'ouvre (pas de survol, inutilisable au téléphone), un autre appui,
 * Échap ou un appui ailleurs la referme. À placer à côté d'un intitulé.
 */
export function HelpTip({ children, label = 'Aide' }: { children: ReactNode; label?: string }) {
  const [open, setOpen] = useState(false);
  // La bulle part vers la gauche quand elle déborderait de l'écran à droite
  const [alignRight, setAlignRight] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('touchstart', close);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('touchstart', close);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);
  return (
    <span ref={ref} className="relative inline-flex align-middle">
      <button
        type="button"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          const rect = ref.current?.getBoundingClientRect();
          setAlignRight(!!rect && rect.left + Math.min(256, window.innerWidth * 0.8) > window.innerWidth - 8);
          setOpen((v) => !v);
        }}
        aria-label={label}
        aria-expanded={open}
        aria-controls={id}
        className="inline-flex items-center justify-center w-7 h-7 -my-1 rounded-full text-[#0E4D3F] hover:bg-[#E3EEE9]"
      >
        <span className="inline-flex items-center justify-center w-[18px] h-[18px] rounded-full border-[1.5px] border-current text-[11px] font-bold leading-none">?</span>
      </button>
      {open && (
        <span
          id={id}
          role="note"
          className={`absolute ${alignRight ? '-right-1' : '-left-1'} top-full z-50 mt-1 w-64 max-w-[80vw] rounded-xl bg-[#1C2321] px-3 py-2.5 text-xs font-normal normal-case tracking-normal leading-relaxed text-white shadow-lg text-left`}
        >
          {children}
        </span>
      )}
    </span>
  );
}

/** Intitulé de champ + bulle d'aide facultative. */
export function FieldLabel({ htmlFor, children, help }: { htmlFor?: string; children: ReactNode; help?: ReactNode }) {
  return (
    <div className="mb-1">
      <label htmlFor={htmlFor} className="text-sm font-medium text-gray-700">{children}</label>
      {help && (
        <span className="ml-1">
          <HelpTip>{help}</HelpTip>
        </span>
      )}
    </div>
  );
}

/**
 * Encadré « Ce que vous avez à faire ici » en haut d'un écran : quelques étapes numérotées, en clair.
 * Repliable ; le choix est retenu sur l'appareil (clé `storageKey`).
 */
export function StepGuide({ storageKey, title = 'Ce que vous avez à faire ici', steps }: { storageKey: string; title?: string; steps: ReactNode[] }) {
  const key = `guide:${storageKey}`;
  const [open, setOpen] = useState(() => {
    try {
      return localStorage.getItem(key) !== 'closed';
    } catch {
      return true;
    }
  });
  const toggle = () => {
    setOpen((v) => {
      try {
        localStorage.setItem(key, v ? 'closed' : 'open');
      } catch {
        /* stockage indisponible : sans conséquence */
      }
      return !v;
    });
  };
  return (
    <div className="rounded-2xl border border-[#0E4D3F]/20 bg-[#E3EEE9]/60" data-testid="step-guide">
      <button type="button" onClick={toggle} aria-expanded={open} className="w-full flex items-center gap-2 px-4 py-3 text-left">
        <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-[#0E4D3F] text-white text-xs font-bold flex-shrink-0">i</span>
        <span className="flex-1 text-sm font-semibold text-[#0E4D3F]">{title}</span>
        <span className="text-xs font-medium text-[#0E4D3F]">{open ? 'Masquer' : 'Afficher'}</span>
      </button>
      {open && (
        <ol className="px-4 pb-4 space-y-2">
          {steps.map((step, index) => (
            <li key={index} className="flex gap-3 text-sm text-[#1C2321]">
              <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-white border border-[#0E4D3F]/30 text-[#0E4D3F] text-xs font-bold flex-shrink-0">{index + 1}</span>
              <span className="pt-0.5">{step}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
