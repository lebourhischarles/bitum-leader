# Bitum Leader

- Racine : version publique, figée. Ne la modifier que lorsque Charles demande de publier.
- `beta/` : version test de Charles. Toutes les nouveautés vont ici d'abord.

Les deux versions utilisent le même compte et les mêmes données : ne pas changer le format des données sans garder la version publique compatible.

Publier : mettre à jour `BUILD` dans `beta/index.html`, puis copier `index.html`, `shim.js`, `config.js` et `version.js` de `beta/` vers la racine. Ne pas copier `manifest.webmanifest` ni `icon.png`, propres à chaque version.

`version.js` envoie chaque compte vers sa version (comptes testeurs repérés par l'empreinte SHA-256 de leur e-mail).

`gr/` : tous les sentiers GR et GR de Pays de France, extraits d'OpenStreetMap (© contributeurs OpenStreetMap, licence ODbL) le 2 janvier 2027, en tuiles de 0,5°. Dossier commun aux deux versions : ne pas le copier ni le déplacer en publiant.
