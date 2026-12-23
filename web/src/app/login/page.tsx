import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { ArtBackdrop } from "@/components/art-backdrop";
import { offersAccess, readAccessIdentity } from "@/lib/auth/access";
import { safeNext } from "@/lib/auth/next-path";
import { getSession } from "@/lib/auth/session";
import { LOGIN_ART } from "@/lib/wow/art";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Connexion" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  if (await getSession()) redirect("/");
  const params = await searchParams;
  const next = safeNext(params.next);
  const requestHeaders = await headers();
  const accessPath = `/api/auth/access${next === "/" ? "" : `?next=${encodeURIComponent(next)}`}`;
  const access = offersAccess(requestHeaders);
  // Cloudflare Access a déjà vérifié le visiteur : aucune saisie. Le paramètre « acces » dit qu'un
  // essai vient d'échouer ou que l'utilisateur s'est déconnecté : le formulaire reste alors affiché.
  if (access && params.acces === undefined) redirect(accessPath);
  const identity = access ? await readAccessIdentity(requestHeaders) : null;

  return (
    <main className="login-stage grid min-h-dvh place-items-center px-4 py-10">
      <ArtBackdrop art={LOGIN_ART} className="login-art" sizes="100vw" eager />
      <div className="w-full max-w-sm">
        <div className="flex flex-col items-center text-center">
          {/* Blason : écu et épée, l'emblème du site. Décoratif. */}
          <span className="page-sigil grid" data-size="lg" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="42" height="42" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 2.5 4.5 5.5v6c0 4.6 3.1 8.4 7.5 10 4.4-1.6 7.5-5.4 7.5-10v-6Z" />
              <path d="M12 6.5v10M9.5 9h5M10.5 16.5h3" />
            </svg>
          </span>
          <h1 className="display mt-5 text-3xl font-bold text-gold sm:text-4xl">WoW AltBoard</h1>
          <p className="mt-2 text-sm text-muted">Tous mes personnages, tous mes comptes, tous mes PC.</p>
        </div>
        <div className="panel mt-8 px-7 py-8">
          <p className="page-eyebrow">Tableau de bord privé</p>
          {identity && (
            <div className="mt-6 space-y-3 border-b border-line pb-7 text-sm">
              {params.acces === "refuse" && (
                <p role="alert" className="rounded-lg border border-warn/40 bg-warn/10 px-3 py-2 text-warn">
                  {identity.status === "verified"
                    ? `Cloudflare Access vous connaît sous l'adresse ${identity.email}, qui n'a pas de compte actif ici. Connectez-vous avec votre mot de passe.`
                    : "L'identité transmise par Cloudflare Access n'a pas pu être acceptée. Connectez-vous avec votre mot de passe."}
                </p>
              )}
              {params.acces === "indisponible" && (
                <p role="alert" className="rounded-lg border border-warn/40 bg-warn/10 px-3 py-2 text-warn">
                  La connexion par Cloudflare Access est momentanément indisponible. Réessayez, ou utilisez votre mot de passe.
                </p>
              )}
              {/* Lien ordinaire : la route pose un cookie, elle ne doit pas être préchargée. */}
              <a className="button w-full" data-variant="primary" href={`${process.env.WOW_BASE_PATH ?? ""}${accessPath}`}>
                {identity.status === "verified" ? `Continuer avec ${identity.email}` : "Continuer avec Cloudflare Access"}
              </a>
            </div>
          )}
          <LoginForm next={next} fallback={identity !== null} />
        </div>
      </div>
    </main>
  );
}
