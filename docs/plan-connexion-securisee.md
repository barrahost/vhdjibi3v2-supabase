# Plan : connexion sécurisée et protection des données

*Rédigé le 30/11/2026. À valider par le propriétaire avant tout travail.*

## 1. La situation aujourd'hui

L'appli parle à Supabase avec **une seule clé publique**, la même pour tout le monde. Cette clé est visible par
n'importe quel visiteur du site (c'est normal : elle est faite pour être publique). La protection des données doit
donc venir des **règles d'accès** de chaque table, et ces règles doivent savoir **qui** fait la demande.

Aujourd'hui, Supabase ne sait pas qui est connecté : la connexion est vérifiée **dans le navigateur**, puis
l'utilisateur est simplement mémorisé dans le téléphone. Résultat : les règles d'accès ne peuvent pas distinguer
un pasteur d'un inconnu, et la plupart des tables sont ouvertes à tous.

### Ce que quelqu'un de mal intentionné peut faire aujourd'hui, avec la seule clé publique

| Gravité | Constat | Où |
| --- | --- | --- |
| **Critique** | Lire la table des comptes, **mots de passe compris** (stockés en clair) : il peut ensuite se connecter comme n'importe qui, pasteur ou administrateur. | table `users` (règle `anon_read_active_users`), table `admins` (super admin), `AuthContext.tsx` |
| **Critique** | Les mots de passe par défaut de chaque rôle sont écrits dans le code envoyé au navigateur. | `src/constants/auth.ts`, `UserForm.tsx` |
| Élevée | Lire, modifier ou supprimer les âmes, présences, rapports, audios, etc. | règles « ouvertes à tous » sur la plupart des tables (ex. `teachings_all_operations`) |
| Élevée | Envoyer des SMS aux frais de l'église, des notifications, ou interroger Amos **en se faisant passer pour un pasteur** (les fonctions croient l'identifiant envoyé). | fonctions `send-sms`, `send-push`, `assistant`… (`verify_jwt = false`) |

Il n'y a pas de signe que cela soit arrivé. Mais tout cela est faisable par quelqu'un d'un peu technique, sans
mot de passe.

## 2. Le but

1. Les mots de passe ne quittent plus jamais le serveur, et ne sont plus stockés en clair.
2. Chaque utilisateur a une **vraie connexion Supabase** : la base sait qui demande quoi.
3. Chaque table n'est lisible et modifiable que par les personnes connectées de l'église, puis, pour les données
   sensibles, seulement par les rôles concernés.
4. Les pages publiques (Replay, formulaire d'évangélisation, demandes de prière, témoignages, absences, congés,
   anniversaires, accueil, confirmation par lien) continuent de fonctionner **sans connexion**, mais ne peuvent
   faire que ce qu'elles doivent faire (ex. : envoyer une demande de prière, pas lire celles des autres).

**Ce qui ne change pas pour les utilisateurs** : on se connecte toujours avec **son numéro de téléphone et son
mot de passe**. Seul changement visible : **chacun devra se reconnecter une fois** au moment de la bascule.

## 3. Les étapes

Chaque étape est livrable seule, testée avant la mise en production, et réversible (un script de retour arrière
est préparé à chaque fois).

### Étape 0 — Urgence : protéger les mots de passe (1 séance)

Le plus grave, corrigé sans rien changer d'autre :

- Les mots de passe passent dans une table à part, **illisible** avec la clé publique, et sont **chiffrés**
  (bcrypt, extension `pgcrypto`).
- La vérification du mot de passe se fait **dans la base** (fonction `app_login`) : le navigateur n'envoie que
  le téléphone et le mot de passe, et ne reçoit jamais les mots de passe.
- Création de compte, réinitialisation, changement de son mot de passe, import Excel, conversion âme/serviteur
  en utilisateur : passent par des fonctions de la base.
- Les mots de passe par défaut sortent du code de l'appli. Les comptes qui ont encore le mot de passe par défaut
  devront en choisir un nouveau à leur prochaine connexion.

Fichiers touchés : `AuthContext.tsx`, `UserForm.tsx`, `PasswordResetModal.tsx`, `SelfPasswordResetModal.tsx`,
`ImportUsersFromExcel.tsx`, `ConvertSoulToUserModal.tsx`, `ConvertServantToUserModal.tsx`, plus 1 script SQL.

> Après l'étape 0, plus personne ne peut voler les mots de passe. Les autres données restent ouvertes jusqu'à
> l'étape 2.

### Étape 1 — Vraie connexion Supabase (2 à 3 séances)

- Chaque compte de la table `users` reçoit un compte de connexion Supabase (« Supabase Auth »), créé
  automatiquement avec son mot de passe actuel (chiffré, jamais en clair). La colonne `uid`, déjà présente,
  fait le lien.
- La page de connexion garde **téléphone + mot de passe**. Pas de code SMS (pas de coût, pas d'attente).
- L'appli garde la session Supabase dans le téléphone ; la base reconnaît désormais l'utilisateur à chaque
  demande.
- La gestion des comptes (créer, désactiver, réinitialiser) passe par une fonction sécurisée réservée aux
  administrateurs.
- La fonction « voir l'appli comme… » (impersonation) reste, en lecture seule.
- Les fonctions serveur (SMS, notifications, Amos, stockage, YouTube) **exigent** une session et prennent
  l'identité de l'utilisateur dans la session, plus dans le message. Les envois automatiques programmés
  (rappels aux bergers) ne changent pas.

À ce stade, les règles des tables ne sont pas encore resserrées : rien ne peut casser côté données.

### Étape 2 — Fermer les tables (3 à 5 séances, par groupes)

Ordre proposé, du plus sensible au moins sensible :

1. **Comptes et rôles** : `users`, `admins`, rôles, départements.
2. **Âmes et suivi** : `souls`, `interactions`, `attendances`, âmes évangélisées, familles, baptêmes.
3. **Cultes** : brief, contrôle, débrief, rapports, actions.
4. **Le reste** : audios, anniversaires, SMS, paramètres, notifications, Académie…

Pour chaque groupe :

- d'abord une règle simple : **lecture et écriture réservées aux personnes connectées de l'église** (ce qui
  supprime déjà l'accès anonyme, le vrai danger) ;
- puis, là où c'est utile, des règles par rôle (ex. un berger ne voit que ses âmes ; seuls les administrateurs
  modifient les audios) ;
- pour les pages publiques, une règle étroite (ex. « ajouter une demande de prière », sans pouvoir les lire),
  ou une fonction dédiée ;
- un script de contrôle « avant / après » à lancer dans Supabase, et un script de retour arrière.

L'appli fait aujourd'hui environ 105 appels à la table `users`, 48 tables et 21 fonctions de la base sont
utilisées : chaque groupe est testé dans mon banc d'essai local, avec les vraies règles d'accès, avant d'être
livré.

### Étape 3 — Nettoyage (1 séance)

- Suppression des anciennes règles « ouvertes à tous » et de l'ancienne colonne des mots de passe.
- Vérification finale : un script liste toutes les règles d'accès ; aucune ne doit rester ouverte à tous sans
  raison (pages publiques).
- Mise à jour de la documentation du projet.

## 4. Organisation de la bascule

- **Quand** : étapes 0 et 1 un **lundi ou mardi**, jamais le week-end (cultes, rapports du dimanche).
- **Prévenir** les responsables la veille : « demain, reconnectez-vous une fois avec votre numéro et votre mot de
  passe habituels ».
- **Avant** : vérifier que les sauvegardes Supabase sont actives (Database > Backups), et noter l'heure.
- **Pendant** : vous exécutez les scripts dans l'ordre que je donne ; je déploie l'appli juste après.
- **Après** : vous testez avec 2 ou 3 comptes de rôles différents (pasteur, berger, responsable de
  département) ; en cas de problème, script de retour arrière.

## 5. Les décisions à prendre (propriétaire)

1. **Accord sur le principe** : tout le monde se reconnecte une fois.
2. **Mots de passe par défaut** : imposer un nouveau mot de passe aux comptes qui ont encore celui par défaut
   (recommandé), ou plus tard.
3. **Le super admin central** (domaine `bergerie-adm`, table `admins`) : inclus dans le chantier (recommandé).
4. **Sauvegardes** : confirmer que les sauvegardes automatiques sont actives sur l'offre Supabase actuelle.
5. **Calendrier** : je propose de commencer par l'**étape 0 dès que possible**, car elle corrige le plus grave
   sans gêner personne. Les étapes suivantes peuvent se faire semaine après semaine.

## 6. Ce que je ne peux pas faire seul

- Exécuter les scripts SQL : c'est vous, dans le SQL Editor de Supabase.
- Activer des options dans le tableau de bord Supabase (Auth, sauvegardes) : je vous donne les clics exacts.
- Créer les comptes Supabase Auth : je fournis une fonction serveur que vous lancez une fois (elle utilise la clé
  de service, qui reste dans les secrets Supabase, jamais dans la conversation).
