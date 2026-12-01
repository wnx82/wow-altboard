import type { Metadata } from "next";
import Link from "next/link";
import { ColumnChart } from "@/components/column-chart";
import { ScrollRegion } from "@/components/scroll-region";
import { EmptyState, Money, PageHeader, ProfessionIcon, SectionTitle, StatTile } from "@/components/ui";
import { getDatabase } from "@/db/client";
import { requireSession } from "@/lib/auth/session";
import { listCharacters } from "@/lib/dashboard/queries";
import { loadEconomy } from "@/lib/economy/load";
import { formatDay, formatPercent, formatShortDay, marketParam, marketQuery } from "@/lib/economy/view";
import { loadCooldownBoard } from "@/lib/professions/board";
import { DEFAULT_ENGINE_OPTIONS } from "@/lib/professions/engine";
import { readStatsPeriod, STATS_PERIODS } from "@/lib/professions/period";
import { loadCooldownStats, type PairStats, type UseTotals } from "@/lib/professions/stats";
import { brusselsDay, classKey, formatDurationToMinute, formatInteger, formatMoney } from "@/lib/wow/format";
import { ProductionTabs } from "../tabs";

export const metadata: Metadata = { title: "Statistiques de production" };

type Aggregate = UseTotals & { key: string; label: React.ReactNode; possible: number; counted: number; forgotten: number };

export default async function ProductionStatsPage({ searchParams }: PageProps<"/production/stats">) {
  await requireSession();
  const params = await searchParams;
  const db = getDatabase();
  const now = new Date();
  const period = readStatsPeriod(params, now);
  const marketId = marketParam(params.market) ?? null;
  const characters = await listCharacters(db);
  const [board, economy] = await Promise.all([
    loadCooldownBoard(db, characters, now, DEFAULT_ENGINE_OPTIONS, marketId),
    loadEconomy(db, { marketId: marketId ?? undefined, now }),
  ]);
  const stats = await loadCooldownStats(db, characters, board.groups, economy, period, now);
  const { summary, ranks, sales } = stats;
  const query = economy ? marketQuery(economy.market, economy.markets) : "";
  const market = query ? query.slice(1) : "";
  const byId = new Map(characters.map((character) => [character.id, character]));
  const groups = new Map(board.groups.map((group) => [group.key, group]));
  const professionName = (skillLine: number | null) => (skillLine === null ? "Métier inconnu" : (economy?.professions.get(skillLine) ?? `Métier ${skillLine}`));
  const periodHref = (key: string) => `/production/stats?period=${key}${market ? `&${market}` : ""}`;

  const possible = summary.pairs.reduce((total, pair) => total + (pair.possible ?? 0), 0);
  const counted = summary.pairs.reduce((total, pair) => total + (pair.possible === null ? 0 : pair.uses), 0);
  const forgotten = summary.pairs.reduce((total, pair) => total + (pair.forgotten ?? 0), 0);
  const idle = summary.pairs.some((pair) => pair.idleSeconds !== null) ? summary.pairs.reduce((total, pair) => total + (pair.idleSeconds ?? 0), 0) : null;

  const aggregate = (keyOf: (pair: PairStats) => string, labelOf: (pair: PairStats) => React.ReactNode): Aggregate[] => {
    const rows = new Map<string, Aggregate>();
    for (const pair of summary.pairs) {
      const key = keyOf(pair);
      const row = rows.get(key) ?? { key, label: labelOf(pair), uses: 0, quantity: 0, value: 0, cost: 0, profit: 0, unpriced: 0, possible: 0, counted: 0, forgotten: 0 };
      row.uses += pair.uses;
      row.quantity += pair.quantity;
      row.value += pair.value;
      row.cost += pair.cost;
      row.profit += pair.profit;
      row.unpriced += pair.unpriced;
      if (pair.possible !== null) {
        row.possible += pair.possible;
        row.counted += pair.uses;
      }
      row.forgotten += pair.forgotten ?? 0;
      rows.set(key, row);
    }
    return [...rows.values()].sort((a, b) => b.uses - a.uses || b.value - a.value);
  };
  const byAccount = aggregate(
    (pair) => String(byId.get(pair.characterId)?.account.id ?? 0),
    (pair) => byId.get(pair.characterId)?.account.label ?? "Compte inconnu",
  );
  const byProfession = aggregate(
    (pair) => String(groups.get(pair.groupKey)?.skillLine ?? "none"),
    (pair) => {
      const skillLine = groups.get(pair.groupKey)?.skillLine ?? null;
      return (
        <span className="flex items-center gap-1.5">
          <ProfessionIcon skillLine={skillLine} size={18} />
          {professionName(skillLine)}
        </span>
      );
    },
  );
  const byGroup = aggregate(
    (pair) => pair.groupKey,
    (pair) => groups.get(pair.groupKey)?.label ?? "Cooldown inconnu",
  );
  const pairs = [...summary.pairs].sort((a, b) => b.uses - a.uses || (b.forgotten ?? 0) - (a.forgotten ?? 0));
  const today = brusselsDay(now);

  return (
    <>
      <PageHeader art="forge" section="economy" title="Statistiques de production">
        Utilisations des cooldowns de métier relevées par Craft Tracker, {period.label}. Seules ces utilisations sont connues : Craft Tracker ne relève pas
        les autres crafts. Une utilisation est datée du fichier qui l&apos;a révélée (jour de Bruxelles). Valeurs au prix actuel
        {economy ? ` (${economy.market.label}, relevé du ${formatDay(economy.lastImport?.lastDay ?? null)})` : ", aucun prix reçu"}.
      </PageHeader>
      <ProductionTabs current="stats" query={query} />

      <nav aria-label="Période" className="mt-5 flex flex-wrap items-end gap-2">
        {STATS_PERIODS.map((entry) => (
          <Link key={entry.key} href={periodHref(entry.key)} prefetch={false} className="button" aria-current={!period.custom && period.key === entry.key ? "true" : undefined}>
            {entry.label}
          </Link>
        ))}
        <form action="/production/stats" className="flex flex-wrap items-end gap-2">
          <label className="text-xs text-muted">
            Du
            <input className="field mt-1 block w-auto" type="date" name="from" defaultValue={period.fromDay} max={today} required />
          </label>
          <label className="text-xs text-muted">
            au
            <input className="field mt-1 block w-auto" type="date" name="to" defaultValue={period.toDay} max={today} required />
          </label>
          {economy && query && <input type="hidden" name="market" value={economy.market.id} />}
          <button type="submit" className="button" aria-current={period.custom ? "true" : undefined}>
            Période libre
          </button>
        </form>
      </nav>

      <section aria-label="En bref" className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatTile label="Cooldowns lancés" value={formatInteger(summary.totals.uses)} hint={period.label} />
        <StatTile label="Quantité produite" value={formatInteger(summary.totals.quantity)} hint={summary.totals.unpriced > 0 ? `${summary.totals.unpriced} sans prix ou recette` : "objets"} />
        <StatTile label="Valeur produite" value={<Money copper={summary.totals.uses === summary.totals.unpriced ? null : Math.round(summary.totals.value)} />} hint="au prix actuel, avant commission" />
        <StatTile label="Bénéfice potentiel" value={<Money copper={summary.totals.uses === summary.totals.unpriced ? null : Math.round(summary.totals.profit)} />} hint={<>composants : {formatMoney(Math.round(summary.totals.cost))}</>} />
        <StatTile label="Taux d'utilisation" value={possible === 0 ? "—" : formatPercent(counted / possible)} hint={possible === 0 ? "aucun cycle encore mesuré" : `${counted} sur ${possible} possibles`} />
        <StatTile label="Cooldowns oubliés" value={possible === 0 ? "—" : formatInteger(forgotten)} hint="plus d'un jour disponibles sans relance" tone={forgotten > 0 ? "warn" : undefined} />
        <StatTile label="Inactivité cumulée" value={idle === null ? "—" : formatDurationToMinute(idle)} hint="estimation au cycle observé" />
        <StatTile label="Ventes relevées" value={<Money copper={sales.sales === 0 ? null : sales.net} />} hint={`${sales.sales} vente${sales.sales > 1 ? "s" : ""}, commission déduite`} />
      </section>

      {summary.totals.uses === 0 && summary.pairs.length === 0 ? (
        <div className="mt-6">
          <EmptyState title="Aucune utilisation relevée" action={{ href: "/production", label: "Plan du jour" }}>
            Une utilisation est comptée quand un fichier Craft Tracker donne une nouvelle fin de recharge. Ouvrez la fenêtre du métier après chaque cooldown
            lancé, puis /reload ou déconnectez-vous.
          </EmptyState>
        </div>
      ) : (
        <>
          <section aria-label="Graphiques" className="mt-8 grid gap-6 xl:grid-cols-2">
            <ColumnChart
              title="Cooldowns lancés par jour"
              note="jour de Bruxelles du fichier qui a révélé l'utilisation ; colonne atténuée : aujourd'hui"
              series="xp"
              scale="count"
              columns={summary.days.map((day) => ({
                key: day.day,
                axisLabel: formatShortDay(day.day),
                value: day.uses,
                valueLabel: formatInteger(day.uses),
                partial: day.day === today,
                ariaLabel: `${formatDay(day.day)} : ${day.uses} cooldown${day.uses > 1 ? "s" : ""}`,
                tooltip: [`${day.uses} cooldown${day.uses > 1 ? "s" : ""}`, formatDay(day.day)],
              }))}
            />
            <ColumnChart
              title="Valeur produite par jour"
              note="au prix actuel du marché, avant commission"
              series="gold"
              scale="money"
              columns={summary.days.map((day) => ({
                key: day.day,
                axisLabel: formatShortDay(day.day),
                value: Math.round(day.value),
                valueLabel: formatMoney(Math.round(day.value)),
                partial: day.day === today,
                ariaLabel: `${formatDay(day.day)} : ${formatMoney(Math.round(day.value))}`,
                tooltip: [formatMoney(Math.round(day.value)), formatDay(day.day)],
              }))}
            />
          </section>

          <div className="mt-10 grid gap-6 xl:grid-cols-3">
            <AggregateTable id="par-compte" title="Par compte" rows={byAccount} />
            <AggregateTable id="par-metier" title="Par métier" rows={byProfession} />
            <AggregateTable id="par-cooldown" title="Par cooldown" rows={byGroup} />
          </div>

          <section aria-labelledby="detail" className="mt-10">
            <SectionTitle aside={`${pairs.length} ligne${pairs.length > 1 ? "s" : ""}`}>
              <span id="detail">Par personnage et par cooldown</span>
            </SectionTitle>
            <ScrollRegion className="panel overflow-x-auto" label="Détail par personnage et par cooldown">
              <table className="data-table">
                <caption className="sr-only">Utilisations, taux, inactivité et valeur par personnage et par cooldown, {period.label}.</caption>
                <thead>
                  <tr>
                    <th scope="col">Personnage</th>
                    <th scope="col">Cooldown</th>
                    <th scope="col" className="num">
                      Lancés
                    </th>
                    <th scope="col" className="num">
                      Taux
                    </th>
                    <th scope="col" className="num">
                      Oubliés
                    </th>
                    <th scope="col" className="num">
                      Inactivité
                    </th>
                    <th scope="col" className="num">
                      Quantité
                    </th>
                    <th scope="col" className="num">
                      Valeur
                    </th>
                    <th scope="col" className="num">
                      Bénéfice
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {pairs.map((pair) => {
                    const character = byId.get(pair.characterId);
                    return (
                      <tr key={`${pair.characterId}:${pair.groupKey}`}>
                        <th scope="row" data-class={classKey(character?.class ?? null)}>
                          <Link href={`/characters/${pair.characterId}`} prefetch={false} className="class-text font-semibold hover:underline">
                            {character?.name ?? "Personnage inconnu"}
                          </Link>
                          <span className="block text-xs text-muted">{character?.account.label}</span>
                        </th>
                        <td>{groups.get(pair.groupKey)?.label ?? "Cooldown inconnu"}</td>
                        <td className="num">{formatInteger(pair.uses)}</td>
                        <td className="num" title={pair.possible === null ? "cycle pas encore mesuré" : `${pair.uses} sur ${pair.possible} possibles`}>
                          {formatPercent(pair.utilization)}
                        </td>
                        <td className="num">{pair.forgotten === null ? "—" : formatInteger(pair.forgotten)}</td>
                        <td className="num">{pair.idleSeconds === null ? "—" : formatDurationToMinute(pair.idleSeconds)}</td>
                        <td className="num">{formatInteger(pair.quantity)}</td>
                        <td className="num">
                          <Money copper={pair.uses === pair.unpriced ? null : Math.round(pair.value)} />
                        </td>
                        <td className="num">
                          <Money copper={pair.uses === pair.unpriced ? null : Math.round(pair.profit)} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </ScrollRegion>
          </section>
        </>
      )}

      <section aria-labelledby="rangs" className="mt-10">
        <SectionTitle aside={period.label}>
          <span id="rangs">Évolution des métiers</span>
        </SectionTitle>
        {ranks.length === 0 ? (
          <p className="panel px-5 py-4 text-sm text-muted">
            Aucun rang de métier n&apos;a changé {period.label}, ou aucun relevé AltBoard n&apos;est antérieur à la période.
          </p>
        ) : (
          <ScrollRegion className="panel overflow-x-auto" label="Évolution des métiers">
            <table className="data-table">
              <caption className="sr-only">Rangs de métier au début de la période et aujourd&apos;hui.</caption>
              <thead>
                <tr>
                  <th scope="col">Personnage</th>
                  <th scope="col">Métier</th>
                  <th scope="col" className="num">
                    Avant
                  </th>
                  <th scope="col" className="num">
                    Aujourd&apos;hui
                  </th>
                  <th scope="col" className="num">
                    Gain
                  </th>
                </tr>
              </thead>
              <tbody>
                {ranks.map((change) => {
                  const character = byId.get(change.characterId);
                  return (
                    <tr key={`${change.characterId}:${change.skillLine}`}>
                      <th scope="row" data-class={classKey(character?.class ?? null)}>
                        <Link href={`/characters/${change.characterId}`} prefetch={false} className="class-text font-semibold hover:underline">
                          {character?.name}
                        </Link>
                      </th>
                      <td>
                        <span className="flex items-center gap-1.5">
                          <ProfessionIcon skillLine={change.skillLine} size={18} />
                          {change.name}
                        </span>
                      </td>
                      <td className="num">{change.before ?? "non appris"}</td>
                      <td className="num">
                        {change.after ?? "—"} / {change.maxRank ?? "—"}
                      </td>
                      <td className="num">{change.after !== null ? `+${change.after - (change.before ?? 0)}` : "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </ScrollRegion>
        )}
      </section>

      <p className="mt-10 text-xs text-faint">
        Taux d&apos;utilisation : cooldowns lancés sur le nombre de cycles écoulés depuis le premier relevé du cooldown, au cycle observé (le plus court
        intervalle entre deux utilisations d&apos;un même personnage) ; vide tant qu&apos;aucun cycle n&apos;est mesuré. Inactivité : temps où le cooldown
        était disponible sans être relancé, estimé au même cycle. Ventes relevées : ventes d&apos;objets que produisent vos recettes à cooldown, tirées du
        journal d&apos;EZAuctioneer, commission déduite ({sales.quantity} objet{sales.quantity > 1 ? "s" : ""}, {sales.items} sorte
        {sales.items > 1 ? "s" : ""}) ; rien ne prouve qu&apos;ils sortent de vos crafts. Le bénéfice réellement réalisé n&apos;est donc pas vérifiable : seules
        ces ventes le sont.
      </p>
    </>
  );
}

function AggregateTable({ id, title, rows }: { id: string; title: string; rows: Aggregate[] }) {
  return (
    <section aria-labelledby={id}>
      <SectionTitle>
        <span id={id}>{title}</span>
      </SectionTitle>
      <ScrollRegion className="panel overflow-x-auto" label={title}>
        <table className="data-table">
          <caption className="sr-only">{title} : cooldowns lancés, taux d&apos;utilisation et valeur produite.</caption>
          <thead>
            <tr>
              <th scope="col">{title.replace("Par ", "")}</th>
              <th scope="col" className="num">
                Lancés
              </th>
              <th scope="col" className="num">
                Taux
              </th>
              <th scope="col" className="num">
                Valeur
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.key}>
                <th scope="row">{row.label}</th>
                <td className="num">{formatInteger(row.uses)}</td>
                <td className="num">{row.possible === 0 ? "—" : formatPercent(row.counted / row.possible)}</td>
                <td className="num">
                  <Money copper={row.uses === row.unpriced ? null : Math.round(row.value)} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollRegion>
    </section>
  );
}
