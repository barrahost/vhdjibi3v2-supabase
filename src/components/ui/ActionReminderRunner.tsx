import { useEffect } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { runActionDueReminders } from '../../services/culteActionReminder.service';

/** Envoie les rappels d'échéance du plan d'actions dus (au plus toutes les 30 min par appareil). */
export function ActionReminderRunner() {
  const { user } = useAuth();
  useEffect(() => {
    if (!user) return;
    const run = () => void runActionDueReminders().catch(() => undefined);
    const timer = window.setTimeout(run, 5000); // après le chargement de la page
    const onVisible = () => document.visibilityState === 'visible' && run();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [user]);
  return null;
}
