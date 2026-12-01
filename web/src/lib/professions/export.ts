import { brusselsDay } from "@/lib/wow/format";
import type { Cell, Sheet } from "@/lib/xlsx/workbook";
import type { ProductionCenter } from "./center";
import { STATE_LABELS } from "./engine";
import { sortRows, stateOf } from "./view";

// Exports de la page Production (Excel, CSV, JSON) et document de l'API de lecture : les mêmes
// données que l'écran, calculées à la même heure. Pur, sans base : les routes chargent le centre de
// production puis appellent ces fonctions.

/** Vues exportables une à une en CSV, dans l'ordre des feuilles du classeur (après « Résumé »). */
export const PROFESSIONS_VIEWS = ["cooldowns", "plan", "courses", "recettes", "metiers"] as const;
export type ProfessionsView = (typeof PROFESSIONS_VIEWS)[number];
export const isProfessionsView = (value: unknown): value is ProfessionsView => typeof value === "string" && (PROFESSIONS_VIEWS as readonly string[]).includes(value);

export const professionsFileName = (now: Date, extension: "xlsx" | "csv" | "json", view?: ProfessionsView) =>
  `AltBoard-production${view ? `-${view}` : ""}-${brusselsDay(now)}.${extension}`;

const gold = (copper: number | null) => (copper === null ? null : copper / 10_000);
const percent = (ratio: number | null) => (ratio === null ? null : Math.round(ratio * 1000) / 10);
const date = (iso: string | null) => (iso === null ? null : new Date(iso));
const list = (items: readonly { name: string; quantity: number }[]) => items.map((item) => `${item.quantity} × ${item.name}`).join(", ");

export function professionsSheets(center: ProductionCenter, now: Date): Sheet[] {
  const { board, economy, plans, shopping, recipes, leveling } = center;
  const nowMs = now.getTime();
  const soon = board.options.soonSeconds;
  const rows = sortRows(board.rows, "state", nowMs, soon);
  return [
    {
      name: "Résumé",
      columns: [{ header: "Indicateur", width: 34 }, { header: "Valeur", width: 60 }],
      rows: [
        ["Date de l'export", now],
        ["Hôtel des ventes des prix", economy?.market.label ?? "aucun prix reçu"],
        ["Dernier relevé des prix", economy?.lastImport?.lastDay ?? null],
        ["Dernier fichier Craft Tracker", date(board.trackerSeenAt)],
        ["Cooldowns suivis", board.rows.length],
        ["Personnages à connecter", plans.length],
        ["Liste de courses (po)", shopping.lines.length === 0 ? null : gold(shopping.total)],
        ["Objets sans prix", shopping.unpriced],
        ["Remarque", "Données des fichiers écrits par le jeu à la déconnexion ou au /reload : pas du temps réel. Chaque action reste à faire à la main en jeu."],
      ],
    },
    {
      name: "Cooldowns",
      columns: [
        { header: "Personnage", width: 22 },
        { header: "Compte", width: 18 },
        { header: "Royaume", width: 18 },
        { header: "Métier", width: 16 },
        { header: "Cooldown", width: 22 },
        { header: "Produit", width: 28 },
        { header: "État", width: 24 },
        { header: "Fin de recharge", width: 20 },
        { header: "Relevé le", width: 20 },
        { header: "Coût (po)", width: 12 },
        { header: "Vente nette (po)", width: 16 },
        { header: "Bénéfice (po)", width: 14 },
        { header: "Bénéfice par jour (po)", width: 20 },
      ],
      rows: rows.map((row) => [
        row.characterName,
        row.accountLabel,
        row.realm,
        row.professionName,
        row.groupLabel,
        row.outputName,
        STATE_LABELS[stateOf(row, nowMs, soon)],
        date(row.expiresAt),
        date(row.observedAt),
        gold(row.costCopper),
        gold(row.saleCopper),
        gold(row.profitCopper),
        gold(row.profitPerDayCopper),
      ]),
    },
    {
      name: "Plan du jour",
      columns: [
        { header: "Ordre", width: 8 },
        { header: "Personnage", width: 22 },
        { header: "Compte", width: 18 },
        { header: "Cooldown", width: 22 },
        { header: "Produit", width: 28 },
        { header: "État", width: 24 },
        { header: "Composants sur place", width: 36 },
        { header: "À envoyer par la poste", width: 40 },
        { header: "À acheter", width: 36 },
        { header: "Bénéfice (po)", width: 14 },
      ],
      rows: plans.flatMap((plan, index) =>
        plan.actions.map<Cell[]>((action) => [
          index + 1,
          plan.characterName,
          plan.accountLabel,
          action.row.groupLabel,
          action.row.outputName,
          action.unknownRecipe ? `${STATE_LABELS[action.state as keyof typeof STATE_LABELS] ?? action.state} (recette inconnue)` : (STATE_LABELS[action.state as keyof typeof STATE_LABELS] ?? action.state),
          list(action.own),
          action.transfers.map((transfer) => `${transfer.quantity} × ${transfer.name} de ${transfer.fromName}`).join(", "),
          list(action.purchases),
          gold(action.row.profitCopper),
        ]),
      ),
    },
    {
      name: "Liste de courses",
      columns: [
        { header: "Objet", width: 32 },
        { header: "Identifiant", width: 12 },
        { header: "Quantité", width: 10 },
        { header: "Prix unitaire (po)", width: 18 },
        { header: "Où", width: 18 },
        { header: "Total (po)", width: 12 },
        { header: "Pour", width: 40 },
      ],
      rows: shopping.lines.map((line) => [line.name, line.itemId, line.quantity, gold(line.unit), line.source ?? "sans prix", gold(line.total), line.for.join(", ")]),
    },
    {
      name: "Recettes",
      columns: [
        { header: "Recette", width: 28 },
        { header: "Cooldown", width: 22 },
        { header: "À lancer", width: 10 },
        { header: "Coût (po)", width: 12 },
        { header: "Vente nette (po)", width: 16 },
        { header: "Bénéfice (po)", width: 14 },
        { header: "Marge (%)", width: 10 },
        { header: "Par jour (po)", width: 14 },
        { header: "Par semaine (po)", width: 16 },
        { header: "Par mois (po)", width: 14 },
        { header: "Connue de", width: 40 },
      ],
      rows: recipes.map((recipe) => [
        recipe.outputName,
        recipe.groupLabel ?? "non relevé",
        recipe.best ? "oui" : "",
        gold(recipe.cost),
        gold(recipe.net),
        gold(recipe.profit),
        percent(recipe.margin),
        gold(recipe.perDay),
        gold(recipe.perWeek),
        gold(recipe.perMonth),
        recipe.knownBy.join(", "),
      ]),
    },
    {
      name: "Métiers à monter",
      columns: [
        { header: "Personnage", width: 22 },
        { header: "Compte", width: 18 },
        { header: "Métier", width: 18 },
        { header: "Rang", width: 8 },
        { header: "Rang maximal", width: 14 },
        { header: "Plafond observé", width: 16 },
        { header: "Chez un maître", width: 16 },
      ],
      rows: leveling.map((entry) => [entry.characterName, entry.accountLabel, entry.professionName, entry.rank, entry.maxRank, entry.cap, entry.needsTrainer ? "oui" : ""]),
    },
  ];
}

/** Une vue en CSV (RFC 4180, virgules, UTF-8 avec BOM pour Excel), sans formule interprétable. */
export function sheetToCsv(sheet: Sheet): string {
  const cell = (value: Cell): string => {
    if (value === null || value === undefined) return "";
    if (value instanceof Date) return value.toISOString();
    if (typeof value !== "string") return String(value);
    // Une cellule qui commence par = + - @ serait une formule pour un tableur : neutralisée.
    const text = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
    return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  };
  const lines = [sheet.columns.map((column) => cell(column.header)), ...sheet.rows.map((row) => row.map(cell))];
  return `﻿${lines.map((line) => line.join(",")).join("\r\n")}\r\n`;
}

export const viewSheet = (sheets: readonly Sheet[], view: ProfessionsView) => sheets[PROFESSIONS_VIEWS.indexOf(view) + 1];

/** Document JSON : montants en pièces de cuivre, dates ISO 8601, états calculés à `now`. */
export function professionsDocument(center: ProductionCenter, now: Date) {
  const { board, economy, plans, shopping, recipes, leveling } = center;
  const nowMs = now.getTime();
  const soon = board.options.soonSeconds;
  return {
    source: "wow-altboard",
    format: 1,
    generatedAt: now.toISOString(),
    note: "Données des fichiers écrits par le jeu à la déconnexion ou au /reload : pas du temps réel. Montants en pièces de cuivre.",
    market: economy ? { id: economy.market.id, label: economy.market.label, lastDay: economy.lastImport?.lastDay ?? null } : null,
    craftTrackerSeenAt: board.trackerSeenAt,
    cooldowns: sortRows(board.rows, "state", nowMs, soon).map((row) => {
      const state = stateOf(row, nowMs, soon);
      return {
        characterId: row.characterId,
        character: row.characterName,
        account: row.accountLabel,
        realm: row.realm,
        profession: row.professionName,
        cooldown: row.groupLabel,
        spellId: row.spellId,
        output: row.outputItemId === null ? null : { itemId: row.outputItemId, name: row.outputName, quantity: row.outputQuantity },
        state,
        stateLabel: STATE_LABELS[state],
        expiresAt: row.expiresAt,
        observedAt: row.observedAt,
        cycleSeconds: row.cycleSeconds,
        reagents: row.reagents,
        costCopper: row.costCopper,
        saleCopper: row.saleCopper,
        profitCopper: row.profitCopper,
        profitPerDayCopper: row.profitPerDayCopper,
      };
    }),
    plan: plans.map((plan) => ({
      characterId: plan.characterId,
      character: plan.characterName,
      account: plan.accountLabel,
      realm: plan.realm,
      profitCopper: plan.profit,
      actions: plan.actions.map((action) => ({
        cooldown: action.row.groupLabel,
        spellId: action.row.spellId,
        state: action.state,
        unknownRecipe: action.unknownRecipe,
        own: action.own,
        transfers: action.transfers,
        purchases: action.purchases,
        profitCopper: action.row.profitCopper,
      })),
    })),
    shopping: {
      lines: shopping.lines.map((line) => ({ itemId: line.itemId, name: line.name, quantity: line.quantity, unitCopper: line.unit, source: line.source, totalCopper: line.total, for: line.for })),
      totalCopper: shopping.total,
      unpriced: shopping.unpriced,
    },
    recipes: recipes.map((recipe) => ({
      spellId: recipe.spellId,
      output: recipe.outputName,
      cooldown: recipe.groupLabel,
      best: recipe.best,
      costCopper: recipe.cost,
      netCopper: recipe.net,
      profitCopper: recipe.profit,
      margin: recipe.margin,
      perDayCopper: recipe.perDay,
      perWeekCopper: recipe.perWeek,
      perMonthCopper: recipe.perMonth,
      knownBy: recipe.knownBy,
    })),
    leveling: leveling.map((entry) => ({
      characterId: entry.characterId,
      character: entry.characterName,
      account: entry.accountLabel,
      profession: entry.professionName,
      rank: entry.rank,
      maxRank: entry.maxRank,
      cap: entry.cap,
      needsTrainer: entry.needsTrainer,
    })),
  };
}
