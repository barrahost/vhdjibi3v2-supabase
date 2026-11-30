import { TutorialVideoCard } from '../culteBrief/TutorialVideo';
import { useState, useEffect, useCallback } from 'react';
import SonoAfterPending from '../culteReports/SonoAfterPending';
import ReportTodoCard from '../culteReports/ReportTodoCard';
import { useNavigate } from 'react-router-dom';

import { Servant } from '../../types/servant.types';
import { ServantParticipationRate } from '../../types/departmentActivity.types';
import { useAuth } from '../../contexts/AuthContext';
import { usePermissions } from '../../hooks/usePermissions';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import { Users, Crown, Download, Plus, TrendingUp, CalendarDays, FileText, ChevronRight, ClipboardCheck } from 'lucide-react';
import { ImportServantsModal } from './ImportServantsModal';
import { DepartmentActivityModal } from '../departments/DepartmentActivityModal';
import { DepartmentActivityService } from '../../services/departmentActivity.service';
import { supabase } from '../../lib/supabase';
import { getChurchId } from '../../lib/churchId';
import { getProfileDepartmentIds } from '../../types/businessProfile.types';
import { useCulteModule } from '../../hooks/useCulteModule';
import { CulteDirectory } from '../../services/culteDirectory.service';
import { ActionPlanDashboardCard, UpcomingCultesDashboardCard } from '../culteBrief/CulteDashboardCards';
import { BaptismDashboardCard } from '../dashboard/BaptismDashboardCard';
import { isBaptismDepartmentName } from '../../lib/baptism';
import { useChurch } from '../../contexts/ChurchContext';
import { CULTE_REPORT_TYPE_LABELS, DEPARTMENT_TO_REPORT_TYPE, normalizeDeptName } from '../../types/culteReport.types';

interface Department {
  id: string;
  name: string;
  description?: string;
}

function participationBadge(rate: number, total: number) {
  if (total === 0) return { cls: 'bg-gray-100 text-gray-500', label: 'Aucune activité' };
  const pct = Math.round(rate * 100);
  if (rate >= 0.75) return { cls: 'bg-green-100 text-green-700', label: `${pct}%` };
  if (rate >= 0.5) return { cls: 'bg-yellow-100 text-yellow-700', label: `${pct}%` };
  return { cls: 'bg-red-100 text-red-700', label: `${pct}%` };
}

export default function DepartmentLeaderDashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { hasPermission } = usePermissions();
  const { hasModule } = useChurch();
  const [servants, setServants] = useState<Servant[]>([]);
  const [ledDepartments, setLedDepartments] = useState<Department[]>([]);
  const [selectedDeptId, setSelectedDeptId] = useState<string | null>(null);
  const department = ledDepartments.find((d) => d.id === selectedDeptId) || null;
  const reportType = department ? DEPARTMENT_TO_REPORT_TYPE[normalizeDeptName(department.name)] : undefined;
  const [loading, setLoading] = useState(true);
  // Rapports en attente (cultes terminés avec brief) : null tant que la liste n'est pas chargée
  const [pendingReports, setPendingReports] = useState<number | null>(null);
  const [stats, setStats] = useState({
    totalServants: 0,
    activeServants: 0,
    promotedFromSouls: 0,
    shepherds: 0
  });
  const [showImportModal, setShowImportModal] = useState(false);
  const [showActivityModal, setShowActivityModal] = useState(false);
  const [participationRates, setParticipationRates] = useState<ServantParticipationRate[]>([]);

  const canManageDepartmentServants = hasPermission('MANAGE_DEPARTMENT_SERVANTS');
  // « Bonjour Patrice » : le premier mot du nom (en minuscules s'il était écrit en capitales)
  const firstWord = String((user as any)?.fullName || '').trim().split(/\s+/)[0] || '';
  const firstName = firstWord === firstWord.toUpperCase() ? firstWord.charAt(0) + firstWord.slice(1).toLowerCase() : firstWord;
  // Module « Cultes » : prochains cultes (brief, contrôle) et actions du département
  const { enabled: culteModule } = useCulteModule({ skip: !hasPermission('MANAGE_CULTE_REPORTS') });
  // Département concerné par le brief et le débrief ? (réglage de la direction du culte ; par défaut oui)
  const [culteInvolvedIds, setCulteInvolvedIds] = useState<Set<string> | null>(null);
  useEffect(() => {
    if (!culteModule) return;
    let cancelled = false;
    CulteDirectory.involvedDepartments()
      .then((list) => !cancelled && setCulteInvolvedIds(new Set(list.map((d) => d.id))))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [culteModule]);
  const culteInvolved = !!department && (!culteInvolvedIds || culteInvolvedIds.has(department.id));

  // Récupérer le département de l'utilisateur via business profiles
  useEffect(() => {
    if (!user?.businessProfiles) {
      setLoading(false);
      return;
    }

    const loadDepartment = async () => {
      try {
        const deptLeaderProfile = user.businessProfiles.find((p: any) => p.type === 'department_leader');
        const departmentIds = getProfileDepartmentIds(deptLeaderProfile);
        if (departmentIds.length === 0) {
          setLoading(false);
          return;
        }
        const { data: deptRows } = await supabase
          .from('departments')
          .select('id, name, description')
          .eq('church_id', getChurchId())
          .in('id', departmentIds);
        if (deptRows && deptRows.length > 0) {
          setLedDepartments(deptRows.map((d: { id: string; name: string; description?: string }) => ({ id: d.id, name: d.name, description: d.description })));
          setSelectedDeptId(deptRows[0].id);
        }
      } catch (error) {
        console.error('Erreur lors du chargement du département:', error);
      }
      setLoading(false);
    };

    loadDepartment();
  }, [user?.businessProfiles]);

  const loadParticipationRates = useCallback(async (deptId: string, servantIds: string[]) => {
    try {
      const rates = await DepartmentActivityService.getParticipationRates(deptId, servantIds);
      setParticipationRates(rates);
    } catch (e) {
      console.error('Erreur taux de participation:', e);
    }
  }, []);

  // Récupérer les B.O.S.S du département
  useEffect(() => {
    if (!department?.id) return;

    const loadServants = async () => {
      const { data } = await (supabase
        .from('servants')
        .select('*')
        .eq('church_id', getChurchId()) as any)
        .contains('department_ids', [department.id])
        .eq('status', 'active');

      const servantsData = (data ?? []).map((r: any) => ({
        id: r.id,
        fullName: r.full_name || '',
        nickname: r.nickname || '',
        gender: r.gender,
        phone: r.phone || '',
        email: r.email || '',
        departmentIds: r.department_ids || [],
        isHead: r.is_head || false,
        isShepherd: r.is_shepherd || false,
        originalSoulId: r.original_soul_id || null,
        status: r.status || 'active',
        createdAt: r.created_at ? new Date(r.created_at) : new Date(),
        updatedAt: r.updated_at ? new Date(r.updated_at) : new Date(),
        promotionDate: r.promotion_date ? new Date(r.promotion_date) : undefined
      } as Servant));

      setServants(servantsData);
      setStats({
        totalServants: servantsData.length,
        activeServants: servantsData.filter((s: any) => s.status === 'active').length,
        promotedFromSouls: servantsData.filter((s: any) => s.originalSoulId).length,
        shepherds: servantsData.filter((s: any) => s.isShepherd).length
      });

      await loadParticipationRates(department.id, servantsData.map((s: Servant) => s.id));
    };

    loadServants();

    const channel = supabase
      .channel('dept_servants_activities_' + department.id)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'servants' }, () => loadServants())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'department_activities' }, () => {
        loadParticipationRates(department.id, servants.map((s) => s.id));
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'department_activity_participations' }, () => {
        loadParticipationRates(department.id, servants.map((s) => s.id));
      })
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [department?.id, loadParticipationRates]);

  if (loading) {
    return (
      <div className="flex items-center justify-center p-8">
        <div className="text-muted-foreground">Chargement du tableau de bord...</div>
      </div>
    );
  }

  if (!department) {
    return (
      <Card>
        <CardContent className="p-8 text-center">
          <Crown className="h-12 w-12 mx-auto mb-4 text-muted-foreground" />
          <h3 className="text-lg font-medium text-foreground mb-2">
            Accès responsable de département
          </h3>
          <p className="text-muted-foreground">
            Vous devez être désigné comme responsable d'un département pour accéder à ce tableau de bord.
          </p>
        </CardContent>
      </Card>
    );
  }

  if (!canManageDepartmentServants) {
    return (
      <Card>
        <CardContent className="p-8 text-center">
          <div className="text-destructive">
            Vous n'avez pas la permission de gérer les B.O.S.S de département.
          </div>
        </CardContent>
      </Card>
    );
  }

  // B.O.S.S triés par taux de participation croissant (les moins actifs en tête)
  const rateMap = new Map(participationRates.map((r) => [r.servantId, r]));
  const servantsWithRates = servants.map((s) => ({
    servant: s,
    rate: rateMap.get(s.id) ?? { servantId: s.id, totalActivities: 0, presentCount: 0, rate: 0 },
  }));
  const sortedByParticipation = [...servantsWithRates].sort((a, b) => a.rate.rate - b.rate.rate);

  const totalActivities = participationRates[0]?.totalActivities ?? 0;

  return (
    <div className="space-y-4 sm:space-y-6">
      {ledDepartments.length > 1 && (
        <div className="flex flex-wrap gap-2">
          {ledDepartments.map((d) => (
            <button
              key={d.id}
              onClick={() => setSelectedDeptId(d.id)}
              aria-pressed={selectedDeptId === d.id}
              className={`min-h-[40px] px-4 text-sm font-semibold rounded-full transition-colors ${
                selectedDeptId === d.id ? 'bg-[#0E4D3F] text-white' : 'bg-white border border-[#E7E1D6] text-[#5B6461] hover:bg-[#E3EEE9]'
              }`}
            >
              {d.name}
            </button>
          ))}
        </div>
      )}

      {/* En-tête : le département, puis un bonjour personnel */}
      <div className="flex flex-col gap-1">
        <span className="text-xs font-semibold uppercase tracking-[0.08em] text-[#5B6461]">{department.name}</span>
        <h1 className="text-[28px] leading-[1.15]">
          Bonjour{firstName ? ` ${firstName}` : ''},<br />voici votre semaine.
        </h1>
      </div>

      {/* Le brief déclenche les rapports : cultes terminés dont le rapport est attendu */}
      {reportType && hasPermission('MANAGE_CULTE_REPORTS') && department && (
        <ReportTodoCard departmentIds={[department.id]} onLoaded={(list) => setPendingReports(list.length)} />
      )}

      {/* Le rapport de culte du département : l'action la plus fréquente, à portée de main */}
      {/* Cultes suivis par brief : la carte « Rapports à faire » appelle à l'action ; ici, un simple accès aux rapports envoyés */}
      {reportType && hasPermission('MANAGE_CULTE_REPORTS') && culteModule && culteInvolved && pendingReports !== null && (
        <button
          type="button"
          onClick={() => navigate(`/rapports/${reportType}`)}
          className="w-full flex items-center gap-3 rounded-[20px] border border-[#E7E1D6] bg-white px-4 py-3 text-left hover:bg-[#F7F5F0]"
          data-testid="my-reports-link"
        >
          <span className="w-10 h-10 rounded-xl bg-[#E3EEE9] flex items-center justify-center flex-shrink-0">
            <FileText className="h-5 w-5 text-[#0E4D3F]" />
          </span>
          <span className="flex-1 min-w-0">
            <span className="block font-semibold text-[#1C2321]">Mes rapports — {CULTE_REPORT_TYPE_LABELS[reportType]}</span>
            <span className="block text-xs text-[#5B6461]">
              {pendingReports ? 'Voir les rapports envoyés' : 'Aucun rapport en attente · voir les rapports envoyés'}
            </span>
          </span>
          <ChevronRight className="h-5 w-5 text-[#0E4D3F] flex-shrink-0" />
        </button>
      )}
      {reportType && hasPermission('MANAGE_CULTE_REPORTS') && (!culteModule || !culteInvolved) && (
        <button
          type="button"
          onClick={() => navigate(`/rapports/${reportType}?nouveau=1`)}
          className="w-full flex items-center gap-3 rounded-[20px] bg-[#0E4D3F] px-4 py-4 text-left text-white hover:bg-[#0A3A30]"
        >
          <span className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center flex-shrink-0">
            <FileText className="h-5 w-5 text-white" />
          </span>
          <span className="flex-1 min-w-0">
            <span className="block font-semibold text-white">Faire mon rapport — {CULTE_REPORT_TYPE_LABELS[reportType]}</span>
            <span className="block text-xs text-white/75">Saisir le rapport du culte et voir les rapports déjà envoyés</span>
          </span>
          <ChevronRight className="h-5 w-5 text-white flex-shrink-0" />
        </button>
      )}

      {/* Com & Sono : rapports dont « Après le culte » reste à compléter */}
      {reportType === 'sono' && hasPermission('MANAGE_CULTE_REPORTS') && <SonoAfterPending />}

      {/* Département sans rapport de culte à lui : sa fiche de débrief en tient lieu */}
      {!reportType && culteModule && culteInvolved && (
        <button
          type="button"
          onClick={() => navigate('/mon-debrief')}
          className="w-full flex items-center gap-3 rounded-[20px] bg-[#0E4D3F] px-4 py-4 text-left text-white hover:bg-[#0A3A30]"
        >
          <span className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center flex-shrink-0">
            <FileText className="h-5 w-5 text-white" />
          </span>
          <span className="flex-1 min-w-0">
            <span className="block font-semibold text-white">Faire mon débrief — {department.name}</span>
            <span className="block text-xs text-white/75">Remplir la fiche de débrief du culte pour votre département</span>
          </span>
          <ChevronRight className="h-5 w-5 text-white flex-shrink-0" />
        </button>
      )}

      {/* Le module Brief & Débrief : à côté du rapport habituel, jamais à sa place */}
      {culteModule && culteInvolved && hasPermission('MANAGE_CULTE_REPORTS') && (
        <button
          type="button"
          data-testid="leader-brief-debrief"
          onClick={() => navigate('/cultes')}
          className="w-full flex items-center gap-3 rounded-[20px] border border-[#E7E1D6] bg-white px-4 py-3.5 text-left hover:border-[#0E4D3F]/40"
        >
          <span className="w-10 h-10 rounded-xl bg-[#FBF1DC] flex items-center justify-center flex-shrink-0">
            <ClipboardCheck className="h-5 w-5 text-[#8A5A0B]" />
          </span>
          <span className="flex-1 min-w-0">
            <span className="block font-semibold text-[#1C2321]">Brief &amp; Débrief des cultes</span>
            <span className="block text-xs text-[#5B6461]">Consignes du brief, contrôle de préparation et débrief de chaque culte</span>
          </span>
          <ChevronRight className="h-5 w-5 text-[#5B6461] flex-shrink-0" />
        </button>
      )}
      {culteModule && culteInvolved && hasPermission('MANAGE_CULTE_REPORTS') && <TutorialVideoCard video="responsables" hideWhenSeen />}

      {/* Département Baptême : où en sont les âmes (nouvelle naissance, baptême) */}
      {isBaptismDepartmentName(department.name) && hasModule('souls') && <BaptismDashboardCard />}

      {culteModule && culteInvolved && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          <UpcomingCultesDashboardCard />
          <ActionPlanDashboardCard departmentNames={[department.name]} />
        </div>
      )}

      {/* Chiffres du département */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5" data-testid="leader-stats">
        {[
          { value: stats.totalServants, label: 'B.O.S.S' },
          { value: stats.activeServants, label: 'Membres actifs' },
          { value: totalActivities, label: 'Activités suivies' },
          { value: stats.shepherds, label: 'Bergers' },
        ].map((tile) => (
          <div key={tile.label} className="bg-white border border-[#E7E1D6] rounded-2xl p-3.5 flex flex-col gap-0.5">
            <strong className="text-2xl text-[#1C2321] leading-tight">{tile.value}</strong>
            <span className="text-[13px] text-[#5B6461]">{tile.label}</span>
          </div>
        ))}
      </div>

      {/* Suivi participation */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-[#0E4D3F]" />
              <span className="text-sm sm:text-base">Suivi participation</span>
            </div>
            <Button
              onClick={() => setShowActivityModal(true)}
              size="sm"
              variant="outline"
              className="min-h-[40px] px-3 text-sm font-semibold bg-white border-[1.5px] border-[#0E4D3F] text-[#0E4D3F] hover:bg-[#E3EEE9] flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              Activité
            </Button>
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-0">
          {servants.length === 0 ? (
            <div className="text-center py-6 text-muted-foreground">
              <Users className="h-10 w-10 mx-auto mb-3 opacity-40" />
              <p className="text-sm">Aucun B.O.S.S dans ce département</p>
            </div>
          ) : totalActivities === 0 ? (
            <div className="text-center py-6">
              <CalendarDays className="h-10 w-10 mx-auto mb-3 text-gray-300" />
              <p className="text-sm text-gray-500 mb-1">Aucune activité enregistrée</p>
              <p className="text-xs text-gray-400">Cliquez sur "+ Activité" pour commencer le suivi</p>
            </div>
          ) : (
            <div className="divide-y divide-gray-50">
              {sortedByParticipation.map(({ servant, rate }) => {
                const badge = participationBadge(rate.rate, rate.totalActivities);
                return (
                  <div key={servant.id} className="flex items-center gap-3 py-2.5">
                    {/* Avatar */}
                    <div className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 text-xs font-bold ${
                      rate.totalActivities === 0 ? 'bg-gray-100 text-gray-400'
                        : rate.rate >= 0.75 ? 'bg-green-100 text-green-700'
                        : rate.rate >= 0.5 ? 'bg-yellow-100 text-yellow-700'
                        : 'bg-red-100 text-red-600'
                    }`}>
                      {servant.fullName.charAt(0).toUpperCase()}
                    </div>

                    {/* Nom + badges rôle */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-sm font-medium text-gray-900 truncate">{servant.fullName}</span>
                        {servant.isHead && (
                          <span className="text-[9px] px-1.5 py-0.5 bg-[#0E4D3F]/10 text-[#0E4D3F] rounded-full font-medium">Chef</span>
                        )}
                        {servant.isShepherd && (
                          <span className="text-[9px] px-1.5 py-0.5 bg-purple-100 text-purple-700 rounded-full font-medium">Berger</span>
                        )}
                      </div>
                      <p className="text-[10px] text-gray-400 mt-0.5">
                        {rate.totalActivities === 0
                          ? 'Aucune activité'
                          : `${rate.presentCount} / ${rate.totalActivities} activité${rate.totalActivities > 1 ? 's' : ''}`
                        }
                      </p>
                    </div>

                    {/* Badge taux */}
                    <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full flex-shrink-0 ${badge.cls}`}>
                      {badge.label}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Liste des B.O.S.S (gestion) */}
      <Card>
        <CardHeader>
          <CardTitle className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between text-sm sm:text-base">
            <span>B.O.S.S du département</span>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                onClick={() => setShowImportModal(true)}
                variant="default"
                size="sm"
                className="h-8 px-3 text-xs flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                Importer
              </Button>
              <Button
                onClick={() => navigate('/serviteurs')}
                variant="outline"
                size="sm"
                className="h-8 px-3 text-xs"
              >
                Gérer tous
              </Button>
            </div>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {servants.length === 0 ? (
            <div className="text-center py-6 text-muted-foreground">
              <Users className="h-10 w-10 mx-auto mb-3 opacity-40" />
              <p className="text-sm">Aucun B.O.S.S dans ce département</p>
            </div>
          ) : (
            <div className="divide-y divide-gray-50">
              {servants.map((servant) => (
                <div
                  key={servant.id}
                  className="flex items-center gap-3 py-2.5"
                >
                  <div className="w-8 h-8 rounded-full bg-[#0E4D3F]/10 flex items-center justify-center flex-shrink-0 text-xs font-bold text-[#0E4D3F]">
                    {servant.fullName.charAt(0).toUpperCase()}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-gray-900 truncate">
                      {servant.fullName}
                      {servant.nickname && (
                        <span className="text-gray-400 font-normal ml-1 text-xs">({servant.nickname})</span>
                      )}
                    </p>
                    <p className="text-[10px] text-gray-400 truncate">
                      {[servant.phone, servant.email].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1 flex-shrink-0">
                    {servant.isHead && (
                      <Badge variant="default" className="text-[9px] px-1.5 py-0 h-4 bg-[#0E4D3F]">
                        Chef
                      </Badge>
                    )}
                    {servant.isShepherd && (
                      <Badge variant="secondary" className="text-[9px] px-1.5 py-0 h-4">
                        Berger
                      </Badge>
                    )}
                    {servant.originalSoulId && (
                      <Badge variant="outline" className="text-[9px] px-1.5 py-0 h-4 text-blue-600 border-blue-300">
                        Promu
                      </Badge>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <ImportServantsModal
        isOpen={showImportModal}
        onClose={() => setShowImportModal(false)}
        fixedDepartmentId={department.id}
      />

      <DepartmentActivityModal
        isOpen={showActivityModal}
        onClose={() => setShowActivityModal(false)}
        onSaved={() => {
          loadParticipationRates(department.id, servants.map((s) => s.id));
        }}
        departmentId={department.id}
        servants={servants}
        createdBy={user?.id}
      />
    </div>
  );
}
