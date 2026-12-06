/**
 * Mise à jour automatique de l'appli.
 * Une appli installée sur le téléphone (PWA) n'est presque jamais vraiment fermée : elle se réveille sur
 * l'ancienne version, parfois vieille de plusieurs jours. Au retour au premier plan (et toutes les 15 min),
 * on compare le numéro de version en ligne (/version.json) à celui de l'appli ouverte :
 *  - rien en cours de saisie → rechargement immédiat (la personne revient sur la même page, à jour) ;
 *  - une saisie est en cours → bandeau « Nouvelle version disponible » : elle recharge quand elle veut.
 */
declare const __BUILD_ID__: string;

const CHECK_EVERY_MS = 15 * 60_000;
const MIN_GAP_MS = 60_000;
export const UPDATE_AVAILABLE_EVENT = 'bergerie:update-available';

let lastCheck = 0;
let pending = false;
const unsaved = new Set<string>();

/** Les écrans avec une saisie non enregistrée le signalent : l'appli ne se recharge pas sous leurs pieds. */
export function setUnsavedWork(key: string, dirty: boolean): void {
  if (dirty) unsaved.add(key);
  else unsaved.delete(key);
}

function isTyping(): boolean {
  const el = document.activeElement as HTMLElement | null;
  return !!el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable);
}

function canReloadNow(): boolean {
  return unsaved.size === 0 && !isTyping() && !document.querySelector('[role="dialog"], [aria-modal="true"]');
}

export function reloadToUpdate(): void {
  try { sessionStorage.setItem('app-updated-at', String(Date.now())); } catch { /* ignore */ }
  window.location.reload();
}

async function check(): Promise<void> {
  if (__BUILD_ID__ === 'dev' || pending) return;
  if (Date.now() - lastCheck < MIN_GAP_MS) return;
  lastCheck = Date.now();
  try {
    const res = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return;
    const { build } = (await res.json()) as { build?: string };
    if (!build || build === __BUILD_ID__) return;
    // Garde-fou : jamais deux rechargements de suite (ex. ancienne version encore servie par un cache)
    const last = Number(sessionStorage.getItem('app-updated-at') || 0);
    if (Date.now() - last < 5 * 60_000) return;
    if (canReloadNow()) reloadToUpdate();
    else {
      pending = true;
      window.dispatchEvent(new Event(UPDATE_AVAILABLE_EVENT));
    }
  } catch {
    /* hors connexion : on réessaiera */
  }
}

export function startUpdateWatcher(): void {
  if (__BUILD_ID__ === 'dev') return;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void check();
  });
  window.addEventListener('focus', () => void check());
  window.setInterval(() => {
    if (document.visibilityState === 'visible') void check();
  }, CHECK_EVERY_MS);
}
