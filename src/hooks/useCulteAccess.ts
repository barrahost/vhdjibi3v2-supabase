import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { getProfileDepartmentIds } from '../types/businessProfile.types';
import { DEPARTMENT_NAME_BY_REPORT_TYPE, normalizeDeptName } from '../types/culteReport.types';
import { CulteDirectory, type DirectoryDepartment } from '../services/culteDirectory.service';
import { loadInternDepartments } from '../services/internReports.service';
import { CulteDelegationService, type CulteDelegation } from '../services/culteDelegation.service';

export interface CulteAccess {
  loading: boolean;
  userId: string | null;
  userName: string;
  /** Administrateur, pasteur ou responsable du département « Gestion des cultes » : prépare le brief,
   * gère les modèles de contrôle, voit et arbitre tout. */
  isManager: boolean;
  /** Départements dirigés ou supervisés (responsable de département, pasteur assistant). */
  managedDepartmentIds: string[];
  /** Leurs noms (les actions sont rattachées à un département par son nom). */
  managedDepartmentNames: string[];
  /** Départements où l'on peut créer une action : tous (undefined) pour la direction, sinon les siens (liste vide = aucun). */
  allowedActionDepartments: string[] | undefined;
  /** Voir et gérer une action : la direction toutes ; les autres, celles de leurs départements ou qui leur sont confiées. */
  canManageAction: (action: { responsibleId?: string | null; departmentName: string }) => boolean;
  /** Peut-il cocher le contrôle / écrire le débrief de ce département ? */
  canEditDepartment: (departmentId?: string | null) => boolean;
  /** Départements où l'on sert (fiche B.O.S.S) : on y voit le brief, le contrôle et les rapports, en lecture. */
  memberDepartmentIds: string[];
  /** Délégations reçues de son responsable. */
  delegations: CulteDelegation[];
  /** Voir les points de contrôle / le débrief d'un département (direction, responsable, membre, délégué). */
  canViewDepartment: (departmentId?: string | null) => boolean;
  /** Cocher le contrôle d'un département (direction, responsable, stagiaire, délégué « contrôle »). */
  canEditControl: (departmentId?: string | null) => boolean;
  /** Remplir le rapport de culte d'un département (délégué « rapport » ; les responsables l'ont déjà). */
  isReportDelegate: (departmentId?: string | null) => boolean;
  /** Préparer et partager le brief : direction, ou délégué « brief » de la Gestion des cultes. */
  canEditBrief: boolean;
  /** Départements dont on est le responsable (profil responsable de département) : on peut y déléguer. */
  leaderDepartmentIds: string[];
  /** A-t-on accès au module (direction, responsable, stagiaire, membre ou délégué) ? */
  hasAnyCulteAccess: boolean;
  /** Voir une action : celles qu'on gère, et celles des départements où l'on sert (suivi du département). */
  canViewAction: (action: { responsibleId?: string | null; departmentName: string }) => boolean;
}

/** Droits du module « Cultes », déduits des casquettes de l'utilisateur (même logique que les rapports de culte). */
export function useCulteAccess(): CulteAccess {
  const { user, userRole } = useAuth();
  const [departments, setDepartments] = useState<DirectoryDepartment[]>([]);
  const [loading, setLoading] = useState(true);

  const profiles = useMemo(() => (((user as any)?.businessProfiles || []) as any[]), [user]);
  const isAdmin = userRole === 'admin' || userRole === 'super_admin' || profiles.some((p) => p?.type === 'admin');
  const isPasteur = userRole === 'pasteur' || profiles.some((p) => p?.type === 'pasteur');

  // Stagiaire : les départements où il sert (sa fiche B.O.S.S) — il y fait le contrôle et le débrief
  const isIntern = (userRole as string) === 'intern' || profiles.some((p) => p?.type === 'intern');
  const phone: string | null = (user as any)?.phone ?? null;
  // Départements où l'on sert (fiche B.O.S.S, retrouvée par le téléphone) : un stagiaire y agit, un membre y voit
  const [servedDepartmentIds, setServedDepartmentIds] = useState<string[]>([]);
  const [delegations, setDelegations] = useState<CulteDelegation[]>([]);
  const [internLoading, setInternLoading] = useState(true);
  const userIdForDelegations: string | null = (user as any)?.id ?? null;
  useEffect(() => {
    let cancelled = false;
    setInternLoading(true);
    Promise.all([
      phone ? loadInternDepartments(phone).catch(() => []) : Promise.resolve([]),
      CulteDelegationService.listMine(userIdForDelegations).catch(() => []),
    ])
      .then(([list, mine]) => {
        if (cancelled) return;
        setServedDepartmentIds(list.map((d) => d.id));
        setDelegations(mine);
      })
      .finally(() => !cancelled && setInternLoading(false));
    return () => {
      cancelled = true;
    };
  }, [phone, userIdForDelegations]);
  const internDepartmentIds = useMemo(() => (isIntern ? servedDepartmentIds : []), [isIntern, servedDepartmentIds]);

  const ledDepartmentIds = useMemo(
    () =>
      Array.from(
        new Set<string>([
          ...getProfileDepartmentIds(profiles.find((p) => p?.type === 'department_leader')),
          ...getProfileDepartmentIds(profiles.find((p) => p?.type === 'pasteur_assistant')),
        ])
      ),
    [profiles]
  );
  const managedDepartmentIds = useMemo(
    () => Array.from(new Set<string>([...ledDepartmentIds, ...internDepartmentIds])),
    [ledDepartmentIds, internDepartmentIds]
  );

  useEffect(() => {
    let cancelled = false;
    CulteDirectory.departments()
      .then((list) => {
        if (!cancelled) setDepartments(list);
      })
      .catch(() => undefined)
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, []);

  const culteDepartmentId = useMemo(() => {
    const wanted = normalizeDeptName(DEPARTMENT_NAME_BY_REPORT_TYPE.worship);
    return departments.find((d) => normalizeDeptName(d.name) === wanted)?.id ?? null;
  }, [departments]);
  const managedDepartmentNames = useMemo(
    () => departments.filter((d) => managedDepartmentIds.includes(d.id)).map((d) => d.name),
    [departments, managedDepartmentIds]
  );
  const userId: string | null = (user as any)?.id ?? null;

  const isManager = isAdmin || isPasteur || (!!culteDepartmentId && ledDepartmentIds.includes(culteDepartmentId));
  // (un stagiaire de « Gestion des cultes » coche et débriefe son département, mais ne dirige pas le culte)

  const canManageAction = useCallback(
    (action: { responsibleId?: string | null; departmentName: string }) =>
      isManager || (!!userId && action.responsibleId === userId) || managedDepartmentNames.includes(action.departmentName),
    [isManager, userId, managedDepartmentNames]
  );

  const canEditDepartment = useCallback(
    (departmentId?: string | null) => isManager || (!!departmentId && managedDepartmentIds.includes(departmentId)),
    [isManager, managedDepartmentIds]
  );

  const leaderDepartmentIds = useMemo(
    () => getProfileDepartmentIds(profiles.find((p) => p?.type === 'department_leader')),
    [profiles]
  );
  const delegatedFor = useCallback(
    (scope: 'controle' | 'rapport' | 'brief', departmentId?: string | null) =>
      !!departmentId && delegations.some((d) => d.departmentId === departmentId && d.scopes.includes(scope)),
    [delegations]
  );
  const canEditControl = useCallback(
    (departmentId?: string | null) => canEditDepartment(departmentId) || delegatedFor('controle', departmentId),
    [canEditDepartment, delegatedFor]
  );
  const isReportDelegate = useCallback((departmentId?: string | null) => delegatedFor('rapport', departmentId), [delegatedFor]);
  const canViewDepartment = useCallback(
    (departmentId?: string | null) =>
      canEditDepartment(departmentId) ||
      (!!departmentId && (servedDepartmentIds.includes(departmentId) || delegations.some((d) => d.departmentId === departmentId))),
    [canEditDepartment, servedDepartmentIds, delegations]
  );
  const canEditBrief = isManager || (!!culteDepartmentId && delegatedFor('brief', culteDepartmentId));
  const viewDepartmentNames = useMemo(
    () =>
      departments
        .filter((d) => servedDepartmentIds.includes(d.id) || delegations.some((g) => g.departmentId === d.id))
        .map((d) => d.name),
    [departments, servedDepartmentIds, delegations]
  );
  const canViewAction = useCallback(
    (action: { responsibleId?: string | null; departmentName: string }) =>
      canManageAction(action) || viewDepartmentNames.includes(action.departmentName),
    [canManageAction, viewDepartmentNames]
  );
  const hasAnyCulteAccess = isManager || managedDepartmentIds.length > 0 || servedDepartmentIds.length > 0 || delegations.length > 0;

  return {
    loading: loading || internLoading,
    userId,
    userName: (user as any)?.fullName || 'Inconnu',
    isManager,
    managedDepartmentIds,
    managedDepartmentNames,
    allowedActionDepartments: isManager ? undefined : managedDepartmentNames,
    canManageAction,
    canEditDepartment,
    memberDepartmentIds: servedDepartmentIds,
    delegations,
    canViewDepartment,
    canEditControl,
    isReportDelegate,
    canEditBrief,
    leaderDepartmentIds,
    hasAnyCulteAccess,
    canViewAction,
  };
}
