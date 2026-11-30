# Checklist d'implémentation V1

Les identifiants entre crochets renvoient à `SPECIFICATIONS/V1_SPECIFICATIONS.md`. Chaque case décrit un résultat cohérent : `[x]` signifie que tout son périmètre est terminé. Les tâches « à voir » doivent être cadrées avant leur implémentation.

## Backend

- [x] [U6] Ajouter/compléter validation et route de changement de mot de passe `PUT /users/me/password`.
- [x] [U7] Étendre User avec avatar et biographie ; normaliser l'e-mail et garantir que les profils publics n'exposent pas l'e-mail.
- [x] [U7] Ajouter upload d'avatar (PNG/JPEG/WebP, 2 Mo) via `PUT /users/me/avatar`.
- [x] [U8] Ajouter profil public `GET /users/:id` avec les pistes publiques.
- [x] [U9] Ajouter recherche paginée d'utilisateurs par nom `GET /users?q=&page=` sans fuite d'e-mail.
- [x] [U10] Ajouter `DELETE /users/me` et supprimer les pistes, partages, playlists et fichiers associés.
- [x] [F5] Étendre Track et l'upload multipart : description, tags, visibilité, pochette et durée ; valider les champs et nettoyer les fichiers orphelins.
- [ ] [F6, F8] Cadrer les critères de modification et de détail (« à voir ») avant d'ajouter `PATCH /tracks/:id` et `GET /tracks/:id`.
- [x] [F3, P1, P3] Autoriser la lecture audio au propriétaire, au public et aux destinataires ayant encore accès ; respecter Range et renvoyer `404` aux autres.
- [x] [F5] Ajouter service de pochette `GET /tracks/:id/cover`.
- [x] [F7, P1, P3, P6] Ajouter le téléchargement original pour propriétaire, public et partage actif ; révoquer immédiatement l'accès après arrêt du partage.
- [x] [F10] Ajouter `GET /tracks/recent?limit=10` pour les pistes publiques récentes.
- [x] [P1, P2, P3, P6] Ajouter modèles Share et Friendship, index unique, l'idempotence et les règles d'amitié acceptée.
- [x] [P1, P2, P3] Ajouter routes de création, consultation et révocation des partages ; imposer les droits du propriétaire.
- [x] [P4, P6] Ajouter pistes reçues et les routes d'amis/invitations ; supprimer les partages entre deux personnes au retrait de l'amitié.
- [ ] [P5] Ajouter les notifications de partage reçu.
- [ ] [S2–S6] Indexer uniquement les pistes publiques via une vue MongoDB et Atlas Search ; implémenter recherche plein texte, suggestions en réutilisant `/search`, pertinence, filtres, tris et synchronisation des métadonnées de recherche.
- [x] [S7] Ajouter l'index `$text` MongoDB et `GET /tracks/mine/search?q=` pour les pistes du propriétaire, privées ou publiques, avec complétion insensible à la casse des préfixes de mots.
- [x] [S2–S7] Ajouter le repli MongoDB `$text` si Atlas Search est indisponible, en limitant strictement la recherche publique aux pistes publiques et la recherche personnelle au propriétaire.
- [x] [PL1–PL5] Ajouter Playlist et routes CRUD, ajout/retrait par position, ordre, visibilité et contrôles d'accès.
- [ ] [API] Faire l'audit final de `API_CONTRACT.md` lorsque les routes V1 prévues sont implémentées.

## Frontend

- [x] [U2, U5, U6] Compléter gestion de session : expiration 401, notification « Session expirée », retour login et navigation arrière protégée.
- [x] [U6] Ajouter le formulaire de changement de mot de passe avec validation et retour utilisateur.
- [x] [U7] Ajouter l'édition du profil, l'avatar et la biographie.
- [x] [U8, U9] Ajouter le profil public et la recherche d'utilisateurs.
- [x] [U10] Ajouter la suppression de compte avec confirmation et retour utilisateur.
- [x] [F5, F9] Enrichir le formulaire d'upload : champs, validations, erreurs, pochette, visibilité, progression et glisser-déposer.
- [x] [F5] Présenter la bibliothèque en lignes à métadonnées alignées, avec pochette de remplacement et commandes de lecture/pause et suppression.
- [x] [F5] Charger les pochettes disponibles et garder le SVG de remplacement lorsqu'il n'y en a pas.
- [x] [F7] Ajouter une commande de téléchargement dans chaque ligne et enregistrer le fichier sous son nom d'origine.
- [x] [F4] Remplacer la confirmation de suppression par une modale conforme à §2.3.
- [ ] [F6, F8] Après cadrage, ajouter l'édition des métadonnées/visibilité et la page de détail.
- [x] [F10] Ajouter l'affichage des pistes publiques récentes, notamment lorsque la recherche globale est vide.
- [x] [P4] Ajouter « Partagés avec moi » avec l'expéditeur, la date, la lecture et le téléchargement.
- [x] [P6] Ajouter la gestion des invitations reçues/envoyées et des amis.
- [ ] [P1–P3] Depuis chaque piste, ouvrir une modale conforme à §4.5 : sélectionner des amis, afficher les accès actuels, permettre leur révocation individuelle ou globale et confirmer les actions.
- [ ] [P5] Ajouter un badge et une notification visuelle lorsqu'un partage est reçu.
- [x] [S1–S6] Ajouter la recherche permanente catégorisée (Tracks, Mes fichiers, Utilisateurs), sections empilées avec 5 suggestions max. par catégorie, indication du nombre restant et recherche complète par Entrée, dès 2 caractères après 300 ms ; résultats paginés et surlignés, filtres, tris et requête dans l'URL. Une requête publique vide affiche les pistes récentes.
- [x] [S7] Ajouter l'onglet « Mes fichiers » pour rechercher ses pistes publiques et privées par `$text` MongoDB, sans les inclure dans l'index Atlas Search public.
- [x] [S2–S7] Signaler discrètement le mode « recherche simplifiée » lorsque l'API utilise le repli MongoDB.
- [x] [L1–L6] Implémenter `PlayerService` à signals : lecteur persistant, file réordonnable, shuffle sans répétition, répétitions, raccourcis et sauvegarde locale.
- [x] [PL1–PL5] Ajouter gestion et lecture des playlists, leur ordre et visibilité, et pistes indisponibles.
- [x] [V1–V3] Construire le graphe Web Audio partagé, les visualisations waveform/spectre/oscilloscope, pause en arrière-plan et respect de `prefers-reduced-motion`.
- [x] [E1–E6] Ajouter égaliseur 10 bandes, préréglages, preamp, balance, bypass, courbe de réponse et sauvegarde locale.
- [ ] [F6, F8, P7, V4, V5] Cadrer les éléments « à voir » avant implémentation ; cadrer aussi les statistiques d'écoute PL de §5.2.

## Tests et finitions

- [x] [U6–U10, §8] Ajouter les tests backend de validation, authentification, confidentialité, changement de mot de passe et suppression de compte.
- [x] [F3, F5, F7, F10, §8] Ajouter les tests backend d'upload, nettoyage, lecture Range, droits audio/téléchargement et pistes récentes.
- [ ] [P1–P6, §8] Ajouter les tests backend des invitations, partages, droits, révocations immédiates et suppressions d'amitié.
- [ ] [S2–S7, §8] Ajouter les tests backend d'Atlas Search, indexation via vue publique, suggestions, recherche personnelle et repli MongoDB simulé.
- [x] [PL1–PL5, §8] Ajouter les tests backend des playlists, doublons et pistes devenues indisponibles.
- [ ] [U6–U10, F4–F10, P1–P6, §8] Ajouter les tests Angular des services, validations, formulaires, confirmations et composants concernés. (U6–U10, F4, F5, F7, F9 et F10 couverts ; P1–P6 hors périmètre, F6/F8 à voir)
- [ ] [S1–S7, §8] Ajouter les tests Angular de suggestions avec debounce, résultats, URL, filtres, mode simplifié et séparation public/personnel.
- [x] [L1–L6, E1–E6, §8] Ajouter les tests du lecteur, de la file, des répétitions, de l'égaliseur et des préréglages.
- [x] [§8] Exécuter les suites backend et frontend, puis le build Angular ; corriger les échecs.
- [ ] [§1.4, §2.5, §3.4, §4.6, §8] Vérifier les critères d'acceptation V1. (§1.4 et §2.5 audités ; couverture partielle documentée ; §3.4 et §4.6 non vérifiés)
- [ ] [Livrables §8] Rédiger `REPORT.md` avec fonctionnalités livrées, choix techniques et résultats observés des tests.

## Autres

- [ ] [Maintenance] Découper `backend/src/app.js` en modules par domaine sans changer les routes, leur contrat ni leur comportement. Prévoir ce découpage avant d'ajouter les routes de recherche S2–S7.
- [ ] Amélioration de l'UI (et UX ?)
- [x] Peupler la base avec des centaines (milliers ?) de pistes (automatisé) pour tester la recherche et les performances (demande du TP4)
- [ ] Enlever toute référence au nom du projet initial (Guitard Practice Cloud) + remplacer par le nom du projet final (le trouver)
  - [ ] Mettre à jour le README.md
  - [ ] Enregistrer et héberger la vidéo de démo. Ne pas oublier d'ajouter le lien dans le README.md.
