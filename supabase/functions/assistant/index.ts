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
// L'assistant explique comment se servir de l'appli. Il ne lit aucune donnée des membres (âmes, rapports…) :
// il ne reçoit que la question, la page ouverte et les entrées de menu de la personne.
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

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

const db = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '');
const anthropic = new Anthropic({ apiKey: Deno.env.get('ANTHROPIC_API_KEY') ?? '' });

// ── Ce que l'assistant sait de l'appli (stable : mis en cache d'une question à l'autre) ──────────────
const GUIDE = `Tu es ${ASSISTANT_NAME}, l'assistant de l'application « Bergerie », l'application de gestion de l'église (suivi des âmes, bergers, départements, cultes).
Tu aides les utilisateurs (bergers, responsables de département, stagiaires, pasteurs, administrateurs) à se servir de l'application.

Comment répondre :
- En français, en vouvoyant, avec des phrases simples : beaucoup d'utilisateurs sont sur téléphone et ne sont pas à l'aise avec l'informatique.
- Court : 2 à 6 phrases, ou une liste d'étapes numérotées (5 au plus). Pas de titres.
- Donne le chemin exact : menu, bouton, onglet. Pour envoyer vers une page, écris un lien Markdown vers une adresse de la liste « Menu de la personne », par exemple [Mes âmes suivies](/assigned-souls). N'invente jamais d'adresse ni de bouton.
- Sur téléphone, le menu complet s'ouvre avec l'onglet « Plus » en bas de l'écran.
- Si la personne n'a pas accès à une fonction (elle n'est pas dans son menu), dis-le gentiment et indique qui peut l'aider (son responsable de département, son responsable de famille ou un administrateur).
- Tu ne vois pas les données de l'église (âmes, rapports, chiffres) : si on te demande une information précise (« combien d'âmes… », « qui est… »), explique où la trouver dans l'appli.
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
- À relancer, Attendus au culte, Âmes gagnées : suivi des personnes évangélisées jusqu'à leur venue au culte.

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

function contextText(context: any): string {
  const safe = (v: unknown, max = 200) => (typeof v === 'string' ? v.slice(0, max) : '');
  const menu = Array.isArray(context?.menu)
    ? context.menu
        .slice(0, 80)
        .map((m: any) => `- ${safe(m?.label, 80)} : ${safe(m?.href, 120)}`)
        .join('\n')
    : '';
  const roles = Array.isArray(context?.roleLabels) ? context.roleLabels.slice(0, 8).map((r: unknown) => safe(r, 60)).join(', ') : '';
  return `Contexte de la personne (fourni par l'application, à jour à chaque question) :
Rôle(s) : ${roles || 'non précisé'}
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

    const response = await anthropic.beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      // Réponses d'aide courtes : peu de réflexion suffit, et la réponse arrive plus vite
      output_config: { effort: 'low' },
      // Si une réponse est refusée par les filtres de sécurité, un autre modèle reprend la question
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: [
        { type: 'text', text: GUIDE, cache_control: { type: 'ephemeral' } },
        { type: 'text', text: contextText(body?.context) },
      ],
      messages: messages!,
    });

    void addTokens(churchId, userId, response.usage).catch(() => undefined);

    if (response.stop_reason === 'refusal') {
      return json({ reply: "Je ne peux pas répondre à cette question. Pour l'aide sur l'application, reformulez votre question ou adressez-vous à un administrateur." });
    }
    const reply = response.content
      .filter((block) => block.type === 'text')
      .map((block) => (block as { text: string }).text)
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
