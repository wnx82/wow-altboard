#!/usr/bin/env node
// Génère deux fichiers de web/src/lib/wow/bis :
// - sources-data.ts : pour chaque boss que citent les listes BiS et pré-BiS de wowtbc.gg, son nom français
//   et l'adresse de son portrait ;
// - enchants-data.ts : tous les enchantements permanents, leur nom français, leurs emplacements, leur
//   effet, leurs composants (identifiants et quantités) et leur source.
//
//   node tools/make-bis-sources.mjs
//
// Sources :
// - listes de wowtbc.gg (WoW Forever), une par spécialisation : les noms à chercher ;
// - guides de donjon et de raid de Wowhead pour WoW Forever : PNJ, modèle, captures des boss ;
// - noms français : bulles de Wowhead (nether.wowhead.com, dataEnv 16 = WoW Forever, locale 2) ;
// - identifiants des composants que Wowhead ne lie pas (métiers, quêtes des librams) : nom anglais cherché dans
//   la table ItemSparse du jeu, publiée par wago.tools ;
// - rendus de créature du CDN de Blizzard (render.worldofwarcraft.com), dont l'existence est vérifiée.
// Aucune image n'est copiée : le fichier ne garde que des identifiants, et le site affiche les images
// par l'optimiseur de Next.js. Aucune dépendance. À relancer quand un raid s'ajoute, puis relire le diff.
// Wowhead refuse les lectures trop rapprochées (403) : chaque réponse est gardée un jour dans le dossier
// temporaire, et relancer l'outil plus tard reprend où il s'est arrêté.

import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const OUTPUT = fileURLToPath(new URL("../web/src/lib/wow/bis/sources-data.ts", import.meta.url));
const ENCHANTS_OUTPUT = fileURLToPath(new URL("../web/src/lib/wow/bis/enchants-data.ts", import.meta.url));
const SPECS = fileURLToPath(new URL("../web/src/lib/wow/bis/specs.ts", import.meta.url));
const HEADERS = { "user-agent": "wow-altboard" };
// Deux recherches à la fois, avec une pause avant chaque lecture.
const WORKERS = 2;
const PAUSE_MS = 400;
const CACHE = path.join(os.tmpdir(), "altboard-bis-sources");
const CACHE_MS = 24 * 60 * 60 * 1000;
fs.mkdirSync(CACHE, { recursive: true });
const LISTS = ["pre-raid", "pre-raid-realistic", "t1"];
// Provenances sans boss : métiers, quêtes, réputations, marchands, butin du monde.
const NOT_A_PLACE = /^(quest|crafted|reputation|honor vendor|comprehend scroll|\d+ tarnished)/i;
const NOT_A_BOSS = /^(trash|world drop|gordok tribute|sack of spoils|arena treasure chest|sothon and jarien's heirlooms|pix xizzix)/i;
// Combats à plusieurs, nommés par Wowhead sous un seul des PNJ : celui dont on montre le portrait.
const ALIASES = {
  "Bolt / Vitrix": "Bolt",
  "Cinder / Vitrix": "Cinder",
  "Snowtalon / Vitrix": "Snowtalon",
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Garde le résultat d'une lecture sous une clé, un jour. */
async function cached(key, read) {
  const file = path.join(CACHE, `${createHash("sha1").update(key).digest("hex")}.json`);
  if (fs.existsSync(file) && Date.now() - fs.statSync(file).mtimeMs < CACHE_MS) return JSON.parse(fs.readFileSync(file, "utf8"));
  await sleep(PAUSE_MS);
  const value = await read();
  fs.writeFileSync(file, JSON.stringify(value));
  return value;
}

/** Texte ou JSON d'une adresse ; null si elle n'existe pas et que optional le permet. Une redirection n'est suivie que sur demande. */
async function get(url, { json = false, optional = false, follow = false } = {}) {
  const text = await cached(url, async () => {
    // Une redirection mène au guide d'une autre version du jeu.
    const response = await fetch(url, { headers: HEADERS, redirect: follow ? "follow" : "manual", signal: AbortSignal.timeout(30_000) });
    if (response.ok) return response.text();
    if (response.status === 403) throw new Error(`Lecture refusée (403), à reprendre plus tard : ${url}`);
    return null;
  });
  if (text === null && !optional) throw new Error(`Adresse absente : ${url}`);
  return json && text !== null ? JSON.parse(text) : text;
}

/** Lance la tâche sur chaque élément, WORKERS à la fois, et rend les résultats dans l'ordre. */
async function pool(items, task) {
  const results = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: WORKERS }, async () => {
      while (next < items.length) {
        const index = next++;
        results[index] = await task(items[index]);
      }
    }),
  );
  return results;
}

/** Texte balisé d'un guide : l'argument le plus long de WH.markup.printHtml. */
function guideMarkup(html) {
  let best = "";
  for (const match of html.matchAll(/WH\.markup\.printHtml\("/g)) {
    const start = match.index + match[0].length;
    let end = start;
    while (end < html.length && html[end] !== '"') end += html[end] === "\\" ? 2 : 1;
    try {
      const text = JSON.parse(`"${html.slice(start, end).replace(/(?<!\\)\\'/g, "'")}"`);
      if (text.length > best.length) best = text;
    } catch {
      // Autre appel, illisible : ignoré.
    }
  }
  return best;
}

/** Entrées WH.Gatherer.addData d'un type (1 : PNJ). */
function gatherer(html, type) {
  const entries = [];
  for (const match of html.matchAll(new RegExp(`WH\\.Gatherer\\.addData\\(${type},\\s*\\d+,\\s*(\\{[\\s\\S]*?\\})\\);`, "g"))) {
    try {
      entries.push(...Object.entries(JSON.parse(match[1])));
    } catch {
      // Bloc illisible : ignoré.
    }
  }
  return entries;
}

const normalize = (name) => name.toLowerCase().replace(/[’`]/g, "'").replace(/\s+/g, " ").trim();

// ---------------------------------------------------------------------------
// 1. Noms cités par les listes
// ---------------------------------------------------------------------------

const slugs = [...fs.readFileSync(SPECS, "utf8").matchAll(/wowtbc: "([a-z-]+)"/g)].map((match) => match[1]);
if (slugs.length === 0) throw new Error("Aucune spécialisation lue dans specs.ts.");
const bosses = new Map();
const enchants = new Map();
const pages = await pool(slugs, (slug) => get(`https://wowtbc.gg/page-data/warcraftforever/bis-list/${slug}/page-data.json`, { json: true }));
for (const { result } of pages) {
  const { bisList, gearData } = result.pageContext;
  const byId = new Map(gearData.map((item) => [item.id, item]));
  for (const key of LISTS) {
    const list = bisList[key];
    if (!list) continue;
    for (const options of [...Object.values(list.gear), list.offHandOptions ?? []]) {
      for (const { id } of options) {
        const { source, source_type: place } = byId.get(id) ?? {};
        if (!source || !place || NOT_A_PLACE.test(place) || NOT_A_BOSS.test(source)) continue;
        bosses.set(source, place);
      }
    }
    for (const enchant of Object.values(list.enchants ?? {})) enchants.set(enchant.id, enchant.name);
  }
}
console.log(`${slugs.length} listes, ${bosses.size} boss, ${enchants.size} enchantements.`);

// ---------------------------------------------------------------------------
// 2. PNJ et captures des guides de Wowhead
// ---------------------------------------------------------------------------

const guideIndex = await get("https://www.wowhead.com/forever/guides");
const guides = new Set(["raids/hyjal-summit-overview", "raids/barrow-deeps-overview", "raids/onyxias-lair-overview"]);
for (const match of guideIndex.replace(/\\/g, "").matchAll(/\/forever\/guide\/((?:raids\/)?[a-z0-9-]*(?:dungeon-overview-location-rewards|raids\/[a-z-]+-overview))/g)) guides.add(match[1]);

const npcs = new Map();
const shots = new Map();
// Extension d'une capture selon son imageType, comme dans le script de Wowhead.
const EXTENSIONS = { 2: "jpg", 3: "png", 18: "webp" };
const guidePages = await pool([...guides], (guide) => get(`https://www.wowhead.com/forever/guide/${guide}`, { optional: true }));
for (const [index, guide] of [...guides].entries()) {
  const html = guidePages[index];
  if (html === null) {
    console.warn(`Guide absent : ${guide}`);
    continue;
  }
  for (const [id, entry] of gatherer(html, 1)) if (entry.name_enus) npcs.set(normalize(entry.name_enus), { id: Number(id), display: entry.model || null });
  const files = new Map([...html.matchAll(/"(\d+)":\{"id":\d+,"imageType":(\d+),"width":(\d+),"height":(\d+)/g)].map((match) => [match[1], { type: Number(match[2]), strip: match[3] / match[4] > 2.5 }]));
  for (const match of guideMarkup(html).matchAll(/\[screenshot id=(\d+)[^\]]*?alt="([^"]+)"/g)) {
    const name = normalize(match[2].replace(/\s+(?:in\s+)?wow:?\s+forever$/i, ""));
    if (!shots.has(name)) shots.set(name, { id: match[1], type: null, strip: false, ...files.get(match[1]) });
  }
}
console.log(`${guides.size} guides, ${npcs.size} PNJ, ${shots.size} captures.`);

const exists = (url) =>
  cached(`HEAD ${url}`, async () => {
    const response = await fetch(url, { method: "HEAD", headers: HEADERS, signal: AbortSignal.timeout(30_000) });
    return response.ok && /^image\//.test(response.headers.get("content-type") ?? "");
  });

/** Fichier d'une capture (« 1312461.png ») ; l'extension dépend de l'image envoyée. */
async function shotFile(shot) {
  for (const extension of new Set([EXTENSIONS[shot.type] ?? "jpg", "jpg", "png", "webp"])) {
    if (await exists(`https://wow.zamimg.com/uploads/screenshots/small/${shot.id}.${extension}`)) return `${shot.id}.${extension}`;
  }
  return null;
}

const hasRender = (display) => exists(`https://render.worldofwarcraft.com/eu/npcs/zoom/creature-display-${display}.jpg`);
/** Miniature de modèle de Wowhead (dossier de WoW Forever), pour ceux que le CDN de Blizzard n'a pas. */
const hasThumb = (display) => exists(`https://wow.zamimg.com/modelviewer/classicplus/webthumbs/npc/${display % 256}/${display}.webp`);

/** PNJ absent des guides : la recherche de Wowhead donne son numéro, sa fiche Classic son modèle. */
async function searchNpc(name) {
  const found = await get(`https://www.wowhead.com/forever/search/suggestions-template?q=${encodeURIComponent(name)}`, { json: true, optional: true });
  const match = found?.results?.find((result) => result.type === 1 && normalize(result.name) === normalize(name));
  if (!match) return null;
  // La fiche répond par une redirection vers son adresse complète ; un PNJ propre à WoW Forever n'en a pas.
  const html = await get(`https://www.wowhead.com/classic/npc=${match.id}`, { optional: true, follow: true });
  const display = /displayId\s*=\s*(\d+)/.exec(html ?? "")?.[1];
  return { id: match.id, display: display ? Number(display) : null };
}

const frenchName = async (type, id) => {
  const tooltip = await get(`https://nether.wowhead.com/tooltip/${type}/${id}?dataEnv=16&locale=2`, { json: true, optional: true });
  const name = typeof tooltip?.name === "string" ? tooltip.name.trim() : "";
  // « [Kathris the Haunted] » : nom pas encore traduit.
  return name === "" || /^\[.*\]$/.test(name) ? null : name;
};

const sorted = [...bosses.keys()].sort();
const found = await pool(sorted, async (name) => {
  const target = ALIASES[name] ?? name;
  const npc = npcs.get(normalize(target)) ?? (await searchNpc(target));
  const shot = shots.get(normalize(target));
  const entry = {};
  // Le nom d'un groupe (« Council of Thorns ») n'a pas de PNJ ; celui d'un alias ne nomme pas le groupe.
  if (npc && target === name) {
    const french = await frenchName("npc", npc.id);
    if (french && french !== name) entry.fr = french;
  }
  const file = shot ? await shotFile(shot) : null;
  if (npc?.display && (await hasRender(npc.display))) entry.display = npc.display;
  else if (file) {
    entry.shot = file;
    // Bande de quatre vues du même modèle : le milieu de l'image est vide.
    if (shot.strip) entry.strip = true;
  }
  else if (npc?.display && (await hasThumb(npc.display))) entry.thumb = npc.display;
  else console.warn(`Sans portrait : ${name} (${bosses.get(name)})${npc ? ` · PNJ ${npc.id}, modèle ${npc.display}` : ""}`);
  return entry;
});
const sources = Object.fromEntries(sorted.map((name, index) => [name, found[index]]).filter(([, entry]) => Object.keys(entry).length > 0));

// ---------------------------------------------------------------------------
// 3. Enchantements du jeu
// ---------------------------------------------------------------------------

// Caractéristiques de wowtbc.gg sous les clés de lib/wow/bis/enchants.ts ; les autres (dépeçage) sont ignorées.
const STATS = {
  strength: "str",
  agility: "agi",
  stamina: "sta",
  intellect: "int",
  spirit: "spi",
  bonus_armor: "armor",
  defense: "defense",
  dodge: "dodge",
  crit: "crit",
  attack_power: "ap",
  spell_power: "spellPower",
  spell_damage: "spellDamage",
  spell_healing: "healing",
  fire_damage: "fireDamage",
  frost_damage: "frostDamage",
  shadow_damage: "shadowDamage",
  arcane_damage: "arcaneDamage",
  nature_damage: "natureDamage",
  holy_damage: "holyDamage",
  fire_resistance: "fireRes",
  frost_resistance: "frostRes",
  shadow_resistance: "shadowRes",
  arcane_resistance: "arcaneRes",
  nature_resistance: "natureRes",
  holy_resistance: null,
  mp5: "mp5",
  health: "health",
  mana: "mana",
  weapon_damage: "weaponDamage",
  skinning: null,
};
// Livres de quête (Hache-Tripes, mont Rochenoire) : leur objet a un nom français, la quête non.
const LIBRAMS = {
  "Libram of Focus": 18333,
  "Libram of Protection": 18334,
  "Libram of Rapidity": 18332,
  "Libram of Constitution": 11733,
  "Libram of Rumination": 11732,
  "Libram of Tenacity": 11734,
  "Libram of Resilience": 11736,
  "Libram of Voracity": 11737,
};

// Quêtes qui échangent ces livres contre un arcanum : leurs exigences sont le prix de l'enchantement.
const LIBRAM_QUESTS = {
  "Libram of Focus": 7484,
  "Libram of Protection": 7485,
  "Libram of Rapidity": 7483,
  "Libram of Constitution": 4481,
  "Libram of Rumination": 4463,
  "Libram of Tenacity": 4482,
  "Libram of Resilience": 4483,
  "Libram of Voracity": 4484,
};
const COPPER_PER_GOLD = 10_000;

/** Lignes d'un CSV ; un champ entre guillemets peut contenir virgules et retours à la ligne. */
function* csvRows(text) {
  let row = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char !== '"') field += char;
      else if (text[i + 1] === '"') field += text[++i];
      else quoted = false;
    } else if (char === '"') quoted = true;
    else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n") {
      row.push(field.replace(/\r$/, ""));
      yield row;
      row = [];
      field = "";
    } else field += char;
  }
  if (field !== "" || row.length > 0) yield [...row, field];
}

/** Objets du jeu sous leur nom anglais, WoW Forever d'abord, Classic Era pour ceux que sa table ne nomme pas. */
async function itemIds() {
  const ids = new Map();
  for (const product of ["wowf", "wow_classic_era"]) {
    const { version } = await get(`https://wago.tools/api/builds/${product}/latest`, { json: true });
    const rows = csvRows(await get(`https://wago.tools/db2/ItemSparse/csv?build=${version}&locale=enUS`));
    const header = rows.next().value;
    const [idColumn, nameColumn] = [header.indexOf("ID"), header.indexOf("Display_lang")];
    if (idColumn === -1 || nameColumn === -1) throw new Error(`Table ItemSparse illisible (${version}).`);
    const found = new Map();
    for (const row of rows) if (row[nameColumn]) found.set(row[nameColumn], [...(found.get(row[nameColumn]) ?? []), Number(row[idColumn])]);
    for (const [name, list] of found) if (!ids.has(name)) ids.set(name, list);
  }
  return ids;
}

const plainText = (html) =>
  html
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();

/** Caractéristiques chiffrées d'un enchantement ; un chiffre que contredisent les deux textes est corrigé ou signalé. */
function enchantStats(entry, french) {
  const stats = {};
  for (const [name, value] of Object.values(entry.stats ?? {}).flatMap((group) => Object.entries(group ?? {}))) {
    // La hâte est donnée en score ; le texte la dit en %.
    if (name === "haste") stats.haste = Number(/(\d+)%/.exec(entry.text)[1]);
    else if (STATS[name] === undefined) console.warn(`Caractéristique inconnue : ${name} (${entry.name})`);
    else if (STATS[name] !== null) stats[STATS[name]] = value;
  }
  // Autant de soins que de dégâts : de la puissance des sorts, comme le jeu l'écrit ailleurs.
  if (stats.healing !== undefined && stats.healing === stats.spellDamage) {
    stats.spellPower = stats.healing;
    delete stats.healing;
    delete stats.spellDamage;
  }
  let match;
  if (Object.keys(stats).length === 0) {
    if ((match = /^Defense \+(\d+)$/.exec(entry.text))) stats.defense = Number(match[1]);
    else if ((match = /^Blocking \+(\d+)%$/.exec(entry.text))) stats.blockChance = Number(match[1]);
    else if ((match = /^\+(\d+)% Crit\./.exec(entry.text))) stats.crit = Number(match[1]);
  }
  const numbers = (french ?? "").match(/\d+/g)?.map(Number) ?? [];
  for (const [key, value] of Object.entries(stats)) {
    if (numbers.length === 0 || numbers.includes(value)) continue;
    // Un seul chiffre dans chaque texte, le même : c'est lui qui est juste.
    const single = /^\D*(\d+)\D*$/.exec(entry.text)?.[1];
    if (Object.keys(stats).length === 1 && numbers.length === 1 && Number(single) === numbers[0]) stats[key] = numbers[0];
    else console.warn(`Chiffre à vérifier : ${entry.name} (${entry.id}) · ${key} ${value} · ${entry.text} · ${french}`);
  }
  return stats;
}

const catalog = [...pages[0].result.pageContext.enchantsData].sort((a, b) => a.id - b.id);
for (const id of enchants.keys()) if (!catalog.some((entry) => entry.id === id)) console.warn(`Enchantement cité mais absent du catalogue : ${enchants.get(id)} (${id})`);
const librams = Object.fromEntries(
  await pool(Object.entries(LIBRAMS), async ([name, id]) => {
    const [english, french] = [await get(`https://nether.wowhead.com/tooltip/item/${id}?dataEnv=16&locale=0`, { json: true }), await frenchName("item", id)];
    if (english.name !== name) throw new Error(`L'objet ${id} n'est pas « ${name} » mais « ${english.name} ».`);
    return [name, french ?? name];
  }),
);
const idsByName = await itemIds();
const itemId = (name) => {
  const ids = idsByName.get(name) ?? [];
  if (ids.length > 1) console.warn(`Plusieurs objets nommés « ${name} » : ${ids.join(", ")} (le premier est pris).`);
  return ids[0] ?? null;
};
/** Noms français des composants, sous leur identifiant. */
const reagentNames = new Map();
/** Composants d'un texte « nom, quantité » en anglais ; un nom inconnu arrête tout : un prix faux serait pire qu'absent. */
async function materialsOf(list, what) {
  const materials = [];
  for (const { name, count } of list) {
    const id = itemId(name);
    if (id === null) throw new Error(`Composant inconnu : ${name} (${what}).`);
    if (!reagentNames.has(id)) reagentNames.set(id, (await frenchName("item", id)) ?? name);
    materials.push([id, count]);
  }
  return materials;
}
/** Exigences des quêtes de librams : objets et or. */
const quests = Object.fromEntries(
  await pool(Object.entries(LIBRAM_QUESTS), async ([name, id]) => {
    const quest = await get(`https://nether.wowhead.com/tooltip/quest/${id}?dataEnv=16&locale=0`, { json: true });
    if (quest.name !== name) throw new Error(`La quête ${id} n'est pas « ${name} » mais « ${quest.name} ».`);
    const lines = (quest.tooltip.split("Requirements:")[1] ?? "").split("<br />").map((line) => plainText(line).replace(/^- /, "")).filter((line) => line !== "");
    const money = lines.find((line) => line.startsWith("Money:"));
    const gold = money === undefined ? 0 : Number(/^Money:\s*(\d+)$/.exec(money)?.[1]);
    if (Number.isNaN(gold)) throw new Error(`Or de la quête ${id} illisible : ${money}.`);
    const list = lines.filter((line) => !line.startsWith("Money:")).map((line) => ({ name: line.replace(/ x \d+$/, ""), count: Number(/ x (\d+)$/.exec(line)?.[1] ?? 1) }));
    return [name, { materials: await materialsOf(list, name), copper: gold * COPPER_PER_GOLD }];
  }),
);
let untranslated = 0;
const enchantRows = await pool(catalog, async (entry) => {
  const tooltip = (await get(`https://nether.wowhead.com/tooltip/spell/${entry.id}?dataEnv=16&locale=2`, { json: true, optional: true })) ?? {};
  const html = tooltip.tooltip ?? "";
  const french = typeof tooltip.name === "string" && !/^\[.*\]$/.test(tooltip.name.trim()) ? tooltip.name.trim() : "";
  if (french === "" || french === entry.name) untranslated++;
  const description = plainText([...html.matchAll(/<div class="q">([\s\S]*?)<\/div>/g)].at(-1)?.[1] ?? "");
  // « <a href="…/item=14344/…">Grand éclat brillant</a>&nbsp;(4) » : les liens donnent les identifiants.
  const linked = [...(/Composants:<br \/><div class="indent q1">([\s\S]*?)<\/div>/.exec(html)?.[1] ?? "").matchAll(/item=(\d+)[^>]*>([^<]*)<\/a>(?:&nbsp;\((\d+)\))?/g)].map((match) => [Number(match[1]), Number(match[3] ?? 1), plainText(match[2])]);
  const counts = (list) => list.toSorted((a, b) => a - b).join();
  if (linked.length > 0 && entry.reagents && counts(linked.map(([, count]) => count)) !== counts(entry.reagents.map(({ count }) => count))) console.warn(`Composants à vérifier : ${entry.name} (${entry.id})`);
  for (const [id, , name] of linked) reagentNames.set(id, name);
  const materials = linked.length > 0 ? linked.map(([id, count]) => [id, count]) : (quests[entry.source]?.materials ?? (await materialsOf(entry.reagents ?? [], entry.name)));
  const stats = enchantStats(entry, description);
  const row = { effect: entry.effect, name: french || entry.name, slots: entry.slots };
  if (entry.weaponTypes) row.weapons = entry.weaponTypes;
  if (Object.keys(stats).length > 0) row.stats = stats;
  // Les caractéristiques se traduisent dans le site ; la phrase du jeu ne sert qu'aux autres effets.
  else if (description !== "") row.text = description;
  else console.warn(`Sans effet lisible : ${entry.name} (${entry.id})`);
  // Objet de métier (renfort, lunette, pointe) : il peut servir de composant à un autre.
  if (linked.length === 0 && entry.reagents?.length > 0 && itemId(entry.name) !== null) row.item = itemId(entry.name);
  if (materials.length > 0) row.materials = materials;
  if (quests[entry.source]?.copper) row.copper = quests[entry.source].copper;
  row.source = librams[entry.source] ?? entry.source;
  row.place = entry.source_type;
  return [entry.id, row];
});

const lines = [
  "// Fichier généré par tools/make-bis-sources.mjs : ne pas modifier à la main.",
  "",
  "/**",
  " * Boss des listes BiS, sous leur nom anglais : nom français (absent s'il est identique ou inconnu),",
  " * puis portrait : modèle rendu par le CDN de Blizzard (display), capture (shot) ou miniature de modèle (thumb) de Wowhead.",
  " * strip : la capture est une bande de plusieurs vues du modèle.",
  " */",
  "export type BossSource = { fr?: string; display?: number; shot?: string; strip?: true; thumb?: number };",
  "",
  `export const BOSSES: Readonly<Record<string, BossSource>> = {`,
  ...Object.entries(sources).map(([name, entry]) => `  ${JSON.stringify(name)}: { ${Object.entries(entry).map(([key, value]) => `${key}: ${JSON.stringify(value)}`).join(", ")} },`),
  "};",
  "",
];
const object = (entry) => `{ ${Object.entries(entry).map(([key, value]) => `${key}: ${value !== null && typeof value === "object" && !Array.isArray(value) ? object(value) : JSON.stringify(value)}`).join(", ")} }`;
const enchantLines = [
  "// Fichier généré par tools/make-bis-sources.mjs : ne pas modifier à la main.",
  "",
  'import type { EnchantData } from "./enchants";',
  "",
  "/** Enchantements permanents de WoW Forever, sous l'identifiant de leur sort. */",
  "export const ENCHANTS: Readonly<Record<string, EnchantData>> = {",
  ...enchantRows.map(([id, row]) => `  ${id}: ${object(row)},`),
  "};",
  "",
  "/** Nom français des composants, pour ceux que le site ne connaît pas encore. */",
  "export const REAGENT_NAMES: Readonly<Record<string, string>> = {",
  ...[...reagentNames].sort(([a], [b]) => a - b).map(([id, name]) => `  ${id}: ${JSON.stringify(name)},`),
  "};",
  "",
];
fs.writeFileSync(ENCHANTS_OUTPUT, enchantLines.join("\n"));
fs.writeFileSync(OUTPUT, lines.join("\n"));
const portraits = Object.values(sources).filter((entry) => entry.display || entry.shot || entry.thumb).length;
console.log(`${OUTPUT} : ${portraits}/${bosses.size} portraits.`);
console.log(`${ENCHANTS_OUTPUT} : ${enchantRows.length} enchantements, dont ${untranslated} sans nom français.`);
