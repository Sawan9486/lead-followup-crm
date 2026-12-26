import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const resolve = { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } };

export default defineConfig({
  test: {
    projects: [
      {
        resolve,
        test: {
          name: "unit",
          include: ["src/**/*.test.ts", "tests/*.test.ts", "scripts/*.test.ts"],
        },
      },
      {
        resolve,
        test: {
          name: "integration",
          include: ["tests/integration/**/*.test.ts"],
          globalSetup: "tests/integration/database.ts",
          setupFiles: "tests/integration/setup.ts",
          // They share one database.
          fileParallelism: false,
          // So that it sees the cookies a test gives it.
          server: { deps: { inline: ["better-auth"] } },
        },
      },
    ],
  },
});
