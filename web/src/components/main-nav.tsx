"use client";

import Link from "next/link";
import { unstable_rethrow, usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { activeNav, HOME_ITEM, isActiveLink, MAX_PINS, NAV_GROUPS, pinnedItems, togglePin, type NavGroup, type NavItem } from "@/lib/navigation";
import { savePinsAction } from "@/lib/preferences/actions";
import { StarIcon } from "./ui";

/** Sur téléphone, un seul bouton ouvre tous les groupes. */
const ALL = "all";
/** Liste des pages épinglées, sur un écran trop étroit pour les montrer dans l'en-tête. */
const PINS = "pins";

function Chevron({ open }: { open: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="14"
      height="14"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={`flex-none transition-transform ${open ? "rotate-180" : ""}`}
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

type Pinning = { pins: string[]; toggle: (href: string) => void };

/** Lien d'une page du menu, et l'étoile qui l'épingle dans l'en-tête. */
function PageLink({ item, pathname, onNavigate, pinning }: { item: NavItem; pathname: string; onNavigate: () => void; pinning: Pinning }) {
  const active = isActiveLink(item.href, pathname);
  const pinned = pinning.pins.includes(item.href);
  const full = !pinned && pinning.pins.length >= MAX_PINS;
  return (
    <li className="nav-row" data-pinned={pinned || undefined}>
      <Link
        href={item.href}
        aria-current={active ? "page" : undefined}
        onClick={onNavigate}
        className={`block min-w-0 flex-1 truncate rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
          active ? "bg-gold/15 text-gold" : "text-muted hover:bg-white/5 hover:text-text"
        }`}
      >
        {item.label}
      </Link>
      <button
        type="button"
        className="nav-pin"
        aria-pressed={pinned}
        aria-disabled={full}
        aria-label={`Épingler ${item.label}`}
        title={pinned ? "Retirer de l'en-tête" : full ? `${MAX_PINS} pages épinglées au plus` : "Épingler dans l'en-tête"}
        onClick={() => pinning.toggle(item.href)}
      >
        <StarIcon filled={pinned} size={15} />
      </button>
    </li>
  );
}

/** Pages d'un groupe, réunies par usage. */
function GroupSections({ group, ...links }: { group: NavGroup; pathname: string; onNavigate: () => void; pinning: Pinning }) {
  return group.sections.map((section) => (
    <div key={section.label} role="group" aria-label={section.label} className="min-w-44">
      <p className="nav-section-title">{section.label}</p>
      <ul>
        {section.items.map((item) => (
          <PageLink key={item.href} item={item} {...links} />
        ))}
      </ul>
    </div>
  ));
}

/**
 * Navigation principale : l'accueil, puis trois groupes déroulants. Une liste se ferme au choix d'une page, à un
 * clic ailleurs, avec Échap ou quand le focus quitte la navigation. Les pages épinglées (l'étoile à côté de
 * chaque page) ont leur lien direct dans l'en-tête, autant que la place le permet ; s'il en manque, une étoile
 * ouvre la liste complète.
 */
export function MainNav({ pins: savedPins }: { pins: string[] }) {
  const pathname = usePathname();
  // La liste ouverte est liée à la page où elle a été ouverte : changer de page la referme.
  const [opened, setOpened] = useState<{ id: string; pathname: string } | null>(null);
  const open = opened?.pathname === pathname ? opened.id : null;
  const root = useRef<HTMLElement>(null);
  // Le layout reste monté d'une page à l'autre : l'état local fait foi, le serveur ne donne que le départ.
  const [pins, setPins] = useState(savedPins);
  const [pinError, setPinError] = useState(false);
  const saving = useRef(Promise.resolve());
  const kept = useRef(savedPins);
  const togglePage = (href: string) => {
    const next = togglePin(pins, href);
    if (next.length === pins.length) return;
    setPins(next);
    setPinError(false);
    // L'un après l'autre : deux clics rapprochés gardent leur ordre en base.
    saving.current = saving.current.then(async () => {
      try {
        kept.current = await savePinsAction(next);
      } catch (thrown) {
        // Session expirée : la redirection vers la connexion passe par une exception de Next.js.
        unstable_rethrow(thrown);
        setPins(kept.current);
        setPinError(true);
      }
    });
  };
  const pinning: Pinning = { pins, toggle: togglePage };
  const pinned = pinnedItems(pins);
  // Nombre d'épingles qui tiennent dans l'en-tête, mesuré : il dépend de l'écran, de la page en cours et des libellés.
  const bar = useRef<HTMLUListElement>(null);
  const [fitting, setFitting] = useState(pins.length);
  useEffect(() => {
    const list = bar.current;
    if (!list) return;
    const observer = new ResizeObserver(() => {
      const edge = list.getBoundingClientRect().right + 0.5;
      setFitting([...list.children].filter((child) => child.getBoundingClientRect().right <= edge).length);
    });
    for (const element of [list, ...list.children]) observer.observe(element);
    return () => observer.disconnect();
  }, [pins]);
  const current = activeNav(pathname);
  const home = isActiveLink(HOME_ITEM.href, pathname);

  const toggle = (id: string) => setOpened(open === id ? null : { id, pathname });
  const close = () => setOpened(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpened(null);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpened(null);
      root.current?.querySelector<HTMLButtonElement>(`[aria-controls="nav-${open}"]`)?.focus();
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const button = (active: boolean, padding = "px-3") =>
    `flex items-center gap-1.5 whitespace-nowrap rounded-lg ${padding} py-1.5 text-sm font-medium transition-colors ${
      active ? "bg-gold/15 text-gold" : "text-muted hover:bg-white/5 hover:text-text"
    }`;

  return (
    <nav
      ref={root}
      aria-label="Navigation principale"
      className="flex min-w-0 flex-1 items-center"
      onBlur={(event) => {
        if (open && !event.currentTarget.contains(event.relatedTarget as Node | null)) setOpened(null);
      }}
    >
      {/* Téléphone et tablette : un bouton de menu, bordé comme ses voisins de l'en-tête, qui rappelle la page en
          cours (tronquée si la place manque). La liste prend toute la largeur de l'en-tête. */}
      <div className="flex min-w-0 lg:hidden">
        <button
          type="button"
          className="button min-w-0 max-w-full gap-1.5 px-2"
          aria-expanded={open === ALL}
          aria-controls={`nav-${ALL}`}
          aria-label={current ? `Menu, page en cours : ${current.item.label}` : "Menu"}
          onClick={() => toggle(ALL)}
        >
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true" className="flex-none">
            <path d="M4 7h16M4 12h16M4 17h16" />
          </svg>
          <span className="min-w-0 truncate">{current?.item.label ?? "Menu"}</span>
        </button>
        {open === ALL && (
          <div id={`nav-${ALL}`} className="nav-panel nav-panel-all absolute inset-x-0 top-full grid gap-4 px-4 py-4 sm:grid-cols-3 sm:px-6">
            <Link
              href={HOME_ITEM.href}
              aria-current={home ? "page" : undefined}
              onClick={close}
              className={`rounded-lg px-3 py-2 text-sm font-semibold transition-colors sm:col-span-3 ${home ? "bg-gold/15 text-gold" : "text-text hover:bg-white/5"}`}
            >
              {HOME_ITEM.label}
            </Link>
            {pinned.length > 0 && (
              <section aria-label="Pages épinglées" className="sm:col-span-3">
                <p className="eyebrow px-3 pb-1 text-gold">Épinglées</p>
                <ul className="grid grid-cols-2 gap-1 sm:grid-cols-3">
                  {pinned.map((item) => (
                    <PageLink key={item.href} item={item} pathname={pathname} onNavigate={close} pinning={pinning} />
                  ))}
                </ul>
              </section>
            )}
            {NAV_GROUPS.map((group) => (
              <section key={group.id} aria-label={group.label}>
                <p className="eyebrow px-3 pb-1">{group.label}</p>
                <div className="grid grid-cols-2 gap-x-2 gap-y-2 sm:grid-cols-1">
                  <GroupSections group={group} pathname={pathname} onNavigate={close} pinning={pinning} />
                </div>
              </section>
            ))}
          </div>
        )}
      </div>

      {/* Écran large : un bouton par groupe, celui de la page en cours en or. */}
      <ul className="hidden flex-none items-center gap-1 lg:flex">
        <li>
          <Link href={HOME_ITEM.href} aria-current={home ? "page" : undefined} className={button(home)}>
            {HOME_ITEM.label}
          </Link>
        </li>
        {NAV_GROUPS.map((group) => (
          <li key={group.id} className="relative">
            <button
              type="button"
              className={button(current?.group?.id === group.id)}
              aria-expanded={open === group.id}
              aria-controls={`nav-${group.id}`}
              onClick={() => toggle(group.id)}
            >
              {group.label}
              {current?.group?.id === group.id && current.item.label !== group.label && (
                <span className="hidden text-text/80 xl:inline">· {current.item.label}</span>
              )}
              <Chevron open={open === group.id} />
            </button>
            {open === group.id && (
              <div id={`nav-${group.id}`} className="nav-panel nav-panel-group absolute left-0 top-full mt-2 flex gap-3 rounded-xl p-3">
                <GroupSections group={group} pathname={pathname} onNavigate={close} pinning={pinning} />
              </div>
            )}
          </li>
        ))}
        {pinned.length > 0 && (fitting < pinned.length || open === PINS) && (
          <li className="relative">
            <button
              type="button"
              className={button(false)}
              aria-expanded={open === PINS}
              aria-controls={`nav-${PINS}`}
              aria-label="Pages épinglées"
              title="Pages épinglées"
              onClick={() => toggle(PINS)}
            >
              <StarIcon size={15} className="text-gold" />
              <Chevron open={open === PINS} />
            </button>
            {open === PINS && (
              <ul id={`nav-${PINS}`} className="nav-panel absolute left-0 top-full mt-2 min-w-52 rounded-xl p-2">
                {pinned.map((item) => (
                  <PageLink key={item.href} item={item} pathname={pathname} onNavigate={close} pinning={pinning} />
                ))}
              </ul>
            )}
          </li>
        )}
      </ul>

      {/* Pages épinglées en accès direct. Une page qui ne tient pas garde sa place, invisible et hors du
          parcours au clavier : la mesure reste juste quand la fenêtre s'élargit. */}
      {pinned.length > 0 && (
        <ul ref={bar} aria-label="Pages épinglées" className="ml-2 hidden min-w-0 flex-1 items-center gap-1 overflow-hidden border-l border-line py-1 pl-2 pr-1 lg:flex">
          {pinned.map((item, index) => {
            const active = isActiveLink(item.href, pathname);
            return (
              <li key={item.href} className={index < fitting ? "flex-none" : "invisible flex-none"}>
                <Link href={item.href} prefetch={false} aria-current={active ? "page" : undefined} className={button(active, "px-2")}>
                  {item.label}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      <span role="status" className="sr-only">
        {pinError ? "Épingle non enregistrée : serveur injoignable." : ""}
      </span>
    </nav>
  );
}
