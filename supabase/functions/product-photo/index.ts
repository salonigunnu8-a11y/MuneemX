// MuneemX — find a product photo automatically (Supabase Edge Function)
//
// POST {brand, name, pack, sizeMl, category, barcode}  (signed-in users only)
//   1. Claude searches the web (web_search tool) for pages showing this exact product.
//   2. The function reads those pages and collects their product images (og:image, JSON-LD, etc.).
//      Free extras: Open Food Facts (by barcode) and Wikimedia Commons (by name).
//   3. Claude looks at the downloaded images and keeps only the ones that clearly show this
//      exact product (same brand and variant), best first.
//   → {mode, candidates:[{data (base64), type, source}]}
// GET ?status=1 → {ai: true|false}   (whether ANTHROPIC_API_KEY is set; no secrets returned)
//
// Secrets: ANTHROPIC_API_KEY (needed for AI search + checking), ANTHROPIC_MODEL (optional)

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36";
const MODEL = Deno.env.get("ANTHROPIC_MODEL") ?? "claude-sonnet-5-5";

async function get(url: string, ms = 8000, accept = "*/*") {
  const c = new AbortController(); const t = setTimeout(() => c.abort(), ms);
  try { return await fetch(url, { signal: c.signal, redirect: "follow", headers: { "user-agent": /wikimedia\.org|wikipedia\.org/.test(url) ? "MuneemX/1.0 (https://muneemx.online; photo lookup)" : UA, "accept": accept, "accept-language": "en-IN,en;q=0.9" } }); }
  finally { clearTimeout(t); }
}

async function signedIn(req: Request) {
  const auth = req.headers.get("authorization") ?? "";
  const url = Deno.env.get("SUPABASE_URL"), anon = Deno.env.get("SUPABASE_ANON_KEY");
  if (!auth.startsWith("Bearer ") || !url || !anon) return false;
  try { const r = await fetch(`${url}/auth/v1/user`, { headers: { authorization: auth, apikey: anon } }); return r.ok; } catch { return false; }
}

async function claude(key: string, body: unknown) {
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const out = await r.json();
  if (!r.ok) throw new Error(out?.error?.message ?? "AI request failed");
  return out;
}
const textOf = (out: any) => (out.content ?? []).filter((c: any) => c.type === "text").map((c: any) => c.text).join("\n");
const jsonOf = (s: string) => { const m = s.match(/\{[\s\S]*\}/); if (!m) return null; try { return JSON.parse(m[0]); } catch { return null; } };

// pull product images out of a web page
function imagesFromHtml(html: string, base: string): string[] {
  const out: string[] = [];
  const add = (u?: string) => { if (!u) return; try { const x = new URL(u.replace(/&amp;/g, "&"), base).href; if (/^https?:/.test(x) && !out.includes(x)) out.push(x); } catch { /* skip */ } };
  for (const m of html.matchAll(/<meta[^>]+(?:property|name)=["'](?:og:image(?::secure_url)?|twitter:image(?::src)?)["'][^>]*>/gi)) add(m[0].match(/content=["']([^"']+)["']/i)?.[1]);
  for (const m of html.matchAll(/<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["'](?:og:image|twitter:image)["']/gi)) add(m[1]);
  for (const m of html.matchAll(/<link[^>]+rel=["']image_src["'][^>]*href=["']([^"']+)["']/gi)) add(m[1]);
  for (const m of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const walk = (o: any) => { if (!o || typeof o !== "object") return; if (Array.isArray(o)) return o.forEach(walk);
        const im = o.image; if (typeof im === "string") add(im); else if (Array.isArray(im)) im.slice(0, 3).forEach((x: any) => add(typeof x === "string" ? x : x?.url)); else if (im?.url) add(im.url);
        Object.values(o).forEach((v) => typeof v === "object" && walk(v)); };
      walk(JSON.parse(m[1]));
    } catch { /* bad JSON-LD */ }
  }
  return out.filter((u) => !/logo|sprite|favicon|icon|placeholder|banner/i.test(u)).slice(0, 4);
}

async function download(url: string) {
  try {
    const r = await get(url, 8000, "image/avif,image/webp,image/png,image/jpeg,*/*");
    const type = (r.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
    if (!r.ok || !/^image\/(jpeg|png|webp)$/.test(type)) return null;
    const buf = new Uint8Array(await r.arrayBuffer());
    if (buf.length < 6000 || buf.length > 3_500_000) return null;
    let s = ""; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    return { data: btoa(s), type, source: url };
  } catch { return null; }
}

async function openFoodFacts(barcode: string) {
  if (!/^\d{8,14}$/.test(barcode)) return [];
  try {
    const r = await get(`https://world.openfoodfacts.org/api/v2/product/${barcode}.json?fields=image_front_url,image_url`, 6000, "application/json");
    const j = await r.json(); const u = j?.product?.image_front_url ?? j?.product?.image_url; return u ? [u] : [];
  } catch { return []; }
}
async function commons(q: string, brand: string) {
  // free fallback: Wikimedia Commons photos whose file name contains the brand
  try {
    const u = `https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=search&gsrnamespace=6&gsrlimit=10&gsrsearch=${encodeURIComponent(q)}&prop=imageinfo&iiprop=url|mime&iiurlwidth=700&origin=*`;
    const r = await fetch(u, { headers: { "user-agent": "MuneemX/1.0 (https://muneemx.online)" } });
    const j = await r.json(); const words = brand.toLowerCase().split(/\s+/).filter((w) => w.length > 1);
    return Object.values(j?.query?.pages ?? {}).sort((a: any, b: any) => (a.index ?? 0) - (b.index ?? 0))
      .filter((p: any) => words.every((w) => String(p.title).toLowerCase().includes(w)))
      .map((p: any) => p?.imageinfo?.[0]).filter((i: any) => i && /jpeg|png/.test(i.mime)).map((i: any) => i.thumburl ?? i.url).slice(0, 4);
  } catch { return []; }
}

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
  let key = Deno.env.get("ANTHROPIC_API_KEY") ?? "";
  if (req.method === "GET") return json({ ai: !!key });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  if (!(await signedIn(req))) return json({ error: "Please sign in again." }, 401);

  let b: { brand?: string; name?: string; pack?: string; sizeMl?: number; category?: string; barcode?: string };
  try { b = await req.json(); } catch { return json({ error: "Bad request" }, 400); }
  const brand = String(b.brand ?? "").slice(0, 80).trim(), name = String(b.name ?? "").slice(0, 80).trim();
  if (!brand) return json({ error: "Enter the brand first." }, 400);
  const size = b.sizeMl ? `${b.sizeMl}ml` : "";
  const label = [brand, name, b.pack && !["Piece", "Packet"].includes(b.pack) ? b.pack : "", size].filter(Boolean).join(" ");
  const barcode = String(b.barcode ?? "").replace(/\D/g, "");

  let cr: { id?: string; left?: number; error?: string } = {}, creditNote = "", aiUsed = false;
  if (key) {
    cr = await takeCredits(req, "photo-finder", 3);
    if (cr.error) { creditNote = cr.error; key = ""; }
  }
  let urls: string[] = [];
  const pages = new Set<string>();
  if (key) {
    try {
      const out = await claude(key, {
        model: MODEL, max_tokens: 1200,
        tools: [{ type: "web_search_20250305", name: "web_search", max_uses: 3, user_location: { type: "approximate", country: "IN" } }],
        messages: [{ role: "user", content: `Find web pages that show a clear product photo of this item sold in India: "${label}" (category: ${b.category ?? "liquor"}${barcode ? `, barcode ${barcode}` : ""}). Prefer the brand's official site, large online retailers and catalogue sites with a single bottle/pack photo on a plain background. Reply with only JSON: {"pages":[up to 8 page URLs],"images":[direct image URLs ending in .jpg/.png/.webp if you saw any]}` }],
      });
      for (const c of out.content ?? []) if (c.type === "web_search_tool_result" && Array.isArray(c.content)) c.content.forEach((r: any) => r?.url && pages.add(r.url));
      const j = jsonOf(textOf(out));
      (j?.pages ?? []).forEach((u: string) => typeof u === "string" && pages.add(u));
      urls.push(...(j?.images ?? []).filter((u: unknown) => typeof u === "string"));
      aiUsed = true;
    } catch (e) { console.error("search", e); }
  }
  // read the pages and collect their product images
  const found = await Promise.all([...pages].slice(0, 10).map(async (p) => {
    try { const r = await get(p, 7000, "text/html"); if (!r.ok) return []; return imagesFromHtml((await r.text()).slice(0, 600_000), r.url || p); } catch { return []; }
  }));
  urls.push(...found.flat());
  urls.push(...await openFoodFacts(barcode), ...await commons([brand, name].filter(Boolean).join(" "), brand), ...(name ? await commons(brand, brand) : []));
  urls = [...new Set(urls)].slice(0, 14);

  const imgs = (await Promise.all(urls.map(download))).filter(Boolean) as { data: string; type: string; source: string }[];
  if (!imgs.length) { if (!aiUsed) await refundCredits(cr.id); return json({ mode: key ? "ai" : "basic", candidates: [], credits_left: aiUsed ? cr.left : undefined, note: creditNote || "No photo found online for this product." }); }

  let picked = imgs.slice(0, 6);
  if (key) {
    try {
      const set = imgs.slice(0, 10);
      const content: any[] = [];
      set.forEach((im, i) => { content.push({ type: "text", text: `Image ${i + 1}:` }); content.push({ type: "image", source: { type: "base64", media_type: im.type, data: im.data } }); });
      content.push({ type: "text", text: `Which images clearly show this exact product: "${label}"? The brand and variant on the label must match (pack size may differ slightly). Reject logos, banners, lifestyle/people photos, gift sets, other brands and other variants. Rank the good ones, best first (clean single bottle/pack on a plain background is best). Reply with only JSON: {"good":[image numbers]}` });
      const out = await claude(key, { model: MODEL, max_tokens: 200, messages: [{ role: "user", content }] });
      const good: number[] = (jsonOf(textOf(out))?.good ?? []).filter((n: unknown) => Number.isInteger(n));
      picked = good.map((n) => set[n - 1]).filter(Boolean);
      aiUsed = true;
    } catch (e) { console.error("check", e); picked = imgs.slice(0, 6); }
    if (!aiUsed) await refundCredits(cr.id);
  }
  return json({ mode: key ? "ai" : "basic", candidates: picked.slice(0, 4), credits_left: key && aiUsed ? cr.left : undefined,
    note: creditNote ? creditNote + " Showing basic search results." : picked.length ? "" : "Photos were found online but none clearly matched this product." });
});
