import { ICON_HOST, itemIconUrl, professionIconUrl } from "../icons";
import type { ListItem } from "./lists";
import { BOSSES } from "./sources-data";

// D'où vient un objet des listes de wowtbc.gg : boss et instance, métier, quête, réputation, marchand
// ou butin du monde, en français quand le nom officiel est connu (tables Map, AreaTable, Faction et
// CurrencyTypes du client frFR 1.60.1, publiées par wago.tools). Fonctions pures.

/** Lieu d'un objet ; key regroupe les objets du même donjon ou raid, null hors d'une instance. */
export type Place = { key: string; label: string; english: string; kind: "raid" | "instance" | "zone" };

export type SourceKind = "boss" | "trash" | "craft" | "quest" | "reputation" | "vendor" | "world" | "other";

export type ItemSource = {
  kind: SourceKind;
  /** Boss, métier, quête, faction ou marchand. */
  title: string;
  /** Nom anglais du boss, quand title est en français. */
  english: string | null;
  /** Lieu, niveau de réputation, prix… */
  detail: string | null;
  place: Place | null;
  /** Faction qui seule y a accès. */
  side: "Alliance" | "Horde" | null;
  image: SourceImage;
};

/**
 * Photo d'un boss ou icône du jeu. crop : cadrage de la photo (data-crop de globals.css), un modèle en
 * pied au milieu d'une image carrée (« model »), une capture en largeur (« shot ») ou une bande de
 * plusieurs vues du modèle (« strip ») ; null pour une icône.
 */
export type SourceImage = { src: string; crop: "model" | "shot" | "strip" | null };

const RAIDS: Readonly<Record<string, string>> = {
  "Hyjal Summit": "Sommet d'Hyjal",
  "Barrow Deeps": "Profondeurs des Saisons",
  "Onyxia's Lair": "Repaire d'Onyxia",
  "Molten Core": "Cœur du Magma",
  "Blackwing Lair": "Repaire de l'Aile noire",
  "Zul'Gurub": "Zul'Gurub",
  "Ruins of Ahn'Qiraj": "Ruines d'Ahn'Qiraj",
  "Temple of Ahn'Qiraj": "Temple d'Ahn'Qiraj",
  Naxxramas: "Naxxramas",
};

const INSTANCES: Readonly<Record<string, string>> = {
  "Alcaz Prison": "Prison d'Alcaz",
  "Blackmaw Hold": "Repaire des Noiregueules",
  "Blackrock Depths": "Profondeurs de Rochenoire",
  "Blackrock Spire": "Pic Rochenoire",
  "Blackrock Spire: Lower": "Bas du pic Rochenoire",
  "Blackrock Spire: Upper": "Sommet du pic Rochenoire",
  "City of Dalaran": "Cité de Dalaran",
  "Dire Maul": "Hache-Tripes",
  "Dire Maul: East": "Hache-Tripes, est",
  "Dire Maul: North": "Hache-Tripes, nord",
  "Dire Maul: West": "Hache-Tripes, ouest",
  Gnomeregan: "Gnomeregan",
  "Krol'dok Stronghold": "Bastion Krol'dok",
  Maraudon: "Maraudon",
  "Razorfen Downs": "Souilles de Tranchebauge",
  "Scarlet Monastery: Cathedral": "Monastère écarlate, cathédrale",
  Scholomance: "Scholomance",
  "Shaper's Terrace": "Terrasse du Façonneur",
  Stratholme: "Stratholme",
  "The Drowned City": "Cité submergée",
  "The Temple of Atal'Hakkar": "Temple d'Atal'Hakkar",
  Uldaman: "Uldaman",
  "Zul'Farrak": "Zul'Farrak",
};

const ZONES: Readonly<Record<string, string>> = {
  "Arathi Highlands": "Hautes-terres d'Arathi",
  Azshara: "Azshara",
  Badlands: "Terres ingrates",
  "Burning Steppes": "Steppes ardentes",
  "Eastern Plaguelands": "Maleterres de l'Est",
  Felwood: "Gangrebois",
  Feralas: "Féralas",
  Riverglades: "Rives claires",
  "Searing Gorge": "Gorge des Vents brûlants",
  Silithus: "Silithus",
  "Stranglethorn Vale": "Vallée de Strangleronce",
  "The Hinterlands": "Les Hinterlands",
  "Un'Goro Crater": "Cratère d'Un'Goro",
  "Western Plaguelands": "Maleterres de l'Ouest",
  Winterspring: "Berceau-de-l'Hiver",
};

const PROFESSIONS: Readonly<Record<string, { label: string; skillLine: number }>> = {
  Alchemy: { label: "Alchimie", skillLine: 171 },
  Blacksmithing: { label: "Forge", skillLine: 164 },
  Enchanting: { label: "Enchantement", skillLine: 333 },
  Engineering: { label: "Ingénierie", skillLine: 202 },
  Leatherworking: { label: "Travail du cuir", skillLine: 165 },
  Tailoring: { label: "Couture", skillLine: 197 },
};

const FACTIONS: Readonly<Record<string, { label: string; side?: "Alliance" | "Horde" }>> = {
  "Barkskin Burrow": { label: "Terrier des Peau-d'écorce" },
  "Darkspear Raiders": { label: "Chevaucheurs sombrelances", side: "Horde" },
  Everlook: { label: "Long-Guet" },
  "Frostwolf Clan": { label: "Clan Loup-de-Givre", side: "Horde" },
  "Silverwing Sentinels": { label: "Sentinelles d'Aile-argent", side: "Alliance" },
  "Stormpike Guard": { label: "Garde Foudrepique", side: "Alliance" },
  "The Defilers": { label: "Les Profanateurs", side: "Horde" },
  "The League of Arathor": { label: "Ligue d'Arathor", side: "Alliance" },
  "The Watchers": { label: "Les Guetteurs" },
  "Theramore Expeditionary Force": { label: "Troupe d'intervention de Theramore", side: "Alliance" },
  "Warsong Outriders": { label: "Voltigeurs chanteguerres", side: "Horde" },
};

const STANDINGS: Readonly<Record<string, string>> = { Friendly: "Amical", Honored: "Honoré", Revered: "Révéré", Exalted: "Exalté" };

/** Icônes du jeu pour une provenance sans portrait. */
const ICONS: Readonly<Record<SourceKind, string>> = {
  boss: "inv_misc_bone_humanskull_01",
  trash: "inv_misc_bone_humanskull_01",
  craft: "inv_misc_book_09",
  quest: "achievement_quests_completed_08",
  reputation: "achievement_reputation_01",
  vendor: "inv_misc_coin_01",
  world: "inv_box_02",
  other: "inv_misc_questionmark",
};

/** Portrait d'un boss (nom anglais) : rendu du CDN de Blizzard, sinon capture ou miniature de Wowhead ; null sans image connue. */
export function bossPortrait(name: string): SourceImage | null {
  const boss = BOSSES[name];
  if (boss?.display !== undefined) return { src: `${ICON_HOST}/eu/npcs/zoom/creature-display-${boss.display}.jpg`, crop: "model" };
  if (boss?.shot !== undefined) return { src: `https://wow.zamimg.com/uploads/screenshots/small/${boss.shot}`, crop: boss.strip ? "strip" : "shot" };
  if (boss?.thumb !== undefined) return { src: `https://wow.zamimg.com/modelviewer/classicplus/webthumbs/npc/${boss.thumb % 256}/${boss.thumb}.webp`, crop: "model" };
  return null;
}

/** Lieu d'une provenance (« Blackrock Spire: Upper », « Azshara (Rare Spawn) ») ; un lieu inconnu passe pour une instance. */
export function readPlace(raw: string): Place {
  const english = raw.replace(/\s*\([^)]*\)$/, "").replace(/^The Shaper's Terrace$/, "Shaper's Terrace");
  if (RAIDS[english]) return { key: english, label: RAIDS[english], english, kind: "raid" };
  if (ZONES[english]) return { key: english, label: ZONES[english], english, kind: "zone" };
  return { key: english, label: INSTANCES[english] ?? english, english, kind: "instance" };
}

const icon = (kind: SourceKind): SourceImage => ({ src: itemIconUrl(ICONS[kind]), crop: null });
const plain = (kind: SourceKind, title: string, detail: string | null, rest: Partial<ItemSource> = {}): ItemSource => ({ kind, title, english: null, detail, place: null, side: null, image: icon(kind), ...rest });

/** « The Watchers - Exalted », « Silverwing Sentinels / Warsong Outriders - Exalted » (une faction par camp). */
function reputation(source: string): ItemSource {
  const [, names, standing] = /^(.*?)\s+-\s+(\w+)$/.exec(source) ?? [null, source, ""];
  const factions = names.split(" / ").map((name) => ({ label: FACTIONS[name]?.label ?? name, side: FACTIONS[name]?.side ?? null }));
  return plain("reputation", factions.map((faction) => faction.label).join(" / "), `Réputation${standing ? ` · ${STANDINGS[standing] ?? standing}` : ""}`, {
    side: factions.length === 1 ? factions[0].side : null,
  });
}

/** Provenance d'un objet, prête à afficher. */
export function itemSource(item: Pick<ListItem, "source" | "place"> | undefined): ItemSource {
  const source = item?.source ?? null;
  const place = item?.place ?? null;
  if (source === null && place === null) return plain("other", "Source inconnue", null);
  if (place === null) return /^world drop$/i.test(source!) ? plain("world", "Butin du monde", null) : plain("other", source!, null);
  if (place === "Crafted") {
    const profession = PROFESSIONS[source ?? ""];
    const image = profession ? professionIconUrl(profession.skillLine) : null;
    return plain("craft", profession?.label ?? source ?? "Artisanat", "Artisanat", image ? { image: { src: image, crop: null } } : {});
  }
  const quest = /^Quest(?: \((Alliance|Horde)\))?$/.exec(place);
  if (quest) return plain("quest", source ?? "Quête", quest[1] ? `Quête ${quest[1] === "Horde" ? "de la Horde" : "de l'Alliance"}` : "Quête", { side: (quest[1] as "Alliance" | "Horde" | undefined) ?? null });
  if (place === "Reputation") return reputation(source ?? "");
  if (place === "Honor Vendor") return plain("vendor", "Marchand d'honneur", "JcJ");
  const price = /^(\d+) Tarnished Undermine Real$/.exec(place);
  if (price) return plain("vendor", (source ?? "Marchand").replace("(STV)", "(Strangleronce)"), `${price[1]} réaux de Terremine ternis`);

  const where = readPlace(place);
  const side = /\((?:[^)]*, )?(Alliance|Horde)\)$/.exec(place)?.[1] as "Alliance" | "Horde" | undefined;
  const base = { place: where, side: side ?? null };
  if (source === null || /^trash(?: drop)?$/i.test(source)) return plain("trash", "Monstres ordinaires", where.label, base);
  const french = BOSSES[source]?.fr ?? null;
  return plain("boss", french ?? source, /\(Rare Spawn/.test(place) ? `${where.label} · monstre rare` : where.label, {
    ...base,
    english: french ? source : null,
    image: bossPortrait(source) ?? icon("boss"),
  });
}

/** Teintes fixes des raids du palier 1, pour qu'un raid garde la sienne d'une liste à l'autre (data-group de globals.css). */
const RAID_TONES: Readonly<Record<string, number>> = { "Hyjal Summit": 1, "Barrow Deeps": 2, "Onyxia's Lair": 3 };
const TONES = 8;

/**
 * Teinte de chaque lieu : les raids toujours, un donjon ou une zone quand au moins deux objets en
 * viennent. Les plus fournis d'abord ; au-delà de huit teintes, un lieu reste neutre.
 */
export function placeTones(places: readonly { place: Place; count: number }[]): Map<string, number> {
  const tones = new Map<string, number>();
  for (const { place } of places) if (RAID_TONES[place.key]) tones.set(place.key, RAID_TONES[place.key]);
  const used = new Set(tones.values());
  const free = Array.from({ length: TONES }, (_, index) => index + 1).filter((tone) => !used.has(tone) && !Object.values(RAID_TONES).includes(tone));
  for (const { place, count } of [...places].sort((a, b) => b.count - a.count)) {
    if (tones.has(place.key) || (place.kind !== "raid" && count < 2)) continue;
    const tone = free.shift();
    if (tone === undefined) break;
    tones.set(place.key, tone);
  }
  return tones;
}
