# Roadmap — Gestionnaire de métiers (Professions Manager)

Module de surveillance des métiers de WoW Forever : cooldowns de production, recettes, composants,
rentabilité et production quotidienne, intégré au site (`web/`) et à l'agent Windows (`agent/`).

- Branche : `feature/professions-manager`, fusionnée dans `main` et déployée le 2026-12-01.
- Début : 2026-12-01. Site 0.38.0 → 0.39.0, agent 0.12.0 → 0.13.0 (lot 1).
- Audit détaillé de Craft Tracker : [docs/CRAFTTRACKER-DATA-MODEL.md](docs/CRAFTTRACKER-DATA-MODEL.md).

## Synthèse de l'audit (PROF-01 à PROF-03)

### Ce que le projet fournit déjà

| Besoin | Source existante | Table | État |
|---|---|---|---|
| Personnage : GUID, nom, compte, royaume, faction, niveau | AltBoard | `characters`, `wow_accounts`, `realms` | Complet |
| Métiers connus, rang, rang maximal, principal ou secondaire | AltBoard (`profs`) | `character_professions` | Complet, tous métiers (clé = ligne de compétence, aucune liste codée en dur) |
| Recettes connues, objet produit, quantité, composants, indicateur « cooldown » | NaowhForever (`profMakes`) | `recipes`, `recipe_reagents`, `character_recipes` | Partiel : seulement les métiers dont la fenêtre a été ouverte en jeu |
| Stocks : sacs, banque | AltBoard | `character_items` | Complet |
| Stocks : courrier, ventes en cours, banques de guilde | Baganator | `character_holdings`, `guild_bank_items` | Complet |
| Prix de l'hôtel des ventes | Auctionator, EZAuctioneer, NaowhForever | `market_*`, `scan_*`, `naowh_*` | Complet, par marché (royaume + camp) |
| Coût, valeur nette, commission, profit d'une recette | Moteur économique | `lib/economy/craft.ts` | Complet, réutilisé |
| Notifications sortantes vers n8n | Webhook | `app_settings`, `notification_state` | Complet, événements à ajouter |
| Export Excel | Écriture XLSX maison | `lib/xlsx` | Complet, feuilles à ajouter |

### Ce que Craft Tracker apporte

2.0.0 : `CraftTrackerDB.chars["<Nom> - <Royaume>"].cooldowns["<libellé>"] = { spellID, icon, expires }`.
2.1.0 (mise à jour le 2026-12-02, format confirmé sur de vrais fichiers) :
`CraftTrackerDB.chars["<GUID>"] = { name, cooldowns["spell:<id>" | "item:<id>"] = { kind, sourceID, name, group, icon, expires } }`.
Pour chaque personnage, les cooldowns de métier de **55 minutes ou plus** (2 heures en 2.0.0) en
cours ou passés, tamis à sel compris (objet), avec l'heure de fin donnée par le serveur de jeu
(`GetServerTime`), donc valable même WoW fermé.

### Limites réelles de Craft Tracker (constatées dans son code source)

| # | Limite | Conséquence | Contournement retenu |
|---|---|---|---|
| L1 | Pas d'historique : seul l'état courant est gardé | Pas de journal des crafts | Chaque nouvelle heure de fin = une utilisation du cooldown (`cooldown_uses`), déduite côté serveur |
| L2 | 2.0.x : clé de personnage = `UnitName - GetRealmName`, sans GUID ; le royaume est vide depuis le build 71037 | Rattachement par nom | **Levée en 2.1.0** : clé = GUID, rattachement direct (agent 0.14.0). Clé « Prénom - » restante (personnage pas reconnecté) : nom exact, sinon prénom unique ; ambiguïté = ignoré avec information |
| L3 | Clé de cooldown = libellé **localisé** (« Transmutation » / « Transmute ») | Regroupement dépendant de la langue | Regroupement appris : libellés et sorts reliés (`cooldown_groups`, `cooldown_group_labels`, `cooldown_spells`), indépendant de la langue |
| L4 | Durée du cooldown non enregistrée (seulement l'heure de fin) | Projections 7 et 30 jours impossibles directement | Durée apprise : borne basse `max(fin − écriture du fichier)` ; projections marquées « estimation » |
| L5 | Aucun horodatage d'observation | Fraîcheur inconnue | Date d'écriture du fichier + `lastSeen` d'AltBoard pour détecter un personnage joué depuis |
| L6 | 2.0.x : seuls les cooldowns ≥ 2 h, détectés pendant que la fenêtre de métier est ouverte (ou recette vue dans cette fenêtre) | Tamis à sel et transmutations d'une heure non relevés | **Levée en 2.1.0** : seuil de 55 min, tamis à sel relevé depuis les sacs (objet 15846) ; site 0.42.0 et agent 0.14.0 |
| L9 | Fin de recharge trop tard de 2^32 ms (49,7 jours) quand le PC a redémarré pendant la recharge (horloge du jeu sur 32 bits) | Étoffe lunaire annoncée à 52,8 jours au lieu de 3,1 (premier vrai fichier) | Corrigée par le site 0.42.0 (`unwrapExpires`) |
| L10 | NaowhForever marque « cooldown » toute une fenêtre de métier relevée pendant le temps de recharge global d'un craft, sans jamais l'effacer | 102 recettes de couture en « état inconnu » | Site 0.42.0 : métier marqué à plus de moitié (4 recettes au moins) = marquages ignorés (`credibleCooldowns`) ; sorts vus par Craft Tracker = recettes à cooldown |
| L7 | Pas de recettes, de composants, de rangs de métier, de récoltes | — | Déjà couverts par AltBoard et NaowhForever, sauf les récoltes |
| L8 | Pas de spécialisation de métier (transmutation, armurerie, gnome/gobelin…) | — | Non couvert |

### Pas d'addon complémentaire (PROF-24 abandonné)

Décision du 2026-12-01 : aucun nouvel addon, Craft Tracker reste la seule source des cooldowns. Restent
donc hors de portée : l'historique réel des crafts (quantités, composants consommés, crafts
annulés), l'historique des récoltes, les spécialisations, et le tamis à sel si L6 se confirme. Aucun
addon existant vérifié pour WoW Forever ne couvre ces besoins (recherche faite parmi les 70 addons
installés ; aucun ne journalise les crafts).

## Lots

| Lot | Contenu | État |
|---|---|---|
| 1 | PROF-01 à PROF-12, PROF-25 et PROF-26 pour ce périmètre : cooldowns de bout en bout, accueil | Fait (79696c7), déployé le 2026-12-01 |
| 2 | PROF-13 à PROF-19 : centre de production, rentabilité, liste de courses, statistiques | Fait (dc94637), déployé le 2026-12-01 |
| 3 | PROF-20 à PROF-23, PROF-27, PROF-28 : notifications, API, exports, récoltes, documentation, release | Fait (5c68309), déployé le 2026-12-01 ; PROF-23 abandonné |
| — | PROF-24 : addon complémentaire | Abandonné (décision du 2026-12-01) |
| 4 | Premiers vrais fichiers : Craft Tracker 2.1.0 (agent 0.14.0), tamis à sel, débordement d'horloge, faux marquages NaowhForever (site 0.42.0) | Fait le 2026-12-02 |
| 5 | Cooldowns suivis (étoffe lunaire, barre d'arcanite) : panneau sur l'accueil et Comptes, personnages regroupés par compte, notifications limitées aux cooldowns suivis avec un rappel réglable (site 0.43.0) | Fait, déployé le 2026-12-06 |

## Tableau de bord

| ID | Tâche | Priorité | Complexité | Statut |
|---|---|---|---|---|
| PROF-01 | Audit du projet existant | P0 | M | Fait |
| PROF-02 | Audit de Craft Tracker et des SavedVariables | P0 | M | Fait : code source 2.0.0, puis vrais fichiers 2.1.0 (2026-12-02) |
| PROF-03 | Analyse des API WoW Forever | P0 | S | Fait |
| PROF-04 | Définition du modèle de données | P0 | M | Fait |
| PROF-05 | Migrations PostgreSQL | P0 | M | Fait (lot 1) |
| PROF-06 | Adaptation de l'agent Windows | P0 | M | Fait (lot 1) |
| PROF-07 | API de synchronisation des métiers | P0 | M | Fait (lot 1) |
| PROF-08 | Historique des crafts | P0 | L | Partiel : utilisations des cooldowns ; crafts réels sans source |
| PROF-09 | Moteur générique de cooldowns | P0 | M | Fait (lot 1) |
| PROF-10 | Gestion des cooldowns partagés | P0 | M | Fait (lot 1) |
| PROF-11 | Surveillance du tamis à sel | P0 | S | Fait : relevé par Craft Tracker 2.1.0, transmis (agent 0.14.0, site 0.42.0) ; pas encore vu dans un vrai fichier |
| PROF-12 | Dashboard principal | P0 | L | Fait (lot 1) |
| PROF-13 | Pages métiers et personnages | P1 | M | Fait (lot 2) |
| PROF-14 | Catalogue des recettes | P1 | M | Fait pour les recettes apprises ; non apprises sans référentiel |
| PROF-15 | Gestion des composants et inventaires | P1 | M | Fait (lot 2) |
| PROF-16 | Centre de production | P1 | L | Fait (lot 2) |
| PROF-17 | Calcul de rentabilité | P1 | M | Fait (lot 2) ; montée des métiers et amortissement non calculables |
| PROF-18 | Liste de courses | P1 | M | Fait (lot 2) |
| PROF-19 | Statistiques et historiques | P1 | L | Fait (lot 2) |
| PROF-20 | Notifications n8n et Discord | P1 | M | Fait (lot 3) ; Discord côté n8n |
| PROF-21 | Intégration MCP | P2 | M | API de lecture faite (lot 3) ; pas de serveur MCP dédié |
| PROF-22 | Exports Excel, CSV et JSON | P2 | S | Fait (lot 3) |
| PROF-23 | Surveillance des métiers de récolte | P2 | L | Abandonné : Craft Tracker ne relève pas les récoltes |
| PROF-24 | Addon complémentaire si nécessaire | Conditionnel | L | Abandonné (décision du 2026-12-01) |
| PROF-25 | Tests unitaires et intégration | P0 | M | Lots 1-3 faits (816 tests site, 338 agent) |
| PROF-26 | Audit de sécurité | P0 | S | Lots 1-3 faits |
| PROF-27 | Documentation utilisateur | P1 | S | Lots 1-3 faits |
| PROF-28 | Validation finale et préparation de la release | P0 | S | Fait : site 0.41.0 déployé et agent 0.13.0 publié le 2026-12-01 |

## Détail des tâches

### PROF-01 — Audit du projet existant

- **Description** : relever l'architecture (agent .NET 10, site Next.js 16 + Drizzle, PostgreSQL),
  le flux de synchronisation et ce qui existe pour les métiers.
- **Objectifs** : réutiliser, ne rien dupliquer.
- **Dépendances** : aucune. **Priorité** : P0. **Complexité** : M. **Statut** : fait.
- **Critères d'acceptation** : tableau « Ce que le projet fournit déjà » ci-dessus.
- **Fichiers concernés** : `docs/ARCHITECTURE.md`, `web/src/db/schema.ts`, `web/src/lib/sync/*`,
  `web/src/lib/economy/*`, `agent/src/AltBoardSync.Core/*`.
- **Tests nécessaires** : aucun. **Risques** : aucun.
- **Résultats** : 76 tables, 28 migrations (0000 à 0027). Métiers, recettes, composants, stocks et
  prix déjà présents ; rien sur les cooldowns. Pages existantes : `/professions` (rangs),
  `/crafting` (rentabilité des recettes). Aucun serveur MCP PostgreSQL n'est branché dans la
  session de développement : schéma lu dans `schema.ts` et les migrations, vérifié sur la base de
  test locale (Docker `wow-altboard-dev-pg`, base `wow_altboard_test`).

### PROF-02 — Audit de Craft Tracker et des SavedVariables

- **Description** : lire le code source de Craft Tracker 2.0.0 (MalkDev) et son format de sauvegarde.
- **Objectifs** : savoir ce qui est réellement relevé, et comment.
- **Dépendances** : aucune. **Priorité** : P0. **Complexité** : M.
- **Statut** : fait. Code source 2.0.0 le 2026-12-01 ; premiers vrais fichiers le 2026-12-02, écrits
  par Craft Tracker **2.1.0** (mis à jour le matin même) après ouverture des fenêtres Alchimie et
  Couture : nouveau format (clé GUID, cooldowns `spell:<id>`/`item:<id>`), que l'agent 0.13.0 ne
  transmettait pas. Lot 4 : agent 0.14.0, site 0.42.0.
- **Critères d'acceptation** : format documenté, limites listées, fixture conforme au code.
- **Fichiers concernés** : `docs/CRAFTTRACKER-DATA-MODEL.md`, `tests/fixtures/crafttracker-*.lua`.
- **Tests nécessaires** : lecture des fixtures par l'agent.
- **Risques** : un futur changement de format de l'addon ; un format inconnu donne un avertissement.
- **Résultats** : limites L1 à L10 ci-dessus. Le premier vrai fichier a révélé le format 2.1.0 (L2
  et L6 levées), le débordement d'horloge (L9) et, en regard, les faux marquages de NaowhForever (L10).

### PROF-03 — Analyse des API WoW Forever

- **Description** : vérifier les API utilisées par Craft Tracker sur WoW Forever (Interface 16001).
- **Dépendances** : PROF-02. **Priorité** : P0. **Complexité** : S. **Statut** : fait.
- **Résultats** : `C_Spell.GetSpellCooldown`, `C_Spell.GetSpellInfo`, `C_TradeSkillUI.GetAllRecipeIDs`
  (repli `GetTradeSkillRecipeLink`), `UNIT_SPELLCAST_SUCCEEDED`, `TRADE_SKILL_SHOW/CLOSE/LIST_UPDATE`,
  `GetServerTime`. L'addon est publié pour WoW Forever (TOC 16001), comme AltBoard et Warchive.
  `GetRealmName()` renvoie `""` depuis le build 71037 (constaté le 2026-11-24) : la clé devient
  `"<Nom> - "`. D'après les clés d'EZAuctioneer, `UnitName("player")` ne renvoie que le prénom sur
  WoW Forever, alors qu'AltBoard garde « Prénom Nom » : à confirmer sur le premier vrai fichier.
- **Risques** : `issecretvalue` (valeurs masquées) peut faire ignorer un cooldown ; sans effet sur
  le site, qui ne voit alors simplement rien.

### PROF-04 — Définition du modèle de données

- **Description** : tables des cooldowns, regroupement appris, historique, imports.
- **Dépendances** : PROF-01 à PROF-03. **Priorité** : P0. **Complexité** : M. **Statut** : fait.
- **Correspondance avec les entités demandées** :

| Entité demandée | Table du projet | Remarque |
|---|---|---|
| professions | `character_professions` (ligne de compétence) | Le nom vient du jeu ; pas de référentiel figé |
| character_professions | `character_professions` | Existe |
| recipes, recipe_reagents, character_recipes | idem | Existent (NaowhForever) |
| cooldown_groups | `cooldown_groups`, `cooldown_group_labels`, `cooldown_spells` | Nouvelles |
| cooldown_snapshots | `character_cooldowns` | Nouvelle : état courant par personnage et par sort |
| craft_events | `cooldown_uses` | Nouvelle : utilisations déduites des cooldowns ; crafts réels : aucune source |
| craft_event_reagents | — | Non créée : aucune source |
| gathering_events | — | Non créée : aucune source |
| price_snapshots | `market_item_days`, `market_item_scans`, `naowh_price_days` | Existent |
| import_batches | `cooldown_imports` (+ `sync_runs`) | Nouvelle |
| notification_history | `notification_state` | Existe ; `cooldown_notices` et `last_cooldown_digest` ajoutées en PROF-20 (migration `0029`) |

- **Règle du projet respectée** : aucune colonne sans donnée réellement observée (`schema.ts`,
  ligne 24) ; d'où l'absence de tables de crafts réels et de récoltes tant qu'aucune source n'existe.

### PROF-05 — Migrations PostgreSQL

- **Description** : migration `0028_profession_cooldowns` générée par drizzle-kit.
- **Dépendances** : PROF-04. **Priorité** : P0. **Complexité** : M. **Statut** : fait.
- **Critères d'acceptation** : clés étrangères, unicités, index, aucune donnée existante touchée,
  migration additive (création de tables seulement).
- **Fichiers concernés** : `web/drizzle/0028_*.sql`, `web/src/db/schema.ts`, `docs/DATABASE.md`.
- **Tests nécessaires** : `npm run db:migrate:test`, suite complète.
- **Risques** : aucun sur l'existant (aucune table modifiée).
- **Restauration** : la migration ne fait que créer ; retour arrière = supprimer les six tables
  (`drop table cooldown_uses, character_cooldowns, cooldown_imports, cooldown_spells,
  cooldown_group_labels, cooldown_groups`) après restauration du dump nocturne si besoin.

### PROF-06 — Adaptation de l'agent Windows

- **Description** : lire `CraftTracker.lua` de chaque compte, rattacher chaque personnage à son GUID,
  envoyer le bloc `craftTracker`.
- **Dépendances** : PROF-02, PROF-04. **Priorité** : P0. **Complexité** : M. **Statut** : fait.
- **Critères d'acceptation** : découverte automatique du fichier, surveillance par `watch`, lecture
  sans exécution de code (parseur existant), bornes, avertissements localisés, aucune écriture.
  File d'attente et nouvelle tentative : mécanisme existant de `watch` (les fichiers font foi,
  renvoyés tant que le serveur n'a pas accepté).
- **Fichiers concernés** : `Discovery/AccountScanner.cs`, `Professions/CraftTrackerReader.cs`,
  `Sync/PayloadBuilder.cs`, `Sync/SyncPayload.cs`, `App/WatchLoop.cs`, `Directory.Build.props`.
- **Tests nécessaires** : lecture de fixture, rattachement par nom, prénom, ambiguïté, fichier
  corrompu, version inconnue, client français et anglais.
- **Risques** : format réel différent du code lu (L2, à confirmer sur un vrai fichier).

### PROF-07 — API de synchronisation des métiers

- **Description** : schéma Zod strict du bloc `craftTracker`, application transactionnelle et
  idempotente dans `POST /api/sync`.
- **Dépendances** : PROF-05, PROF-06. **Priorité** : P0. **Complexité** : M. **Statut** : fait.
- **Critères d'acceptation** : même fichier reçu deux fois = aucun changement ; plusieurs PC = la
  fin la plus tardive l'emporte ; heures de fin aberrantes ignorées avec avertissement.
- **Fichiers concernés** : `web/src/lib/sync/schema.ts`, `web/src/lib/sync/cooldowns.ts`,
  `web/src/lib/sync/process.ts`, `docs/API.md`.
- **Tests nécessaires** : `cooldowns.test.ts` (base de test réelle).
- **Risques** : charge négligeable (quelques dizaines de lignes par compte).

### PROF-08 — Historique des crafts

- **Description** : journal des crafts.
- **Dépendances** : PROF-07. **Priorité** : P0. **Complexité** : L.
- **Statut** : partiel. Les utilisations des cooldowns sont déduites (`cooldown_uses`) : une par
  heure de fin distincte, dédupliquée à 10 minutes près dans un même groupe. Ni quantité réelle,
  ni composants consommés, ni craft annulé : Craft Tracker ne les relève pas.
- **Critères d'acceptation (lot 1)** : aucune utilisation en double sur réimport ou multi-PC.
- **Risques** : une utilisation faite puis effacée par « oublier » (clic droit dans l'addon) avant
  toute synchronisation est perdue.

### PROF-09 — Moteur générique de cooldowns

- **Description** : fonctions pures qui donnent l'état de chaque cooldown par personnage.
- **Dépendances** : PROF-07. **Priorité** : P0. **Complexité** : M. **Statut** : fait.
- **États** : `ready` (disponible), `soon` (bientôt, ≤ 1 h), `cooldown` (en recharge), `estimated`
  (disponibilité estimée : personnage joué depuis la dernière donnée Craft Tracker), `missing`
  (composants manquants), `not-learned`, `stale` (données obsolètes, > 7 jours), `unknown`
  (recette à cooldown connue, jamais relevée). Une absence d'information n'est jamais « disponible ».
- **Fichiers concernés** : `web/src/lib/professions/engine.ts`.
- **Tests nécessaires** : `engine.test.ts` : expiré, en recharge, bientôt, partagé, obsolète,
  estimé, composants manquants, horloge décalée, inconnu.

### PROF-10 — Gestion des cooldowns partagés

- **Description** : un groupe = un cooldown, quelle que soit la recette utilisée.
- **Dépendances** : PROF-07, PROF-09. **Priorité** : P0. **Complexité** : M. **Statut** : fait.
- **Critères d'acceptation** : les transmutations d'un personnage forment une seule ligne ; un
  libellé français et un libellé anglais qui partagent un sort fusionnent.
- **Tests nécessaires** : fusion de groupes, comptage unique.

### PROF-11 — Surveillance du tamis à sel

- **Description** : cooldown d'objet (Tamis à sel, sort d'utilisation 19566).
- **Dépendances** : PROF-09. **Priorité** : P0. **Complexité** : S.
- **Statut** : fait. Craft Tracker 2.1.0 relève le tamis à sel depuis les sacs (objet 15846, `item:15846`) ;
  l'agent 0.14.0 l'envoie en `itemId`, le site 0.42.0 le range sous `-15846` et l'affiche comme tout
  autre cooldown, sans recette ni bénéfice. Aucun cas particulier codé. Pas encore vu dans un vrai
  fichier : aucun personnage ne l'avait utilisé le 2026-12-02.

### PROF-12 — Dashboard principal

- **Description** : centre de contrôle des cooldowns sur l'accueil.
- **Dépendances** : PROF-09, PROF-10. **Priorité** : P0. **Complexité** : L. **Statut** : fait.
- **Critères d'acceptation** : indicateurs (cooldowns disponibles, en recharge, dans les 24 h,
  crafts réalisables, bénéfice disponible, potentiel 7 et 30 jours, dernière donnée Craft Tracker,
  personnages par métier) ; tableau avec compte à rebours, couleurs, filtres et tris ; disponibles
  en premier ; identité visuelle et fonctions existantes conservées.
- **Fichiers concernés** : `web/src/app/(dashboard)/(home)/page.tsx`,
  `web/src/components/cooldown-board.tsx`, `web/src/lib/professions/*`.
- **Tests nécessaires** : moteur, vue, QA visuelle sur la base de test.
- **Résultats (lot 1, 2026-12-01)** : `board.test.ts` (7 tests sur la base de test : une ligne par
  personnage et par groupe, recettes à cooldown jamais vues en « état inconnu », bénéfice au prix du
  marché, colonnes vides sans prix, cycle mesuré sur deux utilisations, obsolescence à 7 jours,
  personnage absent), `view.test.ts` (7 tests : tris, filtres, compteurs, compte à rebours, passage
  de « bientôt » à « disponible » avec le temps). QA visuelle sur la base de test, données fictives,
  1440 et 390 pixels de large : rendu correct, compte à rebours vivant, 0 erreur console.
  La QA a révélé deux défauts, corrigés et couverts par un test : tri par bénéfice incohérent quand
  deux valeurs manquent (NaN), et bénéfice par jour gonflé (421 po/jour) par une durée apprise sur
  un fichier écrit en fin de recharge ; le bénéfice par jour repose désormais sur le cycle observé.
  **Non vérifié** : aucun fichier `CraftTracker.lua` réel ; aucun test en jeu.

### PROF-13 — Pages métiers et personnages

- **Description** : matrice des métiers (tous les personnages, leurs rangs, l'état de chaque cooldown
  partagé) et cooldowns sur la fiche de chaque personnage.
- **Objectifs** : voir d'un coup d'œil qui pratique quoi, à quel rang, et où en est chaque cooldown.
- **Dépendances** : PROF-09. **Priorité** : P1. **Complexité** : M. **Statut** : fait (lot 2).
- **Critères d'acceptation** : une ligne par personnage qui a un métier ou un cooldown ; une colonne
  par cooldown relevé ou d'un métier pratiqué ; état à l'heure de la page ; « Recette non apprise »
  seulement quand les recettes du métier ont été relevées (NaowhForever) et qu'aucune n'est de ce
  cooldown, sinon case vide ; sur la fiche, le tableau des cooldowns du seul personnage, sans
  indicateurs ni filtres.
- **Fichiers concernés** : `web/src/app/(dashboard)/professions/page.tsx` (section « Matrice des
  métiers », ancre `#matrice`), `web/src/lib/professions/matrix.ts`,
  `web/src/app/(dashboard)/characters/[id]/page.tsx`, `web/src/components/cooldown-board.tsx` (mode
  `compact`).
- **Tests nécessaires** : construction de la matrice (colonnes, états, recette non apprise).
- **Risques identifiés** : volume d'affichage (tableau à défilement horizontal).
- **Résultats (lot 2, 2026-12-01)** : `matrix.test.ts` (1 test : colonnes retenues, état relevé,
  recette non apprise seulement avec relevé des recettes, case vide sinon). QA visuelle : matrice et
  fiche correctes à 1440 et 390 pixels, 0 erreur console.

### PROF-14 — Catalogue des recettes

- **Description** : qui connaît quelle recette, recherche par recette, objet ou personnage.
- **Dépendances** : PROF-04. **Priorité** : P1. **Complexité** : M.
- **Statut** : fait pour les recettes apprises. La page Craft (`/crafting`) cherchait déjà par
  produit, composant ou personnage ; la page Production ajoute « Connue de » pour chaque recette à
  cooldown et pour les autres crafts rentables.
- **Risques identifiés** : recettes non apprises : aucun référentiel fiable (import wago
  `SkillLineAbility` à étudier) ; non fait.

### PROF-15 — Composants et inventaires

- **Description** : composants de chaque cooldown à lancer, pris d'abord chez le personnage, puis
  chez un autre personnage du même royaume et du même camp, sinon à acheter.
- **Dépendances** : PROF-04. **Priorité** : P1. **Complexité** : M. **Statut** : fait (lot 2).
- **Critères d'acceptation** : manquants exacts par action ; un même composant n'est jamais compté
  deux fois (stock réservé au fil du plan) ; envoi par la poste seulement entre personnages du même
  royaume et du même camp.
- **Fichiers concernés** : `web/src/lib/professions/production.ts` (`planProduction`),
  `web/src/lib/professions/center.ts`.
- **Tests nécessaires** : stock propre, voisin, achat, réservation, royaume et camp.
- **Risques identifiés** : stocks du dernier relevé AltBoard (sacs et banque) ; le courrier non
  ouvert n'est pas compté.
- **Résultats (lot 2)** : `production.test.ts` (plan, réservation, poste limitée au royaume et au
  camp), `center.test.ts` (achats d'un personnage sur la base de test).

### PROF-16 — Centre de production

- **Description** : page `/production`, plan du jour et réponses aux questions du § 10.
- **Dépendances** : PROF-09, PROF-15, PROF-17. **Priorité** : P1. **Complexité** : L.
  **Statut** : fait (lot 2).
- **Critères d'acceptation** : sur quel personnage me connecter (plan classé par bénéfice
  disponible) ; quels crafts réaliser (actions par personnage, avec état) ; quels composants acheter
  (liste de courses) ; quel craft le plus rentable (« Quelle recette lancer », « Autres crafts
  rentables faisables avec vos stocks ») ; quelle transmutation choisir (meilleure recette de chaque
  cooldown partagé, marquée « à lancer ») ; qui possède une recette (« Connue de ») ; quels métiers
  monter (« Métiers à monter », plafond observé) ; potentiel de la semaine (tuile) ; gains réels
  (page Statistiques). Chaque action reste manuelle en jeu : la page le dit, rien n'est automatisé.
- **Fichiers concernés** : `web/src/app/(dashboard)/production/page.tsx`,
  `web/src/app/(dashboard)/production/tabs.tsx`, `web/src/lib/professions/center.ts`,
  `web/src/lib/navigation.ts` (entrée « Production » du groupe Économie).
- **Tests nécessaires** : chargement complet sur la base de test.
- **Résultats (lot 2)** : `center.test.ts` (plan, liste de courses au prix du marché, choix de la
  transmutation). QA visuelle à 1440 et 390 pixels, 0 erreur console.

### PROF-17 — Calcul de rentabilité

- **Description** : coût des composants, vente nette (commission de l'hôtel des ventes déduite),
  bénéfice, marge, par utilisation, par jour, par semaine et par mois.
- **Dépendances** : moteur économique. **Priorité** : P1. **Complexité** : M.
- **Statut** : fait, sauf coût de montée des métiers et durée d'amortissement.
- **Critères d'acceptation** : aucun prix inventé (« — » sans prix) ; source et date du relevé
  affichées ; marchés séparés (sélecteur de marché) ; prix marchand quand il est plus bas.
- **Fichiers concernés** : `web/src/lib/professions/production.ts` (`compareCooldownRecipes`,
  `cheapestQuote`), `web/src/lib/professions/board.ts`.
- **Risques identifiés** : prix rares sur WoW Forever (trois jours de relevés minimum). Par jour,
  semaine et mois au cycle observé, vide tant qu'aucun cycle n'est mesuré.
- **Non calculable** : coût de montée des métiers et durée d'amortissement. Il faudrait les recettes
  par rang et les chances de gain de point, qu'aucune source relevée ne donne. La page le dit.

### PROF-18 — Liste de courses

- **Description** : liste consolidée des composants à acheter pour le plan du jour.
- **Dépendances** : PROF-15, PROF-17. **Priorité** : P1. **Complexité** : M.
  **Statut** : fait (lot 2).
- **Critères d'acceptation** : quantité, prix unitaire, où acheter (marchand ou hôtel des ventes, le
  moins cher), total, personnages concernés ; objets sans prix comptés à part, hors total.
- **Fichiers concernés** : `web/src/lib/professions/production.ts` (`shoppingList`),
  `web/src/app/(dashboard)/production/page.tsx`.
- **Résultats (lot 2)** : `production.test.ts`, `center.test.ts` (63 po au prix du marché sur la
  base de test).

### PROF-19 — Statistiques et historiques

- **Description** : page `/production/stats` : utilisations des cooldowns, quantités, valeur,
  coût, bénéfice potentiel, ventes relevées, taux d'utilisation, cooldowns oubliés, inactivité,
  évolution des rangs.
- **Dépendances** : PROF-08. **Priorité** : P1. **Complexité** : L. **Statut** : fait (lot 2).
- **Critères d'acceptation** : périodes de 7, 30, 90 et 365 jours et période libre (dates
  validées, au plus trois ans) ; par compte, par métier, par cooldown, par personnage et cooldown ;
  deux graphiques accessibles (libellé par colonne) ; jours de Bruxelles.
- **Fichiers concernés** : `web/src/app/(dashboard)/production/stats/page.tsx`,
  `web/src/lib/professions/stats.ts`, `web/src/lib/professions/period.ts`.
- **Tests nécessaires** : totaux, taux, inactivité, oubliés, bornes de période, rangs, lecture des
  paramètres.
- **Risques identifiés** : historique déduit (limite L1) : seuls les cooldowns sont connus, pas les
  autres crafts (aucune source). Une utilisation est datée du fichier qui la révèle. Le cycle observé
  dépasse parfois la vraie durée : le taux d'utilisation peut alors être optimiste. Valeurs au prix
  actuel, pas au prix du jour du craft. Les ventes relevées (EZAuctioneer) ne prouvent pas que
  l'objet vendu sort d'un craft : le bénéfice réalisé n'est pas vérifiable.
- **Résultats (lot 2)** : `stats.test.ts` (6 tests), `period.test.ts` (4 tests), `center.test.ts`
  (statistiques après deux synchronisations). La QA a révélé un taux global de 150 % (deux
  utilisations relevées en un peu plus d'un cycle) : une utilisation relevée compte désormais
  toujours comme une occasion, test ajouté.

### PROF-20 — Notifications n8n et Discord

- **Description** : événements des cooldowns de métier envoyés par le webhook n8n existant (n8n les
  relaie vers Discord, un téléphone, etc.).
- **Objectifs** : savoir sans ouvrir le site qu'un cooldown est disponible, le sera bientôt, ou
  attend depuis plus d'un jour ; un résumé chaque matin ; les cooldowns de la semaine au rapport
  hebdomadaire.
- **Dépendances** : PROF-09. **Priorité** : P1. **Complexité** : M. **Statut** : fait (lot 3).
- **Critères d'acceptation** : `cooldown.ready`, `cooldown.soon`, `cooldown.idle`,
  `cooldown.daily` (8 h, heure de Bruxelles) et ligne des cooldowns dans `report.weekly` ;
  configurables (quatre cases, **à cocher soi-même** : une mise à jour du site n'en envoie aucune
  d'elle-même) ; une seule annonce par fin de recharge et par type (`notification_state.cooldown_notices`) ;
  état réel envoyé (disponibilité estimée, composants manquants) ; données obsolètes ou état
  inconnu jamais annoncés ; rien du passé annoncé à l'activation ; un seul événement par passage
  et par type, qui liste les cooldowns concernés.
- **Fichiers concernés** : `web/src/lib/notify/cooldowns.ts`, `web/src/lib/notify/collect.ts`,
  `web/src/lib/notify/config.ts`, `web/src/lib/notify/events.ts`, `web/src/db/schema.ts`,
  `web/drizzle/0029_read_tokens_cooldown_notices.sql`, `docs/NOTIFICATIONS.md`.
- **Tests nécessaires** : annonces une seule fois, relance, état réel, décoché, premier passage,
  résumé du matin, rapport hebdomadaire, passage complet sur la base de test.
- **Risques identifiés** : données jamais en temps réel (fichier écrit à la déconnexion ou au
  `/reload`) : « disponible » veut dire « la fin de recharge du dernier fichier est passée ». Trop
  de notifications : regroupées par passage, à cocher soi-même.
- **Résultats (lot 3, 2026-12-01)** : `cooldowns.test.ts` (7 tests, purs) et
  `cooldowns-pass.test.ts` (4 tests sur la base de test, webhook simulé : rien ne sort du test).
  Discord n'est pas branché par le site : c'est le rôle du workflow n8n. **Non vérifié** : envoi
  réel vers n8n (aucun webhook de production déclenché, comme demandé).

### PROF-21 — Intégration MCP

- **Description** : lecture des métiers par Claude, n8n ou un script.
- **Dépendances** : PROF-16. **Priorité** : P2. **Complexité** : M.
- **Statut** : fait pour l'API de lecture (lot 3) ; pas de serveur MCP dédié.
- **Critères d'acceptation** : jetons de lecture dédiés (`wabr_`, table `read_tokens`, distincts
  des jetons d'agent), hachés, révocables depuis **Paramètres → Accès en lecture**, dernier usage
  daté ; `GET /api/read/professions` en lecture seule ; débit limité (30 lectures par minute,
  blocage après 20 jetons refusés en 15 minutes) ; documentée ([API](docs/API.md)).
- **Fichiers concernés** : `web/src/lib/read-tokens.ts`, `web/src/lib/read-token-actions.ts`,
  `web/src/lib/professions/read-api.ts`, `web/src/app/api/read/professions/route.ts`,
  `web/src/app/(dashboard)/settings/page.tsx`, `web/src/lib/auth/guards.test.ts` (route déclarée
  sans session, jeton vérifié par le gestionnaire).
- **Risques identifiés** : exposition de données privées : jeton obligatoire, aucune empreinte de
  compte dans la réponse. En production, le site est derrière Cloudflare Access : un outil hors du
  réseau local demande une exception d'Access pour `/api/read/*`, à créer par vous (non faite).
  Un serveur MCP (le Hub MCP, par exemple) peut appeler cette route ; non développé ici.
- **Résultats (lot 3)** : `read-api.test.ts` (5 tests : jetons disjoints, document, refus, débit,
  exports). QA : jeton créé puis révoqué depuis la page Paramètres, lecture par jeton `200`, sans
  jeton `401`, jeton faux `401`, session `200`.

### PROF-22 — Exports Excel, CSV et JSON

- **Description** : exports de la page Production.
- **Dépendances** : PROF-16, PROF-18. **Priorité** : P2. **Complexité** : S. **Statut** : fait (lot 3).
- **Critères d'acceptation** : mêmes données que l'écran, au marché affiché ; Excel (Résumé,
  Cooldowns, Plan du jour, Liste de courses, Recettes, Métiers à monter), CSV par vue (RFC 4180,
  UTF-8 avec BOM, aucune formule interprétable), JSON (le document de l'API de lecture) ; session
  requise.
- **Fichiers concernés** : `web/src/lib/professions/export.ts`,
  `web/src/app/api/export/professions/route.ts`, `web/src/app/(dashboard)/production/tabs.tsx`
  (liens « Exporter »).
- **Résultats (lot 3)** : `read-api.test.ts` (feuilles, vues, CSV hostile neutralisé, classeur
  valide). QA : xlsx, json et csv `200` avec le bon nom de fichier ; format ou vue inconnus `400` ;
  sans session `401`.

### PROF-23 — Surveillance des métiers de récolte

- **Description** : minage, herboristerie, dépeçage, pêche.
- **Priorité** : P2. **Complexité** : L.
- **Statut** : abandonné le 2026-12-01. Aucune source ne relève les récoltes : ni Craft Tracker, ni
  AltBoard, ni Ledger, et aucun addon complémentaire ne sera créé (PROF-24). Les rangs des métiers
  de récolte apparaissent déjà dans la matrice et dans l'évolution des rangs.

### PROF-24 — Addon complémentaire (conditionnel)

- **Description** : addon de journalisation, lecture seule de l'état du jeu, aucune automatisation.
- **Besoins couverts** : crafts réels (`UNIT_SPELLCAST_SUCCEEDED` + variation des sacs
  `BAG_UPDATE_DELAYED`, crafts interrompus `UNIT_SPELLCAST_INTERRUPTED/FAILED`), durée réelle des
  cooldowns (`duration`), tamis à sel (`C_Container.GetItemCooldown`), récoltes (`LOOT_OPENED` +
  type de nœud), spécialisations (sorts connus), GUID (`UnitGUID("player")`).
- **Statut** : abandonné le 2026-12-01, à votre demande : pas de nouvel addon, Craft Tracker seul.
  Les besoins ci-dessus restent non couverts.

### PROF-25 — Tests unitaires et intégration

- **Statut** : lot 1 fait. Agent (lecteur, rattachement, fichiers corrompus, versions de l'addon,
  client français et anglais) : 338 tests, 0 échec, 0 avertissement. Site (schéma, application
  idempotente, réimport, multi-PC, fichier plus ancien, fusion de groupes français/anglais, GUID d'un
  autre compte, horloge décalée, suppression d'un compte, moteur, vue, tableau) : 777 tests, 0
  échec. Typecheck, lint et build de production réussis.
- **Couverture des tests obligatoires** : cooldown expiré, partagé, tamis à sel (comme cooldown
  générique), personnage changé (rattachement par nom), plusieurs comptes et PC, import répété, Lua
  corrompu, horloge désynchronisée, données obsolètes, prix absents, recette inconnue, version de
  Craft Tracker, client FR/EN, régressions (suite complète). **Pas encore couverts** : craft réussi,
  annulé ou multiple (aucune source : Craft Tracker ne les relève pas), API indisponible côté agent (file d'attente
  existante, non modifiée).
- **Lot 2 (2026-12-01)** : 798 tests site, 0 échec (777 au lot 1) : plan de production, liste de
  courses, choix des recettes, métiers à monter (`production.test.ts`), statistiques
  (`stats.test.ts`), périodes (`period.test.ts`), matrice (`matrix.test.ts`), page Production
  et statistiques sur la base de test après deux synchronisations (`center.test.ts`). Le document
  de synchronisation fictif est partagé (`test-document.ts`). Agent inchangé (338 tests du lot 1).
  Typecheck, lint et build de production réussis.
- **Lot 3 (2026-12-01)** : 816 tests site, 0 échec : notifications des cooldowns (`cooldowns.test.ts`,
  `cooldowns-pass.test.ts`), API de lecture et exports (`read-api.test.ts`), garde des routes
  (`guards.test.ts` : la route de lecture est déclarée sans session, son jeton est vérifié par son
  gestionnaire). Agent inchangé. Typecheck, lint et build de production réussis. Un premier passage
  complet a vu échouer une fois « file d'attente : un envoi à la fois » (`sync.test.ts`, sensible au
  minutage, non touché par ce lot) : vert seul deux fois, puis au passage complet suivant.
- **Règle** : une simulation n'est jamais présentée comme un test en jeu ; les fixtures Craft
  Tracker sont déduites du code source tant qu'aucun fichier réel n'existe.

### PROF-26 — Audit de sécurité

- **Statut** : lot 1 fait. Aucune nouvelle route ; le bloc passe par `POST /api/sync` (jeton
  d'agent haché, taille bornée, schéma strict, transaction, verrou) ; requêtes Drizzle paramétrées,
  le seul SQL brut (fusion de groupes) ne reçoit que des identifiants numériques ; un GUID d'un autre
  compte est ignoré ; aucune donnée Battle.net ; aucun accès en écriture au client WoW ; lecture du
  fichier par le parseur sans exécution ; tableau de l'accueil derrière la session existante.
- **Lot 2** : aucune nouvelle route d'API ni écriture. Les pages `/production` et
  `/production/stats` appellent `requireSession()` avant toute lecture. Paramètres validés : période
  (`AAAA-MM-JJ`, début avant fin, au plus trois ans, fin bornée à maintenant), marché (identifiant
  entier). Requêtes Drizzle paramétrées, sans SQL brut. Aucune donnée Battle.net nouvelle : les
  comptes restent affichés par leur libellé masqué.
- **Lot 3** : `GET /api/read/professions` : jeton de lecture `wabr_` haché (table et préfixe
  distincts des jetons d'agent, testé dans les deux sens), révocable, dernier usage daté, 30
  lectures par minute, blocage après 20 jetons refusés en 15 minutes, aucune écriture hors
  `last_used_at`, aucune empreinte de compte dans la réponse (testé). `GET
  /api/export/professions` : session vérifiée par la route, format et vue validés (`400`), CSV
  sans formule interprétable. Notifications : aucune nouvelle donnée sensible (personnage, royaume,
  libellé masqué du compte, état, bénéfice) ; événements à cocher soi-même. Le seul SQL brut ajouté
  (rapport hebdomadaire) ne reçoit que des dates. Détail : [SECURITY](docs/SECURITY.md).

### PROF-27 — Documentation utilisateur

- **Statut** : lot 1 fait. `docs/CRAFTTRACKER-DATA-MODEL.md` (dont le cycle observé),
  `docs/API.md`, `docs/DATABASE.md`, `docs/AGENT.md`, `docs/ARCHITECTURE.md`,
  `tests/fixtures/README.md`, `CHANGELOG.md` (site 0.39.0, agent 0.13.0). Lot 2 :
  `docs/CRAFTTRACKER-DATA-MODEL.md` (production et statistiques), `docs/ARCHITECTURE.md`,
  `CHANGELOG.md` (site 0.40.0). Lot 3 : `docs/NOTIFICATIONS.md` (cooldowns),
  `docs/API.md` (lecture et exports), `docs/SECURITY.md`, `docs/DATABASE.md` (migration `0029`),
  `CHANGELOG.md` (site 0.41.0).

### PROF-28 — Validation finale et préparation de la release

- **Statut** : fait le 2026-12-01, à votre demande. Lots 1 à 3 validés (build, tests, QA visuelle, revue
  du diff), fusionnés dans `main` et déployés : d'abord le site (0.41.0, qui contient 0.39.0 et
  0.40.0), puis l'agent 0.13.0 publié (un site plus ancien refuse le format 10).

## Actions en jeu nécessaires

1. **Premier fichier Craft Tracker** : fait le 2026-12-02 (Alchimie et Couture ouvertes ; voir PROF-02).
2. **Tamis à sel** (PROF-11) : Craft Tracker 2.1.0 le relève de lui-même depuis les sacs. À la
   prochaine utilisation, une entrée `item:15846` apparaîtra dans `CraftTracker.lua` et une ligne
   « Tamis à sel » sur l'accueil.
3. **Transmutations** : les fichiers du 2026-12-02 n'en contiennent aucune. L'alchimiste qui connaît
   les transmutations (Alchimie 286) est sur un compte où Craft Tracker n'a encore rien écrit sur ce
   PC. Le connecter une fois et ouvrir **Alchimie** : ses transmutations en recharge apparaissent,
   rangées sous son GUID ; aucune entrée si aucune n'est en recharge.
4. **Recettes** : sur chaque artisan, ouvrir chaque fenêtre de métier une fois (NaowhForever relève
   alors les recettes et composants), puis `/reload`.
