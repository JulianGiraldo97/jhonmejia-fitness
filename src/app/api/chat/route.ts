import { createUIMessageStream, createUIMessageStreamResponse } from "ai";
import { z } from "zod";
import { getProfile } from "@/lib/auth";
import { AI_QUESTION_LENGTH } from "@/lib/coaching";
import { appOrigin, serverDb } from "@/lib/backend/server";

const schema = z.object({
  message: z.object({
    id: z.string().uuid(),
    role: z.literal("user"),
    parts: z
      .array(
        z.object({
          type: z.literal("text"),
          text: z.string().trim().min(1).max(AI_QUESTION_LENGTH),
        }),
      )
      .length(1),
  }),
});

export async function POST(request: Request) {
  const profile = await getProfile();
  if (!profile || profile.role !== "client" || profile.status !== "active")
    return new Response("No tienes acceso al asistente.", { status: 403 });
  const origin = request.headers.get("origin");
  if (
    origin &&
    origin !== new URL(request.url).origin &&
    origin !== appOrigin()
  )
    return new Response("Origen no permitido.", { status: 403 });
  if (Number(request.headers.get("content-length")) > 16000)
    return new Response("La consulta es demasiado larga.", { status: 413 });
  const reader = request.body?.getReader(),
    decoder = new TextDecoder();
  let raw = "",
    bytes = 0;
  if (!reader) return new Response("Revisa tu consulta.", { status: 400 });
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 16000) {
        await reader.cancel();
        return new Response("La consulta es demasiado larga.", { status: 413 });
      }
      raw += decoder.decode(value, { stream: true });
    }
    raw += decoder.decode();
  } finally {
    reader.releaseLock();
  }
  let parsed: z.infer<typeof schema>;
  try {
    parsed = schema.parse(JSON.parse(raw));
  } catch {
    return new Response("Revisa tu consulta.", { status: 400 });
  }
  const result = await (
    await serverDb()
  ).call<{ id: string; text: string }>("/assistant", {
    requestId: parsed.message.id,
    question: parsed.message.parts[0].text,
  });
  if (result.error)
    return new Response(result.error.message, {
      status: result.error.status || 503,
      headers: { "Cache-Control": "no-store" },
    });
  const { data } = result;

  // The Worker validates the complete answer and its references before any text reaches the browser.
  return createUIMessageStreamResponse({
    stream: createUIMessageStream({
      execute({ writer }) {
        writer.write({ type: "start", messageId: data.id });
        writer.write({ type: "text-start", id: data.id });
        writer.write({ type: "text-delta", id: data.id, delta: data.text });
        writer.write({ type: "text-end", id: data.id });
        writer.write({ type: "finish" });
      },
    }),
    headers: { "Cache-Control": "no-store" },
  });
}
