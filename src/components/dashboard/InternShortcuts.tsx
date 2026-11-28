import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronRight, ClipboardCheck, ClipboardList, FileText, Megaphone } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useChurch } from '../../contexts/ChurchContext';
import { hasAnyRole } from '../../utils/roleHelpers';
import { loadInternDepartments, type InternDepartment } from '../../services/internReports.service';
import { useCulteModule } from '../../hooks/useCulteModule';
import { CULTE_REPORT_TYPE_LABELS, DEPARTMENT_TO_REPORT_TYPE, normalizeDeptName, type CulteReportType } from '../../types/culteReport.types';

/** Raccourcis du stagiaire : âme évangélisée, rapport de culte, contrôle et débrief de son département. */
export default function InternShortcuts() {
  const { user, userRole } = useAuth();
  const { hasModule } = useChurch();
  const navigate = useNavigate();
  const isIntern = hasAnyRole({ role: userRole as string, businessProfiles: (user as any)?.businessProfiles }, ['intern']);
  const [departments, setDepartments] = useState<InternDepartment[]>([]);
  const { enabled: culteModule } = useCulteModule({ skip: !isIntern });

  useEffect(() => {
    if (!isIntern || !user?.phone) return;
    let cancelled = false;
    loadInternDepartments(user.phone)
      .then((list) => !cancelled && setDepartments(list))
      .catch((error) => console.error('Départements du stagiaire :', error));
    return () => {
      cancelled = true;
    };
  }, [isIntern, user?.phone]);

  const reports = Array.from(
    new Set(departments.map((d) => DEPARTMENT_TO_REPORT_TYPE[normalizeDeptName(d.name)]).filter(Boolean))
  ) as CulteReportType[];
  const debriefOnly = departments.filter((d) => !DEPARTMENT_TO_REPORT_TYPE[normalizeDeptName(d.name)]);

  if (!isIntern) return null;

  const button = (key: string, onClick: () => void, icon: JSX.Element, title: string, subtitle: string) => (
    <button
      key={key}
      type="button"
      onClick={onClick}
      className="w-full flex items-center gap-3 rounded-2xl border border-gray-200 bg-white px-4 py-3 text-left shadow-sm hover:bg-gray-50"
    >
      <span className="w-10 h-10 rounded-xl bg-[#0E4D3F] flex items-center justify-center flex-shrink-0">{icon}</span>
      <span className="flex-1 min-w-0">
        <span className="block font-semibold text-gray-900">{title}</span>
        <span className="block text-xs text-gray-500">{subtitle}</span>
      </span>
      <ChevronRight className="h-5 w-5 text-gray-400 flex-shrink-0" />
    </button>
  );

  return (
    <div className="grid gap-3 sm:grid-cols-2" data-testid="intern-shortcuts">
      {hasModule('evangelization') &&
        button(
          'evangelized',
          () => navigate('/ames-evangelisees?add=1'),
          <Megaphone className="h-5 w-5 text-white" />,
          'Enregistrer une âme évangélisée',
          'Et retrouver les âmes que vous avez évangélisées',
        )}
      {reports.map((reportType) =>
        button(
          reportType,
          () => navigate(`/rapports/${reportType}?nouveau=1`),
          <FileText className="h-5 w-5 text-white" />,
          `Faire le rapport — ${CULTE_REPORT_TYPE_LABELS[reportType]}`,
          'Saisir le rapport du culte et voir les rapports déjà envoyés',
        ),
      )}
      {culteModule &&
        debriefOnly.length > 0 &&
        button(
          'debrief',
          () => navigate('/mon-debrief'),
          <ClipboardList className="h-5 w-5 text-white" />,
          `Faire mon débrief — ${debriefOnly.map((d) => d.name).join(', ')}`,
          'Après le culte : ce qui a marché, les difficultés, les besoins',
        )}
      {culteModule &&
        departments.length > 0 &&
        button(
          'cultes',
          () => navigate('/cultes'),
          <ClipboardCheck className="h-5 w-5 text-white" />,
          'Brief & contrôle des cultes',
          'Lire le brief, cocher le contrôle de mon département, suivre mes actions',
        )}
    </div>
  );
}
