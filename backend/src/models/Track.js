import mongoose from "mongoose";
import aggregatePaginate from "mongoose-aggregate-paginate-v2";

/*
 * Ce schéma conserve les métadonnées d'une piste. Le fichier audio lui-même
 * reste sur le disque ; storedName contient le nom technique utilisé côté
 * serveur et n'est jamais exposé par toPublic().
 */
const schema = new mongoose.Schema(
  {
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    title: { type: String, required: true, trim: true },
    originalName: { type: String, required: true },
    storedName: { type: String, required: true, select: false },
    mimeType: { type: String, required: true },
    size: { type: Number, required: true, min: 0 },
    // Image de couverture facultative : même principe que storedName, le nom
    // sur le disque n'est jamais exposé. coverType sert aussi à savoir s'il y en a une.
    coverName: { type: String, select: false },
    coverType: { type: String },
    // D'où vient la couverture : envoyée à la main, lue dans les tags ID3, ou trouvée
    // sur Cover Art Archive (le front affiche alors le crédit de l'image).
    coverSource: { type: String, enum: ["upload", "id3", "web"] },
    // Augmente à chaque remplacement de la pochette, pour que le front la recharge.
    coverVersion: { type: Number, default: 0 },
    // Métadonnées facultatives lues dans les tags ID3 ou déduites du nom du fichier.
    artist: { type: String, trim: true, maxlength: 200 },
    album: { type: String, trim: true, maxlength: 200 },
    // Forme d'onde calculée par ffmpeg à l'upload (valeurs entre 0 et 1, voir waveform.js).
    // Exclue par défaut : la liste paginée n'en a pas besoin, seule GET /api/tracks/:id la renvoie.
    peaks: { type: [Number], select: false, default: undefined },
    duration: { type: Number, min: 0 },
    // Privé par défaut. Les pistes d'avant le partage n'ont pas ce champ : elles restent privées.
    visibility: { type: String, enum: ["public", "private"], default: "private" },
    publishedAt: { type: Date },
    // Amis qui ont accès à une piste privée. Jamais renvoyé aux autres utilisateurs.
    sharedWith: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }], select: false },
    // Musique dont celle-ci est une version retravaillée dans le studio.
    versionOf: { type: mongoose.Schema.Types.ObjectId, ref: "Track" },
    // Moyenne recalculée à chaque note (les notes sont dans la collection Rating).
    ratingAvg: { type: Number, default: 0 },
    ratingCount: { type: Number, default: 0 },
  },
  { timestamps: true },
);

// Cet index accélère la liste des pistes d'un utilisateur triées par date.
schema.index({ ownerId: 1, createdAt: -1 });
// Page Découvrir : les morceaux publics, les plus récemment publiés d'abord.
schema.index({ visibility: 1, publishedAt: -1 });

// Le plugin ajoute Track.aggregatePaginate(), utilisé par GET /api/tracks.
schema.plugin(aggregatePaginate);

/**
 * Convertit un document Mongoose en objet sûr pour le frontend.
 * L'identifiant MongoDB devient la propriété simple `id` attendue par Angular.
 */
schema.methods.toPublic = function () {
  console.debug(`[track-model] Préparation de la piste publique ${this.id}`);
  return {
    id: this.id,
    ownerId: String(this.ownerId),
    title: this.title,
    artist: this.artist,
    album: this.album,
    originalName: this.originalName,
    mimeType: this.mimeType,
    size: this.size,
    hasCover: Boolean(this.coverType),
    coverSource: this.coverSource,
    coverVersion: this.coverVersion,
    versionOf: this.versionOf ? String(this.versionOf) : undefined,
    duration: this.duration,
    visibility: this.visibility,
    ratingAvg: this.ratingAvg,
    ratingCount: this.ratingCount,
    createdAt: this.createdAt,
  };
};

/**
 * Étapes d'agrégation qui donnent à une liste la même forme que toPublic().
 * aggregate() ignore les `select: false` du schéma : tout nouveau champ privé doit être ajouté ici.
 */
export const PUBLIC_TRACK_STAGES = [
  { $addFields: { hasCover: { $cond: [{ $ifNull: ["$coverType", false] }, true, false] } } },
  { $project: { storedName: 0, coverName: 0, coverType: 0, peaks: 0, sharedWith: 0 } },
];

/** Dans le résultat d'une agrégation, `_id` devient `id`. */
export const withPublicId = ({ _id, ...track }) => ({ ...track, id: String(_id) });

export const Track = mongoose.model("Track", schema);
