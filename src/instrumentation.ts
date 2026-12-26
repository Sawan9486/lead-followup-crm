/** Runs once when the server starts: with a setting missing or unsafe, it doesn't start. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { getEnv } = await import("./lib/env");
  getEnv();
}
