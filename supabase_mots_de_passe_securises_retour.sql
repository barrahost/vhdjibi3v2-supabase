-- RETOUR ARRIÈRE de supabase_mots_de_passe_securises.sql — à n'utiliser qu'en cas de problème grave,
-- et seulement si l'ancienne version de l'appli a été remise en ligne.
-- Remet les anciens mots de passe (en clair) dans users / admins. Les mots de passe changés depuis la bascule
-- sont perdus : ces personnes reprennent leur ancien mot de passe.

BEGIN;
DROP TRIGGER IF EXISTS trg_users_protect_password ON public.users;
DROP TRIGGER IF EXISTS trg_admins_protect_password ON public.admins;

UPDATE public.users u SET password = b.password
  FROM public.app_password_backup b WHERE b.account_type = 'user' AND b.account_id = u.id;
UPDATE public.admins a SET password = b.password
  FROM public.app_password_backup b WHERE b.account_type = 'admin' AND b.account_id = a.id;
COMMIT;

SELECT (SELECT count(*) FROM public.users WHERE password IS NOT NULL) AS users_restaures,
       (SELECT count(*) FROM public.admins WHERE password IS NOT NULL) AS admins_restaures;
