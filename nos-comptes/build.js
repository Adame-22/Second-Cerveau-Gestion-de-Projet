// Prépare dist/ : copie app/ et marque le service worker avec l'empreinte des fichiers, pour que chaque version se mette à jour d'un bloc.
const fs = require('fs'), path = require('path'), { createHash } = require('crypto');
const APP = path.join(__dirname, 'app'), DIST = path.join(__dirname, 'dist');
fs.rmSync(DIST, { recursive: true, force: true }); fs.cpSync(APP, DIST, { recursive: true });
const fichiers = fs.readdirSync(APP, { recursive: true }).map(f => String(f).split(path.sep).join('/')).filter(f => fs.statSync(path.join(APP, f)).isFile() && f !== 'sw.js' && !f.endsWith('.txt')).sort();
const h = createHash('sha256'); for (const f of [...fichiers, 'sw.js']) h.update(f).update(fs.readFileSync(path.join(APP, f)));
// La lecture des relevés PDF est lourde et rare : elle n'est chargée qu'à la demande
const liste = fichiers.filter(f => !f.startsWith('vendor/pdf')).map(f => (f === 'index.html' ? '/' : '/' + f)), version = 'nc-' + h.digest('hex').slice(0, 12);
fs.writeFileSync(path.join(DIST, 'sw.js'), fs.readFileSync(path.join(APP, 'sw.js'), 'utf8').replace("'__VERSION__'", JSON.stringify(version)).replace("['__FICHIERS__']", JSON.stringify(liste)));
console.log(version, liste.length + ' fichiers');
