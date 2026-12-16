# Procedural Human Engine

Boîte à outils pour créer des exercices de musculation animés en 3D. On choisit un geste, une position, une machine et un poids ; le moteur place le corps, calcule les contacts et les efforts, colore les muscles et signale ce qui est impossible.

Un humain s'en sert dans le studio. Un modèle de langage s'en sert par MCP. Les deux passent par les mêmes fiches et les mêmes contrôles.

## Pilotage et critères de qualité

La qualification du moteur et les critères de recette sont suivis dans [XAI-48](https://linear.app/xairon-org/issue/XAI-48), [XAI-49](https://linear.app/xairon-org/issue/XAI-49) et [XAI-75](https://linear.app/xairon-org/issue/XAI-75). Le lot de production du catalogue est [XAI-51](https://linear.app/xairon-org/issue/XAI-51) : ne pas confondre passage des contrôles numériques, qualité anatomique et validation visuelle humaine. Les commandes et preuves reproductibles restent dans GitHub ; les décisions produit et les admissions restent dans Linear.

## Démarrer

```sh
npm ci
npm start      # construit la page, puis ouvre le studio sur http://127.0.0.1:8750
npm test       # tous les contrôles
```

`dist/index.html` (créé par `npm run build`) marche aussi seul, sans serveur.

## Piloter avec un LLM

Serveur MCP local, sans dépendance ni réseau :

```json
{ "mcpServers": { "exercices": { "command": "node", "args": ["/chemin/vers/procedural-human-engine/ia/mcp.mjs"] } } }
```

| Outil | Rôle |
| --- | --- |
| `guide` | mode d'emploi court, gestes, positions, modèles prêts |
| `chercher` | trouver dans les 697 exercices, par mot, muscle ou geste |
| `lire` | résumé d'une fiche |
| `creer` | nouvelle fiche, en partant du modèle le plus proche |
| `modifier` | changer quelques réglages |
| `ajuster` | réparation automatique des contacts, sans IA |
| `machine` | dessiner ou lire une machine |
| `voir` | petit croquis de contrôle |
| `valider` | marque la fiche terminée, refusé s'il reste une erreur, si le numéro du catalogue a disparu ou changé, ou si le geste contredit le nom de l'exercice |

Limite de `valider` : 101 entrées du catalogue sur 697 ont un nom où aucun geste n'est reconnu. Pour elles, le geste n'est pas comparé au nom ; le numéro reste contrôlé.

Le modèle ne donne que des choix. Les calculs, les contrôles et les réparations se font sans IA.

## Dossiers

| Dossier | Contenu |
| --- | --- |
| `savoir/ontologie.json` | muscles, articulations, gestes, positions, résistances, et leurs liens |
| `exercices/` | une fiche JSON par exercice |
| `machines/` | une machine JSON, faite de pièces simples |
| `catalogue/` | les 697 exercices à couvrir |
| `moteur/` | corps, mouvement, matériel, contrôle biomécanique |
| `studio/` | l'interface, l'export image et vidéo |
| `ia/` | les outils pour LLM : MCP et serveur local |
| `outils/` | contrôle en ligne de commande, fabrication de la page et du corps |

## Ce qui est contrôlé

- Les mains tiennent la charge, les pieds et le corps touchent leurs appuis.
- Rien ne traverse le corps, l'équilibre tient, les articulations restent dans leurs limites.
- Le mouvement est bien celui du geste annoncé, et la posture celle annoncée.
- Le nom dit vrai : « prise large », « assis », « incliné » ou « front squat » doivent se voir dans le mouvement.
- Les muscles colorés correspondent au geste et aux efforts calculés.
- Chaque côté du corps est calculé à part : contacts, limites, efforts, muscles colorés, et l'équilibre aussi sur le côté. « Un bras », « unilatéral », « alterné » ou « fente » dans le nom exigent des côtés différents, et des côtés différents exigent un nom qui le dit.

## Un seul côté

Par défaut, les deux côtés font la même chose. Le bloc `droite` d'une fiche ne change que le côté droit :

| Réglage | Effet |
| --- | --- |
| `droite.mains`, `droite.jambes` | mêmes réglages que `mains` et `jambes`, pour le côté droit seulement |
| `droite.inverse` | le côté droit fait le geste à contretemps (alterné) |
| `droite.mainLibre` | la main droite ne tient rien ; toute la charge est à gauche |
| `droite.muscles` | muscles colorés du côté droit |

Exemples : `exercices/barbell-split-squat.json` (fente), `alternating-hammer-curl.json` (alterné), `dumbbell-standing-single-arm-curl.json` (un bras). Une fiche sans bloc `droite` donne exactement le même résultat qu'avant : `tests/symetrie.test.mjs` le vérifie sur les 22 premières fiches.

## Limites

- Calcul d'effort simplifié : corps immobile à chaque instant, un seul sujet de 80 kg et 1,80 m. Les forces de référence sont des réglages de départ, sans source publiée. Ce n'est pas un avis médical.
- Les liens entre muscles et gestes sont à faire relire par une personne du métier.
- « Valide » veut dire cohérent pour ces contrôles, pas approuvé par un coach. Il faut toujours regarder l'image.
- Un alterné est un va-et-vient : quand un bras monte, l'autre descend. Un alterné où chaque côté fait sa répétition à son tour, comme la fente avant alternée, n'est pas encore possible.
- En fente, le pied posé à plat porte deux fois plus que le pied sur la pointe. C'est un réglage de départ, sans mesure publiée. Quand les pieds sont presque au même niveau, la répartition passe peu à peu du partage sous le centre de gravité au levier entre les pieds, sur 30 cm de décalage.
- Une jambe droite réglée à part est refusée avec un plateau poussé par les pieds, un pont sur les hanches ou un boudin (`charge.resistance` `pieds`, `bassin`, `tibia`, `tibia-arriere`), et un côté droit réglé à part avec le corps porté par la pointe des pieds (`jambes.ancre`) : ces appuis partagent encore la charge moitié-moitié entre les côtés.
- La jambe droite réglée à part empêche de changer de position d'un clic ; le pli du genou imposé (`jambes.genou`) se règle sur la jambe gauche.
- L'intégration continue (`.github/workflows/ci.yml`, job `controles`) lance les tests et la fabrication de la page sur chaque PR ; lance quand même `npm test` avant d'envoyer.
- Le catalogue est une liste de travail : seuls les exercices du dossier `exercices/` existent en 3D.

## Droits

Aucune image ni vidéo MoveKit dans ce dépôt. Les mouvements sont réglés ici.

| Source | Usage | Licence |
| --- | --- | --- |
| [MakeHuman](https://static.makehumancommunity.org/) | données du corps (le code AGPL n'est pas utilisé) | CC0 |
| [MoveKit](https://movekit.com) | liste des exercices | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| [Uberon](https://obofoundry.org/ontology/uberon) | identifiants des muscles et articulations | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) |
| [MuscleExerciseOntology](https://github.com/MichLadd/MuscleExerciseOntology) | inspiration des relations, aucun fichier repris | MIT |
| [three.js](https://threejs.org) | affichage 3D | MIT |

Exercise data by MoveKit (https://movekit.com), licensed under CC BY 4.0. Voir `catalogue/ATTRIBUTION.md`.
