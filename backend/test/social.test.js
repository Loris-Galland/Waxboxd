// Les modèles sont simulés : ces tests vérifient les règles (qui a le droit de faire quoi),
// pas les requêtes MongoDB elles-mêmes.
import test, { mock } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import jwt from "jsonwebtoken";
import { createApp } from "../src/app.js";
import { canRead } from "../src/access.js";
import { Track } from "../src/models/Track.js";
import { Friendship, pairKey } from "../src/models/Friendship.js";
import { Rating } from "../src/models/Rating.js";
import { Comment } from "../src/models/Comment.js";
import { Activity } from "../src/models/Activity.js";
import { User } from "../src/models/User.js";

const id = () => new mongoose.Types.ObjectId().toString();
const OWNER = id();
const OTHER = id();
let server, base;

test.before(async () => {
  server = createApp().listen(0);
  await new Promise((r) => server.once("listening", r));
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => server.close());
test.afterEach(() => mock.restoreAll());

const call = (method, url, user, body) =>
  fetch(base + url, {
    method,
    headers: {
      Authorization: `Bearer ${jwt.sign({ sub: user }, "tp1-development-secret")}`,
      ...(body && { "Content-Type": "application/json" }),
    },
    body: body && JSON.stringify(body),
  });

const track = (extra = {}) =>
  new Track({
    ownerId: OWNER,
    title: "Blue in Green",
    originalName: "b.mp3",
    storedName: "x.mp3",
    mimeType: "audio/mpeg",
    size: 42,
    ...extra,
  });

/** findById(...).select(...) renvoie la piste simulée. */
const findsTrack = (doc) => mock.method(Track, "findById", () => ({ select: async () => doc }));
const friendship = (yes) => mock.method(Friendship, "exists", async () => (yes ? { _id: id() } : null));

test("une piste est privée par défaut et toPublic ne montre pas les partages", () => {
  const t = track({ sharedWith: [OTHER] });
  assert.equal(t.visibility, "private");
  assert.equal("sharedWith" in t.toPublic(), false);
});

test("canRead : propriétaire, public, ou partage avec un ami", () => {
  assert.equal(canRead(track(), OWNER, false), true);
  assert.equal(canRead(track(), OTHER, true), false);
  assert.equal(canRead(track({ visibility: "public" }), OTHER, false), true);
  assert.equal(canRead(track({ sharedWith: [OTHER] }), OTHER, true), true);
  // Plus ami : l'ancien partage ne donne plus rien.
  assert.equal(canRead(track({ sharedWith: [OTHER] }), OTHER, false), false);
});

test("pairKey ne dépend pas du sens de l'invitation", () => {
  assert.equal(pairKey(OWNER, OTHER), pairKey(OTHER, OWNER));
});

test("404 sur la piste privée d'un autre : détail, audio, couverture, commentaires", async () => {
  findsTrack(track());
  friendship(true);
  for (const suffix of ["", "/audio", "/cover", "/comments"]) {
    const r = await call("GET", `/api/tracks/${id()}${suffix}`, OTHER);
    assert.equal(r.status, 404, suffix || "détail");
  }
});

test("400 pour une note hors de 1 à 5 ou non entière", async () => {
  for (const value of [0, 6, 2.5, "5", null]) {
    const r = await call("PUT", `/api/tracks/${id()}/rating`, OTHER, { value });
    assert.equal(r.status, 400, String(value));
  }
});

test("je peux noter ma propre musique en la postant", async () => {
  findsTrack(track({ visibility: "public" }));
  const write = mock.method(Rating, "updateOne", async () => ({}));
  mock.method(Rating, "aggregate", async () => [{ avg: 5, count: 1 }]);
  mock.method(Track, "updateOne", async () => ({}));
  mock.method(Activity, "updateOne", async () => ({}));
  const r = await call("PUT", `/api/tracks/${id()}/rating`, OWNER, { value: 5 });
  assert.equal(r.status, 200);
  assert.equal(write.mock.callCount(), 1);
});

test("le détail de ma propre musique renvoie la note que je lui ai mise", async () => {
  findsTrack(track());
  mock.method(User, "findById", () => ({ select: async () => ({ name: "Lou" }) }));
  mock.method(Rating, "findOne", async () => ({ value: 5 }));
  const r = await call("GET", `/api/tracks/${id()}`, OWNER);
  assert.equal(r.status, 200);
  assert.equal((await r.json()).myRating, 5);
});

test("noter un morceau public renvoie la nouvelle moyenne", async () => {
  findsTrack(track({ visibility: "public" }));
  mock.method(Rating, "updateOne", async () => ({}));
  mock.method(Activity, "updateOne", async () => ({}));
  mock.method(Rating, "aggregate", async () => [{ avg: 3.6666, count: 3 }]);
  mock.method(Track, "updateOne", async () => ({}));
  const r = await call("PUT", `/api/tracks/${id()}/rating`, OTHER, { value: 4 });
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { ratingAvg: 3.7, ratingCount: 3, myRating: 4 });
});

test("400 pour un commentaire vide, trop long ou qui n'est pas du texte", async () => {
  for (const text of ["   ", "a".repeat(501), { $ne: null }]) {
    const r = await call("POST", `/api/tracks/${id()}/comments`, OTHER, { text });
    assert.equal(r.status, 400);
  }
});

test("on ne supprime pas le commentaire d'un autre sur un morceau qui n'est pas à soi", async () => {
  findsTrack(track({ visibility: "public" }));
  mock.method(Comment, "findOne", async () => ({ _id: id(), authorId: id() }));
  const remove = mock.method(Comment, "deleteOne", async () => ({}));
  const r = await call("DELETE", `/api/tracks/${id()}/comments/${id()}`, OTHER);
  assert.equal(r.status, 404);
  assert.equal(remove.mock.callCount(), 0);
});

test("400 pour une visibilité inconnue", async () => {
  const r = await call("PUT", `/api/tracks/${id()}/visibility`, OWNER, { visibility: "amis" });
  assert.equal(r.status, 400);
});

test("404 pour changer la visibilité de la piste d'un autre", async () => {
  const find = mock.method(Track, "findOne", async () => null);
  const trackId = id();
  const r = await call("PUT", `/api/tracks/${trackId}/visibility`, OTHER, { visibility: "public" });
  assert.equal(r.status, 404);
  assert.deepEqual(find.mock.calls[0].arguments[0], { _id: trackId, ownerId: OTHER });
});

test("on ne partage qu'avec ses amis", async () => {
  const doc = track();
  const save = mock.method(doc, "save", async () => doc);
  mock.method(Track, "findOne", async () => doc);
  mock.method(Friendship, "find", async () => []);
  const r = await call("PUT", `/api/tracks/${id()}/shares`, OWNER, { userIds: [OTHER] });
  assert.equal(r.status, 400);
  assert.equal(save.mock.callCount(), 0);
});

test("retirer un ami coupe les partages dans les deux sens", async () => {
  mock.method(Friendship, "findOneAndDelete", async () => ({ from: OWNER, to: OTHER }));
  const pull = mock.method(Track, "updateMany", async () => ({}));
  const r = await call("DELETE", `/api/friends/${id()}`, OWNER);
  assert.equal(r.status, 204);
  assert.deepEqual(pull.mock.calls.map((c) => c.arguments), [
    [{ ownerId: OWNER }, { $pull: { sharedWith: OTHER } }],
    [{ ownerId: OTHER }, { $pull: { sharedWith: OWNER } }],
  ]);
});

test("401 sans JWT sur les routes sociales", async () => {
  for (const url of ["/api/discover", "/api/friends", "/api/activity"]) {
    assert.equal((await fetch(base + url)).status, 401);
  }
});

test("supprimer mon seul commentaire retire aussi l'activité du fil", async () => {
  findsTrack(track({ visibility: "public" }));
  mock.method(Comment, "findOne", async () => ({ _id: id(), authorId: OTHER }));
  mock.method(Comment, "deleteOne", async () => ({}));
  mock.method(Comment, "exists", async () => null);
  const cleared = mock.method(Activity, "deleteMany", async () => ({}));
  const r = await call("DELETE", `/api/tracks/${id()}/comments/${id()}`, OTHER);
  assert.equal(r.status, 204);
  assert.equal(cleared.mock.calls[0].arguments[0].type, "comment");
});
