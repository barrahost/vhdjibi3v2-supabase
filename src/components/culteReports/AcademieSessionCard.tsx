import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { GraduationCap } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import {
  ACADEMIE_CLASSES,
  AcademieSettingsService,
  DEFAULT_ACADEMIE_SETTINGS,
  isAcademieSessionOpen,
  type AcademieSettings,
} from '../../services/academieSettings.service';

const frDate = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** Session académique : date de rentrée, fin éventuelle et classes ouvertes. Les rapports ne sont proposés que pendant la session. */
export default function AcademieSessionCard() {
  const { user } = useAuth();
  const [settings, setSettings] = useState<AcademieSettings>(DEFAULT_ACADEMIE_SETTINGS);
  const [draft, setDraft] = useState<AcademieSettings>(DEFAULT_ACADEMIE_SETTINGS);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    AcademieSettingsService.get().then((s) => { setSettings(s); setDraft(s); }).catch(() => undefined);
  }, []);

  const open = isAcademieSessionOpen(settings, todayISO());

  const toggleClass = (c: string) =>
    setDraft((d) => ({
      ...d,
      openClasses: d.openClasses.includes(c) ? d.openClasses.filter((x) => x !== c) : ACADEMIE_CLASSES.filter((x) => x === c || d.openClasses.includes(x)),
    }));

  const save = async () => {
    if (draft.openClasses.length === 0) { toast.error('Cochez au moins une classe ouverte.'); return; }
    if (draft.sessionStart && draft.sessionEnd && draft.sessionEnd < draft.sessionStart) { toast.error('La fin de session est avant la rentrée.'); return; }
    setSaving(true);
    try {
      await AcademieSettingsService.save(draft, user?.fullName ?? null);
      setSettings(draft);
      setEditing(false);
      toast.success('Session académique enregistrée');
    } catch (error: any) {
      toast.error(`Non enregistré.${error?.message ? ` (Détail : ${error.message})` : ''}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="rounded-[20px] border border-[#E7E1D6] bg-white p-4 space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2">
          <GraduationCap className="h-5 w-5 text-[#0E4D3F] flex-shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold text-sm text-[#1C2321]">Session académique</p>
            <p className="text-xs text-[#5B6461]">
              {settings.sessionStart
                ? `${open ? 'Ouverte' : 'Fermée'} — rentrée le ${frDate(settings.sessionStart)}${settings.sessionEnd ? `, fin le ${frDate(settings.sessionEnd)}` : ''}`
                : "Pas encore ouverte : les rapports seront proposés chaque dimanche dès la rentrée."}
            </p>
            <p className="text-xs text-[#5B6461]">Classes ouvertes : {settings.openClasses.join(', ')}</p>
          </div>
        </div>
        {!editing && (
          <button type="button" onClick={() => { setDraft(settings); setEditing(true); }} className="text-sm font-medium text-[#0E4D3F] hover:underline flex-shrink-0">
            Modifier
          </button>
        )}
      </div>
      {editing && (
        <div className="space-y-3 border-t border-[#EFEAE0] pt-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block">
              <span className="block text-sm font-medium text-gray-700 mb-1">Date de rentrée</span>
              <input type="date" value={draft.sessionStart ?? ''} onChange={(e) => setDraft((d) => ({ ...d, sessionStart: e.target.value || null }))} className="w-full px-3 py-2.5 border border-[#D8D1C4] rounded-[10px] bg-white text-base sm:text-sm" />
            </label>
            <label className="block">
              <span className="block text-sm font-medium text-gray-700 mb-1">Fin de session (facultatif)</span>
              <input type="date" value={draft.sessionEnd ?? ''} onChange={(e) => setDraft((d) => ({ ...d, sessionEnd: e.target.value || null }))} className="w-full px-3 py-2.5 border border-[#D8D1C4] rounded-[10px] bg-white text-base sm:text-sm" />
            </label>
          </div>
          <div>
            <p className="text-sm font-medium text-gray-700 mb-1">Classes ouvertes</p>
            <div className="flex flex-wrap gap-3">
              {ACADEMIE_CLASSES.map((c) => (
                <label key={c} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={draft.openClasses.includes(c)} onChange={() => toggleClass(c)} />
                  {c}
                </label>
              ))}
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setEditing(false)} className="px-3 py-2 text-sm font-medium text-gray-700 border border-gray-300 rounded-lg">Annuler</button>
            <button type="button" onClick={save} disabled={saving} className="px-3 py-2 text-sm font-medium text-white bg-[#0E4D3F] rounded-lg disabled:opacity-50">
              {saving ? 'Enregistrement…' : 'Enregistrer'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
