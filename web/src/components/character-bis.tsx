"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { startTransition, useActionState, useEffect, useMemo, useState } from "react";
import { PLACE_LABELS, type Holding } from "@/lib/dashboard/inventory-view";
import type { BisFormState } from "@/lib/wow/bis/actions";
import type { BisLink } from "@/lib/wow/bis/guide";
import type { BisItem, CharacterBisView, ReservePick, WornItem } from "@/lib/wow/bis/load";
import { type BisEntry, type BisRow, type BisStatus, CONTENT_FILTERS, type ContentFilter, DEFAULT_CONTENT, planBis, readContent } from "@/lib/wow/bis/plan";
import { type BisSpec, ROLE_LABELS } from "@/lib/wow/bis/specs";
import { classKey, formatRelative } from "@/lib/wow/format";
import { GameTooltip, ItemDetails, ItemThumb, type SlotEvents, type Tip, TOOLTIP_ID, useItemTip } from "./item-slots";
import { ScrollRegion } from "./scroll-region";
import { StatTile } from "./ui";

type RequestAction = (previous: BisFormState, formData: FormData) => Promise<BisFormState>;

const PARAM = "bis";
const dateFormat = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric" });

/** Lien vers la fiche Wowhead (WoW Forever, en français) d'un objet, d'un PNJ, d'une quête… */
const wowheadUrl = (link: BisLink) => `https://www.wowhead.com/forever/fr/${link.type}=${link.id}`;

/**
 * Choix de la spécialisation et bouton : « Voir le BiS » la première fois, puis « Changer » et
 * « Actualiser ». Envoi sans remise à zéro du formulaire : la liste garderait sa valeur d'origine.
 */
export function BisRequestForm({
  action,
  characterId,
  specs,
  chosen,
  ready,
}: {
  action: RequestAction;
  characterId: number;
  specs: BisSpec[];
  chosen: string | null;
  ready: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, {});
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
        <select className="field w-60" name="spec" defaultValue={chosen ?? specs[0]?.key}>
          {specs.map((spec) => (
            <option key={spec.key} value={spec.key}>
              {spec.label} · {ROLE_LABELS[spec.role]}
            </option>
          ))}
        </select>
      </label>
      <button className="button" data-variant="primary" type="submit" name="intent" value="show" disabled={pending}>
        {pending ? "Lecture du guide…" : ready ? "Changer de spécialisation" : "Voir le BiS niveau 60"}
      </button>
      {ready && (
        <button className="button" type="submit" name="intent" value="refresh" disabled={pending} title="Relit tout de suite le guide chez Wowhead">
          Actualiser depuis Wowhead
        </button>
      )}
      <span className="text-sm" role="status">
        {state.error && <span className="text-danger">{state.error}</span>}
        {state.saved && !pending && <span className="text-ok">{state.saved}</span>}
      </span>
    </form>
  );
}

type Context = { view: CharacterBisView; tip: Tip | null; events: SlotEvents };

/** BiS niveau 60 d'un personnage : guide Wowhead de sa spécialisation, comparé à ce qu'il porte et à ce que vos personnages gardent. */
export function CharacterBis({ view, specs, action, now: nowIso }: { view: CharacterBisView; specs: BisSpec[]; action: RequestAction; now: string }) {
  const now = useMemo(() => new Date(nowIso), [nowIso]);
  const searchParams = useSearchParams();
  const [content, setContent] = useState<ContentFilter>(() => readContent(searchParams.get(PARAM)));
  const { tip, events, close } = useItemTip();

  // replaceState : un réglage ne crée pas d'étape dans l'historique.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (content === DEFAULT_CONTENT) params.delete(PARAM);
    else params.set(PARAM, content);
    const search = params.toString() === "" ? "" : `?${params}`;
    if (search !== window.location.search) window.history.replaceState(null, "", `${window.location.pathname}${search}${window.location.hash}`);
  }, [content]);

  const plan = useMemo(
    () =>
      planBis({
        guide: view.guide.data,
        loot: view.loot,
        character: view.character,
        equipped: view.equipped,
        holdings: view.holdings,
        specs: new Map(Object.entries(view.specs).map(([id, spec]) => [Number(id), spec])),
        content,
        now,
      }),
    [view, content, now],
  );
  const guideHasOnyxia = view.guide.data.sections.some((section) => section.options.some((option) => option.content === "onyxia"));
  const hidden = plan.rows.reduce((sum, row) => sum + row.hidden, 0);
  const context: Context = { view, tip, events };
  const tipItem = tip ? view.items[tip.itemKey] : undefined;

  return (
    <div className="space-y-4">
      <div className="panel space-y-4 p-4 sm:p-5">
        <BisRequestForm action={action} characterId={view.character.id} specs={specs} chosen={view.spec.key} ready />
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
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="BiS portés" value={`${plan.counts.equipped} / ${plan.counts.picks}`} tone={plan.counts.equipped === plan.counts.picks ? "ok" : undefined} />
        <StatTile label="Dans ses sacs ou sa banque" value={plan.counts.held} hint="à équiper" />
        <StatTile label="Chez un autre personnage" value={plan.counts.transfer} hint="à envoyer par courrier" />
        <StatTile label="À obtenir" value={plan.counts.missing} tone={plan.counts.missing > 0 ? "warn" : "ok"} />
      </div>

      <ScrollRegion className="panel overflow-x-auto" label="BiS par emplacement">
        <table className="data-table bis-table min-w-[980px]">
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

      {tip && (
        <GameTooltip tip={tip} title={tipItem?.name ?? `Objet n° ${tip.itemKey}`} quality={tipItem?.quality} onClose={close}>
          <ItemDetails itemKey={tip.itemKey} gear={tipItem?.gear} pinned={tip.pinned} />
        </GameTooltip>
      )}
    </div>
  );
}

function SectionRow({ row, context }: { row: BisRow; context: Context }) {
  const { section } = row;
  const done = row.picks.length > 0 && row.picks.every((pick) => pick.status.kind === "equipped");
  const extra = row.others.length + row.loot.length;
  return (
    <tr data-done={done || undefined}>
      <th scope="row" className="w-32 align-top">
        <span className="font-semibold">{section.label}</span>
        {section.count > 1 && <span className="block text-xs text-faint">deux places</span>}
      </th>
      <td className="align-top">
        <div className="space-y-2">
          {row.picks.map((pick, index) => (
            <EntryLine key={`${pick.itemId}-${index}`} entry={pick} slotId={`${section.id}:pick:${index}`} context={context} strong withStatus />
          ))}
          {row.picks.length === 0 && <p className="text-xs text-faint">Aucun objet retenu pour ce contenu.</p>}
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
      <td className="align-top text-xs">
        <Worn items={context.view.worn[section.slot] ?? []} />
      </td>
      <td className="align-top text-xs">
        <Reserve picks={context.view.reserve[section.slot] ?? []} context={context} />
      </td>
    </tr>
  );
}

/** Un objet proposé : vignette, nom (la bulle au survol), rang, raid et source. */
function EntryLine({ entry, slotId, context, strong, withStatus }: { entry: BisEntry; slotId: string; context: Context; strong?: boolean; withStatus?: boolean }) {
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

const STATUS_PLACES: Readonly<Record<string, string>> = { bags: "Dans ses sacs", bank: "Dans sa banque", mail: "Dans son courrier", auctions: "En vente" };

function StatusBadge({ status, context }: { status: BisStatus; context: Context }) {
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
function HolderText({ holding, context, short }: { holding: Holding; context: Context; short?: boolean }) {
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

function Worn({ items }: { items: WornItem[] }) {
  if (items.length === 0) return <span className="text-faint">rien</span>;
  return (
    <ul className="space-y-1">
      {items.map((item, index) => (
        <li key={`${item.itemId}-${index}`}>
          <span className="quality-text" data-quality={item.quality ?? undefined}>
            {item.name ?? (item.itemId === null ? "objet inconnu" : `objet n° ${item.itemId}`)}
          </span>
          {item.itemLevel !== null && <span className="text-faint"> ({item.itemLevel})</span>}
        </li>
      ))}
    </ul>
  );
}

function Reserve({ picks, context }: { picks: ReservePick[]; context: Context }) {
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
