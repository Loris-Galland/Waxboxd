import mongoose from "mongoose";
import bcrypt from "bcryptjs";

/*
 * Un schéma Mongoose décrit la forme des documents MongoDB et leurs règles de
 * validation. `timestamps` ajoute automatiquement createdAt et updatedAt.
 */
const schema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 2 },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    // Profil : courte présentation, morceaux favoris et ceux mis à la une.
    bio: { type: String, trim: true, maxlength: 300, default: "" },
    favorites: [{ type: mongoose.Schema.Types.ObjectId, ref: "Track" }],
    topTracks: [{ type: mongoose.Schema.Types.ObjectId, ref: "Track" }],
    // Qui peut voir le détail du profil (le nom et la photo restent visibles de tous les inscrits).
    profileVisibility: { type: String, enum: ["public", "friends"], default: "public" },
    // Photo de profil : même principe que les pochettes, le nom sur le disque n'est jamais exposé.
    avatarName: { type: String, select: false },
    avatarType: { type: String },
    // select:false empêche de renvoyer le hash par défaut dans les requêtes.
    passwordHash: { type: String, required: true, select: false },
  },
  { timestamps: true },
);

/**
 * Virtual property : `password` n'est pas stocké dans MongoDB.
 * Le setter conserve temporairement le mot de passe en mémoire pour que le
 * hook pre('validate') puisse le hacher avant la sauvegarde.
 */
schema.virtual("password").set(function (value) {
  this._plainPassword = value;
});

/**
 * Hook exécuté avant la validation d'un nouvel utilisateur.
 * bcrypt transforme le mot de passe en hash irréversible ; le mot de passe
 * original ne doit jamais être écrit dans la base ni dans les logs.
 */
schema.pre("validate", async function () {
  if (this.isNew && this._plainPassword) {
    console.debug(`[user-model] Hachage du mot de passe pour ${this.email}`);
    this.passwordHash = await bcrypt.hash(this._plainPassword, 10);
  }
});

/** Compare un mot de passe reçu avec le hash stocké. */
schema.methods.verifyPassword = function (value) {
  console.debug(`[user-model] Vérification du mot de passe pour ${this.email}`);
  return bcrypt.compare(value, this.passwordHash);
};

/** Retourne uniquement les champs qu'une réponse HTTP peut exposer. */
schema.methods.toPublic = function () {
  return {
    id: this.id,
    name: this.name,
    email: this.email,
    bio: this.bio,
    profileVisibility: this.profileVisibility,
    hasAvatar: Boolean(this.avatarType),
    createdAt: this.createdAt,
  };
};

export const User = mongoose.model("User", schema);
