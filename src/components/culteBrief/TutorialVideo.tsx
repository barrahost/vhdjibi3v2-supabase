import { useEffect, useRef, useState } from 'react';
import { Play, X } from 'lucide-react';

/** Vidéos tutoriel du module Brief & Débrief (format vertical, voix d'Amos), servies depuis /public/videos. */
export const BRIEF_DEBRIEF_VIDEOS = {
  direction: {
    src: '/videos/brief-debrief-direction.mp4',
    poster: '/videos/brief-debrief-direction.webp',
    title: 'Brief & Débrief — pour la direction',
    duration: '1 min 25',
  },
  responsables: {
    src: '/videos/brief-debrief-responsables.mp4',
    poster: '/videos/brief-debrief-responsables.webp',
    title: 'Brief & Débrief — pour les responsables de département',
    duration: '1 min 15',
  },
} as const;

export type TutorialVideoKey = keyof typeof BRIEF_DEBRIEF_VIDEOS;

const SEEN_KEY = 'tuto:brief-debrief:vu';
const wasSeen = () => {
  try { return localStorage.getItem(SEEN_KEY) === '1'; } catch { return false; }
};
const markSeen = () => {
  try { localStorage.setItem(SEEN_KEY, '1'); } catch { /* stockage indisponible : sans conséquence */ }
};

/** Lecteur plein écran (modale). */
export function TutorialVideoModal({ video, onClose }: { video: TutorialVideoKey; onClose: () => void }) {
  const v = BRIEF_DEBRIEF_VIDEOS[video];
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    ref.current?.play().catch(() => {});
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div
      className="fixed inset-0 z-[60] bg-black/85 flex items-center justify-center p-3"
      role="dialog"
      aria-modal="true"
      aria-label={v.title}
      onClick={onClose}
      data-testid="tutorial-video-modal"
    >
      <button
        type="button"
        onClick={onClose}
        className="absolute top-[calc(12px+env(safe-area-inset-top))] right-3 rounded-full bg-white/15 p-2 text-white hover:bg-white/25"
        aria-label="Fermer la vidéo"
      >
        <X className="h-6 w-6" />
      </button>
      <video
        ref={ref}
        src={v.src}
        poster={v.poster}
        controls
        playsInline
        preload="metadata"
        className="max-h-full max-w-full rounded-2xl shadow-2xl bg-black"
        style={{ aspectRatio: '9 / 16', height: 'min(92vh, calc((100vw - 24px) * 16 / 9))' }}
        onClick={(e) => e.stopPropagation()}
        onPlay={markSeen}
      />
    </div>
  );
}

/**
 * Carte « Voir le tutoriel en vidéo » : vignette d'Amos + bouton lecture.
 * `video` : la vidéo du rôle de la personne ; `other` : l'autre version, proposée en lien discret.
 * `hideWhenSeen` : ne plus afficher la carte une fois la vidéo regardée (tableau de bord).
 */
export function TutorialVideoCard({ video, other, hideWhenSeen = false }: { video: TutorialVideoKey; other?: TutorialVideoKey; hideWhenSeen?: boolean }) {
  const [open, setOpen] = useState<TutorialVideoKey | null>(null);
  const [hidden] = useState(() => hideWhenSeen && wasSeen());
  const v = BRIEF_DEBRIEF_VIDEOS[video];
  if (hidden) return null;
  return (
    <>
      <div className="rounded-2xl border border-[#E7E1D6] bg-white p-3 flex items-center gap-3" data-testid="tutorial-video-card">
        <button
          type="button"
          onClick={() => setOpen(video)}
          className="relative flex-shrink-0 w-16 h-[86px] rounded-xl overflow-hidden bg-[#FAF7F1] border border-[#E7E1D6]"
          aria-label={`Regarder la vidéo : ${v.title}`}
        >
          <img src={v.poster} alt="" className="w-full h-full object-cover" loading="lazy" />
          <span className="absolute inset-0 flex items-center justify-center">
            <span className="w-8 h-8 rounded-full bg-[#0E4D3F]/90 text-white flex items-center justify-center shadow">
              <Play className="w-4 h-4 ml-0.5" fill="currentColor" />
            </span>
          </span>
        </button>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-[#1C2321]">Le tutoriel en vidéo</p>
          <p className="text-xs text-[#5B6461] mt-0.5">Amos vous montre tout, pas à pas · {v.duration}</p>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-2">
            <button
              type="button"
              onClick={() => setOpen(video)}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#0E4D3F] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0E4D3F]/90"
            >
              <Play className="w-3.5 h-3.5" fill="currentColor" /> Regarder
            </button>
            {other && (
              <button type="button" onClick={() => setOpen(other)} className="text-xs font-medium text-[#0E4D3F] hover:underline">
                Version {other === 'direction' ? 'direction' : 'responsables'}
              </button>
            )}
          </div>
        </div>
      </div>
      {open && <TutorialVideoModal video={open} onClose={() => setOpen(null)} />}
    </>
  );
}
