# Configuration Atlas Search — recherche publique

Le backend interroge la collection `tracks` avec l'index Atlas Search
`public-tracks-search`. Cet index est créé sur une vue publique, afin que les
pistes privées ne fassent pas partie de l'index.

## 1. Créer la vue publique

Dans `mongosh`, connecté à la base de l'application, exécuter une seule fois :

```js
db.createView("publicTracks", "tracks", [
  { $match: { visibility: "public" } },
]);
```

Si la vue existe déjà, la remplacer/mettre à jour avec `collMod` en gardant le
même filtre. La collection source est `tracks` (nom Mongoose du modèle
`Track`).

Commande de mise à jour d'une vue existante :

```js
db.runCommand({
  collMod: "publicTracks",
  viewOn: "tracks",
  pipeline: [{ $match: { visibility: "public" } }],
});
```

## 2. Créer ou mettre à jour l'index Atlas Search

Dans Atlas, ouvrir la vue `publicTracks`, choisir **Search Indexes**, puis créer
un index JSON nommé `public-tracks-search` à partir du contenu de
[`backend/atlas-search-index.json`](backend/atlas-search-index.json). Attendre
que son état soit `READY`. Le mapping est statique ; il ne doit pas indexer
dynamiquement les autres champs du document.

Après une modification du mapping local, l'index Atlas existant ne change pas
automatiquement. Remplacer sa définition dans Atlas avec le nouveau JSON (ou
supprimer puis recréer l'index), puis attendre de nouveau `READY` avant de
valider la recherche. Le mapping actuel indexe aussi en `autocomplete` les
descriptions et tags ; son analyseur met en minuscules et replie les accents.
`edgeGram` permet les préfixes de chaque mot et `fuzzy.maxEdits: 1` tolère une
édition. Cette stratégie ne trouve pas les fragments arbitraires au milieu d'un
mot.

MongoDB 8.0 permet cette création par l'interface Atlas ou l'Atlas
Administration API. Le backend fait ensuite `$search` depuis `tracks` en
référençant le nom de l'index posé sur la vue. Interroger directement la vue
requiert MongoDB 8.1 ou supérieur.

## 3. Rétro-remplir l'auteur

Pour les pistes déjà présentes avant le déploiement du champ
`searchAuthorName`, depuis `backend/` lancer :

```sh
node --env-file=.env scripts/backfill-track-search-authors.js
```

Ce script recopie le nom courant de chaque propriétaire dans ses pistes. Les
nouveaux uploads remplissent ce champ et `PUT /api/users/me` le synchronise si
le nom change. Atlas Search réindexe les mises à jour de façon asynchrone.

## 4. Backend

Ajouter `ATLAS_SEARCH_INDEX=public-tracks-search` à `backend/.env`. En cas
d'absence ou d'indisponibilité de l'index, le backend passe en mode MongoDB
`$text` et renvoie `mode: "simplified"`; le client l'indique dans les résultats.
La recherche personnelle reste limitée par `ownerId`.

Sur un cluster Free/M0, MongoDB Search autorise au plus trois index Search ou
Vector Search. Ce projet n'en utilise qu'un pour la recherche publique.
