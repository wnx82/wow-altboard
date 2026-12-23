import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { eq } from "drizzle-orm";
import * as t from "@/db/schema";
import { openTestDatabase, type TestDatabase } from "@/db/testing";
import { createAgentToken } from "@/lib/agent-tokens";
import { readHomeLayout } from "@/lib/dashboard/home-layout";
import { readPreferences, writeHomeLayout, writePins } from "@/lib/preferences/store";
import { cooldownDocument, NOW } from "@/lib/professions/test-document";
import { processSync } from "@/lib/sync/process";
import { readNotifySettings, writeNotifySettings } from "./config";
import { parseCharacterIds, readRestMuted, restedNotifications, writeRestMuted } from "./rested";
import { notifyPass } from "./runtime";

const HOUR = 3_600_000;
const at = (hours: number) => new Date(NOW.getTime() + hours * HOUR);
const character = (id: number, percent: number, extra: Record<string, unknown> = {}) => ({
  id,
  name: `Perso${id}`,
  level: 20 as number | null,
  xpMax: 1_000,
  restedXp: percent * 10,
  zone: "Hurlevent" as string | null,
  sourceLastSeenAt: NOW.toISOString(),
  hidden: false,
  account: { id: 1, label: "Compte" } as Parameters<typeof restedNotifications>[0][number]["account"],
  ...extra,
});

describe("repos plein : qui annoncer", () => {
  test("premier relevé sans annonce, puis une fois par repos", () => {
    const first = restedNotifications([character(1, 150), character(2, 140)], null, [], NOW);
    assert.deepEqual([first.event, first.rested], [null, [1]]);
    // 16 h de plus dans une capitale : le deuxième atteint 150 %.
    const second = restedNotifications([character(1, 150), character(2, 140)], first.rested, [], at(16));
    assert.equal(second.event?.event, "character.rested");
    assert.equal(second.event?.text, "Perso2, niveau 20, a son repos plein : le jouer rapporte double, attendre ne rapporte plus rien.");
    assert.equal(restedNotifications([character(1, 150), character(2, 140)], second.rested, [], at(17)).event, null);
    // Joué, puis reposé de nouveau : une nouvelle annonce.
    const played = restedNotifications([character(1, 60)], second.rested, [], at(18));
    assert.deepEqual(played.rested, []);
    assert.ok(restedNotifications([character(1, 150)], played.rested, [], at(300)).event);
  });

  test("hors capitale : annoncé dès que c'est possible, avec la réserve", () => {
    const { event } = restedNotifications([character(1, 145, { zone: "Tanaris" })], [], [], at(8));
    assert.match(event!.text, /^Perso1, niveau 20, a son repos plein \(s'il est dans une auberge\) :/);
    assert.deepEqual((event!.data.characters as { certain: boolean }[]).map((fact) => fact.certain), [false]);
  });

  test("coupé, masqué, sous le niveau 10 ou au niveau 60 : jamais annoncé", () => {
    const list = [character(1, 150), character(2, 150, { hidden: true }), character(3, 150, { level: 9 }), character(4, 150, { level: 60 }), character(5, 150, { level: null })];
    const { event, rested } = restedNotifications(list, [], [1], NOW);
    assert.equal(event, null);
    // Coupé, mais retenu : le rétablir n'annonce rien du passé.
    assert.deepEqual(rested, [1]);
  });

  test("plusieurs à la fois : une seule notification", () => {
    const { event } = restedNotifications([character(1, 150), character(2, 150, { zone: null, level: 41 })], [], [], NOW);
    assert.equal(event!.text, "2 personnages ont leur repos plein : Perso1 niveau 20, Perso2 niveau 41.");
  });

  test("identifiants du formulaire", () => {
    assert.deepEqual(parseCharacterIds(["3", "3", "0", "-1", "1.5", "x", 4, "12"]), [3, 12]);
  });
});

describe("repos plein et préférences : en base", () => {
  let database: TestDatabase;
  let sent: { event: string; data: { characters: { character: string }[] } }[];
  const webhook = (async (_url: string, init: RequestInit) => {
    sent.push(JSON.parse(String(init.body)));
    return new Response(null, { status: 204 });
  }) as unknown as typeof fetch;

  before(async () => {
    database = await openTestDatabase();
  });
  after(() => database.close());
  beforeEach(async () => {
    await database.reset();
    sent = [];
    const { id } = await createAgentToken(database.db, "PC de test");
    assert.equal((await processSync(database.db, cooldownDocument(), { tokenId: id, requestId: "test", now: NOW })).status, "success");
    // Tous au niveau maximum, sauf Élodie et Zoé, dans une capitale et presque au maximum.
    await database.db.update(t.characters).set({ level: 60 });
    for (const name of ["Élodie Brisefer", "Zoé D'Ambre"]) {
      await database.db.update(t.characters).set({ level: 30, xpMax: 47_400, restedXp: 70_000, zone: "Forgefer", sourceLastSeenAt: NOW }).where(eq(t.characters.name, name));
    }
  });

  test("à cocher soi-même ; relevé sans annonce, puis annoncé une fois, sauf le personnage coupé", async () => {
    const { db } = database;
    await writeNotifySettings(db, { url: "https://n8n.exemple/w" }, NOW);
    assert.equal((await readNotifySettings(db)).events.includes("rested"), false);
    await writeNotifySettings(db, { events: ["rested"] }, NOW);

    const rows = await db.select({ id: t.characters.id, name: t.characters.name }).from(t.characters).where(eq(t.characters.level, 30));
    assert.equal(rows.length, 2);
    const zoe = rows.find((row) => row.name.startsWith("Zoé"))!;
    assert.deepEqual(await writeRestMuted(db, rows.map((row) => row.id), rows.filter((row) => row !== zoe).map((row) => row.id), NOW), [zoe.id]);

    await notifyPass(db, NOW, webhook);
    await notifyPass(db, at(0.1), webhook);
    assert.equal(sent.length, 0);
    await notifyPass(db, at(24), webhook);
    await notifyPass(db, at(25), webhook);
    assert.deepEqual(
      sent.map((event) => [event.event, event.data.characters.map((fact) => fact.character)]),
      [["character.rested", ["Élodie Brisefer"]]],
    );

    // Décoché : l'état est effacé.
    await writeNotifySettings(db, { events: ["level"] }, NOW);
    await notifyPass(db, at(26), webhook);
    const [state] = await db.select({ rested: t.notificationState.restedCharacters }).from(t.notificationState);
    assert.equal(state.rested, null);
  });

  test("un personnage coupé que la page ne propose plus le reste ; tout recocher vide la liste", async () => {
    const { db } = database;
    assert.deepEqual(await writeRestMuted(db, [1, 2], [2], NOW), [1]);
    assert.deepEqual(await writeRestMuted(db, [2, 3], [2], NOW), [1, 3]);
    assert.deepEqual(await readRestMuted(db), [1, 3]);
    assert.deepEqual(await writeRestMuted(db, [1, 2, 3], [1, 2, 3], NOW), []);
    assert.deepEqual(await readRestMuted(db), []);
  });

  test("préférences propres à chaque compte du site ; la disposition d'origine n'est pas gardée", async () => {
    const { db } = database;
    const [first, second] = await db
      .insert(t.adminUsers)
      .values([
        { email: "a@exemple.test", passwordHash: "x" },
        { email: "b@exemple.test", passwordHash: "x" },
      ])
      .returning({ id: t.adminUsers.id });
    const layout = readHomeLayout({ order: ["characters"], hidden: ["podium"] });
    await writeHomeLayout(db, first.id, layout);
    assert.deepEqual(await writePins(db, first.id, ["/gear", "https://exemple.test", "/market"]), ["/gear", "/market"]);
    assert.deepEqual(await readPreferences(db, first.id), { home: layout, pins: ["/gear", "/market"] });
    assert.deepEqual(await readPreferences(db, second.id), { home: readHomeLayout(null), pins: [] });

    await writeHomeLayout(db, first.id, readHomeLayout(null));
    await writePins(db, first.id, []);
    const [row] = await db.select({ home: t.adminUsers.homeLayout, pins: t.adminUsers.pinnedPages }).from(t.adminUsers).where(eq(t.adminUsers.id, first.id));
    assert.deepEqual(row, { home: null, pins: null });
  });
});
