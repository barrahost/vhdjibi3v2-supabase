import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AlertCircle, CheckCircle2, MoreHorizontal, Pencil, Play, RotateCcw, Trash2, XCircle } from 'lucide-react';
import toast from 'react-hot-toast';
import { formatDateFr } from '../../lib/culteTiming';
import { useConfirmModal } from '../../hooks/useConfirmModal';
import { CulteActionService, isOverdue } from '../../services/culteAction.service';
import {
  ACTION_SOURCE_LABELS,
  ACTION_STATUS_LABELS,
  actionTitle,
  isActionClosed,
  type ActionStatus,
  type CulteAction,
} from '../../types/culteBrief.types';
import { ConfirmModal } from '../ui/ConfirmModal';
import { Pill } from './ui';

interface ActionListProps {
  actions: CulteAction[];
  actor: { id: string | null; name: string };
  /** Peut-il modifier/supprimer cette action ? (responsable, direction, département concerné) */
  canManage: (action: CulteAction) => boolean;
  onEdit: (action: CulteAction) => void;
  onChanged: (updated?: CulteAction, removedId?: string) => void;
  /** Libellé du culte d'origine, si connu (id de culte → texte). */
  eventLabels?: Record<string, string>;
}

const STATUS_TONE: Record<ActionStatus, 'gray' | 'blue' | 'green' | 'amber'> = {
  todo: 'gray',
  in_progress: 'blue',
  done: 'green',
  dropped: 'amber',
};

export function ActionList({ actions, actor, canManage, onEdit, onChanged, eventLabels }: ActionListProps) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const { confirm, confirmModalProps } = useConfirmModal();

  const changeStatus = async (action: CulteAction, status: ActionStatus) => {
    setBusyId(action.id);
    try {
      const updated = await CulteActionService.setStatus(action.id, status, actor);
      onChanged(updated);
    } catch (error: any) {
      toast.error(error?.message || 'Erreur lors de la mise à jour');
    } finally {
      setBusyId(null);
    }
  };

  const remove = async (action: CulteAction) => {
    if (!(await confirm('Supprimer définitivement cette action ?', { title: "Supprimer l'action", confirmLabel: 'Supprimer' }))) return;
    setBusyId(action.id);
    try {
      await CulteActionService.remove(action.id);
      onChanged(undefined, action.id);
    } catch (error: any) {
      toast.error(error?.message || 'Erreur lors de la suppression');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <>
      <ul className="space-y-3">
        {actions.map((action) => {
          const closed = isActionClosed(action.status);
          const overdue = isOverdue(action);
          const editable = canManage(action);
          const busy = busyId === action.id;
          const title = actionTitle(action);
          const context = action.decision && action.description !== action.decision ? action.description : null;
          const origin = `${ACTION_SOURCE_LABELS[action.source]}${action.eventId && eventLabels?.[action.eventId] ? ` · ${eventLabels[action.eventId]}` : ''}`;
          const menu: MenuItem[] = editable
            ? [
                ...(action.status === 'todo' ? [{ label: 'Abandonner', icon: <XCircle className="w-4 h-4" />, onClick: () => changeStatus(action, 'dropped') }] : []),
                { label: 'Modifier', icon: <Pencil className="w-4 h-4" />, onClick: () => onEdit(action) },
                { label: 'Supprimer', icon: <Trash2 className="w-4 h-4" />, onClick: () => remove(action), danger: true },
              ]
            : [];
          return (
            <li
              key={action.id}
              data-testid="action-card"
              className={`bg-white rounded-2xl border border-[#E7E1D6] p-4 sm:p-5 shadow-[0_1px_2px_rgba(28,35,33,0.04)] ${closed ? 'opacity-75' : ''}`}
            >
              {/* Département et statuts (l'urgence passe par le badge daté, plus par une bordure rouge) */}
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold uppercase tracking-[0.08em] text-[#5B6461]">{action.departmentName}</span>
                <Pill tone={STATUS_TONE[action.status]}>{ACTION_STATUS_LABELS[action.status]}</Pill>
                {overdue && action.dueDate && <Pill tone="red">En retard · {shortDate(action.dueDate)}</Pill>}
                {!overdue && !closed && action.dueDate && <Pill tone="gray">Avant le {shortDate(action.dueDate)}</Pill>}
                {action.priority === 'high' && !closed && <Pill tone="red">Priorité haute</Pill>}
                {action.needsArbitration && !closed && <Pill tone="amber"><AlertCircle className="w-3 h-3" /> À arbitrer</Pill>}
              </div>

              <h3 className={`mt-2.5 text-base sm:text-lg font-semibold text-[#1C2321] leading-snug ${closed ? 'line-through decoration-gray-400' : ''}`}>{title}</h3>
              {(context || action.cause) && (
                <p className="mt-1 text-sm text-[#5B6461] leading-relaxed">
                  {context && <>Constat : {context}</>}
                  {context && action.cause && <br />}
                  {action.cause && <>Cause : {action.cause}</>}
                </p>
              )}
              <p className="mt-1 text-xs text-[#5B6461]">{origin}{!action.dueDate && !closed ? ' · sans échéance' : ''}</p>

              <div className="mt-3 flex items-center gap-2.5 text-sm text-[#3F4744]">
                {action.responsibleName ? (
                  <>
                    <span className="w-7 h-7 rounded-full bg-[#E3EEE9] text-[#0E4D3F] text-xs font-semibold inline-flex items-center justify-center flex-shrink-0" aria-hidden="true">
                      {initials(action.responsibleName)}
                    </span>
                    {action.responsibleName}
                  </>
                ) : (
                  <span className="text-[#5B6461]">Pas de responsable</span>
                )}
              </div>

              {editable && (
                <div className="mt-4 pt-4 border-t border-[#EFEAE0] flex flex-wrap items-center gap-2">
                  {!closed && (
                    <button type="button" disabled={busy} onClick={() => changeStatus(action, 'done')} className="inline-flex items-center gap-1.5 min-h-[44px] px-4 text-sm font-semibold text-white bg-[#0E4D3F] hover:bg-[#0A3A30] rounded-xl disabled:opacity-50">
                      <CheckCircle2 className="w-4 h-4" /> Terminer
                    </button>
                  )}
                  {action.status === 'todo' && (
                    <button type="button" disabled={busy} onClick={() => changeStatus(action, 'in_progress')} className="inline-flex items-center gap-1.5 min-h-[44px] px-4 text-sm font-semibold text-[#0E4D3F] bg-white border-[1.5px] border-[#0E4D3F] hover:bg-[#E3EEE9] rounded-xl disabled:opacity-50">
                      <Play className="w-4 h-4" /> Démarrer
                    </button>
                  )}
                  {action.status === 'in_progress' && (
                    <button type="button" disabled={busy} onClick={() => changeStatus(action, 'dropped')} className="inline-flex items-center gap-1.5 min-h-[44px] px-4 text-sm font-semibold text-[#3F4744] bg-[#F1EEE8] hover:bg-[#E7E1D6] rounded-xl disabled:opacity-50">
                      Abandonner
                    </button>
                  )}
                  {closed && (
                    <button type="button" disabled={busy} onClick={() => changeStatus(action, 'todo')} className="inline-flex items-center gap-1.5 min-h-[44px] px-4 text-sm font-semibold text-[#3F4744] bg-[#F1EEE8] hover:bg-[#E7E1D6] rounded-xl disabled:opacity-50">
                      <RotateCcw className="w-4 h-4" /> Rouvrir
                    </button>
                  )}
                  <span className="flex-grow" />
                  <MoreMenu items={menu} disabled={busy} label={`Plus d'options pour « ${title} »`} />
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <ConfirmModal {...confirmModalProps} />
    </>
  );
}

interface MenuItem {
  label: string;
  icon: ReactNode;
  onClick: () => void;
  danger?: boolean;
}

/** Menu « ⋯ » : les actions rares (modifier, supprimer…) quittent la carte. */
function MoreMenu({ items, disabled, label }: { items: MenuItem[]; disabled?: boolean; label: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | TouchEvent) => {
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
  if (items.length === 0) return null;
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
        className="w-11 h-11 inline-flex items-center justify-center rounded-xl text-[#5B6461] hover:bg-[#F1EEE8] disabled:opacity-50"
      >
        <MoreHorizontal className="w-5 h-5" />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 bottom-full mb-1 z-20 min-w-[180px] bg-white border border-[#E7E1D6] rounded-xl shadow-lg py-1">
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                item.onClick();
              }}
              className={`w-full flex items-center gap-2.5 px-4 min-h-[44px] text-sm text-left hover:bg-[#FAF7F1] ${item.danger ? 'text-[#B42318]' : 'text-[#1C2321]'}`}
            >
              {item.icon}
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** « 17 oct. » */
function shortDate(iso: string) {
  const d = new Date(`${iso}T00:00:00`);
  return Number.isNaN(d.getTime()) ? formatDateFr(iso) : d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');
}
