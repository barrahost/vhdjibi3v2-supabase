# Identité visuelle d'Amos (assistant IA)

Amos est une **IA** : il n'est jamais représenté par une personne, pour que personne ne croie qu'un membre de l'église
répond. Il est toujours représenté par **le même personnage : un petit robot berger** (choisi le 30/11/2026, remplace la
lampe-lanterne).

## Le personnage

- **Grande image** : le robot berger entier, souriant, yeux lumineux, écharpe verte, croix dorée sur la poitrine,
  bâton de berger doré.
- **Icône** : la tête du robot berger, recadrée dans la grande image (zone 600 × 600 px à x 160, y 10 de l'image
  d'origine 1024 px), affichée en rond sur fond crème.
- Couleurs : vert Pin `#0E4D3F`, crème `#FAF7F1`, or `#E8C27A`. Style aplats, sans texte.

## Fichiers

| Fichier | Usage |
| --- | --- |
| `public/illustrations/amos-robot.webp` | grande image : robot berger (accueil du panneau d'Amos) |
| `public/illustrations/amos-robot-icone.webp` | icône ronde : tête du robot (bouton « Amos » / « Demander à Amos », en-tête du panneau, à côté de chaque réponse, résumé de la semaine, synthèse du débrief) |

Dans le code, toujours passer par le composant `src/components/assistant/AmosAvatar.tsx` pour l'icône.

## Générer une nouvelle image d'Amos

Higgsfield, modèle GPT Image 2.6, qualité haute, en donnant l'image d'origine comme **référence** pour garder exactement
le même robot :
- robot berger : génération `6fd2d1bc-b335-4239-aae1-718a5990ab4e` (30/11/2026) ;
- l'icône n'est pas une génération à part : c'est un recadrage de la tête de ce même robot.

Toujours préciser dans la consigne : « exactly the same robot as the reference image, a robot, not a person ».

Ancien symbole (jusqu'au 29/11/2026) : lampe-lanterne, génération `9987bff7-c1c6-4088-9452-a7dbfde28222`.
