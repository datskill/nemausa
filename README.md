# Nemausa

Tableau de bord pour Windows : météo de Nîmes, ressources du PC, heure, hub de jeux, temps de jeu et contrôle des failles.
Electron + Angular. Aucun compte ni clé d'API.

## Installer

Télécharge `Nemausa-installation-x.y.z.exe` dans les [Releases](https://github.com/datskill/nemausa/releases/latest).
Les mises à jour suivantes se téléchargent seules ; un bouton propose de redémarrer quand elles sont prêtes.
L'installateur n'est pas signé : Windows peut afficher un avertissement SmartScreen à la première installation.

## Développer

Il faut Node.js 22.22.3 ou plus récent (ou 24.15+), puis `npm install`.

| Commande | Effet |
| --- | --- |
| `npm start` | Compile et ouvre l'application |
| `npm run dev` | Ouvre l'application avec rechargement à chaud |
| `npm run preview` | Ouvre l'interface seule dans le navigateur, avec des données fictives |
| `npm test` | Lance les tests |
| `npm run dist` | Crée l'installateur dans `release/` |

## Publication

- Chaque PR est testée et compilée sous Windows ; l'application est réellement ouverte et photographiée
  (fichier `ouverture-windows` du workflow). L'installateur de la PR est téléchargeable au même endroit.
- Chaque PR fusionnée à la main publie une version. Le numéro vient de `package.json` s'il est nouveau, sinon le
  dernier chiffre augmente tout seul.
- Dependabot propose les mises à jour des bibliothèques. Les petites sont fusionnées seules si les tests passent, et
  partent avec la publication du lundi. Les versions majeures attendent une validation.

## Organisation

- `electron/main.js` : fenêtre, icône près de l'horloge, échanges avec l'interface
- `electron/hub.js` : détection des jeux ; pour reconnaître un jeu de plus, ajoute une ligne dans `KNOWN`
- `electron/system.js` : processeur, mémoire, carte NVIDIA, disques
- `electron/weather.js` : Open-Meteo ; les coordonnées de Nîmes sont en haut du fichier
- `electron/playtime.js` : temps de jeu par jour ; les programmes ignorés sont dans `NOT_A_GAME`
- `electron/security.js` : contrôle des bibliothèques ; `scripts/inventory.js` en dresse la liste à chaque `npm start`
- `electron/programs.js` : liste des programmes et lancement de leur désinstalleur
- `electron/cleanup.js` : fichiers temporaires et dossiers oubliés ; les dossiers jamais proposés sont dans `PROTECTED`
- `electron/updater.js` : mises à jour depuis les Releases GitHub
- `electron/smoke.js` : test d'ouverture utilisé par la CI
- `electron/themes.js`, `src/app/theme-state.ts` et `src/styles.css` : thèmes (Normal, Noël)
- `src/app/` : interface Angular

## À savoir

- La température du processeur n'est pas affichée : Windows ne la donne pas sans pilote dédié.
- Les mesures de la carte graphique passent par `nvidia-smi`, fourni avec le pilote NVIDIA.
- Les jauges s'arrêtent quand la fenêtre est réduite ou cachée. Seule reste une lecture des programmes ouverts
  par minute, qui sert au temps de jeu.
- Le temps de jeu se compte à la minute près, tant que Nemausa est ouverte ou près de l'horloge. Une partie en
  arrière-plan compte aussi. Pour Steam, le total affiché dans le hub vient de Steam.
- Les jeux ajoutés par un raccourci `.url` ne sont pas chronométrés.
- Le contrôle des failles envoie à npm les noms et versions des bibliothèques (comme `npm audit`), puis demande les
  numéros CVE à OSV.dev. Une notification s'affiche pour une nouvelle faille dans l'application, ou critique dans un outil.
- L'application installée contrôle les bibliothèques avec lesquelles elle a été compilée : après une mise à jour,
  la version suivante de Nemausa les apporte.
- Les jeux Battle.net, EA, Ubisoft, Riot et Game Pass ne sont pas listés un par un : passe par leur lanceur
  ou ajoute leur raccourci.
- Favoris, ajouts et réglages : `%APPDATA%\nemausa\nemausa.json` (ou `%APPDATA%\Nemausa`).

Données météo : [Open-Meteo](https://open-meteo.com/), CC BY 4.0.
