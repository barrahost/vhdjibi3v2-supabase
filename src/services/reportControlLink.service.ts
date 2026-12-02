import { CulteChecklistService, isEventClosed } from './culteChecklist.service';
import { controlItemsForSonoPoint } from '../lib/sonoReportFields';
import { normalizeDeptName, type CulteReportType, type SainteCeneReportData, type SonoReportData } from '../types/culteReport.types';
import type { ChecklistItem } from '../types/culteBrief.types';

interface Actor {
  id?: string | null;
  name?: string | null;
}

/** Point du contrôle de la Sainte Cène qui parle de la préparation (pain, coupes). */
const COMMUNION_PREP = (task: string) => /pr[ée]par/i.test(task) && /(pain|coupe|sainte\s*c[eè]ne)/i.test(task);

/**
 * Rapport envoyé → contrôle : les points du contrôle du département encore « à vérifier » pour ce culte
 * sont cochés d'après le rapport (un point déjà coché à la main n'est jamais modifié).
 * Best-effort : ne fait jamais échouer l'envoi du rapport. Renvoie le nombre de points cochés.
 */
export async function applyReportToControl(
  reportType: CulteReportType,
  eventId: string,
  departmentName: string,
  data: unknown,
  actor: Actor
): Promise<number> {
  if (reportType !== 'sono' && reportType !== 'sainte_cene') return 0;
  try {
    if (await isEventClosed(eventId)) return 0; // culte clôturé : contrôle figé
    const pending = (await CulteChecklistService.list(eventId)).filter(
      (i) => i.status === 'pending' && normalizeDeptName(i.departmentName) === normalizeDeptName(departmentName)
    );
    if (pending.length === 0) return 0;
    const updates: { item: ChecklistItem; status: 'ok' | 'nok'; observation?: string }[] = [];

    if (reportType === 'sono') {
      const d = data as SonoReportData;
      const before = (d?.beforeService ?? {}) as Record<string, string | undefined>;
      const taken = new Set<string>();
      for (const [key, value] of Object.entries(before)) {
        if (value !== 'OK' && value !== 'NOK') continue;
        for (const item of controlItemsForSonoPoint(key, pending)) {
          if (taken.has(item.id)) continue;
          taken.add(item.id);
          updates.push({ item, status: value === 'OK' ? 'ok' : 'nok', observation: value === 'NOK' ? d.problemNotes?.[key] : undefined });
        }
      }
    }

    if (reportType === 'sainte_cene') {
      const d = data as SainteCeneReportData;
      const ready = (d?.painsPreparees ?? 0) > 0 && (d?.vinsPreparees ?? 0) > 0;
      pending
        .filter((i) => COMMUNION_PREP(i.task))
        .forEach((item) =>
          updates.push({
            item,
            status: ready ? 'ok' : 'nok',
            observation: `${d?.painsPreparees ?? 0} morceaux de pain et ${d?.vinsPreparees ?? 0} mini-coupes préparés (rapport Sainte Cène)`,
          })
        );
    }

    for (const u of updates) {
      await CulteChecklistService.setStatus(u.item.id, u.status, { id: actor.id ?? null, name: `${actor.name ?? ''} (rapport)`.trim() });
      if (u.observation) await CulteChecklistService.update(u.item.id, { observation: u.observation });
    }
    return updates.length;
  } catch (error) {
    console.error('Rapport → contrôle :', error);
    return 0;
  }
}
