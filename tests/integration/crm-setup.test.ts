import { expect, test } from "vitest";
import { hubspotAdapter } from "@/lib/crm/hubspot";
import { PROPERTIES, setUpHubSpot } from "@/lib/crm/hubspot-setup";
import { services } from "./services";

const settings = { token: "pretend", baseUrl: "https://api.hubapi.com" };

test("fits in a free account, and makes every field once however often it runs", async () => {
  const first = await setUpHubSpot(settings);
  expect(first).toMatchObject({ there: 0, free: 10 });
  expect(first.made.length).toBeLessThanOrEqual(9);
  expect(await setUpHubSpot(settings)).toEqual({
    made: [],
    there: first.made.length,
    free: 10 - first.made.length,
  });
  expect(services.properties.get("/crm/properties/2026-09/deals/hr_lead_id")).toMatchObject({
    hasUniqueValue: true,
    groupName: "lead_followup",
  });
});

test("no field has the label of a field that HubSpot has itself", async () => {
  const { made } = await setUpHubSpot(settings);
  expect(made).toContain("deals: hr_next_step");
  expect(made).toHaveLength(8);
  // And the stand-in says no to one that does, as the real one did.
  services.reset();
  const field = PROPERTIES.deals.find(({ name }) => name === "hr_next_step")!;
  const { label } = field;
  try {
    field.label = "Next step";
    await expect(setUpHubSpot(settings)).rejects.toThrow(
      "Property labels must be unique. Property hr_next_step of object type 0-3 has the same label as property hs_next_step",
    );
  } finally {
    field.label = label;
  }
  // The seven others are there. With another label the next try makes only the missing one.
  expect(await setUpHubSpot(settings)).toMatchObject({ made: ["deals: hr_next_step"], there: 7 });
});

test("makes nothing when they don't all fit, and says so", async () => {
  services.allowFields(3);
  await expect(setUpHubSpot(settings)).rejects.toThrow(
    "HubSpot has room for 3 more own fields and the app needs 8. Nothing was made.",
  );
  expect(services.properties.size).toBe(0);
});

test("goes on when the key may not read the limit", async () => {
  services.fail(/limits/, { status: 403, message: "no" });
  expect(await setUpHubSpot(settings)).toMatchObject({ free: null });
});

test("saves nothing in a field that the setup doesn't make", async () => {
  const { made } = await setUpHubSpot(settings);
  const crm = hubspotAdapter({ ...settings, portalId: "1", pipeline: "default", stage: "new" });
  await crm.save(
    {
      leadId: "1",
      owner: "demo-house",
      reference: "HR-2611-0042",
      createdAt: new Date(),
      contact: { email: "a@example.com", firstName: "A", lastName: "B", phone: "", zip: "80210" },
      preferredContact: "email",
      title: "A",
      project: "kitchen",
      budget: "not_sure",
      timeline: "researching",
      budgetFrom: null,
      message: "x",
      score: {
        score: 50,
        band: "warm",
        summary: "x",
        redFlags: ["Very little to go on"],
        parts: null,
        nextStep: "x",
      },
    },
    null,
    async (_, work) => (await work()).value,
  );
  for (const type of ["contacts", "deals"] as const)
    for (const item of services.store[type].values())
      for (const name of Object.keys(item.properties).filter((key) => key.startsWith("hr_")))
        expect(made).toContain(`${type}: ${name}`);
});

test("a key that isn't accepted stops it with a plain sentence", async () => {
  services.fail(/properties/, { status: 401, message: "secret details" });
  await expect(setUpHubSpot(settings)).rejects.toThrow("HubSpot didn’t accept our key.");
});
