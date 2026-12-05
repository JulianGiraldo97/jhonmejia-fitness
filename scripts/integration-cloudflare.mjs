import fs from "node:fs";
import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";

if (process.env.FITNESS_LIVE_TESTS !== "1")
  throw new Error(
    "Set FITNESS_LIVE_TESTS=1 to enable isolated Cloudflare integration tests.",
  );
const mode = process.env.FITNESS_BACKEND_TEST_ENV || "local";
if (!["local", "staging"].includes(mode))
  throw new Error("Integration tests never run against production.");
const deployments = fs.existsSync("backend/deployments.json")
  ? JSON.parse(fs.readFileSync("backend/deployments.json"))
  : {};
const url =
  mode === "local"
    ? process.env.FITNESS_BACKEND_TEST_URL || "http://127.0.0.1:8787"
    : deployments.staging;
if (mode === "local" && !/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(url))
  throw new Error("Local integration tests only accept loopback URLs.");
if (!url) throw new Error("The staging deployment URL is not configured.");
const secrets = JSON.parse(
  fs.readFileSync(
    process.env.FITNESS_BACKEND_TEST_KEY_FILE ||
      `migration-private/backend-secrets${mode === "local" ? "" : ".staging"}.json`,
  ),
);
const key = secrets.BACKEND_API_KEY;
const users = [],
  clients = [],
  library = [],
  objects = [];
let administrator;
async function api(path, body = {}, token, privileged = false) {
  const response = await fetch(url + path, {
    method: "POST",
    headers: {
      "x-backend-key": key,
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(privileged ? { "x-service-mode": "1" } : {}),
      ...(path.startsWith("/internal/")
        ? { "x-migration-key": secrets.MIGRATION_KEY }
        : {}),
    },
    body: JSON.stringify(body),
  });
  const value = await response.json();
  return { status: response.status, ...value };
}
function ok(result) {
  if (result.error) throw new Error(result.error.message);
  return result.data;
}
async function query(
  token,
  table,
  operation = "select",
  values,
  filters = [],
  privileged = false,
  conflict,
) {
  return api(
    "/query",
    {
      table,
      operation,
      values,
      filters,
      columns: "*",
      order: [],
      offset: 0,
      limit: 1000,
      conflict,
    },
    token,
    privileged,
  );
}
const eq = (column, value) => ({ column, op: "eq", value });
const password = crypto.randomUUID() + crypto.randomUUID(),
  stamp = crypto.randomUUID().slice(0, 8);
async function invite(actor, name, role, coachId) {
  const email = `fitness-${name}-${stamp}@test.invalid`;
  const link = ok(
    await api(
      "/auth/admin-link",
      {
        type: "invite",
        email,
        options: { data: { full_name: `Integration ${name}` } },
      },
      actor,
    ),
  );
  users.push(link.user.id);
  let clientId;
  if (role === "client") {
    const row = ok(
      await query(actor, "clients", "insert", {
        user_id: link.user.id,
        coach_id: coachId,
        email,
        full_name: `Integration ${name}`,
      }),
    )[0];
    clientId = row.id;
    clients.push(clientId);
  }
  ok(
    await query(actor, "invitations", "insert", {
      user_id: link.user.id,
      email,
      created_by: role === "coach" ? administrator.id : coachId,
      client_id: clientId || null,
      intended_role: role,
    }),
  );
  const token = ok(
    await api("/auth/activate", {
      token_hash: link.properties.hashed_token,
      type: "invite",
    }),
  ).token;
  assert.equal(
    (
      await api("/auth/activate", {
        token_hash: link.properties.hashed_token,
        type: "invite",
      })
    ).status,
    401,
  );
  ok(await api("/auth/password", { password }, token));
  const profile = ok(
    await query(
      token,
      "profiles",
      "update",
      { role, status: "active" },
      [eq("id", link.user.id)],
      true,
    ),
  );
  assert.equal(profile.length, 1);
  if (clientId)
    ok(
      await query(
        token,
        "clients",
        "update",
        { status: "active" },
        [eq("id", clientId)],
        true,
      ),
    );
  ok(
    await query(
      token,
      "invitations",
      "update",
      { status: "accepted" },
      [eq("user_id", link.user.id)],
      true,
    ),
  );
  const started = performance.now();
  const session = ok(await api("/auth/login", { email, password }));
  console.log(
    `Password login verified (${Math.round(performance.now() - started)} ms wall time).`,
  );
  return { id: link.user.id, token: session.token, clientId, email };
}
try {
  assert.equal((await fetch(url + "/health")).status, 200);
  assert.equal(
    (await fetch(url + "/query", { method: "POST", body: "{}" })).status,
    401,
  );
  const bootstrap = ok(await api("/internal/bootstrap"));
  const activation = new URL(bootstrap.url);
  const adminToken = ok(
    await api("/auth/activate", {
      token_hash: activation.searchParams.get("token_hash"),
      type: "recovery",
    }),
  ).token;
  const adminUser = ok(await api("/auth/user", {}, adminToken)).user;
  administrator = { id: adminUser.id, token: adminToken };
  assert.equal(ok(await query(adminToken, "profiles"))[0].role, "superadmin");
  const coach = await invite(adminToken, "coach", "coach");
  const otherCoach = await invite(adminToken, "other-coach", "coach");
  const a = await invite(coach.token, "a", "client", coach.id),
    b = await invite(coach.token, "b", "client", coach.id);
  assert.equal(ok(await query(a.token, "clients")).length, 1);
  assert.equal(ok(await query(otherCoach.token, "clients")).length, 0);
  assert.equal((await query(otherCoach.token, "payments", "insert", {client_id:a.clientId,title:"Foreign",amount:1000,due_on:"2026-12-31"})).status,403);
  assert.equal(
    (
      await query(a.token, "profiles", "update", { role: "superadmin" }, [
        eq("id", a.id),
      ])
    ).status,
    403,
  );
  assert.equal((await query(a.token, "user")).status, 400);
  ok(
    await query(a.token, "measurements", "insert", {
      client_id: a.clientId,
      day: "2026-10-01",
      weight: 70,
    }),
  );
  assert.equal(ok(await query(b.token, "measurements")).length, 0);
  assert.equal(
    (
      await query(b.token, "measurements", "insert", {
        client_id: a.clientId,
        day: "2026-10-02",
        weight: 70,
      })
    ).status,
    403,
  );
  ok(
    await query(coach.token, "coach_notes", "insert", {
      client_id: a.clientId,
      author_id: coach.id,
      body: "Private test note",
    }),
  );
  assert.equal(ok(await query(a.token, "coach_notes")).length, 0);
  assert.equal(
    (
      await query(a.token, "check_ins", "insert", {
        client_id: a.clientId,
        day: "2026-10-01",
        energy: 4,
        sleep: 8,
        response: "Forged",
      })
    ).status,
    403,
  );
  const checkIn = ok(
    await query(a.token, "check_ins", "insert", {
      client_id: a.clientId,
      day: "2026-10-01",
      energy: 4,
      sleep: 8,
    }),
  )[0];
  ok(
    await query(
      coach.token,
      "check_ins",
      "update",
      { response: "Good", reviewed_at: new Date().toISOString() },
      [eq("id", checkIn.id)],
    ),
  );
  assert.equal(
    (
      await query(a.token, "check_ins", "update", { comments: "Changed" }, [
        eq("id", checkIn.id),
      ])
    ).status,
    403,
  );
  const data = {
    days: Array.from({ length: 7 }, (_, i) => ({
      day: i + 1,
      title: `Día ${i + 1}`,
      items: [{ id: crypto.randomUUID(), title: "Sentadilla" }],
    })),
  };
  const template = ok(
    await query(coach.token, "library_items", "insert", {
      coach_id: coach.id,
      kind: "training_template",
      title: "Template",
      data,
    }),
  )[0];
  library.push(template.id);
  const academy=ok(await query(coach.token,"library_items","insert",{coach_id:coach.id,kind:"academy",title:"Selected content",published:true,audience:"selected"}))[0];
  library.push(academy.id);
  assert.equal(ok(await query(a.token,"library_items")).some(item=>item.id===academy.id),false);
  ok(await query(coach.token,"academy_assignments","insert",{item_id:academy.id,client_id:a.clientId}));
  assert.equal(ok(await query(a.token,"library_items")).some(item=>item.id===academy.id),true);
  assert.equal(ok(await query(b.token,"library_items")).some(item=>item.id===academy.id),false);
  ok(await query(a.token,"academy_progress","upsert",{client_id:a.clientId,item_id:academy.id,favorite:true,watched:true},[],false,"client_id,item_id"));
  ok(await query(a.token,"academy_progress","upsert",{client_id:a.clientId,item_id:academy.id,favorite:false,watched:true},[],false,"client_id,item_id"));
  assert.equal(ok(await query(a.token,"academy_progress"))[0].favorite,false);
  const plan = ok(
    await api(
      "/commands/assign_plan",
      {
        p_client_id: a.clientId,
        p_kind: "training",
        p_title: "Plan A",
        p_start: "2026-01-01",
        p_end: "2027-12-31",
        p_data: data,
        p_template_id: template.id,
      },
      coach.token,
    ),
  );
  ok(
    await query(
      coach.token,
      "library_items",
      "update",
      { data: { ...data, extra: "independent" } },
      [eq("id", template.id)],
    ),
  );
  assert.equal(ok(await query(a.token, "plans"))[0].data.extra, undefined);
  ok(
    await query(a.token, "activity_logs", "insert", {
      client_id: a.clientId,
      plan_id: plan,
      day: "2026-10-01",
      kind: "workout",
      item_key: "session",
      completed: true,
      data: { sets: [] },
    }),
  );
  ok(
    await api(
      "/commands/assign_plan",
      {
        p_client_id: a.clientId,
        p_kind: "training",
        p_title: "Revision",
        p_start: "2026-12-01",
        p_end: "2027-12-31",
        p_data: data,
        p_replaces_id: plan,
      },
      coach.token,
    ),
  );
  assert.equal(ok(await query(a.token, "activity_logs")).length, 1);
  assert.equal(ok(await query(a.token, "plans")).length, 2);
  assert.equal(
    (await query(coach.token, "plans", "update", { data }, [eq("id", plan)]))
      .status,
    403,
  );
  const payment = ok(
    await query(coach.token, "payments", "insert", {
      client_id: a.clientId,
      title: "Test",
      amount: 180000,
      due_on: "2026-12-31",
    }),
  )[0];
  const objectPath = `${a.clientId}/${crypto.randomUUID()}.pdf`,
    bytes = Buffer.from("%PDF-1.4\n%%EOF");
  objects.push(objectPath);
  const templatePath=`library/${template.id}/${crypto.randomUUID()}.pdf`,planPath=`${a.clientId}/${crypto.randomUUID()}.pdf`;
  objects.push(templatePath,planPath);
  const templateUpload=await fetch(url+`/storage/upload?path=${encodeURIComponent(templatePath)}`,{method:"POST",headers:{"x-backend-key":key,authorization:`Bearer ${coach.token}`,"content-type":"application/pdf"},body:bytes});
  assert.equal(templateUpload.status,200);
  ok(await query(coach.token,"files","insert",{library_id:template.id,uploaded_by:coach.id,path:templatePath,name:"Template.pdf",kind:"pdf"}));
  ok(await api("/storage/copy",{source:templatePath,destination:planPath},coach.token));
  ok(await query(coach.token,"files","insert",{client_id:a.clientId,plan_id:plan,uploaded_by:coach.id,path:planPath,name:"Plan.pdf",kind:"pdf"}));
  const copiedLink=ok(await api("/storage/sign",{path:planPath,expires:60},a.token)).signedUrl;
  assert.deepEqual(Buffer.from(await (await fetch(copiedLink)).arrayBuffer()),bytes);
  const upload = await fetch(
    url + `/storage/upload?path=${encodeURIComponent(objectPath)}`,
    {
      method: "POST",
      headers: {
        "x-backend-key": key,
        authorization: `Bearer ${a.token}`,
        "content-type": "application/pdf",
      },
      body: bytes,
    },
  );
  assert.equal(upload.status, 200);
  ok(
    await query(a.token, "files", "insert", {
      client_id: a.clientId,
      payment_id: payment.id,
      uploaded_by: a.id,
      path: objectPath,
      name: "Test.pdf",
      kind: "receipt",
    }),
  );
  assert.equal(ok(await query(a.token, "payments"))[0].status, "review");
  assert.equal(
    (await api("/storage/sign", { path: objectPath, expires: 60 }, b.token))
      .status,
    403,
  );
  const signed = ok(
    await api("/storage/sign", { path: objectPath, expires: 60 }, a.token),
  ).signedUrl;
  assert.equal((await fetch(signed)).status, 200);
  const bad = new URL(signed);
  bad.searchParams.set("expires", "1");
  assert.equal((await fetch(bad)).status, 403);
  ok(
    await query(
      coach.token,
      "payments",
      "update",
      { status: "paid", paid_at: new Date().toISOString() },
      [eq("id", payment.id)],
    ),
  );
  assert.ok(
    (
      await query(a.token, "files", "insert", {
        client_id: a.clientId,
        payment_id: payment.id,
        uploaded_by: a.id,
        path: `${a.clientId}/other.pdf`,
        name: "Test.pdf",
        kind: "receipt",
      })
    ).error,
  );
  assert.equal(ok(await query(a.token, "payments"))[0].status, "paid");
  const requestId = crypto.randomUUID();
  const conversation = ok(
    await api(
      "/commands/reserve_ai_message",
      {
        p_client_id: a.clientId,
        p_request_id: requestId,
        p_content: "Técnica",
      },
      a.token,
    ),
  );
  assert.equal(
    (
      await api(
        "/commands/reserve_ai_message",
        {
          p_client_id: a.clientId,
          p_request_id: crypto.randomUUID(),
          p_content: "Other",
        },
        b.token,
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await api(
        "/commands/reserve_ai_message",
        {
          p_client_id: a.clientId,
          p_request_id: crypto.randomUUID(),
          p_content: "Concurrent",
        },
        a.token,
      )
    ).status,
    429,
  );
  ok(
    await api(
      "/commands/finish_ai_message",
      {
        p_request_id: requestId,
        p_conversation_id: conversation,
        p_assistant_id: crypto.randomUUID(),
        p_content: "Approved test response",
        p_tokens: 5,
      },
      a.token,
      true,
    ),
  );
  assert.equal(ok(await query(b.token, "ai_messages")).length, 0);
  assert.ok(ok(await query(a.token, "notifications")).length > 0);
  const control = new AbortController();
  const feed = await fetch(url + "/events", {
    headers: { "x-backend-key": key, authorization: `Bearer ${coach.token}` },
    signal: control.signal,
  });
  const reader = feed.body.getReader();
  await reader.read();
  ok(
    await query(a.token, "messages", "insert", {
      client_id: a.clientId,
      sender_id: a.id,
      body: "Realtime test",
    }),
  );
  const update = await reader.read();
  control.abort();
  assert.match(new TextDecoder().decode(update.value), /data:/);
  assert.equal(ok(await query(b.token, "messages")).length, 0);
  ok(await api("/storage/remove", { paths: [objectPath] }, a.token));
  ok(await api("/auth/logout", {}, a.token));
  assert.equal((await query(a.token, "clients")).status, 401);
  console.log(
    "Cloudflare integration passed: real Worker/D1/R2, invitations, password login, roles, ownership, reviews, plan snapshots/history, private files, manual payments, IA concurrency and event updates.",
  );
} finally {
  if (administrator) {
    if (objects.length)
      ok(
        await api(
          "/storage/remove",
          { paths: objects },
          administrator.token,
          true,
        ),
      );
    for (const client of clients)
      ok(
        await query(
          administrator.token,
          "clients",
          "delete",
          undefined,
          [eq("id", client)],
          true,
        ),
      );
    for (const item of library)
      ok(
        await query(
          administrator.token,
          "library_items",
          "delete",
          undefined,
          [eq("id", item)],
          true,
        ),
      );
    for (const user of users.reverse())
      ok(
        await api(
          "/auth/admin-delete",
          { user_id: user },
          administrator.token,
          true,
        ),
      );
  }
  console.log("Temporary test accounts and records cleaned up.");
}
