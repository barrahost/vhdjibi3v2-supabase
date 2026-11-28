import { supabase } from '../lib/supabase';
import { getChurchId } from '../lib/churchId';

export interface AssistantMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface AssistantContext {
  page: string;
  pageTitle: string;
  roleLabels: string[];
  menu: { label: string; href: string }[];
}

/** Pose une question à l'assistant (fonction Supabase « assistant ») ; la clé de l'IA reste côté serveur. */
export async function askAssistant(userId: string, messages: AssistantMessage[], context: AssistantContext): Promise<string> {
  const { data, error } = await supabase.functions.invoke('assistant', {
    body: { churchId: getChurchId(), userId, messages, context },
  });
  if (error) {
    let message = '';
    try {
      const details = await (error as any).context?.json?.();
      if (details?.error) message = details.error;
    } catch {
      /* corps illisible */
    }
    throw new Error(message || "L'assistant est momentanément indisponible. Réessayez plus tard.");
  }
  if (data?.error) throw new Error(data.error);
  return String(data?.reply ?? '');
}

// ── Synthèse du débrief d'un culte (proposition de l'IA, relue par la direction) ─────────────────────
export interface DebriefSynthesisInput {
  culte: string;
  date: string;
  theme?: string;
  departments: string[];
  sheets: { departmentName: string; positives: string; difficulties: string; causes: string; needs: string; solutions: string }[];
  nok: { departmentName: string; task: string; observation?: string | null }[];
  actions: { departmentName: string; text: string }[];
}

export interface SuggestedAction {
  departmentName: string;
  description: string;
  decision: string;
  priority: 'low' | 'medium' | 'high';
  dueInDays: number;
  needsArbitration: boolean;
}

export interface DebriefSynthesis {
  planned: string;
  happened: string;
  worked: string;
  failed: string;
  why: string;
  decision: string;
  arbitration: string;
  conclusion: string;
  actions: SuggestedAction[];
}

export async function synthesizeDebrief(userId: string, debrief: DebriefSynthesisInput): Promise<DebriefSynthesis> {
  const { data, error } = await supabase.functions.invoke('assistant', {
    body: { churchId: getChurchId(), userId, action: 'debrief-synthesis', debrief },
  });
  if (error) {
    let message = '';
    try {
      const details = await (error as any).context?.json?.();
      if (details?.error) message = details.error;
    } catch {
      /* corps illisible */
    }
    throw new Error(message || "La synthèse n'a pas pu être préparée. Réessayez plus tard.");
  }
  if (data?.error) throw new Error(data.error);
  if (!data?.synthesis) throw new Error("La synthèse n'a pas pu être préparée. Réessayez plus tard.");
  return data.synthesis as DebriefSynthesis;
}
