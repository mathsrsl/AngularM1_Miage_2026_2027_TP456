import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import jwt from "jsonwebtoken";
import { createApp, escapeRegex, parseTrackUploadMetadata, readRecentLimit, recentTrackItem, trackDeleteDecision } from "../src/app.js";
import { User } from "../src/models/User.js";
import { Track } from "../src/models/Track.js";

let server, base;

test.before(async () => {
  server = createApp().listen(0);
  await new Promise((r) => server.once("listening", r));
  base = `http://127.0.0.1:${server.address().port}`;
});

test.after(() => server.close());

test("health sans dépendre de MongoDB", async () => {
  const r = await fetch(base + "/api/health");
  assert.equal(r.status, 200);
  assert.equal((await r.json()).status, "ok");
});

test("la route de changement de mot de passe est enregistrée et protégée", async () => {
  const response = await fetch(`${base}/api/users/me/password`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      currentPassword: "ancien-inconnu",
      newPassword: "nouveau-mot-de-passe",
    }),
  });

  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { message: "Authentification requise" });
});

test("schémas Mongoose et relation", () => {
  const u = new User({
    name: "Test",
    email: "TEST@example.com",
    password: "12345678",
  });

  assert.equal(u.email, "test@example.com");
  const t = new Track({
    ownerId: new mongoose.Types.ObjectId(),
    title: "Blues",
    originalName: "b.mp3",
    storedName: "x.mp3",
    mimeType: "audio/mpeg",
    size: 42,
  });

  assert.equal(t.title, "Blues");
  assert.equal(t.description, "");
  assert.deepEqual(t.tags, []);
  assert.equal(t.visibility, "private");
  assert.equal(t.hasCover, false);
  assert.equal(Track.schema.path("ownerId").options.ref, "User");
});

test("métadonnées d'upload : valeurs par défaut et champs enrichis", () => {
  assert.deepEqual(parseTrackUploadMetadata({}, "C:\\audio\\blues.mp3"), {
    title: "blues.mp3",
    description: "",
    tags: [],
    visibility: "private",
    duration: undefined,
  });

  assert.deepEqual(
    parseTrackUploadMetadata({
      title: "  Blues  ",
      description: "  Prise du soir  ",
      tags: '["Rock", "Guitare"]',
      visibility: "public",
      duration: "128.5",
    }, "blues.mp3"),
    {
      title: "Blues",
      description: "Prise du soir",
      tags: ["Rock", "Guitare"],
      visibility: "public",
      duration: 128.5,
    },
  );
});

test("métadonnées d'upload : rejette les champs hors limites ou invalides", () => {
  const invalidBodies = [
    { title: "x".repeat(121) },
    { description: "x".repeat(1001) },
    { tags: "pas-json" },
    { tags: JSON.stringify(Array.from({ length: 11 }, (_, index) => `tag${index}`)) },
    { tags: JSON.stringify(["x".repeat(31)]) },
    { visibility: "friends" },
    { duration: "-1" },
  ];

  for (const body of invalidBodies) {
    assert.throws(() => parseTrackUploadMetadata(body, "blues.mp3"));
  }
});

test("le modèle Track valide les contraintes des métadonnées enrichies", async () => {
  const track = new Track({
    ownerId: new mongoose.Types.ObjectId(),
    title: "x".repeat(121),
    description: "x".repeat(1001),
    tags: Array.from({ length: 11 }, (_, index) => `tag${index}`),
    visibility: "friends",
    duration: -1,
    originalName: "blues.mp3",
    storedName: "track.mp3",
    mimeType: "audio/mpeg",
    size: 10,
  });

  await assert.rejects(track.validate(), (error) => {
    assert.ok(error.errors.title);
    assert.ok(error.errors.description);
    assert.ok(error.errors.tags);
    assert.ok(error.errors.visibility);
    assert.ok(error.errors.duration);
    return true;
  });
});

test("le mot de passe est haché lors d'une modification et le nouveau est vérifiable", async () => {
  const user = new User({
    name: "Test",
    email: "test@example.com",
    password: "ancien-mot-de-passe",
  });
  await user.validate();
  user.password = "nouveau-mot-de-passe";
  await user.validate();

  assert.notEqual(user.passwordHash, "nouveau-mot-de-passe");
  assert.equal(await user.verifyPassword("nouveau-mot-de-passe"), true);
  assert.equal(await user.verifyPassword("ancien-mot-de-passe"), false);
});
test("un utilisateur a une bio vide et pas d'avatar par défaut", () => {
  const u = new User({ name: "Test", email: "a@example.com", password: "12345678" });

  assert.equal(u.bio, "");
  assert.equal(u.hasAvatar, false);
  assert.equal(u.toPublic().hasAvatar, false);
});

test("la biographie est limitée à 280 caractères", async () => {
  const u = new User({
    name: "Test",
    email: "b@example.com",
    password: "12345678",
    bio: "x".repeat(281),
  });

  await assert.rejects(u.validate(), (error) => error.errors.bio !== undefined);
});


// Même secret que app.js lorsque JWT_SECRET n'est pas défini (tests locaux).
function testToken() {
  const secret = process.env.JWT_SECRET || "tp1-development-secret";
  return jwt.sign({ sub: new mongoose.Types.ObjectId().toString() }, secret, { expiresIn: "5m" });
}

test("le profil public et la recherche n'exposent que l'id, le nom et l'avatar", () => {
  const u = new User({ name: "Alice", email: "alice@example.com", password: "12345678", bio: "Hello" });

  assert.deepEqual(Object.keys(u.toPublicProfile()).sort(), ["hasAvatar", "id", "name"]);
  assert.equal(u.toPublicProfile().email, undefined);
});

test("escapeRegex neutralise les caractères spéciaux de la recherche", () => {
  assert.equal(escapeRegex("a.*b"), "a\\.\\*b");
  assert.equal(new RegExp(escapeRegex(".*")).test("Alice"), false);
  assert.equal(new RegExp(escapeRegex("ali"), "i").test("Alice"), true);
});

test("la recherche et le profil public exigent un token", async () => {
  const search = await fetch(`${base}/api/users?q=ali`);
  const profile = await fetch(`${base}/api/users/${new mongoose.Types.ObjectId()}`);

  assert.equal(search.status, 401);
  assert.equal(profile.status, 401);
});

test("une recherche vide renvoie une page vide sans interroger MongoDB", async () => {
  const response = await fetch(`${base}/api/users?q=%20`, {
    headers: { Authorization: `Bearer ${testToken()}` },
  });

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { items: [], page: 1, limit: 10, total: 0, pages: 1 });
});

test("un identifiant de profil invalide renvoie 404", async () => {
  const response = await fetch(`${base}/api/users/pas-un-id`, {
    headers: { Authorization: `Bearer ${testToken()}` },
  });

  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), { message: "Utilisateur inconnu" });
});

test("pistes récentes : la limite vaut 10 par défaut et reste entre 1 et 20", () => {
  assert.equal(readRecentLimit(undefined), 10);
  assert.equal(readRecentLimit("abc"), 10);
  assert.equal(readRecentLimit("0"), 10);
  assert.equal(readRecentLimit("-3"), 10);
  assert.equal(readRecentLimit("2.5"), 10);
  assert.equal(readRecentLimit("5"), 5);
  assert.equal(readRecentLimit("50"), 20);
});

test("pistes récentes : ownerId reste une chaîne et l'auteur n'a ni e-mail ni searchAuthorName", () => {
  const owner = new User({ name: "Alice", email: "alice@example.com", password: "12345678" });
  const track = new Track({
    ownerId: owner._id,
    title: "Blues",
    visibility: "public",
    searchAuthorName: "Alice",
    originalName: "blues.mp3",
    storedName: "x.mp3",
    mimeType: "audio/mpeg",
    size: 42,
  });

  const item = recentTrackItem(track, owner);

  assert.equal(typeof item.track.ownerId, "string");
  assert.equal(item.track.ownerId, owner.id);
  assert.equal(item.track.searchAuthorName, undefined);
  assert.deepEqual(item.owner, { id: owner.id, name: "Alice", hasAvatar: false });
});

test("les pistes récentes exigent un token", async () => {
  const response = await fetch(`${base}/api/tracks/recent`);
  assert.equal(response.status, 401);
});

test("la suppression d'une piste exige un token", async () => {
  const response = await fetch(`${base}/api/tracks/${new mongoose.Types.ObjectId()}`, {
    method: "DELETE",
  });
  assert.equal(response.status, 401);
});

test("décision de suppression : propriétaire, 403 si visible, 404 si invisible ou absente", () => {
  const ownerId = new mongoose.Types.ObjectId();
  const otherId = new mongoose.Types.ObjectId();
  const track = { ownerId };

  assert.equal(trackDeleteDecision(track, String(ownerId), true), "owner");
  assert.equal(trackDeleteDecision(track, String(otherId), true), "forbidden");
  assert.equal(trackDeleteDecision(track, String(otherId), false), "not-found");
  assert.equal(trackDeleteDecision(null, String(otherId), false), "not-found");
});

test("la suppression avec un identifiant invalide renvoie 404", async () => {
  const response = await fetch(`${base}/api/tracks/pas-un-id`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${testToken()}` },
  });

  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), { message: "Piste inconnue" });
});

test("la suppression du compte exige un token", async () => {
  const response = await fetch(`${base}/api/users/me`, {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password: "12345678" }),
  });
  assert.equal(response.status, 401);
});

test("la suppression du compte exige le mot de passe (400 sans interroger MongoDB)", async () => {
  for (const body of [{}, { password: "" }, { password: 42 }]) {
    const response = await fetch(`${base}/api/users/me`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${testToken()}` },
      body: JSON.stringify(body),
    });
    assert.equal(response.status, 400);
  }
});

test("l'inscription refuse les champs invalides avant toute requête MongoDB", async () => {
  for (const body of [
    {},
    { name: "Alice", email: "", password: "mot-de-passe" },
    { name: "Alice", email: "alice@example.com", password: "court" },
  ]) {
    const response = await fetch(`${base}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    assert.equal(response.status, 400);
  }
});

test("le changement de mot de passe refuse les corps invalides sans consulter MongoDB", async () => {
  for (const body of [
    {},
    { currentPassword: "", newPassword: "nouveau-test" },
    { currentPassword: "ancien", newPassword: "court" },
    { currentPassword: 12, newPassword: "nouveau-test" },
  ]) {
    const response = await fetch(`${base}/api/users/me/password`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${testToken()}` },
      body: JSON.stringify(body),
    });
    assert.equal(response.status, 400);
  }
});

test("l'upload, la lecture audio et le téléchargement exigent un token", async () => {
  const id = new mongoose.Types.ObjectId();
  const requests = [
    ["POST", "/api/tracks"],
    ["GET", `/api/tracks/${id}/audio`],
    ["GET", `/api/tracks/${id}/download`],
  ];
  for (const [method, url] of requests) {
    const response = await fetch(base + url, { method });
    assert.equal(response.status, 401, `${method} ${url}`);
  }
});
