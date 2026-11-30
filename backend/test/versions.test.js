// Modèle simulé, mais la conversion passe par le vrai ffmpeg.
import test, { mock } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import mongoose from "mongoose";
import jwt from "jsonwebtoken";
import { createApp } from "../src/app.js";
import { Track } from "../src/models/Track.js";

const id = () => new mongoose.Types.ObjectId().toString();
const ME = id();
const UPLOADS = path.resolve("data/uploads");
let server, base;

test.before(async () => {
  server = createApp().listen(0);
  await new Promise((r) => server.once("listening", r));
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => server.close());
test.afterEach(() => mock.restoreAll());

/** Une seconde de silence en WAV 16 bits mono. */
function silentWav() {
  const data = Buffer.alloc(8000 * 2);
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write("WAVEfmt ", 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(8000, 24);
  header.writeUInt32LE(16000, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}

const send = (bytes, title) => {
  const form = new FormData();
  form.append("audio", new Blob([bytes], { type: "audio/wav" }), "version.wav");
  form.append("title", title);
  return fetch(`${base}/api/tracks/${id()}/versions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${jwt.sign({ sub: ME }, "tp1-development-secret")}` },
    body: form,
  });
};

const source = () =>
  new Track({ ownerId: ME, title: "Musique 2", artist: "Moi", originalName: "m.mp3", storedName: "m.mp3", mimeType: "audio/mpeg", size: 1 });
const findsSource = (doc) => mock.method(Track, "findOne", () => ({ select: async () => doc }));

test("pas de version à partir de la musique d'un autre", async () => {
  findsSource(null);
  const create = mock.method(Track, "create", async () => ({}));
  assert.equal((await send(silentWav(), "x")).status, 404);
  assert.equal(create.mock.callCount(), 0);
});

test("400 pour un fichier qui n'est pas un WAV lisible", async () => {
  findsSource(source());
  assert.equal((await send(Buffer.from("pas du son"), "x")).status, 400);
});

test("la version est convertie en MP3, privée, et reliée à l'originale", async () => {
  const original = source();
  findsSource(original);
  let stored;
  mock.method(Track, "create", async (fields) => (stored = new Track(fields)));

  const response = await send(silentWav(), "Musique 2 (basses+)");
  const body = await response.json();
  const mp3 = path.join(UPLOADS, stored.storedName);
  try {
    assert.equal(response.status, 201);
    assert.equal(body.title, "Musique 2 (basses+)");
    assert.equal(body.versionOf, original.id);
    assert.equal(body.visibility, "private");
    assert.equal(body.mimeType, "audio/mpeg");
    assert.ok(fs.statSync(mp3).size > 0);
  } finally {
    fs.rmSync(mp3, { force: true });
  }
});
