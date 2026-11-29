import { supabase } from '../lib/supabase';
import { getChurchId } from '../lib/churchId';

/** Les classes de l'Académie d'honneur (toutes ne sont pas forcément ouvertes). */
export const ACADEMIE_CLASSES = ['Classe 1', 'Classe 2', 'Classe 3', 'Classe 4'] as const;

export interface AcademieSettings {
  /** Classes ouvertes pendant la session */
  openClasses: string[];
  /** Rentrée académique (AAAA-MM-JJ) ; vide = session pas encore ouverte */
  sessionStart: string | null;
  /** Fin de la session (facultatif) */
  sessionEnd: string | null;
}

export const DEFAULT_ACADEMIE_SETTINGS: AcademieSettings = { openClasses: ['Classe 1', 'Classe 2'], sessionStart: null, sessionEnd: null };

const KEY = 'academie';

/** La session est-elle ouverte à cette date (AAAA-MM-JJ) ? */
export function isAcademieSessionOpen(settings: AcademieSettings, isoDate: string): boolean {
  const day = isoDate.slice(0, 10);
  if (!settings.sessionStart || day < settings.sessionStart) return false;
  return !settings.sessionEnd || day <= settings.sessionEnd;
}

export const AcademieSettingsService = {
  async get(): Promise<AcademieSettings> {
    const { data, error } = await supabase
      .from('app_settings')
      .select('value')
      .eq('church_id', getChurchId())
      .eq('key', KEY)
      .maybeSingle();
    if (error || !data?.value) return { ...DEFAULT_ACADEMIE_SETTINGS };
    const v = data.value as Partial<AcademieSettings>;
    return {
      openClasses: Array.isArray(v.openClasses) && v.openClasses.length ? v.openClasses : DEFAULT_ACADEMIE_SETTINGS.openClasses,
      sessionStart: v.sessionStart || null,
      sessionEnd: v.sessionEnd || null,
    };
  },

  async save(settings: AcademieSettings, updatedBy?: string | null): Promise<void> {
    const { error } = await supabase
      .from('app_settings')
      .upsert(
        { key: KEY, value: settings, church_id: getChurchId(), updated_at: new Date().toISOString(), updated_by: updatedBy ?? null },
        { onConflict: 'key' }
      );
    if (error) throw error;
  },
};
