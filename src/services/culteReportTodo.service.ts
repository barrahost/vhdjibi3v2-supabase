import { supabase } from '../lib/supabase';
import { getChurchId } from '../lib/churchId';
import { isEventFinished, shortServiceLabel, todayISO, serviceLabelOf } from '../lib/culteTiming';
import { CulteCockpitService } from './culteBrief.service';
import { CulteDirectory } from './culteDirectory.service';
import { CulteEventService } from './culteEvent.service';
import { CulteNotifyService } from './culteNotify.service';
import { AcademieSettingsService, isAcademieSessionOpen } from './academieSettings.service';
import { isNewcomerReceptionDay } from '../types/evangelized.types';
import { isSainteCeneEvent } from '../utils/culteReportFormHelpers';
import {
  CULTE_REPORT_TYPE_LABELS,
  DEPARTMENT_TO_REPORT_TYPE,
  normalizeDeptName,
  type CulteReportType,
} from '../types/culteReport.types';
import type { BriefContent, CulteEventInfo } from '../types/culteBrief.types';

// Le brief déclenche les rapports : une fois un culte « briefé » terminé, chaque département concerné
// qui a un rapport de culte le voit apparaître dans « Rapports à faire », culte déjà choisi.

export interface ReportTodo {
  eventId: string;
  serviceDate: string;
  meetingTypeName: string;
  singleService?: boolean;
  /** « Dimanche 29/11 · 1er culte » */
  label: string;
  reportType: CulteReportType;
  departmentId: string;
  departmentName: string;
}

const dayLabel = (iso: string) => {
  const text = new Date(`${iso.slice(0, 10)}T00:00:00`).toLocaleDateString('fr-FR', { weekday: 'long', day: '2-digit', month: '2-digit' });
  return text.charAt(0).toUpperCase() + text.slice(1);
};

/** Ce culte appelle-t-il un rapport de ce type ? (règles de chaque rapport) */
function concerns(type: CulteReportType, event: CulteEventInfo, brief: BriefContent, academieOpen: (iso: string) => boolean): boolean {
  const day = new Date(`${event.serviceDate.slice(0, 10)}T00:00:00`).getDay();
  if (type === 'adn') return isNewcomerReceptionDay(day);
  // Sainte Cène : le dimanche (ou une rupture de jeûne), sauf si le brief indique « Pas de Sainte Cène »
  if (type === 'sainte_cene') return isSainteCeneEvent(event) && !brief.noCommunion;
  if (type === 'academie') return day === 0 && academieOpen(event.serviceDate);
  return true;
}

async function loadTodos(departmentIds: string[] | null, pastDays: number): Promise<ReportTodo[]> {
  const departments = (await CulteDirectory.departments()).filter(
    (d) => d.involved && !!DEPARTMENT_TO_REPORT_TYPE[normalizeDeptName(d.name)] && (!departmentIds || departmentIds.includes(d.id))
  );
  if (departments.length === 0) return [];

  const now = new Date();
  const events = (await CulteCockpitService.listHubEvents(pastDays, 0)).filter((e) => !e.cancelled && isEventFinished(e, now));
  if (events.length === 0) return [];
  const eventIds = events.map((e) => e.id);
  const types = Array.from(new Set(departments.map((d) => DEPARTMENT_TO_REPORT_TYPE[normalizeDeptName(d.name)])));

  const [briefsRes, reportsRes, academie, dismissed, closedRes] = await Promise.all([
    supabase.from('culte_meetings').select('event_id, content').eq('church_id', getChurchId()).eq('kind', 'brief').in('event_id', eventIds),
    supabase.from('culte_reports').select('event_id, report_type').eq('church_id', getChurchId()).in('event_id', eventIds).in('report_type', types),
    types.includes('academie') ? AcademieSettingsService.get() : Promise.resolve(null),
    Promise.all(types.map(async (t) => [t, await CulteEventService.getDismissedEventIds(t).catch(() => new Set<string>())] as const)),
    supabase.from('culte_meetings').select('event_id').eq('church_id', getChurchId()).eq('kind', 'debrief').eq('status', 'done').in('event_id', eventIds),
  ]);
  if (briefsRes.error) throw briefsRes.error;
  // Débrief clôturé : le culte est fermé, ses rapports ne sont plus attendus
  const closed = new Set((closedRes.data ?? []).map((r: any) => r.event_id));
  if (reportsRes.error) throw reportsRes.error;

  // Seuls les cultes qui ont un brief déclenchent les rapports
  const briefs = new Map<string, BriefContent>((briefsRes.data ?? []).map((row: any) => [row.event_id, (row.content ?? {}) as BriefContent]));
  const done = new Set((reportsRes.data ?? []).map((r: any) => `${r.event_id}|${r.report_type}`));
  const dismissedByType = new Map(dismissed);
  const academieOpen = (iso: string) => !!academie && isAcademieSessionOpen(academie, iso);

  const todos: ReportTodo[] = [];
  for (const event of events) {
    const brief = briefs.get(event.id);
    if (!brief || closed.has(event.id)) continue;
    for (const dept of departments) {
      const type = DEPARTMENT_TO_REPORT_TYPE[normalizeDeptName(dept.name)];
      if (done.has(`${event.id}|${type}`) || dismissedByType.get(type)?.has(event.id)) continue;
      if (!concerns(type, event, brief, academieOpen)) continue;
      todos.push({
        eventId: event.id,
        serviceDate: event.serviceDate,
        meetingTypeName: event.meetingTypeName,
        singleService: event.singleService,
        label: `${dayLabel(event.serviceDate)} · ${serviceLabelOf(event)}`,
        reportType: type,
        departmentId: dept.id,
        departmentName: dept.name,
      });
    }
  }
  // Le plus ancien d'abord : c'est le plus en retard
  return todos.sort((a, b) => a.serviceDate.localeCompare(b.serviceDate) || a.meetingTypeName.localeCompare(b.meetingTypeName, 'fr', { numeric: true }));
}

export interface EventReportStatus {
  reportType: CulteReportType;
  departmentName: string;
  received: boolean;
}

export const CulteReportTodoService = {
  /**
   * Pour la direction : les rapports attendus pour ce culte (départements concernés qui ont un rapport,
   * selon les règles de chaque rapport) et ceux déjà reçus. Vide si le culte n'a pas de brief.
   */
  async eventStatus(eventId: string): Promise<EventReportStatus[]> {
    const event = await CulteCockpitService.getEventInfo(eventId);
    if (!event) return [];
    const departments = (await CulteDirectory.departments()).filter(
      (d) => d.involved && !!DEPARTMENT_TO_REPORT_TYPE[normalizeDeptName(d.name)]
    );
    if (departments.length === 0) return [];
    const types = Array.from(new Set(departments.map((d) => DEPARTMENT_TO_REPORT_TYPE[normalizeDeptName(d.name)])));
    const [briefRes, reportsRes, academie, dismissed] = await Promise.all([
      supabase.from('culte_meetings').select('content').eq('church_id', getChurchId()).eq('kind', 'brief').eq('event_id', eventId).limit(1),
      supabase.from('culte_reports').select('report_type').eq('church_id', getChurchId()).eq('event_id', eventId),
      types.includes('academie') ? AcademieSettingsService.get() : Promise.resolve(null),
      Promise.all(types.map(async (t) => [t, await CulteEventService.getDismissedEventIds(t).catch(() => new Set<string>())] as const)),
    ]);
    const brief = briefRes.data?.[0]?.content as BriefContent | undefined;
    if (!brief) return [];
    const received = new Set((reportsRes.data ?? []).map((r: any) => r.report_type));
    const dismissedByType = new Map(dismissed);
    const academieOpen = (iso: string) => !!academie && isAcademieSessionOpen(academie, iso);
    return departments
      .map((d) => ({ type: DEPARTMENT_TO_REPORT_TYPE[normalizeDeptName(d.name)], name: d.name }))
      .filter(({ type }) => !dismissedByType.get(type)?.has(eventId) && concerns(type, event, brief, academieOpen))
      .map(({ type, name }) => ({ reportType: type, departmentName: name, received: received.has(type) }))
      .sort((a, b) => Number(a.received) - Number(b.received) || a.departmentName.localeCompare(b.departmentName, 'fr'));
  },

  /** Rapports à faire pour ces départements (cultes terminés de la semaine écoulée qui ont un brief). */
  list(departmentIds: string[]): Promise<ReportTodo[]> {
    if (departmentIds.length === 0) return Promise.resolve([]);
    return loadTodos(departmentIds, 7);
  },

  /**
   * Prévient (notification, sans SMS) les responsables des départements dont le rapport est attendu,
   * une seule fois par culte : au premier passage sur un tableau de bord après la fin du culte.
   */
  async notifyDue(): Promise<void> {
    try {
      const todos = (await loadTodos(null, 0)).filter((t) => t.serviceDate.slice(0, 10) === todayISO());
      if (todos.length === 0) return;
      const byEvent = new Map<string, ReportTodo[]>();
      todos.forEach((t) => byEvent.set(t.eventId, [...(byEvent.get(t.eventId) ?? []), t]));

      for (const [eventId, list] of byEvent) {
        // On marque d'abord le brief (un seul envoi même si plusieurs personnes ouvrent l'appli en même temps)
        const { data } = await supabase
          .from('culte_meetings')
          .select('id, content')
          .eq('church_id', getChurchId())
          .eq('event_id', eventId)
          .eq('kind', 'brief')
          .limit(1);
        const row = data?.[0];
        if (!row || (row.content as any)?.reportsReminderSentAt) continue;
        const { data: claimed } = await supabase
          .from('culte_meetings')
          .update({ content: { ...(row.content ?? {}), reportsReminderSentAt: new Date().toISOString() } })
          .eq('id', row.id)
          .is('content->>reportsReminderSentAt', null)
          .select('id');
        if (!claimed || claimed.length === 0) continue;

        for (const todo of list) {
          const leaders = await CulteDirectory.leadersOf(todo.departmentId);
          await CulteNotifyService.notifyUsers(leaders.map((u) => u.id), {
            title: `Rapport à faire — ${CULTE_REPORT_TYPE_LABELS[todo.reportType]}`,
            body: `Le culte « ${todo.singleService ? 'Culte unique' : shortServiceLabel(todo.meetingTypeName)} » est terminé : le rapport ${CULTE_REPORT_TYPE_LABELS[todo.reportType]} est attendu.`,
            url: `/rapports/${todo.reportType}?nouveau=1&culte=${todo.eventId}`,
          });
        }
      }
    } catch (error) {
      console.error('Rappel des rapports à faire :', error);
    }
  },
};
