// MuneemX — AI label scan (Supabase Edge Function)
// Reads a bottle photo with Claude and returns JSON.
//   task "identify": match the photo to the shop's catalog → {match_id, brand, ..., confidence}
//   task "enroll":   read label fields for a new product  → {brand, name, category, pack, size_ml, mrp, barcode}
// Secrets: ANTHROPIC_API_KEY (required), ANTHROPIC_MODEL (optional)
// Deploy:  supabase functions deploy ai-scan
//          supabase secrets set ANTHROPIC_API_KEY=sk-ant-...

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const CATS = "Whisky, Scotch, Rum, Vodka, Brandy, Gin, Beer, Wine, RTD";

const PROMPTS: Record<string, (catalog: string) => string> = {
  identify: (cat) => `You are the product recogniser in a liquor-shop billing system. Look at the photo of a bottle, can or carton. Read the brand, variant and pack size (ml) from the label, and any barcode digits if legible. Then choose the ONE matching product id from the catalog below, or null if nothing matches with confidence (brand AND size must match).
CATALOG (id|product|pack|category|barcode):
${cat}
Reply with only JSON: {"match_id":string|null,"brand":string,"variant":string,"size_ml":number|null,"category":string,"barcode":string|null,"confidence":number between 0 and 1,"note":"one short sentence"}`,
  enroll: () => `You are cataloguing a new product for an Indian liquor shop. From the photo of the bottle/can label, extract the fields. Use pack names: Full (750ml), Half (375ml), Quarter (180ml), Pint (650ml beer), Can, Bottle, Nip. Category is one of: ${CATS}.
Reply with only JSON: {"brand":string,"name":string (variant, e.g. "Deluxe Whisky"),"category":string,"pack":string,"size_ml":number,"mrp":number|null (only if printed on label),"barcode":string|null (only if digits are legible),"note":"one short sentence"}`,
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

// ---- AI credits (see migration 015): taken before Claude is called, given back if the call fails ----
async function takeCredits(req: Request, kind: string, credits: number): Promise<{ id?: string; left?: number; error?: string; status: number }> {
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
  return { id: j.id, left: j.left, status: 200 };
}
async function refundCredits(id?: string) {
  const url = Deno.env.get("SUPABASE_URL"), svc = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!id || !url || !svc) return;
  try { await fetch(`${url}/rest/v1/rpc/ai_refund`, { method: "POST", headers: { apikey: svc, authorization: `Bearer ${svc}`, "content-type": "application/json" }, body: JSON.stringify({ p_id: id }) }); } catch (e) { console.error("refund", e); }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  const key = Deno.env.get("ANTHROPIC_API_KEY");
  if (!key) return json({ error: "AI is not set up yet: add the ANTHROPIC_API_KEY secret to this function." }, 500);

  let body: { task?: string; image?: string; mediaType?: string; catalog?: string };
  try { body = await req.json(); } catch { return json({ error: "Bad request" }, 400); }
  const task = body.task === "enroll" ? "enroll" : "identify";
  if (!body.image || body.image.length > 4_000_000) return json({ error: "Image missing or too large" }, 400);

  const cr = await takeCredits(req, task === "enroll" ? "label-enroll" : "label-scan", 1);
  if (cr.error) return json({ error: cr.error }, cr.status);
  const fail = async (error: string, status: number) => { await refundCredits(cr.id); return json({ error }, status); };
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({
      model: Deno.env.get("ANTHROPIC_MODEL") ?? "claude-sonnet-5-5",
      max_tokens: 500,
      messages: [{
        role: "user",
        content: [
          { type: "image", source: { type: "base64", media_type: body.mediaType ?? "image/jpeg", data: body.image } },
          { type: "text", text: PROMPTS[task]((body.catalog ?? "").slice(0, 60_000)) },
        ],
      }],
    }),
  });
  const out = await r.json().catch(() => ({}));
  if (!r.ok) return fail(out?.error?.message ?? "AI request failed", 502);
  const text: string = (out.content ?? []).find((c: { type: string }) => c.type === "text")?.text ?? "";
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) return fail("AI could not read the label", 422);
  try { return json({ ...JSON.parse(m[0]), credits_left: cr.left }); } catch { return fail("AI reply was not valid JSON", 422); }
});
