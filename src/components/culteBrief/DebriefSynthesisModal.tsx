import { useEffect, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { DEBRIEF_QUESTIONS } from '../../data/culteGuide';
import type { DebriefContent } from '../../types/culteBrief.types';
import { ACTION_PRIORITY_LABELS } from '../../types/culteBrief.types';
import type { DebriefSynthesis, SuggestedAction } from '../../services/assistant.service';
import { ASSISTANT_NAME } from '../../lib/assistant';
import { Pill, primaryBtn, secondaryBtn } from './ui';

type GeneralKey = keyof DebriefContent;

const FIELDS: { key: GeneralKey; label: string }[] = [
  ...DEBRIEF_QUESTIONS.map((q) => ({ key: q.key as GeneralKey, label: q.label })),
  { key: 'arbitration', label: 'Points nécessitant un arbitrage' },
  { key: 'conclusion', label: 'Conclusion' },
];

interface Props {
  synthesis: DebriefSynthesis | null;
  current: DebriefContent;
  /** Échéance proposée pour une action, en date ISO. */
  dueDateFor: (days: number) => string;
  onClose: () => void;
  onApply: (fields: Partial<DebriefContent>, actions: SuggestedAction[]) => Promise<void>;
}

/**
 * Relecture de la proposition d'Amos : rien n'est gardé sans être coché. Les réponses cochées remplissent
 * le débrief général (à enregistrer ensuite), les actions cochées sont ajoutées au plan.
 */
export function DebriefSynthesisModal({ synthesis, current, dueDateFor, onClose, onApply }: Props) {
  const [fields, setFields] = useState<Record<string, boolean>>({});
  const [actions, setActions] = useState<Record<number, boolean>>({});
  const [applying, setApplying] = useState(false);

  // Par défaut : les champs encore vides sont cochés ; une réponse déjà écrite n'est jamais remplacée sans le vouloir
  useEffect(() => {
    if (!synthesis) return;
    setFields(Object.fromEntries(FIELDS.map((f) => [f.key, !!synthesis[f.key]?.trim() && !current[f.key]?.trim()])));
    setActions(Object.fromEntries(synthesis.actions.map((_, i) => [i, true])));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [synthesis]);

  if (!synthesis) return null;

  const proposed = FIELDS.filter((f) => synthesis[f.key]?.trim());
  const chosenFields = proposed.filter((f) => fields[f.key]);
  const chosenActions = synthesis.actions.filter((_, i) => actions[i]);

  const apply = async () => {
    setApplying(true);
    try {
      await onApply(Object.fromEntries(chosenFields.map((f) => [f.key, synthesis[f.key]])) as Partial<DebriefContent>, chosenActions);
    } finally {
      setApplying(false);
    }
  };

  return (
    <Modal isOpen onClose={onClose} title={`Proposition d'${ASSISTANT_NAME}`}>
      <div className="p-4 sm:p-6 space-y-5 overflow-y-auto flex-1" data-testid="debrief-synthesis">
        <div className="flex gap-3 rounded-xl bg-[#E3EEE9]/60 border border-[#0E4D3F]/20 p-3 text-sm text-[#1C2321]">
          <Sparkles className="w-5 h-5 text-[#0E4D3F] flex-shrink-0 mt-0.5" aria-hidden="true" />
          <p>
            {ASSISTANT_NAME} a lu les fiches des départements et le contrôle. <strong>Relisez</strong> et décochez ce que vous ne voulez pas
            garder : vous pourrez tout modifier ensuite. Une IA peut se tromper.
          </p>
        </div>

        <section className="space-y-2">
          <h3 className="text-sm font-semibold text-[#1C2321]">Débrief général</h3>
          {proposed.length === 0 && <p className="text-sm text-[#5B6461]">Aucune réponse proposée.</p>}
          {proposed.map((f) => {
            const replaces = !!current[f.key]?.trim();
            return (
              <label key={f.key} className={`flex gap-3 rounded-xl border p-3 cursor-pointer ${fields[f.key] ? 'border-[#0E4D3F]/40 bg-white' : 'border-[#E7E1D6] bg-[#FAF7F1]'}`}>
                <input
                  type="checkbox"
                  checked={!!fields[f.key]}
                  onChange={(e) => setFields((prev) => ({ ...prev, [f.key]: e.target.checked }))}
                  className="mt-1 w-5 h-5 rounded border-gray-300 text-[#0E4D3F] focus:ring-[#0E4D3F] flex-shrink-0"
                />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-[#1C2321]">{f.label}</span>
                  {replaces && <span className="block text-xs font-medium text-[#8A5A0B] mt-0.5">Remplacera la réponse déjà écrite</span>}
                  <span className="block mt-1 text-sm text-[#3F4744] whitespace-pre-line">{synthesis[f.key]}</span>
                </span>
              </label>
            );
          })}
        </section>

        <section className="space-y-2">
          <h3 className="text-sm font-semibold text-[#1C2321]">Actions à ajouter au plan</h3>
          {synthesis.actions.length === 0 && <p className="text-sm text-[#5B6461]">Aucune nouvelle action proposée.</p>}
          {synthesis.actions.map((a, i) => (
            <label key={i} className={`flex gap-3 rounded-xl border p-3 cursor-pointer ${actions[i] ? 'border-[#0E4D3F]/40 bg-white' : 'border-[#E7E1D6] bg-[#FAF7F1]'}`}>
              <input
                type="checkbox"
                checked={!!actions[i]}
                onChange={(e) => setActions((prev) => ({ ...prev, [i]: e.target.checked }))}
                className="mt-1 w-5 h-5 rounded border-gray-300 text-[#0E4D3F] focus:ring-[#0E4D3F] flex-shrink-0"
              />
              <span className="min-w-0 flex-1 space-y-1">
                <span className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-semibold uppercase tracking-[0.08em] text-[#5B6461]">{a.departmentName}</span>
                  {a.priority === 'high' && <Pill tone="red">Priorité {ACTION_PRIORITY_LABELS.high.toLowerCase()}</Pill>}
                  {a.needsArbitration && <Pill tone="amber">À arbitrer</Pill>}
                </span>
                <span className="block text-sm font-semibold text-[#1C2321]">{a.decision || a.description}</span>
                {a.decision && a.description && <span className="block text-sm text-[#5B6461]">Constat : {a.description}</span>}
                <span className="block text-xs text-[#5B6461]">
                  Échéance proposée : {new Date(`${dueDateFor(a.dueInDays)}T00:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })} · responsable à
                  choisir ensuite
                </span>
              </span>
            </label>
          ))}
        </section>

        <div className="flex flex-col-reverse sm:flex-row gap-3 pt-1">
          <button type="button" onClick={onClose} className={`${secondaryBtn} sm:flex-1`}>Annuler</button>
          <button
            type="button"
            onClick={apply}
            disabled={applying || (chosenFields.length === 0 && chosenActions.length === 0)}
            className={`${primaryBtn} sm:flex-1`}
          >
            {applying ? 'En cours…' : 'Utiliser la sélection'}
          </button>
        </div>
        <p className="text-xs text-[#5B6461]">
          Les réponses cochées remplissent le débrief général : pensez ensuite à appuyer sur « Enregistrer ». Les actions cochées sont ajoutées
          au plan tout de suite.
        </p>
      </div>
    </Modal>
  );
}
