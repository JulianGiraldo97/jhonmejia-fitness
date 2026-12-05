import type { Actor } from "./security";

export function eventStream(
  request: Request,
  env: Env,
  actor: Actor,
  ctx: ExecutionContext,
) {
  let cancelled = false;
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      ctx.waitUntil(
        (async () => {
          const deadline = Date.now() + 25000;
          let revision = -1;
          try {
            while (
              !cancelled &&
              !request.signal.aborted &&
              Date.now() < deadline
            ) {
              const row = await env.DB.prepare(
                "SELECT revision FROM user_changes WHERE user_id=?",
              )
                .bind(actor.id)
                .first<{ revision: number }>();
              const current = row?.revision || 0;
              if (current !== revision) {
                controller.enqueue(
                  encoder.encode(
                    `id: ${current}\ndata: ${JSON.stringify({ revision: current })}\n\n`,
                  ),
                );
                revision = current;
              } else controller.enqueue(encoder.encode(": heartbeat\n\n"));
              await new Promise((resolve) => setTimeout(resolve, 3000));
            }
          } catch {
            // Cancellation and reconnect are handled by EventSource; never log cookies or tokens.
          } finally {
            if (!cancelled) {
              try {
                controller.close();
              } catch {}
            }
          }
        })(),
      );
    },
    cancel() {
      cancelled = true;
    },
  });
  return new Response(stream, {
    headers: {
      "content-type": "text/event-stream",
      "cache-control": "private, no-store, no-transform",
      "x-accel-buffering": "no",
    },
  });
}
