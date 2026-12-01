import type { Database } from "@/db/client";
import type { Session } from "@/lib/auth/session";
import { listCharacters } from "@/lib/dashboard/queries";
import { marketParam } from "@/lib/economy/view";
import { clientKey, type RateLimiter } from "@/lib/rate-limit";
import { parseReadBearer, authenticateReadToken } from "@/lib/read-tokens";
import { loadProductionCenter } from "./center";
import { professionsDocument } from "./export";

// GET /api/read/professions : lecture des métiers pour Claude, n8n ou un script (cooldowns, plan du
// jour, liste de courses, recettes, métiers à monter), en JSON. Jeton de lecture
// (Authorization: Bearer wabr_…) ou session du tableau de bord. Lecture seule, débit limité.

export type ReadDependencies = {
  db: Database;
  rateLimiter: RateLimiter;
  getSession: () => Promise<Session | null>;
  now: Date;
  trustedIpHeader?: string;
  log?: (event: Record<string, unknown>) => void;
};

/** Lectures par jeton ou par session. */
export const READS_PER_MINUTE = { max: 30, windowMs: 60_000 };
/** Jetons refusés par client avant blocage. */
export const READ_AUTH_FAILURES = { max: 20, windowMs: 15 * 60_000 };

const PRIVATE = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };

export async function handleProfessionsRead(request: Request, deps: ReadDependencies): Promise<Response> {
  const log = deps.log ?? ((event) => console.log(JSON.stringify(event)));
  const client = clientKey(request.headers, deps.trustedIpHeader);
  const refused = () =>
    Response.json({ error: "Jeton de lecture ou session requis." }, { status: 401, headers: { ...PRIVATE, "WWW-Authenticate": 'Bearer realm="wow-altboard"' } });
  const tooMany = () => Response.json({ error: "Trop de lectures. Réessayez dans une minute." }, { status: 429, headers: { ...PRIVATE, "Retry-After": "60" } });
  if (deps.rateLimiter.isBlocked(`read:auth:${client}`, READ_AUTH_FAILURES)) return tooMany();

  let reader: { tokenId: number } | { userId: number };
  const header = request.headers.get("authorization");
  if (header !== null) {
    const token = parseReadBearer(header);
    const tokenId = token === null ? null : await authenticateReadToken(deps.db, token, deps.now);
    if (tokenId === null) {
      deps.rateLimiter.consume(`read:auth:${client}`, READ_AUTH_FAILURES);
      log({ event: "read.auth.failed" });
      return refused();
    }
    reader = { tokenId };
  } else {
    const session = await deps.getSession();
    if (!session) return refused();
    reader = { userId: session.userId };
  }
  const key = "tokenId" in reader ? `read:token:${reader.tokenId}` : `read:user:${reader.userId}`;
  if (!deps.rateLimiter.consume(key, READS_PER_MINUTE)) return tooMany();

  const market = marketParam(new URL(request.url).searchParams.get("market") ?? undefined) ?? null;
  const center = await loadProductionCenter(deps.db, await listCharacters(deps.db), deps.now, market);
  const document = professionsDocument(center, deps.now);
  log({ event: "read.professions", ...reader, cooldowns: document.cooldowns.length });
  return Response.json(document, { headers: PRIVATE });
}
