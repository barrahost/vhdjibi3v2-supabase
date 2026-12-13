import { supabase } from '../lib/supabase';
import { getChurchId } from '../lib/churchId';
import { addDaysISO, todayISO } from '../lib/culteTiming';
import { CulteDirectory } from './culteDirectory.service';
import { CulteNotifyService } from './culteNotify.service';

/**
 * Rappels d'échéance du plan d'actions, envoyés à la personne qui s'en occupe :
 *  - la veille de l'échéance (notification, ou SMS à défaut) ;
 *  - le jour de l'échéance (notification) ;
 *  - le lendemain si l'action n'est pas terminée (notification au responsable de l'action et au responsable du département).
 * Chaque rappel n'est envoyé qu'une fois : il est « réservé » dans l'action (colonnes reminder_*_sent_at) avant l'envoi,
 * si bien que plusieurs téléphones ouverts en même temps n'envoient pas de doublon.
 * Lancé par l'appli dès qu'une personne de l'équipe l'ouvre (au plus toutes les 30 min par appareil), entre 7 h et 21 h.
 * Sans le script SQL 2026-12-13_rappels_echeance_actions.sql (colonnes absentes), rien n'est envoyé.
 */
type Stage = 'before' | 'due' | 'late';

const COLUMN: Record<Stage, string> = {
  before: 'reminder_before_sent_at',
  due: 'reminder_due_sent_at',
  late: 'reminder_late_sent_at',
};

const THROTTLE_KEY = 'action-reminders-at';
const THROTTLE_MS = 30 * 60_000;
let running = false;

const frDate = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
const short = (text: string, max = 90) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

export function reminderStage(dueDate: string, today = todayISO()): Stage | null {
  if (dueDate === addDaysISO(today, 1)) return 'before';
  if (dueDate === today) return 'due';
  if (dueDate === addDaysISO(today, -1)) return 'late';
  return null;
}

export async function runActionDueReminders(options: { force?: boolean; now?: Date } = {}): Promise<number> {
  const now = options.now ?? new Date();
  if (running) return 0;
  if (!options.force) {
    const hour = now.getHours();
    if (hour < 7 || hour >= 21) return 0; // pas de notification la nuit
    try {
      const last = Number(localStorage.getItem(THROTTLE_KEY) || 0);
      if (Date.now() - last < THROTTLE_MS) return 0;
      localStorage.setItem(THROTTLE_KEY, String(Date.now()));
    } catch {
      /* stockage indisponible : on continue */
    }
  }
  running = true;
  try {
    const today = todayISO(now);
    const { data, error } = await supabase
      .from('culte_report_needs')
      .select('id, description, decision, department_name, responsible_id, responsible_name, due_date, status, reminder_before_sent_at, reminder_due_sent_at, reminder_late_sent_at')
      .eq('church_id', getChurchId())
      .in('status', ['todo', 'in_progress'])
      .not('responsible_id', 'is', null)
      .gte('due_date', addDaysISO(today, -1))
      .lte('due_date', addDaysISO(today, 1));
    if (error || !data) return 0; // colonnes pas encore créées, ou hors connexion

    let sent = 0;
    for (const row of data as any[]) {
      const stage = reminderStage(row.due_date, today);
      if (!stage || row[COLUMN[stage]]) continue;
      // Réservation : seul l'appareil qui pose la date envoie le rappel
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
          await CulteNotifyService.notifyUsers(
            [row.responsible_id],
            {
              title: 'Action à faire pour demain',
              body: `${what} (${dept}) — échéance demain, ${frDate(row.due_date)}.`,
              url,
              sms: `Rappel : action "${short(what, 70)}" (${dept}) a faire pour demain. Detail dans l'appli : ${window.location.origin}/plan-actions`,
            },
            { maxSms: 5 }
          );
        } else if (stage === 'due') {
          await CulteNotifyService.notifyUsers([row.responsible_id], {
            title: "Échéance aujourd'hui",
            body: `${what} (${dept}) est à faire aujourd'hui. Une fois fait, marquez-la « Terminée ».`,
            url,
          });
        } else {
          // En retard : la personne et le responsable du département
          const [users, departments] = await Promise.all([CulteDirectory.users(), CulteDirectory.departments()]);
          const deptId = departments.find((d) => d.name === dept)?.id;
          const leaders = deptId ? users.filter((u) => u.ledDepartmentIds.includes(deptId)).map((u) => u.id) : [];
          await CulteNotifyService.notifyUsers([row.responsible_id, ...leaders], {
            title: 'Action en retard',
            body: `${what} (${dept}), confiée à ${row.responsible_name || 'un membre'}, devait être faite hier.`,
            url,
          });
        }
        sent += 1;
      } catch (notifyError) {
        console.error("Rappel d'échéance :", notifyError);
      }
    }
    return sent;
  } finally {
    running = false;
  }
}
