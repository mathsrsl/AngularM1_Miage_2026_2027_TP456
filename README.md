# 🎸 Guitar Practice Cloud (GPC)

Projet réalisé dans le cadre du module **Technologies Web** — **Master 1 MIAGE (2026-2027)**.
TP 1 à 3 (socle), puis TP 4 à 6 (évolution V1).

**Binôme** : Mathieu Rossel et Jade Bissessur
**Vidéo de Démo** : https://canva.link/gnwuvasnmjp2g6q


---

## Présentation

**Guitar Practice Cloud** est une application web pour gérer et partager une bibliothèque de pistes audio (backing tracks) :

- **Frontend** : Angular 22 (composants standalone, signals, reactive forms, Angular Material, CDK drag-drop, Web Audio API).
- **Backend** : API REST Node.js / Express 5, MongoDB Atlas avec Mongoose, authentification JWT, upload avec Multer.
- **Recherche** : MongoDB Atlas Search, avec un repli automatique sur l'index `$text` de MongoDB.

MongoDB conserve les comptes et les métadonnées. Les fichiers audio, les pochettes et les avatars sont stockés sur le disque du serveur, dans `backend/data/`.

La spécification de référence est [`SPECIFICATIONS/V2_SPECIFICATIONS.md`](SPECIFICATIONS/V2_SPECIFICATIONS.md).

---

## Fonctionnalités

### Utilisateurs (§1)
- Inscription, connexion par JWT valable 2 h, déconnexion, routes protégées par `authGuard`.
- Pop-up « Session expirée » et retour à la connexion quand le token n'est plus valide.
- Profil : modification du nom, biographie, avatar (PNG, JPEG ou WebP, 2 Mo maximum) et changement de mot de passe.
- Profil public d'un utilisateur et recherche d'utilisateurs par nom, sans jamais exposer l'e-mail.
- Suppression du compte, confirmée par le mot de passe, qui supprime en cascade les pistes, les fichiers, les playlists, les partages et les amitiés.

### Fichiers (§2)
- Upload enrichi : titre, description, tags, visibilité privée ou publique, pochette, durée, avec progression et glisser-déposer.
- Lecture et téléchargement du fichier original pour le propriétaire, les pistes publiques et les pistes partagées.
- Suppression avec confirmation dans une modale : `403` pour une piste visible mais appartenant à un autre utilisateur, `404` si elle est invisible.
- Liste des fichiers publics récemment ajoutés.

### Recherche (§3)
- Barre de recherche permanente, avec des suggestions classées en trois catégories : Tracks, Mes fichiers, Utilisateurs.
- Recherche publique avec Atlas Search, sur les seules pistes publiques, tolérante aux fautes et pondérée.
- Recherche dans ses propres fichiers avec l'index `$text` de MongoDB.
- Mode « recherche simplifiée » quand Atlas Search est indisponible.

### Partages et amis (§4)
- Invitations, amis, partage d'une piste avec un ami, et révocation immédiate de l'accès.
- Page « Partagés avec moi ».

### Lecteur et playlists (§5)
- Lecteur fixe en bas de l'écran : la lecture continue quand on change de page.
- File d'attente réordonnable par glisser-déposer, lecture aléatoire sans répétition (Fisher-Yates) et répétition (aucune, toute la liste, morceau en cours).
- Raccourcis clavier : Espace, ← et →, N et P. Le volume et les modes sont sauvegardés dans le navigateur.
- Playlists : création, renommage, réordonnancement, visibilité, lecture normale ou aléatoire, et morceaux indisponibles signalés puis sautés.

### Visualiseur et égaliseur (§6, §7)
- Graphe Web Audio unique : forme d'onde cliquable, spectre et oscilloscope. Les animations s'arrêtent en pause ou quand l'onglet est caché, et respectent `prefers-reduced-motion`.
- Égaliseur 10 bandes avec préréglages, preamp, balance, bypass, courbe de réponse et sauvegarde des réglages.

### Non implémenté
- Éléments marqués « à voir » dans la spécification : modification et page de détail d'une piste (F6, F8), fil d'activité (P7), vu-mètres et plein écran (V4, V5), statistiques d'écoute.
- Notifications de partage reçu (P5) et modale complète de gestion des accès (§4.5).

L'avancement détaillé est suivi dans [`TASKS.md`](TASKS.md).

---

## Architecture

```text
AngularM1_Miage_2026_2027_TP456/
├── backend/                         # API REST Node.js / Express
│   ├── src/
│   │   ├── server.js                # Connexion MongoDB, compte de démonstration, ouverture du port
│   │   ├── app.js                   # createApp() : middlewares, routes utilisateurs, pistes, partages
│   │   ├── models/                  # User, Track, Share, Friendship, Playlist
│   │   ├── routes/search.routes.js  # Recherche (Atlas Search + repli $text)
│   │   ├── search/                  # Champ auteur indexé pour la recherche
│   │   └── playlists/               # Routes des playlists
│   ├── scripts/                     # Remplissage de la base, rattrapage de l'index de recherche
│   ├── test/                        # Tests node:test
│   └── data/                        # Fichiers audio, pochettes et avatars (non versionnés)
│
├── frontend-starter/                # Application Angular 22
│   ├── src/app/
│   │   ├── components/              # Pages et composants (pistes, recherche, amis, playlists,
│   │   │                            # lecteur, visualiseur, égaliseur, profils…)
│   │   ├── shared/                  # Services, modèles, validateurs, intercepteur, guard
│   │   └── routes.ts
│   └── proxy.conf.json              # Redirige /api vers http://localhost:3000
│
├── SPECIFICATIONS/                  # Spécifications V1 et V2
├── API_CONTRACT.md                  # Contrat de l'API (routes, corps, réponses, erreurs)
├── ARCHITECTURE.md                  # Architecture détaillée
├── ATLAS_SETUP.md                   # Configuration d'Atlas Search
├── DECISIONS.md                     # Journal des décisions techniques
├── TASKS.md                         # Checklist d'implémentation
├── RAPPORT_IA_MODELE.md             # Rapport d'utilisation de l'IA
└── REPORT.md                        # Rapport final
```

---

## Prérequis

- **Node.js** 22 ou supérieur, et **npm** 10 ou supérieur.
- Un cluster **MongoDB Atlas**. Atlas est nécessaire pour Atlas Search, mais sans lui la recherche fonctionne en mode simplifié.
- Un navigateur récent (Chrome, Firefox, Edge ou Safari).

---

## Installation et démarrage

### 1. Backend

```bash
cd backend
cp .env.example .env
npm install
npm start
```

Renseigner `backend/.env` (ce fichier n'est jamais versionné) :

```env
MONGODB_URI=mongodb+srv://DB_USER:DB_PASSWORD@YOUR_CLUSTER.mongodb.net/guitar-practice-cloud?retryWrites=true&w=majority
JWT_SECRET=une-longue-chaine-aleatoire
PORT=3000
ATLAS_SEARCH_INDEX=public-tracks-search
```

L'API écoute sur `http://localhost:3000`. Pour vérifier qu'elle répond, ouvrir `GET /api/health`.

### 2. Frontend

Dans un second terminal :

```bash
cd frontend-starter
npm install
npm start
```

L'application est accessible sur **http://localhost:4200**.

> **Compte de démonstration** créé au démarrage du backend :
> e-mail `demo@example.com`, mot de passe `Demo1234!`.

### 3. Atlas Search (facultatif)

Pour la recherche publique complète, créer la vue `publicTracks` et l'index `public-tracks-search` en suivant [`ATLAS_SETUP.md`](ATLAS_SETUP.md). Sans eux, l'API passe automatiquement en recherche simplifiée.

### 4. Remplir la base avec des pistes de test (facultatif)

Le script `backend/scripts/seed-tracks.js` crée des centaines de pistes, voire des milliers, qui partagent un seul fichier audio. Il sert à tester la recherche et les performances. Le mode d'emploi est dans [`backend/scripts/README.md`](backend/scripts/README.md).

---

## Tests et build

### Backend (`node --test`)

```bash
cd backend
npm test
```

- **Tests unitaires et de routes :** ils s'exécutent sans base de données.
- **Tests d'intégration :** ils utilisent une base MongoDB de test séparée, déclarée par `MONGODB_URI_TEST` dans `backend/.env`. Le nom de la base doit se terminer par `_test`, par exemple `gpc_test`. Sans cette variable, ces tests sont ignorés, avec un message. Ils vident la base de test et suppriment les fichiers qu'ils ont créés.

### Frontend (Vitest)

```bash
cd frontend-starter
npm test
npm run build
```

Les tests couvrent les services HTTP (avec `HttpTestingController`), l'intercepteur, les validateurs, le `PlayerService` (file, lecture aléatoire, répétition, raccourcis, sauvegarde), le graphe audio, les calculs du visualiseur et l'égaliseur (préréglages, bypass, sauvegarde).

Les résultats observés sont détaillés dans [`REPORT.md`](REPORT.md).

---

## Limites connues

- **Fichiers locaux :** les fichiers sont stockés sur la machine qui exécute le backend. Si le binôme partage une même base Atlas avec deux backends différents, une piste envoyée depuis une machine n'est pas lisible depuis l'autre : l'erreur est `ENOENT`.
- **Lecture en blob :** les pistes sont téléchargées en entier avant la lecture, sans lecture progressive côté navigateur.
- **Page « Partagés avec moi » :** elle utilise encore son propre lecteur, et non le lecteur global, le visualiseur et l'égaliseur.

---

## Documentation et utilisation de l'IA

- [`API_CONTRACT.md`](API_CONTRACT.md) : toutes les routes de l'API.
- [`DECISIONS.md`](DECISIONS.md) : les choix techniques, avec leurs problèmes et leurs solutions.
- [`RAPPORT_IA_MODELE.md`](RAPPORT_IA_MODELE.md) : chaque mission réalisée avec un assistant IA, avec le prompt, le plan, les vérifications, les erreurs et les acquis.
- [`AGENTS.md`](AGENTS.md) : les règles communes données aux assistants IA.