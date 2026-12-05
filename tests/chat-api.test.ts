import { beforeEach, describe, it, expect, vi } from "vitest";
vi.mock("server-only", () => ({}));
const mocks = vi.hoisted(() => ({
  getProfile: vi.fn(),
  serverDb: vi.fn(),
  adminDb: vi.fn(),
}));
vi.mock("../src/lib/auth", () => ({ getProfile: mocks.getProfile }));
vi.mock("../src/lib/backend/server", () => ({
  serverDb: mocks.serverDb,
  appOrigin: () => "https://fitness.test",
  adminDb: mocks.adminDb,
}));
import { POST } from "../src/app/api/chat/route";
const query = {
  message: {
    id: "30000000-0000-4000-8000-000000000001",
    role: "user",
    parts: [{ type: "text", text: "¿Cómo hago mi ejercicio de hoy?" }],
  },
};
function request(body: unknown = query, headers: Record<string, string> = {}) {
  return new Request("https://fitness.test/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}
beforeEach(() => {
  vi.clearAllMocks();
  mocks.getProfile.mockResolvedValue({
    id: "a",
    role: "client",
    status: "active",
    timezone: "UTC",
  });
});
describe("Endpoint IA autenticado y fallos sin consumo", () => {
  it("rechaza usuarios sin sesión", async () => {
    mocks.getProfile.mockResolvedValue(null);
    expect((await POST(request())).status).toBe(403);
    expect(mocks.serverDb).not.toHaveBeenCalled();
  });
  it("impide que un entrenador envíe consultas en nombre de un cliente", async () => {
    mocks.getProfile.mockResolvedValue({
      id: "coach",
      role: "coach",
      status: "active",
    });
    expect((await POST(request())).status).toBe(403);
  });
  it("rechaza peticiones de otro origen", async () => {
    expect(
      (await POST(request(query, { Origin: "https://evil.example" }))).status,
    ).toBe(403);
  });
  it("rechaza mensajes con rol o contenido manipulados", async () => {
    expect(
      (
        await POST(
          request({ message: { ...query.message, role: "assistant" } }),
        )
      ).status,
    ).toBe(400);
    expect(mocks.adminDb).not.toHaveBeenCalled();
  });
  it("limita el cuerpo antes de consultar planes o modelos", async () => {
    expect(
      (await POST(request(query, { "Content-Length": "20000" }))).status,
    ).toBe(413);
    expect(mocks.serverDb).not.toHaveBeenCalled();
  });
  it("propaga el límite del asistente y no intenta generar con otro proveedor", async () => {
    const call = vi.fn().mockResolvedValue({ data: null, error: { status: 429, message: "Límite diario. Escribe a Jhon." } });
    mocks.serverDb.mockResolvedValue({ call });
    const response = await POST(request());
    expect(response.status).toBe(429);
    expect(await response.text()).toContain("Escribe a Jhon");
    expect(call).toHaveBeenCalledOnce();
    expect(call).toHaveBeenCalledWith("/assistant", { requestId: query.message.id, question: query.message.parts[0].text });
  });

  it("devuelve solo el texto validado por el Worker", async () => {
    const call = vi.fn().mockResolvedValue({ data: { id: "answer", text: "Sigue tu rutina. Fuente · Rutina vigente" }, error: null });
    mocks.serverDb.mockResolvedValue({ call });
    const response = await POST(request());
    expect(response.status).toBe(200);
    expect(await response.text()).toContain("Fuente · Rutina vigente");
  });
});
