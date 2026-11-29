import { supabase } from '../lib/supabase';
import { getChurchId } from '../lib/churchId';
import { indexAdnReports, withAdnNewcomers } from '../lib/worshipNewcomers';
import { addDaysISO, formatDayFr, shortServiceLabel, todayISO } from '../lib/culteTiming';

// Résumé de la semaine pour les pasteurs : l'appli rassemble des CHIFFRES (jamais de nom ni de numéro),
// l'assistant IA les met en mots, et le résumé est gardé pour tous les pasteurs de l'église.

export interface WeeklySummaryContent {
  headline: string;
  highlights: string[];
  attention: string[];
  suggestion: string;
}

export interface WeeklySummary {
  id: string;
  periodStart: string;
  periodEnd: string;
  content: WeeklySummaryContent;
  generatedByName: string | null;
  createdAt: string;
}

/** Un résumé de plus de 7 jours est refait automatiquement à l'ouverture du tableau de bord. */
export const WEEKLY_SUMMARY_MAX_AGE_DAYS = 7;

const mapSummary = (row: any): WeeklySummary => ({
  id: row.id,
  periodStart: row.period_start,
  periodEnd: row.period_end,
  content: row.content,
  generatedByName: row.generated_by_name,
  createdAt: row.created_at,
});

/** Une requête qui échoue (table absente, réseau) ne bloque pas le résumé : le chiffre est simplement omis. */
async function safe<T>(run: () => PromiseLike<T>): Promise<T | null> {
  try {
    return await run();
  } catch {
    return null;
  }
}

async function countRows(table: string, apply: (q: any) => any): Promise<number | undefined> {
  const res = await safe(() => apply(supabase.from(table).select('id', { count: 'exact', head: true }).eq('church_id', getChurchId())));
  const r = res as { count: number | null; error: unknown } | null;
  return r && !r.error && typeof r.count === 'number' ? r.count : undefined;
}

/** Les chiffres de la semaine écoulée (7 derniers jours) et, quand c'est possible, de la semaine d'avant. */
export async function gatherWeeklyFacts() {
  const churchId = getChurchId();
  const end = todayISO();
  const start = addDaysISO(end, -6);
  const prevStart = addDaysISO(start, -7);
  const prevEnd = addDaysISO(start, -1);
  const startTs = `${start}T00:00:00`;
  const prevStartTs = `${prevStart}T00:00:00`;

  const [worship, reports, adnReports, events, actions, soulsNew, soulsPrev, evangNew, evangPrev, evangUnassigned, inter, interPrev, leaves, prayers] =
    await Promise.all([
      safe(() =>
        supabase
          .from('culte_reports')
          .select('event_id, service_date, meeting_type_name, data')
          .eq('church_id', churchId)
          .eq('report_type', 'worship')
          .gte('service_date', prevStart)
          .lte('service_date', end)
      ),
      safe(() =>
        supabase.from('culte_reports').select('report_type, department_name').eq('church_id', churchId).gte('service_date', start).lte('service_date', end)
      ),
      safe(() =>
        supabase
          .from('culte_reports')
          .select('event_id, service_date, meeting_type_name, data')
          .eq('church_id', churchId)
          .eq('report_type', 'adn')
          .gte('service_date', prevStart)
          .lte('service_date', end)
      ),
      safe(() =>
        supabase.from('culte_events').select('id, service_date, meeting_type_name').eq('church_id', churchId).gte('service_date', start).lte('service_date', end)
      ),
      safe(() =>
        supabase.from('culte_report_needs').select('status, priority, due_date, needs_arbitration, created_at, updated_at').eq('church_id', churchId)
      ),
      countRows('souls', (q) => q.gte('created_at', startTs)),
      countRows('souls', (q) => q.gte('created_at', prevStartTs).lt('created_at', startTs)),
      countRows('evangelized_souls', (q) => q.gte('created_at', startTs)),
      countRows('evangelized_souls', (q) => q.gte('created_at', prevStartTs).lt('created_at', startTs)),
      countRows('evangelized_souls', (q) => q.is('evangelist_id', null).eq('status', 'active')),
      countRows('interactions', (q) => q.gte('date', startTs)),
      countRows('interactions', (q) => q.gte('date', prevStartTs).lt('date', startTs)),
      countRows('leave_requests', (q) => q.eq('status', 'pending')),
      countRows('prayer_requests', (q) => q.gte('submitted_at', startTs)),
    ]);

  // Cultes : participants et nouveaux, cette semaine et la précédente
  // Nouveaux : c'est le rapport ADN du même culte qui fait foi
  const adnIndex = indexAdnReports(((adnReports as any)?.data ?? []) as any[]);
  const worshipRows: any[] = (((worship as any)?.data ?? []) as any[]).map((r) => withAdnNewcomers(r, adnIndex));
  const toCulte = (r: any) => ({
    date: formatDayFr(r.service_date),
    culte: r.meeting_type_name ? shortServiceLabel(r.meeting_type_name) : 'culte',
    participants: Number(r.data?.totalParticipants) || 0,
    nouveaux: Number(r.data?.totalNewMembers) || 0,
  });
  const thisWeek = worshipRows.filter((r) => r.service_date >= start).map(toCulte);
  const lastWeek = worshipRows.filter((r) => r.service_date <= prevEnd).map(toCulte);
  const sum = (list: { participants: number; nouveaux: number }[], key: 'participants' | 'nouveaux') => list.reduce((t, c) => t + c[key], 0);

  // Rapports reçus cette semaine, par département
  const reportRows: any[] = (reports as any)?.data ?? [];
  const reportsByDept = Array.from(new Set(reportRows.map((r) => r.department_name || r.report_type).filter(Boolean)));

  // Module Cultes : débriefs et contrôle des cultes de la semaine
  const eventRows: any[] = (events as any)?.data ?? [];
  let cultesSuivis: { culte: string; debrief: string; fichesDebrief: number; pointsNonOk: number }[] | undefined;
  if (eventRows.length > 0) {
    const ids = eventRows.map((e) => e.id);
    const [meetings, sheets, nok] = await Promise.all([
      safe(() => supabase.from('culte_meetings').select('event_id, kind, status').eq('church_id', churchId).in('event_id', ids)),
      safe(() => supabase.from('culte_debriefs').select('event_id').eq('church_id', churchId).in('event_id', ids)),
      safe(() => supabase.from('culte_checklist_items').select('event_id').eq('church_id', churchId).eq('status', 'nok').in('event_id', ids)),
    ]);
    const meetingRows: any[] = (meetings as any)?.data ?? [];
    const sheetRows: any[] = (sheets as any)?.data ?? [];
    const nokRows: any[] = (nok as any)?.data ?? [];
    cultesSuivis = eventRows
      .filter((e) => e.service_date < end) // le culte du jour n'est pas encore à débriefer
      .map((e) => {
        const debrief = meetingRows.find((m) => m.event_id === e.id && m.kind === 'debrief');
        return {
          culte: `${formatDayFr(e.service_date)} · ${shortServiceLabel(e.meeting_type_name)}`,
          debrief: debrief?.status === 'done' ? 'clôturé' : debrief ? 'en cours' : 'pas commencé',
          fichesDebrief: sheetRows.filter((s) => s.event_id === e.id).length,
          pointsNonOk: nokRows.filter((n) => n.event_id === e.id).length,
        };
      });
  }

  // Plan d'actions
  const actionRows: any[] = (actions as any)?.data ?? [];
  const open = actionRows.filter((a) => a.status !== 'done' && a.status !== 'dropped');
  const planActions = actionRows.length
    ? {
        ouvertes: open.length,
        enRetard: open.filter((a) => a.due_date && a.due_date < end).length,
        aArbitrer: open.filter((a) => a.needs_arbitration).length,
        prioriteHaute: open.filter((a) => a.priority === 'high').length,
        creeesCetteSemaine: actionRows.filter((a) => a.created_at >= startTs).length,
        termineesCetteSemaine: actionRows.filter((a) => a.status === 'done' && a.updated_at >= startTs).length,
      }
    : undefined;

  const facts = {
    periode: `du ${formatDayFr(start)} au ${formatDayFr(end)}`,
    cultes: thisWeek.length
      ? {
          cetteSemaine: thisWeek,
          totalParticipants: sum(thisWeek, 'participants'),
          totalNouveaux: sum(thisWeek, 'nouveaux'),
          semainePrecedente: lastWeek.length ? { totalParticipants: sum(lastWeek, 'participants'), totalNouveaux: sum(lastWeek, 'nouveaux') } : undefined,
        }
      : 'aucun rapport de culte cette semaine',
    rapportsRecusParDepartement: reportsByDept,
    cultesSuivisBriefDebrief: cultesSuivis,
    planActions,
    nouvellesAmesEnregistrees: { cetteSemaine: soulsNew, semainePrecedente: soulsPrev },
    evangelisation: { amesEvangelisees: evangNew, semainePrecedente: evangPrev, amesSansEvangelisteAttribue: evangUnassigned },
    suiviDesBergers: { interactionsNotees: inter, semainePrecedente: interPrev },
    demandesDeCongeEnAttente: leaves,
    demandesDePriereRecues: prayers,
  };
  return { start, end, facts };
}

export const WeeklySummaryService = {
  async latest(): Promise<WeeklySummary | null> {
    const { data, error } = await supabase
      .from('pastor_weekly_summaries')
      .select('*')
      .eq('church_id', getChurchId())
      .order('created_at', { ascending: false })
      .limit(1);
    if (error) throw error;
    return data && data.length > 0 ? mapSummary(data[0]) : null;
  },

  /** Rassemble les chiffres, les fait résumer par l'assistant, puis garde le résumé pour tous les pasteurs. */
  async generate(actor: { id: string | null; name: string }): Promise<WeeklySummary> {
    if (!actor.id) throw new Error('Utilisateur inconnu');
    const { start, end, facts } = await gatherWeeklyFacts();
    const { data, error } = await supabase.functions.invoke('assistant', {
      body: { churchId: getChurchId(), userId: actor.id, action: 'weekly-summary', facts },
    });
    if (error) {
      let message = '';
      try {
        const details = await (error as any).context?.json?.();
        if (details?.error) message = details.error;
      } catch {
        /* corps illisible */
      }
      throw new Error(message || "Le résumé n'a pas pu être préparé. Réessayez plus tard.");
    }
    if (data?.error) throw new Error(data.error);
    if (!data?.summary) throw new Error("Le résumé n'a pas pu être préparé. Réessayez plus tard.");
    const { data: row, error: saveError } = await supabase
      .from('pastor_weekly_summaries')
      .insert({
        church_id: getChurchId(),
        period_start: start,
        period_end: end,
        content: data.summary,
        facts,
        generated_by: actor.id,
        generated_by_name: actor.name,
      })
      .select()
      .single();
    if (saveError) throw saveError;
    return mapSummary(row);
  },
};
