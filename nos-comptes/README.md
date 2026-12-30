# Nos comptes

Partage de dépenses à deux, dans l'esprit de Tricount. Appli web installable (Vercel) avec sa base partagée (Supabase) :

- saisie en deux gestes (le montant au pavé, puis une catégorie), en une phrase (`resto 38 hier payé par Léa`) ou détaillée ;
- catégories à créer, renommer, colorer ou masquer, avec un budget par mois et des mots reconnus tout seuls ;
- plusieurs espaces (appart, voyage…), chacun avec son solde et ses remboursements ;
- solde en temps réel sur les deux téléphones, remboursements, charges fixes ;
- tri carte par carte : à droite à deux, à gauche perso ; les magasins déjà connus attendent dans une liste, validée d'un bouton ;
- stats du mois ou de douze mois, à deux ou « ma part », comparées à d'habitude ; un mois où l'un des deux n'a pas noté ses achats est marqué incomplet et n'est comparé à rien ;
- marche hors ligne : ce qui est saisi part au retour du réseau ;
- notification quand l'autre ajoute une ligne ;
- chacun trie ses achats dans son onglet privé, avec règles apprises, magasins « toujours en commun » et détection des doublons : `a` les reçoit chaque matin de sa banque, `b` choisit le relevé PDF de la sienne, lu sur son téléphone ;
- Claude peut lire et compléter les comptes avec le connecteur Supabase.

Ce dépôt est public : il ne contient ni prénom réel, ni montant, ni donnée bancaire, ni secret. La clé de `app/config.js` est la clé publique du projet : ce sont les droits de la base qui protègent les données.

## Fichiers

| Fichier | Rôle |
|---|---|
| `app/logic.js` | Calculs, catégories, lecture des phrases, tri des lignes de banque. Sans dépendance. |
| `app/releve.js` | Lecture d'un relevé PDF : colonnes, dates, montants, et contrôle du total avec les soldes imprimés. |
| `app/base.js` | Synchronisation avec Supabase, file d'attente hors ligne, connexion, notifications. |
| `app/outils.js` | Ce que tous les écrans partagent : état, écritures, messages, une ligne de dépense, les douze colonnes. |
| `app/accueil.js`, `saisie.js`, `liste.js`, `tri.js`, `bilan.js`, `reglages.js` | Un fichier par écran : accueil, ajouter, lignes, trier, stats, réglages et leurs pages. |
| `app/fiches.js` | Les fenêtres : dépense, catégorie, charge fixe, espace, remboursement. |
| `app/app.js`, `app/entree.js` | Assemblage et démarrage ; connexion, invitation, installation, mises à jour. |
| `app/vendor/` | Bibliothèques copiées telles quelles, avec leur origine (`LISEZMOI.txt`). `pdf*.js` n'est chargé que pour lire un relevé. |
| `app/sw.js`, `build.js` | Ouverture sans réseau. `node build.js` prépare `dist/` et numérote la version. |
| `supabase/migrations/` | Tables, droits, invitations, réception des lignes de banque. |
| `supabase/functions/` | `rejoindre` (créer ou refaire un accès) et `notifier`. À déployer sans vérification de JWT : chacune contrôle elle-même l'appelant. |
| `vercel.json` | Construction et en-têtes de sécurité. Dossier racine du projet Vercel : `nos-comptes`. |

## Tests

```
node --test tests/*.test.js                                   # calculs, relevés et synchronisation
node build.js && node tests/ecrans.js                         # tous les écrans, avec Playwright et une fausse base
createdb essai && psql -v ON_ERROR_STOP=1 -d essai -f tests/droits.sql   # droits et réception, sur un Postgres vide
```

`tests/releves.js` imprime de faux relevés dans six mises en page ; `tests/banque.json` vérifie que l'appli et la base reconnaissent de la même façon les magasins, les charges fixes et les virements entre vous.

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
| `expenses` | `{type, label, amount, date, payer, split, pctA, shareA, cat, project, note, src, ps, lot, auto, by, at, deleted}` |
| `recurring` | `{label, cat, payer, split, pctA, day, from, to, every, project, steps:[{from, amount}]}` |
| `projects` | Les espaces : `{name, budget, closed, cats, emoji}`. `cats` : catégories qui y sont rangées d'office |
| `categories` | `{name, emoji, hue, budget, mots, off, at}`. Même `id` qu'une catégorie d'origine : elle la modifie ; sinon elle s'ajoute |

`perso` contient `prefs`, `rules` (règles apprises, par magasin ; `auto` : toujours en commun), `seen` (lignes déjà triées) et `inbox` (`{at, items}`, lignes de banque à trier ; `project` y indique l'espace d'un virement entre vous deux ; vide, le virement se décide sur sa carte).

Les achats de `b` et ses règles ne sont pas en base : ils restent sur son téléphone (`localStorage`, clé `nc:tri`), effacés à la déconnexion. Une ligne d'un relevé dont le total n'a pas pu être vérifié y porte `doute` : elle ne se range jamais toute seule. La base ne garde d'elle que des empreintes de lignes triées, pour ne pas les reproposer.

### Le tri du matin

Une tâche planifiée de Claude lit la banque de `a` en lecture seule, puis passe par deux fonctions fermées à l'appli :

1. `select interne.tri_etat();` dit depuis quand lire, ce qui est déjà connu, et les catégories du couple ;
2. `select interne.recevoir('[{"id":1,"date":"2027-01-02","amount":-54.3,"payee":"CB CARREFOUR FACT 020127","cat":"courses"}]');` range les magasins « toujours en commun » dans les comptes et laisse le reste à trier. Une ligne connue, supprimée ou d'avant la date de départ n'est jamais reprise ; un achat qui ressemble à une ligne déjà notée ou à une charge fixe attend toujours une décision. Un magasin payé par carte ou prélevé n'est jamais pris pour un virement, même s'il porte le prénom de `b`.

- `type` : `depense`, `remboursement` (`payer` a rendu l'argent) ou `solde` (`payer` est la personne à qui l'on doit).
- `split` : `pct` (selon `pctA`), `a` ou `b` (tout pour une personne), `amt` (`shareA` centimes pour `a`).
- `project` : l'espace de la ligne ; vide ou inconnu = espace de base. Un remboursement ou un solde ne compte que dans le sien.
- `ps` : identifiant de la transaction bancaire, pour ne jamais compter une ligne deux fois. Des chiffres pour la banque de `a`, une empreinte en `r…` pour un relevé.
- `lot` : remboursements notés ensemble par « Tout régler », un par espace. La banque n'en montre qu'un virement, du montant de leur somme.
- `auto` : rangée sans rien demander, parce que le magasin est « toujours en commun ». Toujours avec le partage habituel et l'espace de la catégorie, même si un achat précédent a été partagé autrement.
- Supprimer, c'est `deleted: true` : l'autre personne garde la trace.
- Une charge payée deux fois dans un mois, la deuxième à la fin, et absente du mois suivant est comptée sur ce mois suivant, dans les stats seulement (`payeesEnAvance`).
- Les échéances des charges fixes sont calculées, jamais enregistrées. Pour en modifier une seule, on écrit `expenses` / `r_<charge>_<AAAA-MM>`.
- Ajouter une dépense en SQL : `select interne.ajouter('Courses', 54.30, 'a', categorie => 'courses');`. La changer d'espace : `select interne.espace('<id>', 'Voyage');`
