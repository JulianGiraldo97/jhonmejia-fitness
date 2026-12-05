"use client";
import { useEffect, useState, useMemo, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import {
  Send,
  Sparkles,
  MessageSquare,
  ShieldCheck,
  ArrowRight,
  LoaderCircle,
  RotateCcw,
} from "lucide-react";
import { browserDb, subscribeWithSession } from "@/lib/supabase/browser";
import { sendMessage, markRead } from "@/app/actions";
import { SectionHeading, Notice, Empty } from "./ui";
import { SelectClient } from "./modules";
import type { Workspace, Client, ActionResult } from "@/lib/domain";
export function ChatPage({
  data,
  client,
  ai,
  base,
}: {
  data: Workspace;
  client?: Client;
  ai: boolean;
  base: string;
}) {
  if (!client)
    return <SelectClient data={data} section={ai ? "chat" : "mensajes"} />;
  return (
    <>
      <SectionHeading
        eyebrow={ai ? "TU PLAN, CON MÁS CLARIDAD" : "ACOMPAÑAMIENTO REAL"}
        title={ai ? "Asistente IA de Jhon" : "Conversación con Jhon"}
        description={
          data.profile.role === "client"
            ? ai
              ? "Resuelve dudas de técnica y de tu plan, a cualquier hora."
              : "Comparte tus dudas, avances y sensaciones con tu entrenador."
            : client.full_name
        }
      />
      <div className="chat-layout">
        {data.profile.role !== "client" && (
          <aside className="card chat-client-list">
            <h2>Asesorados</h2>
            {data.clients.map((c) => (
              <Link
                className={c.id === client.id ? "active" : ""}
                key={c.id}
                href={`${base}/${ai ? "chat" : "mensajes"}?cliente=${c.id}`}
              >
                <span className="avatar">
                  {c.full_name.slice(0, 2).toUpperCase()}
                </span>
                <span>{c.full_name}</span>
              </Link>
            ))}
          </aside>
        )}
        <section className="card chat-panel">
          <div className="chat-header">
            <span className={`avatar ${ai ? "avatar-yellow" : ""}`}>
              {ai ? <Sparkles size={23} /> : "JM"}
            </span>
            <div>
              <h2>{ai ? "Asistente IA de Jhon" : "Jhon Mejía"}</h2>
              <small>
                {ai
                  ? "Explica tu plan · No modifica tus rutinas"
                  : "Tu entrenador · Respuesta personal"}
              </small>
            </div>
            {ai && <span className="badge">IA</span>}
          </div>
          {ai ? (
            <AIChat key={client.id} data={data} client={client} base={base} />
          ) : (
            <DirectChat key={client.id} data={data} client={client} />
          )}
        </section>
      </div>
    </>
  );
}
function DirectChat({ data, client }: { data: Workspace; client: Client }) {
  const router = useRouter(),
    [body, setBody] = useState(""),
    [pending, start] = useTransition(),
    [result, setResult] = useState<ActionResult | null>(null),
    messages = data.messages
      .filter((m) => m.client_id === client.id)
      .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
  const unread = messages.some(
    (m) => m.sender_id !== data.profile.id && !m.read_at,
  );
  useEffect(() => {
    if (unread) void markRead(client.id);
  }, [client.id, unread]);
  useEffect(() => {
    if (!process.env.NEXT_PUBLIC_SUPABASE_URL) return;
    const db = browserDb();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const channel = db
      .channel(`messages-${client.id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "messages",
          filter: `client_id=eq.${client.id}`,
        },
        () => {
          clearTimeout(timer);
          timer = setTimeout(() => router.refresh(), 150);
        },
      );
    const disconnect = subscribeWithSession(db, channel);
    return () => {
      clearTimeout(timer);
      disconnect();
    };
  }, [client.id, router]);
  return (
    <>
      <div className="chat-messages" aria-live="polite">
        {messages.length ? (
          messages.map((m) => (
            <div
              className={`chat-message ${m.sender_id === data.profile.id ? "mine" : ""}`}
              key={m.id}
            >
              <small>
                {m.sender_id === data.profile.id
                  ? "Tú"
                  : data.profiles.find((p) => p.id === m.sender_id)
                      ?.full_name || "Jhon"}
              </small>
              <p>{String(m.body)}</p>
              <time>
                {new Intl.DateTimeFormat("es", {
                  day: "numeric",
                  month: "short",
                  hour: "2-digit",
                  minute: "2-digit",
                  timeZone: data.profile.timezone,
                }).format(new Date(String(m.created_at)))}
              </time>
              {m.sender_id === data.profile.id && (
                <span className="read-state">
                  {m.read_at ? "Leído" : "Enviado"}
                </span>
              )}
            </div>
          ))
        ) : (
          <Empty
            title="Cada conversación suma"
            description="Escribe tu primera consulta. Jhon podrá responderte directamente desde su panel."
          />
        )}
      </div>
      <Notice result={result && !result.ok ? result : null} />
      <form
        className="chat-compose"
        onSubmit={(e) => {
          e.preventDefault();
          const message = body;
          start(async () => {
            const r = await sendMessage(client.id, message);
            setResult(r);
            if (r.ok) {
              setBody("");
              router.refresh();
            }
          });
        }}
      >
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          aria-label="Mensaje para Jhon"
          placeholder="Escribe tu mensaje…"
          required
          maxLength={5000}
          rows={2}
        />
        <button
          className="btn btn-primary"
          disabled={pending || !body.trim()}
          aria-label="Enviar mensaje"
        >
          {pending ? (
            <LoaderCircle className="spin" size={19} />
          ) : (
            <Send size={19} />
          )}
        </button>
      </form>
    </>
  );
}
function AIChat({
  data,
  client,
}: {
  data: Workspace;
  client: Client;
  base: string;
}) {
  const [input, setInput] = useState(""),
    [forward, setForward] = useState<ActionResult | null>(null),
    [forwarding, start] = useTransition();
  const initial = useMemo(
    () =>
      [...data.aiMessages]
        .sort((a, b) =>
          String(a.created_at).localeCompare(String(b.created_at)),
        )
        .filter((m) => m.status !== "failed")
        .map((m) => ({
          id: m.id,
          role: m.role as "user" | "assistant",
          parts: [{ type: "text" as const, text: String(m.content) }],
        })),
    [data.aiMessages],
  );
  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: "/api/chat",
        prepareSendMessagesRequest: ({ messages }) => ({
          body: { message: messages.at(-1) },
        }),
      }),
    [],
  );
  const {
    messages,
    sendMessage: sendAI,
    status,
    error,
  } = useChat({
    id: client.id,
    messages: initial,
    transport,
    generateId: () => crypto.randomUUID(),
  });
  const staff = data.profile.role !== "client",
    busy = status === "streaming" || status === "submitted";
  return (
    <>
      <div className="ai-privacy">
        <ShieldCheck size={16} />
        <span>
          Estás hablando con una IA. Jhon puede revisar este historial para
          acompañarte.
        </span>
      </div>
      <div className="chat-messages" aria-live="polite">
        {messages.length ? (
          messages.map((m) => (
            <div
              key={m.id}
              className={`chat-message ${m.role === "user" ? "mine" : "ai-message"}`}
            >
              <small>
                {m.role === "user"
                  ? staff
                    ? client.full_name
                    : "Tú"
                  : "Asistente IA de Jhon"}
              </small>
              <p>
                {m.parts
                  .filter((p) => p.type === "text")
                  .map((p) => p.text)
                  .join("")}
              </p>
            </div>
          ))
        ) : (
          <div className="ai-welcome">
            <span className="ai-orb">
              <Sparkles size={34} />
            </span>
            <h2>
              Entiende tu plan.
              <br />
              Entrena con confianza.
            </h2>
            <p>
              Pregúntame sobre la técnica de un ejercicio, tus descansos o las
              comidas que Jhon te asignó.
            </p>
            {!staff && (
              <div className="suggested-questions">
                {[
                  "¿Cómo hago correctamente los ejercicios de hoy?",
                  "Explícame las series y los descansos de mi rutina.",
                  "¿Cómo organizo las comidas de mi plan?",
                ].map((q) => (
                  <button key={q} onClick={() => void sendAI({ text: q })}>
                    {q}
                    <ArrowRight size={16} />
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        {busy && (
          <div className="ai-thinking">
            <LoaderCircle className="spin" size={16} />
            Jhon IA está preparando una explicación…
          </div>
        )}
      </div>
      {error && (
        <div className="notice notice-error" role="alert">
          <span>
            {error.message ||
              "No se pudo completar la respuesta. Inténtalo de nuevo."}
          </span>
          <button
            className="btn btn-outline"
            onClick={() => {
              const last = messages.filter((m) => m.role === "user").at(-1);
              const content = last?.parts
                .filter((p) => p.type === "text")
                .map((p) => p.text)
                .join("");
              if (content) void sendAI({ text: content });
            }}
          >
            <RotateCcw size={14} />
            Reintentar
          </button>
        </div>
      )}
      {!staff && messages.length > 0 && (
        <div className="forward-ai">
          <button
            className="btn btn-quiet"
            disabled={forwarding}
            onClick={() => {
              const last = messages
                .slice(-2)
                .map(
                  (m) =>
                    `${m.role === "user" ? "Mi consulta" : "Respuesta de la IA"}: ${m.parts
                      .filter((p) => p.type === "text")
                      .map((p) => p.text)
                      .join("")}`,
                )
                .join("\n\n");
              start(async () =>
                setForward(
                  await sendMessage(
                    client.id,
                    `Jhon, quiero consultar contigo esta duda:\n\n${last}`.slice(
                      0,
                      5000,
                    ),
                  ),
                ),
              );
            }}
          >
            <MessageSquare size={16} />
            Consultar con Jhon · enviar esta duda
          </button>
          <Notice result={forward} />
        </div>
      )}
      {!staff && (
        <form
          className="chat-compose"
          onSubmit={(e) => {
            e.preventDefault();
            if (input.trim() && !busy) {
              void sendAI({ text: input });
              setInput("");
            }
          }}
        >
          <textarea
            aria-label="Pregunta al asistente IA"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="¿Cómo puedo ayudarte con tu plan?"
            maxLength={3000}
            rows={2}
            required
          />
          <button
            className="btn btn-primary"
            disabled={busy || !input.trim()}
            aria-label="Enviar pregunta a la IA"
          >
            <Send size={19} />
          </button>
        </form>
      )}
      {staff && (
        <p className="help chat-supervision">
          Historial de supervisión. Los administradores no envían consultas en
          nombre del asesorado.
        </p>
      )}
    </>
  );
}
