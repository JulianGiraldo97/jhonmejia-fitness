"use client";
import { startTransition, useState, useEffect } from "react";
import {
  Dumbbell,
  Utensils,
  Clock,
  CheckCircle2,
  Play,
  Pause,
  RotateCcw,
  ArrowLeft,
  ArrowRight,
  Paperclip,
  Save,
  Trash2,
} from "lucide-react";
import { Empty, Modal, Notice, SectionHeading, ButtonAction } from "./ui";
import { PlanEditorModal, Upload, FileList } from "./editors";
import { PlanDocumentEditor } from "./plan-document";
import { saveRecord, removeRecord, saveWorkoutProgress } from "@/app/actions";
import {
  activityRegistrationMessage,
  currentPlan,
  dayInZone,
  weekday,
  monday,
  weekdays,
  formatDate,
  videoEmbed,
  type Workspace,
  type Plan,
  type Row,
  type WorkoutChanges,
  type WorkoutData,
  type WorkoutSaveResult,
} from "@/lib/domain";
export function Video({ url, title }: { url: string; title: string }) {
  const embed = videoEmbed(url);
  return embed ? (
    <div className="video-frame">
      <iframe
        src={embed}
        title={title}
        allow="fullscreen; picture-in-picture"
        allowFullScreen
        loading="lazy"
        referrerPolicy="strict-origin-when-cross-origin"
      />
    </div>
  ) : null;
}
function RestTimer() {
  const [seconds, setSeconds] = useState(60),
    [running, setRunning] = useState(false);
  useEffect(() => {
    if (!running) return;
    const id = setInterval(
      () =>
        setSeconds((s) => {
          if (s <= 1) {
            setRunning(false);
            return 0;
          }
          return s - 1;
        }),
      1000,
    );
    return () => clearInterval(id);
  }, [running]);
  return (
    <div className="rest-timer">
      <Clock size={19} />
      <span>Descanso</span>
      <input
        aria-label="Segundos de descanso"
        type="number"
        min={0}
        max={900}
        value={seconds}
        onChange={(e) => setSeconds(Number(e.target.value))}
      />
      <span>seg</span>
      <button
        type="button"
        className="icon-btn"
        aria-label={running ? "Pausar descanso" : "Iniciar descanso"}
        onClick={() => setRunning(!running)}
      >
        {running ? <Pause size={16} /> : <Play size={16} />}
      </button>
      <button
        type="button"
        className="icon-btn"
        aria-label="Reiniciar descanso"
        onClick={() => {
          setRunning(false);
          setSeconds(60);
        }}
      >
        <RotateCcw size={16} />
      </button>
      <span role="status">
        {seconds === 0 ? "¡Vamos por la siguiente serie!" : ""}
      </span>
    </div>
  );
}
type WorkoutDraft = {
  changes: WorkoutChanges;
  pending: boolean;
  result: WorkoutSaveResult | null;
};
const emptyWorkoutDraft: WorkoutDraft = { changes: {}, pending: false, result: null };

function WorkoutSession({
  plan,
  day,
  logs,
  readOnly,
  draft,
  updateDraft,
}: {
  plan: Plan;
  day: string;
  logs: Row[];
  readOnly: boolean;
  draft: WorkoutDraft;
  updateDraft: (update: (draft: WorkoutDraft) => WorkoutDraft) => void;
}) {
  const routine = plan.data.days.find((d) => d.day === weekday(day))!;
  const log = logs.find(
    (l) => l.plan_id === plan.id && l.day === day && l.kind === "workout",
  );
  const saved = log?.data as Partial<WorkoutData> | undefined;
  const savedSets = saved?.sets ?? [];
  const savedNotes = saved?.notes ?? "";
  const { changes, pending, result } = draft;
  const sets = changes.sets?.value ?? savedSets;
  const notes = changes.notes?.value ?? savedNotes;
  const exerciseCount = routine.items.length;
  function value(itemId: string, index: number, key: "weight" | "reps") {
    return (
      sets.find((s) => s.item_id === itemId && s.set === index)?.[key] ?? ""
    );
  }
  function change(
    itemId: string,
    index: number,
    key: "weight" | "reps",
    val: number,
  ) {
    updateDraft((current) => {
      const previous = current.changes.sets?.value ?? savedSets;
      const position = previous.findIndex((s) => s.item_id === itemId && s.set === index);
      const row = previous[position] ?? {
        item_id: itemId,
        set: index,
        weight: 0,
        reps: 0,
      };
      const value = [...previous];
      value[position < 0 ? previous.length : position] = { ...row, [key]: val };
      return {
        ...current,
        changes: {
          ...current.changes,
          sets: {
            before: current.changes.sets?.before ?? savedSets,
            value,
          },
        },
      };
    });
  }
  function save(completed: boolean) {
    updateDraft((current) => ({ ...current, pending: true, result: null }));
    startTransition(async () => {
      let saved: WorkoutSaveResult;
      try {
        saved = await saveWorkoutProgress({
          client_id: plan.client_id,
          plan_id: plan.id,
          day,
          completed,
          changes,
        });
      } catch {
        saved = {
          ok: false,
          message: "Se interrumpió la conexión. Inténtalo de nuevo.",
        };
      }
      updateDraft((current) => ({
        changes: saved.ok ? {} : current.changes,
        pending: false,
        result: saved,
      }));
    });
  }
  return (
    <>
      <div className="plan-day-heading">
        <div>
          <p className="eyebrow">TU SESIÓN · {weekdays[weekday(day) - 1]}</p>
          <h2>{routine.title}</h2>
          <p className="muted">
            {exerciseCount} {exerciseCount === 1 ? "ejercicio" : "ejercicios"} · {plan.title}
          </p>
        </div>
        {Boolean(log?.completed) && (
          <span className="badge badge-green">
            <CheckCircle2 size={15} />
            Completado
          </span>
        )}
      </div>
      {!readOnly && <RestTimer />}
      <div className="exercise-list">
        {routine.items.map((item, i) => (
          <article className="card exercise-card" key={item.id}>
            <div className="exercise-heading">
              <span className="exercise-number">
                {String(i + 1).padStart(2, "0")}
              </span>
              <div>
                <h3>{item.title}</h3>
                <p>
                  {item.sets} series × {item.reps} reps <span>·</span>{" "}
                  {item.rest} s de descanso
                </p>
              </div>
              {item.video_url && (
                <Modal
                  title={`Técnica · ${item.title}`}
                  trigger={
                    <span className="btn btn-outline">
                      <Play size={15} />
                      Ver técnica
                    </span>
                  }
                >
                  <Video url={item.video_url} title={item.title} />
                  <p className="body-copy">{item.notes}</p>
                </Modal>
              )}
            </div>
            {item.notes && <p className="exercise-notes">{item.notes}</p>}
            <div className="sets-table">
              <div className="sets-header">
                <span>Serie</span>
                <span>Peso (kg)</span>
                <span>Repeticiones reales</span>
              </div>
              {Array.from({ length: item.sets }, (_, index) => (
                <div key={index}>
                  <span>{index + 1}</span>
                  <input
                    type="number"
                    min={0}
                    max={1000}
                    step="0.5"
                    aria-label={`${item.title}, serie ${index + 1}, peso en kg`}
                    placeholder="0"
                    value={value(item.id, index + 1, "weight")}
                    readOnly={readOnly}
                    disabled={pending}
                    onChange={(e) =>
                      change(
                        item.id,
                        index + 1,
                        "weight",
                        Number(e.target.value),
                      )
                    }
                  />
                  <input
                    type="number"
                    min={0}
                    max={1000}
                    aria-label={`${item.title}, serie ${index + 1}, repeticiones`}
                    placeholder={item.reps}
                    value={value(item.id, index + 1, "reps")}
                    readOnly={readOnly}
                    disabled={pending}
                    onChange={(e) =>
                      change(item.id, index + 1, "reps", Number(e.target.value))
                    }
                  />
                </div>
              ))}
            </div>
          </article>
        ))}
      </div>
      <div className="card workout-finish">
        <label className="field">
          <span>¿Cómo te fue hoy?</span>
          <textarea
            value={notes}
            readOnly={readOnly}
            disabled={pending}
            onChange={(e) => {
              const value = e.target.value;
              updateDraft((current) => ({
                ...current,
                changes: {
                  ...current.changes,
                  notes: { before: current.changes.notes?.before ?? savedNotes, value },
                },
              }));
            }}
            rows={3}
            maxLength={5000}
            placeholder="Sensaciones, cargas y dudas para Jhon…"
          />
        </label>
        <Notice result={result} />
        {!readOnly && (
          <div className="form-actions">
            {result?.conflict && (
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => updateDraft(() => emptyWorkoutDraft)}
              >
                Descartar borrador y ver el registro guardado
              </button>
            )}
            <button
              disabled={pending}
              type="button"
              className="btn btn-outline"
              onClick={() => save(false)}
            >
              <Save size={17} />
              Guardar avance
            </button>
            <button
              disabled={pending}
              type="button"
              className="btn btn-primary"
              onClick={() => save(true)}
            >
              <CheckCircle2 size={17} />
              {pending ? "Guardando…" : "Finalizar entrenamiento"}
            </button>
          </div>
        )}
      </div>
    </>
  );
}
export function DailyPlan({
  data,
  kind,
  selectedClient,
}: {
  data: Workspace;
  kind: "training" | "nutrition";
  selectedClient?: string;
}) {
  const staff = data.profile.role !== "client",
    client = staff
      ? data.clients.find((c) => c.id === selectedClient)
      : data.clients[0],
    today = dayInZone(data.profile.timezone),
    [day, setDay] = useState(today),
    training = kind === "training";
  const [workoutDrafts, setWorkoutDrafts] = useState<Record<string, WorkoutDraft>>({});
  if (staff && !client) {
    const templates = data.library.filter((l) => l.kind === `${kind}_template`);
    return (
      <>
        <SectionHeading
          eyebrow="PLANIFICA PARA HACER LA DIFERENCIA"
          title={training ? "Entrenamientos" : "Alimentación"}
          description="Diseña plantillas y adáptalas a cada asesorado. Cada asignación es una copia independiente."
          action={
            <PlanEditorModal
              kind={kind}
              library={data.library}
              clients={data.clients}
              profiles={data.profiles}
            />
          }
        />
        {templates.length ? (
          <div className="template-grid">
            {templates.map((t) => (
              <article className="card template-card" key={t.id}>
                <span className="template-icon">
                  {training ? <Dumbbell size={30} /> : <Utensils size={30} />}
                </span>
                <span className="badge">Plantilla reutilizable</span>
                <h2>{t.title}</h2>
                <p className="muted">
                  {
                    (t.data as Plan["data"]).days.filter((d) => d.items.length)
                      .length
                  }{" "}
                  días con {training ? "entrenamiento" : "comidas"}
                </p>
                <PlanEditorModal
                  kind={kind}
                  library={data.library}
                  clients={data.clients}
                  profiles={data.profiles}
                  template={t}
                />
                <Modal
                  title="Adjuntar PDF"
                  trigger={
                    <span className="btn btn-quiet">
                      <Paperclip size={16} />
                      Documento de apoyo
                    </span>
                  }
                >
                  <Upload libraryId={t.id} />
                  <FileList
                    viewer={data.profile}
                    files={data.files.filter((f) => f.library_id === t.id)}
                  />
                </Modal>
                <ButtonAction
                  action={() => removeRecord("library_items", t.id)}
                  danger
                >
                  <Trash2 size={14} />
                  Eliminar plantilla
                </ButtonAction>
              </article>
            ))}
          </div>
        ) : (
          <div className="card">
            <Empty
              title={
                training
                  ? "Tus mejores rutinas, listas para reutilizar"
                  : "Un menú para cada objetivo"
              }
              description="Crea tu primera plantilla por días, añade los detalles y asígnala cuando esté lista."
            />
          </div>
        )}
      </>
    );
  }
  if (!client)
    return (
      <Empty
        title="Tu plan está por comenzar"
        description="Jhon te asignará tu primer plan personalizado."
      />
    );
  const plan = currentPlan(data.plans, client.id, kind, day),
    routine = plan?.data.days.find((d) => d.day === weekday(day));
  const readOnly = day > today;
  const workoutKey = `${plan?.id}:${day}`;
  const week = monday(day);
  const shift = (n: number) => {
    const d = new Date(`${day}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + n);
    setDay(d.toISOString().slice(0, 10));
  };
  const files = data.files.filter(
    (f) => f.kind === "pdf" && f.plan_id === plan?.id,
  );
  const approved = plan && data.planDocuments?.[plan.id];
  const dailySections = approved?.sections.filter((section) => section.weekday === null || section.weekday === weekday(day)) || [];
  return (
    <>
      <SectionHeading
        eyebrow={staff ? client.full_name : "TU PLAN PERSONALIZADO"}
        title={training ? "Mi entrenamiento" : "Mi alimentación"}
        description={
          plan
            ? `${plan.title} · ${formatDate(plan.starts_on)} — ${formatDate(plan.ends_on)}`
            : "Un plan creado para ti y tu objetivo."
        }
        action={
          staff && (
            <PlanEditorModal
              kind={kind}
              library={data.library}
              clients={[client]}
              profiles={data.profiles}
              plan={plan}
              clientId={client.id}
            />
          )
        }
      />
      <Modal
        title="Historial de planes"
        wide
        trigger={
          <span className="btn btn-quiet">Ver versiones anteriores</span>
        }
      >
        <p className="help">
          Cada versión conserva los detalles que recibiste y sus registros. Usa
          el calendario para consultar las fechas anteriores.
        </p>
        {data.plans
          .filter((p) => p.client_id === client.id && p.kind === kind)
          .map((version) => (
            <section className="plan-version" key={version.id}>
              <h3>{version.title}</h3>
              <p className="muted">
                {formatDate(version.starts_on)} — {formatDate(version.ends_on)}{" "}
                {version.superseded_on
                  ? `· Reemplazado el ${formatDate(version.superseded_on)}`
                  : ""}
              </p>
              <span className="badge">
                {
                  data.logs.filter(
                    (log) => log.plan_id === version.id && log.completed,
                  ).length
                }{" "}
                registros completados
              </span>
              {version.data.days
                .filter((d) => d.items.length)
                .map((d) => (
                  <details key={d.day}>
                    <summary>
                      {weekdays[d.day - 1]} · {d.title}
                    </summary>
                    <ul>
                      {d.items.map((item) => (
                        <li key={item.id}>
                          <strong>{item.title}</strong> ·{" "}
                          {training
                            ? `${item.sets} × ${item.reps} · ${item.rest} s de descanso`
                            : `${item.quantity} · ${item.calories} kcal`}
                          <p>{item.notes}</p>
                        </li>
                      ))}
                    </ul>
                  </details>
                ))}
              <FileList
                viewer={data.profile}
                files={data.files.filter((f) => f.plan_id === version.id)}
              />
            </section>
          ))}
      </Modal>
      <div className="week-navigation">
        <button
          className="icon-btn"
          aria-label="Semana anterior"
          onClick={() => shift(-7)}
        >
          <ArrowLeft size={18} />
        </button>
        <div className="week-days" role="group" aria-label="Días de la semana">
          {weekdays.map((name, i) => {
            const date = new Date(`${week}T12:00:00Z`);
            date.setUTCDate(date.getUTCDate() + i);
            const value = date.toISOString().slice(0, 10);
            return (
              <button
                key={name}
                className={`${value === day ? "active" : ""} ${value === today ? "is-today" : ""}`}
                aria-label={`${name}, ${formatDate(value)}`}
                aria-pressed={value === day}
                aria-current={value === today ? "date" : undefined}
                onClick={() => setDay(value)}
              >
                <span>{name.slice(0, 3)}</span>
                <strong>{date.getUTCDate()}</strong>
                <i />
              </button>
            );
          })}
        </div>
        <button
          className="icon-btn"
          aria-label="Semana siguiente"
          onClick={() => shift(7)}
        >
          <ArrowRight size={18} />
        </button>
      </div>
      {plan && readOnly && (
        <p className="card compact muted" role="status">
          Modo consulta. {activityRegistrationMessage(day)}
        </p>
      )}
      {plan && files.length > 0 && (
        <div className="card compact">
          <FileList viewer={data.profile} files={files} />
        </div>
      )}
      {!routine?.items.length && dailySections.length ? (
        <section className="card">
          <h2>{training ? "Entrenamiento asignado" : "Alimentación asignada"}</h2>
          {dailySections.map((part, index) => (
            <div key={index} className="coaching-prose"><p>{part.body}</p><small>Página {part.page} del plan</small></div>
          ))}
        </section>
      ) : !routine?.items.length ? (
        <div className="card">
          <Empty
            title={
              files.length
                ? "Consulta el PDF de tu plan"
                : training && plan
                ? "Hoy toca descansar"
                : plan
                  ? "No hay comidas programadas"
                  : "Sin plan para esta fecha"
            }
            description={
              files.length
                ? "Jhon dejó el detalle en el documento adjunto."
                : training && plan
                ? "Recuperar también es entrenar. Consulta los otros días de tu semana."
                : "Jhon actualizará tu plan cuando corresponda."
            }
          />
        </div>
      ) : training ? (
        <WorkoutSession
          key={workoutKey}
          plan={plan!}
          day={day}
          logs={data.logs}
          readOnly={readOnly}
          draft={workoutDrafts[workoutKey] ?? emptyWorkoutDraft}
          updateDraft={(update) => {
            setWorkoutDrafts((drafts) => ({
              ...drafts,
              [workoutKey]: update(drafts[workoutKey] ?? emptyWorkoutDraft),
            }));
          }}
        />
      ) : (
        <>
          <div className="nutrition-totals">
            <MetricValue
              label="Calorías"
              value={routine.items.reduce((s, i) => s + i.calories, 0)}
              unit="kcal"
            />
            <MetricValue
              label="Proteínas"
              value={routine.items.reduce((s, i) => s + i.protein, 0)}
              unit="g"
            />
            <MetricValue
              label="Carbohidratos"
              value={routine.items.reduce((s, i) => s + i.carbs, 0)}
              unit="g"
            />
            <MetricValue
              label="Grasas"
              value={routine.items.reduce((s, i) => s + i.fat, 0)}
              unit="g"
            />
          </div>
          <div className="meal-grid">
            {routine.items.map((item, i) => {
              const completed = data.logs.some(
                (l) =>
                  l.plan_id === plan!.id &&
                  l.day === day &&
                  l.item_key === item.id &&
                  l.completed,
              );
              return (
                <article
                  className={`card meal-card ${completed ? "meal-completed" : ""}`}
                  key={item.id}
                >
                  <div className="meal-card-top">
                    <span className="meal-number">0{i + 1}</span>
                    <span className="badge">{item.calories} kcal</span>
                  </div>
                  <h2>{item.title}</h2>
                  <p className="meal-quantity">{item.quantity}</p>
                  {item.notes && (
                    <div className="meal-instructions">
                      <strong>Preparación y equivalencias</strong>
                      <p>{item.notes}</p>
                    </div>
                  )}
                  <div className="meal-macros">
                    <span>
                      <b>{item.protein} g</b>Proteína
                    </span>
                    <span>
                      <b>{item.carbs} g</b>Carbohidratos
                    </span>
                    <span>
                      <b>{item.fat} g</b>Grasas
                    </span>
                  </div>
                  {!readOnly && (
                    <ButtonAction
                      action={() =>
                        saveRecord("activity", {
                          client_id: client.id,
                          plan_id: plan!.id,
                          day,
                          kind: "meal",
                          item_key: item.id,
                          completed: !completed,
                          data: { notes: "", sets: [] },
                        })
                      }
                    >
                      <CheckCircle2 size={17} />
                      {completed
                        ? "Comida registrada · desmarcar"
                        : "Marcar como realizada"}
                    </ButtonAction>
                  )}
                </article>
              );
            })}
          </div>
        </>
      )}
      {staff && plan && (
        <div className="card">
          <h2>PDF del asesorado</h2>
          <Upload clientId={client.id} planId={plan.id} />
          <PlanDocumentEditor key={plan.id} planId={plan.id} files={files} published={approved || undefined} />
        </div>
      )}
    </>
  );
}
function MetricValue({
  label,
  value,
  unit,
}: {
  label: string;
  value: number;
  unit: string;
}) {
  return (
    <div>
      <small>{label}</small>
      <strong>
        {Math.round(value)} <span>{unit}</span>
      </strong>
    </div>
  );
}
