import multer from "multer";
import fsPromises from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { Track } from "./models/Track.js";
import { cleanText } from "./metadata.js";
import { computeWaveform, convertToMp3 } from "./waveform.js";
import { removeUpload, storage, UPLOADS } from "./uploads.js";

/*
 * Versions retravaillées dans le studio. Le navigateur calcule le son avec les effets et
 * l'envoie en WAV, bien plus gros qu'un MP3 : le serveur le convertit avant de le garder.
 */

// Environ 11 minutes de WAV stéréo à 44,1 kHz.
const MAX_WAV_SIZE = 120 * 1024 * 1024;

const wavUpload = multer({
  storage,
  limits: { fileSize: MAX_WAV_SIZE },
  fileFilter: (_request, file, callback) => {
    if (file.mimetype === "audio/wav") return callback(null, true);
    const error = new Error("Format audio non accepté");
    console.error(`[versions] Type refusé : ${file.mimetype}`, error);
    return callback(error);
  },
});

export function registerVersionRoutes(app, auth) {
  /** Enregistre une nouvelle piste privée à partir d'une des miennes passée dans le studio. */
  app.post("/api/tracks/:id/versions", auth, wavUpload.single("audio"), async (req, res) => {
    // Fichiers à supprimer si la version n'est pas enregistrée.
    const written = [];
    let saved = false;
    try {
      if (!req.file) return res.status(400).json({ message: "Fichier audio requis" });

      const source = await Track.findOne({ _id: req.params.id, ownerId: req.auth.sub }).select("+coverName");
      if (!source) {
        console.warn(`[versions] Piste introuvable ou interdite : ${req.params.id}`);
        return res.status(404).json({ message: "Musique inconnue" });
      }

      const storedName = `${crypto.randomUUID()}.mp3`;
      const mp3Path = path.join(UPLOADS, storedName);
      written.push(storedName);
      try {
        await convertToMp3(path.join(UPLOADS, req.file.filename), mp3Path);
      } catch (error) {
        console.error("[versions] Conversion impossible", error);
        return res.status(400).json({ message: "Le fichier n'est pas un WAV lisible" });
      }

      // La pochette est copiée : supprimer l'originale ne doit pas abîmer la version.
      let cover = {};
      if (source.coverName) {
        const coverName = `${crypto.randomUUID()}${path.extname(source.coverName)}`;
        await fsPromises.copyFile(path.join(UPLOADS, source.coverName), path.join(UPLOADS, coverName));
        written.push(coverName);
        cover = { coverName, coverType: source.coverType, coverSource: source.coverSource };
      }

      const title = cleanText(req.body.title) || `${source.title} (version studio)`.slice(0, 200);
      const track = await Track.create({
        ownerId: req.auth.sub,
        title,
        artist: source.artist,
        album: source.album,
        originalName: `${title}.mp3`,
        storedName,
        mimeType: "audio/mpeg",
        size: (await fsPromises.stat(mp3Path)).size,
        versionOf: source._id,
        ...cover,
        ...(await computeWaveform(mp3Path)),
      });
      saved = true;
      console.log(`[versions] Version ${track.id} de ${source.id} enregistrée`);
      res.status(201).json(track.toPublic());
    } finally {
      // Le WAV reçu ne sert qu'à la conversion.
      if (req.file) await removeUpload(req.file.filename);
      if (!saved) for (const name of written) await fsPromises.rm(path.join(UPLOADS, name), { force: true });
    }
  });
}
