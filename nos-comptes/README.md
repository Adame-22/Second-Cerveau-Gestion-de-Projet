# Nos comptes

Partage de dépenses à deux, dans l'esprit de Tricount, sous forme de page privée Claude (artifact) :

- saisie en une phrase (`resto 38 hier payé par Léa`), en photo de ticket article par article, ou détaillée ;
- solde en temps réel sur les deux téléphones, remboursements, charges fixes, projets avec budget, bilan du mois ;
- tri des lignes de banque PocketSmith (visible du propriétaire seulement), avec règles apprises et détection des doublons ;
- Claude peut lire et compléter les comptes depuis n'importe quelle conversation.

Ce dépôt est public : il ne contient ni prénom réel, ni montant, ni donnée bancaire. Tout cela vit dans la base privée de la page.

## Fichiers

| Fichier | Rôle |
|---|---|
| `app/logic.js` | Calculs, lecture des phrases, lecture de PocketSmith. Sans dépendance. |
| `app/app.js` | Écrans, base partagée, banque, appels à Claude. |
| `app/index.html`, `app/style.css` | Structure et apparence. |
| `tests/logic.test.js` | Tests du moteur : `node --test nos-comptes/tests/*.test.js` |

## Données

Montants en centimes entiers. `a` est le propriétaire de la page, `b` l'autre personne.

| Chemin | Contenu |
|---|---|
| `config/couple` | `{a:{name}, b:{name}, pctA}` : `pctA` est la part habituelle de `a`, en % |
| `expenses/<id>` | `{type, label, amount, date, payer, split, pctA, shareA, cat, project, note, src, ps, by, at, deleted}` |
| `recurring/<id>` | `{label, cat, payer, split, pctA, day, from, to, every, project, steps:[{from, amount}]}` |
| `projects/<id>` | `{name, budget, closed}` |
| `data/users/<uid>/…` | Privé : `prefs`, `rules`, `seen`, `inbox` (lignes de banque à trier) |

- `type` : `depense`, `remboursement` (`payer` a rendu l'argent) ou `solde` (`payer` est la personne à qui l'on doit).
- `split` : `pct` (selon `pctA`), `a` ou `b` (tout pour une personne), `amt` (`shareA` centimes pour `a`).
- `ps` : identifiant de la transaction PocketSmith, pour ne jamais compter une ligne deux fois.
- Les échéances des charges fixes sont calculées, jamais enregistrées. Pour en modifier une seule, on écrit `expenses/r_<charge>_<AAAA-MM>`.

## Droits déclarés par la page

`db` (lecture et écriture réservées aux personnes invitées avec un droit d'écriture), `user`, `sample` avec images, `downloads`, `ui`, et `mcp` sur PocketSmith limité à `get_current_user`, `list_transactions` et `update_transaction` (étiquette « Commun », désactivée par défaut).
