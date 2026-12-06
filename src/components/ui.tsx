"use client";
import { useState, useTransition, type ComponentProps, type ReactNode, type FormEvent } from "react";
import { Dialog } from "@base-ui/react/dialog";
import {
  ArrowRight,
  Plus,
  X,
  LoaderCircle,
  Inbox,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";
import type { ActionResult } from "@/lib/domain";
export function Logo({
  small = false,
  name = "Jhon Mejía",
}: {
  small?: boolean;
  name?: string;
}) {
  return (
    <span className={`brand ${small ? "brand-small" : ""}`}>
      <span className="brand-mark" aria-hidden="true">
        JM
      </span>
      <span className="brand-name">
        {name.trim().split(/\s+/)[0]?.toUpperCase()}
        <br />
        {name.trim().split(/\s+/).slice(1).join(" ").toUpperCase()}
        <small>FITNESS COACH</small>
      </span>
    </span>
  );
}
export function Modal({
  title,
  description,
  trigger,
  children,
  wide = false,
}: {
  title: string;
  description?: string;
  trigger: ReactNode;
  children: ReactNode;
  wide?: boolean;
}) {
  return (
    <Dialog.Root>
      <Dialog.Trigger className="modal-trigger" aria-label={title}>
        {trigger}
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Backdrop className="modal-backdrop" />
        <Dialog.Popup className={`modal ${wide ? "modal-wide" : ""}`}>
          <Dialog.Close className="icon-btn modal-close" aria-label="Cerrar">
            <X size={20} />
          </Dialog.Close>
          <Dialog.Title className="modal-title">{title}</Dialog.Title>
          <Dialog.Description className="muted">
            {description || "Completa la información y guarda los cambios."}
          </Dialog.Description>
          {children}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
export function Empty({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children?: ReactNode;
}) {
  return (
    <div className="empty">
      <span className="empty-icon">
        <Inbox size={27} />
      </span>
      <h2>{title}</h2>
      <p>{description}</p>
      {children}
    </div>
  );
}
export function Notice({ result }: { result: ActionResult | null }) {
  if (!result) return null;
  return (
    <div
      className={`notice ${result.ok ? "notice-success" : "notice-error"}`}
      role={result.ok ? "status" : "alert"}
    >
      {result.ok ? <CheckCircle2 size={17} /> : <AlertCircle size={17} />}
      <span>{result.message}</span>
      {result.url && <ShareLink url={result.url} />}
    </div>
  );
}
export function ShareLink({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="share-link">
      <input
        aria-label="Enlace privado de invitación"
        value={url}
        readOnly
        onFocus={(e) => e.currentTarget.select()}
      />
      <button
        className="btn btn-dark"
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(url);
            setCopied(true);
          } catch {
            setCopied(false);
          }
        }}
      >
        {copied ? "Copiado" : "Copiar enlace"}
      </button>
      <small>
        Enlace de un solo uso. Compártelo únicamente con su destinatario.
      </small>
    </div>
  );
}
export function Submit({
  pending,
  label = "Guardar cambios",
  pendingLabel = "Guardando…",
}: {
  pending: boolean;
  label?: string;
  pendingLabel?: string;
}) {
  return (
    <button disabled={pending} className="btn btn-primary" type="submit">
      {pending ? (
        <LoaderCircle size={17} className="spin" />
      ) : (
        <ArrowRight size={17} />
      )}{" "}
      {pending ? pendingLabel : label}
    </button>
  );
}
export function ActionForm({
  action,
  children,
  label,
  className = "",
  onSuccess,
  maxFileBytes = 3 * 1024 * 1024,
}: {
  action: (form: FormData) => Promise<ActionResult>;
  children: ReactNode;
  label?: string;
  className?: string;
  onSuccess?: () => void;
  maxFileBytes?: number;
}) {
  const [pending, start] = useTransition(),
    [result, setResult] = useState<ActionResult | null>(null);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    for (const entry of data.values())
      if (entry instanceof File && entry.size > maxFileBytes) {
        setResult({
          ok: false,
          message: `El archivo supera los ${maxFileBytes / (1024 * 1024)} MB. Elige un archivo más pequeño.`,
        });
        return;
      }
    start(async () => {
      try {
        const r = await action(data);
        setResult(r);
        if (r.ok) onSuccess?.();
      } catch {
        setResult({
          ok: false,
          message: "Se interrumpió la conexión. Inténtalo de nuevo.",
        });
      }
    });
  }
  return (
    <form onSubmit={submit} className={`form ${className}`}>
      {children}
      <Notice result={result} />
      <div className="form-actions">
        <Submit pending={pending} label={label} />
      </div>
    </form>
  );
}
export function Field({
  label,
  name,
  type = "text",
  value,
  required = false,
  placeholder,
  children,
  min,
  max,
  step,
  inputProps,
}: {
  label: string;
  name: string;
  type?: string;
  value?: string | number;
  required?: boolean;
  placeholder?: string;
  children?: ReactNode;
  min?: number;
  max?: number;
  step?: string;
  inputProps?: Pick<
    ComponentProps<"input">,
    "aria-describedby" | "aria-invalid" | "autoComplete" | "onChange" | "ref" | "value"
  >;
}) {
  return (
    <label className="field">
      <span>
        {label}
        {required && <span className="required"> *</span>}
      </span>
      {type === "textarea" ? (
        <textarea
          name={name}
          defaultValue={value}
          required={required}
          placeholder={placeholder}
          maxLength={5000}
          rows={4}
        />
      ) : type === "select" ? (
        <select name={name} defaultValue={value} required={required}>
          {children}
        </select>
      ) : (
        <input
          name={name}
          type={type}
          defaultValue={value}
          required={required}
          placeholder={placeholder}
          min={min}
          max={max}
          step={step}
          maxLength={type === "text" ? 500 : undefined}
          {...inputProps}
        />
      )}
    </label>
  );
}
export function ButtonAction({
  action,
  children,
  danger = false,
}: {
  action: () => Promise<ActionResult>;
  children: ReactNode;
  danger?: boolean;
}) {
  const [pending, start] = useTransition(),
    [result, setResult] = useState<ActionResult | null>(null);
  return (
    <>
      <button
        type="button"
        className={`btn ${danger ? "btn-danger" : "btn-outline"}`}
        disabled={pending}
        onClick={() =>
          start(async () => {
            try {
              setResult(await action());
            } catch {
              setResult({
                ok: false,
                message: "Se interrumpió la conexión. Inténtalo de nuevo.",
              });
            }
          })
        }
      >
        {pending ? <LoaderCircle className="spin" size={16} /> : null}
        {children}
      </button>
      <Notice result={result} />
    </>
  );
}
export function SectionHeading({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="section-heading">
      <div>
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <h1>{title}</h1>
        {description && <p className="muted">{description}</p>}
      </div>
      {action}
    </div>
  );
}
export const AddLabel = ({ children }: { children: ReactNode }) => (
  <span className="btn btn-primary">
    <Plus size={17} />
    {children}
  </span>
);
