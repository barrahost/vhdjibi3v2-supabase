-- Départements concernés par le brief, le contrôle et le débrief des cultes.
-- 1. Ajoute la case « concerné » aux départements (sans effet tant qu'aucun n'est coché : tous restent concernés).
ALTER TABLE departments ADD COLUMN IF NOT EXISTS culte_involved boolean NOT NULL DEFAULT false;

-- 1 bis. L'appli doit pouvoir modifier cette case (règle ajoutée seulement s'il n'y en a pas déjà une)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
     WHERE schemaname = 'public' AND tablename = 'departments' AND cmd IN ('UPDATE', 'ALL')
  ) THEN
    CREATE POLICY "anon_update_departments" ON public.departments FOR UPDATE TO anon USING (true) WITH CHECK (true);
  END IF;
END $$;

-- 2. Liste de départ : les départements qui servent pendant le culte.
--    Vous pourrez ensuite cocher ou décocher dans l'appli : Cultes > Modèles de contrôle > « Départements concernés ».
UPDATE departments
   SET culte_involved = true
 WHERE church_id = 'bergerie'
   AND upper(regexp_replace(trim(name), '\s+', ' ', 'g')) IN (
     'GESTION DES CULTES',
     'DIRIGEANT',
     'ACCUEIL',
     'AMIS DES NOUVEAUX',
     'CHANTRE',
     'COM & SONO',
     'EMMERAUDE',
     'SAINTE CENE',
     'INTERCESSION',
     'LOGISTIQUE',
     'INTENDANCE',
     'DECORATION',
     'LOGE PASTORALE',
     'ECODIM',
     'BLOOM'
   );

-- 3. Vérification : la liste des départements concernés
SELECT name, culte_involved FROM departments WHERE church_id = 'bergerie' ORDER BY culte_involved DESC, name;
