import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_HOME_LAYOUT, HOME_BLOCKS, isDefaultLayout, moveBlock, readHomeLayout } from "./home-layout";

const ALL = HOME_BLOCKS.map((block) => block.id);

test("sans réglage, ou avec un contenu illisible : la disposition d'origine", () => {
  for (const raw of [null, undefined, 3, "x", [], {}, { order: "play", hidden: 4 }]) assert.deepEqual(readHomeLayout(raw), DEFAULT_HOME_LAYOUT);
  assert.equal(isDefaultLayout(readHomeLayout(null)), true);
});

test("inconnus et doublons retirés ; un bloc absent revient après son voisin d'origine", () => {
  const layout = readHomeLayout({ order: ["servers", "podium", "podium", "ancien", 7, "characters"], hidden: ["gold", "gold", "ancien"] });
  assert.equal(new Set(layout.order).size, ALL.length);
  assert.deepEqual([...layout.order].sort(), [...ALL].sort());
  // « play » n'a aucun bloc avant lui : en tête ; « figures » suit « podium », « gold » suit « characters ».
  assert.equal(layout.order[0], "play");
  assert.deepEqual(
    layout.order.filter((id) => ["servers", "podium", "characters"].includes(id)),
    ["servers", "podium", "characters"],
  );
  assert.equal(layout.order[layout.order.indexOf("podium") + 1], "figures");
  assert.equal(layout.order[layout.order.indexOf("characters") + 1], "gold");
  assert.deepEqual(layout.hidden, ["gold"]);
  // Relue telle quelle : une disposition complète ne bouge plus.
  assert.deepEqual(readHomeLayout(layout), layout);
});

test("déplacer un bloc d'un rang, sans sortir de la liste", () => {
  assert.deepEqual(moveBlock(["a", "b", "c"], "b", -1), ["b", "a", "c"]);
  assert.deepEqual(moveBlock(["a", "b", "c"], "b", 1), ["a", "c", "b"]);
  assert.deepEqual(moveBlock(["a", "b", "c"], "a", -1), ["a", "b", "c"]);
  assert.deepEqual(moveBlock(["a", "b", "c"], "c", 1), ["a", "b", "c"]);
  assert.deepEqual(moveBlock(["a", "b"], "z", 1), ["a", "b"]);
});
