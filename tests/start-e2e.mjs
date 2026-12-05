import {
  mkdirSync,
  copyFileSync,
  rmSync,
  existsSync,
  readFileSync,
} from "node:fs";
import { spawn } from "node:child_process";
const folder = "src/app/qa-preview";
if (existsSync(folder)) {
  if (
    !readFileSync(`${folder}/page.tsx`, "utf8").includes(
      "Installed temporarily by start-e2e.mjs",
    )
  )
    throw new Error("Unexpected preview directory.");
  rmSync(folder, { recursive: true });
}
mkdirSync(folder);
copyFileSync("tests/preview-page.tsx", `${folder}/page.tsx`);
const child = spawn(
  process.execPath,
  ["node_modules/@playwright/test/cli.js", "test", ...process.argv.slice(2)],
  { stdio: "inherit", env: process.env },
);
const cleanup = () => {
  rmSync(folder, { recursive: true, force: true });
  rmSync(".next/dev/types", { recursive: true, force: true });
};
process.on("SIGTERM", () => child.kill("SIGTERM"));
process.on("SIGINT", () => child.kill("SIGINT"));
process.on("exit", cleanup);
child.on("exit", (code) => {
  cleanup();
  process.exit(code || 0);
});
