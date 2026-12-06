import { useState, useEffect } from 'react';
import { ExtraPointsEditor } from './ExtraPointsEditor';
import { extraPointActions, extraPointsError, withExtraPoints, type ExtraPoint } from '../../lib/reportExtraPoints';
import { useDepartmentAssignees } from '../../hooks/useDepartmentAssignees';
import { Pencil } from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../../contexts/AuthContext';
import { CulteActionService } from '../../services/culteAction.service';
import { applyReportToControl } from '../../services/reportControlLink.service';
import { AcademieSettingsService, DEFAULT_ACADEMIE_SETTINGS, isAcademieSessionOpen, type AcademieSettings } from '../../services/academieSettings.service';
import { CULTE_MODULE_START_DATE } from '../../lib/culteModule';
import { CulteReportService } from '../../services/culteReport.service';
import { MeetingTypeService, SpeakerService } from '../../services/meetingTypeSpeaker.service';
import { CulteEventService, RecurringScheduleService } from '../../services/culteEvent.service';
import { useCulteModule } from '../../hooks/useCulteModule';
import {
  CulteReportType,
  CulteReportMeetingType,
  CulteReportSpeaker,
  CulteEvent,
  isMeetingTypeEligible,
} from '../../types/culteReport.types';
import { CulteReportFields } from './CulteReportFields';
import { SONO_SECTIONS } from '../../lib/sonoReportFields';
import { CulteReportFormValues, blankFormValues, buildCulteReportData, reportEventLabel, reportGapWarning, sortReportEvents, financeMissing, financeUnusualWarning, sainteCeneError, isSainteCeneEvent, sonoProblemsWithoutNote, sonoProblemActionLines, sonoMissingPoints, academieError, academieReportedClasses } from '../../utils/culteReportFormHelpers';
import { useConfirmModal } from '../../hooks/useConfirmModal';
import { ConfirmModal } from '../ui/ConfirmModal';
import { ReportDebriefSection, useReportDebrief } from '../culteBrief/ReportDebrief';
import { isNewcomerReceptionDay } from '../../types/evangelized.types';

interface CulteReportSubmitFormProps {
  reportType: CulteReportType;
  departmentId: string | null;
  departmentName: string;
  onSuccess?: () => void;
  onCancel?: () => void;
}

function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const inputCls = 'w-full px-3 py-2 border border-gray-300 rounded-md focus:ring-[#0E4D3F] focus:border-[#0E4D3F]';
const labelCls = 'block text-sm font-medium text-gray-700 mb-1';

// Date de culte au format JJ/MM/AAAA pour l'affichage
const frDate = (iso: string) => (iso || '').split('-').reverse().join('/');

export default function CulteReportSubmitForm({ reportType, departmentId, departmentName, onSuccess, onCancel }: CulteReportSubmitFormProps) {
  const { user } = useAuth();
  const { confirm, confirmModalProps } = useConfirmModal();
  const [meetingTypes, setMeetingTypes] = useState<CulteReportMeetingType[]>([]);
  const [speakers, setSpeakers] = useState<CulteReportSpeaker[]>([]);
  const [notes, setNotes] = useState('');
  const [extraPoints, setExtraPoints] = useState<ExtraPoint[]>([]);
  const assignees = useDepartmentAssignees(departmentId);
  const [needsNotes, setNeedsNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  // Rapport déjà enregistré dont la fiche de débrief a échoué : on réessaie la fiche, sans recréer le rapport
  const [savedReport, setSavedReport] = useState<{ id: string; eventId: string } | null>(null);
  const [values, setValues] = useState<CulteReportFormValues>(blankFormValues());

  // Culte du jour, partage entre tous les departements (worship inclus) -- plus de dependance
  // stricte envers "Gestion des Cultes" : n'importe qui peut creer l'evenement en premier.
  const [events, setEvents] = useState<CulteEvent[]>([]);
  const [selectedEventId, setSelectedEventId] = useState('');
  const [loadingEvents, setLoadingEvents] = useState(true);
  const selectedEvent = events.find((ev) => ev.id === selectedEventId) || null;
  // Les cultes suivis dans « Cultes » (brief activé) sont rattachés à leur horaire par leur nom : on ne les renomme pas d'ici
  const { enabled: culteModule } = useCulteModule();
  const [briefedNames, setBriefedNames] = useState<Set<string>>(new Set());
  useEffect(() => {
    if (!culteModule) return;
    RecurringScheduleService.list()
      .then((list) => setBriefedNames(new Set(list.filter((s) => s.briefEnabled).map((s) => s.meetingTypeName))))
      .catch(() => undefined);
  }, [culteModule]);
  const canEditSelected = !!selectedEvent && !briefedNames.has(selectedEvent.meetingTypeName);
  // Fiche de débrief du département (module « Cultes ») : remplace « Notes » et « Besoins à signaler »
  const debrief = useReportDebrief(selectedEventId || null, departmentName);

  const [showCreateEvent, setShowCreateEvent] = useState(false);
  const [newEventDate, setNewEventDate] = useState(todayISO());
  const [newEventMeetingType, setNewEventMeetingType] = useState('');
  const [isCustomMeetingType, setIsCustomMeetingType] = useState(false);
  const [isCreatingEvent, setIsCreatingEvent] = useState(false);
  const [adnPrefillCount, setAdnPrefillCount] = useState<number | null>(null);

  const [showEditEvent, setShowEditEvent] = useState(false);
  const [editEventDate, setEditEventDate] = useState('');
  const [editEventMeetingType, setEditEventMeetingType] = useState('');
  const [isEditCustomMeetingType, setIsEditCustomMeetingType] = useState(false);
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // Rapports déjà envoyés de ce type : sert à repérer un montant inhabituel (Emmeraude)
  const [pastReports, setPastReports] = useState<{ data: unknown; departmentId: string | null; eventId: string | null }[]>([]);
  const [academie, setAcademie] = useState<AcademieSettings>(DEFAULT_ACADEMIE_SETTINGS);

  const loadEvents = async () => {
    setLoadingEvents(true);
    try {
      const today = todayISO();
      // Genere les evenements du programme recurrent (mercredi/dimanche...) pour aujourd'hui
      // s'ils n'existent pas encore, avant de charger la liste.
      await CulteEventService.ensureRecurringEventsForDate(today);
      const [recentEvents, ownReports, dismissedIds, academieSettings] = await Promise.all([
        CulteEventService.getRecentEvents(30),
        CulteReportService.getHistory({ reportType }),
        CulteEventService.getDismissedEventIds(reportType),
        reportType === 'academie' ? AcademieSettingsService.get() : Promise.resolve(DEFAULT_ACADEMIE_SETTINGS),
      ]);
      setAcademie(academieSettings);
      setPastReports(ownReports);
      // Académie : un rapport par classe ouverte
      const alreadyUsed = new Set(
        ownReports
          .map((r) => r.eventId)
          .filter((id): id is string => !!id)
          .filter((id) => reportType !== 'academie' || academieSettings.openClasses.every((c) => academieReportedClasses(ownReports, id).has(c)))
      );
      const noCommunion = reportType === 'sainte_cene' ? await CulteReportService.noCommunionEventIds(recentEvents.map((ev) => ev.id)) : new Set<string>();
      // Rapports à partir du démarrage (29/11/2026) ; un culte dont le débrief est clôturé est fermé
      const closed = await CulteReportService.closedEventIds(recentEvents.map((ev) => ev.id));
      setEvents(
        recentEvents.filter(
          (ev) =>
            ev.serviceDate.slice(0, 10) >= CULTE_MODULE_START_DATE &&
            !closed.has(ev.id) &&
            !alreadyUsed.has(ev.id) &&
            !dismissedIds.has(ev.id) &&
            !noCommunion.has(ev.id)
        )
      );
    } catch (error) {
      console.error('Error loading culte events:', error);
      toast.error('Erreur lors du chargement des cultes');
    } finally {
      setLoadingEvents(false);
    }
  };

  useEffect(() => {
    MeetingTypeService.list().then(setMeetingTypes);
    if (reportType === 'worship') SpeakerService.list().then(setSpeakers);
  }, [reportType]);

  useEffect(() => {
    loadEvents();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reportType]);

  const handleFieldChange = <K extends keyof CulteReportFormValues>(key: K, value: CulteReportFormValues[K]) => {
    setValues((prev) => ({ ...prev, [key]: value }));
  };

  // ADN uniquement : pre-remplit les compteurs a partir des ames deja rattachees a ce culte.
  useEffect(() => {
    if (reportType !== 'adn' || !selectedEventId) {
      setAdnPrefillCount(null);
      return;
    }
    let cancelled = false;
    CulteReportService.getAdnCountsForEvent(selectedEventId)
      .then((counts) => {
        if (cancelled) return;
        setAdnPrefillCount(counts.soulCount);
        setValues((prev) => ({
          ...prev,
          newVisitorMen: String(counts.newVisitors.men),
          newVisitorWomen: String(counts.newVisitors.women),
          undecided: String(counts.visitorDecisions.undecided),
          wantsToJoinMen: String(counts.visitorDecisions.wantsToJoin.men),
          wantsToJoinWomen: String(counts.visitorDecisions.wantsToJoin.women),
          wantsLifeMen: String(counts.visitorDecisions.wantsToGiveLifeToJesus.men),
          wantsLifeWomen: String(counts.visitorDecisions.wantsToGiveLifeToJesus.women),
        }));
      })
      .catch((error) => console.error('Error pre-filling ADN counts:', error));
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reportType, selectedEventId]);

  // Types de rencontre réservés à d'autres départements : masqués pour ce rapport
  // ADN (réception des nouveaux) : pas de réception en semaine, seulement les cultes du dimanche
  const eligibleEvents = sortReportEvents(
    events.filter(
      (ev) =>
        isMeetingTypeEligible(meetingTypes, ev.meetingTypeName, reportType) &&
        (reportType !== 'adn' || isNewcomerReceptionDay(new Date(`${ev.serviceDate}T00:00:00`).getDay())) &&
        (reportType !== 'sainte_cene' || isSainteCeneEvent(ev)) &&
        (reportType !== 'academie' || (new Date(`${ev.serviceDate.slice(0, 10)}T00:00:00`).getDay() === 0 && isAcademieSessionOpen(academie, ev.serviceDate))),
    ),
  );
  const eligibleMeetingTypes = meetingTypes.filter((mt) => !mt.eligibleReportTypes?.length || mt.eligibleReportTypes.includes(reportType));

  // Corrige une erreur de saisie (date ou nom) sur un culte déjà créé -- accessible à tout
  // département, même après qu'un rapport y ait été rattaché (les rapports déjà soumis pour
  // cet événement sont resynchronisés côté service).
  const openEditEvent = () => {
    if (!selectedEvent) return;
    setEditEventDate(selectedEvent.serviceDate);
    setEditEventMeetingType(selectedEvent.meetingTypeName);
    setIsEditCustomMeetingType(!eligibleMeetingTypes.some((mt) => mt.name === selectedEvent.meetingTypeName));
    setShowEditEvent(true);
  };

  const handleSaveEditEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEvent) return;
    if (!editEventMeetingType.trim()) {
      toast.error('Indiquez le type de rencontre');
      return;
    }
    if (!isMeetingTypeEligible(meetingTypes, editEventMeetingType, reportType)) {
      toast.error("Ce type de rencontre n'est pas ouvert au rapport de votre département");
      return;
    }
    setIsSavingEdit(true);
    try {
      const updated = await CulteEventService.updateEvent(selectedEvent.id, editEventDate, editEventMeetingType);
      setEvents((prev) => prev.map((ev) => (ev.id === updated.id ? updated : ev)));
      setShowEditEvent(false);
      toast.success('Culte corrigé');
    } catch (error: any) {
      toast.error(error.message || 'Erreur lors de la correction du culte');
    } finally {
      setIsSavingEdit(false);
    }
  };

  // Retire un culte trop ancien de la liste de CE departement uniquement (pas de rapport a
  // faire) -- l'evenement et les rapports deja soumis par d'autres departements sont intacts.
  const handleDismissEvent = async () => {
    if (!selectedEvent) return;
    const ok = await confirm(
      `Retirer "${frDate(selectedEvent.serviceDate)} — ${selectedEvent.meetingTypeName}" de votre liste ? Il n'apparaîtra plus, puisque vous n'avez pas de rapport à faire pour ce culte.`,
      { title: 'Retirer ce culte', confirmLabel: 'Retirer', variant: 'warning' }
    );
    if (!ok) return;
    try {
      await CulteEventService.dismissEvent(selectedEvent.id, reportType, user?.id || null);
      setEvents((prev) => prev.filter((ev) => ev.id !== selectedEvent.id));
      setSelectedEventId('');
      toast.success('Culte retiré de votre liste');
    } catch (error: any) {
      toast.error(error.message || 'Erreur lors du retrait du culte');
    }
  };

  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newEventMeetingType.trim()) {
      toast.error('Indiquez le type de rencontre');
      return;
    }
    if (!isMeetingTypeEligible(meetingTypes, newEventMeetingType, reportType)) {
      toast.error("Ce type de rencontre n'est pas ouvert au rapport de votre département");
      return;
    }
    setIsCreatingEvent(true);
    try {
      const event = await CulteEventService.createEvent(newEventDate, newEventMeetingType);
      toast.success('Culte créé');
      setEvents((prev) => [event, ...prev.filter((ev) => ev.id !== event.id)]);
      setSelectedEventId(event.id);
      setShowCreateEvent(false);
      setNewEventMeetingType('');
      setIsCustomMeetingType(false);
    } catch (error: any) {
      toast.error(error.message || "Erreur lors de la création du culte");
    } finally {
      setIsCreatingEvent(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEvent) {
      toast.error('Sélectionnez (ou créez) le culte du jour auquel rattacher ce rapport');
      return;
    }
    // Oubli probable (tout à 0, points Sono sans réponse) : on demande avant d'envoyer
    if (reportType === 'sono') {
      const missing = sonoMissingPoints(values, null);
      if (missing.length > 0) { toast.error(`Cochez chaque point avant d'envoyer. Reste${missing.length > 1 ? 'nt' : ''} : ${missing.join(', ')}.`, { duration: 6000 }); return; }
      const unexplained = sonoProblemsWithoutNote(values);
      if (unexplained.length > 0) { toast.error(`Dites en quelques mots ce qui s'est passé : ${unexplained.join(', ')}.`, { duration: 6000 }); return; }
    }
    if (reportType === 'academie') {
      const err = academieError(values);
      if (err) { toast.error(err, { duration: 6000 }); return; }
    }
    if (reportType === 'sainte_cene') {
      const err = sainteCeneError(values);
      if (err) { toast.error(err, { duration: 6000 }); return; }
    }
    if (reportType === 'finance') {
      const missing = financeMissing(values);
      if (missing) { toast.error(missing, { duration: 6000 }); return; }
    }
    const gap = !savedReport ? reportGapWarning(reportType, values, SONO_SECTIONS) : null;
    if (gap && !(await confirm(gap, { title: 'Vérifier avant d’envoyer', confirmLabel: 'Envoyer quand même', variant: 'warning' }))) return;
    if (reportType === 'finance' && !savedReport && !gap) {
      const unusual = financeUnusualWarning(values, departmentId ? pastReports.filter((r) => r.departmentId === departmentId) : pastReports);
      if (unusual && !(await confirm(unusual, { title: 'Montant inhabituel', confirmLabel: 'Le montant est correct', variant: 'warning' }))) return;
    }

    const extraError = extraPointsError(extraPoints);
    if (extraError) { toast.error(extraError, { duration: 6000 }); return; }

    setIsSubmitting(true);
    try {
      let reportId = savedReport && savedReport.eventId === selectedEvent.id ? savedReport.id : null;
      if (!reportId) {
        const built = buildCulteReportData(reportType, values);
        if (!built) throw new Error('Type de rapport inconnu');
        const data = withExtraPoints(built, extraPoints);

        const report = await CulteReportService.submitReport({
          reportType,
          departmentId,
          departmentName,
          worshipReportId: null,
          eventId: selectedEvent.id,
          serviceDate: selectedEvent.serviceDate,
          meetingTypeId: null,
          meetingTypeName: selectedEvent.meetingTypeName,
          submittedBy: user?.id || null,
          submittedByName: user?.fullName || 'Inconnu',
          data,
          notes: (debrief.enabled ? debrief.notes : notes) || undefined,
          needsNotes: debrief.enabled ? undefined : needsNotes || undefined,
        });
        reportId = report.id;
        setSavedReport({ id: report.id, eventId: selectedEvent.id });
        // Rapport → contrôle : les points du contrôle encore « à vérifier » sont cochés d'après le rapport
        await applyReportToControl(reportType, selectedEvent.id, departmentName, data, { id: user?.id || null, name: user?.fullName || 'Inconnu' });
        toast.success('Rapport enregistré avec succès');
        // Points supplémentaires « Non OK » : à suivre dans le plan d'actions
        const extraActions = extraPointActions(extraPoints);
        if (extraActions.length > 0) {
          try {
            await CulteActionService.createFromReportPoints(
              { eventId: selectedEvent.id, reportId, departmentName },
              extraActions,
              { id: user?.id || null, name: user?.fullName || 'Inconnu' }
            );
          } catch (actionError) {
            console.error('Error creating extra point actions:', actionError);
          }
        }
        if (reportType === 'sono') {
          try {
            await CulteActionService.createNeedsFromLines(
              { eventId: selectedEvent.id, reportId, departmentName, text: sonoProblemActionLines(values).join('\n'), source: 'rapport', priority: 'high' },
              { id: user?.id || null, name: user?.fullName || 'Inconnu' }
            );
          } catch (actionError) {
            console.error('Error creating sono problem actions:', actionError);
          }
        }
      }
      if (debrief.enabled) {
        try {
          const { actions } = await debrief.persist({
            eventId: selectedEvent.id,
            reportId,
            departmentId,
            actor: { id: user?.id || null, name: user?.fullName || 'Inconnu' },
          });
          if (actions > 0) toast.success(`${actions} besoin(s) ajouté(s) au plan d'actions`);
        } catch (debriefError) {
          // Le rapport est enregistré mais la fiche non : on garde les réponses à l'écran pour réessayer
          console.error('Error saving department debrief:', debriefError);
          toast.error(
            `Le rapport est enregistré, mais la fiche de débrief n'a pas pu l'être. Vos réponses sont conservées : réessayez.${
              (debriefError as any)?.message ? ` (Détail : ${(debriefError as any).message})` : ''
            }`,
            { duration: 12000 }
          );
          return;
        }
        debrief.reset();
      }
      setSavedReport(null);
      setValues(blankFormValues());
      setNotes(''); setNeedsNotes(''); setSelectedEventId(''); setExtraPoints([]);
      onSuccess?.();
      loadEvents();
    } catch (error: any) {
      console.error('Error submitting culte report:', error);
      toast.error(
        `Le rapport n'a pas été enregistré. Vérifiez votre connexion et réessayez.${error?.message ? ` (Détail : ${error.message})` : ''}`,
        { duration: 12000 }
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <>
    <ConfirmModal {...confirmModalProps} />
    <form onSubmit={handleSubmit} className="bg-white p-6 rounded-lg shadow-sm border space-y-6">
      <div>
        <label className={labelCls}>Culte du jour (obligatoire)</label>
        <select
          required
          value={selectedEventId}
          onChange={(e) => { setSelectedEventId(e.target.value); setShowEditEvent(false); }}
          className={inputCls}
          disabled={loadingEvents}
        >
          <option value="">-- Sélectionner --</option>
          {eligibleEvents.map((ev) => (
            <option key={ev.id} value={ev.id}>{reportEventLabel(ev, frDate)}</option>
          ))}
        </select>

        {!loadingEvents && eligibleEvents.length === 0 && !showCreateEvent && (
          <p className="mt-1 text-xs text-amber-600">
            Aucun culte disponible — soit vous avez déjà soumis votre rapport pour tous les cultes récents, soit celui d'aujourd'hui n'a pas encore été créé.
          </p>
        )}

        {!showCreateEvent && !showEditEvent && (
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
            <button
              type="button"
              onClick={() => setShowCreateEvent(true)}
              className="text-xs font-medium text-[#0E4D3F] hover:underline"
            >
              + Créer ce culte (s'il n'apparaît pas dans la liste)
            </button>
            {canEditSelected && (
              <button
                type="button"
                onClick={openEditEvent}
                className="flex items-center gap-1 text-xs font-medium text-gray-500 hover:text-[#0E4D3F]"
              >
                <Pencil className="w-3 h-3" /> Corriger la date ou le nom de ce culte
              </button>
            )}
            {selectedEvent && (
              <button
                type="button"
                onClick={handleDismissEvent}
                className="text-xs font-medium text-gray-400 hover:text-red-500"
              >
                {reportType === 'sainte_cene' ? 'Pas de Sainte Cène à ce culte (jeûne) : le retirer de ma liste' : 'Retirer ce culte de ma liste (trop ancien)'}
              </button>
            )}
          </div>
        )}

        {showCreateEvent && (
          <div className="mt-3 p-3 bg-gray-50 rounded-md border border-gray-200 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>Date du culte</label>
                <input type="date" value={newEventDate} onChange={(e) => setNewEventDate(e.target.value)} className={inputCls} />
              </div>
              <div>
                <label className={labelCls}>Type de rencontre</label>
                {isCustomMeetingType ? (
                  <div className="flex gap-2">
                    <input
                      type="text"
                      autoFocus
                      value={newEventMeetingType}
                      onChange={(e) => setNewEventMeetingType(e.target.value)}
                      placeholder="ex: Veillée de Prière"
                      className={inputCls}
                    />
                    <button
                      type="button"
                      onClick={() => { setIsCustomMeetingType(false); setNewEventMeetingType(''); }}
                      className="px-2 text-xs text-gray-500 hover:text-gray-700 whitespace-nowrap"
                    >
                      Choisir dans la liste
                    </button>
                  </div>
                ) : (
                  <select
                    value={newEventMeetingType}
                    onChange={(e) => {
                      if (e.target.value === '__custom__') { setIsCustomMeetingType(true); setNewEventMeetingType(''); }
                      else setNewEventMeetingType(e.target.value);
                    }}
                    className={inputCls}
                  >
                    <option value="">-- Sélectionner --</option>
                    {eligibleMeetingTypes.map((mt) => <option key={mt.id} value={mt.name}>{mt.name}</option>)}
                    <option value="__custom__">Autre (nouveau type)...</option>
                  </select>
                )}
              </div>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleCreateEvent}
                disabled={isCreatingEvent}
                className="px-3 py-1.5 text-sm font-medium text-white bg-[#0E4D3F] hover:bg-[#0E4D3F]/90 rounded-md disabled:opacity-50"
              >
                {isCreatingEvent ? 'Création...' : 'Créer et sélectionner'}
              </button>
              <button type="button" onClick={() => setShowCreateEvent(false)} className="px-3 py-1.5 text-sm font-medium text-gray-600 hover:bg-gray-100 rounded-md">
                Annuler
              </button>
            </div>
          </div>
        )}

        {showEditEvent && selectedEvent && (
          <div className="mt-3 p-3 bg-amber-50 rounded-md border border-amber-200 space-y-3">
            <p className="text-xs text-amber-700">
              Corrigez la date ou le type de ce culte : les rapports déjà soumis pour ce culte seront aussi mis à jour.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>Date du culte</label>
                <input type="date" value={editEventDate} onChange={(e) => setEditEventDate(e.target.value)} className={inputCls} />
              </div>
              <div>
                <label className={labelCls}>Type de rencontre</label>
                {isEditCustomMeetingType ? (
                  <div className="flex gap-2">
                    <input
                      type="text"
                      autoFocus
                      value={editEventMeetingType}
                      onChange={(e) => setEditEventMeetingType(e.target.value)}
                      className={inputCls}
                    />
                    <button
                      type="button"
                      onClick={() => setIsEditCustomMeetingType(false)}
                      className="px-2 text-xs text-gray-500 hover:text-gray-700 whitespace-nowrap"
                    >
                      Choisir dans la liste
                    </button>
                  </div>
                ) : (
                  <select
                    value={editEventMeetingType}
                    onChange={(e) => {
                      if (e.target.value === '__custom__') { setIsEditCustomMeetingType(true); setEditEventMeetingType(''); }
                      else setEditEventMeetingType(e.target.value);
                    }}
                    className={inputCls}
                  >
                    <option value="">-- Sélectionner --</option>
                    {eligibleMeetingTypes.map((mt) => <option key={mt.id} value={mt.name}>{mt.name}</option>)}
                    <option value="__custom__">Autre (nouveau type)...</option>
                  </select>
                )}
              </div>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleSaveEditEvent}
                disabled={isSavingEdit}
                className="px-3 py-1.5 text-sm font-medium text-white bg-[#0E4D3F] hover:bg-[#0E4D3F]/90 rounded-md disabled:opacity-50"
              >
                {isSavingEdit ? 'Enregistrement...' : 'Enregistrer la correction'}
              </button>
              <button type="button" onClick={() => setShowEditEvent(false)} className="px-3 py-1.5 text-sm font-medium text-gray-600 hover:bg-gray-100 rounded-md">
                Annuler
              </button>
            </div>
          </div>
        )}
      </div>

      {reportType === 'worship' && (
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

      {reportType === 'adn' && adnPrefillCount !== null && (
        <p className="text-xs bg-[#0E4D3F]/5 text-[#0E4D3F] border border-[#0E4D3F]/20 rounded-md px-3 py-2">
          Pré-rempli à partir de {adnPrefillCount} âme{adnPrefillCount > 1 ? 's' : ''} déjà enregistrée{adnPrefillCount > 1 ? 's' : ''} pour ce culte — vérifiez avant de soumettre.
        </p>
      )}
      {reportType === 'sono' && (
        <label className="flex items-start gap-2 rounded-xl bg-[#F7F5F0] px-3 py-2 text-sm text-[#1C2321]">
          <input type="checkbox" className="mt-0.5" checked={values.sonoAfterPending} onChange={(e) => handleFieldChange('sonoAfterPending', e.target.checked)} />
          <span>Je complèterai « Après le culte » plus tard (replay, archivage…)</span>
        </label>
      )}
      <CulteReportFields reportType={reportType} values={values} onChange={handleFieldChange} sonoHideAfter={reportType === 'sono' && values.sonoAfterPending}
        academieClasses={selectedEventId ? academie.openClasses.filter((c) => !academieReportedClasses(pastReports, selectedEventId).has(c)) : academie.openClasses} />

      <ExtraPointsEditor points={extraPoints} onChange={setExtraPoints} assignees={assignees} />

      {debrief.enabled ? (
        <ReportDebriefSection values={debrief.values} onChange={debrief.setValues} preloaded={debrief.preloaded} />
      ) : (
        <>
          <div>
            <label className={labelCls}>Notes</label>
            <textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} className={inputCls} />
          </div>
          <div>
            <label className={labelCls}>Besoins à signaler (un par ligne)</label>
            <textarea rows={3} value={needsNotes} onChange={(e) => setNeedsNotes(e.target.value)} placeholder="ex: Micro HF à remplacer" className={inputCls} />
          </div>
        </>
      )}

      <div className="flex gap-3">
        {onCancel && (
          <button type="button" onClick={onCancel} className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-md hover:bg-gray-50">
            Annuler
          </button>
        )}
        <button
          type="submit"
          disabled={isSubmitting}
          className="flex-1 flex justify-center py-2 px-4 border border-transparent rounded-md shadow-sm text-sm font-medium text-white bg-[#0E4D3F] hover:bg-[#0E4D3F]/90 disabled:opacity-50"
        >
          {isSubmitting ? 'Enregistrement...' : savedReport ? 'Réessayer la fiche de débrief' : 'Enregistrer le rapport'}
        </button>
      </div>
    </form>
    </>
  );
}
