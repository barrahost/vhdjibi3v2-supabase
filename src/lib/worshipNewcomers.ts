// Nouveaux d'un culte : c'est le rapport de l'ADN qui fait foi (hommes et femmes, sans les enfants).
// La Gestion des cultes saisit un chiffre provisoire, remplacé dès que l'ADN envoie son rapport.
// Conversions : c'est la Gestion des cultes qui fait foi (toute l'assemblée) : on n'y touche pas ici.

type Row = { event_id?: string | null; eventId?: string | null; service_date?: string; serviceDate?: string; meeting_type_name?: string | null; meetingTypeName?: string | null; data?: any };

const keyOf = (r: Row) => {
  const event = r.event_id ?? r.eventId ?? null;
  if (event) return `e:${event}`;
  return `d:${r.service_date ?? r.serviceDate ?? ''}|${(r.meeting_type_name ?? r.meetingTypeName ?? '').trim().toLowerCase()}`;
};
const altKeyOf = (r: Row) => `d:${r.service_date ?? r.serviceDate ?? ''}|${(r.meeting_type_name ?? r.meetingTypeName ?? '').trim().toLowerCase()}`;

/** Index des rapports ADN par culte (identifiant du culte, et date + type de rencontre en secours). */
export function indexAdnReports(adnRows: Row[]): Map<string, any> {
  const map = new Map<string, any>();
  for (const r of adnRows) {
    if (!r?.data) continue;
    map.set(keyOf(r), r.data);
    map.set(altKeyOf(r), r.data);
  }
  return map;
}

/** Données du rapport de culte, avec les nouveaux de l'ADN quand il existe pour ce culte. */
export function withAdnNewcomers<T extends Row>(worship: T, adnIndex: Map<string, any>): T {
  const adn = adnIndex.get(keyOf(worship)) ?? adnIndex.get(altKeyOf(worship));
  if (!adn || !worship.data) return worship;
  const men = Number(adn.newVisitors?.men) || 0;
  const women = Number(adn.newVisitors?.women) || 0;
  return {
    ...worship,
    data: {
      ...worship.data,
      newMembers: { men, women, blooms: 0, children: 0 },
      totalNewMembers: Number(adn.totalNewVisitors) || men + women,
      newcomersSource: 'adn',
    },
  };
}
