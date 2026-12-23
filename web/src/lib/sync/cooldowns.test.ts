import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { after, before, beforeEach, describe, test } from "node:test";
import { asc, eq } from "drizzle-orm";
import * as t from "@/db/schema";
import { countRows, openTestDatabase, type TestDatabase } from "@/db/testing";
import { createAgentToken } from "@/lib/agent-tokens";
import { deleteAccount } from "@/lib/dashboard/delete-account";
import { RateLimiter } from "@/lib/rate-limit";
import { AGENT_WARNING } from "./codes";
import { CLOCK_WRAP_SECONDS, normalizeLabel, unwrapExpires } from "./cooldowns";
import { handleSyncRequest } from "./handler";
import { processSync } from "./process";
import { syncPayloadSchema, type SyncPayload } from "./schema";

// Document de deux comptes (tests/fixtures/payloads/two-accounts.json), complété du bloc Craft Tracker
// que l'agent 0.13.0 tire des fixtures crafttracker-*.lua (déduites du code source de l'addon).
const BASE: SyncPayload = JSON.parse(readFileSync(path.resolve(import.meta.dirname, "../../../../tests/fixtures/payloads/two-accounts.json"), "utf8"));
const NOW = new Date("2026-12-01T12:00:00Z");
const ELODIE = "Player-9999-00000001";
const ZOE = "Player-9999-00000005";
const MARTA = "Player-9999-00000002";
const HOUR = 3_600;
const unix = (date: Date) => Math.floor(date.getTime() / 1000);
const FILE_AT = new Date("2026-12-01T11:00:00Z");

type Cooldown = { label: string; spellId?: number; itemId?: number; expires: number; icon?: number };

let database: TestDatabase;
let tokenId: number;
let token: string;

function payload(cooldowns: Record<string, Cooldown[]>, options: { fileAt?: Date; hash?: string; account?: number } = {}): SyncPayload {
  const document = structuredClone(BASE);
  document.agentVersion = "0.13.0";
  document.accounts[options.account ?? 0].craftTracker = {
    file: { hash: (options.hash ?? "a").repeat(64).slice(0, 64), modifiedAt: (options.fileAt ?? FILE_AT).toISOString(), size: 812 },
    addonVersion: "2.0.0",
    characters: Object.entries(cooldowns).map(([guid, list]) => ({ guid, cooldowns: list })),
  };
  return document;
}

const FRENCH = {
  [ELODIE]: [
    { label: "Transmutation", spellId: 17187, expires: unix(FILE_AT) + 23 * HOUR, icon: 136243 },
    { label: "Étoffe lunaire", spellId: 18560, expires: unix(NOW) - 2 * HOUR, icon: 132895 },
  ],
  [ZOE]: [{ label: "Transmutation", spellId: 11479, expires: unix(NOW) + 5 * HOUR }],
};

const sync = (document: SyncPayload, now = NOW, id = tokenId) => processSync(database.db, document, { tokenId: id, requestId: "test", now });
const count = (table: Parameters<typeof countRows>[1]) => countRows(database.db, table);

async function state() {
  const rows = await database.db
    .select({ guid: t.characters.guid, spellId: t.characterCooldowns.spellId, expiresAt: t.characterCooldowns.expiresAt, machineId: t.characterCooldowns.machineId })
    .from(t.characterCooldowns)
    .innerJoin(t.characters, eq(t.characters.id, t.characterCooldowns.characterId))
    .orderBy(asc(t.characters.guid), asc(t.characterCooldowns.spellId));
  return rows.map((row) => [row.guid, row.spellId, unix(row.expiresAt)]);
}

async function groups() {
  const rows = await database.db
    .select({ id: t.cooldownGroups.id, label: t.cooldownGroups.label, duration: t.cooldownGroups.durationSeconds })
    .from(t.cooldownGroups)
    .orderBy(asc(t.cooldownGroups.id));
  const spells = await database.db.select().from(t.cooldownSpells).orderBy(asc(t.cooldownSpells.spellId));
  const labels = await database.db.select().from(t.cooldownGroupLabels);
  return rows.map((group) => ({
    label: group.label,
    duration: group.duration,
    spells: spells.filter((spell) => spell.groupId === group.id).map((spell) => spell.spellId),
    // Tri du test, pas de la collation de la base.
    labels: labels
      .filter((label) => label.groupId === group.id)
      .map((label) => label.label)
      .sort(),
  }));
}

before(async () => {
  database = await openTestDatabase();
});

after(async () => {
  await database.close();
});

beforeEach(async () => {
  await database.reset();
  const created = await createAgentToken(database.db, "PC de test");
  token = created.token;
  tokenId = created.id;
});

describe("libellés de Craft Tracker", () => {
  test("comparés sans casse ni espaces superflus", () => {
    assert.equal(normalizeLabel(" Transmutation "), "transmutation");
    assert.equal(normalizeLabel("Étoffe  lunaire"), "étoffe lunaire");
  });
});

describe("cooldowns Craft Tracker", () => {
  test("le document de l'agent est accepté : groupes, états, utilisations et durée apprise", async () => {
    const response = await handleSyncRequest(
      new Request("https://wow.example.test/api/sync", {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
        body: JSON.stringify(payload(FRENCH)),
      }),
      { db: database.db, rateLimiter: new RateLimiter(), now: () => NOW, log: () => {} },
    );
    const json = (await response.json()) as Record<string, unknown>;
    assert.equal(response.status, 200, JSON.stringify(json));
    assert.deepEqual([json.cooldownImports, json.cooldownDuplicates, json.cooldownEntries, json.cooldownUses], [1, 0, 3, 3]);

    assert.deepEqual(await state(), [
      [ELODIE, 17187, unix(FILE_AT) + 23 * HOUR],
      [ELODIE, 18560, unix(NOW) - 2 * HOUR],
      [ZOE, 11479, unix(NOW) + 5 * HOUR],
    ]);
    // Deux personnages, deux sorts différents : un seul groupe « Transmutation ».
    assert.deepEqual(await groups(), [
      { label: "Transmutation", duration: 23 * HOUR, spells: [11479, 17187], labels: ["transmutation"] },
      { label: "Étoffe lunaire", duration: null, spells: [18560], labels: ["étoffe lunaire"] },
    ]);
    const [imported] = await database.db.select().from(t.cooldownImports);
    assert.deepEqual([imported.charactersCount, imported.cooldownsCount, imported.usesCreated, imported.addonVersion], [2, 3, 3, "2.0.0"]);
  });

  test("le même fichier reçu dix fois ne change rien", async () => {
    await sync(payload(FRENCH));
    const before = { state: await state(), uses: await count(t.cooldownUses), groups: await groups() };

    for (let i = 1; i <= 10; i++) {
      const result = await sync(payload(FRENCH), new Date(NOW.getTime() + i * 60_000));
      assert.deepEqual([result.cooldownImports, result.cooldownDuplicates, result.cooldownUses], [0, 1, 0]);
    }
    assert.deepEqual({ state: await state(), uses: await count(t.cooldownUses), groups: await groups() }, before);
    assert.equal(await count(t.cooldownImports), 1);
  });

  test("plusieurs PC : la fin la plus tardive l'emporte, une utilisation n'est comptée qu'une fois", async () => {
    await sync(payload(FRENCH));
    const other = await createAgentToken(database.db, "Autre PC");
    const fromOther = (cooldowns: Record<string, Cooldown[]>, hash: string, fileAt: Date) => {
      const document = payload(cooldowns, { hash, fileAt });
      document.machine = { ...document.machine, uuid: "4f9a1c2e-0b7d-4e55-9a10-2c3d4e5f6a7b", hostname: "AUTRE-PC" };
      return document;
    };

    // Fichier plus ancien de l'autre PC : la transmutation d'avant, la même utilisation de Zoé à deux secondes près.
    const older = await sync(
      fromOther(
        {
          [ELODIE]: [{ label: "Transmutation", spellId: 11480, expires: unix(FILE_AT) - 30 * HOUR }],
          [ZOE]: [{ label: "Transmutation", spellId: 17187, expires: unix(NOW) + 5 * HOUR + 2 }],
        },
        "b",
        new Date("2026-11-30T08:00:00Z"),
      ),
      NOW,
      other.id,
    );
    assert.deepEqual([older.cooldownImports, older.cooldownUses], [1, 1]);
    const rows = await state();
    // Élodie : la transmutation récente reste la recharge en cours ; l'ancienne est gardée pour son sort.
    assert.deepEqual(rows.slice(0, 3), [
      [ELODIE, 11480, unix(FILE_AT) - 30 * HOUR],
      [ELODIE, 17187, unix(FILE_AT) + 23 * HOUR],
      [ELODIE, 18560, unix(NOW) - 2 * HOUR],
    ]);
    // Zoé : 2 secondes plus tard par un autre sort du groupe, c'est la même utilisation.
    assert.deepEqual(rows.slice(3), [
      [ZOE, 11479, unix(NOW) + 5 * HOUR],
      [ZOE, 17187, unix(NOW) + 5 * HOUR + 2],
    ]);
    assert.equal(await count(t.cooldownUses), 4);
    assert.equal(await count(t.cooldownImports), 2);
  });

  test("un fichier plus ancien du même PC n'efface pas une recharge plus récente", async () => {
    await sync(payload(FRENCH));
    await sync(payload({ [ELODIE]: [{ label: "Transmutation", spellId: 17187, expires: unix(NOW) - 48 * HOUR }] }, { hash: "c", fileAt: new Date("2026-11-29T10:00:00Z") }));
    assert.deepEqual((await state())[0], [ELODIE, 17187, unix(FILE_AT) + 23 * HOUR]);
  });

  test("client français puis anglais : les groupes qui partagent un sort fusionnent", async () => {
    await sync(payload(FRENCH));
    // Client anglais, sorts encore inconnus de « Transmutation » : un groupe à part, pour l'instant.
    await sync(
      payload({ [ELODIE]: [{ label: "Transmute", spellId: 11480, expires: unix(NOW) + 20 * HOUR }], [ZOE]: [{ label: "Mooncloth", spellId: 18560, expires: unix(NOW) - 2 * HOUR }] }, { hash: "d" }),
    );
    assert.deepEqual(
      (await groups()).map((group) => [group.label, group.spells, group.labels]),
      [
        ["Transmutation", [11479, 17187], ["transmutation"]],
        ["Étoffe lunaire", [18560], ["mooncloth", "étoffe lunaire"]],
        ["Transmute", [11480], ["transmute"]],
      ],
    );

    // Puis « Transmute » avec un sort de « Transmutation » : un seul groupe, toutes langues.
    await sync(payload({ [ZOE]: [{ label: "Transmute", spellId: 17187, expires: unix(NOW) + 5 * HOUR + 1 }] }, { hash: "e" }));
    assert.deepEqual(
      (await groups()).map((group) => [group.label, group.spells, group.labels]),
      [
        ["Transmutation", [11479, 11480, 17187], ["transmutation", "transmute"]],
        ["Étoffe lunaire", [18560], ["mooncloth", "étoffe lunaire"]],
      ],
    );
    // Élodie : 17187 (FR) et 11480 (EN) ; Zoé : une seule utilisation malgré les deux libellés.
    const uses = await database.db
      .select({ guid: t.characters.guid, spellId: t.cooldownUses.spellId })
      .from(t.cooldownUses)
      .innerJoin(t.characters, eq(t.characters.id, t.cooldownUses.characterId))
      .orderBy(asc(t.characters.guid), asc(t.cooldownUses.spellId));
    assert.deepEqual(
      uses.map((use) => [use.guid, use.spellId]),
      [
        [ELODIE, 11480],
        [ELODIE, 17187],
        [ELODIE, 18560],
        [ZOE, 11479],
        [ZOE, 18560],
      ],
    );
  });

  test("un personnage d'un autre compte n'est jamais rattaché ; une fin aberrante est écartée et signalée", async () => {
    const result = await sync(
      payload({
        [ELODIE]: [{ label: "Transmutation", spellId: 17187, expires: unix(NOW) + 100 * 86_400 }],
        [MARTA]: [{ label: "Transmutation", spellId: 11479, expires: unix(NOW) + HOUR }],
      }),
    );
    assert.equal(result.status, "partial");
    assert.equal(await count(t.characterCooldowns), 0);
    const [imported] = await database.db.select().from(t.cooldownImports);
    assert.deepEqual([imported.charactersCount, imported.cooldownsCount], [1, 0]);
    const errors = (await database.db.select({ code: t.syncErrors.code, message: t.syncErrors.message }).from(t.syncErrors)).filter((row) => row.message.startsWith("Craft Tracker"));
    assert.deepEqual(errors, [{ code: AGENT_WARNING, message: "Craft Tracker : 1 fin de recharge à plus de 30 jours, ignorée (horloge du jeu ?)." }]);
  });

  test("une fin décalée de 2^32 ms (PC redémarré pendant la recharge) est corrigée", async () => {
    const real = unix(FILE_AT) + 3 * 86_400 + 2 * HOUR;
    // Cas relevé le 2026-12-02 : étoffe lunaire à 52,8 jours, 3,1 une fois corrigée.
    assert.equal(unwrapExpires(1_800_781_262, unix(new Date("2026-12-02T13:23:49Z"))), 1_800_781_262 - CLOCK_WRAP_SECONDS);
    // Fin normale, ou trop lointaine même corrigée : rendue telle quelle.
    assert.equal(unwrapExpires(real, unix(FILE_AT)), real);
    assert.equal(unwrapExpires(unix(FILE_AT) + 100 * 86_400, unix(FILE_AT)), unix(FILE_AT) + 100 * 86_400);

    const result = await sync(payload({ [ELODIE]: [{ label: "Etoffe lunaire", spellId: 18560, expires: real + CLOCK_WRAP_SECONDS }] }));
    assert.equal(result.status, "success");
    assert.deepEqual(await state(), [[ELODIE, 18560, real]]);
    assert.equal((await groups())[0].duration, 3 * 86_400 + 2 * HOUR);
  });

  test("Craft Tracker 2.1.0 : un cooldown d'objet (tamis à sel) est rangé sous l'opposé de son identifiant", async () => {
    const saltShaker = { label: "Tamis à sel", itemId: 15846, expires: unix(NOW) + 70 * HOUR, icon: 133849 };
    const result = await sync(payload({ [ELODIE]: [saltShaker, { label: "Transmutation : Fer en or", spellId: 11479, expires: unix(NOW) + HOUR }] }));

    assert.deepEqual([result.cooldownEntries, result.cooldownUses], [2, 2]);
    assert.deepEqual(await state(), [
      [ELODIE, -15846, unix(NOW) + 70 * HOUR],
      [ELODIE, 11479, unix(NOW) + HOUR],
    ]);
    assert.deepEqual(
      (await groups()).map((group) => [group.label, group.spells]),
      [
        ["Tamis à sel", [-15846]],
        ["Transmutation : Fer en or", [11479]],
      ],
    );

    // Un cooldown est un sort ou un objet, jamais les deux ni aucun.
    const parse = (cooldown: Record<string, unknown>) => syncPayloadSchema.safeParse(payload({ [ELODIE]: [cooldown as Cooldown] })).success;
    assert.equal(parse(saltShaker), true);
    assert.equal(parse({ ...saltShaker, spellId: 19566 }), false);
    assert.equal(parse({ label: "Rien", expires: unix(NOW) }), false);
  });

  test("Craft Tracker 2.1.1 : une fin ramenée à l'heure d'un combat ne remplace pas la recharge connue", async () => {
    await sync(payload(FRENCH));
    const later = (hours: number) => new Date(FILE_AT.getTime() + hours * HOUR * 1000);

    // Fichier écrit 30 h après : la transmutation (23 h, prête depuis 7 h) ramenée à la fin d'un combat.
    // L'étoffe lunaire, sans durée apprise, rien ne prouve l'erreur : sa fin est gardée.
    const bumped = await sync(
      payload(
        {
          [ELODIE]: [
            { label: "Transmutation", spellId: 17187, expires: unix(later(29)) },
            { label: "Étoffe lunaire", spellId: 18560, expires: unix(later(29)) },
          ],
        },
        { hash: "g", fileAt: later(30) },
      ),
      new Date(later(30).getTime() + 60_000),
    );
    assert.deepEqual([bumped.cooldownImports, bumped.cooldownUses], [1, 1]);
    assert.deepEqual((await state()).slice(0, 2), [
      [ELODIE, 17187, unix(FILE_AT) + 23 * HOUR],
      [ELODIE, 18560, unix(later(29))],
    ]);
    assert.equal(await count(t.cooldownUses), 4);

    // Une vraie utilisation finit au moins une durée après la fin connue : comptée, même vue après coup.
    const real = await sync(
      payload({ [ELODIE]: [{ label: "Transmutation", spellId: 17187, expires: unix(later(47)) }] }, { hash: "h", fileAt: later(48) }),
      new Date(later(48).getTime() + 60_000),
    );
    assert.deepEqual([real.cooldownImports, real.cooldownUses], [1, 1]);
    assert.deepEqual((await state())[0], [ELODIE, 17187, unix(later(47))]);
  });

  test("un personnage cité par le fichier est suivi, même sans recharge ; un fichier plus ancien ne recule pas la date", async () => {
    const seen = async () => (await database.db.select({ guid: t.characters.guid, at: t.characters.craftTrackerAt }).from(t.characters)).filter((row) => row.at !== null).map((row) => [row.guid, row.at!.toISOString()]);
    await sync(payload({ [ELODIE]: [] }));
    assert.deepEqual(await seen(), [[ELODIE, FILE_AT.toISOString()]]);
    const older = new Date(FILE_AT.getTime() - 5 * HOUR * 1000);
    await sync(payload({ [ELODIE]: [] }, { hash: "g", fileAt: older }));
    assert.deepEqual(await seen(), [[ELODIE, FILE_AT.toISOString()]]);
  });

  test("la durée apprise ne fait que croître", async () => {
    await sync(payload(FRENCH));
    await sync(payload({ [ELODIE]: [{ label: "Transmutation", spellId: 17187, expires: unix(FILE_AT) + 23 * HOUR }] }, { hash: "f", fileAt: new Date(FILE_AT.getTime() + 5 * HOUR * 1000) }));
    assert.equal((await groups())[0].duration, 23 * HOUR);
  });

  test("un compte supprimé emporte ses cooldowns et ses imports", async () => {
    await sync(payload(FRENCH));
    const [account] = await database.db.select({ id: t.wowAccounts.id }).from(t.wowAccounts).orderBy(asc(t.wowAccounts.id)).limit(1);
    const deleted = await deleteAccount(database.db, account.id);
    assert.ok(deleted);
    assert.deepEqual([await count(t.characterCooldowns), await count(t.cooldownUses), await count(t.cooldownImports)], [0, 0, 0]);
    // Le référentiel des groupes reste : il ne dépend d'aucun personnage.
    assert.equal(await count(t.cooldownGroups), 2);
  });
});
