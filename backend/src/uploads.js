import multer from "multer";
import fs from "node:fs";
import fsPromises from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { detectImageType, MAX_COVER_SIZE } from "./metadata.js";

/** Fichiers envoyés : où ils sont, comment Multer les écrit, comment remplacer une image. */

// Les fichiers audio restent sur le disque du serveur dans ce TP.
// MongoDB ne conserve que leurs métadonnées : titre, nom, taille, etc.
export const UPLOADS = path.resolve("data/uploads");

try {
  // mkdirSync est utilisé au démarrage : l'application doit disposer de ce
  // dossier avant de pouvoir accepter le premier upload.
  fs.mkdirSync(UPLOADS, { recursive: true });
  console.log(`[startup] Dossier des uploads prêt : ${UPLOADS}`);
} catch (error) {
  console.error("[startup] Impossible de créer le dossier des uploads", error);
  throw error;
}

/*
 * Multer transforme une requête HTTP multipart/form-data en données exploitables
 * par Express et traite les fichiers envoyés par un formulaire HTML.
 * Documentation officielle : https://github.com/expressjs/multer
 *
 * diskStorage indique que Multer écrit directement le fichier sur disque.
 * Chaque callback doit appeler cb(error, value) : null signifie qu'il n'y a
 * pas d'erreur. Le nom aléatoire évite les collisions entre utilisateurs.
 */
export const storage = multer.diskStorage({
  destination: (_request, _file, callback) => {
    console.debug(`[multer] Destination sélectionnée : ${UPLOADS}`);
    callback(null, UPLOADS);
  },
  filename: (_request, file, callback) => {
    const filename =
      crypto.randomUUID() + path.extname(file.originalname).toLowerCase();
    console.log(`[multer] Nom de stockage généré pour ${file.originalname}`);
    callback(null, filename);
  },
});

// Images (pochettes et photos) : 2 Mo maximum, JPEG, PNG ou WebP uniquement.
// Le SVG est volontairement exclu : il peut contenir du JavaScript.
const allowedImages = new Set(["image/jpeg", "image/png", "image/webp"]);

const imageUpload = multer({
  storage,
  limits: { fileSize: MAX_COVER_SIZE },
  fileFilter: (_request, file, callback) => {
    if (allowedImages.has(file.mimetype)) {
      console.log(`[multer] Image acceptée : ${file.mimetype}`);
      return callback(null, true);
    }

    const error = new Error("Format d'image non accepté");
    console.error(`[multer] Image refusée : ${file.mimetype}`, error);
    return callback(error);
  },
});

/**
 * Le type MIME est déclaré par le client et peut être faux : on vérifie donc
 * les premiers octets du fichier (la « signature » de chaque format).
 */
async function isRealImage(filePath, mimeType) {
  const handle = await fsPromises.open(filePath, "r");
  try {
    const { buffer, bytesRead } = await handle.read(Buffer.alloc(12), 0, 12, 0);
    // Même vérification que pour les pochettes lues dans les tags ID3 (voir metadata.js).
    return detectImageType(buffer.subarray(0, bytesRead)) === mimeType;
  } finally {
    await handle.close();
  }
}

/** Supprime un fichier du dossier uploads en journalisant un éventuel échec. */
export async function removeUpload(filename) {
  const filePath = path.join(UPLOADS, filename);
  try {
    await fsPromises.unlink(filePath);
    console.log(`[uploads] Fichier supprimé : ${filePath}`);
  } catch (error) {
    console.error(`[uploads] Impossible de supprimer ${filePath}`, error);
  }
}

/** Enregistre une nouvelle image sur un document, puis supprime l'ancienne. */
export async function swapImage(document, nameKey, changes) {
  const previous = document[nameKey];
  Object.assign(document, changes);
  await document.save();
  if (previous) await removeUpload(previous);
}

/**
 * Middlewares d'un « PUT image » : Multer, vérification des octets, remplacement.
 * Tout fichier qui n'a pas été enregistré sur un document est supprimé, quelle que soit la raison.
 * Les erreurs inattendues remontent au gestionnaire central (Express 5 suit les promesses).
 */
export function putImage({ field, nameKey, find, notFound, changes }) {
  return [
    imageUpload.single(field),
    async (req, res) => {
      let kept = false;
      try {
        if (!req.file) {
          console.warn(`[uploads] Envoi sans image par ${req.auth.sub}`);
          return res.status(400).json({ message: "Image requise" });
        }
        if (!(await isRealImage(path.join(UPLOADS, req.file.filename), req.file.mimetype))) {
          console.warn(`[uploads] Contenu qui ne correspond pas à ${req.file.mimetype}`);
          return res.status(400).json({ message: "Le fichier n'est pas une image valide" });
        }
        const document = await find(req);
        if (!document) {
          console.warn(`[uploads] Cible introuvable ou interdite : ${req.originalUrl}`);
          return res.status(404).json({ message: notFound });
        }
        await swapImage(document, nameKey, changes(req.file, document));
        kept = true;
        console.log(`[uploads] Image enregistrée pour ${document.id}`);
        res.json(document.toPublic());
      } finally {
        if (req.file && !kept) await removeUpload(req.file.filename);
      }
    },
  ];
}

/** Envoie une image enregistrée, sans laisser le navigateur deviner un autre type. */
export function sendImage(res, next, name, type) {
  res.type(type);
  res.set("X-Content-Type-Options", "nosniff");
  res.sendFile(path.join(UPLOADS, name), (error) => {
    if (!error) return;
    console.error(`[uploads] Erreur d'envoi de l'image ${name}`, error);
    if (!res.headersSent) next(error);
  });
}
