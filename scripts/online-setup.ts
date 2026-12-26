// pnpm online:setup : gets the free online database ready and writes .local/vercel.env, the
// settings to import into Vercel. Keys are typed or pasted into hidden prompts: they are never
// shown, and never part of a command. With --only-ask it calls no service.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { parseEnv as parseFile } from "node:util";
import { Redis } from "@upstash/redis";
import { parseEnv } from "../src/lib/env.ts";
import { directUrl, onlineEnv, problemWith, tidy, type Answers } from "./online-env.ts";

const FILE = ".local/vercel.env";

/** What was typed before, so that a second run only needs Enter. */
const MEMORY = ".local/online-answers.env";

interface Question {
  key: keyof Answers;
  name: string;
  /** Where to find it, in the words of the page it is on. */
  where: string;
  hidden: boolean;
}
/** In the order in which the README makes the accounts. */
const QUESTIONS: Question[] = [
  {
    key: "appUrl",
    name: "Address of the app",
    where: "vercel.com, your project, Domains. It looks like https://name.vercel.app",
    hidden: false,
  },
  {
    key: "databaseUrl",
    name: "Neon connection string",
    where: "console.neon.tech, your project, Connect. Leave Connection pooling on, then copy",
    hidden: true,
  },
  {
    key: "redisUrl",
    name: "Upstash REST URL",
    where: "console.upstash.com/redis, your database, Connect, REST: UPSTASH_REDIS_REST_URL",
    hidden: true,
  },
  {
    key: "redisToken",
    name: "Upstash REST token",
    where: "the same place: UPSTASH_REDIS_REST_TOKEN, not the read-only one",
    hidden: true,
  },
  {
    key: "hubspotToken",
    name: "HubSpot service key",
    where: "HubSpot, Development, Keys, Service keys, your key, Show, Copy",
    hidden: true,
  },
  {
    key: "hubspotPortal",
    name: "HubSpot account number (Enter for none)",
    where: "the number in HubSpot's address bar. It is only for links to the deals",
    hidden: false,
  },
  {
    key: "resendKey",
    name: "Resend API key",
    where: "resend.com/api-keys. It is shown only once, when you make it",
    hidden: true,
  },
  {
    key: "ownerEmail",
    name: "The owner's email address",
    where: "the address you use at Resend. Sign-in links and alerts go there",
    hidden: false,
  },
  {
    key: "queueEventKey",
    name: "Inngest event key",
    where: "app.inngest.com, environment Production, Event Keys",
    hidden: true,
  },
  {
    key: "queueSigningKey",
    name: "Inngest signing key",
    where: "app.inngest.com/env/production/manage/signing-key",
    hidden: true,
  },
];

/** Only the person who runs this can read the file. */
function keep(file: string, values: Record<string, string>) {
  mkdirSync(".local", { recursive: true, mode: 0o700 });
  const lines = Object.entries(values).map(([name, value]) => `${name}=${JSON.stringify(value)}`);
  writeFileSync(file, `${lines.join("\n")}\n`, { mode: 0o600 });
}
const read = (file: string) => (existsSync(file) ? parseFile(readFileSync(file, "utf8")) : {});

class Cancelled extends Error {}

/** Reads one line. Hidden ones show nothing, not even how long they are. */
function ask(label: string, hidden: boolean): Promise<string> {
  const { stdin, stdout } = process;
  stdout.write(label);
  stdin.setRawMode(true);
  stdin.setEncoding("utf8");
  stdin.resume();
  return new Promise((resolve, reject) => {
    let value = "";
    const finish = () => {
      stdin.off("data", type);
      stdin.setRawMode(false);
      stdin.pause();
      stdout.write("\n");
    };
    function type(chunk: string) {
      // Arrow keys and the like send several signs that start with Escape.
      if (chunk.startsWith("\u001b")) return;
      for (const letter of chunk) {
        if (letter === "\r" || letter === "\n") {
          finish();
          return resolve(value.trim());
        }
        if (letter === "\u0003" || letter === "\u0004") {
          finish();
          return reject(new Cancelled());
        }
        if (letter === "\u007f" || letter === "\b") {
          if (value && !hidden) stdout.write("\b \b");
          value = value.slice(0, -1);
        } else if (letter >= " ") {
          value += letter;
          if (!hidden) stdout.write(letter);
        }
      }
    }
    stdin.on("data", type);
  });
}

async function answer({ key, name, where, hidden }: Question, count: string, old?: string) {
  console.log(`\n${count} ${name}\n   Find it: ${where}`);
  const label = `   ${hidden ? "Paste it (nothing will show)" : "Type it"}${old ? ", or Enter to keep the one from last time" : ""}: `;
  for (;;) {
    const typed = tidy(await ask(label, hidden));
    const value = typed === "" && old ? old : typed;
    const problem = problemWith(key, value);
    if (!problem) {
      console.log(value === "" ? "   Left out." : value === old ? "   Kept." : "   Looks right.");
      return value;
    }
    console.log(`   ${problem}`);
  }
}

if (!process.stdin.isTTY || !process.stdout.isTTY) {
  console.error("Run this yourself in a terminal, so that the keys stay hidden.");
  process.exit(2);
}
/** Only collects and checks the values. No service is called and nothing is made. */
const onlyAsk = process.argv.includes("--only-ask");

try {
  console.log("One value at a time, Enter after each. Ctrl-C stops, and what you gave stays.");
  const before = read(MEMORY);
  const answers = {} as Answers;
  for (const [index, question] of QUESTIONS.entries()) {
    const { key } = question;
    answers[key] = await answer(question, `${index + 1} of ${QUESTIONS.length}.`, before[key]);
    keep(MEMORY, { ...before, ...answers } as Record<string, string>);
  }
  const settings = onlineEnv(answers, read(FILE));
  parseEnv({ ...settings, NODE_ENV: "production" });
  keep(FILE, settings);

  if (!onlyAsk) {
    console.log("\nTrying the counters at Upstash…");
    await new Redis({ url: answers.redisUrl, token: answers.redisToken }).ping();

    // The child programs get the settings from memory. Nothing secret is on a command line.
    const env = { ...process.env, ...settings, DATABASE_URL: directUrl(answers.databaseUrl) };
    for (const [what, script] of [
      ["Making the tables at Neon…", "scripts/migrate.ts"],
      ["Filling in the demo…", "scripts/seed.ts"],
      ["Making the fields at HubSpot…", "scripts/crm-setup.ts"],
    ] as const) {
      console.log(what);
      const { status } = spawnSync(process.execPath, [script], { env, stdio: "inherit" });
      if (status !== 0) throw new Error(`${script} did not finish`);
    }
  }
  console.log(
    `\nDone. The settings for Vercel are in ${FILE}. After the import, delete it and ${MEMORY}.`,
  );
} catch (error) {
  if (error instanceof Cancelled)
    console.error("\nStopped. Run it again when you're ready: what you gave so far is kept.");
  else {
    // The message of a failed connection can hold the address, so only its kind is shown.
    console.error(
      `\nThat didn't work (${error instanceof Error ? error.name : "unknown"}). Run it again: Enter keeps each answer, or type a better one.`,
    );
  }
  process.exit(1);
}
