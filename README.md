# Squirrel View

**[Jouer dans le navigateur](https://connected-mate.github.io/squirrel-view/)** · [Code original de Daniel Zambrini](https://github.com/Zambrini/squirrel-view-opus-5-6) · [Publication sur X](https://x.com/danielzambrini/status/2135352552531108343)

Tu te réveilles dans le creux d’un chêne, les pattes posées sur un nid de brindilles. Sors sur la branche moussue. Tu peux bondir vers l’arbre d’en face, descendre le long du tronc ou plonger dans la rivière. La forêt se construit au fil de tes déplacements. La caméra reste à hauteur des yeux de l’écureuil.

[![Vue depuis la branche du Grand Chêne dans le jeu](docs/media/share.jpg)](https://connected-mate.github.io/squirrel-view/)

## Explorer

- Les glands se ramassent au passage. Reviens au Grand Chêne pour les déposer dans ta réserve.
- Six glands dorés se cachent près des lieux indiqués sur la carte. Tu peux les chercher dans l’ordre que tu veux, ou simplement explorer. Les chutes sont sans danger.
- Avance contre un tronc pour t’y accrocher. Monte, descends ou tourne autour de l’arbre pour rejoindre une branche. Si tu te perds, le menu de pause permet de rentrer au nid.
- Le navigateur sauvegarde ta position, tes découvertes, ton repère et les glands ramassés sur cet appareil. Le jeu reste accessible si le stockage local est désactivé, mais ta progression sera perdue à la fermeture.

## Commandes

| Action | Clavier et souris |
| --- | --- |
| Se déplacer | **ZQSD** ou **WASD** |
| Regarder autour de soi | Souris, ou clic maintenu et glissement si le pointeur reste libre |
| Courir, sauter | **Maj**, **Espace** |
| S’accrocher ou rejoindre une branche à portée | **E** |
| Flairer le gland le plus proche | **V** ou clic droit |
| Examiner un gland ramassé | **G** ou clic gauche |
| Ouvrir la carte et poser un repère | **M** puis clic sur la carte |
| Masquer les indications, basculer en plein écran, couper le son | **I**, **F**, **B** |
| Afficher les commandes, mettre en pause | **H**, **Échap** ou **P** |

Sur écran tactile, utilise le joystick gauche pour avancer et fais glisser le doigt à droite pour regarder autour de toi. Pousse le joystick à fond pour courir. Touche le compteur de glands pour en examiner un.

Le jeu nécessite WebGL 2 avec accélération graphique. Les menus sont disponibles en français et en anglais. Dans le menu de pause, **Graphismes** permet de choisir **Auto**, **Éco** ou **Élevés**. Le mode automatique ajuste la résolution lors des ralentissements prolongés. Les réglages élevés privilégient la finesse des détails, le mode économique allège les effets.

## Exécuter le jeu en local

Le dossier [docs/](docs/) contient la version complète publiée sur GitHub Pages. Un simple serveur HTTP suffit pour y jouer.

```sh
python3 -m http.server 8000 --bind 127.0.0.1 --directory docs
```

Ouvre [localhost sur le port 8000](http://127.0.0.1:8000/). Les modèles, textures, sons, polices et scripts sont servis avec le jeu.

## Développer et tester

Avec Node.js 22.12 ou plus récent et npm, utilise les versions du fichier de verrouillage.

```sh
npm ci
npm run build
npm test
npm start
```

Le serveur de développement reproduit le chemin de Pages à l’adresse [127.0.0.1:8000/squirrel-view/](http://127.0.0.1:8000/squirrel-view/). Relance `npm run build` après toute modification de [game/](game/). Le script compile les modules et Three.js dans `docs/game.js`.

Les tests du navigateur lancent leur propre serveur. La variable `SITE` permet de tester une version déjà publiée.

```sh
npx playwright install chromium webkit
npm run test:browser
BROWSER=chrome npm run test:journey
MOBILE=1 BROWSER=webkit npm run test:browser
AUDIT=1 BROWSER=chrome SITE=https://connected-mate.github.io/squirrel-view/ npm run test:browser
```

Le test `test:journey` pilote une manette virtuelle pour parcourir la forêt, ramasser les six glands dorés, rentrer au chêne et vérifier la sauvegarde après rechargement. Les commandes avec `BROWSER=chrome` utilisent une installation locale de Google Chrome. La dernière vérifie aussi l’accessibilité de l’écran d’accueil. Pour publier, versionne les changements de `docs/` avec les sources. GitHub Pages sert le dossier `/docs` de la branche `main`.

## Fabrication de la forêt

- [world.js](game/world.js) génère le relief, les troncs, les branches, les cours d’eau et les objets à ramasser. Les secteurs sont reproductibles quand on revient sur ses pas.
- [player.js](game/player.js) simule les déplacements à 90 pas par seconde. La physique utilise des mesures de la branche d’origine pour caler les appuis de l’écureuil.
- [renderer.js](game/renderer.js), [squirrel.js](game/squirrel.js) et [optics.js](game/optics.js) assurent le rendu 3D, l’animation des pattes et les effets optiques. L’éclairage et la profondeur de champ en temps réel diffèrent des images précalculées dans Blender Cycles.

Les données 3D sont déjà incluses. Pour les régénérer, travaille dans une copie propre avec Python 3.13 et Blender 5.2. Le script écrit ses fichiers intermédiaires dans `build/`, puis remplace les textures et modèles du jeu ainsi que `game/oak.js`. La variable `BLENDER` permet de préciser le chemin de l’exécutable.

```sh
python3.13 -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements.txt
./tools/bake.sh
npm run build
```

## Origine et licences

Adaptation interactive de [Squirrel View de Daniel Zambrini](https://github.com/Zambrini/squirrel-view-opus-5-6/tree/58a137cf65fce8c2e81041c948b04234eba3e2e8), sous [licence MIT](LICENSE). Les générateurs Python d’origine fournissent notamment le chêne, le nid, les pattes, les glands et les plantes. La [documentation initiale](RENDERING.md) décrit le rendu du court métrage.

Le jeu utilise [Three.js](docs/THREE-LICENSE.txt) et les polices [DM Sans](docs/fonts/dm-sans-LICENSE.txt) et [Instrument Serif](docs/fonts/instrument-serif-LICENSE.txt). L’ambiance forestière, le ruisseau et les bruitages ont été créés pour le jeu avec Sound. L’image de partage est une capture du jeu.
