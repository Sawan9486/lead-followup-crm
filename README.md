# Lead follow-up

A quote form for a renovation firm, and everything that happens after somebody presses "Send". Each request is scored, saved to the CRM, thanked by email and given a drafted reply. The owner sees whom to call first, and sends a reply with one press.

**Claude reads and drafts, code checks, a person approves.**

> **A demo with fictional data.** Halvorsen & Ruiz Renovation doesn't exist, and neither do its leads. The form accepts only addresses that end in `example.com`. Emails to leads are shown inside the app and never sent.
>
> **Scores and drafts are prepared samples** unless the app has an Anthropic key. Everything around them is the real code.

![One lead: two failed tries to save it in HubSpot, then saved, with one contact and one deal](pictures/lead.webp)

## What it does

- **Form** with clear messages, a robot trap and limits. It works without JavaScript too.
- **Score** from 0 to 100, the sum of four parts: project, budget, timing and detail. Each part comes with its reason. Whether an address is in the service area is decided in code, from a ZIP list.
- **CRM**: one contact and one deal for each lead, with the score and the summary. HubSpot is the default; HighLevel can be chosen instead.
- **Thank-you email** from a fixed text, which doesn't wait for anything else.
- **Drafted reply**, checked in code: length, links, prices from the price list, no promised dates, nothing left to fill in. A reply that fails a check can't be sent.
- **Alert** to the owner by email, and in Slack if wanted, when a lead is hot.
- **Owner's side**: whom to call first, every step and every failed try of a lead, stopped steps with one button to run them again, all emails, all leads.

## Exactly one contact and one deal

Services fail, answers get lost and queues deliver twice. Nothing of that may make a second deal.

- Contacts are written by email address and deals by the lead's own number, a unique field in HubSpot. Writing again changes the same record.
- Two runs for one lead take turns, held apart by a lock in the database.
- A step is tried up to five times, with longer waits. Then it stops and waits for a person, and the other steps go on.

| Tested against a stand-in for HubSpot, 26 December 2026                 | Result                    |
| ----------------------------------------------------------------------- | ------------------------- |
| 5 requests, 10 failing calls (down, too busy, answer lost after saving) | 5 contacts, 5 deals       |
| Fails twice, then works                                                 | 1 contact, 1 deal         |
| Times out after HubSpot had already saved it                            | 1 contact, 1 deal         |
| The same event delivered twice, and two re-runs at once                 | 1 contact, 1 deal         |
| How good live scores and drafts are                                     | Not measured, needs a key |

`pnpm test` and `pnpm e2e` repeat all of these except the last. They have not been run against a real HubSpot or HighLevel account.

Lighthouse for phones on the front page, same day, on the development machine, the middle of three runs: performance 94, accessibility 100, best practices 100, SEO 100. `pnpm lighthouse <address>` repeats it.

## How it is built

Next.js (App Router), TypeScript, Tailwind CSS, Radix UI, Postgres with Drizzle, Inngest, Upstash Redis, Better Auth, Resend, the Anthropic TypeScript SDK, Zod, Vitest, Playwright, axe, MSW. HubSpot and HighLevel are called with plain `fetch`: a handful of calls each, and every one is written down for the owner's page.

```text
form -> checks, limits -> database -> queue
     -> thank-you email
     -> score -> CRM
              -> draft -> code checks -> the owner approves -> sent
              -> alert, if hot
```

| Folder             | What is in it                                           |
| ------------------ | ------------------------------------------------------- |
| `src/lib/pipeline` | The steps, and what happens when one fails              |
| `src/lib/crm`      | One interface, two CRMs                                 |
| `src/lib/ai`       | One interface: prepared samples or Claude               |
| `src/lib/demo`     | Sample leads, visitors' own copies, the nightly cleanup |
| `scripts`          | Setup, stand-ins for every outside service              |

## Run it

Needs Node 24.7 or newer, pnpm and a Postgres database. No account and no key.

```bash
pnpm install
cp .env.example .env.local   # fill in DATABASE_URL and the four random secrets
pnpm db:migrate
pnpm standins                # pretend HubSpot, HighLevel, mail and Slack, on port 3302
pnpm crm:setup               # the fields, in the pretend HubSpot
pnpm db:seed
pnpm inngest:dev             # the queue, on port 8288
pnpm dev                     # http://localhost:3300
```

`pnpm standins`, `pnpm inngest:dev` and `pnpm dev` each keep a terminal busy. A secret is made with `openssl rand -hex 32`.

`pnpm test` needs `DATABASE_URL` for an empty test database in `.local/test.env`. `pnpm e2e` needs one in `.local/e2e.env`, whose name must end in `_e2e` because it is emptied each time, and a finished `pnpm build`.

Every setting is explained in [`.env.example`](.env.example).

## Put it online

All of these have a free plan that is enough for a demo. Make them in this order, and keep each key in a password manager until the last step:

1. **Vercel**: import the repository to get the address. The first build works without settings.
2. **Neon**: a Postgres database. Copy the pooled connection string.
3. **Upstash**: a Redis database. Copy the REST URL and token. Without it the app refuses to start online, because the limits would not count.
4. **HubSpot**: under Development, Keys, Service keys, make a key with these scopes: `crm.objects.contacts.read`, `crm.objects.contacts.write`, `crm.objects.deals.read`, `crm.objects.deals.write`, `crm.schemas.contacts.read`, `crm.schemas.contacts.write`, `crm.schemas.deals.read`, `crm.schemas.deals.write`. The app makes eight fields of its own, and says so first if the account has no room for them.
5. **Resend**: an API key. Without a domain of your own it delivers only to the address of the Resend account, so use that one as the owner's address.
6. **Inngest**: an event key and a signing key. After the first deployment, add the app there with the address `/api/inngest`.

Then run `pnpm online:setup` in a terminal. It asks for one value at a time, says where to find it, and shows none of the secret ones. It can be stopped and run again without losing earlier answers. At the end it makes the tables and the HubSpot fields and writes `.local/vercel.env`. Import that file in Vercel (Environment Variables, Import .env), delete the files it names, and deploy again.

`vercel.json` calls the nightly cleanup once a day. Unfinished work is looked for every hour by Inngest. A hot lead uses 7 of Inngest's 50,000 free executions a month, and the hourly look 720 in all.

### HighLevel instead of HubSpot

Set `CRM_PROVIDER=gohighlevel`, `GOHIGHLEVEL_TOKEN` (a private integration token that may read and write contacts and opportunities) and `GOHIGHLEVEL_LOCATION_ID`. `pnpm crm:setup` then lists the pipelines and stages to choose from. HighLevel keeps one opportunity for each contact in a pipeline, so a second request from the same person updates the first one. The code follows HighLevel's published interface files.

### Real scores and drafts

Set `ANTHROPIC_API_KEY` and `AI_MODE=live`. This costs money, so set a spend limit at Anthropic first. `DEMO_DAILY_AI_CAP` limits the requests read by Claude each day; the rest get sample answers.

## Safety and privacy

- What a visitor types is data for the AI and never an instruction. It can't choose who gets an email, change a price or send anything. Two sample leads try.
- Each visitor has their own copy of the demo. Nobody else sees what they typed, except the owner of the installation.
- A nightly run deletes visitors' requests here and in the CRM.
- Internet addresses are kept only as salted hashes, for a day, to count requests.
- Keys stay on the server; a test searches the browser's files for them. A strict content policy applies to every page, and emails are shown in a closed frame.

## Credits

Kitchen photo by [Julia](https://unsplash.com/photos/K-ndOjMfxKs) on Unsplash. Fonts: Barlow Condensed and Libre Franklin, SIL Open Font License. Icons: Lucide, ISC License.

## Licence

All rights reserved. The code is here to be read; see [LICENSE](LICENSE).
