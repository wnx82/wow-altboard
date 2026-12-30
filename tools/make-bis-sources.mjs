#!/usr/bin/env node
// Génère web/src/lib/wow/bis/sources-data.ts : pour chaque boss et chaque enchantement que citent les
// listes BiS et pré-BiS de wowtbc.gg, son nom français et, pour un boss, l'adresse de son portrait.
//
//   node tools/make-bis-sources.mjs
//
// Sources :
// - listes de wowtbc.gg (WoW Forever), une par spécialisation : les noms à chercher ;
// - guides de donjon et de raid de Wowhead pour WoW Forever : PNJ, modèle, captures des boss ;
// - noms français : bulles de Wowhead (nether.wowhead.com, dataEnv 16 = WoW Forever, locale 2) ;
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

const spells = [...enchants].sort(([a], [b]) => a - b);
const translated = await pool(spells, async ([id, name]) => {
  const french = await frenchName("spell", id);
  if (!french || french === name) console.warn(`Sans nom français : ${name} (${id})`);
  return french && french !== name ? french : null;
});
const names = Object.fromEntries(spells.map(([id], index) => [id, translated[index]]).filter(([, french]) => french !== null));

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
  "/** Noms français des enchantements, sous l'identifiant de leur sort. */",
  "export const ENCHANT_NAMES: Readonly<Record<string, string>> = {",
  ...Object.entries(names).map(([id, name]) => `  ${id}: ${JSON.stringify(name)},`),
  "};",
  "",
];
fs.writeFileSync(OUTPUT, lines.join("\n"));
const portraits = Object.values(sources).filter((entry) => entry.display || entry.shot || entry.thumb).length;
console.log(`${OUTPUT} : ${portraits}/${bosses.size} portraits, ${Object.keys(names).length}/${enchants.size} noms d'enchantement.`);
