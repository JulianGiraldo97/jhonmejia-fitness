// Only the isolated workerd integration runner uses this entrypoint.
import worker from "../backend/src/index.ts";

const realFetch = globalThis.fetch;
globalThis.fetch = async (input, options) => {
  const url = new URL(input instanceof Request ? input.url : input);
  if (url.hostname === "oauth2.googleapis.com")
    return Response.json({
      access_token: "calendar-test-access",
      refresh_token: "calendar-test-refresh",
      expires_in: 3600,
    });
  if (url.hostname === "openidconnect.googleapis.com")
    return Response.json({ sub: "calendar-test-coach" });
  if (url.hostname === "www.googleapis.com") {
    if (url.pathname.endsWith("/freeBusy")) {
      const { items } = JSON.parse(options.body);
      return Response.json({
        calendars: Object.fromEntries(
          items.map(({ id }) => [id, { busy: [] }]),
        ),
      });
    }
    if (url.pathname.endsWith("/calendars"))
      return Response.json({ id: "test-calendar" });
    if (options.method === "GET") return new Response(null, { status: 404 });
    if (options.method === "DELETE") return new Response(null, { status: 204 });
    return Response.json({ id: "event-recorded" });
  }
  if (url.hostname === "api.textmeflow.eu") {
    if (options.method === "POST")
      return Response.json({ message_id: "fixture-message" }, { status: 202 });
    return Response.json({ status: "failed" });
  }
  if (url.hostname === "api.resend.com") {
    const recipient = JSON.parse(options.body).to[0];
    if (!recipient.endsWith("@test.invalid"))
      throw new Error("Unexpected test recipient");
    return Response.json({ id: "fixture-email" });
  }
  return realFetch(input, options);
};

const ai = {
  async run(_model, { messages }) {
    const [rules, input] = messages.map((message) => message.content);
    const data = JSON.parse(input);
    if (rules.startsWith("Identifica"))
      return {
        response: {
          scope: data.pregunta.includes("capital") ? "outside" : "training",
        },
      };
    if (rules.startsWith("Asistente")) {
      if (
        !input.includes("Sentadilla tres series") ||
        input.includes("FUENTE AJENA")
      )
        throw new Error("Assistant received the wrong excerpts");
      return {
        response: {
          answer: data.pregunta.includes("incorrecta")
            ? "La capital de Francia es París."
            : "Jhon te indicó tres series de sentadilla.",
          refs: ["1"],
        },
      };
    }
    return { response: { valid: !data.a.includes("capital") } };
  },
};

const testWorker = {
  async fetch(request, env, ctx) {
    const testing = {
      ...env,
      AI: ai,
      GOOGLE_CLIENT_ID: "test-client",
      GOOGLE_CLIENT_SECRET: "test-secret",
      GOOGLE_TOKEN_KEY: "isolated-workerd-oauth-key-unique-for-test",
      TEXTMEFLOW_API_KEY: "textmeflow-fixture-key",
      EMAIL_API_KEY: "resend-fixture-key",
      EMAIL_FROM: "Fitness <test@example.com>",
    };
    if (new URL(request.url).pathname === "/__coaching_test/remind") {
      if (request.headers.get("x-backend-key") !== env.BACKEND_API_KEY)
        return new Response(null, { status: 403 });
      const { appointmentId } = await request.json();
      await env.DB.prepare("UPDATE appointments SET reminder_at=0 WHERE id=?")
        .bind(appointmentId)
        .run();
      let run;
      worker.scheduled(
        { cron: "*/15 * * * *", scheduledTime: Date.now() },
        testing,
        {
          waitUntil(task) {
            run = task;
          },
        },
      );
      await run;
      return Response.json({ data: null, error: null });
    }
    return worker.fetch(request, testing, ctx);
  },
};

export default testWorker;
