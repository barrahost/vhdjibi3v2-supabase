import type { ReactNode } from 'react';
import { CulteReportType } from '../../types/culteReport.types';
import { CulteReportFormValues, formatMoneyInput, moneyValue } from '../../utils/culteReportFormHelpers';
import { SONO_SECTIONS, sonoChoiceTone, visibleSonoPoints, type SonoChoice, type SonoSectionKey } from '../../lib/sonoReportFields';
import { HelpTip } from '../culteBrief/ui';

// Champs des rapports de culte des départements. Mêmes rubriques, même ordre et mêmes données que d'habitude :
// seuls les intitulés, les aides et le confort de saisie (pavé numérique, totaux, contrôles) ont été améliorés.

interface CulteReportFieldsProps {
  reportType: CulteReportType;
  values: CulteReportFormValues;
  onChange: <K extends keyof CulteReportFormValues>(key: K, value: CulteReportFormValues[K]) => void;
  /** Sono uniquement : n'affiche qu'une des 3 sections (utilise par la modale en etapes).
   * Omis = affiche les 3 sections d'un coup (ex: modale d'edition). */
  sonoSection?: 'before' | 'during' | 'after';
  /** Sono, toutes sections : masque « Après le culte » (sera complété plus tard) */
  sonoHideAfter?: boolean;
  /** Académie : classes proposées (ouvertes et pas encore rapportées pour ce culte) */
  academieClasses?: string[];
  /** Académie : message sous la classe (ex. « repris du rapport précédent ») */
  academieHint?: string;
  /** Sono : points « Avant le culte » repris du contrôle de préparation */
  sonoFromControl?: string[];
}

const inputCls = 'w-full px-3 py-2.5 border border-[#D8D1C4] rounded-[10px] bg-white text-base sm:text-sm focus:ring-[#0E4D3F] focus:border-[#0E4D3F]';
const labelCls = 'block text-sm font-medium text-gray-700 mb-1';

/** Selects the field's current content on focus so typing immediately replaces the default "0" instead of appending to it. */
function selectOnFocus(e: React.FocusEvent<HTMLInputElement>) {
  e.target.select();
}

const num = (v: string) => {
  const parsed = parseInt(v, 10);
  return Number.isNaN(parsed) ? 0 : parsed;
};

/** Rubrique : un titre, une phrase qui dit quoi saisir, puis les champs. */
function Section({ title, intro, help, children }: { title: string; intro?: string; help?: ReactNode; children: ReactNode }) {
  return (
    <fieldset className="border border-[#E7E1D6] rounded-2xl p-4 space-y-3 bg-white">
      <legend className="text-sm font-semibold text-[#1C2321] px-1">
        {title}
        {help && <span className="ml-1"><HelpTip>{help}</HelpTip></span>}
      </legend>
      {intro && <p className="text-xs text-[#5B6461] -mt-1">{intro}</p>}
      {children}
    </fieldset>
  );
}

/** Champ nombre : pavé numérique sur téléphone, le « 0 » est remplacé dès qu'on tape. */
function NumField({ label, value, onChange, hint }: { label: string; value: string; onChange: (e: React.ChangeEvent<HTMLInputElement>) => void; hint?: string }) {
  return (
    <label className="block">
      <span className={labelCls}>{label}</span>
      <input type="number" inputMode="numeric" min="0" onFocus={selectOnFocus} value={value} onChange={onChange} className={inputCls} />
      {hint && <span className="block mt-1 text-xs text-[#5B6461]">{hint}</span>}
    </label>
  );
}

/** Montant FCFA : pavé numérique, chiffres groupés par 3 pendant la saisie (« 1 250 000 »). */
function MoneyField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="block">
      <span className={labelCls}>{label}</span>
      <div className="relative">
        <input
          type="text"
          inputMode="numeric"
          autoComplete="off"
          onFocus={selectOnFocus}
          value={value}
          onChange={(e) => onChange(formatMoneyInput(e.target.value))}
          className={`${inputCls} pr-16`}
        />
        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-[#5B6461]">FCFA</span>
      </div>
    </label>
  );
}

function Total({ label, value, suffix }: { label: string; value: number; suffix?: string }) {
  return (
    <p className="flex items-center justify-between rounded-xl bg-[#E3EEE9]/60 px-3 py-2 text-sm text-[#0E4D3F]">
      <span>{label}</span>
      <strong className="text-base">
        {value.toLocaleString('fr-FR')}
        {suffix ? ` ${suffix}` : ''}
      </strong>
    </p>
  );
}

function Warning({ children }: { children: ReactNode }) {
  return <p className="rounded-xl bg-[#FBF1DC] px-3 py-2 text-sm text-[#8A5A0B]">{children}</p>;
}

const TONE_ON: Record<SonoChoice['tone'], string> = {
  good: 'bg-[#1E6B3F] border-[#1E6B3F] text-white',
  warn: 'bg-[#C8922A] border-[#C8922A] text-[#1C2321]',
  bad: 'bg-[#B42318] border-[#B42318] text-white',
};

/** Un point du rapport Sono : les réponses possibles en boutons, la réponse choisie bien visible. */
function ChoiceRow({ label, hint, choices, value, onChange }: { label: string; hint?: string; choices: SonoChoice[]; value: string; onChange: (v: string) => void }) {
  return (
    <div className="py-2.5 border-b border-[#EFEAE0] last:border-b-0" role="group" aria-label={label}>
      <p className="text-sm font-medium text-[#1C2321]">
        {label}
        {!value && <span className="ml-2 text-xs font-semibold text-[#8A5A0B]">À cocher</span>}
      </p>
      {hint && <p className="text-xs text-[#5B6461] mt-0.5">{hint}</p>}
      <div className="mt-2 flex flex-wrap gap-2">
        {choices.map((c) => {
          const on = value === c.value;
          return (
            <button
              key={c.value}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(c.value)}
              className={`min-h-[40px] px-4 rounded-xl border text-sm font-semibold transition-colors ${
                on ? TONE_ON[c.tone] : 'bg-white border-[#D8D1C4] text-[#3F4744] hover:border-[#0E4D3F]'
              }`}
            >
              {c.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function CulteReportFields({ reportType, values: v, onChange, sonoSection, sonoHideAfter, academieClasses, academieHint, sonoFromControl }: CulteReportFieldsProps) {
  const set = <K extends keyof CulteReportFormValues>(key: K) => (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
  ) => onChange(key, e.target.value as CulteReportFormValues[K]);

  if (reportType === 'worship') {
    // Total des participants : fidèles + enfants + B.O.S.S en service ; les Bloom (culte à part) n'y sont pas
    const participants = num(v.adultMen) + num(v.adultWomen) + num(v.childBoys) + num(v.childGirls) + num(v.servedMen) + num(v.servedWomen);
    return (
      <>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="block">
            <span className={labelCls}>Thème du message</span>
            <input type="text" value={v.messageTheme} onChange={set('messageTheme')} placeholder="ex : La grâce qui relève" className={inputCls} />
          </label>
          <label className="block">
            <span className={labelCls}>Source / référence du message</span>
            <input type="text" value={v.messageSource} onChange={set('messageSource')} placeholder="ex : Jean 3.16" className={inputCls} />
          </label>
        </div>
        <Section title="Présence" intro="Comptez chaque personne une seule fois : les fidèles d'un côté, les B.O.S.S en service de l'autre.">
          <div className="grid grid-cols-2 gap-3">
            <NumField label="Hommes" value={v.adultMen} onChange={set('adultMen')} hint="Fidèles, sans les B.O.S.S en service." />
            <NumField label="Femmes" value={v.adultWomen} onChange={set('adultWomen')} hint="Fidèles, sans les B.O.S.S en service." />
            <NumField label="Garçons" value={v.childBoys} onChange={set('childBoys')} hint="Chiffre transmis par l'Ecodim." />
            <NumField label="Filles" value={v.childGirls} onChange={set('childGirls')} hint="Chiffre transmis par l'Ecodim." />
            <NumField label="B.O.S.S hommes" value={v.servedMen} onChange={set('servedMen')} hint="Serviteurs en service à ce culte." />
            <NumField label="B.O.S.S femmes" value={v.servedWomen} onChange={set('servedWomen')} hint="Serviteurs en service à ce culte." />
          </div>
          <Total label="Total des participants" value={participants} />
          <NumField label="Bloom (culte à part)" value={v.blooms} onChange={set('blooms')} hint="Le culte Bloom se tient à part : il n'est pas compté dans le total ci-dessus." />
        </Section>
        <Section title="Conversions" intro="Toutes les personnes qui ont donné leur vie à Jésus pendant ce culte, nouveaux comme fidèles réguliers. Ce chiffre fait foi.">
          <div className="grid grid-cols-2 gap-3">
            <NumField label="Hommes" value={v.conversionMen} onChange={set('conversionMen')} />
            <NumField label="Femmes" value={v.conversionWomen} onChange={set('conversionWomen')} />
          </div>
        </Section>
        <Section
          title="Nouveaux venus (chiffre provisoire)"
          intro="Notez ce que vous avez constaté. Dès que l'ADN envoie son rapport pour ce culte, son chiffre remplace le vôtre : c'est lui qui fait foi pour les nouveaux."
        >
          <div className="grid grid-cols-2 gap-3">
            <NumField label="Hommes" value={v.newMemberMen} onChange={set('newMemberMen')} />
            <NumField label="Femmes" value={v.newMemberWomen} onChange={set('newMemberWomen')} />
          </div>
          <Total label="Total des nouveaux venus" value={num(v.newMemberMen) + num(v.newMemberWomen)} />
        </Section>
      </>
    );
  }

  if (reportType === 'adn') {
    const visitors = num(v.newVisitorMen) + num(v.newVisitorWomen);
    const join = num(v.wantsToJoinMen) + num(v.wantsToJoinWomen);
    const life = num(v.wantsLifeMen) + num(v.wantsLifeWomen);
    const undecided = Math.max(0, visitors - join);
    return (
      <>
        <Section title="Nouveaux visiteurs" intro="Les adultes venus pour la première fois et reçus par l'ADN à ce culte (les enfants ne sont pas comptés).">
          <div className="grid grid-cols-2 gap-3">
            <NumField label="Hommes" value={v.newVisitorMen} onChange={set('newVisitorMen')} />
            <NumField label="Femmes" value={v.newVisitorWomen} onChange={set('newVisitorWomen')} />
          </div>
          <Total label="Total des nouveaux visiteurs" value={visitors} />
        </Section>
        <Section title="Veulent rejoindre l'église" intro="Parmi ces nouveaux visiteurs, ceux qui veulent rejoindre l'église.">
          <div className="grid grid-cols-2 gap-3">
            <NumField label="Hommes" value={v.wantsToJoinMen} onChange={set('wantsToJoinMen')} />
            <NumField label="Femmes" value={v.wantsToJoinWomen} onChange={set('wantsToJoinWomen')} />
          </div>
          <Total label="Indécis (calculé : ne veulent pas encore rejoindre)" value={undecided} />
          {join > visitors && <Warning>Plus de personnes veulent rejoindre ({join}) qu'il n'y a de nouveaux visiteurs ({visitors}) : vérifiez les chiffres.</Warning>}
        </Section>
        <Section title="Ont donné leur vie à Jésus" intro="Parmi ces nouveaux visiteurs, qu'ils veuillent rejoindre l'église ou non (une même personne peut être comptée ici et dans « Veulent rejoindre »). Les conversions de tout le culte sont comptées par la Gestion des cultes.">
          <div className="grid grid-cols-2 gap-3">
            <NumField label="Hommes" value={v.wantsLifeMen} onChange={set('wantsLifeMen')} />
            <NumField label="Femmes" value={v.wantsLifeWomen} onChange={set('wantsLifeWomen')} />
          </div>
          {life > visitors && <Warning>Plus de décisions ({life}) que de nouveaux visiteurs ({visitors}) : vérifiez les chiffres.</Warning>}
        </Section>
      </>
    );
  }

  if (reportType === 'finance') {
    const total = moneyValue(v.tithes) + moneyValue(v.regularOfferings) + moneyValue(v.specialOfferings);
    const money = (key: 'tithes' | 'regularOfferings' | 'specialOfferings') => (val: string) => onChange(key, val);
    return (
      <>
        <Section title="Offrandes" intro="Les montants en francs CFA. Les espaces s'ajoutent tout seuls (ex. 1 250 000).">
          <MoneyField label="Dîmes" value={v.tithes} onChange={money('tithes')} />
          <MoneyField label="Offrandes régulières" value={v.regularOfferings} onChange={money('regularOfferings')} />
          <MoneyField label="Offrandes spéciales" value={v.specialOfferings} onChange={money('specialOfferings')} />
          {moneyValue(v.specialOfferings) > 0 && (
            <label className="block">
              <span className={labelCls}>Motif des offrandes spéciales</span>
              <input type="text" value={v.specialOfferingReason} onChange={set('specialOfferingReason')} placeholder="Ex. construction, action de grâce, mission…" className={inputCls} />
            </label>
          )}
          <Total label="Total" value={total} suffix="FCFA" />
        </Section>
        <Section title="Comptage (facultatif)" intro="Qui a compté l'argent ? Écrivez les noms, séparés par une virgule.">
          <label className="block">
            <span className={labelCls}>Compté par</span>
            <input type="text" value={v.countedBy} onChange={set('countedBy')} placeholder="Ex. Marie K., Jean A." className={inputCls} />
          </label>
        </Section>
      </>
    );
  }

  if (reportType === 'sainte_cene') {
    const painsLeft = num(v.painsPreparees) - num(v.painsDistribuees);
    const vinsLeft = num(v.vinsPreparees) - num(v.vinsDistribuees);
    return (
      <>
        <Section title="Sainte Cène" intro="Ce qui a été préparé, puis ce qui a été distribué : le reste se calcule tout seul.">
          <div className="grid grid-cols-2 gap-3">
            <NumField label="Morceaux de pain préparés" value={v.painsPreparees} onChange={set('painsPreparees')} />
            <NumField label="Mini-coupes préparées" value={v.vinsPreparees} onChange={set('vinsPreparees')} />
            <NumField label="Morceaux de pain distribués" value={v.painsDistribuees} onChange={set('painsDistribuees')} />
            <NumField label="Mini-coupes distribuées" value={v.vinsDistribuees} onChange={set('vinsDistribuees')} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Total label="Pain restant" value={painsLeft} />
            <Total label="Coupes restantes" value={vinsLeft} />
          </div>
          {(painsLeft < 0 || vinsLeft < 0) && <Warning>Plus de distribués que de préparés : corrigez les chiffres, sinon le rapport ne peut pas être envoyé.</Warning>}
        </Section>
        <Section title="Équipe (facultatif)" intro="Qui a servi la Sainte Cène ? Écrivez les noms, séparés par une virgule.">
          <label className="block">
            <span className={labelCls}>Servie par</span>
            <input type="text" value={v.servedBy} onChange={set('servedBy')} placeholder="Ex. Paul D., Ruth B." className={inputCls} />
          </label>
        </Section>
      </>
    );
  }


  if (reportType === 'sono') {
    const setPoint = (section: SonoSectionKey, key: string, value: string) =>
      onChange(section, { ...(v[section] as Record<string, string>), [key]: value } as CulteReportFormValues[typeof section]);

    const sectionBlock = (index: 0 | 1 | 2, extra?: ReactNode) => {
      const section = SONO_SECTIONS[index];
      const current = v[section.key] as Record<string, string>;
      return (
        <Section
          title={section.title}
          intro={section.intro}
        >
          <div>
            {visibleSonoPoints(section.key, v.sonoDuring).map((point) => {
              const problem = sonoChoiceTone(point.key, current[point.key]) === 'bad';
              return (
                <div key={point.key}>
                  <ChoiceRow
                    label={point.label}
                    hint={sonoFromControl?.includes(point.key) ? `${point.hint ? `${point.hint} ` : ''}Repris du contrôle de préparation : vérifiez.` : point.hint}
                    choices={point.choices}
                    value={current[point.key]}
                    onChange={(value) => setPoint(section.key, point.key, value)}
                  />
                  {problem && (
                    <label className="block pb-3">
                      <span className="block text-xs font-medium text-[#B42318] mb-1">Que s'est-il passé ? (obligatoire)</span>
                      <input
                        type="text"
                        value={v.sonoProblems[point.key] ?? ''}
                        onChange={(e) => onChange('sonoProblems', { ...v.sonoProblems, [point.key]: e.target.value })}
                        placeholder="Ex. micro HF 2 en panne, remplacé par le micro filaire"
                        className={inputCls}
                      />
                      <span className="block mt-1 text-xs text-[#5B6461]">Ce problème deviendra une action à suivre dans le plan d'actions.</span>
                    </label>
                  )}
                </div>
              );
            })}
            {section.key === 'sonoDuring' && v.sonoDuring.liveStreaming === 'NON' && (
              <p className="py-2 text-xs text-[#5B6461]">Pas de direct : la qualité du son et de la vidéo en ligne n'est pas demandée.</p>
            )}
          </div>
          {extra}
        </Section>
      );
    };

    const beforeBlock = sectionBlock(0);
    const duringBlock = sectionBlock(
      1,
      <label className="block">
        <span className={labelCls}>Autres problèmes techniques</span>
        <textarea
          rows={2}
          value={v.sonoDuring.technicalProblems}
          onChange={(e) => onChange('sonoDuring', { ...v.sonoDuring, technicalProblems: e.target.value })}
          placeholder="ex : coupure du micro du prédicateur vers 10h20 pendant 2 minutes"
          className={inputCls}
        />
        <span className="block mt-1 text-xs text-[#5B6461]">Un problème qui ne figure pas dans la liste ci-dessus. Laissez vide s'il n'y en a pas eu.</span>
      </label>
    );
    const afterBlock = (
      <>
        {sectionBlock(
          2,
          <label className="block">
            <span className={labelCls}>Heure de publication du replay audio</span>
            <input
              type="time"
              value={v.sonoAfter.audioReplayTime}
              onChange={(e) => onChange('sonoAfter', { ...v.sonoAfter, audioReplayTime: e.target.value })}
              className={inputCls}
            />
          </label>
        )}
        <label className="block">
          <span className={labelCls}>Observations générales</span>
          <textarea
            rows={3}
            value={v.generalObservations}
            onChange={set('generalObservations')}
            placeholder="ex : nouveau câble à prévoir pour la console ; bonne coordination avec la louange"
            className={inputCls}
          />
        </label>
      </>
    );

    if (sonoSection === 'before') return beforeBlock;
    if (sonoSection === 'during') return duringBlock;
    if (sonoSection === 'after') return afterBlock;
    return (
      <>
        {beforeBlock}
        {duringBlock}
        {!sonoHideAfter && afterBlock}
      </>
    );
  }

  if (reportType === 'academie') {
    const tooMany = num(v.presentStudents) > num(v.actualStudents);
    const LEVELS: SonoChoice[] = [
      { value: 'EXCELLENTE', label: 'Excellente', tone: 'good' },
      { value: 'BONNE', label: 'Bonne', tone: 'good' },
      { value: 'MOYENNE', label: 'Moyenne', tone: 'warn' },
      { value: 'FAIBLE', label: 'Faible', tone: 'bad' },
    ];
    const classes = academieClasses ?? ['Classe 1', 'Classe 2', 'Classe 3', 'Classe 4'];
    const classOptions = v.className && !classes.includes(v.className) ? [v.className, ...classes] : classes;
    return (
      <>
        <Section title="Classe" intro="Un rapport par classe. Choisissez la classe, puis le cours de ce jour.">
          <label className="block">
            <span className={labelCls}>Classe</span>
            <select value={v.className} onChange={(e) => onChange('className', e.target.value)} className={inputCls}>
              <option value="">-- Choisir la classe --</option>
              {classOptions.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            {academieHint && <span className="block mt-1 text-xs text-[#1E6B3F]">{academieHint}</span>}
          </label>
          <div className="grid grid-cols-2 gap-3">
            <NumField label="Étudiants inscrits" value={v.actualStudents} onChange={set('actualStudents')} />
            <NumField label="Étudiants présents" value={v.presentStudents} onChange={set('presentStudents')} />
          </div>
          {tooMany && <Warning>Plus de présents que d'inscrits : corrigez les chiffres, sinon le rapport ne peut pas être envoyé.</Warning>}
          <label className="block"><span className={labelCls}>Modérateur</span><input type="text" value={v.moderator} onChange={set('moderator')} className={inputCls} /></label>
          <label className="block"><span className={labelCls}>Cours du jour</span><input type="text" value={v.courseOfTheDay} onChange={set('courseOfTheDay')} className={inputCls} /></label>
        </Section>
        <Section title="Comment s'est passé le cours" intro="Choisissez une note, puis ajoutez un commentaire si besoin.">
          <ChoiceRow label="Ambiance spirituelle" choices={LEVELS} value={v.spiritualAtmosphereLevel} onChange={(val) => onChange('spiritualAtmosphereLevel', val)} />
          <label className="block pb-2"><span className={labelCls}>Commentaire (facultatif)</span><input type="text" value={v.spiritualAtmosphere} onChange={set('spiritualAtmosphere')} placeholder="ex : forte présence de Dieu, classe attentive" className={inputCls} /></label>
          <ChoiceRow label="Participation de la classe" choices={LEVELS} value={v.classParticipationLevel} onChange={(val) => onChange('classParticipationLevel', val)} />
          <label className="block"><span className={labelCls}>Commentaire (facultatif)</span><input type="text" value={v.classParticipation} onChange={set('classParticipation')} placeholder="ex : beaucoup de questions" className={inputCls} /></label>
        </Section>
        <Section title="Prochain cours" intro="Ces informations pré-rempliront le prochain rapport de cette classe.">
          <label className="block"><span className={labelCls}>Prochain cours</span><input type="text" value={v.nextCourse} onChange={set('nextCourse')} className={inputCls} /></label>
          <label className="block"><span className={labelCls}>Prochain modérateur</span><input type="text" value={v.nextModerator} onChange={set('nextModerator')} className={inputCls} /></label>
          <label className="block"><span className={labelCls}>Méditation à préparer</span><input type="text" value={v.nextMeditation} onChange={set('nextMeditation')} className={inputCls} /></label>
          <label className="block"><span className={labelCls}>Exercice à faire</span><input type="text" value={v.nextExercise} onChange={set('nextExercise')} className={inputCls} /></label>
        </Section>
      </>
    );
  }


  return null;
}
