import fs from "node:fs";
import path from "node:path";
import { spawn, execFileSync } from "node:child_process";

const root = process.cwd(),
  cf = path.join(root, "node_modules/cf/bin/cf"),
  backend = path.join(root, "backend");
const stamp = crypto.randomUUID().slice(0, 8),
  directory = path.join(backend, ".cloudflare", `test-${stamp}`);
const databaseId = crypto.randomUUID(),
  port = 8877;
const [mode, ...testArgs] = process.argv.slice(2);
const testRoles = mode === "--roles";
const appOrigin = testRoles ? "http://localhost:3302" : "http://localhost:3300";
const backendOrigin = `http://127.0.0.1:${port}`;
let server,
  runner,
  output = "";
function stop() {
  if (runner && runner.exitCode === null) runner.kill("SIGTERM");
  else if (server?.pid && server.exitCode === null && server.signalCode === null) {
    server.kill("SIGTERM");
  }
}
process.once("SIGINT", stop);
process.once("SIGTERM", stop);
fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
try {
  const secrets = Object.fromEntries(
    ["BACKEND_API_KEY", "AUTH_SECRET", "FILE_SIGNING_KEY", "MIGRATION_KEY"].map(
      (k) => [k, crypto.randomUUID() + crypto.randomUUID()],
    ),
  );
  secrets.EMAIL_API_KEY = "";
  const keyFile = path.join(directory, "keys.json");
  fs.writeFileSync(keyFile, JSON.stringify(secrets), { mode: 0o600 });
  fs.writeFileSync(
    path.join(directory, ".dev.vars"),
    Object.entries(secrets)
      .map(([k, v]) => `${k}=${v}`)
      .join("\n"),
    { mode: 0o600 },
  );
  fs.writeFileSync(
    path.join(directory, "package.json"),
    JSON.stringify({
      name: `fitness-coach-test-${stamp}`,
      type: "module",
      private: true,
      devDependencies: {
        "@cloudflare/vite-plugin": "2.0.0-rc.9",
        vite: "8.4.1",
      },
    }),
  );
  fs.symlinkSync(
    path.join(root, "node_modules"),
    path.join(directory, "node_modules"),
    "dir",
  );
  fs.copyFileSync(
    path.join(root, "package-lock.json"),
    path.join(directory, "package-lock.json"),
  );
  fs.writeFileSync(
    path.join(directory, "cloudflare.config.ts"),
    `import {bindings,defineConfig} from 'cf/config';export default defineConfig({worker:{name:'fitness-coach-test-${stamp}',entrypoint:${JSON.stringify(path.join(root, "tests/coaching-worker.mjs"))},compatibilityDate:'2026-12-05',compatibilityFlags:['nodejs_compat'],env:{DB:bindings.d1({id:'${databaseId}',name:'fitness-test-${stamp}',dev:{remote:false}}),FILES:bindings.r2({name:'fitness-test-${stamp}',dev:{remote:false}}),APP_ORIGIN:bindings.text('${appOrigin}'),MIGRATION_ENABLED:bindings.text('true'),EMAIL_FROM:bindings.text(''),BACKEND_API_KEY:bindings.secret(),AUTH_SECRET:bindings.secret(),FILE_SIGNING_KEY:bindings.secret(),MIGRATION_KEY:bindings.secret(),EMAIL_API_KEY:bindings.secret()},observability:{enabled:true,redactQueryString:true,traces:{enabled:true}}}});`,
  );
  fs.writeFileSync(
    path.join(directory, "vite.config.ts"),
    `import{defineConfig}from'vite';import{cloudflare}from'@cloudflare/vite-plugin';export default defineConfig({plugins:[cloudflare()],server:{host:'127.0.0.1',port:${port},strictPort:true}});`,
  );
  execFileSync(
    process.execPath,
    [
      cf,
      "d1",
      "migrations",
      "apply",
      databaseId,
      "--local",
      "--dir",
      path.join(backend, "migrations"),
    ],
    { cwd: directory, stdio: ["ignore", "pipe", "pipe"] },
  );
  server = spawn(process.execPath, [cf, "dev"], {
    cwd: directory,
    detached: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  server.stdout.on("data", (chunk) => {
    output = (output + chunk).slice(-20000);
  });
  server.stderr.on("data", (chunk) => {
    output = (output + chunk).slice(-20000);
  });
  const deadline = Date.now() + 45000;
  for (;;) {
    try {
      if ((await fetch(`${backendOrigin}/health`)).ok) break;
    } catch {}
    if (Date.now() > deadline || server.exitCode !== null)
      throw new Error("The isolated local Worker could not start.");
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  console.log(
    "Running integration against isolated local workerd, D1 and R2; remote bindings are disabled.",
  );
  const args = testRoles
    ? ["node_modules/@playwright/test/cli.js", "test", "--config=playwright.roles.config.ts", ...testArgs]
    : ["scripts/integration-cloudflare.mjs"];
  const env = testRoles
    ? {
        FITNESS_APP_ORIGIN: appOrigin,
        NEXT_PUBLIC_APP_URL: appOrigin,
        CLOUDFLARE_BACKEND_URL: backendOrigin,
        CLOUDFLARE_BACKEND_KEY: secrets.BACKEND_API_KEY,
        FITNESS_E2E_ROLE_KEY_FILE: keyFile,
        NEXT_TELEMETRY_DISABLED: "1",
      }
    : {
        FITNESS_LIVE_TESTS: "1",
        FITNESS_BACKEND_TEST_ENV: "local",
        FITNESS_BACKEND_TEST_URL: backendOrigin,
        FITNESS_BACKEND_TEST_KEY_FILE: keyFile,
      };
  process.exitCode = await new Promise((resolve, reject) => {
    runner = spawn(process.execPath, args, {
      cwd: root,
      env: { ...process.env, ...env },
      stdio: "inherit",
    });
    runner.once("error", reject);
    runner.once("close", (code) => resolve(code ?? 1));
  });
} catch (error) {
  console.error(error.message);
  console.error(output.slice(-2000));
  process.exitCode = 1;
} finally {
  if (server?.pid) {
    try {
      process.kill(-server.pid, "SIGTERM");
    } catch {}
    await new Promise((resolve) => {
      if (server.exitCode !== null || server.signalCode !== null) return resolve();
      server.once("close", resolve);
      setTimeout(resolve, 3000);
    });
  }
  fs.rmSync(directory, { recursive: true, force: true });
}
