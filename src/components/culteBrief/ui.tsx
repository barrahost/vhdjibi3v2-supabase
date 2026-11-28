import type { ReactNode } from 'react';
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
