import { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { getChurchId } from '../lib/churchId';
import { useAuth } from '../contexts/AuthContext';
import type { Soul } from '../types/database.types';
import { Pencil, Search, Phone, MessageCircle } from 'lucide-react';
import EditSoulModal from '../components/souls/EditSoulModal';
import InteractionModal from '../components/interactions/InteractionModal';
import { formatDate } from '../utils/dateUtils';
import { telHref, whatsappHref } from '../utils/phoneValidation';
import { CustomTable } from '../components/ui/CustomTable';
import LastContactBadge from '../components/interactions/LastContactBadge';
import toast from 'react-hot-toast';
import { canTakeAttendance, shepherdKeys } from '../lib/attendance';

type SortField = 'fullName' | 'lastContact';

export default function AssignedSouls() {
  const { user } = useAuth();
  const [souls, setSouls] = useState<Soul[]>([]);
  const [loading, setLoading] = useState(true);
  const [shepherdId, setShepherdId] = useState<string | null>(null);
  const [editingSoul, setEditingSoul] = useState<Soul | null>(null);
  const [interactingSoul, setInteractingSoul] = useState<Soul | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [lastContactMap, setLastContactMap] = useState<Map<string, Date>>(new Map());
  const [sortField, setSortField] = useState<SortField>('lastContact');

  const loadLastContacts = async (soulIds: string[]) => {
    const map = new Map<string, Date>();
    try {
      const { data, error } = await supabase
        .from('interactions')
        .select('soul_id, date')
        .eq('church_id', getChurchId())
        .in('soul_id', soulIds)
        .order('date', { ascending: false });

      if (error) throw error;

      (data ?? []).forEach((row: any) => {
        const sId = row.soul_id;
        const dt = new Date(row.date);
        if (!map.has(sId) || map.get(sId)!.getTime() < dt.getTime()) {
          map.set(sId, dt);
        }
      });
    } catch (e) {
      console.error('Error loading interactions:', e);
    }
    setLastContactMap(map);
  };

  const columns = [
    {
      key: 'fullName',
      title: 'Nom et Prénoms',
      render: (value: string, soul: Soul) => (
        <div>
          <span className="font-medium text-gray-900">{value}</span>
          {soul.nickname && (
            <span className="ml-2 text-sm text-gray-500">({soul.nickname})</span>
          )}
        </div>
      )
    },
    {
      key: 'phone',
      title: 'Téléphone',
      render: (value: string) => <span className="text-gray-600">{value}</span>
    },
    {
      key: 'location',
      title: "Lieu d'habitation",
      render: (value: string) => <span className="text-gray-600">{value}</span>
    },
    {
      key: 'firstVisitDate',
      title: 'Date de première visite',
      render: (value: Date) => <span className="text-gray-600">{formatDate(value)}</span>
    },
    {
      key: 'lastContact',
      title: 'Dernier contact',
      render: (_: any, soul: Soul) => (
        <LastContactBadge date={lastContactMap.get(soul.id) || null} />
      )
    },
    {
      key: 'actions',
      title: 'Actions',
      render: (_: any, soul: Soul) => (
        <div className="flex justify-end items-center space-x-2">
          {telHref(soul.phone) && (
            <a
              href={telHref(soul.phone)!}
              onClick={(e) => e.stopPropagation()}
              title="Appeler"
              className="inline-flex items-center justify-center w-7 h-7 text-[#0E4D3F] border border-[#0E4D3F]/40 rounded hover:bg-[#0E4D3F]/10 transition-colors"
            >
              <Phone className="w-3.5 h-3.5" />
            </a>
          )}
          {whatsappHref(soul.phone) && (
            <a
              href={whatsappHref(soul.phone)!}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              title="WhatsApp"
              className="inline-flex items-center justify-center w-7 h-7 text-[#25D366] border border-[#25D366]/40 rounded hover:bg-[#25D366]/10 transition-colors"
            >
              <MessageCircle className="w-3.5 h-3.5" />
            </a>
          )}
          <button
            onClick={(e) => {
              e.stopPropagation();
              setInteractingSoul(soul);
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-[#0E4D3F] hover:bg-[#0E4D3F]/90 rounded transition-colors"
            title="Enregistrer une interaction"
          >
            <Phone className="w-3.5 h-3.5" />
            Contacter
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation();
              setEditingSoul(soul);
            }}
            className="p-1 text-blue-600 hover:bg-blue-50 rounded"
            title="Modifier"
          >
            <Pencil className="w-4 h-4" />
          </button>
        </div>
      )
    }
  ];

  const loadAssignedSouls = async () => {
    if (!user) return;

    try {
      const localUser = JSON.parse(localStorage.getItem('user') || '{}');
      const currentUserId = localUser.id;
      if (!currentUserId) { toast.error('Session expirée'); setLoading(false); return; }

      const { data: usersData, error: usersError } = await supabase
        .from('users')
        .select('*')
        .eq('church_id', getChurchId())
        .eq('id', currentUserId)
        .eq('status', 'active');

      if (usersError) throw usersError;

      if (usersData && usersData.length > 0) {
        const userData = usersData[0];

        // Toutes les casquettes sont actives en permanence : l'ancien drapeau isActive en base ne compte plus.
        if (canTakeAttendance(userData)) {
          setShepherdId(currentUserId);

          const { data: soulsData, error: soulsError } = await supabase
            .from('souls')
            .select('*')
            .eq('church_id', getChurchId())
            // Les âmes migrées peuvent être rattachées au berger par son ancien uid
            .in('shepherd_id', shepherdKeys(userData))
            .or('status.eq.active,status.is.null');

          if (soulsError) throw soulsError;

          const loaded = (soulsData ?? []).map((row: any) => ({
            id: row.id,
            fullName: row.full_name || row.fullName || '',
            nickname: row.nickname,
            gender: row.gender || 'male',
            phone: row.phone || '',
            location: row.location || '',
            isUndecided: row.is_undecided ?? row.isUndecided ?? false,
            wantsToGiveLife: row.wants_to_give_life ?? null,
            wantsToBecomeMember: row.wants_to_become_member ?? null,
            coordinates: row.coordinates || null,
            firstVisitDate: row.first_visit_date ? new Date(row.first_visit_date) : (row.firstVisitDate ? new Date(row.firstVisitDate) : new Date()),
            shepherdId: row.shepherd_id || row.shepherdId,
            serviceFamilyId: row.service_family_id || row.serviceFamilyId || undefined,
            evangelistId: row.evangelist_id || row.evangelistId,
            spiritualProfile: row.spiritual_profile || row.spiritualProfile || {},
            createdAt: row.created_at ? new Date(row.created_at) : new Date(),
            updatedAt: row.updated_at ? new Date(row.updated_at) : new Date(),
            status: row.status || 'active',
            photoURL: row.photo_url || row.photoURL,
          } as Soul));
          setSouls(loaded);

          if (loaded.length > 0) {
            await loadLastContacts(loaded.map((s: any) => s.id));
          }
        } else {
          toast.error('Profil berger requis pour voir les âmes assignées');
        }
      } else {
        toast.error('Utilisateur non trouvé');
      }
    } catch (error) {
      console.error('Error loading souls:', error);
      toast.error('Erreur lors du chargement des âmes');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAssignedSouls();
  }, [user]);

  const filteredSouls = useMemo(
    () =>
      souls.filter(
        (soul) =>
          soul.fullName.toLowerCase().includes(searchTerm.toLowerCase()) ||
          soul.phone.toLowerCase().includes(searchTerm.toLowerCase()) ||
          soul.location.toLowerCase().includes(searchTerm.toLowerCase())
      ),
    [souls, searchTerm]
  );

  const sortedSouls = useMemo(() => {
    const arr = [...filteredSouls];
    if (sortField === 'fullName') {
      arr.sort((a, b) => a.fullName.localeCompare(b.fullName));
    } else {
      // lastContact croissant : jamais contactés en premier, puis plus anciens
      arr.sort((a, b) => {
        const da = lastContactMap.get(a.id);
        const dbb = lastContactMap.get(b.id);
        if (!da && !dbb) return 0;
        if (!da) return -1;
        if (!dbb) return 1;
        return da.getTime() - dbb.getTime();
      });
    }
    return arr;
  }, [filteredSouls, sortField, lastContactMap]);

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <div className="text-gray-500">Chargement...</div>
      </div>
    );
  }

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3">
        <h1 className="text-lg sm:text-2xl font-bold text-gray-900">Mes âmes suivies</h1>
        <div className="flex items-center gap-2 text-sm">
          <label className="text-gray-600">Trier par :</label>
          <select
            value={sortField}
            onChange={(e) => setSortField(e.target.value as SortField)}
            className="px-3 py-1.5 border border-gray-300 rounded-md focus:ring-[#0E4D3F] focus:border-[#0E4D3F]"
          >
            <option value="lastContact">Dernier contact</option>
            <option value="fullName">Nom</option>
          </select>
        </div>
      </div>

      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 text-gray-400" />
        <input
          type="text"
          placeholder="Rechercher une âme..."
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-[#0E4D3F] focus:border-[#0E4D3F]"
        />
      </div>

      <CustomTable
        data={sortedSouls}
        columns={columns}
        emptyMessage={
          searchTerm ? (
            'Aucune âme ne correspond à cette recherche.'
          ) : (
            <div className="space-y-2 px-4 text-sm">
              <img src="/illustrations/berger.webp" alt="" width={900} height={678} className="mx-auto w-full max-w-[300px] rounded-2xl" />
              <p className="font-medium text-gray-700">Aucune âme ne vous est confiée pour le moment.</p>
              <p>
                Ici apparaissent les âmes venues au culte qu'un responsable vous a confiées pour les suivre comme berger(e).
              </p>
              <p>
                Les personnes que vous avez évangélisées sont dans{' '}
                <Link to="/ames-evangelisees" className="font-semibold text-[#0E4D3F] underline">Mes âmes évangélisées</Link>.
                Quand l'une d'elles vient au culte, elle devient une âme de l'église et peut vous être confiée.
              </p>
            </div>
          )
        }
        mobileCard={(soul: Soul) => {
          const lastContact = lastContactMap.get(soul.id) || null;
          const days = lastContact ? Math.floor((Date.now() - lastContact.getTime()) / 86400000) : null;
          const badgeCls = days === null
            ? 'bg-gray-100 text-gray-600'
            : days > 14 ? 'bg-red-100 text-red-700'
            : days > 7  ? 'bg-yellow-100 text-yellow-700'
            : 'bg-green-100 text-green-700';
          const badgeLabel = days === null ? 'Jamais' : days === 0 ? "Auj." : days === 1 ? 'Hier' : `${days}j`;
          return (
            <div className="flex items-center gap-2.5 px-3 py-2.5" onClick={() => setEditingSoul(soul)}>
              <div className="w-8 h-8 rounded-full bg-brand-50 border border-brand-200 flex items-center justify-center flex-shrink-0">
                {(soul as any).photoURL
                  ? <img src={(soul as any).photoURL} alt="" className="w-8 h-8 rounded-full object-cover" />
                  : <span className="text-xs font-bold text-brand-700">{soul.fullName?.charAt(0)?.toUpperCase() || '?'}</span>
                }
              </div>
              <div className="flex-1 min-w-0">
                <span className="text-sm font-semibold text-gray-900 block truncate">{soul.fullName}</span>
                <div className="flex items-center gap-1.5 mt-0.5">
                  <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium flex-shrink-0 ${badgeCls}`}>{badgeLabel}</span>
                  {soul.phone && <span className="text-[10px] text-gray-400 truncate">{soul.phone}</span>}
                </div>
              </div>
              <div className="flex-shrink-0 flex items-center gap-1" onClick={e => e.stopPropagation()}>
                {telHref(soul.phone) && (
                  <a href={telHref(soul.phone)!} title="Appeler"
                    className="inline-flex items-center justify-center w-7 h-7 text-brand-700 border border-[#0E4D3F]/40 rounded hover:bg-brand-700/10 transition-colors">
                    <Phone className="w-3.5 h-3.5" />
                  </a>
                )}
                {whatsappHref(soul.phone) && (
                  <a href={whatsappHref(soul.phone)!} target="_blank" rel="noopener noreferrer" title="WhatsApp"
                    className="inline-flex items-center justify-center w-7 h-7 text-[#25D366] border border-[#25D366]/40 rounded hover:bg-[#25D366]/10 transition-colors">
                    <MessageCircle className="w-3.5 h-3.5" />
                  </a>
                )}
                <button
                  onClick={() => setInteractingSoul(soul)}
                  className="h-7 px-2 text-[10px] font-semibold text-white bg-brand-700 hover:bg-brand-800 rounded transition-colors">
                  Contacter
                </button>
              </div>
            </div>
          );
        }}
        onRowClick={(soul: any) => setEditingSoul(soul)}
      />

      {editingSoul && shepherdId && (
        <EditSoulModal
          soul={editingSoul}
          isOpen={!!editingSoul}
          onClose={() => setEditingSoul(null)}
          onUpdate={() => {
            setEditingSoul(null);
            loadAssignedSouls();
          }}
        />
      )}

      {interactingSoul && shepherdId && (
        <InteractionModal
          isOpen={!!interactingSoul}
          onClose={() => {
            setInteractingSoul(null);
            // Recharger les dernières interactions après fermeture
            if (souls.length > 0) loadLastContacts(souls.map((s) => s.id));
          }}
          soulId={interactingSoul.id}
          shepherdId={shepherdId}
          soulName={interactingSoul.fullName}
        />
      )}
    </div>
  );
}
