# AGENTS.md — procedural-human-engine

Moteur et studio d'exercices en JavaScript (three.js, esbuild). Node figé par `.node-version`. Ni GPU ni secret.

## Commandes

```bash
npm ci                         # dépendances figées par package-lock.json
npm test                       # suite du projet (node --test tests/*.test.mjs)
node --test 'ci/tests/*.test.mjs'   # tests de la garde de la CI
npm run build                  # fabrique dist/index.html
npm run controle               # contrôle des fiches d'exercices
npm run recette                # croquis comparés à leurs références (-- --ecrire <fiche> pour les refaire)
```

## Définition de fini

- Une issue, une branche, une PR ; jamais de push sur `main`, fusion en squash.
- Test d'abord : toute fonctionnalité ou correction arrive avec son test, aucun test sauté.
- Le job `controles` de `.github/workflows/ci.yml` est vert : blancs en fin de ligne, actionlint, zizmor,
  gitleaks, `npm ci`, `npm test` et sa garde (aucun test sauté, au moins `TESTS_MINIMUM` tests), `npm run build`.
- Qui ajoute des tests relève `TESTS_MINIMUM` dans `ci.yml` ; le baisser demande une raison écrite dans la PR.
- Relecture de la PR par une autre famille de modèle.

## Règles du projet

- Aucune image ni vidéo MoveKit dans le dépôt : seules les données structurées du catalogue sont reprises.
- Crédit obligatoire, à garder dans `README.md` et `catalogue/ATTRIBUTION.md` :
  « Exercise data by MoveKit (https://movekit.com), licensed under CC BY 4.0. »
- Le corps reste celui de MakeHuman (CC0) tant que XAI-55 n'est pas rouvert.
- Ne pas mélanger avec `xairon/movekit-rd`.
- Toucher à `.github/`, `ci/`, `package.json` ou `package-lock.json` peut affaiblir les contrôles : la relecture
  doit les couvrir.
