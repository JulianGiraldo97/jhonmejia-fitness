import { z } from "zod";
import { actorFor, authCommand } from "./auth";
import { command } from "./commands";
import { queryDatabase } from "./database";
import { download, storageCommand } from "./storage";
import { eventStream } from "./events";
import { migrationCommand } from "./migration";
import { equalSecret, HttpError, jsonBody } from "./security";
import { agendaCommand, syncDueAppointments } from "./agenda";
import { sendDueReminders } from "./reminders";
import { documentCommand } from "./plan-documents";
import { monthlyPhoto, progressCommand } from "./progress";
import { answerQuestion } from "./assistant";
import { paymentCommand } from "./payments";

export default {
  async fetch(
    request: Request,
    env: Env,
    ctx: ExecutionContext,
  ): Promise<Response> {
    const path = new URL(request.url).pathname;
    try {
      if (path === "/health" && request.method === "GET")
        return Response.json({
          service: "fitness-coach",
          backend: "cloudflare",
        });
      if (path === "/files/download" && request.method === "GET")
        return await download(request, env);
      if (
        !(await equalSecret(
          request.headers.get("x-backend-key") || "",
          env.BACKEND_API_KEY,
        ))
      )
        throw new HttpError(401, "No autorizado.");
      if (path.startsWith("/internal/")) {
        if (
          !(await equalSecret(
            request.headers.get("x-migration-key") || "",
            env.MIGRATION_KEY,
          ))
        )
          throw new HttpError(403, "No autorizado.");
        return Response.json(
          {
            data: await migrationCommand(request, env, path.slice(10)),
            error: null,
          },
          { headers: { "cache-control": "no-store" } },
        );
      }
      if (path.startsWith("/auth/") && request.method === "POST")
        return Response.json(
          {
            data: await authCommand(request, env, path.slice(6), ctx),
            error: null,
          },
          { headers: { "cache-control": "no-store" } },
        );
      const actor = await actorFor(request, env);
      if (path === "/events" && request.method === "GET") {
        if (actor.status !== "active")
          throw new HttpError(403, "La cuenta está pausada.");
        return eventStream(request, env, actor, ctx);
      }
      if (request.method !== "POST")
        throw new HttpError(405, "Método no permitido.");
      const privileged = request.headers.get("x-service-mode") === "1";
      let data: unknown;
      if (path === "/query") {
        const body = await jsonBody(request);
        data = await queryDatabase(env, actor, body, privileged);
        if (
          body.table === "ai_messages" &&
          body.operation === "update" &&
          body.values?.status === "failed"
        ) {
          await env.DB.prepare(
            "UPDATE ai_reservations SET pending_until=0 WHERE request_id IN (SELECT m.id FROM ai_messages m JOIN ai_conversations c ON c.id=m.conversation_id JOIN clients a ON a.id=c.client_id WHERE a.user_id=? AND m.status='failed')",
          )
            .bind(actor.id)
            .run();
        }
      } else if (path.startsWith("/commands/"))
        data = await command(
          env,
          actor,
          path.slice(10),
          await jsonBody(request),
          privileged,
        );
      else if (path.startsWith("/agenda/"))
        data = await agendaCommand(env, actor, path.slice(8), await jsonBody(request));
      else if (path.startsWith("/documents/"))
        data = await documentCommand(env, actor, path.slice(11), await jsonBody(request));
      else if (path === "/progress/photo")
        data = await monthlyPhoto(request, env, actor);
      else if (path.startsWith("/progress/"))
        data = await progressCommand(env, actor, path.slice(10), await jsonBody(request));
      else if (path === "/assistant")
        data = await answerQuestion(env, actor, await jsonBody(request));
      else if (path.startsWith("/payments/"))
        data = await paymentCommand(env, actor, path.slice(10), await jsonBody(request));
      else if (path.startsWith("/storage/"))
        data = await storageCommand(request, env, actor, path.slice(9), privileged);
      else throw new HttpError(404, "No existe esta operación.");
      if (data instanceof Response) return data;
      return Response.json(
        { data, error: null },
        { headers: { "cache-control": "private, no-store" } },
      );
    } catch (error) {
      const known = error instanceof HttpError || error instanceof z.ZodError;
      const status =
        error instanceof HttpError
          ? error.status
          : error instanceof z.ZodError
            ? 400
            : Number((error as { statusCode?: number })?.statusCode) || 400;
      if (!known)
        console.error(
          JSON.stringify({
            event: "backend_request_failed",
            path,
            errorType: error instanceof Error ? error.name : "Unknown",
          }),
        );
      return Response.json(
        {
          data: null,
          error: {
            code: error instanceof HttpError ? error.code : undefined,
            message:
              error instanceof z.ZodError
                ? "Revisa los datos de la solicitud."
                : error instanceof HttpError
                  ? error.message
                  : "No se pudo completar la operación. Revisa los datos e inténtalo de nuevo.",
          },
        },
        {
          status: Math.min(Math.max(status, 400), 599),
          headers: { "cache-control": "no-store" },
        },
      );
    }
  },
  scheduled(_controller, env, ctx) {
    ctx.waitUntil(Promise.all([syncDueAppointments(env), sendDueReminders(env)]));
  },
} satisfies ExportedHandler<Env>;
