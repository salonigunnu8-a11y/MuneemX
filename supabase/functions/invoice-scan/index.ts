// MuneemX — AI purchase-invoice reader (Supabase Edge Function)
// POST {pages:[{data (base64), type: "image/jpeg"|"image/png"|"image/webp"|"application/pdf"}], catalog: "id|product|pack|size_ml|category|cost|mrp|barcode\n...", suppliers: "name\n..."}
//   Claude reads the supplier invoice / transport permit / depot bill and returns every product line,
//   matched to the shop's catalog where possible.
//   → {supplier, invoice_no, invoice_date, total, lines:[{text, match_id, brand, name, category, pack, size_ml,
//      cases, per_case, bottles, rate, mrp, amount, barcode, confidence}], note}
// Secrets: ANTHROPIC_API_KEY (required), ANTHROPIC_MODEL (optional)

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

const PROMPT = (catalog: string, suppliers: string) => `You are the purchase clerk of an Indian liquor shop. The attached page(s) are ONE purchase document: a supplier / depot invoice, transport permit (TP), challan or bill for liquor and other shop items (water, soda, snacks).

Read EVERY product line and return it. Rules:
- Quantities on liquor invoices are often in cases/cartons. "cases" = number of full cases, "per_case" = bottles per case (Full 750ml = 12, Half 375ml = 24, Quarter 180ml = 48, Pint/beer 650ml = 12, Can 500ml = 24 unless the document says otherwise), plus any loose bottles. "bottles" = total bottles = cases × per_case + loose.
- "rate" = purchase cost per BOTTLE in rupees (divide a per-case rate by per_case). "amount" = line total in rupees as printed. "mrp" = MRP per bottle only if printed.
- pack is one of: Full, Half, Quarter, Pint, Can, Bottle, Nip, Pouch, Piece, Packet. size_ml is the bottle size in ml (0 for snacks).
- category is one of: Whisky, Scotch, Rum, Vodka, Brandy, Gin, Beer, Wine, RTD, Desi liquor, Water, Soda, Soft drink, Snacks, Ice, Disposables, Other.
- Match each line to the shop's catalog below: match_id = the catalog id when brand, variant AND size clearly match, otherwise null (it will be added as a new product). Never guess a match.
- Ignore taxes, excise duty, fees, freight, discounts and totals rows as product lines, but read the grand total into "total".
- supplier: the seller's name exactly as printed; if it matches one of the known suppliers below, use that spelling.
- invoice_date as YYYY-MM-DD. Use null for anything you cannot read. confidence 0–1 per line.

SHOP CATALOG (id|product|pack|size_ml|category|cost|mrp|barcode):
${catalog || "(empty)"}

KNOWN SUPPLIERS:
${suppliers || "(none)"}

Reply with ONLY this JSON:
{"supplier":string|null,"invoice_no":string|null,"invoice_date":string|null,"total":number|null,"lines":[{"text":string (line as printed, short),"match_id":string|null,"brand":string,"name":string,"category":string,"pack":string,"size_ml":number,"cases":number,"per_case":number,"bottles":number,"rate":number|null,"mrp":number|null,"amount":number|null,"barcode":string|null,"confidence":number}],"note":"one short sentence about anything unclear"}`;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  const key = Deno.env.get("ANTHROPIC_API_KEY");
  if (!key) return json({ error: "AI is not set up yet: add the ANTHROPIC_API_KEY secret in Supabase → Edge Functions → Secrets." }, 500);

  let body: { pages?: { data: string; type: string }[]; catalog?: string; suppliers?: string };
  try { body = await req.json(); } catch { return json({ error: "Bad request" }, 400); }
  const pages = (body.pages ?? []).filter((p) => p && typeof p.data === "string" && p.data.length > 100).slice(0, 6);
  if (!pages.length) return json({ error: "Add a photo or PDF of the invoice" }, 400);
  if (pages.reduce((n, p) => n + p.data.length, 0) > 24_000_000) return json({ error: "Files too large — use clearer, smaller photos (max about 15 MB in total)" }, 400);

  const content: unknown[] = pages.map((p) => p.type === "application/pdf"
    ? { type: "document", source: { type: "base64", media_type: "application/pdf", data: p.data } }
    : { type: "image", source: { type: "base64", media_type: ["image/png", "image/webp", "image/gif"].includes(p.type) ? p.type : "image/jpeg", data: p.data } });
  content.push({ type: "text", text: PROMPT((body.catalog ?? "").slice(0, 120_000), (body.suppliers ?? "").slice(0, 4_000)) });

  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model: Deno.env.get("ANTHROPIC_MODEL") ?? "claude-sonnet-5-5", max_tokens: 8000, messages: [{ role: "user", content }] }),
  });
  const out = await r.json();
  if (!r.ok) return json({ error: out?.error?.message ?? "AI request failed" }, 502);
  const text: string = (out.content ?? []).filter((c: { type: string }) => c.type === "text").map((c: { text: string }) => c.text).join("\n");
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) return json({ error: "AI could not read this invoice — try a clearer photo" }, 422);
  try {
    const d = JSON.parse(m[0]);
    if (!Array.isArray(d.lines)) d.lines = [];
    return json(d);
  } catch { return json({ error: "AI reply was not valid JSON — try again" }, 422); }
});
