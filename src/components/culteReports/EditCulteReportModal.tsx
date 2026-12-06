import { useState, useEffect } from 'react';
import toast from 'react-hot-toast';
import { Modal } from '../ui/Modal';
import { CulteReport, CulteReportSpeaker, CULTE_REPORT_TYPE_LABELS } from '../../types/culteReport.types';
import { CulteReportFields } from './CulteReportFields';
import { ExtraPointsEditor } from './ExtraPointsEditor';
import { extraPointActions, extraPointsError, readExtraPoints, withExtraPoints, type ExtraPoint } from '../../lib/reportExtraPoints';
import { useDepartmentAssignees } from '../../hooks/useDepartmentAssignees';
import { CulteActionService } from '../../services/culteAction.service';
import { useAuth } from '../../contexts/AuthContext';
import { CulteReportFormValues, valuesFromExistingData, buildCulteReportData } from '../../utils/culteReportFormHelpers';
import { CulteReportService } from '../../services/culteReport.service';
import { SpeakerService } from '../../services/meetingTypeSpeaker.service';

interface EditCulteReportModalProps {
  report: CulteReport;
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

const inputCls = 'w-full px-3 py-2 border border-gray-300 rounded-md focus:ring-[#0E4D3F] focus:border-[#0E4D3F]';
const labelCls = 'block text-sm font-medium text-gray-700 mb-1';

export default function EditCulteReportModal({ report, isOpen, onClose, onSuccess }: EditCulteReportModalProps) {
  const [serviceDate, setServiceDate] = useState(report.serviceDate);
  const [notes, setNotes] = useState(report.notes || '');
  const [values, setValues] = useState<CulteReportFormValues>(() => valuesFromExistingData(report.reportType, report.data));
  const [extraPoints, setExtraPoints] = useState<ExtraPoint[]>(() => readExtraPoints(report.data));
  const assignees = useDepartmentAssignees(report.departmentId);
  const { user } = useAuth();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [speakers, setSpeakers] = useState<CulteReportSpeaker[]>([]);

  useEffect(() => {
    if (report.reportType === 'worship') SpeakerService.list().then(setSpeakers);
  }, [report.reportType]);

  const handleFieldChange = <K extends keyof CulteReportFormValues>(key: K, value: CulteReportFormValues[K]) => {
    setValues((prev) => ({ ...prev, [key]: value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      const extraError = extraPointsError(extraPoints);
      if (extraError) throw new Error(extraError);
      const built = buildCulteReportData(report.reportType, values);
      if (!built) throw new Error('Type de rapport inconnu');
      const data = withExtraPoints(built, extraPoints);

      await CulteReportService.updateReport(report.id, { data, notes: notes || undefined, serviceDate });
      // Actions ajoutées en modifiant le rapport : suivies dans le plan d'actions (sans doublon)
      if (report.eventId) {
        await CulteActionService.createFromReportPoints(
          { eventId: report.eventId, reportId: report.id, departmentName: report.departmentName },
          extraPointActions(extraPoints),
          { id: (user as any)?.id || null, name: (user as any)?.fullName || 'Inconnu' }
        ).catch((e) => console.error('Actions du rapport :', e));
      }

      toast.success('Rapport modifié avec succès');
      onSuccess?.();
      onClose();
    } catch (error: any) {
      console.error('Error updating culte report:', error);
      toast.error(error.message || 'Erreur lors de la modification du rapport');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={`Modifier — ${CULTE_REPORT_TYPE_LABELS[report.reportType]}`}>
      <form onSubmit={handleSubmit} className="p-6 space-y-6 overflow-y-auto flex-1">
        <div>
          <label className={labelCls}>Date du culte</label>
          <input type="date" required value={serviceDate} onChange={(e) => setServiceDate(e.target.value)} className={inputCls} />
        </div>

        {report.reportType === 'worship' && (
          <div>
            <label className={labelCls}>Orateur</label>
            <select value={values.speakerName} onChange={(e) => handleFieldChange('speakerName', e.target.value)} className={inputCls}>
              <option value="">Sélectionner un orateur</option>
              {speakers.map((sp) => (
                <option key={sp.id} value={sp.name}>{sp.name}</option>
              ))}
            </select>
          </div>
        )}

        {report.reportType === 'sono' && (
          <label className="flex items-start gap-2 rounded-xl bg-[#F7F5F0] px-3 py-2 text-sm text-[#1C2321]">
            <input type="checkbox" className="mt-0.5" checked={values.sonoAfterPending} onChange={(e) => handleFieldChange('sonoAfterPending', e.target.checked)} />
            <span>« Après le culte » sera complété plus tard</span>
          </label>
        )}
        <CulteReportFields reportType={report.reportType} values={values} onChange={handleFieldChange} sonoHideAfter={report.reportType === 'sono' && values.sonoAfterPending} />
        <ExtraPointsEditor points={extraPoints} onChange={setExtraPoints} assignees={assignees} />

        <div>
          <label className={labelCls}>Notes</label>
          <textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} className={inputCls} />
        </div>

        <div className="flex justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50"
          >
            Annuler
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            className="px-4 py-2 text-sm font-medium text-white bg-[#0E4D3F] hover:bg-[#0E4D3F]/90 rounded-lg disabled:opacity-50"
          >
            {isSubmitting ? 'Enregistrement...' : 'Enregistrer'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
