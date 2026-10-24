# Instructions pour les assistants de programmation

## Règles communes obligatoires

- Respecter strictement `../.aiignore`.
- Avant toute modification structurelle, consulter `../ARCHITECTURE.md`, `../API_CONTRACT.md` et `../SPECIFICATIONS/V1_SPECIFICATIONS.md`.
- Suivre `../TASKS.md` et cocher `[x]` les tâches terminées.
- À la fin de chaque fonctionnalité implémentée (pas à chaque prompt), ajouter une entrée synthétique de 3–4 lignes dans `../DECISIONS.md` pour garder une trace lisible des décisions importantes prises entre l'utilisateur et l'agent IA.

Ce dossier contient une API Node.js/Express avec Mongoose et MongoDB. Lis
`best-practices.md`, `../API_CONTRACT.md` et `../ATLAS_SETUP.md` avant toute
modification.

- Préserver les routes, les méthodes HTTP et les formats définis dans `API_CONTRACT.md`.
- Si une route est ajoutée ou modifiée, mettre à jour `../API_CONTRACT.md` dans la même mission : méthode, URL, authentification, paramètres, corps, réponses et erreurs.
- Ne jamais modifier ou exposer les secrets contenus dans `.env`.
- Utiliser `async`/`await` avec une gestion explicite des erreurs.
- Ne jamais laisser un `catch` vide : journaliser l’erreur et transmettre une réponse HTTP appropriée.
- Utiliser les middlewares Express pour séparer validation, authentification et traitement métier.
- Utiliser Mongoose pour les schémas, la validation et les requêtes MongoDB.
- Ne jamais construire une requête MongoDB à partir d’une entrée utilisateur non validée.
- Pour Multer, limiter la taille, contrôler le type de fichier et sécuriser le nom de stockage.
- Ne jamais journaliser de mot de passe, secret JWT, token ou URI MongoDB.
- Conserver les logs utiles pour suivre les opérations et les erreurs.
- Après toute modification de route, rappeler que `npm start` lance Node sans rechargement automatique : redémarrer le backend et vérifier que la nouvelle route est enregistrée avant de conclure. Pour une route protégée, une requête sans jeton doit renvoyer `401` ; un `404` indique que le processus actif n'a probablement pas chargé la route.
- Après une modification : lancer les tests disponibles, vérifier les réponses HTTP et expliquer les résultats.
