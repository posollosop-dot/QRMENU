/* MENUVERSE SPA router: landing, auth, onboarding wizard, cabinet, public menu, kitchen, QR print */
'use strict';
const appEl = () => $('#app');
async function ensureMe() {
  if (window.MVME) return window.MVME;
  try { window.MVME = await API.get('/api/auth/me'); return window.MVME; }
  catch (e) { window.MVME = null; return null; }
}
function route() {
  const p = location.pathname;
  if (p.startsWith('/m/')) return renderPublic(decodeURIComponent(p.slice(3).split('/')[0]));
  if (p === '/print/qr') return renderPrint();
  if (p === '/login') return renderAuth('login');
  if (p === '/register') return renderAuth('register');
  if (p === '/onboarding') return renderWizard();
  if (p === '/app/kitchen') return renderKitchen();
  if (p === '/app' || p.startsWith('/app/')) return renderCabinet(p.split('/')[2]);
  return renderLanding();
}
window.addEventListener('popstate', route);
document.addEventListener('click', e => {
  const a = e.target.closest && e.target.closest('a[data-nav]');
  if (a) { e.preventDefault(); navigate(a.getAttribute('href')); }
});

/* ---------- landing ---------- */
async function renderLanding() {
  const me = await ensureMe();
  let plans = {};
  try { plans = (await API.get('/api/plans')).plans || {}; } catch (e) {}
  document.title = 'MENUVERSE — цифровые меню для кафе и ресторанов по QR-коду';
  appEl().innerHTML =
    '<div class="ld"><header class="ld-nav"><span class="ld-logo">MENU<em>VERSE</em></span>' +
    '<nav><a href="#demos">Демо</a><a href="#features">Возможности</a><a href="#plans">Тарифы</a></nav>' +
    (me ? '<a class="btn accent sm" href="/app" data-nav>Открыть кабинет</a>' : '<a class="btn ghost sm" href="/login" data-nav>Войти</a><a class="btn accent sm" href="/register" data-nav>Создать меню</a>') +
    '</header>' +
    '<section class="ld-hero"><div><h1>Меню, которое <em>обновляется</em> за минуту</h1>' +
    '<p>Цифровая витрина вашего заведения по QR-коду: блюда с фотографиями и составом, стоп-лист, заказы за столиком и на вынос. Без конструкторов PDF и устаревших меню.</p>' +
    '<div class="ld-cta"><a class="btn accent" href="/register" data-nav>Создать своё меню</a><a class="btn ghost" href="#demos">Смотреть демо</a></div>' +
    '<p style="margin-top:16px;font-size:13.5px">Гость сканирует QR и сразу видит меню — без регистрации и приложений.</p></div>' +
    '<div class="ld-demo-card"><img src="/assets/demo/bl-cover.jpg" alt="BURGER LAB — демо-меню"><div class="body"><h3>BURGER LAB</h3><p style="color:var(--ld-muted);margin:0 0 12px">Тёмная витрина бургерной · заказы за столиком</p><a class="btn sm accent" href="/m/burger-lab" data-nav>Открыть меню</a></div></div></section>' +
    '<section class="ld-demos" id="demos">' +
    demoCard('BURGER LAB', 'Бургеры, комбо и заказы за столом по QR на столе', '/assets/demo/bl-double.jpg', '/m/burger-lab', 'burger@menuverse.demo') +
    demoCard('MELLOW COFFEE', 'Светлая редакционная кофейня · заказы на вынос', '/assets/demo/mc-latte.jpg', '/m/mellow-coffee', 'coffee@menuverse.demo') +
    '</section>' +
    '<section class="ld-sec" id="features"><h2>Витрина для гостя. Рабочий кабинет для вас</h2><p class="sub">Единая система данных: изменили цену или выключили блюдо в стоп-лист — гость сразу видит актуальное меню.</p>' +
    '<div class="ld-feats">' +
    feat('QR-коды столов и зала', 'Персональный код на каждый стол, заменяемый в один клик, плюс общий код и печатные шаблоны A4, A5, карточки и стикеры.') +
    feat('Модификаторы как в жизни', 'Размер, молоко, сиропы, добавки и соусы с лимитами выбора. Цена честно пересчитывается на сервере.') +
    feat('Стоп-лист за секунды', 'Закончился ингредиент — отключили позиции одной кнопкой с причиной. История действий сохраняется.') +
    feat('Заказы и кухня', 'Режимы «только меню», «за столом» и «на вынос». Статусы ведёт сервер, кухонный экран обновляется сам.') +
    feat('Аналитика без выдумок', 'Просмотры, корзины, заказы и выручка — только из реальных событий вашего меню.') +
    feat('Роли и несколько заведений', 'Владелец, администратор, кухня и контент-менеджер с серверными правами. Переключение заведений без повторного входа.') +
    '</div></section>' +
    '<section class="ld-sec" id="plans"><h2>Тарифы</h2><p class="sub">Начните с бесплатного базового меню. Лимиты задаются конфигурацией платформы.</p>' +
    '<div class="ld-plans">' + Object.values(plans).map(p =>
      '<div class="ld-plan' + (p.id === 'business' ? ' hot' : '') + '"><h4>' + esc(p.name) + '</h4><div class="muted" style="color:var(--ld-muted);font-size:13.5px">' +
      'Заведений: ' + (p.limits.venues >= 999 ? 'без лимита' : p.limits.venues) + ' · Заказы: ' + (p.limits.orders ? 'да' : 'нет') + '</div><ul>' +
      (p.features || []).map(f => '<li>' + esc(f) + '</li>').join('') + '</ul></div>').join('') + '</div></section>' +
    '<footer class="ld-foot">MENUVERSE · демо-среда: BURGER LAB и MELLOW COFFEE — демонстрационные заведения с реальными фотографиями блюд.</footer></div>';
  function demoCard(name, desc, img, href, email) {
    return '<div class="ld-demo-card"><img src="' + img + '" alt="' + esc(name) + '"><div class="body"><h3>' + esc(name) + '</h3><p style="color:var(--ld-muted);margin:0 0 12px">' + esc(desc) + '</p>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap"><a class="btn sm accent" href="' + href + '" data-nav>Открыть меню</a>' +
      '<button class="btn sm ghost" data-demo-login="' + email + '">Войти в демо-кабинет</button></div></div></div>';
  }
  function feat(t, d) { return '<div class="ld-feat"><h4>' + esc(t) + '</h4><p>' + esc(d) + '</p></div>'; }
  $$('[data-demo-login]', appEl()).forEach(b => b.onclick = () => { sessionStorage.setItem('mv_prefill_email', b.dataset.demoLogin); navigate('/login'); });
}

/* ---------- auth ---------- */
function renderAuth(mode) {
  const isLogin = mode === 'login';
  document.title = (isLogin ? 'Вход' : 'Регистрация') + ' — MENUVERSE';
  const prefill = sessionStorage.getItem('mv_prefill_email') || '';
  appEl().innerHTML = '<div class="auth-wrap"><div class="auth-card">' +
    '<h1>' + (isLogin ? 'Вход в кабинет' : 'Создать аккаунт') + '</h1>' +
    '<p class="sub">' + (isLogin ? 'Управляйте меню, стоп-листом и заказами своего заведения.' : 'Первое меню можно собрать за несколько минут в мастере после регистрации.') + '</p>' +
    '<form id="authForm">' +
    (isLogin ? '' : '<div class="field"><label>Ваше имя</label><input id="auName" autocomplete="name" placeholder="Как обращаться"></div>') +
    '<div class="field"><label>Email</label><input id="auEmail" type="email" autocomplete="email" value="' + esc(prefill) + '" placeholder="you@cafe.ru" required></div>' +
    '<div class="field"><label>Пароль</label><input id="auPw" type="password" autocomplete="' + (isLogin ? 'current-password' : 'new-password') + '" placeholder="Минимум 6 символов" required></div>' +
    '<p id="auErr" style="color:var(--danger);font-weight:700" hidden></p>' +
    '<button class="btn accent" type="submit" style="width:100%" id="auBtn">' + (isLogin ? 'Войти' : 'Зарегистрироваться и создать меню') + '</button></form>' +
    '<p style="margin-top:14px;text-align:center" class="muted">' + (isLogin
      ? 'Нет аккаунта? <a href="/register" data-nav>Зарегистрироваться</a>'
      : 'Уже есть аккаунт? <a href="/login" data-nav>Войти</a>') + '</p>' +
    (isLogin ? '<div class="demo-creds"><b>Демо-доступ (пароль у всех: demo1234)</b>' +
      [['BURGER LAB — владелец', 'burger@menuverse.demo'], ['BURGER LAB — кухня', 'kitchen@menuverse.demo'], ['MELLOW COFFEE — владелец', 'coffee@menuverse.demo']].map(([l, em]) =>
        '<div style="margin-top:6px">' + l + ': <code>' + em + '</code> <button type="button" class="chip sm" data-fill="' + em + '" style="min-height:30px;padding:4px 10px">Заполнить</button></div>').join('') + '</div>' : '') +
    '</div></div>';
  $$('[data-fill]', appEl()).forEach(b => b.onclick = () => { $('#auEmail').value = b.dataset.fill; $('#auPw').focus(); });
  $('#authForm').onsubmit = async e => {
    e.preventDefault();
    const btn = $('#auBtn'); btn.disabled = true;
    const errEl = $('#auErr'); errEl.hidden = true;
    try {
      if (isLogin) await API.post('/api/auth/login', { email: $('#auEmail').value.trim(), password: $('#auPw').value });
      else await API.post('/api/auth/register', { name: $('#auName').value.trim(), email: $('#auEmail').value.trim(), password: $('#auPw').value });
      window.MVME = null;
      sessionStorage.removeItem('mv_prefill_email');
      navigate(isLogin ? '/app' : '/onboarding');
    } catch (err) {
      btn.disabled = false;
      errEl.textContent = errText(err); errEl.hidden = false;
    }
  };
}

/* ---------- guards ---------- */
async function renderCabinet(sect) {
  const me = await ensureMe();
  if (!me) { navigate('/login'); return; }
  MVCab.mount(appEl(), sect || 'overview');
}
async function renderKitchen() {
  const me = await ensureMe();
  if (!me) { navigate('/login'); return; }
  MVKitchen.mount(appEl());
}
async function renderPublic(slug) {
  const tc = new URLSearchParams(location.search).get('table');
  let data;
  try { data = await API.get('/api/public/' + encodeURIComponent(slug) + (tc ? '?table=' + encodeURIComponent(tc) : '')); }
  catch (e) {
    document.title = 'Меню не найдено — MENUVERSE';
    appEl().innerHTML = '<div class="auth-wrap"><div class="auth-card" style="text-align:center"><h1>Меню недоступно</h1><p class="sub">Заведение не найдено или меню ещё не опубликовано.</p><a class="btn accent" href="/" data-nav>На главную</a></div></div>';
    return;
  }
  document.title = data.venue.name + ' — меню | MENUVERSE';
  const el = document.createElement('div');
  appEl().innerHTML = ''; appEl().appendChild(el);
  MVMenu.mount(el, data, { interactive: true, tableCode: tc });
  window.scrollTo(0, 0);
}

/* ---------- onboarding wizard ---------- */
async function renderWizard() {
  const me = await ensureMe();
  if (!me) { navigate('/login'); return; }
  document.title = 'Создание меню — MENUVERSE';
  const TZ = [[-720,'GMT−12'],[-420,'GMT−7'],[0,'GMT±0'],[60,'GMT+1'],[120,'GMT+2'],[180,'GMT+3 (Москва)'],[240,'GMT+4'],[300,'GMT+5'],[360,'GMT+6'],[420,'GMT+7'],[480,'GMT+8'],[540,'GMT+9'],[600,'GMT+10'],[660,'GMT+11'],[720,'GMT+12']];
  let draft = {};
  try { draft = JSON.parse(localStorage.getItem('mv_wizard') || '{}'); } catch (e) {}
  let step = draft.step || 0;
  const saveDraft = () => localStorage.setItem('mv_wizard', JSON.stringify({ ...draft, step }));
  const STEPS = ['Заведение', 'Детали', 'Категории', 'Блюда', 'Дизайн', 'Предпросмотр', 'Публикация', 'QR-код'];
  appEl().innerHTML = '<div class="cb-main" style="background:var(--cb-bg);min-height:100dvh"><div style="max-width:860px;margin:0 auto">' +
    '<div class="cb-top"><div><h1>Создание меню</h1><div class="muted">Шаги сохраняются автоматически — можно вернуться позже.</div></div><div class="sp"></div><a class="btn ghost sm" href="/app" data-nav>В кабинет</a></div>' +
    '<div id="wzBody"></div></div></div>';
  const body = $('#wzBody');

  function shell(inner, onNext, nextLabel) {
    body.innerHTML = '<div class="steps">' + STEPS.map((s, i) => '<div class="step-dot' + (i === step ? ' on' : '') + '">' + (i + 1) + '. ' + esc(s) + '</div>').join('') + '</div>' +
      '<div class="card">' + inner + '</div>' +
      '<div style="display:flex;gap:10px;justify-content:space-between;margin-top:18px">' +
      (step > 0 ? '<button class="btn ghost" id="wzBack">Назад</button>' : '<span></span>') +
      (nextLabel !== false ? '<button class="btn accent" id="wzNext">' + esc(nextLabel || 'Далее') + '</button>' : '<span></span>') + '</div>';
    const back = $('#wzBack', body); if (back) back.onclick = () => { step = Math.max(0, step - 1); saveDraft(); draw(); };
    const nx = $('#wzNext', body); if (nx && onNext) nx.onclick = onNext;
    return body;
  }
  function field(label, id, val, ph) { return '<div class="field"><label>' + label + '</label><input id="' + id + '" value="' + esc(val || '') + '" placeholder="' + esc(ph || '') + '"></div>'; }
  const api = (m, p, b) => m === 'POST' ? API.post(p, b) : m === 'DELETE' ? API.del(p) : API.patch(p, b);

  async function draw() {
    saveDraft();
    if (step === 0) {
      shell('<h2 style="margin-top:0">Название и тип заведения</h2>' +
        field('Название *', 'wzName', draft.name, 'Например, BURGER LAB') +
        '<div class="field"><label>Тип</label><select id="wzType">' + ['Кофейня','Кафе','Ресторан','Бургерная','Пиццерия','Бар','Столовая','Пекарня','Шаурмичная','Фудтрак','Другое'].map(t => '<option' + (draft.type === t ? ' selected' : '') + '>' + t + '</option>').join('') + '</select></div>' +
        field('Логотип (URL, необязательно)', 'wzLogo', draft.logo, 'https://…') +
        field('Обложка (URL, необязательно)', 'wzCover', draft.cover, 'https://…'), async () => {
        const name = $('#wzName', body).value.trim();
        if (name.length < 2) { toast('Укажите название заведения', 'err'); return; }
        draft = { ...draft, name, type: $('#wzType', body).value, logo: $('#wzLogo', body).value.trim(), cover: $('#wzCover', body).value.trim() };
        if (!draft.venueId) {
          const r = await API.post('/api/venues', { name: draft.name, type: draft.type, logo: draft.logo, cover: draft.cover });
          draft.venueId = r.venue.id;
          localStorage.setItem('mv_venue', draft.venueId);
          window.MVME = await API.get('/api/auth/me').catch(() => window.MVME);
        } else {
          await API.patch('/api/venues/' + draft.venueId, { name: draft.name, type: draft.type, logo: draft.logo, cover: draft.cover });
        }
        step = 1; saveDraft(); draw();
      }, 'Создать заведение');
    } else if (step === 1) {
      shell('<h2 style="margin-top:0">Детали</h2>' + field('Описание', 'wzDesc', draft.description, 'Пара слов о вашем заведении') +
        field('Адрес', 'wzAddr', draft.address, 'Город, улица, дом') +
        '<div style="display:grid;grid-template-columns:1fr 1fr;gap:12px"><div class="field"><label>Валюта</label><select id="wzCur">' +
        [['RUB','Российский рубль (₽)'],['KZT','Тенге (₸)'],['BYN','Белорусский рубль (Br)'],['USD','Доллар ($)'],['EUR','Евро (€)']].map(([v, l]) => '<option value="' + v + '"' + (draft.currency === v ? ' selected' : '') + '>' + l + '</option>').join('') + '</select></div>' +
        '<div class="field"><label>Часовой пояс</label><select id="wzTz">' + TZ.map(([v, l]) => '<option value="' + v + '"' + ((draft.tzOffset || 180) === v ? ' selected' : '') + '>' + l + '</option>').join('') + '</select></div></div>', async () => {
        draft.description = $('#wzDesc', body).value; draft.address = $('#wzAddr', body).value;
        const cur = $('#wzCur', body).value, sym = { RUB: '₽', KZT: '₸', BYN: 'Br', USD: '$', EUR: '€' }[cur] || '₽';
        draft.currency = cur; draft.tzOffset = +$('#wzTz', body).value;
        await API.patch('/api/venues/' + draft.venueId, { description: draft.description, address: draft.address, currency: cur, currencySymbol: sym, tzOffset: draft.tzOffset });
        step = 2; saveDraft(); draw();
      });
    } else if (step === 2) {
      const cats = (await API.get('/api/venues/' + draft.venueId + '/categories')).categories || [];
      shell('<h2 style="margin-top:0">Категории меню</h2><p class="muted">Например: Кофе, Бургеры, Десерты. Можно пропустить и добавить позже в кабинете.</p>' +
        '<div id="wzCats">' + cats.map(c => '<span class="cat-item">' + esc(c.name) + '</span>').join('') + '</div>' +
        '<div style="display:flex;gap:10px;margin-top:14px;flex-wrap:wrap"><input id="wzCatName" placeholder="Новая категория" style="flex:1;min-width:180px;min-height:44px;border:1px solid var(--cb-line);border-radius:10px;padding:0 12px"><button class="btn sm" id="wzCatAdd" type="button">Добавить</button></div>',
        async () => { step = 3; saveDraft(); draw(); }, 'Далее');
      const inp = $('#wzCatName', body);
      const add = async () => { const n = inp.value.trim(); if (!n) return; await API.post('/api/venues/' + draft.venueId + '/categories', { name: n }); draw(); };
      $('#wzCatAdd', body).onclick = add;
      inp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); add(); } };
    } else if (step === 3) {
      const cats = (await API.get('/api/venues/' + draft.venueId + '/categories')).categories || [];
      const items = (await API.get('/api/venues/' + draft.venueId + '/items')).items || [];
      shell('<h2 style="margin-top:0">Первые блюда</h2><p class="muted">Название и цену можно дополнить позже в кабинете. Фото и состав добавляются там же.</p>' +
        (items.length ? '<div style="margin-bottom:12px">' + items.map(i => '<div style="padding:7px 0;border-bottom:1px solid var(--cb-line)"><b>' + esc(i.name) + '</b> <span class="muted">· ' + fmtMoney({}, i.price) + '</span></div>').join('') + '</div>' : '<p class="muted">Пока пусто — добавьте первое блюдо ниже или пропустите шаг.</p>') +
        '<div class="field"><label>Категория</label><select id="wzItemCat">' + cats.map(c => '<option value="' + c.id + '">' + esc(c.name) + '</option>').join('') + '</select></div>' +
        '<div style="display:grid;grid-template-columns:2fr 1fr;gap:12px"><div class="field"><label>Блюдо</label><input id="wzItemName" placeholder="Например, Латте"></div><div class="field"><label>Цена</label><input id="wzItemPrice" type="number" min="0" step="0.01" placeholder="290"></div></div>' +
        '<button class="btn sm" type="button" id="wzItemAdd">+ Добавить блюдо</button>',
        async () => { step = 4; saveDraft(); draw(); }, 'Далее — дизайн');
      $('#wzItemAdd', body).onclick = async () => {
        const name = $('#wzItemName', body).value.trim(), price = Math.round((parseFloat($('#wzItemPrice', body).value) || 0) * 100);
        if (!cats.length) { toast('Сначала создайте категорию (шаг 3)', 'err'); return; }
        if (!name || !price) { toast('Укажите блюдо и цену', 'err'); return; }
        await API.post('/api/venues/' + draft.venueId + '/items', { name, price, categoryId: $('#wzItemCat', body).value });
        draw();
      };
    } else if (step === 4) {
      shell('<h2 style="margin-top:0">Оформление</h2><p class="muted">Пресет — полноценная дизайн-система: цвета, шрифт и вид карточек. Тонкая настройка — в кабинете.</p>' +
        '<div class="preset-grid">' + Object.entries(PRESETS_C).map(([k, p]) => '<div class="preset-card' + ((draft.preset || 'editorial') === k ? ' on' : '') + '" data-wpreset="' + k + '" tabindex="0" role="button"><b>' + esc(p.name) + '</b><div class="muted" style="font-size:13px;margin-top:4px">' + esc(p.desc) + '</div><div class="swatches"><span class="sw" style="background:' + p.bg + '"></span><span class="sw" style="background:' + p.surface + '"></span><span class="sw" style="background:' + p.accent + '"></span><span class="sw" style="background:' + p.text + '"></span></div></div>').join('') + '</div>',
        async () => {
          const p = PRESETS_C[draft.preset || 'editorial'];
          await API.patch('/api/venues/' + draft.venueId, { theme: { preset: draft.preset || 'editorial', ...p } });
          step = 5; saveDraft(); draw();
        }, 'Далее — предпросмотр');
      $$('[data-wpreset]', body).forEach(el => {
        const act = () => { draft.preset = el.dataset.wpreset; saveDraft(); $$('[data-wpreset]', body).forEach(x => x.classList.toggle('on', x === el)); };
        el.onclick = act; el.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); act(); } };
      });
    } else if (step === 5) {
      shell('<h2 style="margin-top:0">Предпросмотр</h2><p class="muted">Так меню увидит гость после публикации.</p><div class="preview-frame" style="width:390px;max-width:100%"><div id="wzPreview"></div></div>',
        async () => { step = 6; saveDraft(); draw(); }, 'Далее — публикация');
      const data = await API.get('/api/venues/' + draft.venueId + '/preview');
      MVMenu.mount($('#wzPreview', body), data, { interactive: false, mode: 'preview' });
    } else if (step === 6) {
      const v = await MVCab.fetchVenue(draft.venueId);
      shell('<h2 style="margin-top:0">Публикация</h2><p class="muted">Опубликованное меню доступно сразу по ссылке и QR-коду. В любой момент можно снять с публикации в настройках.</p>' +
        '<label style="display:flex;gap:12px;align-items:center;padding:14px 0;cursor:pointer"><span class="switch"><input type="checkbox" id="wzPub" ' + (v.published ? 'checked' : '') + '><span class="tr"></span></span><b>Опубликовать меню</b></label>' +
        '<p class="muted">Ссылка: <code>/m/' + esc(v.slug) + '</code></p>',
        async () => { await API.patch('/api/venues/' + draft.venueId, { published: $('#wzPub', body).checked }); step = 7; saveDraft(); draw(); }, 'Далее — QR-код');
    } else if (step === 7) {
      const v = await MVCab.fetchVenue(draft.venueId);
      shell('<h2 style="margin-top:0">QR-код готов</h2><p class="muted">Распечатайте и поставьте на столы намёткой для гостей. Отдельные QR на каждый стол — в кабинете.</p>' +
        '<div style="text-align:center;padding:10px 0"><div class="qr-box"><img src="/api/venues/' + v.id + '/qr.svg" alt="QR-код меню ' + esc(v.name) + '" style="width:210px;height:210px"></div>' +
        '<div style="margin-top:14px;display:flex;gap:10px;justify-content:center;flex-wrap:wrap"><a class="btn accent" href="/api/venues/' + v.id + '/qr.svg" download="menuverse-' + esc(v.slug) + '-qr.svg">Скачать QR (SVG)</a>' +
        '<a class="btn ghost" href="/print/qr?venue=' + v.id + '" target="_blank" rel="noopener">Шаблоны печати</a>' +
        '<a class="btn ghost" href="/m/' + esc(v.slug) + '" target="_blank" rel="noopener">Открыть меню</a></div></div>',
        async () => { localStorage.removeItem('mv_wizard'); localStorage.setItem('mv_venue', draft.venueId); window.MVME = await API.get('/api/auth/me').catch(() => window.MVME); navigate('/app'); }, 'В кабинет');
      const nx = $('#wzNext', body); if (nx) nx.textContent = 'Завершить — в кабинет';
    }
  }
  draw();
}

/* ---------- QR print ---------- */
async function renderPrint() {
  const q = new URLSearchParams(location.search);
  const vid = q.get('venue'), tid = q.get('table');
  let tpl = q.get('tpl') || 'card';
  const me = await ensureMe();
  if (!me) { appEl().innerHTML = '<div class="auth-wrap"><div class="auth-card" style="text-align:center"><h1>Нужен вход</h1><p class="sub">Печать QR доступна владельцу заведения.</p><a class="btn accent" href="/login" data-nav>Войти</a></div></div>'; return; }
  let venue = null, table = null;
  try {
    venue = await MVCab.fetchVenue(vid);
    if (tid) { const t = (await API.get('/api/venues/' + vid + '/tables')).tables || []; table = t.find(x => x.id === tid) || null; }
  } catch (e) { appEl().innerHTML = '<div class="auth-wrap"><div class="auth-card" style="text-align:center"><h1>Не удалось загрузить</h1><p class="sub">' + esc(errText(e)) + '</p></div></div>'; return; }
  document.title = 'QR-меню · ' + venue.name;
  const qrSrc = table ? '/api/venues/' + vid + '/tables/' + table.id + '/qr.svg' : '/api/venues/' + vid + '/qr.svg';
  const TPLS = {
    card: { label: 'Карточка на стол', w: '105mm', h: '148mm', qrW: '68%' },
    a5: { label: 'A5', w: '148mm', h: '210mm', qrW: '56%' },
    a4: { label: 'A4', w: '210mm', h: '290mm', qrW: '44%' },
    sticker: { label: 'Стикер', w: '95mm', h: '120mm', qrW: '72%' },
  };
  function draw() {
    const T = TPLS[tpl] || TPLS.card;
    appEl().innerHTML = '<div class="print-page"><div><div class="print-bar">' +
      Object.entries(TPLS).map(([k, v]) => '<button class="chip' + (tpl === k ? ' on' : '') + '" data-tpl="' + k + '">' + v.label + '</button>').join('') +
      '<button class="btn accent sm" onclick="window.print()">Печать</button><a class="btn ghost sm" href="/app" data-nav>В кабинет</a></div>' +
      '<div class="print-card" style="width:' + T.w + ';min-height:' + T.h + ';display:flex;flex-direction:column;justify-content:center">' +
      (venue.logo ? '<img src="' + esc(venue.logo) + '" alt="" style="width:64px;height:64px;object-fit:cover;border-radius:14px;margin:0 auto 10px">' : '') +
      '<div class="pn">' + esc(venue.name) + '</div><div class="pt">' + (table ? esc(table.name) : 'Меню заведения') + '</div>' +
      '<img class="qr" src="' + qrSrc + '" alt="QR-код меню" style="width:' + T.qrW + '">' +
      '<div class="inst">Наведите камеру телефона<br>на QR-код, чтобы открыть меню</div>' +
      (table ? '<div class="pt" style="margin-top:10px">' + esc(table.name) + '</div>' : '') +
      '<div class="pt" style="font-size:11px;margin-top:8px">MENUVERSE</div></div></div></div>';
    $$('[data-tpl]', appEl()).forEach(b => b.onclick = () => { tpl = b.dataset.tpl; draw(); });
  }
  draw();
}

route();
