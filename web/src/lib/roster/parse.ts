import { CLASS_NAMES, fold, PROFESSION_NAMES } from "./catalog";
import { MAX_IMPORT_LINES } from "./limits";

// Lecture d'un plan collé depuis un tableur ou un document : une ligne par personnage prévu, la
// classe d'abord puis un ou deux métiers (« Démoniste Couture Dépeçage »). Une ligne « Compte X »
// ouvre la partie d'un compte. Les autres lignes (titres, notes, tableaux annexes) sont ignorées et
// rapportées : seules les lignes qui commencent par une classe comptent.

export type PlanLine = { line: number; classToken: string; professions: number[] };
/** Partie d'un compte : account est le nom écrit après « Compte », null avant le premier. */
export type PlanSection = { account: string | null; lines: PlanLine[] };
export type ParsedPlan = { sections: PlanSection[]; errors: string[]; ignored: string[] };

/** Marques d'un métier absent : « Druide Herboristerie - ». */
const NONE = new Set(["-", "—", "–", "aucun", "rien"]);

/** Nom en tête du texte, suivi d'une fin ou d'une espace. */
function matchStart<T>(text: string, names: readonly (readonly [string, T])[]): { value: T; rest: string } | null {
  for (const [name, value] of names) {
    if (text === name) return { value, rest: "" };
    if (text.startsWith(`${name} `)) return { value, rest: text.slice(name.length + 1) };
  }
  return null;
}

const quote = (raw: string) => `« ${raw.length > 60 ? `${raw.slice(0, 59)}…` : raw} »`;

export function parsePlan(text: string): ParsedPlan {
  const sections: PlanSection[] = [{ account: null, lines: [] }];
  const errors: string[] = [];
  const ignored: string[] = [];
  let count = 0;

  text.split(/\r?\n/).forEach((rawLine, index) => {
    const raw = rawLine.trim();
    const folded = fold(raw);
    const number = index + 1;
    if (folded === "") return;
    const account = /^compte(?:\s*:\s*|\s+)(.+)$/iu.exec(raw);
    if (account) {
      sections.push({ account: account[1].trim(), lines: [] });
      return;
    }
    // En-tête de tableau (« Classe Métier 1 Métier 2 ») : rien à signaler.
    if (folded.startsWith("classe")) return;
    const found = matchStart(folded, CLASS_NAMES);
    if (!found) {
      ignored.push(quote(raw));
      return;
    }
    const professions: number[] = [];
    let rest = found.rest;
    while (rest !== "") {
      const [word, ...others] = rest.split(" ");
      if (NONE.has(word)) {
        rest = others.join(" ");
        continue;
      }
      const profession = matchStart(rest, PROFESSION_NAMES);
      if (!profession) {
        errors.push(`Ligne ${number} : métier inconnu dans ${quote(raw)}.`);
        return;
      }
      if (professions.includes(profession.value)) {
        errors.push(`Ligne ${number} : le même métier deux fois dans ${quote(raw)}.`);
        return;
      }
      professions.push(profession.value);
      rest = profession.rest;
    }
    if (professions.length > 2) {
      errors.push(`Ligne ${number} : plus de deux métiers dans ${quote(raw)}.`);
      return;
    }
    if (++count > MAX_IMPORT_LINES) {
      if (count === MAX_IMPORT_LINES + 1) errors.push(`Plus de ${MAX_IMPORT_LINES} personnages : le plan est trop long.`);
      return;
    }
    sections.at(-1)!.lines.push({ line: number, classToken: found.value, professions });
  });

  // Une partie sans personnage (« Compte Aedot 1/6 points » d'un tableau de suivi) ne compte pas.
  return { sections: sections.filter((section) => section.lines.length > 0), errors, ignored };
}
