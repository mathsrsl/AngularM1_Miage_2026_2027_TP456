# Architecture et pilotage — Guitar Practice Cloud

## Socle actuel

- Frontend Angular 22 standalone : inscription, connexion JWT, profil, pages protégées, liste paginée des pistes, upload avec progression, lecture audio et suppression.
- Backend Express 5 : authentification JWT (2 h), routes utilisateurs, pistes, amitiés et partages, Multer pour l'upload (25 Mo, formats audio autorisés), streaming et suppression.
- MongoDB via Mongoose conserve utilisateurs, métadonnées, amitiés et partages ; les octets audio sont stockés dans `backend/data/uploads/`.
- En développement, ce stockage est local à chaque instance du backend : deux développeurs peuvent partager les métadonnées via MongoDB, mais pas les octets audio. Un destinataire connecté à une autre instance voit le partage, mais ne peut pas lire le fichier si celui-ci n'existe pas sur son serveur ; l'API renvoie alors un `404` générique sans chemin disque. Un déploiement multi-instance nécessite un stockage de fichiers partagé et persistant (par exemple un stockage objet).
- Les pistes peuvent être privées ou publiques. Une piste privée partagée est accessible au destinataire tant que l'amitié est acceptée et que le partage existe ; lecture, pochette et téléchargement appliquent la même règle d'accès.
- L'interface protégée comprend la recherche/invitation d'amis, la gestion des accès aux pistes et la page « Partagés avec moi ». La recherche S1–S7 utilise Atlas Search sur une vue de pistes publiques, avec repli `$text` MongoDB et endpoint personnel limité au propriétaire. Sa configuration Atlas est documentée dans `ATLAS_SETUP.md`. Les notifications P5 et playlists restent à faire.

## Architecture et commandes

`frontend-starter/` (Angular, `http://localhost:4200`) → proxy de développement `/api` → `backend/` (Express, port `3000` par défaut) → MongoDB (URI `MONGODB_URI`).

- Le proxy Angular est configuré dans `frontend-starter/proxy.conf.json` vers `http://localhost:3000`.
- Backend : `cd backend && npm install && npm start` (nécessite `.env` avec `MONGODB_URI`, port facultatif `PORT`, `JWT_SECRET`). `npm test` exécute `node --test`.
- Frontend : `cd frontend-starter && npm install && npm start`. `npm test` lance Vitest ; `npm run build` compile l'application.
- Référence du serveur : `backend/src/server.js`, routes et middleware : `backend/src/app.js`. Modèles : `backend/src/models/`.
- Référence du routage Angular : `frontend-starter/src/app/routes.ts` ; services HTTP : `frontend-starter/src/app/shared/services/` ; gardes, intercepteur et modèles dans `shared/`.

## Documents de référence

- `API_CONTRACT.md` : contrat HTTP existant, à tenir à jour avec chaque route ajoutée ou modifiée.
- `ATLAS_SETUP.md` : création de la vue publique et de l’index Atlas Search, rétro-remplissage du champ auteur.
- `SPECIFICATIONS/V1_SPECIFICATIONS.md` : périmètre fonctionnel cible et critères d'acceptation.
- `TASKS.md` : checklist chronologique de réalisation ; cocher `[x]` après livraison.
- `DECISIONS.md` : journal concis des choix et solutions retenus à la fin de chaque fonctionnalité.
- `AGENTS.md` : consignes IA globales ; les sous-dossiers `backend/` et `frontend-starter/` contiennent leurs règles locales.
