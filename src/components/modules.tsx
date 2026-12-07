"use client";
import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import {
  UsersRound,
  Search,
  ArrowUpRight,
  ArrowRight,
  Dumbbell,
  Utensils,
  Camera,
  Scale,
  Heart,
  Play,
  CheckCircle2,
  MessageSquare,
  Paperclip,
  Gift,
  Copy,
  Settings,
  ShieldCheck,
  Calendar,
  Wallet,
} from "lucide-react";
import {
  ActionForm,
  Field,
  Modal,
  Empty,
  SectionHeading,
  AddLabel,
  ButtonAction,
} from "./ui";
import {
  ClientPicker,
  ClientDetailsForm,
  ClientControls,
  InviteForm,
  PlanEditorModal,
  LibraryForm,
  Upload,
  FileList,
} from "./editors";
import { ProgressChart, CardTitle, Metric } from "./dashboard";
import { MonthlyProgress } from "./monthly-progress";
import { COACH_TIMEZONE } from "@/lib/coaching";
import { Video } from "./daily-plan";
import {
  saveRecord,
  reviewRecord,
  removeRecord,
  saveProfile,
  saveSettings,
  manageAdmin,
  renewStaffInvitation,
} from "@/app/actions";
import {
  dayInZone,
  strengthHistory,
  currentPlan,
  formatDate,
  money,
  labelStatus,
  normalizeSearch,
  type Workspace,
  type Client,
} from "@/lib/domain";
const text = (v: unknown) => String(v ?? "");
export function ClientList({
  data,
  base,
  initialQuery = "",
}: {
  data: Workspace;
  base: string;
  initialQuery?: string;
}) {
  const [q, setQ] = useState(initialQuery),
    [status, setStatus] = useState("all");
  const router = useRouter();
  const searchId = useId();
  const query = normalizeSearch(q);
  const filtered = Boolean(query) || status !== "all";
  const today = dayInZone(data.profile.timezone);
  const clients = data.clients.filter(
    (c) =>
      (status === "all" || c.status === status) &&
      normalizeSearch(`${c.full_name} ${c.email}`).includes(query),
  );
  return (
    <>
      <SectionHeading
        eyebrow="PERSONAS REALES. OBJETIVOS REALES."
        title="Tu equipo de asesorados"
        description="Todo lo que necesitas para acompañar cada transformación."
        action={
          <Modal
            title="Invitar asesorado"
            trigger={<AddLabel>Añadir asesorado</AddLabel>}
          >
            <InviteForm
              profiles={data.profiles}
              superadmin={data.profile.role === "superadmin"}
            />
          </Modal>
        }
      />
      <div className="list-toolbar">
        <div className="client-list-search">
          <label htmlFor={searchId}>Buscar asesorados</label>
          <div className="search-field">
            <Search size={18} />
            <input
              id={searchId}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Buscar por nombre o correo…"
            />
          </div>
        </div>
        <select
          aria-label="Filtrar por estado"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="all">Todos los estados</option>
          {["active", "invited", "paused", "archived"].map((s) => (
            <option key={s} value={s}>
              {labelStatus(s)}
            </option>
          ))}
        </select>
        <span>{clients.length} {clients.length === 1 ? "asesorado" : "asesorados"}</span>
      </div>
      {clients.length ? (
        <section className="card table-card client-list-card">
          <div className="table-scroll">
            <table className="client-list-table" role="table">
              <thead role="rowgroup">
                <tr role="row">
                  <th scope="col">Asesorado</th>
                  <th scope="col">Objetivo</th>
                  <th scope="col">Estado</th>
                  <th scope="col">Planes vigentes</th>
                  <th scope="col">Desde</th>
                  <th scope="col">
                    <span className="sr-only">Acciones</span>
                  </th>
                </tr>
              </thead>
              <tbody role="rowgroup">
                {clients.map((c) => {
                  const training = currentPlan(data.plans, c.id, "training", today);
                  const nutrition = currentPlan(data.plans, c.id, "nutrition", today);
                  return (
                    <tr key={c.id} role="row">
                      <td className="client-list-person" role="cell">
                        <Link
                          className="person-cell"
                          href={`${base}/asesorados/${c.id}`}
                        >
                          <span className="avatar">
                            {c.full_name.slice(0, 2).toUpperCase()}
                          </span>
                          <span>
                            <strong>{c.full_name}</strong>
                            <small>{c.email}</small>
                          </span>
                        </Link>
                      </td>
                      <td className="client-list-goal" role="cell">
                        <span className="client-list-mobile-label" aria-hidden="true">Objetivo</span>
                        {c.details.goal || "Por completar"}
                      </td>
                      <td className="client-list-status" role="cell">
                        <span
                          className={`badge badge-${c.status === "active" ? "green" : c.status === "invited" ? "yellow" : "neutral"}`}
                        >
                          {labelStatus(c.status)}
                        </span>
                      </td>
                      <td className="client-list-plans" role="cell">
                        <span className="client-list-mobile-label" aria-hidden="true">Planes vigentes</span>
                        <span className="plan-icons">
                          <Dumbbell
                            role="img"
                            aria-label={training ? "Entrenamiento vigente" : "Sin entrenamiento vigente"}
                            className={training ? "assigned" : ""}
                            size={18}
                          />
                          <Utensils
                            role="img"
                            aria-label={nutrition ? "Alimentación vigente" : "Sin alimentación vigente"}
                            className={nutrition ? "assigned" : ""}
                            size={18}
                          />
                        </span>
                      </td>
                      <td className="client-list-since" role="cell">
                        <span className="client-list-mobile-label" aria-hidden="true">Desde</span>
                        {formatDate(c.created_at)}
                      </td>
                      <td className="client-list-action" role="cell">
                        <Link
                          className="icon-btn"
                          href={`${base}/asesorados/${c.id}`}
                          aria-label={`Ver ficha de ${c.full_name}`}
                        >
                          <ArrowUpRight size={18} />
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      ) : (
        <div className="card">
          <Empty
            title={
              filtered
                ? query
                  ? "No encontramos coincidencias"
                  : `Sin asesorados ${labelStatus(status).toLowerCase()}s`
                : "Tu equipo comienza aquí"
            }
            description={
              filtered
                ? "Prueba con otro nombre o cambia los filtros."
                : "Crea una invitación para tu primer asesorado y empieza su acompañamiento."
            }
          >
            {filtered && (
              <button
                className="btn btn-outline"
                type="button"
                onClick={() => {
                  setQ("");
                  setStatus("all");
                  if (initialQuery) router.replace(`${base}/asesorados`, { scroll: false });
                }}
              >
                Quitar filtros
              </button>
            )}
          </Empty>
        </div>
      )}
    </>
  );
}
export function ClientDetail({
  data,
  client,
  base,
}: {
  data: Workspace;
  client: Client;
  base: string;
}) {
  const today = dayInZone(data.profile.timezone),
    training = currentPlan(data.plans, client.id, "training", today),
    nutrition = currentPlan(data.plans, client.id, "nutrition", today);
  return (
    <>
      <Link className="back-link" href={`${base}/asesorados`}>
        ← Volver a asesorados
      </Link>
      <SectionHeading
        eyebrow="FICHA DEL ASESORADO"
        title={client.full_name}
        description={client.email}
        action={
          <span
            className={`badge badge-${client.status === "active" ? "green" : "yellow"}`}
          >
            {labelStatus(client.status)}
          </span>
        }
      />
      <div className="client-shortcuts">
        {[
          ["entrenamiento", "Entrenamiento", Dumbbell],
          ["alimentacion", "Alimentación", Utensils],
          ["progreso", "Progreso", Scale],
          ["fotos", "Fotos", Camera],
          ["seguimiento", "Seguimiento", Calendar],
          ["mensajes", "Mensajes", MessageSquare],
          ["chat", "Consultas IA", ShieldCheck],
          ["pagos", "Pagos", Wallet],
        ].map(([slug, label, Icon]) => {
          const I = Icon as typeof Dumbbell;
          return (
            <Link
              key={String(slug)}
              href={`${base}/${slug}?cliente=${client.id}`}
            >
              <I size={20} />
              {String(label)}
              <ArrowUpRight size={15} />
            </Link>
          );
        })}
      </div>
      <div className="dashboard-grid">
        <section className="card">
          <CardTitle title="Sus planes actuales" />
          {[
            ["training", training],
            ["nutrition", nutrition],
          ].map(([kind, planValue]) => {
            const p = planValue as typeof training,
              k = kind as "training" | "nutrition";
            return (
              <div className="client-plan" key={k}>
                <span className="metric-icon">
                  {k === "training" ? <Dumbbell /> : <Utensils />}
                </span>
                <div>
                  <h3>
                    {p?.title ||
                      (k === "training"
                        ? "Sin entrenamiento"
                        : "Sin alimentación")}
                  </h3>
                  <p className="muted">
                    {p
                      ? `Hasta el ${formatDate(p.ends_on)}`
                      : "Diseña un plan o asigna una plantilla."}
                  </p>
                </div>
                <PlanEditorModal
                  kind={k}
                  clients={[client]}
                  profiles={data.profiles}
                  library={data.library}
                  clientId={client.id}
                  plan={p}
                />
              </div>
            );
          })}
          <h3 className="subheading">Historial de planes</h3>
          {data.plans
            .filter((p) => p.client_id === client.id)
            .map((p) => (
              <div className="history-row" key={p.id}>
                <span>
                  {p.title}
                  <small>
                    {formatDate(p.starts_on)} — {formatDate(p.ends_on)}
                  </small>
                </span>
                <span className="badge">
                  {p.active ? "Vigente / programado" : "Versión anterior"}
                </span>
              </div>
            ))}
        </section>
        <section className="card">
          <CardTitle title="Notas privadas de Jhon" />
          <ActionForm
            label="Añadir nota"
            action={(f) =>
              saveRecord("note", { client_id: client.id, body: f.get("body") })
            }
          >
            <Field
              label="Solo visible para administradores"
              name="body"
              type="textarea"
              required
            />
          </ActionForm>
          {data.notes
            .filter((n) => n.client_id === client.id)
            .map((n) => (
              <div className="coach-note" key={n.id}>
                <p>{text(n.body)}</p>
                <small>{formatDate(text(n.created_at))}</small>
                <ButtonAction
                  action={() => removeRecord("coach_notes", n.id)}
                  danger
                >
                  Eliminar
                </ButtonAction>
              </div>
            ))}
        </section>
      </div>
      <section className="card">
        <CardTitle title="Perfil y objetivos" />
        <ClientDetailsForm client={client} />
      </section>
      <ClientControls client={client} />
    </>
  );
}
export function Progress({
  data,
  client,
}: {
  data: Workspace;
  client?: Client;
}) {
  const [tab, setTab] = useState("weight");
  if (!client) return <SelectClient data={data} section="progreso" />;
  const rows = data.measurements.filter((r) => r.client_id === client.id);
  return (
    <>
      <SectionHeading
        eyebrow={client.full_name}
        title="Tu evolución cuenta"
        description="Mide tu progreso a lo largo del tiempo. Cada registro es un paso más."
      />
      <MonthlyProgress clientId={client.id} month={dayInZone(COACH_TIMEZONE).slice(0, 7)}
        entries={data.monthlyProgress || []} photos={data.files.filter((row) => row.kind === "photo" && row.client_id === client.id)} />
      <section className="card">
        <div className="tabs">
          {[
            ["weight", "Peso"],
            ["body_fat", "Grasa corporal"],
            ["muscle", "Masa muscular"],
            ["waist", "Cintura"],
            ["chest", "Pecho"],
            ["hip", "Cadera"],
            ["arm", "Brazo"],
            ["leg", "Pierna"],
          ].map(([key, label]) => (
            <button
              key={key}
              className={tab === key ? "active" : ""}
              onClick={() => setTab(key)}
            >
              {label}
            </button>
          ))}
        </div>
        <ProgressChart records={[...rows, ...(data.monthlyProgress || []).map((entry) => ({ ...entry, id: entry.month }))]} field={tab} />
      </section>
      <section className="card table-card">
        <CardTitle title="Historial de medidas" />
        {rows.length ? (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  {[
                    "Fecha",
                    "Peso",
                    "Grasa",
                    "Músculo",
                    "Pecho",
                    "Cintura",
                    "Cadera",
                    "Brazo",
                    "Pierna",
                    "",
                  ].map((h, i) => (
                    <th key={i}>
                      {h || <span className="sr-only">Acciones</span>}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td>{formatDate(text(r.day))}</td>
                    {[
                      "weight",
                      "body_fat",
                      "muscle",
                      "chest",
                      "waist",
                      "hip",
                      "arm",
                      "leg",
                    ].map((k) => (
                      <td key={k}>{text(r[k]) || "—"}</td>
                    ))}
                    <td>
                      <ButtonAction
                        danger
                        action={() => removeRecord("measurements", r.id)}
                      >
                        Eliminar
                      </ButtonAction>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty
            title="Empieza por tu primer registro"
            description="No necesitas todas las medidas. Elige las que quieras seguir y completa el resto más adelante."
          />
        )}
      </section>
      <StrengthProgress data={data} client={client} />
      <section className="card">
        <CardTitle title="Historial de entrenamientos" />
        {data.logs.filter(
          (l) => l.client_id === client.id && l.kind === "workout",
        ).length ? (
          data.logs
            .filter((l) => l.client_id === client.id && l.kind === "workout")
            .sort((a, b) => text(b.day).localeCompare(text(a.day)))
            .map((l) => (
              <details className="history-row" key={l.id}>
                <summary>
                  {formatDate(text(l.day))} ·{" "}
                  {l.completed ? "Completado" : "En progreso"} ·{" "}
                  {data.plans.find((p) => p.id === l.plan_id)?.title}
                </summary>
                <p>
                  {text((l.data as Record<string, unknown>)?.notes) ||
                    "Sin observaciones."}
                </p>
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Ejercicio</th>
                        <th>Serie</th>
                        <th>Peso (kg)</th>
                        <th>Reps</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(
                        (
                          l.data as {
                            sets?: {
                              item_id: string;
                              set: number;
                              weight: number;
                              reps: number;
                            }[];
                          }
                        )?.sets || []
                      ).map((set, i) => (
                        <tr key={i}>
                          <td>
                            {data.plans
                              .find((p) => p.id === l.plan_id)
                              ?.data.days.flatMap((d) => d.items)
                              .find((item) => item.id === set.item_id)?.title ||
                              "Ejercicio"}
                          </td>
                          <td>{set.set}</td>
                          <td>{set.weight}</td>
                          <td>{set.reps}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            ))
        ) : (
          <p className="muted">Tus sesiones guardadas aparecerán aquí.</p>
        )}
      </section>
    </>
  );
}
function StrengthProgress({
  data,
  client,
}: {
  data: Workspace;
  client: Client;
}) {
  const [selected, setSelected] = useState(""),
    [field, setField] = useState("weight");
  const history = strengthHistory(data.plans, data.logs, client.id),
    options = [
      ...new Map(history.map((r) => [r.exercise_key, r.exercise])).entries(),
    ],
    key = selected || options[0]?.[0],
    rows = history.filter((r) => r.exercise_key === key);
  return (
    <section className="card">
      <CardTitle title="Rendimiento en tus ejercicios" />
      {options.length ? (
        <>
          <div className="form-grid">
            <label className="field">
              <span>Ejercicio</span>
              <select value={key} onChange={(e) => setSelected(e.target.value)}>
                {options.map(([id, title]) => (
                  <option key={id} value={id}>
                    {title}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Indicador</span>
              <select value={field} onChange={(e) => setField(e.target.value)}>
                <option value="weight">Mayor carga registrada (kg)</option>
                <option value="reps">Más repeticiones por serie</option>
              </select>
            </label>
          </div>
          {rows.some((r) => Number(r[field as "weight" | "reps"]) > 0) ? (
            <ProgressChart
              records={rows}
              field={field}
              unit={field === "reps" ? "reps" : "kg"}
            />
          ) : (
            <p className="muted">
              Todavía no hay valores registrados para este indicador.
            </p>
          )}
          <p className="help">
            Cada punto muestra el máximo registrado ese día. Compara ejercicios
            y técnica equivalentes.
          </p>
        </>
      ) : (
        <Empty
          title="Cada repetición construye progreso"
          description="Guarda las cargas y repeticiones de tus sesiones para ver tu evolución por ejercicio."
        />
      )}
    </section>
  );
}
const monthFormat = new Intl.DateTimeFormat("es-CO", { month: "long", year: "numeric", timeZone: "UTC" });
const formatPhotoPeriod = (date: string) => date.length === 7 ? monthFormat.format(new Date(`${date}-01T12:00:00Z`)) : formatDate(date);
export function Photos({ data, client }: { data: Workspace; client?: Client }) {
  const photos = data.files.filter(
      (f) => f.kind === "photo" && f.client_id === client?.id,
    ),
    dates = [...new Set(photos.map((f) => text(f.progress_month || f.day)))].sort().reverse();
  const [first, setFirst] = useState(dates[1] || dates[0] || ""),
    [second, setSecond] = useState(dates[0] || ""),
    [pose, setPose] = useState("front");
  if (!client) return <SelectClient data={data} section="fotos" />;
  return (
    <>
      <SectionHeading
        eyebrow={client.full_name}
        title="Tu progreso en imágenes"
        description="Compara contigo mismo. Reconoce todo lo que has avanzado."
        action={
          <Modal
            title="Subir foto de progreso"
            trigger={<AddLabel>Subir foto</AddLabel>}
          >
            <Upload kind="photo" clientId={client.id} />
          </Modal>
        }
      />
      <section className="card">
        <CardTitle title="Comparar progreso" />
        {dates.length ? (
          <>
            <div className="form-grid three">
              <label className="field">
                <span>Primera fecha</span>
                <select
                  value={first || dates.at(-1)}
                  onChange={(e) => setFirst(e.target.value)}
                >
                  {dates.map((d) => (
                    <option key={d} value={d}>
                      {formatPhotoPeriod(d)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Segunda fecha</span>
                <select
                  value={second || dates[0]}
                  onChange={(e) => setSecond(e.target.value)}
                >
                  {dates.map((d) => (
                    <option key={d} value={d}>
                      {formatPhotoPeriod(d)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Vista</span>
                <select value={pose} onChange={(e) => setPose(e.target.value)}>
                  <option value="front">Frente</option>
                  <option value="side">Perfil</option>
                  <option value="back">Espalda</option>
                </select>
              </label>
            </div>
            <div className="photo-comparison">
              {[first || dates.at(-1), second || dates[0]].map((d, i) => {
                const image = photos.find(
                  (f) => (f.progress_month || f.day) === d && f.pose === pose,
                );
                return (
                  <div key={i}>
                    {image ? (
                      <Image
                        src={`/api/files/${image.id}`}
                        alt={`Foto de ${pose === "front" ? "frente" : pose === "side" ? "perfil" : "espalda"} del ${d}`}
                        width={600}
                        height={800}
                        unoptimized
                      />
                    ) : (
                      <div className="photo-placeholder">
                        <Camera />
                        <p>Sin foto para esta vista y fecha</p>
                      </div>
                    )}
                    <span>{d && formatPhotoPeriod(d)}</span>
                  </div>
                );
              })}
            </div>
          </>
        ) : (
          <Empty
            title="Tu historia empieza con una foto"
            description="Sube fotos de frente, perfil y espalda. Solo tú, Jhon y los administradores autorizados podrán verlas."
          />
        )}
      </section>
      {photos.length > 0 && (
        <section className="card">
          <CardTitle title="Galería privada" />
          <div className="photo-gallery">
            {photos.map((f) => (
              <article key={f.id}>
                <Image
                  src={`/api/files/${f.id}`}
                  width={300}
                  height={400}
                  alt={`Progreso ${text(f.pose)}, ${text(f.day)}`}
                  unoptimized
                />
                <strong>{formatDate(text(f.day))}</strong>
                <small>
                  {
                    (
                      {
                        front: "Frente",
                        side: "Perfil",
                        back: "Espalda",
                      } as Record<string, string>
                    )[text(f.pose)]
                  }
                </small>
                <ButtonAction action={() => removeRecord("files", f.id)} danger>
                  Eliminar
                </ButtonAction>
              </article>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
export function SelectClient({
  data,
  section,
}: {
  data: Workspace;
  section: string;
}) {
  const base = data.profile.role === "superadmin" ? "/superadmin" : "/admin";
  return (
    <>
      <SectionHeading
        title="Selecciona un asesorado"
        description="Abre su información para continuar con el acompañamiento."
      />
      <div className="client-selection">
        {data.clients.map((c) => (
          <Link
            className="card"
            key={c.id}
            href={`${base}/${section}?cliente=${c.id}`}
          >
            <span className="avatar">
              {c.full_name.slice(0, 2).toUpperCase()}
            </span>
            <strong>{c.full_name}</strong>
            <ArrowRight size={18} />
          </Link>
        ))}
      </div>
      {!data.clients.length && (
        <Empty
          title="Tu equipo está por comenzar"
          description="Invita a tu primer asesorado desde la sección Asesorados."
        />
      )}
    </>
  );
}
export function FollowUp({
  data,
  client,
}: {
  data: Workspace;
  client?: Client;
}) {
  const staff = data.profile.role !== "client",
    rows = data.checkIns.filter((r) => !client || r.client_id === client.id);
  return (
    <>
      <SectionHeading
        eyebrow="ACOMPAÑAMIENTO REAL"
        title="Seguimiento semanal"
        description="Revisa lo que funciona, comparte tus sensaciones y prepara el siguiente paso."
        action={
          !staff &&
          client && (
            <Modal
              title="Mi revisión semanal"
              trigger={<AddLabel>Completar revisión</AddLabel>}
            >
              <ActionForm
                action={(f) =>
                  saveRecord("checkin", {
                    client_id: client.id,
                    day: f.get("day"),
                    energy: Number(f.get("energy")),
                    sleep: Number(f.get("sleep")),
                    comments: f.get("comments"),
                  })
                }
              >
                <Field
                  label="Fecha de revisión"
                  name="day"
                  type="date"
                  value={dayInZone(data.profile.timezone)}
                  required
                />
                <div className="form-grid">
                  <Field
                    label="Energía (1 a 5)"
                    name="energy"
                    type="select"
                    value={3}
                  >
                    {[1, 2, 3, 4, 5].map((n) => (
                      <option key={n} value={n}>
                        {n} ·{" "}
                        {
                          ["Muy baja", "Baja", "Normal", "Buena", "Muy buena"][
                            n - 1
                          ]
                        }
                      </option>
                    ))}
                  </Field>
                  <Field
                    label="Horas de sueño promedio"
                    name="sleep"
                    type="number"
                    min={0}
                    max={24}
                    step="0.5"
                    value={7}
                    required
                  />
                </div>
                <Field
                  label="Cumplimiento, dificultades, molestias y dudas para Jhon"
                  name="comments"
                  type="textarea"
                  required
                />
                <p className="help">
                  Una revisión respondida por Jhon se conserva como historial.
                  Puedes enviar una nueva revisión en otra fecha.
                </p>
              </ActionForm>
            </Modal>
          )
        }
      />
      {rows.length ? (
        <div className="review-grid">
          {rows
            .sort((a, b) => text(b.day).localeCompare(text(a.day)))
            .map((r) => (
              <article className="card review-card" key={r.id}>
                <div className="card-title">
                  <div>
                    <p className="eyebrow">
                      {
                        data.clients.find((c) => c.id === r.client_id)
                          ?.full_name
                      }
                    </p>
                    <h2>{formatDate(text(r.day))}</h2>
                  </div>
                  <span
                    className={`badge ${r.reviewed_at ? "badge-green" : "badge-yellow"}`}
                  >
                    {r.reviewed_at ? "Revisado" : "Por revisar"}
                  </span>
                </div>
                <div className="review-stats">
                  <span>
                    Energía <strong>{text(r.energy)}/5</strong>
                  </span>
                  <span>
                    Descanso <strong>{text(r.sleep)} h</strong>
                  </span>
                </div>
                <p className="body-copy">{text(r.comments)}</p>
                {Boolean(r.response) && (
                  <div className="coach-response">
                    <strong>Jhon Mejía · Tu siguiente paso</strong>
                    <p>{text(r.response)}</p>
                  </div>
                )}
                {staff && (
                  <Modal
                    title="Responder revisión"
                    trigger={
                      <span className="btn btn-primary">
                        <MessageSquare size={16} />
                        {r.reviewed_at
                          ? "Editar respuesta"
                          : "Revisar y responder"}
                      </span>
                    }
                  >
                    <p className="body-copy">{text(r.comments)}</p>
                    <ActionForm
                      label="Guardar revisión"
                      action={(f) =>
                        reviewRecord("checkin", r.id, {
                          response: f.get("response"),
                        })
                      }
                    >
                      <Field
                        label="Respuesta de Jhon"
                        name="response"
                        type="textarea"
                        required
                        value={text(r.response)}
                      />
                    </ActionForm>
                  </Modal>
                )}
              </article>
            ))}
        </div>
      ) : (
        <div className="card">
          <Empty
            title="El progreso también se conversa"
            description={
              staff
                ? "Las revisiones semanales de tus asesorados aparecerán aquí."
                : "Completa tu revisión semanal para que Jhon pueda ajustar tu acompañamiento."
            }
          />
        </div>
      )}
    </>
  );
}
export function Library({
  data,
  kind,
}: {
  data: Workspace;
  kind: "exercise" | "academy";
}) {
  const staff = data.profile.role !== "client",
    [category, setCategory] = useState("all"),
    [q, setQ] = useState("");
  const all = data.library.filter((l) => l.kind === kind),
    rows = all.filter(
      (l) =>
        (category === "all" || l.category === category) &&
        `${l.title} ${l.description}`.toLowerCase().includes(q.toLowerCase()),
    ),
    client = data.clients[0];
  return (
    <>
      <SectionHeading
        eyebrow={
          kind === "exercise"
            ? "MOVIMIENTO CON PROPÓSITO"
            : "APRENDE. APLICA. EVOLUCIONA."
        }
        title={
          kind === "exercise"
            ? "Biblioteca de ejercicios"
            : "Charlas y academia"
        }
        description={
          kind === "exercise"
            ? "Técnica y explicaciones aprobadas para construir mejores entrenamientos."
            : "Conocimiento que acompaña tu transformación."
        }
        action={
          staff && (
            <Modal
              title={
                kind === "exercise" ? "Crear ejercicio" : "Publicar contenido"
              }
              trigger={
                <AddLabel>
                  {kind === "exercise"
                    ? "Añadir ejercicio"
                    : "Añadir contenido"}
                </AddLabel>
              }
              wide
            >
              <LibraryForm
                kind={kind}
                profiles={data.profiles}
                clients={data.clients}
              />
            </Modal>
          )
        }
      />
      <div className="list-toolbar">
        <label className="search-field">
          <Search size={18} />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar contenido…"
            aria-label="Buscar contenido"
          />
        </label>
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          aria-label="Filtrar categoría"
        >
          <option value="all">Todas las categorías</option>
          {[...new Set(all.map((l) => l.category).filter(Boolean))].map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </div>
      {rows.length ? (
        <div className="academy-grid">
          {rows.map((item, i) => {
            const progress = data.progress.find(
              (p) => p.item_id === item.id && p.client_id === client?.id,
            );
            return (
              <article className="card academy-card" key={item.id}>
                <div className={`academy-cover cover-${i % 3}`}>
                  <span>
                    {kind === "exercise" ? (
                      <Dumbbell size={52} />
                    ) : (
                      <Play size={45} />
                    )}
                  </span>
                  <small>{item.category || "TEAM JHON MEJÍA"}</small>
                  {staff && (
                    <span className="badge">
                      {item.published ? "Publicado" : "Borrador"}
                    </span>
                  )}
                </div>
                <div className="academy-body">
                  <h2>{item.title}</h2>
                  <p className="muted clamp-3">
                    {item.description ||
                      "Un recurso para seguir construyendo tu mejor versión."}
                  </p>
                  <Modal
                    title={item.title}
                    trigger={
                      <span className="btn btn-primary">
                        <Play size={16} />
                        {item.video_url ? "Ver contenido" : "Leer contenido"}
                      </span>
                    }
                    wide
                  >
                    {item.video_url && (
                      <Video url={item.video_url} title={item.title} />
                    )}
                    <p className="body-copy">{item.description}</p>
                    <FileList
                      viewer={data.profile}
                      files={data.files.filter((f) => f.library_id === item.id)}
                    />
                    {!staff && client && kind === "academy" && (
                      <div className="form-actions">
                        <ButtonAction
                          action={() =>
                            saveRecord("academy_progress", {
                              client_id: client.id,
                              item_id: item.id,
                              favorite: !progress?.favorite,
                            })
                          }
                        >
                          <Heart size={16} />
                          {progress?.favorite
                            ? "Quitar favorito"
                            : "Guardar favorito"}
                        </ButtonAction>
                        <ButtonAction
                          action={() =>
                            saveRecord("academy_progress", {
                              client_id: client.id,
                              item_id: item.id,
                              watched: !progress?.watched,
                            })
                          }
                        >
                          <CheckCircle2 size={16} />
                          {progress?.watched
                            ? "Visto · desmarcar"
                            : "Marcar como visto"}
                        </ButtonAction>
                      </div>
                    )}
                  </Modal>
                  {staff && (
                    <>
                      <Modal
                        title="Editar contenido"
                        trigger={
                          <span className="btn btn-outline">Editar</span>
                        }
                        wide
                      >
                        <LibraryForm
                          kind={kind}
                          item={item}
                          profiles={data.profiles}
                          clients={data.clients}
                          assigned={data.assignments
                            .filter((a) => a.item_id === item.id)
                            .map((a) => text(a.client_id))}
                        />
                      </Modal>
                      <Modal
                        title="Documentos del contenido"
                        trigger={
                          <span className="btn btn-quiet">
                            <Paperclip size={16} />
                            PDF
                          </span>
                        }
                      >
                        <Upload libraryId={item.id} />
                        <FileList
                          viewer={data.profile}
                          files={data.files.filter(
                            (f) => f.library_id === item.id,
                          )}
                        />
                      </Modal>
                    </>
                  )}
                  {Boolean(progress?.favorite) && (
                    <span className="badge">
                      <Heart size={13} />
                      Favorito
                    </span>
                  )}
                  {Boolean(progress?.watched) && (
                    <span className="badge badge-green">Visto</span>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="card">
          <Empty
            title={
              kind === "exercise"
                ? "Cada movimiento empieza con una buena técnica"
                : "Aquí comienza tu próximo aprendizaje"
            }
            description={
              staff
                ? "Añade tu primer contenido para compartirlo con el equipo."
                : "Jhon publicará vídeos y documentos para acompañar tu proceso."
            }
          />
        </div>
      )}
    </>
  );
}
export function Payments({
  data,
  client,
}: {
  data: Workspace;
  client?: Client;
}) {
  const staff = data.profile.role !== "client",
    rows = data.payments.filter((p) => !client || p.client_id === client.id),
    today = dayInZone(data.profile.timezone);
  const approvedReceipts = new Set(data.paymentHistory?.approvedReceiptIds);
  return (
    <>
      <SectionHeading
        eyebrow="TU ASESORÍA, AL DÍA"
        title={staff ? "Gestión de pagos" : "Mis pagos"}
        description="Historial, vencimientos y comprobantes en un solo lugar."
        action={
          staff && (
            <Modal
              title="Registrar cobro"
              trigger={<AddLabel>Nuevo cobro</AddLabel>}
            >
              <ActionForm
                action={(f) =>
                  saveRecord("payment", {
                    client_id: f.get("client_id"),
                    title: f.get("title"),
                    amount: Number(f.get("amount")),
                    due_on: f.get("due_on"),
                  })
                }
              >
                <ClientPicker clients={data.clients} value={client?.id} />
                <Field
                  label="Concepto"
                  name="title"
                  required
                  placeholder="Asesoría integral · octubre"
                />
                <div className="form-grid">
                  <Field
                    label="Importe (COP)"
                    name="amount"
                    type="number"
                    min={1}
                    step="1"
                    required
                  />
                  <Field
                    label="Vencimiento"
                    name="due_on"
                    type="date"
                    value={today}
                    required
                  />
                </div>
              </ActionForm>
            </Modal>
          )
        }
      />
      <div className="metrics-grid three">
        <Metric
          icon={Wallet}
          label="Pendiente de pago"
          value={money(
            rows
              .filter((r) => r.status !== "paid")
              .reduce((s, r) => s + Number(r.amount), 0),
          )}
          detail={`${rows.filter((r) => r.status !== "paid").length} cobros`}
        />
        <Metric
          icon={Calendar}
          label="Por revisar"
          value={rows.filter((r) => r.status === "review").length}
          detail="Comprobantes recibidos"
        />
        <Metric
          icon={CheckCircle2}
          label="Pagos confirmados"
          value={money(
            rows
              .filter((r) => r.status === "paid")
              .reduce((s, r) => s + Number(r.amount), 0),
          )}
          detail="Confirmados manualmente por Jhon"
        />
      </div>
      {rows.length ? (
        <div className="review-grid">
          {rows.map((r) => {
            const corrections = data.paymentHistory?.corrections.filter((item) => item.payment_id === r.id) ?? [];
            const rectifying = r.status === "paid" || corrections.length > 0;
            const attachments = data.files.filter((file) => file.payment_id === r.id);
            return (
              <article className="card payment-card" key={r.id}>
                <div className="card-title">
                  <h2>{text(r.title)}</h2>
                  <div className="payment-status">
                    <span
                      className={`badge ${r.status === "paid" ? "badge-green" : r.status === "review" ? "badge-yellow" : r.status === "rejected" ? "badge-red" : ""}`}
                    >
                      {r.status === "rejected" ? "Comprobante rechazado" : labelStatus(text(r.status))}
                    </span>
                    {r.status !== "paid" && r.status !== "review" && text(r.due_on) < today && (
                      <span className="badge badge-red">Vencido</span>
                    )}
                  </div>
                </div>
                <p className="muted">
                  {data.clients.find((c) => c.id === r.client_id)?.full_name}
                </p>
                <strong className="payment-amount">
                  {money(Number(r.amount))}
                </strong>
                <p className="muted">Vence el {formatDate(text(r.due_on))}</p>
                {Boolean(r.response) && (
                  <p className="coach-response">{text(r.response)}</p>
                )}
                <FileList
                  viewer={r.status === "paid" ? undefined : data.profile}
                  files={attachments}
                  retainedFileIds={approvedReceipts}
                />
                {corrections.length > 0 && (
                  <details className="payment-history">
                    <summary>Historial de rectificaciones</summary>
                    <ul>
                      {corrections.map((entry) => (
                        <li key={entry.id}>
                          <strong>{labelStatus(entry.previous_status)} → {labelStatus(entry.status)}</strong>
                          <span className="muted"> · {formatDate(entry.created_at)}</span>
                          <p>{entry.reason}</p>
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
                {staff ? (
                  <Modal
                    title="Revisar pago"
                    trigger={
                      <span className="btn btn-primary">
                        Confirmar / revisar
                        <ArrowRight size={16} />
                      </span>
                    }
                  >
                    <ActionForm
                      action={(f) =>
                        reviewRecord("payment", r.id, {
                          status: f.get("status"),
                          response: f.get("response"),
                          receiptIds: attachments.filter((file) => file.kind === "receipt").map((file) => file.id),
                        })
                      }
                    >
                      <Field
                        label="Estado"
                        name="status"
                        type="select"
                        value={text(r.status)}
                      >
                        {["pending", "review", "paid", "rejected"].map((s) => (
                          <option key={s} value={s}>
                            {labelStatus(s)}
                          </option>
                        ))}
                      </Field>
                      <Field
                        key={rectifying ? "correction" : "response"}
                        label={rectifying ? "Motivo de la rectificación" : "Respuesta o instrucciones"}
                        name="response"
                        type="textarea"
                        value={rectifying ? "" : text(r.response)}
                        required={rectifying}
                      />
                    </ActionForm>
                  </Modal>
                ) : (
                  r.status !== "paid" && (
                    <Modal
                      title="Adjuntar comprobante"
                      trigger={
                        <span className="btn btn-primary">
                          <Paperclip size={16} />
                          Adjuntar comprobante
                        </span>
                      }
                    >
                      <Upload
                        clientId={r.client_id}
                        paymentId={r.id}
                        kind="receipt"
                      />
                    </Modal>
                  )
                )}
              </article>
            );
          })}
        </div>
      ) : (
        <div className="card">
          <Empty
            title="Sin cobros registrados"
            description="Los cobros, fechas de vencimiento y confirmaciones aparecerán aquí."
          />
        </div>
      )}
    </>
  );
}
export function Referrals({
  data,
  client,
}: {
  data: Workspace;
  client?: Client;
}) {
  const staff = data.profile.role !== "client",
    rows = data.referrals.filter((r) => !client || r.client_id === client.id),
    [copied, setCopied] = useState(false);
  return (
    <>
      <SectionHeading
        eyebrow="ENTRENA. COMPARTE. GANA."
        title="Programa de referidos"
        description="Invita a alguien a construir su mejor versión junto al team."
        action={
          staff && (
            <Modal
              title="Registrar referido"
              trigger={<AddLabel>Nuevo referido</AddLabel>}
            >
              <ActionForm
                action={(f) =>
                  saveRecord("referral", {
                    client_id: f.get("client_id"),
                    name: f.get("name"),
                    status: "invited",
                    reward: "",
                  })
                }
              >
                <ClientPicker clients={data.clients} value={client?.id} />
                <Field
                  label="Nombre de la persona referida"
                  name="name"
                  required
                />
              </ActionForm>
            </Modal>
          )
        }
      />
      {!staff && client && (
        <section className="referral-hero">
          <span>
            <Gift size={48} />
          </span>
          <div>
            <p className="eyebrow">TU CÓDIGO PERSONAL</p>
            <h2>{client.referral_code}</h2>
            <p>
              Compártelo. Jhon lo registrará cuando invite a la nueva persona.
            </p>
            {text(data.settings.referral_reward) && (
              <p>
                <strong>Beneficio vigente:</strong>{" "}
                {text(data.settings.referral_reward)}
              </p>
            )}
          </div>
          <button
            className="btn btn-dark"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(client.referral_code);
                setCopied(true);
              } catch {
                setCopied(false);
              }
            }}
          >
            <Copy size={17} />
            {copied ? "Copiado" : "Copiar código"}
          </button>
        </section>
      )}
      <div className="metrics-grid three">
        <Metric
          icon={UsersRound}
          label="Personas invitadas"
          value={rows.length}
          detail="Comparte tu compromiso"
        />
        <Metric
          icon={CheckCircle2}
          label="Registros convertidos"
          value={
            rows.filter((r) =>
              ["converted", "rewarded"].includes(text(r.status)),
            ).length
          }
          detail="Nuevas personas en el team"
        />
        <Metric
          icon={Gift}
          label="Recompensas aprobadas"
          value={rows.filter((r) => r.status === "rewarded").length}
          detail="Confirmadas manualmente por Jhon"
        />
      </div>
      <section className="card">
        <CardTitle title="Historial de referidos" />
        {rows.length ? (
          rows.map((r) => (
            <div className="history-row" key={r.id}>
              <span>
                <strong>{text(r.name)}</strong>
                <small>
                  {text(r.reward) || "Beneficio pendiente de aprobación"}
                </small>
              </span>
              <span className="badge">{labelStatus(text(r.status))}</span>
              {staff && (
                <Modal
                  title="Actualizar referido"
                  trigger={<span className="btn btn-outline">Gestionar</span>}
                >
                  <ActionForm
                    action={(f) =>
                      reviewRecord("referral", r.id, {
                        status: f.get("status"),
                        reward: f.get("reward"),
                      })
                    }
                  >
                    <Field
                      label="Estado"
                      name="status"
                      type="select"
                      value={text(r.status)}
                    >
                      {["invited", "converted", "rewarded"].map((s) => (
                        <option key={s} value={s}>
                          {labelStatus(s)}
                        </option>
                      ))}
                    </Field>
                    <Field
                      label="Recompensa aprobada"
                      name="reward"
                      value={text(r.reward)}
                    />
                  </ActionForm>
                </Modal>
              )}
            </div>
          ))
        ) : (
          <Empty
            title="El siguiente compañero de equipo puede venir de ti"
            description="Tus referidos aparecerán cuando Jhon registre sus invitaciones."
          />
        )}
      </section>
    </>
  );
}
export function Support({
  data,
  client,
}: {
  data: Workspace;
  client?: Client;
}) {
  const staff = data.profile.role !== "client",
    rows = data.tickets.filter((r) => !client || r.client_id === client.id);
  return (
    <>
      <SectionHeading
        eyebrow="ESTAMOS CONTIGO"
        title="Soporte"
        description="Resuelve cualquier duda sobre el acceso o el funcionamiento de tu plataforma."
        action={
          !staff &&
          client && (
            <Modal
              title="Crear solicitud"
              trigger={<AddLabel>Nueva solicitud</AddLabel>}
            >
              <ActionForm
                action={(f) =>
                  saveRecord("ticket", {
                    client_id: client.id,
                    title: f.get("title"),
                    body: f.get("body"),
                  })
                }
              >
                <Field label="Asunto" name="title" required />
                <Field
                  label="¿Cómo podemos ayudarte?"
                  name="body"
                  type="textarea"
                  required
                />
              </ActionForm>
            </Modal>
          )
        }
      />
      <div className="review-grid">
        {rows.map((r) => (
          <article className="card" key={r.id}>
            <div className="card-title">
              <h2>{text(r.title)}</h2>
              <span
                className={`badge ${r.status === "closed" ? "badge-green" : "badge-yellow"}`}
              >
                {labelStatus(text(r.status))}
              </span>
            </div>
            <small className="muted">
              {data.clients.find((c) => c.id === r.client_id)?.full_name} ·{" "}
              {formatDate(text(r.created_at))}
            </small>
            <p className="body-copy">{text(r.body)}</p>
            {Boolean(r.response) && (
              <p className="coach-response">{text(r.response)}</p>
            )}
            {staff && (
              <ActionForm
                label="Responder solicitud"
                action={(f) =>
                  reviewRecord("ticket", r.id, {
                    response: f.get("response"),
                    status: f.get("status"),
                  })
                }
              >
                <Field
                  label="Respuesta"
                  name="response"
                  type="textarea"
                  value={text(r.response)}
                />
                <Field
                  label="Estado"
                  name="status"
                  type="select"
                  value={text(r.status)}
                >
                  <option value="open">Abierto</option>
                  <option value="closed">Resuelto</option>
                </Field>
              </ActionForm>
            )}
          </article>
        ))}
      </div>
      {!rows.length && (
        <div className="card">
          <Empty
            title="Todo listo para continuar"
            description="Las solicitudes de ayuda aparecerán aquí. Para dudas sobre tus ejercicios utiliza el chat con Jhon o su asistente IA."
          />
        </div>
      )}
    </>
  );
}
export function ProfilePage({ data }: { data: Workspace }) {
  const p = data.profile,
    client = data.clients.find((c) => c.user_id === p.id);
  return (
    <>
      <SectionHeading
        eyebrow="UN PLAN QUE EMPIEZA CONTIGO"
        title="Mi perfil"
        description="Mantén tus datos y preferencias actualizados."
      />
      <div className="dashboard-grid">
        <section className="card">
          <CardTitle title="Datos de tu cuenta" />
          <ActionForm
            action={(f) =>
              saveProfile({
                full_name: f.get("full_name"),
                phone: f.get("phone"),
                timezone: f.get("timezone"),
              })
            }
          >
            <Field
              label="Nombre completo"
              name="full_name"
              required
              value={p.full_name}
            />
            <Field label="Teléfono" name="phone" value={p.phone} />
            <Field
              label="Zona horaria"
              name="timezone"
              value={p.timezone}
              required
              placeholder="Europe/Madrid o America/Bogota"
            />
            <p className="help">
              Tus planes diarios se muestran según esta zona horaria.
            </p>
            <p className="muted">Correo de acceso: {p.email}</p>
          </ActionForm>
        </section>
        <section className="card">
          <CardTitle title="Acceso y privacidad" />
          <p className="body-copy">
            Tu información y archivos son privados. Jhon y los administradores
            autorizados pueden consultar tu progreso y tus conversaciones con la
            IA para acompañar tu asesoría.
          </p>
          <Link className="btn btn-outline" href="/recuperar">
            Cambiar mi contraseña
            <ArrowRight size={17} />
          </Link>
          <p className="help">
            Recibirás un enlace en tu correo. También puedes pedir a Jhon que
            renueve tu enlace de acceso.
          </p>
        </section>
      </div>
      {client && (
        <section className="card">
          <CardTitle title="Mis objetivos y preferencias" />
          <ClientDetailsForm client={client} self />
        </section>
      )}
    </>
  );
}
export function SettingsPage({ data }: { data: Workspace }) {
  const settings = data.settings,
    superadmin = data.profile.role === "superadmin";
  return (
    <>
      <SectionHeading
        eyebrow="TU MÉTODO. TU EQUIPO."
        title="Configuración"
        description="Personaliza la experiencia y las reglas de acompañamiento."
      />
      <section className="card">
        <ActionForm
          action={(f) =>
            saveSettings({
              brand_name: f.get("brand_name"),
              tagline: f.get("tagline"),
              ai_instructions: f.get("ai_instructions"),
              referral_reward: f.get("referral_reward"),
              support_email: f.get("support_email"),
              ai_daily_limit: Number(
                f.get("ai_daily_limit") ?? Math.min(Number(settings.ai_daily_limit), 3),
              ),
            })
          }
        >
          <div className="form-grid">
            <Field
              label="Nombre de la marca"
              name="brand_name"
              required
              value={text(settings.brand_name)}
            />
            <Field label="Lema" name="tagline" value={text(settings.tagline)} />
          </div>
          <Field
            label="Tono y metodología del asistente IA"
            name="ai_instructions"
            type="textarea"
            value={text(settings.ai_instructions)}
          />
          <p className="help">
            Estas instrucciones complementan las reglas del asistente: explicar
            el plan, proteger la privacidad y consultar cambios con Jhon.
          </p>
          {superadmin && (
            <Field
              label="Máximo de consultas IA por asesorado y día (UTC)"
              name="ai_daily_limit"
              type="number"
              min={0}
              max={3}
              value={Math.min(Number(settings.ai_daily_limit), 3)}
            />
          )}
          <Field
            label="Descripción del beneficio de referidos"
            name="referral_reward"
            type="textarea"
            value={text(settings.referral_reward)}
            placeholder="Define el beneficio antes de anunciarlo al equipo."
          />
          <Field
            label="Correo de soporte (opcional)"
            name="support_email"
            type="email"
            value={text(settings.support_email)}
          />
        </ActionForm>
      </section>
      {superadmin && (
        <section className="card">
          <CardTitle title="Servicios de la plataforma" />
          <div className="service-list">
            <span>
              <ShieldCheck />
              Autenticación y base de datos
              <strong>Better Auth · Cloudflare D1</strong>
            </span>
            <span>
              <Settings />
              Despliegue<strong>Cloudflare Workers</strong>
            </span>
            <span>
              <Paperclip />
              Almacenamiento de archivos<strong>Cloudflare R2 privado</strong>
            </span>
            <span>
              <MessageSquare />
              Asistente IA<strong>Workers AI</strong>
            </span>
          </div>
          <p className="help">Las credenciales se gestionan en el servidor.</p>
        </section>
      )}
    </>
  );
}
export function Administrators({ data }: { data: Workspace }) {
  return (
    <>
      <SectionHeading
        eyebrow="CONTROL DE LA PLATAFORMA"
        title="Administradores"
        description="Gestiona los accesos de Jhon y otros administradores autorizados."
        action={
          <Modal
            title="Invitar entrenador"
            trigger={<AddLabel>Invitar entrenador</AddLabel>}
          >
            <InviteForm profiles={data.profiles} role="coach" superadmin />
          </Modal>
        }
      />
      <div className="review-grid">
        {data.profiles
          .filter((p) => p.role !== "client")
          .map((p) => (
            <article className="card" key={p.id}>
              <span className="avatar avatar-lg">
                {p.full_name.slice(0, 2).toUpperCase()}
              </span>
              <h2>{p.full_name}</h2>
              <p className="muted">{p.email}</p>
              <span className="badge">
                {p.role === "superadmin" ? "Superadmin" : "Entrenador"}
              </span>
              <span
                className={`badge ${p.status === "active" ? "badge-green" : ""}`}
              >
                {labelStatus(p.status)}
              </span>
              {p.id !== data.profile.id && (
                <ActionForm
                  action={(f) =>
                    manageAdmin(p.id, {
                      role: f.get("role"),
                      status: f.get("status"),
                    })
                  }
                >
                  <Field label="Rol" name="role" type="select" value={p.role}>
                    <option value="coach">Entrenador</option>
                    <option value="superadmin">Superadmin</option>
                  </Field>
                  <Field
                    label="Estado"
                    name="status"
                    type="select"
                    value={p.status}
                  >
                    {["active", "paused", "archived"].map((s) => (
                      <option key={s} value={s}>
                        {labelStatus(s)}
                      </option>
                    ))}
                  </Field>
                </ActionForm>
              )}
            </article>
          ))}
      </div>
      <section className="card">
        <CardTitle title="Invitaciones de entrenadores" />
        {data.invitations
          .filter((i) => i.intended_role === "coach")
          .map((i) => (
            <div className="history-row" key={i.id}>
              <strong>{text(i.email)}</strong>
              <span className="badge">
                {i.status === "accepted"
                  ? "Aceptada"
                  : i.status === "pending"
                    ? "Pendiente"
                    : "Revocada"}
              </span>
              {i.status === "pending" && (
                <ButtonAction action={() => renewStaffInvitation(i.id)}>
                  Renovar invitación
                </ButtonAction>
              )}
            </div>
          ))}
        {!data.invitations.some((i) => i.intended_role === "coach") && (
          <p className="muted">Todavía no hay invitaciones de entrenadores.</p>
        )}
      </section>
    </>
  );
}
