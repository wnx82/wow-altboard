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
import { type SheetState, sheetState } from "@/lib/wow/bis/sheet";
import { type BisSpec, ROLE_LABELS } from "@/lib/wow/bis/specs";
import { weightsOf } from "@/lib/wow/bis/weights";
import { formatRelative } from "@/lib/wow/format";
import { BisListsView } from "./bis-lists";
import { Enchantments, WornEnchant } from "./bis-enchants";
import { type BisContext, HolderText, StatusBadge, Worn } from "./bis-parts";
import { BisSheet, DetailBlock, DetailItem, type SheetCell } from "./bis-sheet";
import { GameTooltip, ItemDetails, ItemThumb, TOOLTIP_ID, useItemTip } from "./item-slots";

type RequestAction = (previous: BisFormState, formData: FormData) => Promise<BisFormState>;

const PARAM = "bis";
const VIEW_PARAM = "vue";

/** Vue de l'onglet : les listes BiS et pré-BiS, le guide Wowhead, ou le meilleur de vos objets (caractéristiques ou résistance au feu). */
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
      className="flex flex-wrap items-center gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget, (event.nativeEvent as SubmitEvent).submitter);
        startTransition(() => formAction(data));
      }}
    >
      <input type="hidden" name="characterId" value={characterId} />
      <label className="flex flex-wrap items-center gap-2 text-xs font-medium text-muted">
        Spécialisation
        <select className="field w-52" name="spec" defaultValue={chosen}>
          {specs.map((spec) => (
            <option key={spec.key} value={spec.key}>
              {spec.label} · {ROLE_LABELS[spec.role]}
            </option>
          ))}
        </select>
      </label>
      <button className="button" data-variant={guess ? "primary" : undefined} type="submit" name="intent" value="show" disabled={pending}>
        {pending ? "Lecture…" : guess ? "Retenir cette spécialisation" : "Changer"}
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

  const context: BisContext = { view, tip, events, close };
  const ownedByKey = useMemo(() => new Map(view.owned.items.map((item) => [item.itemKey, item])), [view.owned.items]);
  const tipOwned = tip ? ownedByKey.get(tip.itemKey) : undefined;
  const tipItem: BisItem | undefined = tip ? (view.items[tip.itemKey] ?? (tipOwned && { name: tipOwned.name, quality: tipOwned.quality, icon: tipOwned.icon, gear: tipOwned.spec })) : undefined;

  return (
    <div className="space-y-4">
      <div className="panel flex flex-wrap items-center justify-between gap-x-6 gap-y-3 p-4">
        <div className="segmented" role="radiogroup" aria-label="Afficher">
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
        <BisRequestForm action={action} characterId={view.character.id} specs={specs} chosen={view.spec.key} guess={view.guess} />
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
          <GuideBis
            guide={view.guide}
            content={content}
            onContent={(next) => {
              setContent(next);
              close();
            }}
            context={context}
            now={now}
          />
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
function GuideBis({
  guide,
  content,
  onContent,
  context,
  now,
}: {
  guide: NonNullable<CharacterBisView["guide"]>;
  content: ContentFilter;
  onContent: (content: ContentFilter) => void;
  context: BisContext;
  now: Date;
}) {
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
  // Une case par objet retenu : deux pour les anneaux et les bijoux, qui partagent le même détail.
  const rows = new Map<string, BisRow>();
  const cells = plan.rows.flatMap((row) =>
    Array.from({ length: Math.max(1, row.picks.length) }, (_, index): SheetCell => {
      const { section, picks } = row;
      const pick = picks[index];
      const id = picks.length > 1 ? `${section.id}:${index}` : section.id;
      rows.set(id, row);
      return {
        id,
        slot: section.slot,
        label: picks.length > 1 ? `${PAIR_LABELS[section.slot] ?? section.label} ${index + 1}` : section.label,
        state: sheetState(pick?.status ?? null),
        item: pick ? itemOf(pick.itemId, context) : null,
        note: pick ? (pick.raid ?? pick.option?.source) : "Rien pour ce contenu",
      };
    }),
  );
  return (
    <>
      <BisSheet
        title={`Guide Wowhead · ${view.spec.label}`}
        subtitle={
          <>
            <a href={guide.url} target="_blank" rel="noopener noreferrer" className="text-gold hover:underline">
              {guide.title ?? "Wowhead"} ↗
            </a>
            {guide.modifiedAt && <> · mis à jour le {dateFormat.format(new Date(guide.modifiedAt))}</>} · lu {formatRelative(guide.fetchedAt, now)}
          </>
        }
        controls={
          <div className="segmented" role="radiogroup" aria-label="Contenu">
            {CONTENT_FILTERS.map((filter) => (
              <label key={filter.value} className="segmented-option" title={filter.hint}>
                <input type="radio" className="sr-only" name="bis-content" value={filter.value} checked={content === filter.value} onChange={() => onContent(filter.value)} />
                <span>{filter.label}</span>
              </label>
            ))}
          </div>
        }
        cells={cells}
        context={context}
        detail={(id, scope) => {
          const row = rows.get(id);
          return row && <GuideDetail key={id} row={row} index={Number(id.split(":")[1] ?? 0)} scope={scope} context={context} />;
        }}
      />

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

/** Libellé d'une place quand un emplacement en a deux. */
const PAIR_LABELS: Partial<Record<GearSlotId, string>> = { doigts: "Anneau", bijoux: "Bijou" };

function itemOf(itemId: number, { view }: BisContext): NonNullable<SheetCell["item"]> {
  const itemKey = String(itemId);
  const known = view.items[itemKey];
  return { itemKey, name: known?.name ?? `Objet n° ${itemKey}`, quality: known?.quality ?? null, icon: known?.icon ?? null };
}

/** Détail d'un emplacement du guide : l'objet et sa source, ce qui est porté ou gardé, l'enchantement et les autres choix. */
function GuideDetail({ row, index, scope, context }: { row: BisRow; index: number; scope: string; context: BisContext }) {
  const { section } = row;
  const pick = row.picks[index];
  const extra = row.others.length + row.loot.length;
  const slotId = `guide:${scope}:${section.id}`;
  return (
    <>
      <p className="bis-detail-label">{section.label}</p>
      {pick ? (
        <div>
          <DetailItem item={itemOf(pick.itemId, context)} slotId={`${slotId}:${index}`} context={context}>
            <EntryBadges entry={pick} context={context} />
          </DetailItem>
          <EntrySource entry={pick} />
        </div>
      ) : (
        <p className="text-sm text-muted">Aucun objet retenu pour ce contenu.</p>
      )}
      <div className="bis-blocks">
        <DetailBlock title="Porté aujourd'hui">
          <Worn items={context.view.worn[section.slot] ?? []} slot={section.slot} context={context} />
        </DetailBlock>
        <DetailBlock title="Meilleur en réserve">
          <Reserve picks={context.view.reserve[section.slot] ?? []} context={context} />
        </DetailBlock>
        {row.owned.length > 0 && (
          <DetailBlock title="En attendant, déjà possédé">
            <div className="space-y-1.5">
              {row.owned.map((entry, position) => (
                <EntryLine key={`${entry.itemId}-${position}`} entry={entry} slotId={`${slotId}:possede:${position}`} context={context} />
              ))}
            </div>
          </DetailBlock>
        )}
      </div>
      <Enchantments slot={section.slot} gears={row.picks.map((entry) => context.view.items[String(entry.itemId)]?.gear)} recommended={recommendedEnchant(context, section.slot)} context={context} />
      {extra > 0 && (
        <details className="gear-others">
          <summary>
            {row.others.length > 0 && `${row.others.length} autre${row.others.length > 1 ? "s" : ""} choix du guide`}
            {row.others.length > 0 && row.loot.length > 0 && " · "}
            {row.loot.length > 0 && `${row.loot.length} du butin d'Onyxia`}
          </summary>
          <div className="mt-2 space-y-2">
            {row.others.map((entry, position) => (
              <EntryLine key={`${entry.itemId}-${position}`} entry={entry} slotId={`${slotId}:autre:${position}`} context={context} />
            ))}
            {row.loot.length > 0 && <p className="eyebrow pt-1">Butin d&apos;Onyxia, non classé par le guide</p>}
            {row.loot.map((entry, position) => (
              <EntryLine key={`${entry.itemId}-${position}`} entry={entry} slotId={`${slotId}:butin:${position}`} context={context} />
            ))}
          </div>
        </details>
      )}
    </>
  );
}

/** Rang du guide, raid, et où est l'objet. */
function EntryBadges({ entry, context }: { entry: BisEntry; context: BisContext }) {
  return (
    <>
      {entry.option && (
        <span className="badge" data-tone={/^bis/i.test(entry.option.rank) ? "gold" : "muted"}>
          {entry.option.rank}
        </span>
      )}
      {entry.raid && (
        <span className="badge" data-tone="danger">
          {entry.raid}
        </span>
      )}
      <StatusBadge status={entry.status} context={context} />
    </>
  );
}

/** Remarque et source du guide, avec le lien vers Wowhead. */
function EntrySource({ entry: { option } }: { entry: BisEntry }) {
  if (!option?.note && !option?.source) return null;
  return (
    <p className="mt-1 text-xs text-faint">
      {option.note && <span className="text-muted">{option.note} · </span>}
      {option.link ? (
        <a href={wowheadUrl(option.link)} target="_blank" rel="noopener noreferrer" className="hover:text-text hover:underline">
          {option.source || "Source"} ↗
        </a>
      ) : (
        option.source
      )}
    </p>
  );
}

/** Un autre objet du guide : vignette, nom (la bulle au survol), rang, raid et source. */
function EntryLine({ entry, slotId, context }: { entry: BisEntry; slotId: string; context: BisContext }) {
  const item = itemOf(entry.itemId, context);
  return (
    <div className="flex items-start gap-2">
      <ItemThumb icon={item.icon} quality={item.quality} />
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <button
            type="button"
            className="quality-text text-left text-xs font-medium hover:underline"
            data-quality={item.quality ?? undefined}
            aria-describedby={context.tip?.slotId === slotId ? TOOLTIP_ID : undefined}
            {...context.events(slotId, item.itemKey)}
          >
            {item.name}
          </button>
          <EntryBadges entry={entry} context={context} />
        </p>
        <EntrySource entry={entry} />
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

  const picks = new Map(plan.best.picks.map((pick, index) => [pick.place.id, { pick, worn: plan.worn.picks[index] }]));
  const cells = plan.best.picks.map((pick, index): SheetCell => {
    const { place, item } = pick;
    const moved = changed.has(place.id);
    return {
      id: place.id,
      slot: place.slot.id as GearSlotId,
      label: placeLabel(place, view.character.classToken),
      state: ownedState(item, moved, view.character.id),
      item: item && { itemKey: item.itemKey, name: item.name ?? `Objet n° ${item.itemKey}`, quality: item.quality, icon: item.icon },
      note: item ? <OwnedNote pick={pick} worn={plan.worn.picks[index]} moved={moved} fire={fire} context={context} /> : "Rien de possédé pour cette place",
    };
  });

  return (
    <>
      {view.owned.unread > 0 && <ReadStatsForm action={statsAction} characterId={view.character.id} unread={view.owned.unread} first={view.owned.items.length === 0} />}

      <BisSheet
        title={fire ? "Résistance au feu · vos objets" : `BiS de vos objets · ${view.spec.label}`}
        subtitle={fire ? "Le plus de résistance au feu possible avec ce que possèdent vos personnages." : "Le meilleur équipement possible avec ce que possèdent vos personnages."}
        cells={cells}
        facts={
          <dl className="bis-facts">
            <div className="gear-stat">
              <dt className="text-[0.7rem] text-muted">{fire ? "Résistance au feu" : `Valeur ${view.spec.label}`}</dt>
              <dd>
                <strong>{integer.format(fire ? plan.best.fireRes : plan.best.total)}</strong>
                {!fire && gain !== null && gain > 0 && <span className="text-ok"> +{gain} %</span>}
              </dd>
            </div>
            <div className="gear-stat">
              <dt className="text-[0.7rem] text-muted">Porté aujourd&apos;hui</dt>
              <dd title={fire ? "Objets seuls, sans buff ni talent" : undefined}>
                <strong>{integer.format(fire ? plan.worn.fireRes : plan.worn.total)}</strong>
              </dd>
            </div>
            <div className="gear-stat">
              <dt className="text-[0.7rem] text-muted">Bonus d&apos;ensemble</dt>
              <dd>
                <strong>{activeBonuses}</strong> actif{activeBonuses > 1 ? "s" : ""}
              </dd>
            </div>
          </dl>
        }
        context={context}
        detail={(id, scope) => {
          const entry = picks.get(id);
          return entry && <OwnedDetail key={id} pick={entry.pick} worn={entry.worn} moved={changed.has(id)} mode={mode} scope={scope} context={context} />;
        }}
      />

      {plan.best.sets.length > 0 && (
        <section className="panel p-4 sm:p-5" aria-labelledby="bis-sets">
          <h2 id="bis-sets" className="display text-lg font-bold text-gold">
            Ensembles dans ce choix
          </h2>
          <ul className="mt-3 grid gap-3 sm:grid-cols-2">
            {plan.best.sets.map((set) => (
              <li key={set.name} className="bis-set">
                <p className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-gold">{set.name}</span>
                  <span className="bis-pips">
                    {Array.from({ length: set.size }, (_, index) => (
                      <span key={index} data-on={index < set.have || undefined} aria-hidden="true" />
                    ))}
                    <span className="text-xs tabular-nums text-muted">
                      {set.have} / {set.size}
                    </span>
                  </span>
                </p>
                <ul className="mt-2 space-y-1 text-xs">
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
        </section>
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

const placeLabel = (place: OwnedPick["place"], classToken: string) =>
  place.slot.count > 1 ? `${PAIR_LABELS[place.slot.id as GearSlotId] ?? place.slot.label} ${place.index + 1}` : slotLabel(place.slot, classToken);

/** Un objet porté à l'autre place (anneau, bijou) est à équiper à celle-ci. */
function ownedState(item: OwnedItem | null, moved: boolean, characterId: number): SheetState {
  if (item === null) return "empty";
  if (!moved) return "worn";
  const { holding } = item;
  return holding === null || (holding.kind === "character" && holding.characterId === characterId) ? "held" : "transfer";
}

/** Ce que l'objet apporte face à celui porté : sa valeur pour la spécialisation, ou sa résistance au feu. */
const ownedGain = (pick: OwnedPick, worn: OwnedPick | undefined, fire: boolean) =>
  fire ? (pick.item?.stats.stats.fireRes ?? 0) - (worn?.item?.stats.stats.fireRes ?? 0) : pick.value - (worn?.value ?? 0);

function GainBadge({ gain }: { gain: number }) {
  return (
    <span className="gear-delta" data-tone={gain > 0 ? "up" : gain < 0 ? "down" : "same"}>
      {signed(gain)}
    </span>
  );
}

function OwnedNote({ pick, worn, moved, fire, context }: { pick: OwnedPick; worn: OwnedPick | undefined; moved: boolean; fire: boolean; context: BisContext }) {
  const { item } = pick;
  if (item === null) return null;
  const gain = ownedGain(pick, worn, fire);
  const parts = [fire && `${item.stats.stats.fireRes ?? 0} feu`, moved && Math.round(gain) !== 0 && signed(gain)].filter(Boolean).join(" · ");
  if (!moved) return parts || topStats(item.stats.stats, weightsOf(context.view.spec.key) ?? {}).join(" · ");
  return (
    <>
      {parts && <span className={gain > 0 ? "text-ok" : undefined}>{parts} · </span>}
      {item.holding ? <HolderText holding={item.holding} context={context} /> : "porté à l'autre place"}
    </>
  );
}

/** Détail d'une place : le meilleur objet possédé, ses caractéristiques et où il est, ce qui est porté, et l'enchantement. */
function OwnedDetail({ pick, worn, moved, mode, scope, context }: { pick: OwnedPick; worn: OwnedPick | undefined; moved: boolean; mode: OwnedMode; scope: string; context: BisContext }) {
  const { view } = context;
  const { place, item } = pick;
  const fire = mode === "feu";
  const weights = weightsOf(view.spec.key) ?? {};
  const slot = place.slot.id as GearSlotId;
  const fallback = (view.worn[slot] ?? [])[place.index];
  const wornName = worn?.item?.name ?? fallback?.name ?? null;
  const gain = ownedGain(pick, worn, fire);
  return (
    <>
      <p className="bis-detail-label">{placeLabel(place, view.character.classToken)}</p>
      {item ? (
        <div>
          <DetailItem item={{ itemKey: item.itemKey, name: item.name ?? `Objet n° ${item.itemKey}`, quality: item.quality, icon: item.icon }} slotId={`possede:${scope}:${place.id}`} context={context}>
            {!moved ? (
              <span className="badge" data-tone="ok">
                Porté
              </span>
            ) : (
              <span className="badge" data-tone="info">
                {item.holding ? <HolderText holding={item.holding} context={context} /> : "Porté à l'autre place"}
              </span>
            )}
            {moved && !(fire && gain === 0) && <GainBadge gain={gain} />}
            {item.stats.set && (
              <span className="badge" data-tone="gold">
                {item.stats.set.name}
              </span>
            )}
          </DetailItem>
          <p className="mt-2 text-xs text-muted">
            {topStats(item.stats.stats, fire ? { ...weights, fireRes: 1000 } : weights).join(" · ")}
            {item.stats.unscored.length > 0 && (
              <span className="text-faint" title={item.stats.unscored.join("\n")}>
                {" "}
                ✱
              </span>
            )}
          </p>
        </div>
      ) : (
        <p className="text-sm text-muted">Aucun de vos personnages ne garde d&apos;objet pour cette place.</p>
      )}
      <div className="bis-blocks">
        <DetailBlock title="Porté aujourd'hui">
          {wornName ? (
            <span className="quality-text" data-quality={worn?.item?.quality ?? fallback?.quality ?? undefined}>
              {wornName}
            </span>
          ) : (
            <span className="text-faint">rien</span>
          )}
          {fallback && <WornEnchant slot={slot} item={fallback} context={context} />}
          {fallback && !worn?.item && <span className="block text-faint">sans caractéristiques</span>}
        </DetailBlock>
      </div>
      {item && <Enchantments slot={slot} gears={[item.spec]} recommended={fire ? null : recommendedEnchant(context, slot)} fire={fire} context={context} />}
    </>
  );
}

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
