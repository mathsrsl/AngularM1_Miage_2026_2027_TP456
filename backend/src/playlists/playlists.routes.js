import express from "express";
import mongoose from "mongoose";
import { Playlist, PLAYLIST_MAX_TRACKS } from "../models/Playlist.js";
import { Track } from "../models/Track.js";
import { User } from "../models/User.js";

const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 20;

/**
 * Valide les champs d'une playlist (PL1, PL5).
 * En création, le nom est obligatoire ; en modification (partial), seuls les champs envoyés sont validés.
 * Lève une Error dont le message est renvoyé au client avec un 400.
 */
export function parsePlaylistInput(body, { partial = false } = {}) {
  const fields = body ?? {};
  const result = {};

  if (!partial || fields.name !== undefined) {
    if (typeof fields.name !== "string" || !fields.name.trim() || fields.name.trim().length > 60) {
      throw new Error("Le nom doit contenir de 1 à 60 caractères");
    }
    result.name = fields.name.trim();
  }

  if (fields.description !== undefined) {
    if (typeof fields.description !== "string" || fields.description.trim().length > 500) {
      throw new Error("La description ne peut pas dépasser 500 caractères");
    }
    result.description = fields.description.trim();
  }

  if (fields.visibility !== undefined) {
    if (!["private", "public"].includes(fields.visibility)) {
      throw new Error("La visibilité doit être private ou public");
    }
    result.visibility = fields.visibility;
  }

  if (partial && Object.keys(result).length === 0) {
    throw new Error("Aucune modification demandée");
  }
  return result;
}

/**
 * Droits sur une playlist : "owner" (tout est permis), "reader" (playlist publique
 * d'un autre : lecture seule, 403 pour une modification) ou "none" (404).
 */
export function playlistAccess(playlist, userId) {
  if (!playlist) return "none";
  if (String(playlist.ownerId) === String(userId)) return "owner";
  if (playlist.visibility === "public") return "reader";
  return "none";
}

/** Position entière comprise entre 0 et max, ou null si la valeur est invalide. */
export function readPosition(value, max) {
  if (!/^\d+$/.test(String(value))) return null;
  const position = Number(value);
  return position <= max ? position : null;
}

/** Vrai si `proposed` contient exactement les mêmes morceaux que `current`, doublons compris (PL3). */
export function isSameTrackList(current, proposed) {
  if (!Array.isArray(proposed) || proposed.length !== current.length) return false;
  if (!proposed.every((id) => typeof id === "string" && mongoose.isValidObjectId(id))) return false;
  const sortedCurrent = current.map(String).sort();
  const sortedProposed = [...proposed].sort();
  return sortedCurrent.every((id, index) => id === sortedProposed[index]);
}

/**
 * Morceaux d'une playlist dans l'ordre (PL4). `readableTracks` ne contient que les
 * pistes que la personne qui regarde peut lire : les autres (supprimées, partage
 * arrêté, privées) sont « indisponibles » et leur titre n'est pas révélé.
 * `trackId` est toujours renvoyé : il sert à envoyer le nouvel ordre (PUT /order)
 * et ne donne aucun accès au morceau.
 */
export function buildPlaylistItems(trackIds, readableTracks) {
  return trackIds.map((trackId, position) => {
    const track = readableTracks.get(String(trackId));
    return {
      position,
      available: Boolean(track),
      trackId: String(trackId),
      track: track ? track.toPublic() : null,
    };
  });
}

/** Auteur d'une playlist : id, nom et avatar uniquement, jamais l'e-mail. */
export function playlistOwner(user) {
  if (!user) return null;
  return { id: String(user._id), name: user.name, hasAvatar: user.hasAvatar ?? false };
}

/**
 * Routes des playlists (§5.2). `canReadTrack` est la règle d'accès de app.js
 * (propriétaire, piste publique ou partage actif), reçue en paramètre sans être modifiée.
 */
export function createPlaylistRouter({ auth, canReadTrack }) {
  const router = express.Router();

  /** Charge la playlist et calcule les droits ; un id invalide ne déclenche aucune requête. */
  async function loadPlaylist(id, userId) {
    if (!mongoose.isValidObjectId(id)) return { playlist: null, access: "none" };
    const playlist = await Playlist.findById(id);
    return { playlist, access: playlistAccess(playlist, userId) };
  }

  /** Détail complet : résumé, auteur public et morceaux avec leur disponibilité. */
  async function toDetail(playlist, viewerId) {
    const uniqueIds = [...new Set(playlist.trackIds.map(String))];
    const [tracks, owner] = await Promise.all([
      Track.find({ _id: { $in: uniqueIds } }),
      User.findById(playlist.ownerId).select("name hasAvatar"),
    ]);
    const readable = await Promise.all(tracks.map((track) => canReadTrack(track, viewerId)));
    const readableTracks = new Map(
      tracks.filter((_, index) => readable[index]).map((track) => [track.id, track]),
    );
    return {
      ...playlist.toSummary(),
      owner: playlistOwner(owner),
      tracks: buildPlaylistItems(playlist.trackIds, readableTracks),
    };
  }

  /** Réponse commune quand l'utilisateur n'est pas propriétaire (403) ou ne voit pas la playlist (404). */
  function refuse(res, access, id) {
    if (access === "reader") {
      console.warn(`[playlists] Modification refusée (pas propriétaire) : ${id}`);
      return res.status(403).json({ message: "Seul le propriétaire peut modifier cette playlist" });
    }
    console.warn(`[playlists] Playlist absente ou invisible : ${id}`);
    return res.status(404).json({ message: "Playlist inconnue" });
  }

  /** Mes playlists, paginées. */
  router.get("/playlists", auth, async (req, res, next) => {
    try {
      const page = Math.max(1, Number(req.query.page) || 1);
      const limit = Math.min(MAX_LIMIT, Math.max(1, Number(req.query.limit) || DEFAULT_LIMIT));
      const filter = { ownerId: req.auth.sub };

      const [playlists, total] = await Promise.all([
        Playlist.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
        Playlist.countDocuments(filter),
      ]);

      console.log(`[playlists] ${playlists.length} playlist(s) envoyée(s) sur ${total}`);
      res.json({
        items: playlists.map((playlist) => playlist.toSummary()),
        page,
        limit,
        total,
        pages: Math.max(1, Math.ceil(total / limit)),
      });
    } catch (error) {
      console.error("[playlists] Erreur de lecture des playlists", error);
      next(error);
    }
  });

  /** PL1 : création, privée par défaut (PL5). */
  router.post("/playlists", auth, async (req, res, next) => {
    let fields;
    try {
      fields = parsePlaylistInput(req.body);
    } catch (error) {
      console.warn(`[playlists] Création refusée : ${error.message}`);
      return res.status(400).json({ message: error.message });
    }

    try {
      const playlist = await Playlist.create({ ownerId: req.auth.sub, ...fields });
      console.log(`[playlists] Playlist créée : ${playlist.id}`);
      res.status(201).json(await toDetail(playlist, req.auth.sub));
    } catch (error) {
      console.error("[playlists] Erreur de création", error);
      next(error);
    }
  });

  /** Détail : propriétaire, ou tout le monde si la playlist est publique. */
  router.get("/playlists/:id", auth, async (req, res, next) => {
    try {
      const { playlist, access } = await loadPlaylist(req.params.id, req.auth.sub);
      if (access === "none") return refuse(res, access, req.params.id);
      console.log(`[playlists] Détail envoyé : ${playlist.id}`);
      res.json(await toDetail(playlist, req.auth.sub));
    } catch (error) {
      console.error("[playlists] Erreur de lecture du détail", error);
      next(error);
    }
  });

  /** PL1, PL5 : renommer, changer la description ou la visibilité. */
  router.patch("/playlists/:id", auth, async (req, res, next) => {
    let fields;
    try {
      fields = parsePlaylistInput(req.body, { partial: true });
    } catch (error) {
      return res.status(400).json({ message: error.message });
    }

    try {
      const { playlist, access } = await loadPlaylist(req.params.id, req.auth.sub);
      if (access !== "owner") return refuse(res, access, req.params.id);

      Object.assign(playlist, fields);
      await playlist.save();
      console.log(`[playlists] Playlist modifiée : ${playlist.id}`);
      res.json(await toDetail(playlist, req.auth.sub));
    } catch (error) {
      console.error("[playlists] Erreur de modification", error);
      next(error);
    }
  });

  /** PL1 : suppression (les pistes elles-mêmes ne sont pas supprimées). */
  router.delete("/playlists/:id", auth, async (req, res, next) => {
    try {
      const { playlist, access } = await loadPlaylist(req.params.id, req.auth.sub);
      if (access !== "owner") return refuse(res, access, req.params.id);

      await playlist.deleteOne();
      console.log(`[playlists] Playlist supprimée : ${req.params.id}`);
      res.status(204).end();
    } catch (error) {
      console.error("[playlists] Erreur de suppression", error);
      next(error);
    }
  });

  /** PL2 : ajoute un morceau accessible (ses fichiers, publics ou partagés avec soi). */
  router.post("/playlists/:id/tracks", auth, async (req, res, next) => {
    const trackId = req.body?.trackId;
    if (typeof trackId !== "string" || !mongoose.isValidObjectId(trackId)) {
      return res.status(400).json({ message: "Identifiant de piste invalide" });
    }

    try {
      const { playlist, access } = await loadPlaylist(req.params.id, req.auth.sub);
      if (access !== "owner") return refuse(res, access, req.params.id);

      if (playlist.trackIds.length >= PLAYLIST_MAX_TRACKS) {
        return res.status(400).json({
          message: `Une playlist ne peut pas contenir plus de ${PLAYLIST_MAX_TRACKS} morceaux`,
        });
      }

      // Sans position, le morceau est ajouté à la fin.
      const position = req.body.position === undefined
        ? playlist.trackIds.length
        : readPosition(req.body.position, playlist.trackIds.length);
      if (position === null) {
        return res.status(400).json({ message: "Position invalide" });
      }

      const track = await Track.findById(trackId);
      if (!track || !(await canReadTrack(track, req.auth.sub))) {
        console.warn(`[playlists] Piste absente ou inaccessible : ${trackId}`);
        return res.status(404).json({ message: "Piste inconnue" });
      }

      playlist.trackIds.splice(position, 0, track._id);
      await playlist.save();
      console.log(`[playlists] Piste ${track.id} ajoutée à ${playlist.id} en position ${position}`);
      res.json(await toDetail(playlist, req.auth.sub));
    } catch (error) {
      console.error("[playlists] Erreur d'ajout d'un morceau", error);
      next(error);
    }
  });

  /** PL2 : retire le morceau à cette position (comptée à partir de 0). */
  router.delete("/playlists/:id/tracks/:position", auth, async (req, res, next) => {
    try {
      const { playlist, access } = await loadPlaylist(req.params.id, req.auth.sub);
      if (access !== "owner") return refuse(res, access, req.params.id);

      const position = readPosition(req.params.position, playlist.trackIds.length - 1);
      if (position === null) {
        return res.status(400).json({ message: "Position invalide" });
      }

      playlist.trackIds.splice(position, 1);
      await playlist.save();
      console.log(`[playlists] Morceau retiré de ${playlist.id} en position ${position}`);
      res.json(await toDetail(playlist, req.auth.sub));
    } catch (error) {
      console.error("[playlists] Erreur de retrait d'un morceau", error);
      next(error);
    }
  });

  /** PL3 : nouvel ordre, qui doit contenir exactement les mêmes morceaux. */
  router.put("/playlists/:id/order", auth, async (req, res, next) => {
    try {
      const { playlist, access } = await loadPlaylist(req.params.id, req.auth.sub);
      if (access !== "owner") return refuse(res, access, req.params.id);

      const trackIds = req.body?.trackIds;
      if (!isSameTrackList(playlist.trackIds, trackIds)) {
        return res.status(400).json({
          message: "Le nouvel ordre doit contenir exactement les mêmes morceaux",
        });
      }

      playlist.trackIds = trackIds;
      await playlist.save();
      console.log(`[playlists] Ordre mis à jour : ${playlist.id}`);
      res.json(await toDetail(playlist, req.auth.sub));
    } catch (error) {
      console.error("[playlists] Erreur de réordonnancement", error);
      next(error);
    }
  });

  /** PL5 : playlists publiques d'un utilisateur, affichées sur son profil. */
  router.get("/users/:id/playlists", auth, async (req, res, next) => {
    try {
      if (!mongoose.isValidObjectId(req.params.id) || !(await User.exists({ _id: req.params.id }))) {
        return res.status(404).json({ message: "Utilisateur inconnu" });
      }

      const playlists = await Playlist.find({ ownerId: req.params.id, visibility: "public" })
        .sort({ createdAt: -1 });
      console.log(`[playlists] ${playlists.length} playlist(s) publique(s) de ${req.params.id}`);
      res.json({ items: playlists.map((playlist) => playlist.toSummary()) });
    } catch (error) {
      console.error("[playlists] Erreur de lecture des playlists publiques", error);
      next(error);
    }
  });

  return router;
}
