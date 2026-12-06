import { useCallback, useEffect, useState } from 'react';
import { readExtraPoints, withExtraPoints } from '../../lib/reportExtraPoints';
import toast from 'react-hot-toast';
import { Clock } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { useAuth } from '../../contexts/AuthContext';
import { CulteReportService } from '../../services/culteReport.service';
import { CulteActionService } from '../../services/culteAction.service';
import type { CulteReport, SonoReportData } from '../../types/culteReport.types';
import { CulteReportFields } from './CulteReportFields';
import {
  CulteReportFormValues,
  buildCulteReportData,
  sonoMissingPoints,
  sonoProblemActionLines,
  sonoProblemsWithoutNote,
  valuesFromExistingData,
} from '../../utils/culteReportFormHelpers';

const frDate = (iso: string) =>
  new Date(`${iso.slice(0, 10)}T00:00:00`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });

/** Rapport Com & Sono envoyé le jour même : la partie « Après le culte » reste à compléter. */
export function isSonoAfterPending(r: CulteReport): boolean {
  return r.reportType === 'sono' && !!(r.data as SonoReportData)?.afterPending;
}

interface SonoAfterPendingProps {
  /** Rapports déjà chargés par la page ; sinon le bloc charge lui-même les rapports Sono */
  reports?: CulteReport[];
  onChanged?: () => void;
}

/** Liste des rapports Sono dont « Après le culte » reste à compléter, avec le formulaire pour le faire. */
export default function SonoAfterPending({ reports, onChanged }: SonoAfterPendingProps) {
  const [loaded, setLoaded] = useState<CulteReport[]>([]);
  const [editing, setEditing] = useState<CulteReport | null>(null);

  const load = useCallback(async () => {
    if (reports) return;
    try {
      setLoaded(await CulteReportService.getHistory({ reportType: 'sono' }));
    } catch (error) {
      console.error('Error loading sono reports:', error);
    }
  }, [reports]);
  useEffect(() => { load(); }, [load]);

  const pending = (reports ?? loaded).filter(isSonoAfterPending);
  if (pending.length === 0) return null;

  return (
    <>
      <div className="rounded-[20px] border border-[#E9D3A6] bg-[#FBF1DC] p-4 space-y-3">
        <div className="flex items-center gap-2 text-[#8A5A0B]">
          <Clock className="h-5 w-5 flex-shrink-0" />
          <p className="font-semibold text-sm">« Après le culte » à compléter</p>
        </div>
        <p className="text-xs text-[#8A5A0B]">Habillage des photos, replay audio et archivage sur le NAS.</p>
        <ul className="space-y-2">
          {pending.map((r) => (
            <li key={r.id} className="flex items-center justify-between gap-3 rounded-xl bg-white px-3 py-2">
              <span className="text-sm text-[#1C2321] min-w-0">
                <span className="capitalize">{frDate(r.serviceDate)}</span>
                {r.meetingTypeName && <span className="block text-xs text-[#5B6461] truncate">{r.meetingTypeName}</span>}
              </span>
              <button
                type="button"
                onClick={() => setEditing(r)}
                className="flex-shrink-0 px-3 py-1.5 text-sm font-medium text-white bg-[#0E4D3F] hover:bg-[#0A3A30] rounded-lg"
              >
                Compléter
              </button>
            </li>
          ))}
        </ul>
      </div>
      {editing && (
        <CompleteAfterModal
          report={editing}
          onClose={() => setEditing(null)}
          onDone={() => { setEditing(null); load(); onChanged?.(); }}
        />
      )}
    </>
  );
}

function CompleteAfterModal({ report, onClose, onDone }: { report: CulteReport; onClose: () => void; onDone: () => void }) {
  const { user } = useAuth();
  const [values, setValues] = useState<CulteReportFormValues>(() => ({ ...valuesFromExistingData('sono', report.data), sonoAfterPending: false }));
  const [saving, setSaving] = useState(false);

  const handleChange = <K extends keyof CulteReportFormValues>(key: K, value: CulteReportFormValues[K]) =>
    setValues((prev) => ({ ...prev, [key]: value }));

  const save = async () => {
    const missing = sonoMissingPoints(values, null, 'sonoAfter');
    if (missing.length > 0) {
      toast.error(`Cochez chaque point. Reste${missing.length > 1 ? 'nt' : ''} : ${missing.join(', ')}.`, { duration: 6000 });
      return;
    }
    const unexplained = sonoProblemsWithoutNote(values, 'sonoAfter');
    if (unexplained.length > 0) {
      toast.error(`Dites en quelques mots ce qui s'est passé : ${unexplained.join(', ')}.`, { duration: 6000 });
      return;
    }
    setSaving(true);
    try {
      const built = buildCulteReportData('sono', values);
      if (!built) throw new Error('Rapport invalide');
      const data = withExtraPoints(built, readExtraPoints(report.data)); // les points supplémentaires sont conservés
      await CulteReportService.updateReport(report.id, { data });
      let actions = 0;
      if (report.eventId) {
        try {
          actions = await CulteActionService.createNeedsFromLines(
            {
              eventId: report.eventId,
              reportId: report.id,
              departmentName: report.departmentName,
              text: sonoProblemActionLines(values, 'sonoAfter').join('\n'),
              source: 'rapport',
              priority: 'high',
            },
            { id: user?.id || null, name: user?.fullName || 'Inconnu' }
          );
        } catch (actionError) {
          console.error('Error creating sono problem actions:', actionError);
        }
      }
      toast.success(actions > 0 ? `Rapport complété. ${actions} problème${actions > 1 ? 's' : ''} ajouté${actions > 1 ? 's' : ''} au plan d'actions.` : 'Rapport complété, merci !');
      onDone();
    } catch (error: any) {
      toast.error(`Le rapport n'a pas été complété. Réessayez.${error?.message ? ` (Détail : ${error.message})` : ''}`, { duration: 10000 });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen onClose={onClose} title={`Après le culte — ${frDate(report.serviceDate)}`}>
      <div className="p-4 sm:p-6 space-y-4 overflow-y-auto flex-1">
        <CulteReportFields reportType="sono" values={values} onChange={handleChange} sonoSection="after" />
      </div>
      <div className="flex justify-between gap-3 px-4 sm:px-6 py-3 border-t border-gray-100">
        <button type="button" onClick={onClose} className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50">
          Plus tard
        </button>
        <button
          type="button"
          onClick={save}
          disabled={saving}
          className="px-4 py-2 text-sm font-medium text-white bg-[#0E4D3F] hover:bg-[#0E4D3F]/90 rounded-lg disabled:opacity-50"
        >
          {saving ? 'Enregistrement...' : 'Enregistrer'}
        </button>
      </div>
    </Modal>
  );
}
