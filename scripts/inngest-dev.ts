import { spawn } from "node:child_process";

/** The queue on this machine, for development. Its page is on http://127.0.0.1:8288 */
const app = process.env.APP_URL ?? "http://127.0.0.1:3300";
const port = process.env.INNGEST_PORT ?? "8288";
const queue = spawn(
  "node_modules/inngest-cli/bin/inngest",
  ["dev", "--no-discovery", "-u", `${app}/api/inngest`, "-p", port, "--host", "127.0.0.1"],
  { stdio: "inherit", env: { ...process.env, DO_NOT_TRACK: "1" } },
);
for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => queue.kill(signal));
queue.on("exit", (code) => process.exit(code ?? 0));
