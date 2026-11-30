import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import jwt from "jsonwebtoken";
import { createApp } from "../src/app.js";
import { Playlist, PLAYLIST_MAX_TRACKS } from "../src/models/Playlist.js";
import { Track } from "../src/models/Track.js";
import { User } from "../src/models/User.js";
import {
  buildPlaylistItems,
  isSameTrackList,
  parsePlaylistInput,
  playlistAccess,
  playlistOwner,
  readPosition,
} from "../src/playlists/playlists.routes.js";

// Ces tests ne se connectent pas à MongoDB : les routes testées répondent
// avant toute requête en base (token absent, identifiant ou corps invalide).
let server, base;

test.before(async () => {
  server = createApp().listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

test.after(() => server.close());

// Même secret que app.js lorsque JWT_SECRET n'est pas défini (tests locaux).
function testToken() {
  const secret = process.env.JWT_SECRET || "tp1-development-secret";
  return jwt.sign({ sub: new mongoose.Types.ObjectId().toString() }, secret, { expiresIn: "5m" });
}

function newTrack(ownerId) {
  return new Track({
    ownerId,
    title: "Blues",
    originalName: "blues.mp3",
    storedName: "x.mp3",
    mimeType: "audio/mpeg",
    size: 42,
  });
}

test("modèle Playlist : privée par défaut, doublons acceptés", async () => {
  const trackId = new mongoose.Types.ObjectId();
  const playlist = new Playlist({
    ownerId: new mongoose.Types.ObjectId(),
    name: "  Répétition  ",
    trackIds: [trackId, trackId],
  });

  await playlist.validate();
  assert.equal(playlist.name, "Répétition");
  assert.equal(playlist.visibility, "private");
  assert.equal(playlist.description, "");
  assert.equal(playlist.toSummary().trackCount, 2);
  assert.equal(typeof playlist.toSummary().ownerId, "string");
});

test("modèle Playlist : nom, description, visibilité et nombre de morceaux validés", async () => {
  const playlist = new Playlist({
    ownerId: new mongoose.Types.ObjectId(),
    name: "x".repeat(61),
    description: "x".repeat(501),
    visibility: "friends",
    trackIds: Array.from({ length: PLAYLIST_MAX_TRACKS + 1 }, () => new mongoose.Types.ObjectId()),
  });

  await assert.rejects(playlist.validate(), (error) => {
    assert.ok(error.errors.name);
    assert.ok(error.errors.description);
    assert.ok(error.errors.visibility);
    assert.ok(error.errors.trackIds);
    return true;
  });
  await assert.rejects(new Playlist({ ownerId: new mongoose.Types.ObjectId(), name: "" }).validate());
});

test("parsePlaylistInput : création, modification partielle et refus", () => {
  assert.deepEqual(parsePlaylistInput({ name: " Jazz ", description: " Soir ", visibility: "public" }), {
    name: "Jazz",
    description: "Soir",
    visibility: "public",
  });
  assert.deepEqual(parsePlaylistInput({ visibility: "private" }, { partial: true }), {
    visibility: "private",
  });

  const invalid = [
    [{}, {}],
    [{ name: "   " }, {}],
    [{ name: "x".repeat(61) }, {}],
    [{ name: "Ok", description: "x".repeat(501) }, {}],
    [{ name: "Ok", visibility: "friends" }, {}],
    [{}, { partial: true }],
  ];
  for (const [body, options] of invalid) {
    assert.throws(() => parsePlaylistInput(body, options));
  }
});

test("playlistAccess : propriétaire, lecteur d'une playlist publique, ou invisible", () => {
  const ownerId = new mongoose.Types.ObjectId();
  const otherId = String(new mongoose.Types.ObjectId());

  assert.equal(playlistAccess({ ownerId, visibility: "private" }, String(ownerId)), "owner");
  assert.equal(playlistAccess({ ownerId, visibility: "public" }, otherId), "reader");
  assert.equal(playlistAccess({ ownerId, visibility: "private" }, otherId), "none");
  assert.equal(playlistAccess(null, otherId), "none");
});

test("readPosition : entier entre 0 et le maximum, sinon null", () => {
  assert.equal(readPosition("0", 2), 0);
  assert.equal(readPosition(2, 2), 2);
  assert.equal(readPosition("3", 2), null);
  assert.equal(readPosition("-1", 2), null);
  assert.equal(readPosition("1.5", 2), null);
  assert.equal(readPosition("abc", 2), null);
  assert.equal(readPosition("0", -1), null);
});

test("isSameTrackList : même liste dans un autre ordre, doublons compris", () => {
  const a = new mongoose.Types.ObjectId();
  const b = new mongoose.Types.ObjectId();
  const current = [a, b, a];

  assert.equal(isSameTrackList(current, [String(b), String(a), String(a)]), true);
  assert.equal(isSameTrackList(current, [String(a), String(b), String(b)]), false);
  assert.equal(isSameTrackList(current, [String(a), String(b)]), false);
  assert.equal(isSameTrackList(current, "pas une liste"), false);
  assert.equal(isSameTrackList(current, [String(a), String(b), "pas-un-id"]), false);
});

test("buildPlaylistItems : morceau supprimé ou inaccessible indisponible, sans titre", () => {
  const ownerId = new mongoose.Types.ObjectId();
  const readable = newTrack(ownerId);
  const missingId = new mongoose.Types.ObjectId();

  const items = buildPlaylistItems(
    [readable._id, missingId, readable._id],
    new Map([[readable.id, readable]]),
  );

  assert.deepEqual(items.map((item) => item.available), [true, false, true]);
  assert.deepEqual(items.map((item) => item.position), [0, 1, 2]);
  assert.equal(items[0].track.title, "Blues");
  assert.equal(items[1].track, null);
  // L'identifiant reste connu pour pouvoir réordonner, même quand le morceau est indisponible.
  assert.deepEqual(items.map((item) => item.trackId), [readable.id, String(missingId), readable.id]);
});

test("playlistOwner : id, nom et avatar uniquement", () => {
  const user = new User({ name: "Alice", email: "alice@example.com", password: "12345678" });
  assert.deepEqual(playlistOwner(user), { id: user.id, name: "Alice", hasAvatar: false });
  assert.equal(playlistOwner(null), null);
});

test("les routes des playlists exigent un token", async () => {
  const id = new mongoose.Types.ObjectId();
  const requests = [
    ["GET", "/api/playlists"],
    ["POST", "/api/playlists"],
    ["GET", `/api/playlists/${id}`],
    ["PATCH", `/api/playlists/${id}`],
    ["DELETE", `/api/playlists/${id}`],
    ["POST", `/api/playlists/${id}/tracks`],
    ["DELETE", `/api/playlists/${id}/tracks/0`],
    ["PUT", `/api/playlists/${id}/order`],
    ["GET", `/api/users/${id}/playlists`],
  ];
  for (const [method, url] of requests) {
    const response = await fetch(base + url, { method });
    assert.equal(response.status, 401, `${method} ${url}`);
  }
});

test("une playlist avec un identifiant invalide renvoie 404", async () => {
  const headers = { Authorization: `Bearer ${testToken()}` };
  for (const url of ["/api/playlists/pas-un-id", "/api/users/pas-un-id/playlists"]) {
    const response = await fetch(base + url, { headers });
    assert.equal(response.status, 404, url);
  }
});

test("créer une playlist sans nom valide renvoie 400", async () => {
  const response = await fetch(`${base}/api/playlists`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${testToken()}` },
    body: JSON.stringify({ name: "  " }),
  });

  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { message: "Le nom doit contenir de 1 à 60 caractères" });
});

test("ajouter un morceau avec un identifiant de piste invalide renvoie 400", async () => {
  const response = await fetch(`${base}/api/playlists/${new mongoose.Types.ObjectId()}/tracks`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${testToken()}` },
    body: JSON.stringify({ trackId: "pas-un-id" }),
  });

  assert.equal(response.status, 400);
});
