import assert from "node:assert/strict";
import { test } from "node:test";
import type { Holding } from "@/lib/dashboard/inventory-view";
import type { BisStatus } from "./plan";
import { type OptionSort, readSort, sortOptions } from "./sort";

const holding = {} as Holding;
const option = (itemId: number, level: number | null, place: string, kind: BisStatus["kind"]) => ({ itemId, level, place, status: (kind === "equipped" || kind === "missing" ? { kind } : { kind, holding }) as BisStatus });
const OPTIONS = [option(1, 66, "Hyjal", "missing"), option(2, null, "Couture", "transfer"), option(3, 71, "Scholomance", "missing"), option(4, 66, "Couture", "equipped"), option(5, 60, "Hyjal", "held")];
const sorted = (sort: OptionSort) => sortOptions(OPTIONS, sort, { level: ({ level }) => level, place: ({ place }) => place }).map(({ itemId }) => itemId);

test("possibilités triées ; l'ordre de la source départage", () => {
  assert.deepEqual(sorted("classement"), [1, 2, 3, 4, 5]);
  assert.deepEqual(sorted("niveau"), [3, 1, 4, 5, 2], "niveau inconnu en dernier");
  assert.deepEqual(sorted("possession"), [4, 5, 2, 1, 3]);
  assert.deepEqual(sorted("provenance"), [2, 4, 1, 5, 3]);
  assert.deepEqual([readSort("niveau"), readSort("x"), readSort(null)], ["niveau", "classement", "classement"]);
});
