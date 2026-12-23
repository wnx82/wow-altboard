"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { RestCell } from "@/components/character-list-views";
import { ScrollRegion } from "@/components/scroll-region";
import { ClassAvatar, Meter, ProfessionIcon } from "@/components/ui";
import {
  addCharacterToPlanAction,
  addSlotAction,
  importPlanAction,
  linkSlotAction,
  removeSlotAction,
  type RosterFormState,
  setHeritageSlotAction,
  toggleHeritageAction,
  updateSlotAction,
} from "@/lib/roster/actions";
import { professionLabel } from "@/lib/roster/catalog";
import { MAX_IMPORT_LENGTH } from "@/lib/roster/limits";
import type { HeritageEntry, RosterAccount, RosterCharacter, SlotProfession, SlotRow } from "@/lib/roster/view";
import { classKey, classLabel } from "@/lib/wow/format";

// Formulaires de la page Personnages : tableau d'un compte (emplacements, liens, ajout), import d'un
// plan collé et contrôles des points d'héritage. Les données viennent de la page ; chaque action les
// relit et les valide.

export type Choice = { value: string; label: string };

/** Plus haut niveau d'un métier à WoW Forever. */
const PROFESSION_CAP = 300;
const COLUMNS = 8;

function Status({ state }: { state: RosterFormState }) {
  if (!state.error && !state.saved) return null;
  return (
    <span className={`text-xs ${state.error ? "text-danger" : "text-ok"}`} role="status">
      {state.error ?? state.saved}
    </span>
  );
}

type CellProfession = Omit<SlotProfession, "status"> & { status?: SlotProfession["status"] };

/** Métier d'une ligne : prévu (emplacement à créer), appris avec son niveau, ou pas encore appris. */
function ProfessionCell({ profession }: { profession: CellProfession | undefined }) {
  if (!profession) return <span className="text-faint">—</span>;
  const status = profession.status ?? "learned";
  return (
    <span className="roster-profession" data-status={status}>
      <ProfessionIcon skillLine={profession.skillLine} size={24} />
      <span className="min-w-0">
        <span className="block truncate">{profession.name}</span>
        {status === "planned" && <span className="block text-xs text-faint">prévu</span>}
        {status === "missing" && <span className="block text-xs text-warn">pas encore appris</span>}
        {status === "learned" && (
          <span className="flex items-center gap-2 text-xs text-muted">
            <span className="tabular-nums">
              {profession.rank ?? "—"}
              {profession.maxRank !== null && <span className="text-faint"> / {profession.maxRank}</span>}
            </span>
            <Meter value={profession.rank} max={PROFESSION_CAP} label={`${profession.name} sur ${PROFESSION_CAP}`} tone={(profession.rank ?? 0) >= 150 ? "gold" : undefined} />
          </span>
        )}
      </span>
    </span>
  );
}

function CharacterName({ character }: { character: RosterCharacter }) {
  return (
    <span className="block min-w-0">
      <Link href={`/characters/${character.id}`} prefetch={false} className="class-text block truncate font-semibold hover:underline" data-class={classKey(character.classToken)}>
        {character.name}
      </Link>
      <span className="block truncate text-xs text-faint">
        {character.realm}
        {character.hidden && " · masqué dans l'addon"}
      </span>
    </span>
  );
}

/** Lie d'un clic le personnage proposé pour un emplacement à créer. */
function SuggestionForm({ slotId, suggestion }: { slotId: number; suggestion: RosterCharacter }) {
  const [state, action, pending] = useActionState(linkSlotAction, {});
  return (
    <form action={action} className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
      <input type="hidden" name="id" value={slotId} />
      <input type="hidden" name="character" value={suggestion.id} />
      <span className="text-muted">
        Trouvé :{" "}
        <span className="class-text font-semibold" data-class={classKey(suggestion.classToken)}>
          {suggestion.name}
        </span>
        {suggestion.level !== null && ` (niv. ${suggestion.level})`}
      </span>
      <button className="badge hover:text-gold" type="submit" disabled={pending} aria-label={`Lier ${suggestion.name} à cet emplacement`}>
        {pending ? "Lien…" : "Lier"}
      </button>
      <Status state={state} />
    </form>
  );
}

function SlotFields({ classes, professions, defaults }: { classes: Choice[]; professions: Choice[]; defaults?: { classToken: string; professions: number[] } }) {
  return (
    <>
      <label className="grid gap-1 text-xs text-muted">
        Classe
        <select className="field" name="class" defaultValue={defaults?.classToken ?? classes[0]?.value} required>
          {classes.map((choice) => (
            <option key={choice.value} value={choice.value}>
              {choice.label}
            </option>
          ))}
        </select>
      </label>
      {[0, 1].map((index) => (
        <label key={index} className="grid gap-1 text-xs text-muted">
          Métier {index + 1}
          <select className="field" name={`profession${index + 1}`} defaultValue={defaults?.professions[index] ?? ""}>
            <option value="">Aucun</option>
            {professions.map((choice) => (
              <option key={choice.value} value={choice.value}>
                {choice.label}
              </option>
            ))}
          </select>
        </label>
      ))}
    </>
  );
}

/** Modification d'un emplacement : classe et métiers, personnage lié, retrait. */
function SlotEditor({ row, classes, professions, onClose }: { row: SlotRow; classes: Choice[]; professions: Choice[]; onClose: () => void }) {
  const [saved, save, saving] = useActionState(updateSlotAction, {});
  const [linked, link, linking] = useActionState(linkSlotAction, {});
  const [confirming, setConfirming] = useState(false);
  return (
    <div className="grid gap-4 py-1 lg:grid-cols-[1fr_auto_auto]">
      <form action={save} className="grid items-end gap-2 sm:grid-cols-[repeat(3,minmax(0,1fr))_auto]">
        <input type="hidden" name="id" value={row.slotId} />
        <SlotFields classes={classes} professions={professions} defaults={{ classToken: row.classToken, professions: row.professions.map((profession) => profession.skillLine) }} />
        <button className="button" type="submit" disabled={saving}>
          {saving ? "…" : "Enregistrer"}
        </button>
        <span className="sm:col-span-4">
          <Status state={saved} />
        </span>
      </form>
      <form action={link} className="grid content-start items-end gap-2 sm:grid-cols-[minmax(12rem,1fr)_auto]">
        <input type="hidden" name="id" value={row.slotId} />
        <label className="grid gap-1 text-xs text-muted">
          Personnage lié
          <select className="field" name="character" defaultValue={row.character?.id ?? ""} key={row.character?.id ?? "none"}>
            <option value="">Aucun : à créer</option>
            {row.linkOptions.map((option) => (
              <option key={option.id} value={option.id}>
                {option.name}
                {option.level !== null ? ` (niv. ${option.level})` : ""}
              </option>
            ))}
          </select>
        </label>
        <button className="button" type="submit" disabled={linking}>
          {linking ? "…" : "Lier"}
        </button>
        <span className="sm:col-span-2">
          {row.linkOptions.length === 0 && !linked.error && !linked.saved ? (
            <span className="text-xs text-faint">Aucun {classLabel(row.classToken).toLowerCase()} libre sur ce compte pour l&apos;instant.</span>
          ) : (
            <Status state={linked} />
          )}
        </span>
      </form>
      <div className="flex flex-wrap content-start items-end gap-2 lg:flex-col lg:items-stretch">
        {confirming ? (
          <form action={removeSlotAction} className="flex flex-wrap gap-2">
            <input type="hidden" name="id" value={row.slotId} />
            <button className="button" data-variant="danger" type="submit">
              Confirmer le retrait
            </button>
            <button className="button" type="button" onClick={() => setConfirming(false)}>
              Garder
            </button>
          </form>
        ) : (
          <button className="button" data-variant="danger" type="button" onClick={() => setConfirming(true)}>
            Retirer l&apos;emplacement
          </button>
        )}
        <button className="button" type="button" onClick={onClose}>
          Fermer
        </button>
      </div>
    </div>
  );
}

function AddSlotForm({ accountId, classes, professions, onClose }: { accountId: number; classes: Choice[]; professions: Choice[]; onClose: () => void }) {
  const [state, action, pending] = useActionState(addSlotAction, {});
  return (
    <form action={action} className="grid items-end gap-2 sm:grid-cols-[repeat(3,minmax(0,1fr))_auto_auto]">
      <input type="hidden" name="account" value={accountId} />
      <SlotFields classes={classes} professions={professions} />
      <button className="button" data-variant="primary" type="submit" disabled={pending}>
        {pending ? "Ajout…" : "Ajouter"}
      </button>
      <button className="button" type="button" onClick={onClose}>
        Fermer
      </button>
      <span className="sm:col-span-5">
        <Status state={state} />
      </span>
    </form>
  );
}

/**
 * Héritage d'un emplacement : les points qu'il rapportera encore (un par métier de production
 * désigné, pas encore à 150 sur le compte), puis un badge par métier désigné.
 */
function HeritageBadges({ heritage, gain }: { heritage: SlotRow["heritage"]; gain: number }) {
  if (heritage.length === 0) return <span className="text-faint">—</span>;
  return (
    <span className="grid justify-items-start gap-1.5">
      {gain > 0 ? (
        <span className="heritage-gain" title={`Monter ${gain > 1 ? "ces deux métiers" : "ce métier"} à 150 rapporte ${gain} point${gain > 1 ? "s" : ""} d'héritage au compte`}>
          +{gain} point{gain > 1 ? "s" : ""} d&apos;héritage
        </span>
      ) : (
        <span className="text-xs font-semibold text-ok">Point{heritage.length > 1 ? "s" : ""} acquis</span>
      )}
      <span className="flex flex-wrap gap-1.5">
        {heritage.map((entry) => {
          const name = professionLabel(entry.skillLine);
          return (
            <span key={entry.skillLine} className="badge" data-tone={entry.done ? "ok" : undefined} title={entry.done ? `${name} : palier 150 atteint, point acquis` : `${name} : palier 150 à atteindre`}>
              <ProfessionIcon skillLine={entry.skillLine} size={14} />
              150 {entry.done ? "✓" : ""}
              <span className="sr-only">
                {" "}
                {name} {entry.done ? "atteint" : "à atteindre"}
              </span>
            </span>
          );
        })}
      </span>
    </span>
  );
}

/** Tableau d'un compte : emplacements du plan (créés ou à créer), puis personnages hors plan. */
export function RosterTable({ account, classes, professions }: { account: RosterAccount; classes: Choice[]; professions: Choice[] }) {
  const [editing, setEditing] = useState<number | "new" | null>(null);
  const toggle = (slotId: number) => setEditing(editing === slotId ? null : slotId);

  return (
    <>
      <ScrollRegion label={`Personnages du compte ${account.label}`} className="relative overflow-x-auto">
        <table className="data-table roster-table">
          <caption className="sr-only">Personnages du compte {account.label} : plan et personnages créés</caption>
          <thead>
            <tr>
              <th scope="col">Classe</th>
              <th scope="col">Personnage</th>
              <th scope="col" className="num">
                Niveau
              </th>
              <th scope="col" className="num">
                Repos
              </th>
              <th scope="col">Métier 1</th>
              <th scope="col">Métier 2</th>
              <th scope="col">Héritage</th>
              <th scope="col">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {account.rows.map((row) => {
              if (row.kind === "unplanned") {
                const { character } = row;
                return (
                  <tr key={`c${character.id}`} className="roster-row" data-state="unplanned" data-class={classKey(character.classToken)}>
                    <th scope="row">
                      <span className="flex items-center gap-3">
                        <ClassAvatar name={character.name} classToken={character.classToken} size="sm" level={character.level} />
                        <span className="min-w-0">
                          <span className="class-text block font-semibold">{classLabel(character.classToken)}</span>
                          <span className="block text-xs text-faint">hors plan</span>
                        </span>
                      </span>
                    </th>
                    <td>
                      <CharacterName character={character} />
                    </td>
                    <td className="num">{character.level ?? "—"}</td>
                    <td className="num">
                      <RestCell rest={character.rest} />
                    </td>
                    <td>
                      <ProfessionCell profession={character.professions[0]} />
                    </td>
                    <td>
                      <ProfessionCell profession={character.professions[1]} />
                    </td>
                    <td>
                      <span className="text-faint">—</span>
                    </td>
                    <td className="text-right">
                      <form action={addCharacterToPlanAction}>
                        <input type="hidden" name="character" value={character.id} />
                        <button className="badge hover:text-gold" type="submit" aria-label={`Ajouter ${character.name} au plan`}>
                          + Plan
                        </button>
                      </form>
                    </td>
                  </tr>
                );
              }
              const open = editing === row.slotId;
              return [
                <tr key={`s${row.slotId}`} className="roster-row" data-state={row.character ? "created" : "todo"} data-class={classKey(row.classToken)}>
                  <th scope="row">
                    <span className="flex items-center gap-3">
                      <ClassAvatar name={row.character?.name ?? classLabel(row.classToken)} classToken={row.classToken} size="sm" level={row.character?.level} />
                      <span className="min-w-0">
                        <span className="class-text block font-semibold">{classLabel(row.classToken)}</span>
                        <span className="block text-xs text-faint">n° {row.number}</span>
                      </span>
                    </span>
                  </th>
                  <td>
                    {row.character ? (
                      <>
                        <CharacterName character={row.character} />
                        {row.offPlan.length > 0 && (
                          <span className="mt-1 block text-xs text-warn">
                            Aussi : {row.offPlan.map((profession) => `${profession.name}${profession.rank !== null ? ` ${profession.rank}` : ""}`).join(", ")}
                          </span>
                        )}
                      </>
                    ) : (
                      <>
                        <span className="todo-badge">À créer</span>
                        {row.suggestion && <SuggestionForm slotId={row.slotId} suggestion={row.suggestion} />}
                      </>
                    )}
                  </td>
                  <td className="num">{row.character?.level ?? "—"}</td>
                  <td className="num">
                    <RestCell rest={row.character?.rest ?? null} />
                  </td>
                  <td>
                    <ProfessionCell profession={row.professions[0]} />
                  </td>
                  <td>
                    <ProfessionCell profession={row.professions[1]} />
                  </td>
                  <td>
                    <HeritageBadges heritage={row.heritage} gain={row.heritageGain} />
                  </td>
                  <td className="text-right">
                    <button
                      type="button"
                      className="badge hover:text-gold"
                      aria-expanded={open}
                      aria-controls={`slot-${row.slotId}-edit`}
                      aria-label={`Modifier l'emplacement n° ${row.number} (${classLabel(row.classToken)})`}
                      onClick={() => toggle(row.slotId)}
                    >
                      {open ? "Fermer" : "Modifier"}
                    </button>
                  </td>
                </tr>,
                open && (
                  <tr key={`e${row.slotId}`} id={`slot-${row.slotId}-edit`} className="roster-edit">
                    <td colSpan={COLUMNS}>
                      <SlotEditor row={row} classes={classes} professions={professions} onClose={() => setEditing(null)} />
                    </td>
                  </tr>
                ),
              ];
            })}
          </tbody>
        </table>
      </ScrollRegion>
      <div className="border-t border-line px-4 py-3">
        {editing === "new" ? (
          <AddSlotForm accountId={account.id} classes={classes} professions={professions} onClose={() => setEditing(null)} />
        ) : (
          <button type="button" className="text-sm text-gold hover:underline" onClick={() => setEditing("new")}>
            + Ajouter un emplacement
          </button>
        )}
      </div>
    </>
  );
}

/** Colle un plan : une ligne par personnage, « Compte Nom » pour changer de compte. */
export function ImportPlanForm({ accounts, open }: { accounts: Choice[]; open: boolean }) {
  const [state, action, pending] = useActionState(importPlanAction, {});
  return (
    <details className="panel p-5" open={open}>
      <summary className="display cursor-pointer text-lg font-bold text-gold">Importer un plan</summary>
      <form action={action} className="mt-4 grid gap-3">
        <p className="text-sm text-muted">
          Une ligne par personnage : la classe, puis un ou deux métiers (« Démoniste Couture Dépeçage »). Une ligne « Compte Aedot » choisit le compte des
          lignes qui suivent ; les titres et les autres tableaux sont ignorés. Copier un tableau depuis un tableur fonctionne aussi.
        </p>
        <textarea
          className="field min-h-48 font-mono text-sm"
          name="plan"
          maxLength={MAX_IMPORT_LENGTH}
          required
          placeholder={"Compte Aedot\nClasse Métier 1 Métier 2\nDémoniste Couture Dépeçage\nDruide Alchimie Herboristerie"}
          aria-label="Plan à importer"
        />
        <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
          <label className="grid gap-1 text-xs text-muted">
            Compte
            <select className="field" name="account" defaultValue="">
              <option value="">D&apos;après les lignes « Compte … »</option>
              {accounts.map((account) => (
                <option key={account.value} value={account.value}>
                  {account.label}
                </option>
              ))}
            </select>
          </label>
          <label className="inline-flex items-center gap-2 pb-2 text-sm">
            <input type="checkbox" name="replace" value="1" />
            Remplacer le plan de ces comptes
          </label>
          <button className="button" data-variant="primary" type="submit" disabled={pending}>
            {pending ? "Import…" : "Importer"}
          </button>
        </div>
        <Status state={state} />
      </form>
    </details>
  );
}

/** Coche à la main le palier 150 ; une synchronisation qui le montre l'emporte. */
export function HeritageToggle({ accountId, accountLabel, entry }: { accountId: number; accountLabel: string; entry: HeritageEntry }) {
  const label = `${entry.name} à 150 sur ${accountLabel}`;
  if (entry.done === "sync") {
    return (
      <span className="heritage-check" data-done="" title={`Atteint en synchronisation par ${entry.best?.name}`} role="img" aria-label={`${label} : atteint (synchronisation)`}>
        ✓
      </span>
    );
  }
  const checked = entry.done === "manual";
  return (
    <form action={toggleHeritageAction}>
      <input type="hidden" name="account" value={accountId} />
      <input type="hidden" name="skillLine" value={entry.skillLine} />
      <input type="hidden" name="checked" value={checked ? "0" : "1"} />
      <button className="heritage-check" data-done={checked ? "" : undefined} type="submit" aria-pressed={checked} aria-label={`${label} : ${checked ? "décocher" : "cocher"}`}>
        {checked ? "✓" : ""}
      </button>
    </form>
  );
}

/** Choisit l'emplacement qui montera le métier à 150, quand plusieurs le prévoient. */
export function HeritageSlotSelect({ accountId, entry }: { accountId: number; entry: HeritageEntry }) {
  if (entry.options.length < 2) return null;
  return (
    <form action={setHeritageSlotAction} className="mt-1.5">
      <input type="hidden" name="account" value={accountId} />
      <input type="hidden" name="skillLine" value={entry.skillLine} />
      <select
        className="field py-1 text-xs"
        name="slot"
        defaultValue={entry.chosen ? entry.slot?.slotId : ""}
        key={`${entry.chosen}:${entry.slot?.slotId}`}
        aria-label={`Emplacement qui montera ${entry.name} à 150`}
        onChange={(event) => event.currentTarget.form?.requestSubmit()}
      >
        <option value="">Premier du plan</option>
        {entry.options.map((option) => (
          <option key={option.slotId} value={option.slotId}>
            {option.label}
          </option>
        ))}
      </select>
    </form>
  );
}
