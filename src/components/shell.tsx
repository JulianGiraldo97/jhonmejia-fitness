"use client";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Home,
  Dumbbell,
  Utensils,
  ChartNoAxesCombined,
  Camera,
  CalendarCheck,
  CalendarDays,
  PlaySquare,
  Gift,
  Wallet,
  MessageSquare,
  UserRound,
  LifeBuoy,
  UsersRound,
  Settings,
  ShieldCheck,
  Search,
  Bell,
  ChevronDown,
  Menu,
  X,
  LogOut,
  Sparkles,
  ArrowUpRight,
  type LucideIcon,
} from "lucide-react";
import { subscribeToChanges } from "@/lib/backend/events";
import { Logo, Modal, ButtonAction } from "./ui";
import { signOut, readNotifications } from "@/app/actions";
import type { Profile, Row } from "@/lib/domain";
const clientMenu: [string, string, LucideIcon][] = [
  ["", "Inicio", Home],
  ["entrenamiento", "Mi entrenamiento", Dumbbell],
  ["alimentacion", "Mi alimentación", Utensils],
  ["progreso", "Mi progreso", ChartNoAxesCombined],
  ["fotos", "Fotos de progreso", Camera],
  ["seguimiento", "Seguimiento", CalendarCheck],
  ["agenda", "Agenda", CalendarDays],
  ["academia", "Charlas y academia", PlaySquare],
  ["referidos", "Referidos", Gift],
  ["pagos", "Mis pagos", Wallet],
  ["mensajes", "Mensajes", MessageSquare],
  ["chat", "Asistente IA", Sparkles],
  ["perfil", "Mi perfil", UserRound],
  ["soporte", "Soporte", LifeBuoy],
];
const staffMenu: [string, string, LucideIcon][] = [
  ["", "Vista general", Home],
  ["asesorados", "Asesorados", UsersRound],
  ["entrenamiento", "Entrenamientos", Dumbbell],
  ["alimentacion", "Alimentación", Utensils],
  ["ejercicios", "Ejercicios", PlaySquare],
  ["seguimiento", "Seguimiento", CalendarCheck],
  ["agenda", "Agenda", CalendarDays],
  ["mensajes", "Mensajes", MessageSquare],
  ["chat", "Consultas IA", Sparkles],
  ["academia", "Academia", PlaySquare],
  ["pagos", "Pagos", Wallet],
  ["referidos", "Referidos", Gift],
  ["soporte", "Soporte", LifeBuoy],
  ["configuracion", "Configuración", Settings],
];
function normalizeSearch(value: string) {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ");
}
export function Shell({
  profile,
  notifications,
  unread,
  children,
  brandName = "Jhon Mejía",
}: {
  profile: Profile;
  brandName?: string;
  notifications: Row[];
  unread: number;
  children: React.ReactNode;
}) {
  const pathname = usePathname(),
    router = useRouter(),
    [open, setOpen] = useState(false),
    [q, setQ] = useState(""),
    [noSearchResults, setNoSearchResults] = useState(false);
  const menuOpener = useRef<HTMLButtonElement>(null);
  const menuClose = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) {
      menuOpener.current?.focus();
      menuOpener.current = null;
      return;
    }
    menuClose.current?.focus();
    const mobile = window.matchMedia("(max-width: 760px)");
    function closeOnDesktop(event: MediaQueryListEvent) {
      if (!event.matches) setOpen(false);
    }
    mobile.addEventListener("change", closeOnDesktop);
    return () => mobile.removeEventListener("change", closeOnDesktop);
  }, [open]);
  useEffect(() => {
    if (pathname.endsWith("/mensajes")) return subscribeToChanges(() => router.refresh());
  }, [pathname, profile.id, router]);
  const staff = profile.role !== "client",
    base =
      profile.role === "superadmin" ? "/superadmin" : staff ? "/admin" : "/app";
  const items = staff
    ? [
        ...staffMenu,
        ...(profile.role === "superadmin"
          ? [
              ["administradores", "Administradores", ShieldCheck] as [
                string,
                string,
                LucideIcon,
              ],
            ]
          : []),
      ]
    : clientMenu;
  const current =
    items.find(([slug]) => slug && pathname.startsWith(`${base}/${slug}`)) ||
    items[0];
  function openMenu(button: HTMLButtonElement) {
    menuOpener.current = button;
    setOpen(true);
  }
  function handleMenuKeys(event: KeyboardEvent<HTMLElement>) {
    if (!open) return;
    if (event.key === "Escape") {
      event.preventDefault();
      setOpen(false);
      return;
    }
    if (event.key !== "Tab") return;
    const controls = event.currentTarget.querySelectorAll<HTMLElement>("a[href], button");
    const first = controls[0];
    const last = controls[controls.length - 1];
    if (event.shiftKey ? event.target === first : event.target === last) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    }
  }
  return (
    <div className="app-shell">
      <a href="#main" className="skip-link" inert={open}>
        Saltar al contenido
      </a>
      <div
        id="workspace-sidebar"
        className={`sidebar ${open ? "is-open" : ""}`}
        role={open ? "dialog" : "complementary"}
        aria-label={open ? "Menú de navegación" : undefined}
        aria-modal={open || undefined}
        onKeyDown={handleMenuKeys}
      >
        <Link
          href={base}
          className="sidebar-logo"
          aria-label="Jhon Mejía, inicio"
          onClick={() => setOpen(false)}
        >
          <Logo name={brandName} />
        </Link>
        <button
          className="icon-btn sidebar-close"
          aria-label="Cerrar menú"
          ref={menuClose}
          onClick={() => setOpen(false)}
        >
          <X />
        </button>
        <div className="sidebar-caption">
          {staff ? "COACHING MANAGER" : "TU ESPACIO PERSONAL"}
        </div>
        <nav aria-label="Navegación principal">
          {items.map(([slug, label, Icon]) => (
            <Link
              key={slug}
              href={`${base}${slug ? `/${slug}` : ""}`}
              onClick={() => setOpen(false)}
              className={`nav-item ${current[0] === slug ? "active" : ""}`}
              aria-current={current[0] === slug ? "page" : undefined}
            >
              <Icon size={19} />
              {!staff && slug === "mensajes" ? (
                <>
                  <span className="nav-label-desktop">{label}</span>
                  <span className="nav-label-mobile">Mensajes con tu entrenador</span>
                </>
              ) : (
                <span>{label}</span>
              )}
              {slug === "mensajes" && unread > 0 && (
                <span className="nav-count">{unread}</span>
              )}
            </Link>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <span className="mini-lightning">ϟ</span>
          <p>
            HAGAMOS QUE
            <br />
            LAS COSAS <em>PASEN.</em>
          </p>
        </div>
        <div className="sidebar-version">JHON MEJÍA · FITNESS COACH</div>
      </div>
      {open && (
        <div
          className="sidebar-scrim"
          aria-hidden="true"
          onClick={() => setOpen(false)}
        />
      )}
      <div className="main-shell" inert={open}>
        <header className="topbar">
          <button
            className="icon-btn menu-button"
            onClick={(event) => openMenu(event.currentTarget)}
            aria-label="Abrir menú"
            aria-controls="workspace-sidebar"
            aria-expanded={open}
          >
            <Menu size={22} />
          </button>
          <div className="breadcrumb">
            <span>Mi plataforma</span>
            <span>/</span>
            <strong>{current[1]}</strong>
          </div>
          <form
            className="global-search"
            onSubmit={(e) => {
              e.preventDefault();
              if (staff) {
                router.push(`${base}/asesorados?q=${encodeURIComponent(q.trim())}`);
              } else {
                const query = normalizeSearch(q);
                if (!query) return;
                const hit = items.find(([, label]) =>
                  normalizeSearch(label).includes(query),
                );
                setNoSearchResults(!hit);
                if (hit) router.push(hit[0] ? `${base}/${hit[0]}` : base);
              }
            }}
          >
            <Search size={17} />
            <input
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setNoSearchResults(false);
              }}
              onBlur={() => setNoSearchResults(false)}
              aria-label={staff ? "Buscar asesorados" : "Buscar sección"}
              placeholder={
                staff ? "Buscar un asesorado…" : "Buscar en tu plataforma…"
              }
            />
            <kbd>↵</kbd>
            {!staff && (
              <div className="global-search-status" role="status">
                {noSearchResults && (
                  <p>No encontramos secciones. Prueba con «Entrenamiento» o «Alimentación».</p>
                )}
              </div>
            )}
          </form>
          <div className="topbar-actions">
            <Modal
              title="Notificaciones"
              trigger={
                <span
                  className="icon-btn notification-icon"
                  aria-label="Ver notificaciones"
                >
                  <Bell size={20} />
                  {notifications.some((n) => !n.read_at) && <i />}
                </span>
              }
            >
              <div className="notification-list">
                {notifications.length ? (
                  notifications.slice(0, 30).map((n) => (
                    <Link key={n.id} href={String(n.href)}>
                      <strong>{String(n.title)}</strong>
                      <p>{String(n.body)}</p>
                    </Link>
                  ))
                ) : (
                  <p className="muted">
                    Estás al día. Tus nuevas notificaciones aparecerán aquí.
                  </p>
                )}
                <ButtonAction action={readNotifications}>
                  Marcar como leídas
                </ButtonAction>
              </div>
            </Modal>
            <Link
              href={`${base}/mensajes`}
              className="icon-btn top-message"
              aria-label="Abrir mensajes"
            >
              <MessageSquare size={20} />
            </Link>
            <Modal
              title="Tu cuenta"
              trigger={
                <span className="account-trigger">
                  <span className="avatar">
                    {profile.full_name.slice(0, 2).toUpperCase() || "JM"}
                  </span>
                  <span>
                    <strong>{profile.full_name.split(" ")[0]}</strong>
                    <small>
                      {profile.role === "superadmin"
                        ? "Superadmin"
                        : staff
                          ? "Entrenador"
                          : "Asesorado"}
                    </small>
                  </span>
                  <ChevronDown size={15} />
                </span>
              }
            >
              <p className="muted">{profile.email}</p>
              <Link className="btn btn-outline" href={`${base}/perfil`}>
                Mi perfil <ArrowUpRight size={16} />
              </Link>
              <form action={signOut}>
                <button className="btn btn-dark">
                  <LogOut size={17} />
                  Cerrar sesión
                </button>
              </form>
            </Modal>
          </div>
        </header>
        <main id="main" className="workspace">
          {children}
          <footer className="app-footer">
            <span>
              © {new Date().getFullYear()} {brandName} Fitness Coach
            </span>
            <span>
              Disciplina hoy. Resultados mañana. <span className="yellow-dot" />
            </span>
          </footer>
        </main>
      </div>
      <nav className="mobile-bottom" aria-label="Accesos rápidos" inert={open}>
        {(staff
          ? [
              items[0],
              items[1],
              items[2],
              items.find((i) => i[0] === "mensajes")!,
            ]
          : [items[0], items[1], items[2], items.find((i) => i[0] === "chat")!]
        ).map(([slug, label, Icon]) => (
          <Link
            key={slug}
            href={`${base}/${slug}`}
            className={current[0] === slug ? "active" : ""}
          >
            <Icon size={21} />
            <span>{slug === "" ? "Hoy" : label.replace("Mi ", "")}</span>
          </Link>
        ))}
        <button
          onClick={(event) => openMenu(event.currentTarget)}
          aria-controls="workspace-sidebar"
          aria-expanded={open}
        >
          <Menu size={21} />
          <span>Más</span>
        </button>
      </nav>
    </div>
  );
}
