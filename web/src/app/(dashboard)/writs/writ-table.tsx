import Link from "next/link";
import { ItemName } from "@/components/economy";
import { ScrollRegion } from "@/components/scroll-region";
import { Money, ProfessionIcon } from "@/components/ui";
import type { ItemName as ItemNameInfo } from "@/lib/economy/load";
import { formatShortDay } from "@/lib/economy/view";
import { classKey, formatInteger } from "@/lib/wow/format";
import { toggleWritAction } from "@/lib/writs/actions";
import { PROFESSION_LABELS, PROFESSION_SKILL_LINES, shoppingLinesOf, TIER_LABELS, type Crafter, type UnitPrice, type WritRow } from "@/lib/writs/analysis";
import type { WritTrack } from "@/lib/writs/tracking";
import type { TurnInData, WritTier } from "@/lib/writs/types";
import { groupWritRows, zoneLabel, zoneTone, type WritGroup } from "@/lib/writs/view";
import { AddToShopping } from "./writ-forms";

// Tableau des commissions : ce qu'il faut livrer et où, ce que ça coûte à l'hôtel des ventes ou en
// fabrication, ce que rend la bourse, et le prix de 100 points de réputation. Chaque zone de remise a sa
// couleur (pastille, liseré) ; le tableau peut se regrouper par zone. Les commissions du plan du jour sont
// marquées, les commissions suivies montrent leur remise du jour, et chaque ligne s'ajoute à la liste
// d'achats.

const TIER_TONES: Record<WritTier, "ok" | "warn" | undefined> = { journeyman: undefined, expert: "ok", artisan: "warn" };
const coordinate = new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export const wowheadQuestUrl = (questId: number) => `https://www.wowhead.com/forever/fr/quest=${questId}`;
export const wowheadNpcUrl = (npcId: string) => `https://www.wowhead.com/forever/fr/npc=${npcId}`;

export function TierBadge({ tier }: { tier: WritTier }) {
  return (
    <span className="badge" data-tone={TIER_TONES[tier]}>
      {TIER_LABELS[tier]}
    </span>
  );
}

export function Crafters({ crafters }: { crafters: readonly Crafter[] }) {
  return (
    <span>
      {crafters.map((crafter, index) => (
        <span key={crafter.id} data-class={classKey(crafter.class)}>
          {index > 0 && ", "}
          <Link href={`/characters/${crafter.id}`} prefetch={false} className="class-text font-semibold hover:underline">
            {crafter.name}
          </Link>
        </span>
      ))}
    </span>
  );
}

/** Pastille de la couleur d'une zone de remise ; le nom de la zone est toujours écrit à côté. */
export function ZoneDot({ zone }: { zone: number }) {
  const tone = zoneTone(zone);
  return tone === null ? null : <span className="zone-dot" data-zone-tone={tone} aria-hidden="true" />;
}

/** Lieu de remise : PNJ (lien Wowhead) ou objet, zone et coordonnées. */
export function TurnInPlace({ turnIn, turnInKey }: { turnIn: TurnInData | null; turnInKey: string | null }) {
  if (!turnIn || turnInKey === null) return <span className="text-faint">Inconnu : suivre le marqueur de quête en jeu</span>;
  return (
    <span>
      {turnIn.object ? (
        <span className="font-semibold">{turnIn.name}</span>
      ) : (
        <a href={wowheadNpcUrl(turnInKey)} target="_blank" rel="noopener noreferrer" className="font-semibold hover:text-gold hover:underline">
          {turnIn.name}
        </a>
      )}
      <span className="block text-xs text-muted">
        <ZoneDot zone={turnIn.zone} />
        {zoneLabel(turnIn.zone)} · <span className="tabular-nums">{coordinate.format(turnIn.x)} {coordinate.format(turnIn.y)}</span>
      </span>
    </span>
  );
}

const BASIS_LABELS: Record<UnitPrice["basis"], string> = {
  naowh: "Naowh marché",
  "naowh plus bas": "Naowh plus bas",
  valeur: "Auctionator",
  "dernier prix": "Auctionator, dernier prix",
  marchand: "marchand",
};

/** Prix d'une unité, avec sa source, ce qui était en vente et le jour du relevé ; le plus bas prix Naowh sous sa médiane. */
export function Price({ price, count = 1 }: { price: UnitPrice | null; count?: number }) {
  if (!price) return <span className="text-faint">Pas de prix</span>;
  return (
    <span>
      <Money copper={price.copper * count} />
      <span className="block text-xs text-muted">
        {BASIS_LABELS[price.basis]}
        {price.available !== null && price.basis !== "marchand" && ` · ${formatInteger(price.available)} en vente`}
        {price.day && price.basis !== "marchand" && ` · ${formatShortDay(price.day)}`}
      </span>
      {price.low != null && price.low !== price.copper && (
        <span className="block text-xs text-muted">
          plus bas <Money copper={price.low * count} />
        </span>
      )}
    </span>
  );
}

/** Ce que rend la remise : bourse moyenne (estimée) et réputation. */
export function Reward({ row }: { row: WritRow }) {
  return (
    <span className="whitespace-nowrap">
      <span title="Bourse de pièces moyenne, estimée">≈</span> <Money copper={row.pouch} />
      <span className="block text-xs text-muted">+ {formatInteger(row.reputation)} rép.</span>
    </span>
  );
}

/** Remise du jour d'une commission suivie, à cocher pour un personnage (sans JavaScript côté navigateur). */
export function WritCheck({ track, character }: { track: WritTrack; character: Crafter }) {
  const done = track.members.find((member) => member.characterId === character.id)?.done ?? false;
  return (
    <form action={toggleWritAction} className="inline">
      <input type="hidden" name="id" value={track.itemId} />
      <input type="hidden" name="characterId" value={character.id} />
      <input type="hidden" name="done" value={done ? "0" : "1"} />
      <button
        type="submit"
        className="writ-check"
        data-class={classKey(character.class)}
        aria-pressed={done}
        aria-label={`${done ? "Décocher" : "Cocher"} la remise du jour pour ${character.name}`}
      >
        <span aria-hidden="true">{done ? "✓" : "○"}</span> <span className="class-text">{character.name}</span>
      </button>
    </form>
  );
}

/** Personnages qui suivent la commission, chacun avec sa remise du jour. */
export function WritTracking({ track, trackers }: { track: WritTrack | undefined; trackers: ReadonlyMap<number, Crafter> }) {
  if (!track || track.members.length === 0) return null;
  const done = track.members.filter((member) => member.done).length;
  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">
      <span className={done === track.members.length ? "text-ok" : "text-muted"}>
        {done === track.members.length ? "Rendue aujourd'hui" : "Suivie aujourd'hui"} :
      </span>
      {track.members.map((member) => {
        const character = trackers.get(member.characterId);
        return character ? <WritCheck key={member.characterId} track={track} character={character} /> : null;
      })}
    </div>
  );
}

/** Or net pour 100 points de réputation ; une remise qui rapporte n'a pas de coût. */
export function CostPer100({ copper }: { copper: number | null }) {
  if (copper !== null && copper <= 0) {
    return (
      <span className="badge" data-tone="ok" title="La bourse moyenne couvre la commission et l'objet">
        Rapporte
      </span>
    );
  }
  return <Money copper={copper} />;
}

const COLUMNS = 8;

/** En-tête d'une zone : son nom dans sa couleur, et ce que ses commissions demandent et rapportent ensemble. */
function ZoneHead({ group }: { group: WritGroup }) {
  const reputation = group.rows.reduce((total, row) => total + row.reputation, 0);
  const clients = new Set(group.rows.map((row) => row.writ.turnIn)).size;
  const priced = group.rows.filter((row) => row.net !== null);
  const net = priced.reduce((total, row) => total + row.net!, 0);
  const craftable = group.rows.filter((row) => row.craft !== null).length;
  return (
    <tr className="writ-zone-head" data-zone-tone={zoneTone(group.zone) ?? undefined}>
      <th scope="rowgroup" colSpan={COLUMNS}>
        <div className="sticky left-0 flex w-fit max-w-[calc(100vw-3rem)] flex-wrap items-baseline gap-x-3 gap-y-1">
          <span className="writ-zone-name">{group.zone === null ? "Lieu inconnu" : zoneLabel(group.zone)}</span>
          <span className="text-xs text-muted">
            {formatInteger(group.rows.length)} commission{group.rows.length > 1 ? "s" : ""} · {formatInteger(reputation)} rép.
            {group.zone !== null && ` · ${formatInteger(clients)} client${clients > 1 ? "s" : ""}`}
            {priced.length > 0 && (
              <>
                {" "}
                · rapporte <Money copper={net} />
                {priced.length < group.rows.length && ` (${formatInteger(priced.length)} au prix complet)`}
              </>
            )}
            {craftable > 0 && <span className="text-ok"> · {formatInteger(craftable)} à fabriquer vous-même</span>}
          </span>
        </div>
      </th>
    </tr>
  );
}

/**
 * Tableau des commissions. grouped : un groupe par zone de remise (en-tête coloré, total de la zone), dans
 * l'ordre du tri ; sinon une seule liste, chaque ligne gardant le liseré de sa zone.
 */
export type WritTableContext = {
  names: ReadonlyMap<string, ItemNameInfo>;
  /** Commissions du plan du jour. */
  planned: ReadonlySet<number>;
  tracking: ReadonlyMap<number, WritTrack>;
  trackers: ReadonlyMap<number, Crafter>;
};

export function WritTable({ rows, caption, grouped, context }: { rows: readonly WritRow[]; caption: string; grouped: boolean; context: WritTableContext }) {
  const groups: WritGroup[] = grouped ? groupWritRows(rows) : [{ zone: null, rows: [...rows] }];
  return (
    // relative : le texte masqué de la dernière colonne (position absolue) reste dans la zone qui défile.
    <ScrollRegion className="relative overflow-x-auto" label={caption}>
      <table className="data-table min-w-[1280px]">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            <th scope="col">Objet à livrer</th>
            <th scope="col">Commission à l&apos;HV</th>
            <th scope="col">Objet à l&apos;HV</th>
            <th scope="col">Fabrication</th>
            <th scope="col" className="num">
              Récompense
            </th>
            <th scope="col" className="num">
              Rapporte
            </th>
            <th scope="col" className="num">
              Coût / 100 rép.
            </th>
            <th scope="col">Lieu de remise</th>
          </tr>
        </thead>
        {groups.map((group) => (
          <tbody key={grouped ? (group.zone ?? "inconnu") : "toutes"}>
            {grouped && <ZoneHead group={group} />}
            {group.rows.map((row) => (
              <WritLine key={row.writ.id} row={row} context={context} />
            ))}
          </tbody>
        ))}
      </table>
    </ScrollRegion>
  );
}

function WritLine({ row, context }: { row: WritRow; context: WritTableContext }) {
  const { names } = context;
  const planned = context.planned.has(row.writ.id);
  return (
    <tr
      className="writ-row"
      data-craftable={row.craft ? "" : undefined}
      data-planned={planned ? "" : undefined}
      data-zone-tone={zoneTone(row.turnIn?.zone) ?? undefined}
    >
      <th scope="row" className="min-w-[16rem]">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <ItemName itemKey={String(row.writ.item)} names={names} />
          {row.writ.count > 1 && <span className="text-muted">× {formatInteger(row.writ.count)}</span>}
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted">
          <TierBadge tier={row.writ.tier} />
          {row.writ.professions.map((profession) => (
            <span key={profession} className="inline-flex items-center gap-1">
              <ProfessionIcon skillLine={PROFESSION_SKILL_LINES[profession]} size={16} />
              {PROFESSION_LABELS[profession]}
            </span>
          ))}
          <a href={wowheadQuestUrl(row.writ.quest)} target="_blank" rel="noopener noreferrer" className="hover:text-gold hover:underline">
            Quête
          </a>
          {planned && (
            <span className="badge" data-tone="gold">
              Au plan
            </span>
          )}
          <AddToShopping
            compact
            lines={shoppingLinesOf(row).map((line) => `${line.itemId}:${line.quantity}`)}
            label={`Ajouter à la liste d'achats : la commission et ${row.item?.source === "fabrication" ? "les composants" : "l'objet"}`}
          />
        </div>
        {row.craft && (
          <div className="mt-1.5">
            <span className="badge" data-tone="ok">
              <span aria-hidden="true">✓</span> Vous savez le fabriquer
            </span>{" "}
            <span className="text-xs">
              <Crafters crafters={row.craft.crafters} />
            </span>
          </div>
        )}
        {(row.owned.writs > 0 || row.owned.items > 0) && (
          <div className="mt-1 text-xs text-ok">
            En sac : {[row.owned.writs > 0 && `${formatInteger(row.owned.writs)} commission${row.owned.writs > 1 ? "s" : ""}`, row.owned.items > 0 && `${formatInteger(row.owned.items)} objet${row.owned.items > 1 ? "s" : ""}`].filter(Boolean).join(", ")}
          </div>
        )}
        <WritTracking track={context.tracking.get(row.writ.id)} trackers={context.trackers} />
      </th>
      <td className="min-w-[11rem]">
        <Price price={row.writPrice} />
      </td>
      <td className="min-w-[11rem]" data-chosen={row.item?.source === "achat" ? "" : undefined}>
        <Price price={row.itemPrice} count={row.writ.count} />
      </td>
      <td className="min-w-[13rem]" data-chosen={row.item?.source === "fabrication" ? "" : undefined}>
        {row.craft ? (
          <>
            <Money copper={row.craft.unitCost === null ? null : Math.round(row.craft.unitCost * row.writ.count)} />
            <span className="block text-xs text-muted">composants au prix du marché</span>
            {row.craft.reagents.length > 0 && (
              <details className="mt-1 text-xs">
                <summary className="cursor-pointer text-muted hover:text-gold">Composants</summary>
                <ul className="mt-1 space-y-1">
                  {row.craft.reagents.map((reagent) => (
                    <li key={reagent.itemKey} className="flex flex-wrap items-baseline gap-x-1.5">
                      <span className="tabular-nums text-muted">{formatInteger(reagent.quantity * row.writ.count)} ×</span>
                      <ItemName itemKey={reagent.itemKey} names={names} />
                      <Money copper={reagent.unit === null ? null : Math.round(reagent.unit)} />
                      {reagent.source === "marchand" && <span className="text-faint">marchand</span>}
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </>
        ) : (
          <span className="text-faint">Recette inconnue de vos personnages</span>
        )}
      </td>
      <td className="num">
        <Reward row={row} />
      </td>
      <td className="num min-w-[10rem]">
        <Money copper={row.net} />
        {row.netWithoutWrit !== null && row.net !== row.netWithoutWrit && (
          <span className="block whitespace-nowrap text-xs text-muted" title="Commission déjà en sac, sans la compter">
            sans commission <Money copper={row.netWithoutWrit} />
          </span>
        )}
      </td>
      <td className="num font-semibold">
        <CostPer100 copper={row.costPer100} />
      </td>
      <td className="min-w-[13rem]">
        <TurnInPlace turnIn={row.turnIn} turnInKey={row.writ.turnIn} />
      </td>
    </tr>
  );
}
