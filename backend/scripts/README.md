# Peupler MongoDB avec des pistes de test

Le script [`seed-tracks.js`](./seed-tracks.js) insère des métadonnées de pistes dans MongoDB. Toutes les pistes créées pointent vers le même fichier audio local : il n’y a donc qu’une seule copie du média.

## Prérequis

- Avoir installé les dépendances du backend (`npm install` depuis `backend/`).
- Avoir un fichier `backend/.env` contenant `MONGODB_URI`, et une base MongoDB accessible.
- Avoir créé le compte propriétaire. Récupérer son `_id` dans la collection `users` (par exemple avec MongoDB Compass).
- Choisir un fichier audio `.mp3`, `.wav`, `.ogg` ou `.m4a`, non vide et de 25 Mo maximum.

Le chemin de `--file` est interprété depuis le dossier courant. Lancez donc les commandes depuis `backend/`. Le script stocke le fichier sous `backend/data/uploads/<storedName>` ; si le fichier source est déjà à cet emplacement avec ce nom, aucune copie n’est faite.

## Exemple : créer 1 000 pistes

Remplacez le chemin du fichier et l’identifiant par vos valeurs.

### macOS / Linux / Git Bash

```bash
cd backend
node --env-file=.env scripts/seed-tracks.js \
  --file "./data/audio-test.mp3" \
  --stored-name "jeu-de-test.mp3" \
  --owner-id "675abc1234567890abcdef12"
```

### PowerShell

```powershell
Set-Location backend
node --env-file=.env scripts/seed-tracks.js `
  --file ".\data\audio-test.mp3" `
  --stored-name "jeu-de-test.mp3" `
  --owner-id "675abc1234567890abcdef12"
```

Sans option supplémentaire, le script génère `Track 1` à `Track 1000` et rend les pistes publiques. Il vérifie que le propriétaire existe, copie le média une seule fois dans `data/uploads/`, puis insère les documents Track qui partagent son `storedName`.

## Options

| Option | Obligatoire | Valeur par défaut | Description |
|---|---:|---|---|
| `--file <chemin>` | Oui | — | Fichier audio source. Chemin relatif à `backend/` ou chemin absolu. |
| `--stored-name <nom>` | Oui | — | Nom simple du fichier dans `data/uploads/`, avec extension audio prise en charge. |
| `--owner-id <ObjectId>` | Oui | — | `_id` MongoDB d’un compte existant. |
| `--count <nombre>` | Non | `1000` | Nombre de titres à générer ; de 1 à 10 000. |
| `--start <nombre>` | Non | `1` | Numéro du premier titre. |
| `--title-prefix <texte>` | Non | `Track` | Préfixe des titres, suivi d’un espace et du numéro. |
| `--visibility <valeur>` | Non | `public` | `public` ou `private`. |
| `--help` | Non | — | Affiche l’aide du script sans se connecter à MongoDB. |

### Exemple avec titres privés et préfixe personnalisé

```bash
node --env-file=.env scripts/seed-tracks.js \
  --file "./data/audio-test.mp3" \
  --stored-name "jeu-de-test.mp3" \
  --owner-id "675abc1234567890abcdef12" \
  --count 250 \
  --start 1001 \
  --title-prefix "Piste de démo" \
  --visibility private
```

Cet exemple produit les titres `Piste de démo 1001` à `Piste de démo 1250`.

## Relancer le script

Pour un même propriétaire, les titres déjà présents avec le `storedName` demandé sont ignorés : une relance complète les titres manquants sans recréer les existants. Si un titre de la plage existe déjà avec un autre `storedName`, le script s’arrête ; choisissez un autre préfixe ou une plage différente. Si le fichier cible existe déjà, son contenu doit être identique au fichier source.

Le script n’efface aucune piste. Pour supprimer ces données, supprimez les pistes de test depuis l’application ou la base, puis supprimez le fichier de `backend/data/uploads/` uniquement s’il n’est référencé par aucune autre piste.

Les métadonnées MongoDB peuvent être partagées entre les membres du binôme, mais ce fichier audio est stocké localement dans `backend/data/uploads/`. Chaque machine qui doit lire ces pistes doit donc disposer du média au même emplacement et sous le même `storedName`.
