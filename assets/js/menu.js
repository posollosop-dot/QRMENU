/* MENUVERSE public guest menu: themed showcase, dish sheet with modifiers, cart, checkout */
'use strict';
const MVMenu = (() => {
  const FILTERS = [
    { id: 'avail', label: 'Доступно сейчас', test: i => i.availableNow },
    { id: 'popular', label: 'Популярное', test: i => i.popular },
    { id: 'new', label: 'Новинки', test: i => i.isNew },
    { id: 'veg', label: 'Вегетарианское', test: i => (i.tags || []).some(t => /вегетар/i.test(t)) },
    { id: 'nomilk', label: 'Без молока', test: i => (i.tags || []).some(t => /без молока/i.test(t)) },
  ];
  function loadCart(slug) { try { return JSON.parse(localStorage.getItem('mv_cart_' + slug) || '[]'); } catch (e) { return []; } }
  function saveCart(slug, cart) { try { localStorage.setItem('mv_cart_' + slug, JSON.stringify(cart)); } catch (e) {} }
  function lineKey(itemId, sel) {
    const norm = {}; Object.keys(sel || {}).sort().forEach(k => { norm[k] = [...sel[k]].sort(); });
    return itemId + '|' + JSON.stringify(norm);
  }
  function groupValid(g, sel) {
    const n = (sel[g.id] || []).length;
    const min = g.required ? Math.max(1, g.min || 1) : (g.min || 0);
    const max = g.type === 'single' ? 1 : (g.max || 99);
    return n >= min && n <= max;
  }

  function mount(container, data, opts) {
    opts = opts || {};
    const interactive = opts.interactive !== false;
    const venue = data.venue, t = venue.theme || {};
    const tableCode = opts.tableCode || null;
    container.className = 'mv' + (t.font === 'serif' ? ' serif-mode' : '');
    container.style.cssText = '--mv-bg:' + (t.bg || '#f7f2ea') + ';--mv-surface:' + (t.surface || '#fffaf0') +
      ';--mv-accent:' + (t.accent || '#8a5a33') + ';--mv-accent2:' + (t.accent2 || '#5c7a52') +
      ';--mv-text:' + (t.text || '#2b2118') + ';--mv-muted:' + (t.muted || '#7a6a58');
    const cardStyle = t.cardStyle || 'grid';
    const ordersOn = interactive && venue.orderMode !== 'menu_only';
    let cart = interactive ? loadCart(venue.slug) : [];
    let query = '', activeCat = null;
    const activeFilters = new Set();
    const allItems = data.items || [];
    const cats = (data.categories || []).filter(c => allItems.some(i => i.categoryId === c.id));

    if (interactive && !sessionStorage.getItem('mv_ev_' + venue.slug + (tableCode || ''))) {
      sessionStorage.setItem('mv_ev_' + venue.slug + (tableCode || ''), '1');
      trackEvent(venue.id, 'menu_view');
    }

    const initials = name => String(name || '?').trim().split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase();
    const logoHtml = venue.logo
      ? '<img src="' + esc(venue.logo) + '" alt="">'
      : esc(initials(venue.name));

    container.innerHTML =
      (opts.mode === 'preview' ? '<div class="mv-preview-note">Предпросмотр кабинета — оформление обновляется при сохранении</div>' : '') +
      '<div class="mv-cover">' + (venue.cover ? '<img src="' + esc(venue.cover) + '" alt="">' : '') + '</div>' +
      '<div class="mv-head"><div class="mv-logo">' + logoHtml + '</div><div class="mv-title">' +
        '<h1>' + esc(venue.name) + '</h1>' +
        (venue.description ? '<p>' + esc(venue.description) + '</p>' : '') +
        '<div class="mv-meta">' +
          '<span class="badge ' + (data.openNow ? 'ok' : 'bad') + '">' + (data.openNow ? 'Открыто' : 'Закрыто') + (venue.hoursText ? ' · ' + esc(venue.hoursText) : '') + '</span>' +
          (venue.address ? '<span class="badge mut">' + esc(venue.address) + '</span>' : '') +
          (tableCode && data.tableValid ? '<span class="badge dark">Ваш стол: ' + esc(data.tableName || '') + '</span>' : '') +
          (venue.isDemo ? '<span class="badge warn">Демо-заведение</span>' : '') +
        '</div></div></div>' +
      (tableCode && data.tableValid === false ? '<div class="mv-wrap" style="padding-bottom:0"><p class="badge warn" style="margin-top:14px">Код стола устарел или недействителен — меню показано без привязки к столу.</p></div>' : '') +
      '<div class="mv-wrap">' +
        '<div class="mv-tools">' +
          '<div class="mv-search"><input id="mvQ" type="search" placeholder="Поиск блюда или ингредиента…" aria-label="Поиск по меню" value="' + esc(query) + '"></div>' +
          '<nav class="mv-cats" id="mvCats" aria-label="Категории">' +
            cats.map(c => '<button type="button" class="mv-cat" data-cat="' + c.id + '">' + esc(c.name) + '</button>').join('') +
          '</nav>' +
          '<div class="mv-filters" id="mvFilters"></div>' +
        '</div>' +
        '<div id="mvSections"></div>' +
        '<div id="mvEmpty" class="mv-empty" hidden><h3>Ничего не нашлось</h3><p>Попробуйте изменить запрос или сбросить фильтры.</p><button type="button" class="mv-add" id="mvReset" style="max-width:240px;margin-top:10px">Сбросить фильтры</button></div>' +
      '</div>' +
      (ordersOn ? '<button type="button" class="mv-cartbar" id="mvCartBar" hidden><span id="mvCartCount"></span><span id="mvCartTotal"></span></button>' : '');

    const sectionsEl = $('#mvSections', container);
    const filtersEl = $('#mvFilters', container);
    FILTERS.filter(f => allItems.some(f.test)).forEach(f => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'mv-fchip'; b.textContent = f.label; b.dataset.fid = f.id;
      b.onclick = () => { activeFilters.has(f.id) ? activeFilters.delete(f.id) : activeFilters.add(f.id); b.classList.toggle('on'); renderSections(); };
      filtersEl.appendChild(b);
    });

    function filteredItems() {
      let list = allItems;
      activeFilters.forEach(fid => { const f = FILTERS.find(x => x.id === fid); if (f) list = list.filter(f.test); });
      const q = query.trim().toLowerCase();
      if (q) list = list.filter(i => (i.name + ' ' + i.description + ' ' + i.composition + ' ' + (i.tags || []).join(' ')).toLowerCase().includes(q));
      return list;
    }
    function priceHtml(i) {
      let s = '<span class="mv-price">' + fmtMoney(venue, i.price) + '</span>';
      if (i.oldPrice && i.oldPrice > i.price) s += '<span class="mv-old">' + fmtMoney(venue, i.oldPrice) + '</span>';
      return s;
    }
    function cardHtml(i) {
      const img = (i.images && i.images[0]) || '';
      const tags = (i.popular ? '<span class="mv-tag">Хит</span>' : '') + (i.isNew ? '<span class="mv-tag new">Новинка</span>' : '');
      const wt = i.weight || i.volume || '';
      return '<button type="button" class="mv-dish' + (i.availableNow ? '' : ' unavail') + '" data-item="' + i.id + '">' +
        '<span class="ph">' + (img ? '<img src="' + esc(img) + '" alt="' + esc(i.name) + '" loading="lazy">' : '<span class="noimg">' + esc((i.name || '?')[0]) + '</span>') +
        tags + (i.availableNow ? '' : '<span class="mv-stop">Нет в наличии' + (i.stopReason ? ': ' + esc(i.stopReason) : '') + '</span>') + '</span>' +
        '<span class="bd"><span class="mv-dish-name">' + esc(i.name) + '</span>' +
        (i.description ? '<span class="ds">' + esc(i.description) + '</span>' : '') +
        '<span class="ft">' + priceHtml(i) + (wt ? '<span class="mv-wt">' + esc(wt) + '</span>' : '') + '</span></span></button>';
    }
    function renderSections() {
      const list = filteredItems();
      const byCat = new Map();
      list.forEach(i => { if (!byCat.has(i.categoryId)) byCat.set(i.categoryId, []); byCat.get(i.categoryId).push(i); });
      let html = '';
      cats.forEach(c => {
        const items = byCat.get(c.id) || [];
        if (!items.length) return;
        html += '<section class="mv-sec" id="mvsec-' + c.id + '"><h2>' + esc(c.name) + '</h2>' +
          (c.description ? '<p class="desc">' + esc(c.description) + '</p>' : '') +
          '<div class="mv-grid cs-' + cardStyle + '">' + items.map(cardHtml).join('') + '</div></section>';
      });
      sectionsEl.innerHTML = html;
      $('#mvEmpty', container).hidden = !!html;
      $$('.mv-dish', sectionsEl).forEach(el => { el.onclick = () => openDish(el.dataset.item); });
      observeSections();
    }
    let spy = null;
    function observeSections() {
      if (spy) spy.disconnect();
      spy = new IntersectionObserver(entries => {
        entries.forEach(en => {
          if (en.isIntersecting) {
            activeCat = en.target.id.replace('mvsec-', '');
            $$('.mv-cat', container).forEach(p => p.classList.toggle('on', p.dataset.cat === activeCat));
            const pill = $('.mv-cat[data-cat="' + activeCat + '"]', container);
            const bar = $('#mvCats', container);
            if (pill && bar) bar.scrollLeft = Math.max(0, pill.offsetLeft - bar.clientWidth / 2 + pill.clientWidth / 2);
          }
        });
      }, { rootMargin: '-30% 0px -60% 0px' });
      $$('.mv-sec', sectionsEl).forEach(s => spy.observe(s));
    }
    $$('.mv-cat', container).forEach(p => {
      p.onclick = () => {
        const sec = document.getElementById('mvsec-' + p.dataset.cat);
        if (sec) sec.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' });
      };
    });
    let qTimer = null;
    $('#mvQ', container).addEventListener('input', e => {
      clearTimeout(qTimer);
      qTimer = setTimeout(() => { query = e.target.value; renderSections(); }, 160);
    });
    const resetBtn = $('#mvReset', container);
    if (resetBtn) resetBtn.onclick = () => {
      query = ''; activeFilters.clear();
      $('#mvQ', container).value = '';
      $$('.mv-fchip', container).forEach(b => b.classList.remove('on'));
      renderSections();
    };

    /* ----- dish sheet ----- */
    let sheetRoot = null;
    function closeSheet() {
      if (!sheetRoot) return;
      const root = sheetRoot; sheetRoot = null;
      $('.mv-sheet-bg', root).classList.remove('in');
      const sh = $('.mv-sheet', root); if (sh) sh.classList.remove('in');
      setTimeout(() => root.remove(), reducedMotion() ? 10 : 300);
      document.body.style.overflow = '';
    }
    function openSheet(html) {
      closeSheet();
      sheetRoot = document.createElement('div');
      sheetRoot.innerHTML = '<div class="mv-sheet-bg"></div><div class="mv-sheet" role="dialog" aria-modal="true">' + html + '</div>';
      container.appendChild(sheetRoot);
      document.body.style.overflow = 'hidden';
      requestAnimationFrame(() => requestAnimationFrame(() => {
        $('.mv-sheet-bg', sheetRoot).classList.add('in');
        $('.mv-sheet', sheetRoot).classList.add('in');
      }));
      $('.mv-sheet-bg', sheetRoot).onclick = closeSheet;
      const x = $('.mv-x', sheetRoot); if (x) x.onclick = closeSheet;
      const keyh = e => { if (e.key === 'Escape') { document.removeEventListener('keydown', keyh, true); closeSheet(); } };
      document.addEventListener('keydown', keyh, true);
      return $('.mv-sheet', sheetRoot);
    }
    function openDish(itemId) {
      const item = allItems.find(i => i.id === itemId); if (!item) return;
      if (interactive) trackEvent(venue.id, 'item_view', item.id);
      const sel = {};
      (item.modifierGroups || []).forEach(g => { sel[g.id] = g.type === 'single' && g.options.length ? [g.options[0].id] : []; });
      let qty = 1, curImg = 0;
      const specs = [item.weight, item.volume, item.kcal ? item.kcal + ' ккал' : '', item.prepTime ? '≈ ' + item.prepTime : ''].filter(Boolean);
      const groupsHtml = (item.modifierGroups || []).map(g => {
        const hint = g.required ? 'обязательно выбрать' : 'по желанию';
        const range = g.type === 'single' ? '' : ' · до ' + (g.max || 99);
        return '<div class="mv-group" data-gid="' + g.id + '"><div class="gt">' + esc(g.title) + (g.required ? ' *' : '') + '</div><div class="gh">' + hint + range + '</div>' +
          g.options.map(o => '<button type="button" class="mv-opt ' + (g.type === 'single' ? 'single' : 'multi') + '" data-gid="' + g.id + '" data-oid="' + o.id + '"' + (o.available === false ? ' disabled style="opacity:.45"' : '') + '><span class="nm">' + esc(o.name) + '</span>' +
            (o.priceDelta ? '<span class="pr">+' + fmtMoney(venue, o.priceDelta) + '</span>' : '') + '<span class="mk"></span></button>').join('') + '</div>';
      }).join('');
      const sheet = openSheet(
        '<button type="button" class="mv-x" aria-label="Закрыть">✕</button>' +
        '<div class="ph">' + (item.images && item.images[0] ? '<img id="mvSheetImg" src="' + esc(item.images[0]) + '" alt="' + esc(item.name) + '">' : '') + '</div>' +
        ((item.images || []).length > 1 ? '<div style="display:flex;gap:8px;padding:10px 20px 0">' + item.images.map((src, ix) => '<button type="button" class="mv-opt" style="width:56px;height:56px;padding:2px" data-thumb="' + ix + '"><img src="' + esc(src) + '" alt="" style="width:100%;height:100%;object-fit:cover;border-radius:9px"></button>').join('') + '</div>' : '') +
        '<div class="in2"><h3>' + esc(item.name) + '</h3>' +
        '<div>' + priceHtml(item) + '</div>' +
        (item.description ? '<p style="color:var(--mv-muted);line-height:1.55;margin:10px 0 0">' + esc(item.description) + '</p>' : '') +
        (specs.length ? '<div class="specs">' + specs.map(s => '<span>' + esc(s) + '</span>').join('') + '</div>' : '') +
        (item.composition ? '<p style="margin:8px 0 0"><b>Состав:</b> ' + esc(item.composition) + '</p>' : '') +
        (item.allergens ? '<p class="badge warn" style="margin-top:10px">Аллергены: ' + esc(item.allergens) + '</p>' : '') +
        groupsHtml +
        '<p id="mvSheetErr" style="color:#c0392b;font-weight:700;margin:12px 0 0" hidden></p>' +
        '</div>' +
        '<div class="mv-sheet-ft"><span class="qty"><button type="button" id="mvMinus" aria-label="Уменьшить">−</button><span class="qv" id="mvQty">1</span><button type="button" id="mvPlus" aria-label="Увеличить">+</button></span>' +
        '<button type="button" class="mv-add" id="mvAdd">' + (item.availableNow ? 'В корзину' : 'Нет в наличии') + '</button></div>');
      function calcUnit() {
        let sum = item.price;
        (item.modifierGroups || []).forEach(g => (sel[g.id] || []).forEach(oid => { const o = g.options.find(x => x.id === oid); if (o) sum += o.priceDelta || 0; }));
        return sum;
      }
      function refreshSheet() {
        $$('.mv-opt[data-oid]', sheet).forEach(b => {
          const on = (sel[b.dataset.gid] || []).includes(b.dataset.oid);
          b.classList.toggle('sel', on);
          $('.mk', b).textContent = on ? '✓' : '';
        });
        const valid = (item.modifierGroups || []).every(g => groupValid(g, sel));
        const addBtn = $('#mvAdd', sheet);
        addBtn.disabled = !item.availableNow || !valid;
        addBtn.textContent = !item.availableNow ? 'Нет в наличии' : 'В корзину · ' + fmtMoney(venue, calcUnit() * qty);
        $('#mvQty', sheet).textContent = qty;
      }
      $$('.mv-opt[data-oid]', sheet).forEach(b => {
        b.onclick = () => {
          const g = (item.modifierGroups || []).find(x => x.id === b.dataset.gid); if (!g) return;
          const oid = b.dataset.oid;
          if (g.type === 'single') sel[g.id] = [oid];
          else {
            const arr = sel[g.id] || (sel[g.id] = []);
            const ix = arr.indexOf(oid);
            if (ix >= 0) arr.splice(ix, 1);
            else { if (arr.length >= (g.max || 99)) { toast('В группе «' + g.title + '» можно выбрать не более ' + g.max); return; } arr.push(oid); }
          }
          $('#mvSheetErr', sheet).hidden = true;
          refreshSheet();
        };
      });
      $$('[data-thumb]', sheet).forEach(b => { b.onclick = () => { curImg = +b.dataset.thumb; const im = $('#mvSheetImg', sheet); if (im) im.src = item.images[curImg]; }; });
      $('#mvMinus', sheet).onclick = () => { qty = Math.max(1, qty - 1); refreshSheet(); };
      $('#mvPlus', sheet).onclick = () => { qty = Math.min(99, qty + 1); refreshSheet(); };
      refreshSheet();
      $('#mvAdd', sheet).onclick = () => {
        if (!ordersOn) { toast('В этом заведении онлайн-заказ не включён'); return; }
        const key = lineKey(item.id, sel);
        const ex = cart.find(l => l.key === key);
        const modsText = (item.modifierGroups || []).map(g => ({ gt: g.title, opts: (sel[g.id] || []).map(oid => (g.options.find(o => o.id === oid) || {}).name).filter(Boolean) })).filter(x => x.opts.length);
        if (ex) ex.qty = Math.min(99, ex.qty + qty);
        else cart.push({ key, itemId: item.id, name: item.name, img: (item.images || [])[0] || '', unitPrice: calcUnit(), qty, sel: JSON.parse(JSON.stringify(sel)), modsText });
        saveCart(venue.slug, cart);
        trackEvent(venue.id, 'add_to_cart', item.id);
        updateCartBar();
        closeSheet();
        toast(item.name + ' — в корзине');
      };
    }

    /* ----- cart ----- */
    function cartTotals() { return { count: cart.reduce((s, l) => s + l.qty, 0), total: cart.reduce((s, l) => s + l.unitPrice * l.qty, 0) }; }
    function updateCartBar() {
      const bar = $('#mvCartBar', container); if (!bar) return;
      const t = cartTotals();
      bar.hidden = t.count === 0;
      const word = t.count % 10 === 1 && t.count % 100 !== 11 ? 'товар' : (t.count % 10 >= 2 && t.count % 10 <= 4 && (t.count % 100 < 10 || t.count % 100 >= 20) ? 'товара' : 'товаров');
      $('#mvCartCount', container).textContent = t.count + ' ' + word;
      $('#mvCartTotal', container).textContent = fmtMoney(venue, t.total);
    }
    const cartBar = $('#mvCartBar', container);
    if (cartBar) cartBar.onclick = openCart;
    function openCart() {
      const sheet = openSheet('<button type="button" class="mv-x" aria-label="Закрыть">✕</button><div class="in2" id="mvCartBody" style="padding-top:26px"></div>');
      renderCartStep(sheet);
    }
    function renderCartStep(sheet) {
      const body = $('#mvCartBody', sheet); if (!body) return;
      const t = cartTotals();
      if (!cart.length) { body.innerHTML = '<h3>Корзина пуста</h3><p style="color:var(--mv-muted)">Добавьте блюда из меню.</p>'; return; }
      body.innerHTML = '<h3>Ваш заказ</h3>' + cart.map((l, ix) =>
        '<div class="mv-cartline">' + (l.img ? '<img src="' + esc(l.img) + '" alt="">' : '') +
        '<div style="flex:1;min-width:0"><div style="font-weight:700">' + esc(l.name) + '</div>' +
        (l.modsText && l.modsText.length ? '<div style="color:var(--mv-muted);font-size:12.5px;line-height:1.4">' + l.modsText.map(m => esc(m.gt) + ': ' + m.opts.map(esc).join(', ')).join('<br>') + '</div>' : '') +
        '<div style="color:var(--mv-muted);font-size:13px;margin-top:2px">' + fmtMoney(venue, l.unitPrice) + ' × ' + l.qty + '</div></div>' +
        '<span class="qty"><button type="button" data-dec="' + ix + '" aria-label="Уменьшить">−</button><span class="qv">' + l.qty + '</span><button type="button" data-inc="' + ix + '" aria-label="Увеличить">+</button></span>' +
        '<button type="button" data-del="' + ix + '" aria-label="Удалить" style="border:none;background:none;font-size:18px;cursor:pointer;color:var(--mv-accent);min-width:40px;min-height:40px">✕</button></div>').join('') +
        '<div style="display:flex;justify-content:space-between;align-items:center;margin:16px 0 4px"><b style="font-size:17px">Итого</b><b style="font-size:19px;color:var(--mv-accent)">' + fmtMoney(venue, t.total) + '</b></div>' +
        (venue.minOrderCents > 0 && t.total < venue.minOrderCents ? '<p class="badge warn">Минимальный заказ: ' + fmtMoney(venue, venue.minOrderCents) + '</p>' : '') +
        '<button type="button" class="mv-add" id="mvToCheckout" style="width:100%;margin-top:14px"' + (venue.minOrderCents > 0 && t.total < venue.minOrderCents ? ' disabled' : '') + '>Оформить заказ</button>';
      $$('[data-inc]', body).forEach(b => b.onclick = () => { cart[+b.dataset.inc].qty = Math.min(99, cart[+b.dataset.inc].qty + 1); saveCart(venue.slug, cart); updateCartBar(); renderCartStep(sheet); });
      $$('[data-dec]', body).forEach(b => b.onclick = () => { const l = cart[+b.dataset.dec]; l.qty -= 1; if (l.qty <= 0) cart.splice(+b.dataset.dec, 1); saveCart(venue.slug, cart); updateCartBar(); renderCartStep(sheet); });
      $$('[data-del]', body).forEach(b => b.onclick = () => { cart.splice(+b.dataset.del, 1); saveCart(venue.slug, cart); updateCartBar(); renderCartStep(sheet); });
      const co = $('#mvToCheckout', body); if (co) co.onclick = () => renderCheckoutStep(sheet);
    }
    function renderCheckoutStep(sheet) {
      const body = $('#mvCartBody', sheet); if (!body) return;
      const t = cartTotals();
      const isPickup = venue.orderMode === 'pickup';
      body.innerHTML = '<h3>' + (isPickup ? 'Заказ на вынос' : 'Заказ за столиком') + '</h3>' +
        (venue.orderMode === 'table'
          ? '<p class="badge dark" style="margin-bottom:14px">' + (data.tableValid ? 'Стол: ' + esc(data.tableName || '') : 'Стол не определён (заказ без привязки)') + '</p>'
          : '') +
        (isPickup
          ? '<div class="field"><label for="mvName">Ваше имя</label><input id="mvName" autocomplete="name" placeholder="Как к вам обращаться"></div>' +
            '<div class="field"><label for="mvPhone">Телефон</label><input id="mvPhone" autocomplete="tel" inputmode="tel" placeholder="+7 ___ ___-__-__"></div>'
          : '<p style="color:var(--mv-muted);line-height:1.5">Подтверждение покажет персонал заведения. Телефон не нужен.</p>') +
        '<div class="field"><label for="mvComment">Комментарий к заказу</label><textarea id="mvComment" placeholder="Пожелания, аллергены, время подачи…"></textarea></div>' +
        '<p id="mvCoErr" style="color:#c0392b;font-weight:700" hidden></p>' +
        '<button type="button" class="mv-add" id="mvSubmit" style="width:100%">Отправить заказ · ' + fmtMoney(venue, t.total) + '</button>' +
        '<button type="button" class="chip" id="mvBackCart" style="margin-top:12px">← Корзина</button>';
      $('#mvBackCart', body).onclick = () => renderCartStep(sheet);
      $('#mvSubmit', body).onclick = async () => {
        const errEl = $('#mvCoErr', body);
        const customer = isPickup ? { name: $('#mvName', body).value.trim(), phone: $('#mvPhone', body).value.trim() } : { name: '', phone: '' };
        if (isPickup && customer.name.length < 2) { errEl.textContent = 'Укажите имя для заказа'; errEl.hidden = false; return; }
        if (isPickup && customer.phone.replace(/\D/g, '').length < 10) { errEl.textContent = 'Проверьте номер телефона'; errEl.hidden = false; return; }
        const btn = $('#mvSubmit', body); btn.disabled = true; btn.textContent = 'Отправляем…';
        const payload = {
          slug: venue.slug, tableCode: tableCode || null, customer,
          comment: $('#mvComment', body).value.trim(),
          items: cart.map(l => ({ itemId: l.itemId, qty: l.qty, modifiers: l.sel })),
          clientToken: 'ct_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10),
          sessionId: sessionId(),
        };
        try {
          const r = await API.post('/api/orders', payload);
          cart = []; saveCart(venue.slug, cart); updateCartBar();
          body.innerHTML = '<div class="mv-success"><div class="ok">✓</div><h3>Заказ №' + esc(r.order.number) + ' принят</h3>' +
            '<p style="color:var(--mv-muted);line-height:1.55">' + (isPickup
              ? 'Мы готовим ваш заказ. Номер заказа понадобится при получении.'
              : 'Персонал получил заказ. Номер заказа: <b>№' + esc(r.order.number) + '</b>. Подача — к вашему столу.') + '</p>' +
            '<button type="button" class="mv-add" id="mvDone" style="max-width:280px;margin-top:14px">Вернуться к меню</button></div>';
          $('#mvDone', body).onclick = closeSheet;
        } catch (e) {
          btn.disabled = false; btn.textContent = 'Отправить заказ · ' + fmtMoney(venue, t.total);
          errEl.textContent = errText(e); errEl.hidden = false;
        }
      };
    }

    renderSections();
    updateCartBar();
    return { refresh: renderSections };
  }
  return { mount };
})();
window.MVMenu = MVMenu;
