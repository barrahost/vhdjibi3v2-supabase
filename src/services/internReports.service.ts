import { supabase } from '../lib/supabase';
import { getChurchId } from '../lib/churchId';
import { DEPARTMENT_TO_REPORT_TYPE, normalizeDeptName, type CulteReportType } from '../types/culteReport.types';

export interface InternDepartment {
  id: string;
  name: string;
}

// Un même stagiaire est demandé par le menu, le tableau de bord, les droits du module Cultes… : une requête suffit.
const cache = new Map<string, { at: number; promise: Promise<InternDepartment[]> }>();
const TTL_MS = 5 * 60_000;

/** Départements où sert une personne (stagiaire, membre) : ceux de sa fiche B.O.S.S, retrouvée par son numéro de téléphone. */
export function loadInternDepartments(phone?: string | null): Promise<InternDepartment[]> {
  if (!phone) return Promise.resolve([]);
  const key = `${getChurchId()}|${phone}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.promise;
  const promise = (async () => {
    // Même numéro quel que soit le format (« +225 07 09… », « 0709… », espaces) : on compare les 8 derniers chiffres
    const digits = phone.replace(/\D/g, '').slice(-8);
    if (digits.length < 8) return [];
    const { data: rows, error } = await supabase
      .from('servants')
      .select('phone, status, department_ids')
      .eq('church_id', getChurchId())
      .not('phone', 'is', null);
    if (error) throw error;
    const servants = (rows ?? []).filter(
      (s: { phone: string | null; status?: string | null }) => (s.phone ?? '').replace(/\D/g, '').slice(-8) === digits
    );
    const departmentIds = Array.from(new Set((servants ?? []).flatMap((s: { department_ids: string[] | null }) => s.department_ids ?? [])));
    if (departmentIds.length === 0) return [];
    const { data: departments, error: deptError } = await supabase
      .from('departments')
      .select('id, name')
      .eq('church_id', getChurchId())
      .in('id', departmentIds);
    if (deptError) throw deptError;
    return ((departments ?? []) as InternDepartment[]).map((d) => ({ id: d.id, name: d.name }));
  })();
  cache.set(key, { at: Date.now(), promise });
  promise.catch(() => cache.delete(key));
  return promise;
}

/**
 * Rapports de culte qu'un stagiaire peut faire : ceux des départements où il sert,
 * quand ces départements ont un rapport (ADN, Sainte Cène, Gestion des cultes…).
 */
export async function loadInternReportTypes(phone?: string | null): Promise<CulteReportType[]> {
  const departments = await loadInternDepartments(phone);
  const types = departments.map((d) => DEPARTMENT_TO_REPORT_TYPE[normalizeDeptName(d.name)]).filter(Boolean) as CulteReportType[];
  return Array.from(new Set(types));
}
