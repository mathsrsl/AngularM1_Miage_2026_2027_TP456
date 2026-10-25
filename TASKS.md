# Checklist d'implémentation V1

Les identifiants entre crochets renvoient aux fonctionnalités de `SPECIFICATIONS/V1_SPECIFICATIONS.md`. L'ordre reste Backend → Frontend → tests et finitions. Les éléments « à voir » sont à cadrer avant implémentation.

## Backend

- [x] [U7] Étendre User avec avatar et biographie ; normaliser l'e-mail et garantir que les profils publics n'exposent pas l'e-mail.
- [x] [U6] Ajouter/compléter validation et route de changement de mot de passe `PUT /users/me/password`.
- [x] [U7] Ajouter upload d'avatar (PNG/JPEG/WebP, 2 Mo) via `PUT /users/me/avatar`.
- [x] [U9] Ajouter recherche paginée d'utilisateurs par nom `GET /users?q=&page=` sans fuite d'e-mail.
- [x] [U8] Ajouter profil public `GET /users/:id` avec pistes publiques.
- [ ] [U10] Ajouter suppression de compte `DELETE /users/me` et cascade sur pistes, partages et playlists.
- [x] [F5] Étendre Track et l'upload multipart : description, tags, visibilité, pochette, durée ; valider les champs et conserver le nettoyage des fichiers orphelins.
- [ ] [F6, F8] Ajouter détail accessible `GET /tracks/:id` et modification propriétaire `PATCH /tracks/:id` (sous réserve de cadrage « à voir »).
- [x] [F7] Ajouter `GET /tracks/:id/download` pour le propriétaire et les pistes publiques, avec `Content-Disposition` au nom d'origine.
- [x] [F7, P1, P3, P6] Étendre le téléchargement aux pistes partagées et garantir la révocation d'accès après arrêt du partage.
- [x] [F3, P1, P3] Étendre la lecture audio aux accès propriétaire/public/partage, réponses HTTP Range 206 et erreurs 404 pour ressources invisibles.
- [x] [F5] Ajouter service de pochette `GET /tracks/:id/cover`.
- [ ] [F10] Ajouter liste publique récente `GET /tracks/recent?limit=10`.
- [ ] [S7] Ajouter index texte MongoDB pour rechercher les pistes personnelles, via `GET /tracks/mine/search?q=`.
- [ ] [S2, S3, S4, S5, S6] Intégrer Elasticsearch : indexation des seules pistes publiques, recherche `GET /search`, suggestions `GET /search/suggest`, pertinence, filtres, tri et retrait à privatisation/suppression.
- [ ] [S2, S7] Implémenter le repli de recherche vers MongoDB si Elasticsearch est indisponible, sans exposer de piste privée dans la recherche publique.
- [x] [P1, P2, P3, P6] Ajouter modèles Share et Friendship, index unique de partage, idempotence et règles d'amitié acceptée.
- [x] [P1, P2, P3] Ajouter routes de partage : lister, créer, retirer un destinataire et retirer tous les partages ; imposer les droits du propriétaire.
- [x] [P4, P6] Ajouter la liste paginée des pistes reçues et les routes d'amis/invitations ; révoquer les partages lors d'une suppression d'ami.
- [ ] [P5] Ajouter les notifications (badge et pop-up) à la réception d'un partage.
- [ ] [PL1, PL2, PL3, PL4, PL5] Ajouter modèle Playlist et routes CRUD, ajout/retrait par position, ordre, visibilité et contrôles d'accès.
- [ ] [U6–U10, F5–F8, F10, S2–S7, P1–P6, PL1–PL5] Mettre à jour `API_CONTRACT.md` avec routes, paramètres, corps, réponses et erreurs.

## Frontend

- [ ] [U7–U10, F5–F8, F10, S2–S7, P1–P6, PL1–PL5] Mettre à jour modèles et services Angular pour profils, pistes enrichies, recherche, partages, amis et playlists.
- [ ] - [x] [P1, P2, P3] Ajouter la gestion des destinataires de partage sur les pistes privées : sélectionner des amis, voir les accès et révoquer un ou tous les partages.
- [x] [P4] Ajouter la page « Partagés avec moi » avec accès à la lecture et au téléchargement des pistes partagées.
- [x] [P6] Ajouter l'interface d'invitations d'amitié : recherche, demandes reçues/envoyées, acceptation/refus et retrait d'un ami.
- [x] [U2, U5, U6] Compléter gestion de session : expiration 401 avec notification « Session expirée », retour login et navigation arrière protégée.
- [ ] [U7, U10] Ajouter édition du profil (avatar et biographie) et suppression de compte avec confirmation.
- [x] [U6] Ajouter le formulaire frontend de changement de mot de passe avec validation et retour utilisateur.
- [x] [U8, U9, P1, P6] Ajouter profil public, recherche d'utilisateurs et partage depuis les pistes.
- [x] [F5, F9] Enrichir le formulaire d'upload réactif : champs, validation, erreurs, pochette, visibilité, progression et glisser-déposer.
- [x] [F5] Présenter la bibliothèque en lignes à métadonnées alignées, avec pochette de remplacement et commandes compactes de lecture/pause et suppression.
- [x] [F5] Charger les pochettes disponibles dans la bibliothèque et garder le SVG de remplacement quand aucune image n'est disponible.
- [x] [F7] Ajouter une commande de téléchargement dans chaque ligne de piste et enregistrer le fichier sous son nom d'origine.
- [ ] [F6, F7, F8, F10, F4] Ajouter pages de détail, téléchargement, pistes publiques récentes et suppression avec confirmation modale.
- [ ] [S1–S7] Ajouter recherche permanente, suggestions (2 caractères, délai 300 ms), résultats paginés, filtres, tris, surlignage et onglet « Mes fichiers ».
- [ ] [S2, S7] Afficher le mode de recherche simplifié en cas de repli MongoDB.
- [ ] [P5] Ajouter le badge et les notifications visuelles de nouveaux partages.
- [ ] [L1–L6] Implémenter `PlayerService` à signals : lecteur persistant, file réordonnable, shuffle sans répétition, modes de répétition, raccourcis et sauvegarde locale.
- [ ] [PL1–PL5] Ajouter gestion et lecture des playlists, ordre, visibilité et pistes indisponibles.
- [ ] [V1–V3] Construire le graphe Web Audio partagé, visualisation waveform/spectre/oscilloscope, pause quand l'onglet est caché et respect de `prefers-reduced-motion`.
- [ ] [E1–E6] Ajouter égaliseur 10 bandes, préréglages, preamp, balance, bypass, courbe de réponse et sauvegarde locale.
- [ ] [F6, F8, P7, V4, V5] Cadrer les éléments « à voir » (édition/détail, activité, vu-mètres/plein écran) avant décision d'implémentation. [PL] Cadrer également les statistiques d'écoute, indiquées « à voir » dans §5.2.

## Tests et finitions

- [ ] [U6–U10, F5–F8, §8] Ajouter tests backend pour validations, mots de passe, droits, upload, streaming Range, téléchargement et nettoyage.
- [ ] [U8, U10, F3, F7, P1–P6, §8] Tester accès propriétaire/public/partagé, révocation immédiate, confidentialité des profils et cascades de suppression.
- [ ] [S2–S7, §8] Tester recherche Elasticsearch, suggestions, filtres, visibilité et repli MongoDB avec Elasticsearch simulé.
- [ ] [PL1–PL5, §8] Tester CRUD des playlists, pistes répétées et pistes devenues indisponibles.
- [ ] [U6–U10, F5–F10, S1–S7, P1–P6, PL1–PL5, §8] Ajouter tests Angular des services HTTP, formulaires, debounce, auth/expiration et composants métier.
- [ ] [L1–L6, E1–E6, §8] Tester `PlayerService` (navigation, shuffle, répétitions, file) et égaliseur/préréglages.
- [ ] [§8] Exécuter les suites backend et frontend, puis le build Angular ; corriger les échecs.
- [ ] [§1.4, §2.5, §3.4, §4.6, §8] Vérifier les critères d'acceptation et mettre à jour `API_CONTRACT.md`.
- [ ] [Livrables §8] Rédiger `REPORT.md` avec fonctionnalités livrées, choix techniques et résultats observés des tests.
