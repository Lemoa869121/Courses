# Mes Courses

Générateur de menus et de listes de courses pour le foyer, façon Jow.

- **Menu** : tirage au hasard (1 à 20 recettes) parmi les recettes filtrées, sans doublon ; 🔄 changer, ✕ retirer, « ＋1 recette », « Choisir… » ; portions par recette ; date du tirage.
- **Filtres** : temps (≤ 35 min), viande, féculent, saison, légume, recherche libre. Viande, féculent et légumes sont déduits des ingrédients ; la saison se règle dans la fiche (aucune = toute l'année). Les desserts ne sont tirés que si le filtre « Dessert » est choisi.
- **Varier les repas** (activé par défaut) : au plus 1 soupe, 2 fois le même féculent, 2 fois le même légume (tomate et carotte exclues), même viande et minimum de recettes rapides réglables.
- **Menus enregistrés** : « 💾 Enregistrer » garde le menu en cours ; « 📅 Menus enregistrés » les liste par date, avec « Reprendre ce menu » et « Effacer ». Partagés avec le foyer.
- **Partager le tirage** : lien (menu de partage du téléphone) qui transmet les recettes, les portions et la date ; ouvert sur un autre téléphone, il propose de remplacer le menu.
- **Fiche recette** : quantités pour le nombre de personnes choisi, étapes à cocher, statut « En cours » / « Réalisée ».
- **Liste** : ingrédients additionnés, triés par rayon, à cocher ; « J'ai » ; rubrique « Placard (à vérifier) » pour sel, huile, épices (option « Inclure le placard ») ; articles libres ; copier, imprimer, envoyer vers Google Keep (menu de partage, un article par ligne).
- **Ajout de recettes** : photo ou PDF (exports WeChef notamment), texte collé (légende Instagram…) ou formulaire ; enregistrées sur GitHub avec une clé d'accès, sinon sur le téléphone.
- **Recherche par ingrédients** : les recettes qui utilisent le plus ce que tu as remontent en tête.

En ligne : https://lemoa869121.github.io/Courses/

## Fichiers

| Fichier | Rôle |
|---|---|
| `recipes.json` | Le carnet de recettes commun (dont 89 recettes HelloFresh reprises de recettes-au-hasard, identifiants `hf-…`) |
| `github.js` | Enregistrement des recettes dans le dépôt (API GitHub) |
| `sync.js` | Fusion du menu, de la liste et des menus enregistrés entre téléphones |
| `menu-logic.js` | Étiquettes déduites des ingrédients, filtres, tirage varié |
| `pdfimport.js` | Lecture des recettes depuis un PDF |
| `lib/` | pdf.js (Mozilla, licence Apache 2.0) |
| `index.html`, `app.js`, `style.css` | L'appli |

## Format d'une recette

```json
{
  "id": "identifiant-unique",
  "name": "Nom",
  "servings": 4,
  "category": "Viande | Poisson | Végé | Pâtes & riz | Soupe | Salade | Dessert | Autre",
  "prepTime": 30,
  "ingredients": [{ "name": "oignon", "qty": 2, "unit": "", "aisle": "Fruits & légumes" }],
  "steps": ["…"],
  "notes": "facultatif"
}
```

Unités : `g kg ml cl l pièce "c. à s." "c. à c." pincée gousse tranche botte sachet boîte pot paquet` ou `""` pour un nombre.
`qty: null` = « selon besoin ».

## Données

Les recettes ajoutées depuis l'appli sont enregistrées dans `recipes.json` via l'API GitHub, avec une clé d'accès personnelle (fine-grained token, droit *Contents : Read and write* sur ce seul dépôt) collée dans *Réglages* sur chaque téléphone. La clé reste dans le navigateur, jamais dans le dépôt. Sans clé, les recettes ajoutées restent sur le téléphone.


Avec la clé GitHub, le menu, la liste de courses (cases cochées, « J'ai », articles libres, quantités modifiées), l'avancement des recettes et les **menus enregistrés** sont partagés entre les téléphones du foyer. Ils sont réunis dans `foyer.json` sur la branche `donnees` (à part, pour ne pas republier le site à chaque case cochée) et fusionnés par `sync.js` : la modification la plus récente gagne, case par case, donc deux personnes qui cochent la liste en même temps ne s'écrasent pas. Chaque téléphone se met à jour à l'ouverture de l'appli et toutes les 30 secondes.

Sans clé, tout reste sur le téléphone. Les réglages (personnes, filtres) restent propres à chaque téléphone.

## Import automatique

`node tools/import-recipes.mjs <dossier>` lit les PDF et photos d’un dossier, ignore ceux déjà traités (`tools/import-log.json`) et les recettes déjà au carnet, et prépare `tools/import-draft.json`. Après relecture : `node tools/import-recipes.mjs --write`.
