import { ASSISTANT_NAME } from '../../lib/assistant';

/**
 * Amos est une IA : un petit robot berger. Grande image : le robot entier (/illustrations/amos-robot.webp) ;
 * icône : sa tête recadrée (/illustrations/amos-robot-icone.webp). Jamais une personne. Voir docs/identite-amos.md.
 */
export function AmosAvatar({ size = 24, className = '' }: { size?: number; className?: string }) {
  return (
    <img
      src="/illustrations/amos-robot-icone.webp"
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
