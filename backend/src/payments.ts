import { z } from "zod";
import type { PaymentCorrection, PaymentHistory } from "../../src/lib/coaching";
import { rowById } from "./database";
import { clientScope } from "./policies";
import { HttpError, id, now, staff, type Actor } from "./security";

export async function paymentCommand(env: Env, actor: Actor, action: string, raw: unknown) {
  if (action === "history") {
    const { clientId } = z.object({ clientId: id.optional() }).parse(raw);
    const access = clientScope(actor);
    const [corrections, approvals] = await Promise.all([
      env.DB.prepare(
        `SELECT h.id,h.payment_id,h.previous_status,h.status,h.reason,h.created_at
         FROM payment_corrections h JOIN payments p ON p.id=h.payment_id
         JOIN clients c ON c.id=p.client_id
         WHERE (${access.sql}) AND (? IS NULL OR c.id=?) ORDER BY h.created_at DESC,h.id`,
      ).bind(...access.params, clientId ?? null, clientId ?? null).all<PaymentCorrection>(),
      env.DB.prepare(
        `SELECT s.file_id FROM payment_receipt_state s JOIN files f ON f.id=s.file_id
         JOIN clients c ON c.id=f.client_id
         WHERE s.state='approved' AND (${access.sql}) AND (? IS NULL OR c.id=?)`,
      ).bind(...access.params, clientId ?? null, clientId ?? null).all<{ file_id: string }>(),
    ]);
    return {
      corrections: corrections.results,
      approvedReceiptIds: approvals.results.map((row) => row.file_id),
    } satisfies PaymentHistory;
  }
  if (action !== "review") throw new HttpError(404, "No existe esta operación de pagos.");
  staff(actor);
  const { paymentId, status, response, receiptIds } = z.object({
    paymentId: id,
    status: z.enum(["pending", "review", "paid", "rejected"]),
    response: z.string().trim().max(5000),
    receiptIds: z.array(id).max(1000).optional(),
  }).parse(raw);
  const payment = await rowById(env, "payments", paymentId, actor);
  if (!payment) throw new HttpError(403, "No tienes acceso a este cobro.");
  if (status === payment.status && response === payment.response) return null;

  const correction = payment.status === "paid" || Boolean(await env.DB.prepare(
    "SELECT 1 FROM payment_corrections WHERE payment_id=? LIMIT 1",
  ).bind(paymentId).first());
  if (correction && !response)
    throw new HttpError(400, "Escribe el motivo de la rectificación.");

  const previous = [
    paymentId, String(payment.status), String(payment.response),
    typeof payment.paid_at === "string" ? payment.paid_at : null,
  ];
  let unchanged = "id=? AND status=? AND response=? AND paid_at IS ?";
  if (status === "paid" && receiptIds) {
    unchanged += ` AND (SELECT group_concat(id) FROM (
      SELECT id FROM files WHERE payment_id=payments.id AND kind='receipt' ORDER BY id
    )) IS ?`;
    previous.push([...receiptIds].sort().join(",") || null);
  }
  const timestamp = now();
  const statements = [];
  if (correction) {
    statements.push(env.DB.prepare(
      `INSERT INTO payment_corrections(id,payment_id,previous_status,status,previous_response,previous_paid_at,reason,created_by,created_at)
       SELECT ?,id,status,?,response,paid_at,?,?,? FROM payments WHERE ${unchanged}`,
    ).bind(crypto.randomUUID(), status, response, actor.id, timestamp, ...previous));
  }
  statements.push(env.DB.prepare(
    `UPDATE payments SET status=?,response=?,paid_at=CASE WHEN ?='paid' THEN COALESCE(paid_at,?) END
     WHERE ${unchanged} RETURNING id`,
  ).bind(status, response, status, timestamp, ...previous));
  try {
    const result = await env.DB.batch(statements);
    if (!result.at(-1)?.results.length)
      throw new HttpError(409, "El cobro cambió durante la revisión. Actualiza la página e inténtalo de nuevo.");
  } catch (error) {
    if (String(error).includes("Receipt removal in progress"))
      throw new HttpError(409, "El comprobante se está retirando. Actualiza el cobro antes de confirmarlo.");
    throw error;
  }
  return null;
}
