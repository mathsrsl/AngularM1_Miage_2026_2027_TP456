# Journal des décisions

| Date | Tâche | Choix techniques | Problèmes / Solutions |
|---|---|---|---|
| 2026-10-16 | État initial et initialisation de la documentation IA | Socle confirmé : Angular 22 standalone, Express 5/Mongoose, JWT, MongoDB pour comptes et métadonnées, fichiers audio sur disque. Architecture existante conservée ; `ARCHITECTURE.md`, `TASKS.md` et ce journal deviennent les références de pilotage. | Le prototype couvre auth, profil simple, upload/liste/lecture/suppression des pistes. Les fonctionnalités V1 (profils publics, métadonnées enrichies, recherche, partages, playlists, lecteur avancé et visualiseur/égaliseur) restent à implémenter. Aucun code applicatif modifié. |
| 2026-10-16 | U6 — Changement de mot de passe | L’API vérifie le mot de passe actuel puis valide et hache le nouveau avant sauvegarde ; l’interface impose 8 caractères minimum et affiche le refus du mot de passe actuel sans déconnecter la session. | Le PID backend sur le port 3000 datait d’avant l’ajout de la route et renvoyait `404`. Après redémarrage avec accès à MongoDB, la route répond `401` sans jeton comme attendu ; le test de régression couvre également ce routage. |
