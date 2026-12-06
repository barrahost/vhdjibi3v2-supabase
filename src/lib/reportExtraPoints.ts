/**
 * Points supplémentaires d'un rapport de culte : ajoutés librement par la personne qui remplit le rapport,
 * en plus des rubriques du département (un point vérifié OK / Non OK, une remarque, une suggestion…).
 * Ils sont rangés dans le rapport lui-même (data.extraPoints) : aucune table à créer.
 */
export type ExtraPointKind = 'point' | 'action' | 'remarque' | 'suggestion' | 'commentaire';

export interface ExtraPoint {
  id: string;
  kind: ExtraPointKind;
  text: string;
  /** Seulement pour un « point » vérifié. */
  status?: 'OK' | 'NOK';
  /** Précision (surtout pour un point Non OK : ce qui s'est passé). */
  comment?: string;
  /** Action à mener (ou point Non OK) : qui s'en occupe, et pour quand (AAAA-MM-JJ). */
  responsibleId?: string | null;
  responsibleName?: string | null;
  dueDate?: string | null;
}

export const EXTRA_POINT_KINDS: { kind: ExtraPointKind; label: string; placeholder: string }[] = [
  { kind: 'point', label: 'Point vérifié', placeholder: 'ex : Micro HF 3' },
  { kind: 'action', label: 'Action à mener', placeholder: 'ex : Remplacer les piles des micros HF' },
  { kind: 'remarque', label: 'Remarque', placeholder: 'ex : La salle était pleine dès 9 h 45' },
  { kind: 'suggestion', label: 'Suggestion', placeholder: 'ex : Prévoir un 2e projecteur pour les annonces' },
  { kind: 'commentaire', label: 'Commentaire', placeholder: 'ex : Très bonne coordination avec la louange' },
];

export const extraPointLabel = (kind: ExtraPointKind) => EXTRA_POINT_KINDS.find((k) => k.kind === kind)?.label ?? 'Point';

export const newExtraPoint = (kind: ExtraPointKind = 'point'): ExtraPoint => ({
  id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
  kind,
  text: '',
});

/** Points supplémentaires enregistrés dans un rapport (ancien rapport : aucun). */
export function readExtraPoints(data: unknown): ExtraPoint[] {
  const list = (data as { extraPoints?: unknown } | null)?.extraPoints;
  return Array.isArray(list) ? (list as ExtraPoint[]).filter((p) => p && typeof p.text === 'string') : [];
}

/** Garde seulement les points remplis, sans espace superflu. */
export function cleanExtraPoints(points: ExtraPoint[]): ExtraPoint[] {
  return points
    .map((p) => ({
      ...p,
      text: p.text.trim(),
      comment: p.comment?.trim() || undefined,
      status: p.kind === 'point' ? p.status : undefined,
      // Responsable et échéance : seulement pour une action ou un point Non OK
      ...(isActionPoint(p) ? {} : { responsibleId: undefined, responsibleName: undefined, dueDate: undefined }),
    }))
    .filter((p) => p.text.length > 0);
}

/** Ajoute (ou remplace) les points supplémentaires dans les données d'un rapport. */
export function withExtraPoints<T extends object>(data: T, points: ExtraPoint[]): T {
  const clean = cleanExtraPoints(points);
  const { extraPoints: _old, ...rest } = data as T & { extraPoints?: unknown };
  return (clean.length > 0 ? { ...rest, extraPoints: clean } : rest) as T;
}

/** Ce point devient-il une action du plan d'actions ? (action à mener, ou point vérifié Non OK) */
export function isActionPoint(p: Pick<ExtraPoint, 'kind' | 'status'>): boolean {
  return p.kind === 'action' || (p.kind === 'point' && p.status === 'NOK');
}

/** Libellé de l'action créée pour ce point. */
export const extraPointActionText = (p: ExtraPoint) => (p.comment ? `${p.text} — ${p.comment}` : p.text);

/** Points qui deviennent des actions à suivre (avec leur responsable et leur échéance). */
export function extraPointActions(points: ExtraPoint[]): ExtraPoint[] {
  return cleanExtraPoints(points).filter(isActionPoint);
}

/** Libellés des actions (ancien nom). */
export function extraPointProblemLines(points: ExtraPoint[]): string[] {
  return extraPointActions(points).map(extraPointActionText);
}

/** Un point vérifié doit avoir un statut ; un Non OK, une explication. Renvoie le message d'erreur, ou null. */
export function extraPointsError(points: ExtraPoint[]): string | null {
  const clean = cleanExtraPoints(points);
  const noStatus = clean.find((p) => p.kind === 'point' && !p.status);
  if (noStatus) return `Point supplémentaire « ${noStatus.text} » : indiquez OK ou Non OK.`;
  const noComment = clean.find((p) => p.kind === 'point' && p.status === 'NOK' && !p.comment);
  if (noComment) return `Point supplémentaire « ${noComment.text} » est Non OK : dites en quelques mots ce qui s'est passé.`;
  const unassigned = clean.find((p) => p.kind === 'action' && (!p.responsibleName || !p.dueDate));
  if (unassigned) return `Action « ${unassigned.text} » : choisissez qui s'en occupe et pour quand.`;
  return null;
}
