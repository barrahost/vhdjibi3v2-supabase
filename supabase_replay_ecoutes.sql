-- Replay : compteur d'écoutes fiable.
-- Une écoute est comptée par la base (+1 d'un coup), après 30 secondes d'écoute réelle, même si plusieurs
-- personnes écoutent au même moment. Sans ce script, la page Replay fonctionne mais n'augmente plus le compteur.
-- À exécuter UNE FOIS dans Supabase > SQL Editor. Sans risque, peut être relancé. Ne modifie aucune donnée.

CREATE OR REPLACE FUNCTION public.increment_teaching_plays(p_id text)
RETURNS integer
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE public.teachings
     SET plays = COALESCE(plays, 0) + 1
   WHERE id = p_id AND status = 'active'
  RETURNING plays;
$$;

GRANT EXECUTE ON FUNCTION public.increment_teaching_plays(text) TO anon, authenticated;

-- Contrôle 1 : la fonction existe (1 ligne attendue)
SELECT proname FROM pg_proc WHERE proname = 'increment_teaching_plays';

-- Contrôle 2 (lecture seule) : les règles d'accès actuelles de la table des audios
SELECT policyname, cmd, roles, qual FROM pg_policies WHERE schemaname = 'public' AND tablename = 'teachings' ORDER BY cmd, policyname;
