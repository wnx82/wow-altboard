import { headers } from "next/headers";
import { getDatabase } from "@/db/client";
import { loginWithAccess } from "@/lib/auth/access";
import { safeNext } from "@/lib/auth/next-path";
import { getSession, setSessionCookie } from "@/lib/auth/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Connexion par l'identité que Cloudflare Access atteste (lib/auth/access.ts). Publique : c'est elle
// qui ouvre la session. Une route, parce qu'une page ne peut pas poser de cookie. Appelée par GET, au
// bout d'une redirection : provoquée depuis un autre site, elle n'ouvrirait que la session du
// visiteur lui-même, sur sa propre adresse.
export async function GET(request: Request): Promise<Response> {
  const next = safeNext(new URL(request.url).searchParams.get("next"));
  if (await getSession()) return redirectTo(next);

  const login = await loginWithAccess(getDatabase(), await headers(), new Date());
  if (login.status !== "ok") {
    // Le paramètre arrête la redirection automatique de /login, qui bouclerait sinon.
    return redirectTo(`/login?acces=${login.status === "refused" ? "refuse" : "indisponible"}${next === "/" ? "" : `&next=${encodeURIComponent(next)}`}`);
  }
  await setSessionCookie(login.token);
  return redirectTo(next);
}

/** Adresse relative : derrière le tunnel, l'hôte vu par l'application n'est pas celui du navigateur. */
function redirectTo(path: string): Response {
  return new Response(null, { status: 303, headers: { Location: `${process.env.WOW_BASE_PATH ?? ""}${path}`, "Cache-Control": "no-store" } });
}
