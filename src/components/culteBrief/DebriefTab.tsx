import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CheckCircle2, ChevronDown, ChevronRight, Plus } from 'lucide-react';
import { AmosAvatar } from '../assistant/AmosAvatar';
import toast from 'react-hot-toast';
import { DEBRIEF_QUESTIONS } from '../../data/culteGuide';
import { addDaysISO, formatDateFr, formatDayFr, shortServiceLabel, todayISO } from '../../lib/culteTiming';
import { synthesizeDebrief, type DebriefSynthesis, type SuggestedAction } from '../../services/assistant.service';
import { ASSISTANT_NAME } from '../../lib/assistant';
import { DebriefSynthesisModal } from './DebriefSynthesisModal';
import { CulteMeetingService, CulteRunSheetService } from '../../services/culteBrief.service';
import { plannedFromBrief } from '../../lib/timingSheet';
import type { BriefContent } from '../../types/culteBrief.types';
import { CulteActionService } from '../../services/culteAction.service';
import { CulteChecklistService } from '../../services/culteChecklist.service';
import { blankDebriefSheet, CulteDebriefService, isDebriefSheetEmpty, type DebriefSheetValues } from '../../services/culteDebrief.service';
import { CulteDirectory, type DirectoryDepartment } from '../../services/culteDirectory.service';
import {
  actionTitle,
  isActionClosed,
  type ChecklistItem,
  type CulteAction,
  type CulteMeeting,
  type DebriefContent,
  type DepartmentDebrief,
} from '../../types/culteBrief.types';
import { ActionEditorModal, type ActionDraft } from './ActionEditorModal';
import { DebriefSheetFields } from './DebriefSheetFields';
import ReportsReceivedCard from './ReportsReceivedCard';
import type { CockpitTabProps } from './tabTypes';
import { Card, CardHeader, EmptyState, FieldLabel, HelpTip, Pill, Spinner, StepGuide, inputCls, labelCls, primaryBtn, secondaryBtn } from './ui';

const toValues = (sheet?: DepartmentDebrief | null): DebriefSheetValues =>
  sheet
    ? { positives: sheet.positives, difficulties: sheet.difficulties, causes: sheet.causes, needs: sheet.needs, solutions: sheet.solutions }
    : blankDebriefSheet();

export function DebriefTab({ event, access, onChanged, active = true, onDirtyChange }: CockpitTabProps) {
  const [loading, setLoading] = useState(true);
  const [meeting, setMeeting] = useState<CulteMeeting<DebriefContent> | null>(null);
  const [general, setGeneral] = useState<DebriefContent>({});
  const [generalDirty, setGeneralDirty] = useState(false);
  // « Qu'est-ce qui était prévu ? » pré-rempli depuis le brief (à vérifier)
  const [plannedPrefilled, setPlannedFromBrief] = useState(false);
  // Champs du débrief général modifiés ici : seuls ceux-là sont enregistrés, par-dessus la dernière version du serveur
  const dirtyGeneralFields = useRef<Set<keyof DebriefContent>>(new Set());
  const generalDirtyRef = useRef(false);
  const dirtyRef = useRef(false);
  const loadedFor = useRef<string | null>(null);
  const editGeneral = (key: keyof DebriefContent, value: string) => {
    setGeneral((prev) => ({ ...prev, [key]: value }));
    dirtyGeneralFields.current.add(key);
    generalDirtyRef.current = true;
    setGeneralDirty(true);
  };
  const [sheets, setSheets] = useState<DepartmentDebrief[]>([]);
  const [forms, setForms] = useState<Record<string, DebriefSheetValues>>({});
  const [items, setItems] = useState<ChecklistItem[]>([]);
  const [actions, setActions] = useState<CulteAction[]>([]);
  const [departments, setDepartments] = useState<DirectoryDepartment[]>([]);
  const [involvementConfigured, setInvolvementConfigured] = useState(false);
  const [extraDepartments, setExtraDepartments] = useState<string[]>([]);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState<string | null>(null);
  const [actionEditor, setActionEditor] = useState<{ action?: CulteAction; draft?: ActionDraft } | null>(null);
  // Synthèse proposée par l'assistant IA (relue avant d'être gardée)
  const [synthesis, setSynthesis] = useState<DebriefSynthesis | null>(null);
  const [synthesizing, setSynthesizing] = useState(false);
  // Arrivée depuis « Mon débrief » : la fiche du département demandé est ouverte et amenée à l'écran
  const [searchParams] = useSearchParams();
  const requestedDepartment = searchParams.get('departement');
  const scrolledTo = useRef<string | null>(null);

  const actor = useMemo(() => ({ id: access.userId, name: access.userName }), [access.userId, access.userName]);
  const { canManageAction } = access;

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [debriefMeeting, sheetList, checklist, actionList, depts, briefMeeting, runSheet] = await Promise.all([
        CulteMeetingService.get<DebriefContent>(event.id, 'debrief'),
        CulteDebriefService.list(event.id),
        CulteChecklistService.list(event.id),
        CulteActionService.list({ eventId: event.id, scope: 'all' }),
        CulteDirectory.departments(),
        CulteMeetingService.get<BriefContent>(event.id, 'brief').catch(() => null),
        CulteRunSheetService.list(event.id).catch(() => []),
      ]);
      setInvolvementConfigured(await CulteDirectory.isInvolvementConfigured());
      setMeeting(debriefMeeting);
      // Une saisie en cours dans le débrief général n'est jamais remplacée par une actualisation
      if (!generalDirtyRef.current) {
        const content = { ...(debriefMeeting?.content ?? {}) };
        // « Qu'est-ce qui était prévu ? » : repris du brief tant que personne ne l'a rempli (enregistré avec le reste)
        const planned = !content.planned?.trim() ? plannedFromBrief(briefMeeting?.content, runSheet, event) : '';
        if (planned) {
          content.planned = planned;
          dirtyGeneralFields.current.add('planned');
        }
        setPlannedFromBrief(!!planned);
        setGeneral(content);
      }
      setSheets(sheetList);
      setForms((prev) => {
        const next: Record<string, DebriefSheetValues> = {};
        sheetList.forEach((s) => (next[s.departmentName] = prev[s.departmentName] ?? toValues(s)));
        return { ...next, ...Object.fromEntries(Object.entries(prev).filter(([name]) => !(name in next))) };
      });
      setItems(checklist);
      setActions(actionList.filter((a) => canManageAction(a)));
      setDepartments(depts);
    } catch (error) {
      console.error('Error loading debrief:', error);
      if (!silent) toast.error('Erreur lors du chargement du débrief');
    } finally {
      setLoading(false);
    }
  }, [event.id, canManageAction]);

  // Chargement à l'ouverture et à chaque changement de culte ; au retour sur l'onglet, mise à jour discrète
  useEffect(() => {
    if (!active) return;
    const sameEvent = loadedFor.current === event.id;
    if (!sameEvent) {
      dirtyGeneralFields.current = new Set();
      generalDirtyRef.current = false;
      setGeneralDirty(false);
      setForms({});
    }
    load(sameEvent);
    loadedFor.current = event.id;
  }, [active, event.id, load]);

  const departmentNames = useMemo(() => {
    const names = new Set<string>([
      ...sheets.map((s) => s.departmentName),
      ...items.map((i) => i.departmentName),
      // Ses départements, seulement s'ils sont concernés par le brief et le débrief
      ...departments.filter((d) => d.involved && access.canViewDepartment(d.id)).map((d) => d.name),
      // Direction du culte : tous les départements concernés apparaissent d'office (fiche remplie ou non)
      ...(access.isManager && involvementConfigured ? departments.filter((d) => d.involved).map((d) => d.name) : []),
      ...extraDepartments,
    ]);
    const idOf = (name: string) => departments.find((d) => d.name === name)?.id ?? null;
    return Array.from(names).sort((a, b) => {
      const ea = access.canEditDepartment(idOf(a)) ? 0 : 1;
      const eb = access.canEditDepartment(idOf(b)) ? 0 : 1;
      return ea - eb || a.localeCompare(b, 'fr');
    });
  }, [sheets, items, departments, extraDepartments, access, involvementConfigured]);

  const saveGeneral = async (status?: 'done' | 'draft') => {
    setSaving('general');
    try {
      const patch = Object.fromEntries(Array.from(dirtyGeneralFields.current).map((key) => [key, general[key] ?? '']));
      await CulteMeetingService.savePatch<DebriefContent>(event.id, 'debrief', patch, actor, status);
      dirtyGeneralFields.current = new Set();
      generalDirtyRef.current = false;
      setGeneralDirty(false);
      toast.success(status === 'done' ? 'Débrief clôturé : le contrôle du culte est figé' : status === 'draft' ? 'Débrief rouvert' : 'Débrief enregistré');
      await load(true);
      onChanged?.();
    } catch (error: any) {
      toast.error(error?.message || "Erreur lors de l'enregistrement");
    } finally {
      setSaving(null);
    }
  };

  const saveSheet = async (name: string) => {
    const values = forms[name] ?? blankDebriefSheet();
    const department = departments.find((d) => d.name === name);
    setSaving(name);
    try {
      const previousNeeds = sheets.find((s) => s.departmentName === name)?.needs ?? '';
      await CulteDebriefService.save(event.id, { id: department?.id, name }, values, actor);
      const created = await CulteActionService.createNeedsFromLines(
        { eventId: event.id, departmentName: name, text: values.needs, previousText: previousNeeds },
        actor
      );
      toast.success(created > 0 ? `Fiche enregistrée — ${created} action(s) ajoutée(s) au plan` : 'Fiche enregistrée');
      // La fiche enregistrée (champs nettoyés des espaces) devient la référence : sinon elle resterait « non enregistrée »
      setForms((prev) => {
        const next = { ...prev };
        delete next[name];
        return next;
      });
      await load(true);
      onChanged?.();
    } catch (error: any) {
      toast.error(error?.message || "Erreur lors de l'enregistrement de la fiche");
    } finally {
      setSaving(null);
    }
  };

  // Saisie non enregistrée : débrief général, ou fiche d'un département modifiée par rapport à la dernière version enregistrée
  const sheetsDirty = Object.entries(forms).some(([name, values]) => {
    const saved = toValues(sheets.find((s) => s.departmentName === name));
    return JSON.stringify(values) !== JSON.stringify(saved);
  });
  const hasUnsaved = generalDirty || sheetsDirty;
  dirtyRef.current = hasUnsaved;
  useEffect(() => {
    onDirtyChange?.(hasUnsaved);
  }, [hasUnsaved, onDirtyChange]);

  // ── Synthèse par l'assistant : les fiches et le contrôle → proposition de débrief général et d'actions
  const filledSheets = sheets.filter((s) => !isDebriefSheetEmpty(toValues(s)));
  const nokForSynthesis = items.filter((i) => i.status === 'nok');
  const canSynthesize = filledSheets.length > 0 || nokForSynthesis.length > 0;

  const prepareSynthesis = async () => {
    if (!access.userId) return;
    setSynthesizing(true);
    try {
      const brief = await CulteMeetingService.get<{ theme?: string }>(event.id, 'brief').catch(() => null);
      const result = await synthesizeDebrief(access.userId, {
        culte: event.singleService ? 'Culte unique' : `${shortServiceLabel(event.meetingTypeName)} (${event.meetingTypeName})`,
        date: formatDayFr(event.serviceDate),
        theme: brief?.content?.theme || undefined,
        departments: departments.map((d) => d.name),
        sheets: filledSheets.map((s) => ({
          departmentName: s.departmentName,
          positives: s.positives,
          difficulties: s.difficulties,
          causes: s.causes,
          needs: s.needs,
          solutions: s.solutions,
        })),
        nok: nokForSynthesis.map((i) => ({ departmentName: i.departmentName, task: i.task, observation: i.observation })),
        actions: actions.filter((a) => !isActionClosed(a.status)).map((a) => ({ departmentName: a.departmentName, text: actionTitle(a) })),
      });
      setSynthesis(result);
    } catch (error: any) {
      toast.error(error?.message || "La synthèse n'a pas pu être préparée.");
    } finally {
      setSynthesizing(false);
    }
  };

  /** Échéance d'une action proposée : n jours après le culte, jamais dans le passé. */
  const dueDateFor = (days: number) => {
    const n = days > 0 ? days : 7;
    const fromEvent = addDaysISO(event.serviceDate, n);
    return fromEvent >= todayISO() ? fromEvent : addDaysISO(todayISO(), n);
  };

  const applySynthesis = async (fields: Partial<DebriefContent>, chosen: SuggestedAction[]) => {
    (Object.entries(fields) as [keyof DebriefContent, string][]).forEach(([key, value]) => editGeneral(key, value));
    let created = 0;
    for (const a of chosen) {
      try {
        await CulteActionService.create(
          {
            eventId: event.id,
            source: 'debrief',
            departmentName: a.departmentName,
            description: (a.description || a.decision).trim(),
            decision: a.decision?.trim() || null,
            dueDate: dueDateFor(a.dueInDays),
            priority: a.priority,
            needsArbitration: a.needsArbitration,
          },
          actor
        );
        created += 1;
      } catch (error) {
        console.error('Action proposée non créée :', error);
      }
    }
    setSynthesis(null);
    if (created > 0) {
      await load(true);
      onChanged?.();
    }
    const parts = [
      Object.keys(fields).length > 0 ? 'Réponses ajoutées au débrief général : relisez puis « Enregistrer »' : '',
      created > 0 ? `${created} action(s) ajoutée(s) au plan` : '',
    ].filter(Boolean);
    toast.success(parts.join(' — ') || 'Rien n’a été gardé', { duration: 6000 });
    if (created < chosen.length) toast.error(`${chosen.length - created} action(s) n'ont pas pu être ajoutées.`);
  };

  const arbitration = actions.filter((a) => a.needsArbitration && !isActionClosed(a.status));
  const isClosed = meeting?.status === 'done';
  const hasGeneral = Object.values(general).some((v) => v?.trim());

  if (loading) return <Spinner />;

  const guideSteps = access.isManager
    ? [
        <>Chaque département remplit <strong>sa fiche</strong> plus bas (ou vous l'ouvrez avec « Ouvrir la fiche d'un autre département »).</>,
        <>Pendant la réunion, répondez aux <strong>6 questions du débrief général</strong>, puis « Enregistrer ».</>,
        <>Chaque décision à suivre devient une <strong>action</strong> (avec un responsable et une date) : bouton « Ajouter une décision » dans la fiche du département.</>,
        <>Quand tout est dit, appuyez sur <strong>« Clôturer le débrief »</strong>.</>,
      ]
    : [
        <>Ouvrez la fiche de <strong>votre département</strong> ci-dessous (elle est déjà ouverte si elle n'est pas remplie).</>,
        <>Répondez aux questions : ce qui a bien marché, ce qui n'a pas marché, pourquoi, vos besoins, vos propositions.</>,
        <>Dans « Besoins », écrivez <strong>un besoin par ligne</strong> : chacun devient une action suivie dans le plan d'actions.</>,
        <>Appuyez sur <strong>« Enregistrer la fiche »</strong>. Vous pouvez la compléter plus tard.</>,
      ];

  return (
    <div className="space-y-4">
      <StepGuide storageKey={access.isManager ? 'debrief-direction' : 'debrief-departement'} steps={guideSteps} />
      {access.isManager && <ReportsReceivedCard eventId={event.id} />}
      {/* Débrief général : la direction fait le tour des 6 questions */}
      {(access.isManager || hasGeneral) && (
        <Card>
          <CardHeader
            title="Débrief général du culte"
            subtitle="Les mêmes questions pour tous, pour passer de ce qui s'est passé à ce que nous décidons"
            action={isClosed ? <Pill tone="green"><CheckCircle2 className="w-3 h-3" /> Clôturé</Pill> : <Pill tone="amber">En cours</Pill>}
          />
          <div className="px-4 pb-4 space-y-3">
            {access.isManager && !isClosed && (
              <div className="rounded-xl border border-[#0E4D3F]/20 bg-[#E3EEE9]/50 p-3 space-y-2" data-testid="debrief-synthesis-cta">
                <button type="button" onClick={prepareSynthesis} disabled={synthesizing || !canSynthesize} className={secondaryBtn}>
                  <AmosAvatar size={20} />
                  {synthesizing ? `${ASSISTANT_NAME} lit les fiches…` : `Préparer la synthèse avec ${ASSISTANT_NAME}`}
                </button>
                <p className="text-xs text-[#3F4744]">
                  {canSynthesize
                    ? `${ASSISTANT_NAME} lit les ${filledSheets.length} fiche(s) de débrief et le contrôle, puis propose les réponses et des actions. Vous relisez avant de garder quoi que ce soit.`
                    : 'Disponible dès qu’une fiche de département est remplie (ou qu’un point du contrôle est non OK).'}
                </p>
              </div>
            )}
            {DEBRIEF_QUESTIONS.map((q) => (
              <div key={q.key}>
                {access.isManager ? (
                  <FieldLabel htmlFor={`general-${q.key}`} help={q.help}>{q.label}</FieldLabel>
                ) : (
                  <p className={labelCls}>{q.label}</p>
                )}
                {access.isManager ? (
                  <>
                  <textarea
                    id={`general-${q.key}`}
                    rows={q.key === 'planned' && plannedPrefilled ? 5 : 2}
                    value={general[q.key] ?? ''}
                    onChange={(e) => editGeneral(q.key, e.target.value)}
                    placeholder={q.placeholder}
                    className={inputCls}
                  />
                  {q.key === 'planned' && plannedPrefilled && (
                    <p className="mt-1 text-xs text-[#1E6B3F]" data-testid="planned-from-brief">Repris du brief : vérifiez et complétez si besoin.</p>
                  )}
                  </>
                ) : (
                  <p className="text-sm text-gray-800 whitespace-pre-line">{general[q.key] || '—'}</p>
                )}
              </div>
            ))}

            {access.isManager ? (
              <>
                <div>
                  <FieldLabel htmlFor="general-arbitration" help="Ce que l'équipe ne peut pas trancher seule et qui doit remonter au pasteur ou à la direction (budget, changement de programme, personnes…).">Points nécessitant un arbitrage</FieldLabel>
                  <textarea id="general-arbitration" rows={2} value={general.arbitration ?? ''} onChange={(e) => editGeneral('arbitration', e.target.value)} placeholder="ex : achat de 4 micros HF — à valider par le pasteur" className={inputCls} />
                </div>
                <div>
                  <FieldLabel htmlFor="general-conclusion" help="Le mot de la fin : ce que chacun retient et l'encouragement pour le prochain culte.">Conclusion</FieldLabel>
                  <textarea id="general-conclusion" rows={2} value={general.conclusion ?? ''} onChange={(e) => editGeneral('conclusion', e.target.value)} placeholder="ex : beau culte, priorité au respect des horaires dimanche prochain" className={inputCls} />
                </div>
                <div className="flex flex-wrap gap-2 pt-1">
                  <button type="button" onClick={() => saveGeneral()} disabled={saving === 'general' || !generalDirty} className={secondaryBtn}>
                    Enregistrer
                  </button>
                  {isClosed ? (
                    <button type="button" onClick={() => saveGeneral('draft')} disabled={saving === 'general'} className={secondaryBtn}>Rouvrir le débrief</button>
                  ) : (
                    <button type="button" onClick={() => saveGeneral('done')} disabled={saving === 'general'} className={primaryBtn}>Clôturer le débrief</button>
                  )}
                </div>
                <p className="text-xs text-gray-500">
                  « Enregistrer » garde vos réponses pour plus tard. « Clôturer » indique que le culte est terminé : le contrôle est alors figé, seules les actions continuent d'être suivies. « Rouvrir » permet de corriger.
                </p>
              </>
            ) : (
              <>
                {general.arbitration?.trim() && (
                  <div>
                    <p className={labelCls}>Points nécessitant un arbitrage</p>
                    <p className="text-sm text-gray-800 whitespace-pre-line">{general.arbitration}</p>
                  </div>
                )}
                {general.conclusion?.trim() && (
                  <div>
                    <p className={labelCls}>Conclusion</p>
                    <p className="text-sm text-gray-800 whitespace-pre-line">{general.conclusion}</p>
                  </div>
                )}
              </>
            )}
          </div>
        </Card>
      )}

      {/* Fiches des départements */}
      <div className="flex items-center justify-between">
        <h2 className="text-base font-semibold text-gray-900">
          Fiches de débrief par département{' '}
          <HelpTip>Chaque responsable remplit la fiche de son département après le culte. Les départements qui ont un rapport de culte (Emmeraude, ADN…) la remplissent dans leur rapport.</HelpTip>
        </h2>
        <span className="text-xs text-gray-500 whitespace-nowrap">{sheets.length} remplie(s)</span>
      </div>

      {departmentNames.length === 0 && <EmptyState>Aucune fiche pour l'instant : la fiche d'un département apparaît ici dès qu'elle est ouverte.</EmptyState>}

      {departmentNames.map((name) => {
        const department = departments.find((d) => d.name === name);
        const sheet = sheets.find((s) => s.departmentName === name);
        const canEdit = access.canEditDepartment(department?.id ?? null);
        const values = forms[name] ?? toValues(sheet);
        const filled = !!sheet && !isDebriefSheetEmpty(toValues(sheet));
        const nokItems = items.filter((i) => i.departmentName === name && i.status === 'nok');
        const decisions = actions.filter((a) => a.departmentName === name && a.source === 'debrief' && a.decision);
        // Ouverte d'office : la fiche de MON département tant qu'elle n'est pas remplie. La direction,
        // qui voit tous les départements, les parcourt repliés et ouvre celui qui l'intéresse.
        const isOwn = !!department && access.managedDepartmentIds.includes(department.id);
        const isOpen = open[name] ?? ((isOwn && !filled) || (name === requestedDepartment && canEdit));
        const hasContent = !isDebriefSheetEmpty(values);

        return (
          <Card key={name}>
            <div
              ref={(el) => {
                if (el && name === requestedDepartment && !loading && scrolledTo.current !== name) {
                  scrolledTo.current = name;
                  setTimeout(() => el.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
                }
              }}
              className="scroll-mt-20"
              data-department={name}
            />
            <button type="button" onClick={() => setOpen((prev) => ({ ...prev, [name]: !isOpen }))} className="w-full flex items-center gap-3 px-4 py-3 text-left" aria-expanded={isOpen}>
              {isOpen ? <ChevronDown className="w-4 h-4 text-gray-400" /> : <ChevronRight className="w-4 h-4 text-gray-400" />}
              <span className="flex-1 font-semibold text-gray-900 truncate">{name}</span>
              {nokItems.length > 0 && <Pill tone="red">{nokItems.length} non OK</Pill>}
              {filled ? <Pill tone="green">Fiche remplie</Pill> : <Pill tone="amber">À remplir</Pill>}
            </button>

            {isOpen && (
              <div className="border-t border-gray-100 px-4 py-4 space-y-4">
                {nokItems.length > 0 && (
                  <div className="rounded-lg bg-red-50 border border-red-200 p-3 text-sm">
                    <p className="font-medium text-red-800 mb-1">Points non OK relevés au contrôle</p>
                    <ul className="list-disc pl-5 text-red-900 space-y-0.5">
                      {nokItems.map((i) => (
                        <li key={i.id}>{i.task}{i.observation && <span className="text-red-700"> — {i.observation}</span>}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {!canEdit && !hasContent ? (
                  <p className="text-sm text-gray-500">Fiche pas encore remplie.</p>
                ) : (
                  <DebriefSheetFields
                    values={values}
                    readOnly={!canEdit}
                    idPrefix={`sheet-${name}`}
                    onChange={(next) => setForms((prev) => ({ ...prev, [name]: next }))}
                  />
                )}

                <div>
                  <div className="flex items-center gap-1 mb-1">
                    <p className="text-sm font-medium text-gray-700">Décisions prises</p>
                    <HelpTip>Une décision = ce qui sera fait, par qui et pour quand. Elle s'ajoute au plan d'actions et le responsable la retrouve dans « Plan d'actions » jusqu'à ce qu'elle soit terminée.</HelpTip>
                  </div>
                  {decisions.length === 0 && <p className="text-sm text-gray-400 mb-2">Aucune décision enregistrée.</p>}
                  <ul className="space-y-1.5 mb-2">
                    {decisions.map((a) => (
                      <li key={a.id} className="flex items-start justify-between gap-3 text-sm bg-gray-50 rounded-md px-3 py-2">
                        <span className={isActionClosed(a.status) ? 'line-through text-gray-400' : 'text-gray-800'}>
                          {actionTitle(a)}
                          <span className="block text-xs text-gray-500">
                            {a.responsibleName || 'Pas de responsable'}{a.dueDate ? ` · avant le ${formatDateFr(a.dueDate)}` : ''}
                          </span>
                        </span>
                        {canEdit && <button type="button" onClick={() => setActionEditor({ action: a })} className="text-xs text-[#0E4D3F] hover:underline flex-shrink-0">Modifier</button>}
                      </li>
                    ))}
                  </ul>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => setActionEditor({ draft: { eventId: event.id, source: 'debrief', departmentName: name, requireDecision: true } })}
                      className="inline-flex items-center gap-1.5 text-sm font-medium text-[#0E4D3F] hover:underline"
                    >
                      <Plus className="w-4 h-4" /> Ajouter une décision (avec responsable et échéance)
                    </button>
                  )}
                </div>

                {canEdit && (
                  <div className="space-y-1">
                    <button type="button" onClick={() => saveSheet(name)} disabled={saving === name} className={primaryBtn}>
                      {saving === name ? 'Enregistrement…' : 'Enregistrer la fiche'}
                    </button>
                    <p className="text-xs text-gray-500">À l'enregistrement, chaque ligne de « Besoins » devient une action du plan.</p>
                  </div>
                )}
              </div>
            )}
          </Card>
        );
      })}

      {access.isManager && departments.length > 0 && (
        <div className="flex items-center gap-2">
          <Plus className="w-4 h-4 text-gray-400 flex-shrink-0" />
          <select
            aria-label="Ouvrir la fiche d'un autre département"
            value=""
            onChange={(e) => {
              const name = e.target.value;
              if (!name) return;
              setExtraDepartments((prev) => (prev.includes(name) ? prev : [...prev, name]));
              setOpen((prev) => ({ ...prev, [name]: true }));
            }}
            className={inputCls}
          >
            <option value="">Ouvrir la fiche d'un autre département…</option>
            {departments.filter((d) => d.involved && !departmentNames.includes(d.name)).map((d) => (
              <option key={d.id} value={d.name}>{d.name}</option>
            ))}
          </select>
        </div>
      )}

      {/* Points à arbitrer par la direction */}
      {arbitration.length > 0 && (
        <Card>
          <CardHeader title="À arbitrer par la direction" action={<Link to="/plan-actions" className="text-xs text-[#0E4D3F] font-medium hover:underline">Plan d'actions</Link>} />
          <ul className="px-4 pb-4 space-y-2">
            {arbitration.map((a) => (
              <li key={a.id} className="text-sm text-gray-800">
                <strong>{a.departmentName}</strong> — {actionTitle(a)}
              </li>
            ))}
          </ul>
        </Card>
      )}

      <DebriefSynthesisModal
        synthesis={synthesis}
        current={general}
        dueDateFor={dueDateFor}
        onClose={() => setSynthesis(null)}
        onApply={applySynthesis}
      />

      <ActionEditorModal
        isOpen={!!actionEditor}
        onClose={() => setActionEditor(null)}
        onSaved={() => {
          load();
          onChanged?.();
        }}
        actor={actor}
        action={actionEditor?.action}
        draft={actionEditor?.draft}
        nextServiceDate={addDaysISO(event.serviceDate, 7)}
        allowedDepartmentNames={access.allowedActionDepartments}
      />
    </div>
  );
}
