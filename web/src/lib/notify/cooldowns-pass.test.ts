import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { openTestDatabase, type TestDatabase } from "@/db/testing";
import { createAgentToken } from "@/lib/agent-tokens";
import { brusselsMidnight } from "@/lib/professions/period";
import { readWatchedCooldowns, writeWatchedCooldowns } from "@/lib/professions/watched";
import { cooldownDocument, NOW } from "@/lib/professions/test-document";
import { processSync } from "@/lib/sync/process";
import { weeklyFacts } from "./collect";
import { readNotifySettings, writeNotifySettings } from "./config";
import { weeklyEvent } from "./events";
import { notifyPass } from "./runtime";

// Passage des notifications sur la base de test, après une vraie synchronisation du document
// fictif des métiers : Élodie (transmutation d'arcanite prête, composants manquants), Zoé
// (transmutation de vrai-argent en recharge pour 22 h 30), Ægir (tamis à sel prêt). Le webhook est
// simulé : rien ne sort du test.

const HOUR = 3_600_000;
const at = (hours: number) => new Date(NOW.getTime() + hours * HOUR);

describe("notifications des cooldowns : passage en base", () => {
  let database: TestDatabase;
  let sent: { event: string; text: string; data: Record<string, unknown> }[];
  const webhook = (async (_url: string, init: RequestInit) => {
    sent.push(JSON.parse(String(init.body)));
    return new Response(null, { status: 204 });
  }) as unknown as typeof fetch;
  const pass = (now: Date) => notifyPass(database.db, now, webhook);

  before(async () => {
    database = await openTestDatabase();
  });
  after(() => database.close());
  beforeEach(async () => {
    await database.reset();
    sent = [];
    const { id } = await createAgentToken(database.db, "PC de test");
    assert.equal((await processSync(database.db, cooldownDocument(), { tokenId: id, requestId: "test", now: NOW })).status, "success");
  });

  test("à cocher soi-même : un webhook sans liste d'événements n'envoie aucun cooldown", async () => {
    await writeNotifySettings(database.db, { url: "https://n8n.exemple/w" }, NOW);
    const settings = await readNotifySettings(database.db);
    assert.equal(settings.events.includes("weekly"), true);
    assert.equal(
      settings.events.some((key) => key.startsWith("cooldown")),
      false,
    );
  });

  test("relevé sans annonce, puis bientôt disponible, résumé du matin et disponible, chacun une fois", async () => {
    await writeNotifySettings(database.db, { url: "https://n8n.exemple/w", events: ["cooldownReady", "cooldownSoon", "cooldownDaily"] }, NOW);
    // Le vrai-argent de Zoé suivi, avec le rappel par défaut (une heure).
    await writeWatchedCooldowns(database.db, { spells: [11480, 17187], noticeMinutes: 60 }, NOW);
    // Premier passage : l'état des notifications naît ; deuxième : celui des cooldowns. Rien du passé.
    await pass(NOW);
    await pass(at(0.1));
    assert.equal(sent.length, 0);

    // Mercredi 2 décembre, 10 h 36 à Bruxelles : Zoé dans moins d'une heure, et le résumé du matin.
    await pass(at(21.6));
    assert.deepEqual(
      sent.map((event) => event.event),
      ["cooldown.soon", "cooldown.daily"],
    );
    assert.match(sent[0].text, /^Transmutation disponible pour Zoé D'Ambre dans \d+ min\.$/);
    assert.match(sent[1].text, /^Cooldowns de métier ce matin : 2 disponibles \(.*Transmutation pour Élodie Brisefer, composants manquants.*\), 1 dans les 24 heures/);
    await pass(at(21.7));
    assert.equal(sent.length, 2);

    await pass(at(23));
    assert.deepEqual(
      sent.slice(2).map((event) => [event.event, event.text]),
      [["cooldown.ready", "Transmutation disponible pour Zoé D'Ambre (composants manquants). Bénéfice estimé : 3 po 25 pa 0 pc."]],
    );
    await pass(at(23.1));
    assert.equal(sent.length, 3);
  });

  test("par défaut, seuls l'étoffe lunaire et l'arcanite sont annoncés ; le résumé du matin couvre tout", async () => {
    assert.deepEqual(await readWatchedCooldowns(database.db), { spells: [18560, 17187], noticeMinutes: 60 });
    await writeNotifySettings(database.db, { url: "https://n8n.exemple/w", events: ["cooldownReady", "cooldownSoon", "cooldownDaily"] }, NOW);
    await pass(NOW);
    await pass(at(0.1));
    // Zoé (vrai-argent, non suivi) : ni rappel ni disponibilité ; elle reste dans le résumé du matin.
    await pass(at(21.6));
    await pass(at(23));
    assert.deepEqual(
      sent.map((event) => event.event),
      ["cooldown.daily"],
    );
    assert.match(sent[0].text, /Transmutation pour Zoé D'Ambre à /);
  });

  test("rappel réglé à deux heures : annoncé deux heures avant la fin, une seule fois", async () => {
    await writeNotifySettings(database.db, { url: "https://n8n.exemple/w", events: ["cooldownSoon"] }, NOW);
    await writeWatchedCooldowns(database.db, { spells: [11480], noticeMinutes: 120 }, NOW);
    await pass(NOW);
    await pass(at(0.1));
    await pass(at(20.4));
    assert.equal(sent.length, 0);
    await pass(at(20.6));
    assert.deepEqual(
      sent.map((event) => [event.event, event.text]),
      [["cooldown.soon", "Transmutation disponible pour Zoé D'Ambre dans 1 h 54."]],
    );
    await pass(at(21.6));
    assert.equal(sent.length, 1);
  });

  test("décochés : l'état est effacé, et l'activation suivante ne rappelle rien du passé", async () => {
    await writeNotifySettings(database.db, { url: "https://n8n.exemple/w", events: ["level"] }, NOW);
    await writeWatchedCooldowns(database.db, { spells: [11480], noticeMinutes: 60 }, NOW);
    await pass(NOW);
    await pass(at(23));
    await writeNotifySettings(database.db, { events: ["cooldownReady"] }, at(23));
    // Zoé est disponible depuis 30 minutes : l'activation ne l'annonce pas.
    await pass(at(23.1));
    await pass(at(23.2));
    assert.equal(sent.length, 0);
  });

  test("rapport hebdomadaire : cooldowns lancés de la semaine", async () => {
    const facts = await weeklyFacts(database.db, "2026-11-30", brusselsMidnight("2026-11-30"), brusselsMidnight("2026-12-07"));
    assert.deepEqual(facts.cooldowns, {
      uses: 3,
      groups: [
        { label: "Transmutation", uses: 2 },
        { label: "Tamis à sel", uses: 1 },
      ],
    });
    assert.match(weeklyEvent(facts).text, /cooldowns de métier lancés : 3 \(Transmutation 2, Tamis à sel 1\)\.$/);
  });
});
