import { serve } from "inngest/next";
import { getEnv } from "@/lib/env";
import { inngest } from "@/lib/pipeline/client";
import { functions } from "@/lib/pipeline/functions";

/** The queue calls this address. Online it checks the queue's signature and refuses all others. */
export const maxDuration = 120;

type Handlers = ReturnType<typeof serve>;
let handlers: Handlers | undefined;
/**
 * Made at the first call, because building needs no settings. The queue is always told our own
 * address: without that, a stranger's request could register whatever address it was sent to.
 */
const ours = () =>
  (handlers ??= serve({ client: inngest, functions, serveOrigin: getEnv().APP_URL }));

export const GET: Handlers["GET"] = (...args) => ours().GET(...args);
export const POST: Handlers["POST"] = (...args) => ours().POST(...args);
export const PUT: Handlers["PUT"] = (...args) => ours().PUT(...args);
