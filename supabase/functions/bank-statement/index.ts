// MuneemX — AI bank-statement reader (Supabase Edge Function)
// POST {pages:[{data (base64), type: "image/jpeg"|"image/png"|"image/webp"|"application/pdf"}]}
//   Claude reads a bank statement (PDF or photos of its pages) and returns every transaction row.
//   → {bank, account, from, to, rows:[{date:"YYYY-MM-DD", narration, ref, debit, credit, balance}], note}
//   The app then matches the rows with the Bank Book and lists what is missing.
// Secrets: ANTHROPIC_API_KEY (required), ANTHROPIC_MODEL (optional)

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

const PROMPT = `The attached page(s) are an Indian bank account statement of a liquor shop. Read EVERY transaction row, in order.
Rules:
- date as YYYY-MM-DD (the transaction / value date shown on the row).
- debit = money going OUT of the account (withdrawal), credit = money coming IN (deposit), in rupees as plain numbers; use 0 for the empty side.
- narration = the description as printed, shortened to 80 characters. ref = cheque / UTR / reference number if shown, else "".
- balance = running balance if printed, else null.
- Skip opening/closing balance lines, page totals and headers.
Reply with ONLY this JSON:
{"bank":string|null,"account":string|null (last 4 digits only),"from":string|null,"to":string|null,"rows":[{"date":string,"narration":string,"ref":string,"debit":number,"credit":number,"balance":number|null}],"note":"one short sentence about anything unclear"}`;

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
  if (!key) return json({ error: "AI is not set up yet: add the ANTHROPIC_API_KEY secret in Supabase → Edge Functions → Secrets." }, 500);

  let body: { pages?: { data: string; type: string }[] };
  try { body = await req.json(); } catch { return json({ error: "Bad request" }, 400); }
  const pages = (body.pages ?? []).filter((p) => p && typeof p.data === "string" && p.data.length > 100).slice(0, 8);
  if (!pages.length) return json({ error: "Add the bank statement PDF or photos of its pages" }, 400);
  if (pages.reduce((n, p) => n + p.data.length, 0) > 24_000_000) return json({ error: "Files too large — use a smaller PDF or clearer photos (max about 15 MB in total)" }, 400);

  const content: unknown[] = pages.map((p) => p.type === "application/pdf"
    ? { type: "document", source: { type: "base64", media_type: "application/pdf", data: p.data } }
    : { type: "image", source: { type: "base64", media_type: ["image/png", "image/webp", "image/gif"].includes(p.type) ? p.type : "image/jpeg", data: p.data } });
  content.push({ type: "text", text: PROMPT });

  // 3 credits for up to 2 pages, +1 per extra page
  const cost = Math.min(3 + Math.max(pages.length - 2, 0), 10);
  const cr = await takeCredits(req, "bank-statement", cost);
  if (cr.error) return json({ error: cr.error }, cr.status);
  const fail = async (error: string, status: number) => { await refundCredits(cr.id); return json({ error }, status); };
  let r: Response;
  try { r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model: Deno.env.get("ANTHROPIC_MODEL") ?? "claude-sonnet-5-5", max_tokens: 16000, messages: [{ role: "user", content }] }),
  }); } catch { return fail("Could not reach the AI service — try again", 502); }
  const out = await r.json().catch(() => ({}));
  if (!r.ok) return fail(out?.error?.message ?? "AI request failed", 502);
  const text: string = (out.content ?? []).filter((c: { type: string }) => c.type === "text").map((c: { text: string }) => c.text).join("\n");
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) return fail("AI could not read this statement — try a clearer copy", 422);
  try {
    const d = JSON.parse(m[0]);
    if (!Array.isArray(d.rows)) d.rows = [];
    if (!d.rows.length) { await refundCredits(cr.id); return json({ ...d, credits_left: (cr.left ?? 0) + cost }); }
    return json({ ...d, credits_left: cr.left });
  } catch { return fail("AI reply was not valid JSON — try again", 422); }
});
