export const COACH_TIMEZONE = "America/Bogota";
export const CALL_DURATION = 30 * 60_000;
export const SLOT_UNAVAILABLE = "slot_unavailable";
export const PHOTO_BYTES = 350 * 1024;
export const AI_QUESTION_LENGTH = 400;

export type DocumentSection = {
  page: number;
  weekday: number | null;
  body: string;
};
export type PlanDocument = { fileId: string; sections: DocumentSection[] };
export type PaymentCorrection = {
  id: string;
  payment_id: string;
  previous_status: string;
  status: string;
  reason: string;
  created_at: string;
};
export type PaymentHistory = {
  corrections: PaymentCorrection[];
  approvedReceiptIds: string[];
};

export type ProgressEntry = {
  month: string;
  day: string;
  weight: number;
  waist: number | null;
  chest: number | null;
  hip: number | null;
  results: string;
};

export type AvailabilityWindow = {
  weekday: number;
  start: string;
  end: string;
};
export type AppointmentStatus =
  | "pending"
  | "confirmed"
  | "moving"
  | "cancelling"
  | "cancelled"
  | "failed";
export type ReminderStatus =
  | "pending"
  | "sending"
  | "queued"
  | "whatsapp"
  | "email"
  | "failed"
  | "skipped";
export type AppointmentView = {
  id: string;
  start_at: number;
  target_at: number | null;
  call_details: string;
  status: AppointmentStatus;
  reminder_status: ReminderStatus;
  client_name: string;
  coach_name: string;
};
export type AgendaData = {
  coaches: { id: string; name: string }[];
  coachId: string | null;
  connected: boolean;
  configured: boolean;
  canConnect: boolean;
  windows: AvailabilityWindow[];
  callDetails: string;
  appointments: AppointmentView[];
  contact?: { phone: string; whatsapp: boolean };
};
