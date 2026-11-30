# Contrat HTTP - TP1

Base : `/api`. Sauf inscription et connexion, envoyer `Authorization: Bearer <token>`.

Le contrat HTTP ne dépend pas du choix de persistance : le backend fourni utilise Mongoose et MongoDB. MongoDB conserve les utilisateurs et métadonnées ; les octets des fichiers audio restent sur le disque du serveur.

| Méthode | Route | Requête | Réponse principale |
|---|---|---|---|
| GET | `/health` | - | `{ "status": "ok" }` |
| POST | `/auth/register` | `{name,email,password}` | `201 {token,user}` |
| POST | `/auth/login` | `{email,password}` | `200 {token,user}` |
| GET | `/users/me` | JWT | `200 User` |
| PUT | `/users/me` | `{name}` + JWT | `200 User` |
| GET | `/tracks?page=1&limit=5` | JWT | `Page<Track>` |
| POST | `/tracks` | multipart : `audio`, `title` | `201 Track` |
| GET | `/tracks/:id` | JWT | `200 TrackDetail` (pages morceau et studio) |
| GET | `/tracks/:id/audio` | JWT | flux audio |
| DELETE | `/tracks/:id` | JWT | `204` (bonus, supprime aussi la couverture) |
| PUT | `/tracks/:id/cover` | multipart : `cover` + JWT | `200 Track` (avancé) |
| GET | `/tracks/:id/cover` | JWT | image (avancé) |
| POST | `/tracks/:id/cover/lookup` | `{artist?,title?}` + JWT | `200 Track` (avancé, recherche Web) |

`GET /tracks` : paramètres de requête `page` (entier ≥ 1, défaut 1), `limit` (entier entre 1 et 20, défaut 5) et `q` (optionnel, texte de 100 caractères maximum : ne garde que les pistes dont le titre contient ce texte, sans tenir compte des majuscules ; `total` et `pages` sont calculés sur les pistes filtrées), JWT obligatoire, seules les pistes de l'utilisateur connecté sont renvoyées, triées de la plus récente à la plus ancienne. Erreurs : `401` sans JWT valide.

`Page<Track>` (pagination faite avec le plugin `mongoose-aggregate-paginate-v2`) contient :

```json
{
  "items": [Track],
  "total": 6,
  "limit": 5,
  "page": 2,
  "pages": 2,
  "pagingCounter": 6,
  "hasPrevPage": true,
  "hasNextPage": false,
  "prevPage": 1,
  "nextPage": null
}
```

`pages` vaut au moins 1 même sans piste, `pagingCounter` est le numéro de la première piste de la page, et `prevPage` / `nextPage` valent `null` aux bornes. Formats acceptés : MP3, WAV, OGG et M4A, 25 Mo maximum.

Chaque `Track` contient aussi `hasCover` (booléen) : `true` si la piste a une image de couverture. Le nom du fichier sur le disque n'est jamais renvoyé. Champs facultatifs : `artist` et `album` (texte, 200 caractères maximum), et `coverSource` qui vaut `"upload"` (image envoyée à la main), `"id3"` (pochette intégrée au fichier audio) ou `"web"` (trouvée sur Cover Art Archive, le front affiche alors le crédit).

`POST /tracks` lit aussi les tags du fichier audio (ID3v1, ID3v2.2 à 2.4) : le titre vient du champ `title` s'il est rempli, sinon du tag, sinon du nom du fichier ; `artist` et `album` viennent des tags, ou d'un nom de fichier de la forme `Artiste - Titre.mp3`. Si le fichier contient une pochette, elle est enregistrée comme couverture (`coverSource: "id3"`) avec les mêmes règles qu'un `PUT /tracks/:id/cover` (JPEG, PNG ou WebP vérifié par signature, mais 10 Mo maximum car les images intégrées sont souvent grandes) ; une pochette refusée est simplement ignorée. Des tags illisibles ne font jamais échouer l'upload. Le contrat de la requête et des erreurs ne change pas.

`PUT /tracks/:id/cover` (image de couverture) : JWT obligatoire, corps `multipart/form-data` avec un seul champ fichier `cover`. Formats acceptés : JPEG, PNG et WebP (pas de SVG), 2 Mo maximum, et le contenu du fichier doit vraiment correspondre au format annoncé. Si la piste a déjà une couverture, elle est remplacée et l'ancien fichier est supprimé. Réponses : `200 Track` avec `hasCover: true` ; `400` si l'image manque, a un format refusé, est trop grosse ou n'est pas une vraie image ; `401` sans JWT valide ; `404` si la piste n'existe pas ou appartient à un autre utilisateur.

`POST /tracks/:id/cover/lookup` (recherche de pochette sur le Web) : JWT obligatoire, corps JSON facultatif `{ "artist": "…", "title": "…" }` pour corriger la recherche (sinon l'artiste et le titre de la piste sont utilisés). Le serveur cherche le morceau sur MusicBrainz (`musicbrainz.org/ws/2/recording`, avec un User-Agent et au plus une requête par seconde comme le demande le service), garde les résultats avec un score d'au moins 80, puis télécharge la pochette de face en 250 px sur Cover Art Archive (`coverartarchive.org/release/:mbid/front-250`). L'image est vérifiée comme un upload, remplace l'ancienne couverture, et l'artiste utilisé est gardé sur la piste. Réponses : `200 Track` avec `hasCover: true` et `coverSource: "web"` ; `400` si l'artiste ou le titre manque ; `401` sans JWT valide ; `404` si la piste n'existe pas, appartient à un autre utilisateur, ou si aucune pochette n'est trouvée ; `502` si le service externe ne répond pas ou renvoie autre chose qu'une image.

`GET /tracks/:id/cover` : JWT obligatoire. Réponses : `200` avec l'image et son `Content-Type` (plus `X-Content-Type-Options: nosniff`) ; `401` sans JWT valide ; `404` si la piste n'a pas de couverture, n'existe pas ou appartient à un autre utilisateur.

Erreurs courantes : `400` validation, `401` authentification, `404` ressource, `409` email déjà utilisé, `502` service externe indisponible.

## Projet, page studio

`POST /tracks` calcule aussi la forme d'onde du fichier avec ffmpeg (paquet `ffmpeg-static`, rien à installer). Elle est enregistrée sur la piste avec sa durée. Comme pour les tags, un calcul impossible ne fait jamais échouer l'upload. Chaque `Track` contient donc aussi `duration` (en secondes, facultatif).

`GET /tracks/:id` renvoie la piste avec les mêmes champs que la liste, plus `peaks`, un tableau de 800 nombres entre 0 et 1 (le pic de chaque tranche du morceau). Il est vide si la forme d'onde n'a pas pu être calculée. La liste paginée ne renvoie jamais `peaks` pour rester légère. Réponses : `200` ; `401` sans JWT valide ; `404` si la piste n'existe pas ou appartient à un autre utilisateur.

Pour les pistes envoyées avant cette version, `npm run peaks` (dans `backend/`) calcule les formes d'onde manquantes.

## Projet, partage et notes

Cette section **remplace** les mentions « propriétaire uniquement » écrites plus haut pour les routes de lecture.

### Qui peut lire un morceau

`GET /tracks/:id`, `/tracks/:id/audio`, `/tracks/:id/cover` et les routes de notes et commentaires sont ouvertes au propriétaire, à tout utilisateur connecté si le morceau est public, et aux amis avec qui il est partagé tant que l'amitié existe. Sinon la réponse est `404`, comme pour un morceau inexistant. La suppression, la couverture (envoi et recherche), la visibilité et le partage restent réservés au propriétaire. `GET /tracks` ne renvoie toujours que mes morceaux.

Chaque `Track` contient aussi `visibility` (`"private"` par défaut ou `"public"`), `ratingAvg` (0 sans note, une décimale) et `ratingCount`. `TrackDetail` ajoute `peaks`, `mine` (booléen), `ownerName`, `myRating` (1 à 5 ou `null`) et, pour le propriétaire seulement, `sharedWith` (ids des amis).

### Routes ajoutées (JWT obligatoire partout, `401` sinon)

| Méthode | Route | Requête | Réponse | Erreurs |
|---|---|---|---|---|
| GET | `/discover` | `page`, `limit` (1 à 20, défaut 12), `q`, `scope`, `sort` | `200 Page<Track>` avec `ownerName` et `mine` | |
| PUT | `/tracks/:id/visibility` | `{visibility}` | `200 Track` | `400`, `404` |
| PUT | `/tracks/:id/shares` | `{userIds: []}` | `200 {sharedWith}` | `400` (pas un ami), `404` |
| PUT | `/tracks/:id/rating` | `{value}` entier de 1 à 5 | `200 {ratingAvg,ratingCount,myRating}` | `400`, `404` |
| DELETE | `/tracks/:id/rating` | | `200 {ratingAvg,ratingCount,myRating:null}` | `404` |
| GET | `/tracks/:id/comments` | | `200 Comment[]`, les 100 derniers | `404` |
| POST | `/tracks/:id/comments` | `{text}` de 1 à 500 caractères | `201 Comment` | `400`, `404` |
| DELETE | `/tracks/:id/comments/:commentId` | | `204` (auteur ou propriétaire) | `404` |
| GET | `/friends` | | `200 {friends,incoming,outgoing}` de `{id,userId,name}` | |
| POST | `/friends` | `{email}` | `201 {status:"pending",name}`, ou `200` `accepted` si l'autre m'avait invité | `400`, `404`, `409` |
| PUT | `/friends/:id/accept` | | `200` (destinataire seulement) | `404` |
| DELETE | `/friends/:id` | | `204`, refuse, annule ou retire, et coupe les partages | `404` |
| GET | `/activity` | | `200 Activity[]`, 30 au maximum | |

`GET /discover` : `scope=public` (défaut) donne tous les morceaux publics, `scope=shared` ceux qu'un ami partage avec moi. `sort=recent` (défaut) ou `sort=top` (meilleure moyenne puis nombre de notes). `q` cherche dans le titre et l'artiste.

`Comment` : `{id, text, authorName, createdAt, canDelete}`. `Activity` : `{id, type: "publish"|"rate"|"comment", value, actorName, trackId, trackTitle, date}`, uniquement mes amis et les morceaux que j'ai le droit de lire. Les emails des autres utilisateurs ne sont jamais renvoyés.

## Projet, profil et favoris

JWT obligatoire. `User` contient aussi `bio` (300 caractères maximum), et `PUT /users/me` accepte `{name, bio}` (`bio` facultative).

| Méthode | Route | Requête | Réponse | Erreurs |
|---|---|---|---|---|
| GET | `/favorites` | | `200` liste d'ids de mes morceaux favoris | |
| PUT | `/tracks/:id/favorite` | | `204` | `404` (illisible) |
| DELETE | `/tracks/:id/favorite` | | `204`, retire aussi de la une | |
| PUT | `/users/me/top` | `{trackIds}`, 4 au maximum, tous favoris | `200 {top}` | `400` |
| GET | `/users/:id/profile` (ou `me`) | | `200 Profile` | `404` |

`Profile` : `{id, name, bio, createdAt, mine, stats: {tracks, ratings, comments, friends}, top: Track[], favorites: Track[], tracks: Track[], recent: [{track, date, review}]}`. Un profil est visible par tous les inscrits et ne contient jamais l'email. Les morceaux qu'on n'a pas le droit de lire en sont retirés.

## Projet, photo et confidentialité du profil

`User` contient aussi `hasAvatar` et `profileVisibility` (`"public"` par défaut ou `"friends"`), que `PUT /users/me` accepte (`400` pour une autre valeur).

| Méthode | Route | Requête | Réponse | Erreurs |
|---|---|---|---|---|
| PUT | `/users/me/avatar` | multipart, champ `avatar`, JPEG, PNG ou WebP de 2 Mo maximum | `200 User` | `400` |
| GET | `/users/:id/avatar` | | image | `404` |

`Profile` contient aussi `hasAvatar`, `visibility` et `restricted`. Pour un profil réservé aux amis consulté par quelqu'un d'autre, `restricted` vaut `true` et seuls le nom, la date d'inscription et la photo sont donnés. Le nom reste affiché sur les morceaux publics et les commentaires.

## Membres

| Méthode | Route | Requête | Réponse | Erreurs |
|---|---|---|---|---|
| GET | `/users` | `q` (partie du nom, 50 caractères maximum), `page` (1), `limit` (24, 48 maximum), JWT obligatoire | `200 { items: [{ id, name, hasAvatar, mine }], total, page, pages }` triés par nom | `401` |

Aucun email n'est renvoyé.

## Projet, avis du propriétaire et carnet du profil

Le propriétaire peut noter sa propre musique (la route de note ne répond plus `403`) et cette note compte dans la moyenne. Dans `Profile`, `recent` contient une ligne par musique notée ou commentée.

Chaque musique de `Profile.top` et chaque ligne de `Profile.recent` (`{track, date, review}`) contient `review: {value, comments}`, la note (`0` sans note) et les commentaires de la personne dont on consulte le profil. `stats.tracks` compte toutes ses musiques publiques, même si `tracks` n'en renvoie que 24.

`Track.coverVersion` (nombre) augmente à chaque remplacement de la pochette, le front s'en sert pour la recharger. Supprimer son dernier commentaire sur une musique retire aussi la ligne « a commenté » du fil d'activité. Une image manquante renvoie `400 {"message":"Image requise"}` pour la pochette comme pour la photo.

## Versions du studio

`POST /tracks/:id/versions` : JWT obligatoire, `multipart/form-data` avec le fichier `audio` (WAV, 120 Mo maximum) et le texte facultatif `title`. La piste `:id` doit m'appartenir. Le serveur convertit le WAV en MP3 et crée une piste privée avec le même artiste, une copie de la pochette et `versionOf`. Réponses : `201 Track` ; `400` si le fichier manque, n'est pas un WAV lisible ou dépasse la limite ; `401` sans JWT ; `404` si la piste n'existe pas ou n'est pas à moi.

`Track.versionOf` est l'identifiant de l'originale. `GET /tracks/:id` ajoute `original: {id, title}` seulement si l'originale existe encore et que j'ai le droit de la lire.
