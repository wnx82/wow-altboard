import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { ArtBackdrop } from "@/components/art-backdrop";
import { ChampionPodium } from "@/components/champion-podium";
import { CooldownBoard, type ProfessionCount } from "@/components/cooldown-board";
import { CharacterBrowser } from "@/components/character-browser";
import { Confidence, ItemName, OwnedStock } from "@/components/economy";
import { ServerStatusChips, ServerStatusTiles } from "@/components/server-status";
import { TrendChart, type TrendPoint } from "@/components/trend-chart";
import { Money, StatTile } from "@/components/ui";
import { WatchListPanel, type WatchAlert } from "@/components/watch-list";
import { WatchedCooldownsPanel } from "@/components/watched-cooldowns";
import { getDatabase } from "@/db/client";
import { requireSession } from "@/lib/auth/session";
import { pickChampions } from "@/lib/dashboard/champions";
import { buildGoldHistory, GOLD_HISTORY_DAYS } from "@/lib/dashboard/gold-history";
import { getOverview, listCharacters, listMoneySnapshots } from "@/lib/dashboard/queries";
import { readViewPrefs } from "@/lib/dashboard/view-prefs";
import { buildWatchList, loadWatchFacts, loadWatchMachines } from "@/lib/dashboard/watch";
import { listAlerts } from "@/lib/economy/alerts";
import { loadItemNames } from "@/lib/economy/item-names";
import { itemLabel, itemQuality } from "@/lib/economy/load";
import { KIND_LABELS } from "@/lib/economy/opportunities";
import { latestOpportunities } from "@/lib/economy/runs";
import { loadCooldownBoard } from "@/lib/professions/board";
import { loadWatchedPanel } from "@/lib/professions/watched-view";
import { formatCopperShort, formatDay, itemHref } from "@/lib/economy/view";
import { isConfigured } from "@/lib/status/config";
import { syncStatusRuntime } from "@/lib/status/runtime";
import { getServiceSummaries } from "@/lib/status/view";
import { formatDateTime, formatMoney, formatRelative, PLAYER_TIME_ZONE } from "@/lib/wow/format";

export const metadata: Metadata = { title: "Mes personnages" };

const shortDate = new Intl.DateTimeFormat("fr-BE", { day: "numeric", month: "short", timeZone: PLAYER_TIME_ZONE });
const plural = (count: number, word: string) => `${count} ${word}${count > 1 ? "s" : ""}`;

export default async function CharactersPage() {
  await requireSession();
  const db = getDatabase();
  const now = new Date();
  const { config } = await syncStatusRuntime();
  const goldSince = new Date(now.getTime() - GOLD_HISTORY_DAYS * 24 * 3600 * 1000);
  const cookieStore = await cookies();
  const prefs = readViewPrefs((name) => cookieStore.get(name)?.value);
  const [characters, overview, servers, opportunities, moneySnapshots, machines, alerts] = await Promise.all([
    listCharacters(db),
    getOverview(db),
    // Sans serveur surveillé, ni requête ni miniature : il n'y aurait que de l'« Inconnu » à montrer.
    isConfigured(config) ? getServiceSummaries(db, config, now) : null,
    latestOpportunities(db),
    listMoneySnapshots(db, goldSince),
    loadWatchMachines(db),
    listAlerts(db),
  ]);
  const triggered = alerts.filter((alert) => alert.triggered);
  const [watchFacts, alertNames, cooldowns] = await Promise.all([
    loadWatchFacts(
      db,
      characters.map((character) => character.id),
      now,
    ),
    loadItemNames(
      db,
      triggered.map((alert) => alert.itemKey),
    ),
    loadCooldownBoard(db, characters, now),
  ]);
  const watched = await loadWatchedPanel(db, cooldowns);
  const watch = buildWatchList(characters, watchFacts, machines, now);
  const watchAlerts: WatchAlert[] = triggered.map((alert) => ({
    id: alert.id,
    label: itemLabel(alertNames, alert.itemKey),
    quality: itemQuality(alertNames, alert.itemKey),
    detail: `${formatCopperShort(alert.latest!.minCopper)} ${alert.direction === "below" ? "≤" : "≥"} ${formatCopperShort(alert.thresholdCopper)}`,
    href: itemHref(alert.itemKey, `?market=${alert.marketId}`),
  }));
  const goldPoints: TrendPoint[] = buildGoldHistory(moneySnapshots, goldSince, now).map((day) => ({
    at: `${day.day}T12:00:00Z`,
    value: day.copper / 10_000,
    label: `${formatMoney(day.copper)} (${day.characters} personnage${day.characters > 1 ? "s" : ""})`,
    dateLabel: shortDate.format(new Date(`${day.day}T12:00:00Z`)),
  }));
  const watchedServers = servers?.filter((service) => service.targets > 0) ?? [];

  const champions = pickChampions(characters);
  const ranks = Object.fromEntries(champions.map((character, index) => [character.id, index + 1]));
  const levels = characters.map((character) => character.level).filter((level): level is number => level !== null);
  const averageLevel = levels.length > 0 ? levels.reduce((total, level) => total + level, 0) / levels.length : null;
  const totalCopper = characters.reduce((total, character) => total + (character.moneyCopper ?? 0), 0);
  const professions = characters.reduce((total, character) => total + character.professions.length, 0);
  const distinctProfessions = new Set(characters.flatMap((character) => character.professions.map((profession) => profession.name))).size;
  // Personnages par métier, tous métiers que le jeu donne (aucune liste figée), le plus pratiqué d'abord.
  const professionCounts = new Map<number, ProfessionCount>();
  for (const profession of characters.flatMap((character) => character.professions)) {
    const entry = professionCounts.get(profession.skillLine) ?? { skillLine: profession.skillLine, name: profession.name, characters: 0 };
    entry.characters++;
    professionCounts.set(profession.skillLine, entry);
  }
  const byProfession = [...professionCounts.values()].sort((a, b) => b.characters - a.characters || a.name.localeCompare(b.name, "fr"));
  const featuredAccounts = new Set(characters.filter((character) => character.account.featured).map((character) => character.account.label));
  const hasEconomy = goldPoints.length > 1 || (opportunities !== null && opportunities.top.length > 0);

  return (
    <>
      <header className="page-hero mb-8" data-art="" data-size="lg">
        <ArtBackdrop art="heroesCliff" className="hero-art" sizes="(min-width: 1500px) 1500px, 100vw" eager />
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
          <div className="min-w-0">
            <p className="eyebrow text-gold">World of Warcraft</p>
            <h1 className="display mt-1 text-3xl font-bold sm:text-5xl">Mes personnages</h1>
            {characters.length > 0 && (
              <p className="mt-3 max-w-2xl text-sm text-muted">
                {plural(characters.length, "personnage")} sur {plural(overview.accounts, "compte")}
                {featuredAccounts.size > 0 && (
                  <>
                    {" "}
                    · {featuredAccounts.size > 1 ? "favoris" : "favori"} : <span className="text-gold">{[...featuredAccounts].join(" et ")}</span>
                  </>
                )}
              </p>
            )}
          </div>
          <div className="flex flex-col items-start gap-2.5 sm:items-end">
            <p className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-muted">
              <span>
                {overview.lastSync ? (
                  <>
                    Synchronisé{" "}
                    <time dateTime={overview.lastSync.at} title={formatDateTime(overview.lastSync.at)} className="text-text">
                      {formatRelative(overview.lastSync.at, now)}
                    </time>{" "}
                    depuis <span className="text-text">{overview.lastSync.machine}</span>
                  </>
                ) : (
                  "Aucune synchronisation reçue"
                )}
              </span>
              {characters.length > 0 && (
                // Lien de téléchargement : la route d'API n'est pas une page, d'où l'ancre simple.
                <a className="button" href={`${process.env.WOW_BASE_PATH ?? ""}/api/export/xlsx`} download>
                  Exporter en Excel
                </a>
              )}
            </p>
            {watchedServers.length > 0 && (
              <div>
                <p className="sr-only">Serveurs WoW Forever {config.label}</p>
                <ServerStatusChips services={watchedServers} />
              </div>
            )}
          </div>
        </div>
      </header>

      <ChampionPodium champions={champions} />

      <div className="mb-8 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <StatTile label="Personnages" value={characters.length} />
        <StatTile label="Comptes" value={overview.accounts} hint={featuredAccounts.size > 0 ? plural(featuredAccounts.size, "favori") : undefined} />
        <StatTile label="PC" value={overview.machines} />
        <StatTile
          label="Niveau moyen"
          value={averageLevel === null ? "—" : new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 }).format(averageLevel)}
          hint={levels.length > 0 ? `${Math.max(...levels)} au plus haut` : undefined}
        />
        <StatTile label="Or cumulé" value={<Money copper={characters.length > 0 ? totalCopper : null} />} />
        <StatTile
          label="Métiers"
          value={professions}
          hint={professions > 0 ? `${distinctProfessions} différent${distinctProfessions > 1 ? "s" : ""}` : undefined}
        />
      </div>

      <WatchListPanel list={watch} alerts={watchAlerts} />

      {characters.length > 0 && (
        <WatchedCooldownsPanel entries={watched.entries} now={now.toISOString()} soonSeconds={cooldowns.options.soonSeconds} notices={watched.notices} />
      )}

      {characters.length > 0 && <CooldownBoard board={cooldowns} now={now.toISOString()} professions={byProfession} />}

      <CharacterBrowser characters={characters} now={now.toISOString()} ranks={ranks} prefs={prefs} />

      {(hasEconomy || watchedServers.length > 0) && (
        <div className="mt-12 space-y-8 border-t border-line pt-8">
          {goldPoints.length > 1 && (
            <section aria-label="Or cumulé">
              <TrendChart title={`Or cumulé de tous les personnages, ${GOLD_HISTORY_DAYS} derniers jours`} series="gold" points={goldPoints} />
            </section>
          )}

          {opportunities && opportunities.top.length > 0 && (
            <section aria-labelledby="opportunities-title">
              <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
                <h2 id="opportunities-title" className="eyebrow">
                  Meilleures opportunités
                </h2>
                <Link href="/opportunities" prefetch={false} className="text-xs text-gold hover:underline">
                  Calcul du {formatDateTime(opportunities.run.computedAt)}, données au {formatDay(opportunities.run.dataThrough)} · tout voir
                </Link>
              </div>
              <ul className="grid grid-cols-1 gap-3 md:grid-cols-3">
                {opportunities.top.map((opportunity, index) => (
                  <li key={index} className="panel flex items-center justify-between gap-3 px-4 py-3 text-sm">
                    <span className="min-w-0">
                      <span className="badge mr-2">{KIND_LABELS[opportunity.kind]}</span>
                      {opportunity.itemKey && <ItemName itemKey={opportunity.itemKey} names={opportunities.names} />}
                      {(opportunity.kind === "SELL" || opportunity.kind === "KEEP") && opportunity.itemKey && (
                        <span className="mt-1 block">
                          <OwnedStock holdings={opportunities.holdings.get(opportunity.itemKey) ?? []} />
                        </span>
                      )}
                    </span>
                    <span className="flex flex-none items-center gap-2">
                      <Money copper={opportunity.valueCopper} />
                      <Confidence value={opportunity.confidence} />
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {watchedServers.length > 0 && (
            <section aria-labelledby="servers-title">
              <h2 id="servers-title" className="eyebrow mb-2">
                Serveurs WoW Forever {config.label}, dernières 24 heures
              </h2>
              <ServerStatusTiles services={watchedServers} now={now} />
            </section>
          )}
        </div>
      )}
    </>
  );
}
