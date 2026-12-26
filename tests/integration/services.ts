import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll } from "vitest";
import { fakeServices, LostAnswer } from "../stand-ins/fake-services";

export const services = fakeServices();
const server = setupServer(
  http.all("*", async ({ request }) => {
    try {
      const response = await services.handle(request.clone());
      if (!response) throw new Error(`A test called ${new URL(request.url).host}`);
      return response;
    } catch (error) {
      if (error instanceof LostAnswer) return HttpResponse.error();
      throw error;
    }
  }),
);

/** Every request of these tests ends in the pretend services. Anything else fails the test. */
export function withFakeServices() {
  beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
  afterEach(() => services.reset());
  afterAll(() => server.close());
}
