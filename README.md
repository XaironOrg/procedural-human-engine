# Procedural Human Engine

Outil de création d'exercices de musculation en 3D. Une fiche JSON décrit un exercice ; le moteur place le corps, les muscles, la charge et les machines, puis contrôle que le geste est possible.

**État : en construction.** Le moteur et les contrôles tournent, 11 fiches pilotes sont en réglage. Le studio (interface) et l'export vidéo ne sont pas encore là.

## Dossiers

| Dossier | Contenu |
| --- | --- |
| `moteur/` | corps, mouvement, matériel, contrôle biomécanique |
| `exercices/` | une fiche JSON par exercice |
| `catalogue/` | les 697 exercices à couvrir |
| `outils/` | contrôle en ligne de commande, fabrication du corps |

## Commandes

```sh
npm ci
node outils/controle.mjs      # contrôle toutes les fiches
node outils/controle.mjs -v   # avec le détail
```

## Limites du calcul d'effort

Calcul simplifié : corps immobile à chaque instant, un seul sujet de 80 kg. Les forces de référence sont des réglages de départ, sans source publiée à ce stade. Il sert à repérer les incohérences, pas à donner un avis médical.

## Droits

- Corps : données MakeHuman, CC0. Le code AGPL de MakeHuman n'est pas utilisé.
- Catalogue : Exercise data by MoveKit (https://movekit.com), licensed under CC BY 4.0. Voir `catalogue/ATTRIBUTION.md`.
- Aucune image ni vidéo MoveKit dans ce dépôt.
- three.js : MIT.
