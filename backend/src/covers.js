import { Track } from "./models/Track.js";
import { findReadableTrack } from "./access.js";
import { cleanText, lookupCover, saveCoverBuffer } from "./metadata.js";
import { putImage, removeUpload, sendImage, swapImage, UPLOADS } from "./uploads.js";

const ownTrack = (req) =>
  Track.findOne({ _id: req.params.id, ownerId: req.auth.sub }).select("+coverName");

/** Le numéro de version dit au front qu'il doit recharger l'image. */
const nextVersion = (track) => (track.coverVersion ?? 0) + 1;

export function registerCoverRoutes(app, auth) {
  /** Ajoute ou remplace l'image de couverture d'une de mes pistes. */
  app.put(
    "/api/tracks/:id/cover",
    auth,
    putImage({
      field: "cover",
      nameKey: "coverName",
      find: ownTrack,
      notFound: "Musique inconnue",
      changes: (file, track) => ({
        coverName: file.filename,
        coverType: file.mimetype,
        coverSource: "upload",
        coverVersion: nextVersion(track),
      }),
    }),
  );

  /**
   * Cherche une pochette sur le Web (MusicBrainz + Cover Art Archive) et l'enregistre.
   * Corps JSON facultatif { artist, title } pour corriger la recherche ; sinon les
   * métadonnées de la piste sont utilisées. L'artiste corrigé est gardé sur la piste.
   */
  app.post("/api/tracks/:id/cover/lookup", auth, async (req, res) => {
    const track = await ownTrack(req);
    if (!track) {
      console.warn(`[covers] Recherche sur une piste introuvable ou interdite : ${req.params.id}`);
      return res.status(404).json({ message: "Musique inconnue" });
    }

    const artist = cleanText(req.body?.artist) || track.artist;
    const title = cleanText(req.body?.title) || track.title;
    if (!artist || !title) {
      return res.status(400).json({ message: "Artiste et titre requis pour chercher une pochette" });
    }

    let found;
    try {
      found = await lookupCover(artist, title);
    } catch (error) {
      // Service externe en panne ou trop lent : ce n'est pas une erreur du client.
      console.error("[covers] Service de pochettes indisponible", error);
      return res.status(502).json({ message: "Le service de pochettes ne répond pas, réessayez plus tard" });
    }
    if (!found) {
      return res.status(404).json({ message: `Aucune pochette trouvée pour « ${title} » de ${artist}` });
    }

    const saved = await saveCoverBuffer(found.buffer, UPLOADS);
    if (!saved) return res.status(502).json({ message: "La pochette reçue n'est pas une image valide" });

    try {
      await swapImage(track, "coverName", {
        ...saved,
        coverSource: "web",
        coverVersion: nextVersion(track),
        artist,
      });
    } catch (error) {
      await removeUpload(saved.coverName);
      throw error;
    }
    console.log(`[covers] Pochette Web enregistrée pour ${track.id}`);
    res.json(track.toPublic());
  });

  /** Envoie l'image de couverture à qui a le droit de lire la piste. */
  app.get("/api/tracks/:id/cover", auth, async (req, res, next) => {
    const track = await findReadableTrack(req.params.id, req.auth.sub, "+coverName");
    if (!track?.coverName) {
      console.warn(`[covers] Couverture introuvable ou interdite : ${req.params.id}`);
      return res.status(404).json({ message: "Couverture inconnue" });
    }
    sendImage(res, next, track.coverName, track.coverType);
  });
}
