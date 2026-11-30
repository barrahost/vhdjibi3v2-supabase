import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation } from 'react-router-dom';
import { RotateCcw, Send, X } from 'lucide-react';
import { AmosAvatar } from './AmosAvatar';
import { useAuth } from '../../contexts/AuthContext';
import { useNavigationItems, type NavItem } from '../../hooks/useNavigationItems';
import { getPageTitle } from '../../utils/pageTitle';
import { BUSINESS_PROFILE_LABELS, type BusinessProfileType } from '../../types/businessProfile.types';
import { askAssistant, type AssistantMessage } from '../../services/assistant.service';
import { ASSISTANT_NAME, assistantStorageKey as storageKey } from '../../lib/assistant';

const MAX_CHARS = 2000;

const ROLE_LABELS: Record<string, string> = {
  ...BUSINESS_PROFILE_LABELS,
  super_admin: 'Super administrateur',
  intern: 'Stagiaire',
};

/** Questions proposées selon la page ouverte. */
function suggestionsFor(path: string): string[] {
  if (path.startsWith('/cultes') || path.startsWith('/plan-actions') || path.startsWith('/mon-debrief')) {
    return ['Quelles actions sont en retard ?', 'Qu’ont dit les départements au dernier débrief ?', 'Comment préparer le brief du culte ?', 'Comment remplir la fiche de débrief ?'];
  }
  if (path.startsWith('/rapports') || path.startsWith('/rapport-culte')) {
    return ['Combien de personnes au dernier culte ?', 'Comment faire le rapport de mon département ?', 'Que mettre dans les besoins ?', 'Puis-je modifier un rapport envoyé ?'];
  }
  if (path.startsWith('/ames-evangelisees') || path.startsWith('/evangelisation')) {
    return ['Combien d’âmes ai-je évangélisées ce mois-ci ?', 'Comment enregistrer une âme évangélisée ?', 'Que veut dire « À relancer » ?'];
  }
  if (path.startsWith('/assigned-souls') || path.startsWith('/interactions') || path.startsWith('/ames')) {
    return ['Quelles âmes n’ai-je pas contactées depuis 2 semaines ?', 'Comment noter une interaction avec une âme ?', 'Comment voir la progression d’une âme ?'];
  }
  return ['Combien d’âmes je suis, et lesquelles n’ont pas eu de contact ce mois-ci ?', 'Quels anniversaires cette semaine ?', 'Par où commencer dans l’appli ?', 'Comment enregistrer une âme évangélisée ?'];
}

function flattenMenu(items: NavItem[]): { label: string; href: string }[] {
  const out: { label: string; href: string }[] = [];
  const walk = (list: NavItem[], parent?: string) =>
    list.forEach((item) => {
      if (item.href) out.push({ label: parent ? `${parent} › ${item.label}` : item.label, href: item.href });
      if (item.children) walk(item.children, item.label);
    });
  walk(items);
  return out;
}

// ── Affichage des réponses : paragraphes, listes, gras et liens internes (aucun HTML brut) ────────────
function inline(text: string, onLink: () => void, keyBase: string): ReactNode[] {
  const parts: ReactNode[] = [];
  const pattern = /\[([^\]]+)\]\(([^)\s]+)\)|\*\*([^*]+)\*\*/g;
  let last = 0;
  let match: RegExpExecArray | null;
  let i = 0;
  while ((match = pattern.exec(text))) {
    if (match.index > last) parts.push(text.slice(last, match.index));
    if (match[1] !== undefined) {
      const href = match[2];
      // Seuls les liens vers une page de l'appli sont cliquables
      parts.push(
        href.startsWith('/') && !href.startsWith('//') ? (
          <Link key={`${keyBase}-${i++}`} to={href} onClick={onLink} className="font-semibold text-[#0E4D3F] underline underline-offset-2">
            {match[1]}
          </Link>
        ) : (
          <span key={`${keyBase}-${i++}`}>{match[1]}</span>
        )
      );
    } else {
      parts.push(<strong key={`${keyBase}-${i++}`}>{match[3]}</strong>);
    }
    last = pattern.lastIndex;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

function RichText({ text, onLink }: { text: string; onLink: () => void }) {
  const blocks = text.replace(/\r/g, '').split(/\n{2,}/);
  return (
    <div className="space-y-2">
      {blocks.map((block, b) => {
        const lines = block.split('\n').filter((l) => l.trim());
        const bullet = lines.length > 0 && lines.every((l) => /^\s*([-*•]|\d+[.)])\s+/.test(l));
        if (bullet) {
          const ordered = /^\s*\d/.test(lines[0]);
          const items = lines.map((l, j) => <li key={j}>{inline(l.replace(/^\s*([-*•]|\d+[.)])\s+/, ''), onLink, `${b}-${j}`)}</li>);
          return ordered ? (
            <ol key={b} className="list-decimal pl-5 space-y-1">{items}</ol>
          ) : (
            <ul key={b} className="list-disc pl-5 space-y-1">{items}</ul>
          );
        }
        return (
          <p key={b}>
            {lines.map((l, j) => (
              <span key={j}>
                {j > 0 && <br />}
                {inline(l.replace(/^#+\s*/, ''), onLink, `${b}-${j}`)}
              </span>
            ))}
          </p>
        );
      })}
    </div>
  );
}

function loadConversation(userId: string | null): AssistantMessage[] {
  try {
    const saved = JSON.parse(sessionStorage.getItem(storageKey(userId)) || '[]');
    return Array.isArray(saved) ? saved.filter((m) => (m?.role === 'user' || m?.role === 'assistant') && typeof m?.content === 'string') : [];
  } catch {
    return [];
  }
}

export function AssistantPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { user, userRole } = useAuth();
  const location = useLocation();
  const navItems = useNavigationItems();
  const currentUserId: string | null = (user as any)?.id ?? null;
  const [messages, setMessages] = useState<AssistantMessage[]>(() => loadConversation(currentUserId));
  // Changement de compte dans le même onglet : on reprend la conversation de ce compte-là (ou aucune)
  const loadedFor = useRef(currentUserId);
  useEffect(() => {
    if (loadedFor.current === currentUserId) return;
    loadedFor.current = currentUserId;
    setMessages(loadConversation(currentUserId));
    setError(null);
  }, [currentUserId]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      if (loadedFor.current === currentUserId) sessionStorage.setItem(storageKey(currentUserId), JSON.stringify(messages.slice(-20)));
    } catch {
      /* stockage indisponible : la conversation reste en mémoire */
    }
  }, [messages, currentUserId]);

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => inputRef.current?.focus(), 50);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(t);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [messages, sending, error, open]);

  const roleLabels = useMemo(() => {
    const types = new Set<string>([
      ...((((user as any)?.businessProfiles as any[]) || []).map((p) => p?.type).filter(Boolean) as string[]),
      ...(userRole ? [userRole as string] : []),
    ]);
    return Array.from(types).map((t) => ROLE_LABELS[t as BusinessProfileType] ?? t);
  }, [user, userRole]);

  const send = async (text: string, history: AssistantMessage[] = messages) => {
    const question = text.trim().slice(0, MAX_CHARS);
    const userId = (user as any)?.id;
    if (!question || sending || !userId) return;
    const next: AssistantMessage[] = [...history, { role: 'user', content: question }];
    setMessages(next);
    setInput('');
    setError(null);
    setSending(true);
    try {
      const reply = await askAssistant(userId, next, {
        page: location.pathname + location.search,
        pageTitle: getPageTitle(location.pathname) || '',
        roleLabels,
        menu: flattenMenu(navItems),
      });
      setMessages((prev) => [...prev, { role: 'assistant', content: reply }]);
    } catch (e: any) {
      setError(e?.message || "L'assistant est momentanément indisponible.");
    } finally {
      setSending(false);
    }
  };

  const retry = () => {
    const index = messages.map((m) => m.role).lastIndexOf('user');
    if (index < 0) return;
    void send(messages[index].content, messages.slice(0, index));
  };

  if (!open) return null;

  const firstName = String((user as any)?.fullName || '').split(' ')[0];

  // Rendu au niveau de la page : l'en-tête (position collante) ne doit pas l'enfermer sous la barre du bas
  return createPortal(
    <div className="fixed inset-0 z-50" data-testid="assistant-panel">
      <div className="absolute inset-0 bg-[#1C2321]/30 backdrop-blur-[2px]" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Assistant ${ASSISTANT_NAME}`}
        className="absolute inset-x-0 bottom-0 h-[92dvh] rounded-t-3xl lg:inset-y-0 lg:right-0 lg:left-auto lg:h-full lg:w-[420px] lg:rounded-none lg:rounded-l-3xl bg-[#FAF7F1] shadow-2xl flex flex-col"
      >
        {/* En-tête */}
        <div className="flex items-center gap-3 px-4 py-3 border-b border-[#E7E1D6] flex-shrink-0">
          <AmosAvatar size={40} className="ring-1 ring-[#E7E1D6]" />
          <div className="flex-1 min-w-0">
            <p className="font-display text-lg font-semibold text-[#1C2321] leading-tight">{ASSISTANT_NAME}</p>
            <p className="text-xs text-[#5B6461]">Assistant IA de l'appli Bergerie</p>
          </div>
          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setMessages([]);
                setError(null);
              }}
              aria-label="Nouvelle conversation"
              title="Nouvelle conversation"
              className="inline-flex items-center justify-center gap-1 min-w-[44px] min-h-[44px] px-2.5 text-xs font-medium text-[#0E4D3F] rounded-xl hover:bg-[#E3EEE9]"
            >
              <RotateCcw className="w-4 h-4" /> <span className="hidden sm:inline">Nouvelle conversation</span>
            </button>
          )}
          <button type="button" onClick={onClose} aria-label="Fermer l'assistant" className="w-11 h-11 inline-flex items-center justify-center rounded-xl text-[#5B6461] hover:bg-[#E3EEE9]">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Conversation */}
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3" aria-live="polite">
          {messages.length === 0 && (
            <div className="space-y-4">
              <img
                src="/illustrations/amos-robot.webp"
                alt={`${ASSISTANT_NAME}, l'assistant IA : un petit robot berger`}
                width={720}
                height={720}
                className="mx-auto w-full max-w-[180px] rounded-2xl"
              />
              <div className="rounded-2xl bg-white border border-[#E7E1D6] p-4 text-sm text-[#1C2321] space-y-2">
                <p>
                  Bonjour{firstName ? ` ${firstName}` : ''} ! Je suis <strong>{ASSISTANT_NAME}</strong>, l'assistant IA de l'appli (un programme, pas une personne). Je vous explique comment faire dans l'appli,
                  et je réponds aux questions sur les données que vous pouvez voir : vos âmes, votre département, les cultes, les chiffres…
                </p>
                <p className="text-[#5B6461]">Posez votre question avec vos mots, ou choisissez-en une ci-dessous.</p>
              </div>
              <div className="space-y-2">
                {suggestionsFor(location.pathname).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => void send(s)}
                    className="w-full text-left rounded-xl border border-[#0E4D3F]/25 bg-[#E3EEE9]/50 px-4 py-3 text-sm font-medium text-[#0E4D3F] hover:bg-[#E3EEE9]"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((m, i) =>
            m.role === 'user' ? (
              <div key={i} className="flex justify-end">
                <div className="max-w-[85%] rounded-2xl rounded-br-md bg-[#0E4D3F] text-white px-4 py-2.5 text-sm whitespace-pre-line">{m.content}</div>
              </div>
            ) : (
              <div key={i} className="flex justify-start items-end gap-2">
                <AmosAvatar size={28} className="mb-1" />
                <div className="max-w-[85%] rounded-2xl rounded-bl-md bg-white border border-[#E7E1D6] px-4 py-3 text-sm text-[#1C2321]" data-testid="assistant-reply">
                  <RichText text={m.content} onLink={onClose} />
                </div>
              </div>
            )
          )}

          {sending && (
            <div className="flex justify-start items-end gap-2">
              <AmosAvatar size={28} className="mb-1" />
              <div className="rounded-2xl rounded-bl-md bg-white border border-[#E7E1D6] px-4 py-3 text-sm text-[#5B6461]">
                {ASSISTANT_NAME} écrit<span className="animate-pulse">…</span>
              </div>
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-[#F4C7C3] bg-[#FDE8E6] px-4 py-3 text-sm text-[#B42318] space-y-2" role="alert">
              <p>{error}</p>
              <button type="button" onClick={retry} className="font-semibold underline">Réessayer</button>
            </div>
          )}
          <div ref={endRef} />
        </div>

        {/* Saisie */}
        <form
          className="flex-shrink-0 border-t border-[#E7E1D6] bg-white px-3 pt-3"
          style={{ paddingBottom: 'max(12px, env(safe-area-inset-bottom))' }}
          onSubmit={(e) => {
            e.preventDefault();
            void send(input);
          }}
        >
          <div className="flex items-end gap-2">
            <label htmlFor="assistant-input" className="sr-only">Votre question</label>
            <textarea
              id="assistant-input"
              ref={inputRef}
              rows={1}
              value={input}
              maxLength={MAX_CHARS}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && window.matchMedia('(min-width: 1024px)').matches) {
                  e.preventDefault();
                  void send(input);
                }
              }}
              placeholder="Votre question…"
              className="flex-1 resize-none max-h-32 px-3 py-2.5 border border-[#D8D1C4] rounded-xl text-sm focus:ring-[#0E4D3F] focus:border-[#0E4D3F]"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              aria-label="Envoyer la question"
              className="w-11 h-11 inline-flex items-center justify-center rounded-xl bg-[#0E4D3F] text-white disabled:opacity-40 flex-shrink-0"
            >
              <Send className="w-5 h-5" />
            </button>
          </div>
          <p className="mt-1.5 text-[11px] text-[#5B6461]">
            {ASSISTANT_NAME} est une IA : il peut se tromper. Il ne lit que les données auxquelles votre compte a accès ; vérifiez un chiffre important dans la page concernée.
          </p>
        </form>
      </div>
    </div>,
    document.body
  );
}
