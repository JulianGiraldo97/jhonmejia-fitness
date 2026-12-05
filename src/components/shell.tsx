"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Home,
  Dumbbell,
  Utensils,
  ChartNoAxesCombined,
  Camera,
  CalendarCheck,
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
import { browserDb, subscribeWithSession } from "@/lib/supabase/browser";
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
  ["mensajes", "Mensajes", MessageSquare],
  ["chat", "Consultas IA", Sparkles],
  ["academia", "Academia", PlaySquare],
  ["pagos", "Pagos", Wallet],
  ["referidos", "Referidos", Gift],
  ["soporte", "Soporte", LifeBuoy],
  ["configuracion", "Configuración", Settings],
];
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
    [q, setQ] = useState("");
  useEffect(() => {
    if (!process.env.NEXT_PUBLIC_SUPABASE_URL) return;
    const db = browserDb();
    let timer: ReturnType<typeof setTimeout>;
    const channel = db
      .channel(`notifications-${profile.id}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "notifications",
          filter: `user_id=eq.${profile.id}`,
        },
        () => {
          clearTimeout(timer);
          timer = setTimeout(() => router.refresh(), 150);
        },
      );
    const disconnect = subscribeWithSession(db, channel);
    return () => {
      clearTimeout(timer);
      disconnect();
    };
  }, [profile.id, router]);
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
  return (
    <div className="app-shell">
      <a href="#main" className="skip-link">
        Saltar al contenido
      </a>
      <aside className={`sidebar ${open ? "is-open" : ""}`}>
        <Link
          href={base}
          className="sidebar-logo"
          aria-label="Jhon Mejía, inicio"
        >
          <Logo name={brandName} />
        </Link>
        <button
          className="icon-btn sidebar-close"
          aria-label="Cerrar menú"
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
              <span>{label}</span>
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
      </aside>
      {open && (
        <button
          className="sidebar-scrim"
          aria-label="Cerrar navegación"
          onClick={() => setOpen(false)}
        />
      )}
      <div className="main-shell">
        <header className="topbar">
          <button
            className="icon-btn menu-button"
            onClick={() => setOpen(true)}
            aria-label="Abrir menú"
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
                router.push(`${base}/asesorados?q=${encodeURIComponent(q)}`);
              } else {
                const hit = items.find(([, label]) =>
                  label.toLowerCase().includes(q.toLowerCase()),
                );
                if (hit) router.push(`${base}/${hit[0]}`);
              }
            }}
          >
            <Search size={17} />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              aria-label={staff ? "Buscar asesorados" : "Buscar sección"}
              placeholder={
                staff ? "Buscar un asesorado…" : "Buscar en tu plataforma…"
              }
            />
            <kbd>↵</kbd>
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
      <nav className="mobile-bottom" aria-label="Accesos rápidos">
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
            <span>
              {slug === ""
                ? "Hoy"
                : slug === "chat"
                  ? "Chat"
                  : label.replace("Mi ", "")}
            </span>
          </Link>
        ))}
        <button onClick={() => setOpen(true)}>
          <Menu size={21} />
          <span>Más</span>
        </button>
      </nav>
    </div>
  );
}
