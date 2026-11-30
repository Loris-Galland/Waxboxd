import express from "express";
import cors from "cors";
import multer from "multer";
import jwt from "jsonwebtoken";
import fsPromises from "node:fs/promises";
import path from "node:path";
import mongoose from "mongoose";
import { User } from "./models/User.js";
import { PUBLIC_TRACK_STAGES, Track, withPublicId } from "./models/Track.js";
import {
  cleanText,
  MAX_EMBEDDED_COVER_SIZE,
  parseFileName,
  readTags,
  saveCoverBuffer,
  fixFileName,
} from "./metadata.js";
import { computeWaveform } from "./waveform.js";
import { findReadableTrack } from "./access.js";
import { containsFilter, pageParams } from "./query.js";
import { removeUpload, storage, UPLOADS } from "./uploads.js";
import { registerCoverRoutes } from "./covers.js";
import { registerVersionRoutes } from "./versions.js";
import { registerSocialRoutes } from "./social.js";
import { registerProfileRoutes } from "./profile.js";
import { Rating } from "./models/Rating.js";
import { Comment } from "./models/Comment.js";
import { Activity } from "./models/Activity.js";

// Ce secret reste côté serveur. Il ne doit jamais être copié dans Angular.
const SECRET = process.env.JWT_SECRET || "tp1-development-secret";

// La taille maximale d'un fichier audio est de 25 Mo. Les fichiers plus gros
// sont refusés par Multer avant d'être écrits sur le disque.
const MAX_FILE_SIZE = 25 * 1024 * 1024;

// Les types MIME autorisés correspondent aux formats demandés dans le sujet.
const allowed = new Set([
  "audio/mpeg",
  "audio/wav",
  "audio/x-wav",
  "audio/ogg",
  "audio/mp4",
  "audio/x-m4a",
]);

/**
 * Crée un jeton JWT contenant uniquement l'identité nécessaire à l'API.
 * Le mot de passe n'est jamais placé dans le token. `sub` signifie subject
 * et contient l'identifiant MongoDB de l'utilisateur.
 */
function token(user) {
  console.log(`[auth] Création d'un token pour l'utilisateur ${user.id}`);
  return jwt.sign({ sub: user.id, email: user.email }, SECRET, {
    expiresIn: "2h",
  });
}

/** Middleware Express qui protège les routes privées. */
function auth(req, res, next) {
  const raw = req.headers.authorization;

  // Le token est transmis dans l'en-tête Authorization sous la forme
    // "Authorization: Bearer <token>". Le préfixe "Bearer " est obligatoire pour que
    // le middleware sache qu'il s'agit d'un JWT et non d'un autre type de jeton.
  if (!raw?.startsWith("Bearer ")) {
    console.warn(`[auth] Authorization absente pour ${req.method} ${req.path}`);
    return res.status(401).json({ message: "Authentification requise" });
  }

  try {
    // jwt.verify vérifie la signature et la date d'expiration du token.
    // On ne logue jamais sa valeur, car un JWT permettrait une usurpation.
    req.auth = jwt.verify(raw.slice(7), SECRET);
    console.log(`[auth] Token accepté pour ${req.auth.sub}`);
    next();
  } catch (error) {
    console.error("[auth] Token invalide ou expiré", error);
    return res.status(401).json({ message: "Jeton invalide ou expiré" });
  }
}

/*
 * limits.fileSize protège le serveur contre les fichiers trop volumineux.
 * fileFilter est appelé avant l'enregistrement : accepter le fichier appelle
 * callback(null, true), le refuser transmet une vraie Error à Express.
 */
const upload = multer({
  storage,
  limits: { fileSize: MAX_FILE_SIZE },
  fileFilter: (_request, file, callback) => {
    // Seuls les types MIME audio demandés dans le sujet sont acceptés.
    if (allowed.has(file.mimetype)) {
      console.log(`[multer] Type accepté : ${file.mimetype}`);
      return callback(null, true);
    }

    const error = new Error("Format audio non accepté");
    console.error(`[multer] Type refusé : ${file.mimetype}`, error);
    return callback(error);
  },
});

/**
 * Construit l'application Express sans ouvrir de port.
 * Cette séparation permet au serveur réel et aux tests de créer la même
 * application. Le port est ouvert uniquement dans server.js.
 */
export function createApp() {
  const app = express();

  // Journaliser la fin de chaque requête permet de suivre méthode, URL,
  // statut et durée sans exposer les corps contenant des mots de passe.
  app.use((req, res, next) => {
    const startedAt = Date.now();
    res.on("finish", () => {
      console.log(
        `[http] ${req.method} ${req.originalUrl} -> ${res.statusCode} (${Date.now() - startedAt} ms)`,
      );
    });
    next();
  });

  // CORS est nécessaire pour que le frontend Angular puisse appeler l'API.
  // C'est-à-dire que le navigateur autorise les requêtes cross-origin depuis localhost:4200.
  // Dans un vrai projet, il est recommandé de limiter les origines autorisées.
  app.use(cors());

  // Express ne gère pas nativement le JSON : ce middleware transforme le corps JSON en objet JavaScript 
  // accessible via req.body.
  // Il est placé avant les routes pour que toutes les requêtes JSON soient traitées.
  app.use(express.json());

  /** Endpoint public utilisé pour vérifier que l'API répond. */
  app.get("/api/health", (_req, res) => {
    console.log("[health] Vérification de l'API");
    res.json({ status: "ok" });
  });

  /** Requête POST pour "insertion" de donnée.
   * Inscrit un utilisateur et renvoie un token avec ses données publiques. 
   * @param {Object} req - La requête HTTP.
   * @param {Object} res - La réponse HTTP.
   * @param {Function} next - La fonction de middleware suivante.
   */
  app.post("/api/auth/register", async (req, res, next) => {
    try {
      const { name, email, password } = req.body || {};
      console.log(`[auth] Tentative d'inscription pour ${email || "email absent"}`);

      if (!name || !email || !password || password.length < 8) {
        console.warn("[auth] Inscription refusée : données invalides ou incomplètes");
        return res.status(400).json({
          message: "Nom, email et mot de passe de 8 caractères requis",
        });
      }

      // Vérifie si l'email est déjà utilisé avant de créer un nouvel utilisateur.
      if (await User.exists({ email: String(email).toLowerCase() })) {
        console.warn(`[auth] Email déjà utilisé : ${email}`);
        return res.status(409).json({ message: "Email déjà utilisé" });
      }

      // Crée l'utilisateur et le stocke dans MongoDB. Le mot de passe est haché
      // par le hook pre('validate') défini dans le schéma Mongoose.
      const user = await User.create({ name, email, password });
      console.log(`[auth] Utilisateur créé : ${user.id}`);
      res.status(201).json({ token: token(user), user: user.toPublic() });
    } catch (error) {
      console.error("[auth] Erreur pendant l'inscription", error);
      next(error);
    }
  });

  /** Vérifie les identifiants et ouvre une session JWT. Les identifiants sont envoyés dans le corps de la 
   * requête par un HTTP POST. */
  app.post("/api/auth/login", async (req, res, next) => {
    try {
        // req.body est déjà un objet JavaScript grâce au middleware express.json() placé plus haut.
        // il contient les champs email et password envoyés par le frontend Angular.
      const email = String(req.body?.email || "").toLowerCase();
      console.log(`[auth] Tentative de connexion pour ${email || "email absent"}`);

      // Sélectionne le mot de passe haché pour vérifier les identifiants.
      // User est un modèle Mongoose qui correspond au schéma défini dans models/User.js.
      // on envoie les requête à MongoDB via cet objet. Le mot de passe haché est stocké dans 
      // passwordHash, mais il n'est pas renvoyé par défaut dans les requêtes pour 
      // des raisons de sécurité.
      const user = await User.findOne({ email }).select("+passwordHash");

      if (!user || !(await user.verifyPassword(req.body?.password || ""))) {
        console.warn(`[auth] Identifiants incorrects pour ${email}`);
        return res.status(401).json({ message: "Identifiants incorrects" });
      }

      console.log(`[auth] Connexion réussie : ${user.id}`);
      res.json({ token: token(user), user: user.toPublic() });
    } catch (error) {
      console.error("[auth] Erreur pendant la connexion", error);
      next(error);
    }
  });

  /** Retourne le profil public de l'utilisateur identifié par le JWT. 
   * Les paramètres sont :
   * @param auth - Le middleware qui vérifie le JWT et ajoute req.auth. 
   * @param {Object} req - La requête HTTP.
   * @param {Object} res - La réponse HTTP.
   * @param {Function} next - La fonction de middleware suivante.
  */
  app.get("/api/users/me", auth, async (req, res, next) => {
    try {
        // req.auth.sub contient l'identifiant MongoDB de l'utilisateur 
        // extrait du JWT par le middleware auth. ici req.auth est un objet ajouté par le middleware 
        // auth à la requête, et sub est la propriété qui contient l'identifiant de l'utilisateur.
      const user = await User.findById(req.auth.sub);
      if (!user) {
        console.warn(`[user] Profil introuvable : ${req.auth.sub}`);
        return res.status(404).json({ message: "Utilisateur inconnu" });
      }

      console.log(`[user] Profil envoyé : ${user.id}`);
      res.json(user.toPublic());
    } catch (error) {
      console.error("[user] Erreur de lecture du profil", error);
      next(error);
    }
  });

  /** Modifie le nom et la présentation de l'utilisateur connecté. */
  app.put("/api/users/me", auth, async (req, res, next) => {
    try {
      const user = await User.findByIdAndUpdate(
        req.auth.sub,
        // bio est facultative : absente de la requête, elle reste telle quelle.
        {
          $set: {
            name: req.body?.name,
            ...(typeof req.body?.bio === "string" && { bio: req.body.bio }),
            // Une valeur inconnue est refusée par l'enum du schéma (400).
            ...(typeof req.body?.profileVisibility === "string" && {
              profileVisibility: req.body.profileVisibility,
            }),
          },
        },
        { new: true, runValidators: true },
      );

      if (!user) {
        console.warn(`[user] Mise à jour impossible : ${req.auth.sub}`);
        return res.status(404).json({ message: "Utilisateur inconnu" });
      }

      console.log(`[user] Nom mis à jour : ${user.id}`);
      res.json(user.toPublic());
    } catch (error) {
      console.error("[user] Erreur de mise à jour du profil", error);
      next(error);
    }
  });

  /** Retourne une page des pistes appartenant exclusivement à l'utilisateur. */
  app.get("/api/tracks", auth, async (req, res, next) => {
    try {
      const { page, limit } = pageParams(req.query, 5, 20);
      const title = containsFilter(req.query.q);
      // Pour le journal seulement : la saisie telle qu'elle est arrivée.
      const q = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 100) : "";

      console.log(`[tracks] Lecture page=${page}, limit=${limit}, q=${JSON.stringify(q)}, user=${req.auth.sub}`);

      const match = { ownerId: new mongoose.Types.ObjectId(req.auth.sub) };
      if (title) match.title = title;

      // Pipeline d'agrégation : les pistes de l'utilisateur, les plus récentes d'abord,
      // sans les noms de fichiers sur le disque. Contrairement à find(), aggregate()
      // ne convertit pas l'id automatiquement, d'où le new mongoose.Types.ObjectId().
      const aggregate = Track.aggregate([{ $match: match }, { $sort: { createdAt: -1 } }, ...PUBLIC_TRACK_STAGES]);

      // Le plugin fait le $skip/$limit et le comptage total à notre place.
      // customLabels garde les noms du contrat (items, total, pages) au lieu de
      // docs, totalDocs et totalPages, et ajoute hasPrevPage, hasNextPage, etc.
      const result = await Track.aggregatePaginate(aggregate, {
        page,
        limit,
        customLabels: { docs: "items", totalDocs: "total", totalPages: "pages" },
      });

      // L'identifiant MongoDB (_id) est converti en chaîne (id) pour le frontend.
      const publicItems = result.items.map(withPublicId);

      console.log(`[tracks] ${publicItems.length} piste(s) envoyée(s) sur ${result.total}`);

      res.json({ ...result, items: publicItems });
    } catch (error) {
      console.error("[tracks] Erreur de pagination", error);
      next(error);
    }
  });

  /**
   * Reçoit le champ multipart audio et le champ texte title.
   * upload.single("audio") traite un seul fichier et le place dans req.file,
   * tandis que req.body.title contient le champ texte associé.
   * C'est ici qu'est fait l'upload de fichiers sur le serveur. 
   * Le middleware auth vérifie le JWT avant d'accepter l'upload.
   * Le middleware upload.single("audio") traite le fichier audio envoyé dans le champ "audio" du formulaire
   * ou de l'appel depuis le frontend avec un objet FormData.
   * Si le fichier est accepté, il est stocké sur le disque et ses métadonnées sont enregistrées 
   * dans MongoDB.
   */
  app.post(
    "/api/tracks",
    auth,
    upload.single("audio"),
    async (req, res, next) => {
      let cover = null;
      try {
        if (!req.file) {
          console.warn(`[tracks] Upload sans fichier par ${req.auth.sub}`);
          return res.status(400).json({ message: "Fichier audio requis" });
        }

        req.file.originalname = fixFileName(req.file.originalname);

        // Métadonnées : titre saisi > tag ID3 > nom du fichier ; artiste et album depuis les tags,
        // sinon depuis un nom de fichier du type « Artiste - Titre.mp3 ».
        const tags = await readTags(path.join(UPLOADS, req.file.filename));
        const fromName = parseFileName(req.file.originalname);
        // La pochette intégrée au fichier passe par les mêmes contrôles qu'une image envoyée.
        cover = tags.picture ? await saveCoverBuffer(tags.picture, UPLOADS, MAX_EMBEDDED_COVER_SIZE) : null;

        // Comme les tags, une forme d'onde impossible à calculer ne fait pas échouer l'upload :
        // le studio affichera simplement qu'elle n'est pas disponible.
        let waveform = null;
        try {
          waveform = await computeWaveform(path.join(UPLOADS, req.file.filename));
        } catch (error) {
          console.error(`[waveform] Calcul impossible pour ${req.file.originalname}`, error);
        }

        const track = await Track.create({
          ownerId: req.auth.sub,
          title: cleanText(req.body.title) || tags.title || fromName.title || req.file.originalname,
          artist: tags.artist || fromName.artist,
          album: tags.album,
          originalName: req.file.originalname,
          storedName: req.file.filename,
          mimeType: req.file.mimetype,
          size: req.file.size,
          ...(cover && { ...cover, coverSource: "id3" }),
          ...waveform,
        });

        console.log(`[tracks] Upload enregistré : ${track.id} (tags : ${tags.title ? "oui" : "non"}, pochette : ${cover ? "oui" : "non"})`);
        res.status(201).json(track.toPublic());
      } catch (error) {
        console.error("[tracks] Erreur après l'enregistrement du fichier", error);
        if (cover) await removeUpload(cover.coverName);

        // Si MongoDB échoue après l'écriture sur disque, on tente de nettoyer
        // le fichier orphelin. L'erreur de nettoyage est elle aussi loguée.
        if (req.file) {
          const uploadedPath = path.join(UPLOADS, req.file.filename);
          try {
            await fsPromises.unlink(uploadedPath);
            console.log(`[tracks] Fichier temporaire supprimé : ${uploadedPath}`);
          } catch (cleanupError) {
            console.error(
              `[tracks] Impossible de supprimer le fichier temporaire ${uploadedPath}`,
              cleanupError,
            );
          }
        }
        next(error);
      }
    },
  );

  /**
   * Détail d'une piste pour la page studio : les mêmes champs que la liste,
   * plus la forme d'onde (tableau vide si elle n'a pas pu être calculée).
   */
  app.get("/api/tracks/:id", auth, async (req, res, next) => {
    try {
      const track = await findReadableTrack(req.params.id, req.auth.sub, "+peaks");

      if (!track) {
        console.warn(`[tracks] Détail introuvable ou interdit : ${req.params.id}`);
        return res.status(404).json({ message: "Musique inconnue" });
      }

      const mine = String(track.ownerId) === req.auth.sub;
      const [owner, rating, original] = await Promise.all([
        User.findById(track.ownerId).select("name"),
        // Le propriétaire peut aussi noter sa musique, sa note est donc cherchée comme les autres.
        Rating.findOne({ trackId: track._id, userId: req.auth.sub }),
        // Le titre de l'originale n'est donné qu'à qui a le droit de l'écouter.
        track.versionOf ? findReadableTrack(track.versionOf, req.auth.sub) : null,
      ]);

      res.json({
        ...track.toPublic(),
        peaks: track.peaks ?? [],
        mine,
        ownerName: owner?.name ?? "Compte supprimé",
        ...(original && { original: { id: original.id, title: original.title } }),
        myRating: rating?.value ?? null,
        // La liste des amis avec qui c'est partagé ne regarde que le propriétaire.
        ...(mine && { sharedWith: (track.sharedWith ?? []).map(String) }),
      });
    } catch (error) {
      console.error("[tracks] Erreur de lecture du détail", error);
      next(error);
    }
  });

  /** Envoie le contenu binaire d'une piste à qui a le droit de la lire. */
  app.get("/api/tracks/:id/audio", auth, async (req, res, next) => {
    try {
      const track = await findReadableTrack(req.params.id, req.auth.sub, "+storedName");

      if (!track) {
        console.warn(`[tracks] Audio introuvable ou interdit : ${req.params.id}`);
        return res.status(404).json({ message: "Musique inconnue" });
      }

      const audioPath = path.join(UPLOADS, track.storedName);
      res.type(track.mimeType);
      // Ce callback permet de loguer le succès ou l'erreur du transfert.
      res.sendFile(audioPath, (error) => {
        if (error) {
          console.error(`[tracks] Erreur d'envoi audio ${track.id}`, error);
          if (!res.headersSent) next(error);
          return;
        }
        console.log(`[tracks] Audio envoyé : ${track.id}`);
      });
    } catch (error) {
      console.error("[tracks] Erreur de préparation du flux audio", error);
      next(error);
    }
  });

  registerCoverRoutes(app, auth);
  registerVersionRoutes(app, auth);

  /** Supprime la métadonnée et les fichiers physiques correspondants (audio et couverture). */
  app.delete("/api/tracks/:id", auth, async (req, res, next) => {
    try {
      const track = await Track.findOneAndDelete({
        _id: req.params.id,
        ownerId: req.auth.sub,
      }).select("+storedName +coverName");

      if (!track) {
        console.warn(`[tracks] Suppression impossible : ${req.params.id}`);
        return res.status(404).json({ message: "Musique inconnue" });
      }

      // Notes, commentaires et activités de la piste partent avec elle.
      await Promise.all(
        [Rating, Comment, Activity].map((model) => model.deleteMany({ trackId: track._id })),
      );

      await User.updateMany(
        { favorites: track._id },
        { $pull: { favorites: track._id, topTracks: track._id } },
      );

      // Une erreur de suppression de la couverture est journalisée par removeUpload().
      if (track.coverName) await removeUpload(track.coverName);

      const audioPath = path.join(UPLOADS, track.storedName);
      try {
        await fsPromises.unlink(audioPath);
        console.log(`[tracks] Fichier supprimé : ${audioPath}`);
      } catch (error) {
        // L'exception n'est volontairement pas ignorée : l'administrateur doit
        // voir ce fichier orphelin si sa suppression échoue.
        console.error(`[tracks] Fichier audio non supprimé : ${audioPath}`, error);
        return res.status(500).json({
          message: "Métadonnée supprimée, mais fichier audio non supprimé",
        });
      }

      res.status(204).end();
    } catch (error) {
      console.error("[tracks] Erreur de suppression", error);
      next(error);
    }
  });

  registerSocialRoutes(app, auth);
  registerProfileRoutes(app, auth);

  /** Gestionnaire central des erreurs connues de l'application. */
  app.use((error, _req, res, next) => {
    console.error(`[error] ${_req.method} ${_req.originalUrl}`, error);

    if (
      error instanceof multer.MulterError ||
      error?.message === "Format audio non accepté" ||
      error?.message === "Format d'image non accepté"
    ) {
      return res.status(400).json({ message: error.message });
    }
    if (error?.name === "ValidationError") {
      return res.status(400).json({ message: error.message });
    }
    if (error?.name === "CastError") {
      return res.status(404).json({ message: "Ressource inconnue" });
    }

    next(error);
  });

  return app;
}
