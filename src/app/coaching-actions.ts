"use server";

import { revalidatePath } from "next/cache";
import { serverDb } from "@/lib/backend/server";
import { SLOT_UNAVAILABLE, type AvailabilityWindow, type DocumentSection } from "@/lib/coaching";
import type { ActionResult } from "@/lib/domain";

export async function saveMonthlyProgress(
  clientId: string,
  form: FormData,
): Promise<ActionResult> {
  const optionalNumber = (name: string) =>
    String(form.get(name) ?? "").trim() ? Number(form.get(name)) : null;
  const db = await serverDb();
  const { error } = await db.call("/progress/save", {
    clientId,
    weight: Number(form.get("weight")),
    waist: optionalNumber("waist"),
    chest: optionalNumber("chest"),
    hip: optionalNumber("hip"),
    results: String(form.get("results") ?? ""),
  });
  if (error) return { ok: false, message: error.message };
  revalidatePath("/", "layout");
  return { ok: true, message: "Ficha mensual guardada." };
}

export async function approvePlanDocument(
  planId: string,
  fileId: string,
  sections: DocumentSection[],
): Promise<ActionResult> {
  const db = await serverDb();
  const { error } = await db.call("/documents/approve", {
    planId,
    fileId,
    sections,
  });
  if (error) return { ok: false, message: error.message };
  revalidatePath("/", "layout");
  return {
    ok: true,
    message: "Documento publicado para el asesorado y su chat.",
  };
}

export async function findAppointmentSlots(coachId: string) {
  return (await serverDb()).call<{ slots: number[] }>("/agenda/slots", {
    coachId,
  });
}
export async function startCalendarConnection() {
  return (await serverDb()).call<{ url: string }>("/agenda/google-start");
}
export async function saveAgendaHours(
  coachId: string,
  windows: AvailabilityWindow[],
  callDetails: string,
): Promise<ActionResult> {
  const { error } = await (
    await serverDb()
  ).call("/agenda/set-hours", { coachId, windows, callDetails });
  if (error) return { ok: false, message: error.message };
  revalidatePath("/", "layout");
  return { ok: true, message: "Horario de atención guardado." };
}
export async function saveReminderContact(
  form: FormData,
): Promise<ActionResult> {
  const { error } = await (
    await serverDb()
  ).call("/agenda/set-contact", {
    phone: String(form.get("phone") ?? "").replace(/[()\s-]/g, ""),
    whatsapp: form.get("whatsapp") === "on",
  });
  if (error) return { ok: false, message: error.message };
  revalidatePath("/app/agenda");
  return { ok: true, message: "Preferencias de recordatorio guardadas." };
}
export async function changeAppointment(
  action: "book" | "move" | "cancel",
  appointmentId: string,
  startAt?: number,
): Promise<ActionResult & { slotUnavailable?: boolean }> {
  if (!["book", "move", "cancel"].includes(action))
    return { ok: false, message: "La operación de agenda no es válida." };
  const { data, error } = await (
    await serverDb()
  ).call<{ status: string }>(`/agenda/${action}`, { appointmentId, startAt });
  if (error) return { ok: false, message: error.message, slotUnavailable: error.code === SLOT_UNAVAILABLE };
  revalidatePath("/", "layout");
  const message =
    data.status === "confirmed"
      ? "Cita confirmada. Consulta los detalles en la agenda."
      : data.status === "cancelled"
        ? "Cita cancelada."
        : "Cambio guardado. La agenda mostrará la confirmación de Google.";
  return { ok: true, message };
}
