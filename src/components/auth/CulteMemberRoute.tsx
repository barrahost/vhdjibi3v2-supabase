import { Navigate, useParams } from 'react-router-dom';
import { usePermissions } from '../../hooks/usePermissions';
import { useCulteAccess } from '../../hooks/useCulteAccess';
import { PERMISSIONS } from '../../constants/roles';
import { useAuth } from '../../contexts/AuthContext';
import { CulteDirectory } from '../../services/culteDirectory.service';
import { DEPARTMENT_NAME_BY_REPORT_TYPE, normalizeDeptName, type CulteReportType } from '../../types/culteReport.types';
import { useEffect, useState } from 'react';

function Loader() {
  return (
    <div className="flex items-center justify-center min-h-[40vh]">
      <div className="animate-spin rounded-full h-10 w-10 border-t-2 border-b-2 border-[#0E4D3F]" />
    </div>
  );
}

/**
 * Pages Brief & Débrief : la direction et les responsables (permission MANAGE_CULTE_REPORTS), mais aussi
 * les membres d'un département (fiche B.O.S.S) et ceux à qui le responsable a délégué une tâche.
 */
export function CulteMemberRoute({ children }: { children: React.ReactNode }) {
  const { loading } = useAuth();
  const { hasPermission } = usePermissions();
  const access = useCulteAccess();
  if (loading) return <Loader />;
  if (!localStorage.getItem('user')) return <Navigate to="/login" />;
  if (hasPermission(PERMISSIONS.MANAGE_CULTE_REPORTS)) return <>{children}</>;
  if (access.loading) return <Loader />;
  return access.hasAnyCulteAccess ? <>{children}</> : <Navigate to="/" />;
}

/** Rapports d'un département : en plus des responsables, ses membres (lecture) et son délégué « rapport ». */
export function CulteReportMemberRoute({ children }: { children: React.ReactNode }) {
  const { loading } = useAuth();
  const { hasPermission } = usePermissions();
  const access = useCulteAccess();
  const { reportType } = useParams<{ reportType: string }>();
  const [departmentId, setDepartmentId] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    const wanted = normalizeDeptName(DEPARTMENT_NAME_BY_REPORT_TYPE[reportType as CulteReportType] ?? '');
    CulteDirectory.departments()
      .then((list) => setDepartmentId(list.find((d) => normalizeDeptName(d.name) === wanted)?.id ?? null))
      .catch(() => setDepartmentId(null));
  }, [reportType]);
  if (loading) return <Loader />;
  if (!localStorage.getItem('user')) return <Navigate to="/login" />;
  if (hasPermission(PERMISSIONS.MANAGE_CULTE_REPORTS)) return <>{children}</>;
  if (access.loading || departmentId === undefined) return <Loader />;
  return access.canViewDepartment(departmentId) ? <>{children}</> : <Navigate to="/" />;
}
