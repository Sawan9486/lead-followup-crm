// Searches tracked files, file names and commit messages for words that must not be published.
// The word list lives outside this repository on purpose; nothing here says what is in it.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const listPath = process.env.PUBLIC_WORDS ?? join(homedir(), "public-words.txt");
if (!existsSync(listPath)) {
  console.error("check:public: word list not found. Set PUBLIC_WORDS to its path.");
  process.exit(2);
}
const words = readFileSync(listPath, "utf8")
  .split("\n")
  .map((line) => line.trim())
  .filter((line) => line && !line.startsWith("#"))
  .map((line) => new RegExp(line, "i"));

// The app can score requests with the Claude API, so the product names are allowed in files.
// Commit messages get no exceptions.
const allowedInFiles = [
  /@anthropic-ai\/sdk/g,
  /\bANTHROPIC_(API_KEY|MODEL|AUTH_TOKEN|BASE_URL|LOG)\b/g,
  /\banthropic-beta\b/g,
  /\bapi\.anthropic\.com\b/g,
  /\bclaude-(opus|sonnet|haiku)-\d(-\d)?\b/g,
  /\bClaude\b(?! Code)/g,
  /\bAnthropic\b/g,
  /(["'])anthropic\1/g, // the service's name in the log of outside calls
  /@traceloop\/instrumentation-anthropic/g, // comes with the queue's library
  // The budget a homeowner picks in the form.
  /\b(budgets?|budget_below_minimum)\b/gi,
  /^CLAUDE\.md$/g, // the ignore line in .gitignore
];
// Fictional addresses, also below example.com, and the mail service's own test sender are fine.
const email =
  /[a-z0-9._%+-]+@(?!resend\.dev\b)(?!([a-z0-9-]+\.)*example\.(com|org)\b)[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}\b/i;
const machinePath = /\/(home|Users)\/[a-z]/;

const git = (...args) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 1 << 28 });
const problems = [];

function check(where, text, allow) {
  let left = text;
  // This file has to name the phrases it allows.
  const self = where.startsWith("scripts/check-public.mjs:");
  for (const phrase of allow) left = left.replace(phrase, "");
  if (!self && words.some((word) => word.test(left))) problems.push(`${where}: listed word`);
  if (machinePath.test(left)) problems.push(`${where}: machine path`);
  // Font licences carry their authors' addresses and must be shipped unchanged.
  if (/-OFL\.txt:/.test(where)) return;
  // The lock file repeats what package authors say about their own old versions.
  if (/^pnpm-lock\.yaml:/.test(where) && /^\s+deprecated: /.test(left)) return;
  // Package names such as "@scope/name@1.2.3" are not addresses.
  if (email.test(left.replace(/@?[\w./-]+@\d[\w.-]*/g, "")))
    problems.push(`${where}: email address`);
}

// Tracked and staged files, plus new files that are not ignored: what the next commit could hold.
const files = git("ls-files", "-z", "--cached", "--others", "--exclude-standard")
  .split("\0")
  .filter((file) => file && existsSync(file));
for (const file of files) {
  check(`file name ${file}`, file, []);
  const bytes = readFileSync(file);
  if (bytes.subarray(0, 8000).includes(0)) continue; // binary
  bytes
    .toString("utf8")
    .split("\n")
    .forEach((line, i) => check(`${file}:${i + 1}`, line, allowedInFiles));
}

for (const entry of git("log", "--all", "--format=%h%x00%B%x01").split("\x01")) {
  const [hash, message] = entry.trim().split("\0");
  if (message) check(`commit ${hash}`, message, []);
}

// As a commit-msg hook: --message <file> also checks the message being written.
const messageAt = process.argv.indexOf("--message");
if (messageAt > 0) {
  const message = readFileSync(process.argv[messageAt + 1], "utf8").replace(/^#.*$/gm, "");
  check("this commit message", message, []);
}

if (problems.length > 0) {
  console.error(`check:public found ${problems.length} problem(s):\n${problems.join("\n")}`);
  process.exit(1);
}
console.log(`check:public: ${files.length} files and the history are clean.`);
