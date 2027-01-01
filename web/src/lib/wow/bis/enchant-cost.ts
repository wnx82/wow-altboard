import type { UnitPrice } from "@/lib/writs/analysis";
import type { EnchantData } from "./enchants";

// Prix d'un enchantement d'après ses composants, au prix d'achat du moment : hôtel des ventes ou marchand.
// Un composant sans prix connu n'est jamais compté pour rien en silence : le total devient un minimum et
// le dit. Le pourboire de l'enchanteur n'est pas compté. Fonctions pures.

/** Un composant : son nom, et le prix d'une unité ; null quand aucun relevé ne le donne. */
export type Reagent = { name: string; quality: number | null; icon: string | null; unit: number | null; basis: UnitPrice["basis"] | "fabrication" | null; day: string | null };
export type Reagents = Readonly<Record<string, Reagent>>;

export type CostLine = { itemId: number; count: number; reagent: Reagent | undefined; total: number | null };
/** total : somme des prix connus, or demandé par la quête compris ; missing : composants sans prix. */
export type EnchantCost = { lines: CostLine[]; fee: number; total: number; missing: number };

/** null : rien à acheter (enchantement vendu ou donné par une quête), donc rien à chiffrer. */
export function enchantCost(data: Pick<EnchantData, "materials" | "copper">, reagents: Reagents): EnchantCost | null {
  if (!data.materials || data.materials.length === 0) return null;
  const lines = data.materials.map(([itemId, count]): CostLine => {
    const reagent = reagents[String(itemId)];
    const unit = reagent?.unit ?? null;
    return { itemId, count, reagent, total: unit === null ? null : unit * count };
  });
  const fee = data.copper ?? 0;
  return { lines, fee, total: lines.reduce((sum, line) => sum + (line.total ?? 0), fee), missing: lines.filter((line) => line.total === null).length };
}

/** Somme de plusieurs enchantements ; unpriced : enchantements sans composant à chiffrer. */
export type CostSum = { total: number; missing: number; count: number; unpriced: number };

export function sumCosts(costs: readonly (EnchantCost | null)[]): CostSum {
  const sum: CostSum = { total: 0, missing: 0, count: costs.length, unpriced: 0 };
  for (const cost of costs) {
    if (cost === null) sum.unpriced += 1;
    else {
      sum.total += cost.total;
      sum.missing += cost.missing;
    }
  }
  return sum;
}
