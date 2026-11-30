import { test } from "node:test";
import assert from "node:assert/strict";
import { fixFileName } from "../src/metadata.js";

test("un nom de fichier UTF-8 lu en latin1 retrouve ses accents", () => {
  const received = Buffer.from("Inès - Café.wav", "utf8").toString("latin1");
  assert.equal(fixFileName(received), "Inès - Café.wav");
});

test("un nom déjà correct ou réellement en latin1 n'est pas abîmé", () => {
  for (const name of ["blues.mp3", "Café.mp3", "東京.mp3"]) assert.equal(fixFileName(name), name);
});

test("une pochette intégrée de plus de 2 Mo est gardée jusqu'à 10 Mo", async () => {
  const { mkdtemp, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { saveCoverBuffer, MAX_EMBEDDED_COVER_SIZE } = await import("../src/metadata.js");
  const dir = await mkdtemp(join(tmpdir(), "cover-"));
  const big = Buffer.alloc(3 * 1024 * 1024);
  big.set([0xff, 0xd8, 0xff, 0xe0]);

  assert.equal(await saveCoverBuffer(big, dir), null);
  assert.equal((await saveCoverBuffer(big, dir, MAX_EMBEDDED_COVER_SIZE)).coverType, "image/jpeg");
  await rm(dir, { recursive: true, force: true });
});
