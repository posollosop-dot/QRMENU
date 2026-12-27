/* MENUVERSE cabinet: venue workspace (overview, menu editor, orders, stoplist, tables/QR, design, staff, analytics, import, settings, billing) + kitchen screen */
'use strict';
const PRESETS_C = {
  bold:      { name: 'Bold Dark', desc: 'Бургерная: тёмная, контрастная, сочная', bg: '#14100c', surface: '#211a13', accent: '#ffb03a', accent2: '#ff5a3c', text: '#f7efe2', muted: '#b8a88f', font: 'sans', cardStyle: 'grid' },
  editorial: { name: 'Editorial Light', desc: 'Кофейня: светлая редакционная подача', bg: '#f7f2ea', surface: '#fffaf0', accent: '#8a5a33', accent2: '#5c7a52', text: '#2b2118', muted: '#7a6a58', font: 'serif', cardStyle: 'large' },
  fresh:     { name: 'Fresh', desc: 'Светлая и лёгкая: салаты, боулы, полезная еда', bg: '#f2f7f0', surface: '#ffffff', accent: '#2e7d4f', accent2: '#e8a13a', text: '#1d2b21', muted: '#63755f', font: 'sans', cardStyle: 'list' },
  mono:      { name: 'Mono', desc: 'Минимализм: тёмный монохром', bg: '#101214', surface: '#1b1e22', accent: '#e8e4da', accent2: '#8a8f98', text: '#f2f0ea', muted: '#9aa0a8', font: 'sans', cardStyle: 'list' },
};
const ORDER_FLOW_C = { new: ['confirmed','cancelled'], confirmed: ['cooking','cancelled'], cooking: ['ready','cancelled'], ready: ['served'], served: ['completed'], completed: [], cancelled: [] };
const ORDER_LABEL = { new: 'Новый', confirmed: 'Подтверждён', cooking: 'Готовится', ready: 'Готов', served: 'Выдан', completed: 'Завершён', cancelled: 'Отменён' };
const ROLE_LABEL = { owner: 'Владелец', admin: 'Администратор', manager: 'Менеджер', kitchen: 'Кухня', content: 'Контент-менеджер' };
const SECTION_DEFS = [
  { id: 'overview', label: 'Обзор' },
  { id: 'menu', label: 'Меню и блюда', perm: 'items' },
  { id: 'orders', label: 'Заказы', perm: 'orders.view' },
  { id: 'stoplist', label: 'Стоп-лист', perm: 'stoplist' },
  { id: 'tables', label: 'Столы и QR-коды', perm: 'tables' },
  { id: 'design', label: 'Дизайн меню', perm: 'design' },
  { id: 'staff', label: 'Сотрудники', perm: 'members.view' },
  { id: 'analytics', label: 'Аналитика', perm: 'analytics' },
  { id: 'import', label: 'Импорт / Экспорт', perm: 'import' },
  { id: 'settings', label: 'Настройки', perm: 'settings' },
  { id: 'billing', label: 'Тариф' },
];
function loadMe() { return window.MVME || null; }
function curVenueId() { return localStorage.getItem('mv_venue') || (window.MVME && window.MVME.venues[0] && window.MVME.venues[0].id) || null; }
async function fetchVenue(id) { const r = await API.get('/api/venues/' + id); return r.venue; }

const MVCab = (() => {
  let root = null, venue = null, section = 'overview', plans = {}, handlers = {};
  function can(perm) {
    if (!venue) return false;
    if (venue.myRole === 'owner') return true;
    const map = {
      admin: ['settings','design','categories','items','images','tables','qr','stoplist','orders.view','orders.status','analytics','import','export','audit','members.view'],
      manager: ['stoplist','orders.view','orders.status','analytics'],
      kitchen: ['orders.view','orders.status_kitchen'],
      content: ['categories','items','images','design','import','export'],
    };
    return (map[venue.myRole] || []).includes(perm);
  }
  async function mount(el, sect) {
    root = el; section = sect || 'overview';
    const me = loadMe();
    if (!me || !me.venues.length) { el.innerHTML = '<div class="empty"><h2>У вас пока нет заведений</h2><p>Создайте первое меню — это займёт несколько минут.</p><br><button class="btn accent" id="cbNewVenue">Создать заведение</button></div>'; const b = $('#cbNewVenue', el); if (b) b.onclick = () => navigate('/onboarding'); return; }
    let vid = curVenueId();
    if (!me.venues.some(v => v.id === vid)) vid = me.venues[0].id;
    localStorage.setItem('mv_venue', vid);
    try { venue = await fetchVenue(vid); } catch (e) { el.innerHTML = '<div class="empty">' + esc(errText(e)) + '</div>'; return; }
    try { const p = await API.get('/api/venues'); plans = p.plans || {}; } catch (e) {}
    renderShell();
    renderSection();
  }
  function renderShell() {
    const me = loadMe();
    const newCount = venue.counts ? venue.counts.ordersNew : 0;
    const navHtml = SECTION_DEFS.filter(s => !s.perm || can(s.perm)).map(s =>
      '<a href="#" data-sec="' + s.id + '"' + (s.id === section ? ' class="on"' : '') + '>' + s.label + (s.id === 'orders' && newCount ? '<span class="n-badge">' + newCount + '</span>' : '') + '</a>').join('');
    root.innerHTML =
      '<div class="cb"><aside class="cb-side"><div class="brand">MENU<em>VERSE</em></div>' +
      '<div class="cb-venue"><select id="cbVenueSel" aria-label="Заведение">' + me.venues.map(v => '<option value="' + v.id + '"' + (v.id === venue.id ? ' selected' : '') + '>' + esc(v.name) + ' · ' + esc(ROLE_LABEL[v.role] || v.role) + '</option>').join('') + '</select></div>' +
      '<nav class="cb-nav">' + navHtml + '<a href="/app/kitchen">Экран кухни</a></nav><div class="sp"></div>' +
      '<button class="btn ghost sm" id="cbCreateVenue" style="color:#efe7d7;border-color:#3a3222">+ Новое заведение</button>' +
      '<div style="padding:12px 10px 0;color:#8d8268;font-size:12.5px">' + esc(me.user.email) + '<br><a href="#" id="cbLogout" style="color:#cfc4ae">Выйти</a></div></aside>' +
      '<main class="cb-main"><nav class="cb-mnav" aria-label="Разделы">' + navHtml + '</nav>' +
      '<div id="cbBody"><div class="spinner"></div></div></main></div>';
    $$('#cbBody', root); // noop
    $('#cbVenueSel', root).onchange = e => { localStorage.setItem('mv_venue', e.target.value); mount(root, section); };
    const cv = $('#cbCreateVenue', root); if (cv) cv.onclick = () => navigate('/onboarding');
    const lo = $('#cbLogout', root); if (lo) lo.onclick = async e => { e.preventDefault(); try { await API.post('/api/auth/logout', {}); } catch (_) {} window.MVME = null; navigate('/'); };
    root.querySelectorAll('[data-sec]').forEach(a => {
      a.addEventListener('click', e => { e.preventDefault(); section = a.dataset.sec; renderShell(); renderSection(); });
    });
  }
  function setBody(html) { const b = $('#cbBody', root); if (b) b.innerHTML = html; return b; }
  function statusBadge(st) {
    const cls = { new: 'warn', confirmed: 'mut', cooking: 'warn', ready: 'ok', served: 'dark', completed: 'mut', cancelled: 'bad' }[st] || 'mut';
    return '<span class="badge ' + cls + '">' + (ORDER_LABEL[st] || st) + '</span>';
  }
  async function renderSection() {
    const body = $('#cbBody', root); if (!body) return;
    body.innerHTML = '<div class="spinner"></div>';
    try {
      if (section === 'overview') await secOverview(body);
      else if (section === 'menu') await secMenu(body);
      else if (section === 'orders') await secOrders(body);
      else if (section === 'stoplist') await secStoplist(body);
      else if (section === 'tables') await secTables(body);
      else if (section === 'design') await secDesign(body);
      else if (section === 'staff') await secStaff(body);
      else if (section === 'analytics') await secAnalytics(body);
      else if (section === 'import') await secImport(body);
      else if (section === 'settings') await secSettings(body);
      else if (section === 'billing') secBilling(body);
    } catch (e) { body.innerHTML = '<div class="empty"><h3>' + esc(errText(e)) + '</h3></div>'; }
  }
  function head(title, sub) {
    return '<div class="cb-top"><div><h1>' + esc(title) + '</h1>' + (sub ? '<div class="muted" style="margin-top:4px">' + esc(sub) + '</div>' : '') + '</div><div class="sp"></div>' +
      (venue.published ? '<a class="btn ghost sm" href="/m/' + esc(venue.slug) + '" target="_blank" rel="noopener">Открыть меню ↗</a>' : '<span class="badge warn">Меню не опубликовано</span>') + '</div>';
  }

  async function secOverview(body) {
    const [catsR, itemsR, ordersR] = await Promise.all([
      API.get('/api/venues/' + venue.id + '/categories'),
      API.get('/api/venues/' + venue.id + '/items'),
      API.get('/api/venues/' + venue.id + '/orders'),
    ]);
    const items = itemsR.items || [], orders = ordersR.orders || [];
    const stopped = items.filter(i => i.status === 'stop').length;
    const fresh = orders.filter(o => o.status === 'new').length;
    const popular = items.filter(i => i.popular).slice(0, 5);
    body.innerHTML = head('Обзор', venue.name + ' · ' + (venue.type || '') + (venue.isDemo ? ' · демо-заведение' : '')) +
      '<div class="stat-row">' +
      stat(items.length, 'Блюд в меню') + stat((catsR.categories || []).length, 'Категорий') +
      stat(fresh, 'Новых заказов') + stat(stopped, 'В стоп-листе') + '</div>' +
      (items.length === 0 ? '<div class="card" style="margin-bottom:16px"><b>Меню пока пустое.</b> <span class="muted">Добавьте первое блюдо — оно сразу появится в публичном меню.</span> <button class="btn accent sm" id="ovAdd" style="margin-left:10px">Добавить блюдо</button></div>' : '') +
      '<div class="grid2"><div class="card"><h3 style="margin-top:0">Последние заказы</h3>' + (orders.length ? orders.slice(0, 5).map(o =>
        '<div style="display:flex;gap:10px;align-items:center;padding:8px 0;border-bottom:1px solid var(--cb-line)"><b>№' + esc(o.number) + '</b><span class="muted">' + fmtDate(o.createdAt) + ' ' + fmtTime(o.createdAt) + '</span>' + statusBadge(o.status) + '<span style="margin-left:auto;font-weight:700">' + fmtMoney(venue, o.total) + '</span></div>').join('') : '<p class="muted">Заказов пока нет. Они появятся здесь, когда гости оформят первый заказ.</p>') + '</div>' +
      '<div class="card"><h3 style="margin-top:0">Популярные позиции</h3>' + (popular.length ? popular.map(i => '<div style="padding:8px 0;border-bottom:1px solid var(--cb-line)">' + esc(i.name) + ' <span class="muted">· ' + fmtMoney(venue, i.price) + '</span></div>').join('') : '<p class="muted">Отметьте блюда как «популярные» в редакторе меню.</p>') +
      '<h3 style="margin:18px 0 8px">QR-код заведения</h3><div class="qr-box"><img src="/api/venues/' + venue.id + '/qr.svg" alt="QR-код меню" style="width:150px;height:150px"></div> <a class="btn ghost sm" href="/print/qr?venue=' + venue.id + '" target="_blank" rel="noopener">Шаблоны печати</a></div></div>';
    const add = $('#ovAdd', body); if (add) add.onclick = () => { section = 'menu'; renderShell(); renderSection(); };
    function stat(v, l) { return '<div class="stat"><div class="v">' + v + '</div><div class="l">' + l + '</div></div>'; }
  }

  /* -------- menu editor -------- */
  async function secMenu(body) {
    let cats = (await API.get('/api/venues/' + venue.id + '/categories')).categories || [];
    let items = (await API.get('/api/venues/' + venue.id + '/items')).items || [];
    const sel = new Set();
    function draw() {
      body.innerHTML = head('Меню и блюда', 'Категории, блюда, цены, состав и модификаторы') +
        '<div class="cat-list" id="catList"></div>' +
        '<div class="toolbar"><div class="search"><input id="mSearch" type="search" placeholder="Поиск блюда…" aria-label="Поиск блюда"></div>' +
        '<button class="btn sm" id="mAddCat">+ Категория</button><button class="btn accent sm" id="mAddItem">+ Блюдо</button></div>' +
        '<div id="bulkBar" class="toolbar" hidden><b id="bulkCount"></b><button class="btn ghost sm" data-bulk="show">Показать</button><button class="btn ghost sm" data-bulk="hide">Скрыть</button><button class="btn ghost sm" data-bulk="stop">В стоп-лист</button></div>' +
        '<div id="itemList"></div>';
      const cl = $('#catList', body);
      cl.innerHTML = cats.map((c, ix) =>
        '<span class="cat-item">' + esc(c.name) + (c.visible ? '' : ' <span class="badge mut">скрыта</span>') +
        '<button data-catup="' + c.id + '" title="Выше" aria-label="Категорию выше">↑</button><button data-catdown="' + c.id + '" title="Ниже" aria-label="Категорию ниже">↓</button>' +
        '<button data-catedit="' + c.id + '" title="Редактировать" aria-label="Редактировать категорию">✎</button>' +
        '<button data-cattoggle="' + c.id + '" title="Показать/скрыть" aria-label="Показать или скрыть категорию">' + (c.visible ? '👁' : '—') + '</button>' +
        '<button data-catdel="' + c.id + '" title="Удалить" aria-label="Удалить категорию">✕</button></span>').join('') +
        '<button class="chip" id="catAdd2">+ Категория</button>';
      const drawItems = () => {
        const q = ($('#mSearch', body).value || '').toLowerCase();
        const list = items.filter(i => !q || (i.name + ' ' + i.description + ' ' + i.composition).toLowerCase().includes(q));
        const catName = id => { const c = cats.find(x => x.id === id); return c ? c.name : ''; };
        const stBadge = i => i.status === 'stop' ? '<span class="badge bad">Стоп-лист' + (i.stopReason ? ': ' + esc(i.stopReason) : '') + '</span>'
          : i.status === 'hidden' ? '<span class="badge mut">Скрыто</span>' : '<span class="badge ok">Доступно</span>';
        $('#itemList', body).innerHTML = list.length ? list.map(i =>
          '<div class="item-row"><input type="checkbox" data-sel="' + i.id + '" ' + (sel.has(i.id) ? 'checked' : '') + ' aria-label="Выбрать">' +
          (i.images && i.images[0] ? '<img src="' + esc(i.images[0]) + '" alt="">' : '<div class="noimg">' + esc((i.name || '?')[0]) + '</div>') +
          '<div class="grow"><div class="nm">' + esc(i.name) + (i.popular ? ' <span class="badge warn">Хит</span>' : '') + (i.isNew ? ' <span class="badge ok">Новинка</span>' : '') + '</div>' +
          '<div class="sub2">' + esc(catName(i.categoryId)) + ' · ' + fmtMoney(venue, i.price) + (i.oldPrice > i.price ? ' <s>' + fmtMoney(venue, i.oldPrice) + '</s>' : '') + (i.weight ? ' · ' + esc(i.weight) : '') + (i.volume ? ' · ' + esc(i.volume) : '') + '</div></div>' +
          stBadge(i) +
          '<div class="row-actions"><button class="icon-btn" data-edit="' + i.id + '">Изменить</button><button class="icon-btn" data-dup="' + i.id + '" title="Дублировать">⧉</button><button class="icon-btn" data-stop="' + i.id + '">' + (i.status === 'stop' ? 'Вернуть' : 'В стоп') + '</button><button class="icon-btn" data-del="' + i.id + '" title="Удалить">✕</button></div></div>').join('')
          : '<div class="empty"><h3>Блюд пока нет</h3><p>Добавьте первое блюдо кнопкой выше.</p></div>';
        $$('#itemList [data-sel]', body).forEach(cb => cb.onchange = () => { cb.checked ? sel.add(cb.dataset.sel) : sel.delete(cb.dataset.sel); drawBulk(); });
        $$('#itemList [data-edit]', body).forEach(b => b.onclick = () => openItemEditor(items.find(i => i.id === b.dataset.edit), async () => { items = (await API.get('/api/venues/' + venue.id + '/items')).items || []; drawItems(); }));
        $$('#itemList [data-dup]', body).forEach(b => b.onclick = async () => { await API.post('/api/venues/' + venue.id + '/items/' + b.dataset.dup + '/duplicate', {}); items = (await API.get('/api/venues/' + venue.id + '/items')).items || []; drawItems(); toast('Создана скрытая копия'); });
        $$('#itemList [data-del]', body).forEach(b => b.onclick = async () => { const it = items.find(i => i.id === b.dataset.del); if (await confirmBox('Удалить блюдо?', '«' + it.name + '» будет удалено из меню. Заказы с ним в истории сохранятся.', 'Удалить')) { await API.del('/api/venues/' + venue.id + '/items/' + b.dataset.del); items = items.filter(i => i.id !== b.dataset.del); drawItems(); } });
        $$('#itemList [data-stop]', body).forEach(b => b.onclick = async () => { const it = items.find(i => i.id === b.dataset.stop); await API.post('/api/venues/' + venue.id + '/stoplist', { itemId: it.id, stop: it.status !== 'stop', reason: '' }); items = (await API.get('/api/venues/' + venue.id + '/items')).items || []; drawItems(); });
      };
      const drawBulk = () => { const bar = $('#bulkBar', body); bar.hidden = !sel.size; $('#bulkCount', body).textContent = 'Выбрано: ' + sel.size; };
      $$('#bulkBar [data-bulk]', body).forEach(b => b.onclick = async () => { await API.post('/api/venues/' + venue.id + '/items/bulk', { ids: [...sel], action: b.dataset.bulk }); sel.clear(); items = (await API.get('/api/venues/' + venue.id + '/items')).items || []; drawItems(); drawBulk(); });
      $('#mSearch', body).addEventListener('input', drawItems);
      const addItem = () => openItemEditor(null, async () => { items = (await API.get('/api/venues/' + venue.id + '/items')).items || []; drawItems(); });
      $('#mAddItem', body).onclick = addItem;
      const addCat = async () => {
        const m = openModal({ title: 'Новая категория', html: '<div class="field"><label>Название</label><input id="ncName" placeholder="Например, Бургеры"></div><div class="field"><label>Описание (необязательно)</label><input id="ncDesc"></div><div style="display:flex;gap:10px;justify-content:flex-end"><button class="btn ghost" id="ncCancel">Отмена</button><button class="btn accent" id="ncSave">Создать</button></div>' });
        $('#ncCancel', m.bodyEl).onclick = () => m.close();
        $('#ncSave', m.bodyEl).onclick = async () => { await API.post('/api/venues/' + venue.id + '/categories', { name: $('#ncName', m.bodyEl).value.trim(), description: $('#ncDesc', m.bodyEl).value.trim() }); m.close(); cats = (await API.get('/api/venues/' + venue.id + '/categories')).categories || []; draw(); };
      };
      $('#mAddCat', body).onclick = addCat;
      const ac2 = $('#catAdd2', body); if (ac2) ac2.onclick = addCat;
      $$('#catList [data-catup]', body).forEach(b => b.onclick = async () => { const ix = cats.findIndex(c => c.id === b.dataset.catup); if (ix > 0) { [cats[ix - 1], cats[ix]] = [cats[ix], cats[ix - 1]]; await API.post('/api/venues/' + venue.id + '/categories/reorder', { ids: cats.map(c => c.id) }); draw(); } });
      $$('#catList [data-catdown]', body).forEach(b => b.onclick = async () => { const ix = cats.findIndex(c => c.id === b.dataset.catdown); if (ix < cats.length - 1) { [cats[ix + 1], cats[ix]] = [cats[ix], cats[ix + 1]]; await API.post('/api/venues/' + venue.id + '/categories/reorder', { ids: cats.map(c => c.id) }); draw(); } });
      $$('#catList [data-cattoggle]', body).forEach(b => b.onclick = async () => { const c = cats.find(x => x.id === b.dataset.cattoggle); await API.patch('/api/venues/' + venue.id + '/categories/' + c.id, { visible: !c.visible }); cats = (await API.get('/api/venues/' + venue.id + '/categories')).categories || []; draw(); });
      $$('#catList [data-catdel]', body).forEach(b => b.onclick = async () => { if (await confirmBox('Удалить категорию?', 'Категорию можно удалить, только если в ней нет блюд.', 'Удалить')) { try { await API.del('/api/venues/' + venue.id + '/categories/' + b.dataset.catdel); cats = cats.filter(c => c.id !== b.dataset.catdel); draw(); } catch (e) { toast(errText(e), 'err'); } } });
      $$('#catList [data-catedit]', body).forEach(b => b.onclick = () => {
        const c = cats.find(x => x.id === b.dataset.catedit);
        const m = openModal({ title: 'Категория', html: '<div class="field"><label>Название</label><input id="ecName" value="' + esc(c.name) + '"></div><div class="field"><label>Описание</label><input id="ecDesc" value="' + esc(c.description || '') + '"></div><div style="display:flex;gap:10px;justify-content:flex-end"><button class="btn ghost" id="ecCancel">Отмена</button><button class="btn accent" id="ecSave">Сохранить</button></div>' });
        $('#ecCancel', m.bodyEl).onclick = () => m.close();
        $('#ecSave', m.bodyEl).onclick = async () => { await API.patch('/api/venues/' + venue.id + '/categories/' + c.id, { name: $('#ecName', m.bodyEl).value.trim(), description: $('#ecDesc', m.bodyEl).value.trim() }); m.close(); cats = (await API.get('/api/venues/' + venue.id + '/categories')).categories || []; draw(); };
      });
      drawItems(); drawBulk();
    }
    draw();
  }

  function openItemEditor(item, onSaved) {
    const isNew = !item;
    item = item || { name: '', categoryId: '', description: '', composition: '', allergens: '', price: 0, oldPrice: 0, weight: '', volume: '', kcal: 0, images: [], tags: [], status: 'available', popular: false, isNew: false, prepTime: '', modifierGroups: [], schedule: null };
    let groups = JSON.parse(JSON.stringify(item.modifierGroups || []));
    let images = [...(item.images || [])];
    const catsPromise = API.get('/api/venues/' + venue.id + '/categories').then(r => r.categories || []);
    const html =
      '<div class="field"><label>Название *</label><input id="ieName" value="' + esc(item.name) + '" placeholder="Например, Классик Смэш"></div>' +
      '<div class="field"><label>Категория *</label><select id="ieCat"></select></div>' +
      '<div class="field"><label>Краткое описание</label><textarea id="ieDesc">' + esc(item.description) + '</textarea></div>' +
      '<div style="display:grid;grid-template-columns:1fr 1fr;gap:12px"><div class="field"><label>Цена, ' + esc(venue.currencySymbol) + ' *</label><input id="iePrice" type="number" min="0" step="0.01" value="' + (item.price / 100) + '"></div>' +
      '<div class="field"><label>Старая цена (акция)</label><input id="ieOld" type="number" min="0" step="0.01" value="' + (item.oldPrice ? item.oldPrice / 100 : '') + '"></div></div>' +
      '<div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:12px"><div class="field"><label>Вес</label><input id="ieWeight" value="' + esc(item.weight) + '" placeholder="240 г"></div>' +
      '<div class="field"><label>Объём</label><input id="ieVolume" value="' + esc(item.volume) + '" placeholder="400 мл"></div>' +
      '<div class="field"><label>Ккал</label><input id="ieKcal" type="number" min="0" value="' + (item.kcal || '') + '"></div></div>' +
      '<div class="field"><label>Состав</label><textarea id="ieComp" placeholder="Что внутри блюда">' + esc(item.composition) + '</textarea></div>' +
      '<div class="field"><label>Аллергены</label><input id="ieAllerg" value="' + esc(item.allergens) + '" placeholder="Глютен, молоко…"></div>' +
      '<div class="field"><label>Теги (через запятую)</label><input id="ieTags" value="' + esc((item.tags || []).join(', ')) + '" placeholder="вегетарианское, острое, без молока"><span class="hint">Теги «вегетарианское» и «без молока» включают фильтры в меню гостя.</span></div>' +
      '<div class="field"><label>Фотографии</label><div id="ieImgs" style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px"></div>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap"><input id="ieImgUrl" placeholder="URL фотографии" style="flex:1;min-width:180px;min-height:44px;border:1px solid var(--cb-line);border-radius:10px;padding:0 12px"><button type="button" class="btn ghost sm" id="ieImgAdd">Добавить URL</button><label class="btn ghost sm" style="cursor:pointer">Загрузить<input type="file" id="ieImgFile" accept="image/png,image/jpeg,image/webp" hidden></label></div><span class="hint">Первая фотография — главная. Файл проверяется на сервере (тип и размер до 3 МБ).</span></div>' +
      '<div class="field"><label>Статус</label><select id="ieStatus">' +
      [['available','Доступно'],['stop','В стоп-листе'],['hidden','Скрыто (черновик)']].map(([v, l]) => '<option value="' + v + '"' + (item.status === v ? ' selected' : '') + '>' + l + '</option>').join('') + '</select></div>' +
      '<div style="display:flex;gap:20px;flex-wrap:wrap;margin-bottom:14px"><label style="display:flex;gap:8px;align-items:center;font-weight:600"><input type="checkbox" id="iePop" ' + (item.popular ? 'checked' : '') + '> Популярное</label>' +
      '<label style="display:flex;gap:8px;align-items:center;font-weight:600"><input type="checkbox" id="ieNew" ' + (item.isNew ? 'checked' : '') + '> Новинка</label></div>' +
      '<div class="field"><label>Расписание доступности (необязательно)</label><div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center"><label style="display:flex;gap:8px;align-items:center;font-weight:600"><input type="checkbox" id="ieSchedOn" ' + (item.schedule ? 'checked' : '') + '> Только в часы</label><input type="time" id="ieFrom" value="' + esc((item.schedule && item.schedule.from) || '08:00') + '" style="min-height:44px;border:1px solid var(--cb-line);border-radius:10px;padding:0 10px"><span>—</span><input type="time" id="ieTo" value="' + esc((item.schedule && item.schedule.to) || '12:00') + '" style="min-height:44px;border:1px solid var(--cb-line);border-radius:10px;padding:0 10px"><span class="hint">по времени заведения, например завтраки до 12:00</span></div></div>' +
      '<h4 style="margin:20px 0 4px">Модификаторы</h4><p class="hint muted" style="margin:0 0 12px">Размер, молоко, добавки, соусы. Цена пересчитывается на сервере при заказе.</p><div id="ieGroups"></div>' +
      '<button type="button" class="chip" id="ieAddGroup">+ Группа модификаторов</button>' +
      '<p id="ieErr" class="err" style="color:var(--danger);font-weight:700" hidden></p>' +
      '<div style="display:flex;gap:10px;justify-content:flex-end;margin-top:20px"><button class="btn ghost" id="ieCancel">Отмена</button><button class="btn accent" id="ieSave">' + (isNew ? 'Создать блюдо' : 'Сохранить') + '</button></div>';
    const m = openModal({ title: isNew ? 'Новое блюдо' : 'Редактировать блюдо', html, wide: true });
    const B = m.bodyEl;
    catsPromise.then(cats => { const sel = $('#ieCat', B); sel.innerHTML = cats.map(c => '<option value="' + c.id + '"' + (c.id === item.categoryId ? ' selected' : '') + '>' + esc(c.name) + '</option>').join(''); if (!item.categoryId && cats[0]) sel.value = cats[0].id; });
    function drawImgs() {
      $('#ieImgs', B).innerHTML = images.map((u, ix) => '<span style="position:relative;display:inline-block"><img src="' + esc(u) + '" alt="" style="width:72px;height:72px;object-fit:cover;border-radius:10px;border:2px solid ' + (ix === 0 ? 'var(--accent)' : 'var(--cb-line)') + '"><button type="button" class="icon-btn" data-delimg="' + ix + '" style="position:absolute;top:-8px;right:-8px;min-width:26px;min-height:26px;padding:0 6px;border-radius:50%">✕</button></span>').join('') || '<span class="muted">Нет фотографий</span>';
      $$('#ieImgs [data-delimg]', B).forEach(b => b.onclick = () => { images.splice(+b.dataset.delimg, 1); drawImgs(); });
    }
    drawImgs();
    $('#ieImgAdd', B).onclick = () => { const u = $('#ieImgUrl', B).value.trim(); if (u) { images.push(u); $('#ieImgUrl', B).value = ''; drawImgs(); } };
    $('#ieImgFile', B).onchange = async e => { const f = e.target.files[0]; if (!f) return; try { const url = await uploadImage(venue.id, f); images.push(url); drawImgs(); } catch (err) { toast(errText(err) === 'Ошибка сети' ? 'Не удалось загрузить изображение' : errText(err), 'err'); } e.target.value = ''; };
    function drawGroups() {
      $('#ieGroups', B).innerHTML = groups.map((g, gi) =>
        '<div class="mod-group"><div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><input data-gtitle="' + gi + '" value="' + esc(g.title) + '" placeholder="Название группы" style="flex:1;min-width:150px;min-height:40px;border:1px solid var(--cb-line);border-radius:9px;padding:0 10px">' +
        '<select data-gtype="' + gi + '" style="min-height:40px;border:1px solid var(--cb-line);border-radius:9px;padding:0 8px"><option value="single"' + (g.type === 'single' ? ' selected' : '') + '>Один вариант</option><option value="multi"' + (g.type !== 'single' ? ' selected' : '') + '>Несколько</option></select>' +
        '<label style="display:flex;gap:6px;align-items:center;font-weight:600"><input type="checkbox" data-greq="' + gi + '" ' + (g.required ? 'checked' : '') + '> Обязательно</label>' +
        '<button type="button" class="icon-btn" data-gdel="' + gi + '">Удалить группу</button></div>' +
        '<div style="display:flex;gap:10px;margin-top:8px;flex-wrap:wrap"><label class="muted" style="font-size:13px">Мин. выборов <input type="number" min="0" data-gmin="' + gi + '" value="' + (g.min || 0) + '" style="width:64px;min-height:36px;border:1px solid var(--cb-line);border-radius:8px;padding:0 8px"></label>' +
        '<label class="muted" style="font-size:13px">Макс. выборов <input type="number" min="1" data-gmax="' + gi + '" value="' + (g.max || 99) + '" style="width:64px;min-height:36px;border:1px solid var(--cb-line);border-radius:8px;padding:0 8px"></label></div>' +
        g.options.map((o, oi) => '<div class="mod-opt"><input data-oname="' + gi + ':' + oi + '" value="' + esc(o.name) + '" placeholder="Вариант" style="min-height:38px;border:1px solid var(--cb-line);border-radius:9px;padding:0 10px"><input data-odelta="' + gi + ':' + oi + '" type="number" step="0.01" value="' + ((o.priceDelta || 0) / 100) + '" placeholder="+0" style="min-height:38px;border:1px solid var(--cb-line);border-radius:9px;padding:0 10px"><label style="display:flex;gap:6px;align-items:center;font-size:13px;font-weight:600"><input type="checkbox" data-oavail="' + gi + ':' + oi + '" ' + (o.available !== false ? 'checked' : '') + '> Доступно</label><button type="button" class="icon-btn" data-odel="' + gi + ':' + oi + '">✕</button></div>').join('') +
        '<button type="button" class="chip" data-gaddopt="' + gi + '" style="margin-top:10px">+ Вариант</button></div>').join('') || '<p class="muted">Без модификаторов</p>';
      $$('#ieGroups [data-gtitle]', B).forEach(inp => inp.onchange = () => groups[+inp.dataset.gtitle].title = inp.value);
      $$('#ieGroups [data-gtype]', B).forEach(s => s.onchange = () => groups[+s.dataset.gtype].type = s.value);
      $$('#ieGroups [data-greq]', B).forEach(c => c.onchange = () => groups[+c.dataset.greq].required = c.checked);
      $$('#ieGroups [data-gmin]', B).forEach(c => c.onchange = () => groups[+c.dataset.gmin].min = +c.value || 0);
      $$('#ieGroups [data-gmax]', B).forEach(c => c.onchange = () => groups[+c.dataset.gmax].max = Math.max(1, +c.value || 99));
      $$('#ieGroups [data-oname]', B).forEach(inp => inp.onchange = () => { const [gi, oi] = inp.dataset.oname.split(':').map(Number); groups[gi].options[oi].name = inp.value; });
      $$('#ieGroups [data-odelta]', B).forEach(inp => inp.onchange = () => { const [gi, oi] = inp.dataset.odelta.split(':').map(Number); groups[gi].options[oi].priceDelta = Math.round((parseFloat(inp.value) || 0) * 100); });
      $$('#ieGroups [data-oavail]', B).forEach(c => c.onchange = () => { const [gi, oi] = c.dataset.oavail.split(':').map(Number); groups[gi].options[oi].available = c.checked; });
      $$('#ieGroups [data-odel]', B).forEach(b => b.onclick = () => { const [gi, oi] = b.dataset.odel.split(':').map(Number); groups[gi].options.splice(oi, 1); drawGroups(); });
      $$('#ieGroups [data-gaddopt]', B).forEach(b => b.onclick = () => { groups[+b.dataset.gaddopt].options.push({ id: '', name: '', priceDelta: 0, available: true }); drawGroups(); });
      $$('#ieGroups [data-gdel]', B).forEach(b => b.onclick = () => { groups.splice(+b.dataset.gdel, 1); drawGroups(); });
    }
    drawGroups();
    $('#ieAddGroup', B).onclick = () => { groups.push({ id: '', title: 'Новая группа', type: 'single', required: false, min: 0, max: 1, options: [{ id: '', name: '', priceDelta: 0, available: true }] }); drawGroups(); };
    $('#ieCancel', B).onclick = () => m.close();
    $('#ieSave', B).onclick = async () => {
      const payload = {
        name: $('#ieName', B).value.trim(), categoryId: $('#ieCat', B).value,
        description: $('#ieDesc', B).value.trim(), composition: $('#ieComp', B).value.trim(), allergens: $('#ieAllerg', B).value.trim(),
        price: Math.round((parseFloat($('#iePrice', B).value) || 0) * 100), oldPrice: Math.round((parseFloat($('#ieOld', B).value) || 0) * 100),
        weight: $('#ieWeight', B).value.trim(), volume: $('#ieVolume', B).value.trim(), kcal: +$('#ieKcal', B).value || 0,
        tags: $('#ieTags', B).value.split(',').map(s => s.trim()).filter(Boolean),
        images, status: $('#ieStatus', B).value, popular: $('#iePop', B).checked, isNew: $('#ieNew', B).checked,
        schedule: $('#ieSchedOn', B).checked ? { days: [0,1,2,3,4,5,6], from: $('#ieFrom', B).value, to: $('#ieTo', B).value } : null,
        modifierGroups: groups.map(g => ({ ...g, options: g.options.filter(o => o.name.trim()) })),
      };
      try {
        if (isNew) await API.post('/api/venues/' + venue.id + '/items', payload);
        else await API.patch('/api/venues/' + venue.id + '/items/' + item.id, payload);
        m.close(); toast('Блюдо сохранено'); if (onSaved) onSaved();
        venue = await fetchVenue(venue.id);
      } catch (e) { const er = $('#ieErr', B); er.textContent = errText(e); er.hidden = false; }
    };
  }

  /* -------- orders -------- */
  async function secOrders(body) {
    let filter = 'all';
    async function draw() {
      const q = filter === 'all' ? '' : '?status=' + filter;
      const r = await API.get('/api/venues/' + venue.id + '/orders' + q);
      const list = r.orders || [];
      const counts = {};
      body.innerHTML = head('Заказы', 'Статусы проверяются сервером; кухня двигает только «Готовится → Готов»') +
        '<div class="cat-list">' + ['all','new','confirmed','cooking','ready','served','completed','cancelled'].map(st =>
          '<button class="chip' + (filter === st ? ' on' : '') + '" data-of="' + st + '">' + (st === 'all' ? 'Все' : ORDER_LABEL[st]) + '</button>').join('') + '</div>' +
        (list.length ? list.map(o =>
          '<div class="order-card" data-oid="' + o.id + '" style="cursor:pointer"><div class="hd"><span class="num">№' + esc(o.number) + '</span>' + statusBadge(o.status) +
          '<span class="muted">' + fmtDate(o.createdAt) + ' ' + fmtTime(o.createdAt) + '</span>' +
          (o.tableName ? '<span class="badge dark">' + esc(o.tableName) + '</span>' : (o.mode === 'pickup' ? '<span class="badge mut">На вынос</span>' : '')) +
          '<span style="margin-left:auto;font-weight:800">' + fmtMoney(venue, o.total) + '</span></div>' +
          '<div class="muted" style="margin-top:6px;font-size:13.5px">' + o.items.map(li => esc(li.name) + ' × ' + li.qty).join(' · ') + '</div></div>').join('')
          : '<div class="empty"><h3>Заказов нет</h3><p>В статусе «' + (filter === 'all' ? 'все' : ORDER_LABEL[filter]) + '» пока пусто.</p></div>');
      $$('#cbBody [data-of]', body).forEach(b => b.onclick = () => { filter = b.dataset.of; draw(); });
      $$('#cbBody [data-oid]', body).forEach(c => c.onclick = () => openOrder(c.dataset.oid));
    }
    await draw();
  }
  async function openOrder(oid) {
    const r = await API.get('/api/venues/' + venue.id + '/orders/' + oid);
    const o = r.order;
    const nexts = ORDER_FLOW_C[o.status] || [];
    const role = venue.myRole;
    const allowedNext = nexts.filter(ns => role === 'kitchen' ? (o.status === 'cooking' && ns === 'ready') : (role !== 'kitchen'));
    const m = openModal({ title: 'Заказ №' + o.number, wide: true, html:
      '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:12px">' + statusBadge(o.status) +
      '<span class="muted">' + fmtDate(o.createdAt) + ' ' + fmtTime(o.createdAt) + '</span>' +
      (o.tableName ? '<span class="badge dark">' + esc(o.tableName) + '</span>' : '') +
      (o.mode === 'pickup' ? '<span class="badge mut">На вынос</span>' : '') + '</div>' +
      (o.customer && (o.customer.name || o.customer.phone) ? '<p><b>Гость:</b> ' + esc(o.customer.name) + ' ' + esc(o.customer.phone) + '</p>' : '') +
      (o.comment ? '<p><b>Комментарий:</b> ' + esc(o.comment) + '</p>' : '') +
      '<table class="tbl"><thead><tr><th>Блюдо</th><th>Модификаторы</th><th>Кол-во</th><th>Сумма</th></tr></thead><tbody>' +
      o.items.map(li => '<tr><td>' + esc(li.name) + '</td><td class="muted" style="font-size:13px">' + (li.modifiers || []).filter(x => x.options && x.options.length).map(x => esc(x.groupTitle) + ': ' + x.options.map(op => esc(op.name)).join(', ')).join('<br>') + '</td><td>' + li.qty + '</td><td><b>' + fmtMoney(venue, li.lineTotal) + '</b></td></tr>').join('') +
      '</tbody></table><div style="text-align:right;font-weight:800;font-size:18px;margin-top:10px">Итого: ' + fmtMoney(venue, o.total) + '</div>' +
      '<h4 style="margin:18px 0 8px">История</h4>' + (o.history || []).map(hh => '<div class="muted" style="font-size:13.5px;padding:3px 0">' + fmtTime(hh.ts) + ' — ' + (ORDER_LABEL[hh.status] || hh.status) + ' <span>(' + esc(hh.by || '') + ')</span></div>').join('') +
      (allowedNext.length ? '<h4 style="margin:18px 0 8px">Сменить статус</h4><div style="display:flex;gap:8px;flex-wrap:wrap">' + allowedNext.map(ns => '<button class="btn sm ' + (ns === 'cancelled' ? 'danger' : 'accent') + '" data-next="' + ns + '">' + ORDER_LABEL[ns] + '</button>').join('') + '</div>' : '<p class="muted" style="margin-top:14px">Следующие переходы недоступны для вашей роли или завершены.</p>') });
    $$('#cbBody [data-next], .sheet [data-next]', m.bodyEl).forEach(b => b.onclick = async () => {
      try { await API.post('/api/venues/' + venue.id + '/orders/' + oid + '/status', { status: b.dataset.next }); m.close(); toast('Статус обновлён'); venue = await fetchVenue(venue.id); renderSection(); }
      catch (e) { toast(errText(e), 'err'); }
    });
  }

  /* -------- stoplist -------- */
  async function secStoplist(body) {
    let items = (await API.get('/api/venues/' + venue.id + '/items')).items || [];
    let hist = [];
    try { hist = (await API.get('/api/venues/' + venue.id + '/stoplist')).history || []; } catch (e) {}
    function draw() {
      const q = ($('#slSearch', body) ? $('#slSearch', body).value : '').toLowerCase();
      const list = items.filter(i => !q || (i.name + ' ' + i.composition).toLowerCase().includes(q));
      body.innerHTML = head('Стоп-лист', 'Отключение за пару секунд: блюдо остаётся в меню, но помечается недоступным') +
        '<div class="toolbar"><div class="search"><input id="slSearch" type="search" placeholder="Найти блюдо или ингредиент…" value="' + esc(q) + '"></div></div>' +
        '<div id="slList">' + (list.length ? list.map(i =>
          '<div class="item-row">' + (i.images && i.images[0] ? '<img src="' + esc(i.images[0]) + '" alt="">' : '<div class="noimg">' + esc((i.name || '?')[0]) + '</div>') +
          '<div class="grow"><div class="nm">' + esc(i.name) + '</div><div class="sub2">' + esc(i.composition || '') + (i.status === 'stop' && i.stopReason ? ' · Причина: ' + esc(i.stopReason) : '') + '</div></div>' +
          (i.status === 'stop' ? '<span class="badge bad">Нет в наличии</span>' : '<span class="badge ok">Доступно</span>') +
          '<label class="switch" aria-label="Доступность блюда"><input type="checkbox" data-sl="' + i.id + '" ' + (i.status === 'stop' ? '' : 'checked') + '><span class="tr"></span></label></div>').join('')
          : '<div class="empty"><h3>Ничего не найдено</h3></div>') + '</div>' +
        '<div class="card" style="margin-top:18px"><h3 style="margin-top:0">История изменений</h3>' + (hist.length ? hist.map(aa => '<div style="padding:6px 0;border-bottom:1px solid var(--cb-line);font-size:13.5px"><b>' + fmtDate(aa.ts) + ' ' + fmtTime(aa.ts) + '</b> — ' + (aa.action === 'stoplist_on' ? 'выключено' : 'включено') + ': ' + esc(aa.meta.item || '') + (aa.meta.reason ? ' <span class="muted">(' + esc(aa.meta.reason) + ')</span>' : '') + '</div>').join('') : '<p class="muted">Изменений пока нет.</p>') + '</div>';
      const inp = $('#slSearch', body); inp.oninput = draw; inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length);
      $$('#slList [data-sl]', body).forEach(cb => cb.onchange = async () => {
        const it = items.find(i => i.id === cb.dataset.sl);
        const stop = !cb.checked;
        let reason = '';
        if (stop) {
          const m = openModal({ title: 'Стоп-лист: ' + it.name, html: '<div class="field"><label>Причина (необязательно)</label><input id="slReason" placeholder="Например: закончилась курица"></div><div style="display:flex;gap:10px;justify-content:flex-end"><button class="btn ghost" id="slCancel">Отмена</button><button class="btn danger" id="slOk">Отключить</button></div>' });
          $('#slCancel', m.bodyEl).onclick = () => { m.close(); draw(); };
          $('#slOk', m.bodyEl).onclick = async () => { reason = $('#slReason', m.bodyEl).value.trim(); await API.post('/api/venues/' + venue.id + '/stoplist', { itemId: it.id, stop: true, reason }); m.close(); items = (await API.get('/api/venues/' + venue.id + '/items')).items || []; try { hist = (await API.get('/api/venues/' + venue.id + '/stoplist')).history || []; } catch (e) {} draw(); };
          return;
        }
        await API.post('/api/venues/' + venue.id + '/stoplist', { itemId: it.id, stop: false, reason: '' });
        items = (await API.get('/api/venues/' + venue.id + '/items')).items || [];
        try { hist = (await API.get('/api/venues/' + venue.id + '/stoplist')).history || []; } catch (e) {}
        draw();
      });
    }
    draw();
  }

  /* -------- tables & QR -------- */
  async function secTables(body) {
    let tables = (await API.get('/api/venues/' + venue.id + '/tables')).tables || [];
    function draw() {
      body.innerHTML = head('Столы и QR-коды', 'QR ведёт на меню конкретного стола. Код можно заменить — старые распечатки перестанут работать.') +
        '<div class="toolbar"><button class="btn accent sm" id="tbAdd">+ Стол</button><a class="btn ghost sm" href="/print/qr?venue=' + venue.id + '" target="_blank" rel="noopener">Печать общего QR</a></div>' +
        (tables.length ? '<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:14px">' + tables.map(t =>
          '<div class="card" style="text-align:center"><b>' + esc(t.name) + '</b> ' + (t.active ? '<span class="badge ok">активен</span>' : '<span class="badge bad">отключён</span>') +
          '<div class="qr-box" style="margin:12px 0"><img src="/api/venues/' + venue.id + '/tables/' + t.id + '/qr.svg" alt="QR стола ' + esc(t.name) + '" style="width:150px;height:150px"></div>' +
          '<div class="muted" style="font-size:12.5px;margin-bottom:10px">код: ' + esc(t.code) + '</div>' +
          '<div class="row-actions" style="justify-content:center"><a class="btn ghost sm" href="/print/qr?venue=' + venue.id + '&table=' + t.id + '" target="_blank" rel="noopener">Печать</a>' +
          '<button class="btn ghost sm" data-tbrotate="' + t.id + '">Заменить код</button>' +
          '<button class="btn ghost sm" data-tbtoggle="' + t.id + '">' + (t.active ? 'Отключить' : 'Включить') + '</button>' +
          '<button class="btn ghost sm" data-tbdel="' + t.id + '">Удалить</button></div></div>').join('') + '</div>'
          : '<div class="empty"><h3>Столов пока нет</h3><p>Создайте стол, чтобы получить персональный QR для печати.</p></div>');
      const add = $('#tbAdd', body);
      if (add) add.onclick = async () => { const name = 'Стол ' + (tables.length + 1); try { await API.post('/api/venues/' + venue.id + '/tables', { name }); tables = (await API.get('/api/venues/' + venue.id + '/tables')).tables || []; draw(); } catch (e) { toast(errText(e), 'err'); } };
      $$('#cbBody [data-tbrotate]', body).forEach(b => b.onclick = async () => { await API.patch('/api/venues/' + venue.id + '/tables/' + b.dataset.tbrotate, { rotate: true }); tables = (await API.get('/api/venues/' + venue.id + '/tables')).tables || []; draw(); toast('Код заменён'); });
      $$('#cbBody [data-tbtoggle]', body).forEach(b => b.onclick = async () => { const t = tables.find(x => x.id === b.dataset.tbtoggle); await API.patch('/api/venues/' + venue.id + '/tables/' + t.id, { active: !t.active }); tables = (await API.get('/api/venues/' + venue.id + '/tables')).tables || []; draw(); });
      $$('#cbBody [data-tbdel]', body).forEach(b => b.onclick = async () => { if (await confirmBox('Удалить стол?', 'QR этого стола перестанет работать.', 'Удалить')) { await API.del('/api/venues/' + venue.id + '/tables/' + b.dataset.tbdel); tables = tables.filter(x => x.id !== b.dataset.tbdel); draw(); } });
    }
    draw();
  }

  /* -------- design + preview -------- */
  async function secDesign(body) {
    let theme = { ...(venue.theme || {}) };
    let previewData = null;
    try { previewData = await API.get('/api/venues/' + venue.id + '/preview'); } catch (e) {}
    body.innerHTML = head('Дизайн меню', 'Пресет можно перекрасить под себя — превью обновляется мгновенно') +
      '<div class="grid2"><div class="card"><h3 style="margin-top:0">Оформление</h3>' +
      '<div class="preset-grid" id="dzPresets">' + Object.entries(PRESETS_C).map(([k, p]) =>
        '<div class="preset-card' + (theme.preset === k ? ' on' : '') + '" data-preset="' + k + '" tabindex="0" role="button"><b>' + esc(p.name) + '</b><div class="muted" style="font-size:13px;margin-top:4px">' + esc(p.desc) + '</div><div class="swatches"><span class="sw" style="background:' + p.bg + '"></span><span class="sw" style="background:' + p.surface + '"></span><span class="sw" style="background:' + p.accent + '"></span><span class="sw" style="background:' + p.text + '"></span></div></div>').join('') + '</div>' +
      '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:16px">' +
      colorField('bg', 'Фон', theme.bg) + colorField('surface', 'Карточки', theme.surface) +
      colorField('accent', 'Акцент', theme.accent) + colorField('accent2', 'Акцент 2', theme.accent2) +
      colorField('text', 'Текст', theme.text) + colorField('muted', 'Вторичный текст', theme.muted) + '</div>' +
      '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:6px">' +
      '<div class="field"><label>Шрифт заголовков</label><select id="dzFont"><option value="sans"' + (theme.font !== 'serif' ? ' selected' : '') + '>Современный sans</option><option value="serif"' + (theme.font === 'serif' ? ' selected' : '') + '>Редакционный serif</option></select></div>' +
      '<div class="field"><label>Вид карточек блюд</label><select id="dzCard"><option value="grid"' + (theme.cardStyle === 'grid' ? ' selected' : '') + '>Сетка</option><option value="list"' + (theme.cardStyle === 'list' ? ' selected' : '') + '>Компактный список</option><option value="large"' + (theme.cardStyle === 'large' ? ' selected' : '') + '>Крупные карточки</option></select></div></div>' +
      '<div class="field"><label>Логотип (URL или загрузка)</label><div style="display:flex;gap:8px;flex-wrap:wrap"><input id="dzLogo" value="' + esc(venue.logo || '') + '" placeholder="https://… или пусто для инициалов" style="flex:1;min-width:180px"><label class="btn ghost sm" style="cursor:pointer">Загрузить<input type="file" id="dzLogoFile" accept="image/png,image/jpeg,image/webp" hidden></label></div></div>' +
      '<div class="field"><label>Обложка меню</label><div style="display:flex;gap:8px;flex-wrap:wrap"><input id="dzCover" value="' + esc(venue.cover || '') + '" placeholder="URL обложки" style="flex:1;min-width:180px"><label class="btn ghost sm" style="cursor:pointer">Загрузить<input type="file" id="dzCoverFile" accept="image/png,image/jpeg,image/webp" hidden></label></div></div>' +
      '<button class="btn accent" id="dzSave">Сохранить оформление</button> <span class="muted" id="dzSaved"></span></div>' +
      '<div><div class="device-toggle" role="tablist" aria-label="Устройство превью"><button data-dev="390" class="on">Мобильный</button><button data-dev="768">Планшет</button><button data-dev="1100">Десктоп</button></div>' +
      '<div class="preview-frame" id="dzFrame" style="width:390px;max-width:100%"><div id="dzPreview"></div></div></div></div>';
    function colorField(k, label, v) { return '<div class="field"><label>' + label + '</label><div style="display:flex;gap:8px;align-items:center"><input type="color" id="dz_' + k + '" value="' + esc(v || '#000000') + '" style="width:52px;height:44px;padding:2px;border:1px solid var(--cb-line);border-radius:10px;background:#fff"><input id="dzT_' + k + '" value="' + esc(v || '') + '" style="flex:1"></div></div>'; }
    function renderPreview() {
      if (!previewData) return;
      const data = JSON.parse(JSON.stringify(previewData));
      data.venue = { ...data.venue, theme, logo: $('#dzLogo', body).value.trim(), cover: $('#dzCover', body).value.trim() };
      MVMenu.mount($('#dzPreview', body), data, { interactive: false, mode: 'preview' });
    }
    $$('#dzPresets [data-preset]', body).forEach(el => {
      const act = () => {
        Object.assign(theme, PRESETS_C[el.dataset.preset]); theme.preset = el.dataset.preset;
        $$('#dzPresets .preset-card', body).forEach(x => x.classList.toggle('on', x === el));
        ['bg','surface','accent','accent2','text','muted'].forEach(k => { const c = $('#dz_' + k, body), t2 = $('#dzT_' + k, body); if (c) c.value = theme[k]; if (t2) t2.value = theme[k]; });
        $('#dzFont', body).value = theme.font; $('#dzCard', body).value = theme.cardStyle;
        renderPreview();
      };
      el.onclick = act; el.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); act(); } };
    });
    ['bg','surface','accent','accent2','text','muted'].forEach(k => {
      const c = $('#dz_' + k, body), t2 = $('#dzT_' + k, body);
      if (c) c.oninput = () => { theme[k] = c.value; if (t2) t2.value = c.value; renderPreview(); };
      if (t2) t2.oninput = () => { theme[k] = t2.value; if (/^#[0-9a-f]{6}$/i.test(t2.value)) c.value = t2.value; renderPreview(); };
    });
    $('#dzFont', body).onchange = e => { theme.font = e.target.value; renderPreview(); };
    $('#dzCard', body).onchange = e => { theme.cardStyle = e.target.value; renderPreview(); };
    $('#dzLogo', body).oninput = renderPreview; $('#dzCover', body).oninput = renderPreview;
    const wireUpload = (inputId, targetId) => { const el = $(inputId, body); if (el) el.onchange = async e => { const f = e.target.files[0]; if (!f) return; try { const url = await uploadImage(venue.id, f); $(targetId, body).value = url; renderPreview(); } catch (err) { toast('Не удалось загрузить изображение', 'err'); } e.target.value = ''; }; };
    wireUpload('#dzLogoFile', '#dzLogo'); wireUpload('#dzCoverFile', '#dzCover');
    $$('[data-dev]', body).forEach(b => b.onclick = () => { $$('[data-dev]', body).forEach(x => x.classList.toggle('on', x === b)); $('#dzFrame', body).style.width = b.dataset.dev + 'px'; });
    $('#dzSave', body).onclick = async () => {
      try {
        await API.patch('/api/venues/' + venue.id, { theme, logo: $('#dzLogo', body).value.trim(), cover: $('#dzCover', body).value.trim() });
        venue = await fetchVenue(venue.id); toast('Оформление сохранено');
        $('#dzSaved', body).textContent = 'Публичное меню уже обновлено.';
      } catch (e) { toast(errText(e), 'err'); }
    };
    renderPreview();
  }

  /* -------- staff -------- */
  async function secStaff(body) {
    let members = (await API.get('/api/venues/' + venue.id + '/members')).members || [];
    function draw() {
      body.innerHTML = head('Сотрудники', 'Роли проверяются на сервере для каждого запроса') +
        '<div class="card" style="margin-bottom:16px"><h3 style="margin-top:0">Пригласить сотрудника</h3>' +
        '<div style="display:flex;gap:10px;flex-wrap:wrap"><input id="stEmail" type="email" placeholder="email сотрудника" style="flex:1;min-width:200px;min-height:44px;border:1px solid var(--cb-line);border-radius:10px;padding:0 12px">' +
        '<select id="stRole" style="min-height:44px;border:1px solid var(--cb-line);border-radius:10px;padding:0 10px">' + ['admin','manager','kitchen','content'].map(r => '<option value="' + r + '">' + ROLE_LABEL[r] + '</option>').join('') + '</select>' +
        '<button class="btn accent sm" id="stAdd">Пригласить</button></div>' +
        '<p class="muted" style="margin:10px 0 0;font-size:13px">Если у человека ещё нет аккаунта MENUVERSE, доступ появится после регистрации с этим email.</p></div>' +
        '<div class="card"><h3 style="margin-top:0">Команда (' + members.length + ')</h3>' +
        members.map(m => '<div style="display:flex;gap:10px;align-items:center;padding:10px 0;border-bottom:1px solid var(--cb-line);flex-wrap:wrap"><b>' + esc(m.name || m.email) + '</b><span class="muted">' + esc(m.email || '') + '</span>' +
          (m.status === 'invited' ? '<span class="badge warn">Приглашён</span>' : '') +
          (m.role === 'owner' ? '<span class="badge dark">Владелец</span>' :
            '<select data-mrole="' + m.id + '" style="min-height:38px;border:1px solid var(--cb-line);border-radius:9px;padding:0 8px">' + ['admin','manager','kitchen','content'].map(r => '<option value="' + r + '"' + (m.role === r ? ' selected' : '') + '>' + ROLE_LABEL[r] + '</option>').join('') + '</select>' +
            '<button class="btn ghost sm" data-mdel="' + m.id + '">Удалить</button>') + '</div>').join('') + '</div>';
      const add = $('#stAdd', body);
      if (add) add.onclick = async () => {
        try { await API.post('/api/venues/' + venue.id + '/members', { email: $('#stEmail', body).value.trim(), role: $('#stRole', body).value }); members = (await API.get('/api/venues/' + venue.id + '/members')).members || []; draw(); toast('Сотрудник добавлен'); }
        catch (e) { toast(errText(e), 'err'); }
      };
      $$('#cbBody [data-mrole]', body).forEach(s => s.onchange = async () => { await API.patch('/api/venues/' + venue.id + '/members/' + s.dataset.mrole, { role: s.value }); toast('Роль обновлена'); });
      $$('#cbBody [data-mdel]', body).forEach(b => b.onclick = async () => { if (await confirmBox('Удалить сотрудника?', 'Доступ к заведению будет закрыт сразу.', 'Удалить')) { await API.del('/api/venues/' + venue.id + '/members/' + b.dataset.mdel); members = (await API.get('/api/venues/' + venue.id + '/members')).members || []; draw(); } });
    }
    draw();
  }

  /* -------- analytics -------- */
  async function secAnalytics(body) {
    let days = 30;
    async function draw() {
      let a = null, err = null;
      try { a = await API.get('/api/venues/' + venue.id + '/analytics?days=' + days); } catch (e) { err = e; }
      if (err) {
        body.innerHTML = head('Аналитика') + '<div class="card"><h3 style="margin-top:0">Аналитика на тарифе выше</h3><p class="muted">' + esc(errText(err)) + '. сейчас доступен тариф: <b>' + esc(venue.plan) + '</b>.</p></div>';
        return;
      }
      const maxQty = Math.max(1, ...a.popular.map(p => p.qty));
      body.innerHTML = head('Аналитика', 'Только реальные события: просмотры, корзины и заказы за ' + days + ' дн.') +
        '<div class="cat-list">' + [7, 30, 90].map(d => '<button class="chip' + (days === d ? ' on' : '') + '" data-days="' + d + '">' + d + ' дней</button>').join('') + '</div>' +
        '<div class="stat-row">' + stat(a.views, 'Просмотры меню') + stat(a.sessions, 'Сессии гостей') + stat(a.orders, 'Заказы') + stat(a.conversion + '%', 'Конверсия в заказ') +
        stat(fmtMoney(venue, a.revenue), 'Выручка (без отмен)') + stat(fmtMoney(venue, a.avgCheck), 'Средний чек') + stat(a.itemViews, 'Просмотры блюд') + stat(a.addToCart, 'Добавления в корзину') + '</div>' +
        '<div class="grid2"><div class="card"><h3 style="margin-top:0">Популярные блюда</h3>' + (a.popular.length ? a.popular.map(p => '<div style="padding:8px 0;border-bottom:1px solid var(--cb-line)"><div style="display:flex;justify-content:space-between"><b>' + esc(p.name) + '</b><span class="muted">' + p.qty + ' шт · ' + fmtMoney(venue, p.revenue) + '</span></div><div class="bar" style="margin-top:6px"><i style="width:' + Math.round(p.qty / maxQty * 100) + '%"></i></div></div>').join('') : '<p class="muted">Заказов за период нет.</p>') + '</div>' +
        '<div class="card"><h3 style="margin-top:0">По категориям (шт.)</h3>' + (a.byCategory.length ? a.byCategory.map(c2 => '<div style="display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid var(--cb-line)"><span>' + esc(c2.name) + '</span><b>' + c2.qty + '</b></div>').join('') : '<p class="muted">Данных пока нет.</p>') + '</div></div>';
      $$('#cbBody [data-days]', body).forEach(b => b.onclick = () => { days = +b.dataset.days; draw(); });
      function stat(v, l) { return '<div class="stat"><div class="v">' + v + '</div><div class="l">' + l + '</div></div>'; }
    }
    await draw();
  }

  /* -------- import / export -------- */
  async function secImport(body) {
    let parsed = null; /* {headers, rows: string[][], mapping:{}} */
    body.innerHTML = head('Импорт и экспорт', 'CSV из Excel или Google Sheets: сначала предпросмотр и сопоставление колонок, затем подтверждение') +
      '<div class="grid2"><div class="card"><h3 style="margin-top:0">Импорт CSV</h3>' +
      '<div class="field"><label>Файл меню (.csv)</label><input type="file" id="impFile" accept=".csv,text/csv" style="min-height:44px;padding:10px;border:1px dashed var(--cb-line);border-radius:10px;width:100%"></div>' +
      '<div id="impMap"></div><div id="impPreview"></div></div>' +
      '<div class="card"><h3 style="margin-top:0">Экспорт</h3><p class="muted" style="line-height:1.55">Выгрузить всё меню заведения в CSV (категории, блюда, цены, состав, статусы) — для резервной копии или повторного импорта.</p>' +
      '<button class="btn accent" id="expBtn">Скачать menu-' + esc(venue.slug) + '.csv</button></div></div>';
    const expBtn = $('#expBtn', body);
    expBtn.onclick = async () => {
      const r = await fetch('/api/venues/' + venue.id + '/export.csv', { credentials: 'same-origin', headers: { 'x-mv-app': '1' } });
      if (!r.ok) { toast('Не удалось выгрузить меню', 'err'); return; }
      const blob = await r.blob();
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'menu-' + venue.slug + '.csv'; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    };
    const fileInp = $('#impFile', body);
    fileInp.onchange = async e => {
      const f = e.target.files[0]; if (!f) return;
      const text = await f.text();
      parsed = parseCsv(text);
      drawMap();
    };
    function parseCsv(text) {
      const clean = text.replace(/^\uFEFF/, '');
      const firstLine = clean.split(/\r?\n/, 1)[0];
      const delim = (firstLine.match(/;/g) || []).length >= (firstLine.match(/,/g) || []).length ? ';' : ',';
      const rows = [];
      let row = [], cur = '', inQ = false;
      for (let i = 0; i < clean.length; i++) {
        const ch = clean[i];
        if (inQ) { if (ch === '"') { if (clean[i + 1] === '"') { cur += '"'; i++; } else inQ = false; } else cur += ch; }
        else if (ch === '"') inQ = true;
        else if (ch === delim) { row.push(cur); cur = ''; }
        else if (ch === '\n' || ch === '\r') { if (ch === '\r' && clean[i + 1] === '\n') i++; row.push(cur); cur = ''; if (row.some(c => c.trim() !== '')) rows.push(row); row = []; }
        else cur += ch;
      }
      if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
      if (!rows.length) return null;
      const headers = rows[0].map(h => h.trim());
      const data = rows.slice(1).filter(r => r.some(c => String(c).trim() !== ''));
      const guess = key => { const ix = headers.findIndex(h => keywords[key].some(k => h.toLowerCase().includes(k))); return ix >= 0 ? ix : -1; };
      const keywords = { category: ['категор', 'category', 'раздел'], name: ['назван', 'блюд', 'name', 'товар'], price: ['цен', 'price', 'стоим'], description: ['описан', 'description'], composition: ['состав', 'ингредиент', 'composition'], weight: ['вес', 'weight', 'грамм', 'объём', 'объем'] };
      const mapping = {}; Object.keys(keywords).forEach(k => mapping[k] = guess(k));
      return { headers, rows: data, mapping };
    }
    function drawMap() {
      const wrap = $('#impMap', body);
      if (!parsed) { wrap.innerHTML = '<p class="err" style="color:var(--danger);font-weight:700">Не удалось разобрать файл</p>'; return; }
      const labels = { category: 'Категория', name: 'Название блюда', price: 'Цена (в валюте заведения)', description: 'Описание', composition: 'Состав', weight: 'Вес/объём' };
      wrap.innerHTML = '<h4 style="margin:16px 0 8px">Сопоставление колонок</h4>' + Object.keys(labels).map(k =>
        '<div class="field"><label>' + labels[k] + '</label><select data-map="' + k + '"><option value="-1">— не импортировать —</option>' +
        parsed.headers.map((hh, ix) => '<option value="' + ix + '"' + (parsed.mapping[k] === ix ? ' selected' : '') + '>' + esc(hh || ('Колонка ' + (ix + 1))) + '</option>').join('') + '</select></div>').join('') +
        '<button class="btn accent" id="impGo" style="margin-top:6px">Показать предпросмотр</button>';
      $$('#impMap [data-map]', wrap).forEach(s => s.onchange = () => parsed.mapping[s.dataset.map] = +s.value);
      $('#impGo', wrap).onclick = drawPreview;
    }
    function buildItems() {
      const m = parsed.mapping;
      const get = (r, k) => m[k] >= 0 ? String(r[m[k]] || '').trim() : '';
      return parsed.rows.map((r, ix) => {
        const priceRaw = parseFloat(get(r, 'price').replace(/\s/g, '').replace(',', '.'));
        const item = { categoryName: get(r, 'category') || 'Без категории', name: get(r, 'name'), price: priceRaw, description: get(r, 'description'), composition: get(r, 'composition'), weight: get(r, 'weight') };
        const errs = [];
        if (!item.name) errs.push('нет названия');
        if (!priceRaw || priceRaw <= 0) errs.push('некорректная цена');
        return { ...item, _row: ix + 2, _errors: errs };
      });
    }
    function drawPreview() {
      const items = buildItems();
      const bad = items.filter(i => i._errors.length).length;
      const cats = [...new Set(items.map(i => i.categoryName))];
      $('#impPreview', body).innerHTML =
        '<h4 style="margin:18px 0 8px">Предпросмотр: ' + items.length + ' строк, категорий: ' + cats.length + (bad ? ', ошибок: ' + bad : '') + '</h4>' +
        '<div style="overflow-x:auto;max-height:320px;overflow-y:auto;border:1px solid var(--cb-line);border-radius:12px"><table class="tbl"><thead><tr><th>Строка</th><th>Категория</th><th>Блюдо</th><th>Цена</th><th>Проблемы</th></tr></thead><tbody>' +
        items.slice(0, 60).map(i => '<tr><td>' + i._row + '</td><td>' + esc(i.categoryName) + '</td><td>' + esc(i.name || '—') + '</td><td>' + (Number.isFinite(i.price) ? i.price : '—') + '</td><td>' + (i._errors.length ? '<span class="badge bad">' + esc(i._errors.join(', ')) + '</span>' : '<span class="badge ok">ок</span>') + '</td></tr>').join('') +
        '</tbody></table></div>' +
        '<p class="muted" style="font-size:13px;margin-top:10px">Существующее меню не затирается: новые категории создаются автоматически, блюда добавляются в конец. Подтвердив импорт, вы не сможете откатить его одной кнопкой.</p>' +
        '<button class="btn accent" id="impConfirm">Импортировать ' + items.filter(i => !i._errors.length).length + ' блюд</button>';
      $('#impConfirm', body).onclick = async () => {
        const okItems = items.filter(i => !i._errors.length).map(i => ({ categoryName: i.categoryName, name: i.name, price: i.price, description: i.description, composition: i.composition, weight: i.weight }));
        try {
          const r = await API.post('/api/venues/' + venue.id + '/import', { categories: cats, items: okItems });
          toast('Импортировано блюд: ' + r.createdItems + ', категорий: ' + r.createdCategories + (r.errors && r.errors.length ? ', ошибок: ' + r.errors.length : ''));
          venue = await fetchVenue(venue.id); renderShell();
        } catch (e) { toast(errText(e), 'err'); }
      };
    }
  }

  /* -------- settings -------- */
  async function secSettings(body) {
    const plan = plans[venue.plan] || {};
    const tzOptions = [[-720,'GMT−12'],[-420,'GMT−7'],[0,'GMT±0'],[60,'GMT+1'],[120,'GMT+2'],[180,'GMT+3 (Москва)'],[240,'GMT+4'],[300,'GMT+5'],[360,'GMT+6'],[420,'GMT+7'],[480,'GMT+8'],[540,'GMT+9'],[600,'GMT+10'],[660,'GMT+11'],[720,'GMT+12']];
    body.innerHTML = head('Настройки заведения') +
      '<div class="card" style="max-width:760px"><form id="setForm">' +
      field('Название', 'stName', venue.name) + field('Тип заведения', 'stType', venue.type, 'Кофейня, бургерная, столовая…') +
      '<div class="field"><label>Описание</label><textarea id="stDesc">' + esc(venue.description || '') + '</textarea></div>' +
      field('Адрес', 'stAddr', venue.address) +
      field('Часы работы (текст для гостя)', 'stHours', venue.hoursText, 'Пн–Пт 09:00–22:00') +
      '<div style="display:grid;grid-template-columns:1fr 1fr;gap:12px"><div class="field"><label>Валюта</label><select id="stCur">' +
      [['RUB','Российский рубль (₽)'],['KZT','Тенге (₸)'],['BYN','Белорусский рубль (Br)'],['USD','Доллар ($)'],['EUR','Евро (€)']].map(([v, l]) => '<option value="' + v + '"' + (venue.currency === v ? ' selected' : '') + '>' + l + '</option>').join('') + '</select></div>' +
      '<div class="field"><label>Часовой пояс заведения</label><select id="stTz">' + tzOptions.map(([v, l]) => '<option value="' + v + '"' + ((venue.tzOffset || 0) === v ? ' selected' : '') + '>' + l + '</option>').join('') + '</select></div></div>' +
      '<div class="field"><label>Режим работы с гостями</label><select id="stMode">' +
      '<option value="menu_only"' + (venue.orderMode === 'menu_only' ? ' selected' : '') + '>Только меню (без заказов)</option>' +
      '<option value="table"' + (venue.orderMode === 'table' ? ' selected' : '') + '>Заказ за столиком (QR на столе)</option>' +
      '<option value="pickup"' + (venue.orderMode === 'pickup' ? ' selected' : '') + '>Заказ на вынос</option></select>' +
      '<span class="hint">' + ((plan.limits && plan.limits.orders) ? 'Заказы включены вашим тарифом.' : 'Заказы доступны на тарифе PRO.') + '</span></div>' +
      '<div class="field"><label>Минимальная сумма заказа (' + esc(venue.currencySymbol || '₽') + ')</label><input id="stMin" type="number" min="0" step="1" value="' + ((venue.minOrderCents || 0) / 100) + '"></div>' +
      toggle('stPublished', 'Меню опубликовано', venue.published, 'Неопубликованное меню не открывается по QR-ссылке') +
      toggle('stOpen', 'Сейчас открыто', venue.openNow !== false, 'Ручной переключатель «открыто/закрыто»') +
      toggle('stShowStop', 'Показывать блюда из стоп-листа', venue.showStoppedItems !== false, 'Выключенные блюда видны гостю с пометкой «Нет в наличии»') +
      toggle('stClosedStop', 'Не принимать заказы, когда закрыто', !!venue.closedStopsOrders) +
      '<button class="btn accent" type="submit">Сохранить настройки</button></form></div>' +
      (venue.myRole === 'owner' ? '<div class="card" style="max-width:760px;margin-top:16px;border-color:#e8b4ac"><h3 style="margin-top:0;color:var(--danger)">Опасная зона</h3><p class="muted">Удаление заведения необратимо: меню, заказы и QR-коды будут удалены.</p><button class="btn danger" id="stDelete">Удалить заведение</button></div>' : '');
    function field(label, id, val, ph) { return '<div class="field"><label>' + label + '</label><input id="' + id + '" value="' + esc(val || '') + '" placeholder="' + esc(ph || '') + '"></div>'; }
    function toggle(id, label, on, hint) { return '<label style="display:flex;gap:12px;align-items:center;padding:10px 0;border-bottom:1px solid var(--cb-line);cursor:pointer"><span class="switch"><input type="checkbox" id="' + id + '" ' + (on ? 'checked' : '') + '><span class="tr"></span></span><span><b style="display:block">' + label + '</b>' + (hint ? '<span class="muted" style="font-size:13px">' + hint + '</span>' : '') + '</span></label>'; }
    $('#setForm', body).onsubmit = async e => {
      e.preventDefault();
      const sym = { RUB: '₽', KZT: '₸', BYN: 'Br', USD: '$', EUR: '€' }[$('#stCur', body).value] || '₽';
      try {
        await API.patch('/api/venues/' + venue.id, {
          name: $('#stName', body).value.trim(), type: $('#stType', body).value.trim(), description: $('#stDesc', body).value,
          address: $('#stAddr', body).value.trim(), hoursText: $('#stHours', body).value.trim(),
          currency: $('#stCur', body).value, currencySymbol: sym, tzOffset: +$('#stTz', body).value,
          orderMode: $('#stMode', body).value, minOrderCents: Math.round((parseFloat($('#stMin', body).value) || 0) * 100),
          published: $('#stPublished', body).checked, openNow: $('#stOpen', body).checked,
          showStoppedItems: $('#stShowStop', body).checked, closedStopsOrders: $('#stClosedStop', body).checked,
        });
        venue = await fetchVenue(venue.id); renderShell(); toast('Настройки сохранены');
      } catch (err) { toast(errText(err), 'err'); }
    };
    const del = $('#stDelete', body);
    if (del) del.onclick = async () => {
      if (await confirmBox('Удалить заведение?', 'Действие нельзя отменить. Меню, заказы и QR будут удалены.', 'Удалить')) {
        await API.del('/api/venues/' + venue.id);
        localStorage.removeItem('mv_venue');
        bootAfterVenueChange();
      }
    };
  }
  async function bootAfterVenueChange() {
    try { window.MVME = await API.get('/api/auth/me'); } catch (e) {}
    navigate('/app');
  }

  function secBilling(body) {
    const cur = plans[venue.plan] || {};
    body.innerHTML = head('Тариф и подписка', 'Конфигурация тарифов задаётся на сервере; оплата подписки в этой сборке не подключена') +
      '<div class="stat-row" style="grid-template-columns:1fr 1fr 1fr">' +
      '<div class="stat"><div class="l">Текущий план заведения</div><div class="v">' + esc((cur.name || venue.plan || '').toUpperCase()) + '</div></div>' +
      '<div class="stat"><div class="l">Заведений по тарифу</div><div class="v">' + ((cur.limits && cur.limits.venues >= 999) ? 'без лимита' : (cur.limits ? cur.limits.venues : '—')) + '</div></div>' +
      '<div class="stat"><div class="l">Заказы</div><div class="v">' + ((cur.limits && cur.limits.orders) ? 'включены' : 'недоступны') + '</div></div></div>' +
      '<div class="ld-plans" style="padding:0">' + Object.values(plans).map(p =>
        '<div class="ld-plan card' + (p.id === venue.plan ? ' hot' : '') + '"><h4>' + esc(p.name) + (p.id === venue.plan ? ' <span class="badge ok">текущий</span>' : '') + '</h4>' +
        '<ul><li>Заведений: ' + (p.limits.venues >= 999 ? 'без лимита' : p.limits.venues) + '</li><li>Столов: ' + p.limits.tables + '</li><li>Сотрудников: ' + (p.limits.staff ? p.limits.staff : 'только владелец') + '</li><li>Заказы: ' + (p.limits.orders ? 'да' : 'нет') + '</li><li>Аналитика: ' + (p.limits.analytics ? 'да' : 'нет') + '</li></ul>' +
        '<ul>' + (p.features || []).slice(0, 4).map(f => '<li>' + esc(f) + '</li>').join('') + '</ul></div>').join('') + '</div>' +
      (venue.myRole === 'owner' ? '<div class="card" style="margin-top:16px"><h3 style="margin-top:0">Сменить план (демо)</h3><p class="muted">В боевой сборке план меняется после оплаты провайдером. Здесь — для демонстрации лимитов.</p><div style="display:flex;gap:10px;flex-wrap:wrap"><select id="billPlan" style="min-height:44px;border:1px solid var(--cb-line);border-radius:10px;padding:0 12px">' + Object.keys(plans).map(k => '<option value="' + k + '"' + (venue.plan === k ? ' selected' : '') + '>' + esc(plans[k].name) + '</option>').join('') + '</select><button class="btn accent sm" id="billSet">Применить</button></div></div>' : '');
    const bs = $('#billSet', body);
    if (bs) bs.onclick = async () => { await API.patch('/api/venues/' + venue.id, { plan: $('#billPlan', body).value }); venue = await fetchVenue(venue.id); renderShell(); renderSection(); toast('План изменён'); };
  }

  return { mount, renderSection, fetchVenue, sections: SECTION_DEFS };
})();
window.MVCab = MVCab;

/* ---------- kitchen screen ---------- */
const MVKitchen = (() => {
  let timer = null, venueId = null;
  async function mount(el) {
    const me = loadMe();
    el.innerHTML = '<div class="spinner"></div>';
    if (!me || !me.venues.length) { el.innerHTML = '<div class="empty"><h2>Нет доступных заведений</h2></div>'; return; }
    venueId = localStorage.getItem('mv_venue') || me.venues[0].id;
    if (!me.venues.some(v => v.id === venueId)) venueId = me.venues[0].id;
    await draw(el);
    clearInterval(timer);
    timer = setInterval(() => { if (!document.hidden) draw(el, true); }, 12000);
    window.addEventListener('beforeunload', () => clearInterval(timer), { once: true });
  }
  async function draw(el, silent) {
    let venue, orders = [];
    try {
      venue = await MVCab.fetchVenue(venueId);
      const r = await API.get('/api/venues/' + venueId + '/orders');
      orders = (r.orders || []).filter(o => ['new','confirmed','cooking','ready'].includes(o.status));
    } catch (e) { if (!silent) el.innerHTML = '<div class="empty">' + esc(errText(e)) + '</div>'; return; }
    const role = venue.myRole;
    const nextFor = o => {
      const n = (ORDER_FLOW_C[o.status] || [])[0];
      if (!n) return null;
      if (role === 'kitchen' && !(o.status === 'cooking' && n === 'ready')) return null;
      return n;
    };
    el.innerHTML = '<div class="cb-main" style="background:var(--cb-bg);min-height:100dvh"><div class="cb-top"><div><h1>Кухня · ' + esc(venue.name) + '</h1><div class="muted">Активные заказы · обновление каждые 12 сек</div></div><div class="sp"></div><a class="btn ghost sm" href="/app">Кабинет</a></div>' +
      (orders.length ? '<div class="kitchen-grid">' + orders.map(o => {
        const mins = Math.max(0, Math.floor((Date.now() - new Date(o.createdAt).getTime()) / 60000));
        const n = nextFor(o);
        return '<div class="k-order"><div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><span class="big">№' + esc(o.number) + '</span><span class="k-status ' + o.status + '">' + ORDER_LABEL[o.status] + '</span><span style="margin-left:auto;opacity:.75">' + mins + ' мин</span></div>' +
          '<div style="margin:10px 0;opacity:.85;font-size:13.5px">' + (o.tableName ? esc(o.tableName) + ' · ' : '') + fmtTime(o.createdAt) + (o.comment ? '<br>«' + esc(o.comment) + '»' : '') + '</div>' +
          o.items.map(li => '<div style="padding:6px 0;border-top:1px solid rgba(255,255,255,.12)"><b>' + esc(li.name) + '</b> × ' + li.qty +
            ((li.modifiers || []).filter(x => x.options && x.options.length).length ? '<div style="font-size:12.5px;opacity:.75">' + li.modifiers.filter(x => x.options && x.options.length).map(x => esc(x.groupTitle) + ': ' + x.options.map(op => esc(op.name)).join(', ')).join('<br>') + '</div>' : '') + '</div>').join('') +
          (n ? '<button class="btn accent" style="width:100%;margin-top:14px" data-knext="' + o.id + '" data-to="' + n + '">→ ' + ORDER_LABEL[n] + '</button>' : '<div class="muted" style="margin-top:12px;font-size:13px">Следующий статус недоступен вашей роли</div>') + '</div>';
      }).join('') + '</div>' : '<div class="empty"><h2>Нет активных заказов</h2><p>Новые заказы появятся здесь автоматически.</p></div>') + '</div>';
    $$('[data-knext]', el).forEach(b => b.onclick = async () => {
      try { await API.post('/api/venues/' + venueId + '/orders/' + b.dataset.knext + '/status', { status: b.dataset.to }); draw(el); }
      catch (e) { toast(errText(e), 'err'); }
    });
  }
  return { mount };
})();
window.MVKitchen = MVKitchen;
