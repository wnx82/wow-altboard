import type { Metadata } from "next";
import Link from "next/link";
import { ArtBackdrop } from "@/components/art-backdrop";
import { ScrollRegion } from "@/components/scroll-region";
import { ClassAvatar, EmptyState, Meter, PageHeader, ProfessionIcon, SectionTitle, StarIcon, StatTile } from "@/components/ui";
import { getDatabase } from "@/db/client";
import { requireSession } from "@/lib/auth/session";
import { listCharacters } from "@/lib/dashboard/queries";
import { loadCooldownBoard } from "@/lib/professions/board";
import { linkSuggestionsAction } from "@/lib/roster/actions";
import { HERITAGE_RANK, ROSTER_CLASSES, ROSTER_PROFESSIONS } from "@/lib/roster/catalog";
import { listRosterAccounts, listRosterHeritage, listRosterSlots } from "@/lib/roster/store";
import { buildRosterView, type HeritageEntry, type RosterAccount } from "@/lib/roster/view";
import { accountArt } from "@/lib/wow/art";
import { classKey, classLabel } from "@/lib/wow/format";
import { estimateRest } from "@/lib/wow/rest";
import { type Choice, HeritageSlotSelect, HeritageToggle, ImportPlanForm, RosterTable } from "./roster-forms";

export const metadata: Metadata = { title: "Personnages" };

const plural = (count: number, word: string, plural = `${word}s`) => `${count} ${count > 1 ? plural : word}`;

export default async function CharactersPage() {
  await requireSession();
  const db = getDatabase();
  const now = new Date();
  const [characters, accounts, slots, heritage] = await Promise.all([listCharacters(db), listRosterAccounts(db), listRosterSlots(db), listRosterHeritage(db)]);
  const board = await loadCooldownBoard(db, characters, now);
  const view = buildRosterView({
    accounts,
    characters: characters.map((character) => ({ ...character, accountId: character.account.id, rest: estimateRest(character, now) })),
    slots,
    heritage,
    cooldowns: board.rows,
  });

  // Classes proposées : celles de WoW Forever, plus toute classe déjà vue en jeu ou dans le plan.
  const classTokens = [...new Set<string>([...ROSTER_CLASSES, ...characters.flatMap((character) => (character.class ? [character.class] : [])), ...slots.map((slot) => slot.classToken)])];
  const classes: Choice[] = classTokens.map((token) => ({ value: token, label: classLabel(token) }));
  const professions: Choice[] = ROSTER_PROFESSIONS.map((profession) => ({ value: String(profession.skillLine), label: profession.label }));
  const totals = view.accounts.reduce(
    (sum, account) => ({ slots: sum.slots + account.slots, created: sum.created + account.created, toCreate: sum.toCreate + account.toCreate }),
    { slots: 0, created: 0, toCreate: 0 },
  );
  const plannedAccounts = view.accounts.filter((account) => account.heritage !== null);

  return (
    <>
      <PageHeader
        art="camp"
        section="characters"
        title="Personnages"
        actions={
          slots.length > 0 && (
            <>
              <a className="button" href="#heritage">
                Points d&apos;héritage
              </a>
              <a className="button" href="#cooldowns">
                Cooldowns à terme
              </a>
            </>
          )
        }
      >
        Tous les personnages, compte par compte, avec le plan : la classe et les deux métiers prévus pour chacun. Un emplacement sans personnage est{" "}
        <span className="text-text">à créer</span> ; dès qu&apos;un personnage de cette classe arrive par une synchronisation, il est proposé pour le lien.
      </PageHeader>

      {view.accounts.length === 0 ? (
        <div className="mt-6">
          <EmptyState title="Aucun compte synchronisé" action={{ href: "/machines#ajouter-un-pc", label: "Ajouter un PC" }}>
            Un compte apparaît à la première synchronisation d&apos;un PC où il est connecté en jeu. Son plan pourra ensuite être importé ici.
          </EmptyState>
        </div>
      ) : (
        <>
          <div className="mt-6 mb-8 grid grid-cols-2 gap-3 md:grid-cols-4">
            <StatTile label="Personnages" value={characters.length} hint={plural(view.accounts.length, "compte")} />
            <StatTile label="Plan" value={totals.slots} hint={totals.slots > 0 ? `${plural(totals.created, "créé")} sur ${totals.slots}` : "Aucun plan importé"} />
            <StatTile label="À créer" value={totals.toCreate} tone={totals.toCreate > 0 ? "warn" : undefined} />
            <StatTile
              label="Points d'héritage"
              value={view.heritage.max > 0 ? `${view.heritage.points} / ${view.heritage.max}` : "—"}
              hint={view.heritage.max > 0 ? `${plural(view.heritage.remaining, "restant")} sur ${plural(plannedAccounts.length, "compte")}` : undefined}
            />
          </div>

          <div className="space-y-8">
            {view.accounts.map((account) => (
              <AccountRoster key={account.id} account={account} classes={classes} professions={professions} />
            ))}
          </div>

          {plannedAccounts.length > 0 && (
            <>
              <HeritageSection accounts={plannedAccounts} totals={view.heritage} />
              <CooldownSection view={view.cooldowns} accounts={view.planned} />
            </>
          )}

          <div className="mt-10">
            <ImportPlanForm accounts={view.accounts.map((account) => ({ value: String(account.id), label: account.label }))} open={slots.length === 0} />
          </div>
        </>
      )}
    </>
  );
}

function AccountRoster({ account, classes, professions }: { account: RosterAccount; classes: Choice[]; professions: Choice[] }) {
  return (
    <section aria-labelledby={`roster-${account.id}`}>
      <div className="account-banner" data-featured={account.featured || undefined} data-art="">
        <ArtBackdrop art={accountArt(account.id)} className="account-art" sizes="(min-width: 1500px) 1500px, 100vw" />
        <h2 id={`roster-${account.id}`} className="flex min-w-0 items-center gap-2">
          {account.featured && <StarIcon className="flex-none text-gold" />}
          <span className="account-name truncate">{account.label}</span>
          {account.featured && <span className="sr-only"> (compte favori)</span>}
        </h2>
        <ul className="flex flex-wrap items-center gap-1.5">
          {account.slots > 0 && (
            <li className="stat-chip">
              Créés <strong>{account.created}</strong> / {account.slots}
            </li>
          )}
          {account.toCreate > 0 && (
            <li className="stat-chip">
              À créer <strong>{account.toCreate}</strong>
            </li>
          )}
          {account.unplanned > 0 && (
            <li className="stat-chip">
              Hors plan <strong>{account.unplanned}</strong>
            </li>
          )}
          {account.heritage && (
            <li className="stat-chip">
              Héritage{" "}
              <strong>
                {account.heritage.points} / {account.heritage.max}
              </strong>
              {account.heritage.gain > 0 && <span className="text-gold"> · +{account.heritage.gain} prévus</span>}
            </li>
          )}
          {account.suggestions > 0 && (
            <li>
              <form action={linkSuggestionsAction}>
                <input type="hidden" name="account" value={account.id} />
                <button className="button" data-variant="primary" type="submit">
                  Lier {account.suggestions > 1 ? `les ${account.suggestions} personnages trouvés` : "le personnage trouvé"}
                </button>
              </form>
            </li>
          )}
        </ul>
      </div>
      <div className="panel mt-3 overflow-hidden">
        <RosterTable account={account} classes={classes} professions={professions} />
      </div>
    </section>
  );
}

/** Personnage désigné pour un palier : lié, ou la classe de l'emplacement à créer. */
function HeritageCarrier({ entry }: { entry: HeritageEntry }) {
  if (!entry.slot) return <span className="text-xs text-faint">Aucun emplacement ne prévoit ce métier</span>;
  const { slot } = entry;
  return (
    <span className="flex min-w-0 items-center gap-2" data-class={classKey(slot.classToken)}>
      <ClassAvatar name={slot.character?.name ?? classLabel(slot.classToken)} classToken={slot.classToken} size="sm" />
      <span className="min-w-0">
        {slot.character ? (
          <Link href={`/characters/${slot.character.id}`} prefetch={false} className="class-text block truncate font-semibold hover:underline">
            {slot.character.name}
          </Link>
        ) : (
          <span className="block truncate">
            <span className="class-text font-semibold">{classLabel(slot.classToken)}</span> <span className="todo-badge" data-size="sm">à créer</span>
          </span>
        )}
        <span className="block text-xs text-faint">emplacement n° {slot.number}</span>
      </span>
    </span>
  );
}

function HeritageProgress({ entry }: { entry: HeritageEntry }) {
  if (entry.done === "sync") {
    return (
      <span className="text-xs text-ok">
        Atteint par {entry.best!.name} ({entry.best!.rank})
      </span>
    );
  }
  if (entry.done === "manual") return <span className="text-xs text-ok">Coché à la main</span>;
  if (entry.rank !== null) {
    return (
      <span className="flex items-center gap-2 text-xs text-muted">
        <span className="tabular-nums">
          {entry.rank} / {HERITAGE_RANK}
        </span>
        <Meter value={entry.rank} max={HERITAGE_RANK} label={`${entry.name} vers ${HERITAGE_RANK}`} tone="gold" />
      </span>
    );
  }
  if (entry.best) {
    return (
      <span className="text-xs text-muted">
        Meilleur : {entry.best.name} ({entry.best.rank})
      </span>
    );
  }
  return <span className="text-xs text-faint">Pas encore commencé</span>;
}

function HeritageSection({ accounts, totals }: { accounts: RosterAccount[]; totals: { points: number; max: number; remaining: number } }) {
  const entries = accounts[0].heritage!.entries;
  return (
    <section id="heritage" aria-labelledby="heritage-title" className="mt-12 scroll-mt-20">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0 flex-1">
          <SectionTitle aside={`Un point par métier d'artisanat monté à ${HERITAGE_RANK}, six par compte`}>
            <span id="heritage-title">Points d&apos;héritage</span>
          </SectionTitle>
          <p className="max-w-3xl text-sm text-muted">
            Un palier se coche seul dès qu&apos;un personnage du compte atteint {HERITAGE_RANK} dans le métier (synchronisation) ; sinon, cochez-le à la main.
            Le personnage désigné est le premier du plan qui prévoit le métier, ou celui que vous choisissez.
          </p>
        </div>
        <div className="panel stat-tile px-5 py-4 text-right">
          <div className="eyebrow">Points restants sur {plural(accounts.length, "compte")}</div>
          <div className="stat-value mt-1 text-3xl font-semibold tabular-nums">{totals.remaining}</div>
          <div className="mt-1 text-xs text-muted">
            {totals.points} acquis sur {totals.max}
          </div>
        </div>
      </div>
      <div className="panel overflow-hidden">
        <ScrollRegion label="Points d'héritage par compte" className="relative overflow-x-auto">
          <table className="data-table heritage-table">
            <caption className="sr-only">Métiers à {HERITAGE_RANK} par compte : personnage désigné et palier atteint</caption>
            <thead>
              <tr>
                <th scope="col">Métier à {HERITAGE_RANK}</th>
                {accounts.map((account) => (
                  <th key={account.id} scope="col">
                    {account.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {entries.map((first, index) => (
                <tr key={first.skillLine}>
                  <th scope="row">
                    <span className="flex items-center gap-2.5 font-semibold">
                      <ProfessionIcon skillLine={first.skillLine} size={26} />
                      {first.name}
                    </span>
                  </th>
                  {accounts.map((account) => {
                    const entry = account.heritage!.entries[index];
                    return (
                      <td key={account.id} data-done={entry.done ? "" : undefined} className="heritage-cell">
                        <div className="flex items-start gap-3">
                          <HeritageToggle accountId={account.id} accountLabel={account.label} entry={entry} />
                          <div className="min-w-0 flex-1">
                            <HeritageCarrier entry={entry} />
                            <div className="mt-1">
                              <HeritageProgress entry={entry} />
                            </div>
                            <HeritageSlotSelect accountId={account.id} entry={entry} />
                          </div>
                        </div>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">Points</th>
                {accounts.map((account) => (
                  <td key={account.id} className="font-semibold tabular-nums">
                    <span className="text-gold">{account.heritage!.points}</span> / {account.heritage!.max}
                  </td>
                ))}
              </tr>
            </tfoot>
          </table>
        </ScrollRegion>
      </div>
    </section>
  );
}

function CooldownSection({ view, accounts }: { view: ReturnType<typeof buildRosterView>["cooldowns"]; accounts: { id: number; label: string }[] }) {
  return (
    <section id="cooldowns" aria-labelledby="cooldowns-title" className="mt-12 scroll-mt-20">
      <SectionTitle aside="Personnages du plan qui pourront les faire, une fois les métiers montés au-delà de 150">
        <span id="cooldowns-title">Cooldowns à terme</span>
      </SectionTitle>
      <div className="panel overflow-hidden">
        <ScrollRegion label="Cooldowns à terme par compte" className="relative overflow-x-auto">
          <table className="data-table">
            <caption className="sr-only">Cooldowns rentables : personnages prévus par compte, et ceux qui les font déjà</caption>
            <thead>
              <tr>
                <th scope="col">Cooldown</th>
                {accounts.map((account) => (
                  <th key={account.id} scope="col" className="num">
                    {account.label}
                  </th>
                ))}
                <th scope="col" className="num">
                  Total
                </th>
              </tr>
            </thead>
            <tbody>
              {view.map((cooldown) => (
                <tr key={cooldown.key}>
                  <th scope="row">
                    <span className="flex items-center gap-2.5">
                      <ProfessionIcon skillLine={cooldown.skillLine} size={26} />
                      <span>
                        <span className="block font-semibold">{cooldown.label}</span>
                        <span className="block text-xs text-faint">{cooldown.requirement}</span>
                      </span>
                    </span>
                  </th>
                  {cooldown.perAccount.map((entry) => (
                    <td key={entry.accountId} className="num">
                      <span className="block text-lg font-semibold">{entry.planned}</span>
                      {entry.active > 0 && <span className="block text-xs text-ok">dont {entry.active} déjà</span>}
                    </td>
                  ))}
                  <td className="num">
                    <span className="block text-lg font-semibold text-gold">{cooldown.planned}</span>
                    {cooldown.active > 0 && <span className="block text-xs text-ok">dont {cooldown.active} déjà</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollRegion>
      </div>
      <p className="mt-2 text-xs text-faint">
        « Déjà » : personnages qui ont lancé ou connaissent la recette d&apos;après Craft Tracker (tableau des cooldowns de l&apos;accueil et des Comptes).
      </p>
    </section>
  );
}
