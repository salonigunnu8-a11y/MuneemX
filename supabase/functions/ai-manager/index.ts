// MuneemX — AI Manager (Supabase Edge Function)
// POST {shop_id, lang: "en"|"hi", data: {...shop summary built in the app...}}
//   Claude reads the shop's sales, stock and current price rules and returns today's advice:
//   → {headline, summary, actions:[{priority, text}], buy:[{product_id, cartons, reason}],
//      offers:[{name, start, end, scope, categories, product_ids, unit, value, reason}], warnings:[...]}
//   The advice is saved (ai_reports) so it is paid for once a day per shop. Uses 2 AI credits.
// Secrets: ANTHROPIC_API_KEY (required), ANTHROPIC_MODEL (optional)

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const CREDITS = 2;

// ---- AI credits (see migration 015): taken before Claude is called, given back if the call fails ----
async function takeCredits(req: Request, kind: string, credits: number): Promise<{ id?: string; left?: number; uid?: string; error?: string; status: number }> {
  const url = Deno.env.get("SUPABASE_URL"), anon = Deno.env.get("SUPABASE_ANON_KEY"), svc = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anon || !svc) return { error: "Server is not configured", status: 500 };
  const auth = req.headers.get("authorization") ?? "";
  let uid = "";
  try { const u = await fetch(`${url}/auth/v1/user`, { headers: { authorization: auth, apikey: anon } }); if (u.ok) uid = (await u.json())?.id ?? ""; } catch { /* below */ }
  if (!uid) return { error: "Please sign in again.", status: 401 };
  const r = await fetch(`${url}/rest/v1/rpc/ai_take`, {
    method: "POST", headers: { apikey: svc, authorization: `Bearer ${svc}`, "content-type": "application/json" },
    body: JSON.stringify({ p_user: uid, p_kind: kind, p_credits: credits }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) return { error: j?.message ?? "Could not check AI credits", status: 402 };
  return { id: j.id, left: j.left, uid, status: 200 };
}
async function rpc(name: string, body: unknown) {
  const url = Deno.env.get("SUPABASE_URL"), svc = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const r = await fetch(`${url}/rest/v1/rpc/${name}`, { method: "POST", headers: { apikey: svc!, authorization: `Bearer ${svc}`, "content-type": "application/json" }, body: JSON.stringify(body) });
  if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(j?.message ?? `${name} failed`); }
}
const refundCredits = async (id?: string) => { if (id) try { await rpc("ai_refund", { p_id: id }); } catch (e) { console.error("refund", e); } };

const PROMPT = (data: string, lang: string) => `You are the AI store manager of an Indian liquor shop (MuneemX retail software). Today's data for ONE shop is below as JSON.
Fields: "today" (date, weekday), "cover_days" (how many days of stock the owner wants to keep), "daily_sales" (last 14 days: date, bills, revenue ₹),
"products" (id, name, pack, category, stock in bottles, case = bottles per carton, sold_14d, per_day = average bottles sold per day, days_left, mrp, cost),
"dead" (stock that did not sell), "price_rules" (offers / time pricing already set up).

Write today's advice for the owner. Rules:
- Purchase plan: for products that will run out within cover_days, recommend how many CARTONS to buy (whole cartons; use the "case" size), based on per_day × cover_days minus stock. Fast sellers first. Skip products with no sales.
- Alert clearly if any selling product has less than 20% of the stock needed for cover_days.
- Look at the sales trend (weekday pattern, rising/falling) and mention it briefly.
- Offers: suggest at most 3 offers for upcoming Indian festivals, events or weekends in the next 30 days (e.g. Diwali, Christmas, New Year's Eve, Holi, IPL match days), or to clear dead/slow stock. Festival dates are approximate — say "check the date" in the reason. Offers are DISCOUNTS below MRP only.
- In India it is illegal to sell above the printed MRP. Never suggest any price above MRP. Night / after-hours pricing can only remove a daytime discount (price back up to MRP), never go above MRP.
- Be specific with product names and numbers. Short, practical sentences a shop owner understands.
- ${lang === "hi" ? "Write all text fields in simple Hindi (Devanagari script); keep product names as they are." : "Write in simple English."}

DATA:
${data}

Reply with ONLY this JSON:
{"headline": string (one line), "summary": string (3-5 sentences), "actions": [{"priority": "high"|"medium"|"low", "text": string}] (3-7 items),
 "buy": [{"product_id": string, "cartons": number, "reason": string}],
 "offers": [{"name": string, "start": "YYYY-MM-DD", "end": "YYYY-MM-DD", "scope": "all"|"category"|"products", "categories": [string], "product_ids": [string], "unit": "%"|"rs", "value": number, "reason": string}],
 "warnings": [string]}`;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  const key = Deno.env.get("ANTHROPIC_API_KEY");
  if (!key) return json({ error: "AI is not set up yet: add the ANTHROPIC_API_KEY secret in Supabase → Edge Functions → Secrets." }, 500);

  let body: { shop_id?: string; lang?: string; data?: unknown };
  try { body = await req.json(); } catch { return json({ error: "Bad request" }, 400); }
  if (!body.shop_id || !body.data) return json({ error: "Missing shop or data" }, 400);
  const data = JSON.stringify(body.data).slice(0, 150_000);

  const cr = await takeCredits(req, "ai-manager", CREDITS);
  if (cr.error) return json({ error: cr.error }, cr.status);
  const fail = async (error: string, status: number) => { await refundCredits(cr.id); return json({ error }, status); };

  let r: Response;
  try {
    r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model: Deno.env.get("ANTHROPIC_MODEL") ?? "claude-sonnet-5-5", max_tokens: 4000, messages: [{ role: "user", content: PROMPT(data, body.lang === "hi" ? "hi" : "en") }] }),
    });
  } catch { return fail("Could not reach the AI service — try again", 502); }
  const out = await r.json().catch(() => ({}));
  if (!r.ok) return fail(out?.error?.message ?? "AI request failed", 502);
  const text: string = (out.content ?? []).filter((c: { type: string }) => c.type === "text").map((c: { text: string }) => c.text).join("\n");
  const m = text.match(/\{[\s\S]*\}/);
  let rep: Record<string, unknown>;
  try { rep = JSON.parse(m ? m[0] : ""); } catch { return fail("AI reply was not valid JSON — try again", 422); }
  for (const k of ["actions", "buy", "offers", "warnings"]) if (!Array.isArray(rep[k])) rep[k] = [];
  rep.generated_at = new Date().toISOString(); rep.lang = body.lang === "hi" ? "hi" : "en";
  try { await rpc("ai_save_report", { p_user: cr.uid, p_shop: body.shop_id, p_data: rep }); }
  catch (e) { return fail(String((e as Error).message ?? e), 400); }
  return json({ report: rep, credits_left: cr.left });
});
