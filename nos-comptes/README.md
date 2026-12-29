# Nos comptes

Partage de dépenses à deux, dans l'esprit de Tricount. Appli web installable (Vercel) avec sa base partagée (Supabase) :

- saisie en deux gestes (le montant au pavé, puis une catégorie), en une phrase (`resto 38 hier payé par Léa`) ou détaillée ;
- plusieurs espaces (appart, voyage…), chacun avec son solde et ses remboursements ;
- solde en temps réel sur les deux téléphones, remboursements, charges fixes, budgets, bilan du mois ;
- marche hors ligne : ce qui est saisi part au retour du réseau ;
- notification quand l'autre ajoute une ligne ;
- tri des lignes de banque (visible d'une seule personne), avec règles apprises et détection des doublons ;
- Claude peut lire et compléter les comptes avec le connecteur Supabase.

Ce dépôt est public : il ne contient ni prénom réel, ni montant, ni donnée bancaire, ni secret. La clé de `app/config.js` est la clé publique du projet : ce sont les droits de la base qui protègent les données.

## Fichiers

| Fichier | Rôle |
|---|---|
| `app/logic.js` | Calculs, lecture des phrases, tri des lignes de banque. Sans dépendance. |
| `app/base.js` | Synchronisation avec Supabase, file d'attente hors ligne, connexion, notifications. |
| `app/app.js`, `app/entree.js` | Écrans des comptes ; connexion, invitation, installation, mises à jour. |
| `app/sw.js`, `build.js` | Ouverture sans réseau. `node build.js` prépare `dist/` et numérote la version. |
| `supabase/migrations/` | Tables, droits, invitations. |
| `supabase/functions/` | `rejoindre` (créer ou refaire un accès) et `notifier`. À déployer sans vérification de JWT : chacune contrôle elle-même l'appelant. |
| `vercel.json` | Construction et en-têtes de sécurité. Dossier racine du projet Vercel : `nos-comptes`. |

## Tests

```
node --test tests/*.test.js                                   # calculs et synchronisation
node build.js && node tests/ecrans.js                         # tous les écrans, avec Playwright et une fausse base
createdb essai && psql -v ON_ERROR_STOP=1 -d essai -f tests/droits.sql   # droits d'accès, sur un Postgres vide
```

## Accès

Deux places, `a` et `b`, et personne d'autre : l'inscription libre est fermée. On entre avec un lien personnel (`/#invite=…`, une seule utilisation, 7 jours), puis un e-mail et un mot de passe. Aucun e-mail n'est envoyé.

- `a` invite `b`, ou refait son accès, depuis Réglages.
- Refaire un accès change le mot de passe, ce qui déconnecte les anciens appareils (vérifié en ligne).
- Pour `a` : `select interne.creer_code('a');` dans la base, puis ouvrir `/#invite=<code>`.

## Données

Montants en centimes entiers. Table `commun` (`col`, `id`, `data`) pour ce qui est partagé, table `perso` (`cote`, `id`, `data`) pour ce qui est à une seule personne.

| `col` | `data` |
|---|---|
| `config` (`id` = `couple`) | `{a:{name}, b:{name}, pctA, main}` : `pctA` est la part habituelle de `a`, en % ; `main` est le nom de l'espace de base |
| `expenses` | `{type, label, amount, date, payer, split, pctA, shareA, cat, project, note, src, ps, by, at, deleted}` |
| `recurring` | `{label, cat, payer, split, pctA, day, from, to, every, project, steps:[{from, amount}]}` |
| `projects` | Les espaces : `{name, budget, closed, cats}`. `cats` : catégories qui y sont rangées d'office |

`perso` contient `prefs`, `rules` (règles apprises), `seen` (lignes déjà triées) et `inbox` (`{at, items}`, lignes de banque à trier ; `project` y indique l'espace d'un virement entre vous deux).

- `type` : `depense`, `remboursement` (`payer` a rendu l'argent) ou `solde` (`payer` est la personne à qui l'on doit).
- `split` : `pct` (selon `pctA`), `a` ou `b` (tout pour une personne), `amt` (`shareA` centimes pour `a`).
- `project` : l'espace de la ligne ; vide ou inconnu = espace de base. Un remboursement ou un solde ne compte que dans le sien.
- `ps` : identifiant de la transaction bancaire, pour ne jamais compter une ligne deux fois.
- Supprimer, c'est `deleted: true` : l'autre personne garde la trace.
- Les échéances des charges fixes sont calculées, jamais enregistrées. Pour en modifier une seule, on écrit `expenses` / `r_<charge>_<AAAA-MM>`.
- Ajouter une dépense en SQL : `select interne.ajouter('Courses', 54.30, 'a', categorie => 'courses');`. La changer d'espace : `select interne.espace('<id>', 'Voyage');`
