/* MENUVERSE client core: api, dom helpers, modal, toast, analytics */
'use strict';
const $ = (s, r) => (r || document).querySelector(s);
const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ERR_RU = {
  auth_required: 'Войдите в аккаунт', bad_credentials: 'Неверный email или пароль', email_taken: 'Такой email уже зарегистрирован',
  email_invalid: 'Некорректный email', password_short: 'Пароль должен быть не короче 6 символов', rate_limited: 'Слишком много попыток. Подождите немного',
  forbidden: 'Нет доступа', owner_only: 'Только владелец заведения', owner_protected: 'Владельца изменить нельзя',
  plan_venues: 'Достигнут лимит заведений на вашем тарифе', plan_orders: 'Заказы доступны на тарифе PRO', plan_tables: 'Достигнут лимит столов',
  plan_staff: 'Достигнут лимит сотрудников', plan_analytics: 'Аналитика доступна на тарифе BUSINESS и выше',
  orders_disabled: 'Заказы в этом заведении не принимаются', item_unavailable: 'Позиция временно недоступна',
  table_invalid: 'Код стола недействителен. Покажем меню без стола', closed: 'Заведение сейчас закрыто',
  min_order: 'Сумма заказа меньше минимальной', name_required: 'Укажите название', phone_invalid: 'Укажите корректный телефон',
  category_required: 'Выберите категорию', category_not_empty: 'Сначала переместите блюда из категории', bad_transition: 'Нельзя перейти в этот статус',
  modifiers: 'Проверьте модификаторы блюда', not_published: 'Меню пока не опубликовано', venue_not_found: 'Заведение не найдено',
  item_not_found: 'Блюдо не найдено', csrf: 'Сессия устарела, обновите страницу',
};
function errText(e) {
  if (!e) return 'Что-то пошло не так';
  if (e.data && e.data.error && ERR_RU[e.data.error]) {
    let t = ERR_RU[e.data.error];
    if (e.data.error === 'min_order') t += ': минимум ' + fmtMoney(null, e.data.minOrderCents || 0);
    if (e.data.error === 'plan_venues' || e.data.error === 'plan_staff' || e.data.error === 'plan_tables') t += '. Сменить можно в разделе «Тариф» (демо).';
    return t;
  }
  return e.message || 'Ошибка сети';
}
const API = {
  async req(method, path, body) {
    const r = await fetch(path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(method !== 'GET' ? { 'x-mv-app': '1' } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      credentials: 'same-origin',
    });
    let d = null; try { d = await r.json(); } catch (e) { /* svg/text endpoints handled separately */ }
    if (!r.ok) { const err = new Error('HTTP ' + r.status); err.code = r.status; err.data = d; throw err; }
    return d;
  },
  get: p => API.req('GET', p),
  post: (p, b) => API.req('POST', p, b),
  patch: (p, b) => API.req('PATCH', p, b),
  put: (p, b) => API.req('PUT', p, b),
  del: p => API.req('DELETE', p),
};
function fmtMoney(venue, cents) {
  const sym = (venue && venue.currencySymbol) || '₽';
  const v = (Number(cents) || 0) / 100;
  return v.toLocaleString('ru-RU', { minimumFractionDigits: Number.isInteger(v) ? 0 : 2, maximumFractionDigits: 2 }) + ' ' + sym;
}
function fmtTime(ts) { try { return new Date(ts).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }); } catch (e) { return ''; } }
function fmtDate(ts) { try { return new Date(ts).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' }); } catch (e) { return ''; } }
function toast(msg, type) {
  const box = $('#toasts'); if (!box) return;
  const t = document.createElement('div'); t.className = 'toast' + (type === 'err' ? ' err' : '');
  t.textContent = msg; box.appendChild(t);
  setTimeout(() => { t.style.opacity = '0'; t.style.transition = 'opacity .3s'; setTimeout(() => t.remove(), 320); }, 3400);
}
function navigate(path) {
  if (location.pathname + location.search === path) { route(); return; }
  history.pushState({}, '', path);
  route();
}
function sessionId() {
  let s = sessionStorage.getItem('mv_sid');
  if (!s) { s = 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); sessionStorage.setItem('mv_sid', s); }
  return s;
}
function trackEvent(venueId, type, itemId) {
  try {
    fetch('/api/events', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', keepalive: true,
      body: JSON.stringify({ venueId, type, itemId: itemId || null, sessionId: sessionId() }) }).catch(() => {});
  } catch (e) { /* analytics must never break UX */ }
}
function reducedMotion() { return matchMedia('(prefers-reduced-motion: reduce)').matches; }

/* generic modal (cabinet editors / confirms) */
function openModal(opts) {
  const bg = document.createElement('div'); bg.className = 'overlay';
  bg.innerHTML = '<div class="sheet' + (opts.wide ? ' wide' : '') + '" role="dialog" aria-modal="true" aria-label="' + esc(opts.title || '') + '">' +
    (opts.title ? '<h3>' + esc(opts.title) + '</h3>' : '') + '<div class="sheet-body"></div></div>';
  const bodyEl = $('.sheet-body', bg);
  bodyEl.innerHTML = opts.html || '';
  document.body.appendChild(bg);
  requestAnimationFrame(() => requestAnimationFrame(() => bg.classList.add('in')));
  let closed = false;
  function close() {
    if (closed) return; closed = true;
    bg.classList.remove('in');
    setTimeout(() => { bg.remove(); if (opts.onClose) opts.onClose(); }, reducedMotion() ? 10 : 240);
  }
  bg.addEventListener('mousedown', e => { if (e.target === bg) close(); });
  const key = e => { if (e.key === 'Escape') { document.removeEventListener('keydown', key, true); close(); } };
  document.addEventListener('keydown', key, true);
  if (opts.onMount) opts.onMount(bodyEl, close);
  const first = $('input,select,textarea,button', bodyEl); if (first) setTimeout(() => first.focus({ preventScroll: true }), 60);
  return { close, bodyEl };
}
function confirmBox(title, text, okLabel) {
  return new Promise(resolve => {
    const m = openModal({ title, html: '<p class="muted" style="line-height:1.55">' + esc(text) + '</p>' +
      '<div style="display:flex;gap:10px;justify-content:flex-end;margin-top:18px"><button class="btn ghost" id="cfNo">Отмена</button><button class="btn danger" id="cfYes">' + esc(okLabel || 'Подтвердить') + '</button></div>' });
    $('#cfNo', m.bodyEl).onclick = () => { m.close(); resolve(false); };
    $('#cfYes', m.bodyEl).onclick = () => { m.close(); resolve(true); };
    m.bodyEl.closest('.sheet').addEventListener('click', () => {}, { once: true });
  });
}
function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const rd = new FileReader();
    rd.onload = () => resolve(String(rd.result));
    rd.onerror = reject;
    rd.readAsDataURL(file);
  });
}
/* upload with server-side validation; returns stored dataUrl */
async function uploadImage(venueId, file) {
  const dataUrl = await fileToDataUrl(file);
  const r = await API.post('/api/venues/' + venueId + '/images', { dataUrl });
  return r.url;
}
