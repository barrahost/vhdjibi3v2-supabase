import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { getChurchId } from '../lib/churchId';

export interface PhoneDuplicate {
  id: string;
  fullName: string;
  /** Date d'enregistrement (JJ/MM/AAAA) */
  date: string;
  /** Évangéliste qui suit l'âme, ou null si non attribuée */
  evangelistName: string | null;
}

const digits = (v: string) => (v || '').replace(/\D/g, '');
const frDate = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('fr-FR') : '');

/**
 * Âmes évangélisées déjà enregistrées avec ce numéro (comparaison sur les 8 derniers chiffres).
 * Sert d'alerte au moment de la saisie : on prévient, on ne bloque pas.
 */
export function useEvangelizedPhoneDuplicate(phone: string): PhoneDuplicate[] {
  const [matches, setMatches] = useState<PhoneDuplicate[]>([]);
  const last8 = digits(phone).slice(-8);

  useEffect(() => {
    if (last8.length < 8) {
      setMatches([]);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const { data, error } = await supabase
          .from('evangelized_souls')
          .select('id, full_name, phone, created_at, evangelization_date, evangelist_id')
          .eq('church_id', getChurchId())
          .ilike('phone', `%${last8}`)
          .order('created_at', { ascending: true })
          .limit(5);
        if (error || cancelled) return;
        const rows = (data ?? []).filter((r: any) => digits(r.phone).slice(-8) === last8);
        const evangelistIds = Array.from(new Set(rows.map((r: any) => r.evangelist_id).filter(Boolean)));
        let names: Record<string, string> = {};
        if (evangelistIds.length) {
          const { data: users } = await supabase.from('users').select('id, full_name').in('id', evangelistIds);
          names = Object.fromEntries((users ?? []).map((u: any) => [u.id, u.full_name]));
        }
        if (cancelled) return;
        setMatches(
          rows.map((r: any) => ({
            id: r.id,
            fullName: r.full_name,
            date: frDate(r.evangelization_date || r.created_at),
            evangelistName: r.evangelist_id ? names[r.evangelist_id] ?? null : null,
          }))
        );
      } catch {
        // Pas d'alerte si la vérification échoue : l'enregistrement reste possible
      }
    }, 500);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [last8]);

  return matches;
}

/** Message d'alerte à afficher sous le numéro. */
export function phoneDuplicateMessage(matches: PhoneDuplicate[]): string {
  const list = matches
    .map((m) => `${m.fullName}, le ${m.date}${m.evangelistName ? `, suivi(e) par ${m.evangelistName}` : ', pas encore attribué(e)'}`)
    .join(' ; ');
  return `Ce numéro est déjà enregistré : ${list}. S'il s'agit de la même personne, inutile de refaire la fiche.`;
}
