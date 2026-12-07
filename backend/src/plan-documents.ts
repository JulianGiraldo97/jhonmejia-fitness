import { z } from "zod";
import type { DocumentSection, PlanDocument } from "../../src/lib/coaching";
import { rowById } from "./database";
import { HttpError, id, staff, type Actor } from "./security";

export const sectionSchema = z.object({
  page: z.number().int().min(1).max(500),
  weekday: z.number().int().min(1).max(7).nullable(),
  body: z.string().trim().min(1).max(1200),
});
export const normalizeSearch = (value: string) =>
  value
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/ +/g, " ")
    .trim();

export async function documentCommand(
  env: Env,
  actor: Actor,
  action: string,
  raw: unknown,
) {
  if (action === "list") {
    const { clientId, planId } = z.object({ clientId: id, planId: id.optional() }).parse(raw);
    if (!(await rowById(env, "clients", clientId, actor)))
      throw new HttpError(403, "No tienes acceso al asesorado.");
    const data = await env.DB.prepare(
      `SELECT pd.plan_id,pd.file_id,s.page,s.weekday,s.body
      FROM plan_documents pd JOIN plans p ON p.id=pd.plan_id JOIN plan_document_sections s ON s.plan_id=p.id
      WHERE p.client_id=? AND (? IS NULL OR p.id=?)
      ORDER BY p.starts_on DESC,s.position LIMIT 350`,
    )
      .bind(clientId, planId ?? null, planId ?? null)
      .all<DocumentSection & { plan_id: string; file_id: string }>();
    const documents: Record<string, PlanDocument> = {};
    for (const row of data.results) {
      documents[row.plan_id] ??= { fileId: row.file_id, sections: [] };
      documents[row.plan_id].sections.push({
        page: row.page,
        weekday: row.weekday,
        body: row.body,
      });
    }
    return documents;
  }
  if (action === "approve") {
    staff(actor);
    const { planId, fileId, sections } = z
      .object({
        planId: id,
        fileId: id,
        sections: z.array(sectionSchema).min(1).max(64),
      })
      .parse(raw);
    const file = await rowById(env, "files", fileId, actor);
    const plan = await rowById(env, "plans", planId, actor);
    if (
      !file ||
      !plan ||
      file.kind !== "pdf" ||
      file.plan_id !== planId ||
      file.client_id !== plan.client_id
    )
      throw new HttpError(
        403,
        "El archivo debe pertenecer al plan de este asesorado.",
      );
    const statements = [
      env.DB.prepare(
        `INSERT INTO plan_documents(plan_id,file_id,revision,approved_at) VALUES(?,?,?,?)
        ON CONFLICT(plan_id) DO UPDATE SET file_id=excluded.file_id,revision=excluded.revision,approved_at=excluded.approved_at`,
      ).bind(planId, fileId, crypto.randomUUID(), new Date().toISOString()),
      env.DB.prepare("DELETE FROM plan_document_sections WHERE plan_id=?").bind(
        planId,
      ),
    ];
    for (const [index, section] of sections.entries()) {
      statements.push(
        env.DB.prepare(
          "INSERT INTO plan_document_sections VALUES(?,?,?,?,?,?)",
        ).bind(
          planId,
          index,
          section.page,
          section.weekday,
          section.body,
          normalizeSearch(section.body),
        ),
      );
    }
    await env.DB.batch(statements);
    return null;
  }
  throw new HttpError(404, "No existe esta operación de documentos.");
}
