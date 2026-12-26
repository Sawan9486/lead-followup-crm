import { createServer } from "node:http";
import { fakeServices, LostAnswer, type Fault } from "../tests/stand-ins/fake-services.ts";

/**
 * Pretend HubSpot, mail service and Slack on this machine only, for work without accounts.
 * Make a call fail: curl -X POST 'http://127.0.0.1:3302/control/fail?match=deals&faults=503,503'
 */
const PORT = Number(process.env.STANDINS_PORT ?? 3302);
const services = fakeServices();

createServer(async (incoming, outgoing) => {
  const url = new URL(incoming.url ?? "/", `http://127.0.0.1:${PORT}`);
  const chunks: Buffer[] = [];
  for await (const chunk of incoming) chunks.push(chunk as Buffer);
  const reply = (status: number, body: string) =>
    outgoing.writeHead(status, { "Content-Type": "application/json" }).end(body);

  if (url.pathname === "/control/fail") {
    const faults = (url.searchParams.get("faults") ?? "503").split(",");
    services.fail(
      new RegExp(url.searchParams.get("match") ?? "."),
      ...faults.map((fault) => (Number(fault) || fault) as Fault),
    );
    return reply(200, "{}");
  }
  if (url.pathname === "/control/reset") {
    services.reset();
    return reply(200, "{}");
  }
  if (url.pathname === "/control/state")
    return reply(
      200,
      JSON.stringify({
        contacts: [...services.store.contacts.values()],
        deals: [...services.store.deals.values()],
        links: [...services.links],
        mails: [...services.mails.values()],
        calls: services.calls.length,
      }),
    );
  try {
    const response = await services.handle(
      new Request(url, {
        method: incoming.method ?? "GET",
        headers: incoming.headers as Record<string, string>,
        ...(chunks.length > 0 && { body: Buffer.concat(chunks) }),
      }),
    );
    if (!response) return reply(404, "{}");
    reply(response.status, await response.text());
  } catch (error) {
    if (error instanceof LostAnswer) return incoming.socket.destroy();
    console.error(error);
    reply(500, "{}");
  }
}).listen(PORT, "127.0.0.1", () => console.log(`Stand-ins on http://127.0.0.1:${PORT}`));
