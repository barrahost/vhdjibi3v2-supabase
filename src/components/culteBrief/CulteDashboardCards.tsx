import { CulteReportTodoService } from '../../services/culteReportTodo.service';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { capitalize, daysFromToday, formatDayFr, formatTimeFr, isEventFinished, shortServiceLabel } from '../../lib/culteTiming';
import { Pill } from './ui';
import { CulteActionService, summarizeActions, type ActionsSummary } from '../../services/culteAction.service';
import { CulteCockpitService, type EventSummary } from '../../services/culteBrief.service';
import type { CulteEventInfo } from '../../types/culteBrief.types';

// Cartes du tableau de bord (pasteur, pasteur assistant) qui remplacent « Besoins signalés »
// une fois le module « Cultes » activé. Elles ne s'affichent que si le module l'est : les
// tableaux de bord décident, avec `useCulteModule`, entre l'ancienne carte et celles-ci.

const cardCls = 'bg-white rounded-[20px] border border-[#E7E1D6] p-[18px]';

/** En-tête de carte de la charte : titre à gauche, lien d'accès à droite (zone de 44 px). */
function CardTop({ title, to, linkLabel, count }: { title: string; to: string; linkLabel: string; count?: number }) {
  return (
    <div className="flex items-center justify-between gap-3 mb-2">
      <h2 className="text-[17px] font-semibold text-[#1C2321] flex items-center gap-2">
        {title}
        {!!count && (
          <span className="inline-flex items-center justify-center min-w-[22px] h-[22px] px-1.5 text-xs font-bold text-white bg-[#0E4D3F] rounded-full">{count}</span>
        )}
      </h2>
      <Link to={to} className="inline-flex items-center min-h-[44px] text-sm font-semibold text-[#0E4D3F] hover:underline">
        {linkLabel}
      </Link>
    </div>
  );
}

interface ActionPlanCardProps {
  /** Pasteur assistant : seulement les actions des départements qu'il supervise. */
  departmentNames?: string[];
}

export function ActionPlanDashboardCard({ departmentNames }: ActionPlanCardProps) {
  const [summary, setSummary] = useState<ActionsSummary | null>(null);
  const [failed, setFailed] = useState(false);
  const scopeKey = departmentNames ? departmentNames.join('|') : '*';

  useEffect(() => {
    let cancelled = false;
    CulteActionService.list({ scope: 'open', departmentNames })
      .then((actions) => {
        if (!cancelled) setSummary(summarizeActions(actions));
      })
      .catch((error) => {
        console.error('Error loading action plan summary:', error);
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
    // departmentNames est un tableau recréé à chaque rendu : scopeKey en est l'empreinte stable
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopeKey]);

  return (
    <div className={cardCls} data-testid="dashboard-action-plan">
      <CardTop title="Plan d'actions" to="/plan-actions" linkLabel="Gérer" count={summary?.open} />
      {failed ? (
        <p className="text-sm text-[#5B6461]">Impossible de charger le plan d'actions pour le moment.</p>
      ) : !summary ? (
        <p className="text-sm text-[#5B6461]">Chargement…</p>
      ) : summary.open === 0 ? (
        <div className="flex flex-col items-center text-center gap-2 py-1">
          <img src="/illustrations/repos.webp" alt="" width={150} height={150} className="w-[150px] h-[150px] object-cover mix-blend-multiply" />
          <p className="font-display text-xl font-semibold text-[#1C2321]">Tout est à jour</p>
          <p className="text-sm text-[#5B6461] leading-relaxed">Aucune action en cours. Les décisions du prochain débrief apparaîtront ici.</p>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center gap-1.5 flex-wrap">
            {summary.overdue > 0 && <Pill tone="red">{summary.overdue} en retard</Pill>}
            {summary.toArbitrate > 0 && <Pill tone="amber">{summary.toArbitrate} à arbitrer</Pill>}
            {summary.highPriority > 0 && <Pill tone="red">{summary.highPriority} priorité haute</Pill>}
            <Pill tone="gray">{summary.open} ouverte{summary.open > 1 ? 's' : ''}</Pill>
          </div>
          <Link to="/plan-actions" className="inline-flex items-center gap-1 min-h-[44px] text-sm font-semibold text-[#0E4D3F]">
            Voir les actions <ChevronRight className="w-4 h-4" aria-hidden="true" />
          </Link>
        </div>
      )}
    </div>
  );
}

function dayLabel(iso: string): string {
  const diff = daysFromToday(iso);
  if (diff === 0) return "Aujourd'hui";
  if (diff === 1) return 'Demain';
  if (diff === -1) return 'Hier';
  return capitalize(formatDayFr(iso));
}

function EventLine({ event, summary, finished }: { event: CulteEventInfo; summary?: EventSummary; finished: boolean }) {
  const checklist = summary?.checklist;
  const status: { text: string; tone: 'green' | 'amber' | 'gray' } = finished
    ? summary?.debrief === 'done'
      ? { text: 'Débrief clôturé', tone: 'green' }
      : { text: 'Débrief à faire', tone: 'amber' }
    : summary?.brief === 'ready'
      ? { text: 'Brief prêt', tone: 'green' }
      : summary?.brief === 'draft'
        ? { text: 'Brief en préparation', tone: 'amber' }
        : { text: 'À préparer', tone: 'gray' };
  const d = new Date(`${event.serviceDate}T00:00:00`);
  const day = capitalize(d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric' }));
  // Une précision sous le titre : où en est le contrôle
  const detail =
    checklist && checklist.nok > 0
      ? `${checklist.nok} point(s) non OK au contrôle`
      : checklist && checklist.total > 0
        ? `${checklist.ok}/${checklist.total} points contrôlés`
        : finished
          ? 'Fiches de débrief à remplir'
          : 'Contrôle avant le culte';

  return (
    <li>
      <Link to={`/cultes/${event.id}`} className="flex items-center gap-3 py-3 hover:bg-[#FAF7F1] -mx-2 px-2 rounded-xl">
        <span className="min-w-0 flex-1 flex flex-col gap-0.5">
          <strong className="text-[15px] text-[#1C2321]">
            {day} · {shortServiceLabel(event.meetingTypeName)}{event.startTime ? `, ${formatTimeFr(event.startTime)}` : ''}
          </strong>
          <span className={`text-[13px] ${checklist && checklist.nok > 0 ? 'text-[#B42318]' : 'text-[#5B6461]'}`}>{detail}</span>
        </span>
        <Pill tone={status.tone}>{status.text}</Pill>
      </Link>
    </li>
  );
}

interface CulteGroup {
  date: string;
  events: CulteEventInfo[];
  finished: boolean;
}

/** Un jour de culte est « terminé » quand tous ses cultes le sont : un dimanche, après le 2e culte. */
function groupByDay(events: CulteEventInfo[], now: Date): CulteGroup[] {
  const byDate = new Map<string, CulteEventInfo[]>();
  events.forEach((e) => byDate.set(e.serviceDate, [...(byDate.get(e.serviceDate) ?? []), e]));
  return Array.from(byDate.entries()).map(([date, dayEvents]) => ({
    date,
    events: dayEvents,
    finished: dayEvents.every((e) => isEventFinished(e, now)),
  }));
}

/**
 * Où en est-on dans la boucle hebdomadaire : le prochain jour de culte (brief, contrôle) et, tant que le débrief
 * du dernier jour de culte n'est pas clôturé (le soir même, ou les jours suivants), un rappel pour le faire.
 */
export function UpcomingCultesDashboardCard() {
  const [groups, setGroups] = useState<CulteGroup[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [summaries, setSummaries] = useState<Record<string, EventSummary>>({});

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const list = (await CulteCockpitService.listHubEvents(3, 8)).filter((e) => !e.cancelled);
        // Culte terminé : on prévient (une seule fois) les départements dont le rapport est attendu
        void CulteReportTodoService.notifyDue();
        const days = groupByDay(list, new Date());
        const next = days.find((d) => !d.finished);
        const last = [...days].reverse().find((d) => d.finished);
        const sums = await CulteCockpitService.getSummaries([...(last?.events ?? []), ...(next?.events ?? [])].map((e) => e.id));
        if (cancelled) return;
        // Le jour terminé n'est montré que si son débrief reste à faire
        const toDebrief = last && last.events.some((e) => sums[e.id]?.debrief !== 'done') ? last : null;
        setSummaries(sums);
        setGroups([toDebrief, next ?? null].filter((g): g is CulteGroup => !!g));
      } catch (error) {
        console.error('Error loading upcoming cultes:', error);
        if (!cancelled) setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className={cardCls} data-testid="dashboard-upcoming-cultes">
      <CardTop title="Prochains cultes" to="/cultes" linkLabel="Ouvrir" />
      {failed ? (
        <p className="text-sm text-[#5B6461]">Impossible de charger les cultes pour le moment.</p>
      ) : groups === null ? (
        <p className="text-sm text-[#5B6461]">Chargement…</p>
      ) : groups.length === 0 ? (
        <p className="text-sm text-[#5B6461]">Aucun culte suivi à venir.</p>
      ) : (
        <div className="space-y-2">
          {groups.map((group) => (
            <div key={group.date}>
              <p className="text-xs font-semibold text-[#5B6461] uppercase tracking-[0.08em]">
                {dayLabel(group.date)}
                {group.finished && <span className="ml-1.5 normal-case tracking-normal text-[#8A5A0B]">· débrief à faire</span>}
              </p>
              <ul className="divide-y divide-[#EFEAE0]">
                {group.events.map((event) => (
                  <EventLine key={event.id} event={event} summary={summaries[event.id]} finished={isEventFinished(event)} />
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
