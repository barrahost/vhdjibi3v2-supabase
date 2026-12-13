// Rappels d'échéance du plan d'actions (version serveur, appelée toutes les heures avec les autres rappels).
// La personne qui s'occupe d'une action est prévenue :
//  - la veille de l'échéance : notification (ou SMS si elle n'a pas activé les notifications) ;
//  - le jour de l'échéance : notification ;
//  - le lendemain si l'action n'est pas terminée : notification, copie au responsable du département.
// Chaque rappel est « réservé » dans l'action (colonnes reminder_*_sent_at) avant l'envoi : l'appli, qui envoie
// aussi ces rappels quand on l'ouvre, et ce serveur ne peuvent jamais envoyer deux fois le même.
// Heures d'envoi : de 7 h à 20 h (heure d'Abidjan = UTC).

type Stage = 'before' | 'due' | 'late';

const COLUMN: Record<Stage, string> = {
  before: 'reminder_before_sent_at',
  due: 'reminder_due_sent_at',
  late: 'reminder_late_sent_at',
};

export const isoDay = (d: Date) => d.toISOString().slice(0, 10);
export const addDays = (iso: string, days: number) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return isoDay(d);
};

export function reminderStage(dueDate: string, today: string): Stage | null {
  if (dueDate === addDays(today, 1)) return 'before';
  if (dueDate === today) return 'due';
  if (dueDate === addDays(today, -1)) return 'late';
  return null;
}

const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const DAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const frDate = (iso: string) => {
  const d = new Date(`${iso}T12:00:00Z`);
  return `${DAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
};
const short = (text: string, max = 90) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);
const normDept = (s: string) => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();

export interface ActionReminderDeps {
  supabase: any;
  churchId: string;
  now: Date;
  force?: boolean;
  appUrl: string;
  sendPush: (userIds: string[], title: string, body: string, url: string) => Promise<void>;
  sendSms: (phone: string, message: string) => Promise<void>;
}

export async function runActionReminders(deps: ActionReminderDeps): Promise<Record<string, unknown>> {
  const { supabase, churchId, now, force } = deps;
  const hour = now.getUTCHours();
  if (!force && (hour < 7 || hour > 20)) return { skipped: 'night' };

  const today = isoDay(now);
  const { data: rows, error } = await supabase
    .from('culte_report_needs')
    .select('id, description, decision, department_name, responsible_id, responsible_name, due_date, status, reminder_before_sent_at, reminder_due_sent_at, reminder_late_sent_at')
    .eq('church_id', churchId)
    .in('status', ['todo', 'in_progress'])
    .not('responsible_id', 'is', null)
    .gte('due_date', addDays(today, -1))
    .lte('due_date', addDays(today, 1));
  if (error) return { skipped: `colonnes absentes ou erreur : ${error.message}` };

  const due = (rows || [])
    .map((r: any) => ({ row: r, stage: reminderStage(r.due_date, today) }))
    .filter((x: any) => x.stage && !x.row[COLUMN[x.stage as Stage]]);
  if (due.length === 0) return { sent: 0 };

  // Annuaire : utilisateurs actifs (téléphone, départements dirigés), départements, abonnements aux notifications
  const [{ data: users }, { data: departments }, { data: subs }] = await Promise.all([
    supabase.from('users').select('id, full_name, phone, business_profiles').eq('church_id', churchId).eq('status', 'active'),
    supabase.from('departments').select('id, name').eq('church_id', churchId),
    supabase.from('push_subscriptions').select('user_id'),
  ]);
  const withPush = new Set((subs || []).map((s: any) => s.user_id));
  const leadersOf = (deptName: string): string[] => {
    const dept = (departments || []).find((d: any) => normDept(d.name) === normDept(deptName));
    if (!dept) return [];
    return (users || [])
      .filter((u: any) =>
        (Array.isArray(u.business_profiles) ? u.business_profiles : []).some(
          (p: any) => p?.type === 'department_leader' && (p.departmentId === dept.id || (p.departmentIds || []).includes(dept.id))
        )
      )
      .map((u: any) => u.id);
  };

  const results: any[] = [];
  for (const { row, stage } of due as { row: any; stage: Stage }[]) {
    // Réservation : seul celui qui pose la date envoie le rappel
    const { data: claimed } = await supabase
      .from('culte_report_needs')
      .update({ [COLUMN[stage]]: new Date().toISOString() })
      .eq('id', row.id)
      .is(COLUMN[stage], null)
      .select('id');
    if (!claimed || claimed.length === 0) continue;

    const what = short((row.decision || row.description || '').trim());
    const dept = row.department_name as string;
    const url = '/plan-actions';
    try {
      if (stage === 'before') {
        await deps.sendPush([row.responsible_id], 'Action à faire pour demain', `${what} (${dept}) — échéance demain, ${frDate(row.due_date)}.`, url);
        if (!withPush.has(row.responsible_id)) {
          const phone = (users || []).find((u: any) => u.id === row.responsible_id)?.phone;
          if (phone) await deps.sendSms(phone, `Rappel : action "${short(what, 70)}" (${dept}) a faire pour demain. Detail dans l'appli : ${deps.appUrl}/plan-actions`);
        }
      } else if (stage === 'due') {
        await deps.sendPush([row.responsible_id], "Échéance aujourd'hui", `${what} (${dept}) est à faire aujourd'hui. Une fois fait, marquez-la « Terminée ».`, url);
      } else {
        const to = Array.from(new Set([row.responsible_id, ...leadersOf(dept)]));
        await deps.sendPush(to, 'Action en retard', `${what} (${dept}), confiée à ${row.responsible_name || 'un membre'}, devait être faite hier.`, url);
      }
      results.push({ action: row.id, stage, status: 'sent' });
    } catch (e: any) {
      results.push({ action: row.id, stage, status: 'error', error: e?.message });
    }
  }
  return { sent: results.filter((r) => r.status === 'sent').length, results };
}
