import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { ItemName, MarketSource } from "@/components/economy";
import { FilterForm, SelectFilter, TextFilterInput } from "@/components/filter-form";
import { ScrollRegion } from "@/components/scroll-region";
import { Meter, Money, PageHeader, SectionTitle, StatTile } from "@/components/ui";
import { getDatabase } from "@/db/client";
import { requireSession } from "@/lib/auth/session";
import type { SearchParams } from "@/lib/dashboard/roster-filter";
import { itemLabel } from "@/lib/economy/load";
import { naowhHouseLabel, type NaowhHouse } from "@/lib/economy/naowh";
import { formatPercent } from "@/lib/economy/view";
import { classKey, formatInteger, formatRelative } from "@/lib/wow/format";
import { untrackWritsAction } from "@/lib/writs/actions";
import {
  CRATE_LEVEL_LABELS,
  DEFAULT_GOAL,
  goalEstimate,
  goalPlan,
  PROFESSION_LABELS,
  RECEIPT,
  receiptRoute,
  shoppingLinesOf,
  standingOf,
  TIER_LABELS,
  TIER_ORDER,
  TIER_POUCH,
  TIER_REPUTATION,
  type CrateRow,
  type DailyPlan,
  type WritRow,
} from "@/lib/writs/analysis";
import { loadWritsPage, type WritStanding } from "@/lib/writs/load";
import {
  filterWritRows,
  groupWritRows,
  keptParams,
  MAX_GOAL,
  readWritFilter,
  sortWritRows,
  writFilterActive,
  WRIT_GROUPS,
  WRIT_PARAMS,
  WRIT_SORTS,
  writsHref,
  zoneLabel,
  zoneTone,
} from "@/lib/writs/view";
import { AddToShopping, TrackPlanForm, type TrackCharacter } from "./writ-forms";
import { CostPer100, Crafters, TierBadge, TurnInPlace, WritTable, WritTracking, type WritTableContext } from "./writ-table";

export const metadata: Metadata = { title: "Commissions" };

const coordinate = new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** Champs cachés : les paramètres de l'adresse qu'un formulaire de la page ne remplit pas lui-même. */
function KeptParams({ params, except }: { params: SearchParams; except: readonly string[] }) {
  return keptParams(
    params,
    WRIT_PARAMS.filter((name) => !except.includes(name)),
  ).map(({ name, value }) => <input key={name} type="hidden" name={name} value={value} />);
}

/** Lignes « objet:quantité » d'une liste de commissions, une par objet. */
function shoppingLines(rows: readonly WritRow[]): string[] {
  const total = new Map<number, number>();
  for (const row of rows) for (const line of shoppingLinesOf(row)) total.set(line.itemId, (total.get(line.itemId) ?? 0) + line.quantity);
  return [...total].map(([itemId, quantity]) => `${itemId}:${quantity}`);
}

export default async function WritsPage({ searchParams }: PageProps<"/writs">) {
  await requireSession();
  const params = await searchParams;
  const filter = readWritFilter(params);
  const now = new Date();
  const { economy, houses, house, rows, crates, standings, names, tracking, trackers } = await loadWritsPage(getDatabase(), now, { houseId: filter.house });
  const nameOf = (itemId: number) => itemLabel(names, String(itemId));

  // Réputation voulue : celle du formulaire, sinon ce qui manque au personnage le plus avancé pour son palier suivant.
  const leader = standings.find((standing) => standing.value !== null && standingOf(standing.value).next !== null) ?? null;
  const leaderNext = leader ? standingOf(leader.value!).next! : null;
  const plan = goalPlan(rows, filter.goal ?? leaderNext?.missing ?? DEFAULT_GOAL);
  const planned = new Set(plan.steps.map((step) => step.row.writ.id));

  const shown = sortWritRows(filterWritRows(rows, filter, nameOf), filter.sort, zoneLabel);
  const receipt = receiptRoute(crates);
  const priced = rows.filter((row) => row.costPer100 !== null);
  const craftable = rows.filter((row) => row.craft !== null);
  const free = priced.filter((row) => row.costPer100! <= 0);
  const cheapest = priced.length > 0 ? goalPlan(rows, 1).steps[0].row : null;
  const zones = [...new Set(rows.flatMap((row) => (row.turnIn ? [row.turnIn.zone] : [])))].sort((a, b) => zoneLabel(a).localeCompare(zoneLabel(b), "fr"));
  const context: WritTableContext = { names, planned, tracking, trackers };

  // Personnages proposés pour le suivi : ceux qui ont la réputation de la faction, puis ceux qui suivent déjà.
  const choices = new Map<number, TrackCharacter>();
  for (const { character } of standings) choices.set(character.id, { id: character.id, name: character.name, class: character.class });
  for (const character of trackers.values()) choices.set(character.id, character);
  const following = [...new Set([...tracking.values()].flatMap((track) => track.members.map((member) => member.characterId)))];
  const chosen = following.length > 0 ? following : leader ? [leader.character.id] : [];

  return (
    <>
      <PageHeader art="road" section="economy" title="Commissions d'artisan">
        Les quêtes de réputation de l&apos;Administration commerciale d&apos;Azeroth (Alliance) et des Transports logistiques de Durotar
        (Horde) sur WoW Forever : une commission lance une quête journalière, à rendre une fois par jour et par personnage chez le client
        indiqué, avec l&apos;objet demandé ; des commissions différentes ne se limitent pas entre elles. Le coût compte la commission et
        l&apos;objet au prix « The Market » de NaowhForever (ou les composants, si un personnage sait le fabriquer), moins la bourse de
        pièces moyenne reçue à la remise.
      </PageHeader>
      <PriceSource houses={houses} house={house} economy={economy} params={params} now={now} />

      <section aria-label="Chiffres clés" className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile
          label="Moins chère"
          value={cheapest ? <CostPer100 copper={cheapest.costPer100} /> : "—"}
          hint={cheapest ? `pour 100 rép. : ${nameOf(cheapest.writ.item)} (${TIER_LABELS[cheapest.writ.tier]})` : "Aucune commission au prix complet"}
          tone={cheapest && cheapest.costPer100! <= 0 ? "ok" : undefined}
        />
        <StatTile
          label="Plan du jour"
          value={plan.steps.length > 0 ? <Money copper={plan.net} /> : "—"}
          hint={plan.steps.length > 0 ? `net pour ${formatInteger(plan.reputation)} rép. avec ${formatInteger(plan.steps.length)} commissions` : undefined}
          tone={plan.net >= 0 && plan.steps.length > 0 ? "ok" : undefined}
        />
        <StatTile label="Vous savez fabriquer" value={formatInteger(craftable.length)} hint={`commissions sur ${formatInteger(rows.length)}`} tone={craftable.length > 0 ? "ok" : undefined} />
        <StatTile
          label="Faux reçu de livraison"
          value={receipt ? <CostPer100 copper={receipt.costPer100} /> : "—"}
          hint={receipt ? "pour 100 rép., sans limite par jour" : "Prix des caisses inconnus"}
        />
      </section>

      <Places />

      {standings.length > 0 && <Standings standings={standings} plan={plan} rows={rows} />}

      <section aria-labelledby="writ-plan-title" className="mt-10">
        <SectionTitle aside={`${formatInteger(priced.length)} commissions sur ${formatInteger(rows.length)} au prix complet · ${formatInteger(free.length)} qui rapportent`}>
          <span id="writ-plan-title">Plan du jour</span>
        </SectionTitle>
        <div className="panel p-4 sm:p-5">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <Form action="/writs" prefetch={false} scroll={false} className="flex flex-wrap items-end gap-3">
              <KeptParams params={params} except={["rep"]} />
              <label className="block">
                <span className="eyebrow">Réputation voulue</span>
                <input className="field mt-1.5 block w-36" type="number" name="rep" min={1} max={MAX_GOAL} step={1} defaultValue={plan.target} />
              </label>
              <button className="button" type="submit">
                Calculer
              </button>
            </Form>
            {filter.goal === null && leader && leaderNext && (
              <p className="text-xs text-muted">
                Par défaut : ce qui manque à{" "}
                <span data-class={classKey(leader.character.class)} className="class-text font-semibold">
                  {leader.character.name}
                </span>{" "}
                pour {leaderNext.label}.
              </p>
            )}
          </div>
          {plan.steps.length === 0 ? (
            <p className="mt-4 text-sm text-muted">
              Aucune commission n&apos;a encore son prix et celui de son objet : faites un scan complet à l&apos;hôtel des ventes avec NaowhForever,
              /reload, puis lancez l&apos;agent.
            </p>
          ) : (
            <>
              <p className="mt-4 text-sm">
                <span className="font-semibold text-gold">+{formatInteger(plan.reputation)} rép.</span> avec {formatInteger(plan.steps.length)} commission
                {plan.steps.length > 1 ? "s" : ""} :{" "}
                {plan.net < 0 ? (
                  <>
                    coût <Money copper={-plan.net} /> (≈ <Money copper={Math.round(-plan.net / plan.reputation)} /> le point)
                  </>
                ) : (
                  <>
                    rapporte <Money copper={plan.net} />
                  </>
                )}
                .{" "}
                {!plan.reached && (
                  <span className="text-warn">
                    Toutes les commissions au prix complet ne donnent que {formatInteger(plan.reputation)} rép. par jour : il faudra{" "}
                    {formatInteger(Math.ceil(plan.target / plan.reputation))} jours.
                  </span>
                )}
              </p>
              <div className="mt-3 flex flex-wrap items-start gap-x-6 gap-y-3">
                <AddToShopping lines={shoppingLines(plan.steps.map((step) => step.row))} label="Tout le plan dans la liste d'achats" />
                {choices.size > 0 && <TrackPlanForm writIds={plan.steps.map((step) => step.row.writ.id)} characters={[...choices.values()]} chosen={chosen} />}
                {tracking.size > 0 && (
                  <form action={untrackWritsAction}>
                    <button type="submit" className="pt-2 text-sm text-muted hover:text-danger hover:underline">
                      Retirer les {formatInteger(tracking.size)} commissions du suivi
                    </button>
                  </form>
                )}
              </div>
            </>
          )}
        </div>
        {plan.steps.length > 0 && <PlanZones rows={plan.steps.map((step) => step.row)} context={context} />}
      </section>

      <section aria-labelledby="writ-list-title" className="mt-10">
        <SectionTitle aside={`${formatInteger(shown.length)} sur ${formatInteger(rows.length)}`}>
          <span id="writ-list-title">Toutes les commissions</span>
        </SectionTitle>
        <nav aria-label="Rang" className="segmented mt-2 w-fit">
          {[{ value: "", label: "Tous" }, ...TIER_ORDER.map((tier) => ({ value: tier, label: TIER_LABELS[tier] }))].map(({ value, label }) => (
            <Link key={label} href={writsHref(params, { tier: value })} prefetch={false} scroll={false} aria-current={(filter.tier ?? "") === value ? "true" : undefined}>
              {label}
            </Link>
          ))}
        </nav>
        <FilterForm action="/writs" active={writFilterActive(filter)}>
          <KeptParams params={params} except={["q", "prof", "zone", "craft", "sort", "group"]} />
          <TextFilterInput name="q" label="Objet" value={filter.text.raw} placeholder="Tisse-ombre, potion…" />
          <SelectFilter
            name="prof"
            label="Métier"
            value={filter.profession ?? ""}
            all="Tous les métiers"
            options={Object.entries(PROFESSION_LABELS).map(([value, label]) => ({ value, label }))}
          />
          <SelectFilter name="zone" label="Zone de remise" value={filter.zone === null ? "" : String(filter.zone)} all="Toutes les zones" options={zones.map((zone) => ({ value: String(zone), label: zoneLabel(zone) }))} />
          <SelectFilter name="craft" label="Fabrication" value={filter.craftable ? "1" : ""} all="Toutes" options={[{ value: "1", label: "Je sais fabriquer" }]} />
          <SelectFilter name="sort" label="Tri" value={filter.sort === "cost" ? "" : filter.sort} all={WRIT_SORTS.cost} options={Object.entries(WRIT_SORTS).filter(([value]) => value !== "cost").map(([value, label]) => ({ value, label }))} />
          <SelectFilter name="group" label="Affichage" value={filter.group === "zone" ? "" : filter.group} all={WRIT_GROUPS.zone} options={[{ value: "none", label: WRIT_GROUPS.none }]} />
        </FilterForm>
        <div className="mt-4">
          {shown.length === 0 ? (
            <p className="panel p-5 text-sm text-muted">
              Aucune commission ne correspond.{" "}
              <Link href="/writs" prefetch={false} className="text-gold hover:underline">
                Tout afficher
              </Link>
            </p>
          ) : (
            <WritTable rows={shown} caption="Commissions d'artisan" grouped={filter.group === "zone"} context={context} />
          )}
        </div>
      </section>

      <Crates crates={crates} names={names} receipt={receipt} />

      <section aria-labelledby="writ-sources-title" className="mt-10 text-xs leading-relaxed text-muted">
        <h2 id="writ-sources-title" className="eyebrow">
          Sources et hypothèses
        </h2>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>
            Commissions, objets demandés, lieux de remise et caisses : addon{" "}
            <a href="https://github.com/emsw0rth/craftmanshelper" target="_blank" rel="noopener noreferrer" className="text-gold hover:underline">
              Craftman&apos;s Helper
            </a>{" "}
            (données de Wowhead et QuestieDB, état du 4 décembre 2026) ; noms français de Wowhead. Dix commissions n&apos;ont pas encore de lieu connu : le
            marqueur de quête l&apos;indique en jeu.
          </li>
          <li>
            Réputation par remise : {TIER_ORDER.map((tier) => `${TIER_LABELS[tier]} ${TIER_REPUTATION[tier]}`).join(", ")}, avant le talent d&apos;héritage
            Diplomate (+2 % par rang). Bourse de pièces moyenne : {TIER_ORDER.map((tier) => `${TIER_LABELS[tier]} ${formatMoneyText(TIER_POUCH[tier].average)}`).join(", ")}
            {" "}(Wowhead, 19 novembre 2026) ; son contenu varie d&apos;une bourse à l&apos;autre.
          </li>
          <li>
            Prix : « The Market » de NaowhForever, médiane pondérée par la quantité du dernier jour relevé dans la maison choisie (celle du
            dernier scan rapide si elle est plus récente), ou son plus bas prix sans médiane ; le marchand quand il vend moins cher. Un objet
            que NaowhForever n&apos;a pas relevé prend le prix d&apos;Auctionator (valeur de marché, sinon dernier prix vu). Le prix d&apos;une
            commission varie beaucoup d&apos;un jour à l&apos;autre : regardez le jour indiqué sous chaque prix. Commission de l&apos;hôtel des
            ventes non comptée à l&apos;achat. Une commission ou un objet déjà en sac est compté à son prix : vendu, il rapporterait autant.
          </li>
          <li>
            Plan du jour : les commissions au prix complet, les moins chères d&apos;abord, jusqu&apos;à la réputation voulue ; chacune une fois, car
            une commission se rend une fois par jour mais des commissions différentes ne se limitent pas. Suivre le plan crée une tâche
            journalière par commission dans la page Listes, à cocher ici ou là-bas.
          </li>
          <li>Une commission acceptée expire quelques heures plus tard (9 h relevées par Method) : ne l&apos;acceptez qu&apos;avec l&apos;objet en main.</li>
        </ul>
      </section>
    </>
  );
}

/** Plan du jour, zone par zone : chaque zone dans sa couleur, ses commissions dans l'ordre du coût. */
function PlanZones({ rows, context }: { rows: readonly WritRow[]; context: WritTableContext }) {
  return (
    <ol className="mt-4 grid grid-cols-1 gap-3 lg:grid-cols-2 2xl:grid-cols-3" aria-label="Plan du jour par zone">
      {groupWritRows(rows).map((group) => {
        const reputation = group.rows.reduce((total, row) => total + row.reputation, 0);
        const net = group.rows.reduce((total, row) => total + (row.net ?? 0), 0);
        return (
          <li key={group.zone ?? "inconnu"} className="panel writ-plan-zone p-4" data-zone-tone={zoneTone(group.zone) ?? undefined}>
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <h3 className="writ-zone-name">{group.zone === null ? "Lieu inconnu" : zoneLabel(group.zone)}</h3>
              <span className="text-xs text-muted">
                {formatInteger(group.rows.length)} commission{group.rows.length > 1 ? "s" : ""} · {formatInteger(reputation)} rép. · <Money copper={net} />
              </span>
            </div>
            <ul className="mt-2 divide-y divide-line">
              {group.rows.map((row) => (
                <li key={row.writ.id} className="writ-plan-step py-2.5 pl-3" data-craftable={row.craft ? "" : undefined}>
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1">
                      <ItemName itemKey={String(row.writ.item)} names={context.names} />
                      {row.writ.count > 1 && <span className="text-muted">× {formatInteger(row.writ.count)}</span>}
                      <TierBadge tier={row.writ.tier} />
                    </span>
                    <span className="font-semibold">
                      <CostPer100 copper={row.costPer100} /> <span className="text-xs font-normal text-muted">/ 100 rép.</span>
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                    <span>
                      Commission <Money copper={row.writPrice?.copper ?? null} />
                    </span>
                    <span>
                      {row.item?.source === "fabrication" ? "Fabrication" : "Objet"} <Money copper={row.item?.cost ?? null} />
                    </span>
                    <span>
                      Rapporte <Money copper={row.net} />
                    </span>
                  </div>
                  {row.craft && (
                    <p className="mt-1 text-xs">
                      <span className="text-ok">✓ Vous savez le fabriquer :</span> <Crafters crafters={row.craft.crafters} />
                    </p>
                  )}
                  <p className="mt-1 text-xs">
                    <TurnInPlace turnIn={row.turnIn} turnInKey={row.writ.turnIn} />
                  </p>
                  <WritTracking track={context.tracking.get(row.writ.id)} trackers={context.trackers} />
                </li>
              ))}
            </ul>
          </li>
        );
      })}
    </ol>
  );
}

/** D'où viennent les prix : la maison NaowhForever utilisée, au choix parmi les maisons relevées. */
function PriceSource({
  houses,
  house,
  economy,
  params,
  now,
}: {
  houses: readonly NaowhHouse[];
  house: NaowhHouse | null;
  economy: Awaited<ReturnType<typeof loadWritsPage>>["economy"];
  params: SearchParams;
  now: Date;
}) {
  if (!house) {
    return (
      <p className="mt-2 text-sm text-muted">
        Aucun prix NaowhForever reçu : prix d&apos;Auctionator.{" "}
        {economy && <MarketSource lastImport={economy.lastImport} lastDay={economy.market.lastDay} />}
      </p>
    );
  }
  return (
    <div className="mt-3 flex flex-wrap items-end justify-between gap-3 text-sm text-muted">
      <p>
        Prix « The Market » de NaowhForever (médiane du dernier jour relevé)
        {houses.length <= 1 && (
          <>
            , maison <span className="font-semibold text-text">{naowhHouseLabel(house)}</span>
          </>
        )}
        {house.scannedAt && <>, scan {formatRelative(house.scannedAt, now)}</>}. Objet absent du relevé : prix d&apos;Auctionator.
      </p>
      {houses.length > 1 && (
        <Form action="/writs" prefetch={false} scroll={false} className="flex flex-wrap items-end gap-2">
          <KeptParams params={params} except={["house"]} />
          <label className="block">
            <span className="eyebrow">Maison des prix</span>
            <select className="field mt-1.5 block" name="house" defaultValue={String(house.id)}>
              {houses.map((option) => (
                <option key={option.id} value={option.id}>
                  {naowhHouseLabel(option)}
                  {option.scannedAt ? ` · scan ${formatRelative(option.scannedAt, now)}` : ""}
                </option>
              ))}
            </select>
          </label>
          <button className="button" type="submit">
            Changer
          </button>
        </Form>
      )}
    </div>
  );
}

const formatMoneyText = (copper: number) => {
  const gold = Math.floor(copper / 10_000);
  const silver = Math.floor((copper % 10_000) / 100);
  const rest = copper % 100;
  return [gold > 0 && `${gold} po`, (gold > 0 || silver > 0) && `${silver} pa`, `${rest} pc`].filter(Boolean).join(" ");
};

/** Où acheter les reçus et rendre les caisses ; les commissions, elles, se rendent chez le client. */
function Places() {
  const camps = [
    {
      faction: "Alliance",
      name: "Administration commerciale d'Azeroth",
      place: "Les Carmines, aux Trois-Chemins",
      people: [
        { name: "Marcy Baker", role: "caisses détournées", x: 9.6, y: 71.0 },
        { name: "Dianne Padeloup", role: "faux reçus (15 faveurs, dès Amical)", x: 9.0, y: 76.6 },
      ],
    },
    {
      faction: "Horde",
      name: "Transports logistiques de Durotar",
      place: "Les Tarides, près de la Croisée",
      people: [
        { name: "Dokimi", role: "caisses détournées", x: 50.0, y: 29.2 },
        { name: "Kurvelk Sabot-d'Ombre", role: "faux reçus (15 faveurs, dès Amical)", x: 49.8, y: 30.0 },
      ],
    },
  ];
  return (
    <section aria-labelledby="writ-places-title" className="mt-8">
      <SectionTitle>
        <span id="writ-places-title">Où aller</span>
      </SectionTitle>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <div className="panel p-4 text-sm">
          <h3 className="font-semibold text-gold">Les commissions</h3>
          <p className="mt-1.5 text-muted">
            Butin des monstres et des coffres partout en Azeroth, ou à l&apos;hôtel des ventes. Chacune se rend au client indiqué dans le tableau,
            avec l&apos;objet demandé, sans avoir le métier : {TIER_ORDER.map((tier) => `${TIER_LABELS[tier]} ${TIER_REPUTATION[tier]} rép.`).join(", ")}
          </p>
        </div>
        {camps.map((camp) => (
          <div key={camp.faction} className="panel p-4 text-sm">
            <h3 className="font-semibold text-gold">
              {camp.name} <span className="badge" data-faction={camp.faction}>{camp.faction}</span>
            </h3>
            <p className="mt-1 text-muted">{camp.place}</p>
            <ul className="mt-1.5 space-y-0.5">
              {camp.people.map((person) => (
                <li key={person.name}>
                  <span className="font-semibold">{person.name}</span> <span className="text-muted">· {person.role} ·</span>{" "}
                  <span className="tabular-nums text-muted">
                    {coordinate.format(person.x)} {coordinate.format(person.y)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}

/**
 * Réputation de vos personnages auprès de la faction. Palier suivant : les commissions les moins chères qui
 * le donnent (en un jour si elles suffisent) ; Exalté : au rythme du plan du jour.
 */
function Standings({ standings, plan, rows }: { standings: readonly WritStanding[]; plan: DailyPlan; rows: readonly WritRow[] }) {
  return (
    <section aria-labelledby="writ-standings-title" className="mt-10">
      <SectionTitle aside={plan.steps.length > 0 ? `Exalté estimé au rythme du plan du jour : ${formatInteger(plan.reputation)} rép. par jour` : undefined}>
        <span id="writ-standings-title">Vos personnages</span>
      </SectionTitle>
      <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
        {standings.map(({ character, faction, value }) => {
          const standing = value === null ? null : standingOf(value);
          const exalted = standing ? goalEstimate(standing.toExalted, plan) : null;
          const nextPlan = standing?.next ? goalPlan(rows, standing.next.missing) : null;
          const nextLate = nextPlan && !nextPlan.reached ? goalEstimate(nextPlan.target, nextPlan) : null;
          return (
            <li key={`${character.id}-${faction}`} className="panel p-4" data-class={classKey(character.class)}>
              <div className="flex items-baseline justify-between gap-2 text-sm">
                <Link href={`/characters/${character.id}`} prefetch={false} className="truncate font-semibold class-text hover:underline">
                  {character.name}
                </Link>
                <span className="whitespace-nowrap text-muted">{standing?.label ?? "Palier inconnu"}</span>
              </div>
              <Meter value={value} max={42_000} label={`${faction} pour ${character.name}`} tone="gold" />
              {standing && (
                <ul className="mt-2 space-y-0.5 text-xs text-muted">
                  {standing.next && (
                    <li>
                      {standing.next.label} dans {formatInteger(standing.next.missing)} rép.
                      {nextPlan && nextPlan.steps.length > 0 && nextPlan.reached && (
                        <>
                          {" "}
                          · aujourd&apos;hui avec {formatInteger(nextPlan.steps.length)} commission{nextPlan.steps.length > 1 ? "s" : ""} ·{" "}
                          <Money copper={nextPlan.net} />
                        </>
                      )}
                      {nextLate && nextLate.days > 0 && (
                        <>
                          {" "}
                          · ≈ {formatInteger(nextLate.days)} j · <Money copper={nextLate.net} />
                        </>
                      )}
                    </li>
                  )}
                  {standing.toExalted > 0 && standing.next?.label !== "Exalté" && (
                    <li>
                      Exalté dans {formatInteger(standing.toExalted)} rép.
                      {exalted && exalted.days > 0 && (
                        <>
                          {" "}
                          · ≈ {formatInteger(exalted.days)} j · <Money copper={exalted.net} />
                        </>
                      )}
                    </li>
                  )}
                  <li className="text-faint">{faction} · {formatPercent(value! / 42_000)} du chemin vers Exalté</li>
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Caisses détournées : faveur marchande au meilleur prix, et la réputation qu'elle achète en faux reçus. */
function Crates({ crates, names, receipt }: { crates: readonly CrateRow[]; names: Parameters<typeof ItemName>[0]["names"]; receipt: ReturnType<typeof receiptRoute> }) {
  const sorted = [...crates].sort((a, b) => (a.perFavor ?? Infinity) - (b.perFavor ?? Infinity) || a.crate.id - b.crate.id);
  return (
    <section aria-labelledby="writ-crates-title" className="mt-10">
      <SectionTitle aside="La faveur marchande achète les recettes de la faction et les faux reçus">
        <span id="writ-crates-title">Caisses détournées et faux reçus</span>
      </SectionTitle>
      <p className="mb-3 max-w-3xl text-sm text-muted">
        Une caisse détournée (butin ou hôtel des ventes) se remplit d&apos;une seule des livraisons proposées, puis se rend au camp contre de la
        faveur marchande et un peu d&apos;argent. Dès Amical, le scribe du camp vend un faux reçu de livraison pour {RECEIPT.favor} faveurs : posé sur
        une caisse vide, il rapporte {RECEIPT.reputation} réputation à la remise.
        {receipt && (
          <>
            {" "}
            Au meilleur prix de la faveur (<Money copper={Math.round(receipt.perFavor)} /> via {itemLabel(names, String(receipt.favorFrom.crate.id))}) et avec
            une caisse vide à <Money copper={receipt.empty} />, 100 réputation coûtent <Money copper={receipt.costPer100} />.
          </>
        )}
      </p>
      <ScrollRegion className="overflow-x-auto" label="Caisses détournées">
        <table className="data-table min-w-[1000px]">
          <caption className="sr-only">Caisses détournées</caption>
          <thead>
            <tr>
              <th scope="col">Caisse</th>
              <th scope="col">Caisse vide à l&apos;HV</th>
              <th scope="col">Remplissage le moins cher</th>
              <th scope="col" className="num">
                Faveur
              </th>
              <th scope="col" className="num">
                Argent rendu
              </th>
              <th scope="col" className="num">
                Coût net
              </th>
              <th scope="col" className="num">
                Coût / faveur
              </th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((row) => (
              <tr key={row.crate.id}>
                <th scope="row" className="min-w-[15rem]">
                  <ItemName itemKey={String(row.crate.id)} names={names} />
                  <span className="mt-0.5 block text-xs text-muted">
                    {CRATE_LEVEL_LABELS[row.crate.level - 1]}
                    {row.crate.crafted && " · matériaux fabriqués"}
                  </span>
                </th>
                <td>
                  <Money copper={row.empty?.copper ?? null} />
                </td>
                <td className="min-w-[16rem]">
                  {row.fill ? (
                    <span className="flex flex-wrap items-baseline gap-x-1.5">
                      <span className="tabular-nums text-muted">{formatInteger(row.fill.count)} ×</span>
                      <ItemName itemKey={String(row.fill.itemId)} names={names} />
                      <Money copper={Math.round(row.fill.cost)} />
                    </span>
                  ) : (
                    <span className="text-faint">Aucun prix</span>
                  )}
                  <details className="mt-1 text-xs">
                    <summary className="cursor-pointer text-muted hover:text-gold">{row.bundles.length} livraisons possibles</summary>
                    <ul className="mt-1 space-y-1">
                      {row.bundles.map((bundle) => (
                        <li key={bundle.itemId} className="flex flex-wrap items-baseline gap-x-1.5">
                          <span className="tabular-nums text-muted">{formatInteger(bundle.count)} ×</span>
                          <ItemName itemKey={String(bundle.itemId)} names={names} />
                          <Money copper={bundle.cost === null ? null : Math.round(bundle.cost)} />
                        </li>
                      ))}
                    </ul>
                  </details>
                </td>
                <td className="num tabular-nums">{formatInteger(row.favor)}</td>
                <td className="num">
                  <Money copper={row.silver} />
                </td>
                <td className="num">
                  <Money copper={row.net} />
                </td>
                <td className="num font-semibold">
                  <Money copper={row.perFavor === null ? null : Math.round(row.perFavor)} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollRegion>
    </section>
  );
}
