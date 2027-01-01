"use client";

import { useMemo } from "react";
import type { GearSpec } from "@/lib/wow/gear";
import { type CostLine, type CostSum, type EnchantCost, enchantCost } from "@/lib/wow/bis/enchant-cost";
import { type Enchant, enchantChoices, type EnchantChoices, enchantTarget, findEnchant, isEnchantable, pickEnchant, wornEnchant } from "@/lib/wow/bis/enchants";
import type { GearSlotId } from "@/lib/wow/bis/guide";
import type { CharacterBisView, WornItem } from "@/lib/wow/bis/load";
import { weightsOf } from "@/lib/wow/bis/weights";
import { formatCopperShort, formatShortDay } from "@/lib/economy/view";
import { formatMoney } from "@/lib/wow/format";
import type { BisContext } from "./bis-parts";
import { Money } from "./ui";

/** Enchantements possibles sur un objet, rangés pour la spécialisation affichée (ou pour la résistance au feu). */
export function enchantsFor(view: CharacterBisView, slot: GearSlotId, gear: GearSpec | undefined, recommended: number | null, fire = false): EnchantChoices | null {
  const target = enchantTarget(slot, gear);
  if (!target) return null;
  const weights = fire ? { fireRes: 1 } : (weightsOf(view.spec.key) ?? {});
  return enchantChoices({ targets: [target], weights, classToken: view.character.classToken, faction: view.character.faction, recommended });
}

/** En une ligne : les caractéristiques qu'il donne, sinon son nom (la phrase du jeu est trop longue pour une case). */
export const enchantLabel = (enchant: Enchant | null): string | undefined => (enchant ? (enchant.stats ? enchant.effectText : enchant.name) : undefined);

/** Prix d'un enchantement d'après ses composants ; null quand il n'en a pas. */
export const costOf = (enchant: Enchant, view: CharacterBisView): EnchantCost | null => enchantCost(enchant, view.prices?.reagents ?? {});

/**
 * Enchantements possibles sur l'objet d'un emplacement, avec le prix de leurs composants : le retenu, le
 * conseillé et les utiles d'abord, le reste replié. onChoose ajoute le choix ; fallback : nom anglais du
 * conseillé, montré quand le catalogue ne le connaît pas encore.
 */
export function Enchantments({
  slot,
  gear,
  recommended,
  chosen = null,
  onChoose,
  fallback,
  fire,
  context,
}: {
  slot: GearSlotId;
  gear: GearSpec | undefined;
  recommended: number | null;
  chosen?: number | null;
  onChoose?: (enchantId: number | null) => void;
  fallback?: string;
  fire?: boolean;
  context: BisContext;
}) {
  const { view } = context;
  const choices = useMemo(() => enchantsFor(view, slot, gear, recommended, fire), [view, slot, gear, recommended, fire]);
  if (!choices) {
    // Arme aux caractéristiques inconnues : le conseil de la liste reste bon à dire.
    const known = gear ? null : findEnchant(recommended);
    if (!known) return isEnchantable(slot, gear) ? null : <p className="text-xs text-faint">Pas d&apos;enchantement pour cet objet.</p>;
    return (
      <Section>
        <ul className="bis-option-list">
          <Row enchant={known} context={context} recommended picked />
        </ul>
      </Section>
    );
  }
  const picked = pickEnchant(choices, chosen);
  const isChosen = picked !== null && picked.id === chosen;
  const first = [picked, choices.recommended, ...choices.useful].filter((enchant, index, all): enchant is Enchant => enchant !== null && all.findIndex((other) => other?.id === enchant.id) === index);
  const row = (enchant: Enchant) => (
    <Row
      key={enchant.id}
      enchant={enchant}
      context={context}
      recommended={enchant.id === choices.recommended?.id}
      picked={enchant.id === picked?.id}
      chosen={isChosen && enchant.id === picked.id}
      onChoose={onChoose}
    />
  );
  const rest = [
    { title: "Effets particuliers, non classés", enchants: choices.special },
    { title: fire ? "Autres" : "Résistances, métiers et autres", enchants: choices.other },
    { title: "Rangs inférieurs, moins chers", enchants: choices.lower },
  ].map((group) => ({ ...group, enchants: group.enchants.filter((enchant) => enchant.id !== picked?.id) }));
  const hidden = rest.reduce((sum, { enchants }) => sum + enchants.length, 0);
  return (
    <Section hint={fire ? "résistance au feu d'abord" : `les plus utiles pour ${view.spec.label} d'abord`}>
      {fallback && recommended !== null && !findEnchant(recommended) && (
        <p className="text-xs text-muted">
          <span className="text-faint">Conseillé par la liste :</span> {fallback}
        </p>
      )}
      {first.length > 0 && <ul className="bis-option-list">{first.map(row)}</ul>}
      {hidden > 0 && (
        <details className="gear-others">
          <summary>
            {hidden} autre{hidden > 1 ? "s" : ""} enchantement{hidden > 1 ? "s" : ""} possible{hidden > 1 ? "s" : ""}
          </summary>
          {rest.map(
            ({ title, enchants }) =>
              enchants.length > 0 && (
                <div key={title} className="mt-2.5">
                  <p className="mb-1 text-xs text-faint">{title}</p>
                  <ul className="bis-option-list">{enchants.map(row)}</ul>
                </div>
              ),
          )}
        </details>
      )}
    </Section>
  );
}

function Section({ hint, children }: { hint?: string; children: React.ReactNode }) {
  return (
    <div className="bis-options">
      <div className="bis-options-head">
        <h3 className="eyebrow">Enchantements possibles</h3>
        {hint && <span className="text-xs text-faint">{hint}</span>}
      </div>
      {children}
    </div>
  );
}

function Row({
  enchant,
  context,
  recommended,
  picked,
  chosen,
  onChoose,
}: {
  enchant: Enchant;
  context: BisContext;
  recommended?: boolean;
  picked?: boolean;
  chosen?: boolean;
  onChoose?: (enchantId: number | null) => void;
}) {
  const cost = costOf(enchant, context.view);
  const { from } = enchant;
  return (
    <li className="bis-option" data-picked={(onChoose && picked) || undefined}>
      <div>
        <p className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span className="text-sm font-medium">{enchant.name}</span>
          {recommended && (
            <span className="badge" data-tone="gold">
              Conseillé
            </span>
          )}
        </p>
        {enchant.effectText !== "" && <p className={`text-xs ${enchant.stats ? "text-ok" : "text-muted"}`}>{enchant.effectText}</p>}
        <p className="text-xs text-faint">
          {from.kind === "craft" ? from.title : [from.detail, from.title].filter(Boolean).join(" · ")}
          {cost && (
            <>
              {" · "}
              <Materials cost={cost} />
            </>
          )}
        </p>
      </div>
      <div className="bis-option-side">
        <Price cost={cost} />
        {onChoose && picked && !chosen && <span className="text-xs text-muted">Retenu</span>}
        {onChoose && (!picked || chosen) && <PickButton label={enchant.name} chosen={chosen === true} onClick={() => onChoose(chosen ? null : enchant.id)} />}
      </div>
    </li>
  );
}

/** « Choisir », ou « Votre choix » qui revient au conseil quand on le presse. */
export function PickButton({ label, chosen, onClick }: { label: string; chosen: boolean; onClick: () => void }) {
  return (
    <button type="button" className="button bis-pick" aria-pressed={chosen} aria-label={`${chosen ? "Votre choix" : "Choisir"} : ${label}`} title={chosen ? "Revenir au conseil de la liste" : undefined} onClick={onClick}>
      {chosen ? "★ Votre choix" : "Choisir"}
    </button>
  );
}

const BASIS: Readonly<Record<string, string>> = {
  naowh: "médiane à l'hôtel des ventes",
  "naowh plus bas": "plus bas prix à l'hôtel des ventes",
  valeur: "valeur à l'hôtel des ventes",
  "dernier prix": "dernier prix vu à l'hôtel des ventes",
  marchand: "chez un marchand",
  fabrication: "fabriqué avec ses propres composants",
};

/** « 4 × Grand éclat brillant (12 po), 2 × Peau des ombres (prix inconnu) ». */
function Materials({ cost }: { cost: EnchantCost }) {
  const title = ({ reagent }: CostLine) => {
    if (reagent?.unit == null || reagent.basis === null) return "Aucun relevé ne donne son prix";
    const day = reagent.day && reagent.basis !== "marchand" ? `, le ${formatShortDay(reagent.day)}` : "";
    return `${formatMoney(Math.round(reagent.unit))} l'unité, ${BASIS[reagent.basis]}${day}`;
  };
  return (
    <>
      {cost.lines.map((line, index) => (
        <span key={line.itemId} title={title(line)}>
          {index > 0 && ", "}
          {line.count} × <span className="text-muted">{line.reagent?.name ?? `objet n° ${line.itemId}`}</span> ({line.total === null ? "prix inconnu" : formatCopperShort(line.total)})
        </span>
      ))}
      {cost.fee > 0 && `, ${formatCopperShort(cost.fee)} pour la quête`}
    </>
  );
}

function Price({ cost }: { cost: EnchantCost | null }) {
  if (cost === null) {
    return (
      <span className="text-xs text-faint" title="Vendu par un marchand ou donné par une quête : aucun composant à acheter">
        sans composant
      </span>
    );
  }
  return <PriceText total={cost.total} missing={cost.missing} />;
}

/** Un prix dont il manque des composants est un minimum, et le dit. */
function PriceText({ total, missing }: { total: number; missing: number }) {
  if (missing > 0 && total === 0) return <span className="text-xs text-faint">prix inconnu</span>;
  return (
    <span className="text-sm" title={missing > 0 ? `${missing} composant${missing > 1 ? "s" : ""} au prix inconnu, non compté${missing > 1 ? "s" : ""}` : undefined}>
      {missing > 0 && <span className="text-xs text-muted">au moins </span>}
      <Money copper={Math.round(total)} />
    </span>
  );
}

/** Tuile « Enchantements du set », pour les faits d'une fiche. */
export function EnchantFact({ label, sum }: { label: string; sum: CostSum }) {
  return (
    <div className="gear-stat">
      <dt className="text-[0.7rem] text-muted">{label}</dt>
      <dd title={sum.unpriced > 0 ? `${sum.unpriced} sans composant, non compté${sum.unpriced > 1 ? "s" : ""}` : undefined}>{sum.count === 0 ? "aucun" : <PriceText total={sum.total} missing={sum.missing} />}</dd>
    </div>
  );
}

/** D'où viennent les prix, sous une fiche. */
export const pricesNote = ({ view }: BisContext) =>
  view.prices?.market
    ? `Prix des enchantements : composants à acheter (${view.prices.market}, ou marchand s'il est moins cher), sans le pourboire de l'enchanteur ; ceux que vous possédez déjà sont comptés.`
    : "Prix des enchantements inconnus : aucun relevé de l'hôtel des ventes.";

/** Enchantement d'un objet porté, sous son nom ; un emplacement qui en accepte un et n'en a pas est signalé. */
export function WornEnchant({ slot, item, context }: { slot: GearSlotId; item: Pick<WornItem, "itemId" | "enchantId">; context: BisContext }) {
  const gear = item.itemId === null ? undefined : context.view.items[String(item.itemId)]?.gear;
  if (item.enchantId === null || item.enchantId === 0) {
    return isEnchantable(slot, gear) ? <span className="block text-warn">sans enchantement</span> : null;
  }
  const enchant = wornEnchant(item.enchantId, enchantTarget(slot, gear));
  return <span className="block text-ok">{enchant ? enchant.effectText || enchant.name : `enchantement n° ${item.enchantId}`}</span>;
}
