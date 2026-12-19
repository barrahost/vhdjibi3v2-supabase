import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarRange, ChevronRight, ClipboardList, Settings2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { EmptyState, ModuleNotReady, Pill, Spinner, StepGuide } from '../components/culteBrief/ui';
import { TutorialVideoCard } from '../components/culteBrief/TutorialVideo';
import { DelegationsCard } from '../components/culteBrief/DelegationsCard';
import { useCulteAccess } from '../hooks/useCulteAccess';
import { useCulteModule } from '../hooks/useCulteModule';
import { capitalize, daysFromToday, formatTimeFr, getEventPhase, isEventFinished, shortServiceLabel, todayISO, serviceLabelOf, serviceNameOf } from '../lib/culteTiming';
import { CulteCockpitService, type EventSummary } from '../services/culteBrief.service';
import { CulteActionService, summarizeActions } from '../services/culteAction.service';
import type { CulteAction, CulteEventInfo } from '../types/culteBrief.types';

/** « demain », « dans 3 jours », « aujourd'hui »… pour situer un culte. */
function relativeDay(iso: string): string {
  const diff = daysFromToday(iso);
  if (diff === 0) return "aujourd'hui";
  if (diff === 1) return 'demain';
  if (diff > 1) return `dans ${diff} jours`;
  if (diff === -1) return 'hier';
  return `il y a ${-diff} jours`;
}

const shortDay = (iso: string) => {
  const d = new Date(`${iso}T00:00:00`);
  return {
    day: d.getDate(),
    month: d.toLocaleDateString('fr-FR', { month: 'short' }),
    long: capitalize(d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'short' })),
  };
};

const eventTitle = (event: CulteEventInfo) =>
  `${serviceLabelOf(event)}${event.startTime ? ` · ${formatTimeFr(event.startTime)}` : ''}`;

/** L'étape à faire maintenant pour ce culte, selon le moment et le rôle : c'est le bouton du bandeau. */
function nextStep(event: CulteEventInfo, summary: EventSummary | undefined, isManager: boolean): { label: string; tab: string } {
  const phase = getEventPhase(event);
  if (phase === 'after') return { label: 'Faire le débrief', tab: 'debrief' };
  if (phase === 'during') return { label: 'Faire le contrôle', tab: 'controle' };
  if (summary?.brief !== 'ready') return isManager ? { label: 'Préparer le brief', tab: 'brief' } : { label: 'Voir le culte', tab: 'brief' };
  return { label: isManager ? 'Voir le brief' : 'Lire le brief', tab: 'brief' };
}

function StatusPills({ event, summary, finished }: { event: CulteEventInfo; summary?: EventSummary; finished: boolean }) {
  const s = summary;
  const c = s?.checklist;
  return (
    <div className="flex flex-wrap gap-1.5" data-event={event.id}>
      {!finished && (
        s?.brief === 'ready' ? <Pill tone="green">Brief prêt</Pill>
        : s?.brief === 'draft' ? <Pill tone="amber">Brief en préparation</Pill>
        : <Pill tone="gray">Brief à préparer</Pill>
      )}
      {c && c.total > 0 && (
        <>
          <Pill tone={c.ok === c.total ? 'green' : 'gray'}>{c.ok}/{c.total} contrôlés</Pill>
          {c.nok > 0 && <Pill tone="red">{c.nok} non OK</Pill>}
        </>
      )}
      {finished && (
        s?.debrief === 'done' ? <Pill tone="green">Débrief clôturé</Pill>
        : (s?.debriefSheets ?? 0) > 0 ? <Pill tone="blue">{s?.debriefSheets} fiche(s) de débrief</Pill>
        : <Pill tone="amber">Débrief à faire</Pill>
      )}
      {(s?.actionsOpen ?? 0) > 0 && (
        <Pill tone={(s?.actionsOverdue ?? 0) > 0 ? 'red' : 'gray'}>
          {s?.actionsOpen} action(s){(s?.actionsOverdue ?? 0) > 0 ? ` dont ${s?.actionsOverdue} en retard` : ''}
        </Pill>
      )}
    </div>
  );
}

/** Une ligne de culte : la date en gros à gauche, le culte et où il en est. */
function EventRow({ event, summary, past }: { event: CulteEventInfo; summary?: EventSummary; past: boolean }) {
  const d = shortDay(event.serviceDate);
  // Un culte du jour dont l'heure de fin est passée est déjà à débriefer (le débrief a lieu le soir même)
  const finished = past || isEventFinished(event);
  return (
    <Link
      to={`/cultes/${event.id}`}
      data-testid="culte-row"
      className="flex items-center gap-3 bg-white border border-[#E7E1D6] rounded-2xl px-4 py-3.5 hover:border-[#0E4D3F]/40 transition-colors"
    >
      <span className="w-11 flex-shrink-0 flex flex-col items-center text-center" aria-label={d.long}>
        <strong className="text-xl leading-none text-[#1C2321]">{d.day}</strong>
        <span className="text-xs text-[#5B6461]">{d.month}</span>
      </span>
      <span className="min-w-0 flex-1 flex flex-col gap-1.5">
        <strong className={`text-[15px] ${event.cancelled ? 'text-[#5B6461] line-through' : 'text-[#1C2321]'}`}>{eventTitle(event)}</strong>
        {event.cancelled ? (
          <span className="flex flex-wrap gap-1.5">
            <Pill tone="gray">Annulé</Pill>
            {event.cancelReason && <span className="text-xs text-[#5B6461]">{event.cancelReason}</span>}
          </span>
        ) : (
          <StatusPills event={event} summary={summary} finished={finished} />
        )}
      </span>
      <ChevronRight className="w-5 h-5 text-[#5B6461] flex-shrink-0" aria-hidden="true" />
    </Link>
  );
}

export default function CulteHub() {
  const { enabled, loading: moduleLoading } = useCulteModule();
  const access = useCulteAccess();
  const { canManageAction } = access;
  const [events, setEvents] = useState<CulteEventInfo[]>([]);
  const [summaries, setSummaries] = useState<Record<string, EventSummary>>({});
  const [actions, setActions] = useState<CulteAction[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const list = await CulteCockpitService.listHubEvents();
      setEvents(list);
      const [sums, openActions] = await Promise.all([
        CulteCockpitService.getSummaries(list.map((e) => e.id)),
        CulteActionService.list({ scope: 'open' }),
      ]);
      setSummaries(sums);
      setActions(openActions.filter((a) => canManageAction(a)));
    } catch (error) {
      console.error('Error loading culte hub:', error);
      toast.error('Erreur lors du chargement des cultes');
    } finally {
      setLoading(false);
    }
  }, [canManageAction]);

  useEffect(() => {
    if (enabled && !access.loading) load();
  }, [enabled, access.loading, load]);

  const { upcoming, past, hero, toDebrief } = useMemo(() => {
    const today = todayISO();
    const upcomingList = events.filter((e) => e.serviceDate >= today && !isEventFinished(e));
    const pastList = events.filter((e) => e.serviceDate < today || isEventFinished(e)).reverse();
    // Débrief en attente d'un culte de la semaine écoulée : on le rappelle au-dessus de la liste (jamais un culte annulé)
    const pending = pastList.find((e) => !e.cancelled && daysFromToday(e.serviceDate) >= -7 && summaries[e.id]?.debrief !== 'done') ?? null;
    // Un culte annulé reste dans la liste (barré, pour pouvoir le rétablir) mais n'est jamais le « prochain culte »
    const nextOne = upcomingList.find((e) => !e.cancelled) ?? null;
    return {
      hero: nextOne,
      upcoming: upcomingList.filter((e) => e !== nextOne),
      past: pastList.slice(0, 8),
      toDebrief: pending,
    };
  }, [events, summaries]);

  if (moduleLoading) return <Spinner />;
  if (!enabled) return <ModuleNotReady />;
  if (loading || access.loading) return <Spinner />;

  const summary = summarizeActions(actions);
  const heroStep = hero ? nextStep(hero, summaries[hero.id], access.canEditBrief) : null;

  return (
    <div className="space-y-5 max-w-3xl">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[30px] leading-tight">Cultes</h1>
          <p className="text-[15px] text-[#5B6461] mt-1">Préparer, contrôler, débriefer, suivre.</p>
        </div>
        {access.isManager && (
          <div className="flex gap-4 text-sm">
            <Link to="/parametres-controle" className="inline-flex items-center gap-1.5 min-h-[44px] text-[#0E4D3F] font-medium hover:underline">
              <Settings2 className="w-4 h-4" /> Modèles de contrôle
            </Link>
            <Link to="/parametres-programme-recurrent" className="inline-flex items-center gap-1.5 min-h-[44px] text-[#0E4D3F] font-medium hover:underline">
              <CalendarRange className="w-4 h-4" /> Programme
            </Link>
          </div>
        )}
      </div>

      {/* Bandeau : le prochain culte et ce qu'il y a à faire maintenant */}
      {hero && heroStep && (
        <section className="bg-[#0E4D3F] text-[#FAF7F1] rounded-3xl overflow-hidden flex flex-col md:flex-row" data-testid="culte-hero">
          <div className="bg-[#F6F2EA] h-[150px] md:h-auto md:w-64 flex-shrink-0">
            <img src="/illustrations/preparation.webp" alt="" width={900} height={672} className="w-full h-full object-cover object-[center_60%]" />
          </div>
          <div className="p-5 flex flex-col gap-3">
            <span className="text-xs font-semibold uppercase tracking-[0.08em] text-[#E8C98A]">
              {shortDay(hero.serviceDate).long} · {relativeDay(hero.serviceDate)}
            </span>
            <strong className="text-[19px] leading-snug">{serviceNameOf(hero)}{hero.startTime ? ` · ${formatTimeFr(hero.startTime)}` : ''}</strong>
            <p className="text-sm text-[#FAF7F1]/80">
              {summaries[hero.id]?.brief === 'ready' ? 'Brief prêt' : summaries[hero.id]?.brief === 'draft' ? 'Brief en préparation' : 'Brief pas encore préparé'}
              {(summaries[hero.id]?.checklist.total ?? 0) > 0 && ` · ${summaries[hero.id]?.checklist.ok}/${summaries[hero.id]?.checklist.total} points contrôlés`}
            </p>
            <Link
              to={`/cultes/${hero.id}?tab=${heroStep.tab}`}
              className="self-start inline-flex items-center gap-2 min-h-[44px] px-5 rounded-xl bg-[#C8922A] text-[#1C2321] font-semibold text-[15px] hover:bg-[#d39d36]"
            >
              {heroStep.label} <ChevronRight className="w-4 h-4" aria-hidden="true" />
            </Link>
          </div>
        </section>
      )}

      {/* Débrief en retard d'un culte récent */}
      {toDebrief && (
        <Link
          to={`/cultes/${toDebrief.id}?tab=debrief`}
          data-testid="culte-to-debrief"
          className="flex items-center gap-3 bg-[#FBF1DC] border border-[#C8922A]/40 rounded-2xl px-4 py-3.5"
        >
          <span className="flex-1 min-w-0 flex flex-col gap-0.5">
            <strong className="text-[15px] text-[#1C2321]">Débrief à faire</strong>
            <span className="text-sm text-[#8A5A0B]">{shortDay(toDebrief.serviceDate).long} · {eventTitle(toDebrief)}</span>
          </span>
          <span className="inline-flex items-center min-h-[44px] px-4 rounded-xl bg-white text-[#8A5A0B] text-sm font-semibold border border-[#C8922A]/40">Faire le débrief</span>
        </Link>
      )}

      <Link to="/plan-actions" className="flex items-center gap-3 bg-white border border-[#E7E1D6] rounded-2xl px-4 py-3.5 hover:border-[#0E4D3F]/40 transition-colors">
        <span className="w-10 h-10 rounded-xl bg-[#FBF1DC] text-[#8A5A0B] inline-flex items-center justify-center flex-shrink-0">
          <ClipboardList className="w-5 h-5" aria-hidden="true" />
        </span>
        <span className="flex-1 min-w-0 flex flex-col gap-0.5">
          <strong className="text-base text-[#1C2321]">Plan d'actions</strong>
          <span className="text-sm text-[#5B6461]">
            {summary.open} ouverte(s)
            {summary.overdue > 0 && <> · <span className="text-[#B42318] font-semibold">{summary.overdue} en retard</span></>}
            {summary.toArbitrate > 0 && <> · <span className="text-[#8A5A0B] font-semibold">{summary.toArbitrate} à arbitrer</span></>}
          </span>
        </span>
        <ChevronRight className="w-5 h-5 text-[#5B6461]" aria-hidden="true" />
      </Link>

      <DelegationsCard access={access} />

      <TutorialVideoCard video={access.isManager ? 'direction' : 'responsables'} other={access.isManager ? 'responsables' : 'direction'} />

      <StepGuide
        storageKey="cultes-hub"
        title="Comment ça marche ? 4 étapes par culte"
        steps={[
          <><strong>Brief</strong> (avant) : la direction du culte prépare le planning et appuie sur « Marquer prêt et prévenir ». Chaque responsable le lit.</>,
          <><strong>Contrôle</strong> (juste avant) : chaque responsable vérifie les points de son département, OK ou Non OK.</>,
          <><strong>Débrief</strong> (après) : chaque responsable remplit la fiche de son département ; la direction fait le débrief général.</>,
          <><strong>Actions</strong> (la semaine) : chaque besoin ou décision devient une action avec un responsable et une date, suivie dans le plan d'actions.</>,
        ]}
      />

      {events.length === 0 ? (
        <EmptyState>
          Aucun culte suivi pour l'instant.{' '}
          {access.isManager ? (
            <>
              Activez « Brief et contrôle » sur vos cultes dans{' '}
              <Link to="/parametres-programme-recurrent" className="text-[#0E4D3F] font-medium hover:underline">Programme récurrent</Link>.
            </>
          ) : (
            'Demandez à un responsable du culte de les activer.'
          )}
        </EmptyState>
      ) : (
        <>
          {upcoming.length > 0 && (
            <section className="space-y-2.5">
              <h2 className="text-xs font-semibold uppercase tracking-[0.08em] text-[#5B6461]">À venir</h2>
              {upcoming.map((e) => <EventRow key={e.id} event={e} summary={summaries[e.id]} past={false} />)}
            </section>
          )}
          {new Date().getDay() === 0 && (
            <p className="text-xs text-[#5B6461]">Les cultes de la semaine prochaine apparaîtront à partir de lundi.</p>
          )}
          {past.length > 0 && (
            <section className="space-y-2.5">
              <h2 className="text-xs font-semibold uppercase tracking-[0.08em] text-[#5B6461]">Récents</h2>
              {past.map((e) => <EventRow key={e.id} event={e} summary={summaries[e.id]} past />)}
            </section>
          )}
        </>
      )}
    </div>
  );
}
