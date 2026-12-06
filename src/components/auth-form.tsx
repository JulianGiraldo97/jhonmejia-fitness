"use client";
import { useActionState, useEffect, useId, useRef, useState } from "react";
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
  const [email, setEmail] = useState("");
  const [passwordsMismatch, setPasswordsMismatch] = useState(false);
  const passwordInput = useRef<HTMLInputElement>(null);
  const confirmationInput = useRef<HTMLInputElement>(null);
  const mismatchId = useId();
  useEffect(() => {
    if (mode === "login" && !result.ok && result.message) {
      passwordInput.current?.focus();
    }
  }, [mode, result]);
  return (
    <form
      action={formAction}
      className="form auth-form"
      onSubmit={(event) => {
        if (mode !== "activate") return;
        const form = new FormData(event.currentTarget);
        if (form.get("password") === form.get("confirm")) return;
        event.preventDefault();
        setPasswordsMismatch(true);
        confirmationInput.current?.focus();
        confirmationInput.current?.select();
      }}
    >
      {mode !== "activate" && (
        <Field
          label="Correo electrónico"
          name="email"
          type="email"
          required
          placeholder="tu@correo.com"
          inputProps={
            mode === "login"
              ? {
                  autoComplete: "username",
                  value: email,
                  onChange: (event) => setEmail(event.target.value),
                }
              : { autoComplete: "email" }
          }
        />
      )}
      {mode === "login" && (
        <Field
          label="Contraseña"
          name="password"
          type="password"
          required
          inputProps={{ autoComplete: "current-password", ref: passwordInput }}
        />
      )}
      {mode === "activate" && (
        <>
          <Field
            label="Nueva contraseña"
            name="password"
            type="password"
            required
            placeholder="Al menos 12 caracteres"
            inputProps={{
              autoComplete: "new-password",
              onChange: () => setPasswordsMismatch(false),
            }}
          />
          <Field
            label="Confirmar contraseña"
            name="confirm"
            type="password"
            required
            inputProps={{
              autoComplete: "new-password",
              ref: confirmationInput,
              onChange: () => setPasswordsMismatch(false),
              "aria-invalid": passwordsMismatch || undefined,
              "aria-describedby": passwordsMismatch ? mismatchId : undefined,
            }}
          />
        </>
      )}
      {mode === "login" && (
        <Link href="/recuperar" className="forgot-link">
          ¿Olvidaste tu contraseña?
        </Link>
      )}
      {passwordsMismatch ? (
        <div id={mismatchId}>
          <Notice result={{ ok: false, message: "Las contraseñas no coinciden." }} />
        </div>
      ) : (
        result.message && <Notice result={result} />
      )}
      <fieldset disabled={!configured || pending} className="auth-submit">
        <Submit
          pending={pending}
          pendingLabel={mode === "login" ? "Iniciando sesión…" : undefined}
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
