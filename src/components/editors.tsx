"use client";
import { useState, useTransition } from "react";
import { AlertDialog } from "@base-ui/react/alert-dialog";
import { useRouter } from "next/navigation";
import { compressPhoto } from "@/lib/photo";
import {
  Plus,
  Trash2,
  Copy,
  Save,
  Link as LinkIcon,
  Paperclip,
} from "lucide-react";
import {
  ActionForm,
  Field,
  Modal,
  Notice,
  Submit,
  AddLabel,
  ButtonAction,
} from "./ui";
import {
  inviteUser,
  saveClient,
  deleteClient,
  renewInvitation,
  saveLibrary,
  assignPlan,
  uploadFile,
  removeRecord,
} from "@/app/actions";
import {
  emptyPlan,
  weekdays,
  dayInZone,
  type Client,
  type Profile,
  type LibraryItem,
  type Plan,
  type PlanItem,
  type PlanData,
  type ActionResult,
  type Row,
} from "@/lib/domain";
export function ClientPicker({
  clients,
  name = "client_id",
  value,
  required = true,
}: {
  clients: Client[];
  name?: string;
  value?: string;
  required?: boolean;
}) {
  return (
    <Field
      label="Asesorado"
      name={name}
      type="select"
      value={value || ""}
      required={required}
    >
      <option value="">Selecciona un asesorado</option>
      {clients.map((c) => (
        <option key={c.id} value={c.id}>
          {c.full_name}
        </option>
      ))}
    </Field>
  );
}
export function CoachPicker({
  profiles,
  value,
}: {
  profiles: Profile[];
  value?: string;
}) {
  return (
    <Field
      label="Entrenador responsable"
      name="coach_id"
      type="select"
      value={
        value || profiles.find((p) => p.role === "coach")?.id || profiles[0]?.id
      }
      required
    >
      {profiles
        .filter((p) => p.role !== "client" && p.status === "active")
        .map((p) => (
          <option key={p.id} value={p.id}>
            {p.full_name} ·{" "}
            {p.role === "superadmin" ? "Superadmin" : "Entrenador"}
          </option>
        ))}
    </Field>
  );
}
export function InviteForm({
  profiles,
  role = "client",
  superadmin = false,
}: {
  profiles: Profile[];
  role?: "client" | "coach";
  superadmin?: boolean;
}) {
  return (
    <ActionForm
      label="Crear invitación"
      action={async (f) =>
        inviteUser({
          full_name: f.get("full_name"),
          email: f.get("email"),
          coach_id: f.get("coach_id") || undefined,
          role,
          referral_code: f.get("referral_code") || undefined,
        })
      }
    >
      <Field label="Nombre completo" name="full_name" required />
      <Field label="Correo electrónico" name="email" type="email" required />
      {superadmin && role === "client" && <CoachPicker profiles={profiles} />}
      {role === "client" && (
        <Field label="Código de referido (opcional)" name="referral_code" />
      )}
      <p className="help">
        Se creará un enlace privado de un solo uso para activar la cuenta. Tú
        decides cómo compartirlo.
      </p>
    </ActionForm>
  );
}
const detailFields = [
  ["goal", "Objetivo principal"],
  ["experience", "Experiencia entrenando"],
  ["availability", "Días y horarios disponibles"],
  ["equipment", "Equipamiento disponible"],
  ["restrictions", "Restricciones y molestias relevantes"],
  ["allergies", "Alergias e intolerancias"],
  ["preferences", "Preferencias de alimentación"],
];
export function ClientDetailsForm({
  client,
  self = false,
}: {
  client: Client;
  self?: boolean;
}) {
  return (
    <ActionForm
      action={async (f) => {
        const details = Object.fromEntries(
          detailFields.map(([key]) => [key, String(f.get(key) || "")]),
        );
        return saveClient(
          client.id,
          self
            ? details
            : {
                full_name: f.get("full_name"),
                status: f.get("status"),
                details,
              },
        );
      }}
    >
      {!self && (
        <div className="form-grid">
          <Field
            label="Nombre completo"
            name="full_name"
            value={client.full_name}
            required
          />
          <Field
            label="Estado"
            name="status"
            type="select"
            value={client.status}
          >
            {[
              ["invited", "Invitado"],
              ["active", "Activo"],
              ["paused", "Pausado"],
              ["archived", "Archivado"],
            ].map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </Field>
        </div>
      )}
      {detailFields.map(([key, label]) => (
        <Field
          key={key}
          label={label}
          name={key}
          type={
            ["restrictions", "preferences"].includes(key) ? "textarea" : "text"
          }
          value={client.details[key] || ""}
        />
      ))}
      <p className="help">
        Comparte únicamente la información relevante para tu asesoría. Las notas
        privadas de Jhon se guardan por separado.
      </p>
    </ActionForm>
  );
}
export function ClientControls({ client }: { client: Client }) {
  return (
    <div className="client-controls">
      <ButtonAction action={() => renewInvitation(client.id)}>
        <LinkIcon size={16} />
        Renovar enlace de acceso
      </ButtonAction>
      <Modal
        title="Eliminar asesorado"
        description="Se eliminarán su cuenta, planes, conversaciones, archivos y registros. Esta operación no se puede deshacer."
        trigger={
          <span className="btn btn-danger">
            <Trash2 size={16} />
            Eliminar asesorado
          </span>
        }
      >
        <ActionForm
          label="Eliminar definitivamente"
          action={(f) => deleteClient(client.id, String(f.get("confirmation")))}
        >
          <Field
            label={`Escribe «${client.full_name}» para confirmar`}
            name="confirmation"
            required
          />
        </ActionForm>
      </Modal>
    </div>
  );
}
export function LibraryForm({
  item,
  kind,
  profiles,
  clients,
  assigned = [],
}: {
  item?: LibraryItem;
  kind: "exercise" | "academy";
  profiles: Profile[];
  clients: Client[];
  assigned?: string[];
}) {
  return (
    <ActionForm
      action={async (f) =>
        saveLibrary({
          id: item?.id,
          coach_id: f.get("coach_id") || undefined,
          kind,
          title: f.get("title"),
          description: f.get("description"),
          category: f.get("category"),
          video_url: f.get("video_url"),
          published: f.get("published") === "on",
          audience: f.get("audience") || "all",
          client_ids: f.getAll("client_ids"),
          data: {},
        })
      }
    >
      <Field label="Título" name="title" required value={item?.title} />
      <CoachPicker profiles={profiles} value={item?.coach_id} />
      <div className="form-grid">
        <Field
          label={kind === "exercise" ? "Grupo muscular" : "Categoría"}
          name="category"
          value={item?.category}
          placeholder={
            kind === "exercise"
              ? "Pierna, espalda, pecho…"
              : "Técnica, nutrición, hábitos…"
          }
        />
        <Field
          label="Vídeo de YouTube o Vimeo"
          name="video_url"
          type="url"
          value={item?.video_url}
        />
      </div>
      <Field
        label={
          kind === "exercise"
            ? "Técnica, pasos y errores frecuentes"
            : "Descripción del contenido"
        }
        name="description"
        type="textarea"
        value={item?.description}
      />
      <label className="checkbox">
        <input
          type="checkbox"
          name="published"
          defaultChecked={item?.published}
        />
        Publicado y aprobado por Jhon
      </label>
      {kind === "academy" && (
        <>
          <Field
            label="Visibilidad"
            name="audience"
            type="select"
            value={item?.audience || "all"}
          >
            <option value="all">Todos los asesorados del entrenador</option>
            <option value="selected">Solo asesorados seleccionados</option>
          </Field>
          <fieldset className="checklist">
            <legend>Asesorados seleccionados</legend>
            {clients.map((c) => (
              <label className="checkbox" key={c.id}>
                <input
                  type="checkbox"
                  name="client_ids"
                  value={c.id}
                  defaultChecked={assigned.includes(c.id)}
                />
                {c.full_name}
              </label>
            ))}
          </fieldset>
        </>
      )}
      {item && (
        <ButtonAction
          action={() => removeRecord("library_items", item.id)}
          danger
        >
          <Trash2 size={16} />
          Eliminar contenido
        </ButtonAction>
      )}
    </ActionForm>
  );
}
export function Upload({
  clientId,
  libraryId,
  planId,
  paymentId,
  kind = "pdf",
}: {
  clientId?: string;
  libraryId?: string;
  planId?: string;
  paymentId?: string;
  kind?: "photo" | "pdf" | "receipt";
}) {
  const router = useRouter();
  return (
    <ActionForm label="Subir archivo" onSuccess={() => router.refresh()} maxFileBytes={kind === "pdf" ? 3 * 1024 * 1024 : 20 * 1024 * 1024} action={async (form) => {
      const file = form.get("file");
      if (file instanceof File && file.type === "application/pdf" && file.size > 3 * 1024 * 1024)
        return { ok: false, message: "El archivo supera los 3 MB. Elige un PDF más pequeño." };
      if (file instanceof File && file.type.startsWith("image/")) {
        try {
          form.set("file", await compressPhoto(file));
        } catch (error) {
          return { ok: false, message: error instanceof Error ? error.message : "No se pudo preparar la foto." };
        }
      }
      return uploadFile(form);
    }}>
      {clientId && <input type="hidden" name="client_id" value={clientId} />}
      {libraryId && <input type="hidden" name="library_id" value={libraryId} />}
      {planId && <input type="hidden" name="plan_id" value={planId} />}
      {paymentId && <input type="hidden" name="payment_id" value={paymentId} />}
      <input type="hidden" name="kind" value={kind} />
      {kind === "photo" && (
        <div className="form-grid">
          <Field label="Vista" name="pose" type="select">
            <option value="front">Frente</option>
            <option value="side">Perfil</option>
            <option value="back">Espalda</option>
          </Field>
        </div>
      )}
      <label className="field upload-zone">
        <Paperclip size={25} />
        <strong>
          Selecciona {kind === "pdf" ? "un documento PDF" : "tu archivo"}
        </strong>
        <span>
          {kind === "pdf" ? "Hasta 3 MB" : "Fotos de hasta 20 MB"} ·{" "}
          {kind === "pdf"
            ? "PDF"
            : "JPEG, PNG, WebP" + (kind === "receipt" ? " o PDF" : "")}
        </span>
        <input
          name="file"
          type="file"
          required
          accept={
            kind === "pdf"
              ? ".pdf"
              : kind === "photo"
                ? "image/jpeg,image/png,image/webp"
                : "image/jpeg,image/png,image/webp,application/pdf"
          }
        />
      </label>
      <p className="help">
        {kind === "photo"
          ? "Se guarda una foto por vista en la ficha del mes actual. Una nueva foto reemplaza la vista elegida."
          : "El archivo tendrá acceso privado. Las fotos se optimizan en tu navegador."}
      </p>
    </ActionForm>
  );
}
export function PlanEditor({
  kind,
  library,
  clients,
  profiles,
  template,
  plan,
  clientId,
}: {
  kind: "training" | "nutrition";
  library: LibraryItem[];
  clients: Client[];
  profiles: Profile[];
  template?: LibraryItem;
  plan?: Plan;
  clientId?: string;
}) {
  const router = useRouter();
  const [defaultEnd] = useState(() =>
    new Date(Date.now() + 28 * 86400000).toISOString().slice(0, 10),
  );
  const initial = (plan?.data || template?.data || emptyPlan()) as PlanData;
  const [data, setData] = useState<PlanData>(initial),
    [day, setDay] = useState(1),
    [confirmCopy, setConfirmCopy] = useState(false),
    [destination, setDestination] = useState(
      clientId || plan?.client_id || "template",
    ),
    [pending, start] = useTransition(),
    [result, setResult] = useState<ActionResult | null>(null);
  const current = data.days.find((d) => d.day === day)!;
  const training = kind === "training";
  const otherDays = data.days.filter((d) => d.day !== day);
  const occupiedDays = otherDays.filter((d) => d.items.length);
  function copyDay(onlyEmpty: boolean) {
    setData((previous) => ({
      ...previous,
      days: previous.days.map((d) =>
        d.day === day || (onlyEmpty && d.items.length)
          ? d
          : {
              ...d,
              items: current.items.map((item) => ({ ...item, id: crypto.randomUUID() })),
            },
      ),
    }));
  }
  function changeItem(id: string, key: keyof PlanItem, value: string | number) {
    setData((prev) => ({
      ...prev,
      days: prev.days.map((d) =>
        d.day === day
          ? {
              ...d,
              items: d.items.map((item) =>
                item.id === id ? { ...item, [key]: value } : item,
              ),
            }
          : d,
      ),
    }));
  }
  function add(exercise?: LibraryItem) {
    const item: PlanItem = {
      id: crypto.randomUUID(),
      title: exercise?.title || (training ? "Nuevo ejercicio" : "Nueva comida"),
      exercise_id: exercise?.id,
      sets: 3,
      reps: "10–12",
      rest: 60,
      quantity: "",
      calories: 0,
      protein: 0,
      carbs: 0,
      fat: 0,
      notes: exercise?.description || "",
      video_url: exercise?.video_url || "",
    };
    setData((prev) => ({
      ...prev,
      days: prev.days.map((d) =>
        d.day === day ? { ...d, items: [...d.items, item] } : d,
      ),
    }));
  }
  return (
    <form
      className="form plan-editor"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        start(async () => {
          const values = { kind, title: String(f.get("title")), data };
          const r =
            destination === "template"
              ? await saveLibrary({
                  id: template?.id,
                  coach_id: f.get("coach_id"),
                  kind: `${kind}_template`,
                  title: values.title,
                  data,
                  description: "",
                  category: "",
                  video_url: "",
                  published: false,
                })
              : await assignPlan({
                  ...values,
                  client_id: destination,
                  starts_on: f.get("starts_on"),
                  ends_on: f.get("ends_on"),
                  template_id: template?.id || null,
                  replaces_id: plan?.id || null,
                });
          setResult(r);
          if (r.ok) router.refresh();
        });
      }}
    >
      <div className="form-grid">
        <Field
          label="Nombre del plan"
          name="title"
          required
          value={plan?.title || template?.title || ""}
          placeholder={
            training ? "Fuerza · 4 días" : "Alimentación · mantenimiento"
          }
        />
        <label className="field">
          <span>Guardar como</span>
          <select
            value={destination}
            onChange={(e) => setDestination(e.target.value)}
          >
            <option value="template">Plantilla reutilizable</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                Plan de {c.full_name}
              </option>
            ))}
          </select>
        </label>
      </div>
      {destination === "template" ? (
        <CoachPicker profiles={profiles} value={template?.coach_id} />
      ) : (
        <div className="form-grid">
          <Field
            label={plan ? "Inicio de la nueva versión" : "Fecha de inicio"}
            name="starts_on"
            type="date"
            required
            value={
              plan
                ? [plan.starts_on, dayInZone("UTC")].sort().at(-1)
                : new Date().toISOString().slice(0, 10)
            }
          />
          <Field
            label="Fecha final"
            name="ends_on"
            type="date"
            required
            value={plan?.ends_on || defaultEnd}
          />
        </div>
      )}
      <div className="day-tabs" role="group" aria-label="Día del plan">
        {weekdays.map((name, i) => (
          <button
            className={day === i + 1 ? "active" : ""}
            key={name}
            type="button"
            onClick={() => setDay(i + 1)}
          >
            {name.slice(0, 3)}
            <small>{data.days[i].items.length || "—"}</small>
          </button>
        ))}
      </div>
      <label className="field">
        <span>Título del día</span>
        <input
          value={current.title}
          onChange={(e) =>
            setData((prev) => ({
              ...prev,
              days: prev.days.map((d) =>
                d.day === day ? { ...d, title: e.target.value } : d,
              ),
            }))
          }
          placeholder="Pierna y glúteos / Día de descanso"
        />
      </label>
      <div className="editor-items">
        {current.items.map((item, index) => (
          <article className="editor-item" key={item.id}>
            <div className="editor-item-heading">
              <span className="number-badge">{index + 1}</span>
              <input
                aria-label={
                  training ? "Nombre del ejercicio" : "Nombre de la comida"
                }
                value={item.title}
                required
                onChange={(e) => changeItem(item.id, "title", e.target.value)}
              />
              <button
                className="icon-btn danger"
                type="button"
                aria-label={`Eliminar ${item.title}`}
                onClick={() =>
                  setData((prev) => ({
                    ...prev,
                    days: prev.days.map((d) =>
                      d.day === day
                        ? {
                            ...d,
                            items: d.items.filter((i) => i.id !== item.id),
                          }
                        : d,
                    ),
                  }))
                }
              >
                <Trash2 size={17} />
              </button>
            </div>
            {training ? (
              <div className="form-grid three">
                <label className="field">
                  <span>Series</span>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={item.sets}
                    onChange={(e) =>
                      changeItem(item.id, "sets", Number(e.target.value))
                    }
                  />
                </label>
                <label className="field">
                  <span>Repeticiones</span>
                  <input
                    value={item.reps}
                    onChange={(e) =>
                      changeItem(item.id, "reps", e.target.value)
                    }
                  />
                </label>
                <label className="field">
                  <span>Descanso (seg)</span>
                  <input
                    type="number"
                    min={0}
                    max={900}
                    value={item.rest}
                    onChange={(e) =>
                      changeItem(item.id, "rest", Number(e.target.value))
                    }
                  />
                </label>
              </div>
            ) : (
              <>
                <label className="field">
                  <span>Ingredientes y cantidades</span>
                  <input
                    value={item.quantity}
                    onChange={(e) =>
                      changeItem(item.id, "quantity", e.target.value)
                    }
                    placeholder="Ej. 150 g de pollo, 100 g de arroz, ensalada"
                  />
                </label>
                <div className="form-grid four">
                  {[
                    ["calories", "kcal"],
                    ["protein", "Proteína (g)"],
                    ["carbs", "Carbohidratos (g)"],
                    ["fat", "Grasa (g)"],
                  ].map(([key, label]) => (
                    <label className="field" key={key}>
                      <span>{label}</span>
                      <input
                        type="number"
                        min={0}
                        value={Number(item[key as keyof PlanItem])}
                        onChange={(e) =>
                          changeItem(
                            item.id,
                            key as keyof PlanItem,
                            Number(e.target.value),
                          )
                        }
                      />
                    </label>
                  ))}
                </div>
              </>
            )}
            <label className="field">
              <span>
                {training
                  ? "Técnica y observaciones"
                  : "Preparación y equivalencias aprobadas"}
              </span>
              <textarea
                rows={2}
                value={item.notes}
                onChange={(e) => changeItem(item.id, "notes", e.target.value)}
              />
            </label>
            {training && (
              <label className="field">
                <span>Vídeo de YouTube o Vimeo</span>
                <input
                  type="url"
                  value={item.video_url}
                  onChange={(e) =>
                    changeItem(item.id, "video_url", e.target.value)
                  }
                />
              </label>
            )}
          </article>
        ))}
      </div>
      {!current.items.length && (
        <p className="empty-day">
          {training
            ? "Día de descanso. Añade ejercicios si corresponde."
            : "Todavía no hay comidas para este día."}
        </p>
      )}
      <div className="editor-tools">
        <button className="btn btn-outline" type="button" onClick={() => add()}>
          <Plus size={16} />
          Añadir {training ? "ejercicio" : "comida"}
        </button>
        {training && (
          <select
            aria-label="Añadir ejercicio de la biblioteca"
            value=""
            onChange={(e) => {
              const exercise = library.find((l) => l.id === e.target.value);
              if (exercise) add(exercise);
            }}
          >
            <option value="">Desde la biblioteca…</option>
            {library
              .filter((l) => l.kind === "exercise")
              .map((l) => (
                <option key={l.id} value={l.id}>
                  {l.title}
                </option>
              ))}
          </select>
        )}
        <AlertDialog.Root
          open={confirmCopy}
          onOpenChange={(open) => {
            if (open && !occupiedDays.length) copyDay(false);
            else setConfirmCopy(open);
          }}
        >
          <AlertDialog.Trigger className="btn btn-quiet" type="button">
            <Copy size={16} />
            Copiar este día a todos
          </AlertDialog.Trigger>
          <AlertDialog.Portal>
            <AlertDialog.Backdrop className="modal-backdrop" />
            <AlertDialog.Popup className="modal">
              <AlertDialog.Title className="modal-title">Copiar a otros días</AlertDialog.Title>
              <AlertDialog.Description className="muted">
                Se sobrescribirá el contenido de {new Intl.ListFormat("es").format(
                  occupiedDays.map((d) => weekdays[d.day - 1].toLowerCase()),
                )}.
              </AlertDialog.Description>
              <div className="form-actions">
                <AlertDialog.Close className="btn btn-quiet" type="button">Cancelar</AlertDialog.Close>
                {occupiedDays.length < otherDays.length && (
                  <AlertDialog.Close className="btn btn-outline" type="button" onClick={() => copyDay(true)}>
                    Copiar solo a días vacíos
                  </AlertDialog.Close>
                )}
                <AlertDialog.Close className="btn btn-primary" type="button" onClick={() => copyDay(false)}>
                  Sobrescribir y copiar
                </AlertDialog.Close>
              </div>
            </AlertDialog.Popup>
          </AlertDialog.Portal>
        </AlertDialog.Root>
      </div>
      <Notice result={result} />
      <p className="help">
        {plan
          ? "Al guardar se crea una nueva versión. Los registros anteriores permanecen en el historial."
          : "Al asignar una plantilla se guarda una copia independiente para el asesorado."}
      </p>
      <Submit
        pending={pending}
        label={
          destination === "template" ? "Guardar plantilla" : "Asignar plan"
        }
      />
    </form>
  );
}
export function PlanEditorModal(
  props: React.ComponentProps<typeof PlanEditor>,
) {
  return (
    <Modal
      title={
        props.plan
          ? "Actualizar plan"
          : props.template
            ? "Editar o asignar plantilla"
            : props.kind === "training"
              ? "Diseñar entrenamiento"
              : "Diseñar alimentación"
      }
      description="Organiza los siete días. Los días sin ejercicios se consideran descanso."
      wide
      trigger={
        props.template || props.plan ? (
          <span className="btn btn-outline">
            <Save size={16} />
            {props.plan ? "Actualizar plan" : "Editar / asignar"}
          </span>
        ) : (
          <AddLabel>
            Crear {props.kind === "training" ? "entrenamiento" : "menú"}
          </AddLabel>
        )
      }
    >
      <PlanEditor {...props} />
    </Modal>
  );
}
export function FileList({
  files,
  viewer,
  retainedFileIds,
}: {
  files: Row[];
  viewer?: Profile;
  retainedFileIds?: ReadonlySet<string>;
}) {
  return (
    <div className="file-list">
      {files.map((f) => (
        <div key={f.id}>
          <Paperclip size={17} />
          <a
            href={`/api/files/${f.id}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            {String(f.name)}
          </a>
          {viewer &&
            !retainedFileIds?.has(f.id) &&
            (viewer.role !== "client" || f.uploaded_by === viewer.id) && (
              <ButtonAction action={() => removeRecord("files", f.id)} danger>
                <Trash2 size={14} />
                <span className="sr-only">Eliminar {String(f.name)}</span>
              </ButtonAction>
            )}
        </div>
      ))}
    </div>
  );
}
