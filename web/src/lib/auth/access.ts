import { eq } from "drizzle-orm";
import { createRemoteJWKSet, errors, jwtVerify, type JWTVerifyGetKey } from "jose";
import type { Database } from "@/db/client";
import { adminUsers } from "@/db/schema";
import { describeError } from "@/lib/errors";
import { clientKey, RateLimiter } from "@/lib/rate-limit";
import { createSession } from "./session";

// Connexion sans mot de passe derrière Cloudflare Access (docs/SECURITY.md). Access a déjà vérifié
// l'adresse e-mail du visiteur ; il joint à chaque requête un jeton signé qui la porte. Le site ne
// croit que ce jeton, après contrôle de sa signature, de son émetteur, de son application et de sa
// date. L'en-tête en clair « cf-access-authenticated-user-email » n'est jamais lu : un poste du
// réseau local, qui joint le port sans passer par Cloudflare, pourrait l'écrire.

const TOKEN_HEADER = "cf-access-jwt-assertion";
const TEAM_DOMAIN = /^[a-z0-9][a-z0-9-]*\.cloudflareaccess\.com$/;
const AUDIENCE = /^[0-9a-f]{64}$/;
/** Erreurs de lecture des clés publiques, qui passent avec le temps ; toute autre erreur de jose condamne le jeton. */
const KEY_ERRORS = new Set(["ERR_JOSE_GENERIC", "ERR_JWKS_INVALID", "ERR_JWKS_TIMEOUT"]);

export type AccessConfig = { issuer: string; audience: string };

/** Réglage de l'environnement ; null, donc connexion par mot de passe seule, s'il manque ou est mal formé. */
export function accessConfig(env: Record<string, string | undefined> = process.env): AccessConfig | null {
  const team = env.WOW_ACCESS_TEAM_DOMAIN?.trim().toLowerCase() ?? "";
  const audience = env.WOW_ACCESS_AUD?.trim().toLowerCase() ?? "";
  return TEAM_DOMAIN.test(team) && AUDIENCE.test(audience) ? { issuer: `https://${team}`, audience } : null;
}

/** Vrai si la requête porte un jeton d'Access et que le site sait le vérifier ; ne dit rien de sa validité. */
export const offersAccess = (headers: Headers, config: AccessConfig | null = accessConfig()) => config !== null && headers.has(TOKEN_HEADER);

// Clés publiques de l'équipe, gardées en mémoire par jose et relues quand Cloudflare les renouvelle.
const remoteKeys = new Map<string, JWTVerifyGetKey>();
function teamKeys(issuer: string): JWTVerifyGetKey {
  let keys = remoteKeys.get(issuer);
  if (!keys) {
    keys = createRemoteJWKSet(new URL("/cdn-cgi/access/certs", issuer));
    remoteKeys.set(issuer, keys);
  }
  return keys;
}

export type AccessIdentity = { status: "verified"; email: string } | { status: "refused" | "unavailable"; reason: string };

/** Adresse e-mail attestée par le jeton d'Access de la requête. */
export async function readAccessIdentity(headers: Headers, config: AccessConfig | null = accessConfig(), keys?: JWTVerifyGetKey): Promise<AccessIdentity> {
  const token = headers.get(TOKEN_HEADER);
  if (!config || !token) return { status: "refused", reason: "absent" };
  try {
    const { payload } = await jwtVerify(token, keys ?? teamKeys(config.issuer), {
      issuer: config.issuer,
      audience: config.audience,
      algorithms: ["RS256"],
      requiredClaims: ["exp"],
      clockTolerance: 10,
    });
    // Un jeton de service (accès d'une machine) est valide mais ne désigne personne.
    const email = typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
    return email ? { status: "verified", email } : { status: "refused", reason: "no_email" };
  } catch (error) {
    if (error instanceof errors.JOSEError && !KEY_ERRORS.has(error.code)) return { status: "refused", reason: error.code };
    return { status: "unavailable", reason: describeError(error) };
  }
}

const ATTEMPTS = { max: 30, windowMs: 15 * 60_000 };
const limiter = new RateLimiter();

export type AccessLogin = { status: "ok"; token: string } | { status: "refused" | "unavailable" };

/** Ouvre une session pour le compte actif dont l'adresse est celle qu'Access atteste. */
export async function loginWithAccess(
  db: Database,
  headers: Headers,
  now: Date,
  { config = accessConfig(), keys }: { config?: AccessConfig | null; keys?: JWTVerifyGetKey } = {},
): Promise<AccessLogin> {
  const client = clientKey(headers, process.env.WOW_TRUSTED_IP_HEADER || undefined);
  if (!limiter.consume(client, ATTEMPTS)) return { status: "refused" };

  const identity = await readAccessIdentity(headers, config, keys);
  if (identity.status !== "verified") {
    console.warn(JSON.stringify({ event: "auth.access.failed", status: identity.status, reason: identity.reason }));
    return { status: identity.status };
  }
  try {
    const [user] = await db.select({ id: adminUsers.id, active: adminUsers.active }).from(adminUsers).where(eq(adminUsers.email, identity.email));
    if (!user?.active) {
      console.warn(JSON.stringify({ event: "auth.access.failed", status: "refused", reason: "unknown_account" }));
      return { status: "refused" };
    }
    const token = await createSession(db, user.id, now);
    await db.update(adminUsers).set({ lastLoginAt: now }).where(eq(adminUsers.id, user.id));
    console.log(JSON.stringify({ event: "auth.access.succeeded", userId: user.id }));
    return { status: "ok", token };
  } catch (error) {
    console.error(JSON.stringify({ event: "auth.access.failed", status: "unavailable", reason: describeError(error) }));
    return { status: "unavailable" };
  }
}
