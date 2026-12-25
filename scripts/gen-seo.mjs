// Builds sitemap.xml and static pages (p/<id>.html, c/<category>.html) from the live shop data.
// Run by .github/workflows/seo.yml. Needs Node 18+. No secrets used: it reads public product data only.
import fs from "node:fs";
const SITE = "https://bhagavanstore.in", NAME = "Bhagavan Imitation and Gifts";
const BASE = "https://firestore.googleapis.com/v1/projects/bhagavanimit/databases/(default)/documents/";
const val = v => v == null ? undefined : v.stringValue ?? v.integerValue ?? v.doubleValue ?? v.booleanValue ?? undefined;
async function list(col) {
  if (process.env.FIXTURE) return JSON.parse(fs.readFileSync(process.env.FIXTURE, "utf8"))[col] || [];
  const out = []; let tok = "";
  do {
    const r = await fetch(BASE + col + "?pageSize=300" + (tok ? "&pageToken=" + tok : ""));
    if (!r.ok) throw new Error(col + " HTTP " + r.status);
    const j = await r.json(); tok = j.nextPageToken || "";
    for (const d of j.documents || []) { const o = { id: d.name.split("/").pop() }; for (const [k, v] of Object.entries(d.fields || {})) o[k] = val(v); out.push(o); }
  } while (tok);
  return out;
}
const esc = s => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const clip = (t, n) => { t = String(t || "").replace(/\s+/g, " ").trim(); return t.length > n ? t.slice(0, n - 1).replace(/\s+\S*$/, "") + "..." : t; };
const products = (await list("products")).filter(p => p.name && p.price != null);
const cats = await list("categories");
if (!products.length) { console.log("No products returned, leaving files unchanged."); process.exit(0); }
const catLabel = n => { const c = cats.find(c => c.name === n); return (c && (c.label || c.name)) || n || ""; };
const tpl = fs.readFileSync("index.html", "utf8");
function page({ title, desc, path, image, ld, h1 }) {
  let h = tpl;
  h = h.replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(title)}</title>`);
  h = h.replace(/<meta name="description" content="[^"]*">/, `<meta name="description" content="${esc(desc)}">`);
  h = h.replace(/<link rel="canonical" href="[^"]*">/, `<link rel="canonical" href="${SITE}${path}">`);
  h = h.replace(/<meta property="og:title" content="[^"]*">/, `<meta property="og:title" content="${esc(title)}">`);
  h = h.replace(/<meta property="og:description" content="[^"]*">/, `<meta property="og:description" content="${esc(desc)}">`);
  h = h.replace(/<meta property="og:url" content="[^"]*">/, `<meta property="og:url" content="${SITE}${path}">`);
  if (image) h = h.replace(/<meta property="og:image" content="[^"]*">/, `<meta property="og:image" content="${esc(image)}">`);
  h = h.replace('<h1 class="sr" id="pageH1">' + NAME + "</h1>", `<h1 class="sr" id="pageH1"${ld ? " hidden" : ""}>${esc(h1)}</h1>`);
  if (ld) h = h.replace("</head>", `<script type="application/ld+json" id="ldProduct">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script></head>`);
  return h;
}
const clean = s => String(s).replace(/[\/\\?#%]/g, "-");
fs.rmSync("p", { recursive: true, force: true }); fs.rmSync("c", { recursive: true, force: true });
fs.mkdirSync("p", { recursive: true }); fs.mkdirSync("c", { recursive: true });
const urls = [SITE + "/", SITE + "/all", SITE + "/categories", SITE + "/offers"];
for (const c of cats) {
  if (!c.name) continue; const cl = c.label || c.name;
  const path = "/c/" + encodeURIComponent(c.name);
  fs.writeFileSync("c/" + clean(c.name) + ".html", page({ title: `${cl} - Buy Online | ${NAME}`, desc: `Shop ${cl} online at ${NAME}, Attur, Tamil Nadu. Affordable prices, cash on delivery, free delivery on orders of Rs 2,000 and above.`, path, h1: cl }));
  urls.push(SITE + path);
}
for (const p of products) {
  if (!/^[A-Za-z0-9_-]+$/.test(p.id)) continue;
  const path = "/p/" + p.id, cl = catLabel(p.cat), img = p.image && !String(p.image).startsWith("data:") ? p.image : "";
  const out = p.stock === false || Number(p.qty) === 0;
  const ld = { "@context": "https://schema.org", "@type": "Product", name: p.name, description: clip(p.desc || p.name, 300), image: img ? [img] : undefined, category: cl || undefined, brand: { "@type": "Brand", name: NAME }, offers: { "@type": "Offer", url: SITE + path, priceCurrency: "INR", price: String(p.price), availability: out ? "https://schema.org/OutOfStock" : "https://schema.org/InStock", seller: { "@type": "Organization", name: NAME } } };
  fs.writeFileSync("p/" + p.id + ".html", page({ title: clip(p.name, 55) + (cl ? " | " + cl : "") + " | " + NAME, desc: clip((p.desc ? p.desc + " " : "") + `Buy ${p.name} online from ${NAME}, Attur. Rs ${p.price}. Cash on delivery available.`, 158), path, image: img, ld, h1: p.name }));
  urls.push(SITE + path);
}
const today = new Date().toISOString().slice(0, 10);
fs.writeFileSync("sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` + urls.map(u => `<url><loc>${esc(u)}</loc><lastmod>${today}</lastmod></url>`).join("\n") + "\n</urlset>\n");
console.log("Wrote", urls.length, "URLs:", products.length, "products,", cats.length, "categories");
