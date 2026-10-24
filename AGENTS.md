# Consignes pour les agents IA

- Lire et respecter strictement `.aiignore`.
- Avant toute modification structurelle, consulter `ARCHITECTURE.md`, `API_CONTRACT.md` et `SPECIFICATIONS/V1_SPECIFICATIONS.md`.
- Suivre `TASKS.md` et cocher `[x]` les tâches terminées.
- À la fin de chaque fonctionnalité implémentée (pas à chaque prompt), ajouter une entrée synthétique de 3–4 lignes dans `DECISIONS.md`, afin de garder une trace lisible des décisions importantes prises avec l'utilisateur et l'agent.
- Compléter `RAPPORT_IA_MODELE.md` à chaque prompt de travail : ajouter une ligne au tableau pour résumer la demande, le travail/fichiers concernés, les vérifications et le résultat ou la suite, et indiquer la ou les personnes du binôme associées. Rester assez précis pour retrouver les choix et résultats utiles plus tard, sans recopier le prompt ni détailler chaque micro-étape. Ne pas deviner une identité manquante : la laisser à compléter.
- Lorsqu'un défaut est signalé dans un changement livré par un agent, mettre à jour l'entrée correspondante de `RAPPORT_IA_MODELE.md` pour nommer le problème, sa cause vérifiée (ou ce qui reste incertain), la correction et les vérifications réellement effectuées. Ne pas masquer le défaut en remplaçant l'historique et ne pas déclarer de vérification qui n'a pas eu lieu.
- Respecter les consignes locales : [backend/AGENTS.md](backend/AGENTS.md) et [frontend-starter/AGENTS.md](frontend-starter/AGENTS.md).
