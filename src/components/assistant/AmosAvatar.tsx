import { ASSISTANT_NAME } from '../../lib/assistant';

/**
 * Le symbole d'Amos : une lampe-lanterne verte et dorée (« Ta parole est une lampe à mes pieds », Ps 119:105).
 * Amos est une IA : il est toujours représenté par ce symbole, jamais par une personne.
 * Fichiers : /illustrations/amos.webp (grand), /illustrations/amos-icone.webp (petit). Voir docs/identite-amos.md.
 */
export function AmosAvatar({ size = 24, className = '' }: { size?: number; className?: string }) {
  return (
    <img
      src="/illustrations/amos-icone.webp"
      alt=""
      aria-hidden="true"
      width={size}
      height={size}
      style={{ width: size, height: size }}
      className={`rounded-full bg-[#FAF7F1] object-cover flex-shrink-0 ${className}`}
      title={ASSISTANT_NAME}
    />
  );
}
