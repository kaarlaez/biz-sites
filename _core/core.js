/* =====================================================================
   biz-sites · core.js — общий движок для всех шаблонов.
   ЭТОТ ФАЙЛ ДЛЯ НОВОГО ЗАКАЗЧИКА НЕ МЕНЯЕТСЯ.
   Всё, что меняется (название, телефон, тексты, услуги, цены, формулы),
   лежит в config.js рядом с index.html.

   Что умеет:
   - тексты на русском и казахском (переключатель РУС / ҚАЗ);
   - списки из config.js (услуги, цены, этапы, фото);
   - калькулятор: поля описаны в config.calc, формула — config.calc.compute;
   - готовая заявка в WhatsApp (покупатель сам нажимает «Отправить»);
   - плашка «демо-сайт» (config.demo).
   ===================================================================== */
(function () {
  'use strict';
  var C = window.CONFIG;
  if (!C) { console.error('config.js не найден'); return; }
  // один ключ на все страницы: язык сохраняется при переходе витрина ↔ примеры
  var LS_KEY = 'site-lang';
  var EMPTY_MSG = { ru: 'Выберите хотя бы одну услугу', kk: 'Кемінде бір қызметті таңдаңыз' };
  var lang = pickLang();
  var calcState = null;

  /* ---------- язык ---------- */
  function pickLang() {
    var q = (location.search.match(/[?&]lang=(ru|kk)/) || [])[1];
    var saved = null; try { saved = localStorage.getItem(LS_KEY); } catch (e) {}
    var l = q || saved || C.defaultLang || C.langs[0];
    return C.langs.indexOf(l) >= 0 ? l : C.langs[0];
  }
  // tr({ru:'…', kk:'…'}) → строка на текущем языке; обычная строка возвращается как есть
  function tr(v, l) {
    l = l || lang;
    if (v == null) return '';
    if (typeof v === 'object' && !Array.isArray(v)) return v[l] != null ? v[l] : (v.ru != null ? v.ru : '');
    return String(v);
  }
  function T(key, l) { // текст из CONFIG.texts по ключу 'hero.title'
    var v = C.texts && C.texts[key];
    if (v === undefined) { return key; }
    return tr(v, l);
  }

  /* ---------- форматирование ---------- */
  function money(n) {
    n = Math.round(n);
    return n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' ₸';
  }
  function roundTo(n, step) { step = step || 1000; return Math.round(n / step) * step; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  /* ---------- WhatsApp ---------- */
  function waLink(text) {
    var num = String(C.company.whatsapp || C.company.phone).replace(/\D/g, '');
    return 'https://wa.me/' + num + (text ? '?text=' + encodeURIComponent(text) : '');
  }
  function openWa(text) { window.open(waLink(text), '_blank', 'noopener'); }

  /* ---------- подстановка текстов ---------- */
  function applyTexts(root) {
    root = root || document;
    root.querySelectorAll('[data-t]').forEach(function (el) { el.textContent = T(el.getAttribute('data-t')); });
    root.querySelectorAll('[data-th]').forEach(function (el) { el.innerHTML = T(el.getAttribute('data-th')); });
    root.querySelectorAll('[data-tph]').forEach(function (el) { el.placeholder = T(el.getAttribute('data-tph')); });
    root.querySelectorAll('[data-tlabel]').forEach(function (el) { el.setAttribute('aria-label', T(el.getAttribute('data-tlabel'))); });
    // данные компании: <span data-co="name">, data-co="phoneText" и т.д.
    root.querySelectorAll('[data-co]').forEach(function (el) { el.textContent = tr(C.company[el.getAttribute('data-co')]); });
    // ссылки
    root.querySelectorAll('[data-wa]').forEach(function (a) {
      var k = a.getAttribute('data-wa');
      a.href = waLink(k ? T(k) : '');
      a.target = '_blank'; a.rel = 'noopener';
    });
    root.querySelectorAll('[data-tel]').forEach(function (a) { a.href = 'tel:+' + String(C.company.phone).replace(/\D/g, ''); });
    root.querySelectorAll('[data-link]').forEach(function (a) {
      var u = C.company[a.getAttribute('data-link')];
      var demoT = a.getAttribute('data-demo-t');
      if (u) { a.href = u; a.target = '_blank'; a.rel = 'noopener'; }
      else if (C.demo && demoT) { a.removeAttribute('href'); a.setAttribute('aria-disabled', 'true'); a.textContent = T(demoT); } // в примере — подпись вместо ссылки
      else { a.style.display = 'none'; }
    });
    document.documentElement.lang = lang === 'kk' ? 'kk' : 'ru';
    if (C.texts && C.texts['meta.title']) document.title = T('meta.title');
    document.querySelectorAll('[data-lang]').forEach(function (b) {
      b.classList.toggle('on', b.getAttribute('data-lang') === lang);
      b.setAttribute('aria-pressed', b.getAttribute('data-lang') === lang);
    });
  }

  /* ---------- списки: <div data-list="services"><template>…{{title}}…</template></div> ---------- */
  function renderLists() {
    document.querySelectorAll('[data-list]').forEach(function (box) {
      var tpl = box.__tpl || (box.__tpl = box.querySelector('template'));
      if (!tpl) return;
      var items = (C.lists || {})[box.getAttribute('data-list')] || [];
      var html = items.map(function (it, i) {
        return tpl.innerHTML.replace(/\{\{(\w+)(\|money)?\}\}/g, function (_, k, f) {
          if (k === 'n') return String(i + 1).padStart(2, '0');
          var v = it[k];
          if (f && typeof v === 'number') return money(v);
          return esc(tr(v));
        });
      }).join('');
      box.innerHTML = ''; box.appendChild(tpl); box.insertAdjacentHTML('beforeend', html);
      // пустые элементы с data-hide-empty скрываем
      box.querySelectorAll('[data-hide-empty]').forEach(function (el) { if (!el.textContent.trim()) el.style.display = 'none'; });
    });
  }

  /* =====================================================================
     КАЛЬКУЛЯТОР
     Типы полей в config.calc.fields:
       choice  — один вариант из нескольких (карточки)
       number  — число с ползунком (размеры, площадь)
       multi   — несколько галочек (доп. услуги)
       text    — короткий текст (марка авто, район)
     У любого поля/варианта может быть when(state) → показывать или нет.
     ===================================================================== */
  function initCalc() {
    var box = document.getElementById('calc');
    if (!box || !C.calc) return;
    var K = C.calc;
    calcState = {};
    K.fields.forEach(function (f) {
      if (f.type === 'multi') calcState[f.id] = (f.default || []).slice();
      else if (f.type === 'number') calcState[f.id] = f.default != null ? f.default : f.min;
      else if (f.type === 'text') calcState[f.id] = '';
      else calcState[f.id] = f.default != null ? f.default : f.options[0].id;
    });
    if (K.presets) box.__presets = true;
    buildCalc();
  }

  function visible(x) { return !x.when || x.when(calcState); }
  function optsOf(f) { return f.options.filter(visible); }

  function fixState() {
    // если выбранный вариант стал невидим — берём первый видимый
    C.calc.fields.forEach(function (f) {
      if (!f.options) return;
      var vis = optsOf(f).map(function (o) { return o.id; });
      if (f.type === 'choice' && vis.indexOf(calcState[f.id]) < 0 && vis.length) calcState[f.id] = vis[0];
      if (f.type === 'multi') calcState[f.id] = calcState[f.id].filter(function (id) { return vis.indexOf(id) >= 0; });
    });
  }

  function optPrice(f, o) {
    if (!C.calc.optionNote) return '';
    var s = C.calc.optionNote(f, o, calcState, lang);
    return s ? '<em class="o-pr">' + esc(s) + '</em>' : '';
  }

  function buildCalc() {
    var K = C.calc, box = document.getElementById('calc');
    fixState();
    var form = box.querySelector('.calc-fields');
    var html = '';
    if (K.presets) {
      html += '<div class="cf cf-presets"><div class="cf-h"><span>' + esc(T('calc.presets')) + '</span></div><div class="presets">' +
        K.presets.map(function (p, i) { return '<button type="button" class="preset" data-preset="' + i + '">' + esc(tr(p.label)) + '</button>'; }).join('') + '</div></div>';
    }
    var step = 0;
    K.fields.forEach(function (f) {
      if (!visible(f)) return;
      step++;
      html += '<div class="cf cf-' + f.type + '" data-f="' + f.id + '">';
      html += '<div class="cf-h"><b>' + String(step).padStart(2, '0') + '</b><span>' + esc(tr(f.label)) + '</span>' +
        (f.hint ? '<small>' + esc(tr(f.hint)) + '</small>' : '') + '</div>';
      if (f.type === 'choice' || f.type === 'multi') {
        html += '<div class="opts' + (f.compact ? ' compact' : '') + (f.cols ? ' cols' + f.cols : '') + '">';
        optsOf(f).forEach(function (o) {
          var on = f.type === 'multi' ? calcState[f.id].indexOf(o.id) >= 0 : calcState[f.id] === o.id;
          html += '<button type="button" class="opt' + (on ? ' on' : '') + '" data-o="' + o.id + '" aria-pressed="' + on + '">' +
            (o.icon ? '<i class="o-ic">' + o.icon + '</i>' : '') +
            (o.swatch ? '<i class="o-sw" style="background:' + o.swatch + '"></i>' : '') +
            '<span class="o-t">' + esc(tr(o.label)) + '</span>' +
            (o.sub ? '<span class="o-s">' + esc(tr(o.sub)) + '</span>' : '') +
            optPrice(f, o) +
            (f.type === 'multi' ? '<i class="o-ck" aria-hidden="true"></i>' : '') +
            '</button>';
        });
        html += '</div>';
      } else if (f.type === 'number') {
        var v = calcState[f.id];
        html += '<div class="num"><input type="range" min="' + f.min + '" max="' + f.max + '" step="' + f.step + '" value="' + v + '" aria-label="' + esc(tr(f.label)) + '">' +
          '<label class="num-box"><input type="number" inputmode="decimal" min="' + f.min + '" max="' + f.max + '" step="' + f.step + '" value="' + v + '"><span>' + esc(tr(f.unit)) + '</span></label></div>';
      } else if (f.type === 'text') {
        html += '<input class="txt" type="text" maxlength="60" value="' + esc(calcState[f.id]) + '" placeholder="' + esc(tr(f.placeholder)) + '">';
      }
      html += '</div>';
    });
    form.innerHTML = html;
    bindCalc();
    updateCalc();
  }

  function bindCalc() {
    var K = C.calc, box = document.getElementById('calc');
    box.querySelectorAll('.cf[data-f]').forEach(function (row) {
      var f = K.fields.filter(function (x) { return x.id === row.getAttribute('data-f'); })[0];
      row.querySelectorAll('.opt').forEach(function (b) {
        b.onclick = function () {
          var id = b.getAttribute('data-o');
          if (f.type === 'multi') {
            var a = calcState[f.id], i = a.indexOf(id);
            if (i >= 0) a.splice(i, 1); else a.push(id);
          } else calcState[f.id] = id;
          rebuildIfNeeded();
        };
      });
      if (f.type === 'number') {
        var r = row.querySelector('input[type=range]'), n = row.querySelector('input[type=number]');
        r.oninput = function () { calcState[f.id] = +r.value; n.value = r.value; updateCalc(); };
        n.oninput = function () {
          var v = parseFloat(String(n.value).replace(',', '.'));
          if (isNaN(v)) return;
          v = Math.min(f.max, Math.max(f.min, v));
          calcState[f.id] = v; r.value = v; updateCalc();
        };
        n.onblur = function () { n.value = calcState[f.id]; };
      }
      if (f.type === 'text') {
        row.querySelector('input').oninput = function (e) { calcState[f.id] = e.target.value; };
      }
    });
    box.querySelectorAll('[data-preset]').forEach(function (b) {
      b.onclick = function () {
        var p = K.presets[+b.getAttribute('data-preset')];
        Object.keys(p.set).forEach(function (k) { calcState[k] = Array.isArray(p.set[k]) ? p.set[k].slice() : p.set[k]; });
        buildCalc();
        box.querySelectorAll('[data-preset]')[+b.getAttribute('data-preset')].classList.add('on');
      };
    });
  }

  // перестраиваем поля, только если от выбора зависят другие поля; иначе — просто обновляем
  function rebuildIfNeeded() {
    var y = window.scrollY;
    buildCalc();
    window.scrollTo(0, y);
  }

  function updateCalc() {
    var K = C.calc, box = document.getElementById('calc');
    var res = K.compute(calcState, C.prices, lang);
    var out = box.querySelector('.calc-total');
    var priceTxt = res.min != null && res.max != null && res.max !== res.min
      ? money(res.min).replace(/ ₸/, '') + ' – ' + money(res.max)
      : money(res.total != null ? res.total : res.min);
    if (res.empty) priceTxt = '—';
    out.textContent = priceTxt;
    var lines = box.querySelector('.calc-lines');
    if (lines) {
      lines.innerHTML = (res.lines || []).map(function (l) {
        return '<li><span>' + esc(l[0]) + '</span><b>' + (typeof l[1] === 'number' ? money(l[1]) : esc(l[1])) + '</b></li>';
      }).join('');
    }
    document.querySelectorAll('.calc-mini-total').forEach(function (el) { el.textContent = priceTxt; });
    box.__last = { res: res, priceTxt: priceTxt };
    // пустой заказ (ничего не выбрано): кнопки отправки неактивны, видна подсказка
    var empty = !!res.empty;
    document.querySelectorAll('[data-calc-send]').forEach(function (b) { b.classList.toggle('is-off', empty); b.setAttribute('aria-disabled', empty); });
    var warn = box.querySelector('.calc-warn');
    if (!warn) { var btn = box.querySelector('.calc-sum [data-calc-send]'); warn = document.createElement('p'); warn.className = 'calc-warn'; warn.setAttribute('role', 'alert'); if (btn) btn.parentNode.insertBefore(warn, btn); }
    warn.textContent = empty ? emptyMsg() : '';
    warn.hidden = !empty;
    if (!empty) box.querySelectorAll('.cf-err').forEach(function (x) { x.classList.remove('cf-err'); });
  }

  function emptyMsg() { return tr(C.calc.emptyMsg || EMPTY_MSG); }
  // кнопка «Отправить»: при пустом заказе не открываем WhatsApp, а показываем, что выбрать
  function sendCalc() {
    var box = document.getElementById('calc');
    if (box.__last && box.__last.res.empty) {
      var f = box.querySelector('.cf-multi') || box.querySelector('.cf[data-f]');
      if (f) {
        f.classList.add('cf-err');
        var m = f.querySelector('.cf-msg'); if (!m) { m = document.createElement('p'); m.className = 'cf-msg'; m.setAttribute('role', 'alert'); f.querySelector('.cf-h').appendChild(m); }
        m.textContent = emptyMsg();
        f.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      return;
    }
    openWa(calcMessage());
  }

  function calcMessage() {
    var K = C.calc, box = document.getElementById('calc');
    var r = box.__last;
    var intro = typeof K.wa.intro === 'function' ? K.wa.intro(calcState) : K.wa.intro;
    var parts = [tr(intro)];
    K.fields.forEach(function (f) {
      if (!visible(f)) return;
      var v = calcState[f.id], s = '';
      if (f.type === 'choice') s = tr((f.options.filter(function (o) { return o.id === v; })[0] || {}).label);
      else if (f.type === 'multi') { if (!v.length) return; s = f.options.filter(function (o) { return v.indexOf(o.id) >= 0; }).map(function (o) { return tr(o.label); }).join(', '); }
      else if (f.type === 'number') s = String(v).replace('.', ',') + ' ' + tr(f.unit);
      else if (f.type === 'text') { if (!v.trim()) return; s = v.trim(); }
      if (f.waSkip && f.waSkip(calcState)) return;
      parts.push('• ' + tr(f.waLabel || f.label) + ': ' + s);
    });
    parts.push(tr(K.wa.price) + ': ' + r.priceTxt);
    parts.push(tr(K.wa.outro));
    return parts.join('\n');
  }

  /* ---------- формы «заявка в WhatsApp»: <form data-wa-form="ключ-вступления"> ---------- */
  function initForms() {
    document.querySelectorAll('form[data-wa-form]').forEach(function (f) {
      f.addEventListener('submit', function (e) {
        e.preventDefault();
        var lines = [T(f.getAttribute('data-wa-form'))];
        f.querySelectorAll('[data-q]').forEach(function (inp) {
          var v = (inp.value || '').trim();
          if (!v) return;
          if (inp.type === 'date') v = v.split('-').reverse().join('.');
          lines.push('• ' + T(inp.getAttribute('data-q')) + ': ' + v);
        });
        openWa(lines.join('\n'));
      });
    });
    document.querySelectorAll('input[type=date]').forEach(function (d) {
      function ymd(x) { return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); }
      var t = new Date(); d.min = ymd(t); t.setDate(t.getDate() + 1);
      if (!d.value) d.value = ymd(t);
    });
  }

  /* ---------- плашка «демо-сайт» ---------- */
  function demoBar() {
    if (!C.demo || /[?&]clean/.test(location.search)) return;
    var old = document.querySelector('.demo-bar'); if (old) old.remove();
    var d = document.createElement('div');
    d.className = 'demo-bar';
    d.innerHTML = '<span>' + esc(tr(C.demo.text)) + '</span>' + (C.demo.link ? ' <a href="' + C.demo.link + '">' + esc(tr(C.demo.linkText)) + '</a>' : '');
    document.body.insertBefore(d, document.body.firstChild);
  }

  /* ---------- появление блоков при прокрутке ---------- */
  function reveal() {
    var els = document.querySelectorAll('.rv');
    if (!('IntersectionObserver' in window)) { els.forEach(function (e) { e.classList.add('in'); }); return; }
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (x) { if (x.isIntersecting) { x.target.classList.add('in'); io.unobserve(x.target); } });
    }, { threshold: 0.08 });
    els.forEach(function (e) { io.observe(e); });
  }

  /* ---------- мобильная панель цены: видна, пока калькулятор на экране ---------- */
  function stickyBar() {
    var bar = document.querySelector('.calc-bar'), calc = document.getElementById('calc');
    if (!bar || !calc || !('IntersectionObserver' in window)) return;
    var sum = calc.querySelector('.calc-sum');
    var inCalc = false, sumVisible = false;
    function upd() { var on = inCalc && !sumVisible; bar.classList.toggle('show', on); document.body.classList.toggle('bar-on', on && getComputedStyle(bar).display !== 'none'); }
    new IntersectionObserver(function (es) { inCalc = es[0].isIntersecting; upd(); }, { threshold: 0 }).observe(calc.querySelector('.calc-fields'));
    if (sum) new IntersectionObserver(function (es) { sumVisible = es[0].isIntersecting; upd(); }, { threshold: 0.35 }).observe(sum);
  }

  function setLang(l) {
    lang = l;
    try { localStorage.setItem(LS_KEY, l); } catch (e) {}
    render();
  }

  function render() {
    applyTexts();
    renderLists();
    applyTexts(); // тексты внутри списков
    if (C.calc && document.getElementById('calc')) buildCalc();
    demoBar();
    if (window.afterRender) window.afterRender(lang);
    reveal();
  }

  function init() {
    if (C.theme) Object.keys(C.theme).forEach(function (k) { document.documentElement.style.setProperty('--' + k, C.theme[k]); });
    document.querySelectorAll('[data-lang]').forEach(function (b) { b.onclick = function () { setLang(b.getAttribute('data-lang')); }; });
    if (C.langs.length < 2) document.querySelectorAll('.lang-switch').forEach(function (s) { s.style.display = 'none'; });
    initCalc();
    render();
    initForms();
    stickyBar();
    document.querySelectorAll('[data-calc-send]').forEach(function (b) { b.onclick = sendCalc; });
    document.querySelectorAll('[data-go-calc]').forEach(function (b) { b.onclick = function () { document.querySelector('.calc-sum').scrollIntoView({ behavior: 'smooth', block: 'center' }); }; });
    // мобильное меню
    var mb = document.querySelector('.menu-btn'), nav = document.querySelector('.nav-links');
    if (mb && nav) {
      mb.onclick = function () { var o = nav.classList.toggle('open'); mb.setAttribute('aria-expanded', o); };
      nav.querySelectorAll('a').forEach(function (a) { a.addEventListener('click', function () { nav.classList.remove('open'); }); });
    }
    if (window.afterInit) window.afterInit();
  }

  // для отладки и проверок
  window.SITE = { lang: function () { return lang; }, money: money, roundTo: roundTo, tr: tr, T: T, waLink: waLink, state: function () { return calcState; }, message: function () { return calcMessage(); }, setLang: setLang, rebuild: buildCalc };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
