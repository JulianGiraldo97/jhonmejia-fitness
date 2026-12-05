import Link from "next/link";
import {
  Dumbbell,
  Utensils,
  ChartNoAxesCombined,
  ArrowUpRight,
} from "lucide-react";
import { Logo } from "./ui";
import { AuthForm } from "./auth-form";
import { configured } from "@/lib/supabase/server";
export function AuthPage({
  mode = "login",
  error,
}: {
  mode?: "login" | "recovery" | "activate";
  error?: string;
}) {
  return (
    <main className="auth-page">
      <section className="auth-story">
        <Link href="/login" aria-label="Jhon Mejía, inicio">
          <Logo />
        </Link>
        <div className="auth-story-content">
          <p className="eyebrow">COACHING ONLINE · JHON MEJÍA</p>
          <h2 aria-hidden="true">
            ENTRENA CON
            <br />
            PROPÓSITO.
            <br />
            <em>
              EVOLUCIONA
              <br />
              SIN LÍMITES.
            </em>
          </h2>
          <p>
            Un plan para ti. Un equipo contigo.
            <br />
            Cada día, más cerca de tu mejor versión.
          </p>
          <div className="auth-pillars">
            <span>
              <Dumbbell />
              Entrenamiento
            </span>
            <span>
              <Utensils />
              Alimentación
            </span>
            <span>
              <ChartNoAxesCombined />
              Seguimiento
            </span>
          </div>
        </div>
        <div className="auth-story-footer">
          <span>HAGAMOS QUE LAS COSAS PASEN.</span>
          <ArrowUpRight />
        </div>
      </section>
      <section className="auth-content">
        <div className="auth-mobile-logo">
          <Logo small />
        </div>
        <div className="auth-box">
          <p className="eyebrow">TU COMPROMISO EMPIEZA AQUÍ</p>
          <h1>
            {mode === "login" ? (
              <>
                BIENVENIDO
                <br />
                AL <span>TEAM.</span>
              </>
            ) : mode === "recovery" ? (
              <>
                RECUPERA
                <br />
                TU <span>ACCESO.</span>
              </>
            ) : (
              <>
                VAMOS A<br />
                <span>EMPEZAR.</span>
              </>
            )}
          </h1>
          <p className="muted">
            {mode === "login"
              ? "Ingresa para continuar con tu transformación."
              : mode === "recovery"
                ? "Te enviaremos un enlace para elegir una nueva contraseña."
                : "Elige tu contraseña para entrar a tu plataforma."}
          </p>
          {error && (
            <p className="notice notice-error" role="alert">
              {error}
            </p>
          )}
          <AuthForm mode={mode} configured={configured()} />
        </div>
        <p className="auth-copyright">
          © {new Date().getFullYear()} Jhon Mejía · Fitness Coach
        </p>
      </section>
    </main>
  );
}
