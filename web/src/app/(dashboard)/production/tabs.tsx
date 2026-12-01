import Link from "next/link";

/** Onglets du centre de production : plan du jour et statistiques. */
export function ProductionTabs({ current, query = "" }: { current: "plan" | "stats"; query?: string }) {
  return (
    <nav aria-label="Centre de production" className="mt-5 flex flex-wrap gap-2">
      <Link href={`/production${query}`} prefetch={false} className="button" aria-current={current === "plan" ? "page" : undefined}>
        Plan du jour
      </Link>
      <Link href={`/production/stats${query}`} prefetch={false} className="button" aria-current={current === "stats" ? "page" : undefined}>
        Statistiques
      </Link>
      <Link href="/professions#matrice" prefetch={false} className="button">
        Matrice des métiers
      </Link>
    </nav>
  );
}
