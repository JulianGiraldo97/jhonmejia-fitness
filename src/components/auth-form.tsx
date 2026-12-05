"use client";
import { useActionState } from "react";
import Link from "next/link";
import { ArrowRight, LockKeyhole, Mail, ShieldCheck } from "lucide-react";
import { login, forgotPassword, setPassword } from "@/app/actions";
import { Field, Notice, Submit } from "./ui";
export function AuthForm({
  mode = "login",
  configured = true,
}: {
  mode?: "login" | "recovery" | "activate";
  configured?: boolean;
}) {
  const action =
    mode === "login"
      ? login
      : mode === "recovery"
        ? forgotPassword
        : setPassword;
  const [result, formAction, pending] = useActionState(action, {
    ok: false,
    message: "",
  });
  return (
    <form action={formAction} className="form auth-form">
      {mode !== "activate" && (
        <Field
          label="Correo electrónico"
          name="email"
          type="email"
          required
          placeholder="tu@correo.com"
        />
      )}
      {mode === "login" && (
        <Field label="Contraseña" name="password" type="password" required />
      )}
      {mode === "activate" && (
        <>
          <Field
            label="Nueva contraseña"
            name="password"
            type="password"
            required
            placeholder="Al menos 12 caracteres"
          />
          <Field
            label="Confirmar contraseña"
            name="confirm"
            type="password"
            required
          />
        </>
      )}
      {mode === "login" && (
        <Link href="/recuperar" className="forgot-link">
          ¿Olvidaste tu contraseña?
        </Link>
      )}
      {result.message && <Notice result={result} />}
      <fieldset disabled={!configured || pending} className="auth-submit">
        <Submit
          pending={pending}
          label={
            mode === "login"
              ? "Entrar a mi plataforma"
              : mode === "recovery"
                ? "Enviar enlace de recuperación"
                : "Activar mi acceso"
          }
        />
      </fieldset>
      {!configured && (
        <p className="notice notice-error">
          La plataforma todavía no está disponible. Contacta con Jhon.
        </p>
      )}
      {mode === "login" ? (
        <p className="auth-invite">
          <Mail size={17} />
          ¿Eres nuevo? Jhon te enviará tu invitación.
        </p>
      ) : (
        <Link className="text-link" href="/login">
          Ir al inicio de sesión <ArrowRight size={16} />
        </Link>
      )}
      <p className="secure-note">
        <ShieldCheck size={15} />
        Tu información es privada y está protegida.
      </p>
      <span className="sr-only">
        <LockKeyhole />
      </span>
    </form>
  );
}
