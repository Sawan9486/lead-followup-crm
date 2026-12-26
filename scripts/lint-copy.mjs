// Fails when interface text or sample results use stock marketing phrases or placeholder names.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const banned = [
  "supercharge",
  "unlock the power",
  "unlock insights",
  "seamless",
  "revolutioni[sz]e",
  "elevate",
  "next-level",
  "effortless",
  "game-changer",
  "in today's fast-paced world",
  "ai-powered",
  "ai magic",
  "99\\.9\\s?%",
  "10x faster",
  "lorem ipsum",
  "acme",
  "john doe",
  "company name",
  "magic",
].map((phrase) => new RegExp(`(?<![\\w-])${phrase}`, "i"));
const emoji = /\p{Extended_Pictographic}/u;

function* walk(path) {
  if (statSync(path).isDirectory())
    for (const name of readdirSync(path)) yield* walk(join(path, name));
  else if (/\.(tsx?|json|css|html|md)$/.test(path)) yield path;
}

const roots = process.argv.length > 2 ? process.argv.slice(2) : ["src", "fixtures/ai"];
const problems = [];
for (const root of roots)
  for (const file of walk(root))
    readFileSync(file, "utf8")
      .split("\n")
      .forEach((line, i) => {
        // The sign-in library's own name for a link sent by email.
        const text = line.replace(/magicLink(Client)?|magic-link/g, "");
        const hit = banned.find((phrase) => phrase.test(text));
        if (hit) problems.push(`${file}:${i + 1}: ${hit.source}`);
        else if (emoji.test(text)) problems.push(`${file}:${i + 1}: emoji`);
      });

if (problems.length > 0) {
  console.error(`lint:copy found ${problems.length} problem(s):\n${problems.join("\n")}`);
  process.exit(1);
}
console.log("lint:copy: clean.");
