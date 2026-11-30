// Modèles simulés, comme dans social.test.js.
import test, { mock } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import jwt from "jsonwebtoken";
import { createApp } from "../src/app.js";
import { User } from "../src/models/User.js";
import { Track } from "../src/models/Track.js";

const id = () => new mongoose.Types.ObjectId().toString();
const ME = id();
let server, base;

test.before(async () => {
  server = createApp().listen(0);
  await new Promise((r) => server.once("listening", r));
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => server.close());
test.afterEach(() => mock.restoreAll());

const call = (method, url, body) =>
  fetch(base + url, {
    method,
    headers: {
      Authorization: `Bearer ${jwt.sign({ sub: ME }, "tp1-development-secret")}`,
      ...(body && { "Content-Type": "application/json" }),
    },
    body: body && JSON.stringify(body),
  });

const findsUser = (doc) => mock.method(User, "findById", () => ({ select: async () => doc }));

test("toPublic expose la bio", () => {
  const u = new User({ name: "Nina", email: "n@example.com", password: "12345678", bio: "Piano et voix" });
  assert.equal(u.toPublic().bio, "Piano et voix");
  assert.equal("favorites" in u.toPublic(), false);
});

test("on ne met pas en favori un morceau privé d'un autre", async () => {
  const hidden = new Track({
    ownerId: id(), title: "x", originalName: "x", storedName: "x", mimeType: "audio/mpeg", size: 1,
  });
  mock.method(Track, "findById", () => ({ select: async () => hidden }));
  const { Friendship } = await import("../src/models/Friendship.js");
  mock.method(Friendship, "exists", async () => null);
  const write = mock.method(User, "updateOne", async () => ({}));
  const r = await call("PUT", `/api/tracks/${id()}/favorite`);
  assert.equal(r.status, 404);
  assert.equal(write.mock.callCount(), 0);
});

test("retirer un favori le retire aussi de la une", async () => {
  const write = mock.method(User, "updateOne", async () => ({}));
  const trackId = id();
  const r = await call("DELETE", `/api/tracks/${trackId}/favorite`);
  assert.equal(r.status, 204);
  assert.deepEqual(write.mock.calls[0].arguments[1], { $pull: { favorites: trackId, topTracks: trackId } });
});

test("à la une : 4 au maximum et uniquement des favoris", async () => {
  const favorite = id();
  findsUser({ favorites: [favorite] });
  const write = mock.method(User, "updateOne", async () => ({}));
  assert.equal((await call("PUT", "/api/users/me/top", { trackIds: [id(), id(), id(), id(), id()] })).status, 400);
  assert.equal((await call("PUT", "/api/users/me/top", { trackIds: [id()] })).status, 400);
  assert.equal(write.mock.callCount(), 0);
  assert.equal((await call("PUT", "/api/users/me/top", { trackIds: [favorite] })).status, 200);
});

test("404 pour un profil inconnu", async () => {
  findsUser(null);
  assert.equal((await call("GET", `/api/users/${id()}/profile`)).status, 404);
});

test("401 sans JWT sur le profil et les favoris", async () => {
  for (const url of ["/api/users/me/profile", "/api/favorites"]) {
    assert.equal((await fetch(base + url)).status, 401);
  }
});

test("un profil réservé aux amis ne montre que le nom aux autres", async () => {
  const other = id();
  findsUser({ _id: other, name: "Ella", bio: "secret", profileVisibility: "friends", favorites: [id()] });
  const { Friendship } = await import("../src/models/Friendship.js");
  mock.method(Friendship, "exists", async () => null);
  const body = await (await call("GET", `/api/users/${other}/profile`)).json();
  assert.equal(body.restricted, true);
  assert.equal(body.name, "Ella");
  assert.equal(body.bio, "");
  assert.deepEqual(body.favorites, []);
});

test("400 pour une photo manquante ou qui n'est pas une vraie image", async () => {
  assert.equal((await call("PUT", "/api/users/me/avatar")).status, 400);
  const form = new FormData();
  form.append("avatar", new Blob(["pas une image"], { type: "image/png" }), "x.png");
  const r = await fetch(base + "/api/users/me/avatar", {
    method: "PUT",
    headers: { Authorization: `Bearer ${jwt.sign({ sub: ME }, "tp1-development-secret")}` },
    body: form,
  });
  assert.equal(r.status, 400);
});

test("la liste des membres cherche par nom sans interpréter les caractères spéciaux", async () => {
  let filter;
  const other = id();
  mock.method(User, "find", (f) => {
    filter = f;
    const chain = { select: () => chain, sort: () => chain, skip: () => chain, limit: async () => [{ _id: other, name: "Ni.na", email: "x@y.z" }] };
    return chain;
  });
  mock.method(User, "countDocuments", async () => 1);
  const body = await (await call("GET", "/api/users?q=ni.na(&limit=1000")).json();
  assert.equal(filter.name.$regex, "ni\\.na\\(");
  assert.deepEqual(body.items, [{ id: other, name: "Ni.na", hasAvatar: false, mine: false }]);
  assert.equal(body.total, 1);
});

test("401 sans JWT sur la liste des membres", async () => {
  assert.equal((await fetch(base + "/api/users")).status, 401);
});

test("le carnet garde la note ancienne d'un morceau commenté récemment, et le compteur n'est pas plafonné", async () => {
  const { Rating } = await import("../src/models/Rating.js");
  const { Comment } = await import("../src/models/Comment.js");
  const { Friendship } = await import("../src/models/Friendship.js");
  const old = new Track({
    ownerId: ME, title: "Vieille note", originalName: "v", storedName: "v", mimeType: "audio/mpeg", size: 1,
  });
  const note = { trackId: old.id, value: 4, updatedAt: new Date("2026-01-01") };
  const comment = { trackId: old.id, text: "Je la redécouvre", createdAt: new Date("2026-11-01") };
  const thenable = (rows) => ({ then: (ok) => ok(rows), limit: async () => rows });
  const query = (rows) => ({ ...thenable(rows), sort: () => thenable(rows) });

  findsUser({ _id: ME, name: "Nina", favorites: [], topTracks: [] });
  // Les notes les plus récentes ne contiennent pas ce morceau : seule la recherche par musique la trouve.
  mock.method(Rating, "find", (filter) => query(filter.trackId ? [note] : []));
  mock.method(Comment, "find", () => query([comment]));
  mock.method(Rating, "countDocuments", async () => 1);
  mock.method(Comment, "countDocuments", async () => 1);
  mock.method(Friendship, "countDocuments", async () => 0);
  mock.method(Friendship, "find", async () => []);
  mock.method(Track, "countDocuments", async () => 40);
  mock.method(Track, "find", (filter) =>
    filter._id ? { select: async () => [old] } : { sort: () => ({ limit: () => ({ select: async () => [] }) }) });
  mock.method(User, "find", () => ({ select: async () => [{ _id: ME, name: "Nina" }] }));

  const body = await (await call("GET", "/api/users/me/profile")).json();
  assert.equal(body.stats.tracks, 40);
  assert.deepEqual(body.recent[0].review, { value: 4, comments: ["Je la redécouvre"] });
});
