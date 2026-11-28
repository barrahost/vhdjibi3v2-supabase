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
