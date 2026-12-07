/** The one Deno API the Supabase host uses (avoids a Deno types dependency). */
declare const Deno: {
  serve(handler: (req: Request) => Response | Promise<Response>): unknown;
  env: { toObject(): Record<string, string> };
};
