import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Modal } from '../ui/Modal';
import { CulteCockpitService } from '../../services/culteBrief.service';
import type { CulteEventInfo } from '../../types/culteBrief.types';
import { formatDayFr, shortServiceLabel } from '../../lib/culteTiming';

type Mode = 'time' | 'cancel';

const inputCls = 'w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-[#0E4D3F] focus:outline-none focus:ring-1 focus:ring-[#0E4D3F]';

/**
 * Culte exceptionnel (direction du culte) : horaire de ce jour-là (ex. culte unique à 9 h) ou annulation
 * (ex. le 2e culte quand il n'y a qu'un culte). Sans effet sur le programme récurrent des autres semaines.
 */
export function ExceptionalCulteModal({
  event,
  isOpen,
  onClose,
  onSaved,
  actor,
}: {
  event: CulteEventInfo;
  isOpen: boolean;
  onClose: () => void;
  onSaved: () => void;
  actor: { id: string | null; name: string | null };
}) {
  const [mode, setMode] = useState<Mode>(event.cancelled ? 'cancel' : 'time');
  const [start, setStart] = useState(event.startTime ?? '');
  const [end, setEnd] = useState(event.endTime ?? '');
  const [reason, setReason] = useState(event.cancelReason ?? '');
  const [saving, setSaving] = useState(false);
  const isException = !!event.cancelled || !!event.startTimeOverride || !!event.endTimeOverride;

  useEffect(() => {
    if (!isOpen) return;
    setMode(event.cancelled ? 'cancel' : 'time');
    setStart(event.startTime ?? '');
    setEnd(event.endTime ?? '');
    setReason(event.cancelReason ?? '');
  }, [isOpen, event]);

  const run = async (patch: Parameters<typeof CulteCockpitService.setException>[1], message: string) => {
    setSaving(true);
    try {
      await CulteCockpitService.setException(event.id, patch, actor);
      toast.success(message);
      onSaved();
      onClose();
    } catch (error: any) {
      toast.error(error?.message || "Erreur lors de l'enregistrement");
    } finally {
      setSaving(false);
    }
  };

  const save = () => {
    if (mode === 'time') {
      if (!start) return toast.error("Indiquez l'heure de début.");
      if (end && end <= start) return toast.error("L'heure de fin doit être après l'heure de début.");
      return run({ startTime: start, endTime: end || null, cancelled: false, cancelReason: null }, 'Horaire exceptionnel enregistré');
    }
    return run({ cancelled: true, cancelReason: reason || null }, `${shortServiceLabel(event.meetingTypeName)} annulé`);
  };

  const reset = () =>
    run({ startTime: null, endTime: null, cancelled: false, cancelReason: null }, 'Retour au programme habituel');

  const tab = (key: Mode, label: string) => (
    <button
      type="button"
      aria-pressed={mode === key}
      onClick={() => setMode(key)}
      className={`flex-1 rounded-lg px-3 py-2 text-sm font-semibold border ${
        mode === key ? 'bg-[#0E4D3F] text-white border-[#0E4D3F]' : 'bg-white text-gray-600 border-gray-300'
      }`}
    >
      {label}
    </button>
  );

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Culte exceptionnel">
      <div className="p-5 space-y-4" data-testid="exceptional-culte">
        <p className="text-sm text-gray-600">
          {event.meetingTypeName} — {formatDayFr(event.serviceDate)}. Ce changement ne vaut que pour ce jour-là : le programme des autres semaines ne change pas.
        </p>
        <div className="flex gap-2">
          {tab('time', "Changer l'horaire")}
          {tab('cancel', 'Annuler ce culte')}
        </div>

        {mode === 'time' ? (
          <div className="grid grid-cols-2 gap-3">
            <label className="text-sm text-gray-700">
              Début
              <input type="time" value={start} onChange={(e) => setStart(e.target.value)} aria-label="Heure de début" className={`${inputCls} mt-1`} />
            </label>
            <label className="text-sm text-gray-700">
              Fin (facultatif)
              <input type="time" value={end} onChange={(e) => setEnd(e.target.value)} aria-label="Heure de fin" className={`${inputCls} mt-1`} />
            </label>
            <p className="col-span-2 text-xs text-gray-500">
              Le brief, les notifications et le contrôle de préparation suivent ce nouvel horaire. Pensez aussi à mettre les heures du programme à jour dans le brief.
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            <label className="text-sm text-gray-700 block">
              Raison (facultatif)
              <input
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="ex : Culte unique à 9 h"
                aria-label="Raison de l'annulation"
                className={`${inputCls} mt-1`}
              />
            </label>
            <p className="text-xs text-gray-500">
              Un culte annulé n'est plus proposé dans les rapports, n'apparaît plus dans « Rapports à faire » ni dans les rappels de débrief. Il reste visible, barré, dans la liste des cultes : vous pourrez le rétablir.
            </p>
          </div>
        )}

        <div className="flex flex-wrap gap-2 justify-end pt-2">
          {isException && (
            <button type="button" onClick={reset} disabled={saving} className="mr-auto px-3 py-2 text-sm text-[#0E4D3F] hover:underline disabled:opacity-50">
              Revenir au programme habituel
            </button>
          )}
          <button type="button" onClick={onClose} className="px-4 py-2 text-sm rounded-lg border border-gray-300 bg-white text-gray-700">
            Fermer
          </button>
          <button
            type="button"
            onClick={save}
            disabled={saving}
            className={`px-4 py-2 text-sm font-semibold rounded-lg text-white disabled:opacity-50 ${mode === 'cancel' ? 'bg-red-600 hover:bg-red-700' : 'bg-[#0E4D3F] hover:bg-[#0A3A30]'}`}
          >
            {mode === 'cancel' ? 'Annuler ce culte' : 'Enregistrer'}
          </button>
        </div>
      </div>
    </Modal>
  );
}
