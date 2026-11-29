// Assistant IA de l'application (« Amos ») : répond aux questions d'utilisation de la Bergerie.
//
// Secret à définir dans Supabase (Edge Functions > Secrets) :
//   ANTHROPIC_API_KEY   (clé créée dans la Claude Console ; ne jamais la mettre dans l'appli ni la partager)
//
// Appels (POST, corps JSON) :
//   Question : { churchId, userId, messages: [{ role: 'user' | 'assistant', content }], context: { page, pageTitle, roleLabels, menu } }
//     -> { reply } ou { error }
//   Synthèse du débrief : { churchId, userId, action: 'debrief-synthesis', debrief: { culte, date, theme, departments, sheets, nok, actions } }
//     -> { synthesis: { planned, happened, worked, failed, why, decision, arbitration, conclusion, actions: [...] } } ou { error }
//     (aucune donnée de personne : seulement les fiches de débrief des départements et le contrôle)
//   Résumé de la semaine (pasteurs) : { churchId, userId, action: 'weekly-summary', facts: { ...chiffres de la semaine } }
//     -> { summary: { headline, highlights: string[], attention: string[], suggestion } } ou { error }
//     (seulement des chiffres et des constats d'organisation, aucun nom ni numéro)
//
// L'assistant explique comment se servir de l'appli et répond aux questions sur les données de l'église
// avec deux outils de lecture (lire_donnees, compter_donnees). Chaque lecture est limitée aux droits de la
// personne (ses âmes, son département, tout pour les pasteurs et administrateurs), d'après son compte en base.
// La date de naissance et l'âge ne sont jamais transmis ; aucun outil n'écrit dans la base.
// Garde-fous : utilisateur actif vérifié, questions limitées par personne et par église et par jour
// (table assistant_usage, script 2026-11-28_assistant_ia.sql).
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import Anthropic from 'npm:@anthropic-ai/sdk@1.14.0';

const ASSISTANT_NAME = 'Amos';
const MODEL = 'claude-opus-5-5';
/** Questions par personne et par jour, et pour toute l'église par jour (maîtrise du coût). */
const MAX_PER_USER_PER_DAY = 30;
const MAX_PER_CHURCH_PER_DAY = 500;
const MAX_MESSAGE_CHARS = 2000;
const MAX_HISTORY = 12;
/** Lectures de données au plus par question (chaque lecture est un aller-retour avec le modèle). */
const MAX_TOOL_ROUNDS = 6;

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

const db = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '');
const anthropic = new Anthropic({ apiKey: Deno.env.get('ANTHROPIC_API_KEY') ?? '' });

// ── Données de l'église : ce qu'Amos peut lire, selon les droits de la personne ─────────────────────
// Toutes les lectures passent par ces outils : la portée (ses âmes, son département, tout) est imposée ici,
// côté serveur, d'après le compte enregistré en base, jamais d'après ce qu'envoie l'appli.
// Les dates de naissance et l'âge ne sont jamais transmis au modèle (ni lus, ni filtrables).

type Actor = {
  id: string;
  name: string;
  keys: string[]; // id et uid : un berger peut être enregistré sous l'un ou l'autre
  full: boolean; // administrateurs et pasteurs : toutes les données
  allSouls: boolean; // ADN : toutes les âmes
  deptIds: string[]; // départements dirigés, ou où sert le stagiaire
  deptNames: string[];
  familyIds: string[]; // familles de service dont la personne est responsable
};

const FULL_ACCESS_ROLES = ['admin', 'super_admin', 'pasteur', 'pasteur_assistant'];

async function loadActor(churchId: string, userId: string): Promise<Actor | null> {
  const { data } = await db
    .from('users')
    .select('id, uid, full_name, role, business_profiles, phone')
    .eq('church_id', churchId)
    .eq('id', userId)
    .limit(1);
  const row: any = data?.[0];
  if (!row) {
    const { data: admins } = await db.from('admins').select('id, uid, full_name').eq('id', userId).limit(1);
    const admin: any = admins?.[0];
    if (!admin) return null;
    const keys = [admin.id, admin.uid].filter(Boolean);
    return { id: admin.id, name: admin.full_name || 'Administrateur', keys, full: true, allSouls: true, deptIds: [], deptNames: [], familyIds: [] };
  }
  const profiles: any[] = Array.isArray(row.business_profiles) ? row.business_profiles.filter(Boolean) : [];
  const types = new Set<string>([row.role, ...profiles.map((p) => p?.type)].filter(Boolean));
  const keys: string[] = Array.from(new Set([row.id, row.uid].filter(Boolean)));
  const full = [...types].some((t) => FULL_ACCESS_ROLES.includes(t));

  const deptIds = new Set<string>();
  for (const p of profiles) {
    if (p?.type !== 'department_leader' && p?.type !== 'pasteur_assistant') continue;
    for (const id of [...(Array.isArray(p.departmentIds) ? p.departmentIds : []), p.departmentId]) if (id) deptIds.add(String(id));
  }
  // Stagiaire : les départements de sa fiche B.O.S.S (retrouvée par son numéro, comme dans l'appli)
  const digits = String(row.phone ?? '').replace(/\D/g, '').slice(-8);
  if (types.has('intern') && digits.length === 8) {
    const { data: servants } = await db.from('servants').select('department_ids, department_id').eq('church_id', churchId).ilike('phone', `%${digits}`);
    for (const s of servants ?? []) {
      for (const id of [...((s as any).department_ids ?? []), (s as any).department_id]) if (id) deptIds.add(String(id));
    }
  }
  let deptNames: string[] = [];
  if (deptIds.size > 0) {
    const { data: depts } = await db.from('departments').select('id, name').eq('church_id', churchId).in('id', [...deptIds]);
    deptNames = (depts ?? []).map((d: any) => d.name).filter(Boolean);
  }
  const { data: families } = await db.from('service_families').select('id').eq('church_id', churchId).in('leader_id', keys);
  return {
    id: row.id,
    name: row.full_name || '',
    keys,
    full,
    allSouls: full || types.has('adn'),
    deptIds: [...deptIds],
    deptNames,
    familyIds: (families ?? []).map((f: any) => f.id),
  };
}

function actorScopeText(a: Actor): string {
  if (a.full) return "toutes les données de l'église (administrateur ou pasteur)";
  const parts = [a.allSouls ? "toutes les âmes de l'église (ADN), leurs présences et interactions" : 'ses âmes suivies, leurs présences et ses interactions', 'ses âmes évangélisées', 'ses propres demandes de congé et d’absence'];
  if (a.deptNames.length) parts.push(`les B.O.S.S, rapports, débriefs, contrôles et actions de : ${a.deptNames.join(', ')}`);
  if (a.familyIds.length) parts.push('les âmes de sa famille de service');
  parts.push("les informations générales (départements, familles, cultes, replays, annonces, noms et rôles des comptes)");
  return parts.join(' ; ');
}

/** Une portée : 'all', un refus expliqué, ou un filtre imposé (conditions « or » PostgREST, sans parenthèses, ou liste de valeurs). */
type Scope = 'all' | { deny: string } | { or: string } | { in: [string, string[]] };
const list = (values: string[]) => `(${values.map((v) => `"${String(v).replace(/["\\]/g, '')}"`).join(',')})`;
const NONE = '__aucun__'; // valeur qui ne correspond à rien (liste vide)
const orOf = (conds: [string, string[]][]) => {
  const used = conds.filter(([, v]) => v.length > 0);
  return used.length ? { or: used.map(([c, v]) => `${c}.in.${list(v)}`).join(',') } : { in: ['id', [NONE]] as [string, string[]] };
};
const NO_DEPT = { deny: "réservé aux responsables et stagiaires du département, et à la direction de l'église" };
const PASTORS_ONLY = { deny: 'réservé aux pasteurs et administrateurs' };

const soulScope = (a: Actor): Scope =>
  a.allSouls ? 'all' : orOf([['shepherd_id', a.keys], ['evangelist_id', a.keys], ['service_family_id', a.familyIds]]);
const deptScope = (column: 'department_id' | 'department_name') => (a: Actor): Scope =>
  a.full ? 'all' : a.deptIds.length ? { in: [column, column === 'department_id' ? a.deptIds : a.deptNames] } : NO_DEPT;

/** Tables lisibles. La description sert au modèle (colonnes utiles) ; « publicCols » limite les colonnes hors administration. */
const TABLES: Record<string, { about: string; scope: (a: Actor) => Scope; publicCols?: string[]; allowFields?: string[] }> = {
  souls: {
    about: "âmes (membres suivis) : full_name, gender, phone, location, status, first_visit_date, shepherd_id (berger), service_family_id, is_servant, spiritual_profile (nouvelle naissance, baptême, académie…), origin_source, created_at",
    scope: soulScope,
  },
  interactions: {
    about: 'contacts des bergers avec les âmes : soul_id, shepherd_id, type (call, visit, message, sms, other), date, notes',
    scope: (a) => (a.allSouls ? 'all' : orOf([['shepherd_id', a.keys]])),
  },
  attendances: {
    about: 'présences aux cultes : soul_id, shepherd_id, date (jour du culte), present (true/false), notes',
    scope: (a) => (a.allSouls ? 'all' : orOf([['shepherd_id', a.keys]])),
  },
  evangelized_souls: {
    about:
      "âmes évangélisées : full_name, gender, phone, location, evangelization_date, evangelization_location, evangelist_id (vide = non attribuée), interviewer_name, status, gave_life_to_jesus, attended_community, planned_service, prayer_topics, notes, imported_to_soul_id (devenue âme suivie), created_at",
    scope: (a) => (a.allSouls ? 'all' : orOf([['evangelist_id', a.keys], ['created_by', a.keys]])),
  },
  birthdays: {
    about:
      "anniversaires : full_name, anniversaire (JJ/MM, sans année), phone, soul_id, shepherd_id, is_sent (vœux envoyés). Pour filtrer par date : birth_date au format MM-JJ (ex. contient « 11- » pour novembre)",
    scope: (a) => (a.allSouls ? 'all' : orOf([['shepherd_id', a.keys]])),
    // MM-JJ, sans année : peut servir de filtre et de tri
    allowFields: ['birth_date'],
  },
  servants: {
    about: 'B.O.S.S (serviteurs des départements) : full_name, gender, phone, email, department_id, department_ids, is_head (responsable), is_shepherd, status, promotion_date',
    scope: (a) => (a.full ? 'all' : a.deptIds.length ? { or: `department_id.in.${list(a.deptIds)},department_ids.ov.{${a.deptIds.map((d) => `"${d}"`).join(',')}}` } : NO_DEPT),
  },
  users: {
    about: "comptes de l'appli (bergers, stagiaires, responsables, pasteurs…) : full_name, role, business_profiles (profils et départements), phone, status, last_login_at, created_at. id ou uid = shepherd_id/evangelist_id des autres tables",
    scope: () => 'all',
    publicCols: ['id', 'uid', 'full_name', 'nickname', 'role', 'status'],
  },
  departments: { about: 'départements : name, description, leader, status', scope: () => 'all' },
  service_families: { about: 'familles de service : name, leader, leader_id, shepherd_ids, status', scope: () => 'all' },
  culte_events: { about: 'cultes (un par date et horaire) : service_date, meeting_type_name', scope: () => 'all' },
  culte_reports: {
    about:
      "rapports de culte des départements : report_type (worship = Gestion des cultes, adn, emeraude, sainte_cene, sono, academie, finance), department_name, service_date, meeting_type_name, submitted_by_name, data (détails du rapport, ex. data.totalParticipants, data.totalNewMembers), notes, needs_notes",
    scope: (a) => (a.full ? 'all' : a.deptIds.length ? orOf([['department_id', a.deptIds], ['submitted_by', a.keys]]) : orOf([['submitted_by', a.keys]])),
  },
  culte_debriefs: {
    about: 'fiches de débrief des départements : event_id, department_name, positives, difficulties, causes, needs, solutions, submitted_by_name',
    scope: deptScope('department_id'),
  },
  culte_checklist_items: {
    about: 'contrôle avant culte : event_id, department_name, task, status (ok, nok, pending), responsible_name, observation, checked_by_name',
    scope: deptScope('department_id'),
  },
  culte_report_needs: {
    about:
      "plan d'actions : department_name, description, decision, cause, priority (low, medium, high), status (open, in_progress, done, dropped), due_date, responsible_name, needs_arbitration, event_id, created_at",
    scope: deptScope('department_name'),
  },
  culte_meetings: {
    about: "brief et débrief général d'un culte : event_id, kind (brief, debrief), status, content (thème, prédicateur, programme, réponses du débrief)",
    scope: (a) => (a.full || a.deptIds.length ? 'all' : NO_DEPT),
  },
  department_activities: { about: 'activités des départements : department_id, title, type, date, notes', scope: deptScope('department_id') },
  leave_requests: {
    about: 'demandes de congé des serviteurs : user_name, user_role, start_date, end_date, status (pending, approved, rejected), rejection_reason, submitted_at',
    scope: (a) => (a.full ? 'all' : orOf([['user_id', a.keys]])),
  },
  absence_requests: {
    about: "demandes d'absence : user_name, user_role, start_date, end_date, reason, status, submitted_at",
    scope: (a) => (a.full ? 'all' : orOf([['user_id', a.keys]])),
  },
  prayer_requests: { about: 'demandes de prière : category, subject, status, submitted_at', scope: (a) => (a.full ? 'all' : PASTORS_ONLY) },
  testimonies: { about: 'témoignages : category, content, full_name, share_consent, status, submitted_at', scope: (a) => (a.full ? 'all' : PASTORS_ONLY) },
  teachings: { about: 'replays des enseignements : title, speaker, theme, category, date, plays, status', scope: () => 'all' },
  announcements: { about: "annonces de l'église : title, content, is_active, created_at", scope: () => 'all' },
};

const DATA_GUIDE = `Données de l'église — tu peux les consulter avec les outils lire_donnees et compter_donnees, dans la limite des droits de la personne (indiqués dans le contexte ; l'outil applique lui-même ces limites).
Tables (table : contenu et colonnes utiles ; chaque ligne a aussi id et created_at) :
${Object.entries(TABLES)
  .map(([name, t]) => `- ${name} : ${t.about}`)
  .join('\n')}
Les résultats ajoutent le nom à côté des identifiants (ex. shepherd_id_nom, soul_id_nom, department_id_nom, event_id_nom).
Suivi des âmes — deux sortes d'âmes à suivre :
- un berger suit les âmes de la table souls (shepherd_id = lui) ;
- un stagiaire ou un évangéliste suit surtout ses âmes évangélisées (table evangelized_souls, evangelist_id = lui, status active, imported_to_soul_id vide). Une âme évangélisée est « à relancer » quand elle n'a JAMAIS été contactée (même enregistrée hier), ou quand son dernier contact date de plus de 3 jours : c'est la règle de la page « À relancer » et du tableau de bord, donne les mêmes résultats qu'elles. Pour noter un contact avec une âme évangélisée : page « À relancer », bouton « Noter le résultat » (pas « + Interaction », réservé aux âmes suivies comme berger).
- Les contacts sont tous dans interactions : soul_id y désigne une âme (souls) ou une âme évangélisée (evangelized_souls).
Pour une question sur « mes âmes », « qui contacter », « qui relancer » : regarde les deux sortes d'âmes de la personne, puis ses interactions. Ne réponds pas « aucune âme » avant d'avoir regardé aussi ses âmes évangélisées.
Pour chercher une personne par son nom, utilise l'opérateur « contient » sur full_name avec un seul mot du nom (les accents sont ignorés).
Les dates sont au format AAAA-MM-JJ ; pour « cette semaine » ou « ce mois », pars de la date du jour donnée dans le contexte.`;

const SENSITIVE_KEY = (key: string) =>
  /password|token|secret|birth|naissance|coordinates|photo_url|audio_url|file_url|thumbnail/i.test(key) ||
  /^(age|ages|age_range|agerange|tranche_?age)$/i.test(key);
const FIELD_RE = /^[a-z_][a-z0-9_]*(->>?[A-Za-z_][A-Za-z0-9_]*)*$/;
const OPERATORS = ['egal', 'different', 'contient', 'superieur_ou_egal', 'inferieur_ou_egal', 'superieur', 'inferieur', 'dans_liste', 'vide', 'non_vide'] as const;

const FILTERS_SCHEMA = {
  type: 'array',
  description: 'Conditions combinées (toutes doivent être vraies).',
  items: {
    type: 'object',
    properties: {
      champ: { type: 'string', description: "Colonne, ou chemin JSON comme data->>totalParticipants" },
      operateur: { type: 'string', enum: [...OPERATORS] },
      valeur: { description: 'Texte, nombre, booléen, ou liste pour dans_liste. Inutile pour vide et non_vide.' },
    },
    required: ['champ', 'operateur'],
  },
} as const;

const DATA_TOOLS = [
  {
    name: 'lire_donnees',
    description:
      "Lit des lignes d'une table de l'église (dans la limite des droits de la personne). Renvoie le nombre total de lignes correspondantes et au plus « limite » lignes.",
    input_schema: {
      type: 'object',
      properties: {
        table: { type: 'string', enum: Object.keys(TABLES) },
        filtres: FILTERS_SCHEMA,
        champs: { type: 'array', items: { type: 'string' }, description: 'Colonnes à renvoyer (toutes si absent).' },
        tri: {
          type: 'object',
          properties: { champ: { type: 'string' }, ordre: { type: 'string', enum: ['croissant', 'decroissant'] } },
          required: ['champ'],
        },
        limite: { type: 'integer', minimum: 1, maximum: 100, description: 'Par défaut 30.' },
      },
      required: ['table'],
    },
  },
  {
    name: 'compter_donnees',
    description:
      "Compte les lignes d'une table (dans la limite des droits de la personne), avec en option un regroupement par une colonne (ex. compter les âmes par berger : regrouper_par shepherd_id).",
    input_schema: {
      type: 'object',
      properties: {
        table: { type: 'string', enum: Object.keys(TABLES) },
        filtres: FILTERS_SCHEMA,
        regrouper_par: { type: 'string', description: 'Colonne de regroupement (facultatif).' },
      },
      required: ['table'],
    },
  },
];

/** Motif « contient » insensible aux accents : chaque voyelle ou c accepte n'importe quelle lettre. */
function accentInsensitive(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[%*_]/g, '')
    .replace(/[aeiouc]/gi, '_');
}

function applyScope(query: any, scope: Scope) {
  if (scope === 'all') return query;
  if ('or' in scope) return query.or(scope.or);
  if ('in' in scope) return query.in(scope.in[0], scope.in[1].length ? scope.in[1] : [NONE]);
  return query;
}

function applyFilters(query: any, filters: unknown, allowed: string[] = []): { query: any; error?: string } {
  if (filters === undefined || filters === null) return { query };
  if (!Array.isArray(filters)) return { query, error: 'filtres doit être une liste' };
  for (const f of filters.slice(0, 12)) {
    const field = String(f?.champ ?? '');
    if (!FIELD_RE.test(field)) return { query, error: `champ invalide : ${field}` };
    if (!allowed.includes(field) && (SENSITIVE_KEY(field.split('->')[0]) || SENSITIVE_KEY(field.split(/->>?/).pop() ?? ''))) {
      return { query, error: `le champ ${field} n'est pas accessible (date de naissance, âge et informations de connexion sont exclus)` };
    }
    const v = f?.valeur;
    switch (f?.operateur) {
      case 'egal': query = query.eq(field, v); break;
      case 'different': query = query.neq(field, v); break;
      case 'contient': query = query.ilike(field, `%${accentInsensitive(String(v ?? ''))}%`); break;
      case 'superieur_ou_egal': query = query.gte(field, v); break;
      case 'inferieur_ou_egal': query = query.lte(field, v); break;
      case 'superieur': query = query.gt(field, v); break;
      case 'inferieur': query = query.lt(field, v); break;
      case 'dans_liste': query = query.in(field, Array.isArray(v) ? v.slice(0, 200) : [v]); break;
      case 'vide': query = query.is(field, null); break;
      case 'non_vide': query = query.not(field, 'is', null); break;
      default: return { query, error: `opérateur inconnu : ${f?.operateur}` };
    }
  }
  return { query };
}

function clean(value: unknown, depth = 0): unknown {
  if (Array.isArray(value)) return value.slice(0, 50).map((v) => clean(v, depth + 1));
  if (value && typeof value === 'object') {
    if (depth > 4) return '…';
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY(k) || k === 'church_id' || v === null || v === '' || (Array.isArray(v) && v.length === 0)) continue;
      out[k] = clean(v, depth + 1);
    }
    return out;
  }
  if (typeof value === 'string' && value.length > 600) return `${value.slice(0, 600)}…`;
  return value;
}

/** Ajoute le nom à côté des identifiants (berger, âme, département, culte…), pour éviter des allers-retours. */
async function addNames(churchId: string, rows: any[]) {
  const collect = (fields: string[]) => Array.from(new Set(rows.flatMap((r) => fields.map((f) => r[f])).filter((v) => typeof v === 'string' && v)));
  const personFields = ['shepherd_id', 'evangelist_id', 'created_by', 'user_id', 'leader_id', 'responsible_id', 'submitted_by', 'checked_by', 'updated_by', 'imported_by'];
  const lookups: [string[], string, string, (r: any) => string, string[]][] = [
    [personFields, 'users', 'id, uid, full_name', (r) => r.full_name, ['id', 'uid']],
    [['soul_id'], 'souls', 'id, full_name', (r) => r.full_name, ['id']],
    // Une interaction peut concerner une âme évangélisée (même colonne soul_id)
    [['soul_id'], 'evangelized_souls', 'id, full_name', (r) => `${r.full_name} (âme évangélisée)`, ['id']],
    [['servant_id'], 'servants', 'id, full_name', (r) => r.full_name, ['id']],
    [['department_id'], 'departments', 'id, name', (r) => r.name, ['id']],
    [['service_family_id'], 'service_families', 'id, name', (r) => r.name, ['id']],
    [['event_id'], 'culte_events', 'id, service_date, meeting_type_name', (r) => `${r.service_date} ${r.meeting_type_name ?? ''}`.trim(), ['id']],
  ];
  for (const [fields, table, cols, label, keys] of lookups) {
    const ids = collect(fields).slice(0, 300);
    if (ids.length === 0) continue;
    const names = new Map<string, string>();
    for (const key of keys) {
      const { data } = await db.from(table).select(cols).eq('church_id', churchId).in(key, ids);
      for (const r of (data ?? []) as any[]) if (r[key]) names.set(r[key], label(r));
    }
    for (const r of rows) for (const f of fields) if (names.has(r[f]) && !r[`${f}_nom`]) r[`${f}_nom`] = names.get(r[f]);
  }
}

async function runDataTool(name: string, input: any, actor: Actor, churchId: string): Promise<{ content: string; isError?: boolean }> {
  const fail = (message: string) => ({ content: JSON.stringify({ erreur: message }), isError: true });
  const table = String(input?.table ?? '');
  const def = TABLES[table];
  if (!def) return fail(`table inconnue : ${table}`);
  const scope = def.scope(actor);
  if (typeof scope === 'object' && 'deny' in scope) return fail(`Pas d'accès à ${table} pour cette personne : ${scope.deny}.`);
  const restricted = !actor.full && def.publicCols ? def.publicCols : null;
  const allowed = def.allowFields ?? [];
  if (restricted && Array.isArray(input?.filtres) && input.filtres.some((f: any) => !restricted.includes(String(f?.champ ?? '')))) {
    return fail(`seules ces colonnes sont accessibles dans ${table} : ${restricted.join(', ')}`);
  }

  if (name === 'compter_donnees') {
    const groupBy = input?.regrouper_par ? String(input.regrouper_par) : '';
    if (groupBy && (!FIELD_RE.test(groupBy) || SENSITIVE_KEY(groupBy) || (restricted && !restricted.includes(groupBy)))) {
      return fail(`regroupement impossible par ${groupBy}`);
    }
    if (!groupBy) {
      const built = applyFilters(applyScope(db.from(table).select('id', { count: 'exact', head: true }).eq('church_id', churchId), scope), input?.filtres, allowed);
      if (built.error) return fail(built.error);
      const { count, error } = await built.query;
      if (error) return fail(error.message);
      return { content: JSON.stringify({ table, total: count ?? 0 }) };
    }
    const tally = new Map<string, number>();
    let total = 0;
    for (let from = 0; from < 20000; from += 1000) {
      const built = applyFilters(applyScope(db.from(table).select(groupBy).eq('church_id', churchId), scope), input?.filtres, allowed);
      if (built.error) return fail(built.error);
      const { data, error } = await built.query.range(from, from + 999);
      if (error) return fail(error.message);
      for (const r of (data ?? []) as any[]) {
        const key = Object.values(r)[0];
        const k = key === null || key === undefined || key === '' ? '(vide)' : String(key);
        tally.set(k, (tally.get(k) ?? 0) + 1);
        total++;
      }
      if (!data || data.length < 1000) break;
    }
    const groups = [...tally.entries()].sort((x, y) => y[1] - x[1]).slice(0, 60).map(([valeur, nombre]) => ({ [groupBy]: valeur, nombre }));
    await addNames(churchId, groups);
    return { content: JSON.stringify({ table, total, groupes: groups, ...(tally.size > 60 ? { note: `${tally.size} groupes, 60 plus grands affichés` } : {}) }) };
  }

  if (name !== 'lire_donnees') return fail(`outil inconnu : ${name}`);
  let fields = Array.isArray(input?.champs) ? input.champs.map(String).filter((f: string) => FIELD_RE.test(f) && !f.includes('->') && !SENSITIVE_KEY(f)) : [];
  if (restricted) fields = fields.length ? fields.filter((f: string) => restricted.includes(f)) : restricted;
  const limit = Math.min(Math.max(Number(input?.limite) || 30, 1), 100);
  const built = applyFilters(
    applyScope(db.from(table).select(fields.length ? fields.join(',') : '*', { count: 'exact' }).eq('church_id', churchId), scope),
    input?.filtres,
    allowed
  );
  if (built.error) return fail(built.error);
  let query = built.query;
  const sortField = input?.tri?.champ ? String(input.tri.champ) : '';
  if (sortField) {
    if (!FIELD_RE.test(sortField) || (SENSITIVE_KEY(sortField) && !allowed.includes(sortField))) return fail(`tri impossible par ${sortField}`);
    query = query.order(sortField, { ascending: input?.tri?.ordre !== 'decroissant', nullsFirst: false });
  }
  const { data, count, error } = await query.limit(limit);
  if (error) return fail(error.message);
  const rows = ((data ?? []) as any[]).map((r) => {
    // Anniversaire : jour et mois seulement, jamais l'année
    if (table === 'birthdays' && typeof r.birth_date === 'string') {
      const m = r.birth_date.match(/^(\d{2})-(\d{2})$/);
      if (m) r.anniversaire = `${m[2]}/${m[1]}`;
    }
    return r;
  });
  await addNames(churchId, rows);
  let content = JSON.stringify({ table, total: count ?? rows.length, affichees: rows.length, lignes: rows.map((r) => clean(r)) });
  if (content.length > 40000) content = `${content.slice(0, 40000)}… (résultat coupé : demande moins de colonnes ou moins de lignes)`;
  return { content };
}

// ── Ce que l'assistant sait de l'appli (stable : mis en cache d'une question à l'autre) ──────────────
const GUIDE = `Tu es ${ASSISTANT_NAME}, l'assistant de l'application « Bergerie », l'application de gestion de l'église (suivi des âmes, bergers, départements, cultes).
Tu aides les utilisateurs (bergers, responsables de département, stagiaires, pasteurs, administrateurs) à se servir de l'application.

Comment répondre :
- En français, en vouvoyant, avec des phrases simples : beaucoup d'utilisateurs sont sur téléphone et ne sont pas à l'aise avec l'informatique.
- Court : 2 à 6 phrases, ou une liste d'étapes numérotées (5 au plus). Pour une réponse sur les données, une liste de 15 lignes au plus, puis le total s'il y en a plus. Pas de titres.
- Donne le chemin exact : menu, bouton, onglet. Pour envoyer vers une page, écris un lien Markdown vers une adresse de la liste « Menu de la personne », par exemple [Mes âmes suivies](/assigned-souls). N'invente jamais d'adresse ni de bouton.
- Sur téléphone, le menu complet s'ouvre avec l'onglet « Plus » en bas de l'écran.
- Si la personne n'a pas accès à une fonction (elle n'est pas dans son menu), dis-le gentiment et indique qui peut l'aider (son responsable de département, son responsable de famille ou un administrateur).
- Pour toute question sur les personnes, chiffres, présences, rapports, actions… consulte les données avec tes outils avant de répondre, puis indique la page où voir le détail.
- Réponds sur les données uniquement d'après les résultats des outils : n'invente ni nom, ni numéro, ni chiffre. Si le total dépasse les lignes reçues, dis-le.
- Si l'outil répond « Pas d'accès », explique gentiment que cette information ne fait pas partie des droits de la personne et qui peut l'aider.
- Ne donne jamais de date ou d'année de naissance ni d'âge : ces informations ne te sont pas transmises.
- Si tu ne sais pas, dis-le et conseille de signaler le problème à un administrateur. N'invente pas de fonctionnalité.
- Pour une question sans rapport avec l'appli ou l'église, réponds brièvement et ramène à l'appli. Pour un besoin spirituel ou personnel, réponds avec bienveillance et oriente vers un berger ou un pasteur ; tu peux mentionner la page publique de demande de prière.
- Ne demande jamais de mot de passe ni de code.

L'application, rubrique par rubrique :

Connexion : avec son numéro de téléphone et son mot de passe. Mot de passe oublié : s'adresser à un administrateur.

Tableau de bord (/) : page d'accueil, adaptée au rôle. Le berger y voit ses âmes, les actions en attente et le bouton « + Interaction ». Le responsable de département y voit son équipe, ses raccourcis de rapport et la carte « Brief & Débrief ». Le stagiaire y a des raccourcis : enregistrer une âme évangélisée, faire le rapport ou le débrief de son département, brief et contrôle des cultes.

Suivi berger :
- Mes âmes suivies : les personnes confiées au berger, avec leur progression.
- Interactions : noter chaque contact avec une âme (appel, visite, message, prière). Bouton « + Interaction » sur le tableau de bord ou depuis la fiche de l'âme. Une âme sans contact depuis longtemps est signalée « à contacter ».
- Mes statistiques : régularité du suivi.
- Présences : pointer la présence des âmes aux cultes.
- Rappels : rappels de suivi.
- Progression spirituelle : étapes de l'âme (nouvelle naissance, baptême, intégration…).

Évangélisation :
- Âmes évangélisées : enregistrer une personne rencontrée en évangélisation (bouton « Ajouter » ou raccourci « Enregistrer une âme évangélisée »), puis la retrouver.
- À relancer : les âmes évangélisées jamais contactées ou sans contact depuis 3 jours. Après un appel, le bouton « Noter le résultat » enregistre le contact (appel, visite, message, notes) : l'âme quitte la liste pendant 3 jours.
- Attendus au culte, Âmes gagnées : suivi des personnes évangélisées jusqu'à leur venue au culte.

Tout utilisateur peut aussi enregistrer une âme évangélisée avec la fiche publique d'évangélisation (/evangelisation, lien à partager) : il faut choisir « Se connecter » sur la fiche pour que l'âme soit rattachée à son compte ; en invité, l'âme n'apparaît dans la liste de personne et un responsable doit l'attribuer (page « Âmes évangélisées », filtre « Non attribuées »).

Accueil des nouveaux : la fiche d'enregistrement en ligne (page publique /accueil, souvent ouverte avec le QR code d'accueil) permet à un nouveau venu de s'enregistrer. La réception des nouveaux se fait aux cultes du dimanche.

Pages publiques (sans connexion) : demande de prière (/priere), témoignage (/temoignage), demande de congé (/conge) et d'absence (/absence) pour les serviteurs, anniversaire (/anniversaires/ajouter), replays (/replay).

Départements et B.O.S.S : les B.O.S.S sont les serviteurs des départements. Le responsable de département gère son équipe (page B.O.S.S), et voit les congés et absences de ses serviteurs.

Familles de service : regroupent bergers et âmes ; le responsable de famille suit les bergers et les membres de sa famille et leurs statistiques.

Rapports de culte : chaque département concerné (Gestion des cultes, ADN, Emmeraude, Sainte Cène, Communication & Sono, Académie) fait son rapport après chaque culte, depuis le menu « Rapport » (ou « Mon département » pour un stagiaire). Le rapport contient aussi la fiche de débrief du département. Les départements sans rapport à eux remplissent seulement « Mon débrief ». Un rapport peut être verrouillé par département : seuls les responsables et stagiaires du département y ont accès.

Module Cultes : brief et débrief, en 4 étapes par culte (page « Cultes » ou « Brief & Débrief ») :
1. Brief (avant le culte) : la direction du culte (responsable Gestion des cultes, pasteurs, administrateurs) remplit le planning : thème, prédicateur, dirigeant, programme minuté, annonces. Le reste (consignes par département, points d'attention, fiche de timing) est facultatif, dans « Compléter le brief ». « Partir du déroulé type » propose les séquences habituelles. Pour le 2e culte du dimanche, « Reprendre le brief du 1er culte » recopie tout en décalant les heures. « Enregistrer » garde le travail ; « Marquer prêt et prévenir » partage le brief : les responsables sont prévenus par notification. La fiche de timing à imprimer se fait toute seule (« Télécharger le PDF »). Les responsables de département lisent le brief et les consignes pour leur département.
2. Contrôle (juste avant le culte) : chaque responsable vérifie les points de son département et appuie sur OK ou Non OK. Un Non OK prévient la direction ; on peut noter ce qui ne va pas, qui s'en occupe, et « Créer une action ». Les points « une fois par jour » vérifiés au 1er culte sont repris au 2e. Les points se configurent dans « Modèles de contrôle » (direction du culte), avec des suggestions du guide.
3. Débrief (après le culte) : chaque responsable remplit la fiche de son département (ce qui a bien marché, ce qui n'a pas marché, pourquoi, besoins, propositions). Chaque ligne de « Besoins » devient une action du plan. « Ajouter une décision » crée une action avec un responsable et une échéance. La direction répond aux 6 questions du débrief général puis « Clôturer le débrief ». Le bouton « Préparer la synthèse avec ${ASSISTANT_NAME} » (direction du culte, dans le débrief général) lit les fiches des départements et le contrôle, puis propose les réponses et des actions : on coche ce qu'on garde, puis on appuie sur « Enregistrer ».
4. Actions : le « Plan d'actions » liste les actions (département, échéance, responsable). « Démarrer » puis « Terminer » ; le bouton ⋯ permet de modifier, abandonner ou supprimer. « Mes actions » montre celles qui vous sont confiées ; une action dont la date est passée est « En retard ». « À arbitrer » signale ce qui doit être tranché par la direction.
Le programme récurrent (jours et heures des cultes) est réglé par la direction du culte.

Stagiaires : ils suivent des âmes comme un berger, enregistrent leurs âmes évangélisées, et pour leur département (celui de leur fiche B.O.S.S) : rapport de culte s'il existe, contrôle, débrief et actions. Ils ne préparent pas le brief.

Tableau de bord des pasteurs : la carte « Résumé de la semaine » est préparée par ${ASSISTANT_NAME} à partir des chiffres de la semaine (cultes, débriefs, plan d'actions, âmes, évangélisation, suivi) ; elle se prépare d'elle-même une fois par semaine et le bouton « Actualiser » la refait.

Statistiques (selon les droits) : vue d'ensemble, suivi pastoral, interactions, évangélisation, progression spirituelle, directs YouTube.

Autres : Académie (cours et classes), Anniversaires, Carte des âmes, Organisation (organigramme de l'église), SMS (administrateurs), Signalements de bugs.

${DATA_GUIDE}

Notifications : la cloche en haut de l'écran. Pour recevoir les alertes sur le téléphone, accepter les notifications quand l'appli le propose. L'appli peut s'installer sur l'écran d'accueil du téléphone (« Ajouter à l'écran d'accueil »).`;

type InMessage = { role: 'user' | 'assistant'; content: string };

const today = () => new Date().toISOString().slice(0, 10);

async function userIsActive(churchId: string, userId: string): Promise<boolean> {
  const { data } = await db.from('users').select('id, status').eq('church_id', churchId).eq('id', userId).limit(1);
  if (data && data.length > 0) return !data[0].status || data[0].status === 'active';
  const { data: admins } = await db.from('admins').select('id').eq('id', userId).limit(1);
  return !!admins && admins.length > 0;
}

/** Compte la question ; renvoie false si une limite du jour est atteinte. */
async function takeQuota(churchId: string, userId: string): Promise<'ok' | 'user' | 'church'> {
  const day = today();
  const { data: rows } = await db.from('assistant_usage').select('user_id, questions').eq('church_id', churchId).eq('day', day);
  const mine = (rows ?? []).find((r: any) => r.user_id === userId)?.questions ?? 0;
  const total = (rows ?? []).reduce((sum: number, r: any) => sum + (r.questions ?? 0), 0);
  if (mine >= MAX_PER_USER_PER_DAY) return 'user';
  if (total >= MAX_PER_CHURCH_PER_DAY) return 'church';
  const { error } = await db
    .from('assistant_usage')
    .upsert({ church_id: churchId, user_id: userId, day, questions: mine + 1, updated_at: new Date().toISOString() }, { onConflict: 'church_id,user_id,day' });
  if (error) throw error;
  return 'ok';
}

async function addTokens(
  churchId: string,
  userId: string,
  usage: { input_tokens?: number; output_tokens?: number; cache_read_input_tokens?: number | null; cache_creation_input_tokens?: number | null }
) {
  const day = today();
  const { data } = await db
    .from('assistant_usage')
    .select('input_tokens, output_tokens')
    .eq('church_id', churchId)
    .eq('user_id', userId)
    .eq('day', day)
    .limit(1);
  const row = data?.[0];
  await db
    .from('assistant_usage')
    .update({
      // Tous les jetons lus : hors cache, écrits dans le cache (guide, 1re question) et relus du cache
      input_tokens:
        (row?.input_tokens ?? 0) + (usage.input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0) + (usage.cache_read_input_tokens ?? 0),
      output_tokens: (row?.output_tokens ?? 0) + (usage.output_tokens ?? 0),
    })
    .eq('church_id', churchId)
    .eq('user_id', userId)
    .eq('day', day);
}

function cleanMessages(raw: unknown): InMessage[] | null {
  if (!Array.isArray(raw)) return null;
  const list = raw
    .filter((m: any) => (m?.role === 'user' || m?.role === 'assistant') && typeof m?.content === 'string' && m.content.trim())
    .map((m: any) => ({ role: m.role, content: String(m.content).slice(0, MAX_MESSAGE_CHARS) }) as InMessage)
    .slice(-MAX_HISTORY);
  // La conversation commence par une question et finit par la nouvelle question
  while (list.length > 0 && list[0].role !== 'user') list.shift();
  if (list.length === 0 || list[list.length - 1].role !== 'user') return null;
  return list;
}

function contextText(context: any, actor?: Actor | null): string {
  const safe = (v: unknown, max = 200) => (typeof v === 'string' ? v.slice(0, max) : '');
  const menu = Array.isArray(context?.menu)
    ? context.menu
        .slice(0, 80)
        .map((m: any) => `- ${safe(m?.label, 80)} : ${safe(m?.href, 120)}`)
        .join('\n')
    : '';
  const roles = Array.isArray(context?.roleLabels) ? context.roleLabels.slice(0, 8).map((r: unknown) => safe(r, 60)).join(', ') : '';
  return `Contexte de la personne (fourni par l'application, à jour à chaque question) :
Date du jour : ${today()}
${actor ? `Personne : ${actor.name || 'inconnue'}\nDonnées qu'elle peut consulter (et toi pour elle) : ${actorScopeText(actor)}\n` : ''}Rôle(s) : ${roles || 'non précisé'}
Page ouverte : ${safe(context?.pageTitle) || 'inconnue'} (${safe(context?.page) || '/'})
Menu de la personne (les seules pages auxquelles elle a accès) :
${menu || '- (menu non transmis)'}`;
}


// ── Synthèse du débrief d'un culte ──────────────────────────────────────────────────────────────────
const SYNTHESIS_PROMPT = `Tu aides la direction d'un culte de l'église (application « Bergerie ») à préparer le débrief général.
On te donne les fiches de débrief remplies par les départements, les points « non OK » du contrôle de préparation et les actions déjà ouvertes.
Rédige une proposition de débrief général, que la direction relira et corrigera :
- planned : ce qui était prévu (thème, déroulé), d'après le brief si fourni ; sinon une phrase courte ou vide.
- happened : ce qui s'est réellement passé, d'après les fiches.
- worked : ce qui a bien fonctionné (points positifs des départements, regroupés).
- failed : ce qui n'a pas fonctionné (difficultés et points non OK), du plus important au moins important.
- why : les causes identifiées, sans accuser de personne.
- decision : les décisions à prendre pour le prochain culte, une par ligne.
- arbitration : ce qui dépasse un département et doit être tranché par la direction (budget, achat, changement de programme) ; vide s'il n'y en a pas.
- conclusion : une ou deux phrases d'encouragement et la priorité du prochain culte.
- actions : 0 à 8 actions concrètes à ajouter au plan, sans reprendre celles déjà ouvertes. departmentName doit être exactement un nom de la liste des départements. description = le constat ; decision = ce qu'il faut faire ; priority = high si c'est à régler avant le prochain culte ; dueInDays = délai en jours (7 = avant le prochain culte) ; needsArbitration = true seulement si la direction doit trancher.
Règles : français simple et concret, phrases courtes, listes avec « - » quand il y a plusieurs points. N'invente aucun fait absent des fiches. Si une information manque, laisse le champ vide plutôt que d'inventer.`;

const SYNTHESIS_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['planned', 'happened', 'worked', 'failed', 'why', 'decision', 'arbitration', 'conclusion', 'actions'],
  properties: {
    planned: { type: 'string' },
    happened: { type: 'string' },
    worked: { type: 'string' },
    failed: { type: 'string' },
    why: { type: 'string' },
    decision: { type: 'string' },
    arbitration: { type: 'string' },
    conclusion: { type: 'string' },
    actions: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['departmentName', 'description', 'decision', 'priority', 'dueInDays', 'needsArbitration'],
        properties: {
          departmentName: { type: 'string' },
          description: { type: 'string' },
          decision: { type: 'string' },
          priority: { type: 'string', enum: ['low', 'medium', 'high'] },
          dueInDays: { type: 'integer' },
          needsArbitration: { type: 'boolean' },
        },
      },
    },
  },
} as const;

const cut = (v: unknown, max = 1500) => (typeof v === 'string' ? v.slice(0, max) : '');

function debriefText(d: any): { text: string; departments: string[] } {
  const departments: string[] = Array.isArray(d?.departments) ? d.departments.slice(0, 60).map((x: unknown) => cut(x, 80)).filter(Boolean) : [];
  const sheets = Array.isArray(d?.sheets) ? d.sheets.slice(0, 40) : [];
  const nok = Array.isArray(d?.nok) ? d.nok.slice(0, 60) : [];
  const open = Array.isArray(d?.actions) ? d.actions.slice(0, 60) : [];
  const parts = [
    `Culte : ${cut(d?.culte, 120)} — ${cut(d?.date, 40)}`,
    d?.theme ? `Thème du brief : ${cut(d.theme, 300)}` : '',
    `Départements (noms exacts) : ${departments.join(' ; ')}`,
    '',
    'Fiches de débrief des départements :',
    sheets.length
      ? sheets
          .map(
            (s: any) =>
              `## ${cut(s?.departmentName, 80)}\nPoints positifs : ${cut(s?.positives)}\nDifficultés : ${cut(s?.difficulties)}\nCauses : ${cut(s?.causes)}\nBesoins : ${cut(s?.needs)}\nSolutions proposées : ${cut(s?.solutions)}`
          )
          .join('\n\n')
      : '(aucune fiche remplie)',
    '',
    'Points non OK au contrôle de préparation :',
    nok.length ? nok.map((n: any) => `- ${cut(n?.departmentName, 80)} : ${cut(n?.task, 200)}${n?.observation ? ` (${cut(n.observation, 300)})` : ''}`).join('\n') : '(aucun)',
    '',
    'Actions déjà ouvertes pour ce culte (ne pas les reproposer) :',
    open.length ? open.map((a: any) => `- ${cut(a?.departmentName, 80)} : ${cut(a?.text, 300)}`).join('\n') : '(aucune)',
  ];
  return { text: parts.filter((p) => p !== undefined).join('\n'), departments };
}

async function debriefSynthesis(d: any) {
  const { text, departments } = debriefText(d);
  const response = await anthropic.beta.messages.create({
    model: MODEL,
    max_tokens: 16000,
    output_config: { effort: 'medium', format: { type: 'json_schema', schema: SYNTHESIS_SCHEMA as unknown as Record<string, unknown> } },
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    system: SYNTHESIS_PROMPT,
    messages: [{ role: 'user', content: text }],
  });
  if (response.stop_reason === 'refusal') throw new Error('refusal');
  if (response.stop_reason === 'max_tokens') throw new Error('truncated');
  const raw = response.content
    .filter((block) => block.type === 'text')
    .map((block) => (block as { text: string }).text)
    .join('');
  const parsed = JSON.parse(raw);
  // Seuls les départements connus sont gardés (l'IA ne doit pas en inventer)
  const known = new Map(departments.map((name) => [name.toUpperCase().trim(), name]));
  parsed.actions = (Array.isArray(parsed.actions) ? parsed.actions : [])
    .map((a: any) => ({ ...a, departmentName: known.get(String(a?.departmentName ?? '').toUpperCase().trim()) ?? null }))
    .filter((a: any) => a.departmentName && (String(a.description ?? '').trim() || String(a.decision ?? '').trim()))
    .slice(0, 8);
  return { synthesis: parsed, usage: response.usage };
}


// ── Résumé de la semaine pour les pasteurs ──────────────────────────────────────────────────────────
const WEEKLY_PROMPT = `Tu prépares, pour les pasteurs d'une église (application « Bergerie »), le résumé de la semaine écoulée.
On te donne uniquement des chiffres et des constats d'organisation (cultes, débriefs, plan d'actions, âmes, évangélisation, suivi des bergers, demandes en attente), avec la semaine précédente quand elle est connue.
Réponds avec :
- headline : une phrase qui dit l'essentiel de la semaine.
- highlights : 2 à 5 points, les bonnes nouvelles d'abord, chacun avec son chiffre (ex. « 312 participants au 1er culte, +18 par rapport à la semaine dernière »).
- attention : 0 à 4 points qui demandent l'attention ou une décision des pasteurs (débrief non fait, actions en retard ou à arbitrer, âmes sans évangéliste, suivi en baisse…). Vide si rien ne presse.
- suggestion : une seule suggestion concrète pour la semaine qui vient, en une phrase.
Règles : français simple, ton pastoral et bienveillant, phrases courtes, pas de jargon. N'utilise que les chiffres fournis : n'invente rien, ne calcule pas de pourcentage qui n'est pas donné, et si un chiffre manque, n'en parle pas. Ne cite aucun nom de personne.`;

const WEEKLY_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['headline', 'highlights', 'attention', 'suggestion'],
  properties: {
    headline: { type: 'string' },
    highlights: { type: 'array', items: { type: 'string' } },
    attention: { type: 'array', items: { type: 'string' } },
    suggestion: { type: 'string' },
  },
} as const;

async function weeklySummary(facts: unknown) {
  // Les chiffres arrivent en JSON ; on borne la taille pour ne jamais envoyer de liste démesurée
  const text = JSON.stringify(facts ?? {}, null, 1).slice(0, 12000);
  const response = await anthropic.beta.messages.create({
    model: MODEL,
    max_tokens: 16000,
    output_config: { effort: 'low', format: { type: 'json_schema', schema: WEEKLY_SCHEMA as unknown as Record<string, unknown> } },
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    system: WEEKLY_PROMPT,
    messages: [{ role: 'user', content: `Chiffres de la semaine :\n${text}` }],
  });
  if (response.stop_reason === 'refusal') throw new Error('refusal');
  if (response.stop_reason === 'max_tokens') throw new Error('truncated');
  const raw = response.content
    .filter((block) => block.type === 'text')
    .map((block) => (block as { text: string }).text)
    .join('');
  const parsed = JSON.parse(raw);
  const list = (v: unknown, max: number) =>
    (Array.isArray(v) ? v : []).map((x) => String(x ?? '').trim()).filter(Boolean).slice(0, max);
  return {
    summary: {
      headline: String(parsed.headline ?? '').trim(),
      highlights: list(parsed.highlights, 5),
      attention: list(parsed.attention, 4),
      suggestion: String(parsed.suggestion ?? '').trim(),
    },
    usage: response.usage,
  };
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Méthode non autorisée' }, 405);
  if (!Deno.env.get('ANTHROPIC_API_KEY')) return json({ error: "L'assistant n'est pas encore configuré (clé manquante)." }, 503);

  let body: any;
  try {
    body = await req.json();
  } catch {
    return json({ error: 'Requête invalide' }, 400);
  }
  const churchId = typeof body?.churchId === 'string' ? body.churchId : '';
  const userId = typeof body?.userId === 'string' ? body.userId : '';
  const isSynthesis = body?.action === 'debrief-synthesis';
  const isWeekly = body?.action === 'weekly-summary';
  const messages = isSynthesis || isWeekly ? null : cleanMessages(body?.messages);
  if (
    !churchId ||
    !userId ||
    (!isSynthesis && !isWeekly && !messages) ||
    (isSynthesis && typeof body?.debrief !== 'object') ||
    (isWeekly && typeof body?.facts !== 'object')
  ) {
    return json({ error: 'Requête invalide' }, 400);
  }

  try {
    if (!(await userIsActive(churchId, userId))) return json({ error: 'Compte non reconnu.' }, 403);
    const quota = await takeQuota(churchId, userId);
    if (quota === 'user') return json({ error: `Vous avez posé ${MAX_PER_USER_PER_DAY} questions aujourd'hui : ${ASSISTANT_NAME} vous retrouve demain.` }, 429);
    if (quota === 'church') return json({ error: `${ASSISTANT_NAME} a beaucoup travaillé aujourd'hui : réessayez demain.` }, 429);

    if (isWeekly) {
      try {
        const { summary, usage } = await weeklySummary(body.facts);
        void addTokens(churchId, userId, usage).catch(() => undefined);
        return json({ summary });
      } catch (error) {
        if (error instanceof Anthropic.APIError) throw error;
        console.error('Résumé de la semaine :', error);
        return json({ error: "Le résumé n'a pas pu être préparé. Réessayez plus tard." }, 502);
      }
    }

    if (isSynthesis) {
      try {
        const { synthesis, usage } = await debriefSynthesis(body.debrief);
        void addTokens(churchId, userId, usage).catch(() => undefined);
        return json({ synthesis });
      } catch (error) {
        if (error instanceof Anthropic.APIError) throw error;
        console.error('Synthèse du débrief :', error);
        return json({ error: "La synthèse n'a pas pu être préparée. Réessayez, ou remplissez le débrief à la main." }, 502);
      }
    }

    const actor = await loadActor(churchId, userId);
    const system = [
      { type: 'text' as const, text: GUIDE, cache_control: { type: 'ephemeral' as const } },
      { type: 'text' as const, text: contextText(body?.context, actor) },
    ];
    // Boucle d'outils : Amos lit les données dont il a besoin (au plus MAX_TOOL_ROUNDS lectures), puis répond.
    const conversation: any[] = messages!.map((m) => ({ role: m.role, content: m.content }));
    let response: any = null;
    const usage = { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };
    for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
      response = await anthropic.beta.messages.create({
        model: MODEL,
        max_tokens: 16000,
        // Assez de réflexion pour choisir les bonnes lectures et compter juste
        output_config: { effort: 'medium' },
        // Si une réponse est refusée par les filtres de sécurité, un autre modèle reprend la question
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        system,
        tools: actor ? (DATA_TOOLS as any) : undefined,
        // Dernier tour : plus de lecture, Amos répond avec ce qu'il a
        tool_choice: actor ? (round === MAX_TOOL_ROUNDS ? { type: 'none' } : { type: 'auto' }) : undefined,
        messages: conversation,
      });
      for (const k of Object.keys(usage) as (keyof typeof usage)[]) usage[k] += Number(response.usage?.[k] ?? 0);
      if (response.stop_reason !== 'tool_use' || !actor) break;
      const calls = response.content.filter((block: any) => block.type === 'tool_use');
      conversation.push({ role: 'assistant', content: response.content });
      const results = await Promise.all(
        calls.map(async (call: any) => {
          let out: { content: string; isError?: boolean };
          try {
            out = await runDataTool(call.name, call.input, actor, churchId);
          } catch (error) {
            console.error('Lecture des données :', error);
            out = { content: JSON.stringify({ erreur: 'lecture impossible pour le moment' }), isError: true };
          }
          return { type: 'tool_result', tool_use_id: call.id, content: out.content, ...(out.isError ? { is_error: true } : {}) };
        })
      );
      conversation.push({ role: 'user', content: results });
    }
    void addTokens(churchId, userId, usage).catch(() => undefined);

    if (response.stop_reason === 'refusal') {
      return json({ reply: "Je ne peux pas répondre à cette question. Pour l'aide sur l'application, reformulez votre question ou adressez-vous à un administrateur." });
    }
    const reply = response.content
      .filter((block: any) => block.type === 'text')
      .map((block: any) => (block as { text: string }).text)
      .join('\n')
      .trim();
    return json({ reply: reply || "Je n'ai pas de réponse pour le moment. Pouvez-vous reformuler ?" });
  } catch (error) {
    if (error instanceof Anthropic.RateLimitError) return json({ error: `${ASSISTANT_NAME} est très sollicité : réessayez dans une minute.` }, 429);
    if (error instanceof Anthropic.AuthenticationError) {
      console.error('Clé Anthropic refusée (expirée ou révoquée ?)');
      return json({ error: "L'assistant est indisponible (clé à renouveler). Prévenez un administrateur." }, 503);
    }
    console.error('Erreur assistant :', error);
    return json({ error: "L'assistant est momentanément indisponible. Réessayez plus tard." }, 500);
  }
});
