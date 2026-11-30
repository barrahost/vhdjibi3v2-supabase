import { useState } from 'react';
import { KeyRound, X } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import SelfPasswordResetModal from '../profile/SelfPasswordResetModal';

const readFlag = () => {
  try {
    return localStorage.getItem('suggest_password_change') === '1' && sessionStorage.getItem('password_change_later') !== '1';
  } catch {
    return false;
  }
};

/** Après une connexion avec le mot de passe par défaut : proposer d'en choisir un personnel. */
export function DefaultPasswordBanner() {
  const { user } = useAuth();
  const [visible, setVisible] = useState(readFlag);
  const [open, setOpen] = useState(false);

  if (!user || !visible) return null;

  const later = () => {
    try { sessionStorage.setItem('password_change_later', '1'); } catch { /* ignore */ }
    setVisible(false);
  };

  return (
    <>
      <div className="mx-4 sm:mx-6 lg:mx-8 mt-4 rounded-2xl border border-[#E8C27A] bg-[#FBF1DC] p-4 flex items-start gap-3" data-testid="default-password-banner">
        <KeyRound className="h-5 w-5 text-[#8A5A0B] flex-shrink-0 mt-0.5" />
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold text-[#1C2321]">Protégez votre compte</p>
          <p className="text-sm text-[#5B6461] mt-0.5">
            Vous utilisez le mot de passe par défaut, connu de beaucoup de monde. Choisissez un mot de passe personnel.
          </p>
          <div className="flex flex-wrap gap-2 mt-3">
            <button
              onClick={() => setOpen(true)}
              className="rounded-full bg-[#0E4D3F] px-4 py-1.5 text-sm font-medium text-white hover:bg-[#0E4D3F]/90"
            >
              Choisir mon mot de passe
            </button>
            <button onClick={later} className="rounded-full px-4 py-1.5 text-sm font-medium text-[#5B6461] hover:bg-black/5">
              Plus tard
            </button>
          </div>
        </div>
        <button onClick={later} aria-label="Fermer" className="text-[#8A5A0B] hover:opacity-70">
          <X className="h-4 w-4" />
        </button>
      </div>
      {open && (
        <SelfPasswordResetModal
          isOpen={open}
          onClose={() => {
            setOpen(false);
            setVisible(readFlag());
          }}
          uid={user.uid}
        />
      )}
    </>
  );
}
