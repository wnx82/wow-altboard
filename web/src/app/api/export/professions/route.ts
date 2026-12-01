import { getDatabase } from "@/db/client";
import { getSession } from "@/lib/auth/session";
import { listCharacters } from "@/lib/dashboard/queries";
import { marketParam } from "@/lib/economy/view";
import { loadProductionCenter } from "@/lib/professions/center";
import { isProfessionsView, professionsDocument, professionsFileName, professionsSheets, sheetToCsv, viewSheet } from "@/lib/professions/export";
import { buildWorkbook } from "@/lib/xlsx/workbook";
import { unauthorized, xlsxResponse } from "@/lib/xlsx/response";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const FORMATS = ["xlsx", "csv", "json"] as const;
const PRIVATE = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
const badRequest = (error: string) => Response.json({ error }, { status: 400, headers: PRIVATE });

// Exports de la page Production : classeur Excel (toutes les vues), CSV (une vue) ou JSON, au marché
// choisi sur la page. Le proxy ne couvre pas /api : la session est vérifiée ici.
export async function GET(request: Request): Promise<Response> {
  const session = await getSession();
  if (!session) return unauthorized();

  const params = new URL(request.url).searchParams;
  const format = params.get("format") ?? "xlsx";
  if (!(FORMATS as readonly string[]).includes(format)) return badRequest("Format inconnu : xlsx, csv ou json.");
  const view = params.get("view");
  if (format === "csv" && !isProfessionsView(view)) return badRequest("Vue inconnue : cooldowns, plan, courses, recettes ou metiers.");

  const db = getDatabase();
  const now = new Date();
  const center = await loadProductionCenter(db, await listCharacters(db), now, marketParam(params.get("market") ?? undefined) ?? null);

  if (format === "json") {
    const body = JSON.stringify(professionsDocument(center, now), null, 2);
    console.log(JSON.stringify({ event: "export.professions", format, userId: session.userId, bytes: body.length }));
    return new Response(body, {
      headers: { ...PRIVATE, "Content-Type": "application/json; charset=utf-8", "Content-Disposition": `attachment; filename="${professionsFileName(now, "json")}"` },
    });
  }
  const sheets = professionsSheets(center, now);
  if (format === "csv" && isProfessionsView(view)) {
    const body = sheetToCsv(viewSheet(sheets, view));
    console.log(JSON.stringify({ event: "export.professions", format, view, userId: session.userId, bytes: body.length }));
    return new Response(body, {
      headers: { ...PRIVATE, "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${professionsFileName(now, "csv", view)}"` },
    });
  }
  const workbook = buildWorkbook(sheets);
  console.log(JSON.stringify({ event: "export.professions", format, userId: session.userId, bytes: workbook.length }));
  return xlsxResponse(workbook, professionsFileName(now, "xlsx"));
}
