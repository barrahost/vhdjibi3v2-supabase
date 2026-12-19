import { useCallback, useEffect, useMemo, useState } from 'react';
import { setUnsavedWork } from '../lib/appUpdate';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, CalendarClock } from 'lucide-react';
import toast from 'react-hot-toast';
import { BriefTab } from '../components/culteBrief/BriefTab';
import { ChecklistTab } from '../components/culteBrief/ChecklistTab';
import { DebriefTab } from '../components/culteBrief/DebriefTab';
import { ActionsTab } from '../components/culteBrief/ActionsTab';
import { ExceptionalCulteModal } from '../components/culteBrief/ExceptionalCulteModal';
import { EmptyState, ModuleNotReady, Spinner } from '../components/culteBrief/ui';
import { ConfirmModal } from '../components/ui/ConfirmModal';
import { useConfirmModal } from '../hooks/useConfirmModal';
import { useCulteAccess } from '../hooks/useCulteAccess';
import { useCulteModule } from '../hooks/useCulteModule';
import { capitalize, formatDayFr, formatRangeFr, formatTimeFr, getEventPhase, shortServiceLabel } from '../lib/culteTiming';
import { CulteCockpitService, type EventSummary } from '../services/culteBrief.service';
import type { CulteEventInfo } from '../types/culteBrief.types';

type TabKey = 'brief' | 'controle' | 'debrief' | 'actions';

const TABS: { key: TabKey; label: string }[] = [
  { key: 'brief', label: 'Brief' },
  { key: 'controle', label: 'Contrôle' },
  { key: 'debrief', label: 'Débrief' },
  { key: 'actions', label: 'Actions' },
];

const isTabKey = (value: string | null): value is TabKey => TABS.some((t) => t.key === value);

export default function CulteCockpit() {
  const { eventId } = useParams<{ eventId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const { enabled, loading: moduleLoading } = useCulteModule();
  const access = useCulteAccess();

  const [event, setEvent] = useState<CulteEventInfo | null>(null);
  const [dayEvents, setDayEvents] = useState<CulteEventInfo[]>([]);
  const [summary, setSummary] = useState<EventSummary | null>(null);
  const [loading, setLoading] = useState(true);

  // Brief et Débrief contiennent de la saisie : une fois ouverts, ils restent montés (masqués) quand on passe à
  // un autre onglet, et le cockpit sait s'il reste une saisie non enregistrée avant de changer de culte.
  const navigate = useNavigate();
  const { confirm, confirmModalProps } = useConfirmModal();
  const [visited, setVisited] = useState<Record<string, boolean>>({});
  const [dirtyTabs, setDirtyTabs] = useState({ brief: false, debrief: false });
  const anyDirty = dirtyTabs.brief || dirtyTabs.debrief;
  const setBriefDirty = useCallback((dirty: boolean) => setDirtyTabs((prev) => (prev.brief === dirty ? prev : { ...prev, brief: dirty })), []);
  const setDebriefDirty = useCallback((dirty: boolean) => setDirtyTabs((prev) => (prev.debrief === dirty ? prev : { ...prev, debrief: dirty })), []);

  useEffect(() => {
    setUnsavedWork('culte-cockpit', anyDirty); // pas de mise à jour automatique pendant une saisie
    return () => setUnsavedWork('culte-cockpit', false);
  }, [anyDirty]);

  useEffect(() => {
    if (!anyDirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [anyDirty]);

  /** Quitte l'écran (autre culte, retour au hub) en demandant confirmation s'il reste une saisie non enregistrée. */
  const guardedNavigate = async (to: string) => {
    if (anyDirty) {
      const ok = await confirm('Vous avez des modifications non enregistrées. Quitter sans les enregistrer ?', {
        title: 'Modifications non enregistrées',
        confirmLabel: 'Quitter sans enregistrer',
        variant: 'warning',
      });
      if (!ok) return;
    }
    navigate(to);
  };

  const [reloadKey, setReloadKey] = useState(0);
  const [exceptionOpen, setExceptionOpen] = useState(false);

  const loadSummary = useCallback(async () => {
    if (!eventId) return;
    try {
      const summaries = await CulteCockpitService.getSummaries([eventId]);
      setSummary(summaries[eventId] ?? null);
    } catch (error) {
      console.error('Error loading event summary:', error);
    }
  }, [eventId]);

  useEffect(() => {
    if (!enabled || !eventId) return;
    let cancelled = false;
    setLoading(true);
    (async () => {
      try {
        const info = await CulteCockpitService.getEventInfo(eventId);
        if (cancelled) return;
        setEvent(info);
        if (info) {
          const siblings = await CulteCockpitService.getDayEvents(info.serviceDate);
          if (cancelled) return;
          setDayEvents(siblings.some((e) => e.id === info.id) ? siblings : [...siblings, info]);
          await loadSummary();
        }
      } catch (error) {
        console.error('Error loading event:', error);
        toast.error('Erreur lors du chargement du culte');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [enabled, eventId, loadSummary, reloadKey]);

  // « 2e culte » resté seul ce jour-là (l'autre est annulé) : la fiche de timing dit « Culte unique »
  const tabEvent = useMemo(() => {
    if (!event) return null;
    const single = !event.cancelled && dayEvents.length === 1 && /^\d/.test(shortServiceLabel(event.meetingTypeName));
    return single ? { ...event, singleService: true } : event;
  }, [event, dayEvents]);

  const requestedTab = searchParams.get('tab');
  const defaultTab = useMemo<TabKey>(() => {
    if (!event) return 'brief';
    const phase = getEventPhase(event);
    return phase === 'before' ? 'brief' : phase === 'during' ? 'controle' : 'debrief';
  }, [event]);
  const tab: TabKey = isTabKey(requestedTab) ? requestedTab : defaultTab;

  const selectTab = (key: TabKey) => {
    const next = new URLSearchParams(searchParams);
    next.set('tab', key);
    setSearchParams(next, { replace: true });
  };

  useEffect(() => {
    if (tab === 'brief' || tab === 'debrief') setVisited((prev) => (prev[tab] ? prev : { ...prev, [tab]: true }));
  }, [tab]);

  if (moduleLoading) return <Spinner />;
  if (!enabled) return <ModuleNotReady />;
  if (loading || access.loading) return <Spinner />;
  if (!event) return <EmptyState>Ce culte est introuvable.</EmptyState>;

  const badge = (key: TabKey): { text: string; tone: string } | null => {
    if (!summary) return null;
    if (key === 'controle') {
      if (summary.checklist.nok > 0) return { text: String(summary.checklist.nok), tone: 'bg-red-500 text-white' };
      if (summary.checklist.pending > 0) return { text: String(summary.checklist.pending), tone: 'bg-gray-200 text-gray-700' };
    }
    if (key === 'actions' && summary.actionsOpen > 0) {
      return { text: String(summary.actionsOpen), tone: summary.actionsOverdue > 0 ? 'bg-red-500 text-white' : 'bg-gray-200 text-gray-700' };
    }
    if (key === 'brief' && summary.brief === 'ready') return { text: '✓', tone: 'bg-green-500 text-white' };
    return null;
  };

  const tabProps = { event: tabEvent ?? event, dayEvents, access, onChanged: loadSummary };
  const exceptionModal = (
    <ExceptionalCulteModal
      event={event}
      isOpen={exceptionOpen}
      onClose={() => setExceptionOpen(false)}
      onSaved={() => setReloadKey((k) => k + 1)}
      actor={{ id: access.userId, name: access.userName }}
    />
  );

  return (
    <div className="space-y-4">
      <div>
        <Link
          to="/cultes"
          onClick={(e) => {
            if (!anyDirty) return;
            e.preventDefault();
            void guardedNavigate('/cultes');
          }}
          className="inline-flex items-center gap-1 text-sm text-gray-500 hover:text-[#0E4D3F]"
        >
          <ArrowLeft className="w-4 h-4" /> Cultes
        </Link>
        <div className="mt-1 flex flex-wrap items-start justify-between gap-2">
          <div>
            <h1 className={`text-xl sm:text-2xl font-bold ${event.cancelled ? 'text-gray-400 line-through' : 'text-gray-900'}`}>{event.meetingTypeName}</h1>
            <p className="text-sm text-gray-500">
              {capitalize(formatDayFr(event.serviceDate))}
              {event.startTime && ` · ${formatRangeFr(event.startTime, event.endTime)}`}
              {event.startTimeOverride && !event.cancelled && (
                <span className="ml-2 inline-flex items-center rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">Horaire exceptionnel</span>
              )}
              {tabEvent?.singleService && (
                <span className="ml-2 inline-flex items-center rounded-full bg-[#E7F0EC] px-2 py-0.5 text-xs font-semibold text-[#0E4D3F]">Culte unique</span>
              )}
            </p>
          </div>
          {access.isManager && (
            <button
              type="button"
              onClick={() => setExceptionOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-[#0E4D3F] hover:bg-gray-50"
            >
              <CalendarClock className="w-4 h-4" /> Culte exceptionnel
            </button>
          )}
        </div>
        {event.cancelled && (
          <div className="mt-3 rounded-xl border border-gray-300 bg-gray-50 px-4 py-3 text-sm text-gray-700" data-testid="culte-cancelled">
            <strong>Ce culte est annulé.</strong>
            {event.cancelReason && <> {event.cancelReason}.</>} Il n'attend ni brief, ni contrôle, ni rapport, ni débrief.
          </div>
        )}

        {dayEvents.length > 1 && (
          <div className="mt-3 inline-flex rounded-lg bg-gray-100 p-1 gap-1" role="tablist" aria-label="Cultes du jour">
            {dayEvents.map((e) => (
              <Link
                key={e.id}
                to={`/cultes/${e.id}?tab=${tab}`}
                onClick={(click) => {
                  if (!anyDirty || e.id === event.id) return;
                  click.preventDefault();
                  void guardedNavigate(`/cultes/${e.id}?tab=${tab}`);
                }}
                role="tab"
                aria-selected={e.id === event.id}
                className={`px-3 py-1.5 text-sm rounded-md transition-colors ${
                  e.id === event.id ? 'bg-white shadow-sm font-semibold text-[#0E4D3F]' : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                {shortServiceLabel(e.meetingTypeName)}
                {e.startTime && <span className="ml-1.5 text-xs text-gray-400">{formatTimeFr(e.startTime)}</span>}
              </Link>
            ))}
          </div>
        )}
      </div>

      <div className="flex gap-1 border-b border-gray-200 overflow-x-auto" role="tablist">
        {TABS.map((t) => {
          const b = badge(t.key);
          return (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={tab === t.key}
              onClick={() => selectTab(t.key)}
              className={`flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium border-b-2 -mb-px whitespace-nowrap transition-colors ${
                tab === t.key ? 'border-[#0E4D3F] text-[#0E4D3F]' : 'border-transparent text-gray-500 hover:text-gray-800'
              }`}
            >
              {t.label}
              {b && <span className={`min-w-[18px] h-[18px] px-1 rounded-full text-[11px] leading-[18px] text-center font-semibold ${b.tone}`}>{b.text}</span>}
            </button>
          );
        })}
      </div>

      {(visited.brief || tab === 'brief') && (
        <div role="tabpanel" hidden={tab !== 'brief'}>
          <BriefTab {...tabProps} active={tab === 'brief'} onDirtyChange={setBriefDirty} />
        </div>
      )}
      {tab === 'controle' && (
        <div role="tabpanel">
          <ChecklistTab {...tabProps} />
        </div>
      )}
      {(visited.debrief || tab === 'debrief') && (
        <div role="tabpanel" hidden={tab !== 'debrief'}>
          <DebriefTab {...tabProps} active={tab === 'debrief'} onDirtyChange={setDebriefDirty} />
        </div>
      )}
      {tab === 'actions' && (
        <div role="tabpanel">
          <ActionsTab {...tabProps} />
        </div>
      )}

      <ConfirmModal {...confirmModalProps} />
      {exceptionModal}
    </div>
  );
}
