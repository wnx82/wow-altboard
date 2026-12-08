// Navigation principale : l'accueil, puis les autres pages en trois groupes, pour que l'en-tête
// tienne sur une ligne à toutes les largeurs. Chaque groupe s'ouvre en liste déroulante ; sur
// téléphone, un seul bouton ouvre l'accueil et les trois groupes à la fois.

export type NavItem = { href: string; label: string };
export type NavGroup = { id: string; label: string; items: NavItem[] };

/** Page d'accueil : un lien à part, devant les groupes. */
export const HOME_ITEM: NavItem = { href: "/", label: "Accueil" };

export const NAV_GROUPS: NavGroup[] = [
  {
    id: "characters",
    label: "Personnages",
    items: [
      { href: "/characters", label: "Personnages" },
      { href: "/goals", label: "Objectifs" },
      { href: "/checklists", label: "Listes" },
      { href: "/inventory", label: "Inventaires" },
      { href: "/gear", label: "Équipement" },
      { href: "/compare", label: "Comparer" },
      { href: "/items", label: "Objets" },
      { href: "/professions", label: "Métiers" },
      { href: "/reputations", label: "Réputations" },
      { href: "/levels", label: "Niveaux" },
      { href: "/playtime", label: "Temps de jeu" },
      { href: "/activity", label: "Activité" },
    ],
  },
  {
    id: "economy",
    label: "Économie",
    items: [
      { href: "/opportunities", label: "Opportunités" },
      { href: "/market", label: "Marché" },
      { href: "/resale", label: "Revente" },
      { href: "/crafting", label: "Craft" },
      { href: "/production", label: "Production" },
      { href: "/writs", label: "Commissions" },
      { href: "/shopping", label: "Achats" },
      { href: "/farming", label: "Farm" },
      { href: "/finances", label: "Finances" },
      { href: "/wealth", label: "Patrimoine" },
      { href: "/audit", label: "Audit" },
    ],
  },
  {
    id: "admin",
    label: "Gestion",
    items: [
      { href: "/accounts", label: "Comptes" },
      { href: "/machines", label: "Machines" },
      { href: "/servers", label: "Serveurs" },
      { href: "/settings", label: "Paramètres" },
      { href: "/application", label: "Application" },
    ],
  },
];

/** Un lien mène à la page en cours, ou à la page parente (la fiche d'un personnage relève de Personnages). */
export function isActiveLink(href: string, pathname: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** Groupe et lien de la page en cours (groupe null pour l'accueil), ou null hors du menu. */
export function activeNav(pathname: string): { group: NavGroup | null; item: NavItem } | null {
  if (isActiveLink(HOME_ITEM.href, pathname)) return { group: null, item: HOME_ITEM };
  for (const group of NAV_GROUPS) {
    const item = group.items.find((candidate) => isActiveLink(candidate.href, pathname));
    if (item) return { group, item };
  }
  return null;
}
