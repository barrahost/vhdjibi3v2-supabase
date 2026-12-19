export type CulteReportType = 'worship' | 'adn' | 'finance' | 'sainte_cene' | 'sono' | 'academie';

export const CULTE_REPORT_TYPE_LABELS: Record<CulteReportType, string> = {
  worship: 'Culte (rapport général)',
  adn: 'ADN — Amis des Nouveaux',
  finance: 'Emmeraude',
  sainte_cene: 'Sainte Cène',
  sono: 'Communication & Sono',
  academie: "Académie d'Honneur",
};

export const DEPARTMENT_NAME_BY_REPORT_TYPE: Record<CulteReportType, string> = {
  worship: 'GESTION DES CULTES',
  adn: 'AMIS DES NOUVEAUX',
  finance: 'EMMERAUDE',
  sainte_cene: 'SAINTE CENE',
  sono: 'COM & SONO',
  academie: "ACADEMIE D'HONNEUR",
};

/** Normalise un nom de département pour une comparaison insensible à la casse et aux espaces. */
export function normalizeDeptName(name: string): string {
  return name.toUpperCase().trim().replace(/\s+/g, ' ');
}

export const DEPARTMENT_TO_REPORT_TYPE: Record<string, CulteReportType> = Object.fromEntries(
  (Object.entries(DEPARTMENT_NAME_BY_REPORT_TYPE) as [CulteReportType, string][]).map(([type, name]) => [name, type])
);

export const CULTE_REPORT_TYPE_COLORS: Record<CulteReportType, { header: string; accent: string; icon: string }> = {
  worship: { header: 'bg-[#0E4D3F]', accent: 'text-[#0E4D3F]', icon: 'text-[#0E4D3F]' },
  finance: { header: 'bg-[#C8922A]', accent: 'text-[#8A5A0B]', icon: 'text-[#C8922A]' },
  adn: { header: 'bg-indigo-600', accent: 'text-indigo-600', icon: 'text-indigo-600' },
  academie: { header: 'bg-purple-600', accent: 'text-purple-600', icon: 'text-purple-600' },
  sono: { header: 'bg-sky-600', accent: 'text-sky-600', icon: 'text-sky-600' },
  sainte_cene: { header: 'bg-rose-600', accent: 'text-rose-600', icon: 'text-rose-600' },
};

export interface GenderCount {
  men: number;
  women: number;
}

export interface WorshipReportData {
  messageTheme: string;
  messageSource: string;
  speakerId?: string;
  speakerName?: string;
  /** Heure réelle de début et de fin du culte (« HH:MM »). */
  actualStart?: string;
  actualEnd?: string;
  /** Direct YouTube de ce culte, repris des statistiques de l'appli au moment du rapport (lecture seule). */
  youtube?: { videoId: string; title: string; views: number; peakConcurrent: number | null; avgViewDurationSec: number | null; liveViews: number | null };
  attendance: {
    adults: GenderCount;
    children: { boys: number; girls: number };
    served: GenderCount;
    blooms: number;
    conversions: GenderCount;
  };
  newMembers: { men: number; women: number; blooms: number; children: number };
  totalParticipants: number;
  totalNewMembers: number;
}

export interface AdnReportData {
  newVisitors: GenderCount;
  visitorDecisions: {
    undecided: number;
    wantsToJoin: GenderCount;
    wantsToGiveLifeToJesus: GenderCount;
  };
  totalNewVisitors: number;
  totalWantsToJoin: number;
  totalWantsToGiveLifeToJesus: number;
}

export interface FinanceReportData {
  tithes: number;
  regularOfferings: number;
  specialOfferings: number;
  totalFinances: number;
  /** Motif des offrandes spéciales (construction, action de grâce…) */
  specialOfferingReason?: string;
  /** Personnes qui ont compté l'argent */
  countedBy?: string;
}

export interface SainteCeneReportData {
  painsPreparees: number;
  vinsPreparees: number;
  painsDistribuees: number;
  vinsDistribuees: number;
  painsRestantes: number;
  vinsRestantes: number;
  /** Équipe qui a servi la Sainte Cène (facultatif) */
  servedBy?: string;
}

export type SonoOkNok = 'OK' | 'NOK';

export interface SonoReportData {
  beforeService: {
    materialCheck: SonoOkNok;
    soundQualityTest: SonoOkNok;
    liveStreamingTest: SonoOkNok;
    onlineSoundTest: SonoOkNok;
    onlineVideoTest: SonoOkNok;
    photoEquipmentPrep: SonoOkNok;
  };
  duringService: {
    proclamationLaunch: 'OK' | 'PROBLEME';
    roomSoundQuality: 'SATISFAISANT' | 'NON_SATISFAISANT';
    liveStreaming: 'OUI' | 'NON';
    /** Absents quand le culte n'a pas été diffusé en direct */
    onlineSoundQuality?: 'BONNE' | 'MOYENNE' | 'MAUVAISE';
    onlineVideoQuality?: 'BONNE' | 'MOYENNE' | 'MAUVAISE';
    verseProjection?: 'A_TEMPS' | 'LEGER_RETARD' | 'EN_RETARD';
    photoshootDuringService: 'OUI' | 'NON';
    technicalProblems?: string;
  };
  afterService: {
    /** Anciens rapports seulement (point retiré) */
    servantsPhotos?: 'OUI' | 'NON';
    photoMasking?: 'EFFECTUEE' | 'NON_EFFECTUEE';
    audioReplayPublication?: SonoOkNok;
    audioReplayTime?: string;
    /** Anciens rapports seulement (point retiré) */
    videoReplayPublication?: 'OK' | 'EN_COURS' | 'NOK';
    fileArchiving?: 'OK' | 'PARTIEL' | 'NOK';
  };
  /** Explication donnée pour chaque point en problème (clé du point → ce qui s'est passé) */
  problemNotes?: Record<string, string>;
  /** « Après le culte » pas encore rempli : le rapport a été envoyé le jour même, à compléter plus tard */
  afterPending?: boolean;
  generalObservations?: string;
}

export type AcademieLevel = 'EXCELLENTE' | 'BONNE' | 'MOYENNE' | 'FAIBLE';

export const ACADEMIE_LEVEL_LABELS: Record<AcademieLevel, string> = { EXCELLENTE: 'Excellente', BONNE: 'Bonne', MOYENNE: 'Moyenne', FAIBLE: 'Faible' };

export interface AcademieReportData {
  className: string;
  actualStudents: number;
  presentStudents: number;
  moderator: string;
  courseOfTheDay: string;
  /** Commentaire libre (ancien champ texte) */
  spiritualAtmosphere: string;
  classParticipation: string;
  /** Échelle : EXCELLENTE | BONNE | MOYENNE | FAIBLE */
  spiritualAtmosphereLevel?: AcademieLevel;
  classParticipationLevel?: AcademieLevel;
  nextCourse: string;
  nextModerator: string;
  nextMeditation: string;
  nextExercise: string;
}

export type CulteReportData =
  | WorshipReportData
  | AdnReportData
  | FinanceReportData
  | SainteCeneReportData
  | SonoReportData
  | AcademieReportData;

export interface CulteReport {
  id: string;
  churchId: string;
  reportType: CulteReportType;
  departmentId: string | null;
  departmentName: string;
  worshipReportId: string | null;
  eventId: string | null;
  serviceDate: string;
  meetingTypeId: string | null;
  meetingTypeName: string | null;
  submittedBy: string | null;
  submittedByName: string;
  data: CulteReportData;
  notes: string | null;
  needsNotes: string | null;
  legacyFirestoreId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CulteReportMeetingType {
  id: string;
  churchId: string;
  name: string;
  description?: string;
  /** Départements (types de rapport) autorisés à rapporter sur ce type de rencontre.
   *  null ou vide = tous les départements. */
  eligibleReportTypes?: CulteReportType[] | null;
}

/** Ce type de rencontre est-il proposé au département `reportType` ?
 *  Règles : éligibilité vide/nulle = tous ; nom de rencontre inconnu
 *  (type personnalisé, non configuré) = tous. */
export function isMeetingTypeEligible(
  meetingTypes: CulteReportMeetingType[],
  meetingTypeName: string,
  reportType: CulteReportType
): boolean {
  const target = normalizeDeptName(meetingTypeName || '');
  const mt = meetingTypes.find((m) => normalizeDeptName(m.name) === target);
  if (!mt || !mt.eligibleReportTypes || mt.eligibleReportTypes.length === 0) return true;
  return mt.eligibleReportTypes.includes(reportType);
}

export interface CulteReportSpeaker {
  id: string;
  churchId: string;
  name: string;
  description?: string;
}

export type CulteNeedPriority = 'low' | 'medium' | 'high';

export interface CulteNeed {
  id: string;
  churchId: string;
  culteReportId: string | null;
  departmentName: string;
  description: string;
  priority: CulteNeedPriority;
  isAddressed: boolean;
  addressedBy: string | null;
  addressedAt: string | null;
  createdAt: string;
}

/** Un culte/evenement partage entre tous les departements (worship inclus) -- decouple des
 * rapports eux-memes pour qu'aucun departement n'ait a attendre qu'un autre soumette en premier. */
export interface CulteEvent {
  id: string;
  churchId: string;
  serviceDate: string;
  meetingTypeName: string;
  createdAt: string;
  /** Culte exceptionnel : horaire de ce jour-là (HH:MM), à la place de celui du programme récurrent. */
  startTimeOverride?: string | null;
  endTimeOverride?: string | null;
  /** Culte annulé (ex. culte unique ce jour-là) : il disparaît des rapports à faire, rappels et débriefs. */
  cancelled?: boolean;
  cancelReason?: string | null;
}

/** 0 = dimanche ... 6 = samedi (convention JS Date.getDay()). */
export type DayOfWeek = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export const DAY_OF_WEEK_LABELS: Record<DayOfWeek, string> = {
  0: 'Dimanche',
  1: 'Lundi',
  2: 'Mardi',
  3: 'Mercredi',
  4: 'Jeudi',
  5: 'Vendredi',
  6: 'Samedi',
};

/** Programme recurrent (ex: "Rendez-Vous des Champions" tous les mercredis) -- genere
 * automatiquement les culte_events du jour a l'ouverture du formulaire de rapport. */
export interface CulteRecurringSchedule {
  id: string;
  churchId: string;
  meetingTypeName: string;
  dayOfWeek: DayOfWeek;
  isActive: boolean;
  /** Heure de debut (HH:MM:SS), optionnelle -- utilisee pour les liens de reception d'ames ADN. */
  startTime: string | null;
  /** Heure de fin (HH:MM:SS), optionnelle -- fenetre « point entre les cultes » du brief/debrief. */
  endTime: string | null;
  /** Brief, controle de preparation et debrief actives pour ce rendez-vous (module « Cultes »). */
  briefEnabled: boolean;
}
