import { supabase } from '../lib/supabase';
import { getChurchId } from '../lib/churchId';

/**
 * Changement de mot de passe.
 *
 * Les mots de passe sont chiffrés dans la base et jamais renvoyés au téléphone : les changements passent par
 * des fonctions de la base (voir supabase_mots_de_passe_securises.sql) :
 *  - app_change_own_password : son propre mot de passe, en donnant l'actuel ;
 *  - app_admin_set_password  : réinitialisation par un administrateur, qui confirme avec SON mot de passe.
 */
const ERRORS: Record<string, string> = {
  too_short: 'Le mot de passe doit contenir au moins 6 caractères',
  wrong_password: 'Mot de passe actuel incorrect',
  wrong_admin_password: 'Votre mot de passe (administrateur) est incorrect',
  not_admin: "Seuls les administrateurs peuvent réinitialiser le mot de passe d'un autre utilisateur",
  not_found: 'Utilisateur introuvable',
};

function callerAccount() {
  const raw = localStorage.getItem('user');
  const user = raw ? JSON.parse(raw) : null;
  if (!user?.id) throw new Error('Vous devez être connecté pour effectuer cette action');
  const collection: 'users' | 'admins' =
    user.accountCollection === 'admins' || (user.role === 'super_admin' && !user.businessProfiles) ? 'admins' : 'users';
  return { user, collection };
}

export class CloudFunctionsService {
  /**
   * @param uid             identifiant « uid » de la personne visée (si docId absent)
   * @param newPassword     nouveau mot de passe
   * @param isSelfReset     true : son propre mot de passe ; false : réinitialisation par un administrateur
   * @param currentPassword son mot de passe actuel (isSelfReset) ou celui de l'administrateur (sinon)
   * @param docId           identifiant de la ligne visée (prioritaire)
   */
  static async resetUserPassword(
    uid: string,
    newPassword: string,
    isSelfReset = false,
    currentPassword?: string,
    docId?: string
  ): Promise<{ success: true }> {
    if ((!uid && !docId) || !newPassword) {
      throw new Error('Identifiant utilisateur et nouveau mot de passe requis');
    }
    if (newPassword.length < 6) throw new Error(ERRORS.too_short);
    if (!currentPassword) {
      throw new Error(isSelfReset ? 'Saisissez votre mot de passe actuel' : 'Saisissez votre mot de passe (administrateur)');
    }

    const { user, collection } = callerAccount();

    if (isSelfReset) {
      const { data, error } = await supabase.rpc('app_change_own_password', {
        p_collection: collection,
        p_account_id: user.id,
        p_current: currentPassword,
        p_new: newPassword,
      });
      if (error) throw new Error(error.message);
      if (!data?.ok) throw new Error(ERRORS[data?.error] || 'Changement impossible');
      try { localStorage.removeItem('suggest_password_change'); } catch { /* ignore */ }
      return { success: true };
    }

    let targetId = docId || '';
    if (!targetId) {
      const { data: rows } = await supabase.from('users').select('id').eq('church_id', getChurchId()).eq('uid', uid).limit(1);
      targetId = rows?.[0]?.id || '';
      if (!targetId) {
        const { data: adminRows } = await supabase.from('admins').select('id').eq('uid', uid).limit(1);
        targetId = adminRows?.[0]?.id || '';
      }
    }
    if (!targetId) throw new Error(ERRORS.not_found);

    const { data, error } = await supabase.rpc('app_admin_set_password', {
      p_admin_collection: collection,
      p_admin_id: user.id,
      p_admin_password: currentPassword,
      p_target_id: targetId,
      p_new: newPassword,
    });
    if (error) throw new Error(error.message);
    if (!data?.ok) throw new Error(ERRORS[data?.error] || 'Réinitialisation impossible');
    return { success: true };
  }
}
