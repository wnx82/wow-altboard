import type { Metadata } from "next";
import Link from "next/link";
import { ItemName, MarketSource } from "@/components/economy";
import { FilterForm, SelectFilter, TextFilterInput } from "@/components/filter-form";
import { ScrollRegion } from "@/components/scroll-region";
import { Meter, Money, PageHeader, SectionTitle, StatTile } from "@/components/ui";
import { getDatabase } from "@/db/client";
import { requireSession } from "@/lib/auth/session";
import { itemLabel } from "@/lib/economy/load";
import { naowhHouseLabel, type NaowhHouse } from "@/lib/economy/naowh";
import { formatPercent } from "@/lib/economy/view";
import { classKey, formatDateTime, formatInteger } from "@/lib/wow/format";
import {
  CRATE_LEVEL_LABELS,
  dailyPlan,
  goalEstimate,
  PROFESSION_LABELS,
  RECEIPT,
  receiptRoute,
  standingOf,
  TIER_LABELS,
  TIER_ORDER,
  TIER_POUCH,
  TIER_REPUTATION,
  type CrateRow,
  type DailyPlan,
} from "@/lib/writs/analysis";
import { loadWritsPage, type WritStanding } from "@/lib/writs/load";
import { filterWritRows, readWritFilter, sortWritRows, writFilterActive, WRIT_GROUPS, WRIT_SORTS, zoneLabel, zoneTone } from "@/lib/writs/view";
import { CostPer100, Crafters, TierBadge, TurnInPlace, WritTable } from "./writ-table";

export const metadata: Metadata = { title: "Commissions" };

/** Commissions comptées dans le plan du jour : les moins chères, chacune une fois. */
const PLAN_SIZE = 10;
const coordinate = new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export default async function WritsPage({ searchParams }: PageProps<"/writs">) {
  await requireSession();
  const filter = readWritFilter(await searchParams);
  const { economy, houses, house, rows, crates, standings, names } = await loadWritsPage(getDatabase(), new Date(), { houseId: filter.house });
  const nameOf = (itemId: number) => itemLabel(names, String(itemId));

  const shown = sortWritRows(filterWritRows(rows, filter, nameOf), filter.sort, zoneLabel);
  const plan = dailyPlan(rows, PLAN_SIZE);
  const receipt = receiptRoute(crates);
  const priced = rows.filter((row) => row.costPer100 !== null);
  const craftable = rows.filter((row) => row.craft !== null);
  const free = priced.filter((row) => row.costPer100! <= 0);
  const cheapest = plan.steps[0]?.row ?? null;
  const zones = [...new Set(rows.flatMap((row) => (row.turnIn ? [row.turnIn.zone] : [])))].sort((a, b) => zoneLabel(a).localeCompare(zoneLabel(b), "fr"));

  return (
    <>
      <PageHeader art="road" section="economy" title="Commissions d'artisan">
        Les quêtes de réputation de l&apos;Administration commerciale d&apos;Azeroth (Alliance) et des Transports logistiques de Durotar
        (Horde) sur WoW Forever : une commission lance une quête journalière, à rendre une fois par jour et par personnage chez le client
        indiqué, avec l&apos;objet demandé. Le coût compte la commission et l&apos;objet au prix « The Market » de NaowhForever (ou les
        composants, si un personnage sait le fabriquer), moins la bourse de pièces moyenne reçue à la remise.
      </PageHeader>
      <PriceSource houses={houses} house={house} economy={economy} />

      <section aria-label="Chiffres clés" className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile
          label="Moins chère"
          value={cheapest ? <CostPer100 copper={cheapest.costPer100} /> : "—"}
          hint={cheapest ? `pour 100 rép. : ${nameOf(cheapest.writ.item)} (${TIER_LABELS[cheapest.writ.tier]})` : "Aucune commission au prix complet"}
          tone={cheapest && cheapest.costPer100! <= 0 ? "ok" : undefined}
        />
        <StatTile
          label={`Plan du jour (${plan.steps.length})`}
          value={plan.steps.length > 0 ? <Money copper={plan.net} /> : "—"}
          hint={plan.steps.length > 0 ? `net pour ${formatInteger(plan.reputation)} réputation, par personnage et par jour` : undefined}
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

      {standings.length > 0 && <Standings standings={standings} plan={plan} />}

      <section aria-labelledby="writ-plan-title" className="mt-10">
        <SectionTitle aside={`${formatInteger(priced.length)} commissions sur ${formatInteger(rows.length)} au prix complet · ${formatInteger(free.length)} qui rapportent`}>
          <span id="writ-plan-title">Les {PLAN_SIZE} moins chères</span>
        </SectionTitle>
        {plan.steps.length === 0 ? (
          <p className="panel p-5 text-sm text-muted">
            Aucune commission n&apos;a encore son prix et celui de son objet : faites un scan complet à l&apos;hôtel des ventes avec Auctionator, /reload, puis
            lancez l&apos;agent.
          </p>
        ) : (
          <ol className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {plan.steps.map(({ row, reputation, net }, index) => (
              <li key={row.writ.id} className="panel writ-plan-step p-4" data-craftable={row.craft ? "" : undefined} data-zone-tone={zoneTone(row.turnIn?.zone) ?? undefined}>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="flex min-w-0 items-baseline gap-2">
                    <span className="tabular-nums text-faint">{index + 1}.</span>
                    <ItemName itemKey={String(row.writ.item)} names={names} />
                  </span>
                  <span className="font-semibold">
                    <CostPer100 copper={row.costPer100} /> <span className="text-xs font-normal text-muted">/ 100 rép.</span>
                  </span>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                  <TierBadge tier={row.writ.tier} />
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
                  <p className="mt-1.5 text-xs">
                    <span className="text-ok">✓ Vous savez le fabriquer :</span> <Crafters crafters={row.craft.crafters} />
                  </p>
                )}
                <p className="mt-1.5 text-xs">
                  <TurnInPlace turnIn={row.turnIn} turnInKey={row.writ.turnIn} />
                </p>
                <p className="mt-1.5 text-xs text-faint">
                  Cumul : {formatInteger(reputation)} rép. · <Money copper={net} />
                </p>
              </li>
            ))}
          </ol>
        )}
      </section>

      <section aria-labelledby="writ-list-title" className="mt-10">
        <SectionTitle aside={`${formatInteger(shown.length)} sur ${formatInteger(rows.length)}`}>
          <span id="writ-list-title">Toutes les commissions</span>
        </SectionTitle>
        <FilterForm action="/writs" active={writFilterActive(filter)}>
          {house && filter.house !== null && <input type="hidden" name="house" value={house.id} />}
          <TextFilterInput name="q" label="Objet" value={filter.text.raw} placeholder="Tisse-ombre, potion…" />
          <SelectFilter name="tier" label="Rang" value={filter.tier ?? ""} all="Tous les rangs" options={TIER_ORDER.map((tier) => ({ value: tier, label: TIER_LABELS[tier] }))} />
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
            <WritTable rows={shown} names={names} caption="Commissions d'artisan" grouped={filter.group === "zone"} />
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
          <li>Une commission acceptée expire quelques heures plus tard (9 h relevées par Method) : ne l&apos;acceptez qu&apos;avec l&apos;objet en main.</li>
        </ul>
      </section>
    </>
  );
}

/** D'où viennent les prix : la maison NaowhForever utilisée, et les autres maisons relevées à choisir. */
function PriceSource({ houses, house, economy }: { houses: readonly NaowhHouse[]; house: NaowhHouse | null; economy: Awaited<ReturnType<typeof loadWritsPage>>["economy"] }) {
  if (!house) {
    return (
      <p className="mt-2 text-sm text-muted">
        Aucun prix NaowhForever reçu : prix d&apos;Auctionator.{" "}
        {economy && <MarketSource lastImport={economy.lastImport} lastDay={economy.market.lastDay} />}
      </p>
    );
  }
  return (
    <div className="mt-2 text-sm text-muted">
      <p>
        Prix « The Market » de NaowhForever (médiane du dernier jour relevé), maison <span className="font-semibold text-text">{naowhHouseLabel(house)}</span>
        {house.scannedAt && <>, dernier scan le {formatDateTime(house.scannedAt)}</>}. Objet absent de ce relevé : prix d&apos;Auctionator.
      </p>
      {houses.length > 1 && (
        <nav aria-label="Maison des prix" className="mt-1.5 flex flex-wrap items-center gap-2">
          <span className="eyebrow">Autre maison</span>
          {houses
            .filter((other) => other.id !== house.id)
            .map((other) => (
              <Link key={other.id} href={`/writs?house=${other.id}`} prefetch={false} scroll={false} className="badge hover:text-gold">
                {naowhHouseLabel(other)}
                {other.scannedAt && <span className="text-faint"> · {formatDateTime(other.scannedAt)}</span>}
              </Link>
            ))}
        </nav>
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

/** Réputation de vos personnages auprès de la faction, et le chemin jusqu'au palier suivant et à Exalté. */
function Standings({ standings, plan }: { standings: readonly WritStanding[]; plan: DailyPlan }) {
  return (
    <section aria-labelledby="writ-standings-title" className="mt-10">
      <SectionTitle aside={plan.steps.length > 0 ? `Estimation au rythme des ${plan.steps.length} moins chères par jour` : undefined}>
        <span id="writ-standings-title">Vos personnages</span>
      </SectionTitle>
      <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
        {standings.map(({ character, faction, value }) => {
          const standing = value === null ? null : standingOf(value);
          const exalted = standing ? goalEstimate(standing.toExalted, plan) : null;
          const next = standing?.next ? goalEstimate(standing.next.missing, plan) : null;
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
                      {next && next.days > 0 && (
                        <>
                          {" "}
                          · ≈ {formatInteger(next.days)} j · <Money copper={next.net} />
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
