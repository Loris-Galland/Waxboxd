# Waxboxd

Waxboxd est un site pour partager sa musique, noter celle des autres et en discuter. Chaque membre a un profil avec ses favoris et ses avis, un peu comme sur Letterboxd mais pour la musique. L'écran est organisé comme Spotify, avec le menu à gauche et le lecteur en bas.

C'est un projet de programmation web réalisé en M1 MIAGE.

En arrivant sur le site, on se connecte ou on crée un compte.

![Page de connexion de Waxboxd](docs/screenshots/connexion.jpg)

## Démonstration

La vidéo n'est pas encore tournée. Le texte ci-dessous réserve sa place.

> Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.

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
- La pochette vient du fichier, d'une image qu'on choisit ou d'une recherche en ligne. Sans image, le site en dessine une propre à la musique.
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

## Crédits des captures

Les musiques sont de Kevin MacLeod ([incompetech.com](https://incompetech.com)), sous licence [Creative Commons BY 4.0](https://creativecommons.org/licenses/by/4.0/), comme les pochettes qui portent son nom.

Les autres images viennent de Wikimedia Commons. Chaque lien mène à la page du fichier, qui détaille sa licence. Elles sont recadrées à l'affichage.

| Image | Auteur | Licence |
|---|---|---|
| [Photo de profil de Mathys](https://commons.wikimedia.org/wiki/File:Dog_chillin%27_with_red_sunglasses_(3545177630).jpg) | Rollan Budi | CC BY-SA 2.0 |
| [Rollin at 5](https://commons.wikimedia.org/wiki/File:Kuala_Lumpur_highway_dusk_01.jpg) | Aumars | CC BY-SA 4.0 |
| [Faster Does It](https://commons.wikimedia.org/wiki/File:Night_road_in_long_exposure_%28Unsplash%29.jpg) | Osman Rana | CC0 |
| [George Street Shuffle](https://commons.wikimedia.org/wiki/File:St_Charles_Avenue_up_from_Canal_Street_New_Orleans_at_night,_November_2008_05.jpg) | Infrogmation of New Orleans | CC BY-SA 4.0 |
| [Local Forecast](https://commons.wikimedia.org/wiki/File:Sunlight_and_stormy_sky_over_the_mountains_and_paddy_fields_in_Vang_Vieng,_Laos.jpg) | Basile Morin | CC BY-SA 4.0 |
| [Deadly Roulette](https://commons.wikimedia.org/wiki/File:Roulette_casino.JPG) | Oniff | CC BY-SA 4.0 |
| [Airport Lounge](https://commons.wikimedia.org/wiki/File:An_airport_apron_at_sunset.jpg) | Olympian Xeus | CC BY-SA 4.0 |
| [Cool Vibes](https://commons.wikimedia.org/wiki/File:King_Zephyr_Alto_Saxophone_%28c.1946%29.jpg) | woodleywonderworks | CC BY 2.0 |
| [Club Diver](https://commons.wikimedia.org/wiki/File:Cannonball_Jellyfish_Cabbagehead_Jellyfish_Stomolophus_Meleagris_New_England_Aquarium_Boston_Massachusetts.jpg) | EgorovaSvetlana | CC BY-SA 4.0 |
| [Pixelland](https://commons.wikimedia.org/wiki/File:Marble_Madness_arcade_cabinet.jpg) | Halcyanide | CC BY-SA 4.0 |
| [Newer Wave](https://commons.wikimedia.org/wiki/File:Breaking_waves,_S%C3%A8te_cf03.jpg) | Christian Ferrer | CC BY 4.0 |
| [Voxel Revolution](https://commons.wikimedia.org/wiki/File:N%C3%BCrnberg_%E2%80%94_2013-09-06_und_07_%E2%80%94Mattes_%2848%29.JPG) | Mattes | CC BY 2.0 de |
