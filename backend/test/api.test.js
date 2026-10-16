import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { createApp } from "../src/app.js";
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
  assert.equal(Track.schema.path("ownerId").options.ref, "User");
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