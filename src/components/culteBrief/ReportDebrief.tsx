import { useCallback, useEffect, useRef, useState } from 'react';
import { useCulteModule } from '../../hooks/useCulteModule';
import { CulteActionService } from '../../services/culteAction.service';
import {
  blankDebriefSheet,
  CulteDebriefService,
  debriefToNotes,
  isDebriefSheetEmpty,
  type DebriefSheetValues,
} from '../../services/culteDebrief.service';
import { DebriefSheetFields } from './DebriefSheetFields';
import { CulteDirectory } from '../../services/culteDirectory.service';
import { normalizeDeptName } from '../../types/culteReport.types';

/**
 * Fiche de débrief du département, intégrée au formulaire de rapport de culte : quand le module
 * « Cultes » est actif, elle remplace les anciens champs « Notes » et « Besoins à signaler ».
 * Les besoins deviennent des actions du plan, la fiche est visible dans l'onglet Débrief du culte.
 */
export function useReportDebrief(eventId: string | null, departmentName: string) {
  const { enabled: moduleEnabled } = useCulteModule();
  // Département non concerné par le brief et le débrief : pas de fiche de débrief, on garde « Notes » et « Besoins »
  const [involved, setInvolved] = useState(true);
  useEffect(() => {
    if (!moduleEnabled || !departmentName) return;
    let cancelled = false;
    CulteDirectory.departments()
      .then((list) => {
        const dept = list.find((d) => normalizeDeptName(d.name) === normalizeDeptName(departmentName));
        if (!cancelled) setInvolved(dept ? dept.involved : true);
      })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, [moduleEnabled, departmentName]);
  const enabled = moduleEnabled && involved;
  const [values, setValuesState] = useState<DebriefSheetValues>(blankDebriefSheet());
  const [preloaded, setPreloaded] = useState(false);
  // Besoins déjà enregistrés dans la fiche : seuls les ajouts deviennent de nouvelles actions du plan
  const [savedNeeds, setSavedNeeds] = useState('');
  // Saisie commencée avant la fin du pré-remplissage : elle n'est jamais écrasée
  const edited = useRef(false);
  // Fiche existante lue (ou absence confirmée) : sinon on la relit avant d'enregistrer
  const loaded = useRef(false);

  const setValues = useCallback((next: DebriefSheetValues | ((prev: DebriefSheetValues) => DebriefSheetValues)) => {
    edited.current = true;
    setValuesState(next);
  }, []);

  const fromSheet = (mine: { positives: string; difficulties: string; causes: string; needs: string; solutions: string }): DebriefSheetValues => ({
    positives: mine.positives,
    difficulties: mine.difficulties,
    causes: mine.causes,
    needs: mine.needs,
    solutions: mine.solutions,
  });
  /** Garde ce qui a été saisi ; complète seulement les champs encore vides avec la fiche existante. */
  const mergeTyped = (typed: DebriefSheetValues, existing: DebriefSheetValues): DebriefSheetValues =>
    Object.fromEntries(
      (Object.keys(existing) as (keyof DebriefSheetValues)[]).map((key) => [key, typed[key]?.trim() ? typed[key] : existing[key]])
    ) as unknown as DebriefSheetValues;

  // Une fiche déjà commencée depuis l'onglet Débrief du culte est reprise, pas écrasée
  useEffect(() => {
    edited.current = false;
    loaded.current = false;
    if (!enabled || !eventId) {
      setValuesState(blankDebriefSheet());
      setPreloaded(false);
      setSavedNeeds('');
      return;
    }
    let cancelled = false;
    CulteDebriefService.list(eventId)
      .then((sheets) => {
        if (cancelled) return;
        loaded.current = true;
        const mine = sheets.find((s) => s.departmentName === departmentName);
        setPreloaded(!!mine);
        setSavedNeeds(mine?.needs ?? '');
        if (!mine) return;
        setValuesState((prev) => (edited.current ? mergeTyped(prev, fromSheet(mine)) : fromSheet(mine)));
      })
      .catch((error) => console.error('Fiche de débrief non chargée :', error));
    return () => {
      cancelled = true;
    };
  }, [enabled, eventId, departmentName]);

  const reset = useCallback(() => {
    edited.current = false;
    setValuesState(blankDebriefSheet());
    setPreloaded(false);
    setSavedNeeds('');
  }, []);

  /** À appeler une fois le rapport enregistré : fiche + actions issues des besoins. */
  const persist = useCallback(
    async (params: { eventId: string; reportId: string | null; departmentId: string | null; actor: { id: string | null; name: string } }) => {
      if (isDebriefSheetEmpty(values)) return { actions: 0 };
      let toSave = values;
      let previousNeeds = savedNeeds;
      if (!loaded.current) {
        // Pré-remplissage raté (réseau) : on relit la fiche pour ne pas effacer ce qu'un autre y a déjà mis
        const mine = (await CulteDebriefService.list(params.eventId)).find((s) => s.departmentName === departmentName);
        if (mine) {
          toSave = mergeTyped(values, fromSheet(mine));
          previousNeeds = mine.needs ?? '';
        }
      }
      await CulteDebriefService.save(params.eventId, { id: params.departmentId, name: departmentName }, toSave, params.actor);
      const actions = await CulteActionService.createNeedsFromLines(
        { eventId: params.eventId, reportId: params.reportId, departmentName, text: toSave.needs, previousText: previousNeeds, source: 'debrief' },
        params.actor
      );
      loaded.current = true;
      setSavedNeeds(toSave.needs);
      return { actions };
    },
    [values, departmentName, savedNeeds]
  );

  return { enabled, values, setValues, preloaded, notes: debriefToNotes(values), reset, persist };
}

interface ReportDebriefSectionProps {
  values: DebriefSheetValues;
  onChange: (values: DebriefSheetValues) => void;
  preloaded: boolean;
}

export function ReportDebriefSection({ values, onChange, preloaded }: ReportDebriefSectionProps) {
  return (
    <fieldset className="rounded-lg border border-[#0E4D3F]/25 bg-[#0E4D3F]/5 p-4 space-y-3">
      <legend className="px-2 text-sm font-semibold text-[#0E4D3F]">Débrief de votre département</legend>
      <p className="text-xs text-gray-600">
        Ce qui a bien marché, ce qui a posé problème et pourquoi. Chaque besoin saisi devient une action du plan, suivie jusqu'au prochain culte.
        {preloaded && <span className="block mt-1 font-medium text-[#0E4D3F]">Une fiche était déjà commencée pour ce culte : elle est reprise ci-dessous.</span>}
      </p>
      <DebriefSheetFields values={values} onChange={onChange} idPrefix="report-debrief" />
    </fieldset>
  );
}
