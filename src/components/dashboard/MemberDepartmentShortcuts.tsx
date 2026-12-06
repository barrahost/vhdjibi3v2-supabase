import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronRight, ClipboardCheck, ClipboardList, FileText, PenLine, Users } from 'lucide-react';
import { CulteActionService, summarizeActions } from '../../services/culteAction.service';
import type { CulteAction } from '../../types/culteBrief.types';
import { useAuth } from '../../contexts/AuthContext';
import { useCulteAccess } from '../../hooks/useCulteAccess';
import { useCulteModule } from '../../hooks/useCulteModule';
import { CulteDirectory, type DirectoryDepartment } from '../../services/culteDirectory.service';
import { CULTE_REPORT_TYPE_LABELS, DEPARTMENT_TO_REPORT_TYPE, normalizeDeptName } from '../../types/culteReport.types';

/**
 * Tableau de bord d'un membre de département (fiche B.O.S.S) ou d'un délégué : ce que son département
 * lui confie pour les cultes — contrôle, rapport, brief — et l'accès en lecture au reste.
 * Les stagiaires ont déjà leurs raccourcis ; la direction et le responsable du département ont leur propre tableau.
 */
export default function MemberDepartmentShortcuts() {
  const { user, userRole } = useAuth();
  const navigate = useNavigate();
  const access = useCulteAccess();
  const profiles: any[] = (user as any)?.businessProfiles || [];
  const isIntern = (userRole as string) === 'intern' || profiles.some((p) => p?.type === 'intern');
  const candidateIds = Array.from(new Set([...access.memberDepartmentIds, ...access.delegations.map((d) => d.departmentId)])).filter(
    (id) => !access.leaderDepartmentIds.includes(id)
  );
  const { enabled: culteModule } = useCulteModule({ skip: access.loading || candidateIds.length === 0 });
  const [departments, setDepartments] = useState<DirectoryDepartment[]>([]);
  const [actions, setActions] = useState<CulteAction[]>([]);

  useEffect(() => {
    if (candidateIds.length === 0) return;
    CulteDirectory.departments().then(setDepartments).catch(() => undefined);
    CulteActionService.list({ scope: 'open' }).then(setActions).catch(() => undefined);
  }, [candidateIds.length]);

  if (access.loading || access.isManager || isIntern || !culteModule) return null;
  const mine = departments.filter((d) => candidateIds.includes(d.id) && d.involved);
  if (mine.length === 0) return null;

  const button = (key: string, onClick: () => void, icon: JSX.Element, title: string, subtitle: string, strong = false) => (
    <button
      key={key}
      type="button"
      onClick={onClick}
      className={`w-full flex items-center gap-3 rounded-2xl border px-4 py-3 text-left shadow-sm ${
        strong ? 'bg-[#0E4D3F] border-[#0E4D3F] text-white hover:bg-[#0A3A30]' : 'bg-white border-gray-200 hover:bg-gray-50'
      }`}
    >
      <span className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${strong ? 'bg-white/15' : 'bg-[#0E4D3F]'}`}>{icon}</span>
      <span className="flex-1 min-w-0">
        <span className={`block font-semibold ${strong ? 'text-white' : 'text-gray-900'}`}>{title}</span>
        <span className={`block text-xs ${strong ? 'text-white/80' : 'text-gray-500'}`}>{subtitle}</span>
      </span>
      <ChevronRight className={`h-5 w-5 flex-shrink-0 ${strong ? 'text-white' : 'text-gray-400'}`} />
    </button>
  );

  return (
    <div className="space-y-3 mb-6" data-testid="member-department-shortcuts">
      {mine.map((department) => {
        const scopes = access.delegations.find((d) => d.departmentId === department.id)?.scopes ?? [];
        const reportType = DEPARTMENT_TO_REPORT_TYPE[normalizeDeptName(department.name)];
        const icon = (Icon: typeof Users) => <Icon className="h-5 w-5 text-white" />;
        return (
          <section key={department.id} className="space-y-2">
            <h2 className="text-sm font-semibold text-gray-700 flex items-center gap-2">
              <Users className="h-4 w-4 text-[#0E4D3F]" /> Mon département : {department.name}
              {scopes.length > 0 && (
                <span className="text-xs font-medium text-[#0E4D3F] bg-[#E7F0EC] rounded-full px-2 py-0.5">
                  Délégué(e) : {scopes.map((s) => (s === 'controle' ? 'contrôle' : s)).join(', ')}
                </span>
              )}
            </h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {(() => {
                const mineActions = actions.filter((a) => a.departmentName === department.name);
                const sum = summarizeActions(mineActions);
                const toMe = mineActions.filter((a) => a.responsibleId === access.userId).length;
                return button(
                  'actions',
                  () => navigate('/plan-actions'),
                  icon(ClipboardList),
                  "Plan d'actions du département",
                  sum.open === 0
                    ? 'Aucune action ouverte'
                    : `${sum.open} ouverte(s)${toMe > 0 ? ` · ${toMe} pour moi` : ''}${sum.overdue > 0 ? ` · ${sum.overdue} en retard` : ''}`,
                  toMe > 0
                );
              })()}
              {scopes.includes('brief') &&
                button('brief', () => navigate('/cultes'), icon(PenLine), 'Préparer le brief', 'Compléter le brief du prochain culte et prévenir les départements', true)}
              {button(
                'controle',
                () => navigate('/cultes'),
                icon(ClipboardCheck),
                scopes.includes('controle') ? 'Faire le contrôle' : 'Brief & contrôle',
                scopes.includes('controle')
                  ? 'Avant le culte : cocher OK / Non OK pour chaque point du département'
                  : 'Lire le brief et suivre le contrôle du département',
                scopes.includes('controle')
              )}
              {reportType &&
                (scopes.includes('rapport')
                  ? button(
                      'rapport',
                      () => navigate(`/rapports/${reportType}?nouveau=1`),
                      icon(FileText),
                      `Faire le rapport — ${CULTE_REPORT_TYPE_LABELS[reportType]}`,
                      'Après le culte : saisir et envoyer le rapport du département',
                      true
                    )
                  : button(
                      'rapports',
                      () => navigate(`/rapports/${reportType}`),
                      icon(FileText),
                      `Rapports — ${CULTE_REPORT_TYPE_LABELS[reportType]}`,
                      'Consulter les rapports du département'
                    ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
