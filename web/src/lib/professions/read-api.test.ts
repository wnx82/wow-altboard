import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import * as t from "@/db/schema";
import { openTestDatabase, type TestDatabase } from "@/db/testing";
import { createAgentToken, parseBearerToken } from "@/lib/agent-tokens";
import { listCharacters } from "@/lib/dashboard/queries";
import { RateLimiter } from "@/lib/rate-limit";
import { createReadToken, listReadTokens, parseReadBearer, revokeReadToken } from "@/lib/read-tokens";
import { processSync } from "@/lib/sync/process";
import { buildWorkbook } from "@/lib/xlsx/workbook";
import { loadProductionCenter } from "./center";
import { PROFESSIONS_VIEWS, professionsSheets, sheetToCsv, viewSheet } from "./export";
import { handleProfessionsRead, READS_PER_MINUTE } from "./read-api";
import { cooldownDocument, NOW } from "./test-document";

// API de lecture et exports de la page Production, sur la base de test après une vraie
// synchronisation du document fictif des métiers.

let database: TestDatabase;
let agentToken: string;

const request = (headers: Record<string, string> = {}) => new Request("http://localhost/api/read/professions", { headers });
const read = (req: Request, options: { session?: boolean; limiter?: RateLimiter } = {}) =>
  handleProfessionsRead(req, {
    db: database.db,
    rateLimiter: options.limiter ?? new RateLimiter(),
    getSession: async () => (options.session ? { userId: 1, email: "qa@example.test" } : null),
    now: NOW,
    log: () => {},
  });

describe("API de lecture des métiers", () => {
  before(async () => {
    database = await openTestDatabase();
    await database.reset();
    const created = await createAgentToken(database.db, "PC de test");
    agentToken = created.token;
    assert.equal((await processSync(database.db, cooldownDocument(), { tokenId: created.id, requestId: "test", now: NOW })).status, "success");
  });
  after(() => database.close());

  test("jetons de lecture et d'agent disjoints : aucun ne vaut pour l'autre", async () => {
    const { token } = await createReadToken(database.db, "n8n");
    assert.match(token, /^wabr_/);
    assert.equal(parseReadBearer(`Bearer ${agentToken}`), null);
    assert.equal(parseBearerToken(`Bearer ${token}`), null);
    assert.equal((await read(request({ authorization: `Bearer ${agentToken}` }))).status, 401);
    // Seule l'empreinte est stockée.
    const rows = await database.db.select({ hash: t.readTokens.tokenHash }).from(t.readTokens);
    assert.equal(
      rows.some((row) => row.hash.includes(token)),
      false,
    );
  });

  test("jeton valide : document JSON des cooldowns et du plan, usage daté, sans identifiant de compte", async () => {
    const { id, token } = await createReadToken(database.db, "Claude");
    const response = await read(request({ authorization: `Bearer ${token}` }));
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    const document = await response.json();
    assert.equal(document.source, "wow-altboard");
    assert.equal(document.format, 1);
    assert.deepEqual(
      document.cooldowns.map((row: { character: string; cooldown: string; state: string }) => [row.character, row.cooldown, row.state]),
      // Ordre de l'écran : disponibles d'abord, état inconnu en dernier.
      [
        ["Ægir Çélèste", "Tamis à sel", "ready"],
        ["Élodie Brisefer", "Transmutation", "missing"],
        ["Zoé D'Ambre", "Transmutation", "cooldown"],
        ["Élodie Brisefer", "Objet 3577", "unknown"],
        ["Noël L’Hermite", "Objet 3577", "unknown"],
      ],
    );
    assert.equal(document.shopping.totalCopper, 630_000);
    const tokens = await listReadTokens(database.db);
    assert.equal(tokens.find((entry) => entry.id === id)?.lastUsedAt?.getTime(), NOW.getTime());
    // L'empreinte d'un compte ne sort jamais ; seul son libellé masqué de l'écran (« Compte 11…#1 ») figure.
    const accounts = await database.db.select({ key: t.wowAccounts.accountKey }).from(t.wowAccounts);
    const text = JSON.stringify(document);
    for (const account of accounts) assert.equal(text.includes(account.key), false);
    assert.equal(document.cooldowns[0].account, "Compte 11…#1");
  });

  test("refus : jeton révoqué, mal formé, absent sans session ; la session suffit", async () => {
    const { id, token } = await createReadToken(database.db, "Révoqué");
    assert.equal(await revokeReadToken(database.db, id, NOW), true);
    assert.equal((await read(request({ authorization: `Bearer ${token}` }))).status, 401);
    assert.equal((await read(request({ authorization: "Bearer wabr_court" }))).status, 401);
    const anonymous = await read(request());
    assert.equal(anonymous.status, 401);
    assert.equal(anonymous.headers.get("www-authenticate"), 'Bearer realm="wow-altboard"');
    assert.equal((await read(request(), { session: true })).status, 200);
  });

  test("débit limité par jeton, et blocage après trop de jetons refusés", async () => {
    const { token } = await createReadToken(database.db, "Débit");
    const limiter = new RateLimiter(() => NOW.getTime());
    for (let index = 0; index < READS_PER_MINUTE.max; index++) limiter.consume(`read:token:${(await listReadTokens(database.db))[0].id}`, READS_PER_MINUTE);
    const limited = await read(request({ authorization: `Bearer ${token}` }), { limiter });
    assert.equal(limited.status, 429);
    assert.equal(limited.headers.get("retry-after"), "60");

    const blocked = new RateLimiter(() => NOW.getTime());
    for (let index = 0; index < 20; index++) await read(request({ authorization: "Bearer wabr_mauvais" }), { limiter: blocked });
    assert.equal((await read(request({ authorization: `Bearer ${token}` }), { limiter: blocked })).status, 429);
  });

  test("exports : classeur complet, une vue par CSV, sans formule interprétable", async () => {
    const center = await loadProductionCenter(database.db, await listCharacters(database.db), NOW, null);
    const sheets = professionsSheets(center, NOW);
    assert.deepEqual(
      sheets.map((sheet) => sheet.name),
      ["Résumé", "Cooldowns", "Plan du jour", "Liste de courses", "Recettes", "Métiers à monter"],
    );
    assert.deepEqual(
      PROFESSIONS_VIEWS.map((view) => viewSheet(sheets, view).name),
      ["Cooldowns", "Plan du jour", "Liste de courses", "Recettes", "Métiers à monter"],
    );
    const csv = sheetToCsv(viewSheet(sheets, "courses"));
    assert.equal(csv.startsWith("﻿Objet,Identifiant,Quantité,Prix unitaire (po),Où,Total (po),Pour\r\n"), true);
    assert.equal(csv.split("\r\n").length, 4);
    assert.equal(buildWorkbook(sheets).subarray(0, 2).toString(), "PK");

    const hostile = sheetToCsv({ name: "x", columns: [{ header: "a" }, { header: "b" }], rows: [["=1+1", 'dit "oui", puis'], [-5, null]] });
    assert.equal(hostile, `﻿a,b\r\n'=1+1,"dit ""oui"", puis"\r\n-5,\r\n`);
  });
});
