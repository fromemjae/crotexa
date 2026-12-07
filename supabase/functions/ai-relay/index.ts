// Supabase Edge Function host for the AI relay (primary). The handler is shared with the
// Cloudflare Worker; `npm run relay:sync` copies it into ../_shared before deploy.
// Deploy: npm run relay:deploy:supabase   (uses --no-verify-jwt: the handler checks the
// student's session itself, so CORS preflight requests, which carry no token, get through).
import { handleRelay } from "../_shared/cortexa/llm/relay/handler.ts";

Deno.serve((req: Request) => handleRelay(req, Deno.env.toObject()));
