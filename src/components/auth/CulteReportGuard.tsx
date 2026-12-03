import type { ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Lock } from 'lucide-react';
import { useCulteReportAccess } from '../../hooks/useCulteReportAccess';
import type { CulteReportType } from '../../types/culteReport.types';

interface Props {
  children: ReactNode;
  /**
   * department : rapport d'un département (paramètre :reportType) ;
   * staff : module Cultes, plan d'actions (direction, responsables, pasteurs assistants — pas les stagiaires) ;
   * full : tableau de bord et paramètres des cultes (direction).
   */
  scope: 'department' | 'staff' | 'full';
}

/** Verrou des rapports de culte par département, en plus de la permission vérifiée par PrivateRoute. */
export default function CulteReportGuard({ children, scope }: Props) {
  const { reportType } = useParams<{ reportType: string }>();
  const access = useCulteReportAccess();

  if (access.loading) {
    return <div className="py-12 text-center text-sm text-gray-500">Chargement…</div>;
  }

  const allowed =
    access.full ||
    (scope === 'staff' && access.staff) ||
    (scope === 'department' && !!reportType && access.reportTypes.has(reportType as CulteReportType));

  if (allowed) return <>{children}</>;

  return (
    <div className="max-w-md mx-auto mt-12 bg-white rounded-xl border border-gray-100 shadow-sm p-6 text-center space-y-3" data-testid="culte-report-locked">
      <Lock className="w-8 h-8 text-gray-400 mx-auto" />
      <p className="font-semibold text-gray-900">Accès réservé</p>
      <p className="text-sm text-gray-600">
        {scope === 'department'
          ? "Ce rapport est réservé au département concerné et à la direction de l'église."
          : "Cette page est réservée à la direction et aux responsables de département."}
      </p>
      <Link to="/" className="inline-block text-sm font-medium text-[#00665C] underline">
        Retour au tableau de bord
      </Link>
    </div>
  );
}
