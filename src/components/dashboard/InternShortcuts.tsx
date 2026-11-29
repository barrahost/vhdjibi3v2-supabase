import { CulteDirectory } from '../../services/culteDirectory.service';
import ReportTodoCard from '../culteReports/ReportTodoCard';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronRight, ClipboardCheck, ClipboardList, FileText, Megaphone, Plus } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { getChurchId } from '../../lib/churchId';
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
  // Débrief : seulement les départements concernés par le brief et le débrief
  const [involvedIds, setInvolvedIds] = useState<Set<string> | null>(null);
  useEffect(() => {
    if (!isIntern) return;
    CulteDirectory.involvedDepartments()
      .then((list) => setInvolvedIds(new Set(list.map((d) => d.id))))
      .catch(() => setInvolvedIds(null));
  }, [isIntern]);
  const debriefOnly = departments.filter(
    (d) => !DEPARTMENT_TO_REPORT_TYPE[normalizeDeptName(d.name)] && !!involvedIds && involvedIds.has(d.id)
  );

  // Mes âmes évangélisées : combien, et combien à relancer (jamais contactées ou pas depuis 3 jours,
  // même règle que la page « À relancer »)
  const userId: string | null = (user as any)?.id ?? null;
  const [souls, setSouls] = useState<{ total: number; toFollow: number } | null>(null);
  useEffect(() => {
    if (!isIntern || !userId || !hasModule('evangelization')) return;
    let cancelled = false;
    (async () => {
      try {
        const [soulsRes, interRes] = await Promise.all([
          supabase.from('evangelized_souls').select('id, imported_to_soul_id').eq('church_id', getChurchId()).eq('evangelist_id', userId).eq('status', 'active'),
          supabase.from('interactions').select('soul_id, date').eq('church_id', getChurchId()).eq('shepherd_id', userId),
        ]);
        if (soulsRes.error) throw soulsRes.error;
        const mine = (soulsRes.data ?? []).filter((row: any) => !row.imported_to_soul_id);
        const lastContact = new Map<string, number>();
        (interRes.data ?? []).forEach((i: any) => {
          const t = new Date(i.date).getTime();
          if (t > (lastContact.get(i.soul_id) ?? 0)) lastContact.set(i.soul_id, t);
        });
        const threshold = Date.now() - 3 * 86_400_000;
        const toFollow = mine.filter((row: any) => (lastContact.get(row.id) ?? 0) < threshold).length;
        if (!cancelled) setSouls({ total: mine.length, toFollow });
      } catch (error) {
        console.error('Âmes évangélisées du stagiaire :', error);
        if (!cancelled) setSouls({ total: 0, toFollow: 0 });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isIntern, userId, hasModule]);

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
    <div className="space-y-3" data-testid="intern-shortcuts">
      {/* Leur tâche principale : suivre les âmes qu'ils ont évangélisées */}
      {hasModule('evangelization') && (
        <button
          type="button"
          onClick={() => navigate('/ames-evangelisees')}
          data-testid="intern-my-souls"
          className="w-full flex items-center gap-4 rounded-[20px] bg-[#0E4D3F] px-5 py-5 text-left text-white hover:bg-[#0A3A30]"
        >
          <span className="w-12 h-12 rounded-2xl bg-white/15 flex items-center justify-center flex-shrink-0">
            <Megaphone className="h-6 w-6 text-white" />
          </span>
          <span className="flex-1 min-w-0">
            <span className="block text-lg font-semibold">Mes âmes évangélisées</span>
            <span className="block text-sm text-white/80">
              {souls === null
                ? 'Les personnes que vous avez rencontrées, à suivre'
                : souls.total === 0
                  ? 'Aucune âme pour l’instant : enregistrez-les en étant connecté(e)'
                  : `${souls.total} âme${souls.total > 1 ? 's' : ''} à suivre`}
              {souls && souls.toFollow > 0 && (
                <span className="ml-1.5 inline-flex items-center px-2 py-0.5 rounded-full bg-[#C8922A] text-[#1C2321] text-xs font-semibold">
                  {souls.toFollow} à relancer
                </span>
              )}
            </span>
          </span>
          <ChevronRight className="h-6 w-6 text-white flex-shrink-0" />
        </button>
      )}
      {culteModule && reports.length > 0 && <ReportTodoCard departmentIds={departments.map((d) => d.id)} />}
      <div className="grid gap-3 sm:grid-cols-2">
      {hasModule('evangelization') &&
        button(
          'evangelized',
          () => navigate('/ames-evangelisees?add=1'),
          <Plus className="h-5 w-5 text-white" />,
          'Enregistrer une âme évangélisée',
          'Juste après l’entretien, pour la retrouver dans votre liste',
        )}
      {reports.map((reportType) => {
        // Département suivi par brief : les rapports attendus sont dans « Rapports à faire » ; ici, l'accès aux rapports
        const viaBrief =
          culteModule &&
          !!involvedIds &&
          departments.some((d) => DEPARTMENT_TO_REPORT_TYPE[normalizeDeptName(d.name)] === reportType && involvedIds.has(d.id));
        return viaBrief
          ? button(
              reportType,
              () => navigate(`/rapports/${reportType}`),
              <FileText className="h-5 w-5 text-white" />,
              `Mes rapports — ${CULTE_REPORT_TYPE_LABELS[reportType]}`,
              'Voir les rapports envoyés ; les rapports attendus s’affichent dans « Rapports à faire »',
            )
          : button(
              reportType,
              () => navigate(`/rapports/${reportType}?nouveau=1`),
              <FileText className="h-5 w-5 text-white" />,
              `Faire le rapport — ${CULTE_REPORT_TYPE_LABELS[reportType]}`,
              'Saisir le rapport du culte et voir les rapports déjà envoyés',
            );
      })}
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
    </div>
  );
}
