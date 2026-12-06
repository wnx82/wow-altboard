import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { CooldownRow } from "@/lib/professions/board";
import type { CooldownState } from "@/lib/professions/engine";
import type { NotifyEventKey } from "./config";
import { cooldownDigest, cooldownNotifications, type CooldownNotices } from "./cooldowns";

// Notifications des cooldowns : données fictives, aucune ne vient d'une partie réelle.

const HOUR = 3_600_000;
// Mardi 1er décembre 2026, 13 h à Bruxelles.
const NOW = new Date("2026-12-01T12:00:00Z");
const SOON = 3_600;
const ALL = new Set<NotifyEventKey>(["cooldownReady", "cooldownSoon", "cooldownIdle", "cooldownDaily"]);
const at = (ms: number) => new Date(NOW.getTime() + ms);

function row(characterId: number, name: string, label: string, expiresIn: number | null, settled: CooldownState = "ready", profitCopper: number | null = null): CooldownRow {
  return {
    characterId,
    characterName: name,
    realm: "Royaume",
    accountLabel: "Compte 11…#1",
    groupKey: `g${label.length}`,
    groupLabel: label,
    professionName: "Alchimie",
    expiresAt: expiresIn === null ? null : at(expiresIn).toISOString(),
    settled,
    profitCopper,
  } as CooldownRow;
}

describe("notifications des cooldowns de métier", () => {
  test("premier relevé : l'état est pris tel quel, rien n'est annoncé", () => {
    const rows = [row(1, "Élodie", "Transmutation", -2 * HOUR), row(2, "Zoé", "Transmutation", 30 * 60_000)];
    const first = cooldownNotifications(rows, null, NOW, SOON, ALL);
    assert.deepEqual(first.events, []);
    assert.deepEqual(Object.keys(first.notices).sort(), ["1:g13", "2:g13"]);
    // Rien n'a changé : toujours rien.
    assert.deepEqual(cooldownNotifications(rows, first.notices, at(60_000), SOON, ALL).events, []);
  });

  test("bientôt, puis disponible : une annonce de chaque, une seule fois", () => {
    const rows = [row(1, "Élodie", "Transmutation", 2 * HOUR, "ready", 225_000)];
    let notices = cooldownNotifications(rows, null, NOW, SOON, ALL).notices;

    const soon = cooldownNotifications(rows, notices, at(HOUR + 18 * 60_000), SOON, ALL);
    assert.deepEqual(
      soon.events.map((event) => [event.event, event.text]),
      [["cooldown.soon", "Transmutation disponible pour Élodie dans 42 min."]],
    );
    notices = soon.notices;
    assert.deepEqual(cooldownNotifications(rows, notices, at(HOUR + 30 * 60_000), SOON, ALL).events, []);

    const ready = cooldownNotifications(rows, notices, at(2 * HOUR + 60_000), SOON, ALL);
    assert.deepEqual(
      ready.events.map((event) => [event.event, event.text]),
      [["cooldown.ready", "Transmutation disponible pour Élodie. Bénéfice estimé : 22 po 50 pa 0 pc."]],
    );
    const [fact] = (ready.events[0].data as { cooldowns: { state: string; expiresAt: string; profitCopper: number }[] }).cooldowns;
    assert.equal(fact.state, "ready");
    assert.equal(fact.profitCopper, 225_000);
    assert.deepEqual(cooldownNotifications(rows, ready.notices, at(3 * HOUR), SOON, ALL).events, []);
  });

  test("état réel envoyé : disponibilité estimée, composants manquants ; jamais des données obsolètes", () => {
    const later = [
      row(1, "Élodie", "Transmutation", HOUR * 5, "estimated"),
      row(2, "Zoé", "Étoffe lunaire", HOUR * 5, "missing"),
      row(3, "Ægir", "Tamis à sel", HOUR * 5, "stale"),
    ];
    const notices = cooldownNotifications(later, null, NOW, SOON, ALL).notices;
    const { events } = cooldownNotifications(later, notices, at(6 * HOUR), SOON, ALL);
    assert.deepEqual(
      events.map((event) => event.text),
      [
        "2 cooldowns de métier disponibles : Transmutation pour Élodie (disponibilité estimée : le personnage a joué depuis le dernier relevé), Étoffe lunaire pour Zoé (composants manquants).",
      ],
    );
  });

  test("inutilisé depuis plus d'un jour : une annonce par recharge ; une relance remet à zéro", () => {
    const expired = [row(1, "Élodie", "Transmutation", -23 * HOUR)];
    let notices = cooldownNotifications(expired, null, NOW, SOON, ALL).notices;
    const idle = cooldownNotifications(expired, notices, at(2 * HOUR), SOON, ALL);
    assert.deepEqual(
      idle.events.map((event) => [event.event, event.text]),
      [["cooldown.idle", "Transmutation disponible pour Élodie depuis 1 j 1 h, sans relance."]],
    );
    notices = idle.notices;
    assert.deepEqual(cooldownNotifications(expired, notices, at(3 * HOUR), SOON, ALL).events, []);

    // Relancé : nouvelle fin de recharge, nouvelles annonces le moment venu.
    const relaunched = [row(1, "Élodie", "Transmutation", 20 * HOUR)];
    notices = cooldownNotifications(relaunched, notices, at(4 * HOUR), SOON, ALL).notices;
    assert.equal(notices["1:g13"], undefined);
    assert.deepEqual(
      cooldownNotifications(relaunched, notices, at(21 * HOUR), SOON, ALL).events.map((event) => event.event),
      ["cooldown.ready"],
    );
  });

  test("événement décoché : rien n'est envoyé, mais l'état avance", () => {
    const rows = [row(1, "Élodie", "Transmutation", HOUR * 2)];
    const notices = cooldownNotifications(rows, null, NOW, SOON, ALL).notices;
    const silent = cooldownNotifications(rows, notices, at(3 * HOUR), SOON, new Set(["cooldownSoon"]));
    assert.deepEqual(silent.events, []);
    assert.deepEqual(cooldownNotifications(rows, silent.notices, at(4 * HOUR), SOON, ALL).events, []);
  });

  test("cooldowns suivis seulement : les autres ne sont pas annoncés, et un suivi plus tardif ne rappelle pas le passé", () => {
    const rows = [row(1, "Élodie", "Étoffe lunaire", 2 * HOUR), row(2, "Zoé", "Transmutation", 2 * HOUR)];
    const watched = (candidate: CooldownRow) => candidate.groupLabel === "Étoffe lunaire";
    let notices = cooldownNotifications(rows, null, NOW, SOON, ALL, watched).notices;
    const soon = cooldownNotifications(rows, notices, at(HOUR + 30 * 60_000), SOON, ALL, watched);
    assert.deepEqual(
      soon.events.map((event) => event.text),
      ["Étoffe lunaire disponible pour Élodie dans 30 min."],
    );
    // L'état de Zoé avance quand même : la suivre ensuite n'annonce pas un « bientôt » déjà passé.
    notices = soon.notices;
    assert.equal(notices["2:g13"]?.soon, rows[1].expiresAt);
    assert.deepEqual(cooldownNotifications(rows, notices, at(HOUR + 40 * 60_000), SOON, ALL).events, []);
  });

  test("rappel réglable : deux heures avant, plusieurs cooldowns dans un seul message", () => {
    const rows = [row(1, "Élodie", "Étoffe lunaire", 3 * HOUR), row(2, "Zoé", "Transmutation", 3 * HOUR + 10 * 60_000)];
    const notices = cooldownNotifications(rows, null, NOW, 2 * SOON, ALL).notices;
    assert.deepEqual(cooldownNotifications(rows, notices, at(50 * 60_000), 2 * SOON, ALL).events, []);
    assert.deepEqual(
      cooldownNotifications(rows, notices, at(HOUR + 15 * 60_000), 2 * SOON, ALL).events.map((event) => event.text),
      ["2 cooldowns de métier bientôt disponibles : Étoffe lunaire pour Élodie (1 h 45), Transmutation pour Zoé (1 h 55)."],
    );
  });

  test("relevés sans fin de recharge (recette jamais vue en recharge) : jamais annoncés", () => {
    const rows = [row(1, "Élodie", "Transmutation", null, "unknown")];
    const notices: CooldownNotices = {};
    assert.deepEqual(cooldownNotifications(rows, notices, NOW, SOON, ALL), { events: [], notices: {} });
  });

  test("résumé du matin : à partir de 8 h, une fois par jour, rien quand il n'y a rien à dire", () => {
    const rows = [row(1, "Élodie", "Transmutation", -HOUR, "ready", 225_000), row(2, "Zoé", "Transmutation", 6 * HOUR + 11 * 60_000), row(3, "Ægir", "Tamis à sel", 30 * HOUR)];
    // 7 h 30 à Bruxelles : trop tôt.
    const early = new Date("2026-12-01T06:30:00Z");
    assert.deepEqual(cooldownDigest(rows, early, SOON, "2026-11-30", true), { event: null, day: "2026-11-30" });
    const digest = cooldownDigest(rows, NOW, SOON, "2026-11-30", true);
    assert.equal(digest.day, "2026-12-01");
    assert.equal(digest.event?.event, "cooldown.daily");
    assert.equal(
      digest.event?.text,
      "Cooldowns de métier ce matin : 1 disponible (Transmutation pour Élodie), 1 dans les 24 heures (Transmutation pour Zoé à 19:11). Bénéfice disponible estimé : 22 po 50 pa 0 pc.",
    );
    assert.deepEqual(cooldownDigest(rows, at(HOUR), SOON, digest.day, true), { event: null, day: "2026-12-01" });
    // Décoché : le jour avance sans envoi.
    assert.deepEqual(cooldownDigest(rows, NOW, SOON, "2026-11-30", false), { event: null, day: "2026-12-01" });
    // Rien de disponible ni dans les 24 heures : rien n'est envoyé.
    assert.deepEqual(cooldownDigest([row(3, "Ægir", "Tamis à sel", 30 * HOUR)], NOW, SOON, "2026-11-30", true), { event: null, day: "2026-12-01" });
  });
});
