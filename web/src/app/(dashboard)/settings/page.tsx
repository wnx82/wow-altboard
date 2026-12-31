import type { Metadata } from "next";
import { TokenForm } from "@/components/admin-forms";
import { EconomySettingsForm, ItemNamesImportForm } from "@/components/economy-forms";
import { NotifySettingsForm, NotifyTestForm, RestAlertForm, type RestAlertChoice } from "@/components/notify-forms";
import { ResetCharactersForm, StatusSettingsForm } from "@/components/settings-forms";
import { PageHeader, SectionTitle } from "@/components/ui";
import { WatchedCooldownsForm, type WatchedChoice } from "@/components/watched-cooldowns-form";
import { getDatabase } from "@/db/client";
import { requireSession } from "@/lib/auth/session";
import { todayInBrussels } from "@/lib/economy/days";
import { importItemNamesAction, saveEconomySettingsAction } from "@/lib/economy/actions";
import { catalogSummary } from "@/lib/economy/item-names";
import { listCharacters } from "@/lib/dashboard/queries";
import { saveNotifySettingsAction, saveRestAlertAction, sendTestNotificationAction } from "@/lib/notify/actions";
import { canAnnounceRest, readRestMuted } from "@/lib/notify/rested";
import { createReadTokenAction, revokeReadTokenAction } from "@/lib/read-token-actions";
import { listReadTokens } from "@/lib/read-tokens";
import { maskUrl, MAX_SILENT_DAYS, NOTIFY_EVENT_LABELS, NOTIFY_EVENTS, readNotifySettings } from "@/lib/notify/config";
import { resetCharactersAction, saveStatusSettingsAction } from "@/lib/settings/actions";
import { loadCooldownBoard } from "@/lib/professions/board";
import { NOTICE_MINUTE_CHOICES, readWatchedCooldowns, watchedLabels } from "@/lib/professions/watched";
import { saveWatchedCooldownsAction } from "@/lib/professions/watched-actions";
import { characterSummary } from "@/lib/settings/reset";
import { readSettings } from "@/lib/settings/store";
import { DEFAULT_LABEL, formatTarget, MAX_LABEL_LENGTH, MAX_TARGETS, type ServiceKey } from "@/lib/status/config";
import { syncStatusRuntime } from "@/lib/status/runtime";
import { formatDateTime, formatInteger, formatRelative } from "@/lib/wow/format";
import { estimateRest, formatRestPercent } from "@/lib/wow/rest";

export const metadata: Metadata = { title: "Paramètres" };

export default async function SettingsPage() {
  await requireSession();
  const db = getDatabase();
  const now = new Date();
  const [{ config }, settings, summary, catalog, notify, readTokens, watched, cooldownBoard, characters, restMuted] = await Promise.all([
    syncStatusRuntime(),
    readSettings(db),
    characterSummary(db),
    catalogSummary(db),
    readNotifySettings(db),
    listReadTokens(db),
    readWatchedCooldowns(db),
    // Sans personnage : les cooldowns connus seulement, sans prix ni état (aucune lecture du marché).
    loadCooldownBoard(db, [], now),
    listCharacters(db),
    readRestMuted(db),
  ]);
  const restChoices: RestAlertChoice[] = characters.filter(canAnnounceRest).map((character) => {
    const rest = estimateRest(character, now);
    return {
      id: character.id,
      name: character.name,
      class: character.class,
      level: character.level,
      account: character.account.label,
      rest: rest && formatRestPercent(rest),
      announced: !restMuted.includes(character.id),
    };
  });
  const watchedChoices = cooldownChoices(cooldownBoard.groups, watched.spells);
  const cooldownNotices = (["cooldownSoon", "cooldownReady"] as const).filter((key) => notify.url !== null && notify.events.includes(key));
  const readUrl = `${(process.env.WOW_APP_ORIGIN ?? "").replace(/\/$/, "")}${process.env.WOW_BASE_PATH ?? ""}/api/read/professions`;
  const lines = (service: ServiceKey) => config.targets[service].map(formatTarget).join("\n");
  const fromSite = config.fromSite.auth || config.fromSite.game;

  return (
    <>
      <PageHeader art="twilightGrove" section="admin" title="Paramètres">
        Ces réglages s&apos;appliquent aussitôt, sans redéployer le serveur. Ils sont enregistrés dans la base de données.
      </PageHeader>

      <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-2">
        <section aria-label="Serveurs surveillés">
          <SectionTitle aside={fromSite ? "adresses définies sur cette page" : "adresses de l'environnement du serveur"}>Serveurs surveillés</SectionTitle>
          <div className="panel p-5">
            <p className="mb-4 text-sm text-muted">
              Adresses que ce serveur sonde pour la page Serveurs : une par ligne, sous la forme{" "}
              <code className="text-text">hôte:port</code>, {MAX_TARGETS} au plus par service. Seule une adresse publique est
              acceptée. Enregistrer remplace les adresses de l&apos;environnement du serveur ; une liste vide arrête la surveillance du
              service.
            </p>
            <StatusSettingsForm
              action={saveStatusSettingsAction}
              label={settings.statusLabel}
              defaultLabel={DEFAULT_LABEL}
              authTargets={lines("auth")}
              gameTargets={lines("game")}
              maxLabelLength={MAX_LABEL_LENGTH}
              fromSite={fromSite}
            />
          </div>
        </section>

        <section aria-label="Notifications">
          <SectionTitle aside={notify.url ? "webhook enregistré" : "aucun webhook"}>Notifications</SectionTitle>
          <div className="panel p-5">
            <p className="mb-4 text-sm text-muted">
              Le serveur envoie un document JSON en POST à un webhook (un nœud Webhook de n8n, par exemple), qui le relaie où vous voulez :
              niveau gagné, objectif atteint, serveur de jeu de nouveau en ligne, PC muet, alerte de prix franchie, et un rapport chaque
              lundi matin. Seuls les événements postérieurs à l&apos;enregistrement sont envoyés.
            </p>
            <NotifySettingsForm
              action={saveNotifySettingsAction}
              maskedUrl={maskUrl(notify.url)}
              hasToken={notify.token !== null}
              events={NOTIFY_EVENTS.map((key) => ({ key, label: NOTIFY_EVENT_LABELS[key], enabled: notify.events.includes(key) }))}
              silentDays={notify.silentDays}
              maxSilentDays={MAX_SILENT_DAYS}
            />
            {notify.url && (
              <div className="mt-5 border-t border-line pt-4">
                <NotifyTestForm action={sendTestNotificationAction} />
              </div>
            )}
          </div>
        </section>

        <section aria-label="Cooldowns suivis" id="cooldowns-suivis" className="scroll-mt-24">
          <SectionTitle aside={`${watched.spells.length} suivi${watched.spells.length > 1 ? "s" : ""}`}>Cooldowns suivis</SectionTitle>
          <div className="panel p-5">
            <p className="mb-4 text-sm text-muted">
              Les cooldowns de métier à ne pas rater (étoffe lunaire et barre d&apos;arcanite au départ) : mis en avant sur l&apos;accueil et la page
              Comptes, et seuls annoncés sur le téléphone, un rappel avant la fin de la recharge puis à la disponibilité.{" "}
              {cooldownNotices.length === 2
                ? "Ces deux notifications sont actives."
                : notify.url === null
                  ? "Enregistrez d'abord un webhook dans Notifications."
                  : "Cochez « Rappel avant la fin d'un cooldown suivi » et « Cooldown suivi disponible » dans Notifications pour les recevoir."}
            </p>
            <WatchedCooldownsForm
              action={saveWatchedCooldownsAction}
              choices={watchedChoices}
              selected={watched.spells}
              noticeMinutes={watched.noticeMinutes}
              minuteChoices={NOTICE_MINUTE_CHOICES}
            />
          </div>
        </section>

        {restChoices.length > 0 && (
          <section aria-label="Repos plein" id="repos-plein" className="scroll-mt-24">
            <SectionTitle aside={`${restChoices.filter((choice) => choice.announced).length} sur ${restChoices.length}`}>Repos plein</SectionTitle>
            <div className="panel p-5">
              <p className="mb-4 text-sm text-muted">
                Une notification quand un personnage atteint 150 % de repos : au-delà, attendre ne lui rapporte plus rien. Une fois par repos, du niveau 10
                au niveau 59.{" "}
                {notify.url === null
                  ? "Enregistrez d'abord un webhook dans Notifications."
                  : notify.events.includes("rested")
                    ? "Cette notification est active."
                    : "Cochez « Repos plein (150 %) d'un personnage » dans Notifications pour la recevoir."}
              </p>
              <RestAlertForm action={saveRestAlertAction} choices={restChoices} />
            </div>
          </section>
        )}

        <section aria-label="Accès en lecture">
          <SectionTitle aside={`${readTokens.filter((token) => !token.revokedAt).length} jeton${readTokens.filter((token) => !token.revokedAt).length > 1 ? "s" : ""} actif${readTokens.filter((token) => !token.revokedAt).length > 1 ? "s" : ""}`}>
            Accès en lecture (Claude, n8n)
          </SectionTitle>
          <div className="panel p-5">
            <p className="mb-4 text-sm text-muted">
              Un jeton de lecture donne à un outil (un nœud HTTP de n8n, Claude, un script) les données de la page Production en JSON :
              cooldowns, plan du jour, liste de courses, recettes, métiers à monter. Il ne lit que cela, n&apos;écrit rien, et ne sert pas à
              synchroniser un PC. Débit limité à 30 lectures par minute.
            </p>
            <code className="mb-4 block overflow-x-auto whitespace-nowrap rounded-lg bg-ink/70 px-3 py-2 text-xs text-text">
              GET {readUrl} · Authorization: Bearer wabr_…
            </code>
            <TokenForm action={createReadTokenAction} placeholder="Usage, par exemple n8n ou Claude" />
            {readTokens.length > 0 && (
              <ul className="mt-5 space-y-2 border-t border-line pt-4 text-sm">
                {readTokens.map((token) => (
                  <li key={token.id} className="flex flex-wrap items-center justify-between gap-2">
                    <span>
                      {token.label}
                      <span className="ml-2 text-xs text-muted">
                        créé {formatRelative(token.createdAt, now)} · {token.lastUsedAt ? `lu ${formatRelative(token.lastUsedAt, now)}` : "jamais utilisé"}
                      </span>
                    </span>
                    {token.revokedAt ? (
                      <span className="badge" data-tone="danger">
                        Révoqué
                      </span>
                    ) : (
                      <form action={revokeReadTokenAction}>
                        <input type="hidden" name="id" value={token.id} />
                        <button className="button" data-variant="danger" type="submit">
                          Révoquer
                        </button>
                      </form>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <section aria-label="Réinitialisation des personnages">
          <SectionTitle aside="suppression définitive">Réinitialisation des personnages</SectionTitle>
          <div className="panel p-5">
            <p className="text-sm text-muted">
              À la sortie officielle, les personnages de la bêta n&apos;existent plus. La réinitialisation supprime ici les personnages
              et tout leur historique : équipement, métiers, réputations, sacs et banque, temps de jeu, sessions, instantanés. Comptes,
              machines, jetons et journal des synchronisations sont conservés.
            </p>
            <p className="mt-2 text-sm text-muted">
              Un personnage non vu en jeu depuis la date limite est ensuite ignoré, même si un PC renvoie encore son fichier. Un
              personnage joué après cette date revient à sa synchronisation suivante.
            </p>

            <dl className="mt-4 grid grid-cols-1 gap-3 text-sm sm:grid-cols-3">
              <div>
                <dt className="eyebrow">Personnages</dt>
                <dd className="mt-0.5 text-lg font-semibold tabular-nums">{summary.count}</dd>
              </div>
              <div>
                <dt className="eyebrow">Vus en jeu</dt>
                <dd className="mt-0.5">
                  {summary.oldestSeenAt && summary.newestSeenAt ? (
                    <>
                      du {formatDateTime(summary.oldestSeenAt)}
                      <br />
                      au {formatDateTime(summary.newestSeenAt)}
                    </>
                  ) : (
                    "—"
                  )}
                </dd>
              </div>
              <div>
                <dt className="eyebrow">Date limite en vigueur</dt>
                <dd className="mt-0.5">
                  {settings.charactersCutoffAt ? (
                    <>
                      {formatDateTime(settings.charactersCutoffAt)}
                      <span className="block text-xs text-faint">réinitialisation du {formatDateTime(settings.charactersResetAt)}</span>
                    </>
                  ) : (
                    "aucune"
                  )}
                </dd>
              </div>
            </dl>

            <div className="mt-5 border-t border-line pt-4">
              <ResetCharactersForm action={resetCharactersAction} />
            </div>
          </div>
        </section>

        <section aria-label="Moteur économique">
          <SectionTitle aside="pages Marché, Craft, Farm et Opportunités">Moteur économique</SectionTitle>
          <div className="panel p-5">
            <p className="mb-4 text-sm text-muted">
              Les prix de la bêta faussent médianes et tendances : le moteur ignore les relevés antérieurs au début de l&apos;historique. La
              commission de l&apos;hôtel des ventes est déduite de chaque vente estimée.
            </p>
            <EconomySettingsForm
              action={saveEconomySettingsAction}
              historyFrom={settings.marketHistoryFrom ? todayInBrussels(settings.marketHistoryFrom) : ""}
              auctionCut={settings.auctionCutPercent === null ? "" : String(settings.auctionCutPercent).replace(".", ",")}
              cutoffDay={settings.charactersCutoffAt ? todayInBrussels(settings.charactersCutoffAt) : null}
              today={todayInBrussels(new Date())}
            />
          </div>
        </section>

        <section aria-label="Noms des objets">
          <SectionTitle aside="pages Marché, Craft, Farm et Opportunités">Noms des objets</SectionTitle>
          <div className="panel p-5">
            <p className="text-sm text-muted">
              L&apos;addon ne nomme que les objets que vos personnages ont eus en main. Les autres, cités par l&apos;hôtel des ventes et les
              recettes, prennent leur nom dans la table des objets du jeu que publie wago.tools pour chaque version du client WoW Forever, en
              français. L&apos;agent 0.7.1 y ajoute les noms du cache de votre client de jeu, plus récents : ils remplacent ceux de wago.tools.
              Le nom relevé par l&apos;addon reste prioritaire.
            </p>
            <dl className="mt-4 grid grid-cols-1 gap-3 text-sm sm:grid-cols-4">
              <div>
                <dt className="eyebrow">Noms importés</dt>
                <dd className="mt-0.5 text-lg font-semibold tabular-nums">{formatInteger(catalog.wago.count)}</dd>
              </div>
              <div>
                <dt className="eyebrow">Version du jeu</dt>
                <dd className="mt-0.5 tabular-nums">{catalog.wago.build ?? "—"}</dd>
              </div>
              <div>
                <dt className="eyebrow">Dernier import</dt>
                <dd className="mt-0.5">{catalog.wago.updatedAt ? formatDateTime(catalog.wago.updatedAt) : "jamais"}</dd>
              </div>
              <div>
                <dt className="eyebrow">Cache du jeu</dt>
                <dd className="mt-0.5 text-lg font-semibold tabular-nums">{formatInteger(catalog.client.count)}</dd>
                <dd className="text-xs text-muted">
                  {catalog.client.updatedAt ? `reçus le ${formatDateTime(catalog.client.updatedAt)}` : "aucun envoi de l'agent"}
                </dd>
              </div>
            </dl>
            <div className="mt-5 border-t border-line pt-4">
              <ItemNamesImportForm action={importItemNamesAction} imported={catalog.wago.count > 0} />
              <p className="mt-2 text-xs text-faint">
                Automatique : le serveur vérifie la version du jeu à son démarrage puis chaque jour, et importe la table à chaque nouvelle
                version. Le bouton force un import immédiat ; le serveur télécharge environ 6 Mo depuis wago.tools.
              </p>
            </div>
          </div>
        </section>
      </div>
    </>
  );
}

/** Sorts proposés : ceux des cooldowns connus, puis les sorts suivis encore jamais vus (repli). */
function cooldownChoices(groups: Awaited<ReturnType<typeof loadCooldownBoard>>["groups"], watched: readonly number[]): WatchedChoice[] {
  const labels = watchedLabels(groups);
  const choices = new Map<number, WatchedChoice>();
  for (const group of groups) {
    for (const recipe of group.recipes) {
      if (choices.has(recipe.spellId)) continue;
      const hint = recipe.label.localeCompare(group.label, "fr", { sensitivity: "base" }) === 0 ? null : group.label;
      choices.set(recipe.spellId, { spellId: recipe.spellId, label: recipe.label, hint, skillLine: group.skillLine });
    }
  }
  for (const spellId of watched) {
    if (!choices.has(spellId)) choices.set(spellId, { spellId, label: labels.get(spellId) ?? `Sort ${spellId}`, hint: "jamais relevé", skillLine: null });
  }
  return [...choices.values()].sort((a, b) => a.label.localeCompare(b.label, "fr", { sensitivity: "base" }));
}
