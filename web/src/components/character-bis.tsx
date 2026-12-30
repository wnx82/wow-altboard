"use client";

import Link from "next/link";
import { unstable_rethrow, useSearchParams } from "next/navigation";
import { startTransition, useActionState, useEffect, useMemo, useRef, useState } from "react";
import { slotLabel } from "@/lib/dashboard/gear-planner";
import type { BisFormState } from "@/lib/wow/bis/actions";
import type { BisLink, GearSlotId } from "@/lib/wow/bis/guide";
import { pickList } from "@/lib/wow/bis/list-plan";
import type { BisItem, CharacterBisView, ReservePick } from "@/lib/wow/bis/load";
import { type BisEntry, type BisRow, CONTENT_FILTERS, type ContentFilter, DEFAULT_CONTENT, planBis, readContent } from "@/lib/wow/bis/plan";
import { OWNED_MODES, type OwnedBuild, type OwnedItem, type OwnedMode, type OwnedPick, planOwned, topStats } from "@/lib/wow/bis/owned";
import { type BisSpec, ROLE_LABELS } from "@/lib/wow/bis/specs";
import { weightsOf } from "@/lib/wow/bis/weights";
import { formatRelative } from "@/lib/wow/format";
import { BisListsView } from "./bis-lists";
import { Enchantments, WornEnchant } from "./bis-enchants";
import { type BisContext, HolderText, StatusBadge, Worn } from "./bis-parts";
import { GameTooltip, ItemDetails, ItemThumb, TOOLTIP_ID, useItemTip } from "./item-slots";
import { ScrollRegion } from "./scroll-region";
import { StatTile } from "./ui";

type RequestAction = (previous: BisFormState, formData: FormData) => Promise<BisFormState>;

const PARAM = "bis";
const VIEW_PARAM = "vue";

/** Vue de la section : les listes BiS et pré-BiS, le guide Wowhead, ou le meilleur de vos objets (caractéristiques ou résistance au feu). */
type BisView = "listes" | "guide" | OwnedMode;
const DEFAULT_VIEW: BisView = "listes";
const VIEWS: readonly { value: BisView; label: string; hint: string }[] = [
  { value: "listes", label: "BiS et pré-BiS", hint: "Les listes de wowtbc.gg : BiS du palier de raid et pré-BiS, avec le boss ou la source de chaque objet" },
  { value: "guide", label: "Guide Wowhead", hint: "Le classement du guide Wowhead, comparé à ce que vous possédez" },
  ...OWNED_MODES,
];
const readView = (value: string | null): BisView => VIEWS.find((view) => view.value === value)?.value ?? DEFAULT_VIEW;
const dateFormat = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric" });

/** Lien vers la fiche Wowhead (WoW Forever, en français) d'un objet, d'un PNJ, d'une quête… */
const wowheadUrl = (link: BisLink) => `https://www.wowhead.com/forever/fr/${link.type}=${link.id}`;

/** État d'une demande au serveur. Demande qui n'aboutit pas (réseau coupé, site en cours de mise à jour) : une erreur à côté du bouton, pas la fiche entière. */
function useRequest(action: RequestAction) {
  return useActionState<BisFormState, FormData>(async (previous, data) => {
    try {
      return await action(previous, data);
    } catch (thrown) {
      // Session expirée : la redirection vers la connexion passe par une exception de Next.js.
      unstable_rethrow(thrown);
      return { error: "Le site n'a pas répondu : réessayez dans un instant." };
    }
  }, {});
}

/**
 * Envoie une demande une fois, à l'affichage : ce qui manque se lit sans clic. En cas d'échec, l'erreur
 * reste affichée et le bouton du formulaire permet de réessayer.
 */
function useFirstRequest(formAction: (data: FormData) => void, enabled = true) {
  const form = useRef<HTMLFormElement>(null);
  const asked = useRef(false);
  useEffect(() => {
    if (!enabled || asked.current || !form.current) return;
    asked.current = true;
    const data = new FormData(form.current);
    startTransition(() => formAction(data));
  }, [enabled, formAction]);
  return form;
}

/**
 * Choix de la spécialisation, et « Actualiser ». Une spécialisation supposée le dit, avec ce qui l'a fait
 * supposer ; la choisir la retient. Envoi sans remise à zéro du formulaire : la liste garderait sa
 * valeur d'origine.
 */
function BisRequestForm({ action, characterId, specs, chosen, guess }: { action: RequestAction; characterId: number; specs: BisSpec[]; chosen: string; guess: CharacterBisView["guess"] }) {
  const [state, formAction, pending] = useRequest(action);
  return (
    <form
      className="flex flex-wrap items-end gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget, (event.nativeEvent as SubmitEvent).submitter);
        startTransition(() => formAction(data));
      }}
    >
      <input type="hidden" name="characterId" value={characterId} />
      <label className="flex flex-col gap-1.5 text-xs font-medium text-muted">
        Spécialisation
        <select className="field w-60" name="spec" defaultValue={chosen}>
          {specs.map((spec) => (
            <option key={spec.key} value={spec.key}>
              {spec.label} · {ROLE_LABELS[spec.role]}
            </option>
          ))}
        </select>
      </label>
      <button className="button" data-variant="primary" type="submit" name="intent" value="show" disabled={pending}>
        {pending ? "Lecture…" : guess ? "Retenir cette spécialisation" : "Changer de spécialisation"}
      </button>
      <button className="button" type="submit" name="intent" value="refresh" disabled={pending} title="Relit tout de suite les listes de wowtbc.gg et le guide de Wowhead">
        Actualiser
      </button>
      <span className="text-sm" role="status">
        {state.error && <span className="text-danger">{state.error}</span>}
        {state.saved && !pending && <span className="text-ok">{state.saved}</span>}
      </span>
      {guess && (
        <p className="w-full max-w-3xl text-xs text-muted">
          Spécialisation supposée {guess.clue ?? "par défaut, faute d'indice dans ses statistiques"}. Si ce n&apos;est pas la bonne, choisissez-la dans la liste : elle sera retenue.
        </p>
      )}
    </form>
  );
}

/** BiS niveau 60 d'un personnage : listes de wowtbc.gg et guide Wowhead de sa spécialisation, comparés à ce qu'il porte et à ce que vos personnages gardent. */
export function CharacterBis({
  view,
  specs,
  action,
  statsAction,
  now: nowIso,
}: {
  view: CharacterBisView;
  specs: BisSpec[];
  action: RequestAction;
  statsAction: RequestAction;
  now: string;
}) {
  const now = useMemo(() => new Date(nowIso), [nowIso]);
  const searchParams = useSearchParams();
  const [content, setContent] = useState<ContentFilter>(() => readContent(searchParams.get(PARAM)));
  const [shown, setShown] = useState<BisView>(() => readView(searchParams.get(VIEW_PARAM)));
  const { tip, events, close } = useItemTip();

  // replaceState : un réglage ne crée pas d'étape dans l'historique.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (content === DEFAULT_CONTENT) params.delete(PARAM);
    else params.set(PARAM, content);
    if (shown === DEFAULT_VIEW) params.delete(VIEW_PARAM);
    else params.set(VIEW_PARAM, shown);
    const search = params.toString() === "" ? "" : `?${params}`;
    if (search !== window.location.search) window.history.replaceState(null, "", `${window.location.pathname}${search}${window.location.hash}`);
  }, [content, shown]);

  const context: BisContext = { view, tip, events };
  const ownedByKey = useMemo(() => new Map(view.owned.items.map((item) => [item.itemKey, item])), [view.owned.items]);
  const tipOwned = tip ? ownedByKey.get(tip.itemKey) : undefined;
  const tipItem: BisItem | undefined = tip ? (view.items[tip.itemKey] ?? (tipOwned && { name: tipOwned.name, quality: tipOwned.quality, icon: tipOwned.icon, gear: tipOwned.spec })) : undefined;

  return (
    <div className="space-y-4">
      <div className="panel space-y-4 p-4 sm:p-5">
        <BisRequestForm action={action} characterId={view.character.id} specs={specs} chosen={view.spec.key} guess={view.guess} />
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <span id="bis-view-label" className="text-xs font-medium text-muted">
            Afficher
          </span>
          <div className="segmented" role="radiogroup" aria-labelledby="bis-view-label">
            {VIEWS.map((option) => (
              <label key={option.value} className="segmented-option" title={option.hint}>
                <input
                  type="radio"
                  className="sr-only"
                  name="bis-view"
                  value={option.value}
                  checked={shown === option.value}
                  onChange={() => {
                    setShown(option.value);
                    close();
                  }}
                />
                <span>{option.label}</span>
              </label>
            ))}
          </div>
        </div>
        {shown === "guide" && view.guide && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <div className="segmented" role="radiogroup" aria-label="Contenu">
              {CONTENT_FILTERS.map((filter) => (
                <label key={filter.value} className="segmented-option" title={filter.hint}>
                  <input
                    type="radio"
                    className="sr-only"
                    name="bis-content"
                    value={filter.value}
                    checked={content === filter.value}
                    onChange={() => {
                      setContent(filter.value);
                      close();
                    }}
                  />
                  <span>{filter.label}</span>
                </label>
              ))}
            </div>
            <p className="text-xs text-muted">
              Guide{" "}
              <a href={view.guide.url} target="_blank" rel="noopener noreferrer" className="text-gold hover:underline">
                {view.guide.title ?? "Wowhead"} ↗
              </a>
              {view.guide.modifiedAt && <> · mis à jour le {dateFormat.format(new Date(view.guide.modifiedAt))}</>} · lu {formatRelative(view.guide.fetchedAt, now)}
            </p>
          </div>
        )}
      </div>

      {shown === "listes" ? (
        view.lists ? (
          <BisListsView lists={view.lists} context={context} now={now} />
        ) : (
          <MissingSource key={`listes:${view.spec.key}`} action={action} view={view} source="listes">
            Première ouverture du BiS {view.spec.label} : le site lit les listes BiS et pré-BiS de wowtbc.gg, quelques secondes.
          </MissingSource>
        )
      ) : shown === "guide" ? (
        view.guide ? (
          <GuideBis guide={view.guide} content={content} context={context} now={now} />
        ) : view.spec.wowhead ? (
          <MissingSource key={`guide:${view.spec.key}`} action={action} view={view} source="guide">
            Première ouverture du guide {view.spec.label} : le site le lit chez Wowhead, quelques secondes.
          </MissingSource>
        ) : (
          <p className="panel p-5 text-sm text-muted">Wowhead ne publie pas de guide pour {view.spec.label} dans WoW Forever : la vue « BiS et pré-BiS » a ses listes.</p>
        )
      ) : (
        <OwnedBis mode={shown} context={context} statsAction={statsAction} />
      )}

      {tip && (
        <GameTooltip tip={tip} title={tipItem?.name ?? `Objet n° ${tip.itemKey}`} quality={tipItem?.quality} onClose={close}>
          <ItemDetails itemKey={tip.itemKey} gear={tipItem?.gear} pinned={tip.pinned} />
        </GameTooltip>
      )}
    </div>
  );
}

/** Source jamais lue pour cette spécialisation : elle se lit dès que sa vue s'affiche ; le bouton réessaie. */
function MissingSource({ action, view, source, children }: { action: RequestAction; view: CharacterBisView; source: "listes" | "guide"; children: React.ReactNode }) {
  const [state, formAction, pending] = useRequest(action);
  const form = useFirstRequest(formAction);
  const done = !pending && (state.error !== undefined || state.saved !== undefined);
  return (
    <form ref={form} action={formAction} className="panel flex flex-wrap items-center gap-3 p-4 sm:p-5">
      <input type="hidden" name="characterId" value={view.character.id} />
      <input type="hidden" name="spec" value={view.spec.key} />
      <input type="hidden" name="intent" value="read" />
      <input type="hidden" name="source" value={source} />
      <p className="max-w-2xl flex-1 text-sm text-muted" role="status">
        {state.error && !pending ? <span className="text-danger">{state.error}</span> : children}
      </p>
      <button className="button" data-variant={done ? "primary" : undefined} type="submit" disabled={pending}>
        {done ? "Réessayer" : "Lecture…"}
      </button>
    </form>
  );
}

/** Classement du guide Wowhead selon le contenu retenu, à côté de l'objet porté et du meilleur en réserve. */
function GuideBis({ guide, content, context, now }: { guide: NonNullable<CharacterBisView["guide"]>; content: ContentFilter; context: BisContext; now: Date }) {
  const { view } = context;
  const plan = useMemo(
    () =>
      planBis({
        guide: guide.data,
        loot: view.loot,
        character: view.character,
        equipped: view.equipped,
        holdings: view.holdings,
        specs: new Map(Object.entries(view.specs).map(([id, spec]) => [Number(id), spec])),
        content,
        now,
      }),
    [guide, view, content, now],
  );
  const guideHasOnyxia = guide.data.sections.some((section) => section.options.some((option) => option.content === "onyxia"));
  const hidden = plan.rows.reduce((sum, row) => sum + row.hidden, 0);
  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="BiS portés" value={`${plan.counts.equipped} / ${plan.counts.picks}`} tone={plan.counts.equipped === plan.counts.picks ? "ok" : undefined} />
        <StatTile label="Dans ses sacs ou sa banque" value={plan.counts.held} hint="à équiper" />
        <StatTile label="Chez un autre personnage" value={plan.counts.transfer} hint="à envoyer par courrier" />
        <StatTile label="À obtenir" value={plan.counts.missing} tone={plan.counts.missing > 0 ? "warn" : "ok"} />
      </div>

      <ScrollRegion className="panel overflow-x-auto" label="BiS par emplacement">
        <table className="data-table bis-table md:min-w-[980px]">
          <caption className="sr-only">BiS niveau 60, {view.spec.label}</caption>
          <thead>
            <tr>
              <th scope="col">Emplacement</th>
              <th scope="col">BiS · {CONTENT_FILTERS.find((filter) => filter.value === content)?.label.toLowerCase()}</th>
              <th scope="col">Porté</th>
              <th scope="col">Meilleur en réserve</th>
            </tr>
          </thead>
          <tbody>
            {plan.rows.map((row) => (
              <SectionRow key={row.section.id} row={row} context={context} />
            ))}
          </tbody>
        </table>
      </ScrollRegion>

      <p className="text-xs leading-relaxed text-faint">
        Classement du guide Wowhead pour WoW Forever ({view.spec.label}), au niveau 60 : la première ligne de chaque table est le meilleur choix. Les sources
        gardent les noms anglais de Wowhead. « Meilleur en réserve » vient de la page{" "}
        <Link href={`/gear?pour=${view.character.id}`} prefetch={false} className="text-gold hover:underline">
          Équipement
        </Link>{" "}
        (niveau d&apos;objet, sans les caractéristiques).
        {!guideHasOnyxia && content !== "sans-raid" && " Ce guide ne classe encore aucun objet d'Onyxia : le butin du repaire est listé à part sous chaque emplacement, à comparer."}
        {hidden > 0 && ` ${hidden} objet${hidden > 1 ? "s" : ""} de raid masqué${hidden > 1 ? "s" : ""} par le choix du contenu.`}
      </p>
    </>
  );
}

/** Enchantement que la liste la plus avancée conseille à un emplacement ; null sans liste lue ou sans conseil. */
const recommendedEnchant = ({ view }: BisContext, slot: GearSlotId): number | null =>
  (view.lists && pickList(view.lists.data, null).slots.find((candidate) => candidate.slot === slot)?.enchant) ?? null;

function SectionRow({ row, context }: { row: BisRow; context: BisContext }) {
  const { section } = row;
  const done = row.picks.length > 0 && row.picks.every((pick) => pick.status.kind === "equipped");
  const extra = row.others.length + row.loot.length;
  return (
    <tr data-done={done || undefined}>
      <th scope="row" className="align-top md:w-32">
        <span className="font-semibold">{section.label}</span>
        {section.count > 1 && <span className="block text-xs text-faint">deux places</span>}
      </th>
      <td className="align-top">
        <div className="space-y-2">
          {row.picks.map((pick, index) => (
            <EntryLine key={`${pick.itemId}-${index}`} entry={pick} slotId={`${section.id}:pick:${index}`} context={context} strong withStatus />
          ))}
          {row.picks.length === 0 && <p className="text-xs text-faint">Aucun objet retenu pour ce contenu.</p>}
          <Enchantments slot={section.slot} gears={row.picks.map((pick) => context.view.items[String(pick.itemId)]?.gear)} recommended={recommendedEnchant(context, section.slot)} context={context} />
          {row.owned.length > 0 && (
            <div className="rounded-md border border-[rgb(227_189_106/0.15)] px-2 py-1.5">
              <p className="eyebrow mb-1">En attendant, déjà possédé</p>
              {row.owned.map((entry, index) => (
                <EntryLine key={`${entry.itemId}-${index}`} entry={entry} slotId={`${section.id}:owned:${index}`} context={context} withStatus />
              ))}
            </div>
          )}
          {extra > 0 && (
            <details className="gear-others">
              <summary>
                {row.others.length > 0 && `${row.others.length} autre${row.others.length > 1 ? "s" : ""} choix du guide`}
                {row.others.length > 0 && row.loot.length > 0 && " · "}
                {row.loot.length > 0 && `${row.loot.length} du butin d'Onyxia`}
              </summary>
              <div className="mt-1.5 space-y-1.5">
                {row.others.map((entry, index) => (
                  <EntryLine key={`${entry.itemId}-${index}`} entry={entry} slotId={`${section.id}:other:${index}`} context={context} withStatus />
                ))}
                {row.loot.length > 0 && <p className="eyebrow pt-1">Butin d&apos;Onyxia, non classé par le guide</p>}
                {row.loot.map((entry, index) => (
                  <EntryLine key={`${entry.itemId}-${index}`} entry={entry} slotId={`${section.id}:loot:${index}`} context={context} withStatus />
                ))}
              </div>
            </details>
          )}
        </div>
      </td>
      <td className="align-top text-xs" data-label="Porté">
        <Worn items={context.view.worn[section.slot] ?? []} slot={section.slot} context={context} />
      </td>
      <td className="align-top text-xs" data-label="Meilleur en réserve">
        <Reserve picks={context.view.reserve[section.slot] ?? []} context={context} />
      </td>
    </tr>
  );
}

/** Un objet proposé : vignette, nom (la bulle au survol), rang, raid et source. */
function EntryLine({ entry, slotId, context, strong, withStatus }: { entry: BisEntry; slotId: string; context: BisContext; strong?: boolean; withStatus?: boolean }) {
  const key = String(entry.itemId);
  const info: BisItem | undefined = context.view.items[key];
  const option = entry.option;
  return (
    <div className="flex items-start gap-2">
      <ItemThumb icon={info?.icon} quality={info?.quality} />
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <button
            type="button"
            className={`quality-text text-left hover:underline ${strong ? "text-sm font-semibold" : "text-xs font-medium"}`}
            data-quality={info?.quality ?? undefined}
            aria-describedby={context.tip?.slotId === slotId ? TOOLTIP_ID : undefined}
            {...context.events(slotId, key)}
          >
            {info?.name ?? `Objet n° ${key}`}
          </button>
          {option && <span className="badge" data-tone={/^bis/i.test(option.rank) ? "gold" : "muted"}>{option.rank}</span>}
          {entry.raid && <span className="badge" data-tone="danger">{entry.raid}</span>}
          {withStatus && <StatusBadge status={entry.status} context={context} />}
        </p>
        {(option?.note || option?.source) && (
          <p className="truncate text-xs text-faint" title={[option.note, option.source].filter(Boolean).join(" · ")}>
            {option.note && <span className="text-muted">{option.note} · </span>}
            {option.link ? (
              <a href={wowheadUrl(option.link)} target="_blank" rel="noopener noreferrer" className="hover:text-text hover:underline">
                {option.source || "Source"} ↗
              </a>
            ) : (
              option.source
            )}
          </p>
        )}
      </div>
    </div>
  );
}

function Reserve({ picks, context }: { picks: ReservePick[]; context: BisContext }) {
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

const integer = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });
const signed = (value: number) => (Math.round(value) > 0 ? `+${integer.format(value)}` : Math.round(value) === 0 ? "=" : integer.format(value));

/** Places dont l'objet choisi n'est pas déjà porté ; deux anneaux ou deux bijoux portés dans l'autre ordre comptent comme portés. */
function changedPlaces(best: OwnedBuild, worn: Readonly<Record<string, string>>): Set<string> {
  const changed = new Set<string>();
  const bySlot = new Map<string, OwnedPick[]>();
  for (const pick of best.picks) bySlot.set(pick.place.slot.id, [...(bySlot.get(pick.place.slot.id) ?? []), pick]);
  for (const picks of bySlot.values()) {
    const wornKeys = picks.map((pick) => worn[pick.place.id]).filter((key): key is string => key !== undefined);
    for (const pick of picks) {
      if (!pick.item) continue;
      const index = wornKeys.indexOf(pick.item.itemKey);
      if (index === -1) changed.add(pick.place.id);
      else wornKeys.splice(index, 1);
    }
  }
  return changed;
}

/**
 * Meilleur équipement parmi vos objets, au niveau 60 : selon les caractéristiques pondérées par la
 * spécialisation (« raid »), ou avec le plus de résistance au feu (« feu »). Bonus d'ensemble compris.
 */
function OwnedBis({ mode, context, statsAction }: { mode: OwnedMode; context: BisContext; statsAction: RequestAction }) {
  const { view } = context;
  const weights = weightsOf(view.spec.key);
  const plan = useMemo(
    () => (weights ? planOwned({ items: view.owned.items, classToken: view.character.classToken, weights, mode, worn: view.owned.worn }) : null),
    [view.owned, view.character.classToken, weights, mode],
  );
  if (!plan || !weights) return <p className="panel p-5 text-sm text-muted">Pas de poids de caractéristiques pour cette spécialisation.</p>;
  const changed = changedPlaces(plan.best, view.owned.worn);
  const gain = plan.worn.total > 0 ? Math.round(((plan.best.total - plan.worn.total) / plan.worn.total) * 100) : null;
  const activeBonuses = plan.best.sets.reduce((sum, set) => sum + set.bonuses.filter((bonus) => bonus.active).length, 0);
  const fire = mode === "feu";

  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {fire ? (
          <StatTile
            label="Résistance au feu"
            value={integer.format(plan.best.fireRes)}
            hint={`porté : ${integer.format(plan.worn.fireRes)} (objets seuls)`}
            tone={plan.best.fireRes > plan.worn.fireRes ? "ok" : undefined}
          />
        ) : (
          <StatTile
            label={`Valeur ${view.spec.label}`}
            value={integer.format(plan.best.total)}
            hint={`porté : ${integer.format(plan.worn.total)}${gain !== null && gain > 0 ? ` · +${gain} %` : ""}`}
            tone={gain !== null && gain > 0 ? "ok" : undefined}
          />
        )}
        <StatTile label="Objets à changer" value={changed.size} hint="sur ce qu'il porte" tone={changed.size === 0 ? "ok" : undefined} />
        <StatTile label="Bonus d'ensemble" value={activeBonuses} hint={activeBonuses > 0 ? "actifs dans ce choix" : "aucun"} />
        <StatTile
          label="Sans caractéristiques"
          value={view.owned.unread}
          hint={view.owned.unread > 0 ? "pas encore comptés" : "tout est lu"}
          tone={view.owned.unread > 0 ? "warn" : "ok"}
        />
      </div>

      {view.owned.unread > 0 && <ReadStatsForm action={statsAction} characterId={view.character.id} unread={view.owned.unread} first={view.owned.items.length === 0} />}

      <ScrollRegion className="panel overflow-x-auto" label={fire ? "Résistance au feu par emplacement" : "Meilleur de vos objets par emplacement"}>
        <table className="data-table bis-table md:min-w-[900px]">
          <caption className="sr-only">{fire ? "Résistance au feu avec vos objets" : `Meilleur de vos objets, ${view.spec.label}`}</caption>
          <thead>
            <tr>
              <th scope="col">Emplacement</th>
              <th scope="col">{fire ? "Plus de résistance au feu" : "Meilleur possédé"}</th>
              <th scope="col">Où</th>
              <th scope="col">Porté</th>
              <th scope="col" className="text-right">
                {fire ? "Feu" : "Écart"}
              </th>
            </tr>
          </thead>
          <tbody>
            {plan.best.picks.map((pick, index) => (
              <OwnedRow key={pick.place.id} pick={pick} worn={plan.worn.picks[index]} changed={changed.has(pick.place.id)} mode={mode} context={context} />
            ))}
          </tbody>
        </table>
      </ScrollRegion>

      {plan.best.sets.length > 0 && (
        <div className="panel space-y-3 p-4 sm:p-5">
          <p className="eyebrow">Ensembles dans ce choix</p>
          <ul className="grid gap-3 sm:grid-cols-2">
            {plan.best.sets.map((set) => (
              <li key={set.name}>
                <p className="text-sm font-semibold text-gold">
                  {set.name} <span className="font-normal text-muted">({set.have}/{set.size})</span>
                </p>
                <ul className="mt-1 space-y-0.5 text-xs">
                  {set.bonuses.map((bonus) => (
                    <li key={bonus.count} className={bonus.active ? "text-ok" : "text-faint"}>
                      ({bonus.count}) {bonus.text}
                      {bonus.active && !bonus.scored && <span className="text-faint"> · non chiffré</span>}
                      {bonus.active && bonus.scored && bonus.value === 0 && mode === "raid" && <span className="text-faint"> · sans valeur pour {view.spec.label}</span>}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </div>
      )}

      <p className="text-xs leading-relaxed text-faint">
        {fire
          ? "Le plus de résistance au feu emplacement par emplacement, bonus d'ensemble compris (« +8 à toutes les résistances »), puis la valeur pour la spécialisation à égalité. Sans les buffs, la race ni les talents ; un emplacement sans objet de résistance garde le meilleur objet pour la spécialisation."
          : `Valeur : les caractéristiques lues dans les bulles Wowhead, pondérées pour ${view.spec.label} (poids approchés de la communauté), bonus d'ensemble compris. Les effets déclenchés et « Utilise : » ne comptent pas (✱). Ni plafond de toucher ni enchantements : le classement oriente, il ne remplace pas une simulation.`}{" "}
        Objets de tous vos personnages, banques de guilde comprises ; un objet lié à un autre personnage est écarté.
      </p>
    </>
  );
}

function OwnedRow({ pick, worn, changed, mode, context }: { pick: OwnedPick; worn: OwnedPick | undefined; changed: boolean; mode: OwnedMode; context: BisContext }) {
  const { view } = context;
  const { place, item } = pick;
  const weights = weightsOf(view.spec.key) ?? {};
  const label = `${slotLabel(place.slot, view.character.classToken)}${place.slot.count > 1 ? ` ${place.index + 1}` : ""}`;
  const fallback = (view.worn[place.slot.id as GearSlotId] ?? [])[place.index];
  const wornName = worn?.item?.name ?? fallback?.name ?? null;
  const fire = mode === "feu";
  const difference = fire ? (item?.stats.stats.fireRes ?? 0) - (worn?.item?.stats.stats.fireRes ?? 0) : pick.value - (worn?.value ?? 0);
  return (
    <tr data-done={(item !== null && !changed) || undefined}>
      <th scope="row" className="align-top font-semibold md:w-32">
        {label}
      </th>
      <td className="align-top">
        {item ? (
          <div className="space-y-2">
            <OwnedLine item={item} slotId={`owned:${place.id}`} weights={weights} fire={fire} context={context} />
            <Enchantments slot={place.slot.id as GearSlotId} gears={[item.spec]} recommended={fire ? null : recommendedEnchant(context, place.slot.id as GearSlotId)} fire={fire} context={context} />
          </div>
        ) : (
          <span className="text-xs text-faint">rien de possédé</span>
        )}
      </td>
      <td className="align-top text-xs" data-label="Où">
        {!item ? null : !changed ? (
          <span className="badge" data-tone="ok">
            Porté
          </span>
        ) : item.holding ? (
          <HolderText holding={item.holding} context={context} />
        ) : (
          <span className="text-muted">porté à l&apos;autre place</span>
        )}
      </td>
      <td className="align-top text-xs" data-label="Porté">
        {wornName ? (
          <span className="quality-text" data-quality={worn?.item?.quality ?? fallback?.quality ?? undefined}>
            {wornName}
          </span>
        ) : (
          <span className="text-faint">rien</span>
        )}
        {fallback && <WornEnchant slot={place.slot.id as GearSlotId} item={fallback} context={context} />}
        {fallback && !worn?.item && <span className="block text-faint">sans caractéristiques</span>}
      </td>
      <td className="align-top text-xs tabular-nums md:text-right" data-label={fire ? "Résistance au feu" : "Écart"}>
        {fire && <span className="text-text">{item?.stats.stats.fireRes ?? 0}</span>}
        {item && changed && !(fire && difference === 0) && (
          <span className="gear-delta ml-1.5" data-tone={difference > 0 ? "up" : difference < 0 ? "down" : "same"}>
            {signed(difference)}
          </span>
        )}
      </td>
    </tr>
  );
}

function OwnedLine({ item, slotId, weights, fire, context }: { item: OwnedItem; slotId: string; weights: NonNullable<ReturnType<typeof weightsOf>>; fire: boolean; context: BisContext }) {
  const stats = topStats(item.stats.stats, fire ? { ...weights, fireRes: 1000 } : weights);
  return (
    <div className="flex items-start gap-2">
      <ItemThumb icon={item.icon} quality={item.quality} />
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <button
            type="button"
            className="quality-text text-left text-sm font-semibold hover:underline"
            data-quality={item.quality ?? undefined}
            aria-describedby={context.tip?.slotId === slotId ? TOOLTIP_ID : undefined}
            {...context.events(slotId, item.itemKey)}
          >
            {item.name ?? `Objet n° ${item.itemKey}`}
          </button>
          {item.stats.set && (
            <span className="badge" data-tone="gold">
              {item.stats.set.name}
            </span>
          )}
          {item.stats.unscored.length > 0 && (
            <span className="text-xs text-faint" title={item.stats.unscored.join("\n")}>
              ✱
            </span>
          )}
        </p>
        {stats.length > 0 && <p className="truncate text-xs text-muted">{stats.join(" · ")}</p>}
      </div>
    </div>
  );
}

/** Bouton « Lire les caractéristiques » : les bulles Wowhead des objets possédés pas encore lues. */
/** Objets aux caractéristiques jamais lues : un clic en lit une partie ; la toute première lecture part seule. */
function ReadStatsForm({ action, characterId, unread, first }: { action: RequestAction; characterId: number; unread: number; first: boolean }) {
  const [state, formAction, pending] = useRequest(action);
  const form = useFirstRequest(formAction, first);
  return (
    <form ref={form} action={formAction} className="panel flex flex-wrap items-center gap-3 p-4">
      <input type="hidden" name="characterId" value={characterId} />
      <p className="max-w-2xl flex-1 text-sm text-muted">
        {unread} objet{unread > 1 ? "s" : ""} possédé{unread > 1 ? "s" : ""} n&apos;{unread > 1 ? "ont" : "a"} pas encore {unread > 1 ? "leurs" : "ses"} caractéristiques : le site les lit chez
        Wowhead, les plus hauts niveaux d&apos;objet d&apos;abord, une vingtaine de secondes par clic.
      </p>
      <button className="button" data-variant="primary" type="submit" disabled={pending}>
        {pending ? "Lecture…" : "Lire les caractéristiques"}
      </button>
      <span className="text-sm" role="status">
        {state.error && <span className="text-danger">{state.error}</span>}
        {state.saved && !pending && <span className="text-ok">{state.saved}</span>}
      </span>
    </form>
  );
}
