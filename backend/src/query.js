/** Lecture des paramètres d'URL communs aux listes. */

/** Page (à partir de 1) et taille de page, bornée par `max`. */
export function pageParams(query, defaultLimit, max) {
  return {
    page: Math.max(1, Number.parseInt(query.page, 10) || 1),
    limit: Math.min(max, Math.max(1, Number.parseInt(query.limit, 10) || defaultLimit)),
  };
}

/**
 * Filtre « contient » à partir d'une saisie, ou null si elle est vide. Les caractères spéciaux sont
 * échappés : la saisie est cherchée telle quelle, jamais comme une expression régulière.
 */
export function containsFilter(value, maxLength = 100) {
  const text = typeof value === "string" ? value.trim().slice(0, maxLength) : "";
  return text ? { $regex: text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" } : null;
}
