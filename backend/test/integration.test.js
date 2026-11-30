import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import mongoose from "mongoose";
import jwt from "jsonwebtoken";
import { createApp } from "../src/app.js";
import { Friendship } from "../src/models/Friendship.js";
import { Playlist } from "../src/models/Playlist.js";
import { Share } from "../src/models/Share.js";
import { Track } from "../src/models/Track.js";
import { User } from "../src/models/User.js";
const backendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const envPath = path.join(backendRoot, ".env");
function readTestUri() {
  try {
    const line = readFileSync(envPath, "utf8").split(/\r?\n/)
      .find((item) => /^\s*MONGODB_URI_TEST\s*=/.test(item));
    return line?.slice(line.indexOf("=") + 1).trim().replace(/^(['"])(.*)\1$/, "$2") || undefined;
  } catch {
    return undefined;
  }
}
const testMongoUri = process.env.MONGODB_URI_TEST || readTestUri();
let parsedDatabaseName = "";
try { parsedDatabaseName = decodeURIComponent(new URL(testMongoUri).pathname.replace(/^\//, "").split("/")[0] || ""); } catch { /* Invalid URI: skip below. */ }
const skip = !testMongoUri
  ? "MONGODB_URI_TEST absente : tests d’intégration ignorés"
  : !parsedDatabaseName.endsWith("_test")
    ? "MONGODB_URI_TEST doit désigner une base dont le nom finit par _test : tests d’intégration ignorés"
    : undefined;

async function filesIn(directory) {
  try {
    const entries = await fs.readdir(directory, { withFileTypes: true });
    return (await Promise.all(entries.map(async (entry) => {
      const fullPath = path.join(directory, entry.name);
      return entry.isDirectory() ? filesIn(fullPath) : [fullPath];
    }))).flat();
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
}
async function snapshotTestFiles() {
  const [uploads, avatars] = await Promise.all([
    filesIn(path.join(backendRoot, "data", "uploads")), filesIn(path.join(backendRoot, "data", "avatars")),
  ]);
  return new Set([...uploads, ...avatars]);
}
async function removeFilesCreatedSince(snapshot) {
  const current = await snapshotTestFiles();
  await Promise.all([...current].filter((file) => !snapshot.has(file)).map((file) => fs.unlink(file)));
}
function testFilePath(...parts) { return path.join(backendRoot, "data", ...parts); }
let server;
let base;
let filesBeforeTest;

async function clearDatabase() {
  await Promise.all([User, Track, Playlist, Share, Friendship].map((model) => model.deleteMany({})));
}

test.before(async () => {
  if (skip) return;
  await mongoose.connect(testMongoUri, { serverSelectionTimeoutMS: 3000 });
  await clearDatabase();
  server = createApp().listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

test.beforeEach(async () => {
  if (skip) return;
  await clearDatabase();
  filesBeforeTest = await snapshotTestFiles();
});

test.afterEach(async () => {
  if (!skip && filesBeforeTest) await removeFilesCreatedSince(filesBeforeTest);
});

test.after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  if (mongoose.connection.readyState) {
    await clearDatabase();
    await mongoose.disconnect();
  }
});

function token(userId) {
  return jwt.sign({ sub: String(userId) }, process.env.JWT_SECRET || "tp1-development-secret", { expiresIn: "5m" });
}

function headers(userId) {
  return { Authorization: `Bearer ${token(userId)}` };
}

async function makeUser(name, email, password = "mot-de-passe-test") {
  return User.create({ name, email, password });
}

async function makeTrack(owner, { visibility = "private", title = "Piste test", bytes = Buffer.from("audio-test") } = {}) {
  const storedName = `${new mongoose.Types.ObjectId()}.mp3`;
  await fs.writeFile(testFilePath("uploads", storedName), bytes);
  return Track.create({
    ownerId: owner.id,
    title,
    visibility,
    originalName: "original.mp3",
    storedName,
    mimeType: "audio/mpeg",
    size: bytes.length,
  });
}

async function postMultipart(userId, fields = {}, files = []) {
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) form.append(name, value);
  for (const file of files) form.append(file.field, new Blob([file.bytes], { type: file.type }), file.name);
  return fetch(`${base}/api/tracks`, { method: "POST", headers: headers(userId), body: form });
}

test("U6 : change le mot de passe après vérification de l’ancien", { skip }, async () => {
  const user = await makeUser("Alice", "alice@example.com");
  const response = await fetch(`${base}/api/users/me/password`, {
    method: "PUT",
    headers: { ...headers(user.id), "Content-Type": "application/json" },
    body: JSON.stringify({ currentPassword: "mot-de-passe-test", newPassword: "nouveau-test-123" }),
  });
  assert.equal(response.status, 204);

  const oldLogin = await fetch(`${base}/api/auth/login`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: user.email, password: "mot-de-passe-test" }),
  });
  const newLogin = await fetch(`${base}/api/auth/login`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: user.email, password: "nouveau-test-123" }),
  });
  assert.equal(oldLogin.status, 401);
  assert.equal(newLogin.status, 200);
});

test("U1/U8/U9 : validation d’inscription et profils publics sans e-mail", { skip }, async () => {
  const invalid = await fetch(`${base}/api/auth/register`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "A", email: "bad@example.com", password: "court" }),
  });
  assert.equal(invalid.status, 400);

  const user = await makeUser("Alice Martin", "alice@example.com");
  const viewer = await makeUser("Bob Martin", "bob@example.com");
  const duplicate = await fetch(`${base}/api/auth/register`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "Another Alice", email: " ALICE@example.com ", password: "mot-de-passe-test" }),
  });
  assert.equal(duplicate.status, 409);
  const profile = await fetch(`${base}/api/users/${user.id}`, { headers: headers(viewer.id) });
  assert.equal(profile.status, 200);
  const profileJson = await profile.json();
  assert.deepEqual(Object.keys(profileJson).sort(), ["hasAvatar", "id", "name", "tracks"].sort());

  const search = await fetch(`${base}/api/users?q=Alice`, { headers: headers(viewer.id) });
  const searchJson = await search.json();
  assert.equal(search.status, 200);
  assert.equal(searchJson.items.length, 1);
  assert.deepEqual(Object.keys(searchJson.items[0]).sort(), ["hasAvatar", "id", "name"]);
  assert.equal(JSON.stringify(searchJson).includes("alice@example.com"), false);
  assert.equal(JSON.stringify(profileJson).includes("alice@example.com"), false);
});

test("U10 : supprime le compte et ses pistes, fichiers, avatar, playlists, partages et amitiés", { skip }, async () => {
  const owner = await makeUser("Alice", "alice@example.com");
  const recipient = await makeUser("Bob", "bob@example.com");
  const track = await makeTrack(owner);
  const coverName = `${new mongoose.Types.ObjectId()}.png`;
  const avatarName = `${new mongoose.Types.ObjectId()}.png`;
  await fs.writeFile(testFilePath("uploads", "covers", coverName), Buffer.from("cover"));
  await fs.writeFile(testFilePath("avatars", avatarName), Buffer.from("avatar"));
  await Track.updateOne({ _id: track.id }, { hasCover: true, coverStoredName: coverName });
  await User.updateOne({ _id: owner.id }, { hasAvatar: true, avatarStoredName: avatarName });
  await Playlist.create({ ownerId: owner.id, name: "À écouter", trackIds: [track.id] });
  await Share.create({ trackId: track.id, ownerId: owner.id, recipientId: recipient.id });
  await Friendship.create({
    requesterId: owner.id, recipientId: recipient.id, status: "accepted",
    pairKey: [owner.id, recipient.id].sort().join(":"),
  });

  const response = await fetch(`${base}/api/users/me`, {
    method: "DELETE", headers: { ...headers(owner.id), "Content-Type": "application/json" },
    body: JSON.stringify({ password: "mot-de-passe-test" }),
  });
  assert.equal(response.status, 204);
  assert.equal(await User.countDocuments({ _id: owner.id }), 0);
  assert.equal(await Track.countDocuments({ ownerId: owner.id }), 0);
  assert.equal(await Playlist.countDocuments({ ownerId: owner.id }), 0);
  assert.equal(await Share.countDocuments({ $or: [{ ownerId: owner.id }, { recipientId: owner.id }] }), 0);
  assert.equal(await Friendship.countDocuments({ $or: [{ requesterId: owner.id }, { recipientId: owner.id }] }), 0);
  for (const relativePath of [["uploads", track.storedName], ["uploads", "covers", coverName], ["avatars", avatarName]]) {
    await assert.rejects(fs.access(testFilePath(...relativePath)));
  }
});

test("F5 : valide le formulaire multipart et nettoie les fichiers refusés", { skip }, async () => {
  const user = await makeUser("Alice", "alice@example.com");
  const uploaded = await postMultipart(user.id, {
    title: "  Blues  ", description: " Prise de test ", tags: '["Rock", "Guitare"]', visibility: "public",
  }, [
    { field: "audio", name: "blues.mp3", type: "audio/mpeg", bytes: "audio-ok" },
    { field: "cover", name: "cover.png", type: "image/png", bytes: "image-ok" },
  ]);
  assert.equal(uploaded.status, 201);
  const uploadedTrack = await uploaded.json();
  assert.equal(uploadedTrack.title, "Blues");
  assert.equal(uploadedTrack.description, "Prise de test");
  assert.deepEqual(uploadedTrack.tags, ["Rock", "Guitare"]);
  assert.equal(uploadedTrack.visibility, "public");
  assert.equal(uploadedTrack.hasCover, true);
  assert.equal(uploadedTrack.storedName, undefined);
  const filesAfterValidUpload = await snapshotTestFiles();

  const pdf = await postMultipart(user.id, {}, [{ field: "audio", name: "document.pdf", type: "application/pdf", bytes: "pdf" }]);
  assert.equal(pdf.status, 400);
  const tooLarge = await postMultipart(user.id, {}, [{ field: "audio", name: "large.mp3", type: "audio/mpeg", bytes: Buffer.alloc(30 * 1024 * 1024) }]);
  assert.equal(tooLarge.status, 413);

  const invalidMetadata = await postMultipart(user.id, { title: "x".repeat(121) }, [
    { field: "audio", name: "valid.mp3", type: "audio/mpeg", bytes: "audio" },
  ]);
  assert.equal(invalidMetadata.status, 400);
  assert.deepEqual(await snapshotTestFiles(), filesAfterValidUpload);
});

test("F3/F7 : Range, propriétaire, piste publique, partage actif/révoqué et accès inconnu", { skip }, async () => {
  const owner = await makeUser("Alice", "alice@example.com");
  const friend = await makeUser("Bob", "bob@example.com");
  const stranger = await makeUser("Cara", "cara@example.com");
  const privateTrack = await makeTrack(owner, { bytes: Buffer.from("0123456789") });
  const publicTrack = await makeTrack(owner, { visibility: "public", bytes: Buffer.from("abcdefghij") });

  const ownerRange = await fetch(`${base}/api/tracks/${privateTrack.id}/audio`, {
    headers: { ...headers(owner.id), Range: "bytes=0-3" },
  });
  assert.equal(ownerRange.status, 206);
  assert.equal(await ownerRange.text(), "0123");
  assert.equal((await fetch(`${base}/api/tracks/${privateTrack.id}/audio`, { headers: headers(stranger.id) })).status, 404);
  assert.equal((await fetch(`${base}/api/tracks/${privateTrack.id}/download`, { headers: headers(stranger.id) })).status, 404);
  assert.equal((await fetch(`${base}/api/tracks/${new mongoose.Types.ObjectId()}/audio`, { headers: headers(stranger.id) })).status, 404);
  assert.equal((await fetch(`${base}/api/tracks/${publicTrack.id}/audio`, { headers: headers(stranger.id) })).status, 200);

  const publicDownload = await fetch(`${base}/api/tracks/${publicTrack.id}/download`, { headers: headers(stranger.id) });
  assert.equal(publicDownload.status, 200);
  assert.match(publicDownload.headers.get("content-disposition"), /attachment/);
  assert.deepEqual(Buffer.from(await publicDownload.arrayBuffer()), Buffer.from("abcdefghij"));

  await Share.create({ trackId: privateTrack.id, ownerId: owner.id, recipientId: friend.id });
  await Friendship.create({
    requesterId: owner.id, recipientId: friend.id, status: "accepted",
    pairKey: [owner.id, friend.id].sort().join(":"),
  });
  assert.equal((await fetch(`${base}/api/tracks/${privateTrack.id}/audio`, { headers: headers(friend.id) })).status, 200);
  assert.equal((await fetch(`${base}/api/tracks/${privateTrack.id}/download`, { headers: headers(friend.id) })).status, 200);
  await Share.deleteMany({ trackId: privateTrack.id });
  assert.equal((await fetch(`${base}/api/tracks/${privateTrack.id}/audio`, { headers: headers(friend.id) })).status, 404);
  assert.equal((await fetch(`${base}/api/tracks/${privateTrack.id}/download`, { headers: headers(friend.id) })).status, 404);
});

test("F10 : renvoie les pistes publiques récentes sans e-mail", { skip }, async () => {
  const owner = await makeUser("Alice", "alice@example.com");
  await makeTrack(owner, { visibility: "public", title: "Publique récente" });
  await makeTrack(owner, { title: "Privée à ignorer" });
  const response = await fetch(`${base}/api/tracks/recent?limit=5`, { headers: headers(owner.id) });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.deepEqual(body.items.map((item) => item.track.title), ["Publique récente"]);
  assert.deepEqual(Object.keys(body.items[0].owner).sort(), ["hasAvatar", "id", "name"]);
  assert.equal(JSON.stringify(body).includes("alice@example.com"), false);
});

test("DELETE piste : propriétaire autorisé, piste visible en 403, privée invisible en 404", { skip }, async () => {
  const owner = await makeUser("Alice", "alice@example.com");
  const other = await makeUser("Bob", "bob@example.com");
  const publicTrack = await makeTrack(owner, { visibility: "public" });
  const privateTrack = await makeTrack(owner);
  assert.equal((await fetch(`${base}/api/tracks/${publicTrack.id}`, { method: "DELETE", headers: headers(other.id) })).status, 403);
  assert.equal((await fetch(`${base}/api/tracks/${privateTrack.id}`, { method: "DELETE", headers: headers(other.id) })).status, 404);
  assert.equal((await fetch(`${base}/api/tracks/${publicTrack.id}`, { method: "DELETE", headers: headers(owner.id) })).status, 204);
});
