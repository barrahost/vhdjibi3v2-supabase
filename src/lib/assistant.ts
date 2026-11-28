/** Nom de l'assistant IA de l'appli : le changer ici (et dans supabase/functions/assistant/index.ts). */
export const ASSISTANT_NAME = 'Amos';

/** La conversation est propre à chaque compte : un autre compte connecté dans le même onglet ne la voit pas. */
const STORAGE_PREFIX = 'assistant:conversation:';
export const assistantStorageKey = (userId: string | null) => `${STORAGE_PREFIX}${userId ?? 'anonyme'}`;

/** Efface toutes les conversations gardées dans l'onglet (appelé à la déconnexion). */
export function clearAssistantConversations(): void {
  try {
    Object.keys(sessionStorage)
      .filter((key) => key.startsWith(STORAGE_PREFIX) || key === 'assistant:conversation')
      .forEach((key) => sessionStorage.removeItem(key));
  } catch {
    /* stockage indisponible */
  }
}
