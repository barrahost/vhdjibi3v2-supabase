-- Ames evangelisees enregistrees « en invite » (sans connexion) : les rattacher a leur evangeliste / stagiaire.
-- En invite, l'ame est enregistree sans evangelist_id : elle n'apparait dans la liste « Mes ames evangelisees » de personne.
-- Seul indice : le nom tape dans « Personne ayant conduit l'entretien » (interviewer_name).
-- A executer DANS L'ORDRE, une requete a la fois, dans le SQL Editor de Supabase.

-- 1. Diagnostic : ames des 7 derniers jours, a qui elles sont rattachees
SELECT es.created_at::date AS jour, es.full_name AS ame, es.interviewer_name AS saisi_par,
       u.full_name AS rattachee_a
  FROM evangelized_souls es
  LEFT JOIN users u ON u.id = es.evangelist_id
 WHERE es.church_id = 'bergerie' AND es.created_at >= CURRENT_DATE - 7
 ORDER BY es.created_at DESC;

-- 2. Apercu : ames sans evangeliste dont le nom saisi correspond exactement (majuscules et espaces ignores)
--    au nom d'un compte actif stagiaire, evangeliste ou berger
WITH comptes AS (
  SELECT id, full_name, lower(regexp_replace(trim(full_name), '\s+', ' ', 'g')) AS nom
    FROM users
   WHERE church_id = 'bergerie' AND coalesce(status, 'active') = 'active'
     AND (role IN ('intern', 'evangelist', 'shepherd')
          OR business_profiles @> '[{"type":"intern"}]' OR business_profiles @> '[{"type":"evangelist"}]')
)
SELECT es.created_at::date AS jour, es.full_name AS ame, es.interviewer_name AS saisi_par, c.full_name AS sera_rattachee_a
  FROM evangelized_souls es
  JOIN comptes c ON c.nom = lower(regexp_replace(trim(es.interviewer_name), '\s+', ' ', 'g'))
 WHERE es.church_id = 'bergerie' AND es.evangelist_id IS NULL AND es.created_at >= CURRENT_DATE - 7
 ORDER BY es.created_at DESC;

-- 3. Rattachement (memes conditions que l'apercu). Un nom porte par 2 comptes n'est pas rattache.
WITH comptes AS (
  SELECT id, lower(regexp_replace(trim(full_name), '\s+', ' ', 'g')) AS nom
    FROM users
   WHERE church_id = 'bergerie' AND coalesce(status, 'active') = 'active'
     AND (role IN ('intern', 'evangelist', 'shepherd')
          OR business_profiles @> '[{"type":"intern"}]' OR business_profiles @> '[{"type":"evangelist"}]')
), uniques AS (
  SELECT nom, min(id) AS id FROM comptes GROUP BY nom HAVING count(*) = 1
)
UPDATE evangelized_souls es
   SET evangelist_id = u.id, updated_at = now()
  FROM uniques u
 WHERE es.church_id = 'bergerie' AND es.evangelist_id IS NULL AND es.created_at >= CURRENT_DATE - 7
   AND u.nom = lower(regexp_replace(trim(es.interviewer_name), '\s+', ' ', 'g'));

-- 4. Ce qui reste sans evangeliste (nom mal tape, prenom seul…) : a attribuer dans l'appli,
--    page « Ames evangelisees » > bouton d'attribution, ou en me donnant la liste.
SELECT es.created_at::date AS jour, es.full_name AS ame, es.interviewer_name AS saisi_par
  FROM evangelized_souls es
 WHERE es.church_id = 'bergerie' AND es.evangelist_id IS NULL AND es.created_at >= CURRENT_DATE - 7
 ORDER BY es.interviewer_name, es.created_at;
