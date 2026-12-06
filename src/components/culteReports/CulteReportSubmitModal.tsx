import { useState, useEffect, useMemo } from 'react';
import { ExtraPointsEditor } from './ExtraPointsEditor';
import { extraPointActions, extraPointsError, withExtraPoints, type ExtraPoint } from '../../lib/reportExtraPoints';
import { useDepartmentAssignees } from '../../hooks/useDepartmentAssignees';
import toast from 'react-hot-toast';
import { Check, Pencil } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { useConfirmModal } from '../../hooks/useConfirmModal';
import { ConfirmModal } from '../ui/ConfirmModal';
import { ReportDebriefSection, useReportDebrief } from '../culteBrief/ReportDebrief';
import { useAuth } from '../../contexts/AuthContext';
import { CULTE_MODULE_START_DATE } from '../../lib/culteModule';
import { CulteReportService } from '../../services/culteReport.service';
import { MeetingTypeService, SpeakerService } from '../../services/meetingTypeSpeaker.service';
import { CulteEventService, RecurringScheduleService } from '../../services/culteEvent.service';
import { CulteCockpitService, CulteMeetingService } from '../../services/culteBrief.service';
import { CulteActionService } from '../../services/culteAction.service';
import { applyReportToControl } from '../../services/reportControlLink.service';
import { AcademieSettingsService, DEFAULT_ACADEMIE_SETTINGS, isAcademieSessionOpen, type AcademieSettings } from '../../services/academieSettings.service';
import { normalizeDeptName, type AcademieReportData } from '../../types/culteReport.types';
import { isNewcomerReceptionDay } from '../../types/evangelized.types';
import { findLiveForCulte, type YoutubeLive } from '../../services/youtubeStats.service';
import type { BriefContent } from '../../types/culteBrief.types';
import { useCulteModule } from '../../hooks/useCulteModule';
import {
  CulteReportType,
  CulteReportMeetingType,
  CulteReportSpeaker,
  CulteEvent,
  CULTE_REPORT_TYPE_LABELS,
  isMeetingTypeEligible,
} from '../../types/culteReport.types';
import { CulteReportFields } from './CulteReportFields';
import { SONO_SECTIONS, sonoBeforeFromControl } from '../../lib/sonoReportFields';
import { CulteChecklistService } from '../../services/culteChecklist.service';
import type { ChecklistItem } from '../../types/culteBrief.types';
import { CulteReportFormValues, blankFormValues, buildCulteReportData, reportEventLabel, reportGapWarning, sonoMissingPoints, sonoProblemsWithoutNote, sonoProblemActionLines, financeMissing, financeUnusualWarning, sainteCeneError, isSainteCeneEvent, academieError, academieReportedClasses, sortReportEvents } from '../../utils/culteReportFormHelpers';

interface CulteReportSubmitModalProps {
  isOpen: boolean;
  reportType: CulteReportType;
  departmentId: string | null;
  departmentName: string;
  onClose: () => void;
  onSuccess?: () => void;
  /** Culte à présélectionner (ouvert depuis « Rapports à faire ») */
  initialEventId?: string | null;
}

function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const inputCls = 'w-full px-3 py-2 border border-gray-300 rounded-md focus:ring-[#0E4D3F] focus:border-[#0E4D3F]';
const labelCls = 'block text-sm font-medium text-gray-700 mb-1';

type StepKey = 'event' | 'data-before' | 'data-during' | 'data-after' | 'data' | 'notes';

interface Step {
  key: StepKey;
  label: string;
}

// Date de culte au format JJ/MM/AAAA pour l'affichage
const frDate = (iso: string) => (iso || '').split('-').reverse().join('/');
const minutesOf = (t: string) => { const [h, m] = t.slice(0, 5).split(':').map(Number); return h * 60 + m; };
const hhmm = (t: string) => t.slice(0, 5).replace(':', 'h');
/** « Début : 15 min de retard » / « Fin : 10 min d'avance » (rien si à l'heure ou non saisi). */
function gapText(planned: string | null, actual: string, label: string): string {
  if (!planned || !actual) return '';
  const d = minutesOf(actual) - minutesOf(planned);
  if (d === 0) return '';
  const abs = Math.abs(d);
  const amount = abs >= 60 ? `${Math.floor(abs / 60)} h ${String(abs % 60).padStart(2, '0')}` : `${abs} min`;
  return `${label} : ${amount} ${d > 0 ? 'de retard' : "d'avance"}`;
}

export default function CulteReportSubmitModal({ isOpen, reportType, departmentId, departmentName, onClose, onSuccess, initialEventId }: CulteReportSubmitModalProps) {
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
  const [stepIndex, setStepIndex] = useState(0);
  // Écran de fin : le rapport est parti (avec le nombre de besoins devenus des actions)
  const [done, setDone] = useState<{ actions: number; culte: string } | null>(null);

  const [events, setEvents] = useState<CulteEvent[]>([]);
  // Rapports déjà envoyés de ce type (le plus récent d'abord) : sert à repérer un montant inhabituel
  const [pastReports, setPastReports] = useState<{ data: unknown; eventId: string | null; serviceDate: string }[]>([]);
  // Académie : classes ouvertes et dates de la session
  const [academie, setAcademie] = useState<AcademieSettings>(DEFAULT_ACADEMIE_SETTINGS);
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

  // Nom de l'étape de saisie, dans les mots du département
  const DATA_STEP_LABELS: Partial<Record<CulteReportType, string>> = {
    worship: 'Présence',
    adn: 'Nouveaux visiteurs et décisions',
    finance: 'Offrandes',
    sainte_cene: 'Pains et vins',
    academie: 'La classe',
  };
  const steps: Step[] = useMemo(() => {
    const dataSteps: Step[] = reportType === 'sono'
      ? [
          { key: 'data-before', label: 'Avant le culte' },
          { key: 'data-during', label: 'Pendant le culte' },
          { key: 'data-after', label: 'Après le culte' },
        ]
      : [{ key: 'data', label: DATA_STEP_LABELS[reportType] ?? 'Données du rapport' }];
    return [{ key: 'event', label: 'Culte du jour' }, ...dataSteps, { key: 'notes', label: debrief.enabled ? 'Débrief' : 'Notes & besoins' }];
  }, [reportType, debrief.enabled]);
  const currentStep = steps[stepIndex];
  const isLastStep = stepIndex === steps.length - 1;

  const resetState = () => {
    setValues(blankFormValues());
    debrief.reset();
    setNotes(''); setNeedsNotes(''); setExtraPoints([]); setSelectedEventId(''); setStepIndex(0); setShowCreateEvent(false); setSavedReport(null);
    setNewEventMeetingType(''); setIsCustomMeetingType(false); setAdnPrefillCount(null);
    setShowEditEvent(false);
  };

  const loadEvents = async () => {
    setLoadingEvents(true);
    try {
      const today = todayISO();
      await CulteEventService.ensureRecurringEventsForDate(today);
      const [recentEvents, ownReports, dismissedIds, academieSettings] = await Promise.all([
        CulteEventService.getRecentEvents(30),
        CulteReportService.getHistory({ reportType }),
        CulteEventService.getDismissedEventIds(reportType),
        reportType === 'academie' ? AcademieSettingsService.get() : Promise.resolve(DEFAULT_ACADEMIE_SETTINGS),
      ]);
      setAcademie(academieSettings);
      setPastReports(departmentId ? ownReports.filter((r) => r.departmentId === departmentId) : ownReports);
      // Un rapport par culte ; Académie : un par classe (le culte reste proposé tant qu'une classe ouverte n'a pas son rapport)
      const alreadyUsed = new Set(
        ownReports
          .map((r) => r.eventId)
          .filter((id): id is string => !!id)
          .filter((id) => reportType !== 'academie' || academieSettings.openClasses.every((c) => academieReportedClasses(ownReports, id).has(c)))
      );
      // Sainte Cène : les cultes dont le brief indique « Pas de Sainte Cène » ne sont pas proposés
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
    if (!isOpen) return;
    MeetingTypeService.list().then(setMeetingTypes);
    if (reportType === 'worship') SpeakerService.list().then(setSpeakers);
    loadEvents();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, reportType]);

  const handleFieldChange = <K extends keyof CulteReportFormValues>(key: K, value: CulteReportFormValues[K]) => {
    setValues((prev) => ({ ...prev, [key]: value }));
  };

  // Académie : classes ouvertes pas encore rapportées pour ce culte
  const academieClasses = useMemo(() => {
    if (reportType !== 'academie' || !selectedEventId) return academie.openClasses;
    const done = academieReportedClasses(pastReports, selectedEventId);
    return academie.openClasses.filter((c) => !done.has(c));
  }, [reportType, selectedEventId, academie, pastReports]);
  // Académie : à partir du dernier rapport de la classe, inscrits, cours et modérateur annoncés
  const [academieHint, setAcademieHint] = useState('');
  useEffect(() => {
    setAcademieHint('');
    if (reportType !== 'academie' || !values.className) return;
    const last = pastReports
      .filter((r) => (r.data as AcademieReportData)?.className === values.className)
      .sort((a, b) => b.serviceDate.localeCompare(a.serviceDate))[0];
    if (!last) return;
    const d = last.data as AcademieReportData;
    setValues((prev) => ({
      ...prev,
      actualStudents: Number(prev.actualStudents) > 0 ? prev.actualStudents : String(d.actualStudents ?? 0),
      courseOfTheDay: prev.courseOfTheDay || d.nextCourse || '',
      moderator: prev.moderator || d.nextModerator || '',
    }));
    setAcademieHint(`Inscrits, cours et modérateur repris du rapport du ${frDate(last.serviceDate)} : vérifiez-les.`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reportType, values.className]);

  // Rapport du culte : le direct YouTube de ce culte, en lecture seule (statistiques déjà dans l'appli)
  const [youtubeLive, setYoutubeLive] = useState<YoutubeLive | null | undefined>(undefined);
  useEffect(() => {
    setYoutubeLive(undefined);
    if (reportType !== 'worship' || !selectedEvent) return;
    let cancelled = false;
    // Horaires du culte (programme récurrent) : le direct de ce culte, et ses parties s'il a été coupé puis relancé
    CulteCockpitService.getEventInfo(selectedEvent.id)
      .catch(() => null)
      .then((info) => findLiveForCulte(selectedEvent.serviceDate, info?.startTime ?? null, info?.endTime ?? null))
      .then((live) => !cancelled && setYoutubeLive(live))
      .catch(() => !cancelled && setYoutubeLive(null));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reportType, selectedEvent?.id]);

  // Sono : le contrôle de préparation de COM & SONO pour ce culte, repris dans « Avant le culte »
  const [controlItems, setControlItems] = useState<ChecklistItem[]>([]);
  const [sonoFromControl, setSonoFromControl] = useState<string[]>([]);
  useEffect(() => {
    setControlItems([]);
    setSonoFromControl([]);
    if (reportType !== 'sono' || !selectedEventId) return;
    let cancelled = false;
    CulteChecklistService.list(selectedEventId)
      .then((items) => {
        if (cancelled) return;
        const mine = items.filter((i) => normalizeDeptName(i.departmentName) === normalizeDeptName(departmentName));
        setControlItems(mine);
        const { values: fromControl, notes } = sonoBeforeFromControl(mine);
        const keys: string[] = [];
        setValues((prev) => {
          const before = { ...prev.sonoBefore };
          const problems = { ...prev.sonoProblems };
          Object.entries(fromControl).forEach(([key, value]) => {
            if ((before as Record<string, string>)[key]) return; // déjà coché ici : on ne remplace pas
            (before as Record<string, string>)[key] = value;
            if (notes[key] && !problems[key]) problems[key] = notes[key];
            keys.push(key);
          });
          return { ...prev, sonoBefore: before, sonoProblems: problems };
        });
        setSonoFromControl(keys);
      })
      .catch(() => undefined);
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reportType, selectedEventId]);

  // Rapport du culte : horaires prévus (programme du culte) pour comparer avec les horaires réels
  const [plannedTimes, setPlannedTimes] = useState<{ start: string; end: string | null } | null>(null);
  useEffect(() => {
    setPlannedTimes(null);
    if (reportType !== 'worship' || !selectedEventId) return;
    let cancelled = false;
    CulteCockpitService.getEventInfo(selectedEventId)
      .then((info) => !cancelled && info?.startTime && setPlannedTimes({ start: info.startTime, end: info.endTime }))
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, [reportType, selectedEventId]);

  // Rapport du culte : thème et orateur repris du brief de ce culte (à vérifier), sans écraser une saisie
  const [fromBrief, setFromBrief] = useState(false);
  useEffect(() => {
    setFromBrief(false);
    if (reportType !== 'worship' || !selectedEventId) return;
    let cancelled = false;
    CulteMeetingService.get<BriefContent>(selectedEventId, 'brief')
      .then((brief) => {
        const c = brief?.content;
        if (cancelled || !c) return;
        const theme = (c.theme || '').trim();
        const preacher = (c.preacher || '').trim();
        if (!theme && !preacher) return;
        setValues((prev) => ({
          ...prev,
          messageTheme: prev.messageTheme || theme,
          speakerName: prev.speakerName || preacher,
        }));
        setFromBrief(true);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [reportType, selectedEventId]);

  // ADN uniquement : pre-remplit les compteurs a partir des ames deja rattachees a ce culte
  // (recues via les liens 1er/2e Culte) -- evite au responsable de tout ressaisir. Reste modifiable.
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
  const eligibleEvents = useMemo(
    () =>
      sortReportEvents(
        events.filter(
          (ev) =>
            isMeetingTypeEligible(meetingTypes, ev.meetingTypeName, reportType) &&
            // ADN : la réception des nouveaux n'a lieu que le dimanche (la Gestion des cultes, elle, rapporte tous les cultes)
            (reportType !== 'adn' || isNewcomerReceptionDay(new Date(`${ev.serviceDate.slice(0, 10)}T00:00:00`).getDay())) &&
            // Sainte Cène : cultes du dimanche, ou rupture de jeûne
            (reportType !== 'sainte_cene' || isSainteCeneEvent(ev)) &&
            // Académie : les dimanches de la session académique
            (reportType !== 'academie' ||
              (new Date(`${ev.serviceDate.slice(0, 10)}T00:00:00`).getDay() === 0 && isAcademieSessionOpen(academie, ev.serviceDate)))
        )
      ),
    [events, meetingTypes, reportType, academie]
  );
  // Ouvert depuis « Rapports à faire » : le culte du brief est déjà choisi
  useEffect(() => {
    if (!initialEventId || selectedEventId || loadingEvents) return;
    if (eligibleEvents.some((ev) => ev.id === initialEventId)) setSelectedEventId(initialEventId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialEventId, eligibleEvents, loadingEvents]);

  // Un seul culte aujourd'hui : il est choisi d'office (on peut toujours en choisir un autre)
  useEffect(() => {
    if (selectedEventId || loadingEvents || (initialEventId && eligibleEvents.some((ev) => ev.id === initialEventId))) return;
    const today = todayISO();
    const todays = eligibleEvents.filter((ev) => ev.serviceDate.slice(0, 10) === today);
    if (todays.length === 1) setSelectedEventId(todays[0].id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eligibleEvents, loadingEvents]);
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

  const handleSaveEditEvent = async () => {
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

  const handleCreateEvent = async () => {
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
      toast.error(error.message || 'Erreur lors de la création du culte');
    } finally {
      setIsCreatingEvent(false);
    }
  };

  const goNext = async () => {
    if (currentStep.key === 'event' && !selectedEvent) {
      toast.error('Sélectionnez (ou créez) le culte du jour auquel rattacher ce rapport');
      return;
    }
    // Oubli probable (tout à 0, points Sono sans réponse) : on demande avant de passer à la suite
    if (currentStep.key.startsWith('data')) {
      const section = ({ 'data-before': 'sonoBefore', 'data-during': 'sonoDuring', 'data-after': 'sonoAfter' } as const)[currentStep.key as 'data-before'];
      // Sono : chaque point doit être coché par le responsable
      if (reportType === 'sono') {
        const missing = sonoMissingPoints(values, SONO_SECTIONS, section);
        if (missing.length > 0) {
          toast.error(`Cochez chaque point avant de continuer. Reste${missing.length > 1 ? 'nt' : ''} : ${missing.join(', ')}.`, { duration: 6000 });
          return;
        }
        // Chaque problème doit être expliqué en quelques mots
        const unexplained = sonoProblemsWithoutNote(values, section);
        if (unexplained.length > 0) {
          toast.error(`Dites en quelques mots ce qui s'est passé : ${unexplained.join(', ')}.`, { duration: 6000 });
          return;
        }
      }
      // Emmeraude : qui a compté, motif des offrandes spéciales
      if (reportType === 'sainte_cene') {
        const err = sainteCeneError(values);
        if (err) { toast.error(err, { duration: 6000 }); return; }
      }
      if (reportType === 'academie') {
        const err = academieError(values);
        if (err) { toast.error(err, { duration: 6000 }); return; }
      }
      if (reportType === 'finance') {
        const missing = financeMissing(values);
        if (missing) { toast.error(missing, { duration: 6000 }); return; }
      }
      const gap = reportGapWarning(reportType, values, SONO_SECTIONS, section);
      if (gap && !(await confirm(gap, { title: 'Avant de continuer', confirmLabel: 'Continuer quand même', variant: 'warning' }))) return;
      if (reportType === 'finance' && !gap) {
        const unusual = financeUnusualWarning(values, pastReports);
        if (unusual && !(await confirm(unusual, { title: 'Montant inhabituel', confirmLabel: 'Le montant est correct', variant: 'warning' }))) return;
      }
    }
    setStepIndex((i) => Math.min(i + 1, steps.length - 1));
  };
  const goBack = () => setStepIndex((i) => Math.max(i - 1, 0));

  const handleClose = () => {
    if (done) return finish();
    resetState();
    onClose();
  };
  // Après l'écran de fin : on referme et la page se met à jour
  const finish = () => {
    setDone(null);
    resetState();
    onSuccess?.();
  };

  const handleSubmit = async () => {
    if (!selectedEvent) return;
    const extraError = extraPointsError(extraPoints);
    if (extraError) { toast.error(extraError, { duration: 6000 }); return; }
    setIsSubmitting(true);
    let actionsCreated = 0;
    try {
      let reportId = savedReport && savedReport.eventId === selectedEvent.id ? savedReport.id : null;
      if (!reportId) {
        const built = buildCulteReportData(reportType, values);
        if (!built) throw new Error('Type de rapport inconnu');
        // Points supplémentaires ajoutés par la personne qui remplit le rapport
        const data = withExtraPoints(built, extraPoints);
        if (reportType === 'worship' && youtubeLive) {
          (data as any).youtube = {
            videoId: youtubeLive.videoId,
            title: youtubeLive.title,
            views: youtubeLive.views,
            peakConcurrent: youtubeLive.peakConcurrent,
            avgViewDurationSec: youtubeLive.avgViewDurationSec,
            liveViews: youtubeLive.liveViews,
          };
        }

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
        // Points supplémentaires « Non OK » : à suivre dans le plan d'actions
        const extraActions = extraPointActions(extraPoints);
        if (extraActions.length > 0) {
          try {
            actionsCreated += await CulteActionService.createFromReportPoints(
              { eventId: selectedEvent.id, reportId, departmentName },
              extraActions,
              { id: user?.id || null, name: user?.fullName || 'Inconnu' }
            );
          } catch (actionError) {
            console.error('Error creating extra point actions:', actionError);
          }
        }
        // Com & Sono : chaque problème signalé devient une action à suivre
        if (reportType === 'sono') {
          try {
            actionsCreated += await CulteActionService.createNeedsFromLines(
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
          actionsCreated += actions;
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
      }
      setDone({ actions: actionsCreated, culte: reportEventLabel(selectedEvent, frDate) });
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
    <Modal isOpen={isOpen} onClose={handleClose} title={`Nouveau rapport — ${CULTE_REPORT_TYPE_LABELS[reportType]}`}>
      {done ? (
        <>
          <div className="p-6 space-y-4 text-center overflow-y-auto flex-1" role="status">
            <img src="/illustrations/rapport-envoye.webp" alt="" width={900} height={678} className="mx-auto w-full max-w-[320px] rounded-2xl" />
            <h3 className="text-xl font-semibold text-[#1C2321]">Rapport envoyé, merci !</h3>
            <p className="text-sm text-[#5B6461]">
              Le rapport {CULTE_REPORT_TYPE_LABELS[reportType]} du culte « {done.culte} » est enregistré. La direction peut le consulter dès maintenant.
            </p>
            {done.actions > 0 && (
              <p className="text-sm text-[#1E6B3F] bg-[#E3F3E9] rounded-xl px-3 py-2">
                {done.actions} action{done.actions > 1 ? 's ajoutées' : ' ajoutée'} au plan d'actions{reportType === 'sono' ? ' (problèmes signalés et besoins)' : ''}.
              </p>
            )}
          </div>
          <div className="px-6 py-4 border-t border-gray-100 flex justify-end">
            <button
              type="button"
              onClick={finish}
              className="min-h-[44px] px-5 text-sm font-semibold text-white bg-[#0E4D3F] hover:bg-[#0E4D3F]/90 rounded-lg"
            >
              Terminer
            </button>
          </div>
        </>
      ) : (
      <>
      {/* Progression */}
      <div className="px-6 pt-4 flex items-center gap-2">
        {steps.map((s, i) => (
          <div key={s.key} className="flex items-center flex-1 last:flex-none">
            <div
              className={`flex items-center justify-center w-7 h-7 rounded-full text-xs font-semibold flex-shrink-0 ${
                i < stepIndex ? 'bg-[#0E4D3F] text-white' : i === stepIndex ? 'bg-[#0E4D3F]/15 text-[#0E4D3F] border-2 border-[#0E4D3F]' : 'bg-gray-100 text-gray-400'
              }`}
            >
              {i < stepIndex ? <Check className="w-4 h-4" /> : i + 1}
            </div>
            {i < steps.length - 1 && <div className={`flex-1 h-0.5 mx-1 ${i < stepIndex ? 'bg-[#0E4D3F]' : 'bg-gray-100'}`} />}
          </div>
        ))}
      </div>
      <p className="px-6 pt-2 text-sm font-medium text-gray-700">
        Étape {stepIndex + 1} sur {steps.length} — {currentStep.label}
      </p>

      <div className="p-6 space-y-6 overflow-y-auto flex-1">
        {currentStep.key === 'event' && (
          <div className="space-y-4">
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

              {reportType === 'academie' && !loadingEvents && (
                <p className="mt-1 text-xs text-[#5B6461]">
                  {academie.sessionStart
                    ? `Les dimanches de la session académique (depuis le ${frDate(academie.sessionStart)}${academie.sessionEnd ? ` jusqu'au ${frDate(academie.sessionEnd)}` : ''}). Un rapport par classe.`
                    : "La session académique n'est pas encore ouverte : indiquez la date de rentrée dans « Session académique », sur la page des rapports de l'Académie."}
                </p>
              )}

              {!loadingEvents && eligibleEvents.length === 0 && !showCreateEvent && (
                <p className="mt-1 text-xs text-amber-600">
                  Aucun culte disponible — soit vous avez déjà soumis votre rapport pour tous les cultes récents, soit celui d'aujourd'hui n'a pas encore été créé.
                </p>
              )}

              {reportType === 'sainte_cene' && (
                <p className="mt-1 text-xs text-[#5B6461]">
                  Les cultes du dimanche sont proposés. Sainte Cène de rupture de jeûne l'après-midi : utilisez « Créer ce culte » et donnez-lui un nom avec « Rupture de jeûne ».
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
          </div>
        )}

        {currentStep.key === 'data' && (
          <>
            {reportType === 'adn' && adnPrefillCount !== null && (
              <p className="text-xs bg-brand-50 text-brand-700 border border-brand-200 rounded-md px-3 py-2">
                Pré-rempli à partir de {adnPrefillCount} âme{adnPrefillCount > 1 ? 's' : ''} déjà enregistrée{adnPrefillCount > 1 ? 's' : ''} pour ce culte — vérifiez avant de soumettre.
              </p>
            )}
            {reportType === 'worship' && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-3">
                  <label className={labelCls}>Orateur</label>
                  <select value={values.speakerName} onChange={(e) => handleFieldChange('speakerName', e.target.value)} className={inputCls}>
                    <option value="">Sélectionner un orateur</option>
                    {speakers.map((sp) => (
                      <option key={sp.id} value={sp.name}>{sp.name}</option>
                    ))}
                    {values.speakerName && !speakers.some((sp) => sp.name === values.speakerName) && (
                      <option value={values.speakerName}>{values.speakerName}</option>
                    )}
                  </select>
                  {fromBrief && (
                    <p className="mt-1 text-xs text-[#0E4D3F]">Orateur et thème repris du brief de ce culte : vérifiez-les.</p>
                  )}
                </div>
                <label className="block">
                  <span className={labelCls}>Heure de début réelle</span>
                  <input type="time" value={values.actualStart} onChange={(e) => handleFieldChange('actualStart', e.target.value)} className={inputCls} />
                </label>
                <label className="block">
                  <span className={labelCls}>Heure de fin réelle</span>
                  <input type="time" value={values.actualEnd} onChange={(e) => handleFieldChange('actualEnd', e.target.value)} className={inputCls} />
                </label>
                {values.actualStart && values.actualEnd && values.actualEnd > values.actualStart && (
                  <p className="self-end pb-3 text-sm text-[#5B6461]">
                    Durée : {(() => { const [h1, m1] = values.actualStart.split(':').map(Number); const [h2, m2] = values.actualEnd.split(':').map(Number); const d = h2 * 60 + m2 - (h1 * 60 + m1); return `${Math.floor(d / 60)} h ${String(d % 60).padStart(2, '0')}`; })()}
                  </p>
                )}
                {plannedTimes && (
                  <div className="sm:col-span-3 rounded-xl bg-[#F7F5F0] px-3 py-2 text-sm text-[#1C2321]" data-testid="planned-vs-actual">
                    <p>
                      Prévu au brief : <strong>{hhmm(plannedTimes.start)}{plannedTimes.end ? ` – ${hhmm(plannedTimes.end)}` : ''}</strong>
                    </p>
                    {gapText(plannedTimes.start, values.actualStart, 'début') || gapText(plannedTimes.end, values.actualEnd, 'fin') ? (
                      <p className="text-[#8A5A0B]">
                        {[gapText(plannedTimes.start, values.actualStart, 'Début'), gapText(plannedTimes.end, values.actualEnd, 'Fin')].filter(Boolean).join(' · ')}
                      </p>
                    ) : values.actualStart ? (
                      <p className="text-[#1E6B3F]">À l'heure prévue.</p>
                    ) : null}
                  </div>
                )}
              </div>
            )}
            <CulteReportFields reportType={reportType} values={values} onChange={handleFieldChange} academieClasses={academieClasses} academieHint={academieHint} />
            {reportType === 'worship' && (
              <div className="rounded-xl border border-[#E7E1D6] bg-white p-3 text-sm" data-testid="report-youtube">
                <p className="font-semibold text-[#1C2321]">En ligne : direct YouTube (lecture seule)</p>
                {youtubeLive === undefined ? (
                  <p className="text-[#5B6461] mt-1">Recherche du direct de ce culte…</p>
                ) : youtubeLive === null ? (
                  <p className="text-[#5B6461] mt-1">Aucun direct trouvé pour ce culte (pas de diffusion, ou statistiques pas encore synchronisées).</p>
                ) : (
                  <div className="mt-1 text-[#1C2321] space-y-0.5">
                    <p className="text-[#5B6461] truncate">{youtubeLive.title}</p>
                    <p><strong>{youtubeLive.views.toLocaleString('fr-FR')}</strong> vues{youtubeLive.peakConcurrent != null && <> · pic de <strong>{youtubeLive.peakConcurrent}</strong> spectateurs en même temps</>}</p>
                    {youtubeLive.avgViewDurationSec != null && (
                      <p className="text-[#5B6461]">Durée moyenne de visionnage : {Math.round(youtubeLive.avgViewDurationSec / 60)} min</p>
                    )}
                  </div>
                )}
              </div>
            )}
          </>
        )}
        {currentStep.key === 'data-before' && (
          <>
            {controlItems.length > 0 && (
              <div className="rounded-xl border border-[#E7E1D6] bg-[#F7F5F0] p-3 text-sm" data-testid="sono-control">
                <p className="font-semibold text-[#1C2321]">Votre contrôle de préparation pour ce culte</p>
                <ul className="mt-1 space-y-0.5">
                  {controlItems.map((i) => (
                    <li key={i.id} className={i.status === 'ok' ? 'text-[#1E6B3F]' : i.status === 'nok' ? 'text-[#B42318]' : 'text-[#5B6461]'}>
                      {i.status === 'ok' ? '✓' : i.status === 'nok' ? '✗' : '•'} {i.task}
                      {i.status === 'pending' ? ' (pas encore coché)' : ''}
                      {i.status === 'nok' && i.observation ? ` — ${i.observation}` : ''}
                    </li>
                  ))}
                </ul>
                {sonoFromControl.length > 0 && (
                  <p className="mt-1 text-xs text-[#5B6461]">Les points du rapport qui correspondent sont déjà cochés d'après ce contrôle : vérifiez-les.</p>
                )}
              </div>
            )}
            <CulteReportFields reportType={reportType} values={values} onChange={handleFieldChange} sonoSection="before" sonoFromControl={sonoFromControl} />
          </>
        )}
        {currentStep.key === 'data-during' && (
          <CulteReportFields reportType={reportType} values={values} onChange={handleFieldChange} sonoSection="during" />
        )}
        {currentStep.key === 'data-after' && values.sonoAfterPending && (
          <div className="rounded-2xl border border-[#E7E1D6] bg-[#FBF1DC] p-4 space-y-2">
            <p className="text-sm text-[#8A5A0B]">
              Vous compléterez « Après le culte » plus tard (habillage des photos, replay audio, archivage sur le NAS). Le rapport « Avant » et « Pendant » sera envoyé maintenant.
            </p>
            <button type="button" onClick={() => handleFieldChange('sonoAfterPending', false)} className="text-sm font-medium text-[#0E4D3F] hover:underline">
              Finalement, je remplis cette partie maintenant
            </button>
          </div>
        )}
        {currentStep.key === 'data-after' && !values.sonoAfterPending && (
          <div className="rounded-2xl border border-[#E7E1D6] bg-[#F7F5F0] px-4 py-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-[#5B6461]">Pas encore fait (replay, archivage…) ? Envoyez « Avant » et « Pendant » maintenant.</p>
            <button
              type="button"
              onClick={() => { handleFieldChange('sonoAfterPending', true); setStepIndex((i) => Math.min(i + 1, steps.length - 1)); }}
              className="text-sm font-medium text-[#0E4D3F] hover:underline"
            >
              Compléter plus tard →
            </button>
          </div>
        )}
        {currentStep.key === 'data-after' && !values.sonoAfterPending && (
          <CulteReportFields reportType={reportType} values={values} onChange={handleFieldChange} sonoSection="after" />
        )}

        {currentStep.key === 'notes' && (
          <div className="space-y-6">
            {selectedEvent && (
              <p className="text-xs text-gray-500">
                Culte : <span className="font-medium text-gray-700">{frDate(selectedEvent.serviceDate)} — {selectedEvent.meetingTypeName}</span>
              </p>
            )}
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
          </div>
        )}
      </div>

      <div className="px-6 py-4 border-t border-gray-100 flex justify-between gap-3">
        <button
          type="button"
          onClick={stepIndex === 0 ? handleClose : goBack}
          disabled={!!savedReport && stepIndex > 0}
          className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 disabled:opacity-40"
        >
          {stepIndex === 0 ? 'Annuler' : 'Précédent'}
        </button>
        {isLastStep ? (
          <button
            type="button"
            onClick={handleSubmit}
            disabled={isSubmitting}
            className="px-4 py-2 text-sm font-medium text-white bg-[#0E4D3F] hover:bg-[#0E4D3F]/90 rounded-lg disabled:opacity-50"
          >
            {isSubmitting ? 'Enregistrement...' : savedReport ? 'Réessayer la fiche de débrief' : 'Enregistrer le rapport'}
          </button>
        ) : (
          <button
            type="button"
            onClick={goNext}
            className="px-4 py-2 text-sm font-medium text-white bg-[#0E4D3F] hover:bg-[#0E4D3F]/90 rounded-lg"
          >
            Suivant
          </button>
        )}
      </div>
      </>
      )}
    </Modal>
    </>
  );
}
