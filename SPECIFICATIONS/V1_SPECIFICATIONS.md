# Spécifications fonctionnelles — Mini-projet « Guitar Practice Cloud »

M1 MIAGE 2026-2027 — Technologies Web — TP4

Ce document détaille les fonctionnalités obligatoires du projet. Pour chacune,
il donne les règles de gestion, les données, les routes d'API, l'interface et
les critères d'acceptation.

**Conventions**

- Toutes les routes sont préfixées par `/api`. Sauf l'inscription et la
  connexion, elles exigent `Authorization: Bearer <token>`.
- Codes d'erreur : `400` validation, `401` non authentifié, `403` interdit,
  `404` ressource absente ou invisible, `409` conflit, `413` fichier trop gros.
- Les listes sont paginées : `{ items, page, limit, total, pages }`.
- **Existant** : ce que le prototype des TP1 à TP3 fait déjà.
  **À faire** : ce qu'il faut ajouter.

---

## 1. Gestion des utilisateurs

### 1.1 Fonctionnalités

| Id | Fonctionnalité | État |
|---|---|---|
| U1 | Inscription : nom (2 caractères min.), e-mail unique, mot de passe (8 caractères min.) | Existant |
| U2 | Connexion par e-mail et mot de passe, qui renvoie un JWT valable 2 h | Existant |
| U3 | Consulter son profil (`GET /users/me`) | Existant |
| U4 | Modifier son nom (`PUT /users/me`) | Existant |
| U5 | Déconnexion : suppression du token côté client, retour à l'écran de connexion | Existant |
| U6 | Changer son mot de passe : l'ancien est demandé, le nouveau fait 8 caractères min. | Existant |
| U7 | Avatar et courte biographie (facultatifs) | À faire |
| U8 | Profil public d'un utilisateur : nom, avatar, ses fichiers publics | À faire |
| U9 | Rechercher un utilisateur par son nom (pour le partage) | À faire |
| U10 | Supprimer son compte : ses fichiers, partages et playlists sont supprimés | À faire |

### 1.2 Règles de gestion

- Le mot de passe est haché avec bcrypt. Il n'est jamais renvoyé ni écrit
  dans les logs.
- L'e-mail est normalisé (minuscules, sans espaces) et unique (`409` sinon).
- L'e-mail d'un utilisateur n'est visible que par lui-même : le profil public
  (U8) et la recherche (U9) n'exposent que l'`id`, le nom et l'avatar.
- Quand le token expire, l'intercepteur Angular intercepte la réponse `401`,
  affiche un pop-up « Session expirée » et redirige vers `/login`.
- Les pages privées sont protégées par l'`authGuard`.

### 1.3 Routes à ajouter

| Méthode | Route | Corps / paramètres | Réponse |
|---|---|---|---|
| PUT | `/users/me/password` | `{ currentPassword, newPassword }` | `204`, ou `401` si l'ancien mot de passe est faux |
| PUT | `/users/me/avatar` | multipart `avatar` (PNG/JPEG/WebP, 2 Mo max.) | `200 User` |
| GET | `/users?q=&page=` | recherche par nom | `Page<PublicUser>` |
| GET | `/users/:id` | — | `200 PublicUser` + ses fichiers publics |
| DELETE | `/users/me` | `{ password }` | `204` |

### 1.4 Critères d'acceptation

- Une inscription avec un e-mail déjà utilisé affiche un pop-up d'erreur
  explicite et ne crée pas de compte.
- Après un changement de mot de passe, l'ancien ne permet plus de se connecter.
- Après une déconnexion, revenir en arrière dans le navigateur ne rouvre pas
  de page privée.

---

## 2. Fichiers : upload, téléchargement et données de formulaire

### 2.1 Fonctionnalités

| Id | Fonctionnalité | État |
|---|---|---|
| F1 | Upload d'un fichier audio (MP3, WAV, OGG, M4A, 25 Mo max.) avec un titre | Existant |
| F2 | Liste paginée de ses fichiers | Existant |
| F3 | Lecture en flux (`GET /tracks/:id/audio`) | Existant |
| F4 | Suppression d'un fichier (disque et base) | Existant (bonus) |
| F5 | Formulaire d'upload enrichi (voir §2.2) | À faire |
| F6 | Modifier les métadonnées et la visibilité d'un fichier | À voir |
| F7 | **Télécharger** le fichier original | À faire |
| F8 | Page de détail d'un fichier | À voir |
| F9 | Barre de progression pendant l'upload, glisser-déposer | Existant |
| F10 | Liste « Fichiers publics récemment ajoutés » | À faire |

### 2.2 Données du formulaire d'upload

| Champ | Type | Obligatoire | Règle |
|---|---|---|---|
| `audio` | fichier | oui | type MIME autorisé, 25 Mo max. |
| `title` | texte | oui | 1 à 120 caractères, nom du fichier par défaut |
| `description` | texte long | non | 1 000 caractères max. |
| `tags` | liste de mots | non | 10 tags max., 30 caractères chacun |
| `visibility` | choix | oui | `private` (par défaut) ou `public` |
| `cover` | image | non | PNG, JPEG ou WebP, 2 Mo max. |

Côté serveur, le `duration` (durée en secondes) est calculé à l'upload, ou
envoyé par le client après la lecture des métadonnées dans le navigateur.

### 2.3 Règles de gestion

- Le formulaire Angular est un *reactive form* : il valide les champs avant
  l'envoi et affiche les erreurs sous chaque champ. Le serveur **revalide**
  tous les champs.
- L'envoi se fait en `multipart/form-data` (`FormData`), et la progression
  est suivie avec `reportProgress: true`.
- Un fichier est lisible et téléchargeable par son propriétaire, par tout le
  monde s'il est public, ou par les utilisateurs avec qui il est partagé (§4).
  Dans tous les autres cas, la réponse est `404`.
- Le téléchargement renvoie `Content-Disposition: attachment` avec le nom
  d'origine du fichier.
- Dans le prototype, les octets restent sur le disque de l'instance backend qui
  a reçu l'upload ; MongoDB ne partage que les métadonnées et les droits. Deux
  développeurs connectés à des instances différentes peuvent donc voir le
  partage sans pouvoir lire le fichier si celui-ci est absent de leur stockage
  local. L'API renvoie alors un `404` générique sans divulguer de chemin. Le
  partage entre instances déployées nécessitera un stockage commun et persistant.
- La lecture accepte les requêtes HTTP `Range` (réponse `206`), ce qui permet
  de se déplacer dans le morceau.
- Si l'écriture en base échoue après l'écriture sur disque, le fichier
  orphelin est supprimé (comportement existant à conserver).
- Seul le propriétaire peut modifier ou supprimer un fichier (`403` sinon).
  Une suppression demande une confirmation dans une modale.

### 2.4 Routes à ajouter ou modifier

| Méthode | Route | Rôle |
|---|---|---|
| POST | `/tracks` | Accepte les nouveaux champs du §2.2 |
| GET | `/tracks/:id` | Détail d'un fichier, si l'utilisateur y a accès |
| PATCH | `/tracks/:id` | Modifier les métadonnées et la visibilité (propriétaire seulement) |
| GET | `/tracks/:id/download` | Télécharger le fichier original |
| GET | `/tracks/:id/cover` | Image de pochette |
| GET | `/tracks/recent?limit=10` | Derniers fichiers publics |

### 2.5 Critères d'acceptation

- Un fichier de 30 Mo ou un PDF est refusé, avec un message clair.
- Un fichier privé de A renvoie `404` à B sur `/audio`, `/download` et `/:id`.
- Le fichier téléchargé est identique, octet pour octet, au fichier envoyé.

---

## 3. Barre de recherche (Elastic search)

### 3.1 Fonctionnalités

| Id | Fonctionnalité |
|---|---|
| S1 | Barre de recherche permanente dans l'en-tête de l'application |
| S2 | Recherche plein texte dans les **fichiers publics** : titre, description, tags, nom de l'auteur |
| S3 | Tolérance aux fautes de frappe, recherche insensible aux accents et à la casse |
| S4 | Suggestions pendant la frappe : 5 au maximum, après 2 caractères, avec un délai de 300 ms |
| S5 | Page de résultats paginée, avec les termes trouvés surlignés |
| S6 | Filtres : date de dépôt. Tri par pertinence, par date ou par titre |
| S7 | Onglet « Mes fichiers » : recherche dans ses propres fichiers, publics et privés |

### 3.2 Règles de gestion

- Le moteur est **Elasticsearch**. MongoDB reste la source de vérité.
- Seuls les fichiers `public` sont indexés. Un fichier est retiré de l'index
  quand il passe en privé ou qu'il est supprimé.
- Requête utilisée : `multi_match` avec `fuzziness: AUTO`, sur des champs
  analysés en français avec `asciifolding`. Un titre trouvé compte plus qu'une
  description (`title^3`, `tags^2`).
- La recherche S7 dans ses propres fichiers interroge MongoDB (index `$text`),
  pour que les fichiers privés ne passent jamais par l'index public.
- Si Elasticsearch ne répond pas, l'API utilise l'index `$text` de MongoDB et
  l'interface affiche un discret « recherche simplifiée ».
- La requête est reprise dans l'URL (`/search?q=...&genre=...`). On peut donc
  partager le lien et revenir en arrière.
- Une requête vide affiche les fichiers publics récents.

### 3.3 Routes

| Méthode | Route | Réponse |
|---|---|---|
| GET | `/search?q=&genre=&sort=&page=&limit=` | `Page<TrackHit>` : piste, score et `highlight` |
| GET | `/search/suggest?q=` | `[{ id, title, artist }]` |
| GET | `/tracks/mine/search?q=` | `Page<Track>` (ses propres fichiers) |

### 3.4 Critères d'acceptation

- « gitare » et « guitare » trouvent toutes les deux un fichier intitulé
  « Guitare acoustique ».
- Un fichier privé n'apparaît jamais dans les résultats ou les suggestions
  d'un autre utilisateur.
- Un fichier qui vient de passer en public est trouvé moins de 2 secondes
  plus tard.

---

## 4. Gestion des partages

### 4.1 Fonctionnalités

| Id | Fonctionnalité |
|---|---|
| P1 | Partager un fichier privé avec un ou plusieurs utilisateurs, choisis parmi ses amis ou par recherche |
| P2 | Voir, pour chaque fichier, la liste des personnes qui y ont accès |
| P3 | **Arrêter un partage** pour une personne, ou pour toutes à la fois |
| P4 | Page « Partagés avec moi » : fichiers reçus, avec l'expéditeur et la date |
| P5 | Notification (badge et pop-up) quand on reçoit un nouveau partage |
| P6 | Amis : inviter, accepter ou refuser une invitation, supprimer un ami |
| P7 | Fil d'activité des amis : nouveaux fichiers publics, nouveaux partages (A VOIR)|

### 4.2 Règles de gestion

- Seul le propriétaire d'un fichier peut le partager ou arrêter un partage.
- On ne peut partager qu'avec un **ami**, c'est-à-dire une relation
  `accepted`. Supprimer un ami révoque tous les partages entre les deux
  utilisateurs.
- Un partage donne un droit de **lecture et de téléchargement**, jamais de
  modification ni de suppression.
- L'arrêt d'un partage est **immédiat** : la requête suivante de l'ami
  renvoie `404`.
- Passer un fichier en public ne supprime pas ses partages. Les repasser en
  privé ne les supprime pas non plus.
- Un même partage ne peut pas exister deux fois : partager deux fois avec la
  même personne ne fait rien (opération idempotente).

### 4.3 Données

- Collection `Share` : `{ trackId, ownerId, recipientId, createdAt }`, avec un
  index unique sur `(trackId, recipientId)`.
- Collection `Friendship` : `{ requesterId, recipientId, status, createdAt }`.
  `status` vaut `pending`, `accepted` ou `declined`.

### 4.4 Routes

| Méthode | Route | Rôle |
|---|---|---|
| GET | `/tracks/:id/shares` | Liste des personnes qui ont accès (propriétaire seulement) |
| POST | `/tracks/:id/shares` | `{ recipientIds: [] }`, partager le fichier |
| DELETE | `/tracks/:id/shares/:userId` | Arrêter le partage pour une personne |
| DELETE | `/tracks/:id/shares` | Arrêter tous les partages du fichier |
| GET | `/shares/received?page=` | Fichiers partagés avec moi |
| GET, POST | `/friends`, `/friends/requests` | Liste des amis, envoyer une invitation |
| PATCH, DELETE | `/friends/requests/:id`, `/friends/:userId` | Répondre à une invitation, supprimer un ami |

### 4.5 Interface

- Bouton « Partager » sur chaque fichier. Il ouvre une modale avec une liste
  d'amis à cocher, et en dessous les personnes qui ont déjà accès, chacune
  avec un bouton « Retirer ».
- Chaque action se termine par un pop-up : « Partagé avec 3 amis »,
  « Partage arrêté ».

### 4.6 Critères d'acceptation

- A partage avec B : B voit le fichier dans « Partagés avec moi » et peut le
  lire. A arrête le partage : B reçoit `404` et le fichier disparaît de sa liste.
- A ne peut pas partager avec C s'ils ne sont pas amis (`403`).
- B ne peut ni modifier, ni supprimer, ni repartager un fichier de A.

---

## 5. Lecteur et playlists

### 5.1 Lecteur

| Id | Fonctionnalité |
|---|---|
| L1 | Lecteur fixe en bas de l'écran : la lecture continue quand on change de page |
| L2 | Lecture, pause, morceau précédent ou suivant, barre de progression cliquable, volume, muet |
| L3 | **File d'attente** : ajouter un morceau à la suite ou en fin de file, retirer un morceau, réordonner par glisser-déposer (`@angular/cdk/drag-drop`) |
| L4 | **Lecture aléatoire** (*shuffle*) : un mélange de Fisher-Yates, sans répétition avant d'avoir tout joué |
| L5 | **Répétition** : aucune, toute la liste, ou le morceau en cours (cycle sur un seul bouton) |
| L6 | Raccourcis clavier : Espace (lecture/pause), flèches gauche et droite (±5 s), N et P (suivant, précédent) |

Règles :

- L'état du lecteur (file, index, mode aléatoire, répétition, volume) est
  géré dans un service Angular `PlayerService` basé sur des signals.
- Désactiver le mode aléatoire rétablit l'ordre d'origine, à partir du
  morceau en cours.
- Le volume et les modes sont conservés dans le `localStorage`.

### 5.2 Playlists

| Id | Fonctionnalité |
|---|---|
| PL1 | Créer, renommer et supprimer une playlist (nom de 1 à 60 caractères, description facultative) |
| PL2 | Ajouter un morceau à une playlist (ses fichiers, des fichiers publics ou partagés avec soi), retirer un morceau |
| PL3 | Réordonner les morceaux d'une playlist |
| PL4 | Lire toute une playlist, éventuellement en mode aléatoire |
| PL5 | Playlist privée par défaut, qu'on peut rendre publique (visible sur son profil) |

Recap des écoutes / statistiques : à voir.

Règles :

- Collection `Playlist` : `{ ownerId, name, description, visibility,
  trackIds: [], createdAt }`.
- Un morceau devenu inaccessible (supprimé, ou dont le partage a été arrêté)
  apparaît grisé avec la mention « indisponible », et la lecture le saute.
- Un même morceau peut figurer plusieurs fois dans une playlist.

Routes : `GET/POST /playlists`, `GET/PATCH/DELETE /playlists/:id`,
`POST /playlists/:id/tracks`, `DELETE /playlists/:id/tracks/:position`,
`PUT /playlists/:id/order`.

---

## 6. Visualiseur audio

| Id | Fonctionnalité |
|---|---|
| V1 | **Forme d'onde** du morceau entier, calculée une fois avec `decodeAudioData`, sur laquelle on peut cliquer pour se déplacer |
| V2 | **Spectre** des fréquences en temps réel : barres, avec `AnalyserNode.getByteFrequencyData` |
| V3 | **Oscilloscope** en temps réel, avec `getByteTimeDomainData` |
| V4 | **Vu-mètres stéréo** gauche et droite (`ChannelSplitterNode`, puis deux `AnalyserNode`) (à voir)|
| V5 | Choix du mode d'affichage et passage en plein écran (à voir)|

Règles :

- Un seul `AudioContext` pour toute l'application, créé au premier geste de
  l'utilisateur (règle d'*autoplay* des navigateurs).
- Graphe audio : `MediaElementSource → égaliseur (§7) → ChannelSplitter /
  Analyser → destination`.
- Le dessin se fait dans un `<canvas>` avec `requestAnimationFrame`. Il
  s'arrête quand la lecture est en pause ou que l'onglet est caché.
- `fftSize` vaut 2048 par défaut. Les couleurs suivent la DA.
- Si `prefers-reduced-motion` est activé, une forme d'onde fixe remplace les
  animations.
- Objectif : 60 images par seconde sur un ordinateur portable courant.

---

## 7. Égaliseur

| Id | Fonctionnalité |
|---|---|
| E1 | Égaliseur graphique **10 bandes** : 32, 64, 125, 250, 500 Hz, 1, 2, 4, 8 et 16 kHz, de −12 à +12 dB |
| E2 | Préréglages : Plat, Rock, Jazz, Acoustique, Graves+, Voix |
| E3 | Gain de sortie (*preamp*) et balance gauche/droite (`StereoPannerNode`) |
| E4 | Bouton pour activer ou désactiver l'égaliseur (*bypass*), et bouton de réinitialisation |
| E5 | Courbe de réponse affichée sous les curseurs (`getFrequencyResponse`) |
| E6 | Sauvegarde des réglages : dans le `localStorage`, puis dans le profil utilisateur (facultatif) |

Règles :

- Un `BiquadFilterNode` par bande : `lowshelf` pour 32 Hz, `highshelf` pour
  16 kHz, `peaking` pour les autres (Q ≈ 1,4).
- Un changement de gain est progressif (`setTargetAtTime`), pour éviter les
  craquements.
- Les curseurs sont des composants personnalisés, utilisables au clavier
  (flèches, ±1 dB). Double-cliquer sur un curseur le remet à 0 dB.

---

## 8. Tests et livrables

**Tests unitaires obligatoires pour chaque nouvelle fonctionnalité.**

| Partie | Outil | Exemples de cas testés |
|---|---|---|
| Backend | `node --test` + base MongoDB de test | changement de mot de passe, validation du formulaire d'upload, droits d'accès (propriétaire, public, partage, arrêt du partage), téléchargement, playlists, recherche avec Elasticsearch simulé (*mock*) et mode dégradé MongoDB |
| Frontend | Vitest + `HttpTestingController` | services (`TrackService`, `ShareService`, `PlaylistService`, `SearchService` avec *debounce*), `PlayerService` (suivant, précédent, aléatoire sans répétition, modes de répétition), préréglages de l'égaliseur, validateurs de formulaires |

Livrables : le code source, la mise à jour d'`API_CONTRACT.md`, les tests, et
un **`REPORT.md`** qui décrit le travail effectué, les choix techniques, les
fonctionnalités implémentées et les résultats des tests.
