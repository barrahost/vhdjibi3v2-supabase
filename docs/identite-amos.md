# Identité visuelle d'Amos (assistant IA)

Amos est une **IA** : il n'est jamais représenté par une personne (ni berger, ni visage), pour que personne ne croie
qu'un membre de l'église répond. Il est toujours représenté par **le même symbole**.

## Le symbole

Une **lampe-lanterne** verte et dorée, allumée, avec une étincelle à quatre branches dans la lumière.
Référence biblique : « Ta parole est une lampe à mes pieds, et une lumière sur mon sentier » (Psaume 119:105).

- Corps : vert Pin `#0E4D3F` ; poignée et bandes : or Blé `#C8922A` ; verre : lumière dorée ; étincelle blanche.
- Style : celui des illustrations de la charte « Pâturage » (aplats, sans contour, fond Laine `#FAF7F1`).

## Fichiers

| Fichier | Usage |
| --- | --- |
| `public/illustrations/amos.webp` | grande image (accueil du panneau d'Amos) |
| `public/illustrations/amos-icone.webp` | petite image, carrée (bouton « Amos » / « Demander à Amos », en-tête du panneau, à côté de chaque réponse, résumé de la semaine, synthèse du débrief) |

Dans le code, toujours passer par le composant `src/components/assistant/AmosAvatar.tsx` pour la petite image.

## Générer une nouvelle image d'Amos

Higgsfield, modèle GPT Image 2.6, qualité haute, en donnant **l'image d'origine comme référence** pour garder exactement
la même lampe : génération `9987bff7-c1c6-4088-9452-a7dbfde28222` (29/11/2026).
Icône épurée (petites tailles), faite à partir de celle-ci : génération `0fc3522d-fbad-45b7-9cac-7b9a13dedd6b`.
Toujours préciser dans la consigne : « exactly the same lantern as the reference image… not a person, no face ».
