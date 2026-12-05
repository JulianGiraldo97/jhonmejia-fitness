import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
const resources = JSON.parse(fs.readFileSync("backend/resources.json"));
const local = process.argv.includes("--local"),
  environment =
    local || process.argv.includes("--staging") ? "staging" : "production";
console.log(
  `Applying migrations to ${local ? "local development" : environment}: ${resources[environment].databaseName}`,
);
execFileSync(
  process.execPath,
  [
    path.resolve("node_modules/cf/bin/cf"),
    "d1",
    "migrations",
    "apply",
    resources[environment].databaseId,
    "--dir",
    "migrations",
    ...(local ? ["--local"] : []),
  ],
  {
    cwd: path.resolve("backend"),
    env: { ...process.env, CLOUDFLARE_ACCOUNT_ID: resources.accountId },
    stdio: "inherit",
  },
);
