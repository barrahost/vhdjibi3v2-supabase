import { supabase } from '../lib/supabase';
import type { PlannedService, GaveLifeToJesus, WillJoinVH } from '../types/evangelized.types';

// Accueil ADN par QR code (page publique /accueil) — RPC dédiées, volontairement plus
// restreintes que le reste de l'admin : la recherche ne renvoie jamais le téléphone.

export interface CheckinSearchResult {
  id: string;
  fullName: string;
  location: string;
}

export const ReceptionService = {
  async search(churchId: string, query: string): Promise<CheckinSearchResult[]> {
    const { data, error } = await supabase.rpc('search_evangelized_souls_for_checkin', {
      p_church_id: churchId,
      p_query: query,
    });
    if (error) throw new Error(error.message);
    return (data ?? []).map((r: any) => ({
      id: r.id,
      fullName: r.full_name,
      location: r.location,
    }));
  },

  async confirmArrival(id: string, churchId: string, plannedService: PlannedService | ''): Promise<void> {
    const { error } = await supabase.rpc('confirm_evangelized_soul_checkin', {
      p_id: id,
      p_church_id: churchId,
      p_planned_service: plannedService,
    });
    if (error) throw new Error(error.message);
  },

  async submitNewVisitor(
    churchId: string,
    fullName: string,
    gender: 'male' | 'female',
    phone: string,
    location: string,
    plannedService: PlannedService | '',
    gaveLifeToJesus: GaveLifeToJesus | '',
    willJoinVH: WillJoinVH | '',
    attendedCommunity: string,
    prayerTopics: string
  ): Promise<void> {
    const base = {
      p_church_id: churchId,
      p_full_name: fullName,
      p_gender: gender,
      p_phone: phone,
      p_location: location,
      p_planned_service: plannedService,
    };
    const { error } = await supabase.rpc('submit_reception_checkin', {
      ...base,
      p_gave_life_to_jesus: gaveLifeToJesus,
      p_will_join_vh: willJoinVH,
      p_attended_community: attendedCommunity,
      p_prayer_topics: prayerTopics,
    });
    if (!error) return;
    // Base pas encore à jour (script supabase_reception_checkin_decision_fields.sql non exécuté) : l'ancienne
    // version de la fonction n'accepte que les 6 premiers champs. On enregistre quand même la personne :
    // ADN complètera la décision et les sujets de prière à la réception.
    if (/could not find the function|PGRST202/i.test(`${error.message} ${(error as any).code ?? ''}`)) {
      const { error: fallbackError } = await supabase.rpc('submit_reception_checkin', base);
      if (!fallbackError) return;
      throw new Error("L'enregistrement n'a pas pu être fait. Merci de vous adresser à l'équipe d'accueil.");
    }
    throw new Error(error.message);
  },
};
