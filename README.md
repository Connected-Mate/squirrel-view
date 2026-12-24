# Squirrel View

**[Jouer dans le navigateur](https://connected-mate.github.io/squirrel-view/)** · [Code original de Daniel Zambrini](https://github.com/Zambrini/squirrel-view-opus-5-6) · [Publication sur X](https://x.com/danielzambrini/status/2135352552531108343)

Tu te réveilles dans le creux d’un chêne, les pattes posées sur un nid de brindilles. Sors sur la branche moussue. Tu peux bondir vers l’arbre d’en face, descendre le long du tronc ou plonger dans la rivière. La forêt se construit au fil de tes déplacements. La caméra reste à hauteur des yeux de l’écureuil.

[![Le soleil traverse les feuilles au-dessus de la branche du Grand Chêne. Capture du jeu.](docs/media/share.jpg)](https://connected-mate.github.io/squirrel-view/)

Pour voir les rayons, avance jusqu’au premier gland et regarde légèrement à gauche. Mets le jeu en plein écran avec **F** et masque les indications avec **I**. Sur téléphone, le mode paysage laisse plus de place à la forêt.

## Explorer

- Les glands se ramassent au passage. Reviens au Grand Chêne pour les déposer dans ta réserve.
- Six glands dorés se cachent près des lieux indiqués sur la carte. Tu peux les chercher dans l’ordre que tu veux, ou simplement explorer. Les chutes sont sans danger.
- Avance contre un tronc pour t’y accrocher. Au sommet, tu restes en place même si tu continues à pousser vers le haut. Regarde autour de toi, recule pour redescendre ou appuie sur **E** pour rejoindre la branche.
- Si tu gardais une direction enfoncée en changeant d’appui, relâche-la avant de repartir. Sur la plus haute branche, l’écureuil s’arrête au bord. Tu peux revenir vers le tronc ou sauter avec **Espace**. Le menu de pause permet de rentrer au nid.
- En marchant, le regard se relève légèrement et suit les montées. Tu peux régler toi-même l’angle avec la souris ou les touches **R** et **C**.
- Le navigateur sauvegarde ta position, tes découvertes, ton repère et les glands ramassés sur cet appareil. Le jeu reste accessible si le stockage local est désactivé, mais ta progression sera perdue à la fermeture.

## Commandes

| Action | Clavier et souris |
| --- | --- |
| Se déplacer | **ZQSD** ou **WASD** |
| Regarder autour de soi | Souris, ou clic maintenu et glissement si le pointeur reste libre |
| Courir, sauter | **Maj**, **Espace** |
| S’accrocher ou rejoindre une branche à portée | **E** |
| Monter ou descendre le long du tronc | **Z** ou **W**, **S** |
| Tourner autour du tronc | **Q** ou **A**, **D** |
| Flairer le gland le plus proche | **V** ou clic droit |
| Examiner un gland ramassé | **G** ou clic gauche |
| Ouvrir la carte et poser un repère | **M** puis clic sur la carte |
| Masquer les indications, basculer en plein écran, couper le son | **I**, **F**, **B** |
| Afficher les commandes, mettre en pause | **H**, **Échap** ou **P** |

Sur écran tactile, utilise le joystick gauche pour avancer et fais glisser le doigt à droite pour regarder autour de toi. Pousse le joystick à fond pour courir. Au sommet, tire-le vers le bas pour descendre ou touche le bouton en forme d’échelle pour rejoindre la branche. Touche le compteur de glands pour en examiner un.

Le jeu nécessite WebGL 2 avec accélération graphique. Les menus sont disponibles en français et en anglais. Dans le menu de pause, **Graphismes** permet de choisir **Auto**, **Éco** ou **Élevés**. Le mode automatique ajuste la résolution lors des ralentissements prolongés. Le mode **Élevés** augmente la résolution. Le mode **Éco** conserve les rayons et l’adaptation à la lumière en réduisant les calculs optiques.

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
BROWSER=chrome npm run test:treetop
MOBILE=1 BROWSER=chrome npm run test:treetop
BROWSER=chrome npm run test:journey
LDR=1 BROWSER=chrome npm run test:browser
MOBILE=1 BROWSER=webkit npm run test:browser
AUDIT=1 BROWSER=chrome SITE=https://connected-mate.github.io/squirrel-view/ npm run test:browser
```

Le test `test:browser` mesure la lumière dans le nid à partir d’une capture du navigateur. Avec `LDR=1`, il reproduit le cas d’un appareil sans rendu HDR. Le test `test:treetop` vérifie la montée, le regard libre, la reprise au sommet, la descente et le saut depuis la dernière branche. Sa version tactile utilise Chrome ou Chromium. Le test `test:journey` pilote une manette virtuelle pour parcourir la forêt, ramasser les six glands dorés, rentrer au chêne et vérifier la sauvegarde après rechargement. Les commandes avec `BROWSER=chrome` utilisent une installation locale de Google Chrome. La dernière vérifie aussi l’accessibilité de l’écran d’accueil. Pour publier, versionne les changements de `docs/` avec les sources. GitHub Pages sert le dossier `/docs` de la branche `main`.

## Fabrication de la forêt

- [world.js](game/world.js) génère le relief, les troncs, les branches, les cours d’eau et les objets à ramasser. Les secteurs sont reproductibles quand on revient sur ses pas.
- [player.js](game/player.js) simule les déplacements à 90 pas par seconde. La physique utilise des mesures de la branche d’origine pour caler les appuis de l’écureuil.
- [renderer.js](game/renderer.js) et [squirrel.js](game/squirrel.js) dessinent le monde et animent les deux pattes selon les mouvements du joueur. [trees.js](game/trees.js) répartit les chênes et les jeunes arbres du projet d’origine autour des branches accessibles.
- [shadows.js](game/shadows.js) reprend la direction du soleil du film. Deux cartes d’ombres couvrent les détails proches et les arbres lointains. [daylight.js](game/daylight.js) mesure la lumière le long de chaque rayon dans le brouillard. Une branche située hors du champ de vision peut ainsi projeter son ombre dans un faisceau.
- [skylight.py](tools/skylight.py) calcule dans Blender Cycles la lumière diffuse du ciel sur le bois et le fond du nid. [woodlight.py](tools/woodlight.py) estime le premier rebond du soleil sur le chêne. Ces données restent attachées aux surfaces. Les ombres directes, les poussières et les reflets réagissent au jeu.
- [optics.js](game/optics.js) adapte l’exposition et la mise au point, puis applique la table de couleurs AgX Medium High Contrast issue de [lut.py](src/lut.py). Le calcul en temps réel des reflets, du flou et de la lumière diffuse dans l’air reste une approximation du rendu du court métrage.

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
