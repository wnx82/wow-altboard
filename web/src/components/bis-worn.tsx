"use client";

import { sumCosts } from "@/lib/wow/bis/enchant-cost";
import { enchantTarget, isEnchantable, wornEnchant } from "@/lib/wow/bis/enchants";
import type { GearSlotId } from "@/lib/wow/bis/guide";
import type { WornItem } from "@/lib/wow/bis/load";
import { PLACES } from "@/lib/wow/bis/owned";
import { formatItemLevel } from "@/lib/wow/format";
import { costOf, EnchantFact, enchantLabel, Enchantments, enchantsFor, pricesNote } from "./bis-enchants";
import { type BisContext, gearOf, levelOfWorn, placeLabel, recommendedEnchant, Reserve } from "./bis-parts";
import { BisSheet, DetailBlock, DetailItem, type SheetCell, type SheetWords } from "./bis-sheet";

const WORDS: SheetWords = { states: { worn: "En ordre", held: "À enchanter" }, legend: { worn: "En ordre", held: "À enchanter" } };
const enchanted = (item: WornItem) => item.enchantId !== null && item.enchantId !== 0;

/**
 * Ce que porte le personnage, pièce par pièce : niveau d'objet, enchantement en place, et les enchantements
 * possibles avec le prix de leurs composants. Une pièce qui s'enchante et ne l'est pas ressort.
 */
export function WornGear({ context }: { context: BisContext }) {
  const { view } = context;
  const places = new Map(PLACES.map((place) => [place.id, { place, slot: place.slot.id as GearSlotId, item: view.worn[place.slot.id as GearSlotId]?.[place.index] ?? null }]));
  const gear = (item: WornItem) => (item.itemId === null ? undefined : gearOf(String(item.itemId), context));
  const cells = [...places].map(([id, { place, slot, item }]): SheetCell => {
    const base = { id, slot, label: placeLabel(place, view.character.classToken) };
    if (item === null) return { ...base, state: "empty", item: null, note: "Rien de porté" };
    const effect = enchanted(item) ? wornEnchant(item.enchantId!, enchantTarget(slot, gear(item))) : null;
    const missing = !enchanted(item) && isEnchantable(slot, gear(item));
    const itemKey = String(item.itemId);
    return {
      ...base,
      state: missing ? "held" : "worn",
      item: { itemKey, name: item.name ?? (item.itemId === null ? "Objet inconnu" : `Objet n° ${itemKey}`), quality: item.quality, icon: view.items[itemKey]?.icon ?? null },
      note: missing ? "Sans enchantement" : enchanted(item) ? undefined : "Ne s'enchante pas",
      enchant: enchanted(item) ? (enchantLabel(effect) ?? `Enchantement n° ${item.enchantId}`) : undefined,
    };
  });
  // Le meilleur enchantement de chaque pièce qui n'en a pas : le conseil de la liste, sinon le plus utile.
  const best = [...places.values()].flatMap(({ slot, item }) => {
    if (item === null || enchanted(item)) return [];
    const choices = enchantsFor(view, slot, gear(item), recommendedEnchant(context, slot));
    return choices?.recommended ?? choices?.useful[0] ?? [];
  });
  const level = levelOfWorn(context);

  return (
    <>
      <BisSheet
        title="Équipement porté"
        subtitle={`Niveau d'objet de chaque pièce, et enchantements possibles pour ${view.spec.label} avec le prix de leurs composants.`}
        words={WORDS}
        cells={cells}
        facts={
          <dl className="bis-facts">
            <div className="gear-stat">
              <dt className="text-[0.7rem] text-muted">Niveau d&apos;objet moyen</dt>
              <dd title="Moyenne calculée comme dans le jeu : une place vide compte zéro, une arme à deux mains compte double">
                <strong>{formatItemLevel(level.average)}</strong>
              </dd>
            </div>
            <EnchantFact label="Enchanter ce qui ne l'est pas" sum={sumCosts(best.map((enchant) => costOf(enchant, view)))} />
          </dl>
        }
        context={context}
        detail={(id, scope) => {
          const entry = places.get(id);
          const cell = cells.find((candidate) => candidate.id === id);
          if (!entry || !cell) return null;
          const { slot, item } = entry;
          return (
            <>
              <p className="bis-detail-label">{cell.label}</p>
              {cell.item && item ? (
                <DetailItem item={cell.item} slotId={`porte:${scope}:${id}`} context={context}>
                  <span className="badge" data-tone={cell.state === "held" ? "gold" : "ok"}>
                    {cell.enchant ?? cell.note}
                  </span>
                </DetailItem>
              ) : (
                <p className="text-sm text-muted">Rien de porté à cette place.</p>
              )}
              <div className="bis-blocks">
                <DetailBlock title="Meilleur en réserve">
                  <Reserve picks={view.reserve[slot] ?? []} context={context} />
                </DetailBlock>
              </div>
              {item && <Enchantments slot={slot} gear={gear(item)} recommended={recommendedEnchant(context, slot)} context={context} />}
            </>
          );
        }}
      />
      <p className="text-xs leading-relaxed text-faint">
        Équipement relevé à la dernière synchronisation du personnage. « Conseillé » vient de la liste BiS la plus avancée, pensée pour le niveau 60. {pricesNote(context)}
      </p>
    </>
  );
}
