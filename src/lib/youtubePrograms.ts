// Classement des directs YouTube par programme de l'église.
// Mardi : Mardis du mariage ; mercredi : Rendez-vous des champions ; dimanche : 1er puis 2e culte ;
// tout autre jour (ou 3e direct d'un dimanche) : direct spécial.
// Les heures varient : on se fie au jour (heure d'Abidjan = UTC), à l'ordre des directs dans la journée
// et, en priorité, aux mots du titre quand ils sont explicites.

export type ProgramId = 'culte1' | 'culte2' | 'mardi' | 'mercredi' | 'autre' | 'essai';

export const PROGRAMS: { id: ProgramId; label: string; short: string; color: string }[] = [
  { id: 'culte1', label: 'Dimanche — 1er culte', short: '1er culte', color: '#0E4D3F' },
  { id: 'culte2', label: 'Dimanche — 2e culte', short: '2e culte', color: '#0EA5A4' },
  { id: 'mardi', label: 'Mardis du mariage', short: 'Mardi mariage', color: '#DB2777' },
  { id: 'mercredi', label: 'Rendez-vous des champions', short: 'RDV champions', color: '#F59E0B' },
  { id: 'autre', label: 'Directs spéciaux', short: 'Spécial', color: '#7C3AED' },
  { id: 'essai', label: 'Essais / coupures (< 10 min)', short: 'Essai', color: '#9CA3AF' },
];
export const PROGRAM_BY_ID = Object.fromEntries(PROGRAMS.map((p) => [p.id, p])) as Record<ProgramId, (typeof PROGRAMS)[number]>;

/** Un direct plus court est considéré comme un essai ou une coupure : il ne compte pas comme un culte. */
export const MIN_PROGRAM_SECONDS = 10 * 60;

interface LiveLike {
  videoId: string;
  title: string;
  startedAt: Date;
  durationSeconds: number | null;
}

const normalize = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');

/** Programme indiqué par le titre, s'il est explicite. */
export function programFromTitle(title: string): ProgramId | null {
  const t = normalize(title);
  if (/mariage/.test(t)) return 'mardi';
  if (/champion/.test(t)) return 'mercredi';
  if (/\b(1er|1e|premier|1st)\s*culte\b/.test(t) || /culte\s*(1|i)\b/.test(t)) return 'culte1';
  if (/\b(2e|2eme|2nd|second|deuxieme)\s*culte\b/.test(t) || /culte\s*(2|ii)\b/.test(t)) return 'culte2';
  return null;
}

const dayKey = (d: Date) => d.toISOString().slice(0, 10);

/** Créneau d'un culte du dimanche (minutes depuis minuit, heure d'Abidjan = UTC). */
export interface SundayWindow {
  program: 'culte1' | 'culte2';
  from: number;
  to: number;
}

/** Horaires habituels : 1er culte 7h30 – 9h30, 2e culte 10h – 12h (remplacés par le programme récurrent s'il est connu). */
export const DEFAULT_SUNDAY_WINDOWS: SundayWindow[] = [
  { program: 'culte1', from: 7 * 60 + 30, to: 9 * 60 + 30 },
  { program: 'culte2', from: 10 * 60, to: 12 * 60 },
];

/** Un direct lancé jusqu'à 30 min avant le culte et avant sa fin en fait partie (relance après une coupure comprise). */
const EARLY_MIN = 30;
const minutesOf = (d: Date) => d.getUTCHours() * 60 + d.getUTCMinutes();

function windowFor(live: LiveLike, windows: SundayWindow[]): SundayWindow | null {
  const at = minutesOf(live.startedAt);
  const matching = windows.filter((w) => at >= w.from - EARLY_MIN && at < w.to);
  if (matching.length === 0) return null;
  // Deux créneaux possibles (ex. 9h45 : fin du 1er ou avance du 2e) : le culte qui commence le plus près
  return matching.reduce((best, w) => (Math.abs(at - w.from) < Math.abs(at - best.from) ? w : best));
}

/** Programme de chaque direct (clé : videoId). */
export function classifyLives(lives: LiveLike[], windows: SundayWindow[] = DEFAULT_SUNDAY_WINDOWS): Map<string, ProgramId> {
  const result = new Map<string, ProgramId>();
  const sundays = new Map<string, LiveLike[]>();

  for (const live of lives) {
    const fromTitle = programFromTitle(live.title);
    const tooShort = live.durationSeconds !== null && live.durationSeconds < MIN_PROGRAM_SECONDS;
    const weekday = live.startedAt.getUTCDay();
    // Dimanche : le créneau horaire du culte l'emporte (un direct coupé puis relancé reste dans son culte)
    if (weekday === 0) {
      const w = windowFor(live, windows);
      // Un direct court lancé avant l'heure du culte est un essai ; pendant le culte, c'est une partie du culte
      if (w && !(tooShort && minutesOf(live.startedAt) < w.from - 5)) {
        result.set(live.videoId, w.program);
        continue;
      }
    }
    if (fromTitle && !tooShort) {
      result.set(live.videoId, fromTitle);
      continue;
    }
    if (tooShort) {
      result.set(live.videoId, 'essai');
      continue;
    }
    if (weekday === 2) result.set(live.videoId, 'mardi');
    else if (weekday === 3) result.set(live.videoId, 'mercredi');
    else if (weekday === 0) {
      const key = dayKey(live.startedAt);
      if (!sundays.has(key)) sundays.set(key, []);
      sundays.get(key)!.push(live);
    } else result.set(live.videoId, 'autre');
  }

  // Dimanche hors créneaux : 1er culte puis 2e culte dans l'ordre de la journée (en tenant compte des directs déjà classés)
  for (const [key, list] of sundays) {
    const classified = lives.filter((l) => dayKey(l.startedAt) === key && l.startedAt.getUTCDay() === 0 && result.get(l.videoId));
    const taken = new Set(classified.map((l) => result.get(l.videoId)));
    const free: ProgramId[] = (['culte1', 'culte2'] as ProgramId[]).filter((p) => !taken.has(p));
    list
      .sort((a, b) => a.startedAt.getTime() - b.startedAt.getTime())
      .forEach((live, i) => result.set(live.videoId, free[i] ?? 'autre'));
  }
  return result;
}

/** Les parties d'un même culte (direct coupé puis relancé) : « partie 1/2 », « partie 2/2 ». Clé : videoId. */
export function segmentLabels(lives: LiveLike[], programs: Map<string, ProgramId>): Map<string, string> {
  const groups = new Map<string, LiveLike[]>();
  for (const l of lives) {
    const p = programs.get(l.videoId);
    if (p !== 'culte1' && p !== 'culte2') continue;
    const key = `${dayKey(l.startedAt)}|${p}`;
    groups.set(key, [...(groups.get(key) ?? []), l]);
  }
  const labels = new Map<string, string>();
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    list.sort((a, b) => a.startedAt.getTime() - b.startedAt.getTime()).forEach((l, i) => labels.set(l.videoId, `partie ${i + 1}/${list.length}`));
  }
  return labels;
}
