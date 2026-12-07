import { handleRelay, type RelayEnv } from "../../../src/llm/relay/handler.ts";

/**
 * Cloudflare Worker host for the AI relay (backup, plan §9). Same handler as the Supabase Edge
 * Function; the app switches here when the primary relay is unreachable.
 */
export default {
  fetch(req: Request, env: RelayEnv): Promise<Response> {
    return handleRelay(req, env);
  },
};
