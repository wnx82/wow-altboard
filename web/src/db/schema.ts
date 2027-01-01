import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  doublePrecision,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { BisGuide, RaidLoot } from "../lib/wow/bis/guide";
import type { BisLists } from "../lib/wow/bis/lists";
import type { TooltipLine } from "../lib/wow/wowhead-tooltip";

// Conventions : identifiants bigint générés, dates en timestamptz, argent en pièces de cuivre.
// Seules les colonnes alimentées par des données réellement observées dans AltBoard existent
// (voir docs/ALTBOARD-DATA-MODEL.md).

const id = () => bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity();
const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });
const createdAt = () => ts("created_at").notNull().defaultNow();
const updatedAt = () => ts("updated_at").notNull().defaultNow();

// ---------------------------------------------------------------------------
// Référentiel
// ---------------------------------------------------------------------------

export const machines = pgTable("machines", {
  id: id(),
  machineUuid: uuid("machine_uuid").notNull().unique(),
  hostname: text("hostname"),
  displayName: text("display_name"),
  agentVersion: text("agent_version"),
  firstSeenAt: ts("first_seen_at").notNull().defaultNow(),
  lastSeenAt: ts("last_seen_at").notNull().defaultNow(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

// Jeton d'agent : seul son SHA-256 est stocké. Lié à une machine à sa première utilisation.
export const agentTokens = pgTable("agent_tokens", {
  id: id(),
  tokenHash: text("token_hash").notNull().unique(),
  label: text("label").notNull(),
  machineId: bigint("machine_id", { mode: "number" }).references(() => machines.id),
  createdAt: createdAt(),
  lastUsedAt: ts("last_used_at"),
  revokedAt: ts("revoked_at"),
});

// Jetons de lecture (Claude, n8n) : lecture seule des routes /api/read, distincts des jetons d'agent
// (préfixe différent, table différente). Seul leur SHA-256 est stocké ; le jeton en clair n'est
// affiché qu'à sa création.
export const readTokens = pgTable("read_tokens", {
  id: id(),
  tokenHash: text("token_hash").notNull().unique(),
  label: text("label").notNull(),
  createdAt: createdAt(),
  lastUsedAt: ts("last_used_at"),
  revokedAt: ts("revoked_at"),
});

export const wowAccounts = pgTable("wow_accounts", {
  id: id(),
  // Empreinte stable du nom de dossier WTF\Account\<COMPTE> : identique sur tous les PC.
  accountKey: text("account_key").notNull().unique(),
  folderHint: text("folder_hint"),
  // Nom complet du dossier (« 123456789#1 »), envoyé depuis l'agent 0.6.0 ; null avant.
  folderName: text("folder_name"),
  displayName: text("display_name"),
  // Compte mis en avant à l'accueil : ses personnages passent en premier, sous une bannière.
  featured: boolean("featured").notNull().default(false),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  lastSyncAt: ts("last_sync_at"),
});

export const machineAccounts = pgTable(
  "machine_accounts",
  {
    machineId: bigint("machine_id", { mode: "number" })
      .notNull()
      .references(() => machines.id),
    accountId: bigint("account_id", { mode: "number" })
      .notNull()
      .references(() => wowAccounts.id),
    flavor: text("flavor"),
    addonSchema: integer("addon_schema"),
    addonVersion: text("addon_version"),
    lastFileHash: text("last_file_hash"),
    lastFileModifiedAt: ts("last_file_modified_at"),
    firstSeenAt: ts("first_seen_at").notNull().defaultNow(),
    lastSeenAt: ts("last_seen_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.machineId, t.accountId] })],
);

// Erreurs Lua gardées par l'addon AltBoard (AltBoardDB.errors, les 10 dernières), envoyées depuis
// l'agent 0.11.0 et montrées sur la page Comptes. Remplacées à chaque envoi d'un PC : la liste de
// son fichier fait foi pour ce PC.
export const accountAddonErrors = pgTable(
  "account_addon_errors",
  {
    id: id(),
    accountId: bigint("account_id", { mode: "number" })
      .notNull()
      .references(() => wowAccounts.id, { onDelete: "cascade" }),
    // Le fichier AltBoard.lua est propre à chaque PC : chacun envoie ses erreurs.
    machineId: bigint("machine_id", { mode: "number" })
      .notNull()
      .references(() => machines.id),
    occurredAt: ts("occurred_at").notNull(),
    location: text("location").notNull(),
    message: text("message").notNull(),
    addonVersion: text("addon_version"),
    receivedAt: ts("received_at").notNull().defaultNow(),
  },
  (t) => [index("account_addon_errors_account_idx").on(t.accountId, t.occurredAt)],
);

export const realms = pgTable("realms", {
  id: id(),
  name: text("name").notNull().unique(),
  createdAt: createdAt(),
});

// Référentiel d'objets issu de AltBoardDB.items, partagé par tous les personnages.
export const items = pgTable("items", {
  itemKey: text("item_key").primaryKey(),
  itemId: integer("item_id").notNull(),
  suffixId: integer("suffix_id"),
  name: text("name"),
  quality: smallint("quality"),
  icon: integer("icon"),
  link: text("link"),
  updatedAt: updatedAt(),
});

// Noms des objets du jeu, pour ceux qu'aucun personnage n'a possédés : l'hôtel des ventes et les
// recettes citent des objets absents de AltBoardDB.items. Repli seulement : le nom relevé par
// l'addon (items) l'emporte toujours. source : « wago » (table ItemSparse de wago.tools, importée
// depuis la page Paramètres) ou « client » (cache du jeu lu par l'agent) ; un import wago ne
// remplace jamais un nom « client ». build : version du jeu dont vient le nom.
export const itemNames = pgTable(
  "item_names",
  {
    itemId: integer("item_id").primaryKey(),
    name: text("name").notNull(),
    quality: smallint("quality"),
    source: text("source").notNull(),
    build: text("build").notNull(),
    updatedAt: updatedAt(),
  },
  (t) => [check("item_names_source_check", sql`${t.source} in ('wago', 'client')`)],
);

// Nom de fichier de chaque icône du jeu (« inv_scroll_03 »), sous l'identifiant de fichier que
// l'addon relève (items.icon). Importé de la table ManifestInterfaceData de wago.tools ; le nom
// donne l'adresse de l'image sur le CDN de Blizzard.
export const iconFiles = pgTable("icon_files", {
  fileId: integer("file_id").primaryKey(),
  name: text("name").notNull(),
  build: text("build").notNull(),
  updatedAt: updatedAt(),
});

// Icône de chaque objet du jeu (identifiant de fichier, voir icon_files), pour les objets
// qu'aucun personnage n'a possédés : hôtel des ventes, recettes. Importée de la table Item de
// wago.tools avec icon_files. Repli seulement : l'icône relevée par l'addon (items.icon) l'emporte.
export const itemIcons = pgTable("item_icons", {
  itemId: integer("item_id").primaryKey(),
  fileId: integer("file_id").notNull(),
  build: text("build").notNull(),
  updatedAt: updatedAt(),
});

// Objets du jeu : classe, sous-classe et emplacement (table Item de WoW Forever), niveaux et classes
// autorisées (table ItemSparse de WoW Forever, sinon de WoW Classic Era). build : « <WoW
// Forever>/<Classic Era> ».
export const itemSpecs = pgTable(
  "item_specs",
  {
    itemId: integer("item_id").primaryKey(),
    itemClass: smallint("item_class").notNull(),
    subclass: smallint("subclass").notNull(),
    inventoryType: smallint("inventory_type").notNull(),
    itemLevel: smallint("item_level"),
    requiredLevel: smallint("required_level"),
    allowableClass: integer("allowable_class"),
    /** Liaison (Bonding) : 1 quand ramassé, 2 quand équipé, 3 quand utilisé, 4 et 5 objet de quête. */
    bonding: smallint("bonding"),
    /** Table d'où viennent les niveaux et la liaison : `wowf` (WoW Forever) ou `era` (Classic Era). */
    levelSource: text("level_source"),
    build: text("build").notNull(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check("item_specs_level_source_check", sql`${t.levelSource} in ('wowf', 'era')`),
  ],
);

// Bulles d'objets de Wowhead pour WoW Forever (dégâts, armure, caractéristiques, effets), en lignes
// structurées (lib/wow/wowhead-tooltip.ts), lues à la première demande puis gardées en cache.
// item_key : identifiant de l'objet, suivi de « :<suffixe> » pour un suffixe aléatoire (« de
// l'ours »). status : `ok`, ou `missing` quand Wowhead ne connaît pas l'objet (lines vide).
export const itemTooltips = pgTable(
  "item_tooltips",
  {
    itemKey: text("item_key").primaryKey(),
    status: text("status").notNull(),
    lines: jsonb("lines").$type<TooltipLine[]>().notNull(),
    fetchedAt: ts("fetched_at").notNull(),
  },
  (t) => [check("item_tooltips_status_check", sql`${t.status} in ('ok', 'missing')`)],
);

// Guides de Wowhead pour WoW Forever, lus à la première ouverture de leur vue puis gardés :
// « Best in Slot » d'une spécialisation (clé « warrior/fury », data : BisGuide) ou butin d'un raid
// (clé « raid/onyxias-lair », data : RaidLoot). modified_at : mise à jour du guide chez Wowhead.
// La table garde aussi les listes BiS et pré-BiS de wowtbc.gg (clé « wowtbc/fury-warrior », data :
// BisLists, sans titre ni date de mise à jour) : même lecture, mêmes délais.
export const wowheadGuides = pgTable(
  "wowhead_guides",
  {
    key: text("key").primaryKey(),
    url: text("url").notNull(),
    title: text("title"),
    modifiedAt: ts("modified_at"),
    data: jsonb("data").$type<BisGuide | RaidLoot | BisLists>().notNull(),
    fetchedAt: ts("fetched_at").notNull(),
  },
  (t) => [check("wowhead_guides_key_check", sql`char_length(${t.key}) between 3 and 60`)],
);

// ---------------------------------------------------------------------------
// Personnages
// ---------------------------------------------------------------------------

export const characters = pgTable(
  "characters",
  {
    id: id(),
    // GUID joueur (clé de AltBoardDB.chars) : seul identifiant fiable, le nom n'est pas unique.
    guid: text("guid").notNull().unique(),
    accountId: bigint("account_id", { mode: "number" })
      .notNull()
      .references(() => wowAccounts.id),
    realmId: bigint("realm_id", { mode: "number" })
      .notNull()
      .references(() => realms.id),
    name: text("name").notNull(),
    class: text("class"),
    race: text("race"),
    faction: text("faction"),
    level: smallint("level"),
    xp: integer("xp"),
    xpMax: integer("xp_max"),
    restedXp: integer("rested_xp"),
    guild: text("guild"),
    zone: text("zone"),
    moneyCopper: bigint("money_copper", { mode: "number" }),
    itemLevel: doublePrecision("item_level"),
    hidden: boolean("hidden").notNull().default(false),
    bagSlotsUsed: smallint("bag_slots_used"),
    bagSlotsTotal: smallint("bag_slots_total"),
    bankSlotsUsed: smallint("bank_slots_used"),
    bankSlotsTotal: smallint("bank_slots_total"),
    // Horodatages fournis par l'addon (lastSeen, statsAt, bagsAt, bankAt).
    sourceLastSeenAt: ts("source_last_seen_at").notNull(),
    statsAt: ts("stats_at"),
    bagsAt: ts("bags_at"),
    bankAt: ts("bank_at"),
    // Écriture du dernier fichier Craft Tracker qui cite ce personnage, même sans recharge en cours :
    // un cooldown absent du fichier est alors « probablement disponible », pas « inconnu ».
    craftTrackerAt: ts("craft_tracker_at"),
    contentHash: text("content_hash").notNull(),
    lastMachineId: bigint("last_machine_id", { mode: "number" }).references(() => machines.id),
    firstSeenAt: ts("first_seen_at").notNull().defaultNow(),
    lastSyncAt: ts("last_sync_at").notNull().defaultNow(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("characters_account_id_idx").on(t.accountId),
    index("characters_realm_id_idx").on(t.realmId),
    check("characters_money_copper_check", sql`${t.moneyCopper} >= 0`),
  ],
);

const characterId = () =>
  bigint("character_id", { mode: "number" })
    .notNull()
    .references(() => characters.id, { onDelete: "cascade" });

export const characterMachines = pgTable(
  "character_machines",
  {
    characterId: characterId(),
    machineId: bigint("machine_id", { mode: "number" })
      .notNull()
      .references(() => machines.id),
    sourceLastSeenAt: ts("source_last_seen_at").notNull(),
    firstSeenAt: ts("first_seen_at").notNull().defaultNow(),
    lastSeenAt: ts("last_seen_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.characterId, t.machineId] })],
);

export const characterStats = pgTable("character_stats", {
  characterId: characterId().primaryKey(),
  strength: integer("strength"),
  agility: integer("agility"),
  stamina: integer("stamina"),
  intellect: integer("intellect"),
  spirit: integer("spirit"),
  armor: integer("armor"),
  health: integer("health"),
  power: integer("power"),
  powerType: text("power_type"),
  attackPower: integer("attack_power"),
  rangedAttackPower: integer("ranged_attack_power"),
  crit: doublePrecision("crit"),
  rangedCrit: doublePrecision("ranged_crit"),
  hit: doublePrecision("hit"),
  dodge: doublePrecision("dodge"),
  parry: doublePrecision("parry"),
  block: doublePrecision("block"),
  defense: integer("defense"),
  spellPower: integer("spell_power"),
  spellCrit: doublePrecision("spell_crit"),
  healing: integer("healing"),
  spellHit: doublePrecision("spell_hit"),
  resFire: integer("res_fire"),
  resNature: integer("res_nature"),
  resFrost: integer("res_frost"),
  resShadow: integer("res_shadow"),
  resArcane: integer("res_arcane"),
});

export const characterProfessions = pgTable(
  "character_professions",
  {
    characterId: characterId(),
    skillLine: integer("skill_line").notNull(),
    name: text("name").notNull(),
    rank: integer("rank"),
    maxRank: integer("max_rank"),
    isPrimary: boolean("is_primary").notNull().default(false),
    icon: integer("icon"),
    position: smallint("position").notNull(),
  },
  (t) => [primaryKey({ columns: [t.characterId, t.skillLine] })],
);

export const characterEquipment = pgTable(
  "character_equipment",
  {
    characterId: characterId(),
    slot: smallint("slot").notNull(),
    itemId: integer("item_id"),
    enchantId: integer("enchant_id"),
    name: text("name"),
    quality: smallint("quality"),
    itemLevel: integer("item_level"),
    icon: integer("icon"),
    link: text("link"),
  },
  (t) => [
    primaryKey({ columns: [t.characterId, t.slot] }),
    check("character_equipment_slot_check", sql`${t.slot} between 1 and 19`),
  ],
);

export const characterReputations = pgTable(
  "character_reputations",
  {
    characterId: characterId(),
    factionId: integer("faction_id").notNull(),
    name: text("name").notNull(),
    groupName: text("group_name"),
    reaction: smallint("reaction"),
    currentValue: integer("current_value"),
    minValue: integer("min_value"),
    maxValue: integer("max_value"),
  },
  (t) => [primaryKey({ columns: [t.characterId, t.factionId] })],
);

// Clé = nom localisé : l'addon ne fournit pas d'identifiant de monnaie.
export const characterCurrencies = pgTable(
  "character_currencies",
  {
    characterId: characterId(),
    name: text("name").notNull(),
    quantity: integer("quantity").notNull(),
    maxQuantity: integer("max_quantity"),
    icon: integer("icon"),
  },
  (t) => [primaryKey({ columns: [t.characterId, t.name] })],
);

// Sacs et banque. item_key référence items sans clé étrangère : un fichier partiel peut citer
// un objet absent du référentiel.
export const characterItems = pgTable(
  "character_items",
  {
    characterId: characterId(),
    location: text("location").notNull(),
    itemKey: text("item_key").notNull(),
    quantity: integer("quantity").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.characterId, t.location, t.itemKey] }),
    check("character_items_location_check", sql`${t.location} in ('bags', 'bank')`),
    check("character_items_quantity_check", sql`${t.quantity} >= 0`),
  ],
);

// Courrier et enchères en cours, relevés par l'addon Baganator (voir docs/BAGANATOR-DATA-MODEL.md).
// À part de character_items : ces objets ne sont pas à portée de main, et l'économie (stocks,
// sessions de farm) ne compte que les sacs et la banque. Une ligne par objet : quantité totale,
// échéance la plus proche (courrier rendu ou supprimé, vente close).
export const characterHoldings = pgTable(
  "character_holdings",
  {
    characterId: characterId(),
    location: text("location").notNull(),
    itemKey: text("item_key").notNull(),
    quantity: integer("quantity").notNull(),
    expiresAt: ts("expires_at"),
  },
  (t) => [
    primaryKey({ columns: [t.characterId, t.location, t.itemKey] }),
    check("character_holdings_location_check", sql`${t.location} in ('mail', 'auctions')`),
    check("character_holdings_quantity_check", sql`${t.quantity} >= 0`),
  ],
);

// Fichier Syndicator.lua qui a fourni le courrier et les enchères d'un personnage : un fichier plus
// ancien (autre PC) ne les remplace pas.
export const characterHoldingSources = pgTable("character_holding_sources", {
  characterId: characterId().primaryKey(),
  fileModifiedAt: ts("file_modified_at").notNull(),
  contentHash: text("content_hash").notNull(),
  updatedAt: updatedAt(),
});

// Banques de guilde relevées par Baganator, à leur dernière ouverture. Rattachées au compte qui les
// a vues : une même guilde vue depuis deux comptes a deux relevés, le plus récent l'emporte à
// l'affichage. realm : royaume tel que le jeu le donne pour la guilde.
export const guildBanks = pgTable(
  "guild_banks",
  {
    id: id(),
    accountId: bigint("account_id", { mode: "number" })
      .notNull()
      .references(() => wowAccounts.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    realm: text("realm").notNull(),
    moneyCopper: bigint("money_copper", { mode: "number" }),
    // Noms des onglets relevés, par numéro d'onglet.
    tabNames: jsonb("tab_names").$type<Record<string, string>>().notNull(),
    fileModifiedAt: ts("file_modified_at").notNull(),
    contentHash: text("content_hash").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("guild_banks_account_guild_idx").on(t.accountId, t.name, t.realm),
    check("guild_banks_money_copper_check", sql`${t.moneyCopper} >= 0`),
  ],
);

export const guildBankItems = pgTable(
  "guild_bank_items",
  {
    guildBankId: bigint("guild_bank_id", { mode: "number" })
      .notNull()
      .references(() => guildBanks.id, { onDelete: "cascade" }),
    tab: smallint("tab").notNull(),
    itemKey: text("item_key").notNull(),
    quantity: integer("quantity").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.guildBankId, t.tab, t.itemKey] }),
    check("guild_bank_items_quantity_check", sql`${t.quantity} >= 0`),
  ],
);

// Temps de jeu, issu de l'addon Allemano Ledger (voir docs/LEDGER-DATA-MODEL.md).
// Dernier /played connu et début du niveau en cours.
export const characterPlaytime = pgTable("character_playtime", {
  characterId: characterId().primaryKey(),
  totalSeconds: integer("total_seconds"),
  measuredAt: ts("measured_at"),
  currentLevel: smallint("current_level"),
  // /played total au moment où le niveau en cours a commencé.
  currentLevelStartSeconds: integer("current_level_start_seconds"),
  currentLevelStartedAt: ts("current_level_started_at"),
});

// Un niveau terminé : temps de jeu et temps réel passés pour aller de level à level + 1.
// played_seconds est absent quand plusieurs niveaux ont été gagnés d'un coup.
export const characterLevelTimes = pgTable(
  "character_level_times",
  {
    characterId: characterId(),
    level: smallint("level").notNull(),
    playedSeconds: integer("played_seconds"),
    wallSeconds: integer("wall_seconds"),
    reachedAt: ts("reached_at"),
    zone: text("zone"),
  },
  (t) => [
    primaryKey({ columns: [t.characterId, t.level] }),
    check("character_level_times_seconds_check", sql`${t.playedSeconds} >= 0 and ${t.wallSeconds} >= 0`),
  ],
);

// Une session de jeu (Allemano Ledger), identifiée par son début. duration_seconds est le temps
// connecté, pauses exclues. in_progress : session encore ouverte au dernier relevé, donc valeurs
// provisoires. L'addon ne garde que 50 sessions : ici elles s'accumulent sans limite.
export const characterSessions = pgTable(
  "character_sessions",
  {
    characterId: characterId(),
    startedAt: ts("started_at").notNull(),
    stoppedAt: ts("stopped_at"),
    durationSeconds: integer("duration_seconds"),
    xpGained: integer("xp_gained"),
    levels: smallint("levels"),
    zone: text("zone"),
    tag: text("tag"),
    inProgress: boolean("in_progress").notNull().default(false),
  },
  (t) => [
    primaryKey({ columns: [t.characterId, t.startedAt] }),
    // Activité et Temps de jeu lisent une période, tous personnages confondus.
    index("character_sessions_started_idx").on(t.startedAt),
    check("character_sessions_values_check", sql`${t.durationSeconds} >= 0 and ${t.xpGained} >= 0 and ${t.levels} >= 0`),
  ],
);

// Donjons et autres « runs » relevés par Allemano Ledger (agent 0.11.0), identifiés par leur début.
// Chacun recoupe la session qui le contient : il ne compte pas dans le temps de jeu. Argent et gain
// net en pièces de cuivre, négatifs quand le run a coûté ; valeur du butin au prix du marchand.
export const characterRuns = pgTable(
  "character_runs",
  {
    characterId: characterId(),
    startedAt: ts("started_at").notNull(),
    stoppedAt: ts("stopped_at"),
    durationSeconds: integer("duration_seconds"),
    zone: text("zone"),
    tag: text("tag"),
    xpGained: integer("xp_gained"),
    levels: smallint("levels"),
    moneyCopper: bigint("money_copper", { mode: "number" }),
    netCopper: bigint("net_copper", { mode: "number" }),
    lootValueCopper: bigint("loot_value_copper", { mode: "number" }),
  },
  (t) => [
    primaryKey({ columns: [t.characterId, t.startedAt] }),
    check("character_runs_values_check", sql`${t.durationSeconds} >= 0 and ${t.xpGained} >= 0 and ${t.levels} >= 0 and ${t.lootValueCopper} >= 0`),
  ],
);

/**
 * Finances d'un personnage par jour (Allemano Ledger, agent 0.7.0), par machine : chaque PC ne
 * connaît que les sessions jouées chez lui. day est la date locale du client de jeu. income et
 * expense : montant par source en pièces de cuivre (sources absentes : 0).
 */
export const characterLedgerDays = pgTable(
  "character_ledger_days",
  {
    characterId: characterId(),
    machineId: bigint("machine_id", { mode: "number" })
      .notNull()
      .references(() => machines.id),
    day: date("day", { mode: "string" }).notNull(),
    income: jsonb("income").$type<Record<string, number>>().notNull(),
    expense: jsonb("expense").$type<Record<string, number>>().notNull(),
    transferIn: bigint("transfer_in", { mode: "number" }).notNull().default(0),
    transferOut: bigint("transfer_out", { mode: "number" }).notNull().default(0),
    lootValue: bigint("loot_value", { mode: "number" }),
    gold: bigint("gold", { mode: "number" }),
    playedSeconds: integer("played_seconds"),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.characterId, t.machineId, t.day] }),
    index("character_ledger_days_day_idx").on(t.day),
    check(
      "character_ledger_days_values_check",
      sql`${t.transferIn} >= 0 and ${t.transferOut} >= 0 and ${t.lootValue} >= 0 and ${t.gold} >= 0 and ${t.playedSeconds} >= 0`,
    ),
  ],
);

// ---------------------------------------------------------------------------
// Journal des synchronisations
// ---------------------------------------------------------------------------

export const syncRuns = pgTable(
  "sync_runs",
  {
    id: id(),
    machineId: bigint("machine_id", { mode: "number" }).references(() => machines.id),
    requestId: text("request_id").notNull(),
    startedAt: ts("started_at").notNull().defaultNow(),
    finishedAt: ts("finished_at"),
    status: text("status").notNull(),
    accountsDetected: integer("accounts_detected").notNull().default(0),
    charactersDetected: integer("characters_detected").notNull().default(0),
    charactersCreated: integer("characters_created").notNull().default(0),
    charactersUpdated: integer("characters_updated").notNull().default(0),
    charactersUnchanged: integer("characters_unchanged").notNull().default(0),
    charactersStale: integer("characters_stale").notNull().default(0),
    snapshotsCreated: integer("snapshots_created").notNull().default(0),
    errorsCount: integer("errors_count").notNull().default(0),
    sourceHash: text("source_hash"),
    agentVersion: text("agent_version"),
    schemaVersion: integer("schema_version"),
    durationMs: integer("duration_ms"),
  },
  (t) => [
    index("sync_runs_machine_started_idx").on(t.machineId, t.startedAt),
    // Journal de toutes les machines (Machines, accueil) et purge par ancienneté.
    index("sync_runs_started_idx").on(t.startedAt),
    check("sync_runs_status_check", sql`${t.status} in ('success', 'partial', 'failed')`),
  ],
);

export const syncErrors = pgTable(
  "sync_errors",
  {
    id: id(),
    syncRunId: bigint("sync_run_id", { mode: "number" })
      .notNull()
      .references(() => syncRuns.id, { onDelete: "cascade" }),
    accountKey: text("account_key"),
    characterGuid: text("character_guid"),
    code: text("code").notNull(),
    message: text("message").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("sync_errors_sync_run_idx").on(t.syncRunId)],
);

// ---------------------------------------------------------------------------
// Historique
// ---------------------------------------------------------------------------

export const characterSnapshots = pgTable(
  "character_snapshots",
  {
    id: id(),
    characterId: characterId(),
    // = lastSeen de la source : rejouer la même synchronisation ne crée pas de doublon.
    capturedAt: ts("captured_at").notNull(),
    receivedAt: ts("received_at").notNull().defaultNow(),
    syncRunId: bigint("sync_run_id", { mode: "number" }).references(() => syncRuns.id, {
      onDelete: "set null",
    }),
    snapshotHash: text("snapshot_hash").notNull(),
    level: smallint("level"),
    xp: integer("xp"),
    // Expérience du niveau : sans elle, xp ne se compare pas d'un niveau à l'autre.
    xpMax: integer("xp_max"),
    moneyCopper: bigint("money_copper", { mode: "number" }),
    itemLevel: doublePrecision("item_level"),
    restedXp: integer("rested_xp"),
    data: jsonb("data").notNull(),
  },
  (t) => [
    unique("character_snapshots_character_captured_key").on(t.characterId, t.capturedAt),
    // Activité et Niveaux lisent une période, tous personnages confondus.
    index("character_snapshots_captured_idx").on(t.capturedAt),
    // Clé étrangère : la purge du journal des synchronisations la remet à null.
    index("character_snapshots_sync_run_idx").on(t.syncRunId),
  ],
);

// ---------------------------------------------------------------------------
// Marché : prix relevés par l'addon Auctionator (voir docs/AUCTIONATOR-DATA-MODEL.md)
// ---------------------------------------------------------------------------

// Un hôtel des ventes : la clé qu'Auctionator lui donne, dans un client donné. Sur WoW Forever,
// tous les royaumes d'une même règle partagent un hôtel des ventes (« PvE »). Le client fait partie
// de l'identité : la bêta avait elle aussi un hôtel des ventes « PvE », sans rapport avec celui-ci.
export const markets = pgTable(
  "markets",
  {
    id: id(),
    flavor: text("flavor").notNull(),
    auctionKey: text("auction_key").notNull(),
    firstSeenAt: ts("first_seen_at").notNull().defaultNow(),
    lastSeenAt: ts("last_seen_at").notNull().defaultNow(),
  },
  (t) => [unique("markets_flavor_auction_key_key").on(t.flavor, t.auctionKey)],
);

const marketId = () =>
  bigint("market_id", { mode: "number" })
    .notNull()
    .references(() => markets.id, { onDelete: "cascade" });

// Une version d'un relevé reçue d'un compte. Un relevé identique renvoyé n'est pas réimporté.
export const marketImports = pgTable(
  "market_imports",
  {
    id: id(),
    marketId: marketId(),
    accountId: bigint("account_id", { mode: "number" })
      .notNull()
      .references(() => wowAccounts.id),
    machineId: bigint("machine_id", { mode: "number" }).references(() => machines.id),
    syncRunId: bigint("sync_run_id", { mode: "number" }).references(() => syncRuns.id, { onDelete: "set null" }),
    contentHash: text("content_hash").notNull(),
    fileHash: text("file_hash").notNull(),
    fileModifiedAt: ts("file_modified_at").notNull(),
    itemsCount: integer("items_count").notNull(),
    observationsCount: integer("observations_count").notNull(),
    firstDay: date("first_day", { mode: "string" }),
    lastDay: date("last_day", { mode: "string" }),
    receivedAt: ts("received_at").notNull().defaultNow(),
  },
  (t) => [
    unique("market_imports_market_account_content_key").on(t.marketId, t.accountId, t.contentHash),
    index("market_imports_market_received_idx").on(t.marketId, t.receivedAt),
    index("market_imports_sync_run_idx").on(t.syncRunId),
  ],
);

// Un objet, un jour : plus bas et plus haut des prix minimums vus ce jour-là, à l'unité, en pièces
// de cuivre, et plus grande quantité en vente. Plusieurs comptes et PC relèvent le même jour :
// les valeurs se fusionnent (plus bas des plus bas, plus haut des plus hauts, plus grande quantité),
// ce qui rend l'import idempotent.
export const marketItemDays = pgTable(
  "market_item_days",
  {
    marketId: marketId(),
    itemKey: text("item_key").notNull(),
    day: date("day", { mode: "string" }).notNull(),
    lowCopper: bigint("low_copper", { mode: "number" }).notNull(),
    highCopper: bigint("high_copper", { mode: "number" }).notNull(),
    available: integer("available"),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.marketId, t.itemKey, t.day] }),
    index("market_item_days_market_day_idx").on(t.marketId, t.day),
    check("market_item_days_values_check", sql`${t.lowCopper} >= 0 and ${t.lowCopper} <= ${t.highCopper} and ${t.available} >= 0`),
  ],
);

// Dernier prix minimum vu par objet (champ m d'Auctionator), daté du jour de son relevé.
export const marketItemLatest = pgTable(
  "market_item_latest",
  {
    marketId: marketId(),
    itemKey: text("item_key").notNull(),
    minCopper: bigint("min_copper", { mode: "number" }).notNull(),
    day: date("day", { mode: "string" }).notNull(),
    // Date du fichier qui l'a fourni : départage deux relevés du même jour.
    observedAt: ts("observed_at").notNull(),
    importId: bigint("import_id", { mode: "number" }).references(() => marketImports.id, { onDelete: "set null" }),
  },
  (t) => [
    primaryKey({ columns: [t.marketId, t.itemKey] }),
    index("market_item_latest_import_idx").on(t.importId),
    check("market_item_latest_min_check", sql`${t.minCopper} > 0`),
  ],
);

// Prix d'achat chez un marchand (stock illimité), à l'unité : prix de la pile divisé par sa taille,
// donc pas toujours entier. Relevé par Auctionator à l'ouverture d'un marchand.
export const vendorPrices = pgTable(
  "vendor_prices",
  {
    itemKey: text("item_key").primaryKey(),
    priceCopper: doublePrecision("price_copper").notNull(),
    observedAt: ts("observed_at").notNull(),
  },
  (t) => [check("vendor_prices_price_check", sql`${t.priceCopper} > 0`)],
);

// ---------------------------------------------------------------------------
// Scans : relevés de chaque scan complet de l'hôtel des ventes par l'addon EZAuctioneer
// (voir docs/EZAUCTIONEER-DATA-MODEL.md)
// ---------------------------------------------------------------------------

// Un marché tel qu'EZAuctioneer le nomme : région, royaume rendu par le jeu, HV de faction (avec
// la faction) ou HV neutre. Distinct des marchés d'Auctionator, qui ne le nomment pas de la même
// façon : les deux ne sont pas rapprochés ici.
export const scanMarkets = pgTable(
  "scan_markets",
  {
    id: id(),
    flavor: text("flavor").notNull(),
    marketKey: text("market_key").notNull(),
    region: text("region").notNull(),
    realm: text("realm").notNull(),
    house: text("house").notNull(),
    faction: text("faction"),
    firstSeenAt: ts("first_seen_at").notNull().defaultNow(),
    lastSeenAt: ts("last_seen_at").notNull().defaultNow(),
  },
  (t) => [
    unique("scan_markets_flavor_market_key_key").on(t.flavor, t.marketKey),
    check("scan_markets_house_check", sql`(${t.house} = 'faction' and ${t.faction} is not null) or (${t.house} = 'neutral' and ${t.faction} is null)`),
  ],
);

const scanMarketId = () =>
  bigint("scan_market_id", { mode: "number" })
    .notNull()
    .references(() => scanMarkets.id, { onDelete: "cascade" });

// Une version des relevés d'un marché reçue d'un compte. Un contenu identique renvoyé n'est pas
// réimporté. Supprimer le compte supprime ses imports ; les relevés restent, déjà fusionnés.
export const scanImports = pgTable(
  "scan_imports",
  {
    id: id(),
    scanMarketId: scanMarketId(),
    accountId: bigint("account_id", { mode: "number" })
      .notNull()
      .references(() => wowAccounts.id, { onDelete: "cascade" }),
    machineId: bigint("machine_id", { mode: "number" }).references(() => machines.id),
    syncRunId: bigint("sync_run_id", { mode: "number" }).references(() => syncRuns.id, { onDelete: "set null" }),
    contentHash: text("content_hash").notNull(),
    fileHash: text("file_hash").notNull(),
    fileModifiedAt: ts("file_modified_at").notNull(),
    itemsCount: integer("items_count").notNull(),
    samplesCount: integer("samples_count").notNull(),
    firstScanAt: ts("first_scan_at"),
    lastScanAt: ts("last_scan_at"),
    receivedAt: ts("received_at").notNull().defaultNow(),
  },
  (t) => [
    unique("scan_imports_market_account_content_key").on(t.scanMarketId, t.accountId, t.contentHash),
    index("scan_imports_account_idx").on(t.accountId),
    index("scan_imports_sync_run_idx").on(t.syncRunId),
  ],
);

// Un scan d'un marché, daté à l'heure du serveur du jeu. auctions, listedItems et origin viennent
// du rapport de l'addon (absent pour un scan trop ancien) ; sampledItems et units sont comptés sur
// les relevés reçus de ce scan.
export const marketScans = pgTable(
  "market_scans",
  {
    scanMarketId: scanMarketId(),
    scannedAt: ts("scanned_at").notNull(),
    auctions: integer("auctions"),
    listedItems: integer("listed_items"),
    origin: text("origin"),
    sampledItems: integer("sampled_items").notNull().default(0),
    units: bigint("units", { mode: "number" }).notNull().default(0),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.scanMarketId, t.scannedAt] }),
    check("market_scans_counts_check", sql`${t.auctions} >= 0 and ${t.listedItems} >= 0 and ${t.sampledItems} >= 0 and ${t.units} >= 0`),
  ],
);

// Un objet, un scan : prix au 25e percentile pondéré par les unités en vente, à l'unité, en
// pièces de cuivre, et unités en vente. item_key est la clé d'EZAuctioneer (« i:1234 », ou avec
// son suffixe aléatoire « i:1234:s5 ») ; item_id son objet. Gardé 60 jours, puis résumé par jour
// dans market_item_scan_days (lib/maintenance/retention.ts).
export const marketItemScans = pgTable(
  "market_item_scans",
  {
    scanMarketId: scanMarketId(),
    itemKey: text("item_key").notNull(),
    itemId: integer("item_id").notNull(),
    scannedAt: ts("scanned_at").notNull(),
    priceCopper: bigint("price_copper", { mode: "number" }).notNull(),
    units: integer("units").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.scanMarketId, t.itemKey, t.scannedAt] }),
    // Comptes par scan, résumé et purge des vieux scans.
    index("market_item_scans_market_scanned_idx").on(t.scanMarketId, t.scannedAt),
    check("market_item_scans_values_check", sql`${t.priceCopper} > 0 and ${t.units} >= 0`),
  ],
);

// Résumé, par jour (heure de Bruxelles), des scans de plus de 60 jours : plus bas, médiane et plus
// haut des prix relevés ce jour-là, plus grand nombre d'unités en vente, nombre de scans.
export const marketItemScanDays = pgTable(
  "market_item_scan_days",
  {
    scanMarketId: scanMarketId(),
    itemKey: text("item_key").notNull(),
    itemId: integer("item_id").notNull(),
    day: date("day", { mode: "string" }).notNull(),
    lowCopper: bigint("low_copper", { mode: "number" }).notNull(),
    medianCopper: bigint("median_copper", { mode: "number" }).notNull(),
    highCopper: bigint("high_copper", { mode: "number" }).notNull(),
    maxUnits: integer("max_units").notNull(),
    scans: integer("scans").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.scanMarketId, t.itemKey, t.day] }),
    check(
      "market_item_scan_days_values_check",
      sql`${t.lowCopper} > 0 and ${t.lowCopper} <= ${t.medianCopper} and ${t.medianCopper} <= ${t.highCopper} and ${t.maxUnits} >= 0 and ${t.scans} > 0`,
    ),
  ],
);

// ---------------------------------------------------------------------------
// NaowhForever : prix de l'hôtel des ventes relevés par l'addon (agent 0.12.0, voir
// docs/NAOWH-MARKET-DATA-MODEL.md)
// ---------------------------------------------------------------------------

// Une maison telle que l'addon la nomme (« <royaume>-<camp> ») : royaume rendu par le jeu, ou numéro
// du serveur quand il n'en donnait pas ; camp Alliance, Horde ou Blackwater (HV neutre). Non
// rapprochée ici des marchés d'Auctionator ni d'EZAuctioneer.
export const naowhHouses = pgTable(
  "naowh_houses",
  {
    id: id(),
    flavor: text("flavor").notNull(),
    houseKey: text("house_key").notNull(),
    realm: text("realm").notNull(),
    side: text("side").notNull(),
    firstSeenAt: ts("first_seen_at").notNull().defaultNow(),
    lastSeenAt: ts("last_seen_at").notNull().defaultNow(),
  },
  (t) => [
    unique("naowh_houses_flavor_house_key_key").on(t.flavor, t.houseKey),
    check("naowh_houses_side_check", sql`${t.side} in ('Alliance', 'Horde', 'Blackwater')`),
  ],
);

const naowhHouseId = () =>
  bigint("house_id", { mode: "number" })
    .notNull()
    .references(() => naowhHouses.id, { onDelete: "cascade" });

// Une version des prix d'une maison reçue d'un compte. Un contenu identique renvoyé n'est pas
// réimporté. Supprimer le compte supprime ses imports ; les prix restent, déjà fusionnés.
export const naowhImports = pgTable(
  "naowh_imports",
  {
    id: id(),
    houseId: naowhHouseId(),
    accountId: bigint("account_id", { mode: "number" })
      .notNull()
      .references(() => wowAccounts.id, { onDelete: "cascade" }),
    machineId: bigint("machine_id", { mode: "number" }).references(() => machines.id),
    syncRunId: bigint("sync_run_id", { mode: "number" }).references(() => syncRuns.id, { onDelete: "set null" }),
    contentHash: text("content_hash").notNull(),
    fileHash: text("file_hash").notNull(),
    fileModifiedAt: ts("file_modified_at").notNull(),
    scannedAt: ts("scanned_at"),
    itemsCount: integer("items_count").notNull(),
    daysCount: integer("days_count").notNull(),
    receivedAt: ts("received_at").notNull().defaultNow(),
  },
  (t) => [
    unique("naowh_imports_house_account_content_key").on(t.houseId, t.accountId, t.contentHash),
    index("naowh_imports_account_idx").on(t.accountId),
    index("naowh_imports_sync_run_idx").on(t.syncRunId),
  ],
);

// Dernier prix connu de chaque objet d'une maison : plus bas prix d'achat immédiat et médiane
// pondérée par la quantité, à l'unité, en pièces de cuivre ; annonces avec prix d'achat immédiat.
// priced_at : heure du plus bas (revu en parcourant l'hôtel des ventes, sinon scan complet) ;
// median_at : heure du scan rapide qui a donné la médiane. Chaque prix n'est remplacé que par un
// relevé plus récent : un PC au fichier ancien ne fait pas reculer la maison.
export const naowhPrices = pgTable(
  "naowh_prices",
  {
    houseId: naowhHouseId(),
    itemId: integer("item_id").notNull(),
    lowCopper: bigint("low_copper", { mode: "number" }),
    listed: integer("listed"),
    pricedAt: ts("priced_at"),
    medianCopper: bigint("median_copper", { mode: "number" }),
    medianAt: ts("median_at"),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.houseId, t.itemId] }),
    check(
      "naowh_prices_values_check",
      sql`(${t.lowCopper} is null or ${t.lowCopper} > 0) and (${t.medianCopper} is null or ${t.medianCopper} > 0) and (${t.listed} is null or ${t.listed} >= 0) and (${t.lowCopper} is not null or ${t.medianCopper} is not null)`,
    ),
  ],
);

// Historique de l'addon : médiane et annonces d'un objet un jour donné (jour UTC, comme l'addon).
// Le jour en cours change à chaque scan ; il n'est remplacé que par un historique écrit plus tard
// (recorded_at). L'addon n'en garde que 14 jours : le site les accumule.
export const naowhPriceDays = pgTable(
  "naowh_price_days",
  {
    houseId: naowhHouseId(),
    itemId: integer("item_id").notNull(),
    day: date("day", { mode: "string" }).notNull(),
    medianCopper: bigint("median_copper", { mode: "number" }).notNull(),
    listed: integer("listed"),
    recordedAt: ts("recorded_at"),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.houseId, t.itemId, t.day] }),
    index("naowh_price_days_house_day_idx").on(t.houseId, t.day),
    check("naowh_price_days_values_check", sql`${t.medianCopper} > 0 and (${t.listed} is null or ${t.listed} >= 0)`),
  ],
);

// Un hôtel des ventes de Blizzard tel que le flux de prix livré avec NaowhForever le décrit : région
// (1 Amériques, 3 Europe), identifiant de Blizzard, camp. Le flux ne dit pas quel royaume il dessert.
// feed_time : heure des données de Blizzard ; seule la version la plus récente est gardée.
export const naowhFeedHouses = pgTable(
  "naowh_feed_houses",
  {
    id: id(),
    flavor: text("flavor").notNull(),
    region: integer("region").notNull(),
    blizzardHouseId: integer("blizzard_house_id").notNull(),
    faction: text("faction").notNull(),
    feedTime: ts("feed_time").notNull(),
    fileHash: text("file_hash").notNull(),
    itemsCount: integer("items_count").notNull(),
    receivedAt: ts("received_at").notNull().defaultNow(),
  },
  (t) => [
    unique("naowh_feed_houses_flavor_region_house_key").on(t.flavor, t.region, t.blizzardHouseId),
    check("naowh_feed_houses_faction_check", sql`${t.faction} in ('Alliance', 'Horde', 'Blackwater')`),
  ],
);

// Prix d'un objet dans une maison du flux : plus bas prix d'achat immédiat, médiane pondérée par la
// quantité, annonces. Remplacés en bloc par une version plus récente du flux.
export const naowhFeedPrices = pgTable(
  "naowh_feed_prices",
  {
    feedHouseId: bigint("feed_house_id", { mode: "number" })
      .notNull()
      .references(() => naowhFeedHouses.id, { onDelete: "cascade" }),
    itemId: integer("item_id").notNull(),
    lowCopper: bigint("low_copper", { mode: "number" }).notNull(),
    medianCopper: bigint("median_copper", { mode: "number" }),
    listed: integer("listed"),
  },
  (t) => [
    primaryKey({ columns: [t.feedHouseId, t.itemId] }),
    check(
      "naowh_feed_prices_values_check",
      sql`${t.lowCopper} > 0 and (${t.medianCopper} is null or ${t.medianCopper} > 0) and (${t.listed} is null or ${t.listed} >= 0)`,
    ),
  ],
);

// ---------------------------------------------------------------------------
// Revente : portefeuille et affaires d'EZAuctioneer (agent 0.11.0, voir docs/RESALE.md)
// ---------------------------------------------------------------------------

// Portefeuille d'un personnage, tel que l'addon le nomme (« <région>:<royaume>:<personnage> ») dans
// le fichier d'un compte sur un PC. Le bilan cumulé est celui de l'addon, remplacé à chaque envoi. Le
// personnage est retrouvé par son nom parmi ceux du compte ; null s'il est inconnu ou ambigu.
export const resalePortfolios = pgTable(
  "resale_portfolios",
  {
    id: id(),
    accountId: bigint("account_id", { mode: "number" })
      .notNull()
      .references(() => wowAccounts.id, { onDelete: "cascade" }),
    // EZAuctioneer.lua est propre à chaque PC : un même personnage peut avoir un portefeuille par PC.
    machineId: bigint("machine_id", { mode: "number" })
      .notNull()
      .references(() => machines.id),
    portfolioKey: text("portfolio_key").notNull(),
    realm: text("realm").notNull(),
    characterName: text("character_name").notNull(),
    characterId: bigint("character_id", { mode: "number" }).references(() => characters.id, { onDelete: "set null" }),
    realizedCopper: bigint("realized_copper", { mode: "number" }).notNull(),
    sales: integer("sales").notNull(),
    cutsCopper: bigint("cuts_copper", { mode: "number" }).notNull(),
    expired: integer("expired").notNull(),
    depositsLostCopper: bigint("deposits_lost_copper", { mode: "number" }).notNull(),
    unknownOutcomes: integer("unknown_outcomes").notNull(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("resale_portfolios_account_machine_key_key").on(t.accountId, t.machineId, t.portfolioKey),
    check("resale_portfolios_values_check", sql`${t.sales} >= 0 and ${t.cutsCopper} >= 0 and ${t.expired} >= 0 and ${t.depositsLostCopper} >= 0 and ${t.unknownOutcomes} >= 0`),
  ],
);

const portfolioId = () =>
  bigint("portfolio_id", { mode: "number" })
    .notNull()
    .references(() => resalePortfolios.id, { onDelete: "cascade" });

// Objets détenus pour la revente : quantité, coût d'achat restant, unités en vente. Remplacés à
// chaque envoi du portefeuille.
export const resalePositions = pgTable(
  "resale_positions",
  {
    portfolioId: portfolioId(),
    itemKey: text("item_key").notNull(),
    itemId: integer("item_id").notNull(),
    quantity: integer("quantity").notNull(),
    costCopper: bigint("cost_copper", { mode: "number" }).notNull(),
    listed: integer("listed").notNull(),
    openedAt: ts("opened_at"),
  },
  (t) => [
    primaryKey({ columns: [t.portfolioId, t.itemKey] }),
    check("resale_positions_values_check", sql`${t.quantity} >= 0 and ${t.costCopper} >= 0 and ${t.listed} >= 0`),
  ],
);

// Annonces en cours suivies par l'addon. Remplacées à chaque envoi du portefeuille.
export const resaleAuctions = pgTable(
  "resale_auctions",
  {
    portfolioId: portfolioId(),
    auctionId: bigint("auction_id", { mode: "number" }).notNull(),
    itemKey: text("item_key").notNull(),
    itemId: integer("item_id").notNull(),
    quantity: integer("quantity").notNull(),
    unitCopper: bigint("unit_copper", { mode: "number" }).notNull(),
    depositCopper: bigint("deposit_copper", { mode: "number" }),
    cut: doublePrecision("cut"),
    marketKey: text("market_key"),
    postedAt: ts("posted_at"),
  },
  (t) => [
    primaryKey({ columns: [t.portfolioId, t.auctionId] }),
    check("resale_auctions_values_check", sql`${t.quantity} > 0 and ${t.unitCopper} >= 0 and ${t.depositCopper} >= 0 and ${t.cut} between 0 and 1`),
  ],
);

// Journal du portefeuille : achats, mises en vente, ventes, invendus… L'addon n'en garde que 200
// entrées : le serveur les accumule, sans doublon (entry_hash : empreinte du contenu et rang parmi
// les entrées identiques du même envoi).
export const resaleEvents = pgTable(
  "resale_events",
  {
    portfolioId: portfolioId(),
    entryHash: text("entry_hash").notNull(),
    occurredAt: ts("occurred_at").notNull(),
    kind: text("kind").notNull(),
    itemKey: text("item_key").notNull(),
    itemId: integer("item_id").notNull(),
    quantity: integer("quantity").notNull(),
    amountCopper: bigint("amount_copper", { mode: "number" }),
    feeCopper: bigint("fee_copper", { mode: "number" }),
    gainCopper: bigint("gain_copper", { mode: "number" }),
    unitCopper: bigint("unit_copper", { mode: "number" }),
    depositCopper: bigint("deposit_copper", { mode: "number" }),
    source: text("source"),
    receivedAt: ts("received_at").notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.portfolioId, t.entryHash] }),
    index("resale_events_portfolio_occurred_idx").on(t.portfolioId, t.occurredAt),
    check("resale_events_kind_check", sql`${t.kind} in ('buy', 'post', 'sale', 'pending', 'expire', 'cancel', 'unknown', 'remove')`),
    check("resale_events_values_check", sql`${t.quantity} >= 0 and ${t.amountCopper} >= 0 and ${t.feeCopper} >= 0 and ${t.unitCopper} >= 0 and ${t.depositCopper} >= 0`),
  ],
);

// Affaires repérées par EZAuctioneer au dernier scan d'un marché, dans l'ordre de l'addon. La liste
// la plus récente (captured_at) remplace la précédente, d'où qu'elle vienne.
export const resaleDeals = pgTable(
  "resale_deals",
  {
    scanMarketId: scanMarketId(),
    rank: smallint("rank").notNull(),
    capturedAt: ts("captured_at"),
    receivedAt: ts("received_at").notNull(),
    itemKey: text("item_key").notNull(),
    itemId: integer("item_id").notNull(),
    kind: text("kind").notNull(),
    source: text("source"),
    quantity: integer("quantity").notNull(),
    costCopper: bigint("cost_copper", { mode: "number" }).notNull(),
    resaleCopper: bigint("resale_copper", { mode: "number" }).notNull(),
    profitCopper: bigint("profit_copper", { mode: "number" }).notNull(),
    roi: doublePrecision("roi").notNull(),
    listings: integer("listings"),
    thin: boolean("thin"),
    live: text("live"),
  },
  (t) => [
    primaryKey({ columns: [t.scanMarketId, t.rank] }),
    check("resale_deals_kind_check", sql`${t.kind} in ('resale', 'vendor')`),
    check("resale_deals_values_check", sql`${t.quantity} > 0 and ${t.costCopper} >= 0 and ${t.resaleCopper} >= 0`),
  ],
);

// ---------------------------------------------------------------------------
// Recettes : relevées par l'addon NaowhForever (voir docs/PROFESSIONS-DATA-MODEL.md)
// ---------------------------------------------------------------------------

// Une recette, identifiée par son sort de métier. Données du jeu : objet produit, quantité produite.
export const recipes = pgTable(
  "recipes",
  {
    spellId: integer("spell_id").primaryKey(),
    skillLine: integer("skill_line"),
    outputItemId: integer("output_item_id").notNull(),
    outputQuantity: integer("output_quantity").notNull(),
    cooldown: boolean("cooldown").notNull().default(false),
    firstSeenAt: ts("first_seen_at").notNull().defaultNow(),
    updatedAt: updatedAt(),
  },
  (t) => [index("recipes_output_item_idx").on(t.outputItemId), check("recipes_output_quantity_check", sql`${t.outputQuantity} >= 1`)],
);

export const recipeReagents = pgTable(
  "recipe_reagents",
  {
    spellId: integer("spell_id")
      .notNull()
      .references(() => recipes.spellId, { onDelete: "cascade" }),
    itemId: integer("item_id").notNull(),
    quantity: integer("quantity").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.spellId, t.itemId] }),
    index("recipe_reagents_item_idx").on(t.itemId),
    check("recipe_reagents_quantity_check", sql`${t.quantity} >= 1`),
  ],
);

// Recettes apprises par un personnage, telles que le dernier fichier NaowhForever les décrit.
export const characterRecipes = pgTable(
  "character_recipes",
  {
    characterId: characterId(),
    spellId: integer("spell_id")
      .notNull()
      .references(() => recipes.spellId),
    firstSeenAt: ts("first_seen_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.characterId, t.spellId] }), index("character_recipes_spell_idx").on(t.spellId)],
);

// Fichier qui a fourni la liste d'un personnage : un PC au fichier plus ancien ne la remplace pas.
export const characterRecipeSources = pgTable("character_recipe_sources", {
  characterId: characterId().primaryKey(),
  fileModifiedAt: ts("file_modified_at").notNull(),
  contentHash: text("content_hash").notNull(),
  updatedAt: updatedAt(),
});

// ---------------------------------------------------------------------------
// Cooldowns de métier relevés par l'addon Craft Tracker (voir docs/CRAFTTRACKER-DATA-MODEL.md)
// ---------------------------------------------------------------------------

// Un fichier CraftTracker.lua reçu d'un PC pour un compte. Le même fichier reçu de nouveau ne change
// rien (unicité) ; la date d'écriture la plus récente d'un compte dit si son état est frais.
export const cooldownImports = pgTable(
  "cooldown_imports",
  {
    id: id(),
    accountId: bigint("account_id", { mode: "number" })
      .notNull()
      .references(() => wowAccounts.id, { onDelete: "cascade" }),
    machineId: bigint("machine_id", { mode: "number" })
      .notNull()
      .references(() => machines.id),
    syncRunId: bigint("sync_run_id", { mode: "number" }).references(() => syncRuns.id, { onDelete: "set null" }),
    fileHash: text("file_hash").notNull(),
    fileModifiedAt: ts("file_modified_at").notNull(),
    addonVersion: text("addon_version"),
    charactersCount: integer("characters_count").notNull(),
    cooldownsCount: integer("cooldowns_count").notNull(),
    usesCreated: integer("uses_created").notNull(),
    receivedAt: ts("received_at").notNull().defaultNow(),
  },
  (t) => [
    unique("cooldown_imports_account_machine_file_key").on(t.accountId, t.machineId, t.fileHash),
    index("cooldown_imports_account_modified_idx").on(t.accountId, t.fileModifiedAt),
  ],
);

// Un cooldown partagé : toutes les recettes qui le déclenchent (les transmutations, par exemple).
// label : libellé affiché, le dernier relevé. duration_seconds : borne basse apprise de la durée (plus
// grand écart entre une fin de recharge et l'écriture du fichier qui la contient) ; null tant
// qu'aucune recharge n'a été vue avant sa fin.
export const cooldownGroups = pgTable(
  "cooldown_groups",
  {
    id: id(),
    label: text("label").notNull(),
    durationSeconds: integer("duration_seconds"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [check("cooldown_groups_duration_check", sql`${t.durationSeconds} is null or ${t.durationSeconds} > 0`)],
);

// Libellés de Craft Tracker qui désignent un groupe, normalisés (minuscules, espaces retirés) : un par
// langue de client (« transmutation », « transmute »).
export const cooldownGroupLabels = pgTable(
  "cooldown_group_labels",
  {
    label: text("label").primaryKey(),
    groupId: bigint("group_id", { mode: "number" })
      .notNull()
      .references(() => cooldownGroups.id, { onDelete: "cascade" }),
  },
  (t) => [index("cooldown_group_labels_group_idx").on(t.groupId)],
);

// Sorts vus en recharge, chacun dans son groupe. icon : identifiant de fichier de l'icône du sort.
// spell_id est l'identifiant de la source : un sort, ou l'opposé de l'identifiant d'un objet à recharge
// (le tamis à sel, -15846, relevé par Craft Tracker 2.1.0). Il en va de même dans character_cooldowns
// et cooldown_uses.
export const cooldownSpells = pgTable(
  "cooldown_spells",
  {
    spellId: integer("spell_id").primaryKey(),
    groupId: bigint("group_id", { mode: "number" })
      .notNull()
      .references(() => cooldownGroups.id),
    icon: integer("icon"),
    firstSeenAt: ts("first_seen_at").notNull().defaultNow(),
    lastSeenAt: ts("last_seen_at").notNull().defaultNow(),
  },
  (t) => [index("cooldown_spells_group_idx").on(t.groupId)],
);

// Dernière fin de recharge connue d'un personnage pour un sort : la plus tardive de tous les fichiers
// reçus (une utilisation plus récente donne toujours une fin plus tardive). observed_at : écriture du
// fichier qui l'a donnée ; machine_id : PC qui l'a envoyé.
export const characterCooldowns = pgTable(
  "character_cooldowns",
  {
    characterId: characterId(),
    spellId: integer("spell_id")
      .notNull()
      .references(() => cooldownSpells.spellId),
    expiresAt: ts("expires_at").notNull(),
    observedAt: ts("observed_at").notNull(),
    machineId: bigint("machine_id", { mode: "number" })
      .notNull()
      .references(() => machines.id),
    updatedAt: updatedAt(),
  },
  (t) => [primaryKey({ columns: [t.characterId, t.spellId] }), index("character_cooldowns_spell_idx").on(t.spellId)],
);

// Utilisations déduites : une par fin de recharge distincte d'un groupe pour un personnage, à dix
// minutes près (deux relevés d'une même utilisation diffèrent d'une seconde ou deux). Le craft a eu
// lieu une durée de recharge avant expires_at.
export const cooldownUses = pgTable(
  "cooldown_uses",
  {
    id: id(),
    characterId: characterId(),
    spellId: integer("spell_id")
      .notNull()
      .references(() => cooldownSpells.spellId),
    expiresAt: ts("expires_at").notNull(),
    observedAt: ts("observed_at").notNull(),
    machineId: bigint("machine_id", { mode: "number" })
      .notNull()
      .references(() => machines.id),
    createdAt: createdAt(),
  },
  (t) => [
    unique("cooldown_uses_character_spell_expires_key").on(t.characterId, t.spellId, t.expiresAt),
    index("cooldown_uses_character_expires_idx").on(t.characterId, t.expiresAt),
    index("cooldown_uses_spell_idx").on(t.spellId),
  ],
);

// ---------------------------------------------------------------------------
// Sessions de farm : inventaire relevé au début et à la fin, valorisé au marché
// ---------------------------------------------------------------------------

export const farmSessions = pgTable(
  "farm_sessions",
  {
    id: id(),
    characterId: characterId(),
    label: text("label"),
    startedAt: ts("started_at").notNull(),
    endedAt: ts("ended_at"),
    // Horodatage des sacs (bagsAt d'AltBoard) au début et à la fin : la durée mesurée en jeu.
    startSourceAt: ts("start_source_at").notNull(),
    endSourceAt: ts("end_source_at"),
    startMoneyCopper: bigint("start_money_copper", { mode: "number" }),
    endMoneyCopper: bigint("end_money_copper", { mode: "number" }),
    createdAt: createdAt(),
  },
  (t) => [
    index("farm_sessions_character_started_idx").on(t.characterId, t.startedAt),
    // Une seule session ouverte par personnage, garanti par la base même sous requêtes concurrentes.
    uniqueIndex("farm_sessions_open_character_idx").on(t.characterId).where(sql`${t.endedAt} is null`),
    check("farm_sessions_end_check", sql`${t.endSourceAt} is null or ${t.endSourceAt} > ${t.startSourceAt}`),
  ],
);

export const farmSessionItems = pgTable(
  "farm_session_items",
  {
    sessionId: bigint("session_id", { mode: "number" })
      .notNull()
      .references(() => farmSessions.id, { onDelete: "cascade" }),
    phase: text("phase").notNull(),
    location: text("location").notNull(),
    itemKey: text("item_key").notNull(),
    quantity: integer("quantity").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.sessionId, t.phase, t.location, t.itemKey] }),
    check("farm_session_items_phase_check", sql`${t.phase} in ('start', 'end')`),
    check("farm_session_items_location_check", sql`${t.location} in ('bags', 'bank')`),
    check("farm_session_items_quantity_check", sql`${t.quantity} >= 0`),
  ],
);

// ---------------------------------------------------------------------------
// Recommandations : chaque calcul des opportunités est conservé, avec ses entrées
// ---------------------------------------------------------------------------

// Un calcul, fait sur l'état du marché après un import donné. Les paramètres et les entrées de
// chaque recommandation y sont gardés tels qu'utilisés : on peut la refaire et la contester.
export const opportunityRuns = pgTable(
  "opportunity_runs",
  {
    id: id(),
    marketId: marketId(),
    computedAt: ts("computed_at").notNull(),
    lastImportId: bigint("last_import_id", { mode: "number" }).references(() => marketImports.id, { onDelete: "set null" }),
    dataThrough: date("data_through", { mode: "string" }),
    engineVersion: text("engine_version").notNull(),
    parameters: jsonb("parameters").notNull(),
    opportunitiesCount: integer("opportunities_count").notNull(),
  },
  (t) => [index("opportunity_runs_market_computed_idx").on(t.marketId, t.computedAt), index("opportunity_runs_last_import_idx").on(t.lastImportId)],
);

export const opportunities = pgTable(
  "opportunities",
  {
    runId: bigint("run_id", { mode: "number" })
      .notNull()
      .references(() => opportunityRuns.id, { onDelete: "cascade" }),
    rank: integer("rank").notNull(),
    kind: text("kind").notNull(),
    itemKey: text("item_key"),
    spellId: integer("spell_id"),
    valueCopper: bigint("value_copper", { mode: "number" }),
    confidence: smallint("confidence").notNull(),
    horizon: text("horizon").notNull(),
    reasonCodes: text("reason_codes").array().notNull(),
    inputs: jsonb("inputs").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.runId, t.rank] }),
    check("opportunities_kind_check", sql`${t.kind} in ('CRAFT', 'PROCESS', 'DONT_CRAFT', 'SELL', 'KEEP', 'BUY', 'FARM')`),
    check("opportunities_confidence_check", sql`${t.confidence} between 0 and 100`),
  ],
);

// Audit du jour rédigé par l'assistant (web/src/lib/economy/daily-audit.ts), à partir des seuls faits
// du moteur : un par marché et par jour (Europe/Brussels), réécrit à la demande. run_id : le calcul
// dont viennent ses faits.
export const economyAudits = pgTable(
  "economy_audits",
  {
    id: id(),
    marketId: marketId(),
    day: date("day", { mode: "string" }).notNull(),
    runId: bigint("run_id", { mode: "number" }).references(() => opportunityRuns.id, { onDelete: "set null" }),
    dataThrough: date("data_through", { mode: "string" }),
    model: text("model").notNull(),
    text: text("text").notNull(),
    writtenAt: ts("written_at").notNull(),
  },
  (t) => [unique("economy_audits_market_day_key").on(t.marketId, t.day), index("economy_audits_run_idx").on(t.runId)],
);

// Alerte de prix posée sur un objet d'un marché (web/src/lib/economy/alerts.ts) : déclenchée quand
// le dernier prix relevé (market_item_latest, ou scan EZAuctioneer plus récent) passe sous le seuil
// (below) ou au-dessus (above). Le déclenchement se relit à chaque affichage ; notified_at retient
// seulement qu'il a été annoncé (web/src/lib/notify), pour ne l'annoncer qu'une fois par franchissement.
export const priceAlerts = pgTable(
  "price_alerts",
  {
    id: id(),
    marketId: marketId(),
    itemKey: text("item_key").notNull(),
    direction: text("direction").notNull(),
    thresholdCopper: bigint("threshold_copper", { mode: "number" }).notNull(),
    // Franchissement en cours déjà annoncé (ou tenu pour connu) ; null : l'alerte est armée.
    notifiedAt: ts("notified_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("price_alerts_market_item_direction_key").on(t.marketId, t.itemKey, t.direction),
    check("price_alerts_direction_check", sql`${t.direction} in ('below', 'above')`),
    check("price_alerts_threshold_check", sql`${t.thresholdCopper} > 0`),
  ],
);

// ---------------------------------------------------------------------------
// Objectifs par personnage
// ---------------------------------------------------------------------------

// Sorte d'un objectif (web/src/lib/goals/evaluate.ts) : « manual » se coche à la main, les autres
// seuls, à la synchronisation. params : { target, subject } selon la sorte.
const goalKind = (name: string) => text(name).notNull();
const goalKindCheck = (column: unknown) =>
  sql`${column} in ('manual', 'level', 'profession', 'reputation', 'item', 'gold', 'itemLevel', 'currency')`;

// Modèles : des listes à réappliquer, qui survivent à la réinitialisation des personnages.
export const goalTemplates = pgTable("goal_templates", {
  id: id(),
  name: text("name").notNull().unique(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const goalTemplateItems = pgTable(
  "goal_template_items",
  {
    id: id(),
    templateId: bigint("template_id", { mode: "number" })
      .notNull()
      .references(() => goalTemplates.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    label: text("label").notNull(),
    kind: goalKind("kind"),
    params: jsonb("params").notNull().default({}),
  },
  (t) => [index("goal_template_items_template_idx").on(t.templateId, t.position), check("goal_template_items_kind_check", goalKindCheck(t.kind))],
);

// achieved_at : date d'atteinte. Un objectif automatique atteint une fois le reste.
export const characterGoals = pgTable(
  "character_goals",
  {
    id: id(),
    characterId: characterId(),
    position: integer("position").notNull(),
    label: text("label").notNull(),
    kind: goalKind("kind"),
    params: jsonb("params").notNull().default({}),
    achievedAt: ts("achieved_at"),
    // Atteinte déjà annoncée (ou écartée, sans webhook) par les notifications : null tant qu'une
    // atteinte attend. Décocher un objectif manuel la remet à null.
    notifiedAt: ts("notified_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("character_goals_character_idx").on(t.characterId, t.position), check("character_goals_kind_check", goalKindCheck(t.kind))],
);

// ---------------------------------------------------------------------------
// Carnet : notes, étiquettes et listes à cocher (saisies sur le site)
// ---------------------------------------------------------------------------

// Note libre d'un personnage ; pas de ligne sans note.
export const characterNotes = pgTable(
  "character_notes",
  {
    characterId: characterId().primaryKey(),
    body: text("body").notNull(),
    updatedAt: updatedAt(),
  },
  (t) => [check("character_notes_body_check", sql`char_length(${t.body}) between 1 and 2000`)],
);

// Spécialisation choisie pour le BiS niveau 60 d'un personnage (clé de lib/wow/bis/specs.ts, « warrior/fury ») ;
// pas de ligne tant que le BiS n'a jamais été demandé.
export const characterBisSpecs = pgTable(
  "character_bis_specs",
  {
    characterId: characterId().primaryKey(),
    spec: text("spec").notNull(),
    updatedAt: updatedAt(),
  },
  (t) => [check("character_bis_specs_spec_check", sql`char_length(${t.spec}) between 3 and 60`)],
);

// Choix de l'utilisateur dans une liste BiS : l'objet et l'enchantement retenus à un emplacement, à la place
// de ceux que la liste conseille (null : celui de la liste). list : spécialisation et liste (« warlock/affliction:t1 ») ;
// slot : emplacement chez wowtbc.gg (« finger 2 »). Pas de ligne sans choix.
export const characterBisChoices = pgTable(
  "character_bis_choices",
  {
    characterId: characterId(),
    list: text("list").notNull(),
    slot: text("slot").notNull(),
    itemId: integer("item_id"),
    enchantId: integer("enchant_id"),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.characterId, t.list, t.slot] }),
    check("character_bis_choices_list_check", sql`char_length(${t.list}) between 3 and 80`),
    check("character_bis_choices_slot_check", sql`char_length(${t.slot}) between 3 and 20`),
    check("character_bis_choices_any_check", sql`${t.itemId} is not null or ${t.enchantId} is not null`),
  ],
);

// Étiquettes d'un personnage (« principal », « reroll », « banque »…), en minuscules.
export const characterTags = pgTable(
  "character_tags",
  {
    characterId: characterId(),
    tag: text("tag").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.characterId, t.tag] }),
    index("character_tags_tag_idx").on(t.tag),
    check("character_tags_tag_check", sql`char_length(${t.tag}) between 1 and 24 and ${t.tag} = lower(${t.tag})`),
  ],
);

// Tâche à refaire chaque jour ou chaque semaine, pour les personnages choisis. Survit à la
// réinitialisation des personnages ; ses liens et ses coches, non. source_key : tâche créée par une
// autre page, une seule par clé (« writ:264158 » pour une commission suivie depuis la page Commissions).
export const checklistItems = pgTable(
  "checklist_items",
  {
    id: id(),
    label: text("label").notNull(),
    period: text("period").notNull(),
    position: integer("position").notNull(),
    sourceKey: text("source_key"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check("checklist_items_period_check", sql`${t.period} in ('daily', 'weekly')`),
    check("checklist_items_label_check", sql`char_length(${t.label}) between 1 and 80`),
    uniqueIndex("checklist_items_source_key_idx").on(t.sourceKey),
  ],
);

export const checklistItemCharacters = pgTable(
  "checklist_item_characters",
  {
    itemId: bigint("item_id", { mode: "number" })
      .notNull()
      .references(() => checklistItems.id, { onDelete: "cascade" }),
    characterId: characterId(),
  },
  (t) => [primaryKey({ columns: [t.itemId, t.characterId] }), index("checklist_item_characters_character_idx").on(t.characterId)],
);

// Coche d'une tâche pour un personnage, valable pour la période qui commence ce jour-là (jour de
// Bruxelles de la dernière réinitialisation). Une coche d'une période passée ne compte plus.
export const checklistChecks = pgTable(
  "checklist_checks",
  {
    itemId: bigint("item_id", { mode: "number" }).notNull(),
    characterId: bigint("character_id", { mode: "number" }).notNull(),
    periodStart: date("period_start", { mode: "string" }).notNull(),
    checkedAt: ts("checked_at").notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.itemId, t.characterId, t.periodStart] }),
    foreignKey({ columns: [t.itemId, t.characterId], foreignColumns: [checklistItemCharacters.itemId, checklistItemCharacters.characterId] }).onDelete("cascade"),
  ],
);

// Liste d'achats : un objet du jeu par ligne, sa quantité et d'où il vient (« Commissions »).
// Ajouter un objet déjà présent augmente sa quantité et le remet à acheter. checked_at : acheté.
export const shoppingItems = pgTable(
  "shopping_items",
  {
    id: id(),
    itemId: integer("item_id").notNull(),
    quantity: integer("quantity").notNull(),
    source: text("source"),
    checkedAt: ts("checked_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("shopping_items_item_key").on(t.itemId),
    check("shopping_items_values_check", sql`${t.itemId} > 0 and ${t.quantity} between 1 and 100000 and (${t.source} is null or char_length(${t.source}) between 1 and 40)`),
  ],
);

// Plan des personnages : emplacements prévus par compte (une classe, deux métiers au plus), liés au
// personnage réel quand il existe. Sans lien, l'emplacement est « à créer ». Supprimer le personnage
// rend l'emplacement à créer ; supprimer le compte efface son plan.
export const rosterSlots = pgTable(
  "roster_slots",
  {
    id: id(),
    accountId: bigint("account_id", { mode: "number" })
      .notNull()
      .references(() => wowAccounts.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    class: text("class").notNull(),
    // Lignes de compétence (skillLine) des deux métiers prévus, null quand l'emplacement n'en prévoit pas.
    profession1: integer("profession_1"),
    profession2: integer("profession_2"),
    characterId: bigint("character_id", { mode: "number" }).references(() => characters.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("roster_slots_account_idx").on(t.accountId, t.position),
    // Un personnage remplit un emplacement au plus ; les emplacements à créer (null) ne se gênent pas.
    uniqueIndex("roster_slots_character_idx").on(t.characterId),
    check(
      "roster_slots_values_check",
      sql`char_length(${t.class}) between 1 and 20 and ${t.position} >= 0 and (${t.profession1} is null or ${t.profession1} > 0) and (${t.profession2} is null or ${t.profession2} > 0) and (${t.profession1} is null or ${t.profession2} is null or ${t.profession1} <> ${t.profession2})`,
    ),
  ],
);

// Points d'héritage d'un compte : un par métier d'artisanat monté à 150. slot_id : emplacement
// désigné pour ce palier (null : le premier du plan qui prévoit le métier) ; checked_at : palier
// coché à la main, quand la synchronisation ne le montre pas.
export const rosterHeritage = pgTable(
  "roster_heritage",
  {
    accountId: bigint("account_id", { mode: "number" })
      .notNull()
      .references(() => wowAccounts.id, { onDelete: "cascade" }),
    skillLine: integer("skill_line").notNull(),
    slotId: bigint("slot_id", { mode: "number" }).references(() => rosterSlots.id, { onDelete: "set null" }),
    checkedAt: ts("checked_at"),
    updatedAt: updatedAt(),
  },
  (t) => [primaryKey({ columns: [t.accountId, t.skillLine] }), check("roster_heritage_skill_line_check", sql`${t.skillLine} > 0`)],
);

// ---------------------------------------------------------------------------
// Surveillance des serveurs de jeu
// ---------------------------------------------------------------------------

// Un contrôle d'un service par ce serveur (voir docs/SERVER-STATUS.md). Rien n'est écrit tant
// qu'aucune adresse n'est configurée : l'absence de ligne est une absence de mesure.
export const serverStatusChecks = pgTable(
  "server_status_checks",
  {
    id: id(),
    checkedAt: ts("checked_at").notNull(),
    service: text("service").notNull(),
    status: text("status").notNull(),
    // Ce qui a été constaté, plus fin que le statut : refus, délai dépassé, DNS…
    outcome: text("outcome").notNull(),
    // Adresse la plus rapide à répondre ; absente quand aucune ne répond.
    latencyMs: integer("latency_ms"),
    targetsUp: smallint("targets_up").notNull(),
    targetsTotal: smallint("targets_total").notNull(),
    source: text("source").notNull(),
    error: text("error"),
  },
  (t) => [
    index("server_status_checks_service_checked_idx").on(t.service, t.checkedAt),
    check("server_status_checks_service_check", sql`${t.service} in ('auth', 'game')`),
    check("server_status_checks_status_check", sql`${t.status} in ('up', 'degraded', 'down', 'unknown')`),
    check("server_status_checks_targets_check", sql`${t.targetsUp} >= 0 and ${t.targetsUp} <= ${t.targetsTotal}`),
  ],
);

// ---------------------------------------------------------------------------
// Réglages du site
// ---------------------------------------------------------------------------

// Réglages de la page Paramètres. Une seule ligne (id = 1), créée à la première écriture : son
// absence vaut « tout par défaut ».
export const appSettings = pgTable(
  "app_settings",
  {
    id: smallint("id").primaryKey().default(1),
    // Adresses surveillées, « hôte:port » séparées par des virgules. Null : celles de
    // l'environnement du serveur s'appliquent ; chaîne vide : rien n'est surveillé.
    statusAuthTargets: text("status_auth_targets"),
    statusGameTargets: text("status_game_targets"),
    // Environnement affiché à côté des serveurs (« Bêta », « EU »). Null : libellé par défaut.
    statusLabel: text("status_label"),
    // Un personnage non vu en jeu depuis cette date est supprimé par la réinitialisation, puis
    // ignoré par les synchronisations tant qu'il est inconnu (voir docs/API.md).
    charactersCutoffAt: ts("characters_cutoff_at"),
    charactersResetAt: ts("characters_reset_at"),
    // Prix ignorés avant cette date (économie de la bêta). Null : la date limite des personnages.
    marketHistoryFrom: ts("market_history_from"),
    // Commission de l'hôtel des ventes en pourcentage du prix de vente. Null : 5 %.
    auctionCutPercent: doublePrecision("auction_cut_percent"),
    // Notifications sortantes (voir docs/NOTIFICATIONS.md). Adresse du webhook (n8n) : null, aucune
    // notification. Jeton envoyé dans l'en-tête Authorization, jamais réaffiché.
    notifyWebhookUrl: text("notify_webhook_url"),
    notifyWebhookToken: text("notify_webhook_token"),
    // Événements envoyés ; null : tous.
    notifyEvents: jsonb("notify_events").$type<string[]>(),
    // Un PC sans synchronisation depuis ce nombre de jours est signalé. Null : 3.
    notifySilentDays: smallint("notify_silent_days"),
    // Réinitialisation des listes à cocher, heure de Bruxelles : heure du jour (0 à 23, null : 5)
    // et jour de la semaine (1 lundi à 7 dimanche, null : 3, mercredi).
    resetHour: smallint("reset_hour"),
    resetWeekday: smallint("reset_weekday"),
    // Cooldowns de métier suivis (mis en avant, seuls notifiés), par sort ; un cooldown d'objet sous
    // l'opposé de l'objet. Null : étoffe lunaire et transmutation d'arcanite.
    watchedCooldownSpells: jsonb("watched_cooldown_spells").$type<number[]>(),
    // Personnages dont le repos plein n'est pas annoncé. Null : aucun.
    restAlertMuted: jsonb("rest_alert_muted").$type<number[]>(),
    // Rappel avant la fin d'une recharge suivie, en minutes. Null : 60.
    cooldownNoticeMinutes: smallint("cooldown_notice_minutes"),
    updatedAt: updatedAt(),
  },
  (t) => [
    check("app_settings_single_row_check", sql`${t.id} = 1`),
    check("app_settings_reset_check", sql`(${t.resetHour} is null or ${t.resetHour} between 0 and 23) and (${t.resetWeekday} is null or ${t.resetWeekday} between 1 and 7)`),
    check("app_settings_cooldown_notice_check", sql`${t.cooldownNoticeMinutes} is null or ${t.cooldownNoticeMinutes} between 5 and 1440`),
  ],
);

// Où en sont les notifications : ce qui a déjà été examiné. Une seule ligne (id = 1), créée au
// premier passage aux valeurs du moment : rien d'antérieur n'est annoncé.
export const notificationState = pgTable(
  "notification_state",
  {
    id: smallint("id").primaryKey().default(1),
    // Dernier relevé de personnage examiné (niveaux gagnés).
    lastSnapshotId: bigint("last_snapshot_id", { mode: "number" }).notNull(),
    // Dernier contrôle de serveur examiné (serveur de jeu de nouveau en ligne).
    lastCheckId: bigint("last_check_id", { mode: "number" }).notNull(),
    // PC déjà signalés muets : identifiant → dernière synchronisation (ISO) au moment du signalement.
    silentMachines: jsonb("silent_machines").$type<Record<string, string>>().notNull().default({}),
    // Lundi (AAAA-MM-JJ) de la semaine dont le rapport hebdomadaire a été traité.
    lastWeeklyReport: text("last_weekly_report"),
    // Cooldowns de métier déjà annoncés : « personnage:groupe » → fin de recharge annoncée, par type.
    // Null : pas encore relevés ; le passage suivant les prend tels quels, sans rien annoncer.
    cooldownNotices: jsonb("cooldown_notices").$type<Record<string, { ready?: string; soon?: string; idle?: string }>>(),
    // Jour (AAAA-MM-JJ, Bruxelles) du dernier résumé quotidien des cooldowns traité.
    lastCooldownDigest: text("last_cooldown_digest"),
    // Personnages au repos plein lors du dernier passage. Null : pas encore relevés ; le passage suivant
    // les prend tels quels, sans rien annoncer.
    restedCharacters: jsonb("rested_characters").$type<number[]>(),
    updatedAt: updatedAt(),
  },
  (t) => [check("notification_state_single_row_check", sql`${t.id} = 1`)],
);

// ---------------------------------------------------------------------------
// Accès au tableau de bord
// ---------------------------------------------------------------------------

export const adminUsers = pgTable("admin_users", {
  id: id(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  active: boolean("active").notNull().default(true),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  lastLoginAt: ts("last_login_at"),
  // Accueil : ordre des blocs et blocs masqués. Null : disposition d'origine.
  homeLayout: jsonb("home_layout").$type<{ order: string[]; hidden: string[] }>(),
  // Pages épinglées dans l'en-tête, dans l'ordre. Null : aucune.
  pinnedPages: jsonb("pinned_pages").$type<string[]>(),
});

// Session : seul le SHA-256 de l'identifiant de session est stocké.
export const sessions = pgTable(
  "sessions",
  {
    id: id(),
    tokenHash: text("token_hash").notNull().unique(),
    userId: bigint("user_id", { mode: "number" })
      .notNull()
      .references(() => adminUsers.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
    expiresAt: ts("expires_at").notNull(),
  },
  (t) => [index("sessions_expires_at_idx").on(t.expiresAt)],
);
