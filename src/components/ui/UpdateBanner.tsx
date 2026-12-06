import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { reloadToUpdate, UPDATE_AVAILABLE_EVENT } from '../../lib/appUpdate';

/** Bandeau affiché quand une nouvelle version est en ligne mais qu'une saisie est en cours. */
export function UpdateBanner() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const on = () => setShow(true);
    window.addEventListener(UPDATE_AVAILABLE_EVENT, on);
    return () => window.removeEventListener(UPDATE_AVAILABLE_EVENT, on);
  }, []);
  if (!show) return null;
  return (
    <div
      className="fixed left-1/2 -translate-x-1/2 bottom-[calc(80px+env(safe-area-inset-bottom))] z-[70] w-[calc(100%-24px)] max-w-md rounded-2xl bg-[#0E4D3F] text-white shadow-xl px-4 py-3 flex items-center gap-3"
      role="status"
      data-testid="update-banner"
    >
      <RefreshCw className="w-5 h-5 flex-shrink-0" />
      <p className="flex-1 text-sm">
        <strong>Nouvelle version disponible.</strong> Enregistrez votre saisie, puis mettez à jour.
      </p>
      <button type="button" onClick={reloadToUpdate} className="rounded-full bg-white text-[#0E4D3F] text-sm font-semibold px-3 py-1.5">
        Mettre à jour
      </button>
    </div>
  );
}
