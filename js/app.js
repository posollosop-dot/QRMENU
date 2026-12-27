/* QR Menu — guest menu app: data-driven render, dish sheet with modifiers, cart, checkout */
'use strict';
const $ = (s, r) => (r || document).querySelector(s);
const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
const fmt = n => n.toLocaleString('ru-RU') + ' ₽';
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const CART_KEY = 'qrmenu_cart_v1';
const ORD_KEY = 'qrmenu_orders_v1';

const state = { q: '', cart: [], sheetOpen: false, opening: false };

/* ---------- data helpers ---------- */
const itemById = id => MENU_DATA.items.find(i => i.id === id);
const catById = id => MENU_DATA.categories.find(c => c.id === id);
const hasMods = it => !!(it.modifiers && it.modifiers.length);
function optOf(item, gid, oid) {
  const g = (item.modifiers || []).find(x => x.id === gid);
  return g ? g.options.find(o => o.id === oid) : null;
}
function unitPrice(item, sel) {
  let p = item.price;
  Object.keys(sel || {}).forEach(gid => (sel[gid] || []).forEach(oid => { const o = optOf(item, gid, oid); if (o) p += o.price; }));
  return p;
}
function lineKey(itemId, sel) {
  const parts = Object.keys(sel || {}).filter(g => sel[g] && sel[g].length).sort().map(g => g + ':' + [...sel[g]].sort().join(','));
  return itemId + '|' + parts.join(';');
}
function modsSummary(item, sel) {
  const out = [];
  Object.keys(sel || {}).forEach(gid => {
    const names = (sel[gid] || []).map(oid => { const o = optOf(item, gid, oid); return o ? o.name : ''; }).filter(Boolean);
    if (names.length) {
      const g = item.modifiers.find(x => x.id === gid);
      out.push((g ? g.title + ': ' : '') + names.join(', '));
    }
  });
  return out;
}

/* ---------- cart store (persisted) ---------- */
function saveCart() { try { localStorage.setItem(CART_KEY, JSON.stringify(state.cart)); } catch (e) {} }
function loadCart() {
  try {
    const raw = JSON.parse(localStorage.getItem(CART_KEY) || '[]');
    if (Array.isArray(raw)) state.cart = raw.filter(l => itemById(l.itemId) && l.qty > 0).map(l => ({ key: lineKey(l.itemId, l.sel || {}), itemId: l.itemId, sel: l.sel || {}, qty: Math.max(1, l.qty | 0) }));
  } catch (e) { state.cart = []; }
}
function addToCart(itemId, sel, qty) {
  const key = lineKey(itemId, sel);
  const line = state.cart.find(l => l.key === key);
  if (line) line.qty += qty;
  else state.cart.push({ key, itemId, sel: JSON.parse(JSON.stringify(sel || {})), qty });
  saveCart(); syncCartUI(itemId);
}
function setLineQty(key, qty) {
  const ix = state.cart.findIndex(l => l.key === key);
  if (ix < 0) return;
  if (qty <= 0) state.cart.splice(ix, 1); else state.cart[ix].qty = qty;
  saveCart(); syncCartUI(state.cart[ix] ? state.cart[ix].itemId : null);
}
function cartCount() { return state.cart.reduce((s, l) => s + l.qty, 0); }
function cartTotal() { return state.cart.reduce((s, l) => s + unitPrice(itemById(l.itemId), l.sel) * l.qty, 0); }
function plainLineQty(itemId) {
  const l = state.cart.find(x => x.itemId === itemId && Object.keys(x.sel).every(g => !x.sel[g].length));
  return l ? l.qty : 0;
}

/* ---------- toast ---------- */
let toastTimer = null;
function toast(text) {
  const t = $('#toast'); t.textContent = text; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 1800);
}

/* ---------- render: hero ---------- */
function renderHero() {
  const v = MENU_DATA.venue;
  $('#hero').innerHTML =
    '<div class="hero-cover"><img src="' + v.cover + '" alt="" fetchpriority="high"></div>' +
    '<div class="wrap hero-body"><div class="hero-row">' +
    '<div class="logo" aria-hidden="true">' + v.name.trim()[0] + '</div>' +
    '<div><h1>' + v.name + '</h1><p class="tagline">' + v.tagline + '</p></div></div>' +
    '<div class="hero-meta">' +
    '<span class="meta-chip"><span class="dot"></span>' + v.statusText + ' · ' + v.hoursText + '</span>' +
    '<span class="meta-chip dim">' + v.address + '</span>' +
    '</div></div>';
}

/* ---------- render: cards ---------- */
function badges(it) {
  let s = '';
  if (it.hit) s += '<span class="badge hit">Хит</span>';
  else if (it.isNew) s += '<span class="badge new">Новинка</span>';
  return s;
}
function footActions(it) {
  if (!hasMods(it)) {
    const q = plainLineQty(it.id);
    if (q > 0) return '<span class="stepper"><button type="button" data-act="dec" data-id="' + it.id + '" aria-label="Уменьшить">−</button><span class="qv">' + q + '</span><button type="button" data-act="inc" data-id="' + it.id + '" aria-label="Увеличить">+</button></span>';
  }
  return '<button type="button" class="add-btn" data-act="add" data-id="' + it.id + '" aria-label="Добавить ' + it.name + '"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg></button>';
}
function cardHTML(it, idx) {
  const meta = [it.weight, it.kcal ? it.kcal + ' ккал' : ''].filter(Boolean).join(' · ');
  return '<article class="card rv" data-open="' + it.id + '" tabindex="0" role="button" aria-label="' + it.name + '" style="transition-delay:' + ((idx || 0) % 6) * 45 + 'ms">' +
    '<div class="ph" data-initial="' + it.name.trim()[0] + '">' + badges(it) + '<img src="' + it.image + '" alt="' + it.name + '" loading="lazy" decoding="async"></div>' +
    '<div class="bd"><h3>' + it.name + '</h3><p class="desc">' + it.description + '</p>' +
    (meta ? '<div class="meta">' + meta + '</div>' : '') +
    '<div class="foot"><span class="price">' + fmt(it.price) + (it.oldPrice ? '<span class="old">' + fmt(it.oldPrice) + '</span>' : '') + '</span><span class="foot-actions" data-foot="' + it.id + '">' + footActions(it) + '</span></div>' +
    '</div></article>';
}
function syncFoot(itemId) {
  if (!itemId) return;
  const it = itemById(itemId); if (!it) return;
  $$('[data-foot="' + itemId + '"]').forEach(el => { el.innerHTML = footActions(it); });
}
function syncCartUI(changedItemId) {
  const bar = $('#cartbar');
  const count = cartCount();
  if (count > 0) {
    bar.classList.add('show');
    $('#cartCount').textContent = count;
    $('#cartTotal').textContent = fmt(cartTotal());
    if (!reducedMotion) { bar.classList.remove('bump'); void bar.offsetWidth; bar.classList.add('bump'); }
  } else bar.classList.remove('show');
  if (changedItemId) syncFoot(changedItemId);
  $$('[data-foot]').forEach(el => { const it = itemById(el.dataset.foot); if (it) el.innerHTML = footActions(it); });
}

/* ---------- render: menu sections ---------- */
let revealIO = null, spyIO = null;
function observeReveals() {
  if (revealIO) revealIO.disconnect();
  revealIO = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); revealIO.unobserve(e.target); } }), { rootMargin: '60px 0px' });
  $$('.rv:not(.in)').forEach(el => revealIO.observe(el));
}
function observeSpy() {
  if (spyIO) spyIO.disconnect();
  spyIO = new IntersectionObserver(es => {
    es.forEach(e => {
      if (e.isIntersecting) setActiveChip(e.target.dataset.cat || '');
    });
  }, { rootMargin: '-38% 0px -55% 0px' });
  $$('.sec[data-cat]').forEach(el => spyIO.observe(el));
}
function setActiveChip(id) {
  $$('.chip').forEach(c => c.classList.toggle('on', c.dataset.cat === id));
  const on = $('.chip.on');
  if (on) on.scrollIntoView({ block: 'nearest', inline: 'center', behavior: reducedMotion ? 'auto' : 'smooth' });
}
function renderChips() {
  const chips = [{ id: 'popular', name: 'Популярное' }].concat(MENU_DATA.categories);
  $('#chips').innerHTML = chips.map((c, i) => '<button type="button" class="chip' + (i === 0 ? ' on' : '') + '" data-cat="' + c.id + '">' + c.name + '</button>').join('');
}
function filteredItems() {
  const q = state.q.trim().toLowerCase();
  if (!q) return null;
  return MENU_DATA.items.filter(it => (it.name + ' ' + it.description + ' ' + (it.composition || '')).toLowerCase().includes(q));
}
function renderMenu() {
  const root = $('#menuRoot');
  const found = filteredItems();
  if (found) {
    root.innerHTML = '<section class="sec"><div class="sec-head"><h2>Результаты</h2><span class="count">' + found.length + '</span></div>' +
      (found.length ? '<div class="grid">' + found.map(cardHTML).join('') + '</div>'
        : '<div class="empty"><h3>Ничего не нашлось</h3><p>Попробуйте другой запрос.</p><br><button class="chip" id="resetSearch" type="button">Сбросить поиск</button></div>') + '</section>';
    const rs = $('#resetSearch'); if (rs) rs.onclick = () => { state.q = ''; $('#searchInput').value = ''; renderMenu(); };
    observeReveals();
    return;
  }
  const popular = MENU_DATA.items.filter(i => i.popular);
  let html = '';
  if (popular.length) {
    html += '<section class="sec" data-cat="popular" id="sec-popular"><div class="sec-head"><h2>Популярное</h2></div><div class="pop-row">' +
      popular.map((it, i) => cardHTML(it, i).replace('class="card rv"', 'class="card pop-card rv"')).join('') + '</div></section>';
  }
  MENU_DATA.categories.forEach(cat => {
    const items = MENU_DATA.items.filter(i => i.categoryId === cat.id);
    if (!items.length) return;
    html += '<section class="sec" data-cat="' + cat.id + '" id="sec-' + cat.id + '"><div class="sec-head"><h2>' + cat.name + '</h2><span class="count">' + items.length + ' поз.</span></div>' +
      '<div class="grid">' + items.map(cardHTML).join('') + '</div></section>';
  });
  root.innerHTML = html;
  observeReveals(); observeSpy();
}
function renderSkeletons() {
  let sk = '';
  for (let i = 0; i < 6; i++) sk += '<div class="sk"><div class="ph shimmer"></div><div class="ln" style="width:65%"></div><div class="ln short"></div></div>';
  $('#menuRoot').innerHTML = '<section class="sec"><div class="grid">' + sk + '</div></section>';
}
function renderError() {
  $('#menuRoot').innerHTML = '<div class="empty"><h3>Не удалось загрузить меню</h3><p>Проверьте соединение и попробуйте ещё раз.</p><br><button class="chip" id="retryLoad" type="button">Повторить</button></div>';
  const b = $('#retryLoad'); if (b) b.onclick = () => boot();
}
function loadData() {
  return new Promise((resolve, reject) => {
    setTimeout(() => {
      if (window.MENU_DATA && MENU_DATA.items && MENU_DATA.categories) resolve(MENU_DATA);
      else reject(new Error('no data'));
    }, 420);
  });
}

/* ---------- sheet (modal) infrastructure ---------- */
const overlay = () => $('#overlay');
const sheetEl = () => $('#sheet');
function showSheet(html) {
  sheetEl().innerHTML = html;
  sheetEl().scrollTop = 0;
  overlay().classList.add('open');
  document.body.style.overflow = 'hidden';
  const x = $('.x-btn', sheetEl()); if (x) x.focus({ preventScroll: true });
}
function hideSheet() {
  overlay().classList.remove('open');
  document.body.style.overflow = '';
  state.sheetOpen = false;
}
function openSheet(html) {
  state.sheetOpen = true;
  showSheet(html);
  try { history.pushState({ qrmenuSheet: true }, ''); } catch (e) {}
}
function closeSheet() {
  if (!state.sheetOpen) return;
  state.sheetOpen = false;
  hideSheet();
  try { history.back(); } catch (e) {}
}
window.addEventListener('popstate', () => { if (state.sheetOpen) hideSheet(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && state.sheetOpen) closeSheet(); });
function closeBtnHTML() { return '<button type="button" class="x-btn" data-act="close" aria-label="Закрыть">✕</button>'; }

/* ---------- dish sheet ---------- */
let dishSel = null, dishItem = null, dishQty = 1;
function defaultSelection(item) {
  const sel = {};
  (item.modifiers || []).forEach(g => { sel[g.id] = g.type === 'single' && g.options.length ? [g.options[0].id] : []; });
  return sel;
}
function openDish(itemId) {
  const item = itemById(itemId); if (!item) return;
  dishItem = item; dishQty = 1; dishSel = defaultSelection(item);
  const meta = [item.weight, item.kcal ? item.kcal + ' ккал' : ''].filter(Boolean);
  const groupsHTML = (item.modifiers || []).map(g => {
    const sel = dishSel[g.id] || [];
    return '<div class="mod-group" data-group="' + g.id + '"><div class="mod-head"><h4>' + g.title + '</h4>' +
      (g.required ? '<span class="req">*</span>' : '') + (g.hint ? '<span class="hint">' + g.hint + '</span>' : '') + '</div>' +
      g.options.map(o => {
        const on = sel.includes(o.id);
        return '<button type="button" class="opt' + (on ? ' sel' : '') + '" data-opt="' + g.id + ':' + o.id + '" aria-pressed="' + on + '">' +
          '<span class="radio">' + (on ? '✓' : '') + '</span><span class="oname">' + o.name + '</span>' +
          '<span class="odelta">' + (o.price > 0 ? '+' + fmt(o.price) : '') + '</span></button>';
      }).join('') + '</div>';
  }).join('');
  const html = closeBtnHTML() +
    '<div class="sheet-inner"><div class="split">' +
    '<div class="ph" data-initial="' + item.name.trim()[0] + '">' + badges(item) + '<img src="' + item.image + '" alt="' + item.name + '"></div>' +
    '<div class="content"><h2>' + item.name + '</h2>' +
    '<div class="price-line">' + fmt(item.price) + (item.oldPrice ? '<span class="old">' + fmt(item.oldPrice) + '</span>' : '') + '</div>' +
    '<p class="full-desc">' + item.description + '</p>' +
    (meta.length ? '<div class="fact-row">' + meta.map(m => '<span class="fact"><b>' + m + '</b></span>').join('') + '</div>' : '') +
    (item.composition ? '<div class="comp"><h4>Состав</h4><p>' + item.composition + '</p></div>' : '') +
    (item.allergens ? '<div class="comp"><h4>Аллергены</h4><p class="allerg">' + item.allergens + '</p></div>' : '') +
    groupsHTML +
    '</div></div>' +
    '<div class="sheet-foot"><span class="qty"><button type="button" data-act="ddec" aria-label="Уменьшить количество">−</button><span class="qv" id="dishQty">' + dishQty + '</span><button type="button" data-act="dinc" aria-label="Увеличить количество">+</button></span>' +
    '<button type="button" class="cta" id="dishAdd"></button></div></div>';
  openSheet(html);
  refreshDishFooter();
}
function refreshDishFooter() {
  if (!dishItem) return;
  const unit = unitPrice(dishItem, dishSel);
  const btn = $('#dishAdd'); if (btn) btn.textContent = 'В корзину · ' + fmt(unit * dishQty);
  const qv = $('#dishQty'); if (qv) qv.textContent = dishQty;
}
function toggleOption(gid, oid) {
  const g = dishItem.modifiers.find(x => x.id === gid); if (!g) return;
  let sel = dishSel[gid] || [];
  if (g.type === 'single') sel = [oid];
  else if (sel.includes(oid)) sel = sel.filter(x => x !== oid);
  else {
    if (g.max && sel.length >= g.max) { toast('Можно выбрать не больше ' + g.max); return; }
    sel = sel.concat([oid]);
  }
  dishSel[gid] = sel;
  $$( '[data-group="' + gid + '"] .opt').forEach(b => {
    const on = sel.includes(b.dataset.opt.split(':')[1]);
    b.classList.toggle('sel', on); b.setAttribute('aria-pressed', on);
    $('.radio', b).textContent = on ? '✓' : '';
  });
  refreshDishFooter();
}
function validateDish() {
  let bad = null;
  (dishItem.modifiers || []).forEach(g => {
    const sel = dishSel[g.id] || [];
    const min = g.required ? Math.max(1, g.min || 0) : (g.min || 0);
    if (sel.length < min) bad = g;
  });
  $$('.mod-group').forEach(el => el.classList.toggle('err', !!bad && el.dataset.group === bad.id));
  if (bad) { toast('Выберите: ' + bad.title.toLowerCase()); const el = $('[data-group="' + bad.id + '"]'); if (el) el.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'center' }); }
  return !bad;
}

/* ---------- cart sheet & checkout ---------- */
function openCart(push) {
  if (!state.cart.length) return;
  const lines = state.cart.map(l => {
    const it = itemById(l.itemId); const mods = modsSummary(it, l.sel);
    return '<div class="cart-line"><img src="' + it.image + '" alt="" loading="lazy">' +
      '<div class="grow"><div class="nm">' + it.name + '</div>' +
      (mods.length ? '<div class="mods">' + mods.join('<br>') + '</div>' : '') +
      '<div class="mods">' + fmt(unitPrice(it, l.sel)) + ' × ' + l.qty + '</div></div>' +
      '<span class="qty"><button type="button" data-cartact="dec" data-key="' + l.key + '" aria-label="Уменьшить">−</button><span class="qv">' + l.qty + '</span><button type="button" data-cartact="inc" data-key="' + l.key + '" aria-label="Увеличить">+</button></span>' +
      '<span class="lt">' + fmt(unitPrice(it, l.sel) * l.qty) + '</span></div>';
  }).join('');
  const html = closeBtnHTML() + '<div class="sheet-inner"><div class="content"><h2>Корзина</h2>' + lines +
    '<div class="total-row"><span>Итого</span><b>' + fmt(cartTotal()) + '</b></div></div>' +
    '<div class="sheet-foot"><button type="button" class="cta" data-act="toCheckout">Оформить заказ · ' + fmt(cartTotal()) + '</button></div></div>';
  if (push === false) showSheet(html); else openSheet(html);
}
function openCheckout() {
  const html = closeBtnHTML() + '<div class="sheet-inner"><form id="checkoutForm" novalidate><div class="content">' +
    '<h2>Оформление заказа</h2>' +
    '<div class="field"><label for="coName">Ваше имя</label><input id="coName" autocomplete="name" placeholder="Как к вам обращаться"></div>' +
    '<div class="field"><label for="coPhone">Телефон</label><input id="coPhone" autocomplete="tel" inputmode="tel" placeholder="+7 ___ ___-__-__"></div>' +
    '<div class="field"><label for="coComment">Комментарий</label><textarea id="coComment" placeholder="Пожелания, аллергены, номер стола…"></textarea></div>' +
    '<p class="err-text" id="coErr" hidden></p>' +
    '<div class="total-row"><span>Итого</span><b>' + fmt(cartTotal()) + '</b></div></div>' +
    '<div class="sheet-foot"><button type="button" class="chip" data-act="backToCart">← Корзина</button>' +
    '<button type="submit" class="cta">Отправить заказ · ' + fmt(cartTotal()) + '</button></div></form></div>';
  showSheet(html);
  const nameEl = $('#coName'); if (nameEl) nameEl.focus({ preventScroll: true });
  const form = $('#checkoutForm');
  form.addEventListener('submit', e => {
    e.preventDefault();
    const name = $('#coName').value.trim();
    const phone = $('#coPhone').value.trim();
    const err = $('#coErr');
    const fail = msg => { err.textContent = msg; err.hidden = false; };
    if (name.length < 2) return fail('Укажите имя для заказа');
    if (phone.replace(/\D/g, '').length < 10) return fail('Проверьте номер телефона');
    err.hidden = true;
    submitOrder(name, phone, $('#coComment').value.trim());
  });
}
function submitOrder(name, phone, comment) {
  let n = 1; try { n = (parseInt(localStorage.getItem(ORD_KEY) || '0', 10) || 0) + 1; localStorage.setItem(ORD_KEY, String(n)); } catch (e) {}
  const number = String(n).padStart(3, '0');
  const total = cartTotal();
  state.cart = []; saveCart(); syncCartUI(null);
  const html = closeBtnHTML() + '<div class="sheet-inner"><div class="success">' +
    '<div class="ok">✓</div><h3>Заказ №' + number + ' принят</h3>' +
    '<p>Спасибо, ' + name + '! Мы уже готовим ваш заказ на ' + fmt(total) + '. Номер заказа понадобится, когда позовут получать.</p></div>' +
    '<div class="sheet-foot"><button type="button" class="cta" data-act="close">Вернуться к меню</button></div></div>';
  showSheet(html);
}

/* ---------- events ---------- */
function bindEvents() {
  // image fallback (capture phase, before broken icon shows)
  document.addEventListener('error', e => {
    const t = e.target;
    if (t && t.tagName === 'IMG') { const p = t.parentElement; t.remove(); if (p) p.classList.add('img-broken'); }
  }, true);

  // cards & buttons (delegation)
  document.addEventListener('click', e => {
    const actBtn = e.target.closest('[data-act]');
    if (actBtn) {
      const act = actBtn.dataset.act, id = actBtn.dataset.id;
      if (act === 'add') { e.stopPropagation(); const it = itemById(id); if (hasMods(it)) openDish(id); else { addToCart(id, {}, 1); toast(it.name + ' — в корзине'); } return; }
      if (act === 'inc') { e.stopPropagation(); const l = state.cart.find(x => x.itemId === id && !Object.keys(x.sel).some(g => x.sel[g].length)); if (l) setLineQty(l.key, l.qty + 1); else addToCart(id, {}, 1); return; }
      if (act === 'dec') { e.stopPropagation(); const l = state.cart.find(x => x.itemId === id && !Object.keys(x.sel).some(g => x.sel[g].length)); if (l) setLineQty(l.key, l.qty - 1); return; }
      if (act === 'close') { closeSheet(); return; }
      if (act === 'dinc') { dishQty = Math.min(99, dishQty + 1); refreshDishFooter(); return; }
      if (act === 'ddec') { dishQty = Math.max(1, dishQty - 1); refreshDishFooter(); return; }
      if (act === 'toCheckout') { openCheckout(); return; }
      if (act === 'backToCart') { openCart(false); return; }
    }
    const optBtn = e.target.closest('[data-opt]');
    if (optBtn && dishItem) { const [gid, oid] = optBtn.dataset.opt.split(':'); toggleOption(gid, oid); return; }
    const cartBtn = e.target.closest('[data-cartact]');
    if (cartBtn) {
      const l = state.cart.find(x => x.key === cartBtn.dataset.key);
      if (l) { setLineQty(l.key, l.qty + (cartBtn.dataset.cartact === 'inc' ? 1 : -1)); if (state.cart.length) openCartRefresh(); else closeSheet(); }
      return;
    }
    if (actBtn && actBtn.id === 'dishAdd') return;
    const card = e.target.closest('[data-open]');
    if (card && !e.target.closest('button') && !e.target.closest('input')) openDish(card.dataset.open);
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ' ') {
      const card = e.target.closest && e.target.closest('[data-open]');
      if (card && (e.target === card)) { e.preventDefault(); openDish(card.dataset.open); }
    }
  });
  // dish add button (inside sheet, delegation by id after render)
  document.addEventListener('click', e => {
    if (e.target.id === 'dishAdd' && dishItem) {
      if (!validateDish()) return;
      addToCart(dishItem.id, dishSel, dishQty);
      toast(dishItem.name + ' — в корзине');
      closeSheet();
    }
  });
  overlay().addEventListener('click', e => { if (e.target.classList.contains('bg')) closeSheet(); });

  // chips
  $('#chips').addEventListener('click', e => {
    const chip = e.target.closest('[data-cat]'); if (!chip) return;
    if (state.q) { state.q = ''; $('#searchInput').value = ''; renderMenu(); }
    setActiveChip(chip.dataset.cat);
    const sec = document.getElementById('sec-' + chip.dataset.cat);
    if (sec) sec.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' });
  });

  // search
  let sTimer = null;
  $('#searchInput').addEventListener('input', e => {
    clearTimeout(sTimer);
    sTimer = setTimeout(() => { state.q = e.target.value; renderMenu(); }, 140);
  });

  $('#cartbar').addEventListener('click', openCart);
}
function openCartRefresh() {
  // re-render cart sheet content without pushing a new history state
  openCart(false);
}

/* ---------- boot ---------- */
function boot() {
  renderSkeletons();
  loadData().then(() => {
    renderHero();
    renderChips();
    renderMenu();
    syncCartUI(null);
  }).catch(renderError);
}
loadCart();
bindEvents();
boot();
