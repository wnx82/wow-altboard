import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { ItemName } from "@/components/economy";
import { ScrollRegion } from "@/components/scroll-region";
import { EmptyState, Money, PageHeader, SectionTitle, StatTile } from "@/components/ui";
import { getDatabase } from "@/db/client";
import { requireSession } from "@/lib/auth/session";
import { idParam } from "@/lib/dashboard/roster-filter";
import { itemLabel } from "@/lib/economy/load";
import { naowhHouseLabel } from "@/lib/economy/naowh";
import { clearShoppingAction, removeShoppingAction, toggleShoppingAction } from "@/lib/shopping/actions";
import { listShopping, type ShoppingItem } from "@/lib/shopping/store";
import { formatInteger, formatRelative } from "@/lib/wow/format";
import type { UnitPrice } from "@/lib/writs/analysis";
import { loadWritPricing } from "@/lib/writs/load";
import { Price } from "../writs/writ-table";
import { QuantityForm } from "./shopping-forms";

export const metadata: Metadata = { title: "Achats" };

// Liste d'achats : les objets à acheter à l'hôtel des ventes, au prix « The Market » de NaowhForever
// (Auctionator sinon), avec ce que vos personnages en ont déjà. On coche un objet une fois acheté.

type Line = { item: ShoppingItem; price: UnitPrice | null; owned: number; total: number | null };

export default async function ShoppingPage({ searchParams }: PageProps<"/shopping">) {
  await requireSession();
  const params = await searchParams;
  const db = getDatabase();
  const now = new Date();
  const [items, pricing] = await Promise.all([listShopping(db), loadWritPricing(db, now, idParam(params, "house"))]);
  const { economy, houses, house, priceOf, names } = pricing;

  const lines: Line[] = items.map((item) => {
    const price = priceOf(item.itemId);
    return { item, price, owned: economy?.stock.get(String(item.itemId)) ?? 0, total: price ? price.copper * item.quantity : null };
  });
  const pending = lines.filter((line) => line.item.checkedAt === null);
  const bought = lines.filter((line) => line.item.checkedAt !== null);
  const pendingTotal = pending.reduce((total, line) => total + (line.total ?? 0), 0);
  const unpriced = pending.filter((line) => line.total === null).length;

  return (
    <>
      <PageHeader art="harbor" section="economy" title="Liste d'achats">
        Les objets à acheter à l&apos;hôtel des ventes, au prix « The Market » de NaowhForever (Auctionator pour un objet qu&apos;il n&apos;a pas
        relevé), avec ce que vos personnages en ont déjà en sac et en banque. Ajoutez-y des commissions et leurs objets depuis la page
        Commissions ; cochez un objet une fois acheté.
      </PageHeader>

      {houses.length > 1 && house && (
        <Form action="/shopping" prefetch={false} scroll={false} className="mt-3 flex flex-wrap items-end gap-2">
          <label className="block">
            <span className="eyebrow">Maison des prix</span>
            <select className="field mt-1.5 block" name="house" defaultValue={String(house.id)}>
              {houses.map((option) => (
                <option key={option.id} value={option.id}>
                  {naowhHouseLabel(option)}
                  {option.scannedAt ? ` · scan ${formatRelative(option.scannedAt, now)}` : ""}
                </option>
              ))}
            </select>
          </label>
          <button className="button" type="submit">
            Changer
          </button>
        </Form>
      )}
      {houses.length === 1 && house && (
        <p className="mt-2 text-sm text-muted">
          Prix de la maison {naowhHouseLabel(house)}
          {house.scannedAt && <>, scan {formatRelative(house.scannedAt, now)}</>}.
        </p>
      )}

      {items.length === 0 ? (
        <div className="mt-6">
          <EmptyState title="Liste vide" action={{ href: "/writs", label: "Voir les commissions" }}>
            Ajoutez une commission et son objet avec le bouton « + » de la page Commissions, ou tout le plan du jour d&apos;un coup.
          </EmptyState>
        </div>
      ) : (
        <>
          <section aria-label="Chiffres clés" className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-3">
            <StatTile label="À acheter" value={formatInteger(pending.length)} hint={`objet${pending.length > 1 ? "s" : ""} sur ${formatInteger(items.length)}`} />
            <StatTile
              label="Coût restant"
              value={pending.length > 0 ? <Money copper={pendingTotal} /> : "—"}
              hint={unpriced > 0 ? `${formatInteger(unpriced)} objet${unpriced > 1 ? "s" : ""} sans prix non compté${unpriced > 1 ? "s" : ""}` : "au prix du jour"}
              tone={unpriced > 0 ? "warn" : undefined}
            />
            <StatTile label="Achetés" value={formatInteger(bought.length)} tone={bought.length > 0 ? "ok" : undefined} />
          </section>

          <section aria-labelledby="shopping-pending-title" className="mt-8">
            <SectionTitle aside={pending.length > 0 ? <>Total <Money copper={pendingTotal} /></> : undefined}>
              <span id="shopping-pending-title">À acheter</span>
            </SectionTitle>
            {pending.length === 0 ? (
              <p className="panel p-5 text-sm text-muted">Tout est acheté.</p>
            ) : (
              <ShoppingTable lines={pending} names={names} caption="Objets à acheter" />
            )}
          </section>

          {bought.length > 0 && (
            <section aria-labelledby="shopping-bought-title" className="mt-8">
              <SectionTitle>
                <span id="shopping-bought-title">Achetés</span>
              </SectionTitle>
              <ShoppingTable lines={bought} names={names} caption="Objets achetés" />
            </section>
          )}

          <div className="mt-6 flex flex-wrap gap-3">
            {bought.length > 0 && (
              <form action={clearShoppingAction}>
                <input type="hidden" name="which" value="checked" />
                <button type="submit" className="button">
                  Retirer les {formatInteger(bought.length)} objets achetés
                </button>
              </form>
            )}
            <form action={clearShoppingAction}>
              <input type="hidden" name="which" value="all" />
              <button type="submit" className="button" data-variant="danger">
                Vider la liste
              </button>
            </form>
            <Link href="/writs" prefetch={false} className="button">
              Commissions
            </Link>
          </div>
        </>
      )}
    </>
  );
}

function ShoppingTable({ lines, names, caption }: { lines: readonly Line[]; names: Parameters<typeof ItemName>[0]["names"]; caption: string }) {
  return (
    // relative : le texte masqué de la dernière colonne (position absolue) reste dans la zone qui défile.
    <ScrollRegion className="relative overflow-x-auto" label={caption}>
      <table className="data-table shopping-table min-w-[760px]">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            <th scope="col">
              <span className="sr-only">Acheté</span>
            </th>
            <th scope="col">Objet</th>
            <th scope="col" className="num">
              Quantité
            </th>
            <th scope="col" className="num">
              Prix unitaire
            </th>
            <th scope="col" className="num">
              Total
            </th>
            <th scope="col" className="num">
              En sac
            </th>
            <th scope="col">
              <span className="sr-only">Retirer</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {lines.map(({ item, price, owned, total }) => {
            const label = itemLabel(names, String(item.itemId));
            const checked = item.checkedAt !== null;
            return (
              <tr key={item.id} data-checked={checked ? "" : undefined}>
                <td>
                  <form action={toggleShoppingAction}>
                    <input type="hidden" name="id" value={item.id} />
                    <input type="hidden" name="checked" value={checked ? "0" : "1"} />
                    <button className="goal-check" type="submit" aria-pressed={checked} aria-label={`${checked ? "Décocher" : "Cocher"} : ${label}`}>
                      {checked ? "✓" : ""}
                    </button>
                  </form>
                </td>
                <th scope="row" className="font-normal">
                  <ItemName itemKey={String(item.itemId)} names={names} />
                  {item.source && <span className="block text-xs text-faint">{item.source}</span>}
                </th>
                <td className="num">
                  <QuantityForm id={item.id} quantity={item.quantity} label={label} />
                </td>
                <td className="num">
                  <Price price={price} />
                </td>
                <td className="num">{total === null ? <span className="text-faint">—</span> : <Money copper={total} />}</td>
                <td className="num tabular-nums">
                  {owned > 0 ? (
                    <span className={owned >= item.quantity ? "text-ok" : undefined}>{formatInteger(owned)}</span>
                  ) : (
                    <span className="text-faint">0</span>
                  )}
                </td>
                <td className="text-right">
                  <form action={removeShoppingAction}>
                    <input type="hidden" name="id" value={item.id} />
                    <button type="submit" className="text-sm text-muted hover:text-danger hover:underline" aria-label={`Retirer de la liste : ${label}`}>
                      Retirer
                    </button>
                  </form>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </ScrollRegion>
  );
}
