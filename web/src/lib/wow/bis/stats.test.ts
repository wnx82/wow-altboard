import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { TooltipLine, TooltipTone } from "../wowhead-tooltip";
import { parseEffect, readItemStats } from "./stats";

// Bulles relevées chez Wowhead (WoW Forever, français) le 2026-12-10, réduites à leurs lignes.
const text = (value: string, tone?: TooltipTone, indent?: boolean): TooltipLine => ({ type: "text", segments: [{ text: value, ...(tone ? { tone } : {}) }], ...(indent ? { indent: true } : {}) });
const pair = (left: string, right: string): TooltipLine => ({ type: "pair", left: [{ text: left }], right: [{ text: right }] });

describe("readItemStats", () => {
  it("couronne du sorcier : statistiques, effets « Équipé : » et ensemble avec ses bonus", () => {
    const stats = readItemStats([
      text("Niveau d'objet 60", "gold"),
      text("Lié quand ramassé"),
      pair("Tête", "Tissu"),
      text("Armure : 75"),
      text("+12 Endurance"),
      text("+25 Intelligence"),
      text("Durabilité 60 / 60"),
      text("Classes : Mage"),
      text("Équipé : augmente vos chances de coup critique de 1.0%.", "q2"),
      text("Équipé : augmente les dégâts et les soins des sorts et effets magiques de 21 au maximum.", "q2"),
      text("Équipé : vos sorts pénètrent 3 de la résistance magique.", "q2"),
      text("Tenue de parade de sorcier (8 pièces)", "gold"),
      text("Bottes du sorcier", "q0", true),
      text("Heaume du sorcier", "q0", true),
      text("(2) Set : +8 à toutes les résistances.", "q0"),
      text("(3) Set : Rend 8 points de mana toutes les 5 secondes.", "q0"),
      text("(4) Set : Vos incantations de sorts ont 5 % de chances de vous donner 200 points de mana. (Chance d'occurence :5%)", "q0"),
      text("(6) Set : Augmente les dégâts et les soins produits par les sorts et effets magiques de 23 au maximum.", "q0"),
      { type: "money", copper: 20561 },
    ]);
    assert.deepEqual(stats.stats, { armor: 75, sta: 12, int: 25, crit: 1, spellPower: 21, spellPen: 3 });
    assert.equal(stats.unique, false);
    assert.equal(stats.set?.name, "Tenue de parade de sorcier");
    assert.equal(stats.set?.size, 8);
    assert.deepEqual(
      stats.set?.bonuses.map((bonus) => [bonus.count, bonus.stats]),
      [
        [2, { fireRes: 8, natureRes: 8, frostRes: 8, shadowRes: 8, arcaneRes: 8 }],
        [3, { mp5: 8 }],
        [4, {}],
        [6, { spellPower: 23 }],
      ],
    );
    assert.equal(stats.set?.bonuses[1].text, "Rend 8 points de mana toutes les 5 secondes.");
  });

  it("résistance au feu, mana, défense, blocage et objet unique", () => {
    assert.deepEqual(readItemStats([text("Armure : 43"), text("+7 Endurance"), text("+16 à la résistance Feu")]).stats, { armor: 43, sta: 7, fireRes: 16 });
    assert.deepEqual(readItemStats([text("+8 Intelligence"), text("Rend +9 points de mana toutes les 5 secondes.", "q2"), text("+7 à la résistance Feu")]).stats, {
      int: 8,
      mp5: 9,
      fireRes: 7,
    });
    const shield = readItemStats([pair("Main gauche", "Bouclier"), text("Armure : 2153"), text("Bloquer : 40"), text("+8 à la résistance Feu"), text("Équiper : Défense augmentée de +10.", "q2")]);
    assert.deepEqual(shield.stats, { armor: 2153, blockValue: 40, fireRes: 8, defense: 10 });
    const ring = readItemStats([text("Unique - Équipé"), pair("Doigt", ""), text("+14 Force"), text("+13 Endurance")]);
    assert.equal(ring.unique, true);
    assert.deepEqual(ring.stats, { str: 14, sta: 13 });
  });

  it("armes : dégâts par seconde, puissance d'attaque, toucher et critique", () => {
    const axe = readItemStats([pair("Deux mains", "Hache"), pair("Dégâts : 153 - 256", "Vitesse 3.80"), text("(53.82 dégâts par seconde)"), text("+13 Endurance"), text("Équiper : +62 de puissance d’attaque.", "q2")]);
    assert.deepEqual(axe.stats, { dps: 53.82, sta: 13, ap: 62 });
    const helm = readItemStats([text("+18 Force"), text("Équipé : augmente vos chances de toucher de 2.0%.", "q2"), text("Équipé : augmente vos chances de coup critique de 2.0%.", "q2")]);
    assert.deepEqual(helm.stats, { str: 18, hit: 2, crit: 2 });
  });

  it("bijou : critique des sorts chiffré, « Utilise : » gardé en texte", () => {
    const trinket = readItemStats([
      text("Unique - Équipé"),
      text("Équipé : Améliore de 1.0 % vos chances d’infliger un coup critique avec vos sorts.", "q2"),
      text("Utilise : Augmente les chances de toucher de vos sorts de 7 % pendant 20 sec. (5 Min Recharge)", "q2"),
    ]);
    assert.deepEqual(trinket.stats, { spellCrit: 1 });
    assert.deepEqual(trinket.unscored, ["Utilise : Augmente les chances de toucher de vos sorts de 7 % pendant 20 sec. (5 Min Recharge)"]);
  });

  it("suffixe aléatoire et ensemble de deux pièces", () => {
    assert.deepEqual(readItemStats([text("Armure : 59"), text("+6 Intelligence", "q1"), text("+6 Esprit", "q1")]).stats, { armor: 59, int: 6, spi: 6 });
    const legs = readItemStats([
      text("Équiper : +46 de puissance d’attaque.", "q2"),
      text("Armure de diablosaure (2 pièces)", "gold"),
      text("Jambières diablosaures", "q0", true),
      text("Gantelets diablosaures", "q0", true),
      text("(2) Set : Augmente vos chances de toucher de 2.0 %.", "q0"),
    ]);
    assert.deepEqual(legs.stats, { ap: 46 });
    assert.deepEqual(legs.set, { name: "Armure de diablosaure", size: 2, bonuses: [{ count: 2, stats: { hit: 2 }, text: "Augmente vos chances de toucher de 2.0 %." }] });
  });
});

describe("parseEffect", () => {
  it("écoles de magie, soins, puissance d'attaque à distance", () => {
    assert.deepEqual(parseEffect("augmente les dégâts infligés par les sorts et effets de feu de 20 au maximum"), { fireDamage: 20 });
    assert.deepEqual(parseEffect("augmente les soins prodigués par les sorts et effets de 44 au maximum"), { healing: 44 });
    assert.deepEqual(parseEffect("+24 à la puissance d'attaque à distance"), { rap: 24 });
    assert.deepEqual(parseEffect("+14 à la puissance d'attaque. cet effet est triplé dans les forêts et les prairies"), { ap: 14 });
  });

  it("un effet déclenché n'est pas une caractéristique", () => {
    assert.equal(parseEffect("un coup qui vous touche en combat a 2 % de chances d'immobiliser le personnage assaillant pendant 3 sec"), null);
    assert.equal(parseEffect("vos attaques en mêlée ont une chance de vous rendre 10 points de vie"), null);
  });
});
