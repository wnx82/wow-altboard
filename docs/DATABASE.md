# Base de données

> Source unique du schéma : `web/src/db/schema.ts` (Drizzle). Migrations générées dans
> `web/drizzle/`. Structure des données d'origine : [ALTBOARD-DATA-MODEL](ALTBOARD-DATA-MODEL.md),
> [LEDGER-DATA-MODEL](LEDGER-DATA-MODEL.md) pour le temps de jeu,
> [AUCTIONATOR-DATA-MODEL](AUCTIONATOR-DATA-MODEL.md) pour les prix,
> [PROFESSIONS-DATA-MODEL](PROFESSIONS-DATA-MODEL.md) pour les recettes,
> [BAGANATOR-DATA-MODEL](BAGANATOR-DATA-MODEL.md) pour le courrier, les enchères et les banques de guilde,
> [EZAUCTIONEER-DATA-MODEL](EZAUCTIONEER-DATA-MODEL.md) pour les scans de l'hôtel des ventes.

## État

| Environnement | État |
|---|---|
| PostgreSQL 17 local (Docker, `127.0.0.1:35432`) | ✅ migrations appliquées et vérifiées dans la base de test (51 tables, 19 migrations, 2026-11-13) |
| Production (PostgreSQL 17 de la pile, Proxmox) | ✅ base `wow_altboard` copiée de contabo le 2026-10-05 (22 tables), migrations jusqu'à `0004` ; `0005` et `0006` (économie) s'appliqueront au prochain déploiement de `main` |

## Isolation

- Base dédiée **`wow_altboard`** ; aucune table dans une base ou un schéma existant.
- En production, PostgreSQL appartient à la pile : une instance, une base, un rôle `wow_altboard`
  qui l'administre, sans aucun autre projet. Elle n'est jamais publiée hors du réseau de la pile.
- L'application et les migrations s'y connectent directement. Le code reste compatible avec
  PgBouncer en mode transaction, utilisé sur l'ancien hôte.
- Garde-fou applicatif (`web/src/db/env.ts`) : toute connexion vers une base dont le nom ne commence
  pas par `wow_altboard` est refusée avant même d'ouvrir une socket ; les tests n'acceptent que
  `wow_altboard*_test`.
- Variables `WOW_DATABASE_URL`, `WOW_DATABASE_URL_DIRECT`, `WOW_TEST_DATABASE_URL` : jamais de nom
  générique, qui pourrait exister dans l'environnement pour un autre projet.

## Tables (79)

Conventions : clés `bigint` générées, dates en `timestamptz`, argent en pièces de cuivre.

### Référentiel

| Table | Clé d'unicité | Contenu |
|---|---|---|
| `machines` | `machine_uuid` | Un PC : UUID généré par l'agent, nom d'hôte (informatif), nom d'affichage, version de l'agent |
| `agent_tokens` | `token_hash` | Jeton d'agent (SHA-256 seulement), libellé, machine liée, révocation |
| `read_tokens` | `token_hash` | Jeton de lecture de `GET /api/read/professions` (SHA-256 seulement), libellé, dernier usage, révocation ; distinct des jetons d'agent (site 0.41.0) |
| `wow_accounts` | `account_key` | Un compte : empreinte du nom de dossier, libellé masqué, nom complet du dossier (agent 0.6.0, sinon null), nom d'affichage |
| `machine_accounts` | `(machine_id, account_id)` | Quel PC a vu quel compte : client, version d'addon, empreinte et date du fichier |
| `account_addon_errors` | `id` | Une erreur Lua gardée par l'addon AltBoard (`AltBoardDB.errors`, dix au plus) sur un PC (`machine_id`) : heure, emplacement, message, version de l'addon (agent 0.11.0). La liste reçue d'un PC remplace la sienne ; une liste vide l'efface, un envoi sans liste n'y touche pas. Index sur `(account_id, occurred_at)` |
| `realms` | `name` | Royaume (nom normalisé). Pas de région : absente d'AltBoard |
| `items` | `item_key` | Référentiel d'objets partagé (`AltBoardDB.items`) |

### Personnages

| Table | Clé | Contenu |
|---|---|---|
| `characters` | `guid` | Identité, niveau, expérience, or, niveau d'objet, guilde, zone, emplacements de sacs et de banque, horodatages de l'addon, dernier fichier Craft Tracker qui cite le personnage (`craft_tracker_at`), hash du contenu |
| `character_machines` | `(character_id, machine_id)` | Quel PC a vu quel personnage |
| `character_stats` | `character_id` | 27 statistiques typées |
| `character_professions` | `(character_id, skill_line)` | Métier, niveau, maximum, principal, ordre |
| `character_equipment` | `(character_id, slot)` | Objet par emplacement (1 à 19), qualité, niveau, ID d'enchantement |
| `character_reputations` | `(character_id, faction_id)` | Palier et valeurs |
| `character_currencies` | `(character_id, name)` | Quantité (la clé est le nom : l'addon ne fournit pas d'identifiant) |
| `character_items` | `(character_id, location, item_key)` | Contenu des sacs (`bags`) et de la banque (`bank`) |
| `character_playtime` | `character_id` | Dernier `/played` connu, date de la mesure, début du niveau en cours (addon Allemano Ledger) |
| `character_level_times` | `(character_id, level)` | Un niveau terminé : temps de jeu, temps réel, date, zone (addon Allemano Ledger) |
| `character_sessions` | `(character_id, started_at)` | Une session de jeu : fin, temps connecté, expérience gagnée, niveaux, zone, étiquette, session encore ouverte (addon Allemano Ledger) |
| `character_runs` | `(character_id, started_at)` | Un donjon ou autre run d'instance : fin, durée, zone, étiquette, expérience gagnée, niveaux, or et gain net (négatifs quand le run a coûté), valeur du butin (addon Allemano Ledger, agent 0.11.0). Recoupe la session qui le contient : il ne compte pas dans le temps de jeu |
| `character_ledger_days` | `(character_id, machine_id, day)` | Finances d'une journée relevées sur un PC : revenus et dépenses par source (`jsonb`, pièces de cuivre), transferts entre personnages, valeur marchande du butin, or en fin de journée, temps connecté (addon Allemano Ledger, agent 0.7.0). Index sur `day` |

Colonnes volontairement absentes, faute de donnée dans AltBoard : genre, région, quêtes. Les
recettes viennent de NaowhForever (tables de l'économie).

### Courrier, enchères et banques de guilde

Relevés par l'addon Baganator, envoyés par l'agent 0.8.0 ; ajoutées par `0013_baganator_holdings`.
Voir [BAGANATOR-DATA-MODEL](BAGANATOR-DATA-MODEL.md). Séparées de `character_items` : l'économie ne
les lit pas.

| Table | Clé | Contenu |
|---|---|---|
| `character_holdings` | `(character_id, location, item_key)` | Courrier (`mail`) et ventes en cours (`auctions`) : quantité, échéance. Remplacés à chaque fichier plus récent |
| `character_holding_sources` | `character_id` | Date et empreinte du dernier fichier Syndicator appliqué au personnage |
| `guild_banks` | `id` ; unique `(account_id, name, realm)` | Une banque de guilde vue depuis un compte : or, noms des onglets (`jsonb`), date et empreinte du relevé. Supprimée avec son compte, ou à la synchronisation quand son royaume n'a plus de personnage du compte |
| `guild_bank_items` | `(guild_bank_id, tab, item_key)` | Contenu d'une banque de guilde par onglet (1 à 16) |

### Historique et journal

| Table | Contenu |
|---|---|
| `character_snapshots` | Un état daté par progression : niveau, expérience et expérience du niveau (`xp_max`), or, niveau d'objet + détail en `jsonb`. Unicité `(character_id, captured_at)` |
| `sync_runs` | Une ligne par synchronisation : machine, statut, compteurs, durée, versions |
| `sync_errors` | Erreurs, avertissements (`agent_warning`) et informations (`agent_notice`, hors `errors_count`) de l'agent rattachés à une synchronisation |

### Économie

Voir [ECONOMY-ENGINE](ECONOMY-ENGINE.md). Ajoutées par `0005_economy`, `0006_farm_open_session`, `0008_economy_audits` et `0010_item_names_price_alerts`.

| Table | Clé | Contenu |
|---|---|---|
| `markets` | `(flavor, auction_key)` | Un hôtel des ventes : client (`_forever_`…) et clé Auctionator (« PvE ») |
| `market_imports` | `(market_id, account_id, content_hash)` | Un relevé Auctionator reçu : compte, machine, synchronisation, date du fichier, objets, premier et dernier jour. Un même contenu n'est importé qu'une fois |
| `market_item_days` | `(market_id, item_key, day)` | Un objet, un jour : plus bas et plus haut des prix minimums, plus grande quantité. Fusion de plusieurs relevés (plus bas des plus bas, plus haut des plus hauts) |
| `market_item_latest` | `(market_id, item_key)` | Dernier prix minimum vu et son jour |
| `vendor_prices` | `item_key` | Prix chez un marchand (`AUCTIONATOR_VENDOR_PRICE_CACHE`) |
| `recipes` | `spell_id` | Recette : métier, objet produit, quantité, temps de recharge |
| `recipe_reagents` | `(spell_id, item_id)` | Composants d'une recette |
| `character_recipes` | `(character_id, spell_id)` | Recettes connues d'un personnage, remplacées à chaque fichier plus récent |
| `character_recipe_sources` | `character_id` | Date et empreinte du dernier fichier NaowhForever appliqué |
| `farm_sessions` | `id` | Session de farm : personnage, libellé, relevés des sacs de début et de fin (`start_source_at`, `end_source_at`), argent. Index unique partiel : une seule session ouverte par personnage |
| `farm_session_items` | `(session_id, phase, location, item_key)` | Inventaire au début (`start`) et à la fin (`end`), sacs et banque |
| `opportunity_runs` | `id` | Un calcul d'opportunités : marché, date, version du moteur, paramètres et base (`jsonb`), dernier import, jour des données |
| `opportunities` | `(run_id, rank)` | Une recommandation : type, objet ou recette, valeur, confiance, horizon, raisons, entrées (`jsonb`) |
| `economy_audits` | `(market_id, day)` | Audit du jour rédigé par l'assistant : jour (Europe/Brussels), calcul dont viennent ses faits (`run_id`, vidé si ce calcul disparaît), jour des données, modèle, texte, date de rédaction. Réécrit le même jour, il remplace le précédent |
| `price_alerts` | `id` ; unique `(market_id, item_key, direction)` | Alerte de prix : marché, objet, sens (`below` ou `above`), seuil en pièces de cuivre (strictement positif), `notified_at` : franchissement en cours déjà annoncé au webhook (null : alerte armée, [NOTIFICATIONS](NOTIFICATIONS.md)). Supprimée avec son marché |
| `item_names` | `item_id` | Nom de repli d'un objet jamais possédé : nom, qualité, source (`wago` ou `client`), version du jeu (`build` ; `era:<version>` pour un nom pris dans Classic Era, depuis le site 0.48.0, faute de ligne dans la table de WoW Forever). Un import `wago` ne remplace jamais une ligne `client` et supprime ses propres lignes d'une version précédente |
| `icon_files` | `file_id` | Nom de fichier d'une icône du jeu (`inv_scroll_03`) sous l'identifiant que relève l'addon (`items.icon`), version du jeu (`build`). Importé de la table `ManifestInterfaceData` de wago.tools ; un import supprime les icônes d'une version précédente |
| `item_icons` | `item_id` | Icône d'un objet (`file_id`, clé de `icon_files`), version du jeu (`build`). Importée de la table `Item` de wago.tools avec `icon_files`, dans la même transaction ; sert aux objets que l'addon n'a jamais relevés (catalogue, recettes, recherche) |
| `item_tooltips` | `item_key` | Bulle d'un objet relevée chez Wowhead (WoW Forever, en français) : `item_key` `1234` ou `1234:567` (suffixe aléatoire), `status` (`ok`, ou `missing` quand Wowhead ne connaît pas l'objet), `lines` (jsonb, lignes structurées de `lib/wow/wowhead-tooltip.ts` : texte et couleur, jamais de HTML), `fetched_at`. Remplie à la première demande de `/api/items/tooltip`, ou par les boutons de la section BiS d'une fiche pour les objets possédés (« BiS de mes objets »), relue après 30 jours (3 pour `missing`) ; une bulle ancienne sert quand Wowhead ne répond pas |
| `wowhead_guides` | `key` | Guide de Wowhead pour WoW Forever, lu à la demande (onglet BiS d'un personnage) : `key` `warrior/fury` (guide « Best in Slot » d'une spécialisation, `data` : sections par emplacement, lignes classées, source, raid) ou `raid/onyxias-lair` (`data` : butin du repaire), `url`, `title`, `modified_at` (mise à jour chez Wowhead), `fetched_at`. La table garde aussi les listes BiS et pré-BiS de wowtbc.gg (site 0.53.0) : `key` `wowtbc/fury-warrior`, `data` : listes par emplacement, objets et enchantements cités, et niveau d'objet de tous les objets (`levels`, depuis le site 0.57.0) ; `title` et `modified_at` vides. Relu quand le BiS est demandé et qu'il a plus de 24 h, ou sur « Actualiser » s'il a plus de 2 min ; un guide gardé sert quand le site d'origine ne répond pas |
| `item_specs` | `item_id` | Objet du jeu (tous depuis `0017`) : classe (`item_class` : 2 arme, 4 armure, 0 consommable, 7 artisanat…), sous-classe (`subclass` : type d'armure, d'arme, de composant…), emplacement (`inventory_type`) de la table `Item` de WoW Forever ; niveau d'objet, niveau requis, classes autorisées (`allowable_class`, null pour toutes) et liaison (`bonding`, depuis `0018` : 0 aucune, 1 quand ramassé, 2 quand équipé, 3 quand utilisé, 4 et 5 objet de quête) de sa table `ItemSparse`, sinon de celle de WoW Classic Era (`level_source` `wowf` ou `era`, null sans niveau connu). `build` : « WoW Forever/Classic Era » ; un import supprime les lignes d'une autre version |

### Scans EZAuctioneer

Voir [EZAUCTIONEER-DATA-MODEL](EZAUCTIONEER-DATA-MODEL.md). Ajoutées par `0023_ezauctioneer_scans`.
Séparées des tables d'Auctionator : les clés de marché des deux addons ne se correspondent pas.

| Table | Clé | Contenu |
|---|---|---|
| `scan_markets` | `id` ; unique `(flavor, market_key)` | Un hôtel des ventes vu par EZAuctioneer : client, clé de l'addon, région, royaume (nom que donne le jeu), maison (`faction` ou `neutral`), faction (renseignée si et seulement si la maison est `faction`), première et dernière réception |
| `scan_imports` | `id` ; unique `(scan_market_id, account_id, content_hash)` | Un contenu reçu : compte (supprimé avec lui), machine, synchronisation (null si purgée), empreinte et date du fichier, objets, relevés, premier et dernier scan. Un même contenu n'est importé qu'une fois |
| `market_scans` | `(scan_market_id, scanned_at)` | Un scan : enchères, objets distincts et origine (`own`, `external`) quand l'addon en a gardé le rapport ; objets relevés et unités, recomptés à chaque import |
| `market_item_scans` | `(scan_market_id, item_key, scanned_at)` | Un relevé : objet (`item_id`, tiré de la clé `i:<objet>[:s…]`), 25e percentile du prix (strictement positif), unités en vente. Jamais modifié une fois reçu ; résumé par jour au-delà de 60 jours |
| `market_item_scan_days` | `(scan_market_id, item_key, day)` | Un objet, un jour (heure de Bruxelles) au-delà de 60 jours : plus bas, médiane, plus haut des prix (plus bas ≤ médiane ≤ plus haut), plus grand nombre d'unités, nombre de scans |

### Prix NaowhForever

Voir [NAOWH-MARKET-DATA-MODEL](NAOWH-MARKET-DATA-MODEL.md). Ajoutées par `0027_naowh_market`.
Séparées des tables d'Auctionator et d'EZAuctioneer : les maisons de Naowh n'y sont pas encore
rapprochées. Prix à l'unité, en pièces de cuivre, strictement positifs.

| Table | Clé | Contenu |
|---|---|---|
| `naowh_houses` | `id` ; unique `(flavor, house_key)` | Une maison vue par NaowhForever : client, clé de l'addon (`<royaume>-<camp>`), royaume (nom que donne le jeu, ou numéro du serveur), camp (`Alliance`, `Horde` ou `Blackwater`), première et dernière réception |
| `naowh_imports` | `id` ; unique `(house_id, account_id, content_hash)` | Un contenu reçu : compte (supprimé avec lui), machine, synchronisation (null si purgée), empreinte et date du fichier, heure du scan, objets, jours. Un même contenu n'est importé qu'une fois |
| `naowh_prices` | `(house_id, item_id)` | Dernier prix connu d'un objet : plus bas et annonces, datés par `priced_at` ; médiane pondérée par la quantité, datée par `median_at`. Un des deux prix au moins. Chacun n'est remplacé que par un relevé au moins aussi récent |
| `naowh_price_days` | `(house_id, item_id, day)` | Un objet, un jour UTC (jour de l'addon) : médiane, annonces, heure de l'historique reçu (`recorded_at`). Remplacé seulement par un historique écrit plus tard ; gardé sans limite |
| `naowh_feed_houses` | `id` ; unique `(flavor, region, blizzard_house_id)` | Une maison du flux de prix livré avec l'addon : client, région (1 Amériques, 3 Europe), identifiant de Blizzard, camp, heure des données de Blizzard (`feed_time`), empreinte du fichier, objets |
| `naowh_feed_prices` | `(feed_house_id, item_id)` | Prix d'un objet dans la dernière version du flux : plus bas, médiane, annonces. Remplacés en bloc par une version plus récente |

### Cooldowns de métier (Craft Tracker)

Voir [CRAFTTRACKER-DATA-MODEL](CRAFTTRACKER-DATA-MODEL.md). Ajoutées par `0028_profession_cooldowns`.
Les cooldowns partagés (toutes les transmutations, par exemple) sont des groupes appris des fichiers
reçus, sans liste figée ni durée codée en dur. Heures en UTC.

| Table | Clé | Contenu |
|---|---|---|
| `cooldown_imports` | `id` ; unique `(account_id, machine_id, file_hash)` | Un fichier `CraftTracker.lua` reçu : compte (supprimé avec lui), machine, synchronisation (null si purgée), empreinte et date du fichier, version de l'addon, personnages et cooldowns reçus, utilisations déduites. Un même fichier d'un même PC n'est importé qu'une fois |
| `cooldown_groups` | `id` | Un cooldown partagé : libellé (le premier reçu), durée apprise en secondes (null tant qu'inconnue ; ne fait que croître, c'est un minimum) |
| `cooldown_group_labels` | `label` | Libellé normalisé (casse, espaces) de l'addon, dans chaque langue de client, et son groupe |
| `cooldown_spells` | `spell_id` | Sort vu en recharge, son groupe, son icône, première et dernière réception. Deux groupes qui se révèlent identiques (même sort sous deux libellés) sont fusionnés dans le plus ancien. Un objet à recharge (le tamis à sel, site 0.42.0) y est rangé sous l'opposé de son identifiant d'objet (`-15846`), comme dans `character_cooldowns` et `cooldown_uses` |
| `character_cooldowns` | `(character_id, spell_id)` | Dernière fin de recharge connue d'un personnage pour un sort, heure du fichier qui l'a donnée, machine. Ne recule jamais, quel que soit le PC |
| `cooldown_uses` | `id` ; unique `(character_id, spell_id, expires_at)` | Une utilisation déduite : nouvelle fin de recharge. Deux fins du même groupe à moins de 10 minutes (deux PC) ne font qu'une utilisation |

### Revente

Portefeuille et affaires d'EZAuctioneer (agent 0.11.0), voir [RESALE](RESALE.md). Ajoutées par
`0026_resale_runs_errors`.

| Table | Clé | Contenu |
|---|---|---|
| `resale_portfolios` | `id` ; unique `(account_id, machine_id, portfolio_key)` | Portefeuille d'un personnage dans le fichier d'un compte sur un PC (supprimé avec le compte) : clé de l'addon, royaume (vide si inconnu de l'addon), nom, personnage du site (null s'il est inconnu ou ambigu ; remis à null quand le personnage est supprimé), bilan cumulé de l'addon (gain réalisé, signé ; ventes, commissions, invendus, dépôts perdus, issues inconnues), dernière réception. Bilan remplacé à chaque envoi de ce PC, remis à zéro quand le portefeuille disparaît de son fichier |
| `resale_positions` | `(portfolio_id, item_key)` | Objet détenu pour la revente : `item_id`, quantité, coût d'achat restant, unités en vente, date d'ouverture. Remplacées à chaque envoi |
| `resale_auctions` | `(portfolio_id, auction_id)` | Annonce suivie : objet, quantité (au moins 1), prix unitaire, dépôt, commission (0 à 1), marché, mise en vente. Remplacées à chaque envoi |
| `resale_events` | `(portfolio_id, entry_hash)` | Entrée du journal : heure, type (`buy`, `post`, `sale`, `pending`, `expire`, `cancel`, `unknown`, `remove`), objet, quantité, montant, commission, gain (signé), prix unitaire, dépôt, source, réception. Jamais modifiée ni retirée : le journal s'accumule au-delà des 200 entrées de l'addon. Index sur `(portfolio_id, occurred_at)` |
| `resale_deals` | `(scan_market_id, rank)` | Affaire repérée au dernier scan d'un marché, dans l'ordre de l'addon : heure du scan, objet, type (`resale`, `vendor`), source, quantité, coût, revente visée à l'unité, profit (signé) et rendement estimés, offres, marché étroit, état de l'annonce. La liste d'un scan plus récent remplace la précédente |

### Objectifs par personnage

Sortes et règle d'atteinte : `web/src/lib/goals/evaluate.ts`. Un objectif automatique (niveau,
métier, réputation, objet possédé, or, niveau d'objet moyen, monnaie) est daté par la
synchronisation qui le fait atteindre, ou à son ajout s'il l'est déjà ; atteint une fois, il le
reste. Un objectif `manual` se coche sur la fiche.

| Table | Clé | Contenu |
|---|---|---|
| `character_goals` | `id` | Un objectif : personnage, position, libellé, sorte, paramètres (`jsonb` : `target`, `subject`), date d'atteinte, date de son annonce par webhook (`notified_at`, [NOTIFICATIONS](NOTIFICATIONS.md)). Supprimé en cascade avec le personnage |
| `goal_templates` | `id` | Un modèle, par son nom (unique). Indépendant des personnages : survit à leur réinitialisation |
| `goal_template_items` | `id` | Objectif d'un modèle, sans date : position, libellé, sorte, paramètres |

### Carnet : notes, étiquettes et listes à cocher

Saisis sur le site, jamais par l'agent. Une coche vaut pour la période commencée à la dernière
remise à zéro (jour de Bruxelles, `web/src/lib/checklists/period.ts`) : la suivante repart à zéro
sans rien effacer.

| Table | Clé | Contenu |
|---|---|---|
| `character_notes` | `character_id` | Note libre d'un personnage, 1 à 2 000 caractères ; pas de ligne sans note. Supprimée en cascade avec le personnage |
| `character_bis_specs` | `character_id` | Spécialisation retenue pour le BiS niveau 60 d'un personnage (clé de `lib/wow/bis/specs.ts`, `warrior/fury`) ; pas de ligne tant que le BiS n'a pas été demandé. Supprimée en cascade avec le personnage |
| `character_bis_choices` | `(character_id, list, slot)` | Choix de l'utilisateur dans une liste BiS (site 0.57.0) : `list` `warlock/affliction:t1` (spécialisation et liste), `slot` emplacement de la liste (`finger 1`), `item_id` objet retenu et `enchant_id` enchantement retenu (sort de `enchants-data.ts`), null là où le conseil de la liste vaut ; jamais null tous les deux. Un objet que la liste ne cite plus est ignoré à l'affichage, pas effacé. Supprimée en cascade avec le personnage |
| `character_tags` | `(character_id, tag)` | Étiquette d'un personnage (« principal », « reroll », « banque »…), en minuscules, 24 caractères au plus, 8 par personnage. Supprimée en cascade avec le personnage |
| `checklist_items` | `id` | Une tâche : intitulé (80 caractères au plus), période (`daily`, `weekly`), position, clé d'origine (`source_key`, unique ; `writ:<commission>` pour une commission suivie depuis la page Commissions, null pour une tâche saisie). Survit à la réinitialisation des personnages |
| `checklist_item_characters` | `(item_id, character_id)` | Personnage concerné par une tâche. Supprimé avec la tâche ou le personnage |
| `checklist_checks` | `(item_id, character_id, period_start)` | Coche d'une tâche par un personnage pour la période qui commence ce jour-là. Supprimée avec son lien ; purgée au-delà de 30 jours |

### Liste d'achats

Saisie sur le site (page Achats, boutons de la page Commissions), jamais par l'agent.

| Table | Clé | Contenu |
|---|---|---|
| `shopping_items` | `id` ; `item_id` unique | Objet du jeu à acheter : quantité (1 à 100 000), origine (« Commissions », 40 caractères au plus), date d'achat coché (null : à acheter). 500 objets au plus. Ajouter un objet déjà listé augmente sa quantité et le remet à acheter. Survit à la réinitialisation des personnages |

### Plan des personnages

Saisi sur le site (page Personnages : plan collé, ajout, modification, liens), jamais par l'agent.

| Table | Clé | Contenu |
|---|---|---|
| `roster_slots` | `id` ; `character_id` unique (null permis) | Emplacement prévu sur un compte : position, classe (jeton du jeu), deux métiers au plus (ligne de compétence, distincts), personnage lié (null : à créer). 50 emplacements au plus par compte. Supprimé avec le compte ; le personnage supprimé rend l'emplacement à créer (`set null`). Survit à la réinitialisation des personnages, sans ses liens |
| `roster_heritage` | `(account_id, skill_line)` | Palier 150 d'un métier d'artisanat sur un compte (point d'héritage) : emplacement désigné (null : le premier du plan qui prévoit le métier ; `set null` quand il est retiré) et coche manuelle (`checked_at`, null : non cochée). Le palier atteint par synchronisation n'est pas stocké : la page le calcule. Supprimé avec le compte |

### Surveillance des serveurs de jeu

| Table | Contenu |
|---|---|
| `server_status_checks` | Un contrôle d'un service (`auth`, `game`) par le serveur web : date, statut, constat, latence, adresses jointes sur adresses sondées, source, code d'erreur. Sans lien avec les autres tables ; lignes de plus de 8 jours purgées par l'application ([SERVER-STATUS](SERVER-STATUS.md)) |

### Réglages du site

| Table | Contenu |
|---|---|
| `app_settings` | Réglages de la page **Paramètres**, sur une seule ligne (`id = 1`), créée à la première écriture. Adresses surveillées par service (vide : rien n'est surveillé ; absente : l'environnement du serveur s'applique) et libellé d'environnement ([SERVER-STATUS](SERVER-STATUS.md)) ; date limite et date de la dernière réinitialisation des personnages ; début de l'historique des prix et commission de l'hôtel des ventes ; webhook des notifications (adresse, jeton, événements, délai d'un PC muet) ; heure et jour de la remise à zéro des listes à cocher (null : 5 h, mercredi) ; cooldowns de métier suivis, par sort, et délai de leur rappel (null : étoffe lunaire et arcanite, une heure) ; personnages dont la notification « Repos plein » est coupée |
| `notification_state` | Où en sont les notifications, sur une seule ligne (`id = 1`), créée au premier passage : dernier relevé et dernier contrôle de serveur examinés, PC muets déjà signalés (`jsonb`), semaine du dernier rapport hebdomadaire, cooldowns de métier déjà annoncés (`cooldown_notices`, `jsonb`, null tant qu'ils ne sont pas relevés) et jour du dernier résumé des cooldowns, personnages déjà au repos plein (`rested_characters`) ([NOTIFICATIONS](NOTIFICATIONS.md)) |

### Accès au tableau de bord

| Table | Contenu |
|---|---|
| `admin_users` | Adresse, hash scrypt du mot de passe, préférences d'affichage du compte : ordre et visibilité des blocs de l'accueil (`home_layout`), pages épinglées dans l'en-tête (`pinned_pages`) |
| `sessions` | Empreinte de l'identifiant de session, expiration |

## Contraintes

37 clés primaires, 38 clés étrangères, 10 contraintes d'unicité, 22 contraintes de validation
(`slot` entre 1 et 19, `location` ∈ `bags`/`bank`, quantités, or et durées positifs, statut de
synchronisation ; service, statut et nombre d'adresses jointes d'un contrôle de serveur ; ligne
unique des réglages ; plus bas ≤ plus haut, prix et quantités positifs, type d'opportunité, phase
et fin d'une session de farm), plus l'index unique partiel des sessions de farm ouvertes. Comptés
dans `pg_constraint` de la base de test le 2026-11-06.

Suppression d'un personnage : ses tables filles et ses snapshots suivent (`ON DELETE CASCADE`).
Un compte, un royaume ou une machine référencé ne peut pas être supprimé directement : la
suppression d'un compte (ci-dessous) retire d'abord ce qui le référence.

## Suppression d'un compte

Sur la page **Comptes**, mot de passe à l'appui, par exemple pour la copie d'un dossier
`WTF\Account` qu'un PC n'a envoyée qu'une fois. Une transaction, sous le verrou des
synchronisations :

| Étape | Effet |
|---|---|
| Personnages | ceux du compte, avec leurs tables filles et leurs snapshots |
| Marché | les `market_imports` du compte ; `market_item_latest.import_id` passe à null. Les prix de `market_item_days` restent : fusionnés jour par jour avec ceux des autres comptes, ils ne s'en séparent plus |
| Scans | les `scan_imports` du compte (cascade). Les relevés de `market_item_scans` restent : un même relevé peut venir de plusieurs comptes |
| Prix NaowhForever | les `naowh_imports` du compte (cascade). Les prix et les jours restent : déjà fusionnés avec ceux des autres comptes |
| Cooldowns de métier | les `cooldown_imports` du compte (cascade) ; les états et utilisations des personnages du compte partent avec eux. Groupes et sorts restent : partagés entre comptes |
| Revente | les portefeuilles du compte, avec positions, annonces et journal (cascade), et ses erreurs d'addon. Les affaires (`resale_deals`) restent : elles appartiennent au marché |
| Liens | les lignes `machine_accounts` du compte, puis le compte lui-même |
| Royaumes | un royaume resté sans personnage est supprimé |

Un PC qui garde le dossier recrée le compte quand l'agent renvoie le fichier, c'est-à-dire dès
qu'il change : supprimer d'abord le dossier sur le PC.

## Réinitialisation des personnages

Prévue pour la sortie officielle du jeu : les personnages de la bêta n'existent plus chez Blizzard,
mais leurs fichiers restent sur les PC. Elle se lance dans **Paramètres**, mot de passe à l'appui,
avec une **date limite** (par défaut : l'instant de la demande).

| Étape | Effet |
|---|---|
| Suppression | tout personnage dont `source_last_seen_at` est antérieur à la date limite, avec ses tables filles et ses snapshots |
| Royaumes | un royaume resté sans personnage est supprimé |
| Date limite | retenue dans `app_settings.characters_cutoff_at` ; la date de la demande dans `characters_reset_at` |
| Conservés | comptes, machines, jetons, journal des synchronisations, référentiel d'objets, historique des serveurs, modèles d'objectifs et tâches des listes à cocher (les objectifs, notes, étiquettes, liens et coches des personnages supprimés partent avec eux) |

Une transaction, sous le verrou des synchronisations : aucune ne s'intercale. La suppression est
définitive ; seule une sauvegarde de la base permet de revenir en arrière
(voir [DEPLOYMENT](DEPLOYMENT.md)). Relancer avec une date plus ancienne n'efface rien de plus et
réadmet les personnages vus en jeu depuis cette date.

## Règles d'écriture

Une synchronisation = **une transaction**, sérialisée par un verrou consultatif de transaction.
En cas d'erreur, tout est annulé, puis l'échec est journalisé à part (`sync_runs` en `failed`).

| Situation | Effet |
|---|---|
| GUID inconnu | Personnage créé, premier snapshot |
| GUID inconnu, `lastSeen` antérieur à la date limite de la dernière réinitialisation | Rien n'est créé (`characters_stale`) : un PC qui garde le fichier de la bêta le renvoie à chaque envoi. Un personnage déjà connu n'est pas concerné |
| `lastSeen` reçu **plus ancien** que celui stocké | Rien n'est modifié (`characters_stale`) : un PC en retard n'écrase pas un état plus récent |
| Contenu identique (hash canonique) | Rien n'est modifié (`characters_unchanged`) |
| Contenu différent | Personnage mis à jour ; tables filles remplacées |
| Bloc daté (`bank`, `bags`, `stats`) absent ou plus ancien que celui stocké | Bloc conservé : un PC qui n'a jamais ouvert la banque n'efface pas celle relevée ailleurs |
| Personnage absent du fichier | Jamais supprimé : l'absence ne prouve pas la suppression en jeu |
| Même compte depuis deux PC | Un seul `wow_accounts`, deux `machine_accounts` |
| Niveau terminé (`playtime.levels`) | Ajouté, jamais retiré ; une valeur connue n'est jamais remplacée par une absence. Appliqué même quand `lastSeen` est plus ancien : chaque PC ne connaît que les niveaux gagnés chez lui |
| Total `/played` et niveau en cours | Remplacés seulement par une mesure au moins aussi récente (`measured_at`) |
| Session de jeu (`sessions`) | Ajoutée, jamais retirée, même quand `lastSeen` est plus ancien. Une session close remplace sa version ouverte ; une version ouverte n'en remplace une autre que si elle est au moins aussi récente, et jamais une session close |
| Journée de finances (`finances`) | Rangée par PC : le fichier d'un PC remplace ses propres journées, même quand `lastSeen` est plus ancien, et ne touche pas celles d'un autre PC. Un jour sorti du fichier reste en base. La page additionne les PC, sauf une journée identique reçue de deux PC (dossier `WTF` copié), comptée une fois |
| Noms du cache du jeu (`itemNames`) | Langue `frFR` seulement ; remplace le nom existant (source `client`), garde la qualité connue |
| Prix NaowhForever (`naowhMarket`) | Contenu déjà reçu du compte : rien. Sinon, plus bas et médiane remplacés chacun par un relevé au moins aussi récent (ou si le prix connu n'était pas daté), jour d'historique par un historique écrit plus tard. Seules les lignes nouvelles ou modifiées sont écrites |
| Flux de prix NaowhForever (`naowhFeeds`) | Une maison remplacée en bloc par des données de Blizzard plus récentes ; une maison absente d'une version garde la précédente |

Tous les hash sont calculés sur un JSON **canonique** (clés triées) : le client WoW réécrit ses
tables dans un ordre différent à chaque sauvegarde.

### Délais

Chaque transaction qui prend le verrou des synchronisations (synchronisation, réinitialisation des
personnages, suppression d'un compte) pose d'abord ses délais côté serveur, valables jusqu'à sa fin
(`set_config(…, true)`, l'équivalent de `SET LOCAL`) :

| Paramètre | Valeur | Dépassé |
|---|---|---|
| `lock_timeout` | 8 s | verrou toujours tenu : erreur `55P03`, rien n'est écrit (`503 sync_busy` pour l'agent) |
| `statement_timeout` | 12 s | requête annulée : erreur `57014`, transaction annulée (`503 timeout`, `sync_runs` en `failed`) |
| `idle_in_transaction_session_timeout` | 30 s | transaction ouverte sans requête : fermée par le serveur |

Ces délais restent sous le `query_timeout` du pool (15 s, côté client) : c'est le serveur qui annule,
et la connexion revient propre au pool. Avant, une attente du verrou qui dépassait `query_timeout`
rendait la connexion au pool au milieu d'une transaction que PostgreSQL poursuivait.

## Snapshots

Un snapshot est créé quand le **hash de progression** diffère de celui du dernier snapshot du
personnage. Entrent dans ce hash : niveau, expérience, or, niveau d'objet, guilde, métiers (niveau,
maximum), équipement (objet, enchantement), réputations (palier, valeur), monnaies.

N'y entrent pas : zone, expérience reposée, statistiques, horodatages, contenu des sacs, temps de jeu,
sessions. Une
connexion sans progression met donc le personnage à jour sans créer d'historique.

La comparaison se fait avec le **dernier** snapshot seulement : un retour à un état antérieur
(100 po → 200 po → 100 po) est bien historisé. L'unicité `(character_id, captured_at)` rend le
rejeu d'une synchronisation sans effet.

## Index

Outre les index des contraintes : `characters(account_id)`, `characters(realm_id)`,
`sync_runs(machine_id, started_at)`, `sessions(expires_at)` et
`server_status_checks(service, checked_at)`. Depuis le site 0.27.0 (migration `0020`), les lectures
d'une période tous personnages confondus (`character_snapshots(captured_at)`,
`character_sessions(started_at)`, `sync_runs(started_at)`) et les clés étrangères que la purge
remet à null ou supprime en cascade (`sync_run_id` de `character_snapshots`, `market_imports` et
`sync_errors` ; `market_item_latest(import_id)`, `opportunity_runs(last_import_id)`,
`economy_audits(run_id)`). Les pages lisent leurs données en un nombre fixe de requêtes (4 pour la
liste, lancées ensemble, vérifié par test avec 1, 5 et 50 personnages). Au volume de novembre 2026
(54 Mo), PostgreSQL peut encore préférer un parcours complet : ces index servent quand l'historique
grossit.
Depuis le site 0.31.0 (migration `0023`) : `market_item_scans(scan_market_id, scanned_at)` pour
les scans d'une période et la purge, `scan_imports(account_id)` et `scan_imports(sync_run_id)`
pour la suppression d'un compte et la purge du journal.
Depuis le site 0.37.0 (migration `0026`) : `resale_events(portfolio_id, occurred_at)` et
`account_addon_errors(account_id, occurred_at)`.
Depuis le site 0.38.0 (migration `0027`) : `naowh_price_days(house_id, day)` pour l'historique
d'une maison, `naowh_imports(account_id)` et `naowh_imports(sync_run_id)` pour la suppression d'un
compte et la purge du journal.
Depuis le site 0.39.0 (migration `0028`) : `cooldown_imports(account_id, file_modified_at)` pour la
fraîcheur des données de chaque compte, `cooldown_spells(group_id)`,
`cooldown_group_labels(group_id)`, `character_cooldowns(spell_id)`, `cooldown_uses(spell_id)` et
`cooldown_uses(character_id, expires_at)`.
Depuis le site 0.45.0 (migration `0031`) : index unique `checklist_items(source_key)`, qui retrouve
la tâche d'une commission suivie.

## Durée de conservation

Une purge quotidienne (`web/src/lib/maintenance/retention.ts`, dix minutes après le démarrage puis
chaque jour) ne touche que ce qui se refait ou ne sert qu'au diagnostic :

| Table | Gardé |
|---|---|
| `sync_runs` (et `sync_errors`, en cascade) | 180 jours ; la dernière synchronisation de chaque PC et sa dernière réussie restent. Relevés et imports de prix gardent leur ligne, sans le lien |
| `opportunity_runs` (et `opportunities`, en cascade) | les 30 derniers calculs de chaque marché, plus ceux qu'un audit du jour cite |
| `server_status_checks` | 8 jours ([SERVER-STATUS](SERVER-STATUS.md)) |
| `sessions` | jusqu'à leur expiration |
| `checklist_checks` | 30 jours : une coche ne vaut que pour sa période, d'une semaine au plus |
| `market_item_scans` | 60 jours entiers (heure de Bruxelles) ; les jours plus anciens sont résumés dans `market_item_scan_days`, puis supprimés. Un relevé arrivé après le résumé de son jour s'y ajoute (bornes et comptes exacts, médiane de la partie la mieux relevée) |

L'historique des personnages (relevés, sessions, temps par niveau, finances) et celui des prix
(`market_item_days`, `market_item_scan_days`) ne sont jamais purgés : ils n'existent nulle part ailleurs.

## Migrations

```bash
cd web
npm run db:generate          # après modification de src/db/schema.ts
npm run db:migrate           # applique sur WOW_DATABASE_URL_DIRECT, sinon WOW_DATABASE_URL
npm run db:migrate:test      # applique sur la base de test
```

En production, le service `migrate` de la pile les applique à chaque déploiement, avant le
démarrage de l'application.
Ne jamais passer de `statement_timeout` (ni aucun autre paramètre de session) dans les options du
pool : PgBouncer refuse les paramètres de démarrage hors de sa liste. Un test le vérifie. Les délais
posés dans une transaction (§ Délais) ne sont pas des paramètres de démarrage.
Derrière PgBouncer, les migrations passent en connexion directe. Le suivi est tenu dans
`drizzle.__drizzle_migrations`.

| Migration | Contenu |
|---|---|
| `0000_init` | les 19 tables d'origine |
| `0001_playtime` | `character_playtime`, `character_level_times` (ajouts seuls) |
| `0002_sessions` | `character_sessions`, colonne `character_snapshots.xp_max` (ajouts seuls). Les relevés antérieurs reçoivent le `xp_max` de leur personnage quand il est encore au même niveau ; les autres restent sans valeur |
| `0003_server_status` | `server_status_checks` et son index (ajout seul) |
| `0004_app_settings` | `app_settings` (ajout seul) |
| `0005_economy` | 13 tables de l'économie, colonnes `app_settings.market_history_from` et `auction_cut_percent` (ajouts seuls) |
| `0006_farm_open_session` | index unique partiel `farm_sessions_open_character_idx` (ajout seul) |
| `0007_goals` | `character_goals`, `goal_templates`, `goal_template_items` et leurs index (ajouts seuls) |
| `0008_economy_audits` | `economy_audits` (ajout seul) |
| `0009_account_folder_name` | colonne `wow_accounts.folder_name` (ajout seul, null pour les comptes existants) |
| `0010_item_names_price_alerts` | `item_names`, `price_alerts` (ajouts seuls) |
| `0011_character_ledger_days` | `character_ledger_days` et son index (ajout seul) |
| `0012_account_featured` | colonne `wow_accounts.featured` (ajout seul, `false` par défaut) |
| `0013_baganator_holdings` | `character_holdings`, `character_holding_sources`, `guild_banks`, `guild_bank_items` et leurs index (ajouts seuls) |
| `0014_icon_files` | `icon_files` (ajout seul) |
| `0015_item_icons` | `item_icons` (ajout seul) |
| `0016_item_specs` | `item_specs` (ajout seul) |
| `0017_item_specs_all_items` | contrainte `item_specs_class_check` supprimée (tous les objets, plus seulement l'équipement) ; `build` des lignes existantes vidé pour que l'import suivant reprenne tout. Aucune ligne supprimée |
| `0018_item_specs_bonding` | colonne `item_specs.bonding` (ajout seul) ; `build` des lignes existantes vidé pour que l'import suivant la remplisse. Aucune ligne supprimée |
| `0019_item_tooltips` | `item_tooltips` (ajout seul) |
| `0020_perf_indexes` | neuf index (ajouts seuls, voir **Index**) |
| `0021_notifications` | `notification_state`, colonnes `app_settings.notify_*` et `character_goals.notified_at` (ajouts seuls). Les objectifs déjà atteints reçoivent `notified_at = achieved_at` : rien n'est annoncé pour eux. Aucune ligne supprimée |
| `0022_agent_notices` | données seulement : l'avertissement « Baganator : N personnages absents d'AltBoard » des agents 0.8.x passe de `agent_warning` à `agent_notice` dans `sync_errors`, puis `errors_count` et `status` des synchronisations partielles concernées sont recalculés (`success` s'il ne reste aucune autre erreur). Aucune ligne supprimée |
| `0023_ezauctioneer_scans` | `scan_markets`, `scan_imports`, `market_scans`, `market_item_scans`, `market_item_scan_days` et leurs index (ajouts seuls) |
| `0024_notes_checklists` | `character_notes`, `character_tags`, `checklist_items`, `checklist_item_characters`, `checklist_checks` et leurs index, colonnes `app_settings.reset_hour` et `reset_weekday` (ajouts seuls) |
| `0025_price_alert_notices` | colonne `price_alerts.notified_at` (ajout seul). Les alertes existantes la reçoivent à l'heure de la migration : aucun seuil déjà franchi n'est annoncé. `price` ajouté à `app_settings.notify_events` quand une liste y est enregistrée. Aucune ligne supprimée |
| `0026_resale_runs_errors` | `resale_portfolios`, `resale_positions`, `resale_auctions`, `resale_events`, `resale_deals`, `character_runs`, `account_addon_errors` et leurs index (ajouts seuls) |
| `0027_naowh_market` | `naowh_houses`, `naowh_imports`, `naowh_prices`, `naowh_price_days`, `naowh_feed_houses`, `naowh_feed_prices` et leurs index (ajouts seuls) |
| `0028_profession_cooldowns` | `cooldown_imports`, `cooldown_groups`, `cooldown_group_labels`, `cooldown_spells`, `character_cooldowns`, `cooldown_uses` et leurs index (ajouts seuls). Retour arrière : supprimer ces six tables, rien d'autre n'en dépend |
| `0029_read_tokens_cooldown_notices` | `read_tokens` (jetons de lecture : empreinte, libellé, création, dernier usage, révocation), colonnes `notification_state.cooldown_notices` (jsonb, null : pas encore relevé) et `last_cooldown_digest` (ajouts seuls). Aucune ligne modifiée ni supprimée ; les événements de cooldowns ne sont pas ajoutés à `app_settings.notify_events` (à cocher soi-même). Retour arrière : supprimer la table et les deux colonnes |
| `0030_watched_cooldowns` | colonnes `app_settings.watched_cooldown_spells` (jsonb, sorts des cooldowns suivis ; null : étoffe lunaire 18560 et transmutation d'arcanite 17187) et `cooldown_notice_minutes` (smallint, rappel avant la fin ; null : 60), contrainte `app_settings_cooldown_notice_check` (5 à 1 440 minutes). Ajouts seuls, aucune ligne modifiée. Retour arrière : supprimer la contrainte et les deux colonnes |
| `0031_writs_tracking_shopping` | table `shopping_items` (liste d'achats), colonne `checklist_items.source_key` (texte, null pour les tâches existantes) et son index unique. Ajouts seuls, aucune ligne modifiée. Retour arrière : supprimer l'index, la colonne et la table |
| `0032_character_roster` | tables `roster_slots` (plan des personnages) et `roster_heritage` (points d'héritage), leurs index et clés étrangères (`wow_accounts` en cascade, `characters` et `roster_slots` en `set null`). Ajouts seuls, aucune ligne modifiée. Retour arrière : supprimer `roster_heritage` puis `roster_slots` |
| `0033_character_bis` | tables `wowhead_guides` (guides de Wowhead gardés) et `character_bis_specs` (spécialisation du BiS, clé étrangère `characters` en cascade). Ajouts seuls, aucune ligne modifiée. Retour arrière : supprimer les deux tables, rien d'autre n'en dépend |
| `0034_play_now` | colonnes `admin_users.home_layout` et `pinned_pages` (jsonb, null : disposition d'origine, aucune épingle), `app_settings.rest_alert_muted` (jsonb, personnages dont l'annonce « Repos plein » est coupée ; null : aucun), `characters.craft_tracker_at` (timestamptz, dernier fichier Craft Tracker qui cite le personnage ; null jusqu'à la prochaine synchronisation) et `notification_state.rested_characters` (jsonb, null : pas encore relevé). Ajouts seuls, aucune ligne modifiée. Retour arrière : supprimer les cinq colonnes |
| `0035_bis_choices` | table `character_bis_choices` (objets et enchantements choisis dans une liste BiS, clé étrangère `characters` en cascade). Ajout seul, aucune ligne modifiée. Retour arrière : supprimer la table, rien d'autre n'en dépend |

## Checkpoint B

Vérifié dans les instances, pas seulement dans les fichiers SQL :

| Contrôle | Local | Production |
|---|---|---|
| Tables présentes | 19 / 19 | 19 / 19 |
| Contraintes (`pg_constraint`) | 19 PK, 19 FK, 8 UNIQUE, 5 CHECK | identique |
| Suivi des migrations | 1 migration | 1 migration |
| Unicité, clés étrangères, validations, cascade, rollback | tests d'intégration | — |
| Migration depuis l'image Docker | base vierge → 19 tables | base vierge → 19 tables |
| Le rôle ne peut pas ouvrir les bases d'autres projets | — | refusé (`ekreativ`, `sysaudit`) |
| Le rôle ne peut pas créer de base | — | refusé |
| Bases et rôles préexistants inchangés | — | 27 bases et 31 rôles identiques avant et après |
