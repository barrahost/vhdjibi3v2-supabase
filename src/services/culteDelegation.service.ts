import { supabase } from '../lib/supabase';
import { getChurchId } from '../lib/churchId';
import { CulteDirectory } from './culteDirectory.service';

/**
 * Délégations dans un département (Brief & Débrief) : le responsable confie à un membre
 *  - 'controle' : cocher les points de contrôle du département ;
 *  - 'rapport'  : remplir et envoyer le rapport de culte du département ;
 *  - 'brief'    : (Gestion des cultes) préparer le brief et le partager.
 * Une délégation dure jusqu'à ce que le responsable la retire. La clôture du débrief reste à la direction.
 * Table créée par le script 2026-12-06_delegations_departement.sql : sans elle, aucune délégation (pas d'erreur).
 */
export type DelegationScope = 'controle' | 'rapport' | 'brief';

export interface CulteDelegation {
  id: string;
  departmentId: string;
  departmentName: string;
  userId: string;
  userName: string | null;
  scopes: DelegationScope[];
  grantedByName: string | null;
}

export interface DepartmentMember {
  userId: string;
  fullName: string;
}

const mapRow = (row: any): CulteDelegation => ({
  id: row.id,
  departmentId: row.department_id,
  departmentName: row.department_name,
  userId: row.user_id,
  userName: row.user_name ?? null,
  scopes: (row.scopes ?? []) as DelegationScope[],
  grantedByName: row.granted_by_name ?? null,
});

/** Les 8 derniers chiffres : « +225 07 09 … », « 0709… » et « 709… » désignent le même numéro. */
export const phoneKey = (phone?: string | null) => (phone ?? '').replace(/\D/g, '').slice(-8);

const mineCache = new Map<string, { at: number; promise: Promise<CulteDelegation[]> }>();
const TTL_MS = 60_000;

export const CulteDelegationService = {
  /** Délégations reçues par un utilisateur. */
  listMine(userId: string | null | undefined): Promise<CulteDelegation[]> {
    if (!userId) return Promise.resolve([]);
    const key = `${getChurchId()}|${userId}`;
    const hit = mineCache.get(key);
    if (hit && Date.now() - hit.at < TTL_MS) return hit.promise;
    const promise = (async () => {
      const { data, error } = await supabase.from('culte_delegations').select('*').eq('church_id', getChurchId()).eq('user_id', userId);
      if (error) return []; // table pas encore créée : aucune délégation
      return (data ?? []).map(mapRow);
    })();
    mineCache.set(key, { at: Date.now(), promise });
    return promise;
  },

  /** Délégations données dans des départements (carte « Délégations » du responsable, destinataires des alertes). */
  async listForDepartments(departmentIds?: string[]): Promise<CulteDelegation[]> {
    let query = supabase.from('culte_delegations').select('*').eq('church_id', getChurchId());
    if (departmentIds) {
      if (departmentIds.length === 0) return [];
      query = query.in('department_id', departmentIds);
    }
    const { data, error } = await query;
    if (error) return [];
    return (data ?? []).map(mapRow);
  },

  /** Enregistre les droits délégués à un membre ; aucun droit = délégation retirée. */
  async set(
    department: { id: string; name: string },
    member: DepartmentMember,
    scopes: DelegationScope[],
    actor: { id: string | null; name: string | null }
  ): Promise<void> {
    mineCache.clear();
    if (scopes.length === 0) {
      const { error } = await supabase
        .from('culte_delegations')
        .delete()
        .eq('church_id', getChurchId())
        .eq('department_id', department.id)
        .eq('user_id', member.userId);
      if (error) throw error;
      return;
    }
    const { error } = await supabase.from('culte_delegations').upsert(
      {
        church_id: getChurchId(),
        department_id: department.id,
        department_name: department.name,
        user_id: member.userId,
        user_name: member.fullName,
        scopes,
        granted_by: actor.id,
        granted_by_name: actor.name,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'church_id,department_id,user_id' }
    );
    if (error) {
      if (/culte_delegations/.test(error.message || '')) {
        throw new Error('Le script SQL « délégations » doit d\'abord être exécuté dans Supabase.');
      }
      throw error;
    }
  },

  /**
   * Membres d'un département qui ont un compte dans l'appli : serviteurs dont la fiche B.O.S.S cite le département,
   * retrouvés parmi les utilisateurs actifs par leur numéro de téléphone.
   */
  async departmentMembers(departmentId: string): Promise<DepartmentMember[]> {
    const [{ data: servants, error }, users] = await Promise.all([
      supabase.from('servants').select('full_name, phone, status, department_ids').eq('church_id', getChurchId()).contains('department_ids', [departmentId]),
      CulteDirectory.users(),
    ]);
    if (error) throw error;
    const keys = new Set(
      (servants ?? []).filter((s: any) => s.status !== 'inactive').map((s: any) => phoneKey(s.phone)).filter((k: string) => k.length >= 8)
    );
    return users
      .filter((u) => keys.has(phoneKey(u.phone)))
      .map((u) => ({ userId: u.id, fullName: u.fullName }))
      .sort((a, b) => a.fullName.localeCompare(b.fullName, 'fr'));
  },
};
