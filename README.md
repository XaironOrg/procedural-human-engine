# Procedural Human Engine

Boîte à outils pour créer des exercices de musculation animés en 3D. On choisit un geste, une position, une machine et un poids ; le moteur place le corps, calcule les contacts et les efforts, colore les muscles et signale ce qui est impossible.

Un humain s'en sert dans le studio. Un modèle de langage s'en sert par MCP. Les deux passent par les mêmes fiches et les mêmes contrôles.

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

Limite de `valider` : le contrôle compare les articulations qui bougent au geste, pas la trajectoire exacte (un saut n’est pas vu décoller). Certains gestes ne se mesurent pas (étirements, rotations, cou, relevé turc…) : la fiche le dit, « Mouvement non vérifié », et reste à relire à l’œil. Les efforts cardio à jambes ou bras alternés demandent `droite.inverse`.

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
| `outils/` | contrôle en ligne de commande, vérification et assemblage des vidéos, fabrication de la page et du corps |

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

## Export vidéo reproductible

Le studio exporte en 1080p (1920 × 1080, 1080 × 1920 ou 1080 × 1080), à 30 ou 60 images par seconde. Chaque image est calculée depuis son numéro, jamais depuis l'horloge : un ordinateur lent donne les mêmes instants. Le fichier MP4 est contrôlé avant d'être proposé : nombre d'images, durée, pas fixe, dimensions. Un export incomplet est refusé.

Pour contrôler aussi la boucle, ou encoder avec `ffmpeg` (à installer à part), on passe par des images PNG. Dans la console du navigateur (Chrome ou Edge), studio ouvert :

```js
await studio.sequence(await showDirectoryPicker({ mode: 'readwrite' })) // dossier vide ; renvoie duree, ips, boucles et format
```

Puis :

```sh
node outils/exporte-video.mjs verifier images --duree 4 --ips 30
node outils/exporte-video.mjs assembler images --sortie film.mp4 --duree 4 --ips 30
```

- `verifier` accepte un dossier d'images ou un `.mp4`. Il refuse une image manquante, hors séquence, abîmée ou de mauvaise taille, une durée fausse et une boucle qui saute. Sur un `.mp4`, il lit la structure sans décoder les images : la boucle n'est pas contrôlée.
- La boucle est jugée fermée si le passage de la dernière image à la première change l'image d'au plus 10 % de l'écart du geste entier. C'est un réglage de départ, dans `outils/verifie-export.mjs`.
- `assembler` vérifie les images, encode, vérifie le film, puis le dépose. La sortie reste dans le dossier courant, n'écrase rien et ne suit aucun lien symbolique.
- Les mêmes images et la même version de `ffmpeg` redonnent le même fichier. D'une carte graphique ou d'un navigateur à l'autre, les pixels peuvent différer un peu.

## Recette visuelle automatique

`npm test` redessine 12 fiches et compare chaque croquis à une image de référence enregistrée dans `tests/temoins/croquis/`. Tout se calcule sur le processeur, sans navigateur, carte graphique ni réseau.

```sh
npm run recette                          # compare les 12 fiches et affiche les écarts
npm run recette -- pompe traction        # seulement ces fiches
npm run recette -- --ecrire pompe        # refait une référence après un changement voulu
```

- Rouge si, dans une vignette, plus de 0,5 % de la figure (corps et matériel) diffère. Un écart de 8 sur 255 ou moins par couleur est ignoré. Ces deux seuils sont des réglages de départ, dans `outils/compare-images.mjs`.
- Le rapport donne la vignette, le nombre de pixels, ce qui relève de la silhouette ou de la couleur, et la zone touchée.
- Une référence absente ou illisible est refusée. Rien n'est réécrit sans `--ecrire` ; il faut regarder les nouvelles images avant de les enregistrer.
- Pour suivre une fiche de plus : l'ajouter à `ECHANTILLON` dans `outils/recette.mjs`, puis écrire sa référence.

**Ce contrôle ne remplace pas la revue humaine.** Il compare le moteur à lui-même : vert veut dire « l'image n'a pas changé », pas « le geste est juste ». Les références sont dessinées par ce moteur ; elles ne viennent pas de MoveKit et ne prouvent aucune équivalence avec ses images. Seuls trois instants, un seul angle de vue et le croquis sont couverts, pas le rendu 3D du studio.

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
