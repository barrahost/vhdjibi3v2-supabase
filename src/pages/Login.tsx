import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useChurch } from '../contexts/ChurchContext';
import { useAuth } from '../contexts/AuthContext';
import { Logo } from '../components/ui/Logo';
import { Eye, EyeOff, FileText, Loader2, AlertCircle, Building2, ShieldCheck, Phone, Lock, Check, ArrowRight } from 'lucide-react';
import toast from 'react-hot-toast';
import { ChangelogModal } from '../components/ui/ChangelogModal';
import { PWAInstallBanner } from '../components/ui/PWAInstallBanner';

const SUPPORT_PHONE = '+225 07 57 00 02 03';
const SUPPORT_PHONE_HREF = 'tel:+2250757000203';

const VERSES = [
  { text: "L'Éternel est mon berger, je ne manquerai de rien.", ref: "Psaume 23:1" },
  { text: "Je suis le bon berger ; le bon berger donne sa vie pour ses brebis.", ref: "Jean 10:11" },
  { text: "Allez, faites de toutes les nations des disciples.", ref: "Matthieu 28:19" },
  { text: "Que votre lumière brille devant les hommes.", ref: "Matthieu 5:16" },
  { text: "C'est par la grâce que vous êtes sauvés, par le moyen de la foi.", ref: "Éphésiens 2:8" },
];

/** Détecte si on est sur le domaine super admin */
function isSuperAdminDomain(): boolean {
  const hostname = window.location.hostname;
  const parts = hostname.split('.');
  return parts.length >= 3 && parts[0] === 'bergerie-adm';
}

export default function Login() {
  const [password, setPassword] = useState('');
  const [selectedPhone, setSelectedPhone] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [isChangelogOpen, setIsChangelogOpen] = useState(false);
  const [showForgot, setShowForgot] = useState(false);
  const [verseIndex] = useState(() => Math.floor(Math.random() * VERSES.length));

  const navigate = useNavigate();
  const { user, login } = useAuth();
  const superAdmin = isSuperAdminDomain();
  const { church } = useChurch();

  useEffect(() => {
    if (user) {
      // Sur le domaine super admin → rediriger vers gestion des églises
      navigate(superAdmin ? '/churches' : '/');
    }
  }, [user, navigate, superAdmin]);

  const handlePhoneChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setSelectedPhone(e.target.value);
    setError('');
  };

  const handlePasswordChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setPassword(e.target.value);
    setError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading) return;
    setError('');
    setIsLoading(true);
    try {
      const loggedUser = await login(selectedPhone, password);
      // Sur le domaine super admin, vérifier que c'est bien un super_admin
      if (superAdmin && loggedUser?.role !== 'super_admin') {
        setError('Accès réservé au super administrateur.');
        setIsLoading(false);
        return;
      }
      toast.success('Connexion réussie');
      // Toujours le Tableau de bord : avec plusieurs casquettes, il s'ouvre déjà sur l'onglet
      // du profil principal (voir Dashboard.tsx) -- pas besoin de sauter cet écran.
      navigate(superAdmin ? '/churches' : '/');
    } catch (err: any) {
      const message = String(err?.message || '');
      setError(
        message.startsWith('Trop de tentatives')
          ? 'Trop de tentatives de connexion pour ce numéro. Réessayez dans 15 minutes.'
          : message === 'Login unavailable'
            ? 'La connexion est momentanément indisponible. Réessayez dans un instant.'
            : 'Identifiant ou mot de passe incorrect. Vérifiez vos informations et réessayez.'
      );
    } finally {
      setIsLoading(false);
    }
  };

  const verse = VERSES[verseIndex];

  // ============================================================
  // SUPER ADMIN LOGIN PAGE
  // ============================================================
  if (superAdmin) {
    return (
      <div className="min-h-screen bg-gray-950 flex flex-col justify-center py-8 px-4">
        <div className="sm:mx-auto sm:w-full sm:max-w-md">
          {/* Header super admin */}
          <div className="flex flex-col items-center mb-8">
            <div className="bg-[#0E4D3F]/20 border border-[#0E4D3F]/40 rounded-2xl p-4 mb-4">
              <ShieldCheck className="w-12 h-12 text-[#0E4D3F]" />
            </div>
            <h1 className="text-2xl font-bold text-white tracking-wide">
              Administration Centrale
            </h1>
            <p className="text-gray-400 text-sm mt-1">
              Gestion multi-églises — Accès restreint
            </p>
            <div className="flex items-center gap-2 mt-3 bg-[#0E4D3F]/10 border border-[#0E4D3F]/30 rounded-full px-4 py-1.5">
              <Building2 className="w-3.5 h-3.5 text-[#0E4D3F]" />
              <span className="text-xs text-[#0E4D3F] font-medium">bergerie-adm.evdh.org</span>
            </div>
          </div>

          {/* Form */}
          <div className="bg-gray-900 border border-gray-800 rounded-2xl p-8 shadow-2xl">
            <form onSubmit={handleSubmit} className="space-y-5">
              <div>
                <label className="block text-sm font-medium text-gray-300 mb-2">
                  Numéro de téléphone
                </label>
                <input
                  type="tel"
                  value={selectedPhone}
                  onChange={e => { setSelectedPhone(e.target.value); setError(''); }}
                  placeholder="+33 6 00 00 00 00"
                  autoComplete="tel"
                  required
                  className={`appearance-none block w-full px-4 py-3 bg-gray-800 border rounded-lg text-white placeholder-gray-600 focus:outline-none focus:ring-2 focus:ring-[#0E4D3F] focus:border-[#0E4D3F] text-base transition-colors ${
                    error ? 'border-red-500 bg-red-900/20' : 'border-gray-700'
                  }`}
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-300 mb-2">
                  Mot de passe
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={handlePasswordChange}
                    autoComplete="current-password"
                    required
                    placeholder="••••••••"
                    className={`appearance-none block w-full px-4 py-3 bg-gray-800 border rounded-lg text-white placeholder-gray-600 focus:outline-none focus:ring-2 focus:ring-[#0E4D3F] focus:border-[#0E4D3F] text-base transition-colors ${
                      error ? 'border-red-500 bg-red-900/20' : 'border-gray-700'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute inset-y-0 right-0 pr-4 flex items-center text-gray-500 hover:text-gray-300"
                    tabIndex={-1}
                  >
                    {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                  </button>
                </div>
              </div>

              {error && (
                <div className="flex items-start gap-2 p-3 bg-red-900/30 border border-red-700/50 rounded-lg text-sm text-red-400">
                  <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={!selectedPhone || !password || isLoading}
                className={`w-full flex items-center justify-center gap-2 py-3 px-6 rounded-lg text-base font-medium transition-all duration-200 ${
                  !selectedPhone || !password || isLoading
                    ? 'bg-gray-700 text-gray-500 cursor-not-allowed'
                    : 'bg-[#0E4D3F] hover:bg-[#0E4D3F]/80 text-white shadow-lg shadow-[#0E4D3F]/20'
                }`}
              >
                {isLoading && <Loader2 className="w-4 h-4 animate-spin" />}
                {isLoading ? 'Connexion...' : 'Accéder au panneau admin'}
              </button>
            </form>
          </div>

          <p className="mt-4 text-center text-xs text-gray-600">
            Accès réservé aux super administrateurs autorisés
          </p>
        </div>
      </div>
    );
  }

  // ============================================================
  // CHURCH LOGIN PAGE (normale) : panneau vert illustré à gauche, formulaire à droite
  // ============================================================
  const churchShort = church?.shortName || church?.name || 'AGC Bergerie';
  const canSubmit = !!selectedPhone && !!password && !isLoading;
  const inputBase =
    'appearance-none block w-full min-h-[52px] pl-12 pr-4 border rounded-xl bg-white placeholder-gray-400 text-base text-[#1C2321] focus:outline-none focus:ring-2 focus:ring-[#0E4D3F]/30 focus:border-[#0E4D3F] transition-colors';

  return (
    <div className="min-h-screen bg-white lg:h-screen lg:overflow-hidden lg:grid lg:grid-cols-[minmax(0,46fr)_minmax(0,54fr)]">
      {/* Panneau de gauche (ordinateur) / bandeau (téléphone) */}
      <aside className="relative overflow-hidden bg-gradient-to-br from-[#0E4D3F] via-[#0B4136] to-[#082E27] text-white px-6 py-6 sm:px-10 lg:px-14 lg:py-[4vh] lg:h-screen flex flex-col">
        <div className="pointer-events-none absolute -top-24 right-[-10%] w-[420px] h-[420px] rounded-full bg-[#1E6B5A]/25 blur-3xl" aria-hidden="true" />

        <div className="relative flex items-center gap-3">
          <span className="flex items-center justify-center w-12 h-12 rounded-2xl bg-white/95 p-1 shadow-sm">
            <Logo className="h-10 w-auto" />
          </span>
          <div className="min-w-0">
            <p className="text-lg font-semibold leading-tight">{churchShort}</p>
            <p className="text-[11px] tracking-[2px] uppercase text-[#E8C27A] truncate">
              {church?.name || 'Assemblée Grâce Confondante'}
            </p>
          </div>
        </div>

        {/* Sur ordinateur, tout tient dans la hauteur de l'écran : tailles et espaces suivent la hauteur de la fenêtre */}
        <div className="relative hidden lg:flex flex-1 min-h-0 flex-col justify-center py-[2.5vh]">
          <div className="w-full max-w-[min(340px,34vh)] rounded-[44%_56%_48%_52%/52%_44%_56%_48%] bg-[#FAF7F1] p-[1.6vh] shadow-xl shadow-black/10">
            <img
              src="/illustrations/accueil.webp"
              alt="Une responsable accueille des nouveaux venus"
              width={900}
              height={672}
              className="w-full rounded-[36%] mix-blend-multiply"
            />
          </div>
          <h1 className="mt-[3.5vh] font-display text-[clamp(26px,4.6vh,46px)] leading-[1.08] font-semibold max-w-[560px]">
            Prendre soin de chaque âme, ensemble.
          </h1>
          <p className="mt-[2vh] text-[clamp(14px,1.9vh,17px)] leading-relaxed text-white/75 max-w-[520px]">
            Suivi des âmes, cultes, rapports des départements et évangélisation. Connectez-vous pour reprendre là où vous en étiez.
          </p>
          <ul className="mt-[3vh] space-y-[1.4vh]">
            {[
              'Chaque âme suivie par son berger',
              'Brief, contrôle et débrief de chaque culte',
              'Amos, votre assistant, toujours à vos côtés',
            ].map((item) => (
              <li key={item} className="flex items-center gap-3 text-[clamp(14px,1.8vh,16px)] font-medium">
                <span className="flex items-center justify-center w-[clamp(24px,3.4vh,32px)] h-[clamp(24px,3.4vh,32px)] rounded-lg bg-white/10 text-[#7FD1AE] flex-shrink-0">
                  <Check className="w-4 h-4" aria-hidden="true" />
                </span>
                {item}
              </li>
            ))}
          </ul>
        </div>

        <blockquote className="relative mt-4 lg:mt-0 text-white/70">
          <p className="text-sm italic">« {verse.text} »</p>
          <cite className="text-xs not-italic text-[#E8C27A]">{verse.ref}</cite>
        </blockquote>
      </aside>

      {/* Formulaire */}
      <main className="flex flex-col min-h-[70vh] lg:min-h-0 lg:h-screen lg:overflow-y-auto px-5 sm:px-10 py-6 lg:py-[4vh]">
        <div className="flex justify-end text-sm text-[#5B6461]">
          <span>
            Besoin d'aide ?{' '}
            <a href={SUPPORT_PHONE_HREF} className="font-semibold text-[#0E4D3F] hover:underline">
              Appeler l'administrateur
            </a>
          </span>
        </div>

        <div className="flex-1 flex flex-col justify-center">
          <PWAInstallBanner placement="login" />
          <div className="w-full max-w-[460px] mx-auto py-[3vh]">
            <h2 className="font-display text-[34px] sm:text-[40px] font-semibold text-[#1C2321] leading-tight">Connexion</h2>
            <p className="mt-2 text-[#5B6461]">Connectez-vous à votre espace {churchShort} pour continuer.</p>

            <form onSubmit={handleSubmit} className="mt-8 space-y-5">
              <div>
                <label htmlFor="login-phone" className="block text-sm font-semibold text-[#1C2321] mb-2">
                  Numéro de téléphone
                </label>
                <div className="relative">
                  <Phone className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-[#5B6461]" aria-hidden="true" />
                  <input
                    id="login-phone"
                    type="tel"
                    inputMode="tel"
                    value={selectedPhone}
                    onChange={handlePhoneChange}
                    placeholder="07 57 00 02 03"
                    autoComplete="tel"
                    required
                    className={`${inputBase} ${error ? 'border-red-400 bg-red-50' : 'border-[#D8D1C4]'}`}
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <label htmlFor="login-password" className="block text-sm font-semibold text-[#1C2321]">
                    Mot de passe
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowForgot((v) => !v)}
                    aria-expanded={showForgot}
                    className="text-sm font-semibold text-[#0E4D3F] hover:underline"
                  >
                    Mot de passe oublié ?
                  </button>
                </div>
                <div className="relative">
                  <Lock className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-[#5B6461]" aria-hidden="true" />
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={handlePasswordChange}
                    autoComplete="current-password"
                    required
                    placeholder="Saisissez votre mot de passe"
                    className={`${inputBase} pr-12 ${error ? 'border-red-400 bg-red-50' : 'border-[#D8D1C4]'}`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute inset-y-0 right-0 w-12 flex items-center justify-center text-[#5B6461] hover:text-[#1C2321]"
                    aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                  >
                    {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                  </button>
                </div>
                {showForgot && (
                  <p className="mt-2 rounded-xl bg-[#E3EEE9] px-3 py-2 text-sm text-[#0E4D3F]">
                    L'administrateur vous donne un nouveau mot de passe : appelez-le au{' '}
                    <a href={SUPPORT_PHONE_HREF} className="font-semibold underline">{SUPPORT_PHONE}</a>.
                  </p>
                )}
              </div>

              {error && (
                <div className="flex items-start gap-2 p-3 bg-[#FDE8E6] border border-[#F4C7C3] rounded-xl text-sm text-[#B42318]" role="alert">
                  <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={!canSubmit}
                className={`w-full min-h-[56px] flex items-center justify-center gap-2 px-6 rounded-xl text-base font-semibold text-white transition-all duration-200 ${
                  canSubmit
                    ? 'bg-[#0E4D3F] hover:bg-[#0B4136] shadow-lg shadow-[#0E4D3F]/20 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-[#0E4D3F]'
                    : 'bg-[#0E4D3F]/40 cursor-not-allowed'
                }`}
              >
                {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                {isLoading ? 'Connexion en cours…' : 'Se connecter'}
                {!isLoading && <ArrowRight className="w-4 h-4" aria-hidden="true" />}
              </button>
            </form>
          </div>
        </div>

        <footer className="text-center text-xs text-[#5B6461] space-y-1">
          <p>
            © {new Date().getFullYear()} {church?.copyrightName || church?.name || "Vases d'Honneur Assemblée Grâce Confondante"}. Tous droits réservés.
          </p>
          <p className="flex items-center justify-center gap-4 flex-wrap">
            <button onClick={() => setIsChangelogOpen(true)} className="inline-flex items-center hover:text-[#0E4D3F]">
              <FileText className="w-3 h-3 mr-1" /> Version 1.7.79
            </button>
            <a href="/legal-notice" className="underline hover:text-[#0E4D3F]">Mentions légales</a>
            <a href="/privacy-policy" className="underline hover:text-[#0E4D3F]">Politique de confidentialité</a>
          </p>
        </footer>
      </main>

      <ChangelogModal isOpen={isChangelogOpen} onClose={() => setIsChangelogOpen(false)} />
    </div>
  );
}
