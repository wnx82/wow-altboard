import { type BisStatus, STATUS_RANK } from "./plan";

// Tri des possibilités d'un emplacement, commun aux listes et au guide. Le classement de la source
// départage toujours. Fonctions pures.

export const OPTION_SORTS = [
  { value: "classement", label: "Classement", hint: "L'ordre de la source : le meilleur d'abord" },
  { value: "niveau", label: "Niveau d'objet", hint: "Le plus haut niveau d'objet d'abord" },
  { value: "possession", label: "Déjà à vous", hint: "Porté, puis dans vos sacs ou votre banque, puis chez vos autres personnages" },
  { value: "provenance", label: "Provenance", hint: "Les objets d'un même donjon, raid ou métier ensemble" },
] as const;
export type OptionSort = (typeof OPTION_SORTS)[number]["value"];
export const DEFAULT_SORT: OptionSort = "classement";
export const readSort = (value: string | null | undefined): OptionSort => OPTION_SORTS.find((sort) => sort.value === value)?.value ?? DEFAULT_SORT;

type Option = { itemId: number; status: BisStatus };

/** level : niveau d'objet, null s'il est inconnu (classé en dernier) ; place : provenance en clair. */
export function sortOptions<T extends Option>(options: readonly T[], sort: OptionSort, read: { level: (option: T) => number | null; place: (option: T) => string }): T[] {
  const rank = new Map(options.map((option, index) => [option, index]));
  const compare: Record<OptionSort, (a: T, b: T) => number> = {
    classement: () => 0,
    niveau: (a, b) => (read.level(b) ?? -1) - (read.level(a) ?? -1),
    possession: (a, b) => STATUS_RANK[a.status.kind] - STATUS_RANK[b.status.kind],
    provenance: (a, b) => read.place(a).localeCompare(read.place(b), "fr"),
  };
  return [...options].sort((a, b) => compare[sort](a, b) || rank.get(a)! - rank.get(b)!);
}
