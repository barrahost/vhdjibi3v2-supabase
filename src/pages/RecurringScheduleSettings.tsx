import { useState, useEffect, useCallback } from 'react';
import toast from 'react-hot-toast';
import { CalendarRange, Pencil, Trash2, Plus } from 'lucide-react';
import { RecurringScheduleService } from '../services/culteEvent.service';
import { CulteRecurringSchedule, DayOfWeek, DAY_OF_WEEK_LABELS } from '../types/culteReport.types';
import { useConfirmModal } from '../hooks/useConfirmModal';
import { useCulteModule } from '../hooks/useCulteModule';
import { formatRangeFr, toHHMM } from '../lib/culteTiming';
import { ConfirmModal } from '../components/ui/ConfirmModal';
import { useAuth } from '../contexts/AuthContext';
import { useCulteAccess } from '../hooks/useCulteAccess';

const DAY_OPTIONS: DayOfWeek[] = [0, 1, 2, 3, 4, 5, 6];

export default function RecurringScheduleSettings() {
  const [items, setItems] = useState<CulteRecurringSchedule[]>([]);
  const [loading, setLoading] = useState(true);
  const [meetingTypeName, setMeetingTypeName] = useState('');
  const [dayOfWeek, setDayOfWeek] = useState<DayOfWeek>(0);
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const [briefEnabled, setBriefEnabled] = useState(false);
  const [isActive, setIsActive] = useState(true);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { confirm, confirmModalProps } = useConfirmModal();
  // Heure de fin et « Brief & contrôle » n'existent qu'une fois le SQL du module « Cultes » exécuté
  const { enabled: culteModule } = useCulteModule();
  // Mêmes règles que le menu : les responsables et assistants de département et les stagiaires n'y ont pas
  // accès, sauf la direction du culte (responsable « Gestion des cultes », pasteurs, administrateurs).
  const { user, userRole } = useAuth();
  const access = useCulteAccess();
  const profileTypes: string[] = (((user as any)?.businessProfiles || []) as any[]).map((p) => p?.type);
  const restricted = ['department_leader', 'pasteur_assistant', 'intern'].some((t) => userRole === t || profileTypes.includes(t));
  const allowed = access.isManager || !restricted;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setItems(await RecurringScheduleService.list());
    } catch (error) {
      console.error('Error loading recurring schedules:', error);
      toast.error('Erreur lors du chargement');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const resetForm = () => { setMeetingTypeName(''); setDayOfWeek(0); setStartTime(''); setEndTime(''); setBriefEnabled(false); setIsActive(true); setEditingId(null); };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!meetingTypeName.trim()) {
      toast.error('Le type de rencontre est obligatoire');
      return;
    }
    if (culteModule && startTime && endTime && endTime <= startTime) {
      toast.error("L'heure de fin doit être après l'heure de début");
      return;
    }
    setIsSubmitting(true);
    try {
      const extras = culteModule ? { endTime: endTime || null, briefEnabled } : undefined;
      if (editingId) {
        await RecurringScheduleService.update(editingId, meetingTypeName, dayOfWeek, isActive, startTime || null, extras);
        toast.success('Programme modifié');
      } else {
        await RecurringScheduleService.create(meetingTypeName, dayOfWeek, startTime || null, extras);
        toast.success('Programme ajouté');
      }
      resetForm();
      load();
    } catch (error: any) {
      toast.error(error.message || "Erreur lors de l'enregistrement");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleEdit = (item: CulteRecurringSchedule) => {
    setEditingId(item.id); setMeetingTypeName(item.meetingTypeName); setDayOfWeek(item.dayOfWeek); setStartTime(toHHMM(item.startTime) || ''); setEndTime(toHHMM(item.endTime) || ''); setBriefEnabled(item.briefEnabled); setIsActive(item.isActive);
  };

  const handleDelete = async (id: string) => {
    if (await confirm('Supprimer cette entrée du programme récurrent ?')) {
      try {
        await RecurringScheduleService.remove(id);
        toast.success('Entrée supprimée');
        load();
      } catch (error: any) {
        toast.error(error.message || 'Erreur lors de la suppression');
      }
    }
  };

  if (access.loading) return <div className="text-center py-10 text-sm text-gray-500">Chargement…</div>;
  if (!allowed) {
    return (
      <div className="bg-white rounded-xl border border-dashed border-gray-300 p-8 text-center text-sm text-gray-500">
        Seuls les responsables du culte, les pasteurs et les administrateurs peuvent modifier le programme récurrent.
      </div>
    );
  }

  return (
    <div className="space-y-4 sm:space-y-6">
      <div>
        <h1 className="text-lg sm:text-2xl font-bold text-gray-900 flex items-center gap-2">
          <CalendarRange className="w-6 h-6 text-[#0E4D3F]" /> Programme récurrent
        </h1>
        <p className="text-sm text-gray-500 mt-1">
          Les cultes listés ici sont créés automatiquement chaque semaine (le jour indiqué), pour que les responsables de département puissent y rattacher leur rapport sans attendre "Gestion des Cultes".
        </p>
      </div>

      <form onSubmit={handleSubmit} className="bg-white p-6 rounded-lg shadow-sm border space-y-4">
        <h2 className="text-sm font-semibold text-gray-700">{editingId ? 'Modifier' : 'Ajouter'} une entrée récurrente</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Type de rencontre</label>
            <input type="text" required value={meetingTypeName} onChange={(e) => setMeetingTypeName(e.target.value)} placeholder="ex: Rendez-Vous des Champions" className="w-full px-3 py-2 border border-gray-300 rounded-md focus:ring-[#0E4D3F] focus:border-[#0E4D3F]" />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Jour de la semaine</label>
            <select value={dayOfWeek} onChange={(e) => setDayOfWeek(Number(e.target.value) as DayOfWeek)} className="w-full px-3 py-2 border border-gray-300 rounded-md focus:ring-[#0E4D3F] focus:border-[#0E4D3F]">
              {DAY_OPTIONS.map((d) => <option key={d} value={d}>{DAY_OF_WEEK_LABELS[d]}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Heure de début (optionnel)</label>
            <input type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} className="w-full px-3 py-2 border border-gray-300 rounded-md focus:ring-[#0E4D3F] focus:border-[#0E4D3F]" />
            <p className="mt-1 text-xs text-gray-400">Utilisée pour les liens de réception d'âmes ADN (disponibles 30 min après ce début).</p>
          </div>
          {culteModule && (
            <div>
              <label htmlFor="schedule-end-time" className="block text-sm font-medium text-gray-700 mb-1">Heure de fin (optionnel)</label>
              <input id="schedule-end-time" type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} className="w-full px-3 py-2 border border-gray-300 rounded-md focus:ring-[#0E4D3F] focus:border-[#0E4D3F]" />
              <p className="mt-1 text-xs text-gray-400">Sert à proposer le « point entre les deux cultes » (de la fin du 1er culte au début du 2e).</p>
            </div>
          )}
        </div>
        {culteModule && (
          <label className="flex items-start gap-2 text-sm text-gray-700">
            <input type="checkbox" className="mt-0.5" checked={briefEnabled} onChange={(e) => setBriefEnabled(e.target.checked)} />
            <span>
              Brief, contrôle de préparation et débrief
              <span className="block text-xs text-gray-400">Ce rendez-vous apparaît dans « Cultes » : les 10 prochains jours sont créés automatiquement.</span>
            </span>
          </label>
        )}
        {editingId && (
          <label className="flex items-center gap-2 text-sm text-gray-700">
            <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
            Actif (génère automatiquement le culte chaque semaine)
          </label>
        )}
        <div className="flex gap-3">
          <button type="submit" disabled={isSubmitting} className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#0E4D3F] hover:bg-[#0E4D3F]/90 rounded-md disabled:opacity-50">
            <Plus className="w-4 h-4" /> {editingId ? 'Enregistrer' : 'Ajouter'}
          </button>
          {editingId && (
            <button type="button" onClick={resetForm} className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-md hover:bg-gray-50">
              Annuler
            </button>
          )}
        </div>
      </form>

      <div className="bg-white rounded-lg shadow-sm border divide-y">
        {loading ? (
          <div className="p-6 text-center text-gray-500">Chargement...</div>
        ) : items.length === 0 ? (
          <div className="p-6 text-center text-gray-400">Aucune entrée récurrente.</div>
        ) : (
          items.map((item) => (
            <div key={item.id} className="flex items-center justify-between px-4 py-3">
              <div>
                <p className="font-medium text-gray-900">{item.meetingTypeName}</p>
                <p className="text-sm text-gray-500">
                  {DAY_OF_WEEK_LABELS[item.dayOfWeek]}
                  {item.startTime && <span className="ml-1">· {culteModule ? formatRangeFr(toHHMM(item.startTime), toHHMM(item.endTime)) : item.startTime.slice(0, 5)}</span>}
                  {culteModule && item.briefEnabled && <span className="ml-2 inline-flex px-2 py-0.5 rounded-full text-xs font-medium bg-[#0E4D3F]/10 text-[#0E4D3F]">Brief &amp; contrôle</span>}
                  {!item.isActive && <span className="ml-2 text-amber-600">(inactif)</span>}
                </p>
              </div>
              <div className="flex gap-2">
                <button onClick={() => handleEdit(item)} className="p-1 text-blue-600 hover:bg-blue-50 rounded" title="Modifier">
                  <Pencil className="w-4 h-4" />
                </button>
                <button onClick={() => handleDelete(item.id)} className="p-1 text-red-600 hover:bg-red-50 rounded" title="Supprimer">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
      <ConfirmModal {...confirmModalProps} />
    </div>
  );
}
