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
