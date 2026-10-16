# Instructions pour Gemini CLI

## Règles communes obligatoires

- Respecte strictement `../.aiignore`.
- Avant toute modification structurelle, consulte `../ARCHITECTURE.md`, `../API_CONTRACT.md` et `../SPECIFICATIONS/V1_SPECIFICATIONS.md`.
- Suis `../TASKS.md` et coche `[x]` les tâches terminées.
- À la fin de chaque fonctionnalité implémentée (pas à chaque prompt), ajoute une entrée synthétique de 3–4 lignes dans `../DECISIONS.md`, afin de garder une trace lisible des décisions importantes prises entre l'utilisateur et l'agent IA.

Lis `AGENTS.md`, `best-practices.md` et les sections pertinentes de
`../API_CONTRACT.md` avant toute modification.

Respecte l’architecture Express/Mongoose existante, les validations et les
codes HTTP. Si tu ajoutes ou modifies une route, mets aussi à jour
`../API_CONTRACT.md` dans la même mission en documentant méthode, URL,
authentification, paramètres, corps, réponses et erreurs. Utilise `async`/`await`,
des erreurs explicites et des logs sans secret. Pour les fichiers reçus avec
Multer, vérifie la taille, le type et le nom de stockage avant toute écriture.

Analyse d’abord le code et propose les fichiers à changer. Après modification,
lance les tests disponibles et résume les requêtes, erreurs et vérifications.
