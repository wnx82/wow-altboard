import { PLACE_LABELS, type Holding } from "@/lib/dashboard/inventory-view";
import type { CharacterBisView, WornItem } from "@/lib/wow/bis/load";
import type { BisStatus } from "@/lib/wow/bis/plan";
import type { GearSlotId } from "@/lib/wow/bis/guide";
import { classKey } from "@/lib/wow/format";
import { WornEnchant } from "./bis-enchants";
import type { SlotEvents, Tip } from "./item-slots";

// Morceaux communs aux vues de l'onglet BiS : listes, guide et meilleurs de vos objets.

/** Bulle ouverte, ses gestionnaires, et de quoi la fermer. */
export type BisContext = { view: CharacterBisView; tip: Tip | null; events: SlotEvents; close: () => void };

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
