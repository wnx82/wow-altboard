# Modèle de données des cooldowns de métier (Craft Tracker)

Les cooldowns de production (transmutations, étoffe lunaire…) viennent de l'addon **Craft Tracker**
(MalkDev, version 2.0.0, Interface 16001), installé dans `_forever_\Interface\AddOns\CraftTracker`.
Addon tiers : lu en lecture seule, jamais modifié.

Format établi le 2026-12-01 à partir du **code source** de l'addon (`Core.lua`, 142 lignes) : aucun
fichier `CraftTracker.lua` n'existait encore sur le PC de référence. Les fixtures
`tests/fixtures/crafttracker-*.lua` en sont déduites et devront être confrontées au premier fichier réel.

Fichier : `WTF\Account\<COMPTE>\SavedVariables\CraftTracker.lua` (variable `CraftTrackerDB`, une par
compte et par PC). Écrit par le jeu à la déconnexion et à chaque `/reload`, jamais pendant le jeu.

## `CraftTrackerDB`

```lua
CraftTrackerDB = {
  ["chars"] = {
    ["Alpha - "] = {                     -- UnitName("player") .. " - " .. GetRealmName()
      ["class"] = "PALADIN",             -- jeton de classe
      ["faction"] = "Alliance",
      ["cooldowns"] = {
        ["Transmutation "] = {           -- libellé : nom du sort avant « : » (localisé)
          ["spellID"] = 17187,           -- dernier sort vu pour ce libellé
          ["icon"] = 136243,             -- identifiant de fichier de l'icône
          ["expires"] = 1796150000,      -- fin de la recharge, heure du serveur de jeu (secondes Unix)
          ["announced"] = true,          -- alerte « prêt » déjà affichée dans le chat
        },
      },
    },
  },
  ["options"] = { ["alert"] = true },
  ["minimap"] = {},
}
```

## Comment l'addon relève

| Moment | Ce qui se passe (code source) |
|---|---|
| Connexion (`PLAYER_LOGIN` + 3 s) | Pour le personnage connecté seulement : chaque cooldown connu est relu ; s'il n'est plus en recharge, `expires` devient `min(expires, maintenant)` |
| Fenêtre de métier ouverte ou mise à jour | Chaque recette de la fenêtre est testée ; celles en recharge de **2 h ou plus** sont enregistrées |
| `UNIT_SPELLCAST_SUCCEEDED` du joueur | Seulement si la fenêtre de métier est ouverte ou si le sort a été vu dans cette fenêtre pendant la session ; test une seconde après |
| Clic droit « oublier » | Supprime l'entrée ; elle revient au prochain craft |

- Le libellé est `nom:match("^(.-):")` : « Transmutation : Arcanite » devient `"Transmutation "`
  (espace final en français), « Transmute: Arcanite » devient `"Transmute"`. Les recettes qui
  partagent un cooldown partagent donc une entrée, mais le libellé dépend de la langue du client.
- Pendant le parcours d'une fenêtre, toutes les recettes d'un groupe partagé sont en recharge : la
  même entrée est réécrite pour chacune et garde le **dernier** `spellID` parcouru.
- `expires` = `GetServerTime() + floor(restant)` : plusieurs relevés d'une même utilisation peuvent
  différer d'une ou deux secondes.
- La durée totale de la recharge est lue (`duration`) mais **pas enregistrée**.
- Aucune date d'observation, aucun GUID, aucun historique.
- Le royaume est vide sur WoW Forever depuis le build 71037 : clés `"<Prénom> - "`.

## Ce que l'agent transmet (agent 0.13.0)

Bloc `craftTracker` du compte (voir [API](API.md)) :

```json
{
  "file": { "hash": "…", "modifiedAt": "2026-12-01T18:00:00Z", "size": 812 },
  "characters": [
    { "guid": "Player-9999-00000001", "cooldowns": [
      { "label": "Transmutation", "spellId": 17187, "icon": 136243, "expires": 1796150000 } ] }
  ]
}
```

- Rattachement au GUID d'AltBoard **du même compte** : nom exact (« Prénom Nom »), sinon prénom,
  en tenant compte du royaume quand l'addon en donne un. Plusieurs candidats : ignoré, avec une
  information sur la synchronisation. Inconnu d'AltBoard : ignoré, avec une information.
- Libellé débarrassé des espaces de début et de fin, 80 caractères au plus.
- Entrée ignorée (avertissement) : sort ou heure de fin absent, mal typé ou hors bornes.
- `announced`, `class`, `faction`, `options`, `minimap` ne sont pas lus.

## Ce que le serveur en fait (site 0.39.0)

| Table | Contenu |
|---|---|
| `cooldown_imports` | Un fichier reçu (compte, PC, empreinte, date d'écriture) ; le même fichier reçu de nouveau ne change rien |
| `cooldown_groups` | Un cooldown partagé : libellé affiché, durée apprise |
| `cooldown_group_labels` | Libellés (normalisés) qui désignent le groupe, toutes langues |
| `cooldown_spells` | Sorts vus, rattachés à leur groupe, icône |
| `character_cooldowns` | Dernière heure de fin connue par personnage et par sort, avec le PC et la date du fichier |
| `cooldown_uses` | Utilisations déduites : une par heure de fin distincte d'un groupe (10 min de tolérance) |

### Regroupement indépendant de la langue

Un sort déjà connu donne son groupe ; sinon le libellé normalisé (minuscules, espaces retirés) ;
sinon un groupe est créé. Quand un libellé et un sort désignent deux groupes différents (client
français puis anglais), les deux groupes fusionnent : les états sont gardés par sort, rien n'est
recopié.

### Plusieurs PC, réimports

Chaque PC a son propre fichier. Pour un personnage et un sort, la fin **la plus tardive** l'emporte :
une utilisation plus récente donne toujours une fin plus tardive. Un fichier plus ancien ne peut
donc jamais effacer une recharge connue.

### Durée apprise

`duration_seconds` = plus grand écart observé entre la fin d'une recharge et l'écriture du fichier qui
la contient. C'est une borne basse de la vraie durée, atteinte quand le fichier est écrit juste après
le craft. Un fichier écrit en fin de recharge la sous-estime beaucoup (70 minutes pour une étoffe
lunaire de plusieurs jours) : elle n'est donc qu'affichée (« recharge d'au moins… »), jamais
utilisée dans un calcul.

### Cycle observé

Le bénéfice par jour et le potentiel sur 7 et 30 jours reposent sur le **cycle observé** : le plus
court intervalle entre deux fins de recharge successives d'un même personnage pour un même groupe,
tous personnages confondus (`observedCycles`, utilisations des six derniers mois). C'est une borne
haute de la vraie durée : une utilisation manquée ne fait que l'allonger, et les calculs restent
prudents. Un intervalle de moins de deux heures (seuil de suivi de Craft Tracker) est un doublon,
jamais un cycle. Sans deux utilisations d'un même personnage, ces valeurs restent vides : rien
n'est inventé. Les projections supposent chaque cooldown rentable relancé dès qu'il se termine et
sont affichées comme estimations.

## États calculés (`web/src/lib/professions/engine.ts`)

| État | Condition | Couleur |
|---|---|---|
| Disponible | Fin passée, données fraîches, composants présents ou inconnus | vert |
| Bientôt disponible | Fin dans moins d'une heure | orange |
| En recharge | Fin dans plus d'une heure | bleu |
| Composants manquants | Disponible, mais aucune recette connue du groupe n'est faisable avec les sacs et la banque du personnage | rouge |
| Disponibilité estimée | Fin passée, mais le personnage a été vu (AltBoard) après le dernier fichier Craft Tracker de son compte | gris |
| Données obsolètes | Dernier fichier Craft Tracker du compte plus vieux que 7 jours | gris |
| État inconnu | Recette à cooldown connue (NaowhForever) jamais relevée par Craft Tracker | gris |
| Recette non apprise | Matrice des métiers seulement : le personnage pratique le métier du groupe, ses recettes de ce métier ont été relevées (NaowhForever) et aucune n'est de ce groupe. Sans relevé des recettes, la case reste vide | gris |

Une absence d'information n'est jamais « disponible ».

## Production et statistiques (site 0.40.0)

Calculs dans `web/src/lib/professions`, fonctions pures testées à part du chargement :

- **Plan du jour** (`production.ts`, `planProduction`) : cooldowns disponibles, estimés ou à
  composants manquants, regroupés par personnage, le plus rentable d'abord. Pour chaque action, les
  composants viennent du personnage, puis d'un autre personnage du **même royaume et du même camp**
  (envoi par la poste, le plus gros stock d'abord), sinon d'un achat. Le stock est réservé au fil du
  plan : deux actions ne comptent jamais le même composant. Stocks : sacs et banque du dernier relevé
  AltBoard.
- **Liste de courses** (`shoppingList`) : achats consolidés par objet, au moins cher du prix
  marchand et du prix de l'hôtel des ventes ; un objet sans prix est compté à part, hors total.
- **Choix de la recette** (`compareCooldownRecipes`) : pour chaque cooldown partagé, les recettes
  connues triées par bénéfice ; la première est « à lancer » si son bénéfice est positif. Par jour,
  semaine (×7) et mois (×30) au cycle observé, vides sans cycle.
- **Métiers à monter** (`professionsToLevel`) : rang sous le plus haut plafond observé pour ce
  métier chez vos personnages ; « chez un maître » quand le rang atteint le plafond du personnage.
  Coût de montée et amortissement non calculés : aucune source ne donne les recettes par rang ni les
  chances de gain de point.
- **Statistiques** (`stats.ts`, `summarizeUses`) : une utilisation est datée du fichier qui l'a
  révélée (jour de Bruxelles). Taux d'utilisation = utilisations / occasions, les occasions étant
  les cycles observés écoulés depuis le premier relevé, jamais moins que les utilisations relevées.
  Inactivité : de la fin d'une recharge à la relance suivante (fin suivante moins un cycle), bornée
  à la période ; « oublié » au-delà d'un jour. Valeurs au prix actuel. Ventes relevées : journal
  d'EZAuctioneer pour les objets que produisent les recettes à cooldown, sans preuve qu'ils sortent
  d'un craft. Rangs : dernier relevé AltBoard antérieur à la période comparé au rang actuel.
- **Périodes** (`period.ts`) : 7, 30, 90 ou 365 jours, ou `from`/`to` au format `AAAA-MM-JJ`
  (début avant fin, au plus trois ans, fin bornée à maintenant), jours de Bruxelles.

## Limites

- Un cooldown jamais déclenché depuis l'installation de l'addon, et qui n'était pas en recharge à
  l'ouverture de la fenêtre de métier, n'apparaît pas : état inconnu.
- Le tamis à sel (objet) n'est relevé que si Craft Tracker le voit pendant que la fenêtre de métier
  est ouverte, et si le jeu expose sa recharge comme celle d'un sort : à vérifier en jeu
  ([ROADMAP-PROFESSIONS](../ROADMAP-PROFESSIONS.md), « Actions en jeu »).
- Ni crafts sans cooldown, ni quantités, ni composants consommés, ni récoltes.
