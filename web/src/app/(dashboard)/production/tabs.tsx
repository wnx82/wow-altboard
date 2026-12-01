import Link from "next/link";
import { PROFESSIONS_VIEWS, type ProfessionsView } from "@/lib/professions/export";

const VIEW_LABELS: Record<ProfessionsView, string> = {
  cooldowns: "cooldowns",
  plan: "plan du jour",
  courses: "liste de courses",
  recettes: "recettes",
  metiers: "métiers à monter",
};

/** Exports de la page, au marché affiché : classeur complet, JSON, ou une vue en CSV. */
export function ExportLinks({ query = "" }: { query?: string }) {
  const market = query ? `&${query.slice(1)}` : "";
  const href = (format: string, view?: ProfessionsView) =>
    `${process.env.WOW_BASE_PATH ?? ""}/api/export/professions?format=${format}${view ? `&view=${view}` : ""}${market}`;
  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm" role="group" aria-label="Exporter">
      <span className="text-muted">Exporter :</span>
      <a className="button" href={href("xlsx")} download>
        Excel
      </a>
      <a className="button" href={href("json")} download>
        JSON
      </a>
      <span className="text-muted">CSV :</span>
      {PROFESSIONS_VIEWS.map((view) => (
        <a key={view} className="text-gold hover:underline" href={href("csv", view)} download>
          {VIEW_LABELS[view]}
        </a>
      ))}
    </div>
  );
}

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
