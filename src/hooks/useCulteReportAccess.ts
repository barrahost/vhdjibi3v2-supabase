import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { usePermissions } from './usePermissions';
import { PERMISSIONS } from '../constants/roles';
import { supabase } from '../lib/supabase';
import { getChurchId } from '../lib/churchId';
import { getProfileDepartmentIds } from '../types/businessProfile.types';
import { DEPARTMENT_TO_REPORT_TYPE, normalizeDeptName, type CulteReportType } from '../types/culteReport.types';
import { loadInternReportTypes } from '../services/internReports.service';

export interface CulteReportAccess {
  loading: boolean;
  /** Direction (administrateur, pasteur…) : tous les rapports, tableau de bord et paramètres des cultes. */
  full: boolean;
  /** Responsable de département ou pasteur assistant : module Cultes, plan d'actions (filtrés par leurs écrans). */
  staff: boolean;
  /** Rapports de département accessibles (lecture et écriture). */
  reportTypes: Set<CulteReportType>;
}

/**
 * Qui peut ouvrir quels rapports de culte. Même règle que le menu :
 *  - direction : tout ;
 *  - responsable de département : les départements qu'il dirige ;
 *  - pasteur assistant : les départements qu'il supervise ;
 *  - stagiaire : les départements où il sert (fiche B.O.S.S).
 */
export function useCulteReportAccess(): CulteReportAccess {
  const { user, userRole, loading: authLoading } = useAuth();
  const { hasPermission } = usePermissions();
  const profiles = useMemo(() => (((user as any)?.businessProfiles || []) as any[]), [user]);
  const roles = useMemo(() => new Set<string>([userRole as string, ...profiles.map((p) => p?.type)].filter(Boolean)), [userRole, profiles]);

  const isLeader = roles.has('department_leader');
  const isAssistant = roles.has('pasteur_assistant');
  const isIntern = roles.has('intern');
  const isDirection = roles.has('admin') || roles.has('super_admin') || roles.has('pasteur');
  const canReports = hasPermission(PERMISSIONS.MANAGE_CULTE_REPORTS);
  // Comme le menu : la permission sans casquette « départementale » vaut accès complet (direction, menus attribués)
  const full = isDirection || (canReports && !isLeader && !isAssistant && !isIntern);
  const staff = full || isLeader || isAssistant;

  const [reportTypes, setReportTypes] = useState<Set<CulteReportType>>(new Set());
  const [loading, setLoading] = useState(true);

  const departmentIds = useMemo(
    () =>
      Array.from(
        new Set([
          ...getProfileDepartmentIds(profiles.find((p) => p?.type === 'department_leader')),
          ...getProfileDepartmentIds(profiles.find((p) => p?.type === 'pasteur_assistant')),
        ]),
      ),
    [profiles],
  );

  useEffect(() => {
    if (authLoading) return;
    if (full) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    (async () => {
      const types = new Set<CulteReportType>();
      try {
        if (departmentIds.length > 0) {
          const { data } = await supabase.from('departments').select('id, name').eq('church_id', getChurchId()).in('id', departmentIds);
          (data ?? []).forEach((d: { name: string }) => {
            const type = DEPARTMENT_TO_REPORT_TYPE[normalizeDeptName(d.name)];
            if (type) types.add(type);
          });
        }
        if (isIntern) (await loadInternReportTypes((user as any)?.phone)).forEach((t) => types.add(t));
      } catch (error) {
        console.error('Accès aux rapports :', error);
      }
      if (!cancelled) {
        setReportTypes(types);
        setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authLoading, full, departmentIds.join(','), isIntern, (user as any)?.phone]);

  return { loading: authLoading || loading, full, staff, reportTypes };
}
