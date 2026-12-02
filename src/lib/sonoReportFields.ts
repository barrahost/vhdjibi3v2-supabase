// Points du rapport « Communication & Sono », dans l'ordre habituel du rapport.
// Une seule définition pour la saisie, l'aperçu et le PDF : les clés (enregistrées en base) ne changent pas,
// seuls les libellés et les aides sont en clair.

export type SonoSectionKey = 'sonoBefore' | 'sonoDuring' | 'sonoAfter';

export interface SonoChoice {
  value: string;
  label: string;
  /** good = ça s'est bien passé, warn = à moitié, bad = problème (couleur du bouton choisi) */
  tone: 'good' | 'warn' | 'bad';
}

export interface SonoPoint {
  key: string;
  label: string;
  hint?: string;
  choices: SonoChoice[];
  /** Point sans objet si le culte n'a pas été diffusé en direct (masqué, pas à cocher) */
  onlyIfLive?: boolean;
}

const OK_NOK: SonoChoice[] = [
  { value: 'OK', label: 'OK', tone: 'good' },
  { value: 'NOK', label: 'Pas OK', tone: 'bad' },
];
const YES_NO: SonoChoice[] = [
  { value: 'OUI', label: 'Oui', tone: 'good' },
  { value: 'NON', label: 'Non', tone: 'bad' },
];
const QUALITY: SonoChoice[] = [
  { value: 'BONNE', label: 'Bonne', tone: 'good' },
  { value: 'MOYENNE', label: 'Moyenne', tone: 'warn' },
  { value: 'MAUVAISE', label: 'Mauvaise', tone: 'bad' },
];

export const SONO_SECTIONS: { key: SonoSectionKey; title: string; intro: string; points: SonoPoint[] }[] = [
  {
    key: 'sonoBefore',
    title: 'Avant le culte',
    intro: 'Les vérifications faites avant l’arrivée du peuple. Cochez chaque point.',
    points: [
      { key: 'materialCheck', label: 'Vérification du matériel', hint: 'Le matériel de sono est en place et fonctionne.', choices: OK_NOK },
      { key: 'soundQualityTest', label: 'Test de la qualité du son', hint: 'Le son dans la salle a été testé.', choices: OK_NOK },
      { key: 'liveStreamingTest', label: 'Test du direct (live streaming)', hint: 'La diffusion en direct a été testée.', choices: OK_NOK },
      { key: 'onlineSoundTest', label: 'Test du son en ligne', hint: 'Le son entendu par ceux qui suivent en ligne.', choices: OK_NOK },
      { key: 'onlineVideoTest', label: 'Test de la vidéo en ligne', hint: 'L’image vue par ceux qui suivent en ligne.', choices: OK_NOK },
      { key: 'photoEquipmentPrep', label: 'Préparation du matériel photo', choices: OK_NOK },
    ],
  },
  {
    key: 'sonoDuring',
    title: 'Pendant le culte',
    intro: 'Comment ça s’est passé pendant le culte. Cochez chaque point.',
    points: [
      {
        key: 'proclamationLaunch',
        label: 'Lancement de la proclamation',
        choices: [
          { value: 'OK', label: 'OK', tone: 'good' },
          { value: 'PROBLEME', label: 'Problème', tone: 'bad' },
        ],
      },
      {
        key: 'roomSoundQuality',
        label: 'Qualité du son dans la salle',
        choices: [
          { value: 'SATISFAISANT', label: 'Satisfaisant', tone: 'good' },
          { value: 'NON_SATISFAISANT', label: 'Non satisfaisant', tone: 'bad' },
        ],
      },
      { key: 'liveStreaming', label: 'Le culte a été diffusé en direct', choices: YES_NO },
      { key: 'onlineSoundQuality', label: 'Qualité du son en ligne', choices: QUALITY, onlyIfLive: true },
      { key: 'onlineVideoQuality', label: 'Qualité de la vidéo en ligne', choices: QUALITY, onlyIfLive: true },
      {
        key: 'verseProjection',
        label: 'Affichage des versets (projection)',
        hint: 'Les versets s’affichent à l’écran au moment où le prédicateur les cite.',
        choices: [
          { value: 'A_TEMPS', label: 'À temps', tone: 'good' },
          { value: 'LEGER_RETARD', label: 'Un peu en retard', tone: 'warn' },
          { value: 'EN_RETARD', label: 'Trop en retard', tone: 'bad' },
        ],
      },
      { key: 'photoshootDuringService', label: 'Photos prises pendant le culte', choices: YES_NO },
    ],
  },
  {
    key: 'sonoAfter',
    title: 'Après le culte',
    intro: 'Ce qui a été fait après le culte. Cochez chaque point. Cette partie peut être complétée plus tard.',
    points: [
      {
        key: 'photoMasking',
        label: 'Habillage des photos',
        hint: 'Date, logo et annotations ajoutés sur les photos.',
        choices: [
          { value: 'EFFECTUEE', label: 'Effectué', tone: 'good' },
          { value: 'NON_EFFECTUEE', label: 'Pas effectué', tone: 'bad' },
        ],
      },
      { key: 'audioReplayPublication', label: 'Replay audio publié', choices: OK_NOK },
      {
        key: 'fileArchiving',
        label: 'Médias archivés sur le NAS',
        hint: 'Photos, audio et vidéo du culte copiés sur le NAS, le stockage des médias de l’église.',
        choices: [
          { value: 'OK', label: 'Tout archivé', tone: 'good' },
          { value: 'PARTIEL', label: 'En partie', tone: 'warn' },
          { value: 'NOK', label: 'Pas archivé', tone: 'bad' },
        ],
      },
    ],
  },
];

/** Points retirés du rapport : encore affichés dans les anciens rapports qui les contiennent. */
const LEGACY_POINTS: SonoPoint[] = [
  { key: 'servantsPhotos', label: 'Photos des serviteurs faites', choices: YES_NO },
  {
    key: 'videoReplayPublication',
    label: 'Replay vidéo publié',
    choices: [
      { value: 'OK', label: 'OK', tone: 'good' },
      { value: 'EN_COURS', label: 'En cours', tone: 'warn' },
      { value: 'NOK', label: 'Pas OK', tone: 'bad' },
    ],
  },
];

function findPoint(key: string): SonoPoint | undefined {
  for (const section of SONO_SECTIONS) {
    const point = section.points.find((p) => p.key === key);
    if (point) return point;
  }
  return LEGACY_POINTS.find((p) => p.key === key);
}

/** Libellé d'un point, pour l'aperçu et le PDF. */
export function sonoPointLabel(key: string): string {
  return findPoint(key)?.label ?? key;
}

/** Libellé d'une réponse (« NOK » → « Pas OK », « LEGER_RETARD » → « Un peu en retard »). */
export function sonoChoiceLabel(key: string, value: string | undefined | null): string {
  if (!value) return '—';
  return findPoint(key)?.choices.find((c) => c.value === value)?.label ?? value;
}

/** Ton de la réponse choisie (good / warn / bad), ou null si pas de réponse. */
export function sonoChoiceTone(key: string, value: string | undefined | null): SonoChoice['tone'] | null {
  if (!value) return null;
  return findPoint(key)?.choices.find((c) => c.value === value)?.tone ?? null;
}

/** Points d'une section à remplir, compte tenu du direct (sans direct : pas de qualité en ligne). */
export function visibleSonoPoints(sectionKey: SonoSectionKey, duringValues: Record<string, string | undefined> | undefined): SonoPoint[] {
  const section = SONO_SECTIONS.find((s) => s.key === sectionKey);
  if (!section) return [];
  const noLive = duringValues?.liveStreaming === 'NON';
  return section.points.filter((p) => !(p.onlyIfLive && noLive));
}

/** Points d'un rapport (anciens compris) à afficher dans l'aperçu ou le PDF : ceux qui ont une réponse. */
export function answeredSonoPoints(
  sectionKey: SonoSectionKey,
  values: Record<string, string | undefined> | undefined
): { key: string; label: string; value: string; tone: SonoChoice['tone'] | null }[] {
  const section = SONO_SECTIONS.find((s) => s.key === sectionKey);
  const keys = [...(section?.points.map((p) => p.key) ?? []), ...(sectionKey === 'sonoAfter' ? LEGACY_POINTS.map((p) => p.key) : [])];
  return keys
    .filter((k) => values?.[k])
    .map((k) => ({ key: k, label: sonoPointLabel(k), value: sonoChoiceLabel(k, values?.[k]), tone: sonoChoiceTone(k, values?.[k]) }));
}

// ── Contrôle de préparation → rapport Sono (« Avant le culte ») ─────────────────────────────────
// Les points du contrôle de COM & SONO déjà cochés avant le culte sont repris dans le rapport : on ne
// coche pas deux fois la même chose. Chaque point du rapport regroupe les points du contrôle qui en parlent.
const CONTROL_KEYWORDS: Record<string, RegExp> = {
  materialCheck: /mat[ée]riel|micro|ordinateur|[ée]cran|c[âa]ble|retour|instrument/i,
  soundQualityTest: /qualit[ée] du son(?! en ligne)|sonorisation|balance|test (du )?son(?! en ligne)/i, // le son de la salle, pas celui du direct
  liveStreamingTest: /direct|live|stream|diffusion/i,
  onlineSoundTest: /son en ligne/i,
  onlineVideoTest: /vid[ée]o en ligne|cam[ée]ra/i,
  photoEquipmentPrep: /photo|appareil/i,
};

const normText = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

/** Points du contrôle qui correspondent à un point « Avant le culte » : nom identique d'abord, sinon mots-clés. */
export function controlItemsForSonoPoint<T extends { task: string; indicator?: string | null }>(key: string, items: T[]): T[] {
  const pattern = CONTROL_KEYWORDS[key];
  if (!pattern) return [];
  const label = normText(SONO_SECTIONS.find((sec) => sec.key === 'sonoBefore')?.points.find((p) => p.key === key)?.label ?? '');
  const exact = items.filter((i) => normText(i.task) === label);
  return exact.length ? exact : items.filter((i) => pattern.test(`${i.task} ${i.indicator ?? ''}`));
}

export interface ControlItemLike {
  task: string;
  indicator?: string | null;
  status: 'pending' | 'ok' | 'nok';
  observation?: string | null;
}

/**
 * Réponses « Avant le culte » déduites du contrôle : OK si tous les points concernés sont OK,
 * Pas OK (avec l'observation) dès qu'un point est non OK ; rien tant qu'un point n'est pas coché.
 */
export function sonoBeforeFromControl(items: ControlItemLike[]): { values: Record<string, string>; notes: Record<string, string> } {
  const values: Record<string, string> = {};
  const notes: Record<string, string> = {};
  for (const key of Object.keys(CONTROL_KEYWORDS)) {
    const matched = controlItemsForSonoPoint(key, items);
    if (matched.length === 0 || matched.some((i) => i.status === 'pending')) continue;
    const failed = matched.filter((i) => i.status === 'nok');
    values[key] = failed.length ? 'NOK' : 'OK';
    if (failed.length) notes[key] = failed.map((i) => (i.observation?.trim() ? `${i.task} : ${i.observation.trim()}` : i.task)).join(' ; ');
  }
  return { values, notes };
}
