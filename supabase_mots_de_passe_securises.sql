-- Étape 0 du plan « connexion sécurisée » (docs/plan-connexion-securisee.md) : protéger les mots de passe.
--
-- Avant : les mots de passe étaient stockés en clair dans users.password / admins.password, et la page de connexion
-- les téléchargeait dans le téléphone pour les comparer. N'importe qui pouvait les lire avec la clé publique.
-- Après :
--   * les mots de passe sont chiffrés (bcrypt) dans une table illisible depuis l'appli (app_credentials) ;
--   * la vérification se fait dans la base (app_login) : le téléphone ne reçoit jamais de mot de passe ;
--   * les mots de passe par défaut ne sont plus dans le code de l'appli (seulement leur empreinte chiffrée ici) ;
--   * changer un mot de passe passe par des fonctions qui vérifient l'ancien mot de passe (le sien),
--     ou celui de l'administrateur (réinitialisation par un administrateur).
-- Personne n'a besoin de se reconnecter. Les mots de passe actuels restent valables.
--
-- À exécuter UNE FOIS dans Supabase > SQL Editor (tout le fichier d'un coup), JUSTE AVANT la mise en ligne de
-- l'appli correspondante. Le script s'arrête sans rien changer en cas d'erreur.
-- Retour arrière : supabase_mots_de_passe_securises_retour.sql

BEGIN;

CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

-- ── 1) Tables privées (aucune règle d'accès : ni l'appli ni un visiteur ne peuvent les lire) ───────────────
CREATE TABLE IF NOT EXISTS public.app_credentials (
  account_type  text NOT NULL CHECK (account_type IN ('user', 'admin')),
  account_id    text NOT NULL,
  password_hash text NOT NULL,
  updated_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (account_type, account_id)
);
ALTER TABLE public.app_credentials ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.app_credentials FROM anon, authenticated;

-- Mots de passe par défaut (empreintes chiffrées) : « admin » et « staff » (bergers, ADN, responsables…)
CREATE TABLE IF NOT EXISTS public.app_default_passwords (
  kind          text PRIMARY KEY,
  password_hash text NOT NULL
);
ALTER TABLE public.app_default_passwords ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.app_default_passwords FROM anon, authenticated;
INSERT INTO public.app_default_passwords (kind, password_hash) VALUES
  ('admin', '$2a$08$UFi7KKk9g9wGAVjqC6DKWOLGwAy3Bm39ZCQrtj6mV6xryVUPglB56'),
  ('staff', '$2a$08$FhWxqOhkkJQD2xnaA4H9N.kyg8fN1QhDd0ZMu4tbPFWmzQn2qi8b.')
ON CONFLICT (kind) DO UPDATE SET password_hash = EXCLUDED.password_hash;

-- Tentatives de connexion échouées (blocage 15 min après 10 échecs sur un numéro)
CREATE TABLE IF NOT EXISTS public.app_login_failures (
  phone     text NOT NULL,
  failed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_app_login_failures_phone ON public.app_login_failures (phone, failed_at);
ALTER TABLE public.app_login_failures ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.app_login_failures FROM anon, authenticated;

-- Copie de secours des anciens mots de passe, pour le retour arrière uniquement (supprimée à l'étape 3)
CREATE TABLE IF NOT EXISTS public.app_password_backup (
  account_type text NOT NULL,
  account_id   text NOT NULL,
  password     text,
  saved_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (account_type, account_id)
);
ALTER TABLE public.app_password_backup ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.app_password_backup FROM anon, authenticated;

-- ── 2) Reprise des mots de passe existants (chiffrés), puis effacement des colonnes en clair ──────────────
INSERT INTO public.app_password_backup (account_type, account_id, password)
SELECT 'user', id, password FROM public.users WHERE password IS NOT NULL AND password <> ''
ON CONFLICT DO NOTHING;
INSERT INTO public.app_password_backup (account_type, account_id, password)
SELECT 'admin', id, password FROM public.admins WHERE password IS NOT NULL AND password <> ''
ON CONFLICT DO NOTHING;

INSERT INTO public.app_credentials (account_type, account_id, password_hash)
SELECT 'user', id, extensions.crypt(password, extensions.gen_salt('bf', 8))
  FROM public.users WHERE password IS NOT NULL AND password <> ''
ON CONFLICT (account_type, account_id) DO NOTHING;
INSERT INTO public.app_credentials (account_type, account_id, password_hash)
SELECT 'admin', id, extensions.crypt(password, extensions.gen_salt('bf', 8))
  FROM public.admins WHERE password IS NOT NULL AND password <> ''
ON CONFLICT (account_type, account_id) DO NOTHING;

UPDATE public.users  SET password = NULL WHERE password IS NOT NULL;
UPDATE public.admins SET password = NULL WHERE password IS NOT NULL;

-- ── 3) Fonctions internes ─────────────────────────────────────────────────────────────────────────────────

-- Le compte peut-il utiliser le mot de passe par défaut « admin » ou « staff » ? (mêmes règles que l'ancienne appli)
CREATE OR REPLACE FUNCTION public.app_default_kinds(p_role text, p_profiles jsonb)
RETURNS text[]
LANGUAGE sql IMMUTABLE
SET search_path = public
AS $$
  SELECT array_remove(ARRAY[
    CASE WHEN p_role IN ('admin', 'super_admin')
           OR EXISTS (SELECT 1 FROM jsonb_array_elements(COALESCE(p_profiles, '[]'::jsonb)) p WHERE p->>'type' = 'admin')
         THEN 'admin' END,
    CASE WHEN p_role IN ('shepherd', 'intern', 'adn', 'department_leader', 'family_leader', 'evangelist')
           OR EXISTS (SELECT 1 FROM jsonb_array_elements(COALESCE(p_profiles, '[]'::jsonb)) p
                       WHERE p->>'type' IN ('shepherd', 'department_leader', 'family_leader', 'evangelist', 'adn'))
         THEN 'staff' END
  ], NULL);
$$;

-- Vérifie un mot de passe : 'custom' (son mot de passe), 'default' (mot de passe par défaut) ou NULL (refusé).
-- Un compte qui a son propre mot de passe ne peut plus entrer avec le mot de passe par défaut.
CREATE OR REPLACE FUNCTION public.app_check_password(p_type text, p_id text, p_role text, p_profiles jsonb, p_password text)
RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_hash text;
BEGIN
  IF p_password IS NULL OR p_password = '' THEN RETURN NULL; END IF;
  SELECT password_hash INTO v_hash FROM app_credentials WHERE account_type = p_type AND account_id = p_id;
  IF v_hash IS NOT NULL THEN
    IF crypt(p_password, v_hash) <> v_hash THEN RETURN NULL; END IF;
    -- Son mot de passe est encore le mot de passe par défaut : on le signale pour proposer de le changer
    IF EXISTS (SELECT 1 FROM app_default_passwords d WHERE crypt(p_password, d.password_hash) = d.password_hash) THEN
      RETURN 'default';
    END IF;
    RETURN 'custom';
  END IF;
  IF EXISTS (SELECT 1 FROM app_default_passwords d
              WHERE d.kind = ANY (app_default_kinds(p_role, p_profiles))
                AND crypt(p_password, d.password_hash) = d.password_hash) THEN
    RETURN 'default';
  END IF;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.app_check_password(text, text, text, jsonb, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.app_store_password(p_type text, p_id text, p_password text)
RETURNS void
LANGUAGE sql SECURITY DEFINER
SET search_path = public, extensions
AS $$
  INSERT INTO app_credentials (account_type, account_id, password_hash, updated_at)
  VALUES (p_type, p_id, crypt(p_password, gen_salt('bf', 8)), now())
  ON CONFLICT (account_type, account_id) DO UPDATE SET password_hash = EXCLUDED.password_hash, updated_at = now();
$$;
REVOKE ALL ON FUNCTION public.app_store_password(text, text, text) FROM PUBLIC, anon, authenticated;

-- ── 4) Connexion ──────────────────────────────────────────────────────────────────────────────────────────
-- p_church_id = '' : domaine du super admin central (table admins) ; sinon : comptes de l'église (table users).
-- Renvoie { ok, account, collection, matchType } ; jamais de mot de passe.
CREATE OR REPLACE FUNCTION public.app_login(p_church_id text, p_phones text[], p_password text)
RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  r record;
  v_match text;
  v_best jsonb;
  v_best_match text;
  v_best_coll text;
  v_found boolean := false;
  v_now timestamptz;
BEGIN
  IF p_phones IS NULL OR array_length(p_phones, 1) IS NULL OR p_password IS NULL OR p_password = '' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid');
  END IF;

  IF (SELECT count(DISTINCT failed_at) FROM app_login_failures
       WHERE phone = ANY (p_phones) AND failed_at > now() - interval '15 minutes') >= 10 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'locked');
  END IF;

  IF COALESCE(p_church_id, '') = '' THEN
    FOR r IN SELECT * FROM admins WHERE phone = ANY (p_phones) AND role = 'super_admin' AND status = 'active' LOOP
      v_found := true;
      v_match := app_check_password('admin', r.id, r.role, NULL, p_password);
      IF v_match IS NOT NULL AND (v_best IS NULL OR (v_match = 'custom' AND v_best_match <> 'custom')) THEN
        v_best := to_jsonb(r) - 'password'; v_best_match := v_match; v_best_coll := 'admins';
      END IF;
    END LOOP;
  ELSE
    FOR r IN SELECT * FROM users WHERE phone = ANY (p_phones) AND church_id = p_church_id AND status = 'active' LOOP
      v_found := true;
      v_match := app_check_password('user', r.id, r.role, r.business_profiles, p_password);
      IF v_match IS NOT NULL AND (v_best IS NULL OR (v_match = 'custom' AND v_best_match <> 'custom')) THEN
        v_best := to_jsonb(r) - 'password'; v_best_match := v_match; v_best_coll := 'users';
      END IF;
    END LOOP;
  END IF;

  IF NOT v_found THEN
    RETURN jsonb_build_object('ok', false, 'error', 'not_found');
  END IF;
  IF v_best IS NULL THEN
    v_now := clock_timestamp();
    INSERT INTO app_login_failures (phone, failed_at) SELECT unnest(p_phones), v_now;
    DELETE FROM app_login_failures WHERE failed_at < now() - interval '1 day';
    RETURN jsonb_build_object('ok', false, 'error', 'invalid');
  END IF;

  DELETE FROM app_login_failures WHERE phone = ANY (p_phones);
  IF v_best_coll = 'users' THEN
    UPDATE users SET last_login_at = now() WHERE id = v_best->>'id';
  ELSE
    UPDATE admins SET last_login_at = now() WHERE id = v_best->>'id';
  END IF;

  RETURN jsonb_build_object('ok', true, 'account', v_best, 'collection', v_best_coll, 'matchType', v_best_match);
END;
$$;
REVOKE ALL ON FUNCTION public.app_login(text, text[], text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_login(text, text[], text) TO anon, authenticated;

-- ── 5) Changer son propre mot de passe (il faut l'actuel) ─────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.app_change_own_password(p_collection text, p_account_id text, p_current text, p_new text)
RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_type text := CASE WHEN p_collection = 'admins' THEN 'admin' ELSE 'user' END;
  v_role text; v_profiles jsonb;
BEGIN
  IF p_new IS NULL OR length(p_new) < 6 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'too_short');
  END IF;
  IF v_type = 'admin' THEN
    SELECT role, NULL::jsonb INTO v_role, v_profiles FROM admins WHERE id = p_account_id AND status = 'active';
  ELSE
    SELECT role, business_profiles INTO v_role, v_profiles FROM users WHERE id = p_account_id AND status = 'active';
  END IF;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'error', 'not_found'); END IF;
  IF app_check_password(v_type, p_account_id, v_role, v_profiles, p_current) IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'wrong_password');
  END IF;
  PERFORM app_store_password(v_type, p_account_id, p_new);
  RETURN jsonb_build_object('ok', true);
END;
$$;
REVOKE ALL ON FUNCTION public.app_change_own_password(text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_change_own_password(text, text, text, text) TO anon, authenticated;

-- ── 6) Réinitialisation par un administrateur (il confirme avec SON mot de passe) ─────────────────────────
-- Administrateur : rôle admin / super_admin / pasteur, ou profil admin / super_admin, dans la même église ;
-- ou super admin central (table admins), pour toutes les églises.
CREATE OR REPLACE FUNCTION public.app_admin_set_password(
  p_admin_collection text, p_admin_id text, p_admin_password text, p_target_id text, p_new text)
RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  a record; t record;
  v_admin_type text := CASE WHEN p_admin_collection = 'admins' THEN 'admin' ELSE 'user' END;
  v_is_admin boolean := false;
  v_church text;
BEGIN
  IF p_new IS NULL OR length(p_new) < 6 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'too_short');
  END IF;

  IF v_admin_type = 'admin' THEN
    SELECT * INTO a FROM admins WHERE id = p_admin_id AND status = 'active';
    IF NOT FOUND OR app_check_password('admin', a.id, a.role, NULL, p_admin_password) IS NULL THEN
      RETURN jsonb_build_object('ok', false, 'error', 'wrong_admin_password');
    END IF;
    v_is_admin := a.role IN ('admin', 'super_admin');
    v_church := NULL; -- toutes les églises
  ELSE
    SELECT * INTO a FROM users WHERE id = p_admin_id AND status = 'active';
    IF NOT FOUND OR app_check_password('user', a.id, a.role, a.business_profiles, p_admin_password) IS NULL THEN
      RETURN jsonb_build_object('ok', false, 'error', 'wrong_admin_password');
    END IF;
    v_is_admin := a.role IN ('admin', 'super_admin', 'pasteur')
      OR EXISTS (SELECT 1 FROM jsonb_array_elements(COALESCE(a.business_profiles, '[]'::jsonb)) p
                  WHERE p->>'type' IN ('admin', 'super_admin') AND COALESCE(p->>'isActive', 'true') <> 'false');
    v_church := a.church_id;
  END IF;
  IF NOT v_is_admin THEN
    RETURN jsonb_build_object('ok', false, 'error', 'not_admin');
  END IF;

  SELECT * INTO t FROM users WHERE id = p_target_id AND (v_church IS NULL OR church_id = v_church);
  IF FOUND THEN
    PERFORM app_store_password('user', t.id, p_new);
    RETURN jsonb_build_object('ok', true);
  END IF;
  IF v_admin_type = 'admin' THEN
    SELECT * INTO t FROM admins WHERE id = p_target_id;
    IF FOUND THEN
      PERFORM app_store_password('admin', t.id, p_new);
      RETURN jsonb_build_object('ok', true);
    END IF;
  END IF;
  RETURN jsonb_build_object('ok', false, 'error', 'not_found');
END;
$$;
REVOKE ALL ON FUNCTION public.app_admin_set_password(text, text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_admin_set_password(text, text, text, text, text) TO anon, authenticated;

-- ── 7) Garde-fou : plus jamais de mot de passe en clair dans users / admins ───────────────────────────────
-- À la création d'un compte (formulaire, import Excel, conversion d'une âme ou d'un serviteur), un mot de passe
-- fourni est chiffré dans app_credentials puis effacé de la ligne ; sans mot de passe, le compte reçoit le mot
-- de passe par défaut habituel. Une modification directe est refusée :
-- il faut passer par les fonctions ci-dessus.
CREATE OR REPLACE FUNCTION public.app_protect_password()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_type text := CASE WHEN TG_TABLE_NAME = 'admins' THEN 'admin' ELSE 'user' END;
BEGIN
  IF TG_OP = 'INSERT' AND COALESCE(NEW.password, '') = '' THEN
    -- Compte créé sans mot de passe : il reçoit le mot de passe par défaut habituel (comme avant)
    IF NOT EXISTS (SELECT 1 FROM users WHERE id = NEW.id AND v_type = 'user')
       AND NOT EXISTS (SELECT 1 FROM admins WHERE id = NEW.id AND v_type = 'admin') THEN
      INSERT INTO app_credentials (account_type, account_id, password_hash)
      SELECT v_type, NEW.id, password_hash FROM app_default_passwords WHERE kind = 'admin'
      ON CONFLICT (account_type, account_id) DO NOTHING;
    END IF;
    NEW.password := NULL;
    RETURN NEW;
  END IF;
  IF NEW.password IS NULL THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'Le mot de passe ne se modifie plus directement : utilisez « Changer mon mot de passe » ou la réinitialisation par un administrateur.'
      USING ERRCODE = '42501';
  END IF;
  -- Création : seulement pour un compte qui n'existe pas encore (pas de remplacement par « upsert »)
  IF NEW.password <> ''
     AND NOT EXISTS (SELECT 1 FROM users WHERE id = NEW.id AND v_type = 'user')
     AND NOT EXISTS (SELECT 1 FROM admins WHERE id = NEW.id AND v_type = 'admin')
     AND NOT EXISTS (SELECT 1 FROM app_credentials WHERE account_type = v_type AND account_id = NEW.id) THEN
    PERFORM app_store_password(v_type, NEW.id, NEW.password);
  END IF;
  NEW.password := NULL;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_users_protect_password ON public.users;
CREATE TRIGGER trg_users_protect_password BEFORE INSERT OR UPDATE OF password ON public.users
  FOR EACH ROW EXECUTE FUNCTION public.app_protect_password();
DROP TRIGGER IF EXISTS trg_admins_protect_password ON public.admins;
CREATE TRIGGER trg_admins_protect_password BEFORE INSERT OR UPDATE OF password ON public.admins
  FOR EACH ROW EXECUTE FUNCTION public.app_protect_password();

COMMIT;

-- ── Contrôles ─────────────────────────────────────────────────────────────────────────────────────────────
-- 1) Plus aucun mot de passe en clair (les deux nombres doivent être 0)
SELECT (SELECT count(*) FROM public.users  WHERE password IS NOT NULL) AS users_en_clair,
       (SELECT count(*) FROM public.admins WHERE password IS NOT NULL) AS admins_en_clair;
-- 2) Mots de passe chiffrés repris
SELECT account_type, count(*) AS mots_de_passe_chiffres FROM public.app_credentials GROUP BY account_type;
-- 3) La table chiffrée est bien privée (aucune ligne attendue)
SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename IN ('app_credentials', 'app_default_passwords', 'app_password_backup');
