#!/usr/bin/env node
// Génère web/src/lib/writs/data.ts : les commissions d'artisan de WoW Forever (Craftsman's Writs),
// leurs lieux de remise et les caisses détournées, avec les noms français de Wowhead.
//
//   node tools/make-writs-data.mjs
//
// Sources (faits de jeu : identifiants, quantités, coordonnées) :
// - addon Craftman's Helper (github.com/emsw0rth/craftmanshelper, GPL-3.0), fichiers Data/Writs.lua,
//   Data/TurnIns.lua et Data/Crates.lua, lus à un commit fixé ; eux-mêmes tirés de Wowhead et QuestieDB ;
// - noms français, qualité et icône : bulles de Wowhead (nether.wowhead.com, dataEnv 16 = WoW Forever,
//   locale 2 = français), comme web/src/lib/wow/item-tooltips.ts.
// Aucune dépendance. Relancer après une mise à jour de l'addon : changer COMMIT, puis relire le diff.

import fs from "node:fs";
import { fileURLToPath } from "node:url";

const COMMIT = "954af932ad4f111a81acf48905e6f6a84b9b4252";
const RAW = `https://raw.githubusercontent.com/emsw0rth/craftmanshelper/${COMMIT}/CraftmansHelper/Data`;
const OUTPUT = fileURLToPath(new URL("../web/src/lib/writs/data.ts", import.meta.url));

// Zones des lieux de remise (uiMapID de l'addon) et des camps de la faction.
const ZONES = {
  1413: "Les Tarides",
  1416: "Montagnes d'Alterac",
  1417: "Hautes-terres d'Arathi",
  1418: "Terres ingrates",
  1419: "Terres foudroyées",
  1422: "Maleterres de l'Ouest",
  1423: "Maleterres de l'Est",
  1424: "Contreforts de Hautebrande",
  1425: "Les Hinterlands",
  1427: "Gorge des Vents brûlants",
  1428: "Steppes ardentes",
  1430: "Défilé de Deuillevent",
  1431: "Bois de la Pénombre",
  1433: "Les Carmines",
  1434: "Vallée de Strangleronce",
  1435: "Marais des Chagrins",
  1437: "Les Paluns",
  1440: "Orneval",
  1441: "Mille pointes",
  1442: "Les Serres-Rocheuses",
  1443: "Désolace",
  1444: "Féralas",
  1445: "Marécage d'Âprefange",
  1446: "Tanaris",
  1447: "Azshara",
  1448: "Gangrebois",
  1449: "Cratère d'Un'Goro",
  1450: "Reflet-de-Lune",
  1451: "Silithus",
  1452: "Berceau-de-l'Hiver",
  2482: "Mont Hyjal",
  2548: "Rives claires",
};
// Objets au sol : pas de bulle Wowhead pour les nommer.
const OBJECTS = { BATTERED_TRUNK: "Malle cabossée (objet au sol)", OLD_TOMBSTONE: "Vieille pierre tombale (objet au sol)" };
const PROFESSIONS = { ALCHEMY: "alchemy", BLACKSMITHING: "blacksmithing", ENGINEERING: "engineering", LEATHERWORKING: "leatherworking", TAILORING: "tailoring" };
const TIERS = { JOURNEYMAN: "journeyman", EXPERT: "expert", ARTISAN: "artisan" };
// Bourses de pièces (une par rang de commission), faux reçu de livraison.
const EXTRA_ITEMS = [284584, 284585, 284586, 262902];

// --- Lecture des tables Lua de l'addon -------------------------------------------------------------

function stripComment(line) {
  let inString = false;
  for (let i = 0; i < line.length; i++) {
    if (line[i] === '"' && line[i - 1] !== "\\") inString = !inString;
    if (!inString && line[i] === "-" && line[i + 1] === "-") return line.slice(0, i);
  }
  return line;
}

function splitTop(body) {
  const parts = [];
  let depth = 0;
  let inString = false;
  let start = 0;
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (c === '"' && body[i - 1] !== "\\") inString = !inString;
    if (inString) continue;
    if (c === "{") depth++;
    if (c === "}") depth--;
    if (c === "," && depth === 0) {
      parts.push(body.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(body.slice(start));
  return parts.map((part) => part.trim()).filter(Boolean);
}

function luaValue(raw) {
  const value = raw.trim();
  if (value.startsWith("{")) return luaTable(value.slice(1, value.lastIndexOf("}")));
  if (value.startsWith('"')) return JSON.parse(value);
  if (value === "true" || value === "false") return value === "true";
  if (value === "nil") return null;
  if (/^-?\d+(\.\d+)?$/.test(value)) return Number(value);
  return value;
}

function luaTable(body) {
  const parts = splitTop(body);
  if (!parts.every((part) => /^[A-Za-z_]\w*\s*=/.test(part))) return parts.map(luaValue);
  return Object.fromEntries(
    parts.map((part) => {
      const match = part.match(/^([A-Za-z_]\w*)\s*=\s*([\s\S]*)$/);
      return [match[1], luaValue(match[2])];
    }),
  );
}

async function luaEntries(file) {
  const response = await fetch(`${RAW}/${file}`);
  if (!response.ok) throw new Error(`${file} : HTTP ${response.status}`);
  const text = (await response.text()).split(/\r?\n/).map(stripComment).join("\n");
  const entries = {};
  for (const match of text.matchAll(/^\s*(?:\[(-?\d+)\]|([A-Z_][A-Z0-9_]*))\s*=\s*\{(.*)\},?\s*$/gm)) {
    entries[match[1] ?? match[2]] = luaTable(match[3]);
  }
  return entries;
}

// --- Noms français ---------------------------------------------------------------------------------

async function tooltip(kind, id) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    const response = await fetch(`https://nether.wowhead.com/tooltip/${kind}/${id}?dataEnv=16&locale=2`);
    if (response.ok) return response.json();
    await new Promise((resolve) => setTimeout(resolve, 1000 * attempt));
  }
  throw new Error(`Wowhead ${kind} ${id} : pas de réponse`);
}

async function inPool(ids, worker, size = 4) {
  const results = new Map();
  const queue = [...ids];
  await Promise.all(
    Array.from({ length: size }, async () => {
      while (queue.length > 0) {
        const id = queue.shift();
        results.set(id, await worker(id));
        await new Promise((resolve) => setTimeout(resolve, 120));
      }
    }),
  );
  return results;
}

// --- Écriture --------------------------------------------------------------------------------------

const str = (value) => JSON.stringify(value);

const [writs, turnIns, crates] = await Promise.all([luaEntries("Writs.lua"), luaEntries("TurnIns.lua"), luaEntries("Crates.lua")]);

const itemIds = new Set(EXTRA_ITEMS);
for (const [id, writ] of Object.entries(writs)) itemIds.add(Number(id)).add(writ.item);
for (const [id, crate] of Object.entries(crates)) {
  itemIds.add(Number(id));
  for (const [itemId] of crate.bundles) itemIds.add(itemId);
}
const npcIds = Object.keys(turnIns).filter((key) => /^\d+$/.test(key)).map(Number);
const [items, npcs] = [await inPool([...itemIds], (id) => tooltip("item", id)), await inPool(npcIds, (id) => tooltip("npc", id))];

const lines = [];
lines.push(
  "// Fichier généré par tools/make-writs-data.mjs : ne pas modifier à la main, relancer le script.",
  "// Commissions d'artisan de WoW Forever (Craftsman's Writs), lieux de remise et caisses détournées.",
  `// Faits de jeu tirés de l'addon Craftman's Helper (github.com/emsw0rth/craftmanshelper, GPL-3.0,`,
  `// commit ${COMMIT.slice(0, 12)}), lui-même nourri par Wowhead et QuestieDB ; noms français de Wowhead.`,
  "",
  'import type { CrateData, TurnInData, WritData } from "./types";',
  "",
  "export const WRITS: readonly WritData[] = [",
);
for (const [id, writ] of Object.entries(writs).sort(([a], [b]) => Number(a) - Number(b))) {
  const professions = writ.profs.map((key) => PROFESSIONS[key] ?? (() => { throw new Error(`métier ${key}`); })());
  const turnIn = writ.turnIn === null || writ.turnIn === undefined ? null : String(writ.turnIn);
  if (turnIn !== null && !turnIns[turnIn]) throw new Error(`lieu ${turnIn} absent de TurnIns.lua`);
  lines.push(
    `  { id: ${id}, quest: ${writ.quest}, tier: ${str(TIERS[writ.tier])}, professions: ${str(professions)}, item: ${writ.item}, count: ${writ.count}, turnIn: ${str(turnIn)} },`,
  );
}
lines.push("];", "", "/** Lieux de remise : PNJ (clé = identifiant) ou objet au sol ; zone = uiMapID, coordonnées 0 à 100. */");
lines.push("export const TURN_INS: Readonly<Record<string, TurnInData>> = {");
const usedTurnIns = new Set(Object.values(writs).flatMap((writ) => (writ.turnIn === null || writ.turnIn === undefined ? [] : [String(writ.turnIn)])));
for (const [key, place] of Object.entries(turnIns).sort(([a], [b]) => a.localeCompare(b))) {
  if (!usedTurnIns.has(key)) continue;
  if (!ZONES[place.map]) throw new Error(`zone ${place.map} sans nom`);
  const name = place.object ? OBJECTS[key] : npcs.get(Number(key))?.name;
  if (!name) throw new Error(`lieu ${key} sans nom`);
  const object = place.object ? ", object: true" : "";
  lines.push(`  ${str(key)}: { name: ${str(name)}, zone: ${place.map}, x: ${place.x}, y: ${place.y}${object} },`);
}
lines.push("};", "", "/** Caisses détournées : level 1 apprenti à 4 artisan ; crafted = matériaux fabriqués (tissus, lingots, pièces). */");
lines.push("export const CRATES: readonly CrateData[] = [");
for (const [id, crate] of Object.entries(crates).sort(([a], [b]) => Number(a) - Number(b))) {
  const crafted = /Fabrics|Ingots|Parts/.test(crate.name);
  lines.push(`  { id: ${id}, level: ${crate.level}, crafted: ${crafted}, bundles: ${str(crate.bundles.map(([itemId, count]) => [itemId, count]))} },`);
}
lines.push("];", "", "export const ZONE_NAMES: Readonly<Record<number, string>> = {");
for (const [id, name] of Object.entries(ZONES)) lines.push(`  ${id}: ${str(name)},`);
lines.push("};", "", "/** Nom français, qualité et icône des objets cités : commissions, objets demandés, caisses, matériaux. */");
lines.push("export const ITEM_NAMES: Readonly<Record<number, readonly [name: string, quality: number | null, icon: string | null]>> = {");
for (const id of [...itemIds].sort((a, b) => a - b)) {
  const item = items.get(id);
  lines.push(`  ${id}: [${str(item.name)}, ${item.quality ?? null}, ${str(item.icon ?? null)}],`);
}
lines.push("};", "");

fs.writeFileSync(OUTPUT, lines.join("\n"));
console.log(`${OUTPUT} : ${Object.keys(writs).length} commissions, ${usedTurnIns.size} lieux, ${Object.keys(crates).length} caisses, ${itemIds.size} objets.`);
