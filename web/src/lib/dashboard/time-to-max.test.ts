import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { buildPace, formatPlayHours, levelEffort, PACE_MIN_SAMPLES, timeToMax, timeToMaxDetail } from "./time-to-max";

const HOUR = 3600;
const PACE = { secondsPerEffort: 80, samples: 12 };
const rested = (low: number, high = low) => ({ recorded: low, low, high, capital: true });

describe("temps jusqu'au niveau maximum", () => {
  test("l'effort d'un niveau redonne l'expérience demandée par le jeu", () => {
    // Expérience relevée sur de vrais personnages de WoW Forever, arrondie à la centaine par le jeu.
    const real: [number, number][] = [[1, 400], [5, 2_800], [6, 3_600], [7, 4_500], [8, 5_400], [10, 7_600], [12, 10_100], [13, 11_400], [14, 12_900], [15, 14_400], [30, 47_400], [60, 217_400]];
    for (const [level, xp] of real) assert.equal(Math.round((levelEffort(level) * (45 + 5 * level)) / 100) * 100, xp, `niveau ${level}`);
  });

  test("rythme : médiane des niveaux mesurés, à partir du niveau 10", () => {
    const rows = [12, 13, 14, 41, 44].map((level) => ({ level, playedSeconds: levelEffort(level) * 80 }));
    assert.deepEqual(buildPace(rows), { secondsPerEffort: 80, samples: 5 });
    // Un niveau passé à attendre, un autre fait en donjon : la médiane ne bouge pas.
    const outliers = [...rows, { level: 24, playedSeconds: levelEffort(24) * 205 }, { level: 25, playedSeconds: levelEffort(25) * 33 }];
    assert.equal(buildPace(outliers)!.secondsPerEffort, 80);
    // Premiers niveaux, niveau maximum et niveaux sans mesure : ignorés.
    assert.deepEqual(buildPace([...rows, { level: 4, playedSeconds: 800 }, { level: 60, playedSeconds: 9e6 }, { level: 30, playedSeconds: null }]), { secondsPerEffort: 80, samples: 5 });
    assert.equal(buildPace([]), null);
    assert.equal(buildPace(rows.slice(0, PACE_MIN_SAMPLES - 1)), null);
  });

  test("niveau en cours au prorata, puis tous les suivants jusqu'au 59", () => {
    assert.deepEqual(timeToMax({ level: 59, xp: 0, xpMax: 209_800 }, PACE, null), { seconds: levelEffort(59) * 80, restSavesSeconds: 0, levels: 1 });
    assert.equal(timeToMax({ level: 59, xp: 104_900, xpMax: 209_800 }, PACE, null)!.seconds, (levelEffort(59) * 80) / 2);
    assert.equal(timeToMax({ level: 58, xp: null, xpMax: null }, PACE, null)!.seconds, (levelEffort(58) + levelEffort(59)) * 80);
  });

  test("repos : 150 % donnent au mieux 75 % d'un niveau, jamais plus que ce qui reste", () => {
    const start = timeToMax({ level: 40, xp: 0, xpMax: 90_700 }, PACE, rested(150))!;
    assert.equal(start.restSavesSeconds, levelEffort(40) * 0.75 * 80);
    // Fourchette : seule la valeur sûre compte.
    assert.equal(timeToMax({ level: 40, xp: 0, xpMax: 90_700 }, PACE, rested(20, 80))!.restSavesSeconds, levelEffort(40) * 0.1 * 80);
    const end = timeToMax({ level: 59, xp: 199_310, xpMax: 209_800 }, PACE, rested(150))!;
    assert.equal(end.restSavesSeconds, end.seconds);
  });

  test("rien à estimer : niveau maximum, niveau inconnu, pas de rythme", () => {
    assert.equal(timeToMax({ level: 60, xp: 0, xpMax: 217_400 }, PACE, null), null);
    assert.equal(timeToMax({ level: null, xp: null, xpMax: null }, PACE, null), null);
    assert.equal(timeToMax({ level: 30, xp: 0, xpMax: 47_400 }, null, null), null);
  });

  test("affichage en heures de jeu", () => {
    assert.equal(formatPlayHours(84.4 * HOUR), "≈ 84 h");
    assert.equal(formatPlayHours(25 * 60), "≈ 25 min");
    assert.equal(timeToMaxDetail({ seconds: 1, restSavesSeconds: 5_400, levels: 3 }, PACE), "Temps de jeu, au rythme de 12 niveaux mesurés. Le repos en épargne au mieux 1 h 30.");
    assert.equal(timeToMaxDetail({ seconds: 1, restSavesSeconds: 0, levels: 3 }, PACE), "Temps de jeu, au rythme de 12 niveaux mesurés.");
  });
});
