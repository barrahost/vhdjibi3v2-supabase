import { useEffect, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { CulteDirectory } from '../services/culteDirectory.service';
import { CulteDelegationService } from '../services/culteDelegation.service';

export interface Assignee {
  id: string;
  name: string;
}

/**
 * Personnes à qui confier une action d'un département : son (ses) responsable(s), les membres qui ont un compte
 * (fiche B.O.S.S) et la personne qui remplit le rapport.
 */
export function useDepartmentAssignees(departmentId: string | null | undefined): Assignee[] {
  const { user } = useAuth();
  const [list, setList] = useState<Assignee[]>([]);
  const me = user ? { id: (user as any).id as string, name: ((user as any).fullName as string) || 'Moi' } : null;

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const people = new Map<string, string>();
      if (me?.id) people.set(me.id, me.name);
      if (departmentId) {
        const [users, members] = await Promise.all([
          CulteDirectory.users().catch(() => []),
          CulteDelegationService.departmentMembers(departmentId).catch(() => []),
        ]);
        users.filter((u) => u.ledDepartmentIds.includes(departmentId)).forEach((u) => people.set(u.id, u.fullName));
        members.forEach((m) => people.set(m.userId, m.fullName));
      }
      if (!cancelled) {
        setList(Array.from(people.entries()).map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, 'fr')));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [departmentId, me?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  return list;
}
