import { Check, ClipboardList, Lightbulb, MessageSquare, Plus, StickyNote, Trash2, X } from 'lucide-react';
import { EXTRA_POINT_KINDS, extraPointLabel, isActionPoint, newExtraPoint, readExtraPoints, type ExtraPoint, type ExtraPointKind } from '../../lib/reportExtraPoints';
import type { Assignee } from '../../hooks/useDepartmentAssignees';

const KIND_ICON: Record<ExtraPointKind, JSX.Element> = {
  point: <Check className="w-3.5 h-3.5" />,
  action: <ClipboardList className="w-3.5 h-3.5" />,
  remarque: <StickyNote className="w-3.5 h-3.5" />,
  suggestion: <Lightbulb className="w-3.5 h-3.5" />,
  commentaire: <MessageSquare className="w-3.5 h-3.5" />,
};

const inputCls = 'w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-[#0E4D3F] focus:outline-none focus:ring-1 focus:ring-[#0E4D3F]';

/** Saisie des points supplémentaires (formulaire du rapport, modification). */
export function ExtraPointsEditor({ points, onChange, assignees = [] }: { points: ExtraPoint[]; onChange: (points: ExtraPoint[]) => void; assignees?: Assignee[] }) {
  const update = (id: string, patch: Partial<ExtraPoint>) => onChange(points.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  const remove = (id: string) => onChange(points.filter((p) => p.id !== id));

  return (
    <section className="space-y-3 rounded-xl border border-dashed border-[#0E4D3F]/40 bg-[#F7F5F0] p-4" data-testid="extra-points">
      <div>
        <h3 className="text-sm font-semibold text-[#1C2321]">Points supplémentaires</h3>
        <p className="text-xs text-gray-500 mt-0.5">
          Un point vérifié qui n'est pas dans la liste, une action à mener, une remarque, une suggestion… Ajoutez-en autant que nécessaire.
          Une action ou un point « Non OK » est suivi dans le plan d'actions, avec la personne qui s'en occupe et le délai.
        </p>
      </div>

      {points.map((p, index) => {
        const placeholder = EXTRA_POINT_KINDS.find((k) => k.kind === p.kind)?.placeholder;
        return (
          <div key={p.id} className="rounded-lg border border-gray-200 bg-white p-3 space-y-2" data-testid="extra-point">
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={`Type du point ${index + 1}`}>
              {EXTRA_POINT_KINDS.map(({ kind, label }) => (
                <button
                  key={kind}
                  type="button"
                  aria-pressed={p.kind === kind}
                  onClick={() => update(p.id, { kind, status: kind === 'point' ? p.status : undefined })}
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium ${
                    p.kind === kind ? 'bg-[#0E4D3F] text-white border-[#0E4D3F]' : 'bg-white text-gray-600 border-gray-300 hover:border-[#0E4D3F]/50'
                  }`}
                >
                  {KIND_ICON[kind]} {label}
                </button>
              ))}
              <button type="button" onClick={() => remove(p.id)} className="ml-auto p-1.5 text-gray-400 hover:text-red-600" aria-label="Retirer ce point">
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={p.text}
                onChange={(e) => update(p.id, { text: e.target.value })}
                placeholder={placeholder}
                aria-label={`${extraPointLabel(p.kind)} ${index + 1}`}
                className={`${inputCls} flex-1 min-w-[12rem]`}
              />
              {p.kind === 'point' && (
                <div className="flex gap-1.5" role="group" aria-label={`Statut du point ${index + 1}`}>
                  <button
                    type="button"
                    aria-pressed={p.status === 'OK'}
                    onClick={() => update(p.id, { status: p.status === 'OK' ? undefined : 'OK' })}
                    className={`inline-flex items-center gap-1 rounded-md border px-3 py-2 text-xs font-semibold ${
                      p.status === 'OK' ? 'bg-green-600 border-green-600 text-white' : 'bg-white border-gray-300 text-gray-600'
                    }`}
                  >
                    <Check className="w-3.5 h-3.5" /> OK
                  </button>
                  <button
                    type="button"
                    aria-pressed={p.status === 'NOK'}
                    onClick={() => update(p.id, { status: p.status === 'NOK' ? undefined : 'NOK' })}
                    className={`inline-flex items-center gap-1 rounded-md border px-3 py-2 text-xs font-semibold ${
                      p.status === 'NOK' ? 'bg-red-600 border-red-600 text-white' : 'bg-white border-gray-300 text-gray-600'
                    }`}
                  >
                    <X className="w-3.5 h-3.5" /> Non OK
                  </button>
                </div>
              )}
            </div>
            {isActionPoint(p) && (
              <div className="grid gap-2 sm:grid-cols-2" data-testid="extra-point-assign">
                <label className="text-xs text-gray-600">
                  Qui s'en occupe{p.kind === 'action' ? ' *' : ''}
                  {assignees.length > 0 ? (
                    <select
                      value={p.responsibleId ?? ''}
                      onChange={(e) => {
                        const person = assignees.find((a) => a.id === e.target.value);
                        update(p.id, { responsibleId: person?.id ?? null, responsibleName: person?.name ?? null });
                      }}
                      aria-label={`Responsable du point ${index + 1}`}
                      className={`${inputCls} mt-1`}
                    >
                      <option value="">— Choisir —</option>
                      {assignees.map((a) => (
                        <option key={a.id} value={a.id}>{a.name}</option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      value={p.responsibleName ?? ''}
                      onChange={(e) => update(p.id, { responsibleId: null, responsibleName: e.target.value })}
                      placeholder="Nom de la personne"
                      aria-label={`Responsable du point ${index + 1}`}
                      className={`${inputCls} mt-1`}
                    />
                  )}
                </label>
                <label className="text-xs text-gray-600">
                  Pour quand{p.kind === 'action' ? ' *' : ''}
                  <input
                    type="date"
                    value={p.dueDate ?? ''}
                    min={new Date().toISOString().slice(0, 10)}
                    onChange={(e) => update(p.id, { dueDate: e.target.value || null })}
                    aria-label={`Échéance du point ${index + 1}`}
                    className={`${inputCls} mt-1`}
                  />
                </label>
              </div>
            )}
            {(p.kind === 'point' && p.status === 'NOK') || p.comment !== undefined ? (
              <textarea
                rows={2}
                value={p.comment ?? ''}
                onChange={(e) => update(p.id, { comment: e.target.value })}
                placeholder={p.status === 'NOK' ? 'Ce qui s’est passé, ce qu’il faut faire' : 'Précision (facultatif)'}
                aria-label={`Précision du point ${index + 1}`}
                className={inputCls}
              />
            ) : (
              <button type="button" onClick={() => update(p.id, { comment: '' })} className="text-xs text-[#0E4D3F] hover:underline">
                + Ajouter une précision
              </button>
            )}
          </div>
        );
      })}

      <button
        type="button"
        onClick={() => onChange([...points, newExtraPoint()])}
        className="inline-flex items-center gap-1.5 rounded-lg border border-[#0E4D3F] bg-white px-3 py-2 text-sm font-medium text-[#0E4D3F] hover:bg-[#0E4D3F]/5"
      >
        <Plus className="w-4 h-4" /> Ajouter un point
      </button>
    </section>
  );
}

/** Affichage des points supplémentaires d'un rapport (aperçu). */
export function ExtraPointsView({ data }: { data: unknown }) {
  const points = readExtraPoints(data);
  if (points.length === 0) return null;
  return (
    <div className="space-y-2" data-testid="extra-points-view">
      <h3 className="text-sm font-semibold text-[#0E4D3F] uppercase tracking-wide">Points supplémentaires</h3>
      <ul className="space-y-2">
        {points.map((p) => (
          <li key={p.id} className="rounded-lg border border-gray-200 px-3 py-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-semibold uppercase text-gray-500">{extraPointLabel(p.kind)}</span>
              <span className="text-sm text-gray-900 flex-1">{p.text}</span>
              {p.status && (
                <span className={`text-xs font-semibold rounded-full px-2 py-0.5 ${p.status === 'OK' ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}`}>
                  {p.status === 'OK' ? 'OK' : 'Non OK'}
                </span>
              )}
            </div>
            {p.comment && <p className="text-sm text-gray-600 mt-1 whitespace-pre-wrap">{p.comment}</p>}
            {(p.responsibleName || p.dueDate) && (
              <p className="text-xs text-gray-500 mt-1">
                {p.responsibleName && <>→ {p.responsibleName}</>}
                {p.dueDate && <> · pour le {new Date(`${p.dueDate}T12:00:00`).toLocaleDateString('fr-FR')}</>}
              </p>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
