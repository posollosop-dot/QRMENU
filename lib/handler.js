'use strict';
/* MENUVERSE — backend core (shared by local server.js and Vercel api/index.js)
 * QR generation: vendored qrcode-generator (Kazuhiko Arase, MIT) — lib/qrcode.js, server-side only.
 * Money is stored in minor units (kopecks/cents, integers). Client prices are never trusted.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const _qrcode = (() => {
  try { const q = require('./qrcode.js'); if (typeof q === 'function') return q; if (q && typeof q.qrcode === 'function') return q.qrcode; } catch (e) {}
  try {
    const src = fs.readFileSync(path.join(__dirname, 'qrcode.js'), 'utf8');
    return new Function(src + '; return qrcode;')();
  } catch (e) { return null; }
})();
function qrSvg(text, cell = 6, margin = 12) {
  if (!_qrcode) return '';
  _qrcode.stringToBytes = _qrcode.stringToBytesFuncs['UTF-8'];
  const qr = _qrcode(0, 'M'); qr.addData(String(text)); qr.make();
  let s = qr.createSvgTag({ cellSize: cell, margin, scalable: true });
  s = s.replace('<svg ', '<svg width="100%" height="100%" ');
  return s;
}
function qrModules(text) {
  if (!_qrcode) return null;
  _qrcode.stringToBytes = _qrcode.stringToBytesFuncs['UTF-8'];
  const qr = _qrcode(0, 'M'); qr.addData(String(text)); qr.make();
  const n = qr.getModuleCount(), out = [];
  for (let r = 0; r < n; r++) { const row = []; for (let c = 0; c < n; c++) row.push(qr.isDark(r, c)); out.push(row); }
  return out;
}

/* ---------- config: tariffs (single source, no prices invented as paid plans) ---------- */
const PLANS = {
  start:    { id: 'start',    name: 'START',    limits: { venues: 1, orders: false, tables: 1,   staff: 0,  analytics: false, design: 'basic'    },
              features: ['Публичное меню по QR-коду', 'Категории и блюда с фото', 'Базовое оформление', '1 заведение'] },
  business: { id: 'business', name: 'BUSINESS', limits: { venues: 3, orders: false, tables: 30,  staff: 5,  analytics: true,  design: 'extended' },
              features: ['Расширенное оформление и пресеты', 'Столы и QR-коды', 'Стоп-лист', 'Аналитика', 'Сотрудники (до 5)', '3 заведения'] },
  pro:      { id: 'pro',      name: 'PRO',      limits: { venues: 999, orders: true, tables: 300, staff: 50, analytics: true,  design: 'extended' },
              features: ['Заказы за столом и на вынос', 'Экран кухни', 'Несколько заведений', 'Расширенные роли', 'Импорт и экспорт меню'] },
};
const PERMS = {
  owner:   ['*'],
  admin:   ['venue.view','settings','design','categories','items','images','tables','qr','stoplist','orders.view','orders.status','analytics','import','export','audit','members.view'],
  manager: ['venue.view','stoplist','orders.view','orders.status','analytics'],
  kitchen: ['venue.view','orders.view','orders.status_kitchen'],
  content: ['venue.view','categories','items','images','design','import','export'],
};
const ORDER_FLOW = { new: ['confirmed','cancelled'], confirmed: ['cooking','cancelled'], cooking: ['ready','cancelled'], ready: ['served'], served: ['completed'], completed: [], cancelled: [] };
const PRESETS = {
  bold:      { name: 'Bold Dark — бургерная', bg: '#14100c', surface: '#211a13', accent: '#ffb03a', accent2: '#ff5a3c', text: '#f7efe2', muted: '#b8a88f', font: 'sans', cardStyle: 'grid' },
  editorial: { name: 'Editorial Light — кофейня', bg: '#f7f2ea', surface: '#fffaf0', accent: '#8a5a33', accent2: '#5c7a52', text: '#2b2118', muted: '#7a6a58', font: 'serif', cardStyle: 'large' },
  fresh:     { name: 'Fresh — здоровая еда', bg: '#f2f7f0', surface: '#ffffff', accent: '#2e7d4f', accent2: '#e8a13a', text: '#1d2b21', muted: '#63755f', font: 'sans', cardStyle: 'list' },
  mono:      { name: 'Mono — минимализм', bg: '#101214', surface: '#1b1e22', accent: '#e8e4da', accent2: '#8a8f98', text: '#f2f0ea', muted: '#9aa0a8', font: 'sans', cardStyle: 'list' },
};

/* ---------- state adapter (local file; production: Neon/Postgres via same interface) ---------- */
let MEM = null;
const DATA_FILE = () => process.env.DATA_FILE || path.join(__dirname, '..', 'data', 'state.json');
function loadState() {
  if (MEM) return MEM;
  try { MEM = JSON.parse(fs.readFileSync(DATA_FILE(), 'utf8')); } catch (e) { MEM = null; }
  if (!MEM || !Array.isArray(MEM.venues)) MEM = emptyState();
  if (!MEM.seeded) { seed(MEM); MEM.seeded = true; saveState(); }
  return MEM;
}
function saveState() { try { fs.mkdirSync(path.dirname(DATA_FILE()), { recursive: true }); fs.writeFileSync(DATA_FILE(), JSON.stringify(MEM)); } catch (e) { /* read-only runtime (serverless): in-memory for the instance */ } }
function emptyState() { return { seeded: false, users: [], sessions: {}, venues: [], memberships: [], categories: [], items: [], tables: [], orders: [], events: [], audit: [] }; }
let _seq = 0;
function uid(p) { return (p || 'x') + '_' + Date.now().toString(36) + (++_seq).toString(36) + crypto.randomBytes(3).toString('hex'); }
function nowISO() { return new Date().toISOString(); }
function slugify(s) {
  const map = { а:'a',б:'b',в:'v',г:'g',д:'d',е:'e',ё:'yo',ж:'zh',з:'z',и:'i',й:'y',к:'k',л:'l',м:'m',н:'n',о:'o',п:'p',р:'r',с:'s',т:'t',у:'u',ф:'f',х:'h',ц:'ts',ч:'ch',ш:'sh',щ:'sch',ъ:'',ы:'y',ь:'',э:'e',ю:'yu',я:'ya' };
  return String(s || '').toLowerCase().split('').map(ch => map[ch] !== undefined ? map[ch] : ch).join('').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'venue';
}
function uniqueSlug(state, base) {
  let slug = slugify(base), i = 2;
  while (state.venues.some(v => v.slug === slug)) slug = slugify(base) + '-' + (i++);
  return slug;
}

/* ---------- auth ---------- */
function hashPw(pw) { const salt = crypto.randomBytes(16).toString('hex'); return { salt, hash: crypto.scryptSync(String(pw), salt, 64).toString('hex') }; }
function verifyPw(pw, rec) { try { const h = crypto.scryptSync(String(pw), rec.salt, 64); const stored = Buffer.from(rec.hash, 'hex'); return h.length === stored.length && crypto.timingSafeEqual(h, stored); } catch (e) { return false; } }
function makeSession(state, userId) { const t = crypto.randomBytes(32).toString('hex'); state.sessions[t] = { userId, exp: Date.now() + 30 * 864e5 }; return t; }
function parseCookies(req) { const out = {}; String(req.headers.cookie || '').split(';').forEach(p => { const i = p.indexOf('='); if (i > 0) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim()); }); return out; }
function getUser(state, req) {
  const auth = String(req.headers.authorization || '');
  let token = auth.startsWith('Bearer ') ? auth.slice(7) : parseCookies(req).mv_session;
  if (!token) return null;
  const s = state.sessions[token];
  if (!s || s.exp < Date.now()) return null;
  const u = state.users.find(x => x.id === s.userId);
  return u ? { user: u, token, via: auth.startsWith('Bearer ') ? 'bearer' : 'cookie' } : null;
}
const rateMap = new Map();
function rateLimited(key, max = 8, windowMs = 600000) {
  const t = Date.now(), arr = (rateMap.get(key) || []).filter(x => t - x < windowMs);
  arr.push(t); rateMap.set(key, arr);
  return arr.length > max;
}

/* ---------- helpers ---------- */
function json(res, code, obj) { const b = JSON.stringify(obj); res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(b); }
function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []; let size = 0;
    req.on('data', c => { size += c.length; if (size > 6 * 1024 * 1024) { reject(new Error('too_large')); req.destroy(); } chunks.push(c); });
    req.on('end', () => { const raw = Buffer.concat(chunks).toString('utf8'); if (!raw) return resolve({}); try { resolve(JSON.parse(raw)); } catch (e) { reject(new Error('bad_json')); } });
    req.on('error', reject);
  });
}
function membership(state, userId, venueId) { return state.memberships.find(m => m.userId === userId && m.venueId === venueId && m.status === 'active') || null; }
function can(state, userId, venueId, perm) {
  const m = membership(state, userId, venueId); if (!m) return false;
  const list = PERMS[m.role] || [];
  return list.includes('*') || list.includes(perm);
}
function roleOf(state, userId, venueId) { const m = membership(state, userId, venueId); return m ? m.role : null; }
function audit(state, venueId, userId, action, meta) { if (venueId) state.audit.push({ id: uid('a'), venueId, userId: userId || null, action, meta: meta || {}, ts: nowISO() }); }
function venuePlan(venue, state) {
  if (venue.plan && PLANS[venue.plan]) return PLANS[venue.plan];
  const owner = state.memberships.find(m => m.venueId === venue.id && m.role === 'owner');
  const u = owner ? state.users.find(x => x.id === owner.userId) : null;
  return PLANS[(u && u.plan) || 'start'] || PLANS.start;
}
function venueLocalNow(venue) { const t = new Date(Date.now() + (venue.tzOffset || 0) * 60000); return t; }
function isOpenNow(venue) {
  if (Array.isArray(venue.hours) && venue.hours.length) {
    const d = venueLocalNow(venue), day = d.getUTCDay();
    const h = venue.hours.find(x => x.day === day);
    if (!h || !h.open || !h.close) return false;
    const cur = d.getUTCHours() * 60 + d.getUTCMinutes();
    const [oh, om] = h.open.split(':').map(Number), [ch, cm] = h.close.split(':').map(Number);
    const o = oh * 60 + om, c = ch * 60 + cm;
    return c > o ? (cur >= o && cur < c) : (cur >= o || cur < c);
  }
  return venue.openNow !== false;
}
function scheduleActive(item, venue) {
  if (!item.schedule) return true;
  const d = venueLocalNow(venue), day = d.getUTCDay();
  const s = item.schedule;
  if (Array.isArray(s.days) && s.days.length && !s.days.includes(day)) return false;
  if (s.from || s.to) {
    const cur = d.getUTCHours() * 60 + d.getUTCMinutes();
    if (s.from) { const [h, m] = String(s.from).split(':').map(Number); if (cur < h * 60 + m) return false; }
    if (s.to) { const [h, m] = String(s.to).split(':').map(Number); if (cur >= h * 60 + m) return false; }
  }
  return true;
}
function itemAvailableNow(item, venue) { return item.status === 'available' && scheduleActive(item, venue); }
function bySort(a, b) { return (a.sort || 0) - (b.sort || 0); }
function publicData(state, venue) {
  const cats = state.categories.filter(c => c.venueId === venue.id && c.visible).sort(bySort);
  const catIds = new Set(cats.map(c => c.id));
  let items = state.items.filter(i => i.venueId === venue.id && i.status !== 'hidden' && catIds.has(i.categoryId) && scheduleActive(i, venue));
  if (!venue.showStoppedItems) items = items.filter(i => i.status === 'available');
  items = items.map(i => ({ ...i, availableNow: itemAvailableNow(i, venue) })).sort(bySort);
  const pub = { ...venue };
  delete pub.ownerId;
  return { venue: pub, openNow: isOpenNow(venue), categories: cats, items };
}
function validateModifiers(item, selMap) {
  /* returns {error} or {deltaCents, snapshot:[{groupTitle, options:[{optionId,name,priceDelta}]}]} */
  let delta = 0; const snapshot = [];
  for (const g of (item.modifierGroups || [])) {
    const sel = Array.from(new Set((selMap && selMap[g.id]) || [])).map(String);
    const opts = g.options || [];
    for (const oid of sel) if (!opts.some(o => o.id === oid)) return { error: 'unknown_option' };
    const active = sel.filter(oid => opts.find(o => o.id === oid && o.available !== false));
    if (active.length !== sel.length) return { error: 'option_unavailable' };
    const min = g.required ? Math.max(1, g.min || 1) : (g.min || 0);
    const max = g.type === 'single' ? 1 : (g.max || 99);
    if (active.length < min) return { error: 'required_group:' + g.title };
    if (active.length > max) return { error: 'too_many:' + g.title };
    if (g.type === 'single' && active.length > 1) return { error: 'single_only:' + g.title };
    const chosen = active.map(oid => opts.find(o => o.id === oid)).filter(Boolean);
    chosen.forEach(o => { delta += (o.priceDelta || 0); });
    snapshot.push({ groupId: g.id, groupTitle: g.title, options: chosen.map(o => ({ optionId: o.id, name: o.name, priceDelta: o.priceDelta || 0 })) });
  }
  return { deltaCents: delta, snapshot };
}
function absoluteBase(req) {
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() || (req.socket && req.socket.encrypted ? 'https' : 'http');
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || 'menuverse.app').split(',')[0].trim();
  return proto + '://' + host;
}
function cleanStr(v, max = 500) { return String(v == null ? '' : v).slice(0, max); }
function toCents(v) { const n = Math.round(Number(v) || 0); return Math.max(0, Math.min(n, 100000000)); }

/* ---------- seed: demo venues (explicitly labeled) ---------- */
function seed(state) {
  const t0 = Date.now();
  const mkUser = (email, name, pw, plan) => { const u = { id: uid('u'), email, name, pw: hashPw(pw), plan: plan || 'start', createdAt: nowISO() }; state.users.push(u); return u; };
  const burgerOwner = mkUser('burger@menuverse.demo', 'Демо-владелец BURGER LAB', 'demo1234', 'pro');
  const coffeeOwner = mkUser('coffee@menuverse.demo', 'Демо-владелец MELLOW COFFEE', 'demo1234', 'pro');
  const kitchen = mkUser('kitchen@menuverse.demo', 'Демо-повар BURGER LAB', 'demo1234', 'start');

  const burgerGroups = (doneness) => {
    const groups = [];
    if (doneness) groups.push({ id: 'g_doneness', title: 'Прожарка котлеты', type: 'single', required: true, min: 1, max: 1, options: [
      { id: 'dn_med', name: 'Медиум', priceDelta: 0, available: true }, { id: 'dn_medplus', name: 'Медиум+', priceDelta: 0, available: true }, { id: 'dn_well', name: 'Хорошо прожаренная', priceDelta: 0, available: true } ] });
    groups.push({ id: 'g_extras', title: 'Добавки', type: 'multi', required: false, min: 0, max: 6, options: [
      { id: 'ex_cheese', name: 'Сыр чеддер', priceDelta: 5000, available: true }, { id: 'ex_bacon', name: 'Бекон', priceDelta: 7000, available: true },
      { id: 'ex_onion', name: 'Карамелизированный лук', priceDelta: 3000, available: true }, { id: 'ex_jalap', name: 'Халапеньо', priceDelta: 3000, available: true },
      { id: 'ex_patty', name: 'Двойная котлета', priceDelta: 12000, available: true } ] });
    groups.push({ id: 'g_sauce', title: 'Соус (до двух)', type: 'multi', required: false, min: 0, max: 2, options: [
      { id: 'sc_house', name: 'Фирменный', priceDelta: 0, available: true }, { id: 'sc_bbq', name: 'Барбекю', priceDelta: 0, available: true },
      { id: 'sc_garlic', name: 'Чесночный', priceDelta: 0, available: true }, { id: 'sc_chili', name: 'Острый чили', priceDelta: 0, available: true } ] });
    return groups;
  };
  const coffeeGroups = (isa) => ([
    { id: 'g_size', title: 'Размер', type: 'single', required: true, min: 1, max: 1, options: [
      { id: 'sz_250', name: '250 мл', priceDelta: 0, available: true }, { id: 'sz_350', name: '350 мл', priceDelta: 5000, available: true }, { id: 'sz_450', name: '450 мл', priceDelta: 9000, available: true } ] },
    ...(isa ? [] : [{ id: 'g_milk', title: 'Молоко', type: 'single', required: true, min: 1, max: 1, options: [
      { id: 'mk_cow', name: 'Обычное', priceDelta: 0, available: true }, { id: 'mk_oat', name: 'Овсяное', priceDelta: 6000, available: true },
      { id: 'mk_coconut', name: 'Кокосовое', priceDelta: 6000, available: true }, { id: 'mk_none', name: 'Без молока', priceDelta: 0, available: true } ] }]),
    { id: 'g_syrup', title: 'Сиропы', type: 'multi', required: false, min: 0, max: 3, options: [
      { id: 'sy_caramel', name: 'Карамель', priceDelta: 5000, available: true }, { id: 'sy_vanilla', name: 'Ваниль', priceDelta: 5000, available: true }, { id: 'sy_nut', name: 'Лесной орех', priceDelta: 5000, available: true } ] },
    { id: 'g_shot', title: 'Дополнительно', type: 'multi', required: false, min: 0, max: 2, options: [
      { id: 'sh_espresso', name: 'Дополнительный шот эспрессо', priceDelta: 7000, available: true } ] },
  ]);

  function mkVenue(owner, data) {
    const v = { id: uid('v'), ownerId: owner.id, slug: uniqueSlug(state, data.slug || data.name), createdAt: nowISO(),
      currency: 'RUB', currencySymbol: '₽', tzOffset: 180, logo: '', cover: '', published: true, orderMode: 'menu_only',
      minOrderCents: 0, showStoppedItems: true, closedStopsOrders: false, openNow: true, hours: null, hoursText: '',
      plan: null, orderSeq: 0, isDemo: true, ...data };
    state.venues.push(v);
    state.memberships.push({ id: uid('m'), userId: owner.id, venueId: v.id, role: 'owner', status: 'active', email: owner.email });
    return v;
  }
  function mkCat(venue, name, sort, desc) { const c = { id: uid('c'), venueId: venue.id, name, description: desc || '', cover: '', sort, visible: true }; state.categories.push(c); return c; }
  function mkItem(venue, cat, data) {
    const it = { id: uid('i'), venueId: venue.id, categoryId: cat.id, name: '', description: '', composition: '', allergens: '',
      price: 0, oldPrice: 0, weight: '', volume: '', kcal: 0, images: [], tags: [], status: 'available', stopReason: '',
      popular: false, isNew: false, sort: 0, prepTime: '', schedule: null, modifierGroups: [], ...data };
    if (it.price && it.price < 10000) it.price = it.price * 100; /* seed prices given in rubles */
    state.items.push(it); return it;
  }

  /* BURGER LAB */
  const bl = mkVenue(burgerOwner, { name: 'BURGER LAB', slug: 'burger-lab', type: 'Бургерная', plan: 'pro',
    description: 'Сочные смэш-бургеры, грудинка и чеддер. Готовим на открытой кухне.',
    address: 'ул. Тверская, 12 · Демо-заведение', cover: '/assets/demo/bl-cover.jpg', orderMode: 'table',
    hoursText: 'Пн–Вс 10:00–23:00', hours: [0,1,2,3,4,5,6].map(day => ({ day, open: '10:00', close: '23:00' })),
    theme: { preset: 'bold', ...PRESETS.bold } });
  state.memberships.push({ id: uid('m'), userId: kitchen.id, venueId: bl.id, role: 'kitchen', status: 'active', email: kitchen.email });
  const cB = mkCat(bl, 'Бургеры', 1), cF = mkCat(bl, 'Картофель', 2), cCombo = mkCat(bl, 'Комбо', 3), cS = mkCat(bl, 'Соусы', 4), cD = mkCat(bl, 'Напитки', 5);
  mkItem(bl, cB, { name: 'Классик Смэш', description: 'Тонкая котлета с корочкой, чеддер, маринованные огурцы, фирменный соус.', composition: 'Говядина, булочка бриошь, чеддер, огурцы, салат, фирменный соус', allergens: 'Глютен, молоко, яйцо', price: 390, weight: '240 г', kcal: 620, popular: true, sort: 1, images: ['/assets/demo/bl-smash.jpg'], modifierGroups: burgerGroups(true) });
  mkItem(bl, cB, { name: 'Бекон Чизбургер', description: 'Котлета, бекон, двойной чеддер и карамельный лук.', composition: 'Говядина, бекон, чеддер ×2, лук, соус барбекю', allergens: 'Глютен, молоко', price: 490, weight: '280 г', kcal: 780, popular: true, sort: 2, images: ['/assets/demo/bl-bacon.jpg'], modifierGroups: burgerGroups(true) });
  mkItem(bl, cB, { name: 'Дабл Трабл', description: 'Две котлеты, двойной чеддер, бекон и острый чили-соус.', composition: 'Говядина ×2, чеддер ×2, бекон, халапеньо, чили-соус', allergens: 'Глютен, молоко, яйцо', price: 590, weight: '360 г', kcal: 940, sort: 3, images: ['/assets/demo/bl-double.jpg'], modifierGroups: burgerGroups(true) });
  mkItem(bl, cB, { name: 'BBQ Бургер', description: 'Котлета в дымном соусе барбекю, бекон и хрустящий лук.', composition: 'Говядина, бекон, лук хрустящий, соус барбекю, чеддер', allergens: 'Глютен, молоко', price: 520, weight: '300 г', kcal: 810, isNew: true, sort: 4, images: ['/assets/demo/bl-bbq.jpg'], modifierGroups: burgerGroups(true) });
  mkItem(bl, cB, { name: 'Криспи Чикен', description: 'Хрустящее куриное бедро, салат романо и чесночный соус.', composition: 'Куриное бедро в панировке, романо, томат, чесночный соус', allergens: 'Глютен, яйцо, молоко', price: 420, weight: '260 г', kcal: 590, sort: 5, images: ['/assets/demo/bl-chicken.jpg'], modifierGroups: burgerGroups(false) });
  mkItem(bl, cF, { name: 'Фри Классический', description: 'Тонкие ломтики, морская соль. Хрустящий снаружи, мягкий внутри.', composition: 'Картофель, соль', price: 190, weight: '120 г', kcal: 320, popular: true, sort: 1, images: ['/assets/demo/bl-fries-classic.jpg'] });
  mkItem(bl, cF, { name: 'Фри с Чеддером', description: 'Картофель фри под горячим чеддер-соусом.', composition: 'Картофель, чеддер-соус', allergens: 'Молоко', price: 290, weight: '150 г', kcal: 480, sort: 2, images: ['/assets/demo/bl-fries-cheese.jpg'] });
  mkItem(bl, cF, { name: 'Загруженные Фри', description: 'Бекон, чеддер, зелёный лук и соус ранч.', composition: 'Картофель фри, бекон, чеддер, лук зелёный, ранч', allergens: 'Молоко, яйцо', price: 390, weight: '210 г', kcal: 640, sort: 3, images: ['/assets/demo/bl-fries-loaded.jpg'] });
  mkItem(bl, cF, { name: 'Бекон-Чиз Фри', description: 'Двойная порция бекона и тянущегося чеддера.', composition: 'Картофель фри, бекон ×2, чеддер', allergens: 'Молоко', price: 360, weight: '190 г', kcal: 590, sort: 4, images: ['/assets/demo/bl-fries-bacon.jpg'] });
  mkItem(bl, cS, { name: 'Соус Сырный', description: 'Тягучий чеддер-соус собственного приготовления.', price: 60, weight: '50 г', sort: 1, images: ['/assets/demo/bl-sauce-cheese.jpg'] });
  mkItem(bl, cS, { name: 'Соус Фирменный LAB', description: 'Секретный соус шефа: дым, сладость, лёгкая острота.', price: 60, weight: '50 г', sort: 2, images: ['/assets/demo/bl-sauce-house.jpg'] });
  mkItem(bl, cS, { name: 'Соус Барбекю', description: 'Классический дымный барбекю.', price: 60, weight: '50 г', sort: 3, images: ['/assets/demo/bl-sauce-bbq.jpg'] });
  mkItem(bl, cCombo, { name: 'Комбо Чикен', description: 'Криспи Чикен + фри классический + лимонад.', price: 590, oldPrice: 700, weight: '540 г', popular: true, sort: 1, images: ['/assets/demo/bl-combo-chicken.jpg'] });
  mkItem(bl, cCombo, { name: 'Комбо Дабл', description: 'Дабл Трабл + фри с чеддером + милкшейк.', price: 890, oldPrice: 1050, weight: '720 г', isNew: true, sort: 2, images: ['/assets/demo/bl-combo-double.jpg'] });
  mkItem(bl, cD, { name: 'Милкшейк Шоколадный', description: 'Густой шейк с бельгийским шоколадом и взбитыми сливками.', composition: 'Молоко, мороженое, шоколад, сливки', allergens: 'Молоко', price: 290, volume: '400 мл', kcal: 520, popular: true, sort: 1, images: ['/assets/demo/bl-shake-choco.jpg'] });
  mkItem(bl, cD, { name: 'Айс-Шейк', description: 'Ледяной шоколадный напиток с крошкой шоколада.', price: 270, volume: '350 мл', kcal: 410, sort: 2, images: ['/assets/demo/bl-shake-ice.jpg'] });
  mkItem(bl, cD, { name: 'Лимонад Мята-Лимон', description: 'Домашний лимонад с мятой и лаймом.', price: 180, volume: '400 мл', kcal: 120, sort: 3, tags: ['без сахара опция'], images: ['/assets/demo/bl-lemonade.jpg'] });
  mkItem(bl, cD, { name: 'Лимонад Цитрус', description: 'Апельсин, лимон и тростниковый сахар.', price: 190, volume: '400 мл', kcal: 130, sort: 4, images: ['/assets/demo/bl-lemonade2.jpg'] });

  /* MELLOW COFFEE */
  const mc = mkVenue(coffeeOwner, { name: 'MELLOW COFFEE', slug: 'mellow-coffee', type: 'Кофейня', plan: 'pro',
    description: 'Светлая кофейня: авторский кофе, завтраки весь день и свежая выпечка.',
    address: 'ул. Маяковского, 4 · Демо-заведение', cover: '/assets/demo/mc-latte.jpg', orderMode: 'pickup',
    hoursText: 'Пн–Пт 08:00–22:00, Сб–Вс 09:00–22:00', hours: [1,2,3,4,5].map(day => ({ day, open: '08:00', close: '22:00' })).concat([{ day: 6, open: '09:00', close: '22:00' }, { day: 0, open: '09:00', close: '22:00' }]),
    theme: { preset: 'editorial', ...PRESETS.editorial } });
  const kC = mkCat(mc, 'Кофе', 1), kT = mkCat(mc, 'Чай', 2), kBr = mkCat(mc, 'Завтраки', 3), kP = mkCat(mc, 'Выпечка', 4), kDes = mkCat(mc, 'Десерты', 5);
  mkItem(mc, kC, { name: 'Латте', description: 'Эспрессо, вспененное молоко и нежная молочная пена.', composition: 'Эспрессо, молоко', allergens: 'Молоко', price: 290, volume: '250 мл', kcal: 120, popular: true, sort: 1, images: ['/assets/demo/mc-latte.jpg'], modifierGroups: coffeeGroups(false) });
  mkItem(mc, kC, { name: 'Капучино', description: 'Классика: эспрессо, молоко и воздушная пена, какао на выбор.', composition: 'Эспрессо, молоко, какао', allergens: 'Молоко', price: 270, volume: '250 мл', kcal: 110, sort: 2, images: ['/assets/demo/mc-cappuccino.jpg'], modifierGroups: coffeeGroups(false) });
  mkItem(mc, kC, { name: 'Флэт Уайт', description: 'Двойной ристретто и тонкий слой бархатного молока.', composition: 'Эспрессо двойной, молоко', allergens: 'Молоко', price: 310, volume: '200 мл', kcal: 100, sort: 3, images: ['/assets/demo/mc-flatwhite.jpg'], modifierGroups: coffeeGroups(false) });
  mkItem(mc, kC, { name: 'Колд Брю', description: 'Медленно заваренный холодный кофе, 18 часов экстракции.', composition: 'Кофе, вода, лёд', price: 330, volume: '300 мл', kcal: 15, isNew: true, sort: 4, tags: ['без молока'], images: ['/assets/demo/mc-coldbrew.jpg'], modifierGroups: coffeeGroups(true) });
  mkItem(mc, kT, { name: 'Матча Латте', description: 'Церемониальная матча, взбитое молоко, лёгкая сладость.', composition: 'Матча, молоко', allergens: 'Молоко', price: 350, volume: '300 мл', kcal: 140, popular: true, sort: 1, tags: ['вегетарианское'], images: ['/assets/demo/mc-matcha.jpg'], modifierGroups: coffeeGroups(false) });
  mkItem(mc, kT, { name: 'Матча Тоник', description: 'Матча, тоник и лёд — освежающий вариант без молока.', composition: 'Матча, тоник, лёд, лайм', price: 320, volume: '350 мл', kcal: 80, sort: 2, tags: ['без молока'], images: ['/assets/demo/mc-matcha-tonic.jpg'], modifierGroups: coffeeGroups(true) });
  mkItem(mc, kT, { name: 'Имбирный чай с мёдом', description: 'Свежий имбирь, мёд и лимон — согревающий и бодрящий.', composition: 'Имбирь, мёд, лимон, чёрный чай', price: 240, volume: '350 мл', kcal: 60, sort: 3, images: ['/assets/demo/mc-ginger-tea.jpg'] });
  const breakfastUntil12 = { days: [1,2,3,4,5,6,0], from: '08:00', to: '12:00' };
  mkItem(mc, kBr, { name: 'Панкейки с ягодами', description: 'Пышные панкейки, свежие ягоды и кленовый сироп.', composition: 'Мука, яйцо, молоко, ягоды, сироп', allergens: 'Глютен, молоко, яйцо', price: 420, weight: '220 г', kcal: 480, popular: true, sort: 1, schedule: breakfastUntil12, images: ['/assets/demo/mc-pancakes-berries.jpg'] });
  mkItem(mc, kBr, { name: 'Панкейки с черникой', description: 'Те же пышные панкейки с черникой и сметаной.', composition: 'Мука, яйцо, молоко, черника, сметана', allergens: 'Глютен, молоко, яйцо', price: 440, weight: '220 г', kcal: 490, sort: 2, schedule: breakfastUntil12, images: ['/assets/demo/mc-pancakes-blue.jpg'] });
  mkItem(mc, kBr, { name: 'Круассан с латте', description: 'Сет к утру: сливочный круассан и латте 250 мл.', composition: 'Круассан, кофе, молоко', allergens: 'Глютен, молоко', price: 450, weight: '180 г', kcal: 380, sort: 3, images: ['/assets/demo/mc-croissant-butter.jpg'] });
  mkItem(mc, kP, { name: 'Круассан Классический', description: '27 слоёв сливочного теста, выпекаем каждое утро.', composition: 'Мука, сливочное масло, дрожжи', allergens: 'Глютен, молоко', price: 220, weight: '80 г', kcal: 280, popular: true, sort: 1, images: ['/assets/demo/mc-croissant-classic.jpg'] });
  mkItem(mc, kP, { name: 'Круассан Шоколадный', description: 'С тёмным шоколадом внутри.', composition: 'Мука, масло, шоколад', allergens: 'Глютен, молоко, соя', price: 260, weight: '90 г', kcal: 330, sort: 2, images: ['/assets/demo/mc-croissant-choco.jpg'] });
  mkItem(mc, kDes, { name: 'Чизкейк Карамель-Фисташка', description: 'Нежный запечённый чизкейк, карамель и фисташки.', composition: 'Творожный сыр, сливки, карамель, фисташки', allergens: 'Молоко, яйцо, орехи', price: 380, weight: '130 г', kcal: 420, popular: true, sort: 1, images: ['/assets/demo/mc-cheesecake-caramel.jpg'] });
  mkItem(mc, kDes, { name: 'Чизкейк с Голубикой', description: 'Классический чизкейк со свежей голубикой.', composition: 'Творожный сыр, голубика, сливки', allergens: 'Молоко, яйцо', price: 390, weight: '130 г', kcal: 410, sort: 2, images: ['/assets/demo/mc-cheesecake-berry.jpg'] });
  mkItem(mc, kDes, { name: 'Чизкейк Ванильный', description: 'Сан-себастьян с бурбон-ванилью.', composition: 'Творожный сыр, ваниль, сливки', allergens: 'Молоко, яйцо', price: 360, weight: '125 г', kcal: 400, isNew: true, sort: 3, images: ['/assets/demo/mc-cheesecake-vanilla.jpg'] });

  /* tables for burger lab */
  const tableNames = ['Стол 1', 'Стол 2', 'Стол 3', 'Стол 4', 'Стол 5', 'Стол 6', 'Терраса 1', 'Бар 1'];
  tableNames.forEach((n, i) => state.tables.push({ id: uid('t'), venueId: bl.id, name: n, code: 'tbl' + (i + 1) + '-' + crypto.randomBytes(2).toString('hex'), active: true, createdAt: nowISO() }));

  /* sample demo orders (snapshots) */
  const blItems = state.items.filter(i => i.venueId === bl.id);
  const snap = (item, qty, mods) => { const v = validateModifiers(item, mods || {}); return { itemId: item.id, name: item.name, categoryId: item.categoryId, unitPrice: item.price + (v.deltaCents || 0), qty, modifiers: v.snapshot || [], lineTotal: (item.price + (v.deltaCents || 0)) * qty }; };
  const table7 = state.tables.find(t => t.name === 'Стол 3');
  if (blItems.length >= 2 && table7) {
    const o1items = [snap(blItems[0], 1, { g_doneness: ['dn_med'], g_extras: ['ex_bacon'] }), snap(blItems[5], 1, {})];
    state.orders.push({ id: uid('o'), venueId: bl.id, number: '001', mode: 'table', tableId: table7.id, tableName: table7.name, customer: { name: '', phone: '' }, comment: 'Демо-заказ', items: o1items, total: o1items.reduce((s, x) => s + x.lineTotal, 0), status: 'new', clientToken: 'seed-o1', createdAt: new Date(t0 - 9 * 60000).toISOString(), history: [{ status: 'new', ts: new Date(t0 - 9 * 60000).toISOString(), by: 'guest' }] });
    const o2items = [snap(blItems[1], 2, { g_doneness: ['dn_well'] })];
    state.orders.push({ id: uid('o'), venueId: bl.id, number: '002', mode: 'table', tableId: table7.id, tableName: table7.name, customer: { name: '', phone: '' }, comment: '', items: o2items, total: o2items.reduce((s, x) => s + x.lineTotal, 0), status: 'cooking', clientToken: 'seed-o2', createdAt: new Date(t0 - 25 * 60000).toISOString(), history: [{ status: 'new', ts: new Date(t0 - 25 * 60000).toISOString(), by: 'guest' }, { status: 'confirmed', ts: new Date(t0 - 22 * 60000).toISOString(), by: 'seed' }, { status: 'cooking', ts: new Date(t0 - 18 * 60000).toISOString(), by: 'seed' }] });
    bl.orderSeq = 2;
  }
  /* demo analytics events (labeled demo venue; collected-style aggregates) */
  let lcg = 42; const rnd = () => { lcg = (lcg * 1103515245 + 12345) % 2147483648; return lcg / 2147483648; };
  [[bl, blItems], [mc, state.items.filter(i => i.venueId === mc.id)]].forEach(([venue, items]) => {
    for (let d = 6; d >= 0; d--) {
      const sessions = venue === bl ? 14 : 9;
      for (let s = 0; s < sessions; s++) {
        const sid = 'seed-' + venue.slug + '-' + d + '-' + s;
        const ts = new Date(t0 - d * 864e5 - Math.floor(rnd() * 3600000)).toISOString();
        state.events.push({ id: uid('e'), venueId: venue.id, type: 'menu_view', sessionId: sid, ts });
        const views = 2 + Math.floor(rnd() * 4);
        for (let k = 0; k < views && items.length; k++) {
          const it = items[Math.floor(rnd() * items.length)];
          state.events.push({ id: uid('e'), venueId: venue.id, type: 'item_view', itemId: it.id, sessionId: sid, ts });
          if (rnd() < 0.35) state.events.push({ id: uid('e'), venueId: venue.id, type: 'add_to_cart', itemId: it.id, sessionId: sid, ts });
        }
      }
    }
  });
}

/* ---------- HTTP core ---------- */
function normPath(req) {
  let u = req.url || '/';
  try {
    const parsed = new URL(u, 'http://x');
    let p = parsed.pathname;
    const r = parsed.searchParams.get('r');
    if (r && p.endsWith('/api/index.js')) p = '/api/' + r.replace(/^\/+/, '');
    return { pathname: p, query: parsed.searchParams };
  } catch (e) { return { pathname: u, query: new URLSearchParams() }; }
}
function baseUrl(req) { return absoluteBase(req); }

async function handle(req, res) {
  const state = loadState();
  const { pathname, query } = normPath(req);
  const method = req.method || 'GET';
  const seg = pathname.split('/').filter(Boolean); /* ['api', ...] */
  const isApi = seg[0] === 'api';
  const send = (code, obj) => json(res, code, obj);
  let body = {};
  if (method !== 'GET' && method !== 'HEAD') {
    try { body = await readBody(req); }
    catch (e) { return send(e.message === 'too_large' ? 413 : 400, { error: e.message }); }
  }
  const auth = getUser(state, req);
  function needUser() { if (!auth) { send(401, { error: 'auth_required' }); return null; } return auth.user; }
  function csrfOk() { if (!auth) return true; if (auth.via === 'bearer') return true; return req.headers['x-mv-app'] === '1'; }
  function guardVenue(venueId, perm) {
    const u = needUser(); if (!u) return null;
    const venue = state.venues.find(v => v.id === venueId);
    if (!venue) { send(404, { error: 'venue_not_found' }); return null; }
    if (!can(state, u.id, venueId, perm)) { send(403, { error: 'forbidden', need: perm }); return null; }
    return { user: u, venue };
  }
  function setSessionCookie(res2, token) { res2.setHeader('Set-Cookie', 'mv_session=' + token + '; HttpOnly; Path=/; Max-Age=2592000; SameSite=Lax'); }
  function refreshSave() { saveState(); }

  try {
    if (!isApi) return send(404, { error: 'not_found' });

    /* ----- public ----- */
    if (seg[1] === 'plans' && method === 'GET') return send(200, { plans: PLANS });
    if (seg[1] === 'public' && seg[2] && method === 'GET') {
      const venue = state.venues.find(v => v.slug === seg[2]);
      if (!venue || !venue.published) return send(404, { error: 'not_published' });
      const data = publicData(state, venue);
      const tc = query.get('table');
      if (tc) { const t = state.tables.find(x => x.venueId === venue.id && x.code === tc && x.active); data.tableName = t ? t.name : null; data.tableValid = !!t; }
      return send(200, data);
    }
    if (seg[1] === 'events' && method === 'POST') {
      const venue = state.venues.find(v => v.id === body.venueId || v.slug === body.slug);
      if (!venue || !venue.published) return send(404, { error: 'not_published' });
      const type = ['menu_view','item_view','add_to_cart'].includes(body.type) ? body.type : null;
      if (!type) return send(422, { error: 'bad_event' });
      state.events.push({ id: uid('e'), venueId: venue.id, type, itemId: body.itemId || null, sessionId: cleanStr(body.sessionId, 80), ts: nowISO() });
      if (state.events.length > 20000) state.events = state.events.slice(-15000);
      refreshSave();
      return send(200, { ok: true });
    }
    if (seg[1] === 'orders' && method === 'POST') {
      const venue = state.venues.find(v => v.slug === body.slug || v.id === body.venueId);
      if (!venue || !venue.published) return send(404, { error: 'not_published' });
      if (venue.orderMode === 'menu_only') return send(403, { error: 'orders_disabled' });
      const plan = venuePlan(venue, state);
      if (!plan.limits.orders) return send(403, { error: 'plan_orders' });
      const token = cleanStr(body.clientToken, 80);
      if (token) { const dup = state.orders.find(o => o.venueId === venue.id && o.clientToken === token); if (dup) return send(200, { order: orderView(dup), deduped: true }); }
      if (venue.closedStopsOrders && !isOpenNow(venue)) return send(422, { error: 'closed' });
      let table = null;
      if (venue.orderMode === 'table') {
        if (body.tableCode) {
          table = state.tables.find(t => t.venueId === venue.id && t.code === body.tableCode && t.active);
          if (!table) return send(422, { error: 'table_invalid' });
        }
      }
      const customer = { name: cleanStr(body.customer && body.customer.name, 80).trim(), phone: cleanStr(body.customer && body.customer.phone, 40).trim() };
      if (venue.orderMode === 'pickup') {
        if (customer.name.length < 2) return send(422, { error: 'name_required' });
        if (customer.phone.replace(/\D/g, '').length < 10) return send(422, { error: 'phone_invalid' });
      }
      if (!Array.isArray(body.items) || !body.items.length || body.items.length > 50) return send(422, { error: 'items_empty' });
      const lines = []; let total = 0;
      for (const li of body.items) {
        const item = state.items.find(i => i.id === li.itemId && i.venueId === venue.id);
        if (!item) return send(422, { error: 'item_not_found' });
        if (!itemAvailableNow(item, venue)) return send(422, { error: 'item_unavailable', item: item.name });
        const qty = Math.floor(Number(li.qty) || 0);
        if (qty < 1 || qty > 99) return send(422, { error: 'bad_qty' });
        const v = validateModifiers(item, li.modifiers || {});
        if (v.error) return send(422, { error: 'modifiers', detail: v.error, item: item.name });
        const unit = item.price + v.deltaCents;
        lines.push({ itemId: item.id, name: item.name, categoryId: item.categoryId, unitPrice: unit, qty, modifiers: v.snapshot, lineTotal: unit * qty });
        total += unit * qty;
      }
      if (total < (venue.minOrderCents || 0)) return send(422, { error: 'min_order', minOrderCents: venue.minOrderCents || 0, total });
      venue.orderSeq = (venue.orderSeq || 0) + 1;
      const order = { id: uid('o'), venueId: venue.id, number: String(venue.orderSeq).padStart(3, '0'), mode: venue.orderMode,
        tableId: table ? table.id : null, tableName: table ? table.name : null, customer,
        comment: cleanStr(body.comment, 500), items: lines, total, status: 'new', clientToken: token || null,
        createdAt: nowISO(), history: [{ status: 'new', ts: nowISO(), by: 'guest' }] };
      state.orders.push(order);
      state.events.push({ id: uid('e'), venueId: venue.id, type: 'order_created', sessionId: cleanStr(body.sessionId, 80), ts: nowISO() });
      audit(state, venue.id, null, 'order_created', { number: order.number, total });
      refreshSave();
      return send(201, { order: orderView(order) });
    }

    /* ----- auth ----- */
    if (seg[1] === 'auth') {
      const ip = String(req.headers['x-forwarded-for'] || (req.socket && req.socket.remoteAddress) || (req.connection && req.connection.remoteAddress) || '').split(',')[0].trim();
      if (seg[2] === 'register' && method === 'POST') {
        if (rateLimited('reg:' + ip)) return send(429, { error: 'rate_limited' });
        const email = cleanStr(body.email, 120).trim().toLowerCase(), name = cleanStr(body.name, 80).trim(), pw = String(body.password || '');
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return send(422, { error: 'email_invalid' });
        if (pw.length < 6) return send(422, { error: 'password_short' });
        if (state.users.some(u => u.email === email)) return send(409, { error: 'email_taken' });
        const user = { id: uid('u'), email, name: name || email, pw: hashPw(pw), plan: 'start', createdAt: nowISO() };
        state.users.push(user);
        state.memberships.filter(m => !m.userId && m.email === email && m.status === 'invited').forEach(m => { m.userId = user.id; m.status = 'active'; });
        const token = makeSession(state, user.id); setSessionCookie(res, token); refreshSave();
        return send(201, { user: userView(user) });
      }
      if (seg[2] === 'login' && method === 'POST') {
        if (rateLimited('login:' + ip)) return send(429, { error: 'rate_limited' });
        const email = cleanStr(body.email, 120).trim().toLowerCase();
        const user = state.users.find(u => u.email === email);
        if (!user || !verifyPw(body.password || '', user.pw)) return send(401, { error: 'bad_credentials' });
        const token = makeSession(state, user.id); setSessionCookie(res, token); refreshSave();
        return send(200, { user: userView(user) });
      }
      if (seg[2] === 'logout' && method === 'POST') {
        if (auth) { delete state.sessions[auth.token]; refreshSave(); }
        res.setHeader('Set-Cookie', 'mv_session=; HttpOnly; Path=/; Max-Age=0; SameSite=Lax');
        return send(200, { ok: true });
      }
      if (seg[2] === 'me' && method === 'GET') {
        const u = needUser(); if (!u) return;
        return send(200, { user: userView(u), venues: myVenues(state, u.id) });
      }
      return send(404, { error: 'not_found' });
    }

    /* ----- cabinet: venues ----- */
    if (seg[1] === 'venues' && seg.length === 2) {
      if (method === 'GET') {
        const u = needUser(); if (!u) return;
        return send(200, { venues: myVenues(state, u.id), plans: PLANS });
      }
      if (method === 'POST') {
        const u = needUser(); if (!u) return;
        if (!csrfOk()) return send(403, { error: 'csrf' });
        const plan = PLANS[u.plan] || PLANS.start;
        const owned = state.memberships.filter(m => m.userId === u.id && m.role === 'owner' && m.status === 'active').length;
        if (owned >= plan.limits.venues) return send(403, { error: 'plan_venues', plan: plan.id });
        const name = cleanStr(body.name, 80).trim();
        if (name.length < 2) return send(422, { error: 'name_required' });
        const venue = { id: uid('v'), ownerId: u.id, slug: uniqueSlug(state, body.slug || name), name, type: cleanStr(body.type, 60),
          description: cleanStr(body.description, 500), address: cleanStr(body.address, 200), currency: cleanStr(body.currency, 8) || 'RUB',
          currencySymbol: cleanStr(body.currencySymbol, 4) || '₽', tzOffset: Number.isFinite(+body.tzOffset) ? +body.tzOffset : 180,
          logo: cleanStr(body.logo, 400000), cover: cleanStr(body.cover, 400000), published: false, orderMode: 'menu_only',
          minOrderCents: 0, showStoppedItems: true, closedStopsOrders: false, openNow: true, hours: null, hoursText: '',
          plan: u.plan === 'start' ? 'start' : null, theme: { preset: 'editorial', ...PRESETS.editorial }, orderSeq: 0, createdAt: nowISO() };
        state.venues.push(venue);
        state.memberships.push({ id: uid('m'), userId: u.id, venueId: venue.id, role: 'owner', status: 'active', email: u.email });
        audit(state, venue.id, u.id, 'venue_created', { name });
        refreshSave();
        return send(201, { venue: cabinetVenue(state, venue, u.id) });
      }
      return send(404, { error: 'not_found' });
    }

    if (seg[1] === 'venues' && seg[2]) {
      const venueId = seg[2];
      const rest = seg.slice(3); /* sub-resources */
      if (!csrfOk() && method !== 'GET') return send(403, { error: 'csrf' });

      if (rest.length === 0) {
        if (method === 'GET') { const g = guardVenue(venueId, 'venue.view'); if (!g) return; return send(200, { venue: cabinetVenue(state, g.venue, g.user.id), plan: venuePlan(g.venue, state) }); }
        if (method === 'PATCH' || method === 'PUT') {
          const perm = body.theme ? 'design' : 'settings';
          const g = guardVenue(venueId, perm); if (!g) return;
          const v = g.venue;
          const plan = venuePlan(v, state);
          const fields = ['name','type','description','address','currency','currencySymbol','hoursText','logo','cover'];
          fields.forEach(f => { if (body[f] !== undefined) v[f] = f === 'logo' || f === 'cover' ? cleanStr(body[f], 400000) : cleanStr(body[f], f === 'description' ? 500 : 200); });
          if (body.tzOffset !== undefined && Number.isFinite(+body.tzOffset)) v.tzOffset = +body.tzOffset;
          if (body.published !== undefined) v.published = !!body.published;
          if (body.openNow !== undefined) v.openNow = !!body.openNow;
          if (body.showStoppedItems !== undefined) v.showStoppedItems = !!body.showStoppedItems;
          if (body.closedStopsOrders !== undefined) v.closedStopsOrders = !!body.closedStopsOrders;
          if (body.hours !== undefined) v.hours = Array.isArray(body.hours) ? body.hours : null;
          if (body.minOrderCents !== undefined) v.minOrderCents = toCents(body.minOrderCents);
          if (body.orderMode !== undefined) {
            if (!['menu_only','table','pickup'].includes(body.orderMode)) return send(422, { error: 'bad_order_mode' });
            if (body.orderMode !== 'menu_only' && !plan.limits.orders) return send(403, { error: 'plan_orders', plan: plan.id });
            v.orderMode = body.orderMode;
          }
          if (body.theme) {
            const t = { ...(v.theme || {}), ...body.theme };
            ['bg','surface','accent','accent2','text','muted'].forEach(k => { if (t[k] !== undefined && !/^#[0-9a-fA-F]{3,8}$/.test(String(t[k]))) delete t[k]; });
            if (t.font && !['sans','serif'].includes(t.font)) t.font = 'sans';
            if (t.cardStyle && !['grid','list','large'].includes(t.cardStyle)) t.cardStyle = 'grid';
            v.theme = t;
          }
          if (body.plan && roleOf(state, g.user.id, venueId) === 'owner') { /* plan changes only via billing config in prod; demo allows switch for testing */ v.plan = PLANS[body.plan] ? body.plan : v.plan; }
          audit(state, venueId, g.user.id, 'venue_update', { fields: Object.keys(body) });
          refreshSave();
          return send(200, { venue: cabinetVenue(state, v, g.user.id) });
        }
        if (method === 'DELETE') {
          const g = guardVenue(venueId, 'settings'); if (!g) return;
          if (roleOf(state, g.user.id, venueId) !== 'owner') return send(403, { error: 'owner_only' });
          ['venues','memberships','categories','items','tables','orders','events','audit'].forEach(k => { state[k] = state[k].filter(x => x.venueId !== venueId && x.id !== venueId); });
          refreshSave();
          return send(200, { ok: true });
        }
        return send(404, { error: 'not_found' });
      }

      /* preview */
      if (rest[0] === 'preview' && method === 'GET') {
        const g = guardVenue(venueId, 'venue.view'); if (!g) return;
        return send(200, publicData(state, g.venue));
      }

      /* categories */
      if (rest[0] === 'categories') {
        if (method === 'GET') { const g = guardVenue(venueId, 'venue.view'); if (!g) return; return send(200, { categories: state.categories.filter(c => c.venueId === venueId).sort(bySort) }); }
        if (method === 'POST' && rest.length === 1) {
          const g = guardVenue(venueId, 'categories'); if (!g) return;
          const name = cleanStr(body.name, 80).trim(); if (!name) return send(422, { error: 'name_required' });
          const maxSort = Math.max(0, ...state.categories.filter(c => c.venueId === venueId).map(c => c.sort || 0));
          const c = { id: uid('c'), venueId, name, description: cleanStr(body.description, 300), cover: cleanStr(body.cover, 400000), sort: body.sort !== undefined ? +body.sort : maxSort + 1, visible: body.visible !== false };
          state.categories.push(c); refreshSave(); return send(201, { category: c });
        }
        if (rest[1] === 'reorder' && method === 'POST') {
          const g = guardVenue(venueId, 'categories'); if (!g) return;
          (body.ids || []).forEach((id, i) => { const c = state.categories.find(x => x.id === id && x.venueId === venueId); if (c) c.sort = i + 1; });
          refreshSave(); return send(200, { ok: true });
        }
        const c = state.categories.find(x => x.id === rest[1] && x.venueId === venueId);
        if (!c) return send(404, { error: 'category_not_found' });
        if (method === 'PATCH' || method === 'PUT') {
          const g = guardVenue(venueId, 'categories'); if (!g) return;
          if (body.name !== undefined) c.name = cleanStr(body.name, 80);
          if (body.description !== undefined) c.description = cleanStr(body.description, 300);
          if (body.cover !== undefined) c.cover = cleanStr(body.cover, 400000);
          if (body.visible !== undefined) c.visible = !!body.visible;
          if (body.sort !== undefined) c.sort = +body.sort;
          refreshSave(); return send(200, { category: c });
        }
        if (method === 'DELETE') {
          const g = guardVenue(venueId, 'categories'); if (!g) return;
          if (state.items.some(i => i.categoryId === c.id)) return send(409, { error: 'category_not_empty' });
          state.categories = state.categories.filter(x => x.id !== c.id);
          refreshSave(); return send(200, { ok: true });
        }
        return send(404, { error: 'not_found' });
      }

      /* items */
      if (rest[0] === 'items') {
        if (method === 'GET') {
          const g = guardVenue(venueId, 'venue.view'); if (!g) return;
          const q = String(query.get('q') || '').toLowerCase();
          let items = state.items.filter(i => i.venueId === venueId).sort(bySort);
          if (q) items = items.filter(i => (i.name + ' ' + i.description + ' ' + i.composition).toLowerCase().includes(q));
          return send(200, { items });
        }
        if (rest[1] === 'bulk' && method === 'POST') {
          const g = guardVenue(venueId, 'items'); if (!g) return;
          const ids = (body.ids || []).map(String), act = body.action;
          let n = 0;
          ids.forEach(id => { const it = state.items.find(i => i.id === id && i.venueId === venueId); if (!it) return;
            if (act === 'show') it.status = 'available'; else if (act === 'hide') it.status = 'hidden'; else if (act === 'stop') it.status = 'stop';
            else if (act === 'move' && body.categoryId && state.categories.some(c => c.id === body.categoryId && c.venueId === venueId)) it.categoryId = body.categoryId;
            n++; });
          audit(state, venueId, g.user.id, 'items_bulk', { act, n });
          refreshSave(); return send(200, { ok: true, affected: n });
        }
        if (method === 'POST' && rest.length === 1) {
          const g = guardVenue(venueId, 'items'); if (!g) return;
          const it = sanitizeItem(state, venueId, body);
          if (it.error) return send(422, { error: it.error });
          delete it.error;
          state.items.push(it); audit(state, venueId, g.user.id, 'item_create', { name: it.name }); refreshSave();
          return send(201, { item: it });
        }
        const it = state.items.find(i => i.id === rest[1] && i.venueId === venueId);
        if (!it) return send(404, { error: 'item_not_found' });
        if (rest[2] === 'duplicate' && method === 'POST') {
          const g = guardVenue(venueId, 'items'); if (!g) return;
          const cp = JSON.parse(JSON.stringify(it)); cp.id = uid('i'); cp.name = it.name + ' (копия)'; cp.status = 'hidden'; cp.sort = (it.sort || 0) + 0.5;
          state.items.push(cp); refreshSave(); return send(201, { item: cp });
        }
        if (method === 'PATCH' || method === 'PUT') {
          const g = guardVenue(venueId, 'items'); if (!g) return;
          const clean = sanitizeItem(state, venueId, { ...it, ...body }, it);
          if (clean.error) return send(422, { error: clean.error });
          Object.assign(it, clean); delete it.error;
          audit(state, venueId, g.user.id, 'item_update', { name: it.name }); refreshSave();
          return send(200, { item: it });
        }
        if (method === 'DELETE') {
          const g = guardVenue(venueId, 'items'); if (!g) return;
          state.items = state.items.filter(i => i.id !== it.id);
          audit(state, venueId, g.user.id, 'item_delete', { name: it.name }); refreshSave();
          return send(200, { ok: true });
        }
        return send(404, { error: 'not_found' });
      }

      /* image upload (data URL, magic-byte validated; production: S3 adapter) */
      if (rest[0] === 'images' && method === 'POST') {
        const g = guardVenue(venueId, 'images'); if (!g) return;
        const dataUrl = String(body.dataUrl || '');
        const m = dataUrl.match(/^data:image\/(png|jpeg|webp);base64,(.+)$/);
        if (!m) return send(422, { error: 'bad_image_type' });
        const buf = Buffer.from(m[2], 'base64');
        if (!buf.length || buf.length > 3 * 1024 * 1024) return send(422, { error: 'image_size' });
        const magicOk = (m[1] === 'png' && buf[0] === 0x89 && buf[1] === 0x50) ||
                        (m[1] === 'jpeg' && buf[0] === 0xff && buf[1] === 0xd8) ||
                        (m[1] === 'webp' && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP');
        if (!magicOk) return send(422, { error: 'image_type_mismatch' });
        return send(200, { url: dataUrl });
      }

      /* stoplist */
      if (rest[0] === 'stoplist') {
        if (method === 'GET') {
          const g = guardVenue(venueId, 'stoplist'); if (!g) return;
          const items = state.items.filter(i => i.venueId === venueId);
          return send(200, { stopped: items.filter(i => i.status === 'stop'), history: state.audit.filter(a => a.venueId === venueId && a.action.startsWith('stoplist')).slice(-30).reverse() });
        }
        if (method === 'POST') {
          const g = guardVenue(venueId, 'stoplist'); if (!g) return;
          const it = state.items.find(i => i.id === body.itemId && i.venueId === venueId);
          if (!it) return send(404, { error: 'item_not_found' });
          it.status = body.stop ? 'stop' : 'available';
          it.stopReason = body.stop ? cleanStr(body.reason, 200) : '';
          audit(state, venueId, g.user.id, body.stop ? 'stoplist_on' : 'stoplist_off', { item: it.name, reason: it.stopReason });
          refreshSave(); return send(200, { item: it });
        }
        return send(404, { error: 'not_found' });
      }

      /* tables + QR */
      if (rest[0] === 'tables') {
        const venue = state.venues.find(v => v.id === venueId); if (!venue) return send(404, { error: 'venue_not_found' });
        const plan = venuePlan(venue, state);
        if (method === 'GET' && rest.length === 1) { const g = guardVenue(venueId, 'tables'); if (!g) return; return send(200, { tables: state.tables.filter(t => t.venueId === venueId) }); }
        if (method === 'POST' && rest.length === 1) {
          const g = guardVenue(venueId, 'tables'); if (!g) return;
          const mine = state.tables.filter(t => t.venueId === venueId).length;
          if (mine >= plan.limits.tables) return send(403, { error: 'plan_tables', plan: plan.id });
          const name = cleanStr(body.name, 60).trim(); if (!name) return send(422, { error: 'name_required' });
          const t = { id: uid('t'), venueId, name, code: 'tbl' + crypto.randomBytes(3).toString('hex'), active: true, createdAt: nowISO() };
          state.tables.push(t); refreshSave(); return send(201, { table: t });
        }
        const t = state.tables.find(x => x.id === rest[1] && x.venueId === venueId);
        if (!t) return send(404, { error: 'table_not_found' });
        if (rest[2] === 'qr.svg' && method === 'GET') {
          const g = guardVenue(venueId, 'qr'); if (!g) return;
          const url = baseUrl(req) + '/m/' + venue.slug + '?table=' + encodeURIComponent(t.code);
          const svg = qrSvg(url, 5, 10);
          if (!svg) return send(500, { error: 'qr_unavailable' });
          res.writeHead(200, { 'Content-Type': 'image/svg+xml; charset=utf-8', 'Cache-Control': 'no-store' });
          return res.end(svg);
        }
        if (method === 'PATCH') {
          const g = guardVenue(venueId, 'tables'); if (!g) return;
          if (body.name !== undefined) t.name = cleanStr(body.name, 60);
          if (body.active !== undefined) t.active = !!body.active;
          if (body.rotate) t.code = 'tbl' + crypto.randomBytes(3).toString('hex');
          refreshSave(); return send(200, { table: t });
        }
        if (method === 'DELETE') {
          const g = guardVenue(venueId, 'tables'); if (!g) return;
          state.tables = state.tables.filter(x => x.id !== t.id); refreshSave(); return send(200, { ok: true });
        }
        return send(404, { error: 'not_found' });
      }
      if (rest[0] === 'qr.svg' && method === 'GET') {
        const g = guardVenue(venueId, 'qr'); if (!g) return;
        const url = baseUrl(req) + '/m/' + g.venue.slug;
        const svg = qrSvg(url, 5, 10);
        if (!svg) return send(500, { error: 'qr_unavailable' });
        res.writeHead(200, { 'Content-Type': 'image/svg+xml; charset=utf-8', 'Cache-Control': 'no-store' });
        return res.end(svg);
      }

      /* orders cabinet */
      if (rest[0] === 'orders') {
        if (method === 'GET' && rest.length === 1) {
          const g = guardVenue(venueId, 'orders.view'); if (!g) return;
          const st = query.get('status');
          let list = state.orders.filter(o => o.venueId === venueId).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
          if (st) list = list.filter(o => o.status === st);
          return send(200, { orders: list.slice(0, 200) });
        }
        const o = state.orders.find(x => x.id === rest[1] && x.venueId === venueId);
        if (!o) return send(404, { error: 'order_not_found' });
        if (method === 'GET') { const g = guardVenue(venueId, 'orders.view'); if (!g) return; return send(200, { order: o }); }
        if (rest[2] === 'status' && method === 'POST') {
          const u = needUser(); if (!u) return;
          const role = roleOf(state, u.id, venueId);
          const to = String(body.status || '');
          const allowed = ORDER_FLOW[o.status] || [];
          if (!allowed.includes(to)) return send(422, { error: 'bad_transition', from: o.status, to });
          if (role === 'kitchen') {
            if (!(o.status === 'cooking' && to === 'ready')) return send(403, { error: 'kitchen_transition' });
          } else if (!can(state, u.id, venueId, 'orders.status')) return send(403, { error: 'forbidden' });
          o.status = to;
          o.history.push({ status: to, ts: nowISO(), by: u.email, comment: cleanStr(body.comment, 200) });
          audit(state, venueId, u.id, 'order_status', { number: o.number, to });
          refreshSave(); return send(200, { order: o });
        }
        return send(404, { error: 'not_found' });
      }

      /* members */
      if (rest[0] === 'members') {
        const g0 = guardVenue(venueId, 'members.view'); if (!g0) return;
        const isOwner = roleOf(state, g0.user.id, venueId) === 'owner';
        if (method === 'GET') {
          const members = state.memberships.filter(m => m.venueId === venueId).map(m => {
            const u = m.userId ? state.users.find(x => x.id === m.userId) : null;
            return { id: m.id, email: m.email || (u && u.email), name: u ? u.name : '', role: m.role, status: m.status };
          });
          return send(200, { members });
        }
        if (!isOwner) return send(403, { error: 'owner_only' });
        const venue = g0.venue; const plan = venuePlan(venue, state);
        if (method === 'POST') {
          const email = cleanStr(body.email, 120).trim().toLowerCase(), role = String(body.role || '');
          if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return send(422, { error: 'email_invalid' });
          if (!['admin','manager','kitchen','content'].includes(role)) return send(422, { error: 'bad_role' });
          const count = state.memberships.filter(m => m.venueId === venueId).length;
          if (count >= plan.limits.staff + 1) return send(403, { error: 'plan_staff', plan: plan.id });
          const existingUser = state.users.find(u => u.email === email);
          let m = state.memberships.find(x => x.venueId === venueId && (x.email === email || x.userId === (existingUser && existingUser.id)));
          if (m) { m.role = role; m.email = email; if (existingUser) { m.userId = existingUser.id; m.status = 'active'; } }
          else { m = { id: uid('m'), userId: existingUser ? existingUser.id : null, venueId, role, status: existingUser ? 'active' : 'invited', email }; state.memberships.push(m); }
          audit(state, venueId, g0.user.id, 'member_add', { email, role });
          refreshSave(); return send(201, { member: { id: m.id, email, role, status: m.status } });
        }
        const m = state.memberships.find(x => x.id === rest[1] && x.venueId === venueId);
        if (!m) return send(404, { error: 'member_not_found' });
        if (method === 'PATCH') {
          if (m.role === 'owner') return send(403, { error: 'owner_protected' });
          if (body.role && ['admin','manager','kitchen','content'].includes(body.role)) m.role = body.role;
          refreshSave(); return send(200, { ok: true });
        }
        if (method === 'DELETE') {
          if (m.role === 'owner') return send(403, { error: 'owner_protected' });
          state.memberships = state.memberships.filter(x => x.id !== m.id);
          audit(state, venueId, g0.user.id, 'member_remove', { email: m.email });
          refreshSave(); return send(200, { ok: true });
        }
        return send(404, { error: 'not_found' });
      }

      /* analytics */
      if (rest[0] === 'analytics' && method === 'GET') {
        const g = guardVenue(venueId, 'analytics'); if (!g) return;
        const venue = g.venue; const plan = venuePlan(venue, state);
        if (!plan.limits.analytics) return send(403, { error: 'plan_analytics', plan: plan.id });
        const days = Math.min(365, Math.max(1, parseInt(query.get('days') || '30', 10) || 30));
        const since = new Date(Date.now() - days * 864e5).toISOString();
        const evs = state.events.filter(e => e.venueId === venueId && e.ts >= since);
        const ords = state.orders.filter(o => o.venueId === venueId && o.createdAt >= since);
        const views = evs.filter(e => e.type === 'menu_view');
        const sessions = new Set(views.map(e => e.sessionId || e.id)).size;
        const itemViews = evs.filter(e => e.type === 'item_view');
        const adds = evs.filter(e => e.type === 'add_to_cart');
        const revenueOrders = ords.filter(o => o.status !== 'cancelled');
        const revenue = revenueOrders.reduce((s, o) => s + o.total, 0);
        const byItem = new Map();
        ords.forEach(o => o.items.forEach(li => { const cur = byItem.get(li.itemId) || { itemId: li.itemId, name: li.name, qty: 0, revenue: 0 }; cur.qty += li.qty; cur.revenue += li.lineTotal; byItem.set(li.itemId, cur); }));
        const popular = [...byItem.values()].sort((a, b) => b.qty - a.qty).slice(0, 10);
        const byCat = new Map();
        ords.forEach(o => o.items.forEach(li => { const cat = state.categories.find(c => c.id === li.categoryId); const name = cat ? cat.name : '—'; byCat.set(name, (byCat.get(name) || 0) + li.qty); }));
        return send(200, { days, views: views.length, sessions, itemViews: itemViews.length, addToCart: adds.length,
          orders: ords.length, revenue, avgCheck: revenueOrders.length ? Math.round(revenue / revenueOrders.length) : 0,
          conversion: sessions ? +(ords.length / sessions * 100).toFixed(1) : 0,
          popular, byCategory: [...byCat.entries()].map(([name, qty]) => ({ name, qty })).sort((a, b) => b.qty - a.qty) });
      }

      /* import / export */
      if (rest[0] === 'import' && method === 'POST') {
        const g = guardVenue(venueId, 'import'); if (!g) return;
        const plan = venuePlan(g.venue, state);
        if (!plan.limits.orders && plan.id === 'start') { /* import allowed on all plans for onboarding; orders feature stays gated */ }
        const catNames = Array.from(new Set((body.categories || []).map(x => cleanStr(typeof x === 'string' ? x : x.name, 80)).filter(Boolean)));
        const createdCats = [];
        catNames.forEach((name, i) => {
          let c = state.categories.find(x => x.venueId === venueId && x.name.toLowerCase() === name.toLowerCase());
          if (!c) { const maxSort = Math.max(0, ...state.categories.filter(x => x.venueId === venueId).map(x => x.sort || 0)); c = { id: uid('c'), venueId, name, description: '', cover: '', sort: maxSort + 1 + i, visible: true }; state.categories.push(c); createdCats.push(c); }
        });
        const errors = []; let createdItems = 0;
        (body.items || []).slice(0, 1000).forEach((row, idx) => {
          const errs = [];
          const name = cleanStr(row.name, 120).trim(); if (!name) errs.push('нет названия');
          const price = Math.round((Number(row.price) || 0) * 100);
          if (!price || price <= 0) errs.push('некорректная цена');
          const cat = state.categories.find(x => x.venueId === venueId && x.name.toLowerCase() === cleanStr(row.categoryName, 80).trim().toLowerCase());
          if (!cat) errs.push('неизвестная категория');
          if (errs.length) { errors.push({ row: idx + 2, errors: errs }); return; }
          state.items.push({ id: uid('i'), venueId, categoryId: cat.id, name, description: cleanStr(row.description, 1000), composition: cleanStr(row.composition, 500),
            allergens: '', price, oldPrice: 0, weight: cleanStr(row.weight, 40), volume: '', kcal: 0, images: [], tags: [],
            status: 'available', stopReason: '', popular: false, isNew: false, sort: state.items.filter(i => i.categoryId === cat.id).length + 1, prepTime: '', schedule: null, modifierGroups: [] });
          createdItems++;
        });
        audit(state, venueId, g.user.id, 'import', { items: createdItems, errors: errors.length });
        refreshSave();
        return send(200, { createdItems, createdCategories: createdCats.length, errors });
      }
      if (rest[0] === 'export.csv' && method === 'GET') {
        const g = guardVenue(venueId, 'export'); if (!g) return;
        const esc = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
        const rows = [['category','name','price','description','composition','weight','status']];
        state.items.filter(i => i.venueId === venueId).sort(bySort).forEach(i => {
          const cat = state.categories.find(c => c.id === i.categoryId);
          rows.push([cat ? cat.name : '', i.name, (i.price / 100).toFixed(2), i.description, i.composition, i.weight, i.status]);
        });
        const csv = '﻿' + rows.map(r => r.map(esc).join(';')).join('\r\n');
        res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="menu-' + g.venue.slug + '.csv"' });
        return res.end(csv);
      }
      if (rest[0] === 'audit' && method === 'GET') {
        const g = guardVenue(venueId, 'audit'); if (!g) return;
        return send(200, { audit: state.audit.filter(a => a.venueId === venueId).slice(-100).reverse() });
      }
      return send(404, { error: 'not_found' });
    }

    return send(404, { error: 'not_found' });
  } catch (e) {
    console.error(e);
    return send(500, { error: 'server_error' });
  }
}

function orderView(o) { return { id: o.id, number: o.number, status: o.status, mode: o.mode, tableName: o.tableName, total: o.total, items: o.items, createdAt: o.createdAt }; }
function userView(u) { return { id: u.id, email: u.email, name: u.name, plan: u.plan || 'start' }; }
function myVenues(state, userId) {
  return state.memberships.filter(m => m.userId === userId && m.status === 'active').map(m => {
    const v = state.venues.find(x => x.id === m.venueId); if (!v) return null;
    const plan = venuePlan(v, state);
    return { id: v.id, slug: v.slug, name: v.name, type: v.type, published: v.published, isDemo: !!v.isDemo, role: m.role, plan: plan.id, orderMode: v.orderMode,
      counts: { items: state.items.filter(i => i.venueId === v.id).length, categories: state.categories.filter(c => c.venueId === v.id).length,
                ordersNew: state.orders.filter(o => o.venueId === v.id && o.status === 'new').length, stopped: state.items.filter(i => i.venueId === v.id && i.status === 'stop').length } };
  }).filter(Boolean);
}
function cabinetVenue(state, v, userId) {
  const plan = venuePlan(v, state);
  return { ...v, plan: plan.id, myRole: roleOf(state, userId, v.id),
    counts: { items: state.items.filter(i => i.venueId === v.id).length, categories: state.categories.filter(c => c.venueId === v.id).length, tables: state.tables.filter(t => t.venueId === v.id).length, ordersNew: state.orders.filter(o => o.venueId === v.id && o.status === 'new').length } };
}
function sanitizeItem(state, venueId, body, existing) {
  const name = cleanStr(body.name, 120).trim();
  if (!name) return { error: 'name_required' };
  const cat = state.categories.find(c => c.id === body.categoryId && c.venueId === venueId);
  if (!cat) return { error: 'category_required' };
  const price = toCents(body.price);
  const images = Array.isArray(body.images) ? body.images.map(x => cleanStr(x, 400000)).filter(Boolean).slice(0, 8) : (existing ? existing.images : []);
  let modifierGroups = Array.isArray(body.modifierGroups) ? body.modifierGroups.slice(0, 10) : (existing ? existing.modifierGroups : []);
  modifierGroups = modifierGroups.map(g => ({
    id: String(g.id || uid('g')), title: cleanStr(g.title, 80) || 'Группа модификаторов',
    type: g.type === 'single' ? 'single' : 'multi', required: !!g.required,
    min: Math.max(0, Math.floor(Number(g.min) || 0)), max: Math.max(1, Math.floor(Number(g.max) || 99)),
    options: (Array.isArray(g.options) ? g.options : []).slice(0, 30).map(o => ({ id: String(o.id || uid('o')), name: cleanStr(o.name, 80), priceDelta: Math.round(Number(o.priceDelta) || 0), available: o.available !== false })).filter(o => o.name),
  })).filter(g => g.options.length);
  return {
    id: existing ? existing.id : uid('i'), venueId, categoryId: cat.id, name,
    description: cleanStr(body.description, 2000), composition: cleanStr(body.composition, 1000), allergens: cleanStr(body.allergens, 300),
    price, oldPrice: toCents(body.oldPrice), weight: cleanStr(body.weight, 40), volume: cleanStr(body.volume, 40), kcal: Math.max(0, Math.floor(Number(body.kcal) || 0)),
    images, tags: Array.isArray(body.tags) ? body.tags.map(t => cleanStr(t, 30)).filter(Boolean).slice(0, 12) : [],
    status: ['available','stop','hidden'].includes(body.status) ? body.status : 'available',
    stopReason: cleanStr(body.stopReason, 200), popular: !!body.popular, isNew: !!body.isNew,
    sort: Number.isFinite(+body.sort) ? +body.sort : (state.items.filter(i => i.categoryId === cat.id).length + 1),
    prepTime: cleanStr(body.prepTime, 40),
    schedule: (body.schedule && (body.schedule.from || body.schedule.to || (body.schedule.days || []).length))
      ? { days: Array.isArray(body.schedule.days) ? body.schedule.days.map(Number).filter(d => d >= 0 && d <= 6) : [], from: cleanStr(body.schedule.from, 5), to: cleanStr(body.schedule.to, 5) } : null,
    modifierGroups,
  };
}

module.exports = { handle, qrSvg, qrModules, PLANS, PRESETS };
