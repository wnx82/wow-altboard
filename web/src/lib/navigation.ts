// Navigation principale : l'accueil, puis les autres pages en trois groupes, pour que l'en-tête
// tienne sur une ligne à toutes les largeurs. Chaque groupe s'ouvre en liste déroulante, où les pages
// proches sont réunies sous un intitulé ; sur téléphone, un seul bouton ouvre l'accueil et les trois
// groupes à la fois. Les pages épinglées passent en accès direct dans l'en-tête.

export type NavItem = { href: string; label: string };
export type NavSection = { label: string; items: NavItem[] };
export type NavGroup = { id: string; label: string; sections: NavSection[] };

/** Page d'accueil : un lien à part, devant les groupes. */
export const HOME_ITEM: NavItem = { href: "/", label: "Accueil" };

export const NAV_GROUPS: NavGroup[] = [
  {
    id: "characters",
    label: "Personnages",
    sections: [
      {
        label: "Au quotidien",
        items: [
          { href: "/characters", label: "Personnages" },
          { href: "/checklists", label: "Listes" },
          { href: "/goals", label: "Objectifs" },
        ],
      },
      {
        label: "Sacs et équipement",
        items: [
          { href: "/inventory", label: "Inventaires" },
          { href: "/items", label: "Objets" },
          { href: "/gear", label: "Équipement" },
          { href: "/compare", label: "Comparer" },
        ],
      },
      {
        label: "Progression",
        items: [
          { href: "/levels", label: "Niveaux" },
          { href: "/professions", label: "Métiers" },
          { href: "/reputations", label: "Réputations" },
          { href: "/playtime", label: "Temps de jeu" },
          { href: "/activity", label: "Activité" },
        ],
      },
    ],
  },
  {
    id: "economy",
    label: "Économie",
    sections: [
      {
        label: "Acheter et vendre",
        items: [
          { href: "/opportunities", label: "Opportunités" },
          { href: "/market", label: "Marché" },
          { href: "/resale", label: "Revente" },
          { href: "/shopping", label: "Achats" },
        ],
      },
      {
        label: "Fabriquer et récolter",
        items: [
          { href: "/production", label: "Production" },
          { href: "/crafting", label: "Craft" },
          { href: "/writs", label: "Commissions" },
          { href: "/farming", label: "Farm" },
        ],
      },
      {
        label: "Bilan",
        items: [
          { href: "/finances", label: "Finances" },
          { href: "/wealth", label: "Patrimoine" },
          { href: "/audit", label: "Audit" },
        ],
      },
    ],
  },
  {
    id: "admin",
    label: "Gestion",
    sections: [
      {
        label: "Sources",
        items: [
          { href: "/accounts", label: "Comptes" },
          { href: "/machines", label: "Machines" },
          { href: "/servers", label: "Serveurs" },
        ],
      },
      {
        label: "Site",
        items: [
          { href: "/settings", label: "Paramètres" },
          { href: "/application", label: "Application" },
        ],
      },
    ],
  },
];

/** Pages d'un groupe, dans l'ordre du menu. */
export const itemsOf = (group: NavGroup): NavItem[] => group.sections.flatMap((section) => section.items);

/** Pages épinglées au plus : au-delà, l'en-tête ne tiendrait plus sur une ligne. */
export const MAX_PINS = 5;

const PINNABLE = new Map(NAV_GROUPS.flatMap(itemsOf).map((item) => [item.href, item]));

/** Pages épinglées : adresses du menu seulement, sans doublon, MAX_PINS au plus. */
export function readPins(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return [...new Set(raw.filter((href): href is string => typeof href === "string" && PINNABLE.has(href)))].slice(0, MAX_PINS);
}

export const pinnedItems = (pins: readonly string[]): NavItem[] => pins.flatMap((href) => PINNABLE.get(href) ?? []);

/** Épingle ou retire une page ; la même liste quand le maximum est atteint. */
export function togglePin(pins: readonly string[], href: string): string[] {
  if (pins.includes(href)) return pins.filter((pin) => pin !== href);
  return pins.length >= MAX_PINS ? [...pins] : [...pins, href];
}

/** Un lien mène à la page en cours, ou à la page parente (la fiche d'un personnage relève de Personnages). */
export function isActiveLink(href: string, pathname: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** Groupe et lien de la page en cours (groupe null pour l'accueil), ou null hors du menu. */
export function activeNav(pathname: string): { group: NavGroup | null; item: NavItem } | null {
  if (isActiveLink(HOME_ITEM.href, pathname)) return { group: null, item: HOME_ITEM };
  for (const group of NAV_GROUPS) {
    const item = itemsOf(group).find((candidate) => isActiveLink(candidate.href, pathname));
    if (item) return { group, item };
  }
  return null;
}
