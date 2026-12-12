// Vercel serverless function: serves /p/<product-id> as a real page for Google and for WhatsApp/Facebook link previews.
// Needs two Vercel Environment Variables: SUPABASE_URL and SUPABASE_ANON_KEY (the same public values as config.js).
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

module.exports = async (req, res) => {
  const {SUPABASE_URL, SUPABASE_ANON_KEY} = process.env;
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  const origin = 'https://' + host;
  const id = String(req.query.id || '');
  const slug = /^[a-z0-9-]{1,60}$/i.test(String(req.query.s || '')) ? String(req.query.s) : '';
  const home = () => { res.statusCode = 302; res.setHeader('Location', '/'); res.end(); };
  if (!/^[0-9a-f-]{36}$/i.test(id) || !SUPABASE_URL || !SUPABASE_ANON_KEY) return home();
  try {
    const api = `${SUPABASE_URL}/rest/v1/products?id=eq.${id}&active=eq.true&select=id,name,brand,description,images,price,mrp,stock`;
    const r = await fetch(api, {headers: {apikey: SUPABASE_ANON_KEY, Authorization: 'Bearer ' + SUPABASE_ANON_KEY}});
    const p = (await r.json())?.[0];
    if (!p) return home();
    let html = await (await fetch(origin + '/index.html')).text();
    const title = `${p.name} | Nammude Kada`;
    const desc = (p.description || `Buy ${p.name} online in India with Cash on Delivery. ${p.brand || ''}`).replace(/\s+/g, ' ').slice(0, 155);
    const image = p.images?.[0] || origin + '/icon-512.png';
    const url = `${origin}/p/${p.id}`;
    const ld = {'@context': 'https://schema.org', '@type': 'Product', name: p.name, image: (p.images || []).slice(0, 3), description: desc,
      brand: p.brand ? {'@type': 'Brand', name: p.brand} : undefined, sku: p.id,
      offers: {'@type': 'Offer', url, priceCurrency: 'INR', price: String(p.price), availability: p.stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock', itemCondition: 'https://schema.org/NewCondition'}};
    const head = `<base href="/"><title>${esc(title)}</title><meta name="description" content="${esc(desc)}"><link rel="canonical" href="${url}">
<meta property="og:type" content="product"><meta property="og:title" content="${esc(p.name)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:image" content="${esc(image)}"><meta property="og:url" content="${url}">
<meta name="twitter:card" content="summary_large_image"><script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>
<script>if(!location.hash)location.hash='#/product/${p.id}${slug ? '/' + slug : ''}'</script>`;
    html = html.replace(/<title>[\s\S]*?<\/title>/i, '').replace(/<meta[^>]+(?:name="description"|property="og:[^"]*")[^>]*>/gi, '')
      .replace(/<head>/i, '<head>' + head)
      .replace(/<p class="loading">[\s\S]*?<\/p>/i, `<h1>${esc(p.name)}</h1><p>${esc(p.description || '')}</p><p>Price: ₹${esc(p.price)}</p>`);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=3600');
    res.end(html);
  } catch { home(); }
};
// Vercel serverless function: /sitemap.xml lists the home page and every visible product.
module.exports = async (req, res) => {
  const {SUPABASE_URL, SUPABASE_ANON_KEY} = process.env;
  const origin = 'https://' + (req.headers['x-forwarded-host'] || req.headers.host);
  let items = [];
  try {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/products?active=eq.true&select=id,created_at&order=created_at.desc&limit=5000`,
      {headers: {apikey: SUPABASE_ANON_KEY, Authorization: 'Bearer ' + SUPABASE_ANON_KEY}});
    const j = await r.json(); if (Array.isArray(j)) items = j;
  } catch { /* an empty product list still gives a valid sitemap */ }
  const urls = [`<url><loc>${origin}/</loc></url>`, ...['terms', 'privacy', 'refund-policy', 'shipping-policy'].map(x => `<url><loc>${origin}/${x}.html</loc></url>`), ...items.map(p => `<url><loc>${origin}/p/${p.id}</loc><lastmod>${String(p.created_at).slice(0, 10)}</lastmod></url>`)];
  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
  res.end(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.join('')}</urlset>`);
};
