# Modèle de données des cooldowns de métier (Craft Tracker)

Les cooldowns de production (transmutations, étoffe lunaire, tamis à sel…) viennent de l'addon
**Craft Tracker** (MalkDev, Interface 16001), installé dans `_forever_\Interface\AddOns\CraftTracker`.
Addon tiers : lu en lecture seule, jamais modifié.

- **2.0.0** (installée le 2026-12-01) : format établi d'après le code source, fixtures
  `tests/fixtures/crafttracker-fr.lua` et `-en.lua`.
- **2.1.0** (mise à jour le 2026-12-02 au matin) : format confirmé sur les **premiers vrais
  fichiers**, écrits le 2026-12-02 après ouverture des fenêtres Alchimie et Couture en jeu (deux
  comptes ; un tailleur avec son étoffe lunaire en recharge, un personnage sans cooldown). Fixture
  `tests/fixtures/crafttracker-2.1-fr.lua`, calquée sur ces fichiers (noms et GUID fictifs).

Fichier : `WTF\Account\<COMPTE>\SavedVariables\CraftTracker.lua` (variable `CraftTrackerDB`, une par
compte et par PC). Écrit par le jeu à la déconnexion et à chaque `/reload`, jamais pendant le jeu.

## `CraftTrackerDB` (2.1.0)

```lua
CraftTrackerDB = {
  ["chars"] = {
    ["Player-9999-0000000A"] = {         -- UnitGUID("player")
      ["name"] = "Alpha Fictive",        -- nom complet (« Prénom Nom » sur WoW Forever)
      ["class"] = "PALADIN",
      ["faction"] = "Alliance",
      ["cooldowns"] = {
        ["spell:18560"] = {              -- « spell:<sort> » ou « item:<objet> »
          ["kind"] = "spell",            -- « spell » ou « item »
          ["sourceID"] = 18560,          -- sort de la recette, ou objet (tamis à sel : 15846)
          ["name"] = "Etoffe lunaire",   -- libellé affiché (localisé)
          ["icon"] = 132149,             -- identifiant de fichier de l'icône
          ["expires"] = 1800781262,      -- fin de la recharge, heure du serveur de jeu (secondes Unix)
        },
        ["spell:17187"] = {
          ["kind"] = "spell", ["sourceID"] = 17187,
          ["name"] = "Transmutation ",   -- plusieurs transmutations finissent ensemble : nom du groupe
          ["group"] = "Transmutation ",  -- partie du nom du sort avant « : »
          ["icon"] = 136243, ["expires"] = 1796150000,
          ["announced"] = true,          -- alerte « prêt » déjà affichée dans le chat
        },
      },
    },
    ["Bravo - "] = { … },                -- personnage pas encore reconnecté depuis la 2.1.0
  },
  ["options"] = {},
  ["minimap"] = { ["angle"] = -2.02 },
}
```

En **2.0.x**, la clé d'un personnage était `UnitName("player") .. " - " .. GetRealmName()` (`"Alpha - "`,
royaume vide depuis le build 71037), sans `name`, et chaque cooldown était rangé sous son libellé
(`"Transmutation "`) avec `spellID`, `icon`, `expires`. À la connexion d'un personnage, la 2.1.0
déplace sa clé vers son GUID et convertit les cooldowns de **tous** les personnages au nouveau
format : un personnage pas encore reconnecté garde sa clé « Prénom - » avec des cooldowns au
nouveau format.

## Comment l'addon relève (2.1.0)

| Moment | Ce qui se passe (code source) |
|---|---|
| Connexion (`PLAYER_LOGIN` + 3 s), fin de combat | Pour le personnage connecté seulement : chaque cooldown connu est relu ; s'il n'est plus en recharge, `expires` devient `min(expires, maintenant)` |
| Fenêtre de métier ouverte ou mise à jour | Chaque recette de la fenêtre est testée ; celles en recharge de **55 minutes ou plus** sont enregistrées (2 h en 2.0.x) |
| `UNIT_SPELLCAST_SUCCEEDED` du joueur | Seulement si la fenêtre de métier est ouverte ou si le sort a été vu dans cette fenêtre pendant la session ; test une seconde après |
| Sacs mis à jour, banque ouverte | Le **tamis à sel** (objet 15846) est cherché dans les sacs (et la banque quand elle est ouverte) ; sa recharge est enregistrée sous `item:15846` |
| Clic droit « oublier » | Supprime l'entrée ; elle revient au prochain craft |

- Chaque sort en recharge a sa propre entrée. Deux sorts d'un même groupe (« Transmutation : … »)
  dont les fins sont à moins de 5 secondes l'une de l'autre n'en font qu'une, nommée d'après le
  groupe, sous la clé du dernier sort parcouru. L'auteur de l'addon ne sait pas si les
  transmutations partagent leur recharge sur WoW Forever : Fer en or et Mithril en vrai-argent y
  durent une heure et restent à part.
- `expires` = `GetServerTime() + floor(restant)` : plusieurs relevés d'une même utilisation peuvent
  différer d'une ou deux secondes.
- **Débordement d'horloge** : le jeu mesure le temps restant sur le temps écoulé depuis le démarrage
  du PC. Une recharge commencée avant le dernier démarrage a un début « négatif » qui déborde sur
  32 bits : `expires` est alors trop tard de 2^32 ms (49,7 jours). Constaté sur le premier vrai
  fichier (étoffe lunaire annoncée dans 52,8 jours, 3,1 en réalité) ; la fenêtre de l'addon en jeu
  affiche la même erreur. Corrigé par le site (voir plus bas).
- La durée totale de la recharge est lue (`duration`) mais **pas enregistrée**.
- Aucune date d'observation, aucun historique.

## Ce que l'agent transmet (agent 0.14.0, format 11)

Bloc `craftTracker` du compte (voir [API](API.md)) :

```json
{
  "file": { "hash": "…", "modifiedAt": "2026-12-02T13:23:49Z", "size": 405 },
  "addonVersion": "2.1.0",
  "characters": [
    { "guid": "Player-9999-0000000A", "cooldowns": [
      { "label": "Etoffe lunaire", "expires": 1800781262, "spellId": 18560, "icon": 132149 },
      { "label": "Tamis à sel", "expires": 1796200000, "itemId": 15846, "icon": 133849 } ] }
  ]
}
```

- Rattachement au GUID d'AltBoard **du même compte** : par le GUID quand l'addon range le
  personnage sous lui (2.1.0) ; sinon nom exact (« Prénom Nom »), sinon prénom, en tenant compte du
  royaume quand l'addon en donne un. Plusieurs candidats : ignoré, avec une information sur la
  synchronisation. Inconnu d'AltBoard : ignoré, avec une information.
- Libellé : celui qu'affiche l'addon (`name` en 2.1.0, la clé en 2.0.x), débarrassé des espaces de
  début et de fin, 80 caractères au plus.
- Un personnage présent sous deux clés (« Prénom - » puis GUID) : pour un même sort ou objet, la fin
  la plus tardive l'emporte.
- Entrée ignorée (avertissement) : sort, objet ou heure de fin absent, mal typé ou hors bornes ;
  genre (`kind`) inconnu.
- L'heure de fin est transmise telle quelle, débordement d'horloge compris.
- `announced`, `group`, `class`, `faction`, `options`, `minimap` ne sont pas lus.
- L'agent 0.13.0 ne lit pas le format 2.1.0 : il signale le personnage « absent d'AltBoard » (son
  GUID en guise de nom) et ses cooldowns comme entrées incomplètes.

## Ce que le serveur en fait (site 0.39.0)

| Table | Contenu |
|---|---|
| `cooldown_imports` | Un fichier reçu (compte, PC, empreinte, date d'écriture) ; le même fichier reçu de nouveau ne change rien |
| `cooldown_groups` | Un cooldown partagé : libellé affiché, durée apprise |
| `cooldown_group_labels` | Libellés (normalisés) qui désignent le groupe, toutes langues |
| `cooldown_spells` | Sorts vus, rattachés à leur groupe, icône |
| `character_cooldowns` | Dernière heure de fin connue par personnage et par sort, avec le PC et la date du fichier |
| `cooldown_uses` | Utilisations déduites : une par heure de fin distincte d'un groupe (10 min de tolérance) |

Un cooldown d'**objet** (tamis à sel, site 0.42.0) est rangé dans ces tables sous l'opposé de son
identifiant d'objet (`spell_id = -15846`) : aucun sort ni aucune recette n'a d'identifiant négatif.
Il n'a donc ni recette ni bénéfice ; le tableau l'affiche avec son libellé, son icône et son état.

### Débordement d'horloge (site 0.42.0)

Une fin de recharge à plus de 30 jours de l'écriture du fichier, mais à moins de 30 jours une fois
2^32 ms (4 294 967 s) retirées, a subi le débordement décrit plus haut : elle est corrigée
(`unwrapExpires`). Toute autre fin à plus de 30 jours reste écartée, avec un avertissement.

### Regroupement indépendant de la langue

Un sort déjà connu donne son groupe ; sinon le libellé normalisé (minuscules, espaces retirés) ;
sinon un groupe est créé. Quand un libellé et un sort désignent deux groupes différents (client
français puis anglais), les deux groupes fusionnent : les états sont gardés par sort, rien n'est
recopié.

Avec Craft Tracker 2.1.0, le libellé est celui qu'affiche l'addon : « Transmutation » quand
plusieurs transmutations finissent ensemble (recharge partagée), sinon le nom complet du sort
(« Transmutation : Fer en or »). Une transmutation à la recharge indépendante (une heure sur WoW
Forever) reste donc dans son propre groupe ; un sort d'abord vu seul puis sous le libellé du groupe
rejoint ce groupe, comme pour deux langues.

### Plusieurs PC, réimports

Chaque PC a son propre fichier. Pour un personnage et un sort, la fin **la plus tardive** l'emporte :
une utilisation plus récente donne toujours une fin plus tardive. Un fichier plus ancien ne peut
donc jamais effacer une recharge connue.

Exception : une fin **déjà passée à l'écriture du fichier**, plus tardive que la fin connue mais de
moins que la durée apprise, est écartée (ni état, ni utilisation, ni notification). Une nouvelle
utilisation commence après la fin connue et finit donc au moins une durée plus tard. Craft Tracker
2.1.1 produit de telles fins : à une fin de combat pendant le temps de recharge global, il prend ce
temps pour la recharge d'une recette prête et ramène sa fin à « maintenant » (constaté le
2026-12-10). Sans fin connue ou sans durée apprise, la fin est gardée.

### Durée apprise

`duration_seconds` = plus grand écart observé entre la fin d'une recharge et l'écriture du fichier qui
la contient. C'est une borne basse de la vraie durée, atteinte quand le fichier est écrit juste après
le craft. Un fichier écrit en fin de recharge la sous-estime beaucoup (70 minutes pour une étoffe
lunaire de plusieurs jours) : elle n'est donc qu'affichée (« recharge d'au moins… »), jamais
utilisée dans un calcul. Seule exception, en borne basse : écarter une fin impossible (voir plus haut).

### Cycle observé

Le bénéfice par jour et le potentiel sur 7 et 30 jours reposent sur le **cycle observé** : le plus
court intervalle entre deux fins de recharge successives d'un même personnage pour un même groupe,
tous personnages confondus (`observedCycles`, utilisations des six derniers mois). C'est une borne
haute de la vraie durée : une utilisation manquée ne fait que l'allonger, et les calculs restent
prudents. Un intervalle de moins de 55 minutes (seuil de suivi de Craft Tracker 2.1.0) est un
doublon, jamais un cycle. Sans deux utilisations d'un même personnage, ces valeurs restent vides : rien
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
| Probablement disponible | Cooldown jamais relevé chez un personnage que Craft Tracker suit (cité par un fichier de moins de 7 jours, même sans recharge), et aucune autre recharge relevée dans le même métier (site 0.52.0). L'addon n'écrit une recharge que tant qu'elle court : terminée avant le premier relevé, elle n'a laissé aucune trace. Jamais annoncé par une notification | gris |
| Données obsolètes | Dernier fichier Craft Tracker du compte plus vieux que 7 jours | gris |
| État inconnu | Recette à cooldown connue (NaowhForever) jamais relevée par Craft Tracker, chez un personnage qu'il ne suit pas, ou dont une autre recharge du même métier est relevée : les transmutations partagent la leur, et Craft Tracker n'en garde qu'une. Les marquages de NaowhForever qui couvrent au moins 4 recettes, et plus de la moitié, d'un métier d'un personnage sont ignorés (site 0.42.0) : NaowhForever marque toute une fenêtre relevée pendant le temps de recharge global d'un craft, et ne retire jamais ce marquage | gris |
| Recette non apprise | Matrice des métiers seulement : le personnage pratique le métier du groupe, ses recettes de ce métier ont été relevées (NaowhForever) et aucune n'est de ce groupe. Sans relevé des recettes, la case reste vide | gris |

Une absence d'information n'est jamais « disponible », au mieux « probablement disponible ».

## Production et statistiques (site 0.40.0)

Calculs dans `web/src/lib/professions`, fonctions pures testées à part du chargement :

- **Plan du jour** (`production.ts`, `planProduction`) : cooldowns disponibles, estimés, probables ou à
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
- Le tamis à sel est relevé depuis les sacs par Craft Tracker 2.1.0 (dans la banque seulement quand
  elle est ouverte). Pas encore vu dans un vrai fichier : aucun personnage ne l'avait utilisé.
- Un personnage pas encore reconnecté depuis la 2.1.0 garde sa clé « Prénom - » : rattaché par son
  prénom, il est ignoré quand plusieurs personnages du compte portent ce prénom, jusqu'à sa
  prochaine connexion.
- Ni crafts sans cooldown, ni quantités, ni composants consommés, ni récoltes.
