import { Friendship, pairKey } from "./models/Friendship.js";
import { Track } from "./models/Track.js";

/** Les deux utilisateurs ont-ils une amitié acceptée ? */
export async function areFriends(a, b) {
  return Boolean(await Friendship.exists({ pair: pairKey(a, b), status: "accepted" }));
}

/** Ids (chaînes) des amis acceptés d'un utilisateur. */
export async function friendIds(userId) {
  const links = await Friendship.find({ status: "accepted", $or: [{ from: userId }, { to: userId }] });
  return links.map((l) => String(String(l.from) === String(userId) ? l.to : l.from));
}

/**
 * Règle de lecture, la seule de l'application :
 * propriétaire, ou morceau public, ou partagé avec moi par quelqu'un qui est encore mon ami.
 */
export function canRead(track, userId, isFriend) {
  if (String(track.ownerId) === String(userId)) return true;
  if (track.visibility === "public") return true;
  return isFriend && (track.sharedWith ?? []).some((id) => String(id) === String(userId));
}

/**
 * Charge une piste si l'utilisateur a le droit de la lire, sinon null.
 * « Inconnue » et « interdite » donnent le même résultat : on ne révèle pas son existence.
 */
export async function findReadableTrack(trackId, userId, select = "") {
  const track = await Track.findById(trackId).select(`+sharedWith ${select}`.trim());
  if (!track) return null;
  if (canRead(track, userId, false)) return track;
  return canRead(track, userId, await areFriends(track.ownerId, userId)) ? track : null;
}
