import type { Metadata } from "next";
import Link from "next/link";
import { MarketSelector, MarketSource } from "@/components/economy";
import { ScrollRegion } from "@/components/scroll-region";
import { EmptyState, GameIcon, Money, PageHeader, ProfessionIcon, SectionTitle, StatTile } from "@/components/ui";
import { getDatabase } from "@/db/client";
import { requireSession } from "@/lib/auth/session";
import { listCharacters } from "@/lib/dashboard/queries";
import { formatDay, formatPercent, marketParam, marketQuery } from "@/lib/economy/view";
import { loadProductionCenter } from "@/lib/professions/center";
import { STATE_LABELS, STATE_TONES, type CooldownState } from "@/lib/professions/engine";
import type { ProductionAction } from "@/lib/professions/production";
import { classKey, formatDateTime, formatDuration, formatInteger } from "@/lib/wow/format";
import { ExportLinks, ProductionTabs } from "./tabs";

export const metadata: Metadata = { title: "Production" };

export default async function ProductionPage({ searchParams }: PageProps<"/production">) {
  await requireSession();
  const params = await searchParams;
  const db = getDatabase();
  const now = new Date();
  const characters = await listCharacters(db);
  const center = await loadProductionCenter(db, characters, now, marketParam(params.market) ?? null);
  const { board, economy, plans, shopping, recipes, leveling, others } = center;
  const query = economy ? marketQuery(economy.market, economy.markets) : "";
  const actions = plans.reduce((total, plan) => total + plan.actions.length, 0);
  const readyProfit = plans.reduce<number | null>((total, plan) => (plan.profit === null ? total : (total ?? 0) + plan.profit), null);
  const professionName = (skillLine: number | null) => (skillLine === null ? "Métier inconnu" : (economy?.professions.get(skillLine) ?? `Métier ${skillLine}`));

  return (
    <>
      <PageHeader art="forge" section="economy" title="Production">
        Qui connecter, quoi lancer, quoi récupérer ou acheter : le plan du jour tiré des cooldowns relevés par Craft Tracker, des stocks relevés par AltBoard
        et des prix du marché. À faire à la main en jeu : rien n&apos;est automatisé. État calculé à {formatDateTime(now)} (heure de Bruxelles).{" "}
        {economy ? (
          <>
            Prix : {economy.market.label}. <MarketSource lastImport={economy.lastImport} lastDay={formatDay(economy.lastImport?.lastDay ?? null)} />
          </>
        ) : (
          "Aucun prix reçu : coûts et bénéfices restent vides."
        )}
      </PageHeader>
      {economy && <MarketSelector path="/production" market={economy.market} markets={economy.markets} />}
      <ProductionTabs current="plan" query={query} />
      <ExportLinks query={query} />

      <section aria-label="En bref" className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <StatTile label="Personnages à connecter" value={plans.length} tone={plans.length > 0 ? "ok" : undefined} />
        <StatTile label="Cooldowns à lancer" value={actions} hint={`${board.rows.length} suivis`} />
        <StatTile label="Bénéfice disponible" value={<Money copper={readyProfit} />} hint="cooldowns prêts, prix connus" />
        <StatTile label="Potentiel cette semaine" value={<Money copper={board.profit7} />} hint={board.profit7 === null ? "aucun cycle encore mesuré" : "estimation au rythme observé"} />
        <StatTile
          label="Liste de courses"
          value={<Money copper={shopping.lines.length === 0 ? null : shopping.total} />}
          hint={shopping.unpriced > 0 ? `${shopping.unpriced} objet${shopping.unpriced > 1 ? "s" : ""} sans prix` : `${shopping.lines.length} objet${shopping.lines.length > 1 ? "s" : ""}`}
          tone={shopping.unpriced > 0 ? "warn" : undefined}
        />
        <StatTile label="Gains réalisés" value={<Link href={`/production/stats${query}`} className="hover:text-gold hover:underline">Voir</Link>} hint="ventes relevées, par période" />
      </section>

      <section aria-labelledby="plan" className="mt-10">
        <SectionTitle aside={plans.length > 0 ? `${actions} cooldown${actions > 1 ? "s" : ""} sur ${plans.length} personnage${plans.length > 1 ? "s" : ""}` : undefined}>
          <span id="plan">Liste de production du jour</span>
        </SectionTitle>
        {plans.length === 0 ? (
          <EmptyState title={board.rows.length === 0 ? "Aucun cooldown suivi" : "Aucun cooldown disponible"}>
            {board.rows.length === 0
              ? "Les cooldowns viennent de l'addon Craft Tracker : ouvrez la fenêtre de chaque métier à cooldown, /reload, puis laissez l'agent envoyer le fichier."
              : "Toutes les recharges sont en cours, ou leur état n'est pas connu. Le tableau de l'accueil donne l'heure de la prochaine."}
          </EmptyState>
        ) : (
          <ol className="space-y-3">
            {plans.map((plan, index) => (
              <li key={plan.characterId} className="panel p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="text-base" data-class={classKey(plan.characterClass)}>
                    <span className="mr-2 text-muted tabular-nums">{index + 1}.</span>
                    <Link href={`/characters/${plan.characterId}`} prefetch={false} className="class-text font-semibold hover:underline">
                      {plan.characterName}
                    </Link>
                    <span className="ml-2 text-xs text-muted">
                      {plan.accountLabel}
                      {plan.realm ? ` · ${plan.realm}` : ""}
                      {(center.machinesOf.get(plan.characterId) ?? []).length > 0 && ` · ${center.machinesOf.get(plan.characterId)!.join(", ")}`}
                    </span>
                  </h3>
                  <span className="text-sm text-muted">
                    {plan.profit !== null && (
                      <>
                        <Money copper={plan.profit} /> attendus
                      </>
                    )}
                    {plan.unpriced > 0 && `${plan.profit !== null ? " · " : ""}${plan.unpriced} cooldown${plan.unpriced > 1 ? "s" : ""} sans prix`}
                  </span>
                </div>
                <ul className="mt-3 space-y-2">
                  {plan.actions.map((action) => (
                    <ActionLine key={action.row.key} action={action} />
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        )}
        <p className="mt-3 text-xs text-faint">
          Un composant pris chez un autre personnage passe par la poste : même royaume, même camp. Les stocks sont ceux du dernier relevé AltBoard (sacs et
          banque) et sont réservés au fil de la liste : deux cooldowns ne comptent jamais le même composant. « Disponibilité estimée » : le personnage a été
          joué depuis le dernier fichier Craft Tracker, il a pu s&apos;en servir.
        </p>
      </section>

      <section aria-labelledby="courses" className="mt-10">
        <SectionTitle aside={shopping.lines.length > 0 ? `${shopping.lines.length} objet${shopping.lines.length > 1 ? "s" : ""}` : undefined}>
          <span id="courses">Liste de courses</span>
        </SectionTitle>
        {shopping.lines.length === 0 ? (
          <p className="panel px-5 py-4 text-sm text-muted">Rien à acheter pour les cooldowns disponibles : vos personnages ont les composants, ou les recettes ne sont pas connues.</p>
        ) : (
          <ScrollRegion className="panel overflow-x-auto" label="Liste de courses">
            <table className="data-table">
              <caption className="sr-only">Composants à acheter pour la liste de production du jour.</caption>
              <thead>
                <tr>
                  <th scope="col">Objet</th>
                  <th scope="col" className="num">
                    Quantité
                  </th>
                  <th scope="col" className="num">
                    Prix unitaire
                  </th>
                  <th scope="col">Où</th>
                  <th scope="col" className="num">
                    Total
                  </th>
                  <th scope="col">Pour</th>
                </tr>
              </thead>
              <tbody>
                {shopping.lines.map((line) => (
                  <tr key={line.itemId}>
                    <th scope="row">
                      <Link href={`/market/${line.itemId}${query}`} prefetch={false} className="hover:text-gold hover:underline">
                        {line.name}
                      </Link>
                    </th>
                    <td className="num">{formatInteger(line.quantity)}</td>
                    <td className="num">
                      <Money copper={line.unit === null ? null : Math.round(line.unit)} />
                    </td>
                    <td>{line.source ?? <span className="text-warn">prix inconnu</span>}</td>
                    <td className="num">
                      <Money copper={line.total} />
                    </td>
                    <td className="text-xs text-muted">{line.for.join(", ")}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row" colSpan={4} className="text-right">
                    Total{shopping.unpriced > 0 ? ` (hors ${shopping.unpriced} objet${shopping.unpriced > 1 ? "s" : ""} sans prix)` : ""}
                  </th>
                  <td className="num font-semibold">
                    <Money copper={shopping.total} />
                  </td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </ScrollRegion>
        )}
      </section>

      <section aria-labelledby="recettes" className="mt-10">
        <SectionTitle aside="par cooldown partagé, la plus rentable en tête">
          <span id="recettes">Quelle recette lancer</span>
        </SectionTitle>
        {recipes.length === 0 ? (
          <p className="panel px-5 py-4 text-sm text-muted">
            Aucune recette à cooldown connue. Les recettes viennent de l&apos;addon NaowhForever : ouvrez la fenêtre de chaque métier, /reload, puis
            synchronisez.
          </p>
        ) : (
          <ScrollRegion className="panel overflow-x-auto" label="Recettes à cooldown">
            <table className="data-table">
              <caption className="sr-only">Recettes à cooldown comparées au prix du marché, regroupées par cooldown partagé.</caption>
              <thead>
                <tr>
                  <th scope="col">Recette</th>
                  <th scope="col">Cooldown</th>
                  <th scope="col" className="num">
                    Coût
                  </th>
                  <th scope="col" className="num">
                    Vente nette
                  </th>
                  <th scope="col" className="num">
                    Bénéfice
                  </th>
                  <th scope="col" className="num">
                    Marge
                  </th>
                  <th scope="col" className="num">
                    Par jour
                  </th>
                  <th scope="col" className="num">
                    Par semaine
                  </th>
                  <th scope="col" className="num">
                    Par mois
                  </th>
                  <th scope="col">Connue de</th>
                </tr>
              </thead>
              <tbody>
                {recipes.map((recipe) => (
                  <tr key={recipe.spellId}>
                    <th scope="row">
                      <span className="flex items-center gap-2">
                        <ProfessionIcon skillLine={recipe.skillLine} size={18} />
                        <span>
                          {recipe.outputQuantity > 1 ? `${recipe.outputQuantity} × ` : ""}
                          {recipe.outputName}
                          {recipe.best && (
                            <span className="badge ml-2" data-tone="ok">
                              à lancer
                            </span>
                          )}
                        </span>
                      </span>
                    </th>
                    <td className="text-sm">
                      {recipe.groupLabel ?? <span className="text-muted">non relevé</span>}
                      {recipe.cycleSeconds !== null && <span className="block text-xs text-muted">cycle {formatDuration(recipe.cycleSeconds)}</span>}
                    </td>
                    <td className="num">
                      <Money copper={recipe.cost} />
                    </td>
                    <td className="num">
                      <Money copper={recipe.net} />
                    </td>
                    <td className="num">
                      <Money copper={recipe.profit} />
                    </td>
                    <td className="num">{formatPercent(recipe.margin)}</td>
                    <td className="num">
                      <Money copper={recipe.perDay} />
                    </td>
                    <td className="num">
                      <Money copper={recipe.perWeek} />
                    </td>
                    <td className="num">
                      <Money copper={recipe.perMonth} />
                    </td>
                    <td className="text-xs text-muted">{recipe.knownBy.join(", ") || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollRegion>
        )}
        <p className="mt-3 text-xs text-faint">
          Coût : valeur marchande des composants, même récoltés (vendus, ils rapporteraient autant) ; prix du marchand quand il est plus bas. Vente nette :
          prix du marché moins la commission de l&apos;hôtel des ventes ({economy ? formatPercent(economy.auctionCut) : "—"}). Par jour, semaine, mois :
          bénéfice au rythme le plus soutenu observé (« cycle »), vide tant que deux utilisations d&apos;un même personnage n&apos;ont pas été relevées.
          « Non relevé » : recette signalée à cooldown par NaowhForever, que Craft Tracker n&apos;a jamais vue en recharge ; son cooldown partagé n&apos;est pas
          encore connu.
        </p>
      </section>

      {others.length > 0 && (
        <section aria-labelledby="autres" className="mt-10">
          <SectionTitle aside={<Link href={`/crafting${query}`} className="hover:text-gold hover:underline">toutes les recettes</Link>}>
            <span id="autres">Autres crafts rentables faisables avec vos stocks</span>
          </SectionTitle>
          <ScrollRegion className="panel overflow-x-auto" label="Autres crafts rentables">
            <table className="data-table">
              <caption className="sr-only">Recettes sans cooldown rentables et faisables avec les stocks de vos personnages.</caption>
              <thead>
                <tr>
                  <th scope="col">Produit</th>
                  <th scope="col" className="num">
                    Bénéfice unitaire
                  </th>
                  <th scope="col" className="num">
                    Faisable
                  </th>
                  <th scope="col" className="num">
                    Bénéfice des lots
                  </th>
                  <th scope="col">Connue de</th>
                </tr>
              </thead>
              <tbody>
                {others.map(({ craft, name, knownBy }) => (
                  <tr key={craft.spellId}>
                    <th scope="row">{name}</th>
                    <td className="num">
                      <Money copper={craft.profit === null ? null : Math.round(craft.profit)} />
                    </td>
                    <td className="num">× {formatInteger(craft.craftableFromStock)}</td>
                    <td className="num">
                      <Money copper={craft.batchProfit === null ? null : Math.round(craft.batchProfit)} />
                    </td>
                    <td className="text-xs text-muted">{knownBy.join(", ") || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollRegion>
        </section>
      )}

      <section aria-labelledby="monter" className="mt-10">
        <SectionTitle aside={leveling.length > 0 ? `${leveling.length} métier${leveling.length > 1 ? "s" : ""}` : undefined}>
          <span id="monter">Métiers à monter</span>
        </SectionTitle>
        {leveling.length === 0 ? (
          <p className="panel px-5 py-4 text-sm text-muted">Chaque métier relevé a atteint le plus haut rang vu chez vos personnages.</p>
        ) : (
          <ScrollRegion className="panel overflow-x-auto" label="Métiers à monter">
            <table className="data-table">
              <caption className="sr-only">Métiers sous le plus haut rang observé chez vos personnages.</caption>
              <thead>
                <tr>
                  <th scope="col">Personnage</th>
                  <th scope="col">Métier</th>
                  <th scope="col" className="num">
                    Rang
                  </th>
                  <th scope="col" className="num">
                    Plafond observé
                  </th>
                  <th scope="col">À faire</th>
                </tr>
              </thead>
              <tbody>
                {leveling.map((entry) => (
                  <tr key={`${entry.characterId}:${entry.skillLine}`}>
                    <th scope="row" data-class={classKey(entry.characterClass)}>
                      <Link href={`/characters/${entry.characterId}`} prefetch={false} className="class-text font-semibold hover:underline">
                        {entry.characterName}
                      </Link>
                      <span className="block text-xs text-muted">{entry.accountLabel}</span>
                    </th>
                    <td>
                      <span className="flex items-center gap-1.5">
                        <ProfessionIcon skillLine={entry.skillLine} size={18} />
                        {entry.professionName}
                      </span>
                    </td>
                    <td className="num">
                      {entry.rank} / {entry.maxRank ?? "—"}
                    </td>
                    <td className="num">{entry.cap}</td>
                    <td className="text-sm">{entry.needsTrainer ? <span className="text-warn">voir un maître de métier</span> : `${entry.cap - entry.rank} points`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollRegion>
        )}
        <p className="mt-3 text-xs text-faint">
          Plafond : le plus haut rang maximal que le jeu a donné à l&apos;un de vos personnages pour ce métier, sans valeur codée en dur. Coût de montée et
          durée d&apos;amortissement : non calculables, aucune source ne relève les recettes de montée ni leur difficulté.
        </p>
      </section>

      <p className="mt-10 text-sm text-muted">
        Qui connaît une recette : cherchez-la sur la page{" "}
        <Link href={`/crafting${query}`} className="text-gold hover:underline">
          Craft
        </Link>{" "}
        (produit, composant ou personnage), ou ouvrez la{" "}
        <Link href="/professions#matrice" className="text-gold hover:underline">
          matrice des métiers
        </Link>
        . Professions : {[...new Set(board.groups.map((group) => professionName(group.skillLine)))].join(", ") || "aucune à cooldown relevée"}.
      </p>
    </>
  );
}

function ActionLine({ action }: { action: ProductionAction }) {
  const { row } = action;
  const state = action.state as CooldownState;
  return (
    <li className="flex flex-wrap items-start gap-x-3 gap-y-1 rounded-lg border border-line px-3 py-2">
      <GameIcon src={row.iconUrl} size={24} className="mt-0.5 rounded" />
      <div className="min-w-0 flex-1">
        <p>
          <span className="font-semibold">
            Lancer {row.outputName ?? row.groupLabel}
            {row.outputName && row.outputName !== row.groupLabel ? ` (${row.groupLabel})` : ""}
          </span>{" "}
          <span className="badge ml-1" data-tone={STATE_TONES[state]}>
            {STATE_LABELS[state]}
          </span>
          {row.professionName && <span className="ml-2 text-xs text-muted">{row.professionName}</span>}
        </p>
        <p className="mt-1 text-sm text-muted">
          {action.unknownRecipe ? (
            "Recette inconnue : ouvrez la fenêtre du métier pour que NaowhForever la relève."
          ) : row.reagents.length === 0 ? (
            "Composants inconnus."
          ) : (
            <>
              {action.own.length > 0 && <span className="text-ok">Sur place : {action.own.map((line) => `${line.quantity} × ${line.name}`).join(", ")}. </span>}
              {action.transfers.map((transfer) => (
                <span key={`${transfer.itemId}:${transfer.fromCharacterId}`} className="text-text">
                  Envoyer par la poste {transfer.quantity} × {transfer.name} depuis {transfer.fromName}.{" "}
                </span>
              ))}
              {action.purchases.length > 0 && <span className="text-warn">Acheter : {action.purchases.map((line) => `${line.quantity} × ${line.name}`).join(", ")}.</span>}
            </>
          )}
        </p>
      </div>
      <span className="text-right text-sm">
        <Money copper={row.profitCopper} />
        {row.alternatives > 0 && <span className="block text-xs text-muted">meilleure de {row.alternatives + 1} recettes</span>}
      </span>
    </li>
  );
}
