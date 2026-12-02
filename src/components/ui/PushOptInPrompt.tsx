import { useEffect, useState } from 'react';
import { Bell } from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../../contexts/AuthContext';
import { useAlertTopics } from '../../hooks/useReceivesAlerts';
import { useCookieConsent } from '../../lib/cookieConsent';
import { dismissPushPrompt, isPushPromptDismissed } from '../../lib/pwaInstall';
import { PushService } from '../../services/push.service';
import { PromptBar } from './PromptBar';

/**
 * Notifications activées par défaut, autant que le téléphone le permet :
 * - si la permission est déjà accordée sur cet appareil, l'abonnement est (ré)enregistré sans rien demander ;
 * - sinon, à chaque personne connectée, on propose d'activer (appli installée ou navigateur compatible),
 *   et on repropose 7 jours après un « Plus tard ».
 * Aucun site ne peut activer les notifications sans le « Autoriser » de la personne, une fois par appareil.
 * Sur iPhone, le push n'existe que pour l'appli ajoutée à l'écran d'accueil (iOS 16.4 et plus).
 */
export function PushOptInPrompt() {
  const { user } = useAuth();
  const { souls, cultes } = useAlertTopics();
  const receivesAlerts = souls || cultes;
  const consented = useCookieConsent();
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);

  // Permission déjà donnée sur cet appareil : abonnement enregistré automatiquement (une fois par session)
  useEffect(() => {
    if (!user?.id || !PushService.isSupported()) return;
    if (Notification.permission !== 'granted') return;
    const key = `push-auto:${user.id}`;
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, '1');
    } catch { /* ignore */ }
    PushService.subscribe(user.id).catch(() => undefined);
  }, [user?.id]);

  useEffect(() => {
    if (!user?.id || !consented) return;
    if (!PushService.isSupported()) return;
    // Permission déjà accordée ou refusée : rien à proposer (le profil permet de changer d'avis)
    if (Notification.permission !== 'default' || isPushPromptDismissed()) return;

    const timer = setTimeout(() => setVisible(true), 2500);
    return () => clearTimeout(timer);
  }, [user?.id, consented]);

  const dismiss = () => {
    dismissPushPrompt();
    setVisible(false);
  };

  const enable = async () => {
    if (!user?.id) return;
    setBusy(true);
    const ok = await PushService.subscribe(user.id);
    setBusy(false);
    setVisible(false);

    if (ok) {
      toast.success('Notifications activées !');
      return;
    }
    dismissPushPrompt(); // pas d'insistance après un refus ou un échec
    toast.error(
      Notification.permission === 'denied'
        ? 'Notifications bloquées : autorise-les dans les réglages de ton téléphone.'
        : "Impossible d'activer les notifications pour le moment.",
    );
  };

  if (!visible) return null;

  return (
    // En haut de l'écran, sous l'en-tête : en bas, il cacherait les boutons d'enregistrement (brief, rapports…)
    <div className="pointer-events-none fixed inset-x-0 top-[calc(68px+env(safe-area-inset-top))] z-40 px-3 lg:left-64">
      <div className="pointer-events-auto mx-auto max-w-lg">
      <PromptBar
        icon={
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand-50">
            <Bell className="h-5 w-5 text-[#0E4D3F]" />
          </div>
        }
        title="Active les notifications"
        description={
          !receivesAlerts
            ? "Reçois les rappels et informations de l'appli Bergerie"
            : souls && cultes
            ? "Une notification quand une âme t'est confiée ou qu'un culte a besoin de toi"
            : cultes
              ? 'Une notification pour le brief, le contrôle et les actions des cultes'
              : "Une notification dès qu'une âme t'est confiée"
        }
        actionLabel="Activer"
        onAction={enable}
        onDismiss={dismiss}
        busy={busy}
      />
      </div>
    </div>
  );
}
