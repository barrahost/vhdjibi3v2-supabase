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
      { key: 'onlineSoundQuality', label: 'Qualité du son en ligne', choices: QUALITY },
      { key: 'onlineVideoQuality', label: 'Qualité de la vidéo en ligne', choices: QUALITY },
      { key: 'photoshootDuringService', label: 'Photos prises pendant le culte', choices: YES_NO },
    ],
  },
  {
    key: 'sonoAfter',
    title: 'Après le culte',
    intro: 'Ce qui a été fait après le culte. Cochez chaque point.',
    points: [
      { key: 'servantsPhotos', label: 'Photos des serviteurs faites', choices: YES_NO },
      {
        key: 'photoMasking',
        label: 'Masquage des photos',
        hint: 'Les photos à ne pas diffuser ont été masquées.',
        choices: [
          { value: 'EFFECTUEE', label: 'Effectué', tone: 'good' },
          { value: 'NON_EFFECTUEE', label: 'Pas effectué', tone: 'bad' },
        ],
      },
      { key: 'audioReplayPublication', label: 'Replay audio publié', choices: OK_NOK },
      {
        key: 'videoReplayPublication',
        label: 'Replay vidéo publié',
        choices: [
          { value: 'OK', label: 'OK', tone: 'good' },
          { value: 'EN_COURS', label: 'En cours', tone: 'warn' },
          { value: 'NOK', label: 'Pas OK', tone: 'bad' },
        ],
      },
      { key: 'fileArchiving', label: 'Fichiers archivés', choices: OK_NOK },
    ],
  },
];

/** Libellé d'un point, pour l'aperçu et le PDF. */
export function sonoPointLabel(key: string): string {
  for (const section of SONO_SECTIONS) {
    const point = section.points.find((p) => p.key === key);
    if (point) return point.label;
  }
  return key;
}
