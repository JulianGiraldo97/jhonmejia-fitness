"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  changeAppointment,
  findAppointmentSlots,
  saveAgendaHours,
  saveReminderContact,
  startCalendarConnection,
} from "@/app/coaching-actions";
import {
  COACH_TIMEZONE,
  type AgendaData,
  type AppointmentView,
} from "@/lib/coaching";
import { dayInZone, weekdays, type ActionResult } from "@/lib/domain";
import { ActionForm, Empty, Modal, Notice, SectionHeading } from "./ui";

const dateTime = new Intl.DateTimeFormat("es-CO", {
  timeZone: COACH_TIMEZONE,
  dateStyle: "medium",
  timeStyle: "short",
});
const dayLabel = new Intl.DateTimeFormat("es-CO", {
  timeZone: COACH_TIMEZONE,
  weekday: "long",
  day: "numeric",
  month: "long",
});
const timeLabel = new Intl.DateTimeFormat("es-CO", {
  timeZone: COACH_TIMEZONE,
  hour: "numeric",
  minute: "2-digit",
});
const statusLabels = {
  pending: "Pendiente de Google",
  confirmed: "Confirmada",
  moving: "Reprogramación pendiente",
  cancelling: "Cancelación pendiente",
  cancelled: "Cancelada",
  failed: "Turno no disponible",
};
const reminderLabels = {
  pending: "Programado",
  sending: "Procesando aviso",
  queued: "WhatsApp en cola",
  whatsapp: "Enviado por WhatsApp",
  email: "Enviado por correo",
  failed: "Aviso pendiente de atención",
  skipped: "Aviso cancelado",
};

function Availability({ data }: { data: AgendaData }) {
  if (!data.coachId) return null;
  const coachId = data.coachId;
  return (
    <ActionForm
      label="Guardar disponibilidad"
      action={(form) => {
        const windows = weekdays.flatMap((_, index) =>
          form.get(`day-${index}`)
            ? [
                {
                  weekday: index + 1,
                  start: String(form.get(`start-${index}`)),
                  end: String(form.get(`end-${index}`)),
                },
              ]
            : [],
        );
        return saveAgendaHours(
          coachId,
          windows,
          String(form.get("details") ?? ""),
        );
      }}
    >
      <label className="field">
        <span>Medio o enlace de llamada</span>
        <input
          name="details"
          defaultValue={data.callDetails}
          required
          maxLength={250}
          placeholder="Ej. videollamada por WhatsApp"
        />
      </label>
      <div className="agenda-hours">
        {weekdays.map((day, index) => {
          const window = data.windows.find((row) => row.weekday === index + 1);
          return (
            <div key={day} className="agenda-hours-row">
              <label className="agenda-check">
                <input
                  type="checkbox"
                  name={`day-${index}`}
                  defaultChecked={Boolean(window)}
                />{" "}
                {day}
              </label>
              <label>
                Desde{" "}
                <input
                  name={`start-${index}`}
                  type="time"
                  step={1800}
                  defaultValue={window?.start || "08:00"}
                />
              </label>
              <label>
                Hasta{" "}
                <input
                  name={`end-${index}`}
                  type="time"
                  step={1800}
                  defaultValue={
                    window?.end === "24:00" ? "23:30" : window?.end || "17:00"
                  }
                />
              </label>
            </div>
          );
        })}
      </div>
    </ActionForm>
  );
}

function SlotPicker({
  coachId,
  appointmentId,
  onSuccess,
}: {
  coachId: string;
  appointmentId?: string;
  onSuccess: () => void;
}) {
  const [slots, setSlots] = useState<number[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [day, setDay] = useState("");
  const [selected, setSelected] = useState<number | null>(null);
  const [status, setStatus] = useState<ActionResult | null>(null);
  const [busy, start] = useTransition();
  const attempt = useRef<{ slot: number; id: string } | null>(null);
  const refreshButton = useRef<HTMLButtonElement>(null);
  const timeSelect = useRef<HTMLSelectElement>(null);
  const focusAlternatives = useRef(false);
  useEffect(() => {
    if (!busy && focusAlternatives.current) {
      focusAlternatives.current = false;
      (timeSelect.current ?? refreshButton.current)?.focus();
    }
  }, [busy]);

  async function refreshSlots(rejected?: { slot: number; result: ActionResult }) {
    try {
      const result = await findAppointmentSlots(coachId);
      if (result.error) throw new Error(result.error.message);
      const available = result.data.slots.filter((slot) => slot !== rejected?.slot);
      const first = available[0];
      const keepDay = rejected && available.some((slot) =>
        dayInZone(COACH_TIMEZONE, new Date(slot)) === day,
      );
      setSlots(available);
      setDay(keepDay ? day : first ? dayInZone(COACH_TIMEZONE, new Date(first)) : "");
      setSelected(rejected ? null : first ?? null);
      setStatus(rejected?.result ?? null);
      setLoaded(true);
    } catch (error) {
      if (rejected) {
        setSlots([]);
        setDay("");
        setStatus({
          ok: false,
          message: `${rejected.result.message} Pulsa Actualizar horarios para volver a consultarlos.`,
        });
      } else {
        setStatus({
          ok: false,
          message: error instanceof Error ? error.message : "No se pudo consultar la agenda. Inténtalo de nuevo.",
        });
      }
    }
  }
  const groups = new Map<string, number[]>();
  for (const slot of slots) {
    const key = dayInZone(COACH_TIMEZONE, new Date(slot));
    const existing = groups.get(key);
    if (existing) existing.push(slot);
    else groups.set(key, [slot]);
  }
  return (
    <div className="agenda-slot-picker">
      <button
        ref={refreshButton}
        type="button"
        className="btn btn-quiet"
        disabled={busy}
        onClick={() => start(() => refreshSlots())}
      >
        {loaded ? "Actualizar horarios" : "Ver horarios disponibles"}
      </button>
      {loaded && slots.length === 0 && (
        <p className="muted">No hay turnos libres en los próximos 14 días.</p>
      )}
      {loaded && slots.length > 0 && (
        <form
          className="form"
          onSubmit={(event) => {
            event.preventDefault();
            if (selected === null) return;
            const slot = selected;
            if (attempt.current?.slot !== slot)
              attempt.current = { slot, id: crypto.randomUUID() };
            const id = appointmentId || attempt.current.id;
            start(async () => {
              try {
                const result = await changeAppointment(
                  appointmentId ? "move" : "book",
                  id,
                  slot,
                );
                setStatus(result);
                if (result.ok) {
                  setLoaded(false);
                  setSlots([]);
                  attempt.current = null;
                  onSuccess();
                } else if (result.slotUnavailable) {
                  attempt.current = null;
                  setSelected(null);
                  focusAlternatives.current = true;
                  await refreshSlots({ slot, result });
                }
              } catch {
                setStatus({
                  ok: false,
                  message:
                    "No se recibió confirmación. Puedes repetir la solicitud o revisar tus citas.",
                });
              }
            });
          }}
        >
          <div className="form-grid agenda-slot-fields">
            <label className="field">
              <span>Día</span>
              <select
                value={day}
                disabled={busy}
                onChange={(event) => {
                  setDay(event.target.value);
                  setSelected(groups.get(event.target.value)?.[0] ?? null);
                }}
              >
                {[...groups].map(([date, times]) => (
                  <option key={date} value={date}>
                    {dayLabel.format(times[0])}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Hora de Bogotá</span>
              <select
                ref={timeSelect}
                value={selected ?? ""}
                disabled={busy}
                onChange={(event) => setSelected(Number(event.target.value))}
              >
                <option value="" disabled>Elige un horario</option>
                {groups.get(day)?.map((slot) => (
                  <option key={slot} value={slot}>
                    {timeLabel.format(slot)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <button
            className="btn btn-primary"
            disabled={busy || selected === null}
          >
            {appointmentId ? "Confirmar nuevo horario" : "Confirmar reserva"}
          </button>
        </form>
      )}
      <Notice result={status} />
    </div>
  );
}
function CallDetails({ appointment }: { appointment: AppointmentView }) {
  let link: URL | undefined;
  try {
    const url = new URL(appointment.call_details);
    if (url.protocol === "https:") link = url;
  } catch {}
  return link ? (
    <a href={link.href} target="_blank" rel="noreferrer">
      Abrir enlace de llamada
    </a>
  ) : (
    <span>{appointment.call_details}</span>
  );
}

export function Agenda({
  data,
  base,
  calendarStatus,
  staff,
}: {
  data: AgendaData;
  base: string;
  calendarStatus?: string;
  staff: boolean;
}) {
  const router = useRouter();
  const [notice, setNotice] = useState<ActionResult | null>(null);
  const [busy, start] = useTransition();
  const [now] = useState(() => Date.now());
  const [move, setMove] = useState<string | null>(null);
  return (
    <>
      <SectionHeading
        title="Agenda"
        description="Llamadas de 30 minutos en hora de Bogotá."
      />
      {calendarStatus === "connected" && (
        <Notice
          result={{ ok: true, message: "Google Calendar quedó conectado." }}
        />
      )}
      {calendarStatus === "error" && (
        <Notice
          result={{
            ok: false,
            message:
              "No se pudo conectar Google Calendar. Inténtalo de nuevo desde la agenda.",
          }}
        />
      )}
      {staff && (
        <section className="card">
          <div className="coaching-card-heading">
            <div>
              <h2>Disponibilidad</h2>
              <p className="muted">
                {data.connected
                  ? "Google Calendar conectado"
                  : "Google Calendar por conectar"}
              </p>
            </div>
            {data.canConnect && data.configured && (
              <button
                type="button"
                className="btn btn-quiet"
                disabled={busy}
                onClick={() =>
                  start(async () => {
                    try {
                      const result = await startCalendarConnection();
                      if (result.data) window.location.assign(result.data.url);
                      else
                        setNotice({ ok: false, message: result.error.message });
                    } catch {
                      setNotice({
                        ok: false,
                        message:
                          "No se pudo abrir la conexión con Google Calendar.",
                      });
                    }
                  })
                }
              >
                {data.connected
                  ? "Reconectar Google Calendar"
                  : "Conectar Google Calendar"}
              </button>
            )}
          </div>
          {data.canConnect && !data.configured && (
            <p className="help">
              La conexión estará disponible cuando se configuren las
              credenciales de Google.
            </p>
          )}
          {data.coaches.length > 0 && (
            <label className="field">
              <span>Entrenador</span>
              <select
                value={data.coachId ?? ""}
                onChange={(event) =>
                  router.push(`${base}/agenda?entrenador=${event.target.value}`)
                }
              >
                {data.coaches.map((coach) => (
                  <option key={coach.id} value={coach.id}>
                    {coach.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <Notice result={notice} />
          {data.coachId ? (
            <Availability key={data.coachId} data={data} />
          ) : (
            <p className="muted">
              El primer entrenador aparecerá aquí al activar su cuenta.
            </p>
          )}
        </section>
      )}
      {!staff && (
        <section className="card">
          <h2>Programa tu llamada</h2>
          {data.coachId && data.connected && data.configured ? (
            <SlotPicker
              coachId={data.coachId}
              onSuccess={() => router.refresh()}
            />
          ) : (
            <p className="muted">
              Los turnos estarán disponibles cuando Jhon conecte su calendario.
            </p>
          )}
          <details className="agenda-contact">
            <summary>Preferencias de recordatorio</summary>
            <ActionForm
              action={saveReminderContact}
              label="Guardar preferencias"
            >
              <label className="field">
                <span>Número de WhatsApp con indicativo</span>
                <input
                  name="phone"
                  type="tel"
                  placeholder="+57…"
                  maxLength={22}
                  defaultValue={data.contact?.phone}
                />
              </label>
              <label className="agenda-check">
                <input
                  name="whatsapp"
                  type="checkbox"
                  defaultChecked={data.contact?.whatsapp}
                />
                Acepto recibir recordatorios de mis llamadas por WhatsApp.
              </label>
            </ActionForm>
          </details>
        </section>
      )}
      <section className="card">
        <h2>{staff ? "Llamadas de asesoría" : "Mis llamadas"}</h2>
        {data.appointments.length ? (
          <div className="agenda-meetings">
            {data.appointments.map((appointment) => {
              const future = appointment.start_at > now;
              const mutable =
                future && ["confirmed", "pending"].includes(appointment.status);
              return (
                <article className="agenda-meeting" key={appointment.id}>
                  <div className="coaching-card-heading">
                    <div>
                      <strong>{dateTime.format(appointment.start_at)}</strong>
                      <p className="muted">
                        {staff
                          ? appointment.client_name
                          : appointment.coach_name}
                      </p>
                    </div>
                    <span className="badge">
                      {statusLabels[appointment.status]}
                    </span>
                  </div>
                  <CallDetails appointment={appointment} />
                  {appointment.target_at && (
                    <p>
                      Nuevo horario solicitado ·{" "}
                      {dateTime.format(appointment.target_at)}
                    </p>
                  )}
                  <p className="muted">
                    {reminderLabels[appointment.reminder_status]}
                  </p>
                  {mutable && (
                    <div className="coaching-link-row">
                      {appointment.status === "confirmed" && data.coachId && (
                        <button
                          className="btn btn-quiet"
                          onClick={() =>
                            setMove(
                              move === appointment.id ? null : appointment.id,
                            )
                          }
                        >
                          Reprogramar
                        </button>
                      )}
                      <Modal
                        title="Cancelar llamada"
                        trigger={
                          <span className="btn btn-quiet">
                            Cancelar llamada
                          </span>
                        }
                      >
                        <p>
                          Cancelar la llamada del{" "}
                          {dateTime.format(appointment.start_at)}.
                        </p>
                        <ActionForm
                          label="Confirmar cancelación"
                          action={() =>
                            changeAppointment("cancel", appointment.id)
                          }
                          onSuccess={() => router.refresh()}
                        >
                          {null}
                        </ActionForm>
                      </Modal>
                    </div>
                  )}
                  {data.coachId && move === appointment.id && (
                    <SlotPicker
                      key={appointment.id}
                      coachId={data.coachId}
                      appointmentId={appointment.id}
                      onSuccess={() => {
                        setMove(null);
                        router.refresh();
                      }}
                    />
                  )}
                </article>
              );
            })}
          </div>
        ) : (
          <Empty
            title="Aún no hay llamadas"
            description="Las llamadas que se reserven aparecerán aquí."
          />
        )}
      </section>
    </>
  );
}
