// Disposition de l'accueil : ordre des blocs et blocs masqués, choisis par chaque compte du site. Pur.
// Un bloc ajouté par une mise à jour apparaît à sa place d'origine chez qui a déjà enregistré la sienne.

export const HOME_BLOCKS = [
  { id: "play", label: "Qui jouer maintenant" },
  { id: "podium", label: "Podium" },
  { id: "figures", label: "Chiffres clés" },
  { id: "watch", label: "À surveiller" },
  { id: "watched", label: "Cooldowns suivis" },
  { id: "cooldowns", label: "Centre de contrôle des métiers" },
  { id: "characters", label: "Liste des personnages" },
  { id: "gold", label: "Or cumulé" },
  { id: "opportunities", label: "Meilleures opportunités" },
  { id: "servers", label: "Serveurs" },
] as const;

export type HomeBlockId = (typeof HOME_BLOCKS)[number]["id"];
export type HomeLayout = { order: HomeBlockId[]; hidden: HomeBlockId[] };

const IDS: readonly HomeBlockId[] = HOME_BLOCKS.map((block) => block.id);
const isBlock = (value: unknown): value is HomeBlockId => typeof value === "string" && (IDS as readonly string[]).includes(value);

export const DEFAULT_HOME_LAYOUT: HomeLayout = { order: [...IDS], hidden: [] };

const blocksIn = (value: unknown): HomeBlockId[] => (Array.isArray(value) ? [...new Set(value.filter(isBlock))] : []);

/** Disposition complète : inconnus et doublons retirés, blocs absents remis après leur voisin d'origine. */
export function readHomeLayout(raw: unknown): HomeLayout {
  const stored = (raw !== null && typeof raw === "object" ? raw : {}) as { order?: unknown; hidden?: unknown };
  const order = blocksIn(stored.order);
  IDS.forEach((id, index) => {
    if (order.includes(id)) return;
    // Le plus proche bloc qui le précède à l'origine ; à défaut, en tête.
    const before = IDS.slice(0, index).findLast((candidate) => order.includes(candidate));
    order.splice(before === undefined ? 0 : order.indexOf(before) + 1, 0, id);
  });
  return { order, hidden: blocksIn(stored.hidden) };
}

export const isDefaultLayout = (layout: HomeLayout): boolean => layout.hidden.length === 0 && layout.order.every((id, index) => id === IDS[index]);

/** Déplace un bloc d'un rang ; la même liste si le déplacement sort des bornes. */
export function moveBlock<T>(order: readonly T[], id: T, step: -1 | 1): T[] {
  const from = order.indexOf(id);
  const to = from + step;
  if (from === -1 || to < 0 || to >= order.length) return [...order];
  const next = [...order];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}
