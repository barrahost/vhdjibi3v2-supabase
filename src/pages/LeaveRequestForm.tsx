import { useState, useEffect, useRef } from 'react';
import { useFormDraft } from '../hooks/useFormDraft';
import toast from 'react-hot-toast';
import { CheckCircle2, AlertCircle, Loader2, Plus, X, CalendarDays, CalendarClock, Search, Pencil } from 'lucide-react';
import { LeaveRequestService, LeaveUser, LeavePeriod } from '../services/leaveRequest.service';
import { AbsenceRequestService, ABSENCE_REASONS, AbsenceReason } from '../services/absenceRequest.service';
import { getChurchId } from '../lib/churchId';
import { useChurch } from '../contexts/ChurchContext';

type PageState = 'loading' | 'ready' | 'submitting' | 'done' | 'error';
type RequestType = 'conge' | 'absence';

interface PeriodInput {
  id: string;
  startDate: string;
  endDate: string;
  reason: AbsenceReason | '';
}

const ROLE_LABELS: Record<string, string> = {
  super_admin: 'Super Admin',
  admin: 'Admin',
  shepherd: 'Berger',
  adn: 'ADN',
  department_leader: 'Resp. Département',
  family_leader: 'Resp. Famille',
  evangelist: 'Évangéliste',
};

function getRoleLabel(roles: string[]): string {
  if (!roles?.length) return 'Utilisateur';
  return roles.map(r => ROLE_LABELS[r] ?? r).join(', ');
}

function toDateStr(d: Date): string {
  return d.toISOString().split('T')[0];
}

function todayStr(): string {
  return toDateStr(new Date());
}

function formatFr(dateStr: string): string {
  const [y, m, d] = dateStr.split('-');
  return `${d}/${m}/${y}`;
}

function daysBetween(start: string, end: string): number {
  const a = new Date(start);
  const b = new Date(end);
  return Math.floor((b.getTime() - a.getTime()) / 86400000) + 1;
}

function validatePeriods(type: RequestType, periods: PeriodInput[]): string[] {
  const errors: string[] = [];
  const today = todayStr();

  if (type === 'conge') {
    const sorted = [...periods]
      .filter(p => p.startDate && p.endDate)
      .sort((a, b) => a.startDate.localeCompare(b.startDate));

    sorted.forEach((p, i) => {
      if (p.startDate < today) {
        errors.push(`Période ${i + 1} : la date de début doit être aujourd'hui ou dans le futur`);
      }
      if (p.endDate <= p.startDate) {
        errors.push(`Période ${i + 1} : la date de fin doit être après la date de début`);
      } else {
        const dur = daysBetween(p.startDate, p.endDate);
        if (dur > 14) {
          errors.push(`Période ${i + 1} : ${dur} jours — maximum 14`);
        }
      }
      if (i > 0) {
        const prev = sorted[i - 1];
        if (prev.endDate) {
          const gap = Math.floor(
            (new Date(p.startDate).getTime() - new Date(prev.endDate).getTime()) / 86400000
          );
          if (gap < 7) {
            errors.push(`Entre les périodes ${i} et ${i + 1} : ${gap} jour(s) — minimum 7`);
          }
        }
      }
    });
  } else {
    periods
      .filter(p => p.startDate && p.endDate)
      .forEach((p, i) => {
        if (p.startDate < today) {
          errors.push(`Absence ${i + 1} : la date de début doit être aujourd'hui ou dans le futur`);
        }
        if (p.endDate < p.startDate) {
          errors.push(`Absence ${i + 1} : la date de fin doit être égale ou postérieure à la date de début`);
        }
        if (!p.reason) {
          errors.push(`Absence ${i + 1} : choisis un motif`);
        }
      });
  }

  return errors;
}

function newPeriod(): PeriodInput {
  return { id: Math.random().toString(36).slice(2), startDate: '', endDate: '', reason: '' };
}

const DIACRITICS_RE = new RegExp('[̀-ͯ]', 'g');

function normalize(s: string): string {
  return s.normalize('NFD').replace(DIACRITICS_RE, '').toLowerCase().trim();
}

function slugify(s: string): string {
  return normalize(s).replace(/[^a-z0-9]+/g, '-').replace(/(^-+|-+$)/g, '');
}

const MANUAL_PREFIX = 'manual:';

export default function LeaveRequestForm() {
  const { loading: churchLoading } = useChurch();
  const [pageState, setPageState] = useState<PageState>('loading');
  const loggedIn = (() => { try { return !!localStorage.getItem('user'); } catch { return false; } })();
  const [users, setUsers] = useState<LeaveUser[]>([]);
  const [selectedUser, setSelectedUser] = useState<LeaveUser | null>(null);
  const [requestType, setRequestType] = useState<RequestType>('conge');
  const [periods, setPeriods] = useState<PeriodInput[]>([newPeriod()]);
  const [errors, setErrors] = useState<string[]>([]);
  const [existingPending, setExistingPending] = useState<LeavePeriod[]>([]);
  const [submittedCount, setSubmittedCount] = useState(0);

  // Recherche du nom + saisie manuelle de secours
  const [searchTerm, setSearchTerm] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [manualMode, setManualMode] = useState(false);
  const [manualName, setManualName] = useState('');
  const comboBoxRef = useRef<HTMLDivElement>(null);

  // Brouillon : la personne choisie et les dates sont retrouvées après un rechargement
  const draft = useFormDraft('absence', { selectedUser, requestType, periods, searchTerm, manualMode, manualName }, {
    restore: (d) => {
      setRequestType(d.requestType);
      setPeriods(d.periods.length ? d.periods : [newPeriod()]);
      setSelectedUser(d.selectedUser);
      setSearchTerm(d.searchTerm);
      setManualMode(d.manualMode);
      setManualName(d.manualName);
      if (d.selectedUser) {
        // Demandes déjà en attente (information), sans toucher aux dates retrouvées
        const user = d.selectedUser;
        (d.requestType === 'conge'
          ? LeaveRequestService.getUserExistingRequests(user.id, getChurchId())
          : AbsenceRequestService.getUserExistingRequests(user.id, getChurchId())
        ).then(setExistingPending).catch(() => undefined);
      }
    },
    isEmpty: (d) => !d.selectedUser && !d.manualName.trim() && d.periods.every((p) => !p.startDate && !p.endDate && !p.reason),
    enabled: pageState !== 'done',
  });

  useEffect(() => {
    if (churchLoading) return;
    const churchId = getChurchId();
    LeaveRequestService.getUsersForForm(churchId)
      .then(u => {
        setUsers(u);
        setPageState('ready');
        // Personne connectée à l'appli : son nom est choisi d'office (elle peut en changer)
        try {
          const me = JSON.parse(localStorage.getItem('user') || 'null');
          const mine = me?.id ? u.find((x) => x.id === me.id) : null;
          if (mine) {
            setSelectedUser((prev) => {
              if (prev) return prev;
              (requestType === 'conge'
                ? LeaveRequestService.getUserExistingRequests(mine.id, churchId)
                : AbsenceRequestService.getUserExistingRequests(mine.id, churchId)
              ).then(setExistingPending).catch(() => undefined);
              return mine;
            });
            setSearchTerm((prev) => prev || mine.fullName);
          }
        } catch { /* pas de session : choix manuel */ }
      })
      .catch(() => setPageState('error'));
  }, [churchLoading]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (comboBoxRef.current && !comboBoxRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const filteredUsers = searchTerm.trim()
    ? users.filter(u => normalize(u.fullName).includes(normalize(searchTerm)))
    : users;

  const loadExistingFor = async (user: LeaveUser, type: RequestType) => {
    setPeriods([newPeriod()]);
    setErrors([]);
    setExistingPending([]);
    try {
      const existing = type === 'conge'
        ? await LeaveRequestService.getUserExistingRequests(user.id, getChurchId())
        : await AbsenceRequestService.getUserExistingRequests(user.id, getChurchId());
      setExistingPending(existing);
    } catch {
      // silent — not critical
    }
  };

  const selectFromList = (user: LeaveUser) => {
    setSelectedUser(user);
    setSearchTerm(user.fullName);
    setDropdownOpen(false);
    loadExistingFor(user, requestType);
  };

  const confirmManualName = () => {
    const name = manualName.trim();
    if (!name) return;
    const user: LeaveUser = { id: `${MANUAL_PREFIX}${slugify(name)}`, fullName: name, roles: [] };
    setSelectedUser(user);
    loadExistingFor(user, requestType);
  };

  const clearSelection = () => {
    setSelectedUser(null);
    setSearchTerm('');
    setManualMode(false);
    setManualName('');
    setExistingPending([]);
  };

  const changeRequestType = (type: RequestType) => {
    setRequestType(type);
    setPeriods([newPeriod()]);
    setErrors([]);
    if (selectedUser) loadExistingFor(selectedUser, type);
  };

  const updatePeriod = (id: string, field: 'startDate' | 'endDate', value: string) => {
    const next = periods.map(p => p.id === id ? { ...p, [field]: value } : p);
    setPeriods(next);
    setErrors(validatePeriods(requestType, next));
  };

  const updateReason = (id: string, reason: AbsenceReason) => {
    const next = periods.map(p => p.id === id ? { ...p, reason } : p);
    setPeriods(next);
    setErrors(validatePeriods(requestType, next));
  };

  const addPeriod = () => {
    const next = [...periods, newPeriod()];
    setPeriods(next);
    setErrors(validatePeriods(requestType, next));
  };

  const removePeriod = (id: string) => {
    const next = periods.filter(p => p.id !== id);
    if (next.length === 0) next.push(newPeriod());
    setPeriods(next);
    setErrors(validatePeriods(requestType, next));
  };

  const handleSubmit = async () => {
    const valid = periods.filter(p => p.startDate && p.endDate && (requestType === 'conge' || p.reason));
    const errs = validatePeriods(requestType, periods);
    if (errs.length > 0) { setErrors(errs); return; }
    if (!selectedUser || valid.length === 0) return;

    setPageState('submitting');
    try {
      const userRole = selectedUser.id.startsWith(MANUAL_PREFIX) ? 'Non listé' : getRoleLabel(selectedUser.roles);
      if (requestType === 'conge') {
        await LeaveRequestService.submitRequests(
          selectedUser.id,
          selectedUser.fullName,
          userRole,
          getChurchId(),
          valid.map(p => ({ start_date: p.startDate, end_date: p.endDate }))
        );
      } else {
        await AbsenceRequestService.submitRequests(
          selectedUser.id,
          selectedUser.fullName,
          userRole,
          getChurchId(),
          valid.map(p => ({ start_date: p.startDate, end_date: p.endDate, reason: p.reason as AbsenceReason }))
        );
      }
      setSubmittedCount(valid.length);
      draft.clear();
      setPageState('done');
    } catch (e: any) {
      toast.error(e.message || 'Erreur lors de la soumission. Réessaie.');
      setPageState('ready');
    }
  };

  const completePeriods = periods.filter(p => p.startDate && p.endDate && (requestType === 'conge' || p.reason));
  const canSubmit = selectedUser && completePeriods.length > 0 && errors.length === 0;

  // ── États non-ready ─────────────────────────────────────────────────────

  if (pageState === 'loading') {
    return (
      <div className="min-h-screen bg-laine flex items-center justify-center">
        <div className="text-center space-y-3">
          <Loader2 className="w-8 h-8 text-[#0E4D3F] animate-spin mx-auto" />
          <p className="text-sm text-gray-400">Chargement...</p>
        </div>
      </div>
    );
  }

  if (pageState === 'error') {
    return (
      <div className="min-h-screen bg-laine flex items-center justify-center p-6">
        <div className="text-center space-y-3 max-w-sm">
          <AlertCircle className="w-12 h-12 text-red-400 mx-auto" />
          <h1 className="text-lg font-semibold text-gray-800">Impossible de charger le formulaire</h1>
          <p className="text-sm text-gray-500">Vérifie ta connexion et réessaie.</p>
          <button
            onClick={() => window.location.reload()}
            className="mt-2 text-sm text-[#0E4D3F] underline"
          >
            Recharger
          </button>
        </div>
      </div>
    );
  }

  if (pageState === 'done') {
    return (
      <div className="min-h-screen bg-laine flex items-center justify-center p-6">
        <div className="text-center space-y-4 max-w-sm">
          <CheckCircle2 className="w-14 h-14 text-[#0E4D3F] mx-auto" />
          <h1 className="text-xl font-bold text-gray-800">Demande envoyée !</h1>
          <p className="text-sm text-gray-600">
            <span className="font-semibold text-[#0E4D3F]">{submittedCount}</span>{' '}
            période{submittedCount > 1 ? 's' : ''} soumise{submittedCount > 1 ? 's' : ''} pour{' '}
            <span className="font-medium">{selectedUser?.fullName}</span>.
          </p>
          <p className="text-xs text-gray-400">Le pasteur examinera ta demande prochainement.</p>
          {loggedIn && (
            <a href="/" className="inline-block text-sm font-medium text-[#0E4D3F] hover:underline">← Retour à l'appli</a>
          )}
        </div>
      </div>
    );
  }

  // ── Formulaire ──────────────────────────────────────────────────────────

  return (
    <>
      <div className="min-h-screen bg-laine flex flex-col">

        {/* Header */}
        <div className="bg-[#0E4D3F] text-white px-4 pt-10 pb-6">
          <div className="max-w-lg mx-auto">
            {loggedIn && (
              <a href="/" className="inline-block mb-3 text-sm text-white/80 hover:text-white">← Retour à l'appli</a>
            )}
            <p className="text-xs text-white/60 mb-1 uppercase tracking-wide">
              Vases d'Honneur — Assemblée Grâce Confondante (AGC)
            </p>
            <h1 className="text-xl font-bold flex items-center gap-2">
              {requestType === 'conge' ? <CalendarDays className="w-5 h-5" /> : <CalendarClock className="w-5 h-5" />}
              {requestType === 'conge' ? 'Demande de congé' : "Demande d'absence"}
            </h1>
            <p className="text-sm text-white/80 mt-1.5 leading-snug">
              {requestType === 'conge'
                ? "Max 14 jours d'affilée · Au moins 1 semaine entre deux périodes."
                : 'Voyage, repos, maladie, professionnel... une absence ponctuelle.'}
            </p>
          </div>
        </div>

        {/* Contenu */}
        <div className="flex-1 max-w-lg mx-auto w-full px-4 py-6 space-y-6 pb-32">

          {/* Étape 1 — Type de demande */}
          <div className="bg-white rounded-2xl shadow-sm p-4 space-y-3">
            <h2 className="text-sm font-semibold text-gray-700">1. Quel type de demande ?</h2>
            <div className="grid grid-cols-2 gap-3">
              <button
                onClick={() => changeRequestType('conge')}
                className={`flex flex-col items-center gap-1.5 p-3 rounded-xl border-2 transition-colors ${
                  requestType === 'conge'
                    ? 'border-[#0E4D3F] bg-[#0E4D3F]/5 text-[#0E4D3F]'
                    : 'border-gray-200 bg-white text-gray-600 hover:border-gray-300'
                }`}
              >
                <CalendarDays className="w-5 h-5" />
                <span className="text-xs font-medium">Congé</span>
                <span className="text-[11px] text-gray-400 leading-snug text-center">
                  Prévu à l'avance, jusqu'à 14 jours
                </span>
              </button>
              <button
                onClick={() => changeRequestType('absence')}
                className={`flex flex-col items-center gap-1.5 p-3 rounded-xl border-2 transition-colors ${
                  requestType === 'absence'
                    ? 'border-[#0E4D3F] bg-[#0E4D3F]/5 text-[#0E4D3F]'
                    : 'border-gray-200 bg-white text-gray-600 hover:border-gray-300'
                }`}
              >
                <CalendarClock className="w-5 h-5" />
                <span className="text-xs font-medium">Absence</span>
                <span className="text-[11px] text-gray-400 leading-snug text-center">
                  Imprévu ponctuel : voyage, maladie...
                </span>
              </button>
            </div>
          </div>

          {/* Étape 2 — Identification */}
          <div className="bg-white rounded-2xl shadow-sm p-4 space-y-3">
            <h2 className="text-sm font-semibold text-gray-700">2. Qui êtes-vous ?</h2>

            {selectedUser ? (
              <div className="flex items-center justify-between gap-3 p-3 bg-gray-50 rounded-xl">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-gray-800 truncate">{selectedUser.fullName}</p>
                  <p className="text-xs text-gray-400">
                    {selectedUser.id.startsWith(MANUAL_PREFIX)
                      ? 'Saisi manuellement'
                      : (selectedUser.roles.length > 0 ? getRoleLabel(selectedUser.roles) : 'Utilisateur')}
                  </p>
                </div>
                <button
                  onClick={clearSelection}
                  className="flex-shrink-0 text-xs font-medium text-[#0E4D3F] hover:underline"
                >
                  Changer
                </button>
              </div>
            ) : manualMode ? (
              <div className="space-y-2">
                <input
                  type="text"
                  value={manualName}
                  onChange={e => setManualName(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && confirmManualName()}
                  placeholder="Ton nom et prénoms"
                  autoFocus
                  className="w-full h-12 px-3 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#0E4D3F]/30 focus:border-[#0E4D3F]"
                />
                <div className="flex items-center gap-3">
                  <button
                    onClick={confirmManualName}
                    disabled={!manualName.trim()}
                    className="flex-1 h-10 bg-[#0E4D3F] text-white text-sm font-medium rounded-xl disabled:opacity-40"
                  >
                    Valider mon nom
                  </button>
                  <button
                    onClick={() => { setManualMode(false); setManualName(''); }}
                    className="text-xs text-gray-400 hover:text-gray-600"
                  >
                    ← Chercher dans la liste
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <div ref={comboBoxRef} className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-300 pointer-events-none" />
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={e => { setSearchTerm(e.target.value); setDropdownOpen(true); }}
                    onFocus={() => setDropdownOpen(true)}
                    placeholder="Rechercher mon nom..."
                    className="w-full h-12 pl-9 pr-3 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#0E4D3F]/30 focus:border-[#0E4D3F]"
                  />
                  {dropdownOpen && (
                    <div className="absolute z-10 mt-1 w-full max-h-64 overflow-y-auto bg-white border border-gray-100 rounded-xl shadow-lg">
                      {filteredUsers.length === 0 ? (
                        <p className="px-3 py-3 text-xs text-gray-400">Aucun résultat</p>
                      ) : (
                        filteredUsers.map(u => (
                          <button
                            key={u.id}
                            onClick={() => selectFromList(u)}
                            className="w-full text-left px-3 py-2.5 hover:bg-gray-50 text-sm border-b border-gray-50 last:border-0"
                          >
                            <span className="text-gray-800">{u.fullName}</span>
                            {u.roles.length > 0 && (
                              <span className="text-gray-400 text-xs ml-1.5">({getRoleLabel(u.roles)})</span>
                            )}
                          </button>
                        ))
                      )}
                    </div>
                  )}
                </div>
                <button
                  onClick={() => { setManualMode(true); setDropdownOpen(false); setManualName(searchTerm); }}
                  className="flex items-center gap-1.5 text-xs text-gray-400 hover:text-[#0E4D3F]"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  Je ne trouve pas mon nom — le saisir moi-même
                </button>
              </div>
            )}

            {existingPending.length > 0 && (
              <div className="p-3 bg-amber-50 border border-amber-100 rounded-xl text-xs text-amber-700 leading-relaxed">
                Tu as déjà {existingPending.length} demande{existingPending.length > 1 ? 's' : ''} en cours :{' '}
                {existingPending.map(p => `${formatFr(p.start_date)} → ${formatFr(p.end_date)}`).join(', ')}.{' '}
                <span className="font-medium">Ta nouvelle soumission les remplacera.</span>
              </div>
            )}
          </div>

          {/* Étape 3 — Périodes (visible si user sélectionné) */}
          {selectedUser && (
            <div className="bg-white rounded-2xl shadow-sm p-4 space-y-4">
              <h2 className="text-sm font-semibold text-gray-700">
                3. {requestType === 'conge' ? 'Tes périodes de congé' : 'Tes absences'}
              </h2>

              {periods.map((p, idx) => {
                const dur = p.startDate && p.endDate ? daysBetween(p.startDate, p.endDate) : null;
                const durOk = dur !== null && dur >= 1 && (requestType === 'absence' || dur <= 14);
                return (
                  <div key={p.id} className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-gray-500">
                        {requestType === 'conge' ? 'Période' : 'Absence'} {idx + 1}
                        {durOk && (
                          <span className="ml-2 text-[#0E4D3F]">{dur} jour{dur! > 1 ? 's' : ''}</span>
                        )}
                        {requestType === 'conge' && dur !== null && dur > 14 && (
                          <span className="ml-2 text-red-500">{dur} jours — max 14</span>
                        )}
                      </span>
                      {periods.length > 1 && (
                        <button
                          onClick={() => removePeriod(p.id)}
                          className="text-gray-300 hover:text-red-400 transition-colors"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="text-xs text-gray-400 mb-1 block">Début</label>
                        <input
                          type="date"
                          min={todayStr()}
                          value={p.startDate}
                          onChange={e => updatePeriod(p.id, 'startDate', e.target.value)}
                          className="w-full h-11 px-3 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#0E4D3F]/30 focus:border-[#0E4D3F]"
                        />
                      </div>
                      <div>
                        <label className="text-xs text-gray-400 mb-1 block">Fin</label>
                        <input
                          type="date"
                          min={p.startDate || todayStr()}
                          value={p.endDate}
                          onChange={e => updatePeriod(p.id, 'endDate', e.target.value)}
                          className="w-full h-11 px-3 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#0E4D3F]/30 focus:border-[#0E4D3F]"
                        />
                      </div>
                    </div>
                    {requestType === 'absence' && (
                      <div>
                        <label className="text-xs text-gray-400 mb-1 block">Motif</label>
                        <div className="flex flex-wrap gap-1.5">
                          {ABSENCE_REASONS.map(reason => (
                            <button
                              key={reason}
                              type="button"
                              onClick={() => updateReason(p.id, reason)}
                              className={`px-3 py-1.5 rounded-full text-xs font-medium border-2 transition-colors ${
                                p.reason === reason
                                  ? 'border-[#0E4D3F] bg-[#0E4D3F]/5 text-[#0E4D3F]'
                                  : 'border-gray-200 bg-white text-gray-600 hover:border-gray-300'
                              }`}
                            >
                              {reason}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                    {idx < periods.length - 1 && (
                      <div className="border-t border-gray-50 pt-1" />
                    )}
                  </div>
                );
              })}

              {/* Erreurs de validation */}
              {errors.length > 0 && (
                <div className="space-y-1">
                  {errors.map((err, i) => (
                    <p key={i} className="text-xs text-red-500 flex items-start gap-1.5">
                      <AlertCircle className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" />
                      {err}
                    </p>
                  ))}
                </div>
              )}

              {/* Ajouter une période */}
              <button
                onClick={addPeriod}
                className="w-full flex items-center justify-center gap-2 h-10 border-2 border-dashed border-gray-200 rounded-xl text-sm text-gray-400 hover:border-[#0E4D3F]/50 hover:text-[#0E4D3F] transition-colors"
              >
                <Plus className="w-4 h-4" />
                {requestType === 'conge' ? 'Ajouter une période' : 'Ajouter une absence'}
              </button>
            </div>
          )}
        </div>

        {/* Footer fixe */}
        {selectedUser && (
          <div className="fixed bottom-0 left-0 right-0 bg-white border-t border-gray-100 px-4 pt-3 pb-6">
            <div className="max-w-lg mx-auto space-y-1.5">
              {completePeriods.length > 0 && errors.length === 0 && (
                <p className="text-xs text-center text-gray-400">
                  {completePeriods.length} {requestType === 'conge' ? 'période' : 'absence'}{completePeriods.length > 1 ? 's' : ''} prête{completePeriods.length > 1 ? 's' : ''}
                </p>
              )}
              <button
                onClick={handleSubmit}
                disabled={!canSubmit || pageState === 'submitting'}
                className="w-full h-12 bg-[#0E4D3F] text-white font-semibold rounded-xl hover:bg-[#0E4D3F]/90 disabled:opacity-40 transition-colors text-sm flex items-center justify-center gap-2"
              >
                {pageState === 'submitting' && <Loader2 className="w-4 h-4 animate-spin" />}
                {pageState === 'submitting' ? 'Envoi en cours...' : 'Soumettre ma demande'}
              </button>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
