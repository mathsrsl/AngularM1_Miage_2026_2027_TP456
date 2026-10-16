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
| GET | `/users/:id/avatar` | JWT | image (`Content-Type` selon le format) ; `404` si l'utilisateur n'a pas d'avatar |
| GET | `/tracks?page=1&limit=5` | JWT | `Page<Track>` |
| POST | `/tracks` | multipart : `audio`, `title` | `201 Track` |
| GET | `/tracks/:id/audio` | JWT | flux audio |
| DELETE | `/tracks/:id` | JWT | `204` (bonus) |

`Page<Track>` contient `items`, `page`, `limit`, `total` et `pages`. Formats acceptés : MP3, WAV, OGG et M4A, 25 Mo maximum.

Erreurs courantes : `400` validation, `401` authentification, `404` ressource, `409` email déjà utilisé.
