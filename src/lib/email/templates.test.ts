import { expect, test } from "vitest";
import { html } from "./html";
import { ownerAlert, reply, replyWindow, thankYou } from "./templates";

const SITE = "https://leads.example.com";
const NASTY = `<img src=x onerror="alert(1)"> & 'x'`;

test("whatever somebody typed shows up as text, in every email", () => {
  const mails = [
    thankYou({ name: `${NASTY}`, reference: "HR-1" }, new Date(), SITE),
    reply({ subject: NASTY, body: `Hi,\n\n${NASTY}\nbye` }, SITE),
    ownerAlert({
      name: NASTY,
      phone: NASTY,
      project: NASTY,
      budget: "x",
      timeline: "x",
      zip: "80210",
      score: 90,
      summary: NASTY,
      next: "x",
      url: "https://leads.example.com/dashboard/leads/1",
    }),
  ];
  for (const mail of mails) {
    expect(mail.html).not.toMatch(/<img|<script|onerror="/);
    expect(mail.html).toContain("&lt;img");
  }
});

test("nested pieces aren't escaped twice, plain text always is", () =>
  expect(html`<b>${html`<i>${"<&>"}</i>`}</b>`.text).toBe("<b><i>&lt;&amp;&gt;</i></b>"));

test("only our own links become links", () => {
  const { html: page } = reply(
    {
      subject: "x",
      body: "See https://leads.example.com/#prices and https://evil.example/x",
    },
    SITE,
  );
  expect(page.match(/<a /g)).toHaveLength(1);
  expect(page).toContain('href="https://leads.example.com/#prices"');
});

test.each([
  ["2026-12-23T21:59:00Z", "today"], // Wednesday, 2:59 pm in Denver
  ["2026-12-23T22:00:00Z", "by the end of the next working day"],
  ["2026-12-26T17:00:00Z", "by the end of the next working day"], // Saturday
  ["2026-12-28T05:30:00Z", "by the end of the next working day"], // still Sunday there
])("at %s the answer comes %s", (now, window) => expect(replyWindow(new Date(now))).toBe(window));

test("the thank-you email uses the first name and the reference", () => {
  const mail = thankYou({ name: "Megan Oyelaran", reference: "HR-2611-0042" }, new Date(), SITE);
  expect(mail.subject).toBe("We got your request (HR-2611-0042)");
  expect(mail.text).toMatch(/^Hi Megan,\n/);
  expect(mail.html).toContain('href="https://leads.example.com/#prices"');
});
