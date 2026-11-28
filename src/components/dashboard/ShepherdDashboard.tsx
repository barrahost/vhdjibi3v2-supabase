import { useState, useEffect, useMemo } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { Soul, Interaction } from '../../types/database.types';
import type { Servant } from '../../types/servant.types';
import { StatCard } from './stats/StatCard';
import { Users, MessageSquare, AlertTriangle, Phone, Sparkles, MessageCircle, Search, X, Briefcase } from 'lucide-react';
import { useDepartments } from '../../hooks/useDepartments';
import PendingActionsWidget from './PendingActionsWidget';
import InteractionStatsCard from '../stats/InteractionStatsCard';
import InternShortcuts from './InternShortcuts';
import InteractionModal from '../interactions/InteractionModal';
import toast from 'react-hot-toast';
import { supabase } from '../../lib/supabase';
import { getChurchId } from '../../lib/churchId';
import { telHref, whatsappHref } from '../../utils/phoneValidation';
import { isShepherdUser } from '../../utils/roleHelpers';

export function ShepherdDashboard() {
  const { user } = useAuth();
  // Sa propre fiche B.O.S.S (même numéro) n'a rien à faire dans « Mes B.O.S.S »
  const ownPhone = String(user?.phone || '').replace(/\D/g, '').slice(-10);
  const isSelf = (phone?: string | null) => !!ownPhone && String(phone || '').replace(/\D/g, '').slice(-10) === ownPhone;
  const [recentInteractions, setRecentInteractions] = useState<Interaction[]>([]);
  const [souls, setSouls] = useState<Soul[]>([]);
  const [servants, setServants] = useState<Servant[]>([]);
  const { departments } = useDepartments();
  const [shepherdId, setShepherdId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [interactionSoul, setInteractionSoul] = useState<Soul | null>(null);
  const [soulPickerOpen, setSoulPickerOpen] = useState(false);
  const [soulPickerSearch, setSoulPickerSearch] = useState('');

  // 1) Identifier le berger une seule fois
  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const localUser = JSON.parse(localStorage.getItem('user') || '{}');
        const currentUserId = localUser.id;
        if (!currentUserId) {
          toast.error('Utilisateur non trouvé');
          setLoading(false);
          return;
        }

        const { data: userRows, error: userErr } = await supabase
          .from('users')
          .select('id, role, business_profiles')
          .eq('church_id', getChurchId())
          .eq('id', currentUserId)
          .limit(1);

        if (userErr) throw userErr;
        if (!userRows || userRows.length === 0) {
          if (!cancelled) {
            toast.error('Utilisateur non trouvé');
            setLoading(false);
          }
          return;
        }

        const userData = userRows[0];
        const hasShepherdRole = isShepherdUser({
          role: userData.role,
          businessProfiles: userData.business_profiles || []
        });

        if (!hasShepherdRole) {
          if (!cancelled) {
            toast.error('Vous devez avoir un profil Berger pour accéder à ce tableau de bord');
            setLoading(false);
          }
          return;
        }

        if (!cancelled) setShepherdId(userData.id);
      } catch (error) {
        console.error('Error loading shepherd identity:', error);
        if (!cancelled) {
          toast.error('Erreur lors du chargement des données');
          setLoading(false);
        }
      }
    })();

    return () => { cancelled = true; };
  }, [user]);

  // 2) Charger les âmes et interactions une fois le shepherdId connu
  useEffect(() => {
    if (!shepherdId) return;
    let cancelled = false;

    const loadData = async () => {
      try {
        const [soulsResult, interactionsResult, servantsResult] = await Promise.all([
          supabase.from('souls').select('*').eq('church_id', getChurchId()).eq('shepherd_id', shepherdId).eq('status', 'active'),
          supabase.from('interactions').select('id, soul_id, shepherd_id, date, type, notes, created_at').eq('church_id', getChurchId()).eq('shepherd_id', shepherdId).order('created_at', { ascending: false }).limit(50),
          supabase.from('servants').select('*').eq('church_id', getChurchId()).eq('shepherd_id', shepherdId).eq('status', 'active'),
        ]);

        if (soulsResult.error) console.error('[ShepherdDashboard] souls error:', soulsResult.error);
        if (interactionsResult.error) console.error('[ShepherdDashboard] interactions error:', interactionsResult.error);
        if (servantsResult.error) console.error('[ShepherdDashboard] servants error:', servantsResult.error);

        if (!cancelled) {
          setSouls((soulsResult.data ?? []).map((r: any) => ({
            id: r.id,
            fullName: r.full_name || r.fullName || '',
            phone: r.phone || '',
            spiritualStatus: r.spiritual_profile?.spiritualStatus || r.spiritual_status || null,
            originSource: r.origin_source || r.originSource || null,
            status: r.status || 'active',
            firstVisitDate: r.first_visit_date ? new Date(r.first_visit_date) : null,
            shepherdId: r.shepherd_id || null,
          } as unknown as Soul)));

          const mapped = (interactionsResult.data ?? []).map((r: any) => ({
            id: r.id,
            soulId: r.soul_id,
            shepherdId: r.shepherd_id,
            date: r.date ? new Date(r.date) : (r.created_at ? new Date(r.created_at) : new Date()),
            type: r.type,
            notes: r.notes,
          } as unknown as Interaction));
          setRecentInteractions(mapped);

          setServants((servantsResult.data ?? []).filter((r: any) => !isSelf(r.phone)).map((r: any) => ({
            id: r.id,
            fullName: r.full_name || '',
            nickname: r.nickname || '',
            gender: r.gender,
            phone: r.phone || '',
            email: r.email || '',
            departmentIds: r.department_ids || [],
            familyId: r.family_id || undefined,
            isHead: r.is_head || false,
            isShepherd: r.is_shepherd || false,
            shepherdId: r.shepherd_id || undefined,
            status: r.status || 'active',
            createdAt: r.created_at ? new Date(r.created_at) : new Date(),
            updatedAt: r.updated_at ? new Date(r.updated_at) : new Date(),
          } as Servant)));

          setLoading(false);
        }
      } catch (error) {
        console.error('[ShepherdDashboard] Error loading dashboard data:', error);
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    loadData();

    // Realtime subscriptions
    const soulsChannel = supabase
      .channel('shepherd-souls-' + shepherdId)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'souls', filter: 'shepherd_id=eq.' + shepherdId }, async () => {
        const { data } = await supabase.from('souls').select('*').eq('church_id', getChurchId()).eq('shepherd_id', shepherdId).eq('status', 'active');
        if (!cancelled) setSouls((data ?? []).map((r: any) => ({ id: r.id, fullName: r.full_name || r.fullName || '', phone: r.phone || '', spiritualStatus: r.spiritual_profile?.spiritualStatus || r.spiritual_status || null, originSource: r.origin_source || null, status: r.status || 'active', firstVisitDate: r.first_visit_date ? new Date(r.first_visit_date) : null, shepherdId: r.shepherd_id || null } as unknown as Soul)));
      })
      .subscribe();

    const interactionsChannel = supabase
      .channel('shepherd-interactions-' + shepherdId)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'interactions', filter: 'shepherd_id=eq.' + shepherdId }, async () => {
        const { data } = await supabase.from('interactions').select('id, soul_id, shepherd_id, date, type, notes').eq('church_id', getChurchId()).eq('shepherd_id', shepherdId);
        if (!cancelled) {
          const mapped = (data ?? []).map((r: any) => ({ id: r.id, soulId: r.soul_id, shepherdId: r.shepherd_id, date: r.date ? new Date(r.date) : new Date(), type: r.type, notes: r.notes } as unknown as Interaction));
          setRecentInteractions(mapped.sort((a: any, b: any) => b.date.getTime() - a.date.getTime()));
        }
      })
      .subscribe();

    const servantsChannel = supabase
      .channel('shepherd-servants-' + shepherdId)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'servants', filter: 'shepherd_id=eq.' + shepherdId }, async () => {
        const { data } = await supabase.from('servants').select('*').eq('church_id', getChurchId()).eq('shepherd_id', shepherdId).eq('status', 'active');
        if (!cancelled) setServants((data ?? []).filter((r: any) => !isSelf(r.phone)).map((r: any) => ({
          id: r.id, fullName: r.full_name || '', nickname: r.nickname || '', gender: r.gender,
          phone: r.phone || '', email: r.email || '', departmentIds: r.department_ids || [],
          familyId: r.family_id || undefined, isHead: r.is_head || false, isShepherd: r.is_shepherd || false,
          shepherdId: r.shepherd_id || undefined, status: r.status || 'active',
          createdAt: r.created_at ? new Date(r.created_at) : new Date(),
          updatedAt: r.updated_at ? new Date(r.updated_at) : new Date(),
        } as Servant)));
      })
      .subscribe();

    return () => {
      cancelled = true;
      supabase.removeChannel(soulsChannel);
      supabase.removeChannel(interactionsChannel);
      supabase.removeChannel(servantsChannel);
    };
  }, [shepherdId]);

  const departmentName = (id: string) => departments.find(d => d.id === id)?.name || '';

  // Stats dérivées en temps réel
  const stats = useMemo(() => {
    const attentionThreshold = new Date();
    attentionThreshold.setDate(attentionThreshold.getDate() - 14);

    const soulsNeedingAttention = souls.filter(soul => {
      const soulInteractions = recentInteractions.filter(i => (i as any).soulId === soul.id);
      if (soulInteractions.length === 0) return true;
      const lastInteraction = new Date(Math.max(...soulInteractions.map(i => i.date.getTime())));
      return lastInteraction < attentionThreshold;
    }).length;

    return {
      totalSouls: souls.length,
      totalServants: servants.length,
      totalMembers: souls.length + servants.length,
      totalInteractions: recentInteractions.length,
      soulsNeedingAttention,
    };
  }, [souls, servants, recentInteractions]);

  const soulsWithLastContact = useMemo(() => {
    return souls.map(soul => {
      const soulInteractions = recentInteractions.filter(i => (i as any).soulId === soul.id);
      const lastContact = soulInteractions.length > 0
        ? new Date(Math.max(...soulInteractions.map(i => i.date.getTime())))
        : null;
      const daysSince = lastContact
        ? Math.floor((Date.now() - lastContact.getTime()) / (1000 * 60 * 60 * 24))
        : null;
      return { ...soul, lastContact, daysSince };
    }).sort((a, b) => {
      if (a.daysSince === null && b.daysSince === null) return 0;
      if (a.daysSince === null) return -1;
      if (b.daysSince === null) return 1;
      return b.daysSince - a.daysSince;
    });
  }, [souls, recentInteractions]);

  const spiritualStats = useMemo(() => {
    const total = souls.length;
    const bornAgainOrMore = souls.filter((s: any) =>
      ['bornAgain', 'baptized', 'academy'].includes(s.spiritualStatus)
    ).length;
    const spiritualProgressRate = total > 0 ? Math.round((bornAgainOrMore / total) * 100) : 0;

    const byStatus = {
      bornAgain: souls.filter((s: any) => s.spiritualStatus === 'bornAgain').length,
      baptized: souls.filter((s: any) => s.spiritualStatus === 'baptized').length,
      academy: souls.filter((s: any) => s.spiritualStatus === 'academy').length,
      decided: souls.filter((s: any) => s.spiritualStatus === 'decided').length,
      undecided: souls.filter((s: any) => s.spiritualStatus === 'undecided').length,
    };

    const fromEvangelization = souls.filter((s: any) => s.originSource === 'evangelisation').length;
    const fromCulte = souls.filter((s: any) => s.originSource !== 'evangelisation').length;

    return { spiritualProgressRate, byStatus, fromEvangelization, fromCulte, total };
  }, [souls]);

  const getContactBadge = (daysSince: number | null) => {
    if (daysSince === null) return { label: 'Jamais contacté', color: 'bg-gray-100 text-gray-600' };
    if (daysSince === 0) return { label: "Aujourd'hui", color: 'bg-green-100 text-green-700' };
    if (daysSince <= 7) return { label: `Il y a ${daysSince} j`, color: 'bg-green-100 text-green-700' };
    if (daysSince <= 14) return { label: `Il y a ${daysSince} j`, color: 'bg-yellow-100 text-yellow-700' };
    return { label: `Il y a ${daysSince} j`, color: 'bg-red-100 text-red-700' };
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <div className="text-gray-500">Chargement...</div>
      </div>
    );
  }

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* En-tête + CTA */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-brand-700 via-brand-700 to-brand-900 px-4 py-4 sm:px-6 sm:py-6 shadow-sm">
        <div className="absolute -right-8 -top-10 w-40 h-40 rounded-full bg-amber-400/20 blur-2xl" />
        <div className="relative flex items-center justify-between gap-2">
          <div>
            <p className="text-[10px] sm:text-xs font-medium text-white/70 uppercase tracking-wide">
              {new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
            </p>
            <h1 className="text-lg sm:text-2xl font-bold text-white mt-0.5">Mon tableau de bord</h1>
          </div>
          <button
            onClick={() => { setSoulPickerSearch(''); setSoulPickerOpen(true); }}
            disabled={souls.length === 0}
            className="flex items-center gap-1.5 h-9 px-3 text-xs sm:h-11 sm:px-4 sm:text-sm font-semibold bg-white text-brand-700 rounded-xl hover:bg-white/90 disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex-shrink-0 shadow-sm"
          >
            <Phone className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            + Interaction
          </button>
        </div>
      </div>

      {/* Stagiaire : ses âmes évangélisées d'abord (sa tâche principale), puis ses raccourcis */}
      <InternShortcuts />

      {shepherdId && <PendingActionsWidget role="shepherd" shepherdId={shepherdId} />}

      {/* Statistiques */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard
          title="Mes membres"
          value={stats.totalMembers}
          icon={Users}
          trend={`${stats.totalSouls} âme${stats.totalSouls > 1 ? 's' : ''}`}
          trendLabel={`+ ${stats.totalServants} B.O.S.S`}
          details={[
            { label: 'Âmes', value: stats.totalSouls },
            { label: 'B.O.S.S', value: stats.totalServants },
          ]}
        />
        <StatCard
          title="Interactions"
          value={stats.totalInteractions}
          icon={MessageSquare}
          trend={stats.totalSouls > 0
            ? `${(stats.totalInteractions / stats.totalSouls).toFixed(1)}`
            : '0'}
          trendLabel="par âme"
        />
        <StatCard
          title="Nécessitent attention"
          value={stats.soulsNeedingAttention}
          icon={AlertTriangle}
          trend={stats.totalSouls > 0
            ? `${((stats.soulsNeedingAttention / stats.totalSouls) * 100).toFixed(1)}%`
            : '0%'}
          trendLabel="des âmes"
          iconClassName="text-yellow-500"
        />
        <StatCard
          title="Progression spirituelle"
          value={spiritualStats.spiritualProgressRate}
          icon={Sparkles}
          trend={`${spiritualStats.spiritualProgressRate}%`}
          trendLabel="né de nouveau+"
          iconClassName="text-green-600"
        />
      </div>

      <InteractionStatsCard />

      {/* Mes âmes — suivi par urgence de contact */}
      <div className="bg-white rounded-2xl shadow-sm border border-gray-100">
        <div className="px-3 py-2.5 border-b flex items-center justify-between gap-2">
          <h2 className="text-sm sm:text-base font-semibold text-brand-700">Mes âmes — suivi</h2>
          <span className="text-xs text-gray-500 flex-shrink-0">
            {stats.soulsNeedingAttention} à contacter
          </span>
        </div>
        <div className="divide-y max-h-[520px] overflow-y-auto">
          {soulsWithLastContact.length === 0 ? (
            <div className="p-4 text-center text-gray-500 text-sm">
              Aucune âme assignée pour le moment
            </div>
          ) : (
            soulsWithLastContact.map(soul => {
              const badge = getContactBadge(soul.daysSince);
              return (
                <div key={soul.id} className="px-3 py-2.5 flex items-center gap-2">
                  {/* Avatar initiale */}
                  <div className="w-8 h-8 rounded-full bg-brand-50 border border-brand-200 flex items-center justify-center flex-shrink-0">
                    <span className="text-xs font-bold text-brand-700">{soul.fullName?.charAt(0)?.toUpperCase() || '?'}</span>
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-gray-900 truncate">
                      {soul.fullName}
                      {(soul as any).originSource === 'evangelisation' && (
                        <span className="ml-1.5 text-[10px] bg-teal-50 text-teal-700 px-1.5 py-0.5 rounded font-normal">évang.</span>
                      )}
                    </p>
                    <div className="flex items-center gap-1.5 mt-0.5">
                      <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium ${badge.color}`}>
                        {badge.label}
                      </span>
                      {soul.phone && <span className="text-[10px] text-gray-400 truncate">{soul.phone}</span>}
                    </div>
                  </div>
                  <div className="flex-shrink-0 flex items-center gap-1">
                    {telHref(soul.phone) && (
                      <a
                        href={telHref(soul.phone)!}
                        title="Appeler"
                        className="inline-flex items-center justify-center w-7 h-7 text-brand-700 border border-[#0E4D3F]/40 rounded-lg hover:bg-brand-700/10 transition-colors"
                      >
                        <Phone className="w-3 h-3" />
                      </a>
                    )}
                    {whatsappHref(soul.phone) && (
                      <a
                        href={whatsappHref(soul.phone)!}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="WhatsApp"
                        className="inline-flex items-center justify-center w-7 h-7 text-[#25D366] border border-[#25D366]/40 rounded-lg hover:bg-[#25D366]/10 transition-colors"
                      >
                        <MessageCircle className="w-3 h-3" />
                      </a>
                    )}
                    <button
                      onClick={() => setInteractionSoul(soul)}
                      className="inline-flex items-center justify-center w-7 h-7 bg-brand-700 text-white rounded-lg hover:bg-brand-800 transition-colors"
                      title="Enregistrer interaction"
                    >
                      <Sparkles className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Mes B.O.S.S — serviteurs dont je suis le berger */}
      {servants.length > 0 && (
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100">
          <div className="px-3 py-2.5 border-b flex items-center justify-between gap-2">
            <h2 className="text-sm sm:text-base font-semibold text-brand-700">Mes B.O.S.S</h2>
            <span className="text-xs text-gray-500 flex-shrink-0">{servants.length} suivi{servants.length > 1 ? 's' : ''}</span>
          </div>
          <div className="divide-y max-h-[400px] overflow-y-auto">
            {servants.map(servant => (
              <div key={servant.id} className="px-3 py-2.5 flex items-center gap-2">
                <div className="w-8 h-8 rounded-full bg-blue-50 border border-blue-200 flex items-center justify-center flex-shrink-0">
                  <Briefcase className="w-3.5 h-3.5 text-blue-700" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-gray-900 truncate">{servant.fullName}</p>
                  <div className="flex items-center gap-1.5 mt-0.5">
                    {servant.departmentIds?.map(id => (
                      <span key={id} className="text-[10px] bg-blue-50 text-blue-700 px-1.5 py-0.5 rounded font-normal">
                        {departmentName(id)}
                      </span>
                    ))}
                    {servant.phone && <span className="text-[10px] text-gray-400 truncate">{servant.phone}</span>}
                  </div>
                </div>
                <div className="flex-shrink-0 flex items-center gap-1">
                  {telHref(servant.phone) && (
                    <a
                      href={telHref(servant.phone)!}
                      title="Appeler"
                      className="inline-flex items-center justify-center w-7 h-7 text-brand-700 border border-[#0E4D3F]/40 rounded-lg hover:bg-brand-700/10 transition-colors"
                    >
                      <Phone className="w-3 h-3" />
                    </a>
                  )}
                  {whatsappHref(servant.phone) && (
                    <a
                      href={whatsappHref(servant.phone)!}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="WhatsApp"
                      className="inline-flex items-center justify-center w-7 h-7 text-[#25D366] border border-[#25D366]/40 rounded-lg hover:bg-[#25D366]/10 transition-colors"
                    >
                      <MessageCircle className="w-3 h-3" />
                    </a>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Progression spirituelle */}
      <div className="bg-white border border-gray-100 rounded-2xl p-3 sm:p-4 shadow-sm">
        <h3 className="font-semibold text-brand-700 text-sm mb-3">Progression spirituelle de mes âmes</h3>
        {[
          { label: 'Né de nouveau', count: spiritualStats.byStatus.bornAgain, color: '#0F6E56' },
          { label: 'Baptisé',       count: spiritualStats.byStatus.baptized,  color: '#1D9E75' },
          { label: 'Académie',      count: spiritualStats.byStatus.academy,   color: '#5DCAA5' },
          { label: 'Décidé',        count: spiritualStats.byStatus.decided,   color: '#9FE1CB' },
          { label: 'Non décidé',    count: spiritualStats.byStatus.undecided, color: '#D3D1C7' },
        ].map(({ label, count, color }) => (
          <div key={label} className="flex items-center gap-2 mb-2">
            <span className="text-xs text-gray-500 w-28 shrink-0">{label}</span>
            <div className="flex-1 bg-gray-100 rounded h-2">
              <div style={{ width: `${spiritualStats.total > 0 ? Math.round((count / spiritualStats.total) * 100) : 0}%`, background: color, height: '8px', borderRadius: '4px' }} />
            </div>
            <span className="text-xs font-medium w-6 text-right">{count}</span>
          </div>
        ))}
        <div className="mt-4 pt-3 border-t">
          <p className="text-xs text-gray-400 mb-2">Origine</p>
          <div className="flex flex-wrap gap-2">
            <span className="text-xs bg-teal-50 text-teal-700 px-2 py-1 rounded">
              {spiritualStats.fromEvangelization} évangélisation
            </span>
            <span className="text-xs bg-blue-50 text-blue-700 px-2 py-1 rounded">
              {spiritualStats.fromCulte} culte direct
            </span>
          </div>
        </div>
      </div>

      {/* Sélecteur d'âme */}
      {soulPickerOpen && (
        <div className="fixed inset-0 z-50" onClick={() => setSoulPickerOpen(false)}>
          <div className="absolute inset-0 bg-black/30 backdrop-blur-[2px]" />
          <div
            className="absolute bottom-0 left-0 right-0 bg-white rounded-t-2xl shadow-2xl max-h-[75dvh] flex flex-col"
            onClick={e => e.stopPropagation()}
          >
            {/* Handle */}
            <div className="flex justify-center pt-3 pb-1 flex-shrink-0">
              <div className="w-10 h-1 bg-gray-200 rounded-full" />
            </div>
            {/* Header */}
            <div className="flex items-center justify-between px-4 pb-2 flex-shrink-0">
              <p className="text-sm font-semibold text-gray-900">Pour quelle âme ?</p>
              <button onClick={() => setSoulPickerOpen(false)} className="p-1.5 rounded-lg text-gray-400 hover:bg-gray-100">
                <X className="w-4 h-4" />
              </button>
            </div>
            {/* Recherche */}
            <div className="px-4 pb-2 flex-shrink-0">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                <input
                  autoFocus
                  type="text"
                  placeholder="Rechercher..."
                  value={soulPickerSearch}
                  onChange={e => setSoulPickerSearch(e.target.value)}
                  className="w-full pl-9 pr-3 h-9 text-sm border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-700/30"
                />
              </div>
            </div>
            {/* Liste */}
            <div className="flex-1 overflow-y-auto divide-y">
              {soulsWithLastContact
                .filter(s => s.fullName.toLowerCase().includes(soulPickerSearch.toLowerCase()))
                .map(soul => {
                  const badge = getContactBadge(soul.daysSince);
                  return (
                    <button
                      key={soul.id}
                      className="w-full flex items-center gap-3 px-4 py-3 hover:bg-gray-50 text-left transition-colors"
                      onClick={() => { setSoulPickerOpen(false); setInteractionSoul(soul); }}
                    >
                      <div className="w-8 h-8 rounded-full bg-brand-50 border border-brand-200 flex items-center justify-center flex-shrink-0">
                        <span className="text-xs font-bold text-brand-700">{soul.fullName?.charAt(0)?.toUpperCase() || '?'}</span>
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-gray-900 truncate">{soul.fullName}</p>
                        <p className="text-[10px] text-gray-400">{soul.phone || '—'}</p>
                      </div>
                      <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium flex-shrink-0 ${badge.color}`}>
                        {badge.label}
                      </span>
                    </button>
                  );
                })
              }
              {soulsWithLastContact.filter(s => s.fullName.toLowerCase().includes(soulPickerSearch.toLowerCase())).length === 0 && (
                <p className="py-8 text-center text-sm text-gray-400">Aucun résultat</p>
              )}
            </div>
          </div>
        </div>
      )}

      {interactionSoul && shepherdId && (
        <InteractionModal
          isOpen={!!interactionSoul}
          onClose={() => setInteractionSoul(null)}
          soulId={interactionSoul.id}
          shepherdId={shepherdId}
          soulName={interactionSoul.fullName}
        />
      )}
    </div>
  );
}
