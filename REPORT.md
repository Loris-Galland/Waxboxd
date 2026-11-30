# Rapport de projet

## Le travail effectué

Je suis parti du prototype des TP1 à TP3 (comptes, upload et téléchargement de fichiers audio). Dans un premier temps j'ai fait un lecteur audio avancé avec la Web Audio API. J'ai ensuite changé le but principal de l'application, qui sert maintenant à partager de la musique, la noter et en discuter. Le lecteur avancé est resté, sous le nom de studio, comme fonction secondaire.

J'ai aussi changé la direction artistique. Je suis passé d'un style inspiré de Jet Set Radio à un style jazz, gris anthracite et or laiton, avec une trompette comme emblème. L'organisation de l'écran reprend celle de Spotify (menu à gauche, lecteur en bas). La scène 3D du prototype a été retirée, elle ne collait plus avec ce style.

J'ai travaillé avec un assistant IA (Claude Code).

## Les fonctionnalités

**Partage et découverte**

- Chaque morceau est privé par défaut et peut être publié.
- La page Découvrir montre les morceaux publics, avec recherche par titre ou artiste et classement par nouveauté ou par note.
- Note de 1 à 5, une seule par personne, qu'on peut changer ou retirer. On peut noter et commenter sa propre musique, dès l'envoi, et cette note compte dans la moyenne.
- Commentaires, supprimables par leur auteur ou par le propriétaire du morceau.

**Profil**

- Présentation, chiffres, 4 disques mis à la une, favoris, dernières notes et morceaux publiés, dans l'esprit de Letterboxd.
- Photo de profil, qu'on recadre avant de l'envoyer.
- Page "Membres" avec une recherche par nom.
- Profil des autres membres consultable, avec un réglage pour réserver le sien à ses amis.
- Cœur pour mettre un morceau en favori.

**Lecteur**

- Les commentaires apparaissent sous les notes sur chaque profil, y compris sous les disques à la une.
- Un bouton de lecture posé sur les pochettes, comme sur Spotify.
- Une barre de lecture en bas de l'écran, la musique continue quand on change de page.
- Un vinyle tourne pendant la lecture et sort de la pochette sur la page du morceau. Il reste immobile si le système demande de réduire les animations.

**Amis**

- Invitation par email, acceptation, refus, retrait.
- Partage d'un morceau privé avec certains amis, qu'on peut arrêter à tout moment.
- Fil d'activité des amis (publications, notes, commentaires).

**Bibliothèque**

- Import avec lecture des tags, pochette envoyée, intégrée au fichier ou trouvée sur le Web (automatiquement à l'envoi, case qu'on peut décocher), recherche, pagination, suppression.
- Téléchargement du fichier d'origine d'un morceau qu'on a le droit d'écouter.
- Une musique sans image reçoit un dessin qui lui est propre, calculé à partir de son identifiant.
- Affichage au choix en liste ou en grille, retenu par le navigateur.

**Studio**

- Forme d'onde, vu-mètres stéréo, spectre, oscilloscope.
- Knobs, faders et footswitch faits maison.
- Pan, vitesse, basses, égaliseur 10 bandes, distorsion, filtre, delay, reverb.
- Les réglages peuvent être enregistrés comme une nouvelle version, une musique à part qu'on note et qu'on publie. Le navigateur calcule le son, le serveur le convertit en MP3 avec ffmpeg. La vitesse change aussi la hauteur, comme un vinyle.
- Export en WAV avec les effets, réservé au propriétaire.
- La page bouge selon l'ambiance détectée, sauf si le système demande de réduire les animations.

**Interface**

- Thème sombre par défaut et thème clair, affichage sur mobile.

## Les choix techniques

- Front en Angular 22 (composants standalone, signals, Reactive Forms), une page chargée à la demande par route.
- Back en Express 5 et Mongoose 9, données sur MongoDB Atlas, fichiers sur le disque du serveur.
- La règle qui dit qui peut lire un morceau est écrite à un seul endroit, `backend/src/access.js`. Le propriétaire, tout le monde si le morceau est public, ou un ami avec qui il est partagé.
- Un morceau interdit répond comme un morceau inexistant (404), pour ne pas révéler qu'il existe.
- Les notes sont dans leur propre collection avec un index unique par morceau et par personne. La moyenne est recopiée sur le morceau pour pouvoir trier sans tout relire.
- Une amitié est un seul document par paire de personnes, ce qui évite les doublons dans les deux sens. Retirer un ami coupe aussi les partages.
- Les emails des autres utilisateurs ne sont jamais renvoyés par l'API.
- La forme d'onde est calculée par ffmpeg au moment de l'import.
- Les couleurs et les polices sont des variables CSS dans `frontend-starter/src/styles.css`.

En ajoutant le partage, j'ai corrigé un défaut où la liste de mes morceaux renvoyait aussi les données de forme d'onde, alors que le contrat disait le contraire. En filmant la vidéo de démonstration, j'ai aussi vu que la page d'une musique n'affichait jamais la note que le propriétaire lui avait mise. Le serveur ne cherchait pas sa note, une règle restée de l'époque où on ne pouvait pas noter ses propres morceaux. C'est corrigé et couvert par un test.

## Les tests

| Partie | Tests réussis |
|---|---|
| Backend (`node --test`) | 59 sur 59 |
| Frontend (Vitest) | 138 sur 138 |

Couverture du backend mesurée avec `node --test --experimental-test-coverage`.

| Fichier | Lignes | Branches |
|---|---|---|
| `access.js` | 100 % | 87 % |
| `metadata.js` | 100 % | 88 % |
| `waveform.js` | 94 % | 100 % |
| `uploads.js` | 78 % | 73 % |
| `social.js` | 50 % | 68 % |
| `profile.js` | 97 % | 88 % |
| `covers.js` | 49 % | 60 % |
| `versions.js` | 91 % | 73 % |
| `app.js` | 54 % | 48 % |
| Total | 75 % | 77 % |

La couverture du frontend n'a pas été mesurée.

**Ce que les tests ne vérifient pas**

Les tests des routes de partage remplacent les modèles MongoDB par des faux. Ils vérifient les règles d'accès et de validation, mais pas les vraies requêtes, notamment celle de la page Découvrir. Les pages ont aussi été regardées dans un navigateur avec une fausse API. J'ai ensuite essayé sur la vraie base, avec des comptes de démonstration, les amis, le partage et son arrêt, le fil d'activité, les pochettes et l'enregistrement d'une version. La vidéo de démonstration a ensuite été filmée sur la vraie base avec le compte de démonstration. Elle passe par la connexion, la recherche, l'écoute, la note, le commentaire, les favoris, l'import, le partage privé, les profils, les amis et le studio.

## Les limites

- Les animations qui suivent le son sont faites en CSS et en canvas, sans shaders WebGL.
- L'invitation par email permet de savoir si un compte existe.
- Un profil réservé aux amis masque son contenu, mais le nom et la photo restent visibles, et le nom apparaît sur les morceaux publics et les commentaires.
- Tous les inscrits apparaissent dans la page "Membres" avec leur nom et leur photo.
- En affichage liste, la gestion de la pochette n'est pas proposée, il faut passer en grille.
- Il n'y a pas de limite du nombre de requêtes (invitations, commentaires, tentatives de connexion).
- Toute personne qui peut écouter un morceau peut aussi le télécharger, le propriétaire ne peut pas l'empêcher.
- Rien ne vérifie les droits d'auteur des morceaux publiés.
- Il n'y a pas de modération des commentaires au-delà de la suppression.
