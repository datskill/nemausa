'use strict';

/** Thèmes disponibles, avec la couleur de fond affichée pendant l'ouverture de la fenêtre. */
const THEMES = { normal: '#171b23', noel: '#12211c' };

const isTheme = (name) => typeof name === 'string' && Object.hasOwn(THEMES, name);
/** Un thème inconnu (retiré depuis, ou fichier modifié à la main) redevient le thème normal. */
const themeOf = (settings) => (isTheme(settings.theme) ? settings.theme : 'normal');

module.exports = { THEMES, isTheme, themeOf };
