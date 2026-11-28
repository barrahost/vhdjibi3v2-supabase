-- Assistant IA « Amos » : compteur de questions (limite par personne et par jour, suivi du coût)
-- A executer une fois dans le SQL Editor de Supabase. Idempotent.
-- Seule la fonction « assistant » (cle service) lit et ecrit cette table : aucune politique RLS.

CREATE TABLE IF NOT EXISTS assistant_usage (
  church_id      TEXT NOT NULL,
  user_id        TEXT NOT NULL,
  day            DATE NOT NULL,
  questions      INT  NOT NULL DEFAULT 0,
  input_tokens   BIGINT NOT NULL DEFAULT 0,
  output_tokens  BIGINT NOT NULL DEFAULT 0,
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (church_id, user_id, day)
);
CREATE INDEX IF NOT EXISTS idx_assistant_usage_day ON assistant_usage (church_id, day);
ALTER TABLE assistant_usage ENABLE ROW LEVEL SECURITY;

-- Verification : utilisation des 30 derniers jours
SELECT day, SUM(questions) AS questions, SUM(input_tokens) AS jetons_entree, SUM(output_tokens) AS jetons_sortie
  FROM assistant_usage
 WHERE day >= CURRENT_DATE - 30
 GROUP BY day ORDER BY day DESC;
