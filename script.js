/* Supabase keys are in config.js */
const ADMIN = !!window.ADMIN_PANEL;
const sb = SUPABASE_URL && SUPABASE_ANON_KEY && window.supabase ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY) : null;
const recovering = location.hash.includes('type=recovery');
const STATUSES = ['Order Placed','Confirmed','Processing','Shipped','Out for Delivery','Delivered','Cancelled','Returned','Refunded'];
const NEXT = {'Order Placed':['Confirmed','Cancelled'],'Confirmed':['Processing','Cancelled'],'Processing':['Shipped','Cancelled'],
  'Shipped':['Out for Delivery','Returned'],'Out for Delivery':['Delivered','Returned'],'Delivered':['Returned'],
  'Cancelled':['Refunded'],'Returned':['Refunded'],'Refunded':[]};
const COLORS = ['#ff7a18','#7b2ff7','#ff2e88','#2d7dff','#009e8a','#d98200','#c03bff','#e8434f'];
const TAGS = {trending:'🔥 Trending products',best:'🏆 Best-selling products',new:'✨ New arrivals',today:"🎁 Today's special offers",deal:'💥 Best deals'};
const WORDS = {
  en:{categories:'Categories',home:'Home',shop:'Shop',cart:'Cart',wishlist:'Wishlist',orders:'Orders',reseller:'Reseller',account:'Account',add:'Add to cart',buy:'Buy Now',shopnow:'Shop Now',become:'Become a Reseller'},
  ml:{categories:'വിഭാഗങ്ങൾ',home:'ഹോം',shop:'ഷോപ്പ്',cart:'കാർട്ട്',wishlist:'ഇഷ്ടങ്ങൾ',orders:'ഓർഡറുകൾ',reseller:'റീസെല്ലർ',account:'അക്കൗണ്ട്',add:'കാർട്ടിൽ ചേർക്കൂ',buy:'വാങ്ങൂ',shopnow:'ഷോപ്പ് ചെയ്യൂ',become:'റീസെല്ലർ ആകൂ'},
  hi:{categories:'श्रेणियाँ',home:'होम',shop:'शॉप',cart:'कार्ट',wishlist:'पसंद',orders:'ऑर्डर',reseller:'रीसेलर',account:'खाता',add:'कार्ट में डालें',buy:'अभी खरीदें',shopnow:'खरीदारी करें',become:'रीसेलर बनें'}
};

/* ---------- helpers ---------- */
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const inr = n => '₹' + Number(n || 0).toLocaleString('en-IN');
const list = s => String(s || '').split(',').map(x => x.trim()).filter(Boolean);
const date = d => new Date(d).toLocaleDateString('en-IN');
const local = (k, v) => { try { if (v === undefined) return JSON.parse(localStorage.getItem(k)); localStorage.setItem(k, JSON.stringify(v)); } catch { return null; } };
const S = {user:null, profile:null, cats:[], products:[], settings:{}, cart:local('bn_cart') || [], wish:local('bn_wish') || [], lang:local('bn_lang') || 'en', stores:{}, sold:{}};
const t = k => WORDS[S.lang]?.[k] || WORDS.en[k];
const isAdmin = () => S.profile?.role === 'admin';
let toastTimer;
function toast(m) { const el = $('#toast'); el.textContent = m; el.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 3500); }
async function q(request) { const {data, error} = await request; if (error) throw new Error(error.message); return data; }
const need = () => { if (!sb) throw new Error('Add your Supabase keys in script.js first'); };

/* ---------- sample catalogue, shown only before keys are added ---------- */
function demoData() {
  S.cats = [["Women's Fashion",'👗'],["Men's Fashion",'👔'],['Kids Fashion','🧸'],['Beauty & Personal Care','💄'],['Home & Kitchen','🍳'],['Electronics','🎧'],['Footwear','👟'],['Bags & Accessories','👜'],['Watches','⌚'],['Jewellery','💍'],['Home Decor','🪴'],['Grocery','🛒'],['Other Products','🎁']]
    .map(([name, icon], i) => ({id:i + 1, name, icon}));
  S.products = [['Festive Kurti',1,899,500,'trending,new,flash'],['Casual Shirt',2,999,649,'best,deal,flash'],['Kids Party Set',3,699,449,'new,today'],['Glow Care Kit',4,799,599,'trending,today,flash'],
    ['Steel Lunch Box',5,649,399,'best,flash'],['Wireless Earbuds',6,2499,1299,'trending,deal'],['Running Shoes',7,1799,1099,'new,deal,best'],['Classic Watch',9,1999,999,'best,today,trending']]
    .map(([name, c, mrp, price, tags], i) => ({id:'demo' + i, name, category_id:c, mrp, price, max_price:Math.round(price * 1.4), stock:10, tags, brand:'Sample brand ' + (i % 4 + 1), images:[], description:'Sample item for design preview.', specs:'Sample', sizes:'', colors:'', active:true}));
  S.settings = {banner_title:"India's most colourful shopping bazaar", banner_text:'Shop the latest, or share and earn on every delivered order.', return_days:7};
}

async function loadBase() {
  if (!sb) return demoData();
  const [cats, products, settings] = await Promise.all([
    q(sb.from('categories').select('*').order('sort').order('id')),
    q(sb.from('products').select('*').order('created_at', {ascending:false}).limit(1000)),
    q(sb.from('settings').select('*').single())]);
  Object.assign(S, {cats, products, settings});
  const {data:bn} = await sb.from('banners').select('*').order('sort').order('id');  // empty until banners.sql is run
  S.banners = bn || [];
  const {data:sold} = await sb.rpc('sold_counts');  // empty until update.sql is run
  S.sold = Object.fromEntries((sold || []).map(x => [x.product_id, x.sold]));
}
async function loadUser() {
  if (!sb) return;
  const {data:{session}} = await sb.auth.getSession();
  S.user = session?.user || null;
  S.profile = S.user ? await q(sb.from('profiles').select('*').eq('id', S.user.id).maybeSingle()) : null;
  if (S.user && !S.profile) { await sb.auth.signOut(); S.user = null; toast('Account profile not found. Please contact support.'); }
}
/* Store details and that reseller's selling prices, cached per visit */
async function store(slug) {
  if (!slug || !sb) return null;
  if (!(slug in S.stores)) {
    const info = (await q(sb.rpc('store_info', {p_slug:slug})))[0];
    if (info) { const rows = await q(sb.from('reseller_prices').select('product_id,price').eq('reseller_id', info.id));
      info.slug = slug; info.prices = Object.fromEntries(rows.map(r => [r.product_id, r.price])); }
    S.stores[slug] = info || null;
  }
  return S.stores[slug];
}

/* ---------- view pieces ---------- */
const youtubeId = url => String(url || '').match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:[^#]*&)?v=|shorts\/|embed\/|live\/))([A-Za-z0-9_-]{11})/)?.[1] || '';
function video(url) {
  const yt = youtubeId(url);
  if (yt) return {site:'YouTube', embed:'https://www.youtube-nocookie.com/embed/' + yt, link:'https://youtu.be/' + yt};
  try {
    const u = new URL(url);
    if (u.protocol === 'https:' && /^((www|m|web)\.)?facebook\.com$|^fb\.watch$/.test(u.hostname))
      return {site:'Facebook', embed:'https://www.facebook.com/plugins/video.php?show_text=false&href=' + encodeURIComponent(u.href), link:u.href};
  } catch {}
  return null;
}
const prod = id => S.products.find(p => p.id === id);
const priceFor = (p, st) => st?.prices[p.id] && st.id !== S.user?.id ? Math.min(p.max_price, Math.max(p.price, st.prices[p.id])) : p.price;
const catIndex = id => Math.max(0, S.cats.findIndex(c => c.id === id));
function picture(p, i = 0) {
  if (p.images?.[i]) return p.images[i];
  const n = catIndex(p.category_id), c = COLORS[(n + i) % COLORS.length], c2 = COLORS[(n + i + 2) % COLORS.length], icon = S.cats[n]?.icon || '🛍️';
  return 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 500"><defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="${c}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs><rect width="400" height="500" fill="url(#g)"/><circle cx="200" cy="250" r="140" fill="#fff" opacity=".28"/><text x="200" y="305" font-size="150" text-anchor="middle">${esc(icon)}</text></svg>`);
}
const onWeb = () => /^https?:$/.test(location.protocol) && !/^(localhost|127\.)/.test(location.hostname);
const siteBase = () => onWeb() ? location.origin + '/' : location.href.split('#')[0].replace('admin.html', 'index.html');
// on the live site a product link is /p/<id>, a real page that Google and WhatsApp can read
const link = (p, slug) => onWeb() ? location.origin + '/p/' + p.id + (slug ? '?s=' + encodeURIComponent(slug) : '') : siteBase() + '#/product/' + p.id + (slug ? '/' + slug : '');
const PAGE = 12;  // products added each time the visitor scrolls near the bottom
const SWATCH = {black:'#111111', white:'#ffffff', red:'#e11d2e', blue:'#2563eb', navy:'#1e2a5a', 'navy blue':'#1e2a5a', green:'#16a34a', olive:'#6b7a2a', 'olive green':'#6b7a2a', yellow:'#facc15', pink:'#f9a8d4', grey:'#6b7280', gray:'#6b7280', 'dark grey':'#374151', maroon:'#7f1d1d', purple:'#7c3aed', orange:'#f97316', brown:'#7c4a21', beige:'#e8d9b5', cream:'#f5ecd0', 'sky blue':'#7dd3fc', 'light blue':'#93c5fd', 'royal blue':'#1d4ed8', lavender:'#c4b5fd', teal:'#0d9488', mustard:'#d4a017', peach:'#fdba9b', wine:'#722f37', khaki:'#bdb76b', magenta:'#d946ef', gold:'#d4af37', silver:'#c0c0c0', charcoal:'#374151', mint:'#a7f3d0', 'baby pink':'#fbcfe8', 'light green':'#86efac', coffee:'#6f4e37'};
const picks = (p, k) => { const a = list(p[k + 's']); if (a.length < 2) return '';
  return `<div class="picks ${k}">${a.map(v => { const hex = k === 'color' && SWATCH[v.toLowerCase()];
    return hex ? `<button type="button" class="chip sw" data-a="pick" data-k="${k}" data-v="${esc(v)}" title="${esc(v)}" aria-label="${esc(v)}" style="background:${hex}"></button>`
      : `<button type="button" class="chip" data-a="pick" data-k="${k}" data-v="${esc(v)}">${esc(v)}</button>`; }).join('')}</div>`; };
function card(p, st) {
  const price = priceFor(p, st), off = Math.round((1 - price / p.mrp) * 100), slug = st?.slug || '', wished = S.wish.includes(p.id), href = `#/product/${p.id}${slug ? '/' + slug : ''}`;
  return `<article class="card">
    <button class="heart" data-a="wish" data-id="${p.id}" aria-label="Wishlist">${wished ? '♥' : '♡'}</button>
    <button class="sharebtn" data-a="share" data-id="${p.id}" data-s="${esc(slug)}" aria-label="Share">📤</button>
    <a class="frame" href="${href}"><img class="pic" loading="lazy" src="${esc(picture(p))}" alt="${esc(p.name)}"></a>
    <div class="body"><h3><a href="${href}">${esc(p.name)}</a></h3>
    ${S.sold[p.id] ? `<span class="sold2">${S.sold[p.id]} Sold</span>` : ''}
    <div class="pr"><span class="price">${inr(price)}</span>${off > 0 ? `<del>${inr(p.mrp)}</del><b class="off">${off}% OFF</b>` : ''}</div>
    ${picks(p, 'color')}${picks(p, 'size')}
    <button class="addbtn" data-a="add" data-id="${p.id}" data-s="${esc(slug)}" ${p.stock < 1 ? 'disabled' : ''}>${p.stock < 1 ? 'Sold out' : '🛒 ' + t('add')}</button></div></article>`;
}
const catPic = c => c.image ? `<img src="${esc(c.image)}" alt="${esc(c.name)}" loading="lazy">` : `<i>${esc(c.icon)}</i>`;
const catRow = () => `<div class="catwrap"><div class="catrow" id="catrow">${S.cats.map((c, i) => `<a class="cring" href="#/shop/${c.id}"><span class="ring g${i % 6}">${catPic(c)}</span><b>${esc(c.name)}</b></a>`).join('')}</div><button class="arrow r" data-a="catnext" aria-label="Next">›</button></div>`;
const grid = (a, st) => a.length ? `<div class="grid">${a.map(p => card(p, st)).join('')}</div>` : '<p class="box">Nothing here yet 🌈</p>';
const section = (title, a) => a.length ? `<h2>${title}</h2>${grid(a.slice(0, 8))}` : '';
const table = (head, rows) => `<div class="scroll"><table><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr>${rows.join('') || `<tr><td colspan="${head.length}">No records yet</td></tr>`}</table></div>`;
const stats = items => `<div class="stats">${items.map(([k, v], i) => `<div class="stat g${i % 6}">${k}<b>${v}</b></div>`).join('')}</div>`;
const field = (name, label, value = '', attrs = 'required') => `<label>${label}<br><input name="${name}" value="${esc(value)}" ${attrs}></label>`;
const PHONE = 'required pattern="[6-9][0-9]{9}" inputmode="numeric" maxlength="10"';
const reviewList = a => a.map(v => `<div class="box"><span style="color:#d98200">${'★'.repeat(v.rating)}</span> <b>${esc(v.author)}</b><p>${esc(v.body)}</p></div>`).join('') || '<p class="box">No reviews yet.</p>';
const catTiles = () => `<div class="cats">${S.cats.map((c, i) => `<a class="cat g${i % 6}" href="#/shop/${c.id}"><i>${esc(c.icon)}</i>${esc(c.name)}</a>`).join('')}</div>`;
const search = (text, cat, min, max, brand, sort) => {
  const out = S.products.filter(p => p.active && (!cat || p.category_id === +cat) && (!brand || p.brand === brand) && (!min || p.price >= +min) && (!max || p.price <= +max)
    && (!text || `${p.name} ${p.brand} ${p.description}`.toLowerCase().includes(text.toLowerCase())));
  if (sort === 'low') out.sort((a, b) => a.price - b.price);
  if (sort === 'high') out.sort((a, b) => b.price - a.price);
  return out;
};
const shipFee = () => S.settings.ship_fee ?? 49;
const freeAbove = () => S.settings.free_above ?? 499;
const delivery = total => S.settings.free_delivery || (freeAbove() > 0 && total >= freeAbove()) ? 0 : shipFee();
const deliveryText = () => S.settings.free_delivery ? 'Free delivery across India' : S.settings.shiprocket_enabled ? 'Delivery charge by pincode, shown at checkout' : !shipFee() ? 'Free delivery' : freeAbove() > 0 ? `Free delivery from ${inr(freeAbove())}, otherwise ${inr(shipFee())}` : `Delivery charge ${inr(shipFee())}`;
const cartLines = async () => Promise.all(S.cart.filter(i => prod(i.id)).map(async i => { const st = await store(i.slug); return {...i, p:prod(i.id), unit:priceFor(prod(i.id), st)}; }));
const needLogin = () => !sb ? '<div class="box"><h3>🔑 Connect Supabase to use this page</h3><p>Add your project URL and anon key at the top of script.js, and run schema.sql in Supabase.</p></div>' : authForms();
const authForms = () => `<div class="two"><form id="login" class="box"><h3>👋 Log in</h3>${field('email','Email','','required type="email"')}${field('password','Password','','required type="password"')}<button>Log in</button><button type="button" class="alt" data-a="forgot">Forgot password?</button></form>
  <form id="register" class="box"><h3>🎉 Create account</h3>${field('name','Full name')}${field('phone','Indian mobile number','',PHONE)}${field('email','Email','','required type="email"')}${field('password','Password (6+ characters)','','required type="password" minlength="6"')}<small>By creating an account you agree to our <a href="terms.html" target="_blank" rel="noopener">Terms &amp; Conditions</a> and <a href="privacy.html" target="_blank" rel="noopener">Privacy Policy</a>.</small><button class="teal">Register</button></form></div>`;

/* ---------- pages (each returns HTML) ---------- */
const pages = {
  async '' () {
    const live = S.products.filter(p => p.active), tag = x => live.filter(p => list(p.tags).includes(x));
    const reviews = sb ? await q(sb.from('reviews').select('*').order('created_at', {ascending:false}).limit(3)) : [];
    const liked = new Set(live.filter(p => S.wish.includes(p.id)).map(p => p.category_id));
    const recommended = [...live].sort((a, b) => liked.has(b.category_id) - liked.has(a.category_id));
    S.feed = recommended;
    const brands = [...new Set(live.map(p => p.brand).filter(Boolean))].slice(0, 12);
    const s = S.settings;
    const nb = (S.banners || []).length;
    const slider = nb ? `<div class="sw"><div class="slider" id="slider">${S.banners.map(b => { const img = `<img src="${esc(b.image)}" alt="" loading="lazy">`; return b.link ? `<a class="slide" href="${esc(b.link)}">${img}</a>` : `<div class="slide">${img}</div>`; }).join('')}</div>${nb > 1 ? `<button class="arrow l" data-a="sprev" aria-label="Previous">‹</button><button class="arrow r" data-a="snext" aria-label="Next">›</button><div class="dots" id="dots">${S.banners.map((b, i) => `<i class="${i ? '' : 'on'}"></i>`).join('')}</div>` : ''}</div>` : '';
    const hero = nb ? '' : `<section class="hero"><div class="copy"><h1>${esc(s.banner_title)}</h1><p>${esc(s.banner_text)}</p>
      <a class="btn sun" href="#/shop">${t('shopnow')} →</a> <a class="btn alt" href="#/reseller">${t('become')}</a></div>
      ${s.banner_image ? `<img class="banner-img" src="${esc(s.banner_image)}" alt="">` : '<span class="float a">🛍️</span><span class="float b">👟</span><span class="float c">🎧</span>'}</section>`;
    return `${slider}${hero}
    <h2 class="c">Shop by Category</h2>${catRow()}
    <div class="promos"><a class="promo g2" href="#/shop"><b>Delivery 🚚</b>${deliveryText()}</a><a class="promo g1" href="#/reseller"><b>Earn from home 💰</b>No stock needed</a><a class="promo g3" href="#/orders"><b>Track live 📦</b>Every order, every step</a></div>
    ${tag('flash').length ? `<section class="flash"><h2>⚡ Flash sale <small>ends in</small> <span id="timer"></span></h2>${grid(tag('flash').slice(0, 4))}</section>` : ''}
    <div class="explore" id="products"><div class="pillbtn"><i>✦</i> Explore Our Collection <i>✦</i></div><small>DISCOVER YOUR NEXT FAVORITE LOOK</small></div>
    <div class="grid homegrid" id="homegrid">${recommended.slice(0, PAGE).map(p => card(p)).join('')}</div>
    <div id="more" ${recommended.length > PAGE ? '' : 'hidden'}><span class="spin"></span></div>
    <h2>Customer reviews</h2>${reviewList(reviews)}
    <h2>Why shop with us</h2>${stats([['Pay when it arrives','💵 COD'],['Easy returns', `↩️ ${s.return_days} days`],['Order tracking','📦 Live'],['Made for India','🇮🇳 ₹']])}
    <section class="earn"><h2>Your phone can be your shop 📱</h2><p>Share products, set your price, keep the difference.</p>
      <div class="calc"><div>Base price<b>₹500</b></div><div>You sell at<b>₹650</b></div><div>Your profit<b>₹150</b></div></div><a class="btn sun" href="#/reseller">Start earning</a></section>`;
  },
  async categories () {
    const live = S.products.filter(p => p.active), n = id => live.filter(p => p.category_id === id).length;
    return `<div class="catshead"><h1>All Categories</h1><p>${S.cats.length} categories · ${live.length} products</p><label class="find">🔍 <input id="catfind" placeholder="Find a category" autocomplete="off"></label></div>
    <div class="catgrid" id="catgrid">${S.cats.map((c, i) => `<a class="catcard" data-n="${esc(c.name.toLowerCase())}" href="#/shop/${c.id}"><span class="ring g${i % 6}">${catPic(c)}</span><b>${esc(c.name)}</b><small>${n(c.id)} ${n(c.id) === 1 ? "product" : "products"}</small></a>`).join('')}</div>`;
  },
  async shop (cat = '', brand = '', text = '') {
    const c = +cat || '', b = decodeURIComponent(brand), s = decodeURIComponent(text);
    return `<h2>Shop</h2><div class="chips">${S.cats.map((x, i) => `<a class="g${i % 6} ${x.id === c ? 'on' : ''}" href="#/shop/${x.id}">${esc(x.icon)} ${esc(x.name)}</a>`).join('')}</div>
    <form id="filter" class="box row"><input name="q" placeholder="Search" value="${esc(s)}"><input type="hidden" name="brand" value="${esc(b)}">
      <select name="cat"><option value="">All categories</option>${S.cats.map(x => `<option value="${x.id}" ${x.id === c ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>
      <input name="min" type="number" min="0" placeholder="Min ₹"><input name="max" type="number" min="0" placeholder="Max ₹">
      <select name="sort"><option value="">Newest</option><option value="low">Price: low to high</option><option value="high">Price: high to low</option></select></form>
    <div id="results">${grid(search(s, c, 0, 0, b))}</div>`;
  },
  async product (id, slug = '') {
    const p = prod(id); if (!p) return '<h2>Product not found</h2>';
    const st = await store(slug), price = priceFor(p, st), off = Math.round((1 - price / p.mrp) * 100);
    const reviews = sb ? await q(sb.from('reviews').select('*').eq('product_id', id).order('created_at', {ascending:false})) : [];
    const options = (key, label) => list(p[key]).length ? `<label><b>${label}</b> <select id="${key}">${list(p[key]).map(v => `<option>${esc(v)}</option>`).join('')}</select></label> ` : '';
    const count = Math.max(1, p.images?.length || 0), s = esc(st?.slug || '');
    document.title = p.name + ' | Nammude Kada';
    return `<div class="two"><div><img id="main" class="pic" src="${esc(picture(p))}" alt="${esc(p.name)}">${count > 1 ? `<div class="thumbs">${p.images.map((u, i) => `<img data-a="thumb" src="${esc(u)}" alt="View ${i + 1}">`).join('')}</div>` : ''}</div>
    <div><h2>${esc(p.name)}</h2>${st ? `<p>Sold by <a href="#/store/${s}"><b>${esc(st.store_name)}</b></a></p>` : ''}
      <span class="price">${inr(price)}</span><del>${inr(p.mrp)}</del>${off > 0 ? `<span class="off">${off}% off</span>` : ''}
      <p>${esc(p.description)}</p><p><span class="pill">${p.stock > 0 ? p.stock + ' in stock' : 'Out of stock'}</span> ${S.sold[p.id] ? `<span class="sold">🛍️ ${S.sold[p.id]} bought</span>` : ''}</p>${options('sizes','Size')}${options('colors','Colour')}
      <div class="buy"><button data-a="add" data-id="${p.id}" data-s="${s}" ${p.stock < 1 ? 'disabled' : ''}>🛒 ${t('add')}</button><button class="teal" data-a="buy" data-id="${p.id}" data-s="${s}" ${p.stock < 1 ? 'disabled' : ''}>⚡ ${t('buy')}</button></div>
      <button class="alt" data-a="wish" data-id="${p.id}">${S.wish.includes(p.id) ? '♥ Saved' : '♡ ' + t('wishlist')}</button><button class="alt" data-a="share" data-id="${p.id}" data-s="${s}">📤 Share photo and details</button>
      ${video(p.video_url) ? `<div class="box"><h3>▶️ Product video</h3><iframe class="video" src="${esc(video(p.video_url).embed)}" title="Product video" loading="lazy" referrerpolicy="strict-origin-when-cross-origin" allow="encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe><a class="btn alt" href="${esc(video(p.video_url).link)}" target="_blank" rel="noopener">Watch on ${video(p.video_url).site} ↗</a></div>` : ''}
      <div class="box"><h3>📋 Specifications</h3><ul style="padding-left:18px">${String(p.specs || '').split(';').filter(x => x.trim()).map(x => `<li>${esc(x.trim())}</li>`).join('') || '<li>Not provided</li>'}</ul></div>
      <div class="box"><h3>🚚 Delivery</h3><p>${deliveryText()}. Estimated 4–7 days. Returns within ${S.settings.return_days} days of delivery.</p></div></div></div>
    <h2>Reviews</h2>${reviewList(reviews)}
    ${S.user ? `<form id="review" class="box" data-id="${p.id}"><h3>Rate this product (after delivery)</h3><select name="rating"><option value="5">★★★★★</option><option value="4">★★★★</option><option value="3">★★★</option><option value="2">★★</option><option value="1">★</option></select><textarea name="body" required maxlength="1000" placeholder="Your review"></textarea><button>Submit review</button></form>` : ''}
    ${section('Related products', S.products.filter(x => x.active && x.category_id === p.category_id && x.id !== id).slice(0, 4))}`;
  },
  async done (id) {
    if (!S.user) return needLogin();
    const o = await q(sb.from('orders').select('*').eq('id', id).eq('user_id', S.user.id).maybeSingle());
    if (!o) return '<h2>Order not found</h2>';
    return `<section class="hero"><div class="copy"><h1>🎉 Order confirmed!</h1><p>Thank you, ${esc(S.profile.name)}. Your order ID is</p>
      <p style="font-size:clamp(22px,6vw,38px);font-weight:800;background:#ffffff33;display:inline-block;border-radius:16px;padding:6px 18px">${esc(o.order_no || '#' + o.id)}</p>
      <p>${o.pay_method === 'installment' ? (o.installments_paid ? 'First payment received: ' + inr(o.installment_upfront) + '. Then ' + inr(o.installment_amount) + ' after 30 days and ' + inr(o.installment_amount) + ' after 60 days, automatically. 0% interest, ₹0 late fee.' : 'Complete the first payment of ' + inr(o.installment_upfront) + ' to confirm your order.') : o.pay_method === 'cod' ? 'Pay ' + inr(o.total) + ' in cash when it arrives.' : o.pay_status === 'paid' ? 'Payment received: ' + inr(o.total) : 'Total to pay: ' + inr(o.total)}${o.courier_name ? ' Courier: ' + esc(o.courier_name) + (o.etd ? ', expected by ' + esc(o.etd) : '') + '.' : ''}</p>
      <a class="btn sun" href="#/orders">Track my orders</a> <a class="btn alt" href="#/shop">Continue shopping</a>
      ${(() => { const wa = String(S.settings.whatsapp || '').replace(/\D/g, ''); if (!wa) return ''; const msg = `Hi Nammude Kada, I confirm my order ${o.order_no || '#' + o.id}.\nName: ${S.profile.name}\nTotal: ${inr(o.total)}\nPayment: ${o.pay_method === 'cod' ? 'Cash on Delivery' : o.pay_method === 'installment' ? '3-part installment' : 'Online'}`; return `<a class="btn teal" target="_blank" rel="noopener" href="https://wa.me/${wa}?text=${encodeURIComponent(msg)}">✅ Confirm on WhatsApp</a>`; })()}
      ${o.pay_method === 'online' && o.pay_status === 'unpaid' ? `<button class="teal" data-a="pay" data-id="${o.id}">Pay now</button>` : ''}${o.pay_method === 'installment' && !o.installments_paid ? `<button class="teal" data-a="payinst" data-id="${o.id}">Pay ${inr(o.installment_upfront)} now</button>` : ''}</div></section>`;
  },
  async wishlist () { return '<h2>💖 Wishlist</h2>' + grid(S.wish.map(prod).filter(Boolean)); },
  async cart () {
    const lines = await cartLines();
    if (!lines.length) return '<h2>Your cart is empty 🛒</h2><a class="btn" href="#/shop">' + t('shopnow') + '</a>';
    const total = lines.reduce((s, i) => s + i.unit * i.qty, 0);
    return `<h2>Your cart</h2>${table(['Item','Price','Quantity',''], lines.map((i, n) => `<tr><td>${esc(i.p.name)} ${esc(i.size)} ${esc(i.color)}</td><td>${inr(i.unit)}</td>
      <td><button class="alt" data-a="dec" data-n="${n}">−</button> ${i.qty} <button class="alt" data-a="inc" data-n="${n}">+</button></td><td><button class="alt" data-a="rm" data-n="${n}">Remove</button></td></tr>`))}
      <div class="box"><h3>Subtotal: <span class="price">${inr(total)}</span></h3><a class="btn" href="#/checkout">Checkout →</a></div>`;
  },
  async checkout () {
    if (!S.user) return '<h2>Log in to checkout</h2>' + needLogin();
    const lines = await cartLines(); if (!lines.length) return pages.cart();
    const total = lines.reduce((s, i) => s + i.unit * i.qty, 0), a = S.profile.address || {};
    const dues = await myDues();
    const noCod = lines.some(i => i.p.cod_allowed === false);
    const noPay = noCod && !S.settings.online_enabled && !S.settings.pay_link && !S.settings.installments_enabled;
    return `<h2>Checkout</h2>${duesBox(dues)}<div id="shipinfo" class="box">${S.settings.shiprocket_enabled ? 'Enter your 6-digit pincode to see the delivery charge.' : summary(total, delivery(total))}</div>
    <form id="order" class="box"><h3>📍 Delivery address</h3>${field('name','Full name', a.name || S.profile.name)}${field('phone','Mobile', a.phone || S.profile.phone, PHONE)}${field('alt_phone','Alternate mobile (optional)', a.alt_phone, 'pattern="[6-9][0-9]{9}" inputmode="numeric" maxlength="10"')}
      ${field('pin','Pincode (6 digits)', a.pin, 'required pattern="[1-9][0-9]{5}" inputmode="numeric" maxlength="6"')}${field('state','State', a.state || 'Kerala')}${field('city','City / town (filled from pincode)', a.city)}
      ${field('house','House / flat / building no.', a.house || a.line, 'required maxlength="120"')}${field('area','Road name / area / colony', a.area, 'required maxlength="120"')}${field('landmark','Landmark (optional), e.g. near mosque or school', a.landmark, 'maxlength="80"')}
      <fieldset class="plans"><legend>Address type</legend><label><input type="radio" name="type" value="Home" ${a.type === 'Work' ? '' : 'checked'}> 🏠 Home</label><label><input type="radio" name="type" value="Work" ${a.type === 'Work' ? 'checked' : ''}> 🏢 Work</label></fieldset>
      ${lines[0].slug ? '' : field('coupon','Coupon code (optional)','','')}
      ${S.settings.installments_enabled ? `<fieldset class="plans"><legend>Payment plan</legend>
        <label><input type="radio" name="plan" value="full" checked> Pay Full Amount</label>
        <label><input type="radio" name="plan" value="installment"> 3-Part Installment (60% Now, 0% Interest)</label></fieldset><div id="instbox"></div>` : ''}
      <label id="paylabel">Payment method<br><select name="pay">${noCod ? '' : '<option value="cod">💵 Cash on Delivery (COD)</option>'}${S.settings.online_enabled ? '<option value="online">💳 Online Payment (Prepaid): UPI, card, net banking</option>' : ''}${S.settings.pay_link ? '<option value="link">🔗 Prepaid via Razorpay payment link</option>' : ''}</select></label>${noCod ? '<p class="pill" style="background:#fff0d6;color:#8a4b00">Cash on Delivery is not available for an item in your cart. Pay online.</p>' : ''}${noPay ? '<p><b>Online payment is not set up yet. Please contact us.</b></p>' : ''}<button class="teal" data-block="${noPay || dues.length ? 1 : ''}" ${noPay || dues.length || S.settings.shiprocket_enabled ? 'disabled' : ''}>Place order</button></form>`;
  },
  async orders () {
    if (!S.user) return needLogin();
    const orders = await q(sb.from('orders').select('*, order_items(*)').eq('user_id', S.user.id).order('id', {ascending:false}));
    const dues = await myDues();
    return '<h2>📦 My orders</h2>' + duesBox(dues) + (orders.map(o => `<div class="box"><b>Order ${esc(o.order_no || '#' + o.id)}</b> · ${date(o.created_at)} · <span class="price">${inr(o.total)}</span>
      <p><span class="pill">${o.status}</span> ${payLabel(o)}</p>${o.pay_method === 'installment' ? instSchedule(o) : ''}${o.courier_name ? `<p>🚚 ${esc(o.courier_name)}${o.etd ? ' · expected by ' + esc(o.etd) : ''}</p>` : ''}
      ${o.pay_method === 'link' && o.pay_status === 'unpaid' && o.status === 'Order Placed' && S.settings.pay_link ? `<p>Pay exactly <b>${inr(o.total)}</b> and write <b>Order ${o.id}</b> in the payment note. We confirm after checking the payment.</p><a class="btn teal" href="${esc(S.settings.pay_link)}" target="_blank" rel="noopener">Pay with Razorpay</a>` : ''}
      <div class="track">${(STATUSES.indexOf(o.status) < 6 ? STATUSES.slice(0, 6) : [o.status]).map(s => `<span class="${STATUSES.indexOf(s) <= STATUSES.indexOf(o.status) ? 'done' : ''}">${s}</span>`).join('')}</div>
      <ul style="padding-left:18px">${o.order_items.map(i => `<li>${esc(i.name)} × ${i.qty} — ${inr(i.price)} ${o.status === 'Delivered' && i.product_id ? `<a class="btn alt" href="#/product/${i.product_id}">Review</a>` : ''}</li>`).join('')}</ul>
      ${o.pay_method === 'online' && o.pay_status === 'unpaid' && o.status === 'Order Placed' ? `<button class="teal" data-a="pay" data-id="${o.id}">Pay now</button>` : ''}
      ${o.pay_method === 'installment' && !o.installments_paid && o.status === 'Order Placed' ? `<button class="teal" data-a="payinst" data-id="${o.id}">Pay ${inr(o.installment_upfront)} now</button>` : ''}${NEXT[o.status].includes('Cancelled') && !(o.pay_method === 'installment' && o.installments_paid > 0) ? `<button class="alt" data-a="cancel" data-id="${o.id}">Cancel order</button>` : ''}</div>`).join('') || '<p class="box">No orders yet.</p>');
  },
  async account () {
    if (!S.user) return needLogin();
    const p = S.profile;
    return `<h2>Hello, ${esc(p.name || p.email)} 👋</h2><form id="profile" class="box">${field('name','Name', p.name)}${field('phone','Mobile', p.phone, PHONE)}<button>Save</button></form>
      <form id="password" class="box">${field('password','New password','','required type="password" minlength="6"')}<button class="alt">Change password</button></form>
      <a class="btn teal" href="#/orders">My orders</a><a class="btn" href="#/reseller">Reseller</a>${isAdmin() ? '<a class="btn sun" href="admin.html">Admin panel</a>' : ''}<button class="alt" data-a="logout">Log out</button>`;
  },
  async reseller () {
    if (!S.user) return `<section class="earn"><h2>Become a reseller 💰</h2><p>Free to join. Create an account or log in below.</p></section>` + needLogin();
    const p = S.profile;
    if (p.blocked) return '<h2>Your reseller account is blocked. Contact support.</h2>';
    if (!p.slug) return `<form id="join" class="box"><h3>🚀 Create your store</h3>${field('store','Store name')}<label>Profile photo or logo (optional)<br><input name="logo" type="file" accept="image/*"></label><button>Become a reseller</button></form>`;
    const [w, orders, withdrawals, prices] = await Promise.all([q(sb.rpc('wallet')), q(sb.rpc('reseller_orders')),
      q(sb.from('withdrawals').select('*').eq('reseller_id', S.user.id).order('id', {ascending:false})),
      q(sb.from('reseller_prices').select('*').eq('reseller_id', S.user.id))]);
    const mine = Object.fromEntries(prices.map(x => [x.product_id, x.price]));
    const customers = [...new Map(orders.map(o => [o.phone, o])).values()];
    return `<h2>${esc(p.store_name)} — dashboard</h2><a class="btn" href="#/store/${esc(p.slug)}">🏪 My store</a><button class="teal" data-a="copystore">Copy store link</button>
    ${stats([['Total earnings', inr(w.earned)],['Pending earnings', inr(w.pending)],['Available balance', inr(w.available)],['Total orders', w.orders],['Completed orders', w.completed],['Withdrawals', w.withdrawals]])}
    <form id="withdraw" class="box"><h3>🏦 Withdraw to UPI</h3>${field('amount','Amount (minimum ₹100)','','required type="number" min="100"')}${field('upi','UPI ID')}<button>Request withdrawal</button></form>
    ${table(['Date','Amount','UPI','Status'], withdrawals.map(x => `<tr><td>${date(x.created_at)}</td><td>${inr(x.amount)}</td><td>${esc(x.upi)}</td><td><span class="pill">${x.status}</span></td></tr>`))}
    <h2>Product catalogue</h2><p>Set your price to add a product to your store. Clear the box to remove it.</p>
    ${table(['Product','Base price','Your price','Profit','Share'], S.products.filter(x => x.active).map(x => `<tr><td><a href="#/product/${x.id}/${esc(p.slug)}">${esc(x.name)}</a></td><td>${inr(x.price)}</td>
      <td><input class="myprice" type="number" data-id="${x.id}" min="${x.price}" max="${x.max_price}" value="${mine[x.id] || ''}" placeholder="${x.price}–${x.max_price}"></td>
      <td><b class="off">${mine[x.id] ? inr(mine[x.id] - x.price) : '—'}</b></td>
      <td>${mine[x.id] ? ['Photo','WhatsApp','Facebook','Instagram','Copy'].map(n => `<button class="alt" data-a="soc" data-n="${n}" data-id="${x.id}" data-price="${mine[x.id]}">${n}</button>`).join('') : 'Set a price first'}</td></tr>`))}
    <h2>My customers</h2>${table(['Name','Mobile'], customers.map(c => `<tr><td>${esc(c.customer)}</td><td>${esc(c.phone)}</td></tr>`))}
    <h2>Sales history and order tracking</h2>${table(['Order','Date','Customer','Status','Value','Profit'], orders.map(o => `<tr><td>#${o.id}</td><td>${date(o.created_at)}</td><td>${esc(o.customer)}</td><td><span class="pill">${o.status}</span></td><td>${inr(o.total)}</td><td>${['Cancelled','Returned','Refunded'].includes(o.status) ? inr(0) : inr(o.profit)}</td></tr>`))}`;
  },
  async store (slug) {
    const st = await store(slug); if (!st) return '<h2>Store not found</h2>';
    document.title = st.store_name + ' | Nammude Kada';
    return `<section class="hero"><div class="copy">${st.logo ? `<img src="${esc(st.logo)}" alt="" style="width:92px;height:92px;border-radius:50%;object-fit:cover;border:4px solid #fff">` : ''}<h1>${esc(st.store_name)}</h1><p>by ${esc(st.name)}</p><a class="btn sun" href="#/cart">View cart</a></div></section>
      <h2>Handpicked products</h2>${grid(S.products.filter(p => p.active && st.prices[p.id]), st)}`;
  },
  async admin (tab = 'dashboard') {
    if (!sb) return needLogin();
    if (!isAdmin()) return '<h2>Admins only</h2><p class="box">Log in with an admin account.</p>';
    const tabs = ['dashboard','products','stock','categories','orders','payments','customers','resellers','withdrawals','coupons','banner','reports','settings','password'];
    const nav = `<h2>Admin control room</h2><div class="chips">${tabs.map((x, i) => `<a class="g${i % 6} ${x === tab ? 'on' : ''}" href="#/admin/${x}">${x}</a>`).join('')}</div>`;
    let body = '';
    const allOrders = () => q(sb.from('orders').select('*, order_items(*)').order('id', {ascending:false}).limit(500));
    const people = () => q(sb.from('profiles').select('*').order('created_at', {ascending:false}).limit(1000));
    if (tab === 'dashboard' || tab === 'reports') {
      const s = await q(sb.rpc('admin_stats')), peak = Math.max(1, ...s.daily.map(d => d.total));
      body = stats([['Total sales', inr(s.sales)],['Total orders', s.orders],['Total customers', s.customers],['Total resellers', s.resellers],['Revenue (delivered)', inr(s.revenue)],['Reseller commissions', inr(s.commissions)]])
        + `<div class="box"><h3>Sales, last 7 days</h3><div class="bars">${s.daily.map((d, i) => `<div>${inr(d.total)}<i style="height:${d.total / peak * 75}%;background:${COLORS[i]}"></i>${d.day}</div>`).join('')}</div></div>`
        + table(['Order status','Count'], STATUSES.map(x => `<tr><td>${x}</td><td>${s.by_status[x] || 0}</td></tr>`));
      if (tab === 'reports') body += '<button class="teal" data-a="csv">⬇️ Download orders (CSV)</button>';
    }
    if (tab === 'products') body = '<a class="btn" href="#/edit/new">➕ Add product</a>' + table(['Product','Price','Max resale','Stock','Visible',''], S.products.map(p => `<tr><td>${esc(p.name)}</td><td>${inr(p.price)}</td><td>${inr(p.max_price)}</td><td>${p.stock}</td><td>${p.active ? 'Yes' : 'No'}</td><td><a class="btn alt" href="#/edit/${p.id}">Edit</a><button class="alt" data-a="delp" data-id="${p.id}">Delete</button></td></tr>`));
    if (tab === 'stock') body = table(['Product','Stock'], [...S.products].sort((a, b) => a.stock - b.stock).map(p => `<tr><td>${p.stock < 5 ? '⚠️ ' : ''}${esc(p.name)}</td><td><input class="stock" type="number" min="0" data-id="${p.id}" value="${p.stock}"></td></tr>`));
    if (tab === 'categories') body = `<form id="addcat" class="box row"><input name="icon" placeholder="Icon (emoji)" maxlength="4"><input name="name" placeholder="New category" required><label>Photo (optional, square)<input name="file" type="file" accept="image/*"></label><button>Add</button></form>` + table(['Category',''], S.cats.map(c => `<tr><td>${c.image ? `<img src="${esc(c.image)}" alt="" style="width:46px;height:46px;border-radius:50%;object-fit:cover;vertical-align:middle"> ` : ''}${esc(c.icon)} ${esc(c.name)}</td><td><label class="btn alt">📷 Photo<input type="file" accept="image/*" data-cat="${c.id}" hidden></label><button class="alt" data-a="editcat" data-id="${c.id}">Edit</button><button class="alt" data-a="delcat" data-id="${c.id}">Remove</button></td></tr>`));
    if (tab === 'orders') {
      const [orders, users] = await Promise.all([allOrders(), people()]);
      body = table(['Order','Items','Deliver to','Reseller','Status'], orders.map(o => { const a = o.address; return `<tr><td>${esc(o.order_no || '#' + o.id)}<br>${date(o.created_at)}<br><b>${inr(o.total)}</b><br>${o.payment_method || ''}${o.pay_method === 'installment' ? `<br><small>💳 ${o.installments_paid}/3 paid · ${esc(o.payment_status || '')}${o.installment_stopped ? ' · stopped' : ''}</small>${['installment_halted', 'installment_cancelled'].includes(o.payment_status) && o.installments_paid >= 1 && o.installments_paid < 3 && !o.dues_waived && !['Cancelled', 'Returned', 'Refunded'].includes(o.status) ? `<br><b style="color:#c00">⚠️ Dues pending: ${inr((3 - o.installments_paid) * o.installment_amount)}</b> (customer is blocked from new orders)<br><button class="teal" data-a="cleardues" data-id="${o.id}">✅ Dues received</button> <button class="alt" data-a="waivedues" data-id="${o.id}">Waive dues</button>` : ''}${o.installments_paid >= 1 && o.installments_paid < 3 && !o.installment_stopped ? `<br><button class="alt" data-a="stopinst" data-id="${o.id}">⛔ Stop future payments</button>` : ''}` : ''}
        ${o.shiprocket_order_id && o.shiprocket_order_id !== 'pending' ? `<br><small>🚚 ${esc(o.courier_name || '')} · Shiprocket ${esc(o.shiprocket_order_id)}</small>` : S.settings.shiprocket_enabled && !['Cancelled','Returned','Refunded'].includes(o.status) && (o.pay_method === 'cod' || o.pay_status === 'paid' || (o.pay_method === 'installment' && o.installments_paid >= 1)) ? `<br><button class="teal" data-a="ship" data-id="${o.id}">🚚 Send to Shiprocket</button>` : ''}</td>
        <td>${o.order_items.map(i => `${esc(i.name)} × ${i.qty}`).join('<br>')}</td><td>${esc(a.name)}<br>${esc(a.phone)} <a href="https://wa.me/91${esc(a.phone)}?text=${encodeURIComponent('Hello ' + (a.name || '') + ', this is Nammude Kada. Please confirm your order ' + (o.order_no || '#' + o.id) + ' of ' + inr(o.total) + '. Reply YES to confirm.')}" target="_blank" rel="noopener">💬 WhatsApp</a><br>${esc(a.line)}, ${esc(a.city)}, ${esc(a.state)} ${esc(a.pin)}</td>
        <td>${esc(users.find(u => u.id === o.reseller_id)?.store_name || 'Direct')}<br>${inr(o.profit)}</td>
        <td><select class="status" data-id="${o.id}"><option>${o.status}</option>${NEXT[o.status].map(s => `<option>${s}</option>`).join('')}</select>${o.status === 'Delivered' && !o.closed ? `<br><button class="alt" data-a="close" data-id="${o.id}">End return window</button>` : ''}</td></tr>`; }));
    }
    if (tab === 'payments') {
      const orders = await allOrders();
      const keyId = (await sb.rpc('razorpay_key_id')).data;
      body = `<form id="rzpkeys" class="box"><h3>🔑 Razorpay API keys</h3><p>${keyId ? 'Saved Key ID: <b>' + esc(keyId) + '</b> (secret is hidden)' : 'No keys saved yet'}</p>
        ${field('key_id','Key ID','','required placeholder="rzp_live_..." autocomplete="off"')}${field('key_secret','Key Secret','','required type="password" autocomplete="new-password"')}<button>Save keys</button></form>
        <form id="payset" class="box"><label><input type="checkbox" name="online" ${S.settings.online_enabled ? 'checked' : ''}> Enable online payment (deploy the razorpay function first)</label>${field('pay_link','Razorpay live payment link (razorpay.me or rzp.io)', S.settings.pay_link, 'type="url" placeholder="https://razorpay.me/@yourname"')}<button>Save</button></form>`
        + table(['Order','Method','Amount','Payment','Gateway ID'], orders.map(o => `<tr><td>#${o.id}</td><td>${o.pay_method}</td><td>${inr(o.total)}</td><td><span class="pill">${o.pay_status}</span></td><td>${esc(o.rzp_payment_id || '')}${o.pay_method === 'link' && o.pay_status === 'unpaid' && o.status === 'Order Placed' ? `<button class="teal" data-a="paid" data-id="${o.id}">Mark paid</button>` : ''}</td></tr>`));
    }
    if (tab === 'customers' || tab === 'resellers') {
      const users = (await people()).filter(u => u.role !== 'admin' && (tab === 'customers' || u.slug));
      body = table(['Name','Mobile','Email','Store',''], users.map(u => `<tr><td>${esc(u.name)}</td><td>${esc(u.phone)}</td><td>${esc(u.email)}</td><td>${u.slug ? `<a href="#/store/${esc(u.slug)}">${esc(u.store_name)}</a>` : '—'}</td><td><button class="alt" data-a="block" data-id="${u.id}" data-n="${!u.blocked}">${u.blocked ? 'Unblock' : 'Block reselling'}</button></td></tr>`));
    }
    if (tab === 'withdrawals') {
      const [rows, users] = await Promise.all([q(sb.from('withdrawals').select('*').order('id', {ascending:false})), people()]);
      body = '<p class="box">Pay the UPI ID yourself first, then press Approve.</p>' + table(['Reseller','Amount','UPI','Status',''], rows.map(w => `<tr><td>${esc(users.find(u => u.id === w.reseller_id)?.store_name)}</td><td>${inr(w.amount)}</td><td>${esc(w.upi)}</td><td><span class="pill">${w.status}</span></td><td>${w.status === 'Pending' ? `<button class="teal" data-a="wd" data-id="${w.id}" data-n="Approved">Approve</button><button class="alt" data-a="wd" data-id="${w.id}" data-n="Rejected">Reject</button>` : ''}</td></tr>`));
    }
    if (tab === 'coupons') {
      const rows = await q(sb.from('coupons').select('*').order('code'));
      body = `<form id="addcoupon" class="box row"><input name="code" placeholder="Code" required><input name="pct" type="number" min="1" max="50" placeholder="Discount %" required><button>Save coupon</button></form>`
        + table(['Code','Discount',''], rows.map(c => `<tr><td>${esc(c.code)}</td><td>${c.pct}%</td><td><button class="alt" data-a="delc" data-id="${esc(c.code)}">Delete</button></td></tr>`));
    }
    if (tab === 'banner') { const s = S.settings;
      body = `<form id="banner" class="box">${field('banner_title','Headline', s.banner_title)}${field('banner_text','Text', s.banner_text)}<label>Banner image (optional)<br><input name="file" type="file" accept="image/*"></label>
        <label><input type="checkbox" name="remove"> Remove current image</label><button>Save</button></form>
        <h3>🖼️ Sliding banners (home page)</h3>
        <form id="addslide" class="box"><label>Banner image (wide picture, about 1200 × 450)<br><input name="file" type="file" accept="image/*" required></label>
        <label>Link when tapped (optional, e.g. #/shop or #/product/…)<br><input name="link" placeholder="#/shop"></label><button>Add banner</button></form>`
        + (S.banners || []).map(b => `<div class="box row"><img src="${esc(b.image)}" alt="" style="width:160px;border-radius:12px"><span>${esc(b.link) || 'no link'}</span><button class="alt" data-a="delslide" data-id="${b.id}">Delete</button></div>`).join('') + ((S.banners || []).length ? '' : '<p class="box">No sliding banners yet. If adding fails, run banners.sql in Supabase first.</p>'); }
    if (tab === 'settings') body = `<form id="shopset" class="box"><h3>⚙️ Shop settings</h3>
      ${field('whatsapp','WhatsApp support number (10 digits)', String(S.settings.whatsapp || '').replace(/^91(?=\d{10}$)/, ''), 'pattern="[6-9][0-9]{9}" inputmode="numeric" maxlength="10"')}
      <label><input type="checkbox" name="installments_enabled" ${S.settings.installments_enabled ? 'checked' : ''}> Offer 3-Part Installment at checkout (60% now, 20% after 30 days, 20% after 60 days; Kerala pincodes, ₹100 to ₹75,000). Needs the two installment Edge Functions and the Razorpay webhook.</label>
      <label><input type="checkbox" name="free_delivery" ${S.settings.free_delivery ? 'checked' : ''}> <b>Free delivery for customers</b> (Meesho style): no delivery charge is shown, so include the courier cost in your product prices. The pincode and COD check still run.</label>
      <label><input type="checkbox" name="shiprocket_enabled" ${S.settings.shiprocket_enabled ? 'checked' : ''}> Use Shiprocket live delivery charge and COD check (deploy both Edge Functions first). When off, the flat charge below is used.</label>
      ${field('ship_fee','Delivery charge ₹ (0 = always free)', shipFee(), 'required type="number" min="0"')}
      ${field('free_above','Free delivery for orders from ₹ (0 = no free offer)', freeAbove(), 'required type="number" min="0"')}
      ${field('return_days','Return window (days)', S.settings.return_days, 'required type="number" min="0"')}<button>Save settings</button></form>`;
    if (tab === 'password') body = `<form id="password" class="box"><h3>🔑 Change admin password</h3><p>${esc(S.profile.email)}</p>${field('password','New password (8+ characters)','','required type="password" minlength="8" autocomplete="new-password"')}<button>Change password</button></form><button class="alt" data-a="logout">Log out</button>`;
    return nav + body;
  },
  async edit (id) {
    if (!isAdmin()) return '<h2>Admins only</h2>';
    const p = prod(id) || {name:'', brand:'', mrp:'', price:'', max_price:'', stock:0, description:'', specs:'', images:[], sizes:'', colors:'', tags:'new', active:true};
    const num = 'required type="number" min="1"';
    return `<h2>${prod(id) ? 'Edit' : 'Add'} product</h2><form id="product" class="box" data-id="${esc(id)}">${field('name','Name', p.name)}${field('brand','Brand', p.brand)}
      <label>Category<br><select name="category_id">${S.cats.map(c => `<option value="${c.id}" ${c.id === p.category_id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>
      ${field('mrp','Regular price', p.mrp, num)}${field('price','Offer price (reseller base price)', p.price, num)}${field('max_price','Maximum reseller price', p.max_price, num)}${field('stock','Stock', p.stock, 'required type="number" min="0"')}
      ${field('weight','Weight in kg, with packing', p.weight ?? 0.5, 'required type="number" min="0.01" max="100" step="0.01"')}${field('length','Length (cm)', p.length ?? 10, 'required type="number" min="1" max="300"')}${field('breadth','Breadth (cm)', p.breadth ?? 10, 'required type="number" min="1" max="300"')}${field('height','Height (cm)', p.height ?? 5, 'required type="number" min="1" max="300"')}
      <div class="box" id="shipest" style="background:#f4f0ff"><b>🚚 Shipping cost estimate (only you see this)</b><p>Uses the weight and size above. Add roughly this much to your price so shipping is covered.</p><button type="button" class="alt" data-a="shipest">Check shipping cost</button><div id="shipest-out"></div></div>
      <label>Description<br><textarea name="description" rows="3">${esc(p.description)}</textarea></label>${field('specs','Specifications (separate with ;)', p.specs, '')}
      ${field('sizes','Sizes (comma separated)', p.sizes, '')}${field('colors','Colours (comma separated)', p.colors, '')}${field('tags','Home sections: trending,best,new,today,flash,deal', p.tags, '')}
      ${[0, 1, 2].map(i => `<label>📷 Photo ${i + 1}${i ? ' (optional)' : ' (main)'}<br>${p.images?.[i] ? `<img src="${esc(p.images[i])}" alt="" style="width:80px;height:80px;object-fit:cover;border-radius:12px"> <input type="checkbox" name="remove${i}"> Remove<br>` : ''}<input name="photo${i}" type="file" accept="image/*"></label>`).join('')}
      ${field('video_url','YouTube or Facebook video link (optional)', p.video_url, 'type="url" placeholder="https://youtu.be/..."')}
      <label><input type="checkbox" name="cod_allowed" ${p.cod_allowed !== false ? 'checked' : ''}> Allow Cash on Delivery for this product</label>
      <label><input type="checkbox" name="active" ${p.active ? 'checked' : ''}> Visible in shop</label><button>Save product</button></form>`;
  }
};

/* ---------- rendering ---------- */
let renderId = 0;
async function render() {
  const mine = ++renderId;
  let [, page = '', a, b, c] = location.hash.split('/');
  if (ADMIN) {
    if (page === 'product' || page === 'store') return void location.replace('index.html' + location.hash);
    if (page !== 'edit') { a = page === 'admin' ? a : undefined; page = 'admin'; }
  } else if (page === 'admin' || page === 'edit') return void location.replace('admin.html' + location.hash);
  document.title = ADMIN ? 'Nammude Kada Admin' : 'Nammude Kada | Shop and Resell in India';
  let html;
  try {
    html = ADMIN && sb && !S.user ? `<form id="login" class="box"><h3>🔐 Admin login</h3>${field('email','Email','','required type="email"')}${field('password','Password','','required type="password"')}<button>Log in</button><button type="button" class="alt" data-a="forgot">Forgot / reset password</button></form>`
      : ADMIN && sb && !isAdmin() ? '<div class="box"><h3>This account is not an admin</h3><button data-a="logout">Log out</button></div>'
      : await (pages[page] || pages[''])(a, b, c);
  }
  catch (e) { html = `<div class="box"><h3>⚠️ ${esc(e.message)}</h3><button data-a="retry">Try again</button></div>`; }
  if (mine !== renderId) return;  // user already moved on
  $('#app').innerHTML = html;
  $('#app').querySelectorAll('[data-a="share"],[data-a="soc"]').forEach(el => photo(prod(el.dataset.id)));
  chrome(); tick(); autoSlide(); moreProducts();
  if ($('#order')) refreshShipping();
}
function chrome() {
  document.querySelectorAll('.count').forEach(e => e.textContent = S.cart.reduce((s, i) => s + i.qty, 0));
  document.querySelectorAll('[data-t]').forEach(e => e.textContent = t(e.dataset.t));
  if (ADMIN) { $('#logout').hidden = !S.user; return; }
  const here = location.hash.split('/')[1] || '';
  document.querySelectorAll('.bottom a').forEach(a => a.classList.toggle('on', a.dataset.nav === (here === 'shop' ? 'categories' : here)));
  const lang = $('#lang'); if (lang) lang.value = S.lang;
  const strip = $('.strip'); if (strip) strip.textContent = `🚚 ${deliveryText()}  •  💵 Cash on Delivery  •  💰 Resell and earn`;
  const wa = S.settings.whatsapp;
  $('#wa').hidden = false;
  $('#wa').href = 'https://wa.me/' + (wa || '') + '?text=' + encodeURIComponent('Hi, I need help with my order');
}
let feedObserver;
function moreProducts() {  // endless product list on the home page (Meesho style)
  feedObserver?.disconnect();
  const box = $('#more'), grid = $('#homegrid'); if (!box || !grid || !S.feed) return;
  let shown = grid.children.length;
  feedObserver = new IntersectionObserver(es => {
    if (!es.some(x => x.isIntersecting) || shown >= S.feed.length) return;
    grid.insertAdjacentHTML('beforeend', S.feed.slice(shown, shown + PAGE).map(p => card(p)).join('')); shown = grid.children.length;
    if (shown >= S.feed.length) { box.hidden = true; feedObserver.disconnect(); }
  }, {rootMargin:'900px'});
  feedObserver.observe(box);
}
let slideTimer;
function autoSlide() {  // swipe works by itself (scroll-snap); this also moves the banners every 4 seconds
  clearInterval(slideTimer);
  const el = $('#slider'); if (!el || el.children.length < 2) return;
  let pause = 0;
  const dots = $('#dots');
  if (dots) el.addEventListener('scroll', () => { const i = Math.round(el.scrollLeft / el.clientWidth); [...dots.children].forEach((d, k) => d.classList.toggle('on', k === i)); }, {passive:true});
  ['touchstart', 'pointerdown', 'wheel'].forEach(ev => el.addEventListener(ev, () => pause = Date.now() + 8000, {passive:true}));
  slideTimer = setInterval(() => {
    if (!document.body.contains(el)) return clearInterval(slideTimer);
    if (Date.now() < pause) return;
    const w = el.clientWidth, i = Math.round(el.scrollLeft / w);
    el.scrollTo({left:(i + 1 >= el.children.length ? 0 : i + 1) * w, behavior:'smooth'});
  }, 4000);
}
function tick() {
  const el = $('#timer'); if (!el) return;
  const end = new Date(); end.setHours(24, 0, 0, 0);
  const s = Math.floor((end - Date.now()) / 1000);
  el.textContent = [s / 3600, s / 60 % 60, s % 60].map(n => String(Math.floor(n)).padStart(2, '0')).join(':');
}
const saveCart = () => { local('bn_cart', S.cart); local('bn_wish', S.wish); };

/* ---------- actions ---------- */
function addCart(id, slug, pick) {
  const p = prod(id), size = pick ? pick.size : $('#sizes')?.value || list(p.sizes)[0] || '', color = pick ? pick.color : $('#colors')?.value || list(p.colors)[0] || '';
  // one seller per order keeps reseller tracking exact
  if (S.cart.length && S.cart[0].slug !== slug) { if (!confirm('Your cart has items from another store. Clear it?')) return false; S.cart = []; }
  if (S.cart.filter(i => i.id === id).reduce((s, i) => s + i.qty, 0) >= Math.min(p.stock, 20)) { toast('No more stock'); return false; }
  const same = S.cart.find(i => i.id === id && i.size === size && i.color === color);
  same ? same.qty++ : S.cart.push({id, slug, size, color, qty:1});
  toast('Added to cart 🎉'); return true;
}
async function copy(text) {
  try { await navigator.clipboard.writeText(text); toast('Copied. Paste it where you want to share.'); }
  catch { prompt('Copy this', text); }
}
function shareText(p, slug, price) {
  return [`🛍️ ${p.name}`, `Price: ${inr(price)}` + (p.mrp > price ? ` (MRP ${inr(p.mrp)})` : ''), p.description,
    p.sizes && `Sizes: ${p.sizes}`, p.colors && `Colours: ${p.colors}`, video(p.video_url) && `Video: ${video(p.video_url).link}`, `Order here: ${link(p, slug)}`].filter(Boolean).join('\n');
}
/* Photos are fetched when the page is shown, so the share sheet can open straight from the tap */
const photos = {};
function photo(p) {
  const url = p?.images?.[0]; if (!url) return Promise.resolve(null);
  return photos[url] ||= fetch(url).then(r => r.ok ? r.blob() : null)
    .then(b => b && new File([b], 'product.' + (b.type.split('/')[1] || 'jpg'), {type:b.type})).catch(() => null);
}
async function share(p, slug, network, price) {
  const url = link(p, slug), text = shareText(p, slug, price);
  if (network === 'WhatsApp') return void window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank', 'noopener');
  if (network === 'Facebook') return void window.open('https://www.facebook.com/sharer/sharer.php?u=' + encodeURIComponent(url), '_blank', 'noopener');
  if (network === 'Copy') return copy(text);
  const file = await photo(p);
  navigator.clipboard?.writeText(text).catch(() => {});  // some apps drop the caption, so keep it ready to paste
  try {
    if (file && navigator.canShare?.({files:[file]})) return await navigator.share({files:[file], title:p.name, text});
    if (navigator.share) return await navigator.share({title:p.name, text});
  } catch (e) { if (e.name === 'AbortError') return; }
  if (file) { const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; a.click(); }
  await copy(text);
}
async function shrink(file) {
  try {
    const img = await createImageBitmap(file), scale = Math.min(1, 1400 / Math.max(img.width, img.height));
    const canvas = Object.assign(document.createElement('canvas'), {width:Math.round(img.width * scale), height:Math.round(img.height * scale)});
    const ctx = canvas.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height); ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise(done => canvas.toBlob(done, 'image/jpeg', 0.85));
    return blob ? new File([blob], 'photo.jpg', {type:'image/jpeg'}) : file;
  } catch { return file; }
}
async function upload(file, folder) {
  file = await shrink(file);
  if (file.size > 3 * 1024 * 1024) throw new Error('Each image must be under 3 MB');
  const path = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${file.name.split('.').pop().toLowerCase()}`;
  await q(sb.storage.from('images').upload(path, file));
  return sb.storage.from('images').getPublicUrl(path).data.publicUrl;
}
async function payment(action, body) {
  const {data, error} = await sb.functions.invoke('razorpay', {body:{action, ...body}});
  if (error) throw new Error((await error.context?.json?.().catch(() => null))?.error || error.message);
  return data;
}
const summary = (sub, charge, extra = '') => `<div class="sum"><div><span>Product subtotal</span><b>${inr(sub)}</b></div><div><span>Delivery charge</span><b>${charge === 0 ? 'FREE' : inr(charge)}</b></div><div class="grand"><span>Grand total</span><b>${inr(sub + charge)}</b></div>${extra}<small>Coupon discount, if any, is applied when you place the order.</small></div>`;
const cartWeight = lines => Math.max(0.5, Math.round(lines.reduce((w, i) => w + Number(i.p.weight || 0.5) * i.qty, 0) * 1000) / 1000);
async function fn(name, body) {
  const slow = new Promise((_, no) => setTimeout(() => no(new Error(`Function "${name}" did not answer in 25 seconds. Open its Logs tab in Supabase to see why (usually Shiprocket login or secrets).`)), 25000));
  const {data, error} = await Promise.race([sb.functions.invoke(name, {body}), slow]);
  if (!error) return data;
  const res = error.context;
  let msg = '';
  if (res && typeof res.text === 'function') {  // the function answered with an error status
    const raw = await res.text().catch(() => '');
    try { const j = JSON.parse(raw); msg = j.error || j.message || j.msg || ''; } catch { msg = raw.slice(0, 160); }
    if (res.status === 404) msg = `Function "${name}" was not found. Deploy it in Supabase with exactly this name.`;
    else if (res.status === 401 && /jwt/i.test(msg)) msg += `. In Supabase, open function "${name}" > Settings and turn OFF "Verify JWT with legacy secret".`;
    msg = msg ? `${msg} (code ${res.status})` : `Function "${name}" returned code ${res.status}`;
  } else {  // the browser could not reach the function at all
    msg = `Cannot reach function "${name}". It is not deployed, or its name is different.`;
  }
  throw new Error(msg);
}
async function lookupPin(pin) {
  try {
    const j = await (await fetch('https://api.postalpincode.in/pincode/' + pin, {signal:AbortSignal.timeout(6000)})).json();
    const po = j?.[0]?.PostOffice?.[0];
    return j?.[0]?.Status === 'Success' && po ? {city:po.District, state:po.State} : null;
  } catch { return null; }  // typing city and state by hand still works
}
let shipToken = 0, pinTimer;
async function refreshShipping() {
  const f = $('#order'), box = $('#shipinfo'); if (!f || !box) return;
  const btn = f.querySelector('button.teal'), mine = ++shipToken;
  const lines = await cartLines(), sub = lines.reduce((s, i) => s + i.unit * i.qty, 0);
  S.quote = null;
  if (!S.settings.shiprocket_enabled) { box.innerHTML = summary(sub, delivery(sub)); btn.disabled = !showInstallment(f, sub + delivery(sub)) || !!btn.dataset.block; return; }
  const block = msg => { box.innerHTML = msg; btn.disabled = true; const ib = $('#instbox'); if (ib) ib.innerHTML = ''; };
  const pin = f.elements.pin.value.trim(), pay = effPay(f);
  if (!/^[1-9][0-9]{5}$/.test(pin)) return block('Enter your 6-digit pincode to see the delivery charge.');
  if (!pay) return block('No payment method is available for this cart.');
  block('⏳ Checking delivery to ' + esc(pin) + '…');
  try {
    const r = await fn('calculate-shipping', {delivery_postcode:pin, weight:cartWeight(lines), cod:pay === 'cod', declared_value:sub});
    if (mine !== shipToken) return;  // pincode or payment method changed meanwhile
    if (!r.serviceable) return block('❌ ' + esc(r.message));
    S.quote = {id:r.quote_id, pin, pay};
    box.innerHTML = summary(sub, r.delivery_charge, `<p>✅ Delivery available via <b>${esc(r.courier_name)}</b>${r.etd ? ', expected by <b>' + esc(r.etd) + '</b>' : ''}</p>`);
    btn.disabled = !showInstallment(f, sub + r.delivery_charge) || !!btn.dataset.block;
  } catch (e) { if (mine === shipToken) block('⚠️ ' + esc(e.message)); }
}
function onPin(el) {
  clearTimeout(pinTimer);
  refreshShipping();
  const pin = el.value.trim(); if (!/^[1-9][0-9]{5}$/.test(pin)) return;
  pinTimer = setTimeout(async () => {
    const place = await lookupPin(pin), f = $('#order');
    if (place && f && f.elements.pin.value.trim() === pin) { f.elements.city.value = place.city; f.elements.state.value = place.state; }
  }, 200);
}
async function pushShipment(id) {  // best effort: the order is already saved, admin can resend
  if (!S.settings.shiprocket_enabled) return;
  try { await fn('create-shiprocket-order', {order_id:+id}); }
  catch (e) { toast('Order saved. Shipment will be created shortly (' + e.message + ')'); }
}
const effPay = f => f.elements.plan?.value === 'installment' ? 'installment' : f.elements.pay.value;
const splitInstallment = total => { const part = Math.floor(total * 20 / 100); return {part, today:total - 2 * part}; };  // same rule as the database
function instStatus(total, pin) {
  if (total < 100) return `Installments are for orders from ${inr(100)}. Add ${inr(100 - total)} more to use it.`;
  if (total > 75000) return `Installments are for orders up to ${inr(75000)}.`;
  if (!/^(67|68|69)\d{4}$/.test(pin)) return '3-Part Installment is available only for Kerala pincodes (starting 67, 68 or 69).';
  return '';
}
function showInstallment(f, total) {  // true when the chosen plan can be placed
  const box = $('#instbox'); if (!box) return true;
  if (f.elements.plan.value !== 'installment') { box.innerHTML = '<small>Or split it into 3 payments: 60% today, 20% after 30 days, 20% after 60 days. 0% interest, no fees, ₹0 late fee.</small>'; return true; }
  const why = instStatus(total, f.elements.pin.value.trim());
  if (why) { box.innerHTML = `<p class="pill" style="background:#fff0d6;color:#8a4b00">${esc(why)}</p>`; return false; }
  const {part, today} = splitInstallment(total);
  box.innerHTML = `<div class="sum inst"><b>3-Part Installment</b>
    <div><span>Pay Today (60%)</span><b>${inr(today)}</b></div><div><span>After 30 Days (20%)</span><b>${inr(part)}</b></div><div><span>After 60 Days (20%)</span><b>${inr(part)}</b></div>
    <small>0% interest · no extra fees · ₹0 late fee. The two later payments are taken automatically by UPI AutoPay. Amounts are final after any coupon.</small>
    <p class="pill" style="background:#ffe9e9;color:#a40000;display:block;border-radius:14px">⚠️ <b>Important notice:</b> you must pay the remaining ${inr(part)} + ${inr(part)} on the due dates. If you cancel the auto-debit or leave any instalment unpaid, you will not be able to buy anything from this website until the dues are cleared, and we may take action under law to recover the amount. <a href="terms.html#installments" target="_blank" rel="noopener">Read the full terms</a>.</p>
    <label><input type="checkbox" name="consent"> I have read the notice. I agree to pay ${inr(part)} after 30 days and ${inr(part)} after 60 days by auto-debit, and I will not cancel it before the full amount is paid.</label></div>`;
  return true;
}
const payLabel = o => o.pay_method === 'cod' ? 'Cash on Delivery' : o.pay_method === 'installment' ? `3-part installment: ${o.installments_paid || 0}/3 paid` : 'Online: ' + o.pay_status;
function instSchedule(o) {
  const second = o.installment_start_at ? new Date(o.installment_start_at) : null, third = second && new Date(new Date(second).setMonth(second.getMonth() + 1));
  const line = (n, label, amount, when) => `<li>${(o.installments_paid || 0) >= n ? '✅' : '⏳'} ${label}: <b>${inr(amount)}</b>${when ? ' · ' + date(when) : ''}</li>`;
  return `<ul style="padding-left:18px">${line(1, 'Today (60%)', o.installment_upfront)}${line(2, 'After 30 days (20%)', o.installment_amount, second)}${line(3, 'After 60 days (20%)', o.installment_amount, third)}</ul>`;
}
async function ensureRazorpay() {
  if (window.Razorpay) return;
  await new Promise((ok, fail) => { const el = document.createElement('script'); el.src = 'https://checkout.razorpay.com/v1/checkout.js'; el.onload = ok; el.onerror = fail; document.body.append(el); });
}
async function waitFirstInstallment(id) {  // the webhook confirms the payment a few seconds after the popup closes
  for (let i = 0; i < 8; i++) {
    const {data} = await sb.from('orders').select('installments_paid').eq('id', id).maybeSingle();
    if (data?.installments_paid >= 1) return true;
    await new Promise(done => setTimeout(done, 2500));
  }
  toast('Payment is being confirmed. Check My orders in a minute.');
  return false;
}
async function payInstallment(orderId) {
  const d = await fn('create-installment-subscription', {order_id:+orderId});
  await ensureRazorpay();
  new window.Razorpay({key:d.key, subscription_id:d.subscription_id, name:'Nammude Kada', description:d.description, theme:{color:'#7b2ff7'},
    prefill:{contact:S.profile.phone || '', email:S.profile.email},
    handler: async () => { toast('Payment received. Confirming…'); if (await waitFirstInstallment(orderId)) await pushShipment(orderId); await render(); }}).open();
}
async function payOnline(orderId) {
  const d = await payment('create', {orderId});
  if (!window.Razorpay) await new Promise((ok, fail) => { const s = document.createElement('script'); s.src = 'https://checkout.razorpay.com/v1/checkout.js'; s.onload = ok; s.onerror = fail; document.body.append(s); });
  new window.Razorpay({key:d.key, order_id:d.rzpOrderId, amount:d.amount, currency:'INR', name:'Nammude Kada', prefill:{contact:S.profile.phone, email:S.profile.email},
    handler: async r => { try { await payment('verify', {orderId, paymentId:r.razorpay_payment_id, signature:r.razorpay_signature}); toast('Payment received ✅'); await pushShipment(orderId); } catch (e) { toast(e.message); } render(); }}).open();
}
async function downloadCsv() {
  const rows = await q(sb.from('orders').select('*').order('id').limit(1000));
  const keys = ['id','created_at','status','pay_method','pay_status','subtotal','discount','shipping','total','profit'];
  const url = URL.createObjectURL(new Blob([[keys.join(','), ...rows.map(r => keys.map(k => `"${r[k]}"`).join(','))].join('\n')], {type:'text/csv'}));
  const a = document.createElement('a'); a.href = url; a.download = 'orders.csv'; a.click(); URL.revokeObjectURL(url);
}

const actions = {
  retry: async () => { await loadBase(); await loadUser(); },
  add: d => addCart(d.id, d.s),
  buy: d => { if (addCart(d.id, d.s)) location.hash = '#/checkout'; },
  wish: d => { S.wish = S.wish.includes(d.id) ? S.wish.filter(x => x !== d.id) : [...S.wish, d.id]; },
  inc: d => { const i = S.cart[d.n]; if (S.cart.filter(x => x.id === i.id).reduce((s, x) => s + x.qty, 0) < Math.min(prod(i.id).stock, 20)) i.qty++; else toast('No more stock'); },
  dec: d => { S.cart[d.n].qty > 1 ? S.cart[d.n].qty-- : S.cart.splice(d.n, 1); },
  rm: d => { S.cart.splice(d.n, 1); },
  resend: async d => { need(); await q(sb.auth.resend({type:'signup', email:d.email})); toast('Code sent again'); },
  forgot: async () => { need(); const email = $('#login [name=email]').value; if (!email) return toast('Type your email first');
    await q(sb.auth.resetPasswordForEmail(email, {redirectTo:location.origin + location.pathname})); toast('Check your email for the reset link'); },
  logout: async () => { await sb.auth.signOut(); S.user = S.profile = null; S.cart = []; S.wish = []; saveCart(); await loadBase(); location.hash = '#/'; },
  cancel: async d => { if (!confirm('Cancel this order?')) return; await q(sb.rpc('change_status', {p_id:+d.id, p_status:'Cancelled'})); await loadBase(); },
  pay: d => payOnline(+d.id),
  delp: async d => { if (!confirm('Delete this product?')) return; await q(sb.from('products').delete().eq('id', d.id)); await loadBase(); },
  editcat: async d => { const c = S.cats.find(x => x.id === +d.id), name = prompt('Category name', c.name)?.trim(); if (!name) return;
    const icon = prompt('Icon (emoji)', c.icon)?.trim() || c.icon; await q(sb.from('categories').update({name, icon}).eq('id', c.id)); await loadBase(); },
  delslide: async d => { if (!confirm('Delete this banner?')) return; await q(sb.from('banners').delete().eq('id', +d.id)); await loadBase(); },
  delcat: async d => { if (!confirm('Remove category?')) return; if (S.products.some(p => p.category_id === +d.id)) return toast('Move or delete its products first');
    await q(sb.from('categories').delete().eq('id', d.id)); await loadBase(); },
  close: async d => { if (confirm('The profit becomes withdrawable and returns are closed. Continue?')) await q(sb.rpc('close_return', {p_id:+d.id})); },
  block: async d => { await q(sb.rpc('set_blocked', {p_id:d.id, p_blocked:d.n === 'true'})); S.stores = {}; },
  wd: async d => { if (confirm(d.n + ' this withdrawal?')) await q(sb.from('withdrawals').update({status:d.n}).eq('id', d.id).eq('status', 'Pending')); },
  payinst: d => payInstallment(+d.id),
  cleardues: async d => { if (!confirm('Confirm you received the full remaining amount for this order?')) return; await q(sb.rpc('admin_clear_dues', {p_order:+d.id})); toast('Marked as fully paid ✅'); },
  waivedues: async d => { if (!confirm('Waive the dues? The customer can buy again, but the unpaid amount stays unpaid.')) return; await q(sb.rpc('admin_waive_dues', {p_order:+d.id})); toast('Dues waived'); },
  stopinst: async d => { if (!confirm('Stop the remaining auto-debits for this order? Do this before cancelling or returning it.')) return; await fn('create-installment-subscription', {action:'cancel', order_id:+d.id}); toast('Future payments stopped ✅'); },
  ship: async d => { await fn('create-shiprocket-order', {order_id:+d.id}); toast('Sent to Shiprocket ✅'); },
  paid: async d => { if (confirm('Did you see this exact amount in your Razorpay dashboard?')) { await q(sb.rpc('mark_paid', {p_id:+d.id})); await pushShipment(d.id); } },
  delc: async d => { await q(sb.from('coupons').delete().eq('code', d.id)); }
};

document.addEventListener('click', async e => {
  const el = e.target.closest('[data-a]'); if (!el) return;
  const d = el.dataset, a = d.a;
  try {
    // actions that must not redraw the page (keeps size and colour choices)
    if (a === 'thumb') return void ($('#main').src = el.src);
    if (a === 'share') return await share(prod(d.id), d.s, '', priceFor(prod(d.id), await store(d.s)));
    if (a === 'soc') return await share(prod(d.id), S.profile.slug, d.n, d.price);
    if (a === 'copystore') return await copy(siteBase() + '#/store/' + S.profile.slug);
    if (a === 'csv') return await downloadCsv();
    if (a === 'shipest') return await shipEstimate(el);
    if (a === 'pick') { const was = el.classList.contains('on'); el.parentElement.querySelectorAll('.chip').forEach(x => x.classList.remove('on')); if (!was) el.classList.add('on'); return; }
    if (a === 'catnext') { const r = $('#catrow'); return void r.scrollBy({left:r.clientWidth * .8, behavior:'smooth'}); }
    if (a === 'sprev' || a === 'snext') { const r = $('#slider'), w = r.clientWidth, n = r.children.length, i = Math.round(r.scrollLeft / w) + (a === 'snext' ? 1 : -1); return void r.scrollTo({left:((i + n) % n) * w, behavior:'smooth'}); }
    if (a === 'add') {
      let pick; const c = el.closest('.card');
      if (c) { const p = prod(d.id); pick = {}; for (const k of ['size', 'color']) { const opts = list(p[k + 's']), on = c.querySelector(`.chip.on[data-k="${k}"]`);
        if (opts.length > 1 && !on) return toast('Please choose a ' + (k === 'size' ? 'size' : 'colour')); pick[k] = on ? on.dataset.v : opts[0] || ''; } }
      addCart(d.id, d.s, pick); saveCart(); return chrome(); }
    el.disabled = true;
    await actions[a](d);
    saveCart(); await render();
  } catch (err) { toast(err.message); el.disabled = false; }
});

document.addEventListener('change', async e => {
  const el = e.target;
  try {
    if (el.name === 'plan' && el.closest('#order')) { $('#paylabel').hidden = el.value === 'installment'; return refreshShipping(); }
    if (el.name === 'pay' && el.closest('#order')) return refreshShipping();
    if (el.dataset.cat) { const file = el.files[0]; if (!file) return; const url = await upload(file, 'categories');
      await q(sb.from('categories').update({image:url}).eq('id', +el.dataset.cat)); await loadBase(); toast('Photo saved ✅'); return render(); }
    if (el.id === 'lang') { S.lang = el.value; local('bn_lang', S.lang); return render(); }
    if (el.classList.contains('status')) { await q(sb.rpc('change_status', {p_id:+el.dataset.id, p_status:el.value})); await loadBase(); }
    else if (el.classList.contains('stock')) await q(sb.from('products').update({stock:+el.value}).eq('id', el.dataset.id));
    else if (el.classList.contains('myprice')) {
      if (el.value) await q(sb.from('reseller_prices').upsert({reseller_id:S.user.id, product_id:el.dataset.id, price:+el.value}));
      else await q(sb.from('reseller_prices').delete().eq('reseller_id', S.user.id).eq('product_id', el.dataset.id));
      S.stores = {};
    } else return;
    if (el.classList.contains('stock')) await loadBase();
    toast('Saved ✅'); await render();
  } catch (err) { toast(err.message); render(); }
});

document.addEventListener('input', e => {
  if (e.target.id === 'catfind') { const v = e.target.value.trim().toLowerCase(); document.querySelectorAll('#catgrid .catcard').forEach(c => c.hidden = !!v && !c.dataset.n.includes(v)); return; }
  if (e.target.name === 'pin' && e.target.closest('#order')) return onPin(e.target);
  const f = e.target.closest('#filter'); if (!f) return;
  const v = f.elements;
  $('#results').innerHTML = grid(search(v.q.value, v.cat.value, v.min.value, v.max.value, v.brand.value, v.sort.value));
});



async function myDues() { if (!S.user || !sb) return []; const {data} = await sb.rpc('my_dues'); return data || []; }
const duesBox = dues => dues.length ? `<div class="box" style="background:#ffe9e9;border:2px solid #d33"><h3>⚠️ Unpaid instalment dues</h3><p>${dues.map(d => `Order <b>${esc(d.order_no || '#' + d.order_id)}</b>: <b>${inr(d.remaining)}</b> pending`).join('<br>')}</p><p>You cannot place new orders until these are paid. Please contact us${S.settings.whatsapp ? ` on WhatsApp: <a target="_blank" rel="noopener" href="https://wa.me/${String(S.settings.whatsapp).replace(/\D/g, '')}?text=${encodeURIComponent('Hi, I want to clear my pending instalment dues.')}">Message us</a>` : ''}.</p></div>` : '';

const verifyForm = email => `<form id="verify" class="box"><h3>📧 Enter the code sent to your email</h3><p>We sent a 6-digit code to <b>${esc(email)}</b>. Check Spam too.</p><input type="hidden" name="email" value="${esc(email)}">${field('code','6-digit code','','required inputmode="numeric" pattern="[0-9]{6,8}" maxlength="8" autocomplete="one-time-code"')}<button class="teal">Verify and continue</button><button type="button" class="alt" data-a="resend" data-email="${esc(email)}">Send the code again</button></form>`;


const EST_PINS = [['Kochi (Kerala)','682001'], ['Bengaluru','560001'], ['Chennai','600001'], ['Mumbai','400001'], ['Delhi','110001'], ['Kolkata','700001']];
async function shipEstimate(btn) {
  const f = $('#product'), out = $('#shipest-out'); if (!f || !out) return;
  const n = x => Number(f.querySelector(`[name=${x}]`)?.value) || 0;  // not f.elements[x]: 'length' there is the field count
  const volumetric = n('length') * n('breadth') * n('height') / 5000;  // couriers charge the larger of real and volume weight
  const weight = Math.max(0.5, n('weight'), Math.round(volumetric * 100) / 100), value = Math.max(1, n('price'));
  btn.disabled = true; out.innerHTML = '⏳ Checking couriers…';
  try {
    const rows = await Promise.all(EST_PINS.map(async ([place, pin]) => {
      const ask = cod => fn('calculate-shipping', {estimate:true, delivery_postcode:pin, weight, cod, declared_value:value}).catch(e => ({error:e.message}));
      const [pre, cod] = await Promise.all([ask(false), ask(true)]);
      const show = r => r.error ? '⚠️' : !r.serviceable ? 'not available' : inr(r.rate);
      return {place, pre, cod, line:`<tr><td>${place}</td><td>${show(pre)}</td><td>${show(cod)}</td></tr>`};
    }));
    const ok = rows.map(r => r.pre.rate).filter(Number.isFinite);
    const avg = ok.length ? Math.round(ok.reduce((a, b) => a + b, 0) / ok.length) : 0;
    out.innerHTML = `<p>Chargeable weight: <b>${weight} kg</b>${volumetric > n('weight') ? ' (size is larger than the weight)' : ''}</p>${table(['To','Prepaid','COD'], rows.map(r => r.line))}${ok.length ? `<p>Average prepaid shipping: <b>${inr(avg)}</b> · highest: <b>${inr(Math.max(...ok))}</b>. If you offer free delivery, keep your profit above this.</p>` : '<p>Could not get rates. Check the Shiprocket secrets and that calculate-shipping is deployed.</p>'}`;
  } catch (e) { out.innerHTML = '⚠️ ' + esc(e.message); }
  finally { btn.disabled = false; }
}

const forms = {
  login: async (d, f) => {
    const {error} = await sb.auth.signInWithPassword({email:d.email, password:d.password});
    if (error) {
      if (/not confirmed/i.test(error.message)) { await sb.auth.resend({type:'signup', email:d.email}); f.outerHTML = verifyForm(d.email); return toast('Please verify your email first. We sent a code.'); }
      throw new Error(error.message);
    }
    await loadUser(); await loadBase(); },
  verify: async d => { await q(sb.auth.verifyOtp({email:d.email, token:d.code.trim(), type:'signup'})); await loadUser(); await loadBase(); toast('Email verified ✅'); },
  register: async (d, f) => { const r = await q(sb.auth.signUp({email:d.email, password:d.password, options:{data:{name:d.name, phone:d.phone}, emailRedirectTo:location.origin + location.pathname}}));
    if (!r.session) { f.outerHTML = verifyForm(d.email); return toast('We sent a 6-digit code to your email'); } await loadUser(); },
  profile: async d => { await q(sb.from('profiles').update({name:d.name, phone:d.phone}).eq('id', S.user.id)); await loadUser(); toast('Saved ✅'); },
  password: async d => { await q(sb.auth.updateUser({password:d.password})); toast('Password changed ✅'); },
  join: async (d, f) => { const file = f.elements.logo.files[0];
    const logo = file ? await upload(file, 'logos/' + S.user.id) : null;
    await q(sb.rpc('become_reseller', {p_store:d.store, p_logo:logo})); await loadUser(); },
  withdraw: async d => { await q(sb.rpc('request_withdrawal', {p_amount:+d.amount, p_upi:d.upi.trim()})); toast('Withdrawal requested'); },
  review: async (d, f) => { await q(sb.from('reviews').upsert({product_id:f.dataset.id, user_id:S.user.id, rating:+d.rating, body:d.body.trim()}, {onConflict:'product_id,user_id'})); toast('Thank you for the review ⭐'); },
  order: async d => {
    const {pay:payField, plan, consent, coupon = '', ...address} = d;
    address.line = [address.house, address.area, address.landmark && 'Near ' + address.landmark].filter(Boolean).join(', ');  // one line for the courier label and the admin list
    const pay = plan === 'installment' ? 'installment' : payField;
    if (pay === 'installment' && !consent) throw new Error('Please tick the box to agree to the two auto-debits');
    const items = S.cart.filter(i => prod(i.id)).map(({id, qty, size, color}) => ({id, qty, size, color}));
    const useQuote = S.settings.shiprocket_enabled;
    if (useQuote && (!S.quote || S.quote.pin !== address.pin || S.quote.pay !== pay)) throw new Error('Please wait for the delivery charge to load');
    const orderId = await q(sb.rpc('place_order', {p_items:items, p_address:address, p_pay:pay, p_coupon:coupon, p_slug:S.cart[0]?.slug || '', p_quote:useQuote ? S.quote.id : null}));
    S.quote = null; S.cart = []; saveCart(); await loadUser(); await loadBase();
    location.hash = '#/done/' + orderId;
    if (pay === 'cod') await pushShipment(orderId);   // prepaid orders are sent once payment is confirmed
    if (pay === 'online') await payOnline(orderId);
    if (pay === 'installment') await payInstallment(orderId);
  },
  addcat: async (d, f) => { const row = {name:d.name.trim(), icon:d.icon || '🛍️', sort:S.cats.length + 1}; const file = f.elements.file.files[0]; if (file) row.image = await upload(file, 'categories');
    await q(sb.from('categories').insert(row)); await loadBase(); },
  addcoupon: async d => { await q(sb.from('coupons').upsert({code:d.code.trim().toUpperCase(), pct:+d.pct})); },
  rzpkeys: async d => { await q(sb.rpc('set_razorpay_keys', {p_key_id:d.key_id.trim(), p_key_secret:d.key_secret.trim()})); toast('Keys saved ✅'); },
  shopset: async d => { await q(sb.from('settings').update({free_delivery:!!d.free_delivery, shiprocket_enabled:!!d.shiprocket_enabled, installments_enabled:!!d.installments_enabled, whatsapp:d.whatsapp ? '91' + d.whatsapp : '', ship_fee:+d.ship_fee, free_above:+d.free_above, return_days:+d.return_days}).eq('id', 1)); await loadBase(); toast('Saved ✅'); },
  payset: async d => { await q(sb.from('settings').update({online_enabled:!!d.online, pay_link:d.pay_link.trim()}).eq('id', 1)); await loadBase(); toast('Saved ✅'); },
  addslide: async (d, f) => { const file = f.elements.file.files[0]; if (!file) throw new Error('Choose an image');
    await q(sb.from('banners').insert({image:await upload(file, 'banners'), link:(d.link || '').trim(), sort:(S.banners || []).length + 1})); await loadBase(); toast('Banner added ✅'); },
  banner: async (d, f) => { const file = f.elements.file.files[0];
    const row = {banner_title:d.banner_title, banner_text:d.banner_text};
    if (d.remove) row.banner_image = '';
    if (file) row.banner_image = await upload(file, 'banners');
    await q(sb.from('settings').update(row).eq('id', 1)); await loadBase(); toast('Saved ✅'); },
  product: async (d, f) => {
    const row = {name:d.name, brand:d.brand, category_id:+d.category_id, mrp:+d.mrp, price:+d.price, max_price:+d.max_price, stock:+d.stock, description:d.description, specs:d.specs, sizes:d.sizes, colors:d.colors, tags:d.tags, active:!!d.active, cod_allowed:!!d.cod_allowed, weight:+d.weight, length:+d.length, breadth:+d.breadth, height:+d.height};
    if (row.mrp < row.price || row.max_price < row.price) throw new Error('Regular and maximum price cannot be below the offer price');
    row.video_url = d.video_url.trim();
    if (row.video_url && !video(row.video_url)) throw new Error('Paste a YouTube or Facebook video link');
    const images = [...(prod(f.dataset.id)?.images || [])];
    for (const i of [0, 1, 2]) {
      const file = f.elements['photo' + i].files[0];
      if (file) images[i] = await upload(file, 'products');
      else if (d['remove' + i]) images[i] = null;
    }
    row.images = images.filter(Boolean);
    await q(f.dataset.id === 'new' ? sb.from('products').insert(row) : sb.from('products').update(row).eq('id', f.dataset.id));
    await loadBase(); location.hash = '#/admin/products';
  }
};

document.addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target, d = Object.fromEntries(new FormData(f));
  if (f.id === 'search') return void (location.hash = '#/shop/0//' + encodeURIComponent(d.q));
  if (f.id === 'filter') return;
  const button = f.querySelector('button'); if (button) button.disabled = true;
  try { need(); await forms[f.id](d, f); if ((f.id !== 'register' && f.id !== 'login') || S.user) await render(); }
  catch (err) { toast(err.message); }
  finally { if (button) button.disabled = false; }
});

addEventListener('hashchange', () => { render(); scrollTo(0, 0); });
setInterval(tick, 1000);
(async () => {
  $('#lang').value = S.lang;
  if (!sb) { $('#notice').hidden = false; $('#notice').textContent = 'Preview mode with sample products. Add your Supabase keys in script.js to go live.'; }
  try {
    await loadBase(); await loadUser();
    if (recovering && S.user) { history.replaceState(null, '', ADMIN ? '#/admin/password' : '#/account'); toast('Set your new password below'); }
  } catch (e) { toast(e.message); }
  render();
})();

/* ---------- menu drawer and search ---------- */
const drawer = (open) => { const d = $('#drawer'), s = $('#scrim'); if (!d) return; d.hidden = s.hidden = !open; };
$('#menubtn')?.addEventListener('click', () => drawer(true));
$('#scrim')?.addEventListener('click', () => drawer(false));
$('#drawer')?.addEventListener('click', e => { if (e.target.closest('a')) drawer(false); });
$('#sbtn')?.addEventListener('click', () => { const f = $('#search'); f.hidden = !f.hidden; if (!f.hidden) f.elements.q.focus(); });
addEventListener('hashchange', () => { drawer(false); const f = $('#search'); if (f) f.hidden = true; });

/* ---------- install as app ---------- */
let installEvent;
const installButton = $('#install');
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
if (installButton) {
  const installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  installButton.hidden = !!installed;
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvent = e; });
  addEventListener('appinstalled', () => { installButton.hidden = true; });
  installButton.onclick = async () => {
    if (installEvent) { installEvent.prompt(); await installEvent.userChoice; installEvent = null; }
    else alert('To install: open this website in Chrome, tap the ⋮ menu, then "Add to Home screen" or "Install app". On iPhone: Safari > Share > Add to Home Screen.');
  };
}
