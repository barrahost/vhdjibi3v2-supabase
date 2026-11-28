-- Résumé de la semaine pour les pasteurs (préparé par l'assistant IA « Amos »)
-- A executer une fois dans le SQL Editor de Supabase. Idempotent.
-- Un résumé est partagé par tous les pasteurs de l'église ; on garde l'historique (un par préparation).
-- Il ne contient que des chiffres et des constats d'organisation, aucun nom ni numéro de membre.

CREATE TABLE IF NOT EXISTS pastor_weekly_summaries (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  church_id          TEXT NOT NULL,
  period_start       DATE NOT NULL,
  period_end         DATE NOT NULL,
  content            JSONB NOT NULL,
  facts              JSONB,
  generated_by       TEXT,
  generated_by_name  TEXT,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_pastor_weekly_summaries_church ON pastor_weekly_summaries (church_id, created_at DESC);

-- Même modèle que les autres tables de l'appli (pas de session Supabase Auth, droits gérés dans l'appli)
ALTER TABLE pastor_weekly_summaries ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS allow_all_pastor_weekly_summaries ON pastor_weekly_summaries;
CREATE POLICY allow_all_pastor_weekly_summaries ON pastor_weekly_summaries FOR ALL USING (true) WITH CHECK (true);

-- Vérification
SELECT count(*) AS resumes FROM pastor_weekly_summaries;
