"use client";

import { useMemo } from "react";
import type { GearSpec } from "@/lib/wow/gear";
import { type Enchant, enchantChoices, type EnchantChoices, enchantTarget, type EnchantTarget, findEnchant, isEnchantable, wornEnchant } from "@/lib/wow/bis/enchants";
import type { GearSlotId } from "@/lib/wow/bis/guide";
import type { WornItem } from "@/lib/wow/bis/load";
import { weightsOf } from "@/lib/wow/bis/weights";
import type { BisContext } from "./bis-parts";

/** Ce que l'enchantement va enchanter, quand un emplacement accepte plusieurs sortes d'objets. */
const TARGET_LABELS: Readonly<Record<string, string>> = {
  "two-hand": "pour une arme à deux mains",
  "one-hand": "pour une arme à une main",
  "main hand": "pour une arme de main droite",
  "off hand": "pour une arme de main gauche",
  shield: "pour un bouclier",
  "held in off-hand": "pour un objet tenu en main gauche",
};
const targetKind = (target: EnchantTarget) => (target.slot === "off hand" && target.weapon === null ? "shield" : target.slot);
const count = (choices: EnchantChoices) => choices.useful.length + choices.special.length + choices.other.length + choices.lower.length;

/**
 * Enchantements possibles sur les objets d'un emplacement : le conseillé, puis les autres, dépliés à la
 * demande. Le premier objet donné décide ; une autre sorte d'arme parmi les suivants a sa propre liste.
 * fallback : nom anglais du conseillé, montré quand le catalogue ne le connaît pas encore.
 */
export function Enchantments({ slot, gears, recommended, fallback, fire, context }: { slot: GearSlotId; gears: readonly (GearSpec | undefined)[]; recommended: number | null; fallback?: string; fire?: boolean; context: BisContext }) {
  const { view } = context;
  // Clé stable : le survol d'un objet redessine tout le tableau, sans rien changer aux enchantements.
  const targetsKey = JSON.stringify(gears.flatMap((gear) => enchantTarget(slot, gear) ?? []));
  const groups = useMemo(() => {
    const kinds = new Map<string, EnchantTarget[]>();
    for (const target of JSON.parse(targetsKey) as EnchantTarget[]) {
      const kind = targetKind(target);
      const known = kinds.get(kind);
      if (known) known.push(target);
      else kinds.set(kind, [target]);
    }
    const weights = fire ? { fireRes: 1 } : (weightsOf(view.spec.key) ?? {});
    return [...kinds].flatMap(([kind, targets], index) => {
      const choices = enchantChoices({ targets, weights, classToken: view.character.classToken, faction: view.character.faction, recommended: index === 0 ? recommended : null });
      return choices ? [{ kind, choices }] : [];
    });
  }, [view, targetsKey, recommended, fire]);

  if (groups.length === 0) {
    // Arme aux caractéristiques inconnues : le conseil de la liste reste bon à dire.
    const known = findEnchant(recommended);
    if (known) return <Recommended enchant={known} />;
    return gears.length > 0 && !isEnchantable(slot, gears[0]) ? <p className="text-xs text-faint">Pas d&apos;enchantement pour cet objet.</p> : null;
  }
  return (
    <div className="space-y-1">
      {fallback && recommended !== null && !findEnchant(recommended) && (
        <p className="text-xs text-muted">
          <span className="text-faint">Enchantement conseillé :</span> {fallback}
        </p>
      )}
      {groups.map(({ kind, choices }, index) => {
        const others = count(choices);
        const label = groups.length > 1 || index > 0 ? ` ${TARGET_LABELS[kind] ?? ""}` : "";
        return (
          <div key={kind}>
            {choices.recommended && <Recommended enchant={choices.recommended} />}
            {others > 0 && (
              <details className="gear-others bis-enchants">
                <summary>
                  {others} {choices.recommended ? `autre${others > 1 ? "s" : ""} ` : ""}enchantement{others > 1 ? "s" : ""} possible{others > 1 ? "s" : ""}
                  {label}
                </summary>
                <div className="mt-1.5 space-y-2.5">
                  <Group title={fire ? "Résistance au feu" : `Utiles pour ${view.spec.label}, les meilleurs d'abord`} enchants={choices.useful} />
                  <Group title="Effets particuliers, non classés" enchants={choices.special} />
                  <Group title={fire ? "Autres" : "Résistances, métiers et autres"} enchants={choices.other} compact />
                  <Group title="Rangs inférieurs, moins chers" enchants={choices.lower} compact />
                </div>
              </details>
            )}
          </div>
        );
      })}
    </div>
  );
}

function Recommended({ enchant }: { enchant: Enchant }) {
  return (
    <div className="text-xs">
      <p className="text-muted">
        <span className="text-faint">Enchantement conseillé :</span> {enchant.name} <Effect enchant={enchant} />
      </p>
      <Origin enchant={enchant} />
    </div>
  );
}

function Effect({ enchant }: { enchant: Enchant }) {
  if (enchant.effectText === "") return null;
  return <span className={enchant.stats ? "text-ok" : "text-muted"}>· {enchant.effectText}</span>;
}

/** « Enchantement · Grand éclat brillant (4), Orbe de piété (2) », « Quête · Libram de focalisation ». */
function Origin({ enchant }: { enchant: Enchant }) {
  const { from, reagents } = enchant;
  return (
    <p className="text-faint">
      {from.kind === "craft" ? from.title : [from.detail, from.title].filter(Boolean).join(" · ")}
      {reagents && ` · ${reagents}`}
    </p>
  );
}

function Group({ title, enchants, compact }: { title: string; enchants: Enchant[]; compact?: boolean }) {
  if (enchants.length === 0) return null;
  return (
    <div>
      <p className="eyebrow mb-1">{title}</p>
      <ul className={compact ? "space-y-0.5 text-xs" : "space-y-1.5 text-xs"}>
        {enchants.map((enchant) => (
          <li key={enchant.id}>
            <p>
              {enchant.name} <Effect enchant={enchant} />
            </p>
            {!compact && <Origin enchant={enchant} />}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Enchantement d'un objet porté, sous son nom ; un emplacement qui en accepte un et n'en a pas est signalé. */
export function WornEnchant({ slot, item, context }: { slot: GearSlotId; item: Pick<WornItem, "itemId" | "enchantId">; context: BisContext }) {
  const gear = item.itemId === null ? undefined : context.view.items[String(item.itemId)]?.gear;
  if (item.enchantId === null || item.enchantId === 0) {
    return isEnchantable(slot, gear) ? <span className="block text-warn">sans enchantement</span> : null;
  }
  const enchant = wornEnchant(item.enchantId, enchantTarget(slot, gear));
  return <span className="block text-ok">{enchant ? enchant.effectText || enchant.name : `enchantement n° ${item.enchantId}`}</span>;
}
