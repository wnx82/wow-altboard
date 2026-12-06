import type { Metadata } from "next";
import Link from "next/link";
import { AccountReference } from "@/components/account-reference";
import { DeleteAccountForm, RenameForm } from "@/components/admin-forms";
import { FavoriteToggle } from "@/components/favorite-toggle";
import { ClassAvatar, EmptyState, Money, PageHeader, ProfessionIcon, StarIcon } from "@/components/ui";
import { WatchedChips, WatchedCooldownsPanel } from "@/components/watched-cooldowns";
import { getDatabase } from "@/db/client";
import { requireSession } from "@/lib/auth/session";
import { deleteAccountAction, renameAccountAction } from "@/lib/dashboard/actions";
import { homeHref } from "@/lib/dashboard/browser-state";
import { listAccounts, listCharacters, type CharacterListItem } from "@/lib/dashboard/queries";
import { loadCooldownBoard } from "@/lib/professions/board";
import { watchedOf } from "@/lib/professions/watched";
import { loadWatchedPanel } from "@/lib/professions/watched-view";
import { classKey, classLabel, formatDateTime, formatRelative } from "@/lib/wow/format";

export const metadata: Metadata = { title: "Comptes" };

export default async function AccountsPage() {
  await requireSession();
  const db = getDatabase();
  const now = new Date();
  const [accounts, characters] = await Promise.all([listAccounts(db), listCharacters(db)]);
  const board = await loadCooldownBoard(db, characters, now);
  const watched = await loadWatchedPanel(db, board);
  // Personnages de chaque compte, le plus haut niveau d'abord (ordre de listCharacters).
  const byAccount = Map.groupBy(characters, (character) => character.account.id);
  // Comptes favoris d'abord, puis dans l'ordre de leur arrivée.
  const ordered = [...accounts].sort((a, b) => Number(b.featured) - Number(a.featured) || a.id - b.id);
  const chipsOf = (character: CharacterListItem) =>
    watchedOf(board.rows, character.id, watched.spells, watched.labels).map(({ row, label }) => ({ row, label, iconUrl: row.iconUrl }));

  return (
    <>
      <PageHeader art="deepForest" section="admin" title="Comptes">
        Un compte correspond à un dossier <code className="text-text">WTF\Account</code> : ses personnages sont regroupés ci-dessous, avec leurs
        cooldowns suivis. Sa référence (identifiant Battle.net et numéro de licence WoW) est envoyée par l&apos;agent et vérifiée contre
        l&apos;empreinte du compte. Donnez-lui aussi le nom qui vous parle.
      </PageHeader>

      {accounts.length === 0 ? (
        <div className="mt-6">
          <EmptyState title="Aucun compte synchronisé" action={{ href: "/machines#ajouter-un-pc", label: "Ajouter un PC" }}>
            Un compte apparaît à la première synchronisation d&apos;un PC où il est connecté en jeu.
          </EmptyState>
        </div>
      ) : (
        <>
          <div className="mt-6">
            <WatchedCooldownsPanel entries={watched.entries} now={now.toISOString()} soonSeconds={board.options.soonSeconds} notices={watched.notices} />
          </div>

          <ul className="space-y-6">
            {ordered.map((account) => {
              const members = byAccount.get(account.id) ?? [];
              return (
                <li key={account.id} className="panel p-5" data-featured={account.featured || undefined} aria-labelledby={`account-${account.id}-title`}>
                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
                    <h2 id={`account-${account.id}-title`} className="display flex min-w-0 items-center gap-2 text-xl font-bold text-gold">
                      {account.featured && <StarIcon size={18} className="flex-none" />}
                      <span className="min-w-0 break-words">{account.label}</span>
                      {account.featured && <span className="sr-only"> (favori)</span>}
                      <span className="text-sm font-normal text-muted">
                        {account.characters} personnage{account.characters > 1 ? "s" : ""}
                      </span>
                    </h2>
                    <AccountReference folderName={account.folderName} folderHint={account.folderHint} />
                  </div>

                  <div className="mt-4 grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_17rem]">
                    <section aria-label={`Personnages de ${account.label}`}>
                      {members.length === 0 ? (
                        <p className="text-sm text-muted">Aucun personnage synchronisé sur ce compte.</p>
                      ) : (
                        <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 2xl:grid-cols-3">
                          {members.map((character) => (
                            <AccountCharacter key={character.id} character={character} chips={chipsOf(character)} now={now} soonSeconds={board.options.soonSeconds} />
                          ))}
                        </ul>
                      )}
                      {members.length > 0 && (
                        <Link href={homeHref({ account: String(account.id) })} prefetch={false} className="mt-2 inline-block text-xs text-gold hover:underline">
                          Voir à l&apos;accueil
                          <span className="sr-only"> les personnages de {account.label}</span>
                        </Link>
                      )}
                    </section>

                    <div className="space-y-4 border-t border-line pt-4 lg:border-l lg:border-t-0 lg:pl-5 lg:pt-0">
                      <dl className="grid grid-cols-2 gap-3 text-sm">
                        <div>
                          <dt className="eyebrow">Niveau max.</dt>
                          <dd className="mt-0.5 text-lg font-semibold tabular-nums">{account.maxLevel ?? "—"}</dd>
                        </div>
                        <div>
                          <dt className="eyebrow">Or cumulé</dt>
                          <dd className="mt-0.5 text-lg">
                            <Money copper={account.characters > 0 ? account.totalCopper : null} />
                          </dd>
                        </div>
                      </dl>

                      <div>
                        <p className="eyebrow mb-2">Vu depuis</p>
                        <ul className="space-y-1 text-sm">
                          {account.machines.map((machine) => (
                            <li key={machine.id} className="flex flex-wrap items-baseline justify-between gap-2">
                              <span>
                                {machine.label}
                                <span className="ml-2 text-xs text-muted">
                                  {[machine.flavor, machine.addonVersion && `AltBoard ${machine.addonVersion}`].filter(Boolean).join(" · ")}
                                </span>
                              </span>
                              <time className="text-xs text-muted" dateTime={machine.lastSeenAt.toISOString()} title={formatDateTime(machine.lastSeenAt)}>
                                {formatRelative(machine.lastSeenAt, now)}
                              </time>
                            </li>
                          ))}
                        </ul>
                      </div>

                      {account.addonErrors.length > 0 && (
                        <details className="border-t border-line pt-4">
                          <summary className="cursor-pointer text-sm">
                            <span className="badge" data-tone="warn">
                              {account.addonErrors.length} erreur{account.addonErrors.length > 1 ? "s" : ""} de l&apos;addon
                            </span>
                            <span className="ml-2 text-xs text-muted">dernière {formatRelative(account.addonErrors[0].occurredAt, now)}</span>
                          </summary>
                          <ul className="mt-3 space-y-2 text-xs">
                            {account.addonErrors.map((error, index) => (
                              <li key={index} className="rounded border border-line p-2">
                                <p className="flex flex-wrap justify-between gap-2 text-muted">
                                  <span>
                                    <code className="text-text">{error.location}</code>
                                    {error.addonVersion && <span className="ml-2">AltBoard {error.addonVersion}</span>}
                                    <span className="ml-2">{error.machine}</span>
                                  </span>
                                  <time dateTime={error.occurredAt.toISOString()}>{formatDateTime(error.occurredAt)}</time>
                                </p>
                                <p className="mt-1 break-words font-mono">{error.message}</p>
                              </li>
                            ))}
                          </ul>
                          <p className="mt-2 text-xs text-faint">
                            Erreurs Lua que l&apos;addon AltBoard a interceptées en jeu (les dix dernières de chaque PC, aussi listées par{" "}
                            <code className="text-text">/ab errors</code>). <code className="text-text">/ab errors clear</code> vide la liste ;
                            elle disparaît d&apos;ici au prochain envoi de l&apos;agent.
                          </p>
                        </details>
                      )}

                      <div className="space-y-3 border-t border-line pt-4">
                        <FavoriteToggle accountId={account.id} accountLabel={account.label} favorite={account.featured} />
                        <RenameForm
                          id={account.id}
                          name={account.displayName}
                          placeholder={`Compte ${account.folderHint ?? ""}`}
                          action={renameAccountAction}
                          label={`Nom d'affichage de ${account.label}`}
                        />
                        <DeleteAccountForm
                          id={account.id}
                          label={account.label}
                          reference={account.folderName ?? account.folderHint}
                          characters={account.characters}
                          action={deleteAccountAction}
                        />
                      </div>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </>
  );
}

/** Personnage d'un compte : classe, niveau, serveur, métiers, or et cooldowns suivis. */
function AccountCharacter({
  character,
  chips,
  now,
  soonSeconds,
}: {
  character: CharacterListItem;
  chips: Parameters<typeof WatchedChips>[0]["items"];
  now: Date;
  soonSeconds: number;
}) {
  return (
    <li
      className={`flex gap-3 rounded-lg border border-line bg-white/[0.02] p-2.5 ${character.hidden ? "opacity-60" : ""}`}
      data-class={classKey(character.class)}
    >
      <ClassAvatar name={character.name} classToken={character.class} size="sm" level={character.level} />
      <div className="min-w-0 flex-1">
        <p className="flex items-baseline justify-between gap-2">
          <Link href={`/characters/${character.id}`} prefetch={false} className="truncate font-semibold class-text hover:underline" title={character.name}>
            {character.name}
          </Link>
          <span className="flex-none text-sm">
            <Money copper={character.moneyCopper} />
          </span>
        </p>
        <p className="truncate text-xs text-muted">
          {classLabel(character.class)}
          {character.level !== null && ` ${character.level}`}
          {character.realm && ` · ${character.realm}`}
          {character.hidden && " · masqué dans l'addon"}
        </p>
        {character.professions.length > 0 && (
          <p className="mt-1 flex flex-wrap gap-x-2.5 gap-y-1 text-xs text-muted">
            {character.professions.map((profession) => (
              <span key={profession.skillLine} className="inline-flex items-center gap-1" title={profession.name}>
                <ProfessionIcon skillLine={profession.skillLine} size={16} />
                <span className="sr-only">{profession.name}</span>
                <span className="tabular-nums">{profession.rank ?? "—"}</span>
              </span>
            ))}
          </p>
        )}
        {chips.length > 0 && <WatchedChips items={chips} now={now.toISOString()} soonSeconds={soonSeconds} />}
      </div>
    </li>
  );
}
