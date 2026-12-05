import { beforeAll, afterAll, describe, it, expect } from "vitest";
import { database, seed, asUser, ids } from "./database";
import type { PGlite } from "@electric-sql/pglite";
let db: PGlite;
beforeAll(async () => {
  db = await database();
  await seed(db);
}, 30000);
afterAll(async () => {
  await db?.close();
});
describe("PostgreSQL, permisos y persistencia", () => {
  it("nunca acepta el rol enviado en metadata de registro", async () => {
    expect(
      (
        await db.query<{ role: string }>(
          "select role from profiles where id=$1",
          [ids.a],
        )
      ).rows[0].role,
    ).toBe("client");
  });
  it("aísla clientes y entrenadores, y permite el acceso global autorizado", async () => {
    expect(
      (await asUser(db, ids.a, "select id from clients")).rows,
    ).toHaveLength(1);
    expect(
      (await asUser(db, ids.coach, "select id from clients")).rows,
    ).toHaveLength(2);
    expect(
      (await asUser(db, ids.coach2, "select id from clients")).rows,
    ).toHaveLength(1);
    expect(
      (await asUser(db, ids.owner, "select id from clients")).rows,
    ).toHaveLength(3);
    await expect(
      asUser(db, ids.a, "update profiles set role='superadmin' where id=$1", [
        ids.a,
      ]),
    ).rejects.toThrow();
    await expect(
      asUser(db, ids.a, "update clients set coach_id=$1 where id=$2", [
        ids.coach2,
        ids.ca,
      ]),
    ).rejects.toThrow();
  });
  it("impide leer y escribir medidas de otro asesorado", async () => {
    await asUser(
      db,
      ids.a,
      "insert into measurements(client_id,day,weight) values($1,$2,70)",
      [ids.ca, "2026-10-01"],
    );
    expect(
      (await asUser(db, ids.b, "select * from measurements")).rows,
    ).toHaveLength(0);
    await expect(
      asUser(
        db,
        ids.b,
        "insert into measurements(client_id,day,weight) values($1,$2,70)",
        [ids.ca, "2026-10-02"],
      ),
    ).rejects.toThrow();
  });
  it("protege notas privadas, cobros y mensajes del entrenador", async () => {
    await asUser(
      db,
      ids.coach,
      "insert into coach_notes(client_id,author_id,body) values($1,$2,$3)",
      [ids.ca, ids.coach, "Nota privada"],
    );
    expect(
      (await asUser(db, ids.a, "select * from coach_notes")).rows,
    ).toHaveLength(0);
    await expect(
      asUser(
        db,
        ids.a,
        "insert into payments(client_id,title,amount,due_on,status) values($1,'Plan',100,'2026-10-01','paid')",
        [ids.ca],
      ),
    ).rejects.toThrow();
    await expect(
      asUser(
        db,
        ids.a,
        "insert into messages(client_id,sender_id,body) values($1,$2,$3)",
        [ids.ca, ids.coach, "Suplantación"],
      ),
    ).rejects.toThrow();
    await asUser(
      db,
      ids.a,
      "insert into messages(client_id,sender_id,body) values($1,$2,$3)",
      [ids.ca, ids.a, "Mi consulta"],
    );
    expect(
      (await asUser(db, ids.b, "select * from messages")).rows,
    ).toHaveLength(0);
  });
  it("el bucket es privado y aplica aislamiento incluso con rutas conocidas", async () => {
    expect(
      (
        await db.query<{ public: boolean }>(
          "select public from storage.buckets",
        )
      ).rows[0].public,
    ).toBe(false);
    await asUser(
      db,
      ids.a,
      "insert into storage.objects(bucket_id,name,owner_id) values('coach-private',$1,$2)",
      [`${ids.ca}/foto.webp`, ids.a],
    );
    expect(
      (await asUser(db, ids.b, "select * from storage.objects")).rows,
    ).toHaveLength(0);
    await expect(
      asUser(
        db,
        ids.b,
        "insert into storage.objects(bucket_id,name,owner_id) values('coach-private',$1,$2)",
        [`${ids.ca}/intruso.webp`, ids.b],
      ),
    ).rejects.toThrow();
  });
  it("protege los campos de revisión y el historial revisado", async () => {
    await expect(
      asUser(
        db,
        ids.a,
        "insert into check_ins(client_id,day,energy,sleep,response) values($1,'2026-10-01',4,8,'Aprobado')",
        [ids.ca],
      ),
    ).rejects.toThrow();
    await asUser(
      db,
      ids.a,
      "insert into check_ins(client_id,day,energy,sleep) values($1,'2026-10-01',4,8)",
      [ids.ca],
    );
    await asUser(
      db,
      ids.coach,
      "update check_ins set response='Muy bien',reviewed_at=now() where client_id=$1",
      [ids.ca],
    );
    await expect(
      asUser(
        db,
        ids.a,
        "update check_ins set comments='Cambiado' where client_id=$1",
        [ids.ca],
      ),
    ).rejects.toThrow();
    await expect(
      asUser(
        db,
        ids.a,
        "insert into support_tickets(client_id,title,body,status) values($1,'Ayuda','Duda','closed')",
        [ids.ca],
      ),
    ).rejects.toThrow();
  });
  it("reserva cuota de IA, impide concurrencia, duplicados y finalizaciones del cliente", async () => {
    const id = "30000000-0000-4000-8000-000000000001";
    await expect(
      asUser(db, ids.a, "select reserve_ai_message($1,$2,$3)", [
        ids.cb,
        id,
        "Consulta ajena",
      ]),
    ).rejects.toThrow();
    await asUser(db, ids.a, "select reserve_ai_message($1,$2,$3)", [
      ids.ca,
      id,
      "¿Cómo hago una sentadilla?",
    ]);
    await expect(
      asUser(db, ids.a, "select reserve_ai_message($1,$2,$3)", [
        ids.ca,
        id,
        "Duplicado",
      ]),
    ).rejects.toThrow("Duplicate");
    await expect(
      asUser(db, ids.a, "select reserve_ai_message($1,$2,$3)", [
        ids.ca,
        crypto.randomUUID(),
        "Concurrente",
      ]),
    ).rejects.toThrow("already running");
    expect(
      (await asUser(db, ids.b, "select * from ai_messages")).rows,
    ).toHaveLength(0);
    await expect(
      asUser(db, ids.a, "select finish_ai_message($1,$2,$3,$4,1)", [
        id,
        id,
        id,
        "Falsa respuesta",
      ]),
    ).rejects.toThrow();
    await db.exec(
      `update ai_messages set status='failed'; update app_settings set ai_daily_limit=1;`,
    );
    await expect(
      asUser(db, ids.a, "select reserve_ai_message($1,$2,$3)", [
        ids.ca,
        crypto.randomUUID(),
        "Exceso",
      ]),
    ).rejects.toThrow("Daily");
  });
});
describe("Versionado, academia y pagos manuales", () => {
  it("asigna copias independientes, conserva cargas y protege snapshots", async () => {
    const data = {
      days: Array.from({ length: 7 }, (_, i) => ({
        day: i + 1,
        title: "Día",
        items: [{ id: "squat", title: "Sentadilla", sets: 3 }],
      })),
    };
    const template = "40000000-0000-4000-8000-000000000001";
    await asUser(
      db,
      ids.coach,
      "insert into library_items(id,coach_id,kind,title,data) values($1,$2,'training_template','Plantilla',$3)",
      [template, ids.coach, JSON.stringify(data)],
    );
    const assigned = await asUser(
      db,
      ids.coach,
      "select assign_plan($1,$2,$3,$4,$5,$6,$7) id",
      [
        ids.ca,
        "training",
        "Versión 1",
        "2026-10-01",
        "2026-10-31",
        JSON.stringify(data),
        template,
      ],
    );
    const first = (assigned.rows[0] as { id: string }).id;
    await asUser(
      db,
      ids.a,
      "insert into activity_logs(client_id,plan_id,day,kind,item_key,completed,data) values($1,$2,'2026-10-01','workout','session',true,$3)",
      [
        ids.ca,
        first,
        JSON.stringify({
          sets: [{ item_id: "squat", set: 1, weight: 50, reps: 10 }],
        }),
      ],
    );
    await asUser(
      db,
      ids.coach,
      "update library_items set title='Cambiada',data='{}' where id=$1",
      [template],
    );
    expect(
      (await asUser(db, ids.a, "select data from plans where id=$1", [first]))
        .rows[0],
    ).toEqual({ data });
    await asUser(db, ids.coach, "select assign_plan($1,$2,$3,$4,$5,$6,$7,$8)", [
      ids.ca,
      "training",
      "Versión 2",
      "2026-10-05",
      "2026-10-31",
      JSON.stringify(data),
      template,
      first,
    ]);
    expect(
      (
        await asUser(
          db,
          ids.a,
          "select superseded_on::text from plans where id=$1",
          [first],
        )
      ).rows[0],
    ).toEqual({ superseded_on: "2026-10-05" });
    expect(
      (
        await asUser(
          db,
          ids.a,
          "select * from activity_logs where plan_id=$1",
          [first],
        )
      ).rows,
    ).toHaveLength(1);
    await expect(
      asUser(db, ids.coach, "update plans set data='{}' where id=$1", [first]),
    ).rejects.toThrow("snapshot");
    await expect(
      asUser(db, ids.a, "select assign_plan($1,$2,$3,$4,$5,$6)", [
        ids.ca,
        "training",
        "Autoplan",
        "2026-10-05",
        "2026-10-31",
        JSON.stringify(data),
      ]),
    ).rejects.toThrow();
  });
  it("restringe academia seleccionada y borradores", async () => {
    const academy = "40000000-0000-4000-8000-000000000002";
    await asUser(
      db,
      ids.coach,
      "insert into library_items(id,coach_id,kind,title,published,audience) values($1,$2,'academy','Técnica',true,'selected')",
      [academy, ids.coach],
    );
    await asUser(
      db,
      ids.coach,
      "insert into academy_assignments(item_id,client_id) values($1,$2)",
      [academy, ids.ca],
    );
    expect(
      (
        await asUser(db, ids.a, "select id from library_items where id=$1", [
          academy,
        ])
      ).rows,
    ).toHaveLength(1);
    expect(
      (
        await asUser(db, ids.b, "select id from library_items where id=$1", [
          academy,
        ])
      ).rows,
    ).toHaveLength(0);
    await asUser(
      db,
      ids.coach,
      "update library_items set published=false where id=$1",
      [academy],
    );
    expect(
      (
        await asUser(db, ids.a, "select id from library_items where id=$1", [
          academy,
        ])
      ).rows,
    ).toHaveLength(0);
  });
  it("solo permite al entrenador confirmar y no reabre cobros pagados", async () => {
    const payment = "40000000-0000-4000-8000-000000000003";
    await asUser(
      db,
      ids.coach,
      "insert into payments(id,client_id,title,amount,due_on) values($1,$2,'Integral',320000,'2026-10-01')",
      [payment, ids.ca],
    );
    await asUser(
      db,
      ids.a,
      "insert into files(client_id,payment_id,uploaded_by,path,name,kind) values($1,$2,$3,$4,'Comprobante','receipt')",
      [ids.ca, payment, ids.a, `${ids.ca}/receipt.pdf`],
    );
    expect(
      (
        await asUser(db, ids.a, "select status from payments where id=$1", [
          payment,
        ])
      ).rows[0],
    ).toEqual({ status: "review" });
    expect(
      (
        await asUser(
          db,
          ids.a,
          "update payments set status='paid' where id=$1 returning id",
          [payment],
        )
      ).rows,
    ).toHaveLength(0);
    await asUser(
      db,
      ids.coach,
      "update payments set status='paid',paid_at=now() where id=$1",
      [payment],
    );
    await expect(
      asUser(
        db,
        ids.a,
        "insert into files(client_id,payment_id,uploaded_by,path,name,kind) values($1,$2,$3,$4,'Otro comprobante','receipt')",
        [ids.ca, payment, ids.a, `${ids.ca}/receipt2.pdf`],
      ),
    ).rejects.toThrow("does not accept");
  });
  it("genera notificaciones con destinatarios derivados y las aísla", async () => {
    expect(
      (await asUser(db, ids.coach, "select id from notifications")).rows.length,
    ).toBeGreaterThan(0);
    expect(
      (await asUser(db, ids.b, "select id from notifications")).rows,
    ).toHaveLength(0);
    await expect(
      asUser(
        db,
        ids.a,
        "insert into notifications(user_id,title) values($1,'Falsa')",
        [ids.b],
      ),
    ).rejects.toThrow();
  });
  it("bloquea inmediatamente a usuarios pausados en RLS", async () => {
    await db.query("update profiles set status='paused' where id=$1", [ids.a]);
    expect((await asUser(db, ids.a, "select * from plans")).rows).toHaveLength(
      0,
    );
    expect(
      (await asUser(db, ids.a, "select * from storage.objects")).rows,
    ).toHaveLength(0);
    await db.query("update profiles set status='active' where id=$1", [ids.a]);
  });
});
