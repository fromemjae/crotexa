import { REVIEW_QUEUE } from "../../../src/config/study.ts";
import { handleRelay, type RelayEnv } from "../../../src/llm/relay/handler.ts";
import { WEBPAGE } from "../../../src/config/webpage.ts";
import { handlePage } from "../../../src/webpage/handler.ts";
import { runPush } from "../../../src/push/sender.ts";

/**
 * Cloudflare Worker, three jobs on one free deployment:
 *  - fetch: backup AI relay (plan §9). Same handler as the Supabase Edge Function; the app
 *    switches here when the primary relay is unreachable.
 *  - fetch /page: reads a public web article for a signed-in student (src/webpage).
 *  - scheduled: web push (daily reminders, "free AI is available again"); see wrangler.toml.
 */
export default {
  fetch(req: Request, env: RelayEnv): Promise<Response> {
    return new URL(req.url).pathname === WEBPAGE.path ? handlePage(req, env) : handleRelay(req, env);
  },
  async scheduled(_event: unknown, env: RelayEnv): Promise<void> {
    const run = await runPush(env, { newPerDay: REVIEW_QUEUE.newPerDay, maxReviews: REVIEW_QUEUE.maxReviewsPerSession });
    console.log(JSON.stringify({ msg: "push_run", ...run }));
  },
};
