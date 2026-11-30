import mongoose from "mongoose";
import { PUBLIC_TRACK_STAGES, Track, withPublicId } from "./models/Track.js";
import { User } from "./models/User.js";
import { Friendship, pairKey } from "./models/Friendship.js";
import { Rating } from "./models/Rating.js";
import { Comment, COMMENT_MAX_LENGTH } from "./models/Comment.js";
import { Activity } from "./models/Activity.js";
import { canRead, findReadableTrack, friendIds } from "./access.js";
import { containsFilter, pageParams } from "./query.js";

const FEED_SIZE = 30;

const notFound = (res, message = "Musique inconnue") => res.status(404).json({ message });
const badRequest = (res, message) => res.status(400).json({ message });

/** Noms publics d'une liste d'utilisateurs : { id -> nom }. Les emails ne sortent pas d'ici. */
async function namesOf(ids) {
  const users = await User.find({ _id: { $in: ids } }).select("name");
  return Object.fromEntries(users.map((u) => [String(u._id), u.name]));
}

/** Recalcule la moyenne gardée sur la piste, pour pouvoir trier sans relire toutes les notes. */
async function refreshRating(trackId) {
  const [stats] = await Rating.aggregate([
    { $match: { trackId: new mongoose.Types.ObjectId(String(trackId)) } },
    { $group: { _id: null, avg: { $avg: "$value" }, count: { $sum: 1 } } },
  ]);
  const summary = {
    ratingAvg: stats ? Math.round(stats.avg * 10) / 10 : 0,
    ratingCount: stats?.count ?? 0,
  };
  await Track.updateOne({ _id: trackId }, summary);
  return summary;
}

/** Une seule ligne d'activité par (auteur, piste, type) : pas de spam si on change sa note. */
function recordActivity(actorId, trackId, type, value) {
  return Activity.updateOne({ actorId, trackId, type }, { $set: { value } }, { upsert: true });
}

/** Routes de partage, de notes, de commentaires, d'amis et d'activité. */
export function registerSocialRoutes(app, auth) {
  /** Morceaux publics (scope=public) ou partagés avec moi par un ami (scope=shared). */
  app.get("/api/discover", auth, async (req, res) => {
    const { page, limit } = pageParams(req.query, 12, 20);
    const search = containsFilter(req.query.q);
    const sort = req.query.sort === "top"
      ? { ratingAvg: -1, ratingCount: -1, createdAt: -1 }
      : { publishedAt: -1, createdAt: -1 };
    const me = new mongoose.Types.ObjectId(req.auth.sub);

    const match = req.query.scope === "shared"
      ? {
          sharedWith: me,
          ownerId: { $in: (await friendIds(req.auth.sub)).map((id) => new mongoose.Types.ObjectId(id)) },
        }
      : { visibility: "public" };
    if (search) match.$or = [{ title: search }, { artist: search }];

    const aggregate = Track.aggregate([
      { $match: match },
      { $sort: sort },
      ...PUBLIC_TRACK_STAGES,
      { $lookup: { from: User.collection.name, localField: "ownerId", foreignField: "_id", as: "owner" } },
      { $addFields: { ownerName: { $first: "$owner.name" } } },
      // `owner` contient tout le document utilisateur (hash compris) : il doit disparaître ici.
      { $project: { owner: 0 } },
    ]);

    const result = await Track.aggregatePaginate(aggregate, {
      page,
      limit,
      customLabels: { docs: "items", totalDocs: "total", totalPages: "pages" },
    });
    const items = result.items.map((track) => ({
      ...withPublicId(track),
      mine: String(track.ownerId) === req.auth.sub,
    }));
    console.log(`[social] Découverte : ${items.length} piste(s) sur ${result.total}`);
    res.json({ ...result, items });
  });

  /** Public ou privé. Seul le propriétaire peut changer. */
  app.put("/api/tracks/:id/visibility", auth, async (req, res) => {
    const { visibility } = req.body || {};
    if (visibility !== "public" && visibility !== "private") {
      return badRequest(res, "Visibilité attendue : public ou private");
    }
    const track = await Track.findOne({ _id: req.params.id, ownerId: req.auth.sub });
    if (!track) return notFound(res);

    const published = visibility === "public" && track.visibility !== "public";
    track.visibility = visibility;
    if (published) track.publishedAt = new Date();
    await track.save();
    if (published) await recordActivity(req.auth.sub, track._id, "publish");
    console.log(`[social] Piste ${track.id} : ${visibility}`);
    res.json(track.toPublic());
  });

  /** Remplace la liste des amis qui ont accès à ma piste privée (liste vide = plus de partage). */
  app.put("/api/tracks/:id/shares", auth, async (req, res) => {
    const userIds = req.body?.userIds;
    if (!Array.isArray(userIds) || userIds.some((id) => typeof id !== "string")) {
      return badRequest(res, "userIds doit être une liste d'identifiants");
    }
    const track = await Track.findOne({ _id: req.params.id, ownerId: req.auth.sub });
    if (!track) return notFound(res);

    const friends = new Set(await friendIds(req.auth.sub));
    const unique = [...new Set(userIds)];
    if (unique.some((id) => !friends.has(id))) return badRequest(res, "Le partage est réservé à vos amis");

    track.sharedWith = unique;
    await track.save();
    console.log(`[social] Piste ${track.id} partagée avec ${unique.length} ami(s)`);
    res.json({ sharedWith: unique });
  });

  /** Donne ou remplace ma note (1 à 5), y compris sur ma propre musique. */
  app.put("/api/tracks/:id/rating", auth, async (req, res) => {
    const value = req.body?.value;
    if (!Number.isInteger(value) || value < 1 || value > 5) {
      return badRequest(res, "La note est un entier de 1 à 5");
    }
    const track = await findReadableTrack(req.params.id, req.auth.sub);
    if (!track) return notFound(res);
    await Rating.updateOne({ trackId: track._id, userId: req.auth.sub }, { $set: { value } }, { upsert: true });
    await recordActivity(req.auth.sub, track._id, "rate", value);
    res.json({ ...(await refreshRating(track._id)), myRating: value });
  });

  app.delete("/api/tracks/:id/rating", auth, async (req, res) => {
    const track = await findReadableTrack(req.params.id, req.auth.sub);
    if (!track) return notFound(res);
    await Rating.deleteOne({ trackId: track._id, userId: req.auth.sub });
    await Activity.deleteMany({ trackId: track._id, actorId: req.auth.sub, type: "rate" });
    res.json({ ...(await refreshRating(track._id)), myRating: null });
  });

  app.get("/api/tracks/:id/comments", auth, async (req, res) => {
    const track = await findReadableTrack(req.params.id, req.auth.sub);
    if (!track) return notFound(res);
    const comments = await Comment.find({ trackId: track._id }).sort({ createdAt: -1 }).limit(100);
    const names = await namesOf(comments.map((c) => c.authorId));
    const isOwner = String(track.ownerId) === req.auth.sub;
    res.json(comments.map((c) => ({
      id: String(c._id),
      text: c.text,
      authorName: names[String(c.authorId)] ?? "Compte supprimé",
      createdAt: c.createdAt,
      canDelete: isOwner || String(c.authorId) === req.auth.sub,
    })));
  });

  app.post("/api/tracks/:id/comments", auth, async (req, res) => {
    const text = typeof req.body?.text === "string" ? req.body.text.trim() : "";
    if (!text || text.length > COMMENT_MAX_LENGTH) {
      return badRequest(res, `Commentaire de 1 à ${COMMENT_MAX_LENGTH} caractères`);
    }
    const track = await findReadableTrack(req.params.id, req.auth.sub);
    if (!track) return notFound(res);
    const comment = await Comment.create({ trackId: track._id, authorId: req.auth.sub, text });
    await recordActivity(req.auth.sub, track._id, "comment");
    const names = await namesOf([req.auth.sub]);
    res.status(201).json({
      id: String(comment._id),
      text: comment.text,
      authorName: names[req.auth.sub],
      createdAt: comment.createdAt,
      canDelete: true,
    });
  });

  /** L'auteur du commentaire ou le propriétaire du morceau peuvent le supprimer. */
  app.delete("/api/tracks/:id/comments/:commentId", auth, async (req, res) => {
    const track = await findReadableTrack(req.params.id, req.auth.sub);
    if (!track) return notFound(res);
    const comment = await Comment.findOne({ _id: req.params.commentId, trackId: track._id });
    const allowed = comment
      && (String(comment.authorId) === req.auth.sub || String(track.ownerId) === req.auth.sub);
    if (!allowed) return notFound(res, "Commentaire inconnu");
    await Comment.deleteOne({ _id: comment._id });
    // Sans autre commentaire de cette personne, le fil ne doit plus dire qu'elle a commenté.
    const remaining = { trackId: track._id, authorId: comment.authorId };
    if (!(await Comment.exists(remaining))) {
      await Activity.deleteMany({ trackId: track._id, actorId: comment.authorId, type: "comment" });
    }
    res.status(204).end();
  });

  /** Mes amis, les invitations reçues et celles que j'ai envoyées. */
  app.get("/api/friends", auth, async (req, res) => {
    const me = req.auth.sub;
    const links = await Friendship.find({ $or: [{ from: me }, { to: me }] }).sort({ createdAt: -1 });
    const other = (l) => String(String(l.from) === me ? l.to : l.from);
    const names = await namesOf(links.map(other));
    const view = (l) => ({ id: String(l._id), userId: other(l), name: names[other(l)] ?? "Compte supprimé" });
    res.json({
      friends: links.filter((l) => l.status === "accepted").map(view),
      incoming: links.filter((l) => l.status === "pending" && String(l.to) === me).map(view),
      outgoing: links.filter((l) => l.status === "pending" && String(l.from) === me).map(view),
    });
  });

  /** Invite par email. Si l'autre m'avait déjà invité, son invitation est acceptée. */
  app.post("/api/friends", auth, async (req, res) => {
    const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    if (!email) return badRequest(res, "Email requis");
    const target = await User.findOne({ email });
    if (!target) return notFound(res, "Aucun compte avec cet email");
    if (String(target._id) === req.auth.sub) return badRequest(res, "Vous ne pouvez pas vous inviter");

    const pair = pairKey(req.auth.sub, target._id);
    const existing = await Friendship.findOne({ pair });
    if (existing?.status === "pending" && String(existing.to) === req.auth.sub) {
      existing.status = "accepted";
      await existing.save();
      return res.json({ status: "accepted", name: target.name });
    }
    if (existing) return res.status(409).json({ message: "Invitation déjà envoyée ou déjà amis" });

    await Friendship.create({ from: req.auth.sub, to: target._id, pair });
    res.status(201).json({ status: "pending", name: target.name });
  });

  /** Seul le destinataire peut accepter. */
  app.put("/api/friends/:id/accept", auth, async (req, res) => {
    const link = await Friendship.findOne({ _id: req.params.id, to: req.auth.sub, status: "pending" });
    if (!link) return notFound(res, "Invitation inconnue");
    link.status = "accepted";
    await link.save();
    res.json({ status: "accepted" });
  });

  /** Refuse, annule ou retire un ami. Les partages entre les deux sont coupés. */
  app.delete("/api/friends/:id", auth, async (req, res) => {
    const me = req.auth.sub;
    const link = await Friendship.findOneAndDelete({ _id: req.params.id, $or: [{ from: me }, { to: me }] });
    if (!link) return notFound(res, "Relation inconnue");
    await Track.updateMany({ ownerId: link.from }, { $pull: { sharedWith: link.to } });
    await Track.updateMany({ ownerId: link.to }, { $pull: { sharedWith: link.from } });
    res.status(204).end();
  });

  /** Fil des amis, limité aux morceaux que j'ai le droit de voir. */
  app.get("/api/activity", auth, async (req, res) => {
    const friends = await friendIds(req.auth.sub);
    const activities = await Activity.find({ actorId: { $in: friends } })
      .sort({ updatedAt: -1 })
      .limit(FEED_SIZE * 2);
    const tracks = await Track.find({ _id: { $in: activities.map((a) => a.trackId) } }).select("+sharedWith");
    const friendSet = new Set(friends);
    const readable = new Map(
      tracks
        .filter((t) => canRead(t, req.auth.sub, friendSet.has(String(t.ownerId))))
        .map((t) => [String(t._id), t]),
    );
    const names = await namesOf(activities.map((a) => a.actorId));
    res.json(
      activities
        .filter((a) => readable.has(String(a.trackId)))
        .slice(0, FEED_SIZE)
        .map((a) => ({
          id: String(a._id),
          type: a.type,
          value: a.value,
          actorName: names[String(a.actorId)],
          trackId: String(a.trackId),
          trackTitle: readable.get(String(a.trackId)).title,
          date: a.updatedAt,
        })),
    );
  });
}
