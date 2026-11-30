import { Track } from "./models/Track.js";
import { User } from "./models/User.js";
import { Rating } from "./models/Rating.js";
import { Comment } from "./models/Comment.js";
import { Friendship } from "./models/Friendship.js";
import { areFriends, canRead, findReadableTrack, friendIds } from "./access.js";
import { containsFilter, pageParams } from "./query.js";
import { putImage, sendImage } from "./uploads.js";

export const TOP_SIZE = 4;
const RECENT_SIZE = 12;
const MEMBERS_LIMIT = 48;

/**
 * Charge des pistes par id et ne garde que celles que `viewerId` a le droit de lire.
 * Renvoie une fonction qui les redonne dans l'ordre demandé : une seule requête pour
 * toutes les listes d'un profil. Un favori devenu privé disparaît donc pour les autres.
 */
async function readableTracks(ids, viewerId) {
  const [tracks, friends] = await Promise.all([
    Track.find({ _id: { $in: ids } }).select("+sharedWith"),
    friendIds(viewerId),
  ]);
  const friendSet = new Set(friends);
  const owners = await User.find({ _id: { $in: tracks.map((t) => t.ownerId) } }).select("name");
  const names = Object.fromEntries(owners.map((u) => [String(u._id), u.name]));
  const byId = new Map(
    tracks
      .filter((t) => canRead(t, viewerId, friendSet.has(String(t.ownerId))))
      .map((t) => [
        String(t._id),
        { ...t.toPublic(), ownerName: names[String(t.ownerId)], mine: String(t.ownerId) === viewerId },
      ]),
  );
  return (wanted) => wanted.map((id) => byId.get(String(id))).filter(Boolean);
}

/**
 * Regroupe les notes et les commentaires (les plus récents d'abord) d'une personne par musique :
 * `{ value, comments, date }`, avec `value` à 0 quand elle n'a fait que commenter.
 */
export function groupReviews(ratings, comments) {
  const reviews = new Map();
  const at = (trackId, date) => {
    const key = String(trackId);
    const review = reviews.get(key) ?? { value: 0, comments: [], date };
    if (date > review.date) review.date = date;
    reviews.set(key, review);
    return review;
  };
  for (const r of ratings) at(r.trackId, r.updatedAt).value = r.value;
  for (const c of comments) at(c.trackId, c.createdAt).comments.push(c.text);
  return reviews;
}

/** Les musiques sur lesquelles la personne s'est exprimée en dernier. */
async function latestReviewedIds(userId) {
  const [ratings, comments] = await Promise.all([
    Rating.find({ userId }).sort({ updatedAt: -1 }).limit(RECENT_SIZE),
    Comment.find({ authorId: userId }).sort({ createdAt: -1 }).limit(RECENT_SIZE * 3),
  ]);
  return [...groupReviews(ratings, comments)]
    .sort(([, a], [, b]) => b.date - a.date)
    .slice(0, RECENT_SIZE)
    .map(([trackId]) => trackId);
}

/** Tout ce que la personne a dit de ces musiques, même il y a longtemps. */
async function reviewsOf(userId, trackIds) {
  const [ratings, comments] = await Promise.all([
    Rating.find({ userId, trackId: { $in: trackIds } }),
    Comment.find({ authorId: userId, trackId: { $in: trackIds } }).sort({ createdAt: -1 }),
  ]);
  return groupReviews(ratings, comments);
}

/** Favoris, disques à la une et profils. */
export function registerProfileRoutes(app, auth) {
  /** Annuaire des inscrits, avec recherche par nom. Ni email ni présentation. */
  app.get("/api/users", auth, async (req, res) => {
    const { page, limit } = pageParams(req.query, 24, MEMBERS_LIMIT);
    const name = containsFilter(req.query.q, 50);
    const filter = name ? { name } : {};

    const [users, total] = await Promise.all([
      User.find(filter)
        .select("name avatarType")
        .sort({ name: 1, _id: 1 })
        .skip((page - 1) * limit)
        .limit(limit),
      User.countDocuments(filter),
    ]);
    res.json({
      items: users.map((u) => ({
        id: String(u._id),
        name: u.name,
        hasAvatar: Boolean(u.avatarType),
        mine: String(u._id) === req.auth.sub,
      })),
      total,
      page,
      pages: Math.max(1, Math.ceil(total / limit)),
    });
  });

  /** Ajoute ou remplace ma photo de profil, avec les mêmes contrôles qu'une pochette. */
  app.put(
    "/api/users/me/avatar",
    auth,
    putImage({
      field: "avatar",
      nameKey: "avatarName",
      find: (req) => User.findById(req.auth.sub).select("+avatarName"),
      notFound: "Utilisateur inconnu",
      changes: (file) => ({ avatarName: file.filename, avatarType: file.mimetype }),
    }),
  );

  /** Photo de profil, visible par tous les inscrits comme le nom. */
  app.get("/api/users/:id/avatar", auth, async (req, res, next) => {
    const user = await User.findById(req.params.id).select("+avatarName");
    if (!user?.avatarName) return res.status(404).json({ message: "Pas de photo" });
    sendImage(res, next, user.avatarName, user.avatarType);
  });

  app.get("/api/favorites", auth, async (req, res) => {
    const user = await User.findById(req.auth.sub).select("favorites");
    res.json((user?.favorites ?? []).map(String));
  });

  app.put("/api/tracks/:id/favorite", auth, async (req, res) => {
    const track = await findReadableTrack(req.params.id, req.auth.sub);
    if (!track) return res.status(404).json({ message: "Musique inconnue" });
    await User.updateOne({ _id: req.auth.sub }, { $addToSet: { favorites: track._id } });
    res.status(204).end();
  });

  // Pas de contrôle de lecture : on doit pouvoir retirer un morceau devenu privé.
  app.delete("/api/tracks/:id/favorite", auth, async (req, res) => {
    await User.updateOne(
      { _id: req.auth.sub },
      { $pull: { favorites: req.params.id, topTracks: req.params.id } },
    );
    res.status(204).end();
  });

  /** Les disques mis à la une du profil : 4 au maximum, choisis parmi mes favoris. */
  app.put("/api/users/me/top", auth, async (req, res) => {
    const ids = req.body?.trackIds;
    if (!Array.isArray(ids) || ids.length > TOP_SIZE || ids.some((id) => typeof id !== "string")) {
      return res.status(400).json({ message: `Choisissez ${TOP_SIZE} musiques au maximum` });
    }
    const user = await User.findById(req.auth.sub).select("favorites");
    if (!user) return res.status(404).json({ message: "Utilisateur inconnu" });
    const favorites = new Set(user.favorites.map(String));
    const unique = [...new Set(ids)];
    if (unique.some((id) => !favorites.has(id))) {
      return res.status(400).json({ message: "Un disque à la une doit être dans vos favoris" });
    }
    await User.updateOne({ _id: req.auth.sub }, { $set: { topTracks: unique } });
    res.json({ top: unique });
  });

  /** Profil visible par tous les inscrits. `me` désigne mon propre profil. Jamais d'email. */
  app.get("/api/users/:id/profile", auth, async (req, res) => {
    const viewer = req.auth.sub;
    const id = req.params.id === "me" ? viewer : req.params.id;
    const user = await User.findById(id).select(
      "name bio createdAt favorites topTracks profileVisibility avatarType",
    );
    if (!user) return res.status(404).json({ message: "Profil inconnu" });

    const header = {
      id: String(user._id),
      name: user.name,
      createdAt: user.createdAt,
      mine: String(user._id) === viewer,
      hasAvatar: Boolean(user.avatarType),
      visibility: user.profileVisibility ?? "public",
    };
    // Profil réservé aux amis : les autres ne reçoivent que le nom et la photo.
    if (!header.mine && header.visibility === "friends" && !(await areFriends(viewer, header.id))) {
      return res.json({
        ...header,
        restricted: true,
        bio: "",
        stats: { tracks: 0, ratings: 0, comments: 0, friends: 0 },
        top: [],
        favorites: [],
        tracks: [],
        recent: [],
      });
    }

    const [published, publishedCount, recentIds, ratingCount, commentCount, friendCount] = await Promise.all([
      Track.find({ ownerId: id, visibility: "public" }).sort({ publishedAt: -1 }).limit(24).select("_id"),
      Track.countDocuments({ ownerId: id, visibility: "public" }),
      latestReviewedIds(id),
      Rating.countDocuments({ userId: id }),
      Comment.countDocuments({ authorId: id }),
      Friendship.countDocuments({ status: "accepted", $or: [{ from: id }, { to: id }] }),
    ]);

    const lists = {
      top: user.topTracks ?? [],
      favorites: [...(user.favorites ?? [])].reverse(),
      tracks: published.map((t) => t._id),
      recent: recentIds,
    };
    const pick = await readableTracks(Object.values(lists).flat(), viewer);
    const top = pick(lists.top);
    const reviews = await reviewsOf(id, [...top.map((t) => t.id), ...recentIds]);
    const reviewOf = (track) => {
      const { value = 0, comments = [] } = reviews.get(track.id) ?? {};
      return { value, comments };
    };

    res.json({
      ...header,
      restricted: false,
      bio: user.bio ?? "",
      stats: { tracks: publishedCount, ratings: ratingCount, comments: commentCount, friends: friendCount },
      top: top.map((track) => ({ ...track, review: reviewOf(track) })),
      favorites: pick(lists.favorites),
      tracks: pick(lists.tracks),
      recent: pick(recentIds)
        .filter((track) => reviews.has(track.id))
        .map((track) => ({ track, date: reviews.get(track.id).date, review: reviewOf(track) })),
    });
  });
}
