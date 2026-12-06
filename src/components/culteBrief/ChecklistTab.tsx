import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Check, ChevronDown, ChevronRight, ClipboardPlus, Plus, Trash2, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { BRIEF_REGIE_QUESTION } from '../../data/culteGuide';
import { supabase } from '../../lib/supabase';
import { addDaysISO, compareEventsInDay, formatRangeFr, formatTimeFr, getPreparationWindow, shortServiceLabel } from '../../lib/culteTiming';
import { useConfirmModal } from '../../hooks/useConfirmModal';
import { briefHasNoCommunion, checklistProgress, CulteChecklistService, CulteChecklistTemplateService, isCommunionDepartment, isEventClosed, templateAppliesOn } from '../../services/culteChecklist.service';
import { CulteActionService } from '../../services/culteAction.service';
import { CulteDirectory } from '../../services/culteDirectory.service';
import { CulteNotifyService } from '../../services/culteNotify.service';
import type { ChecklistItem, ChecklistStatus, CulteAction } from '../../types/culteBrief.types';
import { ConfirmModal } from '../ui/ConfirmModal';
import { ActionEditorModal, type ActionDraft } from './ActionEditorModal';
import type { CockpitTabProps } from './tabTypes';
import { Card, EmptyState, HelpTip, Pill, ProgressBar, Spinner, StepGuide, inputBaseCls, inputCls } from './ui';

interface DepartmentGroup {
  name: string;
  id: string | null;
  items: ChecklistItem[];
}

const POLL_MS = 30_000;

export function ChecklistTab({ event, dayEvents, access, onChanged }: CockpitTabProps) {
  const [items, setItems] = useState<ChecklistItem[]>([]);
  const [carryItems, setCarryItems] = useState<ChecklistItem[]>([]);
  const [carryActions, setCarryActions] = useState<CulteAction[]>([]);
  const [loading, setLoading] = useState(true);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [actionDraft, setActionDraft] = useState<ActionDraft | null>(null);
  const [newTask, setNewTask] = useState<Record<string, string>>({});
  /** Modèles « non bloquants » : ils n'empêchent pas l'alerte « Tout est prêt ». Les points ajoutés à la main restent bloquants. */
  const [nonBlocking, setNonBlocking] = useState<Set<string>>(new Set());
  /** Débrief clôturé : le contrôle est figé (lecture seule) ; seules les actions continuent d'être suivies. */
  const [closed, setClosed] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const actor = useMemo(() => ({ id: access.userId, name: access.userName }), [access.userId, access.userName]);
  const { canManageAction } = access;
  const earlier = useMemo(
    () => dayEvents.filter((e) => e.id !== event.id && compareEventsInDay(e, event) < 0),
    [dayEvents, event]
  );
  const previous = earlier[earlier.length - 1] ?? null;
  const hasEarlier = earlier.length > 0;
  const prepWindow = useMemo(() => getPreparationWindow(event, previous), [event, previous]);

  const { confirm, confirmModalProps } = useConfirmModal();

  const load = useCallback(
    async (ensure = false, silent = false) => {
      try {
        if (ensure) await CulteChecklistService.ensureForEvent(event, dayEvents);
        const [all, templates, noCommunion, isClosed] = await Promise.all([
          CulteChecklistService.list(event.id),
          CulteChecklistTemplateService.list().catch(() => []),
          briefHasNoCommunion(event.id).catch(() => false),
          isEventClosed(event.id).catch(() => false),
        ]);
        setClosed(isClosed);
        // Pas de Sainte Cène à ce culte : ses points ne s'affichent pas (même s'ils n'ont pas pu être supprimés)
        // … ni ceux d'un point limité à d'autres jours (ex. ECODIM le dimanche seulement)
        const offDay = new Set(templates.filter((t) => !templateAppliesOn(t, event.serviceDate)).map((t) => t.id));
        const list = all.filter(
          (i) => !(noCommunion && isCommunionDepartment(i.departmentName)) && !(i.templateId && offDay.has(i.templateId))
        );
        setItems(list);
        setNonBlocking(new Set(templates.filter((t) => !t.blocking).map((t) => t.id)));

        if (earlier.length > 0) {
          const earlierIds = earlier.map((e) => e.id);
          const [nok, actions] = await Promise.all([
            CulteChecklistService.listNok(earlierIds),
            CulteActionService.list({ scope: 'open', eventIds: earlierIds }),
          ]);
          setCarryItems(nok);
          setCarryActions(actions.filter((a) => canManageAction(a)));
        } else {
          setCarryItems([]);
          setCarryActions([]);
        }
      } catch (error) {
        console.error('Error loading checklist:', error);
        // Les actualisations automatiques (temps réel, sondage) ne dérangent pas : hors connexion, pas un toast toutes les 30 s
        if (!silent) toast.error('Erreur lors du chargement du contrôle');
      } finally {
        setLoading(false);
      }
    },
    [event, dayEvents, earlier, canManageAction]
  );

  useEffect(() => {
    setLoading(true);
    load(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [event.id]);

  // Temps réel : le pasteur voit les points se cocher pendant que les responsables les vérifient.
  // L'actualisation est ignorée tant qu'une saisie est en cours dans la liste, pour ne pas l'écraser.
  useEffect(() => {
    const refresh = () => {
      const active = document.activeElement;
      if (active && containerRef.current?.contains(active) && /^(INPUT|TEXTAREA)$/.test(active.tagName)) return;
      // Au 2e culte, on rejoue aussi la reprise des points « une fois par jour » : le 1er culte a pu être contrôlé entre-temps
      load(hasEarlier, true);
    };
    const channel = supabase
      .channel(`culte-checklist-${event.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'culte_checklist_items', filter: `event_id=eq.${event.id}` }, refresh)
      .subscribe();
    const poll = window.setInterval(() => {
      if (document.visibilityState === 'visible') refresh();
    }, POLL_MS);
    return () => {
      window.clearInterval(poll);
      supabase.removeChannel(channel);
    };
  }, [event.id, load, hasEarlier]);

  // Chacun ne voit que les points de son (ses) département(s) ; la direction du culte voit tout
  const mine = useMemo(
    () => (access.isManager ? items : items.filter((item) => access.canViewDepartment(item.departmentId))),
    [items, access]
  );

  const groups = useMemo<DepartmentGroup[]>(() => {
    const map = new Map<string, DepartmentGroup>();
    mine.forEach((item) => {
      const group = map.get(item.departmentName) ?? { name: item.departmentName, id: item.departmentId, items: [] };
      group.items.push(item);
      map.set(item.departmentName, group);
    });
    return Array.from(map.values()).sort((a, b) => {
      const ea = access.canEditControl(a.id) ? 0 : 1;
      const eb = access.canEditControl(b.id) ? 0 : 1;
      return ea - eb || a.name.localeCompare(b.name, 'fr');
    });
  }, [mine, access]);

  const total = checklistProgress(mine);
  const isBlocking = useCallback((i: ChecklistItem) => !(i.templateId && nonBlocking.has(i.templateId)), [nonBlocking]);
  const blockingTotal = checklistProgress(items.filter(isBlocking));
  const readyToStart = blockingTotal.total > 0 && blockingTotal.ok === blockingTotal.total;

  // Points « non OK » d'un culte précédent du jour qui ne sont pas encore corrigés ici
  const unresolvedCarry = useMemo(
    () =>
      carryItems.filter((c) => {
        if (!access.isManager && !access.canViewDepartment(c.departmentId)) return false;
        const current = c.templateId ? items.find((i) => i.templateId === c.templateId) : null;
        return !current || current.status !== 'ok';
      }),
    [carryItems, items, access]
  );

  const patchItem = (updated: ChecklistItem) => setItems((prev) => prev.map((i) => (i.id === updated.id ? updated : i)));

  const handleStatus = async (item: ChecklistItem, status: ChecklistStatus) => {
    const next: ChecklistStatus = item.status === status ? 'pending' : status;
    const before = item;
    patchItem({ ...item, status: next, inherited: false, checkedByName: access.userName });
    try {
      patchItem(await CulteChecklistService.setStatus(item.id, next, actor));
      onChanged?.();
    } catch (error: any) {
      patchItem(before);
      toast.error(error?.message || 'Erreur lors de la mise à jour du point');
      return;
    }
    // Le point est enregistré : un souci d'alerte ne doit ni l'annuler à l'écran ni afficher une erreur
    if (next === 'nok' && before.status !== 'nok') {
      void alertManagers(item);
      // un nouveau souci bloquant : « tout est prêt » pourra être renvoyé une fois réglé
      if (isBlocking(item)) void setAllReadyFlag(false);
    }
    if (next === 'ok' && before.status === 'nok') void alertFixed(item);
    if (next === 'ok') void alertAllReady();
  };

  // ── Point corrigé : la Gestion sait que l'alerte est levée (notification seule, pas de SMS) ──
  const alertFixed = async (item: ChecklistItem) => {
    try {
      const audience = await CulteDirectory.managersAudience();
      await CulteNotifyService.notifyUsers(
        audience.map((u) => u.id),
        {
          title: 'Point corrigé',
          body: `${item.departmentName} : ${item.task}, maintenant OK (${shortServiceLabel(event.meetingTypeName)})`,
          url: `/cultes/${event.id}?tab=controle`,
        },
        { excludeUserId: access.userId }
      );
    } catch (error) {
      console.error('Erreur lors de l\'alerte du point corrigé:', error);
    }
  };

  /**
   * Repère « tout est prêt » dans le brief du culte : posé quand l'alerte part (une seule fois, même si plusieurs
   * personnes cochent le dernier point en même temps), retiré quand un point repasse « non OK ».
   * Renvoie true si c'est cet appel qui a posé le repère.
   */
  const setAllReadyFlag = async (on: boolean): Promise<boolean> => {
    const { data } = await supabase
      .from('culte_meetings')
      .select('id, content')
      .eq('event_id', event.id)
      .eq('kind', 'brief')
      .limit(1);
    const row = data?.[0];
    if (!row) return false;
    const content = { ...((row.content as Record<string, unknown>) ?? {}) };
    if (!on) {
      if (!content.allReadySentAt) return false;
      delete content.allReadySentAt;
      await supabase.from('culte_meetings').update({ content }).eq('id', row.id);
      return false;
    }
    if (content.allReadySentAt) return false;
    const { data: claimed } = await supabase
      .from('culte_meetings')
      .update({ content: { ...content, allReadySentAt: new Date().toISOString() } })
      .eq('id', row.id)
      .is('content->>allReadySentAt', null)
      .select('id');
    return !!claimed && claimed.length > 0;
  };

  // ── Tous les points bloquants sont OK : la Gestion peut lancer le culte (notification, ou SMS à défaut) ──
  // Les points non bloquants (ex. appareil photo) ne retardent pas l'alerte ; ceux qui restent sont signalés.
  const alertAllReady = async () => {
    try {
      const [all, templates, noCommunion] = await Promise.all([
        CulteChecklistService.list(event.id),
        CulteChecklistTemplateService.list().catch(() => []),
        briefHasNoCommunion(event.id).catch(() => false),
      ]);
      const offDay = new Set(templates.filter((t) => !templateAppliesOn(t, event.serviceDate)).map((t) => t.id));
      const list = all.filter(
        (i) => !(noCommunion && isCommunionDepartment(i.departmentName)) && !(i.templateId && offDay.has(i.templateId))
      );
      const optional = new Set(templates.filter((t) => !t.blocking).map((t) => t.id));
      const blocking = list.filter((i) => !(i.templateId && optional.has(i.templateId)));
      const progress = checklistProgress(blocking);
      if (progress.total === 0 || progress.ok !== progress.total) return;
      if (!(await setAllReadyFlag(true))) return;
      const remaining = list.filter((i) => !blocking.includes(i) && i.status !== 'ok').length;
      const audience = await CulteDirectory.managersAudience();
      const label = shortServiceLabel(event.meetingTypeName);
      const rest = remaining > 0 ? ` (${remaining} point${remaining > 1 ? 's' : ''} non bloquant${remaining > 1 ? 's' : ''} encore à vérifier)` : '';
      await CulteNotifyService.notifyUsers(
        audience.map((u) => u.id),
        {
          title: 'Tout est prêt : le culte peut commencer',
          body: `${label} : les ${progress.total} points bloquants sont OK${rest}.`,
          url: `/cultes/${event.id}?tab=controle`,
          sms: `Controle termine : tout est OK pour le ${label} (${progress.total} points bloquants). Le culte peut commencer.`,
        },
        { maxSms: 10 }
      );
    } catch (error) {
      console.error('Erreur lors de l\'alerte « tout est prêt »:', error);
    }
  };

  const alertManagers = async (item: ChecklistItem) => {
    try {
      const audience = await CulteDirectory.managersAudience();
      await CulteNotifyService.notifyUsers(
        audience.map((u) => u.id),
        {
          title: 'Point de contrôle non OK',
          body: `${item.departmentName} : ${item.task} (${shortServiceLabel(event.meetingTypeName)})`,
          url: `/cultes/${event.id}?tab=controle`,
        },
        { excludeUserId: access.userId }
      );
    } catch (error) {
      console.error('Erreur lors de l\'alerte du point non OK:', error);
    }
  };

  const handleUpdate = async (item: ChecklistItem, patch: { observation?: string; responsibleName?: string }) => {
    try {
      patchItem(await CulteChecklistService.update(item.id, patch));
    } catch (error: any) {
      toast.error(error?.message || "Erreur lors de l'enregistrement");
    }
  };

  const handleAdd = async (group: DepartmentGroup) => {
    const task = (newTask[group.name] ?? '').trim();
    if (!task) return;
    try {
      const created = await CulteChecklistService.addCustom(event.id, { id: group.id, name: group.name }, task);
      setItems((prev) => [...prev, created]);
      setNewTask((prev) => ({ ...prev, [group.name]: '' }));
      onChanged?.();
    } catch (error: any) {
      toast.error(error?.message || "Erreur lors de l'ajout du point");
    }
  };

  const handleDelete = async (item: ChecklistItem) => {
    const ok = await confirm(`Retirer « ${item.task} » du contrôle de ce culte ?`, { title: 'Retirer ce point', confirmLabel: 'Retirer' });
    if (!ok) return;
    try {
      await CulteChecklistService.remove(item.id);
      setItems((prev) => prev.filter((i) => i.id !== item.id));
      onChanged?.();
    } catch (error: any) {
      toast.error(error?.message || 'Erreur lors de la suppression');
    }
  };

  const openActionFor = (item: ChecklistItem) =>
    setActionDraft({
      eventId: event.id,
      source: 'controle',
      departmentName: item.departmentName,
      description: `${item.task}${item.observation ? ` — ${item.observation}` : ''}`,
    });

  if (loading) return <Spinner />;

  return (
    <div ref={containerRef} className="space-y-4">
      {groups.length > 0 && (
        <StepGuide
          storageKey="controle"
          steps={[
            <>Avant le culte, passez en revue <strong>chaque point de votre département</strong> sur place.</>,
            <>Appuyez sur <strong>✓ OK</strong> si c'est prêt, sur <strong>✗ Non OK</strong> sinon. Un 2e appui sur le même bouton annule.</>,
            <>Pour un point non OK, notez ce qui ne va pas et qui s'en occupe : la direction du culte est <strong>prévenue aussitôt</strong>. Si ça ne se règle pas tout de suite, appuyez sur « Créer une action ».</>,
            <>Une fois le problème réglé, repassez le point en <strong>OK</strong> : la direction est prévenue qu'il est corrigé. Quand <strong>tous les points bloquants</strong> sont OK, elle reçoit « Tout est prêt : le culte peut commencer ». Les points marqués « Non bloquant » ne retardent pas cette alerte.</>,
          ]}
        />
      )}
      {closed && (
        <div className="rounded-xl border border-gray-200 bg-gray-50 p-3 text-sm text-gray-700" data-testid="checklist-closed">
          <strong>Culte clôturé :</strong> le contrôle est figé et ne peut plus être modifié. Les points non OK continuent d'être suivis dans le{' '}
          <Link to="/plan-actions" className="text-[#0E4D3F] font-medium hover:underline">plan d'actions</Link>.
        </div>
      )}
      <Card className="p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="text-sm font-semibold text-gray-900">
              {prepWindow ? prepWindow.label : 'Contrôle de préparation'}
              {prepWindow && <span className="ml-2 font-normal text-gray-500">{formatTimeFr(prepWindow.opensAt)} – {formatTimeFr(prepWindow.closesAt)}</span>}
            </p>
            <p className="text-sm text-[#0E4D3F] mt-0.5">
              {prepWindow?.betweenServices
                ? 'Les points à corriger sont-ils réglés avant le prochain culte ?'
                : BRIEF_REGIE_QUESTION.replace('6 h 00', prepWindow ? formatTimeFr(prepWindow.opensAt) : "l'heure de contrôle")}
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <Pill tone="green">{total.ok} OK</Pill>
            {total.nok > 0 && <Pill tone="red">{total.nok} non OK</Pill>}
            <Pill tone="gray">{total.pending} à vérifier</Pill>
          </div>
        </div>
        <ProgressBar progress={total} />
        {readyToStart && (
          <p className="flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-800" data-testid="checklist-ready">
            <Check className="w-4 h-4 flex-shrink-0" />
            Tous les points bloquants sont OK : le culte peut commencer.
            {total.ok < total.total && <span className="font-normal text-emerald-700"> Les points non bloquants restants peuvent se régler ensuite.</span>}
          </p>
        )}
      </Card>

      {(unresolvedCarry.length > 0 || carryActions.length > 0) && previous && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 space-y-2">
          <p className="flex items-center gap-2 text-sm font-semibold text-red-800">
            <AlertTriangle className="w-4 h-4" /> À corriger depuis le {shortServiceLabel(previous.meetingTypeName)} ({formatRangeFr(previous.startTime, previous.endTime)})
          </p>
          <ul className="space-y-1 text-sm text-red-900">
            {unresolvedCarry.map((c) => (
              <li key={c.id}>
                <strong>{c.departmentName}</strong> — {c.task}
                {c.observation && <span className="text-red-700"> ({c.observation})</span>}
              </li>
            ))}
            {carryActions.map((a) => (
              <li key={a.id}>
                <strong>{a.departmentName}</strong> — {a.decision || a.description}
                {a.responsibleName && <span className="text-red-700"> → {a.responsibleName}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}

      {groups.length === 0 && items.length > 0 ? (
        <EmptyState>Aucun point de contrôle ne concerne votre département pour ce culte.</EmptyState>
      ) : groups.length === 0 ? (
        <EmptyState>
          Aucun point de contrôle n'est défini pour l'instant.
          {access.isManager && (
            <>
              {' '}
              <Link to="/parametres-controle" className="text-[#0E4D3F] font-medium hover:underline">
                Configurer les modèles de contrôle
              </Link>
            </>
          )}
        </EmptyState>
      ) : (
        groups.map((group) => {
          const progress = checklistProgress(group.items);
          const canEdit = !closed && access.canEditControl(group.id);
          // Dépliée d'office : mon département et toute rubrique qui a un « non OK ». Les autres restent
          // repliées avec leur barre de progression : la direction voit l'ensemble d'un coup d'œil.
          const isOwn = !!group.id && (access.managedDepartmentIds.includes(group.id) || (!access.isManager && access.canViewDepartment(group.id)));
          const isCollapsed = collapsed[group.name] ?? !(isOwn || progress.nok > 0);
          return (
            <Card key={group.name}>
              <button
                type="button"
                onClick={() => setCollapsed((prev) => ({ ...prev, [group.name]: !isCollapsed }))}
                className="w-full flex items-center gap-3 px-4 py-3 text-left"
                aria-expanded={!isCollapsed}
              >
                {isCollapsed ? <ChevronRight className="w-4 h-4 text-gray-400" /> : <ChevronDown className="w-4 h-4 text-gray-400" />}
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-gray-900 truncate">{group.name}</p>
                  <div className="mt-1.5"><ProgressBar progress={progress} /></div>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <span className="text-xs font-medium text-gray-600">{progress.ok}/{progress.total}</span>
                  {progress.nok > 0 && <Pill tone="red">{progress.nok} non OK</Pill>}
                </div>
              </button>

              {!isCollapsed && (
                <div className="border-t border-gray-100 divide-y divide-gray-100">
                  {!canEdit && !closed && (
                    <p className="px-4 py-2 text-xs text-gray-500 bg-gray-50">
                      Lecture seule : le responsable du département (ou la personne à qui il a délégué le contrôle) coche ces points.
                    </p>
                  )}
                  {group.items.map((item) => (
                    <ChecklistRow
                      key={item.id}
                      item={item}
                      blocking={isBlocking(item)}
                      canEdit={canEdit}
                      inheritedFrom={previous ? shortServiceLabel(previous.meetingTypeName) : 'culte précédent'}
                      onStatus={(status) => handleStatus(item, status)}
                      onUpdate={(patch) => handleUpdate(item, patch)}
                      onCreateAction={() => openActionFor(item)}
                      onDelete={item.templateId ? undefined : () => handleDelete(item)}
                      canCreateAction={closed && item.status === 'nok' && access.canEditDepartment(group.id)}
                    />
                  ))}
                  {canEdit && (
                    <form
                      className="flex items-center gap-2 px-4 py-3"
                      onSubmit={(e) => {
                        e.preventDefault();
                        handleAdd(group);
                      }}
                    >
                      <Plus className="w-4 h-4 text-gray-400 flex-shrink-0" />
                      <input
                        type="text"
                        value={newTask[group.name] ?? ''}
                        onChange={(e) => setNewTask((prev) => ({ ...prev, [group.name]: e.target.value }))}
                        placeholder="Autre point à vérifier, pour ce culte seulement…"
                        aria-label={`Ajouter un point de contrôle pour ${group.name}`}
                        className={`${inputBaseCls} min-w-0 flex-1`}
                      />
                      <button
                        type="submit"
                        disabled={!(newTask[group.name] ?? '').trim()}
                        className="flex-shrink-0 px-3 py-2 text-sm font-medium text-[#0E4D3F] border border-[#0E4D3F]/30 rounded-md hover:bg-[#0E4D3F]/5 disabled:opacity-40"
                      >
                        Ajouter
                      </button>
                    </form>
                  )}
                </div>
              )}
            </Card>
          );
        })
      )}

      <ConfirmModal {...confirmModalProps} />

      <ActionEditorModal
        isOpen={!!actionDraft}
        onClose={() => setActionDraft(null)}
        onSaved={() => {
          onChanged?.();
          load(false);
        }}
        actor={{ id: access.userId, name: access.userName }}
        draft={actionDraft ?? undefined}
        nextServiceDate={addDaysISO(event.serviceDate, 7)}
        allowedDepartmentNames={access.allowedActionDepartments}
      />
    </div>
  );
}

interface ChecklistRowProps {
  item: ChecklistItem;
  /** Non bloquant : n'empêche pas « Tout est prêt : le culte peut commencer ». */
  blocking: boolean;
  canEdit: boolean;
  /** Culte dont le point a été repris (ex. « 1er culte »). */
  inheritedFrom: string;
  onStatus: (status: ChecklistStatus) => void;
  onUpdate: (patch: { observation?: string; responsibleName?: string }) => void;
  onCreateAction: () => void;
  onDelete?: () => void;
  /** Culte clôturé : le point est figé, mais un « non OK » peut encore donner lieu à une action. */
  canCreateAction?: boolean;
}

function ChecklistRow({ item, blocking, canEdit, inheritedFrom, onStatus, onUpdate, onCreateAction, onDelete, canCreateAction = false }: ChecklistRowProps) {
  const isNok = item.status === 'nok';
  const showDetails = isNok || !!item.observation || !!item.responsibleName;

  // Observation et responsable sont enregistrés à la sortie du champ. Leur état local ne reprend la valeur
  // du serveur (autre utilisateur, actualisation) que si le champ n'est pas en cours de saisie : la ligne
  // n'est jamais remontée, sinon passer d'un champ à l'autre effaçait ce qu'on venait de taper.
  const [observation, setObservation] = useState(item.observation ?? '');
  const [responsible, setResponsible] = useState(item.responsibleName ?? '');
  const observationRef = useRef<HTMLTextAreaElement>(null);
  const responsibleRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (document.activeElement !== observationRef.current) setObservation(item.observation ?? '');
  }, [item.observation]);
  useEffect(() => {
    if (document.activeElement !== responsibleRef.current) setResponsible(item.responsibleName ?? '');
  }, [item.responsibleName]);

  return (
    <div className={`px-4 py-3 ${isNok ? 'bg-red-50/50' : ''}`}>
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm text-gray-900">{item.task}</p>
          {item.indicator && (
            <p className="text-xs text-gray-500 mt-0.5">{/^ok si\b/i.test(item.indicator) ? item.indicator : `Objectif : ${item.indicator}`}</p>
          )}
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            {!blocking && <Pill tone="gray" title="Ce point n'empêche pas le culte de commencer">Non bloquant</Pill>}
            {item.inherited && <Pill tone="blue" title="Vérifié lors du culte précédent du jour">Repris du {inheritedFrom}</Pill>}
            {item.status !== 'pending' && item.checkedByName && <span className="text-xs text-gray-400">par {item.checkedByName}</span>}
          </div>
        </div>

        <div className="flex gap-1.5 flex-shrink-0" role="group" aria-label={`Statut : ${item.task}`}>
          <button
            type="button"
            disabled={!canEdit}
            onClick={() => onStatus('ok')}
            aria-pressed={item.status === 'ok'}
            aria-label="OK"
            className={`w-12 h-12 rounded-lg border flex flex-col items-center justify-center gap-1 transition-colors ${
              item.status === 'ok' ? 'bg-green-600 border-green-600 text-white' : 'bg-white border-gray-300 text-gray-400 hover:border-green-500 hover:text-green-600'
            } disabled:opacity-40 disabled:hover:border-gray-300 disabled:hover:text-gray-400`}
          >
            <Check className="w-4 h-4" />
            <span className="text-[10px] font-semibold leading-none">OK</span>
          </button>
          <button
            type="button"
            disabled={!canEdit}
            onClick={() => onStatus('nok')}
            aria-pressed={item.status === 'nok'}
            aria-label="Non OK"
            className={`w-12 h-12 rounded-lg border flex flex-col items-center justify-center gap-1 transition-colors ${
              item.status === 'nok' ? 'bg-red-600 border-red-600 text-white' : 'bg-white border-gray-300 text-gray-400 hover:border-red-500 hover:text-red-600'
            } disabled:opacity-40 disabled:hover:border-gray-300 disabled:hover:text-gray-400`}
          >
            <X className="w-4 h-4" />
            <span className="text-[10px] font-semibold leading-none">Non OK</span>
          </button>
        </div>
      </div>

      {showDetails && (
        <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-2">
          <textarea
            ref={observationRef}
            rows={2}
            value={observation}
            onChange={(e) => setObservation(e.target.value)}
            disabled={!canEdit}
            placeholder="Ce qui ne va pas / ce qui a été fait"
            aria-label="Observation"
            onBlur={() => observation !== (item.observation ?? '') && onUpdate({ observation })}
            className={inputCls}
          />
          <input
            ref={responsibleRef}
            type="text"
            value={responsible}
            onChange={(e) => setResponsible(e.target.value)}
            disabled={!canEdit}
            placeholder="Qui s'en occupe ?"
            aria-label="Responsable"
            onBlur={() => responsible !== (item.responsibleName ?? '') && onUpdate({ responsibleName: responsible })}
            className={inputCls}
          />
        </div>
      )}

      {(((isNok || onDelete) && canEdit) || canCreateAction) && (
        <div className="mt-2 flex items-center gap-3">
          {isNok && (
            <button type="button" onClick={onCreateAction} className="inline-flex items-center gap-1.5 py-2 text-sm font-medium text-[#0E4D3F] hover:underline">
              <ClipboardPlus className="w-4 h-4" /> Créer une action
            </button>
          )}
          {onDelete && canEdit && (
            <button type="button" onClick={onDelete} className="inline-flex items-center gap-1 py-2 pl-3 text-sm text-gray-500 hover:text-red-600 ml-auto">
              <Trash2 className="w-3.5 h-3.5" /> Retirer ce point
            </button>
          )}
        </div>
      )}
    </div>
  );
}
