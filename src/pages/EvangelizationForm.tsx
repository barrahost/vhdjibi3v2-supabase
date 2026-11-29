import { useEffect, useState, useRef } from 'react';
import toast from 'react-hot-toast';
import { Megaphone, Loader2, CheckCircle2, Plus, Check, ChevronLeft, ChevronRight, LogIn, UserCircle2 } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { getChurchId } from '../lib/churchId';
import { useChurch } from '../contexts/ChurchContext';
import { useAuth } from '../contexts/AuthContext';
import { GenderRadioGroup } from '../components/ui/GenderRadioGroup';
import { PhoneInput } from '../components/ui/PhoneInput';
import { useEvangelizedPhoneDuplicate, phoneDuplicateMessage } from '../hooks/useEvangelizedPhoneDuplicate';
import { useServiceFamilies } from '../hooks/useServiceFamilies';
import {
  GAVE_LIFE_OPTIONS, WILL_JOIN_VH_OPTIONS, plannedServiceChoices,
  type GaveLifeToJesus, type WillJoinVH, type PlannedService,
} from '../types/evangelized.types';

type PageState = 'ready' | 'submitting' | 'done';
type AccessMode = 'choice' | 'login' | 'guest' | 'authenticated';
const STEP_LABELS = ['Identité & contact', 'Décision', 'Compléments'];

const initial = {
  gender: '' as '' | 'male' | 'female',
  fullName: '',
  phone: '',
  location: '',
  evangelizationDate: new Date().toISOString().split('T')[0],
  attendedCommunity: '',
  gaveLifeToJesus: '' as '' | GaveLifeToJesus,
  willJoinVH: '' as '' | WillJoinVH,
  plannedService: '' as '' | PlannedService,
  prayerTopics: '',
  interviewerName: '',
  serviceFamilyId: '',
};

// Brouillon : la fiche en cours est gardée sur le téléphone (12 h). Après un rechargement (réseau, page blanche,
// appel reçu…), on reprend là où on en était au lieu de tout ressaisir.
const DRAFT_KEY = 'evangelisation:brouillon';
const DRAFT_TTL_MS = 12 * 60 * 60 * 1000;
type Draft = { data: typeof initial; step: 1 | 2 | 3; guest: boolean; savedAt: number };

function loadDraft(): Draft | null {
  try {
    const draft = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null') as Draft | null;
    if (!draft || Date.now() - draft.savedAt > DRAFT_TTL_MS) return null;
    return { ...draft, data: { ...initial, ...draft.data } };
  } catch {
    return null;
  }
}
function saveDraft(draft: Omit<Draft, 'savedAt'>) {
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ ...draft, savedAt: Date.now() }));
  } catch {
    /* stockage indisponible (navigation privée) : pas de brouillon */
  }
}
function clearDraft() {
  try {
    localStorage.removeItem(DRAFT_KEY);
  } catch {
    /* ignoré */
  }
}

function StepIndicator({ step }: { step: 1 | 2 | 3 }) {
  return (
    <div className="mt-3">
      <div className="flex items-center gap-1 mb-1.5">
        {STEP_LABELS.map((_, i) => {
          const n = i + 1;
          const done = n < step;
          const active = n === step;
          return (
            <div key={n} className="flex items-center flex-1 last:flex-none">
              <div className={`w-6 h-6 rounded-full flex items-center justify-center flex-shrink-0 text-xs font-bold transition-colors ${
                done || active ? 'bg-white text-[#0E4D3F]' : 'bg-white/20 text-white/70'
              }`}>
                {done ? <Check className="w-3 h-3" /> : n}
              </div>
              {i < 2 && (
                <div className={`flex-1 h-0.5 mx-1 transition-colors ${done ? 'bg-white' : 'bg-white/20'}`} />
              )}
            </div>
          );
        })}
      </div>
      <p className="text-[10px] font-semibold text-white/70 uppercase tracking-wider">
        Étape {step}/3 — {STEP_LABELS[step - 1]}
      </p>
    </div>
  );
}

export default function EvangelizationForm() {
  const { loading: churchLoading } = useChurch();
  const { families } = useServiceFamilies(true);
  const { user, login } = useAuth();
  const [draft] = useState(loadDraft);
  const [pageState, setPageState] = useState<PageState>('ready');
  const [data, setData] = useState(draft?.data ?? initial);
  // Numéro déjà enregistré : on prévient (sans bloquer) pour éviter les doublons
  const phoneDuplicates = useEvangelizedPhoneDuplicate(data.phone);
  const [step, setStep] = useState<1 | 2 | 3>(draft?.step ?? 1);
  const [stepError, setStepError] = useState<string | null>(null);
  const [navLocked, setNavLocked] = useState(false);
  const navLockTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Acces : deja connecte (session existante) -> direct ; sinon on demande de choisir
  // entre se connecter (B.O.S.S/evangeliste) et continuer en invite (sans compte).
  const [accessMode, setAccessMode] = useState<AccessMode>(user ? 'authenticated' : draft?.guest ? 'guest' : 'choice');
  const restored = useRef(!!draft && JSON.stringify(draft.data) !== JSON.stringify(initial));

  useEffect(() => {
    if (restored.current) toast.success('Ta fiche en cours a été retrouvée : tu peux continuer.', { duration: 5000 });
  }, []);

  // Sauvegarde à chaque saisie, tant que la fiche n'est pas envoyée
  useEffect(() => {
    if (pageState === 'done' || (accessMode !== 'guest' && accessMode !== 'authenticated')) return;
    if (JSON.stringify(data) === JSON.stringify(initial) && step === 1) return;
    saveDraft({ data, step, guest: accessMode === 'guest' });
  }, [data, step, accessMode, pageState]);
  const [loginPhone, setLoginPhone] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loggingIn, setLoggingIn] = useState(false);

  const handleLogin = async () => {
    if (!loginPhone.trim() || !loginPassword.trim()) {
      setLoginError('Numéro et mot de passe requis.');
      return;
    }
    setLoggingIn(true);
    setLoginError(null);
    try {
      await login(loginPhone.trim(), loginPassword);
      setAccessMode('authenticated');
    } catch (err: any) {
      setLoginError(err?.message === 'User not found' ? 'Compte introuvable.' : 'Numéro ou mot de passe incorrect.');
    } finally {
      setLoggingIn(false);
    }
  };

  const canAssignFamily = data.willJoinVH === 'yes' && data.plannedService !== '' && data.plannedService !== 'undecided';

  const lockNav = () => {
    setNavLocked(true);
    if (navLockTimer.current) clearTimeout(navLockTimer.current);
    navLockTimer.current = setTimeout(() => setNavLocked(false), 500);
  };

  const goNext = () => {
    if (step === 1) {
      if (!data.gender) { setStepError('Le genre est obligatoire.'); return; }
      if (!data.fullName.trim()) { setStepError('Le nom est obligatoire.'); return; }
      if (!data.location.trim()) { setStepError('Le lieu de résidence est obligatoire.'); return; }
    }
    setStepError(null);
    lockNav();
    setStep(prev => (prev < 3 ? (prev + 1) as 1 | 2 | 3 : prev));
  };

  const goBack = () => {
    setStepError(null);
    setStep(prev => (prev > 1 ? (prev - 1) as 1 | 2 | 3 : prev));
  };

  const handleSubmit = async () => {
    if (pageState === 'submitting' || navLocked) return;
    setPageState('submitting');
    try {
      const { error } = await supabase.rpc('submit_evangelized_soul', {
        p_church_id: getChurchId(),
        p_full_name: data.fullName.trim(),
        p_gender: data.gender,
        p_phone: data.phone.trim(),
        p_location: data.location.trim(),
        p_evangelization_date: data.evangelizationDate,
        p_attended_community: data.attendedCommunity.trim(),
        p_gave_life_to_jesus: data.gaveLifeToJesus,
        p_will_join_vh: data.willJoinVH,
        p_planned_service: data.plannedService,
        p_prayer_topics: data.prayerTopics.trim(),
        p_interviewer_name: accessMode === 'authenticated' && user ? user.fullName : data.interviewerName.trim(),
        p_service_family_id: canAssignFamily ? data.serviceFamilyId : '',
        p_evangelist_id: accessMode === 'authenticated' && user ? user.id : null,
      });
      if (error) throw new Error(error.message);
      clearDraft();
      setPageState('done');
    } catch (err: any) {
      toast.error(err?.message || "Erreur lors de l'envoi. Réessaie.");
      setPageState('ready');
    }
  };

  const handleReset = () => {
    clearDraft();
    setData(initial);
    setStep(1);
    setStepError(null);
    setNavLocked(false);
    setPageState('ready');
  };

  if (churchLoading) {
    return (
      <div className="min-h-screen bg-laine flex items-center justify-center">
        <Loader2 className="w-8 h-8 text-[#0E4D3F] animate-spin" />
      </div>
    );
  }

  if (pageState === 'done') {
    return (
      <div className="min-h-screen bg-laine flex items-center justify-center p-6">
        <div className="text-center space-y-4 max-w-sm">
          <CheckCircle2 className="w-14 h-14 text-[#0E4D3F] mx-auto" />
          <h1 className="text-xl font-bold text-gray-800">Fiche enregistrée !</h1>
          <p className="text-sm text-gray-600">
            <span className="font-semibold text-[#0E4D3F]">{data.fullName}</span> a bien été enregistré(e).
          </p>
          <p className="text-xs text-gray-400">L'équipe d'évangélisation assurera le suivi.</p>
          <button
            onClick={handleReset}
            className="mt-2 inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#0E4D3F] hover:bg-[#0E4D3F]/90 rounded-xl"
          >
            <Plus className="w-4 h-4" /> Enregistrer une autre fiche
          </button>
        </div>
      </div>
    );
  }

  if (accessMode === 'choice' || accessMode === 'login') {
    return (
      <>
        <div className="min-h-screen bg-laine flex flex-col">
          <div className="bg-[#0E4D3F] text-white px-4 pt-10 pb-8">
            <div className="max-w-lg mx-auto">
              <p className="text-xs text-white/60 mb-1 uppercase tracking-wide">
                Vases d'Honneur — Assemblée Grâce Confondante (AGC)
              </p>
              <h1 className="text-xl font-bold flex items-center gap-2">
                <Megaphone className="w-5 h-5" />
                Fiche d'évangélisation
              </h1>
              <p className="text-sm text-white/80 mt-1.5 leading-snug">
                À remplir juste après l'entretien avec l'âme rencontrée.
              </p>
              <div className="mx-auto mt-5 w-full max-w-[260px] rounded-[28px] bg-[#FAF7F1] p-2 shadow-lg shadow-black/10">
                <img
                  src="/illustrations/fiche-evangelisation.webp"
                  alt="Une évangéliste note le contact d'une commerçante sur son téléphone"
                  width={900}
                  height={678}
                  className="w-full rounded-[22px]"
                />
              </div>
            </div>
          </div>
          <div className="flex-1 max-w-lg mx-auto w-full px-4 py-6">
            {accessMode === 'choice' && (
              <div className="bg-white rounded-2xl shadow-sm p-5 space-y-4">
                <p className="text-sm text-gray-700">
                  As-tu un compte sur l'application Bergerie (stagiaire, évangéliste, berger, B.O.S.S…) ?
                </p>
                <p className="text-sm text-gray-500">
                  Connecte-toi : l'âme sera rattachée à ton compte et tu la retrouveras dans « Mes âmes évangélisées » pour la suivre.
                </p>
                <button
                  onClick={() => setAccessMode('login')}
                  className="w-full flex items-center justify-center gap-2 h-12 bg-[#0E4D3F] text-white font-semibold rounded-xl hover:bg-[#0E4D3F]/90 transition-colors text-sm"
                >
                  <LogIn className="w-4 h-4" /> Se connecter
                </button>
                <button
                  onClick={() => setAccessMode('guest')}
                  className="w-full flex items-center justify-center gap-2 h-12 border border-gray-200 text-gray-600 font-medium rounded-xl hover:bg-gray-50 transition-colors text-sm"
                >
                  Continuer en invité (sans compte)
                </button>
                <p className="text-xs text-gray-500 text-center">
                  En invité, la fiche est bien enregistrée, mais l'âme n'apparaît dans la liste de personne : un responsable devra l'attribuer.
                </p>
              </div>
            )}
            {accessMode === 'login' && (
              <div className="bg-white rounded-2xl shadow-sm p-5 space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Numéro de téléphone</label>
                  <PhoneInput
                    value={loginPhone}
                    onChange={setLoginPhone}
                    placeholder="0757000203"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Mot de passe</label>
                  <input
                    type="password"
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') handleLogin(); }}
                    className="w-full h-12 px-3 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#0E4D3F]/30 focus:border-[#0E4D3F]"
                  />
                </div>
                {loginError && <p className="text-xs text-red-500">{loginError}</p>}
                <button
                  onClick={handleLogin}
                  disabled={loggingIn}
                  className="w-full flex items-center justify-center gap-2 h-12 bg-[#0E4D3F] text-white font-semibold rounded-xl hover:bg-[#0E4D3F]/90 disabled:opacity-50 transition-colors text-sm"
                >
                  {loggingIn && <Loader2 className="w-4 h-4 animate-spin" />}
                  {loggingIn ? 'Connexion...' : 'Se connecter'}
                </button>
                <button
                  onClick={() => { setAccessMode('choice'); setLoginError(null); }}
                  className="w-full text-center text-xs font-medium text-gray-500 hover:text-gray-700"
                >
                  Retour
                </button>
              </div>
            )}
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      <div className="min-h-screen bg-laine flex flex-col">
        <div className="bg-[#0E4D3F] text-white px-4 pt-10 pb-5">
          <div className="max-w-lg mx-auto">
            <p className="text-xs text-white/60 mb-1 uppercase tracking-wide">
              Vases d'Honneur — Assemblée Grâce Confondante (AGC)
            </p>
            <h1 className="text-xl font-bold flex items-center gap-2">
              <Megaphone className="w-5 h-5" />
              Fiche d'évangélisation
            </h1>
            <p className="text-sm text-white/80 mt-1.5 leading-snug">
              À remplir juste après l'entretien avec l'âme rencontrée.
            </p>
            {accessMode === 'authenticated' && user && (
              <p className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold bg-white/15 px-2.5 py-1 rounded-full">
                <UserCircle2 className="w-3.5 h-3.5" /> Connecté en tant que {user.fullName}
              </p>
            )}
            <StepIndicator step={step} />
          </div>
        </div>

        <div className="flex-1 max-w-lg mx-auto w-full px-4 py-6 space-y-5 pb-32">

          {/* Étape 1 — Identité & contact */}
          {step === 1 && (
            <div className="bg-white rounded-2xl shadow-sm p-4 space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Date d'évangélisation</label>
                <input
                  type="date"
                  value={data.evangelizationDate}
                  onChange={e => setData(d => ({ ...d, evangelizationDate: e.target.value }))}
                  className="w-full h-12 px-3 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#0E4D3F]/30 focus:border-[#0E4D3F]"
                />
              </div>

              <GenderRadioGroup
                value={data.gender as 'male' | 'female' | ''}
                onChange={g => setData(d => ({ ...d, gender: g }))}
              />

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Nom et Prénoms <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={data.fullName}
                  onChange={e => setData(d => ({ ...d, fullName: e.target.value }))}
                  className="w-full h-12 px-3 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#0E4D3F]/30 focus:border-[#0E4D3F]"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Numéro de téléphone</label>
                <PhoneInput
                  value={data.phone}
                  onChange={(phone) => setData(d => ({ ...d, phone }))}
                  placeholder="0757000203"
                />
                {phoneDuplicates.length > 0 && (
                  <p role="alert" data-testid="phone-duplicate" className="mt-2 rounded-xl bg-[#FBF1DC] px-3 py-2 text-sm text-[#8A5A0B]">
                    {phoneDuplicateMessage(phoneDuplicates)}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Lieu de résidence <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={data.location}
                  onChange={e => setData(d => ({ ...d, location: e.target.value }))}
                  className="w-full h-12 px-3 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#0E4D3F]/30 focus:border-[#0E4D3F]"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Communauté fréquentée</label>
                <input
                  type="text"
                  value={data.attendedCommunity}
                  onChange={e => setData(d => ({ ...d, attendedCommunity: e.target.value }))}
                  placeholder="Église ou communauté actuelle (optionnel)"
                  className="w-full h-12 px-3 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#0E4D3F]/30 focus:border-[#0E4D3F]"
                />
              </div>
            </div>
          )}

          {/* Étape 2 — Décision */}
          {step === 2 && (
            <div className="bg-white rounded-2xl shadow-sm p-4 space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">L'âme a donné sa vie à Jésus</label>
                <div className="flex flex-wrap gap-1.5">
                  {GAVE_LIFE_OPTIONS.map(opt => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setData(d => ({ ...d, gaveLifeToJesus: opt.value }))}
                      className={`px-3 py-1.5 rounded-full text-xs font-medium border-2 transition-colors ${
                        data.gaveLifeToJesus === opt.value
                          ? 'border-[#0E4D3F] bg-[#0E4D3F]/5 text-[#0E4D3F]'
                          : 'border-gray-200 bg-white text-gray-600 hover:border-gray-300'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">L'âme rejoindra l'église AGC</label>
                <div className="flex flex-wrap gap-1.5">
                  {WILL_JOIN_VH_OPTIONS.map(opt => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setData(d => ({ ...d, willJoinVH: opt.value }))}
                      className={`px-3 py-1.5 rounded-full text-xs font-medium border-2 transition-colors ${
                        data.willJoinVH === opt.value
                          ? 'border-[#0E4D3F] bg-[#0E4D3F]/5 text-[#0E4D3F]'
                          : 'border-gray-200 bg-white text-gray-600 hover:border-gray-300'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">À quel culte pensez-vous venir ?</label>
                <select
                  value={data.plannedService}
                  onChange={e => setData(d => ({ ...d, plannedService: e.target.value as PlannedService | '' }))}
                  className="w-full h-12 px-3 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#0E4D3F]/30 focus:border-[#0E4D3F] bg-white"
                >
                  <option value="">-- Sélectionner --</option>
                  {plannedServiceChoices(data.plannedService).map(o => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </select>
              </div>

              {canAssignFamily && (
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Famille orientée</label>
                  <select
                    value={data.serviceFamilyId}
                    onChange={e => setData(d => ({ ...d, serviceFamilyId: e.target.value }))}
                    className="w-full h-12 px-3 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#0E4D3F]/30 focus:border-[#0E4D3F] bg-white"
                  >
                    <option value="">-- Sélectionner --</option>
                    {families.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
                  </select>
                </div>
              )}
            </div>
          )}

          {/* Étape 3 — Compléments */}
          {step === 3 && (
            <div className="bg-white rounded-2xl shadow-sm p-4 space-y-4">
              {phoneDuplicates.length > 0 && (
                <p role="alert" className="rounded-xl bg-[#FBF1DC] px-3 py-2 text-sm text-[#8A5A0B]">
                  Rappel avant d'enregistrer : {phoneDuplicateMessage(phoneDuplicates)}
                </p>
              )}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Commentaires / Sujets de prière</label>
                <textarea
                  rows={3}
                  value={data.prayerTopics}
                  onChange={e => setData(d => ({ ...d, prayerTopics: e.target.value }))}
                  placeholder="Notes, sujets de prière partagés par l'âme... (optionnel)"
                  className="w-full px-3 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#0E4D3F]/30 focus:border-[#0E4D3F] resize-none"
                />
              </div>

              {accessMode === 'authenticated' && user ? (
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Personne ayant conduit l'entretien</label>
                  <div className="w-full h-12 px-3 flex items-center border border-gray-100 bg-gray-50 rounded-xl text-sm text-gray-500">
                    {user.fullName} <span className="ml-1.5 text-xs text-gray-400">(connecté)</span>
                  </div>
                </div>
              ) : (
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Personne ayant conduit l'entretien</label>
                  <input
                    type="text"
                    value={data.interviewerName}
                    onChange={e => setData(d => ({ ...d, interviewerName: e.target.value }))}
                    placeholder="Ton nom (optionnel)"
                    className="w-full h-12 px-3 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#0E4D3F]/30 focus:border-[#0E4D3F]"
                  />
                </div>
              )}
            </div>
          )}

          {stepError && (
            <p className="text-xs text-red-500 flex items-start gap-1.5 px-1">{stepError}</p>
          )}
        </div>

        <div className="fixed bottom-0 left-0 right-0 bg-white border-t border-gray-100 px-4 pt-3 pb-6">
          <div className="max-w-lg mx-auto flex gap-3">
            <button
              onClick={step > 1 ? goBack : undefined}
              disabled={step === 1}
              className="flex items-center gap-1.5 h-12 px-4 text-sm font-medium text-gray-600 bg-white border border-gray-200 rounded-xl hover:bg-gray-50 transition-colors disabled:opacity-0 disabled:pointer-events-none"
            >
              <ChevronLeft className="w-4 h-4" />
              Retour
            </button>
            {step < 3 ? (
              <button
                onClick={goNext}
                className="flex-1 h-12 bg-[#0E4D3F] text-white font-semibold rounded-xl hover:bg-[#0E4D3F]/90 transition-colors text-sm flex items-center justify-center gap-2"
              >
                Suivant
                <ChevronRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                onClick={handleSubmit}
                disabled={pageState === 'submitting' || navLocked}
                className="flex-1 h-12 bg-[#0E4D3F] text-white font-semibold rounded-xl hover:bg-[#0E4D3F]/90 disabled:opacity-40 transition-colors text-sm flex items-center justify-center gap-2"
              >
                {pageState === 'submitting' && <Loader2 className="w-4 h-4 animate-spin" />}
                {pageState === 'submitting' ? 'Envoi en cours...' : 'Enregistrer'}
              </button>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
