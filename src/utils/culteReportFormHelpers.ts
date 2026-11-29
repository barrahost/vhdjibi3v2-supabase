import {
  CulteReportType,
  CulteReportData,
  WorshipReportData,
  AdnReportData,
  FinanceReportData,
  SainteCeneReportData,
  SonoReportData,
  AcademieReportData,
} from '../types/culteReport.types';
import { SONO_SECTIONS, sonoChoiceLabel, sonoChoiceTone, visibleSonoPoints } from '../lib/sonoReportFields';

export interface CulteReportFormValues {
  messageTheme: string;
  messageSource: string;
  speakerName: string;
  actualStart: string; actualEnd: string;
  adultMen: string; adultWomen: string; childBoys: string; childGirls: string;
  servedMen: string; servedWomen: string; blooms: string;
  conversionMen: string; conversionWomen: string;
  newMemberMen: string; newMemberWomen: string; newMemberBlooms: string; newMemberChildren: string;

  newVisitorMen: string; newVisitorWomen: string; undecided: string;
  wantsToJoinMen: string; wantsToJoinWomen: string; wantsLifeMen: string; wantsLifeWomen: string;

  tithes: string; regularOfferings: string; specialOfferings: string;
  specialOfferingReason: string; countedBy: string;

  painsPreparees: string; vinsPreparees: string; painsDistribuees: string; vinsDistribuees: string;
  servedBy: string;

  sonoBefore: Record<string, string>;
  sonoDuring: { proclamationLaunch: string; roomSoundQuality: string; liveStreaming: string; onlineSoundQuality: string; onlineVideoQuality: string; verseProjection: string; photoshootDuringService: string; technicalProblems: string };
  sonoAfter: { photoMasking: string; audioReplayPublication: string; audioReplayTime: string; fileArchiving: string };
  /** Sono : explication de chaque point en problème (clé du point → texte) */
  sonoProblems: Record<string, string>;
  /** Sono : « Après le culte » sera complété plus tard */
  sonoAfterPending: boolean;
  generalObservations: string;

  className: string; actualStudents: string; presentStudents: string; moderator: string;
  courseOfTheDay: string; spiritualAtmosphere: string; classParticipation: string;
  spiritualAtmosphereLevel: string; classParticipationLevel: string;
  nextCourse: string; nextModerator: string; nextMeditation: string; nextExercise: string;
}

function n(v: string): number {
  const parsed = parseInt(v, 10);
  return Number.isNaN(parsed) ? 0 : parsed;
}

/** Montant FCFA saisi avec ou sans espaces/points (« 1 250 000 », « 1.250.000 ») → 1250000. */
export function moneyValue(v: string | undefined | null): number {
  const digits = String(v ?? '').replace(/\D/g, '');
  return digits ? parseInt(digits, 10) : 0;
}

/** Affichage d'un montant pendant la saisie : chiffres groupés par 3 (« 1 250 000 »). */
export function formatMoneyInput(v: string): string {
  const digits = v.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
  return digits ? digits.replace(/\B(?=(\d{3})+(?!\d))/g, ' ') : '';
}

export function blankFormValues(): CulteReportFormValues {
  return {
    messageTheme: '', messageSource: '', speakerName: '', actualStart: '', actualEnd: '',
    adultMen: '0', adultWomen: '0', childBoys: '0', childGirls: '0',
    servedMen: '0', servedWomen: '0', blooms: '0',
    conversionMen: '0', conversionWomen: '0',
    newMemberMen: '0', newMemberWomen: '0', newMemberBlooms: '0', newMemberChildren: '0',

    newVisitorMen: '0', newVisitorWomen: '0', undecided: '0',
    wantsToJoinMen: '0', wantsToJoinWomen: '0', wantsLifeMen: '0', wantsLifeWomen: '0',

    tithes: '0', regularOfferings: '0', specialOfferings: '0',
    specialOfferingReason: '', countedBy: '',

    painsPreparees: '0', vinsPreparees: '0', painsDistribuees: '0', vinsDistribuees: '0',
    servedBy: '',

    // Points Sono : rien de coché d'avance, le responsable coche chaque point lui-même
    sonoBefore: {
      materialCheck: '', soundQualityTest: '', liveStreamingTest: '',
      onlineSoundTest: '', onlineVideoTest: '', photoEquipmentPrep: '',
    },
    sonoDuring: {
      proclamationLaunch: '', roomSoundQuality: '', liveStreaming: '',
      onlineSoundQuality: '', onlineVideoQuality: '', verseProjection: '', photoshootDuringService: '',
      technicalProblems: '',
    },
    sonoAfter: { photoMasking: '', audioReplayPublication: '', audioReplayTime: '', fileArchiving: '' },
    sonoProblems: {},
    sonoAfterPending: false,
    generalObservations: '',

    className: '', actualStudents: '0', presentStudents: '0', moderator: '',
    courseOfTheDay: '', spiritualAtmosphere: '', classParticipation: '',
    spiritualAtmosphereLevel: '', classParticipationLevel: '',
    nextCourse: '', nextModerator: '', nextMeditation: '', nextExercise: '',
  };
}

export function valuesFromExistingData(reportType: CulteReportType, data: CulteReportData): CulteReportFormValues {
  const blank = blankFormValues();
  switch (reportType) {
    case 'worship': {
      const d = data as WorshipReportData;
      return {
        ...blank,
        messageTheme: d.messageTheme || '', messageSource: d.messageSource || '', speakerName: d.speakerName || '',
        actualStart: d.actualStart || '', actualEnd: d.actualEnd || '',
        adultMen: String(d.attendance?.adults?.men ?? 0), adultWomen: String(d.attendance?.adults?.women ?? 0),
        childBoys: String(d.attendance?.children?.boys ?? 0), childGirls: String(d.attendance?.children?.girls ?? 0),
        servedMen: String(d.attendance?.served?.men ?? 0), servedWomen: String(d.attendance?.served?.women ?? 0),
        blooms: String(d.attendance?.blooms ?? 0),
        conversionMen: String(d.attendance?.conversions?.men ?? 0), conversionWomen: String(d.attendance?.conversions?.women ?? 0),
        newMemberMen: String(d.newMembers?.men ?? 0), newMemberWomen: String(d.newMembers?.women ?? 0),
        newMemberBlooms: String(d.newMembers?.blooms ?? 0), newMemberChildren: String(d.newMembers?.children ?? 0),
      };
    }
    case 'adn': {
      const d = data as AdnReportData;
      return {
        ...blank,
        newVisitorMen: String(d.newVisitors?.men ?? 0), newVisitorWomen: String(d.newVisitors?.women ?? 0),
        undecided: String(d.visitorDecisions?.undecided ?? 0),
        wantsToJoinMen: String(d.visitorDecisions?.wantsToJoin?.men ?? 0), wantsToJoinWomen: String(d.visitorDecisions?.wantsToJoin?.women ?? 0),
        wantsLifeMen: String(d.visitorDecisions?.wantsToGiveLifeToJesus?.men ?? 0), wantsLifeWomen: String(d.visitorDecisions?.wantsToGiveLifeToJesus?.women ?? 0),
      };
    }
    case 'finance': {
      const d = data as FinanceReportData;
      return {
        ...blank,
        tithes: formatMoneyInput(String(d.tithes ?? 0)) || '0', regularOfferings: formatMoneyInput(String(d.regularOfferings ?? 0)) || '0',
        specialOfferings: formatMoneyInput(String(d.specialOfferings ?? 0)) || '0',
        specialOfferingReason: d.specialOfferingReason ?? '', countedBy: d.countedBy ?? '',
      };
    }
    case 'sainte_cene': {
      const d = data as SainteCeneReportData;
      return {
        ...blank,
        painsPreparees: String(d.painsPreparees ?? 0), vinsPreparees: String(d.vinsPreparees ?? 0),
        painsDistribuees: String(d.painsDistribuees ?? 0), vinsDistribuees: String(d.vinsDistribuees ?? 0),
        servedBy: d.servedBy ?? '',
      };
    }
    case 'sono': {
      const d = data as SonoReportData;
      return {
        ...blank,
        sonoBefore: { ...blank.sonoBefore, ...(d.beforeService || {}) },
        sonoDuring: {
          ...blank.sonoDuring,
          ...Object.fromEntries(Object.entries(d.duringService || {}).map(([k, val]) => [k, val ?? ''])),
          technicalProblems: d.duringService?.technicalProblems || '',
        },
        sonoAfter: {
          photoMasking: d.afterService?.photoMasking || '', audioReplayPublication: d.afterService?.audioReplayPublication || '',
          audioReplayTime: d.afterService?.audioReplayTime || '', fileArchiving: d.afterService?.fileArchiving || '',
        },
        sonoProblems: { ...(d.problemNotes || {}) },
        sonoAfterPending: !!d.afterPending,
        generalObservations: d.generalObservations || '',
      };
    }
    case 'academie': {
      const d = data as AcademieReportData;
      return {
        ...blank,
        className: d.className || '', actualStudents: String(d.actualStudents ?? 0), presentStudents: String(d.presentStudents ?? 0),
        moderator: d.moderator || '', courseOfTheDay: d.courseOfTheDay || '', spiritualAtmosphere: d.spiritualAtmosphere || '',
        classParticipation: d.classParticipation || '', nextCourse: d.nextCourse || '', nextModerator: d.nextModerator || '',
        nextMeditation: d.nextMeditation || '', nextExercise: d.nextExercise || '',
        spiritualAtmosphereLevel: d.spiritualAtmosphereLevel || '', classParticipationLevel: d.classParticipationLevel || '',
      };
    }
    default:
      return blank;
  }
}

export function buildCulteReportData(reportType: CulteReportType, v: CulteReportFormValues): CulteReportData | null {
  switch (reportType) {
    case 'worship': {
      const data: WorshipReportData = {
        messageTheme: v.messageTheme, messageSource: v.messageSource, speakerName: v.speakerName || undefined,
        actualStart: v.actualStart || undefined, actualEnd: v.actualEnd || undefined,
        attendance: {
          adults: { men: n(v.adultMen), women: n(v.adultWomen) },
          children: { boys: n(v.childBoys), girls: n(v.childGirls) },
          served: { men: n(v.servedMen), women: n(v.servedWomen) },
          blooms: n(v.blooms),
          conversions: { men: n(v.conversionMen), women: n(v.conversionWomen) },
        },
        newMembers: {
          men: n(v.newMemberMen), women: n(v.newMemberWomen),
          blooms: n(v.newMemberBlooms), children: n(v.newMemberChildren),
        },
        totalParticipants: n(v.adultMen) + n(v.adultWomen) + n(v.childBoys) + n(v.childGirls) + n(v.servedMen) + n(v.servedWomen),
        // Nouveaux : adultes seulement (comme l'ADN, qui fait foi) ; ni Bloom ni enfants
        totalNewMembers: n(v.newMemberMen) + n(v.newMemberWomen),
      };
      return data;
    }
    case 'adn': {
      const data: AdnReportData = {
        newVisitors: { men: n(v.newVisitorMen), women: n(v.newVisitorWomen) },
        visitorDecisions: {
          // Indécis = nouveaux visiteurs qui ne veulent pas (encore) rejoindre l'église, même s'ils ont donné leur vie
          undecided: Math.max(0, n(v.newVisitorMen) + n(v.newVisitorWomen) - n(v.wantsToJoinMen) - n(v.wantsToJoinWomen)),
          wantsToJoin: { men: n(v.wantsToJoinMen), women: n(v.wantsToJoinWomen) },
          wantsToGiveLifeToJesus: { men: n(v.wantsLifeMen), women: n(v.wantsLifeWomen) },
        },
        totalNewVisitors: n(v.newVisitorMen) + n(v.newVisitorWomen),
        totalWantsToJoin: n(v.wantsToJoinMen) + n(v.wantsToJoinWomen),
        totalWantsToGiveLifeToJesus: n(v.wantsLifeMen) + n(v.wantsLifeWomen),
      };
      return data;
    }
    case 'finance': {
      const data: FinanceReportData = {
        tithes: moneyValue(v.tithes), regularOfferings: moneyValue(v.regularOfferings), specialOfferings: moneyValue(v.specialOfferings),
        totalFinances: moneyValue(v.tithes) + moneyValue(v.regularOfferings) + moneyValue(v.specialOfferings),
        specialOfferingReason: moneyValue(v.specialOfferings) > 0 ? v.specialOfferingReason.trim() || undefined : undefined,
        countedBy: v.countedBy.trim() || undefined,
      };
      return data;
    }
    case 'sainte_cene': {
      const data: SainteCeneReportData = {
        painsPreparees: n(v.painsPreparees), vinsPreparees: n(v.vinsPreparees),
        painsDistribuees: n(v.painsDistribuees), vinsDistribuees: n(v.vinsDistribuees),
        painsRestantes: n(v.painsPreparees) - n(v.painsDistribuees),
        vinsRestantes: n(v.vinsPreparees) - n(v.vinsDistribuees),
        servedBy: v.servedBy.trim() || undefined,
      };
      return data;
    }
    case 'sono': {
      const noLive = v.sonoDuring.liveStreaming === 'NON';
      const clean = (o: Record<string, string>) => Object.fromEntries(Object.entries(o).filter(([, val]) => val !== ''));
      const during = clean({ ...v.sonoDuring, ...(noLive ? { onlineSoundQuality: '', onlineVideoQuality: '' } : {}) });
      const after = v.sonoAfterPending ? {} : clean(v.sonoAfter);
      // On ne garde que les explications des points encore en problème
      const problemKeys = new Set(sonoProblemPoints(v).map((p) => p.key));
      const notes = Object.fromEntries(
        Object.entries(v.sonoProblems).filter(([k, text]) => problemKeys.has(k) && text.trim()).map(([k, text]) => [k, text.trim()])
      );
      const data: SonoReportData = {
        beforeService: v.sonoBefore as SonoReportData['beforeService'],
        duringService: during as SonoReportData['duringService'],
        afterService: after as SonoReportData['afterService'],
        problemNotes: Object.keys(notes).length ? notes : undefined,
        afterPending: v.sonoAfterPending || undefined,
        generalObservations: v.generalObservations || undefined,
      };
      return data;
    }
    case 'academie': {
      const data: AcademieReportData = {
        className: v.className, actualStudents: n(v.actualStudents), presentStudents: n(v.presentStudents),
        moderator: v.moderator, courseOfTheDay: v.courseOfTheDay, spiritualAtmosphere: v.spiritualAtmosphere,
        spiritualAtmosphereLevel: (v.spiritualAtmosphereLevel || undefined) as AcademieReportData['spiritualAtmosphereLevel'],
        classParticipationLevel: (v.classParticipationLevel || undefined) as AcademieReportData['classParticipationLevel'],
        classParticipation: v.classParticipation, nextCourse: v.nextCourse, nextModerator: v.nextModerator,
        nextMeditation: v.nextMeditation, nextExercise: v.nextExercise,
      };
      return data;
    }
    default:
      return null;
  }
}

// ── Aides au remplissage (formulaire des responsables et page « Rapport de culte ») ─────────────────

const pad2 = (n: number) => String(n).padStart(2, '0');
const isoDay = (d: Date) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

/** Cultes du plus récent au plus ancien ; le même jour, le 1er culte avant le 2e. */
export function sortReportEvents<T extends { serviceDate: string; meetingTypeName: string }>(events: T[]): T[] {
  return [...events].sort(
    (a, b) => b.serviceDate.localeCompare(a.serviceDate) || a.meetingTypeName.localeCompare(b.meetingTypeName, 'fr', { numeric: true })
  );
}

/** « Aujourd'hui — 1er Culte… », « Hier — … », sinon la date. */
export function reportEventLabel(ev: { serviceDate: string; meetingTypeName: string }, frDate: (iso: string) => string): string {
  const day = ev.serviceDate.slice(0, 10);
  const now = new Date();
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  const when = day === isoDay(now) ? `Aujourd'hui (${frDate(day)})` : day === isoDay(yesterday) ? `Hier (${frDate(day)})` : frDate(day);
  return `${when} — ${ev.meetingTypeName}`;
}

const NUMBER_FIELDS: Partial<Record<CulteReportType, (keyof CulteReportFormValues)[]>> = {
  worship: ['adultMen', 'adultWomen', 'childBoys', 'childGirls', 'servedMen', 'servedWomen'],
  adn: ['newVisitorMen', 'newVisitorWomen', 'wantsToJoinMen', 'wantsToJoinWomen', 'wantsLifeMen', 'wantsLifeWomen'],
  finance: ['tithes', 'regularOfferings', 'specialOfferings'],
  sainte_cene: ['painsPreparees', 'vinsPreparees', 'painsDistribuees', 'vinsDistribuees'],
  academie: ['actualStudents', 'presentStudents'],
};

/**
 * Oubli probable avant d'envoyer : tous les chiffres à 0, ou des points Sono sans réponse.
 * Renvoie la question à poser (la personne peut confirmer et continuer), ou null.
 */
export function reportGapWarning(
  reportType: CulteReportType,
  values: CulteReportFormValues,
  sonoSections: { key: 'sonoBefore' | 'sonoDuring' | 'sonoAfter'; title: string; points: { key: string }[] }[],
  onlySection?: 'sonoBefore' | 'sonoDuring' | 'sonoAfter'
): string | null {
  if (reportType === 'sono') {
    void sonoSections;
    const missing = sonoMissingPoints(values, null, onlySection);
    if (missing.length === 0) return null;
    return `${missing.length} point${missing.length > 1 ? 's' : ''} sans réponse (${missing.join(', ')}). Continuer quand même ?`;
  }
  const fields = NUMBER_FIELDS[reportType];
  if (!fields) return null;
  const allZero = fields.every((f) => !(moneyValue(values[f] as string) > 0));
  return allZero ? 'Tous les chiffres sont à 0. Est-ce bien le cas pour ce culte ? Sinon, revenez les saisir.' : null;
}

/** Points Sono pas encore cochés (libellés), pour une section ou pour tout le rapport. */
export function sonoMissingPoints(
  values: CulteReportFormValues,
  _sonoSections: unknown,
  onlySection?: 'sonoBefore' | 'sonoDuring' | 'sonoAfter'
): string[] {
  return SONO_SECTIONS
    .filter((s) => !onlySection || s.key === onlySection)
    .filter((s) => !(s.key === 'sonoAfter' && values.sonoAfterPending))
    .flatMap((s) =>
      visibleSonoPoints(s.key, values.sonoDuring)
        .filter((p) => !String((values[s.key] as Record<string, string>)?.[p.key] ?? '').trim())
        .map((p) => p.label)
    );
}

/** Points Sono en problème (réponse « rouge » : Pas OK, Problème, Mauvaise…), pour une section ou tout le rapport. */
export function sonoProblemPoints(
  values: CulteReportFormValues,
  onlySection?: 'sonoBefore' | 'sonoDuring' | 'sonoAfter'
): { key: string; label: string; answer: string; section: string }[] {
  return SONO_SECTIONS
    .filter((s) => !onlySection || s.key === onlySection)
    .filter((s) => !(s.key === 'sonoAfter' && values.sonoAfterPending))
    .flatMap((s) =>
      visibleSonoPoints(s.key, values.sonoDuring)
        .filter((p) => sonoChoiceTone(p.key, (values[s.key] as Record<string, string>)?.[p.key]) === 'bad')
        .map((p) => ({ key: p.key, label: p.label, answer: sonoChoiceLabel(p.key, (values[s.key] as Record<string, string>)?.[p.key]), section: s.title }))
    );
}

/** Points en problème sans explication (libellés). */
export function sonoProblemsWithoutNote(values: CulteReportFormValues, onlySection?: 'sonoBefore' | 'sonoDuring' | 'sonoAfter'): string[] {
  return sonoProblemPoints(values, onlySection).filter((p) => !values.sonoProblems[p.key]?.trim()).map((p) => p.label);
}

/** Une ligne par problème, pour le plan d'actions du débrief (« Sono — Qualité du son en ligne : Mauvaise. Coupure… »). */
export function sonoProblemActionLines(values: CulteReportFormValues, onlySection?: 'sonoBefore' | 'sonoDuring' | 'sonoAfter'): string[] {
  return sonoProblemPoints(values, onlySection).map((p) => {
    const note = values.sonoProblems[p.key]?.trim();
    return `Com & Sono — ${p.label} : ${p.answer}${note ? `. ${note}` : ''}`;
  });
}

/** Emmeraude : ce qui manque avant d'envoyer (motif des offrandes spéciales). « Compté par » reste facultatif. */
export function financeMissing(values: CulteReportFormValues): string | null {
  if (moneyValue(values.specialOfferings) > 0 && !values.specialOfferingReason.trim()) return 'Indiquez le motif des offrandes spéciales.';
  return null;
}

/**
 * Emmeraude : montant très éloigné de la moyenne des derniers rapports (zéro en trop ou oublié ?).
 * Compare chaque ligne à la moyenne des 8 derniers rapports où elle était renseignée.
 */
export function financeUnusualWarning(values: CulteReportFormValues, past: { data: unknown }[]): string | null {
  const recent = past.slice(0, 8).map((r) => (r.data ?? {}) as Partial<FinanceReportData>);
  const lines: { key: 'tithes' | 'regularOfferings' | 'specialOfferings'; label: string }[] = [
    { key: 'tithes', label: 'Dîmes' },
    { key: 'regularOfferings', label: 'Offrandes régulières' },
    { key: 'specialOfferings', label: 'Offrandes spéciales' },
  ];
  const fmt = (x: number) => Math.round(x).toLocaleString('fr-FR');
  const notes: string[] = [];
  for (const { key, label } of lines) {
    const history = recent.map((d) => Number(d[key]) || 0).filter((x) => x > 0);
    if (history.length < 3) continue;
    const avg = history.reduce((a, b) => a + b, 0) / history.length;
    const value = moneyValue(values[key]);
    if (value >= avg * 3) notes.push(`${label} : ${fmt(value)} FCFA, plus de 3 fois la moyenne habituelle (environ ${fmt(avg)} FCFA)`);
    else if (key !== 'specialOfferings' && value > 0 && value <= avg / 3) notes.push(`${label} : ${fmt(value)} FCFA, moins du tiers de la moyenne habituelle (environ ${fmt(avg)} FCFA)`);
  }
  if (notes.length === 0) return null;
  return `${notes.join(' ; ')}. Vérifiez qu'il n'y a pas un zéro en trop ou en moins. Le montant est-il correct ?`;
}

/** Sainte Cène : plus de distribués que de préparés → on bloque (erreur de saisie). */
export function sainteCeneError(values: CulteReportFormValues): string | null {
  const problems: string[] = [];
  if (n(values.painsDistribuees) > n(values.painsPreparees)) problems.push('morceaux de pain');
  if (n(values.vinsDistribuees) > n(values.vinsPreparees)) problems.push('mini-coupes');
  return problems.length
    ? `Plus de ${problems.join(' et de ')} distribués que de préparés : corrigez les chiffres avant de continuer.`
    : null;
}

/**
 * Cultes proposés pour la Sainte Cène : ceux du dimanche (matin ou après-midi),
 * plus une Sainte Cène de rupture de jeûne un autre jour.
 */
export function isSainteCeneEvent(ev: { serviceDate: string; meetingTypeName: string }): boolean {
  const day = new Date(`${ev.serviceDate.slice(0, 10)}T00:00:00`).getDay();
  return day === 0 || /je[uû]ne|rupture|sainte\s*c[eè]ne/i.test(ev.meetingTypeName);
}

/** Académie : ce qui empêche d'envoyer (classe non choisie, échelles, présents > inscrits). */
export function academieError(values: CulteReportFormValues): string | null {
  if (!values.className.trim()) return 'Choisissez la classe.';
  if (n(values.presentStudents) > n(values.actualStudents)) return 'Plus de présents que d\'inscrits : corrigez les chiffres avant de continuer.';
  if (!values.spiritualAtmosphereLevel || !values.classParticipationLevel) return 'Choisissez l\'ambiance spirituelle et la participation de la classe.';
  return null;
}

/** Académie : classes déjà rapportées pour ce culte (un rapport par classe). */
export function academieReportedClasses(reports: { eventId: string | null; data: unknown }[], eventId: string): Set<string> {
  return new Set(
    reports.filter((r) => r.eventId === eventId).map((r) => String((r.data as AcademieReportData)?.className ?? '').trim()).filter(Boolean)
  );
}
