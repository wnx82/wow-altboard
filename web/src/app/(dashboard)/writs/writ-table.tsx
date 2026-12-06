import Link from "next/link";
import { ItemName } from "@/components/economy";
import { ScrollRegion } from "@/components/scroll-region";
import { Money, ProfessionIcon } from "@/components/ui";
import type { ItemName as ItemNameInfo } from "@/lib/economy/load";
import { formatShortDay } from "@/lib/economy/view";
import { classKey, formatInteger } from "@/lib/wow/format";
import { PROFESSION_LABELS, PROFESSION_SKILL_LINES, TIER_LABELS, type Crafter, type UnitPrice, type WritRow } from "@/lib/writs/analysis";
import { ZONE_NAMES } from "@/lib/writs/data";
import type { TurnInData, WritTier } from "@/lib/writs/types";

// Tableau des commissions : ce qu'il faut livrer et où, ce que ça coûte à l'hôtel des ventes ou en
// fabrication, ce que rend la bourse, et le prix de 100 points de réputation.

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
        {ZONE_NAMES[turnIn.zone] ?? `Zone ${turnIn.zone}`} · <span className="tabular-nums">{coordinate.format(turnIn.x)} {coordinate.format(turnIn.y)}</span>
      </span>
    </span>
  );
}

/** Prix d'une unité, avec sa base quand ce n'est pas la valeur de marché, et ce qui était en vente. */
function Price({ price, count = 1 }: { price: UnitPrice | null; count?: number }) {
  if (!price) return <span className="text-faint">Pas de prix</span>;
  return (
    <span>
      <Money copper={price.copper * count} />
      <span className="block text-xs text-muted">
        {price.basis === "valeur" ? "marché" : price.basis}
        {price.available !== null && price.basis !== "marchand" && ` · ${formatInteger(price.available)} en vente`}
        {price.day && price.basis !== "marchand" && ` · ${formatShortDay(price.day)}`}
      </span>
    </span>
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

export function WritTable({ rows, names, caption }: { rows: readonly WritRow[]; names: ReadonlyMap<string, ItemNameInfo>; caption: string }) {
  return (
    <ScrollRegion className="overflow-x-auto" label={caption}>
      <table className="data-table min-w-[1280px]">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            <th scope="col">Objet à livrer</th>
            <th scope="col">Commission à l&apos;HV</th>
            <th scope="col">Objet à l&apos;HV</th>
            <th scope="col">Fabrication</th>
            <th scope="col" className="num">
              Bourse moyenne
            </th>
            <th scope="col" className="num">
              Rapporte
            </th>
            <th scope="col" className="num">
              Réputation
            </th>
            <th scope="col" className="num">
              Coût / 100 rép.
            </th>
            <th scope="col">Lieu de remise</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.writ.id} className="writ-row" data-craftable={row.craft ? "" : undefined}>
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
              </th>
              <td className="min-w-[9.5rem]">
                <Price price={row.writPrice} />
              </td>
              <td className="min-w-[9.5rem]" data-chosen={row.item?.source === "achat" ? "" : undefined}>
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
                <Money copper={row.pouch} />
              </td>
              <td className="num min-w-[10rem]">
                <Money copper={row.net} />
                {row.netWithoutWrit !== null && row.net !== row.netWithoutWrit && (
                  <span className="block whitespace-nowrap text-xs text-muted" title="Commission déjà en sac, sans la compter">
                    sans commission <Money copper={row.netWithoutWrit} />
                  </span>
                )}
              </td>
              <td className="num tabular-nums">{formatInteger(row.reputation)}</td>
              <td className="num font-semibold">
                <CostPer100 copper={row.costPer100} />
              </td>
              <td className="min-w-[13rem]">
                <TurnInPlace turnIn={row.turnIn} turnInKey={row.writ.turnIn} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollRegion>
  );
}
