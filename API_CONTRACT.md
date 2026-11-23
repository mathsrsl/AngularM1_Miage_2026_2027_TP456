# Contrat HTTP - TP1

Base : `/api`. Sauf inscription et connexion, envoyer `Authorization: Bearer <token>`.

Le contrat HTTP ne dépend pas du choix de persistance : le backend fourni utilise Mongoose et MongoDB. MongoDB conserve les utilisateurs et métadonnées ; les octets des fichiers audio restent sur le disque du serveur.

| Méthode | Route | Requête | Réponse principale |
|---|---|---|---|
| GET | `/health` | - | `{ "status": "ok" }` |
| POST | `/auth/register` | `{name,email,password}` | `201 {token,user}` |
| POST | `/auth/login` | `{email,password}` | `200 {token,user}` |
| GET | `/users/me` | JWT | `200 User` |
| PUT | `/users/me/password` | `{currentPassword,newPassword}` + JWT ; nouveau mot de passe : 8 caractères minimum | `204` ; `400` données invalides ; `401` ancien mot de passe incorrect ou authentification invalide ; `404` utilisateur absent |
| PUT | `/users/me` | `{name?, bio?}` + JWT (seuls les champs envoyés sont modifiés ; `bio` 280 caractères max.) | `200 User` ; `400` validation |
| PUT | `/users/me/avatar` | multipart `avatar` (PNG, JPEG ou WebP, 2 Mo max.) + JWT | `200 User` ; `400` image absente ou format refusé ; `413` fichier trop gros |
| DELETE | `/users/me` | `{password}` + JWT | `204` compte supprimé avec ses pistes (et leurs fichiers audio et pochettes), son avatar, ses playlists, ses partages (envoyés et reçus) et ses amitiés ; `400` mot de passe absent ; `401` non authentifié ou « Mot de passe incorrect » ; `404` utilisateur absent. Les morceaux supprimés deviennent « indisponibles » dans les playlists des autres. Un fichier non supprimé est journalisé sans empêcher la réponse `204` |
| GET | `/users?q=&page=1` | JWT ; `q` : texte cherché dans le nom (insensible à la casse, caractères spéciaux pris littéralement) ; `page` facultatif (1 par défaut) ; 10 résultats par page | `200 Page<PublicUser>` triée par nom ; `q` absent ou vide → page vide `{items:[],page,limit:10,total:0,pages:1}` ; `401` non authentifié |
| GET | `/users/:id` | JWT + identifiant d'utilisateur | `200 PublicProfile` = `PublicUser` + `tracks` (pistes `public` uniquement, plus récentes d'abord) ; `401` non authentifié ; `404` identifiant invalide ou utilisateur inconnu |
| GET | `/users/:id/avatar` | JWT | image (`Content-Type` selon le format) ; `404` si l'utilisateur n'a pas d'avatar |
| GET | `/friends` | JWT | `200 {items: PublicUser[]}` amis acceptés, sans e-mail |
| GET | `/friends/requests` | JWT | `200 {incoming: FriendshipRequest[], outgoing: FriendshipRequest[]}` demandes en attente avec `id`, `createdAt` et utilisateur public |
| POST | `/friends/requests` | `{recipientId}` + JWT | `201 {id,status:"pending"}` ; `400` identifiant invalide ou auto-invitation ; `404` utilisateur absent ; `409` amitié/demande déjà existante |
| PATCH | `/friends/requests/:id` | `{status:"accepted"|"declined"}` + JWT (destinataire uniquement) | `200 {id,status}` ; `400` réponse invalide ; `404` demande absente ou non reçue par l'utilisateur |
| DELETE | `/friends/:userId` | JWT | `204` et révocation des partages entre les deux utilisateurs ; `404` relation absente |
| GET | `/tracks?page=1&limit=5` | JWT | `Page<Track>` |
| GET | `/tracks/recent?limit=10` | JWT ; `limit` facultatif, entier de 1 à 20 (10 par défaut ou si la valeur est invalide) | `200 {items: RecentTrack[]}` : pistes `public` de tous les utilisateurs, plus récentes d'abord ; les pistes dont l'auteur n'existe plus sont omises ; `401` non authentifié |
| GET | `/search?q=&dateFrom=&dateTo=&sort=relevance&page=1&limit=5` | JWT ; recherche dans les pistes publiques ; dates `YYYY-MM-DD`, tri `relevance`, `date` ou `title`, limite max. 20 | `200 SearchPage<TrackHit>` ; `mode` vaut `atlas`, `simplified` ou `recent` ; `400` paramètres invalides ; `401` non authentifié |
| GET | `/tracks/mine/search?q=&dateFrom=&dateTo=&sort=relevance&page=1&limit=5` | JWT ; recherche limitée aux pistes du propriétaire, publiques et privées ; `$text` complété par recherche insensible à la casse sur les préfixes de mots | `200 SearchPage<Track>` avec `mode: personal` ; `400` paramètres invalides ; `401` non authentifié |
| POST | `/tracks` | multipart + JWT : `audio` (MP3/WAV/OGG/M4A, 25 Mo max.), `title` (1–120 caractères, nom original par défaut), `description` (facultative, 1 000 caractères max.), `tags` (facultatif, tableau JSON de 10 chaînes max. de 30 caractères), `visibility` (`private` par défaut ou `public`), `duration` (durée facultative en secondes), `cover` (PNG/JPEG/WebP facultative, 2 Mo max.) | `201 Track` incluant les métadonnées et `hasCover` ; `400` validation ou format refusé ; `401` non authentifié ; `413` fichier trop volumineux |
| GET | `/tracks/:id/audio` | JWT | flux audio pour le propriétaire, une piste publique ou un destinataire ayant encore un partage et une amitié acceptée ; `404` sinon |
| GET | `/tracks/:id/download` | JWT + identifiant de piste, sans corps | `200` fichier audio avec `Content-Disposition: attachment` et nom d'origine ; propriétaire, piste publique ou destinataire ayant encore un partage et une amitié acceptée ; `401` non authentifié ; `404` piste absente, non accessible ou fichier absent ; `500` erreur de lecture disque |
| GET | `/tracks/:id/cover` | JWT + identifiant de piste | image (`Content-Type` PNG/JPEG/WebP) pour le propriétaire, les pistes publiques ou un destinataire avec accès actif ; `404` si absente ou non accessible |
| GET | `/tracks/:id/shares` | JWT + identifiant de piste (propriétaire uniquement) | `200 {items:[{user:PublicUser,createdAt}],visibility}` ; `404` piste absente ou non détenue |
| POST | `/tracks/:id/shares` | `{recipientIds:string[]}` + JWT (propriétaire uniquement) | `200 {createdCount,recipientCount}` ; idempotent ; `400` liste invalide/auto-partage ; `403` destinataire non ami accepté ; `404` piste ou utilisateur absent |
| DELETE | `/tracks/:id/shares/:userId` | JWT (propriétaire uniquement) | `204` ; `404` piste absente ou non détenue |
| DELETE | `/tracks/:id/shares` | JWT (propriétaire uniquement) | `204`, arrête tous les partages ; `404` piste absente ou non détenue |
| GET | `/shares/received?page=1` | JWT ; 10 résultats par page | `200 Page<SharedTrack>` avec propriétaire et date de partage ; pistes supprimées ou accès révoqués non exposés |
| GET | `/playlists?page=1&limit=10` | JWT ; `limit` de 1 à 20 | `200 Page<PlaylistSummary>` : playlists de l'utilisateur, plus récentes d'abord |
| POST | `/playlists` | `{name, description?, visibility?}` + JWT ; `name` 1 à 60 caractères, `description` 500 caractères max., `visibility` `private` (par défaut) ou `public` | `201 PlaylistDetail` ; `400` validation |
| GET | `/playlists/:id` | JWT ; propriétaire, ou tout utilisateur si la playlist est publique | `200 PlaylistDetail` ; `404` identifiant invalide, playlist absente ou privée d'un autre utilisateur |
| PATCH | `/playlists/:id` | `{name?, description?, visibility?}` + JWT (propriétaire uniquement) ; seuls les champs envoyés sont modifiés | `200 PlaylistDetail` ; `400` validation ou corps vide ; `403` playlist publique d'un autre ; `404` absente ou invisible |
| DELETE | `/playlists/:id` | JWT (propriétaire uniquement) | `204` (les pistes ne sont pas supprimées) ; `403` playlist publique d'un autre ; `404` absente ou invisible |
| POST | `/playlists/:id/tracks` | `{trackId, position?}` + JWT (propriétaire uniquement) ; piste lisible par l'utilisateur (la sienne, publique, ou partagée avec une amitié acceptée) ; `position` de 0 à la longueur, fin de liste par défaut ; doublons autorisés ; 200 morceaux max. | `200 PlaylistDetail` ; `400` identifiant de piste ou position invalide, playlist pleine ; `403` ; `404` playlist ou piste absente ou inaccessible |
| DELETE | `/playlists/:id/tracks/:position` | JWT (propriétaire uniquement) ; position comptée à partir de 0 | `200 PlaylistDetail` ; `400` position invalide ; `403` ; `404` |
| PUT | `/playlists/:id/order` | `{trackIds: string[]}` + JWT (propriétaire uniquement) : exactement les mêmes morceaux, doublons compris, dans le nouvel ordre | `200 PlaylistDetail` ; `400` liste différente ; `403` ; `404` |
| GET | `/users/:id/playlists` | JWT | `200 {items: PlaylistSummary[]}` : playlists publiques de cet utilisateur ; `404` identifiant invalide ou utilisateur absent |
| DELETE | `/tracks/:id` | JWT + identifiant de piste, sans corps (propriétaire uniquement) | `204` piste, partages et fichiers supprimés ; `401` non authentifié ; `403` piste visible (publique, ou partagée avec une amitié acceptée) mais d'un autre propriétaire ; `404` identifiant invalide, piste absente ou invisible ; `500` métadonnée supprimée mais fichier non supprimé |

`PublicUser` contient uniquement `id`, `name` et `hasAvatar` (l'avatar se lit via `GET /users/:id/avatar`) : l'e-mail et la biographie ne sont jamais exposés aux autres utilisateurs.

`PlaylistSummary` contient `id`, `ownerId` (identifiant texte), `name`, `description`, `visibility`, `trackCount`, `createdAt` et `updatedAt`. `PlaylistDetail` ajoute `owner` (un `PublicUser`) et `tracks`, une liste ordonnée de `{position, available, trackId, track}` : `trackId` est toujours renvoyé (il sert à envoyer le nouvel ordre à `PUT /playlists/:id/order` et ne donne aucun accès au morceau) ; `available` vaut `false` et `track` vaut `null` lorsque le morceau a été supprimé, que son partage a été arrêté ou que la personne qui consulte ne peut pas le lire ; le titre d'un morceau indisponible n'est jamais exposé.

`RecentTrack` contient `track` (une `Track`, dont `ownerId` reste un identifiant texte) et `owner` (un `PublicUser` : `id`, `name`, `hasAvatar` uniquement).

`Page<Track>` contient `items`, `page`, `limit`, `total` et `pages`. Formats acceptés : MP3, WAV, OGG et M4A, 25 Mo maximum.

Les métadonnées de partage sont dans MongoDB, mais le fichier audio reste dans
`backend/data/uploads/` sur l'instance qui l'a reçu. En développement avec
plusieurs backends distincts, le destinataire peut donc voir le partage sans
avoir accès aux octets ; si le fichier manque localement, les routes audio et
téléchargement répondent `404` avec un message générique. Le partage de fichiers
entre plusieurs instances nécessite un stockage partagé et persistant.

Pour la recherche, `SearchPage<T>` contient ces champs et `mode` (`atlas`,
`simplified`, `recent` ou `personal`). `TrackHit` contient `track`, `author`,
`score` et `highlight`, une map des champs trouvés vers des segments `{value,
type:"text"|"hit"}`. Le champ interne `searchAuthorName` n'est jamais exposé.
Atlas Search utilise `autocomplete`/`edgeGram` et `text` avec une tolérance
d'une édition pour les champs publics indexés ; l'analyseur rend les recherches
insensibles à la casse et aux accents. Le repli MongoDB `$text` peut avoir une
tolérance moindre.

Les pistes contiennent `title`, `description`, `tags`, `visibility`, `duration`, `hasCover`, `originalName`, `mimeType`, `size`, `ownerId` et `createdAt`. Les noms de stockage audio et pochette restent privés. `tags` est transmis comme une chaîne JSON dans le champ multipart ; une durée absente est laissée non renseignée.

Erreurs courantes : `400` validation, `401` authentification, `404` ressource, `409` email déjà utilisé.
