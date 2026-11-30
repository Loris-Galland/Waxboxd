# Waxboxd

Waxboxd est un site pour partager sa musique, noter celle des autres et en discuter. Chaque membre a un profil avec ses favoris et ses avis, un peu comme sur Letterboxd mais pour la musique. L'écran est organisé comme Spotify, avec le menu à gauche et le lecteur en bas.

C'est un projet de programmation web réalisé en M1 MIAGE.

En arrivant sur le site, on se connecte ou on crée un compte.

![Page de connexion de Waxboxd](docs/screenshots/connexion.jpg)

## Démonstration

Une vidéo de 3 minutes 36 fait le tour du site, du premier clic au studio. Elle est [sur YouTube](https://youtu.be/ZG7pYUPJsBI).

[![Vidéo de démonstration de Waxboxd](https://img.youtube.com/vi/ZG7pYUPJsBI/maxresdefault.jpg)](https://youtu.be/ZG7pYUPJsBI)

## Fonctionnalités

### Écouter et découvrir

- La page Découvrir montre les musiques publiques. On peut chercher un titre ou un artiste et trier par nouveauté ou par note.
- On lance une musique depuis sa pochette. Le lecteur reste en bas de l'écran quand on change de page.
- Un vinyle tourne pendant la lecture.
- Toute musique qu'on a le droit d'écouter peut être téléchargée dans son fichier d'origine.

![Page Découvrir avec les pochettes, les notes et la recherche](docs/screenshots/decouvrir.jpg)

### Donner son avis

- Chaque personne met une note de 1 à 5 et peut la changer ou la retirer.
- On commente les musiques, y compris les siennes.
- Un cœur ajoute une musique aux favoris.

![Page d'une musique avec sa forme d'onde, sa note et ses commentaires](docs/screenshots/musique.jpg)

### Publier ses musiques

- Les formats acceptés sont MP3, WAV, OGG et M4A, jusqu'à 25 Mo.
- Une musique reste privée tant qu'on ne la publie pas.
- On peut la noter et la commenter au moment de l'envoi.
- La pochette vient du fichier ou d'une image qu'on choisit. Sans image, le site en dessine une propre à la musique.
- Si le fichier n'a pas de pochette, le serveur la cherche en ligne à partir de l'artiste et du titre, sur [MusicBrainz](https://musicbrainz.org) puis sur le [Cover Art Archive](https://coverartarchive.org). Une case permet de refuser cette recherche à l'import, et un bouton la relance plus tard avec un artiste ou un titre corrigé.
- La liste de ses musiques s'affiche en lignes ou en grille.

![Page Mes musiques en affichage liste](docs/screenshots/mes-musiques.jpg)

### Profil et membres

- Un profil présente 4 disques à la une avec la note et le commentaire de la personne, puis ses derniers avis, ses favoris et ses musiques publiées.
- La photo de profil se recadre avant l'envoi.
- La page Membres permet de chercher quelqu'un par son nom.
- On peut réserver son profil à ses amis. Le nom et la photo restent visibles.

![Profil d'un membre avec ses 4 disques à la une et ses derniers avis](docs/screenshots/profil.jpg)

### Amis

- On invite quelqu'un avec son adresse email.
- Une musique privée peut être partagée avec certains amis seulement.
- Un fil montre leurs publications, notes et commentaires.

![Page Amis avec la liste des amis et leur activité](docs/screenshots/amis.jpg)

### Studio

- Forme d'onde, niveaux stéréo, spectre et oscilloscope.
- Volume, pan, vitesse, basses et égaliseur 10 bandes.
- Pédales de distorsion, delay, reverb et filtre.
- Le propriétaire d'une musique peut enregistrer ses réglages comme une nouvelle version dans ses musiques, puis la noter et la publier. La version garde un lien vers l'originale.
- Il peut aussi la télécharger en WAV avec ses réglages.

![Studio avec les niveaux, le spectre, les boutons rotatifs et l'oscilloscope](docs/screenshots/studio.jpg)

Le site existe en thème sombre et en thème clair, et s'adapte au téléphone.

## Technologies

| Partie | Outils |
|---|---|
| Interface | Angular 22, Angular Material, Web Audio API |
| Serveur | Node.js, Express 5, JWT, Multer |
| Données | MongoDB Atlas avec Mongoose 9, fichiers sur le disque du serveur |
| Tests | `node --test` côté serveur, Vitest côté interface |

## Arborescence

Seuls les fichiers et dossiers principaux sont listés. Les routes du serveur sont décrites dans [API_CONTRACT.md](API_CONTRACT.md).

```
backend/
  src/
    server.js       démarrage et connexion à MongoDB
    app.js          comptes, connexion, import et lecture des musiques
    access.js       qui a le droit d'écouter une musique
    uploads.js      stockage des fichiers envoyés avec Multer
    social.js       Découvrir, notes, commentaires, amis, fil d'activité
    profile.js      membres, profils, favoris, 4 disques à la une, photos
    metadata.js     lecture des tags et recherche de pochette sur MusicBrainz
    covers.js       pochettes envoyées ou trouvées en ligne
    waveform.js     forme d'onde calculée par ffmpeg à l'import
    versions.js     versions du studio, converties en MP3 par le serveur
    models/         schémas Mongoose (User, Track, Rating, Comment, Friendship, Activity)
  test/             tests node --test

frontend-starter/src/app/
  components/       une page par dossier (Découvrir, Mes musiques, studio, profil, amis…)
  shared/
    components/     éléments réutilisés (lecteur, vinyle, pochette, étoiles, boutons du studio…)
    services/       appels à l'API, lecteur global, moteur audio, thème
    audio/          chaîne d'effets, export WAV, détection d'ambiance
    guards/         pages réservées aux membres connectés
    interceptors/   jeton de connexion ajouté aux requêtes, gestion des erreurs
```

## Lancer le projet

Il faut Node.js et une base MongoDB Atlas.

Dans `backend/`, créer un fichier `.env` qui définit `MONGODB_URI` et `JWT_SECRET`, puis lancer le serveur.

```
npm install
npm start
```

Dans `frontend-starter/`, ouvrir un second terminal.

```
npm install
npm start
```

Le site s'ouvre sur [localhost:4200](http://localhost:4200). Le serveur crée un compte de démonstration à son démarrage, déjà prérempli sur la page de connexion.

Les tests se lancent avec `npm test` dans chacun des deux dossiers.

## Documentation

| Document | Contenu |
|---|---|
| [REPORT.md](REPORT.md) | Fonctionnalités, choix techniques, tests et limites |
| [API_CONTRACT.md](API_CONTRACT.md) | Routes HTTP du serveur |
| [SUJET_TP4.md](SUJET_TP4.md) | Sujet du TP |
