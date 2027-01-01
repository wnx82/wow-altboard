import { slotLabel } from "@/lib/dashboard/gear-planner";
import { PLACE_LABELS, type Holding } from "@/lib/dashboard/inventory-view";
import { averageItemLevel, type LeveledPiece } from "@/lib/wow/bis/item-level";
import { pickList } from "@/lib/wow/bis/list-plan";
import type { CharacterBisView, ReservePick, WornItem } from "@/lib/wow/bis/load";
import type { Place } from "@/lib/wow/bis/owned";
import { baseItemId, type BisStatus } from "@/lib/wow/bis/plan";
import type { GearSlotId } from "@/lib/wow/bis/guide";
import { OPTION_SORTS, type OptionSort, readSort } from "@/lib/wow/bis/sort";
import { classKey, formatItemLevel } from "@/lib/wow/format";
import type { GearSpec } from "@/lib/wow/gear";
import { WornEnchant } from "./bis-enchants";
import type { SlotEvents, Tip } from "./item-slots";

// Morceaux communs aux vues de l'onglet BiS : listes, guide et meilleurs de vos objets.

/** Bulle ouverte, ses gestionnaires, de quoi la fermer, et le tri des possibilités, commun aux vues. */
export type BisContext = { view: CharacterBisView; tip: Tip | null; events: SlotEvents; close: () => void; sort: OptionSort; onSort: (sort: OptionSort) => void };

/** Libellé d'une place quand un emplacement en a deux. */
export const PAIR_LABELS: Partial<Record<GearSlotId, string>> = { doigts: "Anneau", bijoux: "Bijou" };

export const placeLabel = ({ slot, index }: Place, classToken: string) => (slot.count > 1 ? `${PAIR_LABELS[slot.id as GearSlotId] ?? slot.label} ${index + 1}` : slotLabel(slot, classToken));

/** Enchantement que la liste la plus avancée conseille à un emplacement ; null sans liste lue ou sans conseil. */
export const recommendedEnchant = ({ view }: BisContext, slot: GearSlotId): number | null =>
  (view.lists && pickList(view.lists.data, null).slots.find((candidate) => candidate.slot === slot)?.enchant) ?? null;

/** Niveau d'un objet, sous sa clé ou son identifiant ; null s'il est inconnu. */
export const levelOf = (key: string | number, { view }: BisContext): number | null => view.levels[String(baseItemId(String(key)))] ?? null;

/** Caractéristiques d'un objet cité, porté ou possédé. */
export function gearOf(itemKey: string, { view }: BisContext): GearSpec | undefined {
  return view.items[String(baseItemId(itemKey))]?.gear ?? view.owned.items.find((item) => item.itemKey === itemKey)?.spec;
}

const pieceOf = (slot: GearSlotId, itemKey: string, level: number | null, context: BisContext): LeveledPiece => {
  const gear = gearOf(itemKey, context);
  return { slot, level, inventoryType: gear?.inventoryType ?? null, subclass: gear?.subclass ?? null };
};

/** Niveau d'objet moyen d'un set, à la façon du jeu. */
export const levelOfSet = (cells: readonly { slot: GearSlotId; item: { itemKey: string } | null }[], context: BisContext) =>
  averageItemLevel(cells.flatMap(({ slot, item }) => (item ? [pieceOf(slot, item.itemKey, levelOf(item.itemKey, context), context)] : [])));

/** Niveau d'objet moyen de ce que porte le personnage, calculé de la même façon. */
export const levelOfWorn = (context: BisContext) =>
  averageItemLevel(
    (Object.entries(context.view.worn) as [GearSlotId, WornItem[]][]).flatMap(([slot, items]) =>
      items.map((item) => pieceOf(slot, String(item.itemId), item.itemLevel ?? (item.itemId === null ? null : levelOf(item.itemId, context)), context)),
    ),
  );

/** Faits d'une fiche : niveau d'objet du set et de l'équipement porté, puis ceux de la vue. */
export function LevelFacts({ cells, context, children }: { cells: readonly { slot: GearSlotId; item: { itemKey: string } | null }[]; context: BisContext; children?: React.ReactNode }) {
  const set = levelOfSet(cells, context);
  const worn = levelOfWorn(context);
  const gain = set.average !== null && worn.average !== null ? Math.round(set.average - worn.average) : 0;
  const hint = "Moyenne calculée comme dans le jeu : une place vide compte zéro, une arme à deux mains compte double";
  return (
    <dl className="bis-facts">
      <div className="gear-stat">
        <dt className="text-[0.7rem] text-muted">Niveau d&apos;objet du set</dt>
        <dd title={set.unknown > 0 ? `${hint}. ${set.unknown} objet${set.unknown > 1 ? "s" : ""} au niveau inconnu, hors de la moyenne` : hint}>
          <strong>{formatItemLevel(set.average)}</strong>
          {gain !== 0 && <span className={gain > 0 ? "text-ok" : "text-muted"}> {gain > 0 ? `+${gain}` : gain}</span>}
        </dd>
      </div>
      <div className="gear-stat">
        <dt className="text-[0.7rem] text-muted">Équipement porté</dt>
        <dd title={hint}>
          <strong>{formatItemLevel(worn.average)}</strong>
        </dd>
      </div>
      {children}
    </dl>
  );
}

/** « niv. 66 », à côté d'un objet. */
export function ItemLevel({ level }: { level: number | null }) {
  return (
    <span className="bis-ilvl" title={level === null ? "Niveau d'objet inconnu" : "Niveau d'objet"}>
      niv. {level ?? "?"}
    </span>
  );
}

/** Titre des possibilités d'un emplacement et leur tri. */
export function OptionsHead({ count, context }: { count: number; context: BisContext }) {
  return (
    <div className="bis-options-head">
      <h3 className="eyebrow">
        {count} possibilité{count > 1 ? "s" : ""}
      </h3>
      {count > 1 && (
        <label className="flex items-center gap-1.5 text-xs text-muted">
          Trier par
          <select className="field bis-sort" value={context.sort} title={OPTION_SORTS.find(({ value }) => value === context.sort)?.hint} onChange={(event) => context.onSort(readSort(event.target.value))}>
            {OPTION_SORTS.map(({ value, label }) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  );
}

/** Meilleurs objets en réserve pour un emplacement, avec leur écart de niveau et leur détenteur. */
export function Reserve({ picks, context }: { picks: ReservePick[]; context: BisContext }) {
  if (picks.length === 0) return <span className="text-faint">rien en réserve</span>;
  return (
    <ul className="space-y-1.5">
      {picks.map((pick, index) => (
        <li key={`${pick.itemKey}-${index}`}>
          <span className="quality-text" data-quality={pick.quality ?? undefined}>
            {pick.name ?? `objet n° ${pick.itemKey}`}
          </span>
          <span className="text-faint"> ({pick.gear.itemLevel ?? "?"})</span>
          {pick.delta !== null && (
            <span className="gear-delta ml-1.5" data-tone={pick.delta > 0 ? "up" : pick.delta < 0 ? "down" : "same"}>
              {pick.delta > 0 ? `+${pick.delta}` : pick.delta === 0 ? "=" : pick.delta}
            </span>
          )}
          <span className="block text-faint">
            <HolderText holding={pick.holding} context={context} />
          </span>
        </li>
      ))}
    </ul>
  );
}

const STATUS_PLACES: Readonly<Record<string, string>> = { bags: "Dans ses sacs", bank: "Dans sa banque", mail: "Dans son courrier", auctions: "En vente" };

/** Où est l'objet pour ce personnage : porté, chez lui, chez un autre, ou à obtenir. */
export function StatusBadge({ status, context }: { status: BisStatus; context: BisContext }) {
  switch (status.kind) {
    case "equipped":
      return (
        <span className="badge" data-tone="ok">
          Porté
        </span>
      );
    case "held":
      return (
        <span className="badge" data-tone="gold">
          {status.holding.kind === "character" ? STATUS_PLACES[status.holding.location] : "Chez lui"}
        </span>
      );
    case "transfer":
      return (
        <span className="badge" data-tone="info">
          <HolderText holding={status.holding} context={context} />
        </span>
      );
    case "bound":
      return (
        <span className="badge" data-tone="muted" title="Lié quand ramassé : il ne peut pas changer de personnage">
          Lié à <HolderText holding={status.holding} context={context} short />
        </span>
      );
    default:
      return (
        <span className="badge" data-tone="warn">
          À obtenir
        </span>
      );
  }
}

/** « Élodie · Banque », ou « <Ordre> · Banque de guilde ». */
export function HolderText({ holding, context, short }: { holding: Holding; context: BisContext; short?: boolean }) {
  if (holding.kind === "guild") return <>{`<${context.view.guilds[String(holding.guildId)] ?? "Guilde"}> · ${PLACE_LABELS.guild}`}</>;
  const holder = context.view.holders[String(holding.characterId)];
  return (
    <>
      <span className="class-text" data-class={classKey(holder?.classToken ?? null)}>
        {holder?.name ?? "?"}
      </span>
      {!short && ` · ${PLACE_LABELS[holding.location]}`}
    </>
  );
}

/** Objets portés à un emplacement, avec leur enchantement. */
export function Worn({ items, slot, context }: { items: WornItem[]; slot: GearSlotId; context: BisContext }) {
  if (items.length === 0) return <span className="text-faint">rien</span>;
  return (
    <ul className="space-y-1">
      {items.map((item, index) => (
        <li key={`${item.itemId}-${index}`}>
          <span className="quality-text" data-quality={item.quality ?? undefined}>
            {item.name ?? (item.itemId === null ? "objet inconnu" : `objet n° ${item.itemId}`)}
          </span>
          {item.itemLevel !== null && <span className="text-faint"> ({item.itemLevel})</span>}
          <WornEnchant slot={slot} item={item} context={context} />
        </li>
      ))}
    </ul>
  );
}
