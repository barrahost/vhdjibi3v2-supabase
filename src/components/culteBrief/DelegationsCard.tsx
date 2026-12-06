import { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, UserCheck } from 'lucide-react';
import toast from 'react-hot-toast';
import type { CulteAccess } from '../../hooks/useCulteAccess';
import { CulteDirectory, type DirectoryDepartment } from '../../services/culteDirectory.service';
import { CulteDelegationService, type CulteDelegation, type DelegationScope, type DepartmentMember } from '../../services/culteDelegation.service';
import { DEPARTMENT_NAME_BY_REPORT_TYPE, DEPARTMENT_TO_REPORT_TYPE, normalizeDeptName } from '../../types/culteReport.types';

const SCOPE_LABELS: Record<DelegationScope, string> = {
  controle: 'Contrôle',
  rapport: 'Rapport',
  brief: 'Brief',
};

const SCOPE_HELP: Record<DelegationScope, string> = {
  controle: 'Coche les points de contrôle du département',
  rapport: 'Remplit et envoie le rapport de culte du département',
  brief: 'Prépare le brief et le partage (« Marquer prêt et prévenir »)',
};

/** Droits qu'on peut déléguer dans ce département. */
function scopesFor(department: DirectoryDepartment): DelegationScope[] {
  const name = normalizeDeptName(department.name);
  const scopes: DelegationScope[] = ['controle'];
  if (DEPARTMENT_TO_REPORT_TYPE[name]) scopes.push('rapport');
  if (name === normalizeDeptName(DEPARTMENT_NAME_BY_REPORT_TYPE.worship)) scopes.push('brief');
  return scopes;
}

interface DepartmentBlockProps {
  department: DirectoryDepartment;
  delegations: CulteDelegation[];
  access: CulteAccess;
  onChanged: () => void;
}

function DepartmentBlock({ department, delegations, access, onChanged }: DepartmentBlockProps) {
  const [members, setMembers] = useState<DepartmentMember[] | null>(null);
  const [saving, setSaving] = useState<string | null>(null);
  const scopes = scopesFor(department);

  useEffect(() => {
    let cancelled = false;
    CulteDelegationService.departmentMembers(department.id)
      .then((list) => !cancelled && setMembers(list.filter((m) => m.userId !== access.userId)))
      .catch(() => !cancelled && setMembers([]));
    return () => {
      cancelled = true;
    };
  }, [department.id, access.userId]);

  const toggle = async (member: DepartmentMember, scope: DelegationScope) => {
    const current = delegations.find((d) => d.userId === member.userId)?.scopes ?? [];
    const next = current.includes(scope) ? current.filter((s) => s !== scope) : [...current, scope];
    setSaving(`${member.userId}|${scope}`);
    try {
      await CulteDelegationService.set(department, member, next, { id: access.userId, name: access.userName });
      toast.success(
        current.includes(scope)
          ? `${SCOPE_LABELS[scope]} : délégation retirée à ${member.fullName}`
          : `${SCOPE_LABELS[scope]} délégué à ${member.fullName}`
      );
      onChanged();
    } catch (error: any) {
      toast.error(error?.message || "Erreur lors de l'enregistrement");
    } finally {
      setSaving(null);
    }
  };

  return (
    <div className="space-y-2">
      <p className="text-sm font-semibold text-[#1C2321]">{department.name}</p>
      {members === null ? (
        <p className="text-sm text-[#5B6461]">Chargement des membres…</p>
      ) : members.length === 0 ? (
        <p className="text-sm text-[#5B6461]">
          Aucun membre de ce département n'a de compte dans l'appli (ils sont retrouvés par leur fiche B.O.S.S et leur numéro de téléphone).
        </p>
      ) : (
        <ul className="divide-y divide-[#E7E1D6] rounded-xl border border-[#E7E1D6]">
          {members.map((member) => {
            const given = delegations.find((d) => d.userId === member.userId)?.scopes ?? [];
            return (
              <li key={member.userId} className="flex flex-wrap items-center gap-2 px-3 py-2.5" data-testid={`delegation-${member.userId}`}>
                <span className="flex-1 min-w-[8rem] text-sm text-[#1C2321]">{member.fullName}</span>
                <div className="flex flex-wrap gap-1.5" role="group" aria-label={`Délégations de ${member.fullName}`}>
                  {scopes.map((scope) => {
                    const on = given.includes(scope);
                    return (
                      <button
                        key={scope}
                        type="button"
                        aria-pressed={on}
                        title={SCOPE_HELP[scope]}
                        disabled={saving === `${member.userId}|${scope}`}
                        onClick={() => toggle(member, scope)}
                        className={`min-h-[36px] px-3 rounded-full text-xs font-semibold border transition-colors disabled:opacity-50 ${
                          on ? 'bg-[#0E4D3F] text-white border-[#0E4D3F]' : 'bg-white text-[#5B6461] border-[#E7E1D6] hover:border-[#0E4D3F]/40'
                        }`}
                      >
                        {on ? '✓ ' : ''}
                        {SCOPE_LABELS[scope]}
                      </button>
                    );
                  })}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/**
 * Carte « Délégations » (responsable de département) : confier le contrôle, le rapport ou, pour la Gestion des cultes,
 * le brief à un membre du département. Les membres voient déjà les informations de leur département, en lecture.
 */
export function DelegationsCard({ access }: { access: CulteAccess }) {
  const [departments, setDepartments] = useState<DirectoryDepartment[]>([]);
  const [delegations, setDelegations] = useState<CulteDelegation[]>([]);
  const [open, setOpen] = useState(false);

  const led = useMemo(() => departments.filter((d) => access.leaderDepartmentIds.includes(d.id) && d.involved), [departments, access.leaderDepartmentIds]);

  const reload = useCallback(() => {
    if (access.leaderDepartmentIds.length === 0) return;
    CulteDelegationService.listForDepartments(access.leaderDepartmentIds).then(setDelegations).catch(() => undefined);
  }, [access.leaderDepartmentIds]);

  useEffect(() => {
    if (access.leaderDepartmentIds.length === 0) return;
    CulteDirectory.departments().then(setDepartments).catch(() => undefined);
    reload();
  }, [access.leaderDepartmentIds, reload]);

  if (led.length === 0) return null;
  const count = delegations.filter((d) => d.scopes.length > 0).length;

  return (
    <section className="bg-white border border-[#E7E1D6] rounded-2xl" data-testid="delegations-card">
      <button type="button" onClick={() => setOpen((v) => !v)} className="w-full flex items-center gap-3 px-4 py-3.5 text-left" aria-expanded={open}>
        <span className="w-10 h-10 rounded-xl bg-[#E7F0EC] text-[#0E4D3F] inline-flex items-center justify-center flex-shrink-0">
          <UserCheck className="w-5 h-5" aria-hidden="true" />
        </span>
        <span className="flex-1 min-w-0 flex flex-col gap-0.5">
          <strong className="text-base text-[#1C2321]">Délégations</strong>
          <span className="text-sm text-[#5B6461]">
            {count > 0 ? `${count} membre(s) avec une délégation` : 'Confier le contrôle ou le rapport à un membre de votre département'}
          </span>
        </span>
        {open ? <ChevronDown className="w-5 h-5 text-[#5B6461]" /> : <ChevronRight className="w-5 h-5 text-[#5B6461]" />}
      </button>
      {open && (
        <div className="border-t border-[#E7E1D6] px-4 py-4 space-y-4">
          <p className="text-sm text-[#5B6461]">
            Les membres de votre département voient le brief, le contrôle et les rapports du département. Touchez un droit pour le
            confier à un membre ; touchez-le à nouveau pour le retirer. Vous gardez tous vos droits.
          </p>
          {led.map((department) => (
            <DepartmentBlock
              key={department.id}
              department={department}
              delegations={delegations.filter((d) => d.departmentId === department.id)}
              access={access}
              onChanged={reload}
            />
          ))}
        </div>
      )}
    </section>
  );
}
