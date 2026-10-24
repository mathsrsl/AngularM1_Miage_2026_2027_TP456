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
| GET | `/users?q=&page=1` | JWT ; `q` : texte cherché dans le nom (insensible à la casse, caractères spéciaux pris littéralement) ; `page` facultatif (1 par défaut) ; 10 résultats par page | `200 Page<PublicUser>` triée par nom ; `q` absent ou vide → page vide `{items:[],page,limit:10,total:0,pages:1}` ; `401` non authentifié |
| GET | `/users/:id` | JWT + identifiant d'utilisateur | `200 PublicProfile` = `PublicUser` + `tracks` (pistes `public` uniquement, plus récentes d'abord) ; `401` non authentifié ; `404` identifiant invalide ou utilisateur inconnu |
| GET | `/users/:id/avatar` | JWT | image (`Content-Type` selon le format) ; `404` si l'utilisateur n'a pas d'avatar |
| GET | `/tracks?page=1&limit=5` | JWT | `Page<Track>` |
| POST | `/tracks` | multipart + JWT : `audio` (MP3/WAV/OGG/M4A, 25 Mo max.), `title` (1–120 caractères, nom original par défaut), `description` (facultative, 1 000 caractères max.), `tags` (facultatif, tableau JSON de 10 chaînes max. de 30 caractères), `visibility` (`private` par défaut ou `public`), `duration` (durée facultative en secondes), `cover` (PNG/JPEG/WebP facultative, 2 Mo max.) | `201 Track` incluant les métadonnées et `hasCover` ; `400` validation ou format refusé ; `401` non authentifié ; `413` fichier trop volumineux |
| GET | `/tracks/:id/audio` | JWT | flux audio |
| GET | `/tracks/:id/download` | JWT + identifiant de piste, sans corps | `200` fichier audio avec `Content-Disposition: attachment` et nom d'origine ; propriétaire ou piste publique ; `401` non authentifié ; `404` piste absente, privée pour un autre utilisateur ou fichier absent ; `500` erreur de lecture disque |
| GET | `/tracks/:id/cover` | JWT + identifiant de piste | image (`Content-Type` PNG/JPEG/WebP) ; `401` non authentifié ; `404` si la piste n'appartient pas à l'utilisateur, si elle n'a pas de pochette ou si le fichier est absent |
| DELETE | `/tracks/:id` | JWT | `204` (bonus) |

`PublicUser` contient uniquement `id`, `name` et `hasAvatar` (l'avatar se lit via `GET /users/:id/avatar`) : l'e-mail et la biographie ne sont jamais exposés aux autres utilisateurs.

`Page<Track>` contient `items`, `page`, `limit`, `total` et `pages`. Formats acceptés : MP3, WAV, OGG et M4A, 25 Mo maximum.

Les pistes contiennent `title`, `description`, `tags`, `visibility`, `duration`, `hasCover`, `originalName`, `mimeType`, `size`, `ownerId` et `createdAt`. Les noms de stockage audio et pochette restent privés. `tags` est transmis comme une chaîne JSON dans le champ multipart ; une durée absente est laissée non renseignée.

Erreurs courantes : `400` validation, `401` authentification, `404` ressource, `409` email déjà utilisé.
