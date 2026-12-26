import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { contrast } from "../src/lib/contrast";

const css = readFileSync("src/styles/tokens.css", "utf8");
const token = Object.fromEntries(
  [...css.matchAll(/--color-([\w-]+): (#[0-9a-f]{6});/g)].map((match) => [match[1]!, match[2]!]),
);

test.each([
  ["ink", "white"],
  ["ink", "cool"],
  ["ink", "orange"],
  ["soft", "white"],
  ["soft", "cool"],
  ["orange-word", "white"],
  ["orange-word", "cool"],
  ["red", "white"],
  ["red", "cool"],
  ["green", "white"],
  ["green", "cool"],
  ["white", "ink"],
])("%s on %s can be read", (text, ground) =>
  expect(contrast(token[text]!, token[ground]!)).toBeGreaterThanOrEqual(4.5),
);

test("a field's edge can be seen", () =>
  expect(contrast(token.field!, token.white!)).toBeGreaterThanOrEqual(3));

test("colour values are written in one file only", () => {
  const files = (readdirSync("src", { recursive: true }) as string[]).filter(
    (file) =>
      /\.(tsx|css)$/.test(file) && !file.endsWith("tokens.css") && !file.endsWith("app/layout.tsx"),
  );
  const found = files.filter((file) =>
    /#[0-9a-f]{3,8}\b/i.test(readFileSync(join("src", file), "utf8")),
  );
  expect(found).toEqual([]);
});
