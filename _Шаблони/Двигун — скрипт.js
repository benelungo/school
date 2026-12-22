/* ═══════════════════════════════════════════════════════════════════════
   ДВИГУН ПРЕЗЕНТАЦІЇ ДЛЯ КЛАСУ — скрипт
   Єдине джерело. Правити тільки тут, далі:  python3 tools/update_decks.py
   Вбудовується в кожен дек: презентація має працювати як один файл,
   відкритий подвійним кліком, без сервера й без інтернету.

   Розмітка слайда, яку розуміє двигун:
     <section class="slide" data-t="Назва" data-chapter="Етап" data-timer="90">
     .hide            — показується по пробілу (звичайна поява)
     .hide.pop        — головна відповідь, пружинкою
     .hide.ink        — рядок розвʼязання, «пишеться» зліва направо
     .count[data-to]  — число, що набігає
     .steps > .st     — покрокове розвʼязання
     .fx + .fx-leg    — розбирання формули
     .numline[data-from][data-to][data-value][data-round]
     .coladd[data-a][data-b]
     .colsub[data-a][data-b]  — віднімання стовпчиком, крок = пробіл
     .quiz > button[data-ok]   (+ .quiz-say/.quiz-hint/.quiz-sol, самостійне — data-self, C5b)
     .roster
     .qr[data-url][data-code]
   ═══════════════════════════════════════════════════════════════════════ */
(function(){
"use strict";

var D = document, W = window, root = D.documentElement;
function $(s,r){ return (r||D).querySelector(s); }
function $$(s,r){ return [].slice.call((r||D).querySelectorAll(s)); }
function el(t,c,h){ var e=D.createElement(t); if(c) e.className=c; if(h!=null) e.innerHTML=h; return e; }
/* Pointer Events є лише з Safari 13 / iOS 13. На старіших iPad малювання й
   перетягування мовчки не працювали б — тож там pointer* перекладаємо на
   мишу + дотик. Обробникам віддаємо лише те, що вони справді читають:
   clientX/Y, pointerId, target, stopPropagation, preventDefault. */
var PTR = { pointerdown:['mousedown','touchstart'], pointermove:['mousemove','touchmove'],
            pointerup:['mouseup','touchend'], pointercancel:['touchcancel'] };
var lastTouch = 0;
function on(e,t,f,o){
  if(W.PointerEvent || !PTR[t]){ e.addEventListener(t,f,o); return; }
  var cap = o === true || !!(o && o.capture);
  PTR[t].forEach(function(k){
    var touch = k.indexOf('touch') === 0;
    e.addEventListener(k, function(ev){
      var p = touch ? (ev.changedTouches && ev.changedTouches[0]) : ev;
      if(!p) return;
      /* після дотику браузер ще й імітує мишу — другий виклик тут зайвий */
      if(touch) lastTouch = Date.now(); else if(Date.now() - lastTouch < 800) return;
      /* без touch-action (його старий iOS не знає) сторінка їхала б під пальцем */
      if(k === 'touchmove' && e !== D && e !== W) ev.preventDefault();
      f.call(e, { type:t, clientX:p.clientX, clientY:p.clientY, pointerId:1,
                  pointerType: touch ? 'touch' : 'mouse', target:ev.target, button:0,
                  stopPropagation:function(){ ev.stopPropagation(); },
                  preventDefault:function(){ ev.preventDefault(); } });
    }, touch ? { capture:cap, passive:false } : cap);
  });
}
/* setPointerCapture теж з'явився разом із Pointer Events */
function capture(n,id){ if(n.setPointerCapture) try{ n.setPointerCapture(id); }catch(err){} }
function ls(k,v){ try{ if(v===undefined) return localStorage.getItem(k); localStorage.setItem(k,v); }catch(err){ return null; } }
function lsDel(k){ try{ localStorage.removeItem(k); }catch(err){} }

var slides = $$('.slide');
if(!slides.length) return;
var sheet = $('#sheet'), bar = $('#bar'), topic = $('#topic');
var cur = 0, KEY = 'deck:' + location.pathname;

/* ─────────────────────────────────────────────────────────────────────
   0 · налаштування, які вчитель перемикає й вони запамʼятовуються
   ───────────────────────────────────────────────────────────────────── */
var PREFS = ['theme','fx','cards','bg','proj'];
PREFS.forEach(function(k){
  var v = ls('deckpref:' + k);
  if(v) root.setAttribute('data-' + k, v);
  else if(k === 'fx' && !root.hasAttribute('data-fx')) root.setAttribute('data-fx','slide');
});
function pref(k,v){
  if(v == null || v === ''){ root.removeAttribute('data-'+k); lsDel('deckpref:'+k); }
  else { root.setAttribute('data-'+k, v); ls('deckpref:'+k, v); }
  fit();
}

/* ─────────────────────────────────────────────────────────────────────
   A9 · автопідгін слайда під екран
   Доступну висоту рахуємо від вікна, а НЕ від #sheet: лист розтягується
   під вміст, і вимір від нього показував би 1px замість переповнення.
   ───────────────────────────────────────────────────────────────────── */
function availH(){
  var cs = getComputedStyle(sheet);
  return W.innerHeight
       - (topic ? topic.offsetHeight : 0)
       - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
}
/* Масштаб слайда. Слайд росте під час кроків (куточок, стовпчик, відповідь
   компонента), тож fit() кличеться після КОЖНОГО кроку (refit), а не лише
   тоді, коли компонент сам про це згадає: 15.10.2026 відповідь № 430 у 5-З
   ховалась під панеллю саме так. У межах одного входу на слайд масштаб
   лише зменшується (s.__k) — крок назад не роздуває слайд знову. */
/* Телефон (≤ 620 px, 11.12.2026): слайд НЕ стискаємо — на вузькому екрані він
   довгий, і масштаб падав до 0.42 (текст не прочитати). Замість цього сторінка
   прокручується пальцем; див. «телефон» у стилях. */
function phone(){ return !!(W.matchMedia && W.matchMedia('(max-width:620px)').matches); }
function fit(){
  var s = slides[cur];
  if(!s) return;
  s.style.transform = '';
  if(phone()){ s.style.transformOrigin = ''; s.__k = 1; return; }
  var h = s.scrollHeight, a = availH();
  var k = (a > 0 && h > a + 1) ? Math.max(0.45, a / h) : 1;
  if(s.__k && s.__k < k) k = s.__k;
  s.__k = k;
  /* Стискаємо від ВЕРХНЬОГО краю. У стилях .slide має transform-origin
     center center, а лист розкладає слайд від верху — тож стиснутий слайд
     зʼїжджав униз на h·(1−k)/2 і низ ховався під панель (15.10.2026: на
     1280×720 при k = 0.76 — 87 px, відповідь № 430 у 5-З). */
  if(k < 1){
    s.style.transformOrigin = 'center top';
    s.style.transform = 'scale(' + k.toFixed(4) + ')';
  } else s.style.transformOrigin = '';
}
var rft = [];
function refit(){
  fit();
  rft.forEach(clearTimeout);
  rft = [setTimeout(fit, 80), setTimeout(fit, 1100)];   /* компоненти, що доростають анімацією */
}
W.__deckFit = fit;                      /* для автоперевірки «чи влазить» */
var rt = null;
on(W,'resize',function(){ clearTimeout(rt); rt = setTimeout(function(){
  slides.forEach(function(x){ x.__k = 0; }); fit(); },120); });
if(D.fonts && D.fonts.ready) D.fonts.ready.then(function(){ fit(); });
on(W,'load',fit);

/* ─────────────────────────────────────────────────────────────────────
   панель знизу: кнопки, яких у старих деках не було
   ───────────────────────────────────────────────────────────────────── */
/* B9d · іконки (20.10.2026): лінійні SVG замість символів ← → ▦ ✎ ◐ ? ⛶ — ті на
   різних ОС малювались різними шрифтами й різного розміру. Стрілки в розмітці
   старих деків двигун підміняє сам; aria-label лишається. */
var ICO = {
  prev:'<path d="M15 18l-6-6 6-6"/>', next:'<path d="M9 18l6-6-6-6"/>',
  ov:'<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  ink:'<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
  th:'<circle cx="12" cy="12" r="9"/><path d="M12 3v18M12 8h4.5M12 12h6M12 16h4.5"/>',
  help:'<circle cx="12" cy="12" r="9"/><path d="M9.2 9a3 3 0 0 1 5.8 1c0 2-3 2.6-3 4.5M12 17.6v.01"/>',
  fs:'<path d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3"/>',
  undo:'<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
  erase:'<path d="m7 21-4.3-4.3a1 1 0 0 1 0-1.4l9.6-9.6a1 1 0 0 1 1.4 0l5.6 5.6a1 1 0 0 1 0 1.4L11 21"/><path d="M22 21H7M5 11l9 9"/>',
  laser:'<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2"/>',
  clear:'<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v5M14 11v5"/>',
  done:'<path d="M20 6 9 17l-5-5"/>',
  low:'<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M7 8h10M7 11.5h6"/><path d="M3 15h2M8 15h2M13 15h2M18 15h3"/>'
};
function ico(n){ return '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">' + ICO[n] + '</svg>'; }
var rail = $('#rail'), count = $('#count'), tip = $('#tip');
if(bar){
  if(!$('#fs',bar)){ var f=el('button'); f.id='fs'; f.type='button'; bar.appendChild(f); }
  var fsb = $('#fs',bar); fsb.innerHTML = ico('fs'); fsb.title = 'На весь екран (F)'; fsb.setAttribute('aria-label','На весь екран');
  ['prev','next'].forEach(function(id){ var b = $('#'+id,bar); if(b) b.innerHTML = ico(id); });
  var extra = el('div','nav hide-sm');
  extra.innerHTML =
    '<button id="btnOv"  type="button" title="Огляд слайдів (O)" aria-label="Огляд слайдів" class="mini">' + ico('ov') + '</button>' +
    '<button id="btnInk" type="button" title="Малювати (D)" aria-label="Малювати" class="mini">' + ico('ink') + '</button>' +
    '<button id="btnLow" type="button" title="Сховати низ слайда — місце писати пером (H)" aria-label="Сховати низ слайда" aria-pressed="false" class="mini">' + ico('low') + '</button>' +
    '<button id="btnTh"  type="button" title="Тема й колір (Y — світла / темна)" aria-label="Тема й колір" class="mini">' + ico('th') + '</button>' +
    '<button id="btnHelp" type="button" title="Клавіші (?)" aria-label="Клавіші й налаштування" class="mini">' + ico('help') + '</button>';
  bar.insertBefore(extra, fsb);
}

/* ─────────────────────────────────────────────────────────────────────
   B4 · рейка прогресу з етапами уроку
   ───────────────────────────────────────────────────────────────────── */
var chapters = [];
(function(){
  var last = null;
  slides.forEach(function(s,i){
    var c = s.dataset.chapter;
    if(c) last = c;
    s.__chapter = last;
    if(last && (!chapters.length || chapters[chapters.length-1].name !== last))
      chapters.push({ name:last, from:i, to:i });
    else if(chapters.length) chapters[chapters.length-1].to = i;
  });
  if(!chapters.length || chapters.length < 2 || !rail) return;
  rail.classList.add('chap');
  rail.innerHTML = '';
  chapters.forEach(function(ch){
    var n = ch.to - ch.from + 1;
    var d = el('div','ch');
    d.style.setProperty('--w', n);
    d.appendChild(el('div','cap', ch.name));
    var seg = el('div','seg');
    for(var i=0;i<n;i++) seg.appendChild(el('i'));
    d.appendChild(seg);
    ch.node = d; ch.cells = $$('i', seg);
    rail.appendChild(d);
  });
})();
var flatCells = [];
if(rail && !rail.classList.contains('chap')){
  rail.innerHTML = '';
  slides.forEach(function(){ rail.appendChild(el('i')); });
  flatCells = $$('i', rail);
}

/* ─────────────────────────────────────────────────────────────────────
   A10 · таймер 2.0 (смуга, ±1 хв, сигнал)
   ───────────────────────────────────────────────────────────────────── */
var ticking = null;

function placeSlot(s){
  /* Слот стає МІЖ умовою і відповідями — вимога «таймер не їде вниз». */
  var slot = $('.timerslot', s);
  if(!slot) slot = el('div','timerslot');
  if(slot.parentNode) slot.parentNode.removeChild(slot);
  var kids = [].slice.call(s.children), anchor = null, intro = null, introDone = false;
  for(var i=0;i<kids.length;i++){
    var k = kids[i];
    if(k.classList.contains('hide') || k.querySelector('.hide')){ anchor = k; break; }
    if(!introDone){
      if(/^H[1-6]$/.test(k.tagName) || k.classList.contains('modes') ||
         k.classList.contains('lede') || k.classList.contains('eyebrow')) intro = k;
      else introDone = true;
    }
  }
  if(!anchor) anchor = intro ? intro.nextSibling : null;
  s.insertBefore(slot, anchor);
  return slot;
}
slides.forEach(function(s){
  if(!s.dataset.timer) return;
  var total = parseInt(s.dataset.timer,10) || 60;
  var box = el('div','timer');
  box.innerHTML =
    '<div class="clock"><b class="m">0</b><i class="c">:</i><b class="s">00</b></div><p class="lab"></p>' +
    '<button type="button" class="go"></button>' +
    '<button type="button" class="less">\u22121 хв</button>' +
    '<button type="button" class="more">+1 хв</button>' +
    /* Смуга — не для скрінрідера: те саме число вже сказане годинником. */
    '<div class="bar" aria-hidden="true"><span class="fill"></span></div>';
  box.dataset.total = total; box.dataset.left = total; box.dataset.run = '0';
  placeSlot(s).appendChild(box);
});
var AC = null;
function audio(){
  var A = W.AudioContext || W.webkitAudioContext;
  if(!A) return null;
  if(!AC){ try{ AC = new A(); }catch(e){ return null; } }
  if(AC.state === 'suspended'){ try{ AC.resume(); }catch(e){} }
  return AC;
}
function beep(){
  if(ls('deckpref:mute') === '1') return;
  var a = audio(); if(!a) return;
  try{
    function tone(at, hz){
      var o = a.createOscillator(), g = a.createGain();
      o.type = 'sine'; o.frequency.value = hz; o.connect(g); g.connect(a.destination);
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(0.22, at + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, at + 0.42);
      o.start(at); o.stop(at + 0.45);
    }
    var t0 = a.currentTime;
    tone(t0, 880); tone(t0 + 0.26, 660);      /* дві ноти — чути з іншого кінця класу */
  }catch(e){}
}
/* Поділки на смузі. Крок — хвилина, але не більш як 12 поділок: на завданні
   в пів години хвилинні риски злилися б у штрихування. Коротші за 2 хв
   завдання лишаємо без поділок — ділити там нічого. */
function segment(b){
  var bar = $('.bar', b); if(!bar) return;
  var total = +b.dataset.total, step = 60 * Math.ceil(total / 720);
  if(total < 120){ bar.classList.remove('seg'); return; }
  bar.style.setProperty('--seg', (100 * step / total).toFixed(3) + '%');
  bar.classList.add('seg');
}
function fmt(sec){ sec = Math.max(0,sec); return Math.floor(sec/60) + ':' + ('0'+(sec%60)).slice(-2); }
function setClock(b, sec){
  sec = Math.max(0, sec);
  $('.clock .m', b).textContent = Math.floor(sec/60);
  $('.clock .s', b).textContent = ('0'+(sec%60)).slice(-2);
}
function drawTimer(b, jump){
  var total = +b.dataset.total, left = +b.dataset.left, run = b.dataset.run === '1';
  setClock(b, left);
  /* Двокрапка блимає раз на секунду, поки таймер іде. Це головний сигнал
     «годинник працює»: смуга за секунду коротшає менш ніж на піксель, а
     блимання видно з будь-якої парти. */
  b.classList.toggle('run', run && left > 0);
  /* Заповнення повзе рівно (transition .95s linear), тож між секундами
     смуга не стоїть, а тече. jump — коли час стрибнув («±1 хв», «Ще раз»):
     тоді перехід на мить вимикаємо, щоб смуга не їхала назад через
     півекрана. */
  var fill = $('.bar .fill', b);
  if(jump) fill.style.transition = 'none';
  fill.style.width = (100 * Math.max(0, left) / total).toFixed(3) + '%';
  if(jump){
    void fill.offsetWidth;                       /* примусовий перерахунок */
    fill.style.transition = '';
  }
  b.classList.toggle('warn', left > 0 && left <= 30);
  b.classList.toggle('over', left === 0);
  $('.lab',b).textContent = left === 0 ? 'Час вийшов' : (run ? 'Працюємо' : 'на це завдання');
  $('.go',b).textContent  = left === 0 ? 'Ще раз'    : (run ? 'Пауза'    : 'Почати');
  /* Зрізати хвилину нема з чого, коли час уже вийшов. */
  var less = $('.less',b); if(less) less.disabled = left === 0;
}
function stopTick(){ if(ticking){ clearInterval(ticking); ticking = null; } }
function toggleTimer(b){
  if(b.dataset.run === '1'){ b.dataset.run='0'; stopTick(); drawTimer(b); return; }
  var restarted = false;
  if(+b.dataset.left === 0){
    b.dataset.left = b.dataset.total; b.classList.remove('ding');
    restarted = true;                            /* смугу доливаємо миттєво */
  }
  audio();                       /* розбудити звук, поки триває жест користувача */
  b.dataset.run = '1'; stopTick();
  ticking = setInterval(function(){
    var left = +b.dataset.left - 1;
    b.dataset.left = Math.max(0,left);
    if(left <= 0){ b.dataset.run='0'; stopTick(); b.classList.add('ding'); beep(); }
    drawTimer(b);
  },1000);
  drawTimer(b, restarted);
}
function resetTimer(s){
  var b = s && $('.timer',s); if(!b) return;
  b.dataset.left = b.dataset.total; b.dataset.run = '0';
  b.classList.remove('ding'); segment(b); drawTimer(b, true);
}
on(D,'click',function(e){
  var t = e.target.closest && e.target.closest('.timer .go, .timer .more, .timer .less');
  if(!t || t.disabled) return;
  e.stopPropagation();
  var b = t.parentNode;
  if(t.classList.contains('more')){
    b.dataset.total = +b.dataset.total + 60;
    b.dataset.left  = +b.dataset.left  + 60;
    b.classList.remove('over','ding'); segment(b); drawTimer(b, true); fit();
  } else if(t.classList.contains('less')){
    /* «−1 хв» — коли клас упорався швидше. Разом із рештою меншає й загальний
       час: інакше смуга показувала б частку від хвилин, яких уже немає.
       Коротше за хвилину таймер не робимо, а якщо зрізали все — це той самий
       кінець часу, що й природний, із сигналом. */
    var tot = Math.max(60, +b.dataset.total - 60);
    var lf  = Math.min(Math.max(0, +b.dataset.left - 60), tot);
    var was = b.dataset.run === '1';
    b.dataset.total = tot; b.dataset.left = lf;
    if(lf === 0 && was){ b.dataset.run = '0'; stopTick(); b.classList.add('ding'); beep(); }
    segment(b); drawTimer(b, true); fit();
  } else toggleTimer(b);
}, true);

/* ─────────────────────────────────────────────────────────────────────
   B7 · числа, що набігають
   ───────────────────────────────────────────────────────────────────── */
function spaceNum(n){ return String(n).replace(/\B(?=(\d{3})+(?!\d))/g,' '); }
function runCount(box){
  $$('.count', box).forEach(function(c){
    if(c.__ran) return; c.__ran = 1;
    var to = parseFloat(c.dataset.to); if(isNaN(to)) return;
    var t0 = performance.now(), dur = 820;
    (function step(now){
      var p = Math.min(1,(now-t0)/dur), e = 1 - Math.pow(1-p,3);
      c.textContent = spaceNum(Math.round(to*e));
      if(p < 1) requestAnimationFrame(step); else c.textContent = spaceNum(to);
    })(t0);
  });
}
$$('.count').forEach(function(c){ if(c.dataset.to && !c.textContent.trim()) c.textContent = '0'; });

/* ─────────────────────────────────────────────────────────────────────
   показ відповідей, лічильник кроків (A11), навігація, A1 переходи
   ───────────────────────────────────────────────────────────────────── */
/* Черга кроків — порядок у HTML, тобто таблиця відкривається по рядках. Але якщо
   в таблиці є стовпці «№» (дві пари «№ | відповідь»: 1–4 ліворуч, 5–8 праворуч),
   пробіл мав би йти за номерами, а не 1, 5, 2, 6… (20.10.2026). Тож кроки такої
   таблиці стають у чергу за числом із найближчого стовпця «№» ліворуч у тому ж
   рядку; кроки з однаковим номером лишаються в порядку HTML. Таблиця з одним
   «№» не сортується: там можуть стояти номери вправ не по зростанню. */
function stepNo(x){
  var td = x.closest && x.closest('td,th'), tb = td && td.closest('table');
  if(!tb) return null;
  if(!tb.__noCols){
    tb.__noCols = [];
    var hr = tb.rows[0];
    if(hr) Array.prototype.forEach.call(hr.cells, function(c){
      if(/^(№|#)$/.test(c.textContent.trim())) tb.__noCols.push(c.cellIndex);
    });
  }
  if(tb.__noCols.length < 2) return null;   /* один «№» — рядки вже по черзі */
  for(var k = td.cellIndex - 1; k >= 0; k--){
    if(tb.__noCols.indexOf(k) < 0) continue;
    var m = /^\d+/.exec(td.parentNode.cells[k] ? td.parentNode.cells[k].textContent.trim() : '');
    return m ? +m[0] : null;
  }
  return null;
}
function stepsOf(i){
  var all = $$('.hide', slides[i]), out = [], seen = [];
  all.forEach(function(x){
    var tb = x.closest('table');
    if(!tb || stepNo(x) === null){ out.push(x); return; }
    if(seen.indexOf(tb) >= 0) return;
    seen.push(tb);
    var grp = all.filter(function(y){ return y.closest('table') === tb; });
    grp.map(function(y, j){ var n = stepNo(y); return {y:y, n:n === null ? -1 : n, j:j}; })
       .sort(function(a, b){ return a.n - b.n || a.j - b.j; })
       .forEach(function(o){ out.push(o.y); });
  });
  return out;
}
function hiddenOf(i){ return stepsOf(i).filter(function(x){ return !x.classList.contains('on'); }); }
function shownOf(i){ return stepsOf(i).filter(function(x){ return x.classList.contains('on'); }); }

function paint(){
  var s = slides[cur];
  if(rail && rail.classList.contains('chap')){
    chapters.forEach(function(ch){
      ch.node.classList.toggle('cur', cur >= ch.from && cur <= ch.to);
      ch.cells.forEach(function(c,j){
        var idx = ch.from + j;
        c.className = idx < cur ? 'done' : (idx === cur ? 'cur' : '');
      });
    });
  } else flatCells.forEach(function(c,i){
    c.className = i < cur ? 'done' : (i === cur ? 'cur' : '');
  });

  /* Лічильники «3 / 18» і «показано 2 з 5» прибрано 25.09.2026 (вчитель:
     «додаткові лічильники прибрати звідусіль»): позицію показує рейка слайдів,
     а що вже відкрито — видно на самому слайді. Розмітку в деках не чіпаємо —
     елементи просто сховані стилями. */
  if(topic){
    var ch = s.__chapter;
    var slot = $('.step-of', topic);
    if(ch){
      if(!slot){ slot = el('span','step-of'); slot.style.cssText='flex:none;color:var(--soft);font-size:clamp(9px,calc(.95*var(--u)),12px);letter-spacing:.14em;text-transform:uppercase;font-family:"MMGrot","Manrope",sans-serif;font-weight:600'; topic.appendChild(slot); }
      slot.textContent = ch;
    } else if(slot) slot.textContent = '';
  }
  fit();
}

function applyState(i, revealAll){
  slides[cur].classList.remove('on');
  cur = i;
  var s = slides[cur];
  s.classList.add('on');
  s.__k = 0;                            /* новий вхід — масштаб рахуємо наново */
  if(phone()) W.scrollTo(0, 0);         /* телефон: сторінка прокручується — новий слайд з початку */
  $$('.hide', s).forEach(function(x){ x.classList.toggle('on', !!revealAll); });
  if(revealAll) runCount(s);
  resetTimer(s);
  syncSteps(s);
  inkSwap();
  paint();
  refit();
}

/* B12 · «низ під перо» (30.11.2026, вимога вчителя: «по натиску на кнопку має
   приховуватись нижня частина змісту слайду, щоб я міг писати ручкою»). Кнопка на
   панелі або H: на поточному слайді лишається шапка — чипи, eyebrow, заголовок,
   умова, «Згадаймо», таймер; решта стає невидимою (visibility — верстка й масштаб
   не стрибають, приховані кроки так само відкриваються пробілом). Перо вмикається
   само. Перехід на інший слайд повертає зміст. */
function setLow(v){
  if(v) root.setAttribute('data-low','1'); else root.removeAttribute('data-low');
  var b = $('#btnLow'); if(b) b.setAttribute('aria-pressed', String(!!v));
  if(v && typeof inkMode !== 'undefined' && inkMode === 'off') setInk('pen');
}
function go(i, revealAll){
  if(i < 0 || i >= slides.length || i === cur) { if(i===cur){ paint(); } return; }
  /* C5b · самостійне: уперед — не далі першої нерозвʼязаної задачі */
  if(SELF && i > cur) for(var j = cur; j < i; j++) if(blocking(j)){
    if(j === cur){ nudge(blocking(j)); return; }
    i = j; revealAll = false; break;
  }
  if(root.hasAttribute('data-low')) setLow(false);
  lesAuto();
  stopTick(); resetTimer(slides[cur]);
  var run = function(){ applyState(i, revealAll); };
  var fx = root.getAttribute('data-fx');
  if(fx && fx !== 'none' && D.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches){
    D.startViewTransition(run);
  } else run();
  W.scrollTo(0,0);
  remember();
}

function next(){
  lesAuto();
  var h = hiddenOf(cur);
  if(!h.length){ var bq = blocking(cur); if(bq){ nudge(bq); return; } }
  if(h.length){
    h[0].classList.add('on');
    runCount(h[0]);
    syncSteps(slides[cur]);
    paint();
    refit();
    return;
  }
  go(cur+1,false);
}
function prev(){
  var s = shownOf(cur);
  if(s.length){
    s[s.length-1].classList.remove('on');
    syncSteps(slides[cur]);
    paint();
    refit();
    return;
  }
  go(cur-1,true);
}

/* C1a · у нерозкритих кроках .steps числа сховані (15.10.2026). Крок притьмарений —
   учні бачать план (скільки дій, які знаки), а кожне число загорнуте в span.dg, і
   стилі малюють на його місці сіру плашку, доки крок не відкрили пробілом. Номер
   кроку в кружечку (.i) — не відповідь, його не чіпаємо. */
(function(){
  /* 16.11.2026: відповідь буває словом («швидше Таня», «автомобілем») — у .ans
     нерозкритого кроку ховаємо й слова, крім самого «Відповідь:». */
  $$('.steps .st.hide .ans').forEach(function(a){
    var w = D.createTreeWalker(a, 4, null, false), ts = [], t0;
    while((t0 = w.nextNode())) ts.push(t0);
    ts.forEach(function(t){
      var m = /^(\s*Відповідь:\s*)?([\s\S]*)$/.exec(t.nodeValue), f = D.createDocumentFragment();
      if(m[1]) f.appendChild(D.createTextNode(m[1]));
      m[2].split(/(\s+)/).forEach(function(part, k){
        if(!part) return;
        if(k % 2) f.appendChild(D.createTextNode(part));
        else { var d = el('span','dg'); d.textContent = part; f.appendChild(d); }
      });
      t.parentNode.replaceChild(f, t);
    });
  });
  $$('.steps .st.hide').forEach(function(st){
    var walk = D.createTreeWalker(st, 4 /* NodeFilter.SHOW_TEXT */, null, false), nodes = [], n;
    while((n = walk.nextNode())) if(/\d/.test(n.nodeValue)) nodes.push(n);
    nodes.forEach(function(t){
      var p = t.parentNode;
      if(!p || (p.closest && (p.closest('.i') || p.closest('.dg')))) return;
      var f = D.createDocumentFragment();
      t.nodeValue.split(/(\d+(?:[ \u00a0,.]\d+)*)/).forEach(function(part, k){
        if(!part) return;
        if(k % 2){ var d = el('span','dg'); d.textContent = part; f.appendChild(d); }
        else f.appendChild(D.createTextNode(part));
      });
      p.replaceChild(f, t);
    });
  });
})();

/* ─────────────────────────────────────────────────────────────────────
   C1 · покрокове розвʼязання: підсвічує останній відкритий крок
   ───────────────────────────────────────────────────────────────────── */
function syncSteps(s){
  $$('.steps', s).forEach(function(list){
    var sts = $$('.st', list), lastOn = -1;
    sts.forEach(function(st,i){
      var open = !st.classList.contains('hide') || st.classList.contains('on');
      st.classList.toggle('on', open);
      if(open) lastOn = i;
    });
    sts.forEach(function(st,i){ st.classList.toggle('now', i === lastOn); });
  });
  $$('.conv,.colsub,.colmul,.cnv,.coldiv,.packs,.powop,.parax,.setsq,.transv,.shl,.fan,.vang,.dom,.req,.ordops,.frm,.sqdiag,.subst,.sgn,.hist,.ocr,.rainbow,.regroup,.pow,.sqcube,.tr180,.trisos,.trkind,.qinsc,.qcirc,.thales,.thgen,.simtri,.polysim,.divseg,.ruler,.midline,.sepia,.poster,.srch,.ppt,.flip,.zz,.vst,.river,.arr,.bal,.receipt,.eqop,.wrd,.typ,.ifx,.hyp,.akind,.wire,.pyth,.sqsum,.fnc', s).forEach(function(b){ if(b.__paint) b.__paint(); });
}

/* ─────────────────────────────────────────────────────────────────────
   A3 · адреса слайда й памʼять місця
   ───────────────────────────────────────────────────────────────────── */
function remember(){
  try{ history.replaceState(null,'','#'+(cur+1)); }catch(e){}
  ls(KEY, String(cur+1));
}
function startIndex(){
  var m = /^#(\d+)$/.exec(location.hash);
  if(m){ var i = +m[1]-1; if(i>=0 && i<slides.length) return {i:i, ask:false}; }
  var saved = parseInt(ls(KEY)||'',10);
  if(saved && saved > 1 && saved <= slides.length) return {i:0, ask:saved-1};
  return {i:0, ask:false};
}
function offerResume(i){
  var box = el('div'); box.id = 'resume';
  box.innerHTML = '<span>Минулого разу зупинились на слайді <b>'+(i+1)+'</b></span>' +
                  '<button type="button" id="resYes">Продовжити</button>' +
                  '<button type="button" id="resNo">З початку</button>';
  D.body.appendChild(box);
  requestAnimationFrame(function(){ box.classList.add('on'); });
  var hideIt = function(){ box.classList.remove('on'); setTimeout(function(){ box.remove(); },250); };
  on($('#resYes',box),'click',function(e){ e.stopPropagation(); hideIt(); go(i,false); });
  on($('#resNo',box),'click',function(e){ e.stopPropagation(); hideIt(); lsDel(KEY); });
  setTimeout(hideIt, 12000);
}
on(W,'hashchange',function(){
  var m = /^#(\d+)$/.exec(location.hash);
  if(m){ var i = +m[1]-1; if(i !== cur && i>=0 && i<slides.length) go(i,false); }
});

/* ─────────────────────────────────────────────────────────────────────
   A2 · огляд усіх слайдів
   ───────────────────────────────────────────────────────────────────── */
var ov = el('div'); ov.id = 'overview';
ov.innerHTML = '<div class="ohd"><h2>Усі слайди</h2>' +
  '<span style="color:var(--soft);font-size:14px">клік — перейти · <kbd>Esc</kbd> — закрити</span>' +
  '<span style="flex:1"></span><button type="button" id="ovClose">Закрити</button></div>' +
  '<div class="ogr"></div>';
D.body.appendChild(ov);
var ogr = $('.ogr', ov);
slides.forEach(function(s,i){
  var head = $('h1,h2', s);
  var title = s.dataset.t || (head ? head.textContent : 'Слайд ' + (i+1));
  var sub = '';
  var p = $('p:not(.eyebrow)', s);
  if(p) sub = p.textContent.replace(/\s+/g,' ').trim();
  var b = el('button','oc');
  b.type = 'button';
  b.innerHTML = '<span class="k"><span class="no"></span></span>' +
                '<span class="tt"></span><span class="sub"></span>';
  $('.no',b).textContent = (i+1) + ' / ' + slides.length;
  if(s.__chapter){ var t = el('span','ch', ''); t.textContent = s.__chapter; $('.k',b).appendChild(t); }
  $('.tt',b).textContent = title;
  $('.sub',b).textContent = sub;
  on(b,'click',function(e){ e.stopPropagation(); closeOv(); go(i,false); });
  ogr.appendChild(b);
});
var ovCards = $$('.oc', ogr);
function openOv(){
  ovCards.forEach(function(c,i){ c.setAttribute('aria-current', String(i===cur)); });
  ov.classList.add('on');
  var c = ovCards[cur]; if(c && c.scrollIntoView) c.scrollIntoView({block:'nearest'});
}
function closeOv(){ ov.classList.remove('on'); }
function toggleOv(){ ov.classList.contains('on') ? closeOv() : openOv(); }
on($('#ovClose',ov),'click',function(e){ e.stopPropagation(); closeOv(); });

/* ─────────────────────────────────────────────────────────────────────
   A5 · маркер і лазер
   ───────────────────────────────────────────────────────────────────── */
var cv = el('canvas'); cv.id = 'ink'; D.body.appendChild(cv);
var las = el('div'); las.id = 'laser'; D.body.appendChild(las);
/* Панель малювання (20.10.2026): кольори · товщина · назад, гумка, лазер, стерти, готово.
   Колір і товщина запамʼятовуються (deckpref:inkc, deckpref:inkw). */
var INK_COLS = ['marker','pen','check','rainbow'];
var inkCol = ls('deckpref:inkc'); if(INK_COLS.indexOf(inkCol) < 0) inkCol = 'marker';
var inkW = Math.min(20, Math.max(1, +ls('deckpref:inkw') || 5));
var inkbar = el('div'); inkbar.id = 'inkbar';
inkbar.innerHTML =
  '<button type="button" class="sw" data-c="marker"  title="Червоний"></button>' +
  '<button type="button" class="sw" data-c="pen"     title="Синій"></button>' +
  '<button type="button" class="sw" data-c="check"   title="Зелений"></button>' +
  '<button type="button" class="sw" data-c="rainbow" title="Райдужний"></button>' +
  '<span class="sep"></span>' +
  '<label class="wd" title="Товщина лінії"><input type="range" min="1" max="20" step="1" aria-label="Товщина лінії">' +
    '<span class="pv"><i></i></span></label>' +
  '<span class="sep"></span>' +
  '<button type="button" data-a="undo"  title="Назад (Ctrl+Z)" aria-label="Скасувати останній штрих">' + ico('undo') + '</button>' +
  '<button type="button" data-a="erase" title="Гумка (E)" aria-label="Гумка">' + ico('erase') + '</button>' +
  '<button type="button" data-a="laser" title="Лазер (L)" aria-label="Лазер">' + ico('laser') + '</button>' +
  '<button type="button" data-a="clear" title="Стерти слайд (C), увесь дек — Shift+C" aria-label="Стерти слайд">' + ico('clear') + '</button>' +
  '<button type="button" data-a="off"   title="Готово (Esc)">' + ico('done') + 'готово</button>';
D.body.appendChild(inkbar);
var wdIn = $('.wd input', inkbar), wdPv = $('.wd .pv i', inkbar);
function markInkbar(){
  $$('.sw',inkbar).forEach(function(x){ x.setAttribute('aria-pressed', String(x.dataset.c === inkCol && inkMode === 'pen')); });
  wdIn.value = inkW; wdPv.style.width = wdPv.style.height = Math.max(2, inkW) + 'px';
  wdPv.style.background = inkCol === 'rainbow' ? 'hsl(300,92%,56%)' : cssVar(inkCol);
  var u = $('[data-a="undo"]',inkbar); if(u) u.disabled = !(inkUndo[cur] && inkUndo[cur].length);
}

/* Малюнки — окремо на кожен слайд (20.10.2026): гортаєш туди й назад — намальоване
   на місці. inkBy[i] — штрихи слайда i, inkUndo[i] — що скасовувати («назад»).
   Точки — у пікселях вікна; при зміні розміру вікна всі штрихи масштабуються. */
var ctx = cv.getContext('2d'), inkMode = 'off', drawing = false, erasing = false;
var inkBy = {}, inkUndo = {}, strokes = [];
var inkVW = W.innerWidth, inkVH = W.innerHeight;
var lasPts = [], lasRaf = null, lastXY = null;
function cssVar(n){ return getComputedStyle(root).getPropertyValue('--'+n).trim() || '#D7263D'; }
function sizeInk(){
  var dpr = W.devicePixelRatio || 1;
  var kx = W.innerWidth / inkVW, ky = W.innerHeight / inkVH;
  if(kx !== 1 || ky !== 1){
    Object.keys(inkBy).forEach(function(i){ inkBy[i].forEach(function(st){
      st.p.forEach(function(pt){ pt[0] *= kx; pt[1] *= ky; }); }); });
    inkVW = W.innerWidth; inkVH = W.innerHeight;
  }
  cv.width = Math.round(W.innerWidth*dpr); cv.height = Math.round(W.innerHeight*dpr);
  cv.style.width = W.innerWidth+'px'; cv.style.height = W.innerHeight+'px';
  ctx.setTransform(dpr,0,0,dpr,0,0); redrawInk();
}
function redrawInk(){
  ctx.clearRect(0,0,W.innerWidth,W.innerHeight);
  ctx.lineCap='round'; ctx.lineJoin='round';
  var glass = root.getAttribute('data-proj') !== '1';
  strokes.forEach(function(st){ if(glass) glassStroke(st); else flatStroke(st); });
  ctx.lineWidth = 5;
  drawLaser();
}
function flatStroke(st){
  if(st.c === 'rainbow' && !st.col){ rainbowStroke(st); return; }
  ctx.strokeStyle = st.col || cssVar(st.c);
  if(!st.pen){                          /* миша, палець — рівна лінія одним контуром */
    if(st.p.length === 1){ penSegments(st, function(){ return ctx.strokeStyle; }); return; }
    ctx.lineWidth = st.w || 5; ctx.beginPath();
    st.p.forEach(function(pt,i){ i ? ctx.lineTo(pt[0],pt[1]) : ctx.moveTo(pt[0],pt[1]); });
    ctx.stroke();
    return;
  }
  penSegments(st, function(){ return ctx.strokeStyle; });
}
/* Скляний пензель (21.10.2026, учитель: «щоб пензлик малював склом» — стиль mimory).
   Штрих спершу малюється суцільним на прихованому полотні gA (маска), а на екран
   іде двома шарами: 1) тіло — маска з прозорістю й легкою тінню; 2) блік — тонка
   світла лінія по центру. (Перша версія мала ще обідок і зсунутий відблиск —
   учитель: «не дуже гарний, треба простіше».) Прозорість накладаємо на ГОТОВУ
   маску, а не на відрізки: інакше на стиках відрізків пера проступали б темні
   «намистини». Малюємо лише в рамці штриха — повне полотно на кожен рух дороге.
   На проєкторі ([data-proj="1"]) — звичайна суцільна лінія, скло там блякне. */
var gA = el('canvas'), gB = el('canvas'), xA = gA.getContext('2d'), xB = gB.getContext('2d');
function glassSize(){
  var d = W.devicePixelRatio || 1;
  gA.width = gB.width = cv.width; gA.height = gB.height = cv.height;
  xA.setTransform(d,0,0,d,0,0); xB.setTransform(d,0,0,d,0,0);
}
function shapeOf(st, k, dx, dy, col){
  return { c:st.c, h0:st.h0, pen:st.pen, w:(st.w || 5)*k, col:col,
           p:st.p.map(function(q){ return [q[0]+dx, q[1]+dy, q[2] ? q[2]*k : q[2]]; }) };
}
function paintOn(c, st){
  var keep = ctx; ctx = c; c.lineCap = 'round'; c.lineJoin = 'round';
  try { flatStroke(st); } finally { ctx = keep; }
}
function glassStroke(st){
  if(gA.width !== cv.width || gA.height !== cv.height) glassSize();
  var d = W.devicePixelRatio || 1, wMax = st.w || 5, x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  st.p.forEach(function(q){ if(q[2] > wMax) wMax = q[2];
    if(q[0] < x0) x0 = q[0]; if(q[0] > x1) x1 = q[0]; if(q[1] < y0) y0 = q[1]; if(q[1] > y1) y1 = q[1]; });
  var pad = wMax*2 + 24;
  x0 = Math.max(0, Math.floor(x0 - pad)); y0 = Math.max(0, Math.floor(y0 - pad));
  var bw = Math.min(W.innerWidth, Math.ceil(x1 + pad)) - x0, bh = Math.min(W.innerHeight, Math.ceil(y1 + pad)) - y0;
  if(bw <= 0 || bh <= 0) return;
  function blit(g){ ctx.drawImage(g, x0*d, y0*d, bw*d, bh*d, x0, y0, bw, bh); }
  var thin = wMax < 4;
  xA.clearRect(x0, y0, bw, bh); paintOn(xA, st);
  /* 1 · тіло: напівпрозоре, легка тінь */
  ctx.save();
  ctx.globalAlpha = thin ? .8 : .55;
  ctx.shadowColor = 'rgba(19,18,59,.22)'; ctx.shadowBlur = Math.max(4, wMax*.8); ctx.shadowOffsetY = Math.max(1, wMax*.15);
  blit(gA);
  ctx.restore();
  if(thin) return;
  /* 2 · блік: тонка світла лінія по центру штриха */
  xB.clearRect(x0, y0, bw, bh);
  paintOn(xB, shapeOf(st, .28, 0, 0, '#ffffff'));
  ctx.save(); ctx.globalAlpha = .45; blit(gB); ctx.restore();
}
/* Райдужний пензель (15.10.2026): колір іде по колу вздовж лінії — повне коло
   приблизно на 450 px штриха; кожен штрих починає з випадкового кольору (st.h0).
   hsl, а не oklch: canvas зі старих браузерів oklch не розуміє. */
function rainbowStroke(st){
  var d = 0;
  penSegments(st, function(i){
    var p = st.p;
    if(i > 1) d += Math.sqrt(Math.pow(p[i-1][0]-p[i-2][0], 2) + Math.pow(p[i-1][1]-p[i-2][1], 2));
    return 'hsl(' + Math.round(((st.h0 + d * 0.8 - rbShift()) % 360 + 360) % 360) + ',92%,56%)';
  });
}
/* Райдужний штрих переливається (15.10.2026, прохання вчителя): кольори біжать
   уздовж лінії від початку до кінця — 120° за секунду, повне коло за 3 с. Поки на
   слайді є хоч один райдужний штрих, полотно перемальовується щокадру (rbLoop) —
   тепер і поза режимом малювання, бо намальоване лишається видимим.
   «Зменшити рух» у системі — штрих стоїть. */
var RB_STILL = !!(W.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
function rbShift(){ return RB_STILL ? 0 : performance.now() / 1000 * 120; }
var rbRaf = null;
function rbLoop(){
  var any = strokes.some(function(st){ return st.c === 'rainbow'; });
  if(RB_STILL || !any){ rbRaf = null; return; }
  if(!lasRaf) redrawInk();                 /* лазер і так перемальовує щокадру */
  rbRaf = requestAnimationFrame(rbLoop);
}
function rbStart(){ if(!rbRaf && !RB_STILL) rbRaf = requestAnimationFrame(rbLoop); }
/* Перо графічного планшета (15.10.2026): товщина — від натиску. Точка штриха —
   [x, y, w], де w — товщина в цій точці; відрізок малюється товщиною, середньою
   між кінцями, з круглими кінцями — стики не видно. Миша й палець дають w = st.w
   (рівна лінія). colorOf(i) — колір відрізка, що закінчується в i. */
function penSegments(st, colorOf){
  var p = st.p, w0 = st.w || 5;
  if(p.length === 1){                      /* дотик без руху — крапка */
    ctx.fillStyle = colorOf(0); ctx.beginPath();
    ctx.arc(p[0][0], p[0][1], (p[0][2] || w0) / 2, 0, 6.2832); ctx.fill();
    return;
  }
  for(var i = 1; i < p.length; i++){
    ctx.strokeStyle = colorOf(i);
    ctx.lineWidth = ((p[i-1][2] || w0) + (p[i][2] || w0)) / 2;
    ctx.beginPath(); ctx.moveTo(p[i-1][0], p[i-1][1]); ctx.lineTo(p[i][0], p[i][1]); ctx.stroke();
  }
}
/* Натиск → товщина. Перо дає pressure 0…1; миша з натиснутою кнопкою — рівно 0.5,
   палець і старі браузери — 0 або нічого. Тож «справжній» натиск беремо лише від
   pointerType 'pen'. Повзунок товщини (st.w, типово 5) — множник: за типової
   товщини легкий дотик ≈ 1,5 px, повний — ≈ 11 px.
   Згладжування (st.ps) прибирає тремтіння: датчик пера шумить на кілька відсотків. */
function penWidth(st, e){
  if(!st.pen) return st.w;
  var raw = e.pressure > 0 ? e.pressure : (st.ps != null ? st.ps : 0.5);   /* 0 у мить відриву — тримаємо попередній */
  st.ps = st.ps == null ? raw : st.ps * 0.65 + raw * 0.35;
  return (1.2 + 9.6 * Math.pow(st.ps, 1.1)) * st.w / 5;
}
var LAS_MS = 700;
function drawLaser(){
  if(inkMode !== 'laser' || lasPts.length < 2) return;
  var now = performance.now();
  ctx.lineCap='round'; ctx.lineJoin='round';
  for(var i=1;i<lasPts.length;i++){
    var age = now - lasPts[i].t;
    if(age > LAS_MS) continue;
    var k = 1 - age/LAS_MS;
    ctx.globalAlpha = k * 0.85;
    ctx.lineWidth = 3 + 7*k;
    ctx.strokeStyle = cssVar('marker');
    ctx.beginPath();
    ctx.moveTo(lasPts[i-1].x, lasPts[i-1].y);
    ctx.lineTo(lasPts[i].x, lasPts[i].y);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}
function lasLoop(){
  if(inkMode !== 'laser'){ lasRaf = null; return; }
  var now = performance.now();
  while(lasPts.length && now - lasPts[0].t > LAS_MS) lasPts.shift();
  redrawInk();
  lasRaf = requestAnimationFrame(lasLoop);
}

/* «назад»: кожна дія над штрихами кладе в inkUndo[cur] запис, як її відкотити */
function inkDo(op){ (inkUndo[cur] = inkUndo[cur] || []).push(op); if(inkUndo[cur].length > 200) inkUndo[cur].shift(); }
function undoInk(){
  var u = inkUndo[cur]; if(!u || !u.length) return;
  var op = u.pop();
  if(op.add){ var i = strokes.indexOf(op.add); if(i >= 0) strokes.splice(i,1); }
  else if(op.del) strokes.splice(Math.min(op.at, strokes.length), 0, op.del);
  else if(op.clr) Array.prototype.push.apply(strokes, op.clr);
  inkChanged();
}
function clearInk(){
  lasPts = [];
  if(strokes.length){ inkDo({ clr: strokes.slice() }); strokes.length = 0; }
  inkChanged();
}
function clearAllInk(){
  inkBy = {}; inkUndo = {}; strokes = inkBy[cur] = []; lasPts = [];
  inkChanged();
}
/* гумка стирає штрих цілком: шукаємо відрізок, ближчий до точки за півтовщини + запас */
function segDist(x,y,a,b){
  var dx = b[0]-a[0], dy = b[1]-a[1], l = dx*dx + dy*dy;
  var t = l ? Math.max(0, Math.min(1, ((x-a[0])*dx + (y-a[1])*dy) / l)) : 0;
  var px = a[0] + t*dx - x, py = a[1] + t*dy - y;
  return Math.sqrt(px*px + py*py);
}
function eraseAt(x,y){
  var hit = false;
  for(var i = strokes.length - 1; i >= 0; i--){
    var st = strokes[i], p = st.p, r = (st.w || 5) / 2 + Math.max(8, inkW);
    for(var j = 0; j < p.length; j++){
      if(segDist(x, y, p[j ? j-1 : 0], p[j]) <= r + (p[j][2] || 0) / 2){
        inkDo({ del: st, at: i }); strokes.splice(i,1); hit = true; break;
      }
    }
  }
  if(hit) inkChanged();
}

/* Збереження (20.10.2026): штрихи всіх слайдів — у localStorage під KEY + ':ink'.
   Як і таймер уроку, запис старший за 3 години відкидається: наступного дня дек
   відкривається чистим. Пишемо із затримкою — перо дає сотні точок. */
var INK_TTL = 3*3600*1000, inkSaveT = null;
function saveInk(){
  clearTimeout(inkSaveT);
  inkSaveT = setTimeout(function(){
    var out = {}, any = false;
    Object.keys(inkBy).forEach(function(i){
      if(!inkBy[i].length) return;
      any = true;
      out[i] = inkBy[i].map(function(st){
        return { c:st.c, w:st.w, h0:st.h0, pen:st.pen,
          p:st.p.map(function(pt){ return [Math.round(pt[0]*10)/10, Math.round(pt[1]*10)/10, pt[2] ? Math.round(pt[2]*10)/10 : 0]; }) };
      });
    });
    if(!any){ lsDel(KEY + ':ink'); return; }
    ls(KEY + ':ink', JSON.stringify({ t:Date.now(), vw:inkVW, vh:inkVH, s:out }));
  }, 400);
}
(function loadInk(){
  var raw = ls(KEY + ':ink'); if(!raw) return;
  try{
    var d = JSON.parse(raw);
    if(!d || !d.s || Date.now() - d.t > INK_TTL){ lsDel(KEY + ':ink'); return; }
    var kx = W.innerWidth / (d.vw || W.innerWidth), ky = W.innerHeight / (d.vh || W.innerHeight);
    Object.keys(d.s).forEach(function(i){
      if(+i >= slides.length) return;
      inkBy[i] = d.s[i].map(function(st){
        st.p.forEach(function(pt){ pt[0] *= kx; pt[1] *= ky; });
        return st;
      });
    });
  }catch(err){ lsDel(KEY + ':ink'); }
})();
function inkChanged(){
  inkBy[cur] = strokes;
  if(ctx) redrawInk();
  rbStart();
  if(inkbar) markInkbar();
  saveInk();
}
/* applyState кличе це при кожному переході: полотно показує штрихи нового слайда */
function inkSwap(){
  drawing = erasing = false; lasPts = [];
  strokes = inkBy[cur] = inkBy[cur] || [];
  if(ctx) redrawInk();
  rbStart(); markInkbar();
}

function setInk(mode){
  inkMode = mode;
  if(mode === 'laser'){
    /* цятку одразу ставимо туди, де курсор був востаннє, а не в куток */
    var p = lastXY || [W.innerWidth/2, W.innerHeight/2];
    las.style.left = p[0]+'px'; las.style.top = p[1]+'px';
    if(!lasRaf) lasRaf = requestAnimationFrame(lasLoop);
  } else {
    lasPts = [];
    if(lasRaf){ cancelAnimationFrame(lasRaf); lasRaf = null; }
    if(ctx) redrawInk();
  }
  rbStart();
  cv.classList.toggle('on', mode !== 'off');
  cv.classList.toggle('laser', mode === 'laser');
  cv.classList.toggle('erase', mode === 'erase');
  las.classList.toggle('on', mode === 'laser');
  inkbar.classList.toggle('on', mode !== 'off');
  $$('button[data-a="laser"]',inkbar).forEach(function(b){ b.setAttribute('aria-pressed', String(mode==='laser')); });
  $$('button[data-a="erase"]',inkbar).forEach(function(b){ b.setAttribute('aria-pressed', String(mode==='erase')); });
  var btn = $('#btnInk'); if(btn) btn.setAttribute('aria-pressed', String(mode !== 'off'));
  if(mode === 'off') las.classList.remove('on');
  markInkbar();
}
on(cv,'pointerdown',function(e){
  if(inkMode === 'erase'){ erasing = true; capture(cv,e.pointerId); eraseAt(e.clientX, e.clientY); return; }
  if(inkMode !== 'pen') return;
  drawing = true; capture(cv,e.pointerId);
  var st = { c:inkCol, w:inkW, h0:Math.floor(Math.random()*360), pen: e.pointerType === 'pen', p:[] };
  st.p.push([e.clientX, e.clientY, st.pen ? penWidth(st, e) : 0]);
  strokes.push(st); inkDo({ add: st }); redrawInk();
  if(st.c === 'rainbow') rbStart();
});
on(cv,'pointermove',function(e){
  lastXY = [e.clientX, e.clientY];
  if(inkMode === 'laser'){
    las.style.left = e.clientX+'px'; las.style.top = e.clientY+'px';
    lasPts.push({x:e.clientX, y:e.clientY, t:performance.now()});
    redrawInk();          /* малюємо одразу, не чекаючи кадру: слід має бути
                             видно навіть там, де анімацію притишено */
    return;
  }
  if(erasing){ eraseAt(e.clientX, e.clientY); return; }
  if(!drawing) return;
  var st = strokes[strokes.length-1];
  /* перо шле 200+ точок за секунду, браузер між кадрами склеює їх в одну подію —
     беремо всі, інакше швидка лінія ламається на кути */
  var evs = (e.getCoalescedEvents && e.getCoalescedEvents()) || [];
  if(!evs.length) evs = [e];
  evs.forEach(function(c){ st.p.push([c.clientX, c.clientY, st.pen ? penWidth(st, c) : 0]); });
  redrawInk();
});
['pointerup','pointercancel'].forEach(function(t){ on(cv,t,function(){
  if(drawing || erasing) inkChanged();
  drawing = erasing = false;
}); });
on(inkbar,'click',function(e){
  e.stopPropagation();
  var b = e.target.closest('button'); if(!b) return;
  if(b.classList.contains('sw')){
    inkCol = b.dataset.c; ls('deckpref:inkc', inkCol);
    setInk('pen');
    return;
  }
  var a = b.dataset.a;
  if(a === 'clear') clearInk();
  else if(a === 'undo') undoInk();
  else if(a === 'laser') setInk(inkMode === 'laser' ? 'pen' : 'laser');
  else if(a === 'erase') setInk(inkMode === 'erase' ? 'pen' : 'erase');
  else setInk('off');
});
on(wdIn,'input',function(){ inkW = +wdIn.value || 5; ls('deckpref:inkw', inkW); markInkbar(); });
/* після відпускання повзунок віддає фокус — інакше пробіл і стрілки лишаються в ньому */
on(wdIn,'change',function(){ wdIn.blur(); });
on(D,'pointermove',function(e){ if(inkMode === 'off') lastXY = [e.clientX, e.clientY]; }, true);
on(W,'resize',sizeInk);
inkSwap();
sizeInk();

/* ─────────────────────────────────────────────────────────────────────
   A7 · довідка + A6 · друк + A8 · тема і проєктор
   ───────────────────────────────────────────────────────────────────── */
var help = el('dialog'); help.id = 'help';
/* <dialog> з'явився лише в Safari 15.4. Старіший рушій бачить невідомий тег
   без showModal — вікно довідки тоді просто перемикаємо атрибутом open,
   а вигляд дає клас .dlg-old у стилях (фіксоване по центру, з тінню). */
if(!help.showModal){
  help.className = 'dlg-old';
  help.showModal = function(){ help.setAttribute('open',''); };
  help.close = function(){ help.removeAttribute('open'); };
}
help.innerHTML =
 '<div class="dhd"><h2>Клавіші й режими</h2><button type="button" data-close>Закрити</button></div>' +
 '<div class="dbd">' +
   '<div class="keys">' +
     '<span class="k"><kbd>пробіл</kbd> <kbd>→</kbd></span><span>показати наступне / далі</span>' +
     '<span class="k"><kbd>←</kbd></span><span>сховати останнє / назад</span>' +
     '<span class="k"><kbd>O</kbd></span><span>огляд усіх слайдів</span>' +
     '<span class="k"><kbd>T</kbd></span><span>таймер завдання: почати / пауза</span>' +
     '<span class="k"><kbd>U</kbd></span><span>таймер уроку (Shift+U — спочатку)</span>' +
     '<span class="k"><kbd>D</kbd></span><span>маркер — писати по слайду</span>' +
     '<span class="k"><kbd>L</kbd></span><span>лазерна цятка</span>' +
     '<span class="k"><kbd>E</kbd></span><span>гумка — стирає штрих, якого торкнулась</span>' +
     '<span class="k"><kbd>Ctrl</kbd> <kbd>Z</kbd></span><span>скасувати останній штрих</span>' +
     '<span class="k"><kbd>C</kbd></span><span>стерти намальоване на слайді (Shift+C — у всьому деку)</span>' +
     '<span class="k"><kbd>B</kbd></span><span>затемнити екран — увага на вчителя</span>' +
     '<span class="k"><kbd>H</kbd></span><span>сховати низ слайда (лишається умова) — місце писати пером; ще раз — повернути</span>' +
     '<span class="k"><kbd>F</kbd></span><span>на весь екран</span>' +
     '<span class="k"><kbd>Y</kbd></span><span>тема: світла / темна / як у системі; колір — кнопка ◐ на панелі</span>' +
     '<span class="k"><kbd>P</kbd></span><span>режим проєктора (чорне на білому)</span>' +
     '<span class="k"><kbd>Home</kbd> <kbd>End</kbd></span><span>перший / останній слайд</span>' +
     '<span class="k"><kbd>?</kbd></span><span>ця довідка</span>' +
   '</div>' +
   '<div style="margin-top:18px;border-top:2px solid var(--edge);padding-top:14px">' +
     '<div style="font-family:MMGrot,Manrope,sans-serif;font-weight:600;font-size:12px;letter-spacing:.14em;text-transform:uppercase;color:var(--soft);margin-bottom:10px">Друк і роздатка</div>' +
     '<div style="display:flex;gap:8px;flex-wrap:wrap">' +
       '<button type="button" data-print="teacher">Друк з відповідями</button>' +
       '<button type="button" data-print="student">Друк для учнів</button>' +
     '</div>' +
     '<p style="font-size:14px;color:var(--soft);margin-top:9px">Кожен слайд ляже на свою сторінку А4. У варіанті для учнів місця відповідей лишаються порожніми.</p>' +
   '</div>' +
   '<div style="margin-top:18px;border-top:2px solid var(--edge);padding-top:14px;display:grid;gap:10px">' +
     '<label style="display:flex;align-items:center;gap:10px;font-size:15px"><input type="checkbox" id="optMute"> вимкнути сигнал таймера</label>' +
     '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">' +
       '<span style="font-size:14px;color:var(--soft)">Фон:</span>' +
       '<button type="button" data-bg="">клітинка</button><button type="button" data-bg="dots">крапки</button>' +
       '<button type="button" data-bg="lines">лінійка</button><button type="button" data-bg="plain">чисто</button></div>' +
     '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">' +
       '<span style="font-size:14px;color:var(--soft)">Перехід:</span>' +
       '<button type="button" data-fx="slide">зсув</button><button type="button" data-fx="lift">підйом</button>' +
       '<button type="button" data-fx="page">сторінка</button><button type="button" data-fx="fade">розчинення</button>' +
       '<button type="button" data-fx="none">без</button></div>' +
     '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">' +
       '<span style="font-size:14px;color:var(--soft)">Картки:</span>' +
       '<button type="button" data-cards="">мʼякі</button><button type="button" data-cards="now">рамкою</button>' +
       '<button type="button" data-cards="tab">наліпкою</button></div>' +
   '</div>' +
 '</div>';
D.body.appendChild(help);
function markPrefBtns(){
  ['bg','fx','cards'].forEach(function(k){
    var v = root.getAttribute('data-'+k) || '';
    $$('[data-'+k+']', help).forEach(function(b){
      b.setAttribute('aria-pressed', String((b.getAttribute('data-'+k)||'') === v));
    });
  });
  var m = $('#optMute'); if(m) m.checked = ls('deckpref:mute') === '1';
}
on(help,'click',function(e){
  var b = e.target.closest('button'); if(!b) return;
  if(b.hasAttribute('data-close')){ help.close(); return; }
  if(b.hasAttribute('data-print')){
    root.setAttribute('data-print', b.getAttribute('data-print'));
    help.close(); setTimeout(function(){ W.print(); }, 60); return;
  }
  ['bg','fx','cards'].forEach(function(k){
    if(b.hasAttribute('data-'+k)){ pref(k, b.getAttribute('data-'+k)); markPrefBtns(); }
  });
});
on(help,'change',function(e){
  if(e.target.id === 'optMute') ls('deckpref:mute', e.target.checked ? '1' : '0');
});
function openHelp(){ markPrefBtns(); help.showModal(); }

var THEMES = ['','light','dark'];
function cycleTheme(){
  var i = THEMES.indexOf(root.getAttribute('data-theme') || '');
  pref('theme', THEMES[(i+1) % THEMES.length]);
  if(typeof markTh === 'function') markTh();
}
function toggleProj(){ pref('proj', root.getAttribute('data-proj') === '1' ? '' : '1'); }

/* A8a · вибір теми на уроці (з 15.10.2026): кнопка ◐ відкриває панель —
   світла / темна / як у системі і колір палітри (тон --h). Колір пам'ятається
   ОКРЕМО для кожного предмета (deckpref:hue:<data-subject>), щоб алгебра не
   перефарбовувала геометрію. «Як у предмета» — прибрати свій колір. */
var HUES = [['mimory',277],['синій',258],['фіолетовий',295],['малиновий',335],['теракотовий',30],
            ['бурштиновий',65],['зелений',150],['бірюзовий',190],['блакитний',225]];
/* A8b · переливи (15.10.2026): тон --h не стоїть, а ходить своїм діапазоном —
   разом із ним переливаються фон, сітка, рамки, заголовки й акценти. Смислові
   кольори (бірюзова «у зошит», зелена відповідь, малинова «усно») не міняються. */
var RAINBOWS = [['веселка','rb-full'],['захід сонця','rb-sunset'],['океан','rb-ocean'],
                ['північне сяйво','rb-aurora'],['цукерки','rb-candy']];
var HKEY = 'deckpref:hue:' + (root.getAttribute('data-subject') || 'math');
function setHue(v){
  if(v){ root.setAttribute('data-hue', v); ls(HKEY, v); }
  else { root.removeAttribute('data-hue'); lsDel(HKEY); }
  markTh();
}
(function(){ var v = ls(HKEY); if(v && /^(\d+|rb-[a-z]+)$/.test(v)) root.setAttribute('data-hue', v); })();
var thpop = el('div'); thpop.id = 'thpop'; thpop.hidden = true;
thpop.innerHTML =
  '<div class="tp-h">Тема</div>' +
  '<div class="tp-row"><button type="button" data-th="light">☀ світла</button>' +
  '<button type="button" data-th="dark">☾ темна</button><button type="button" data-th="">як у системі</button></div>' +
  '<div class="tp-h">Колір</div>' +
  '<div class="tp-row tp-sw">' + HUES.map(function(h){
    return '<button type="button" data-hue="' + h[1] + '" title="' + h[0] + '" aria-label="' + h[0] + '" style="--sw:' + h[1] + '"></button>';
  }).join('') + '</div>' +
  '<div class="tp-h">Переливи</div>' +
  '<div class="tp-row tp-sw tp-rb">' + RAINBOWS.map(function(h){
    return '<button type="button" data-hue="' + h[1] + '" title="' + h[0] + '" aria-label="' + h[0] + '"></button>';
  }).join('') + '</div>' +
  '<div class="tp-row"><button type="button" data-hue="">як у предмета</button></div>';
D.body.appendChild(thpop);
function markTh(){
  var t = root.getAttribute('data-theme') || '', h = root.getAttribute('data-hue') || '';
  $$('[data-th]', thpop).forEach(function(b){ b.setAttribute('aria-pressed', String(b.getAttribute('data-th') === t)); });
  $$('[data-hue]', thpop).forEach(function(b){ b.setAttribute('aria-pressed', String(b.getAttribute('data-hue') === h)); });
}
function toggleThPop(){
  thpop.hidden = !thpop.hidden;
  if(!thpop.hidden){
    markTh();
    var bt = $('#btnTh');
    if(bt){ var r = bt.getBoundingClientRect();
      thpop.style.right = Math.max(8, W.innerWidth - r.right) + 'px';
      thpop.style.bottom = (W.innerHeight - r.top + 8) + 'px'; }
  }
}
on(thpop,'click',function(e){
  e.stopPropagation();
  var b = e.target.closest('button'); if(!b) return;
  if(b.hasAttribute('data-th')){ pref('theme', b.getAttribute('data-th')); markTh(); }
  if(b.hasAttribute('data-hue')) setHue(b.getAttribute('data-hue'));
});
on(D,'click',function(e){ if(!thpop.hidden && !e.target.closest('#thpop,#btnTh')) thpop.hidden = true; });
on(D,'keydown',function(e){ if(e.key === 'Escape' && !thpop.hidden){ thpop.hidden = true; } }, true);

/* B · затемнення екрана */
var black = el('div');
black.style.cssText = 'position:fixed;inset:0;z-index:40;background:#000;display:none';
D.body.appendChild(black);
function toggleBlack(){ black.style.display = black.style.display === 'block' ? 'none' : 'block'; }
on(black,'click',function(e){ e.stopPropagation(); toggleBlack(); });

/* ─────────────────────────────────────────────────────────────────────
   C2 · розбирання формули
   ───────────────────────────────────────────────────────────────────── */
$$('.fx-leg').forEach(function(leg){
  var eq = leg.previousElementSibling;
  while(eq && !eq.classList.contains('fx')) eq = eq.previousElementSibling;
  if(!eq) return;
  function light(p){
    $$('mark', eq).forEach(function(m){ m.className = (p && m.dataset.p === p) ? ('p'+p) : ''; });
  }
  $$('button', leg).forEach(function(b){
    ['mouseenter','focus','click'].forEach(function(t){ on(b,t,function(e){ e.stopPropagation(); light(b.dataset.p); }); });
    on(b,'mouseleave',function(){ light(null); });
  });
});

/* ─────────────────────────────────────────────────────────────────────
   C3 · числова пряма, яку тягнуть
   ───────────────────────────────────────────────────────────────────── */
var SVGNS = 'http://www.w3.org/2000/svg';
function svgEl(t,a){ var e = D.createElementNS(SVGNS,t); for(var k in a) e.setAttribute(k,a[k]); return e; }
$$('.numline').forEach(function(box){
  var L = +box.dataset.from, Rt = +box.dataset.to;
  var stp = +(box.dataset.step || Math.max(1, Math.round((Rt-L)/20)));
  var bigStep = +(box.dataset.big || stp*10);
  var round = +(box.dataset.round || 0);
  var val = +(box.dataset.value != null ? box.dataset.value : Math.round((L+Rt)/2));
  var X0 = 60, X1 = 740, Y = 96;
  var svg = svgEl('svg',{viewBox:'0 0 800 150', preserveAspectRatio:'xMidYMid meet', role:'img'});
  svg.setAttribute('aria-label','Числова пряма від '+L+' до '+Rt);
  var out = el('div','out');
  function x(v){ return X0 + (v-L)/(Rt-L)*(X1-X0); }
  for(var v = L; v <= Rt; v += stp){
    var big = (v % bigStep === 0);
    svg.appendChild(svgEl('line',{class: big?'tkb':'tk', x1:x(v), y1:Y-(big?15:8), x2:x(v), y2:Y+(big?15:8)}));
    if(big){ var tx = svgEl('text',{class:'b', x:x(v), y:Y+40, 'text-anchor':'middle'}); tx.textContent = v; svg.appendChild(tx); }
  }
  svg.appendChild(svgEl('line',{class:'ax', x1:X0-22, y1:Y, x2:X1+22, y2:Y}));
  var dot = svgEl('circle',{class:'dot', cx:x(val), cy:Y, r:11});
  var lbl = svgEl('text',{class:'b', x:x(val), y:Y-28, 'text-anchor':'middle'});
  svg.appendChild(dot); svg.appendChild(lbl);
  box.appendChild(svg); box.appendChild(out);
  function paintNl(){
    dot.setAttribute('cx', x(val)); lbl.setAttribute('x', x(val)); lbl.textContent = val;
    if(round > 1){
      var near = Math.round(val/round)*round;
      out.innerHTML = val + ' ≈ <b style="color:var(--check)">' + near + '</b>';
    } else out.textContent = val;
  }
  var down = false;
  function setFrom(e){
    var r = svg.getBoundingClientRect();
    var vx = (e.clientX - r.left) / r.width * 800;
    var v = L + (vx - X0)/(X1 - X0)*(Rt - L);
    val = Math.min(Rt, Math.max(L, Math.round(v)));
    paintNl();
  }
  on(svg,'pointerdown',function(e){ e.stopPropagation(); down = true; capture(svg,e.pointerId); setFrom(e); });
  on(svg,'pointermove',function(e){ if(down) setFrom(e); });
  ['pointerup','pointercancel'].forEach(function(t){ on(svg,t,function(){ down = false; }); });
  paintNl();
});

/* ─────────────────────────────────────────────────────────────────────
   C4 · додавання стовпчиком із переносами по кроках
   ───────────────────────────────────────────────────────────────────── */
$$('.coladd').forEach(function(box){
  var a = String(box.dataset.a||''), b = String(box.dataset.b||'');
  var n = Math.max(a.length, b.length);
  var A = a.padStart(n,' '), B = b.padStart(n,' ');
  var sum = String(+a + +b), W_ = Math.max(n, sum.length);
  A = A.padStart(W_,' '); B = B.padStart(W_,' ');
  var S = sum.padStart(W_,' ');

  /* кроки справа наліво: цифра результату і чи є перенос далі */
  var steps = [], carry = 0, names = ['одиниці','десятки','сотні','тисячі','десятки тисяч','сотні тисяч'];
  for(var k = 0; k < W_; k++){
    var da = +(A[W_-1-k].trim() || 0), db = +(B[W_-1-k].trim() || 0);
    var t = da + db + carry;
    var digit = t % 10, nc = t >= 10 ? 1 : 0;
    var txt = (names[k] || ('розряд '+(k+1))) + ': ' + da + ' + ' + db +
              (carry ? ' + ' + carry : '') + ' = ' + t +
              (nc ? '. Пишемо ' + digit + ', ' + nc + ' — у памʼять.' : '. Переносу немає.');
    steps.push({ col:k, digit:digit, carry:nc, txt:txt });
    carry = nc;
  }
  if(carry) steps[steps.length-1].txt = steps[steps.length-1].txt.replace(/\.$/,'') + '';

  var tb = el('table','cl');
  function row(cls){ var r = el('tr', cls); tb.appendChild(r); return r; }
  var rc = row('c'), r1 = row(''), r2 = row('r'), r3 = row('');
  rc.appendChild(el('td'));                       /* під знак «+» */
  for(var i=0;i<W_;i++) rc.appendChild(el('td'));
  r1.appendChild(el('td','op'));
  for(i=0;i<W_;i++){ var td = el('td'); td.textContent = A[i].trim(); td.dataset.col = W_-1-i; r1.appendChild(td); }
  var opd = el('td','op'); opd.textContent = '+'; r2.appendChild(opd);
  for(i=0;i<W_;i++){ var td2 = el('td','d'); td2.textContent = B[i].trim(); td2.dataset.col = W_-1-i; r2.appendChild(td2); }
  r3.appendChild(el('td','op'));
  for(i=0;i<W_;i++){ var td3 = el('td','blank'); td3.textContent = S[i].trim(); td3.dataset.res = W_-1-i; r3.appendChild(td3); }

  var say = el('div','say');
  var ctr = el('div');
  ctr.style.cssText = 'display:flex;gap:8px;justify-content:center;margin-top:10px;flex-wrap:wrap';
  ctr.innerHTML = '<button type="button" data-a="go">Наступний розряд</button>' +
                  '<button type="button" data-a="rst">Спочатку</button>';
  box.appendChild(tb); box.appendChild(say); box.appendChild(ctr);

  var at = 0;
  function reset(){
    at = 0; say.textContent = '';
    $$('td[data-col]',tb).forEach(function(t){ t.classList.remove('hi'); });
    $$('td[data-res]',tb).forEach(function(t){ t.classList.add('blank'); });
    $$('tr.c td',tb).forEach(function(t){ t.textContent=''; t.classList.remove('on'); });
    fit();
  }
  function step(){
    if(at >= steps.length) return;
    var s = steps[at];
    $$('td[data-col]',tb).forEach(function(t){ t.classList.toggle('hi', +t.dataset.col === s.col); });
    var res = $('td[data-res="'+s.col+'"]',tb); if(res) res.classList.remove('blank');
    if(s.carry){
      var cCell = rc.children[W_ - (s.col+1)];   /* +1 зсув під «+», ще +1 у наступний розряд */
      if(cCell){ cCell.textContent = '1'; cCell.classList.add('on'); }
    }
    say.textContent = s.txt;
    at++;
    if(at >= steps.length){
      var extra = $('td[data-res="'+W_+'"]',tb);
      if(extra) extra.classList.remove('blank');
    }
    fit();
  }
  on(ctr,'click',function(e){
    var b2 = e.target.closest('button'); if(!b2) return;
    e.stopPropagation();
    b2.dataset.a === 'go' ? step() : reset();
  });
  reset();
});

/* ─────────────────────────────────────────────────────────────────────
   C4b · віднімання стовпчиком: кожна цифра — окремий крок по пробілу
   <div class="colsub" data-a="381064" data-b="27569"></div>
   Кроки — це .hide-рядки журналу, тож їх гортає звичайний пробіл/←,
   а стан стовпчика малюється з того, скільки рядків уже відкрито.
   Позика — окремий крок перед відніманням: спершу «звідки взяли»,
   потім «що від чого віднімаємо». data-check="0" — без перевірки.
   ───────────────────────────────────────────────────────────────────── */
$$('.colsub').forEach(function(box){
  var a = String(box.dataset.a||'').replace(/\D/g,''), b = String(box.dataset.b||'').replace(/\D/g,'');
  if(!a || !b || +a < +b) return;
  var n = a.length, R = String(+a - +b);
  var NOM = ['Одиниці','Десятки','Сотні','Тисячі','Десятки тисяч','Сотні тисяч','Мільйони','Десятки мільйонів'];
  var ONE = ['1 одиницю','1 десяток','1 сотню','1 тисячу','1 десяток тисяч','1 сотню тисяч','1 мільйон','1 десяток мільйонів'];
  var TEN = ['10 одиниць','10 десятків','10 сотень','10 тисяч','10 десятків тисяч','10 сотень тисяч','10 мільйонів'];
  var INS = ['одиницями','десятками','сотнями','тисячами','десятками тисяч','сотнями тисяч','мільйонами','десятками мільйонів'];
  var LOC = ['в одиницях','у десятках','у сотнях','у тисячах','у десятках тисяч','у сотнях тисяч','у мільйонах','у десятках мільйонів'];
  function nm(k,arr){ return arr[k] || ('розряд ' + (k+1)); }
  function fmt(s){ return String(s).replace(/\B(?=(\d{3})+(?!\d))/g,' '); }

  var A = [], B = [];                     /* індекс = розряд справа, 0 — одиниці */
  for(var k=0;k<n;k++){ A[k] = +a[n-1-k]; B[k] = k < b.length ? +b[b.length-1-k] : null; }
  var w = A.slice(), res = [], snaps = [], log = [];
  function snap(hi, lend, sh, lg){
    snaps.push({ w:w.slice(), res:res.slice(), hi:hi, lend:lend||[] });
    log.push({ sh:sh, lg:lg });
  }
  snap(-1, [], 'Записали розряд під розрядом',
    'Більше число — зверху. Одиниці пишемо під одиницями, десятки під десятками і так далі. ' +
    'Віднімаємо справа наліво: починаємо з одиниць.');

  for(k=0;k<n;k++){
    var y = B[k] == null ? 0 : B[k], was = w[k] !== A[k];
    if(w[k] < y){
      var j = k+1; while(w[j] === 0) j++;
      var lg = nm(k,NOM) + ': зверху ' + w[k] + ', знизу ' + y + '. З ' + w[k] + ' відняти ' + y +
               ' не можна — зверху менше. Позичаємо в сусіда зліва. ';
      if(j > k+1){
        lg += 'Але ' + LOC[k+1] + ' — 0, позичати нічого' +
              (j > k+2 ? ', і далі теж нулі' : '') + '. Ідемо лівіше, поки не знайдемо не нуль: ' +
              LOC[j] + ' є ' + w[j] + '. ';
      }
      var lend = [];
      for(var t=j; t>k; t--){
        lend.push(t);
        lg += 'Беремо ' + nm(t,ONE) + ' = ' + nm(t-1,TEN) + ': ' + LOC[t] + ' ' + w[t] + ' → ' + (w[t]-1) +
              ', ' + LOC[t-1] + ' ' + w[t-1] + ' → ' + (w[t-1]+10) + '. ';
        w[t] -= 1; w[t-1] += 10;
      }
      if(j > k+1) lg += 'Бачиш: кожен нуль спершу став 10, а потім віддав 1 праворуч — тому він стає 9. ';
      lg += 'У зошиті ставимо крапку над цифрою, у якої позичили.';
      snap(k, lend, nm(k,NOM) + ': ' + (w[k]-10) + ' − ' + y + ' не можна → позичаємо', lg);
    }
    var d = w[k] - y, lead = k >= R.length;
    res[k] = lead ? null : d;
    var sh = nm(k,NOM) + ': ' + w[k] + ' − ' + y + ' = ' + d;
    var txt = nm(k,NOM) + ': ';
    if(w[k] >= 10) txt += 'після позики зверху ' + w[k] + ', ';
    else if(was) txt += 'тут було ' + A[k] + ', але звідси позичили — лишилось ' + w[k] + '; ';
    else txt += 'зверху ' + w[k] + ', ';
    txt += B[k] == null ? 'знизу цифри немає — віднімаємо 0. ' : ('знизу ' + y + '. ');
    txt += w[k] + ' − ' + y + ' = ' + d + '. ';
    txt += lead ? 'Це найлівіша цифра, і вийшов 0 — нуль на початку числа не пишемо.'
                : 'Пишемо ' + d + ' під ' + nm(k,INS) + '.';
    if(lead) sh += ' — не пишемо';
    snap(k, [], sh, txt);
  }
  if(box.dataset.check !== '0'){
    snap(-1, [], 'Перевірка: ' + fmt(R) + ' + ' + fmt(b) + ' = ' + fmt(a) + ' ✓',
      'Відповідь: ' + fmt(R) + '. Перевіряємо додаванням: різниця + відʼємник = зменшуване. ' +
      fmt(R) + ' + ' + fmt(b) + ' = ' + fmt(+R + +b) + ' — збіглося з тим, від чого віднімали. Правильно!');
  }

  /* таблиця: рядок позик, зменшуване, відʼємник, різниця */
  var tb = el('table','cl');
  function row(cls){ var r = el('tr', cls); tb.appendChild(r); return r; }
  var rw = row('w'), r1 = row(''), r2 = row(''), r3 = row('r');
  var cells = { w:[], a:[], b:[], r:[] };
  [rw,r1,r2,r3].forEach(function(r,i){
    var op = el('td','op'); if(i === 1){ op.textContent = '−'; op.rowSpan = 2; r.appendChild(op); }
    else if(i !== 2) r.appendChild(op);
  });
  for(var i=n-1;i>=0;i--){
    var cw = el('td'), ca = el('td'), cb = el('td','d'), cr = el('td','d');
    ca.textContent = A[i]; cb.textContent = B[i] == null ? '' : B[i];
    cells.w[i]=cw; cells.a[i]=ca; cells.b[i]=cb; cells.r[i]=cr;
    rw.appendChild(cw); r1.appendChild(ca); r2.appendChild(cb); r3.appendChild(cr);
  }
  /* лінія лише під цифрами відповіді й відʼємника — як у зошиті */
  var say = el('div','say');
  var ol = el('ol','cs-log');
  log.forEach(function(L,i){ var li = el('li', i ? 'hide' : '', L.sh); ol.appendChild(li); });
  var left = el('div','cs-l'); left.appendChild(tb); left.appendChild(say);
  box.appendChild(left); box.appendChild(ol);

  box.__paint = function(){
    var lis = $$('li', ol), shown = 0;
    lis.forEach(function(li,i){ if(!i || li.classList.contains('on')) shown = i+1; });
    var s = snaps[shown-1];
    lis.forEach(function(li,i){ li.classList.toggle('now', i === shown-1); li.classList.toggle('past', i < shown-1); });
    for(var k=0;k<n;k++){
      var ch = s.w[k] !== A[k];
      cells.w[k].textContent = ch ? s.w[k] : '';
      cells.a[k].classList.toggle('x', ch);
      cells.r[k].textContent = s.res[k] == null ? '' : s.res[k];
      [cells.a[k],cells.b[k],cells.r[k],cells.w[k]].forEach(function(c){
        c.classList.toggle('hi', k === s.hi);
        c.classList.toggle('lend', s.lend.indexOf(k) >= 0);
      });
    }
    say.textContent = log[shown-1].lg.replace(/ ([−=→+]) /g,'\u00a0$1\u00a0');
    fit();
  };
  box.__paint();
});

/* ─────────────────────────────────────────────────────────────────────
   C5 · вибір відповіді
   Класний дек: клік — зелене/червоне й data-why у .quiz-say під тестом.
   C5b · самостійне опрацювання (з 07.12.2026, 7-І алг. 42) — <html data-self="7І-А42">:
     <div class="quiz" data-n="3"> <button data-ok="1" data-why="…">…</button> … </div>
     <p class="quiz-say"></p>            — пояснення саме до обраної пастки
     <div class="quiz-hint">…</div>      — підказка; двигун ставить кнопку «Підказка»
     <div class="quiz-sol">…</div>       — повний розвʼязок, видно лише після правильної
     data-free на .quiz — задача за бажанням: далі можна й без відповіді.
   Неправильний варіант гасне, учень обирає ще раз; поки задача не розвʼязана,
   «далі» не пускає. Спроби (літери по черзі, * — брав підказку) лежать у
   localStorage і складаються в код-рядок .selfcode, який учень надсилає
   вчителеві в Teams; розбирає код tools/код_опрацювання.py. .selfrate > button[data-v]
   — самооцінка 1–5, теж іде в код. Імені й оцінки в коді немає.
   ───────────────────────────────────────────────────────────────────── */
var SELF = root.getAttribute('data-self') || '';
var LET = 'АБВГДЕЄЖ';
var selfLog = {};
if(SELF){ try{ selfLog = JSON.parse(ls(KEY + ':self') || '{}') || {}; }catch(err){ selfLog = {}; } }
function selfSave(){ ls(KEY + ':self', JSON.stringify(selfLog)); selfCode(); }
function sib(q, cls){
  var p = q.parentNode;
  return p ? $$('.' + cls, p).filter(function(x){ return x.parentNode === p; })[0] || null : null;
}
function hash4(t){
  var h = 5381;
  for(var i = 0; i < t.length; i++) h = ((h * 33) ^ t.charCodeAt(i)) & 0xffff;
  return ('000' + h.toString(16).toUpperCase()).slice(-4);
}
function selfCode(){
  var box = $$('.selfcode'); if(!box.length) return;
  var parts = $$('.quiz[data-n]').map(function(q){
    var r = selfLog[q.dataset.n] || {};
    return q.dataset.n + ':' + (r.h ? '*' : '') + (r.a || '—');
  });
  var body = SELF + '|' + parts.join(' ') + '|С' + (selfLog.s || '—');
  var code = body + '|#' + hash4(body);
  box.forEach(function(b){ var t = $('.code', b) || b; t.textContent = code; });
  var solved = $$('.quiz[data-n]').filter(function(q){ return q.classList.contains('done'); }).length;
  var first = $$('.quiz[data-n]').filter(function(q){
    var r = selfLog[q.dataset.n]; return r && r.a && r.a.length === 1 && q.classList.contains('done');
  }).length;
  $$('.selfstat').forEach(function(x){
    x.textContent = 'Розвʼязано ' + solved + ' з ' + $$('.quiz[data-n]').length +
                    ', з першої спроби — ' + first + '.';
  });
}
function quizDone(q){ return q.classList.contains('done'); }
function blocking(i){
  if(!SELF || !slides[i]) return null;
  return $$('.quiz', slides[i]).filter(function(q){ return !quizDone(q) && !q.hasAttribute('data-free'); })[0] || null;
}
function nudge(q){
  var say = sib(q, 'quiz-say');
  if(say) say.innerHTML = '<b>Спершу обери відповідь</b> — тоді підемо далі. Не виходить — натисни «Підказка».';
  q.classList.remove('nudge'); void q.offsetWidth; q.classList.add('nudge');
  fit();
}
$$('.quiz').forEach(function(q){
  var say = q.nextElementSibling && q.nextElementSibling.classList.contains('quiz-say')
          ? q.nextElementSibling : sib(q, 'quiz-say');
  var btns = $$('button', q);
  var hint = sib(q, 'quiz-hint'), sol = sib(q, 'quiz-sol'), n = q.dataset.n;
  if(SELF) btns.forEach(function(b, i){
    if(!$('.l', b)) b.insertBefore(el('span', 'l', LET.charAt(i)), b.firstChild);
  });
  var hb = null;
  if(hint){
    hb = el('button', 'quiz-hb', 'Підказка'); hb.type = 'button';
    hint.parentNode.insertBefore(hb, hint);
    on(hb, 'click', function(e){
      e.stopPropagation();
      hint.classList.add('on'); hb.disabled = true;
      if(SELF && n && !quizDone(q)){ (selfLog[n] = selfLog[n] || {}).h = 1; selfSave(); }
      fit(); refit();
    });
  }
  function finish(){
    q.classList.add('done');
    btns.forEach(function(x){ x.disabled = true; });
    if(sol) sol.classList.add('on');
    if(hb) hb.disabled = true;
  }
  btns.forEach(function(b, i){
    on(b,'click',function(e){
      e.stopPropagation();
      if(b.disabled) return;
      var ok = b.dataset.ok === '1';
      b.classList.remove('ok','no'); void b.offsetWidth;
      b.classList.add(ok ? 'ok' : 'no');
      if(say) say.innerHTML = b.dataset.why ||
        (ok ? 'Правильно.' : (SELF ? 'Ні. Подумай ще й обери інший варіант.' : 'Ні, спробуймо ще.'));
      if(SELF){
        if(!ok){ b.disabled = true; if(b.dataset.why && say) say.innerHTML += ' <b>Обери інший варіант.</b>'; }
        if(n && !quizDone(q)){ var r = selfLog[n] = selfLog[n] || {}; r.a = (r.a || '') + LET.charAt(i); selfSave(); }
        if(ok){ finish(); selfCode(); }
      } else if(ok) btns.forEach(function(x){ x.disabled = true; });
      fit(); refit();
    });
  });
  /* повернувся на сторінку — розвʼязане лишається розвʼязаним */
  var r0 = SELF && n ? selfLog[n] : null;
  if(r0){
    if(r0.h && hint){ hint.classList.add('on'); if(hb) hb.disabled = true; }
    (r0.a || '').split('').forEach(function(c){
      var b = btns[LET.indexOf(c)]; if(!b) return;
      var ok = b.dataset.ok === '1';
      b.classList.add(ok ? 'ok' : 'no');
      if(!ok) b.disabled = true; else if(say) say.innerHTML = b.dataset.why || 'Правильно.';
    });
    if(btns.some(function(b){ return b.classList.contains('ok'); })) finish();
  }
});
$$('.selfrate').forEach(function(box){
  var bs = $$('button[data-v]', box);
  function mark(){ bs.forEach(function(b){ b.classList.toggle('ok', b.dataset.v === String(selfLog.s)); }); }
  bs.forEach(function(b){ on(b,'click',function(e){ e.stopPropagation(); selfLog.s = +b.dataset.v; selfSave(); mark(); }); });
  mark();
});
$$('.selfcode').forEach(function(box){
  var c = $('.copy', box); if(!c) return;
  on(c,'click',function(e){
    e.stopPropagation();
    var t = ($('.code', box) || box).textContent, done = function(){ c.textContent = 'Скопійовано ✓'; };
    if(navigator.clipboard && W.isSecureContext) navigator.clipboard.writeText(t).then(done, function(){});
    else {
      var a = el('textarea'); a.value = t; a.style.cssText = 'position:fixed;opacity:0';
      D.body.appendChild(a); a.select(); try{ D.execCommand('copy'); done(); }catch(err){} a.remove();
    }
  });
});
if(SELF) selfCode();

/* ─────────────────────────────────────────────────────────────────────
   Чип «випадковий номер» — кнопка просто в смужці «як відповідаємо».
   Діапазон: data-to на чипі → data-class-size на <html> → 30.
   У межах одного кола номер не повторюється.
   ───────────────────────────────────────────────────────────────────── */
var pickPools = {};
$$('.mode.pick').forEach(function(chip){
  var from = parseInt(chip.dataset.from || '1', 10);
  var to   = parseInt(chip.dataset.to || root.dataset.classSize || '30', 10);
  if(!(to >= from)){ from = 1; to = 30; }
  var key = from + '-' + to, busy = false;
  var slot = el('b','n','?');
  chip.appendChild(slot);
  chip.setAttribute('role','button');
  chip.setAttribute('tabindex','0');
  chip.setAttribute('aria-label','Витягнути номер від ' + from + ' до ' + to);
  chip.title = 'Натисни — випаде номер від ' + from + ' до ' + to;

  function roll(){
    if(busy) return;
    busy = true;
    if(!pickPools[key] || !pickPools[key].length){
      pickPools[key] = [];
      for(var n = from; n <= to; n++) pickPools[key].push(n);
    }
    var pool = pickPools[key], k = 0, spins = 16;
    chip.classList.add('spin'); chip.classList.remove('done');
    var t = setInterval(function(){
      slot.textContent = from + Math.floor(Math.random() * (to - from + 1));
      if(++k >= spins){
        clearInterval(t);
        chip.classList.remove('spin');
        slot.textContent = pool.splice(Math.floor(Math.random() * pool.length), 1)[0];
        chip.classList.add('done');
        busy = false;
      }
    }, 55);
  }
  on(chip,'click',function(e){ e.stopPropagation(); roll(); });
  on(chip,'keydown',function(e){
    if(e.code === 'Space' || e.code === 'Enter'){ e.preventDefault(); e.stopPropagation(); roll(); }
  });
});

/* ─────────────────────────────────────────────────────────────────────
   C7 · хто відповідає — випадковий номер за журналом, від N до M.
   Саме номер, а не прізвище: дек публікується на сайті, персональних
   даних у ньому бути не може.
   ───────────────────────────────────────────────────────────────────── */
$$('.roster').forEach(function(box){
  var from = parseInt(box.dataset.from || '1', 10);
  var to   = parseInt(box.dataset.to || root.dataset.classSize || '30', 10);
  if(!(to >= from)) { from = 1; to = 30; }

  var win = el('div','win'); win.textContent = '?';
  var go2 = el('button'); go2.type = 'button'; go2.textContent = 'Витягнути';
  var again = el('button'); again.type = 'button'; again.textContent = 'Почати коло';
  box.appendChild(win); box.appendChild(go2); box.appendChild(again);

  var all = [], pool = [];
  for(var n = from; n <= to; n++) all.push(n);
  function fresh(){ pool = all.slice(); }
  /* Лічильник «ще не питали» прибрано 25.09.2026 (вчитель: «дублюючий»):
     скільки номерів лишилось у колі, на уроці не потрібно — важливий сам номер. */
  function say(){}
  on(go2,'click',function(e){
    e.stopPropagation();
    if(!pool.length) fresh();
    var k = 0, spins = 14;
    box.classList.add('spin');
    var t = setInterval(function(){
      win.textContent = '№ ' + all[Math.floor(Math.random()*all.length)];
      if(++k >= spins){
        clearInterval(t); box.classList.remove('spin');
        win.textContent = '№ ' + pool.splice(Math.floor(Math.random()*pool.length),1)[0];
        say();
      }
    },60);
  });
  on(again,'click',function(e){ e.stopPropagation(); fresh(); win.textContent = '?'; });
  fresh();
});

/* ─────────────────────────────────────────────────────────────────────
   C9 · QR-код (байтовий режим, рівень M, версії 1–10)
   Пишемо самі: жодної бібліотеки, жодного інтернету — дек лишається
   одним файлом. Побудова за ISO/IEC 18004.
   ───────────────────────────────────────────────────────────────────── */
function qrMatrix(text){
  /* ── таблиці версій, рівень M ── */
  var DATA_CW = [16,28,44,64,86,108,124,154,182,216];          /* даних, байт */
  var EC_PER  = [10,16,26,18,24,16,18,22,22,26];               /* корекції на блок */
  var BLOCKS  = [[1,0],[1,0],[1,0],[2,0],[2,0],[4,0],[4,0],[2,2],[3,2],[4,1]];
  var ALIGN   = [[],[6,18],[6,22],[6,26],[6,30],[6,34],[6,22,38],[6,24,42],[6,26,46],[6,28,50]];

  /* ── байти вмісту (UTF-8) ── */
  var bytes = [];
  for(var i=0;i<text.length;i++){
    var c = text.charCodeAt(i);
    if(c < 0x80) bytes.push(c);
    else if(c < 0x800){ bytes.push(0xC0|(c>>6), 0x80|(c&63)); }
    else { bytes.push(0xE0|(c>>12), 0x80|((c>>6)&63), 0x80|(c&63)); }
  }
  /* ── версія ── */
  var ver = -1;
  for(i=0;i<10;i++){
    var lenBits = (i+1) < 10 ? 8 : 16;
    if(4 + lenBits + bytes.length*8 <= DATA_CW[i]*8){ ver = i+1; break; }
  }
  if(ver < 0) return null;
  var vi = ver-1, size = 17 + 4*ver, totalData = DATA_CW[vi];

  /* ── бітовий потік ── */
  var bits = [];
  function put(val,len){ for(var b=len-1;b>=0;b--) bits.push((val>>b)&1); }
  put(4,4);
  put(bytes.length, ver < 10 ? 8 : 16);
  bytes.forEach(function(b){ put(b,8); });
  var cap = totalData*8;
  for(i=0;i<4 && bits.length<cap;i++) bits.push(0);
  while(bits.length % 8) bits.push(0);
  var data = [];
  for(i=0;i<bits.length;i+=8){
    var v = 0; for(var j=0;j<8;j++) v = (v<<1)|bits[i+j];
    data.push(v);
  }
  var pad = [0xEC,0x11], pi = 0;
  while(data.length < totalData) data.push(pad[pi++ % 2]);

  /* ── GF(256) ── */
  var EXP = new Array(512), LOG = new Array(256), x = 1;
  for(i=0;i<255;i++){ EXP[i]=x; LOG[x]=i; x<<=1; if(x & 0x100) x ^= 0x11D; }
  for(i=255;i<512;i++) EXP[i] = EXP[i-255];
  function mul(a,b){ return (a===0||b===0) ? 0 : EXP[LOG[a]+LOG[b]]; }
  function genPoly(n){
    var g = [1];
    for(var k=0;k<n;k++){
      var ng = new Array(g.length+1).fill(0);
      for(var m=0;m<g.length;m++){ ng[m] ^= g[m]; ng[m+1] ^= mul(g[m], EXP[k]); }
      g = ng;
    }
    return g;
  }
  function ecFor(block,n){
    var g = genPoly(n), rem = block.concat(new Array(n).fill(0));
    for(var m=0;m<block.length;m++){
      var f = rem[m]; if(!f) continue;
      for(var k=0;k<g.length;k++) rem[m+k] ^= mul(g[k], f);
    }
    return rem.slice(block.length);
  }

  /* ── блоки ── */
  var b1 = BLOCKS[vi][0], b2 = BLOCKS[vi][1], nb = b1+b2;
  var short = Math.floor(totalData/nb);
  var dBlocks = [], eBlocks = [], at = 0;
  for(i=0;i<nb;i++){
    var len = short + (i >= b1 ? 1 : 0);
    var blk = data.slice(at, at+len); at += len;
    dBlocks.push(blk); eBlocks.push(ecFor(blk, EC_PER[vi]));
  }
  var out = [], maxD = Math.max.apply(null, dBlocks.map(function(b){ return b.length; }));
  for(i=0;i<maxD;i++) for(j=0;j<nb;j++) if(i < dBlocks[j].length) out.push(dBlocks[j][i]);
  for(i=0;i<EC_PER[vi];i++) for(j=0;j<nb;j++) out.push(eBlocks[j][i]);

  /* ── полотно ── */
  var m = [], res = [];
  for(i=0;i<size;i++){ m.push(new Array(size).fill(0)); res.push(new Array(size).fill(0)); }
  function setF(r,c,v){ if(r<0||c<0||r>=size||c>=size) return; m[r][c]=v; res[r][c]=1; }
  function finder(r,c){
    for(var dr=-1;dr<=7;dr++) for(var dc=-1;dc<=7;dc++){
      var rr=r+dr, cc=c+dc;
      if(rr<0||cc<0||rr>=size||cc>=size) continue;
      var inb = dr>=0&&dr<=6&&dc>=0&&dc<=6;
      var dark = inb && (dr===0||dr===6||dc===0||dc===6||(dr>=2&&dr<=4&&dc>=2&&dc<=4));
      setF(rr,cc, dark?1:0);
    }
  }
  finder(0,0); finder(0,size-7); finder(size-7,0);
  for(i=8;i<size-8;i++){ setF(6,i,(i%2===0)?1:0); setF(i,6,(i%2===0)?1:0); }
  var ac = ALIGN[vi];
  for(i=0;i<ac.length;i++) for(j=0;j<ac.length;j++){
    var ar=ac[i], acl=ac[j];
    if((ar<=7&&acl<=7)||(ar<=7&&acl>=size-8)||(ar>=size-8&&acl<=7)) continue;
    for(var dr2=-2;dr2<=2;dr2++) for(var dc2=-2;dc2<=2;dc2++){
      var dark2 = Math.max(Math.abs(dr2),Math.abs(dc2)) !== 1;
      setF(ar+dr2, acl+dc2, dark2?1:0);
    }
  }
  for(i=0;i<9;i++){ if(i!==6){ setF(8,i,0); setF(i,8,0); } }
  for(i=0;i<8;i++) setF(8,size-1-i,0);                /* другий примірник, рядок 8 */
  for(i=0;i<7;i++) setF(size-1-i,8,0);                /* другий примірник, стовпець 8 */
  setF(size-8,8,1);                                   /* завжди темний модуль */
  if(ver >= 7) for(i=0;i<18;i++){
    var r3 = Math.floor(i/3), c3 = i%3;
    setF(size-11+c3, r3, 0); setF(r3, size-11+c3, 0);
  }

  /* ── розкладання даних зиґзаґом ── */
  var bitIdx = 0, dir = -1, col = size-1;
  function bitAt(k){ return (k>>3) < out.length ? (out[k>>3] >> (7-(k&7))) & 1 : 0; }
  var row = size-1;
  while(col > 0){
    if(col === 6) col--;
    for(var n2=0;n2<size;n2++){
      for(var s2=0;s2<2;s2++){
        var cc2 = col - s2;
        if(res[row][cc2]) continue;
        m[row][cc2] = bitAt(bitIdx++);
      }
      var nr = row + dir;
      if(nr < 0 || nr >= size) break;
      row = nr;
    }
    dir = -dir; col -= 2;
  }

  /* ── маски й штрафи ── */
  function maskFn(k,r,c){
    switch(k){
      case 0: return (r+c)%2===0;
      case 1: return r%2===0;
      case 2: return c%3===0;
      case 3: return (r+c)%3===0;
      case 4: return (Math.floor(r/2)+Math.floor(c/3))%2===0;
      case 5: return ((r*c)%2 + (r*c)%3)===0;
      case 6: return (((r*c)%2 + (r*c)%3)%2)===0;
      default:return (((r+c)%2 + (r*c)%3)%2)===0;
    }
  }
  function penalty(g){
    var p = 0, n3 = size, i2, j2, run, prev, dark = 0;
    for(i2=0;i2<n3;i2++){
      run=1; prev=g[i2][0];
      for(j2=1;j2<n3;j2++){ if(g[i2][j2]===prev) run++; else { if(run>=5) p += 3+(run-5); run=1; prev=g[i2][j2]; } }
      if(run>=5) p += 3+(run-5);
      run=1; prev=g[0][i2];
      for(j2=1;j2<n3;j2++){ if(g[j2][i2]===prev) run++; else { if(run>=5) p += 3+(run-5); run=1; prev=g[j2][i2]; } }
      if(run>=5) p += 3+(run-5);
    }
    for(i2=0;i2<n3-1;i2++) for(j2=0;j2<n3-1;j2++){
      var s3 = g[i2][j2]+g[i2][j2+1]+g[i2+1][j2]+g[i2+1][j2+1];
      if(s3===0||s3===4) p += 3;
    }
    var pat1 = [1,0,1,1,1,0,1,0,0,0,0], pat2 = [0,0,0,0,1,0,1,1,1,0,1];
    function seq(arr,st,pt){
      for(var k2=0;k2<11;k2++) if(arr[st+k2] !== pt[k2]) return false;
      return true;
    }
    for(i2=0;i2<n3;i2++){
      var rowA = g[i2], colA = [];
      for(j2=0;j2<n3;j2++) colA.push(g[j2][i2]);
      for(j2=0;j2+11<=n3;j2++){
        if(seq(rowA,j2,pat1)||seq(rowA,j2,pat2)) p += 40;
        if(seq(colA,j2,pat1)||seq(colA,j2,pat2)) p += 40;
      }
    }
    for(i2=0;i2<n3;i2++) for(j2=0;j2<n3;j2++) dark += g[i2][j2];
    p += Math.floor(Math.abs(dark*100/(n3*n3) - 50)/5) * 10;
    return p;
  }
  function bitLen(v){ var n=0; while(v){ n++; v >>>= 1; } return n; }
  function bch(v, poly, deg){
    var d = v << deg, pl = bitLen(poly);
    while(bitLen(d) >= pl) d ^= poly << (bitLen(d) - pl);
    return d;
  }
  function formatBits(mask){
    var v = (0x00 << 3) | mask;                       /* рівень M = 00 */
    return ((v << 10) | bch(v, 0x537, 10)) ^ 0x5412;
  }
  function versionBits(v){ return (v << 12) | bch(v, 0x1F25, 12); }

  var best = null, bestP = Infinity, bestMask = 0;
  for(var k3=0;k3<8;k3++){
    var g2 = [];
    for(i=0;i<size;i++){
      g2.push([]);
      for(j=0;j<size;j++) g2[i].push(res[i][j] ? m[i][j] : (m[i][j] ^ (maskFn(k3,i,j)?1:0)));
    }
    /* формат — щоб штраф рахувався на готовому коді */
    var fb = formatBits(k3);
    for(i=0;i<15;i++){
      var bit = (fb >> i) & 1;
      /* примірник біля лівого верхнього шукача:
         біти 0–5 униз по стовпцю 8, біти 9–14 — уліво по рядку 8 */
      if(i < 6)        g2[i][8]    = bit;
      else if(i === 6) g2[7][8]    = bit;
      else if(i === 7) g2[8][8]    = bit;
      else if(i === 8) g2[8][7]    = bit;
      else             g2[8][14-i] = bit;
      /* другий примірник: біти 0–7 уліво по рядку 8 від правого краю,
         біти 8–14 — угору по стовпцю 8 від нижнього краю */
      if(i < 8) g2[8][size-1-i]  = bit;
      else      g2[size-15+i][8] = bit;
    }
    g2[size-8][8] = 1;
    if(ver >= 7){
      var vb = versionBits(ver);
      for(i=0;i<18;i++){
        var b3 = (vb >> i) & 1, r4 = Math.floor(i/3), c4 = i%3;
        g2[size-11+c4][r4] = b3; g2[r4][size-11+c4] = b3;
      }
    }
    var p2 = penalty(g2);
    if(p2 < bestP){ bestP = p2; best = g2; bestMask = k3; }
  }
  return best;
}
function qrSvg(text, quiet){
  var g = qrMatrix(text);
  if(!g) return null;
  var n = g.length, q = quiet == null ? 4 : quiet, sz = n + 2*q;
  var d = '';
  for(var r=0;r<n;r++) for(var c=0;c<n;c++) if(g[r][c]) d += 'M'+(c+q)+' '+(r+q)+'h1v1h-1z';
  return '<svg viewBox="0 0 '+sz+' '+sz+'" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="QR-код">' +
         '<rect class="qr-bg" width="'+sz+'" height="'+sz+'"/>' +
         '<path class="qr-dark" d="'+d+'"/></svg>';
}
W.__qrMatrix = qrMatrix;                               /* для перевірки з node */
$$('.qr').forEach(function(box){
  var url = box.dataset.url || 'https://naurok.com.ua/test/join';
  var code = box.dataset.code || '';
  var svg = qrSvg(url);
  var pic = el('div','pic', svg || '<p style="padding:20px">Задовге посилання для QR</p>');
  var side = el('div','side');
  side.innerHTML = '<div class="k">Код доступу</div><div class="v"></div>' +
                   '<p class="lab" style="margin-top:8px"></p>';
  $('.v',side).textContent = code || '— — — — — — —';
  $('.lab',side).textContent = url.replace(/^https?:\/\//,'');
  box.insertBefore(pic, box.firstChild);
  box.appendChild(side);
});

/* ─────────────────────────────────────────────────────────────────────
   C10 · АНІМАЦІЇ — спільне
   Правило для всіх: початковий стан малюється СИНХРОННО, без rAF.
   У headless Chrome (tools/check_decks.py) анімації не крутяться, і
   компонент, який малюється тільки в анімації, там виглядав би порожнім.
   Рух додається зверху й нічого не вирішує.
   Каталог і пошук «чи є анімація під задачу» — tools/components.py --під.
   ───────────────────────────────────────────────────────────────────── */
function abtn(row, txt, cls, fn){
  var b = el('button', 'ab' + (cls ? ' ' + cls : ''));
  b.type = 'button'; b.textContent = txt;
  on(b,'click',function(e){ e.stopPropagation(); fn(b); });
  row.appendChild(b);
  return b;
}
function arow(box){ var r = el('div','arow'); box.appendChild(r); return r; }
function asay(box){ var s = el('div','asay'); box.appendChild(s); return s; }
/* Число для показу: ціле — з пробілами по тисячах, дробове — з комою. */
function anum(v){
  if(Math.abs(v - Math.round(v)) < 1e-9) return spaceNum(Math.round(v));
  return String(Math.round(v*1000)/1000).replace('.', ',');
}
/* Плавний перехід величини від from до to; кожен кадр — cb(значення).
   Якщо кадрів немає (headless), значення однаково стане кінцевим. */
function atween(box, from, to, ms, cb){
  if(box.__tw) cancelAnimationFrame(box.__tw);
  var t0 = 0;
  cb(from);
  function go(ts){
    if(!t0) t0 = ts;
    var k = Math.min(1, (ts - t0)/ms);
    cb(from + (to - from)*(1 - Math.pow(1 - k, 3)));
    if(k < 1) box.__tw = requestAnimationFrame(go);
  }
  box.__tw = requestAnimationFrame(go);
  setTimeout(function(){ if(box.__tw) cancelAnimationFrame(box.__tw); cb(to); }, ms + 90);
}

/* ─────────────────────────────────────────────────────────────────────
   C11 · .ordops — вираз згортається по одній дії
   <div class="ordops" data-expr="54 + (32 − 17) − (43 − 11)"></div>
   Кроки рахує скрипт: спочатку дужки, потім · та :, потім + і − зліва
   направо. Крок відкривається пробілом, як і будь-яка інша відповідь.
   ───────────────────────────────────────────────────────────────────── */
function opTok(s){
  var t = [], i = 0, n = s.length;
  while(i < n){
    var c = s.charAt(i);
    if(c === ' '){ i++; continue; }
    if(c >= '0' && c <= '9'){
      var j = i;
      while(j < n && /[0-9.,]/.test(s.charAt(j))) j++;
      t.push({k:'n', v: parseFloat(s.slice(i,j).replace(',','.'))});
      i = j; continue;
    }
    if(c === '(' || c === ')'){ t.push({k:c}); i++; continue; }
    /* степінь: 3² або 3^2 — дія «^» і показник окремим числом */
    var sup = '⁰¹²³⁴⁵⁶⁷⁸⁹';
    if(sup.indexOf(c) >= 0 || c === '^'){
      var e = '', j2 = c === '^' ? i + 1 : i;
      while(j2 < n && s.charAt(j2) === ' ' && c === '^') j2++;
      while(j2 < n && (c === '^' ? /[0-9]/.test(s.charAt(j2)) : sup.indexOf(s.charAt(j2)) >= 0)){
        var ch = s.charAt(j2); e += c === '^' ? ch : sup.indexOf(ch); j2++;
      }
      if(!e) return null;
      t.push({k:'o', v:'^'}); t.push({k:'n', v:parseInt(e, 10), sup:true});
      i = j2; continue;
    }
    if('+-−·*×:/÷'.indexOf(c) >= 0){ t.push({k:'o', v:c}); i++; continue; }
    return null;                      /* незрозумілий символ — не беремось */
  }
  return t.length ? t : null;
}
function opPrec(o){ return o === '^' ? 3 : (o === '+' || o === '-' || o === '−') ? 1 : 2; }
function opCalc(a, o, b){
  if(o === '+') return a + b;
  if(o === '-' || o === '−') return a - b;
  if(o === ':' || o === '/' || o === '÷') return a / b;
  if(o === '^') return Math.pow(a, b);
  return a * b;
}
function opText(t){ return t.k === 'n' ? (t.sup ? supNum(t.v) : anum(t.v)) : (t.k === 'o' ? (t.v === '^' ? '' : t.v) : t.k); }
/* Дужки тримаються свого вмісту: «(32 − 17)», а не «( 32 − 17 )». */
function opJoin(t, from, to){
  var s = '';
  for(var i = from; i <= to; i++){
    var c = opText(t[i]);
    if(!c) continue;
    if(s && c !== ')' && !t[i].sup && s.charAt(s.length-1) !== '(') s += ' ';
    s += c;
  }
  return s;
}
/* Один крок: що рахуємо (від..до) і на що це заміниться. */
function opStep(t){
  var open = -1, close = -1, i;
  for(i = 0; i < t.length; i++){
    if(t[i].k === '(') open = i;
    else if(t[i].k === ')'){ close = i; break; }
  }
  var from = open >= 0 ? open + 1 : 0, to = close >= 0 ? close - 1 : t.length - 1;
  var best = -1, prec = 0;
  for(i = from; i <= to; i++){
    if(t[i].k === 'o' && opPrec(t[i].v) > prec){ prec = opPrec(t[i].v); best = i; }
  }
  if(best < 0){                       /* у дужках лишилось одне число — знімаємо дужки */
    if(open < 0) return null;
    return {cut:[open, close], val:t[from].v, act:[open, close], paren:true, bare:true};
  }
  var a = t[best-1], b = t[best+1];
  if(!a || !b || a.k !== 'n' || b.k !== 'n') return null;
  var val = opCalc(a.v, t[best].v, b.v);
  var whole = (open >= 0 && best - 1 === from && best + 1 === to);
  return {
    cut:  whole ? [open, close] : [best-1, best+1],
    act:  whole ? [open, close] : [best-1, best+1],
    val:  val, paren: whole || open >= 0, prec: prec,
    log:  (whole ? '(' : '') + anum(a.v) + (t[best].v === '^' ? supNum(b.v) : ' ' + t[best].v + ' ' + anum(b.v)) + (whole ? ')' : '') +
          ' = ' + anum(val)
  };
}
function opFrames(t){
  var F = [], guard = 0;
  while(guard++ < 40){
    var st = opStep(t);
    if(!st){ F.push({t:t, act:null, nw:-1}); break; }
    F.push({t:t, act:st.act, nw:-1, say:
      st.prec === 3 ? (st.paren ? 'У дужках спершу — степінь.' : 'Спершу — степінь: він раніше за множення, ділення, додавання й віднімання.')
      : st.paren ? 'Спочатку — те, що в дужках.'
               : (st.prec === 2 ? 'Множення й ділення — раніше за додавання.'
                                : 'Дужок немає — рахуємо зліва направо.')});
    var next = t.slice(0, st.cut[0]).concat([{k:'n', v:st.val}], t.slice(st.cut[1] + 1));
    F[F.length-1].log = st.log;
    t = next;
    if(t.length === 1){
      F.push({t:t, act:null, nw:0, say:'Відповідь: ' + anum(t[0].v) + '.'});
      break;
    }
    F[F.length-1].nwNext = st.cut[0];
  }
  /* позначити в кожному кадрі число, яке щойно стало на місце дії */
  for(var i = 1; i < F.length; i++) if(F[i].nw < 0) F[i].nw = F[i-1].nwNext;
  return F;
}
$$('.ordops').forEach(function(box){
  var src = (box.dataset.expr || box.textContent || '').trim();
  var toks = opTok(src);
  box.textContent = '';
  if(!toks){ box.textContent = src; return; }
  var F = opFrames(toks);
  var view = el('div','oe'); box.appendChild(view);
  var say  = asay(box);
  var ol   = el('ol','olog'); box.appendChild(ol);
  F.forEach(function(f,i){
    if(!i) return;
    var li = el('li','hide'); li.textContent = F[i-1].log || ''; ol.appendChild(li);
  });
  box.__at = -1;
  box.__paint = function(){
    var shown = 0;
    $$('li', ol).forEach(function(li){ if(li.classList.contains('on')) shown++; });
    if(shown >= F.length) shown = F.length - 1;
    var f = F[shown], pop = (shown !== box.__at);
    box.__at = shown;
    view.textContent = '';
    var i = 0;
    while(i < f.t.length){
      var e;
      if(f.act && i === f.act[0]){
        e = el('span','act');
        e.textContent = opJoin(f.t, f.act[0], f.act[1]);
        i = f.act[1] + 1;
      } else if(f.t[i].k === 'o' && f.t[i].v === '^'){
        i++; continue;                /* сама дія «^» не пишеться — показник стоїть угорі */
      } else {
        e = el('span', f.t[i].k === 'o' ? 'o' : (f.t[i].sup ? 'sup' : ''));
        if(i === f.nw && pop) e.className += ' nw';
        if(f.t.length === 1) e.className += ' fin';
        e.textContent = opText(f.t[i]);
        i++;
      }
      view.appendChild(e);
    }
    say.textContent = f.say || '';
    fit();
  };
  box.__paint();
});

/* ─────────────────────────────────────────────────────────────────────
   C12 · .frm — ланцюжок тотожних перетворень запису
   <div class="frm"><ol>
     <li data-say="Знаменники однакові">…html кроку…</li>
     <li class="cut" data-say="Скорочуємо">…</li>   ← перед цим кроком
   </ol></div>                                        закреслюються .cf
   Список у розмітці не показується — він лише рахує пробіли; великим
   видно найсвіжіший крок.

   Запис (15.10.2026): над великим кроком росте .ftrail — усі пройдені
   кроки дрібніше, як їх пишуть у зошит. Раніше кадр заміняв кадр, і після
   останнього пробілу на екрані лишалась сама відповідь — переписати
   розвʼязок учням не було звідки.
     • кроки без «=» — це один вираз, що перетворюється: запис іде
       ланцюжком  A = B = C;
     • якщо хоч один крок сам є рівністю (рівняння, «57 = 8 · 7 + 1»),
       «=» між кроками був би неправдою — запис іде стовпчиком, по рядку
       на крок, як у зошиті.
   Місце під запис зарезервоване від початку (майбутні кроки невидимі), тож
   слайд під час кроків не росте. data-trail="off" — без запису.
   ───────────────────────────────────────────────────────────────────── */
$$('.frm').forEach(function(box){
  var ol = $('ol', box);
  if(!ol) return;
  var steps = $$('li', ol).map(function(li){
    return {h: li.innerHTML, say: li.dataset.say || '', cut: li.classList.contains('cut'),
            eq: /=/.test(li.textContent.replace(/[≠≈]/g,''))};
  });
  if(!steps.length) return;
  var view = el('div','fview'), say = asay(box);
  var trail = null, items = [];
  if(box.dataset.trail !== 'off' && steps.length > 1){
    var lines = steps.some(function(st){ return st.eq; });
    trail = el('div', 'ftrail' + (lines ? ' lines' : ''));
    steps.forEach(function(st, i){
      if(i === steps.length - 1) return;      /* останній крок і так великим */
      var it = el('span','ft');
      it.innerHTML = st.h;
      if(steps[i+1].cut) it.classList.add('crossed');   /* перед скороченням — закреслене */
      trail.appendChild(it);
      var sep = null;
      if(!lines){ sep = el('span','fe'); sep.textContent = '='; trail.appendChild(sep); }
      items.push({it:it, sep:sep});
    });
    box.insertBefore(trail, ol);
  }
  box.insertBefore(view, ol);
  box.insertBefore(say, ol);
  function paintTrail(shown){
    items.forEach(function(x, i){
      var on = i < shown;
      x.it.classList.toggle('on', on);
      if(x.sep) x.sep.classList.toggle('on', on);
    });
  }
  $$('li', ol).forEach(function(li,i){
    li.innerHTML = '';
    li.className = i ? 'hide' : '';
  });
  box.__at = -1;
  box.__paint = function(){
    var shown = 0;
    $$('li', ol).forEach(function(li,i){ if(!i || li.classList.contains('on')) shown = i; });
    if(shown === box.__at) return;
    var was = box.__at;
    box.__at = shown;
    paintTrail(shown);
    /* крок «скорочення»: спершу закреслити множники в попередньому кадрі */
    if(steps[shown].cut && was === shown - 1 && was >= 0){
      view.innerHTML = steps[was].h;
      view.classList.add('cut');
      say.textContent = steps[shown].say;
      setTimeout(function(){
        if(box.__at !== shown) return;
        view.classList.remove('cut');
        view.innerHTML = steps[shown].h;
        fit();
      }, 950);
      return;
    }
    view.classList.remove('cut');
    view.innerHTML = steps[shown].h;
    say.textContent = steps[shown].say;
    fit();
  };
  box.__paint();
});

/* ─────────────────────────────────────────────────────────────────────
   C13 · .fls — копіювати чи перемістити (операції над файлами)
   <div class="fls" data-file="Казка.docx" data-from="Мої документи"
        data-to="Флешка"></div>
   Відповідає на єдине питання, яке діти плутають: скільки файлів лишилось.
   ───────────────────────────────────────────────────────────────────── */
$$('.fls').forEach(function(box){
  var name = box.dataset.file || 'Казка.docx',
      nmA  = box.dataset.from || 'Мої документи',
      nmB  = box.dataset.to   || 'Флешка';
  box.textContent = '';
  var wrap = el('div','flw');
  wrap.innerHTML =
    '<div class="fold"><span class="nm"><i></i>' + nmA + '</span><div class="slot"></div></div>' +
    '<span class="farr">→</span>' +
    '<div class="fold"><span class="nm"><i></i>' + nmB + '</span><div class="slot"></div></div>';
  box.appendChild(wrap);
  var A = $$('.slot', wrap)[0], B = $$('.slot', wrap)[1];
  var row = arow(box), say = asay(box), chip;

  function make(){
    var c = el('span','fchip');
    c.innerHTML = '<span class="ic"></span>';
    c.appendChild(D.createTextNode(name));
    return c;
  }
  function fly(c, to, done){
    var r = c.getBoundingClientRect(), br = wrap.getBoundingClientRect();
    c.style.width = r.width + 'px';
    c.style.left = (r.left - br.left) + 'px';
    c.style.top  = (r.top  - br.top ) + 'px';
    c.classList.add('fly');
    wrap.appendChild(c);
    var slot = to.getBoundingClientRect();
    setTimeout(function(){
      c.style.left = (slot.left - br.left + 8) + 'px';
      c.style.top  = (slot.top  - br.top  + 8) + 'px';
    }, 30);
    setTimeout(function(){
      c.classList.remove('fly'); c.removeAttribute('style'); to.appendChild(c);
      if(done) done();
    }, 950);
  }
  function reset(){
    A.textContent = ''; B.textContent = '';
    $$('.fly', wrap).forEach(function(x){ x.parentNode.removeChild(x); });
    chip = make(); A.appendChild(chip);
    say.textContent = 'Файл «' + name + '» лежить у теці «' + nmA + '». Файлів: 1.';
  }
  abtn(row, 'Перемістити', '', function(){
    if(!A.contains(chip)){ say.textContent = 'Файл уже в другій теці — тисни «Спочатку».'; return; }
    say.textContent = 'Переміщуємо…';
    fly(chip, B, function(){
      say.textContent = 'ПЕРЕМІСТИТИ: файл один, він просто в іншій теці. Файлів: 1.';
    });
  });
  abtn(row, 'Копіювати', '', function(){
    if(!A.contains(chip)){ say.textContent = 'Спершу «Спочатку» — щоб файл був у першій теці.'; return; }
    say.textContent = 'Копіюємо…';
    var c = make();
    var r = chip.getBoundingClientRect(), br = wrap.getBoundingClientRect();
    c.style.width = r.width + 'px';
    c.style.left = (r.left - br.left) + 'px';
    c.style.top  = (r.top  - br.top ) + 'px';
    c.classList.add('fly'); wrap.appendChild(c);
    var slot = B.getBoundingClientRect();
    setTimeout(function(){
      c.style.left = (slot.left - br.left + 8) + 'px';
      c.style.top  = (slot.top  - br.top  + 8) + 'px';
    }, 30);
    setTimeout(function(){
      c.classList.remove('fly'); c.removeAttribute('style'); B.appendChild(c);
      say.textContent = 'КОПІЮВАТИ: оригінал лишився, зʼявився ще один файл. Файлів: 2.';
    }, 950);
  });
  abtn(row, 'Спочатку', 'q', reset);
  reset();
});

/* ─────────────────────────────────────────────────────────────────────
   C14 · .mv — задача на рух: два тіла, смуги пройденого шляху, рівняння
   <div class="mv" data-s="310" data-v="60,80" data-start="0,0.5"
        data-names="Вантажівка,Легковик" data-mode="meet"
        data-eq="2,5x + 2(x + 20) = 310  →  x = 60"></div>
   Смуги ростуть разом із тілами: у мить зустрічі видно, що вони вклалися
   у відстань без залишку — звідси й береться рівняння.
   mode="meet" — назустріч, mode="chase" — навздогін (обидва з лівого краю).
   ───────────────────────────────────────────────────────────────────── */
$$('.mv').forEach(function(box){
  var S  = parseFloat(box.dataset.s) || 100,
      V  = (box.dataset.v || '60,80').split(',').map(parseFloat),
      T0 = (box.dataset.start || '0,0').split(',').map(parseFloat),
      NM = (box.dataset.names || 'Перший,Другий').split(','),
      chase = box.dataset.mode === 'chase',
      U  = box.dataset.unit || '',
      X0 = 60, W = 600, K = W/S;
  var v1 = V[0] || 60, v2 = V[1] || 80, t1 = T0[0] || 0, t2 = T0[1] || 0;
  /* «туди й назад»: той самий шлях двома швидкостями, відомий лише ЗАГАЛЬНИЙ час.
     Тоді смуги під дорогою міряють не кілометри, а ЧАС — вони й складаються в нього,
     а сам шлях s лишається невідомим, доки вчитель не натисне «Показати s». */
  var back = box.dataset.mode === 'there-back', TT = parseFloat(box.dataset.t) || 0, legT = 0;
  if(back){
    S = TT * v1 * v2 / (v1 + v2);
    K = W / S; legT = S / v1;
  }
  /* коли зустрінуться: назустріч — сума шляхів = S; навздогін — шляхи рівні */
  var TEND = back ? TT
                  : (chase ? (v2 * t2 - v1 * t1) / (v2 - v1)
                           : (S + v1 * t1 + v2 * t2) / (v1 + v2));
  if(!(TEND > 0) || !isFinite(TEND)) TEND = 1;
  var meetKm = back ? S : v1 * (TEND - t1);

  box.textContent = '';
  var svg = el('div','mvs');
  svg.innerHTML =
    '<svg viewBox="0 0 720 128" role="img" aria-label="Рух на відрізку ' + S + '">' +
    '<line class="rd" x1="60" y1="44" x2="660" y2="44"></line>' +
    '<line class="tick" x1="60" y1="32" x2="60" y2="56"></line>' +
    '<line class="tick" x1="660" y1="32" x2="660" y2="56"></line>' +
    '<text class="lbl b" x="60" y="70" text-anchor="middle">A</text>' +
    '<text class="lbl b" x="660" y="70" text-anchor="middle">B</text>' +
    '<text class="lbl sl" x="360" y="18" text-anchor="middle"></text>' +
    '<line class="meet" x1="0" y1="30" x2="0" y2="120"></line>' +
    '<rect class="b1" x="60" y="80" width="0" height="13" rx="3"></rect>' +
    '<rect class="b2" x="660" y="100" width="0" height="13" rx="3"></rect>' +
    '<text class="vlbl o1" x="64" y="90" dominant-baseline="middle"></text>' +
    '<text class="vlbl o2" x="656" y="110" text-anchor="end" dominant-baseline="middle"></text>' +
    '<g class="g1"><rect x="-22" y="-15" width="42" height="15" rx="3"></rect>' +
      '<rect x="5" y="-25" width="14" height="10" rx="2"></rect>' +
      '<circle cx="-12" cy="2" r="4"></circle><circle cx="12" cy="2" r="4"></circle>' +
      '<text class="vlbl" x="0" y="-30" text-anchor="middle">' + NM[0] + '</text></g>' +
    '<g class="g2"><rect x="-17" y="-13" width="34" height="13" rx="4"></rect>' +
      '<path d="M-10 -13 L-5 -21 L7 -21 L12 -13 Z"></path>' +
      '<circle cx="-9" cy="2" r="3.6"></circle><circle cx="9" cy="2" r="3.6"></circle>' +
      '<text class="vlbl" x="0" y="-26" text-anchor="middle">' + (NM[1] || '') + '</text></g>' +
    '</svg>';
  box.appendChild(svg);
  var info = el('div','mvi');
  info.innerHTML = '<span class="mvclock">t = <b>0</b></span>' +
                   (back ? '' : '<span class="mvgap">між ними <b>' + anum(S) + '</b> ' + U + '</span>') +
                   '<span class="mvall"></span>';
  box.appendChild(info);
  var say = asay(box);
  var res = el('div','mvres');
  if(box.dataset.eq) res.innerHTML = '<p class="eqn">' + box.dataset.eq + '</p>';
  box.appendChild(res);
  var row = arow(box);
  var sl = el('input'); sl.type = 'range'; sl.min = 0; sl.max = 1000; sl.value = 0;
  sl.className = 'mvsl';

  var q = function(s){ return $(s, svg); };
  var b1 = q('.b1'), b2 = q('.b2'), o1 = q('.o1'), o2 = q('.o2'),
      g1 = q('.g1'), g2 = q('.g2'), mk = q('.meet'), lblS = q('.sl'),
      clock = $('b', $('.mvclock', info)),
      gapBox = $('.mvgap', info), gap = gapBox ? $('b', gapBox) : null,
      all = $('.mvall', info);
  var t = 0, shown = false;
  if(back){
    g2.setAttribute('opacity','0');             /* тіло одне — друга фігурка не потрібна */
    b2.setAttribute('y', 80); o2.setAttribute('y', 90);   /* смуги часу — в один рядок */
  }
  lblS.textContent = back ? 's ' + U : anum(S) + ' ' + U;
  all.textContent = '';

  function draw(){
    var done = t >= TEND - 1e-9;
    if(back){
      var d = t <= legT ? v1*t : S - v2*(t - legT);
      g1.setAttribute('transform','translate(' + (X0 + d*K) + ',44)');
      var w1 = Math.min(t, legT)/TT*W, w2 = Math.max(0, t - legT)/TT*W;
      b1.setAttribute('x', X0); b1.setAttribute('width', w1);
      b2.setAttribute('x', X0 + w1); b2.setAttribute('width', w2);
      o1.textContent = w1 > 46 ? 'туди' : '';
      o2.setAttribute('x', X0 + w1 + w2 - 6);
      o2.textContent = w2 > 52 ? 'назад' : '';
      clock.textContent = anum(Math.round(t*100)/100) + ' з ' + anum(TT) + ' год';
      lblS.textContent = shown ? anum(S) + ' ' + U : 's ' + U;
      all.textContent = shown
        ? 'туди ' + anum(legT) + ' год, назад ' + anum(TT - legT) + ' год'
        : 'смуги під дорогою — це ЧАС, а не кілометри';
      box.classList.toggle('done', done);
      say.textContent = done
        ? 'Повернувся. Час туди й час назад разом дали ' + anum(TT) + ' год.'
        : (t <= legT ? 'Іде туди — швидше, тому на цей самий шлях витрачає менше часу.'
                     : 'Повертається повільніше — смуга часу росте швидше.');
      sl.value = Math.round(t/TEND*1000);
      return;
    }
    var s1 = Math.max(0, v1*(t - t1)), s2 = Math.max(0, v2*(t - t2));
    var x1 = X0 + s1*K, x2 = chase ? X0 + s2*K : X0 + (S - s2)*K;
    g1.setAttribute('transform','translate(' + x1 + ',70)');
    g2.setAttribute('transform','translate(' + x2 + ',70)');
    b1.setAttribute('width', s1*K);
    if(chase){ b2.setAttribute('x', X0); b2.setAttribute('width', s2*K); }
    else { b2.setAttribute('x', x2); b2.setAttribute('width', s2*K); }
    o1.textContent = s1*K > 34 ? anum(Math.round(s1)) : '';
    o2.textContent = s2*K > 34 ? anum(Math.round(s2)) : '';
    o2.setAttribute('x', chase ? X0 + s2*K - 4 : 656);
    clock.textContent = anum(Math.round(t*100)/100);
    var g = chase ? Math.max(0, s1 - s2) : Math.max(0, S - s1 - s2);
    if(gap) gap.textContent = anum(Math.round(g));
    mk.setAttribute('x1', X0 + meetKm*K); mk.setAttribute('x2', X0 + meetKm*K);
    box.classList.toggle('done', done);
    say.textContent = done
      ? (chase ? 'Наздогнав. Шляхи зрівнялись.' : 'Зустрілись. Разом подолали ' + anum(S) + '.')
      : (t < Math.max(t1,t2) ? 'Другий виїде пізніше — перший уже в дорозі.'
                            : (chase ? 'Відстань між ними меншає.' : 'Їдуть назустріч.'));
    sl.value = Math.round(t/TEND*1000);
  }
  /* Крок, а не автопрогравання (вчитель, 25.09.2026): одне натискання —
     десята частина дороги, перехід малює CSS. Повзунок лишається для того,
     щоб відмотати в будь-яку мить. */
  abtn(row, 'Крок', '', function(){
    t = t >= TEND - 1e-9 ? 0 : Math.min(TEND, t + TEND/10);
    draw();
  });
  abtn(row, 'Спочатку', 'q', function(){ t = 0; draw(); });
  if(back) abtn(row, 'Показати s', 'q', function(){ shown = !shown; draw(); });
  row.appendChild(sl);
  on(sl,'input',function(e){ e.stopPropagation(); t = +sl.value/1000*TEND; draw(); });
  on(sl,'click',function(e){ e.stopPropagation(); });
  draw();
});

/* ─────────────────────────────────────────────────────────────────────
   C14a · .vst — відстань = швидкість · час: одне тіло, кожна година — відрізок
   <div class="vst" data-v="72" data-t="5" data-unit="км" data-tu="год" data-name="Автомобіль"></div>
   Крок пробілом — ще одна година: тіло проїжджає однаковий відрізок v,
   під дорогою росте сума v + v + …; останній крок згортає її в s = v · t.
   Учень бачить, ЧОМУ відстань — це множення: щогодини той самий шматок.
   Кроків: t + 1 (t ≤ 8).
   ───────────────────────────────────────────────────────────────────── */
/* ─────────────────────────────────────────────────────────────────────
   C14a′ · .vst з двома тілами — швидкість зближення / віддалення
   <div class="vst" data-mode="apart" data-v="12,14" data-t="5" data-names="Велосипедист 1,Велосипедист 2"></div>
   <div class="vst" data-mode="meet"  data-v="39,37" data-s="152" data-names="Скутерист 1,Скутерист 2"></div>
   Пробіл — ще одна година: кожне тіло проходить свій відрізок (два кольори),
   під дорогою: «за 1 год відстань змінилась на 12 + 14 = 26»; далі сума
   однакових (v1 + v2) і останній крок — формула з відповіддю.
   apart: з однієї точки в протилежні боки, s = (v1 + v2) · t;
   meet:  назустріч з кінців відстані s, t = s : (v1 + v2) (t — ціле, ≤ 8).
   ───────────────────────────────────────────────────────────────────── */
$$('.vst[data-mode="meet"],.vst[data-mode="apart"]').forEach(function(box){
  var meet = box.dataset.mode === 'meet';
  var V = String(box.dataset.v || '12,14').split(',').map(parseFloat), v1 = V[0], v2 = V[1], vs = v1 + v2;
  var U = box.dataset.unit || 'км', TU = box.dataset.tu || 'год';
  var NM = String(box.dataset.names || 'Перший,Другий').split(',');
  var S = parseFloat(box.dataset.s) || 0;
  var T = meet ? Math.round(S / vs) : Math.max(1, Math.min(8, parseInt(box.dataset.t, 10) || 3));
  if(!meet) S = vs * T;
  var X0 = 40, W = 640, K = W / S, mid = X0 + v1 * T * K;
  box.removeAttribute('data-mode'); box.setAttribute('data-two', meet ? 'meet' : 'apart');
  box.textContent = '';
  var wrap = el('div','vsts'), segs = '';
  for(var i = 0; i < T; i++){
    var a1 = meet ? X0 + i*v1*K : mid - (i+1)*v1*K, a2 = meet ? X0 + W - (i+1)*v2*K : mid + i*v2*K;
    segs += '<rect class="sg s1" data-i="' + i + '" x="' + (a1 + 1) + '" y="58" width="' + (v1*K - 2) + '" height="16" rx="3"></rect>' +
            '<rect class="sg s2" data-i="' + i + '" x="' + (a2 + 1) + '" y="58" width="' + (v2*K - 2) + '" height="16" rx="3"></rect>';
  }
  function car(c, nm, flip){
    return '<g class="car ' + c + '"><g transform="scale(' + (flip ? -1 : 1) + ',1)"><rect x="-20" y="-14" width="40" height="13" rx="3"></rect><rect x="2" y="-23" width="14" height="9" rx="2"></rect>' +
      '<circle cx="-11" cy="1" r="4"></circle><circle cx="11" cy="1" r="4"></circle></g>' +
      '<text class="nm" x="' + (meet ? 0 : (c === 'c1' ? -6 : 6)) + '" y="-28" text-anchor="' + (meet ? 'middle' : (c === 'c1' ? 'end' : 'start')) + '">' + nm + '</text></g>';
  }
  wrap.innerHTML = '<svg viewBox="0 0 720 118" role="img" aria-label="Два тіла: швидкість зближення чи віддалення">' +
    '<line class="rd" x1="' + X0 + '" y1="66" x2="' + (X0 + W) + '" y2="66"></line>' + segs +
    (meet ? '<text class="sv on" x="360" y="100" text-anchor="middle">' + anum(S) + ' ' + U + '</text>' : '<line class="tick" x1="' + mid + '" y1="54" x2="' + mid + '" y2="78"></line>') +
    car('c1', NM[0] || '', !meet) + car('c2', NM[1] || '', meet) + '</svg>';
  box.appendChild(wrap);
  var sum = el('p','vsum'), say = asay(box), ol = el('ol','olog');
  box.appendChild(sum); box.appendChild(say); box.appendChild(ol);
  for(var k = 0; k <= T; k++) ol.appendChild(el('li','hide'));
  var c1 = $('.c1', wrap), c2 = $('.c2', wrap), sv = 'v<sub>' + (meet ? 'збл' : 'від') + '</sub>';
  box.__paint = function(){
    var n = 0;
    $$('li', ol).forEach(function(li){ if(li.classList.contains('on')) n++; });
    var h = Math.min(n, T);
    $$('.sg', wrap).forEach(function(e){ var i = +e.getAttribute('data-i'); e.classList.toggle('on', i < h); e.classList.toggle('now', i === h - 1 && n <= T); });
    c1.setAttribute('transform', 'translate(' + (meet ? X0 + h*v1*K : mid - h*v1*K) + ',54)');
    c2.setAttribute('transform', 'translate(' + (meet ? X0 + W - h*v2*K : mid + h*v2*K) + ',54)');
    var ch = meet ? 'скоротилась' : 'збільшилась';
    if(n === 0){
      sum.innerHTML = anum(v1) + ' ' + U + '/' + TU + ' і ' + anum(v2) + ' ' + U + '/' + TU + (meet ? ' — назустріч' : ' — у протилежні боки');
      say.textContent = (meet ? 'Між ними ' + anum(S) + ' ' + U + '. ' : 'Стартують з однієї точки. ') + 'Пробіл — минає перша ' + TU + '.';
    } else if(n <= T){
      var p = []; for(var j = 0; j < h; j++) p.push(anum(vs));
      sum.innerHTML = 'за ' + h + ' ' + TU + ': ' + p.join(' + ') + ' = <b>' + anum(vs*h) + ' ' + U + '</b>';
      say.textContent = n === 1
        ? 'За 1 ' + TU + ' перший проїхав ' + anum(v1) + ', другий — ' + anum(v2) + '. Відстань між ними ' + ch + ' на ' + anum(v1) + ' + ' + anum(v2) + ' = ' + anum(vs) + ' ' + U + ' — це швидкість ' + (meet ? 'зближення' : 'віддалення') + '.'
        : 'Ще ' + TU + ' — ще ' + anum(vs) + ' ' + U + (meet && h === T ? '. Зустрілись!' : '.');
    } else {
      sum.innerHTML = sv + ' = ' + anum(v1) + ' + ' + anum(v2) + ' = ' + anum(vs) + ' &nbsp;·&nbsp; ' + (meet
        ? '<b>t = s : ' + sv + '</b> = ' + anum(S) + ' : ' + anum(vs) + ' = <b class="ans">' + T + ' ' + TU + '</b>'
        : '<b>s = ' + sv + ' · t</b> = ' + anum(vs) + ' · ' + T + ' = <b class="ans">' + anum(S) + ' ' + U + '</b>');
      say.textContent = (meet ? 'Назустріч' : 'У протилежні боки') + ' швидкості додаємо: щогодини відстань ' + ch + ' на ' + anum(vs) + ' ' + U + '.';
    }
  };
  box.__paint();
});

/* ─────────────────────────────────────────────────────────────────────
   C14a″ · .vst — двоє В ОДНОМУ НАПРЯМКУ: швидкості віднімаємо
   <div class="vst" data-mode="chase" data-v="15,5" data-s="30" data-names="Велосипедист,Пішохід"></div>
   <div class="vst" data-mode="ahead" data-v="45,60" data-t="4" data-names="Вантажівка,Легковик"></div>
   Дві смуги (кожне тіло — своя), обидва їдуть праворуч. Пробіл — ще одна година:
   кожен проходить свій відрізок, між ними — дужка з поточною відстанню.
   chase: перший (швидший) позаду на s, наздоганяє; t = s : (v1 − v2), t — ціле ≤ 8.
   ahead: з однієї точки в один бік; s = (v2 − v1) · t.
   ───────────────────────────────────────────────────────────────────── */
$$('.vst[data-mode="chase"],.vst[data-mode="ahead"]').forEach(function(box){
  var chase = box.dataset.mode === 'chase';
  var V = String(box.dataset.v || (chase ? '15,5' : '45,60')).split(',').map(parseFloat), v1 = V[0], v2 = V[1];
  var vd = Math.abs(v1 - v2) || 1, vmax = Math.max(v1, v2), vmin = Math.min(v1, v2);
  var U = box.dataset.unit || 'км', TU = box.dataset.tu || 'год';
  var NM = String(box.dataset.names || 'Перший,Другий').split(',');
  var S0 = chase ? (parseFloat(box.dataset.s) || vd * 3) : 0;
  var T = chase ? Math.max(1, Math.min(8, Math.round(S0 / vd))) : Math.max(1, Math.min(8, parseInt(box.dataset.t, 10) || 3));
  var L = chase ? v1 * T : vmax * T;
  var X0 = 80, W = 560, K = W / L, Y1 = 50, Y2 = 128, GY = 76;
  box.removeAttribute('data-mode'); box.setAttribute('data-two', chase ? 'chase' : 'ahead');
  box.textContent = '';
  var wrap = el('div','vsts'), segs = '';
  for(var i = 0; i < T; i++){
    var a1 = X0 + i*v1*K, a2 = X0 + (S0 + i*v2)*K;
    segs += '<rect class="sg s1" data-i="' + i + '" x="' + (a1 + 1) + '" y="' + (Y1 - 8) + '" width="' + Math.max(1, v1*K - 2) + '" height="16" rx="3"></rect>' +
            '<rect class="sg s2" data-i="' + i + '" x="' + (a2 + 1) + '" y="' + (Y2 - 8) + '" width="' + Math.max(1, v2*K - 2) + '" height="16" rx="3"></rect>';
  }
  function car(c, nm){
    return '<g class="car ' + c + '"><rect x="-20" y="-14" width="40" height="13" rx="3"></rect><rect x="2" y="-23" width="14" height="9" rx="2"></rect>' +
      '<circle cx="-11" cy="1" r="4"></circle><circle cx="11" cy="1" r="4"></circle>' +
      '<text class="nm" x="0" y="-28" text-anchor="middle">' + nm + '</text></g>';
  }
  wrap.innerHTML = '<svg viewBox="0 0 720 146" role="img" aria-label="Двоє в одному напрямку: швидкість зближення чи віддалення — різниця швидкостей">' +
    '<line class="rd" x1="' + X0 + '" y1="' + Y1 + '" x2="' + (X0 + W) + '" y2="' + Y1 + '"></line>' +
    '<line class="rd" x1="' + X0 + '" y1="' + Y2 + '" x2="' + (X0 + W) + '" y2="' + Y2 + '"></line>' +
    '<line class="tick" x1="' + X0 + '" y1="' + (Y1 - 10) + '" x2="' + X0 + '" y2="' + (Y1 + 10) + '"></line>' +
    '<line class="tick" x1="' + (X0 + S0*K) + '" y1="' + (Y2 - 10) + '" x2="' + (X0 + S0*K) + '" y2="' + (Y2 + 10) + '"></line>' +
    segs +
    '<line class="gapa ga1" x1="0" y1="' + (Y1 + 8) + '" x2="0" y2="' + GY + '"></line>' +
    '<line class="gapa ga2" x1="0" y1="' + GY + '" x2="0" y2="' + (Y2 - 50) + '"></line>' +
    '<line class="gapl" x1="0" y1="' + GY + '" x2="0" y2="' + GY + '"></line>' +
    '<text class="gpt" x="0" y="' + (GY - 5) + '" text-anchor="middle"></text>' +
    car('c1', NM[0] || '') + car('c2', NM[1] || '') + '</svg>';
  box.appendChild(wrap);
  var sum = el('p','vsum'), say = asay(box), ol = el('ol','olog');
  box.appendChild(sum); box.appendChild(say); box.appendChild(ol);
  for(var k = 0; k <= T; k++) ol.appendChild(el('li','hide'));
  var c1 = $('.c1', wrap), c2 = $('.c2', wrap), gl = $('.gapl', wrap), g1 = $('.ga1', wrap), g2 = $('.ga2', wrap), gt = $('.gpt', wrap);
  var sv = 'v<sub>' + (chase ? 'збл' : 'від') + '</sub>';
  box.__paint = function(){
    var n = 0;
    $$('li', ol).forEach(function(li){ if(li.classList.contains('on')) n++; });
    var h = Math.min(n, T);
    $$('.sg', wrap).forEach(function(e){ var i = +e.getAttribute('data-i'); e.classList.toggle('on', i < h); e.classList.toggle('now', i === h - 1 && n <= T); });
    var x1 = X0 + h*v1*K, x2 = X0 + (S0 + h*v2)*K;
    c1.setAttribute('transform', 'translate(' + x1 + ',' + (Y1 - 6) + ')');
    c2.setAttribute('transform', 'translate(' + x2 + ',' + (Y2 - 6) + ')');
    var gap = chase ? S0 - vd*h : vd*h;
    [[gl,'x1',x1],[gl,'x2',x2],[g1,'x1',x1],[g1,'x2',x1],[g2,'x1',x2],[g2,'x2',x2]].forEach(function(a){ a[0].setAttribute(a[1], a[2]); });
    gt.setAttribute('x', Math.max(X0 + 30, Math.min(X0 + W - 30, (x1 + x2) / 2)));
    gt.textContent = gap > 0 ? anum(gap) + ' ' + U : '';
    wrap.classList.toggle('nogap', gap <= 0);
    var p = []; for(var j = 0; j < h; j++) p.push(anum(vd));
    if(n === 0){
      sum.innerHTML = anum(v1) + ' ' + U + '/' + TU + ' і ' + anum(v2) + ' ' + U + '/' + TU + ' — в одному напрямку';
      say.textContent = (chase ? 'Між ними ' + anum(S0) + ' ' + U + ', швидший позаду. ' : 'Стартують з однієї точки в один бік. ') + 'Пробіл — минає перша ' + TU + '.';
    } else if(n <= T){
      sum.innerHTML = chase
        ? 'за ' + h + ' ' + TU + ': ' + anum(S0) + ' − ' + (h > 1 ? '(' + p.join(' + ') + ')' : anum(vd)) + ' = <b>' + anum(gap) + ' ' + U + '</b>'
        : 'за ' + h + ' ' + TU + ': ' + p.join(' + ') + ' = <b>' + anum(gap) + ' ' + U + '</b>';
      say.textContent = n === 1
        ? 'За 1 ' + TU + ' перший проїхав ' + anum(v1) + ', другий — ' + anum(v2) + '. Обидва в один бік, тож відстань ' + (chase ? 'скоротилась' : 'збільшилась') + ' лише на ' + anum(vmax) + ' − ' + anum(vmin) + ' = ' + anum(vd) + ' ' + U + ' — це швидкість ' + (chase ? 'зближення' : 'віддалення') + '.'
        : 'Ще ' + TU + ' — ще на ' + anum(vd) + ' ' + U + (chase ? ' ближче' : ' далі') + (chase && h === T ? '. Наздогнав!' : '.');
    } else {
      sum.innerHTML = sv + ' = ' + anum(vmax) + ' − ' + anum(vmin) + ' = ' + anum(vd) + ' &nbsp;·&nbsp; ' + (chase
        ? '<b>t = s : ' + sv + '</b> = ' + anum(S0) + ' : ' + anum(vd) + ' = <b class="ans">' + T + ' ' + TU + '</b>'
        : '<b>s = ' + sv + ' · t</b> = ' + anum(vd) + ' · ' + T + ' = <b class="ans">' + anum(vd*T) + ' ' + U + '</b>');
      say.textContent = 'В одному напрямку швидкості віднімаємо: щогодини відстань ' + (chase ? 'скорочується' : 'збільшується') + ' на ' + anum(vd) + ' ' + U + '.';
    }
  };
  box.__paint();
});

$$('.vst:not([data-two])').forEach(function(box){
  var V = parseFloat(box.dataset.v) || 60, T = Math.max(1, Math.min(8, parseInt(box.dataset.t,10) || 3)),
      U = box.dataset.unit || 'км', TU = box.dataset.tu || 'год', NM = box.dataset.name || '';
  var X0 = 40, W = 640, SEG = W / T;
  box.textContent = '';
  var wrap = el('div','vsts'), segs = '', ticks = '';
  for(var i = 0; i < T; i++){
    segs += '<rect class="sg" data-i="' + i + '" x="' + (X0 + i*SEG + 2) + '" y="58" width="' + (SEG - 4) + '" height="16" rx="3"></rect>' +
            '<text class="sv" data-i="' + i + '" x="' + (X0 + (i + .5)*SEG) + '" y="94" text-anchor="middle">' + anum(V) + ' ' + U + '</text>' +
            '<text class="st" data-i="' + i + '" x="' + (X0 + (i + .5)*SEG) + '" y="114" text-anchor="middle">' + (i + 1) + '-а ' + TU + '</text>';
    ticks += '<line class="tick" x1="' + (X0 + (i + 1)*SEG) + '" y1="56" x2="' + (X0 + (i + 1)*SEG) + '" y2="76"></line>';
  }
  wrap.innerHTML = '<svg viewBox="0 0 720 118" role="img" aria-label="Відстань дорівнює швидкість помножити на час">' +
    '<line class="rd" x1="' + X0 + '" y1="66" x2="' + (X0 + W) + '" y2="66"></line>' +
    '<line class="tick" x1="' + X0 + '" y1="56" x2="' + X0 + '" y2="76"></line>' + ticks + segs +
    '<g class="car"><rect x="-20" y="-14" width="40" height="13" rx="3"></rect><rect x="2" y="-23" width="14" height="9" rx="2"></rect>' +
    '<circle cx="-11" cy="1" r="4"></circle><circle cx="11" cy="1" r="4"></circle>' +
    (NM ? '<text class="nm" x="0" y="-28" text-anchor="middle">' + NM + '</text>' : '') + '</g></svg>';
  box.appendChild(wrap);
  var sum = el('p','vsum'), say = asay(box), ol = el('ol','olog');
  box.appendChild(sum); box.appendChild(say); box.appendChild(ol);
  for(var k = 0; k <= T; k++) ol.appendChild(el('li','hide'));
  var car = $('.car', wrap);
  box.__paint = function(){
    var n = 0;
    $$('li', ol).forEach(function(li){ if(li.classList.contains('on')) n++; });
    var h = Math.min(n, T);
    $$('.sg,.sv,.st', wrap).forEach(function(e){ e.classList.toggle('on', +e.getAttribute('data-i') < h); });
    $$('.sg', wrap).forEach(function(e){ e.classList.toggle('now', +e.getAttribute('data-i') === h - 1 && n <= T); });
    car.setAttribute('transform', 'translate(' + (X0 + h*SEG) + ',54)');
    if(n === 0){
      sum.innerHTML = '<b>' + anum(V) + ' ' + U + '/' + TU + '</b> — це ' + anum(V) + ' ' + U + ' за <b>кожну</b> ' + TU;
      say.textContent = 'Швидкість — скільки проходить за одну одиницю часу. Пробіл — їдемо першу ' + TU + '.';
    } else if(n <= T){
      var parts = []; for(var j = 0; j < h; j++) parts.push(anum(V));
      sum.innerHTML = 'за ' + h + ' ' + TU + ': ' + parts.join(' + ') + ' = <b>' + anum(V*h) + ' ' + U + '</b>';
      say.textContent = n === 1 ? 'За першу ' + TU + ' — ' + anum(V) + ' ' + U + '.'
                                : 'Ще ' + TU + ' — ще ' + anum(V) + ' ' + U + ': щоразу той самий відрізок.';
    } else {
      sum.innerHTML = '<span class="mut">однакові доданки — це множення:</span> <b>s = v · t</b> = ' + anum(V) + ' · ' + T + ' = <b class="ans">' + anum(V*T) + ' ' + U + '</b>';
      say.textContent = 'Відстань = швидкість · час. Звідси: v = s : t, t = s : v.';
    }
  };
  box.__paint();
});

/* ─────────────────────────────────────────────────────────────────────
   C14b · .river — рух річкою: власна швидкість і течія — стрілки
   <div class="river" data-own="15" data-cur="2" data-unit="км/год"></div>
   Кроки пробілом (5): 1) течія — вода несе навіть без мотора; 2) мотор —
   стрілка власної швидкості; 3) за течією стрілки в одну лінію: 15 + 2;
   4) човен розвертається, течія тепер назустріч; 5) течія «відгризає»
   кінець стрілки: 15 − 2. Учень бачить, ЧОМУ за течією додаємо, а проти —
   віднімаємо.
   ───────────────────────────────────────────────────────────────────── */
$$('.river').forEach(function(box){
  var O = parseFloat(box.dataset.own) || 15, C = parseFloat(box.dataset.cur) || 2, U = box.dataset.unit || 'км/год';
  var K = 300 / (O + C);
  box.textContent = '';
  var wrap = el('div','rvs');
  wrap.innerHTML = '<svg viewBox="0 0 720 150" role="img" aria-label="Човен на річці: власна швидкість і течія">' +
    '<rect class="wt" x="20" y="64" width="680" height="62" rx="10"></rect>' +
    '<path class="wv" d="M40 84 q15 -6 30 0 t30 0 t30 0 M420 106 q15 -6 30 0 t30 0 t30 0 M560 82 q15 -6 30 0 t30 0"></path>' +
    '<g class="ac"><line class="ln" x1="0" y1="112" x2="0" y2="112"></line><path class="hd" d=""></path><text class="tx" x="0" y="142" text-anchor="middle"></text></g>' +
    '<g class="ao"><line class="ln" x1="0" y1="40" x2="0" y2="40"></line><path class="hd" d=""></path><text class="tx" x="0" y="26" text-anchor="middle"></text></g>' +
    '<g class="bt"><path d="M-34 -2 L34 -2 L24 14 L-24 14 Z"></path><rect x="-6" y="-22" width="4" height="20"></rect><path class="sail" d="M-2 -22 L20 -6 L-2 -6 Z"></path></g>' +
    '<g class="ar"><line class="ln" x1="0" y1="40" x2="0" y2="40"></line><path class="hd" d=""></path><text class="tx" x="0" y="26" text-anchor="middle"></text></g>' +
    '</svg>';
  box.appendChild(wrap);
  var eq = el('p','rveq'), say = asay(box), ol = el('ol','olog');
  box.appendChild(eq); box.appendChild(say); box.appendChild(ol);
  for(var k = 0; k < 5; k++) ol.appendChild(el('li','hide'));
  var q = function(s){ return $(s, wrap); };
  function arrow(g, x1, x2, y, label, show){
    var ln = $('.ln', g), hd = $('.hd', g), tx = $('.tx', g);
    g.classList.toggle('on', !!show);
    ln.setAttribute('x1', x1); ln.setAttribute('x2', x2); ln.setAttribute('y1', y); ln.setAttribute('y2', y);
    var d = x2 >= x1 ? 1 : -1;
    hd.setAttribute('d', 'M' + (x2 + 4*d) + ' ' + y + ' l' + (-14*d) + ' -8 l0 16 Z');
    tx.setAttribute('x', (x1 + x2)/2); tx.textContent = label;
  }
  box.__paint = function(){
    var n = 0;
    $$('li', ol).forEach(function(li){ if(li.classList.contains('on')) n++; });
    /* за течією човен стоїть ліворуч і пливе вправо; проти течії — праворуч, носом уліво */
    var back = n >= 4, dir = back ? -1 : 1, bx = back ? 520 : 200 + (n === 1 ? 24 : 0);
    var bt = q('.bt');
    bt.setAttribute('transform', 'translate(' + bx + ',62) scale(' + dir + ',1)');
    var oL = O*K, cL = C*K;
    /* течія — завжди вправо, під човном */
    arrow(q('.ac'), bx - cL/2, bx + cL/2, 112, 'течія ' + anum(C), n >= 1);
    /* власна швидкість — над човном, у бік носа */
    arrow(q('.ao'), bx, bx + dir*oL, 40, 'власна ' + anum(O), n === 2 || n === 4);
    var ar = q('.ar');
    if(n === 3) arrow(ar, bx, bx + oL + cL, 40, anum(O) + ' + ' + anum(C) + ' = ' + anum(O + C), true);
    else if(n === 5) arrow(ar, bx, bx - (oL - cL), 40, anum(O) + ' − ' + anum(C) + ' = ' + anum(O - C), true);
    else arrow(ar, bx, bx, 40, '', false);
    var T = ['Човен без мотора на річці.',
             'Течія ' + anum(C) + ' ' + U + ': вода сама несе човен — навіть без мотора.',
             'Мотор дає власну швидкість ' + anum(O) + ' ' + U + ' — так човен ішов би по озеру.',
             'За течією вода ДОПОМАГАЄ: стрілки в один бік — додаємо.',
             'Розвернулись: тепер течія ' + anum(C) + ' ' + U + ' тягне назад.',
             'Проти течії вода ЗАВАЖАЄ: від власної швидкості віднімаємо течію.'];
    say.textContent = T[n];
    eq.innerHTML = (n >= 3 ? '<span>за течією: <b>' + anum(O) + ' + ' + anum(C) + ' = ' + anum(O + C) + '</b> ' + U + '</span>' : '') +
                   (n >= 5 ? '<span>проти течії: <b>' + anum(O) + ' − ' + anum(C) + ' = ' + anum(O - C) + '</b> ' + U + '</span>' : '');
  };
  box.__paint();
});

/* ─────────────────────────────────────────────────────────────────────
   C15 · .vang — вертикальні й суміжні кути; пряму можна крутити
   <div class="vang" data-angle="55" data-ratio="4:5"></div>
   data-lock="1" — лише показати, без перетягування.
   Числа біжать, а рівність вертикальних лишається — це й треба побачити
   перед доведенням.
   Покроково в задачі: <div class="vang" id="v125" data-lock="1"> і на рядках
   розвʼязку <p class="eqn hide" data-vgo="v125:89">…</p> — рядок відкрився,
   пряма повернулась на 89°. До першого такого рядка замість чисел «?».
   ───────────────────────────────────────────────────────────────────── */
$$('.vang').forEach(function(box){
  var CX = 260, CY = 180, R = 145, HR = 132, AR = 46, AR2 = 66, LR = 80, LR2 = 108;
  var th = parseFloat(box.dataset.angle) || 55;
  var lock = box.dataset.lock === '1';
  var sec = box.closest ? box.closest('section') : null;
  var gos = box.id && sec ? $$('[data-vgo]', sec).filter(function(x){ return x.dataset.vgo.split(':')[0] === box.id; }) : [];
  var blind = gos.length > 0;
  box.textContent = '';
  var wrap = el('div','vsvg');
  wrap.innerHTML =
    '<svg viewBox="0 0 520 360" role="img" aria-label="Дві прямі, що перетинаються">' +
    '<line class="ln" x1="105" y1="180" x2="415" y2="180"></line>' +
    '<line class="ln l2" x1="105" y1="180" x2="415" y2="180"></line>' +
    '<path class="p1 a1"></path><path class="p2 a2"></path>' +
    '<path class="p1 a3"></path><path class="p2 a4"></path>' +
    '<circle cx="260" cy="180" r="4.5" class="dot"></circle>' +
    '<text class="pt" x="250" y="203">K</text>' +
    '<text class="pt" x="91" y="186">A</text><text class="pt" x="429" y="186">B</text>' +
    '<text class="pt pc"></text><text class="pt pd"></text>' +
    '<text class="an p1 t1"></text><text class="an p2 t2"></text>' +
    '<text class="an p1 t3"></text><text class="an p2 t4"></text>' +
    (lock ? '' : '<circle class="hnd" r="9"></circle>') +
    '</svg>';
  box.appendChild(wrap);
  var side = el('div','vside');
  side.innerHTML =
    '<p><span class="eq p1">∠BKC = ∠AKD = <b class="v1"></b></span><br>' +
    '<span class="eq p2">∠AKC = ∠BKD = <b class="v2"></b></span></p>' +
    '<p class="ok">вертикальні — <b>рівні завжди</b></p><p class="lab sum"></p>';
  box.appendChild(side);
  var svg = $('svg', wrap);
  var l2 = $('.l2', svg), h = $('.hnd', svg), pc = $('.pc', svg), pd = $('.pd', svg);
  var A = ['.a1','.a2','.a3','.a4'].map(function(s){ return $(s, svg); });
  var T = ['.t1','.t2','.t3','.t4'].map(function(s){ return $(s, svg); });
  var v1 = $('.v1', side), v2 = $('.v2', side), sum = $('.sum', side);

  function P(a, r){ var k = a*Math.PI/180; return [CX + r*Math.cos(k), CY - r*Math.sin(k)]; }
  function arc(a1, a2, r){
    var p = P(a1,r), q2 = P(a2,r);
    return 'M ' + CX + ' ' + CY + ' L ' + p[0].toFixed(1) + ' ' + p[1].toFixed(1) +
           ' A ' + r + ' ' + r + ' 0 ' + ((a2-a1) > 180 ? 1 : 0) + ' 0 ' +
           q2[0].toFixed(1) + ' ' + q2[1].toFixed(1) + ' Z';
  }
  function put(e, a, r, txt){
    var p = P(a,r);
    e.setAttribute('x', p[0].toFixed(1)); e.setAttribute('y', p[1].toFixed(1));
    if(txt != null) e.textContent = txt;
  }
  function draw(){
    var c = P(th,R), d = P(th+180,R);
    l2.setAttribute('x1',c[0]); l2.setAttribute('y1',c[1]);
    l2.setAttribute('x2',d[0]); l2.setAttribute('y2',d[1]);
    if(h){ var hp = P(th,HR); h.setAttribute('cx',hp[0]); h.setAttribute('cy',hp[1]); }
    put(pc, th, R+17, 'C'); put(pd, th+180, R+17, 'D');
    A[0].setAttribute('d', arc(0, th, AR));
    A[1].setAttribute('d', arc(th, 180, AR2));
    A[2].setAttribute('d', arc(180, 180+th, AR));
    A[3].setAttribute('d', arc(180+th, 360, AR2));
    var a = Math.round(th), b = 180 - a;
    var sa = blind ? '?' : a + '°', sb = blind ? '?' : b + '°';
    put(T[0], th/2, LR, sa);
    put(T[1], (th+180)/2, LR2, sb);
    put(T[2], 180 + th/2, LR, sa);
    put(T[3], (180+th+360)/2, LR2, sb);
    v1.textContent = sa; v2.textContent = sb;
    sum.textContent = blind ? 'суміжні: разом 180°' : 'суміжні: ' + a + '° + ' + b + '° = 180°';
  }
  function to(target){ atween(box, th, target, 650, function(v){ th = v; draw(); }); }
  if(!lock){
    var down = false;
    function angleAt(e){
      var r = svg.getBoundingClientRect(), s = r.width/520;
      var x = (e.clientX - r.left)/s, y = (e.clientY - r.top)/s;
      var a = Math.atan2(CY - y, x - CX)*180/Math.PI;
      if(a < 0) a += 180;
      return Math.max(12, Math.min(168, a));
    }
    on(svg,'pointerdown',function(e){
      e.stopPropagation(); down = true; capture(svg,e.pointerId);
      if(box.__tw) cancelAnimationFrame(box.__tw);
      th = angleAt(e); draw();
    });
    on(svg,'pointermove',function(e){ if(down){ th = angleAt(e); draw(); } });
    ['pointerup','pointercancel'].forEach(function(k){ on(svg,k,function(){ down = false; }); });
    var row = arow(box);
    if(box.dataset.ratio){
      var r2 = box.dataset.ratio.split(':').map(parseFloat);
      abtn(row, 'Приклад ' + r2[0] + ' : ' + r2[1], '', function(){
        to(180*r2[0]/(r2[0] + r2[1]));
      });
    }
    abtn(row, 'Прямий кут', 'q', function(){ to(90); });
    abtn(row, 'Спочатку', 'q', function(){ to(parseFloat(box.dataset.angle) || 55); });
  }
  if(gos.length){
    box.__at = -1;                     /* ще не малювали */
    box.__paint = function(){
      var last = null;
      gos.forEach(function(x){ if(x.classList.contains('on') || !x.classList.contains('hide')) last = x; });
      if(last === box.__at) return;
      box.__at = last;
      blind = !last;
      var target = last ? parseFloat(last.dataset.vgo.split(':')[1]) : (parseFloat(box.dataset.angle) || 55);
      if(Math.abs(target - th) > 0.5) to(target); else draw();
    };
    box.__paint();
    return;
  }
  draw();
});

/* ─────────────────────────────────────────────────────────────────────
   C16 · .qfam — родина чотирикутників: паралелограм → прямокутник /
   ромб → квадрат. Фігура ПЕРЕТІКАЄ, а не замінюється картинкою, тому
   видно, що квадрат — це одночасно прямокутник і ромб.
   <div class="qfam"></div>  (data-start="rect" — почати з прямокутника)
   ───────────────────────────────────────────────────────────────────── */
$$('.qfam').forEach(function(box){
  var SH = {
    par:  [[100,210],[240,210],[300,100],[160,100]],
    rect: [[110,210],[270,210],[270,100],[110,100]],
    rhmb: [[ 90,210],[230,210],[300, 89],[160, 89]],
    sqr:  [[125,210],[255,210],[255, 80],[125, 80]]
  };
  var NAME = {par:'паралелограм', rect:'прямокутник', rhmb:'ромб', sqr:'квадрат'};
  var SAY = {
    par:'Паралелограм. Більше нічого поки не вимагаємо.',
    rect:'Додали прямі кути — прямокутник. Діагоналі стали рівними.',
    rhmb:'Додали рівні сторони — ромб. Діагоналі стали перпендикулярними.',
    sqr:'Обидві умови разом — квадрат. Він і прямокутник, і ромб водночас.'
  };
  var st = box.dataset.start || 'par';
  var ang = (st === 'rect' || st === 'sqr'), eq = (st === 'rhmb' || st === 'sqr');
  box.textContent = '';
  var wrap = el('div','qsvg');
  wrap.innerHTML =
    '<svg viewBox="0 0 400 265" role="img" aria-label="Чотирикутник, що змінює форму">' +
    '<polygon class="sh"></polygon>' +
    '<line class="dg d1"></line><line class="dg d2"></line>' +
    '<path class="ra r0"></path><path class="ra r1"></path>' +
    '<path class="ra r2"></path><path class="ra r3"></path>' +
    '<line class="tk k0"></line><line class="tk k1"></line>' +
    '<line class="tk k2"></line><line class="tk k3"></line>' +
    '<text class="nm" x="200" y="252"></text></svg>';
  box.appendChild(wrap);
  var side = el('div','qside');
  side.innerHTML =
    '<ul class="prop">' +
    '<li class="on"><b>✓</b><span>протилежні сторони паралельні й рівні</span></li>' +
    '<li><b>·</b><span>усі кути прямі</span></li>' +
    '<li><b>·</b><span>усі сторони рівні</span></li>' +
    '<li><b>·</b><span>діагоналі рівні</span></li>' +
    '<li><b>·</b><span>діагоналі перпендикулярні</span></li></ul>';
  box.appendChild(side);
  var say = asay(box), row = arow(box);
  var svg = $('svg', wrap), poly = $('.sh', svg), nm = $('.nm', svg);
  var R = ['.r0','.r1','.r2','.r3'].map(function(s){ return $(s, svg); });
  var T = ['.k0','.k1','.k2','.k3'].map(function(s){ return $(s, svg); });
  var d1 = $('.d1', svg), d2 = $('.d2', svg);
  var pr = $$('li', side);
  var cur = SH[st === 'rect' ? 'rect' : st === 'rhmb' ? 'rhmb' : st === 'sqr' ? 'sqr' : 'par']
              .map(function(p){ return p.slice(); });

  function key(){ return ang && eq ? 'sqr' : ang ? 'rect' : eq ? 'rhmb' : 'par'; }
  function nrm(v){ var L = Math.sqrt(v[0]*v[0] + v[1]*v[1]) || 1; return [v[0]/L, v[1]/L]; }
  function paint(){
    poly.setAttribute('points', cur.map(function(p){
      return p[0].toFixed(1) + ',' + p[1].toFixed(1); }).join(' '));
    cur.forEach(function(v,i){
      var p = cur[(i+3)%4], n = cur[(i+1)%4];
      var u = nrm([p[0]-v[0], p[1]-v[1]]), w = nrm([n[0]-v[0], n[1]-v[1]]), s = 17;
      R[i].setAttribute('d', 'M ' + (v[0]+u[0]*s) + ' ' + (v[1]+u[1]*s) +
        ' L ' + (v[0]+u[0]*s+w[0]*s) + ' ' + (v[1]+u[1]*s+w[1]*s) +
        ' L ' + (v[0]+w[0]*s) + ' ' + (v[1]+w[1]*s));
      var q2 = cur[(i+1)%4], mx = (v[0]+q2[0])/2, my = (v[1]+q2[1])/2;
      var d = nrm([q2[0]-v[0], q2[1]-v[1]]), nn = [-d[1], d[0]], k = 8;
      T[i].setAttribute('x1', mx+nn[0]*k); T[i].setAttribute('y1', my+nn[1]*k);
      T[i].setAttribute('x2', mx-nn[0]*k); T[i].setAttribute('y2', my-nn[1]*k);
    });
    d1.setAttribute('x1',cur[0][0]); d1.setAttribute('y1',cur[0][1]);
    d1.setAttribute('x2',cur[2][0]); d1.setAttribute('y2',cur[2][1]);
    d2.setAttribute('x1',cur[1][0]); d2.setAttribute('y1',cur[1][1]);
    d2.setAttribute('x2',cur[3][0]); d2.setAttribute('y2',cur[3][1]);
  }
  function state(){
    var k = key();
    box.classList.toggle('ang', ang); box.classList.toggle('eq', eq);
    nm.textContent = NAME[k]; say.textContent = SAY[k];
    [true, ang, eq, ang, eq].forEach(function(v,i){
      pr[i].classList.toggle('on', !!v);
      $('b', pr[i]).textContent = v ? '✓' : '·';
    });
  }
  function morph(){
    var to = SH[key()], from = cur.map(function(p){ return p.slice(); });
    atween(box, 0, 1, 620, function(k){
      cur = from.map(function(p,i){
        return [p[0] + (to[i][0]-p[0])*k, p[1] + (to[i][1]-p[1])*k]; });
      paint();
    });
    state();
  }
  var bA = abtn(row, 'усі кути прямі', '', function(b){
    ang = !ang; b.setAttribute('aria-pressed', String(ang)); morph(); });
  var bE = abtn(row, 'усі сторони рівні', '', function(b){
    eq = !eq; b.setAttribute('aria-pressed', String(eq)); morph(); });
  var bD = abtn(row, 'діагоналі', 'q', function(b){
    var on2 = !box.classList.contains('diag');
    box.classList.toggle('diag', on2); b.setAttribute('aria-pressed', String(on2)); });
  abtn(row, 'Спочатку', 'q', function(){
    ang = eq = false;
    bA.setAttribute('aria-pressed','false'); bE.setAttribute('aria-pressed','false');
    morph(); });
  bA.setAttribute('aria-pressed', String(ang));
  bE.setAttribute('aria-pressed', String(eq));
  bD.setAttribute('aria-pressed','false');
  paint(); state();
});

/* ─────────────────────────────────────────────────────────────────────
   C17 · .cnv — згортка: ядро їде по зображенню й малює карту ознак
   <div class="cnv" data-k="1,0,-1,2,0,-2,1,0,-1"></div>
   data-img="50,50,…" — своє зображення (квадрат N×N), інакше світлий
   прямокутник на темному тлі: на ньому видно головне — вертикальне ядро
   світиться на бічних межах і мовчить на верхній та нижній.
   data-div="9" — усереднення (розмиття): сума ділиться на 9 і округлюється,
   праворуч — розмите зображення, а не |сума|.
   Кроки — пробілом (20.10.2026, раніше кнопка «Крок»): перші data-n вікон
   (типово 4) — по одному, наступний пробіл заповнює решту карти.
   ───────────────────────────────────────────────────────────────────── */
$$('.cnv').forEach(function(box){
  var IMG = [], N = 8, r, c;
  if(box.dataset.img){
    var a = box.dataset.img.split(/[,\s]+/).map(Number).filter(function(x){ return !isNaN(x); });
    N = Math.round(Math.sqrt(a.length));
    for(r = 0; r < N; r++){ IMG[r] = []; for(c = 0; c < N; c++) IMG[r][c] = a[r*N + c]; }
  } else {
    var bg = parseInt(box.dataset.bg || '50', 10), fg = parseInt(box.dataset.fg || '200', 10);
    for(r = 0; r < N; r++){ IMG[r] = []; for(c = 0; c < N; c++)
      IMG[r][c] = (r >= 1 && r <= 6 && c >= 2 && c <= 5) ? fg : bg; }
  }
  var kk = (box.dataset.k || '1,0,-1,2,0,-2,1,0,-1').split(',').map(Number);
  var K = [[kk[0],kk[1],kk[2]],[kk[3],kk[4],kk[5]],[kk[6],kk[7],kk[8]]];
  var M = N - 2, LAST = M*M - 1;
  var DIV = parseInt(box.dataset.div || '0', 10) || 0;
  var NS = Math.min(M*M, parseInt(box.dataset.n || '4', 10) || 4);

  box.textContent = '';
  var wrap = el('div','cnw');
  wrap.innerHTML =
    '<div class="col"><p class="cap">зображення ' + N + '×' + N + ' · яскравість</p>' +
      '<div class="gr in"></div></div>' +
    '<div class="col ker"><p class="cap">ядро</p><div class="kg"></div><p class="sum"></p></div>' +
    '<div class="col"><p class="cap">' + (DIV ? 'розмите ' + M + '×' + M + ' · середнє'
                                              : 'карта ознак ' + M + '×' + M + ' · |сума|') + '</p>' +
      '<div class="gr out"></div></div>';
  box.appendChild(wrap);
  var inG = $('.gr.in', wrap), outG = $('.gr.out', wrap), kg = $('.kg', wrap),
      sum = $('.sum', wrap), say = asay(box);
  var marks = el('div','hmk');
  marks.innerHTML = new Array(NS + (M*M > NS ? 1 : 0) + 1).join('<i class="hide"></i>');
  box.appendChild(marks);
  inG.style.gridTemplateColumns  = 'repeat(' + N + ',1fr)';
  outG.style.gridTemplateColumns = 'repeat(' + M + ',1fr)';

  function gray(v){ return 'rgb(' + v + ',' + v + ',' + v + ')'; }
  function ink(v){ return v > 128 ? '#111' : '#eee'; }
  var inC = [], outC = [];
  for(r = 0; r < N; r++) for(c = 0; c < N; c++){
    var d = el('div','cl');
    d.style.background = gray(IMG[r][c]); d.style.color = ink(IMG[r][c]);
    d.textContent = IMG[r][c]; inG.appendChild(d); inC.push(d);
  }
  for(r = 0; r < M*M; r++){
    var o = el('div','cl empty'); o.textContent = '0'; outG.appendChild(o); outC.push(o);
  }
  K.forEach(function(rw){ rw.forEach(function(k){
    var d = el('div', k > 0 ? 'plus' : (k < 0 ? 'minus' : ''));
    d.textContent = DIV ? String(k) : (k > 0 ? '+' + k : String(k));
    kg.appendChild(d);
  });});

  function conv(rr,cc){
    var s = 0;
    for(var i = 0; i < 3; i++) for(var j = 0; j < 3; j++) s += IMG[rr+i-1][cc+j-1]*K[i][j];
    return s;
  }
  function val(p){
    var rr = 1 + Math.floor(p/M), cc = 1 + (p % M), s = conv(rr,cc);
    return {rr: rr, cc: cc, s: s, v: DIV ? Math.round(s/DIV) : Math.min(255, Math.abs(s))};
  }
  function put(p){
    var x = val(p), o = outC[p];
    o.classList.remove('empty'); o.textContent = x.v;
    o.style.background = gray(x.v); o.style.color = ink(x.v);
    return x;
  }
  /* p — номер останнього заповненого вікна; усе до нього вже на карті */
  function show(p){
    inC.forEach(function(d){ d.classList.remove('win','ctr'); });
    outC.forEach(function(o){ o.className = 'cl empty'; o.textContent = '0'; o.removeAttribute('style'); });
    if(p < 0){
      sum.innerHTML = DIV ? 'Пробіл — вікно 3×3 стане на перше місце.' : 'Пробіл — ядро стане на перше місце.';
      say.textContent = ''; return;
    }
    var x;
    for(var q = 0; q <= p; q++) x = put(q);
    for(var i = -1; i <= 1; i++) for(var j = -1; j <= 1; j++)
      inC[(x.rr+i)*N + (x.cc+j)].classList.add('win');
    inC[x.rr*N + x.cc].classList.add('ctr');
    if(DIV){
      var lo = 255, hi = 0;
      for(i = -1; i <= 1; i++) for(j = -1; j <= 1; j++){
        var w = IMG[x.rr+i][x.cc+j]; lo = Math.min(lo, w); hi = Math.max(hi, w); }
      sum.innerHTML = 'сума = <b>' + x.s + '</b><br>' + x.s + ' : ' + DIV + ' → <span class="big">' + x.v + '</span>';
      say.textContent = p === LAST && p >= NS
        ? 'Уся карта заповнена: різкі переходи стали плавними, а самотній яскравий піксель розтікся по сусідах.'
        : (hi - lo > 100 ? 'У вікні є і темні, і світлі — середнє десь посередині: різкий перехід розмивається.'
                         : 'Сусіди майже однакові — середнє майже не змінилось.');
    } else {
      sum.innerHTML = 'сума = <b>' + x.s + '</b><br>|сума| → <span class="big">' + x.v + '</span>';
      say.textContent = x.v > 200 ? 'Тут перепад — ядро спалахнуло.'
        : (x.v === 0 ? 'Зліва і справа однаково — нуль. Цю межу ядро не бачить.'
                     : 'Невеликий перепад — невелике число.');
    }
  }
  box.__at = -2;
  box.__paint = function(){
    var on = 0;
    $$('i.hide', marks).forEach(function(m){ if(m.classList.contains('on')) on++; });
    if(on === box.__at) return;
    box.__at = on;
    show(on <= NS ? on - 1 : LAST);
    fit();
  };
  box.__paint();
});


/* ─────────────────────────────────────────────────────────────────────
   C18 · .back — рух назад у часі: «скільки було спочатку»
   <div class="back" data-end="68" data-steps="-15,+23,-17,+12"
        data-what="У вагоні" data-unit="пасажирів"
        data-labels="1-ша зупинка,1-ша зупинка,2-га зупинка,2-га зупинка"></div>
   Малюємо вагон: на платформі стоять ті самі люди, що вийшли чи зайшли,
   і клас бачить, чому назад у часі «вийшло 15» перетворюється на «+15».
   Один лічильник стану на обидві кнопки: pos — скільки дій уже сталося,
   cur = start + сума перших pos дій. Вперед і назад ходять по ньому ж,
   тому переключати напрям можна будь-коли (раніше вони мали свої лічильники
   й розʼїжджались — 25.09.2026).
   ───────────────────────────────────────────────────────────────────── */
$$('.back').forEach(function(box){
  var end  = parseFloat(box.dataset.end) || 0,
      what = box.dataset.what || 'Було',
      unit = box.dataset.unit || '';
  var ST = (box.dataset.steps || '').split(',').map(function(x){
    return parseFloat(x.replace('−','-').replace(/\s/g,''));
  }).filter(function(x){ return !isNaN(x); });
  if(!ST.length) return;
  var LB = (box.dataset.labels || '').split(',').map(function(x){ return x.trim(); });
  var sum = ST.reduce(function(a,b){ return a+b; }, 0), start = end - sum;

  box.textContent = '';
  var svg = el('div');
  svg.innerHTML =
    '<svg class="bcar" viewBox="0 0 700 224" role="img" aria-label="Вагон і пасажири">' +
      '<line class="rail" x1="10" y1="214" x2="690" y2="214"></line>' +
      '<line class="rail" x1="10" y1="196" x2="252" y2="196"></line>' +
      '<rect class="car" x="262" y="40" width="428" height="150" rx="20"></rect>' +
      '<rect class="door" x="278" y="64" width="54" height="126" rx="6"></rect>' +
      '<rect class="win" x="356" y="52" width="70" height="40" rx="6"></rect>' +
      '<rect class="win" x="452" y="52" width="70" height="40" rx="6"></rect>' +
      '<rect class="win" x="548" y="52" width="70" height="40" rx="6"></rect>' +
      '<text class="bwhat" x="500" y="118">' + what + (unit ? ' · ' + unit : '') + '</text>' +
      '<text class="bnum" x="500" y="168">?</text>' +
      '<circle class="wh" cx="330" cy="200" r="13"></circle>' +
      '<circle class="wh" cx="620" cy="200" r="13"></circle>' +
      '<text class="bmark" x="128" y="46"></text>' +
      '<g class="ppg"></g>' +
    '</svg>';
  var sv = svg.firstChild;
  box.appendChild(sv);

  var track = el('div','btrack');
  ST.forEach(function(v,i){
    var c = el('div','bstep');
    c.innerHTML = '<b>' + (v > 0 ? '+' + anum(v) : '−' + anum(-v)) + '</b>' +
                  (LB[i] ? '<span class="bi">' + LB[i] + '</span>' : '');
    track.appendChild(c);
  });
  var fin = el('div','bstep bend');
  fin.innerHTML = '<b>' + anum(end) + '</b><span class="bi">стало</span>';
  track.appendChild(fin);
  box.appendChild(track);
  var say = asay(box), row = arow(box);

  var num  = $('.bnum', sv),
      mark = $('.bmark', sv), ppg = $('.ppg', sv),
      chips = $$('.bstep', track);

  /* pos — скільки дій від початку вже сталося; cur — число зараз */
  var pos = ST.length, cur = end;

  function paint(hi){
    num.textContent = anum(Math.round(cur));
    chips.forEach(function(c,i){
      if(c.classList.contains('bend')) return;
      c.classList.toggle('now', i === hi);
      c.classList.toggle('undone', i >= pos);
    });
    fit();
  }
  /* фігурки: ті самі люди, що в умові. dir='out' — виходять з вагона на
     платформу, dir='in' — з платформи заходять усередину. */
  function people(n, dir){
    ppg.innerHTML = '';
    if(!n){ mark.classList.remove('on'); return; }
    var N = Math.min(n, 24), gs = [];
    for(var i = 0; i < N; i++){
      var col = i % 8, r = Math.floor(i / 8);
      var px = 18 + col * 29, py = 190 - r * 37;
      var g = D.createElementNS('http://www.w3.org/2000/svg','g');
      g.setAttribute('class', 'pp ' + (dir === 'out' ? 'go' : 'come'));
      g.innerHTML = '<circle cx="0" cy="-26" r="7"></circle>' +
                    '<path d="M-8 0 v-12 a8 8 0 0 1 16 0 v12 z"></path>';
      g.__to = 'translate(' + px + ',' + py + ')';
      g.setAttribute('transform', dir === 'out' ? 'translate(304,190)' : g.__to);
      if(dir === 'out') g.classList.add('off');
      ppg.appendChild(g); gs.push(g);
    }
    var go = function(){
      gs.forEach(function(g){
        if(dir === 'out'){ g.classList.remove('off'); g.setAttribute('transform', g.__to); }
        else { g.classList.add('off'); g.setAttribute('transform','translate(304,190)'); }
      });
    };
    if(W.requestAnimationFrame) W.requestAnimationFrame(function(){ W.requestAnimationFrame(go); });
    else go();
  }
  function showMark(txt, cls){
    mark.textContent = txt;
    mark.setAttribute('class', 'bmark on ' + cls);
  }
  function clean(){ ppg.innerHTML = ''; mark.classList.remove('on'); }

  function reset(){
    pos = ST.length; cur = end; clean(); paint(-1);
    say.textContent = 'У кінці ' + what.toLowerCase() + ' ' + anum(end) + '. Ідемо назад: ' +
                      'кожну дію замінюємо на протилежну.';
  }
  abtn(row, 'Крок назад', '', function(){
    if(pos <= 0){ say.textContent = 'Це вже початок: ' + anum(start) + '.'; return; }
    pos--;
    var v = ST[pos], was = cur;
    cur = cur - v;
    /* назад у часі: хто вийшов — повертається у вагон, хто зайшов — виходить */
    people(Math.abs(v), v > 0 ? 'out' : 'in');
    showMark((v > 0 ? '−' : '+') + anum(Math.abs(v)), v > 0 ? 'go' : 'come');
    paint(pos);
    say.textContent = 'Було ' + (v > 0 ? '«зайшло ' + anum(v) + '» — назад віднімаємо ' + anum(v)
                                       : '«вийшло ' + anum(-v) + '» — назад додаємо ' + anum(-v)) +
                      ': ' + anum(was) + ' → ' + anum(cur) +
                      (pos === 0 ? '. Стільки було спочатку.' : '.');
  });
  abtn(row, 'Крок вперед', 'q', function(){
    if(pos >= ST.length){ say.textContent = 'Це вже кінець: ' + anum(end) + '.'; return; }
    var v = ST[pos], was = cur;
    cur = cur + v; pos++;
    people(Math.abs(v), v > 0 ? 'in' : 'out');
    showMark((v > 0 ? '+' : '−') + anum(Math.abs(v)), v > 0 ? 'come' : 'go');
    paint(pos - 1);
    say.textContent = 'Перевірка вперед: ' + (v > 0 ? 'зайшло ' + anum(v) : 'вийшло ' + anum(-v)) +
                      ' — ' + anum(was) + ' → ' + anum(cur) +
                      (pos >= ST.length ? '. Зійшлось із умовою.' : '.');
  });
  abtn(row, 'Спочатку', 'q', reset);
  reset();
});

/* ─────────────────────────────────────────────────────────────────────
   C19 · .sqdiag — діагоналі квадрата по кроках
   <div class="sqdiag"></div>
   Крок відкривається пробілом. Показує, звідки в таких задачах беруться
   всі числа: 45° у вершинах і прямий кут у центрі.
   ───────────────────────────────────────────────────────────────────── */
$$('.sqdiag').forEach(function(box){
  var L = (box.dataset.labels || 'A,B,C,D').split(',');
  box.textContent = '';
  var wrap = el('div','sqw');
  wrap.innerHTML =
    '<svg viewBox="0 0 300 290" role="img" aria-label="Квадрат із діагоналями">' +
    '<g class="tri g3"><path d="M50 50 L250 50 L150 150 Z"></path>' +
      '<path d="M250 50 L250 250 L150 150 Z"></path>' +
      '<path d="M250 250 L50 250 L150 150 Z"></path>' +
      '<path d="M50 250 L50 50 L150 150 Z"></path></g>' +
    '<rect class="sq" x="50" y="50" width="200" height="200"></rect>' +
    '<line class="dg g1" x1="50" y1="50" x2="250" y2="250"></line>' +
    '<line class="dg g2" x1="250" y1="50" x2="50" y2="250"></line>' +
    '<path class="ra g2" d="M136 150 A 14 14 0 0 1 150 136"></path>' +
    '<circle class="o g2" cx="150" cy="150" r="4"></circle>' +
    '<text class="an g1" x="72" y="72">45°</text>' +
    '<text class="an g1" x="205" y="238">45°</text>' +
    '<text class="an g2" x="205" y="72">45°</text>' +
    '<text class="an g2" x="72" y="238">45°</text>' +
    '<text class="an o g2" x="168" y="176">90°</text>' +
    '<text class="pt" x="36" y="44">' + L[0] + '</text>' +
    '<text class="pt" x="264" y="44">' + L[1] + '</text>' +
    '<text class="pt" x="264" y="268">' + L[2] + '</text>' +
    '<text class="pt" x="36" y="268">' + L[3] + '</text>' +
    '<text class="pt" x="128" y="146">O</text>' +
    '</svg>';
  box.appendChild(wrap);
  var say = asay(box);
  var ol = el('ol','sqlog');
  var LOG = [
    'Квадрат: усі сторони рівні, усі кути прямі.',
    'Провели одну діагональ — вона ділить прямий кут навпіл: 45° і 45°.',
    'Друга діагональ: у центрі прямий кут, а кути при вершинах теж по 45°.',
    'Чотири трикутники рівні між собою — кожен рівнобедрений і прямокутний.'
  ];
  LOG.forEach(function(t,i){ if(i) ol.appendChild(el('li','hide')); });
  box.appendChild(ol);
  box.__paint = function(){
    var shown = 0;
    $$('li', ol).forEach(function(li,i){ if(li.classList.contains('on')) shown = i+1; });
    box.className = 'sqdiag s' + shown;
    say.textContent = LOG[shown];
    fit();
  };
  box.__paint();
});

/* ─────────────────────────────────────────────────────────────────────
   C20 · .lnk — ярлик і файл: що чому підпорядковане
   <div class="lnk" data-file="Море.png" data-place="Фото"></div>
   Видалили ярлик — файл на місці; видалили файл — ярлик став битим.
   ───────────────────────────────────────────────────────────────────── */
$$('.lnk').forEach(function(box){
  var name  = box.dataset.file  || 'Море.png',
      place = box.dataset.place || 'Фото';
  box.textContent = '';
  var wrap = el('div','lnw');
  wrap.innerHTML =
    '<div class="lbox"><span class="nm"><i></i>Диск · тека «' + place + '»</span>' +
      '<div class="slot"><span class="fchip file"><span class="ic"></span>' + name + '</span></div></div>' +
    '<div class="larr">↗</div>' +
    '<div class="lbox"><span class="nm"><i class="d"></i>Робочий стіл</span>' +
      '<div class="slot"><span class="fchip short"><span class="ic"></span>' + name +
      '<span class="badge">↗</span></span></div></div>';
  box.appendChild(wrap);
  var say = asay(box), row = arow(box);
  var file = $('.file', wrap), short = $('.short', wrap);

  function reset(){
    box.classList.remove('nofile','noshort');
    short.classList.remove('bad');
    $('.badge', short).textContent = '↗';
    say.textContent = 'Файл лежить у теці, а ярлик — лише стрілка-вказівник на нього.';
  }
  abtn(row, 'Видалити ярлик', '', function(){
    box.classList.add('noshort'); box.classList.remove('nofile');
    say.textContent = 'Ярлик зник — файл на місці. Ярлик не зберігає вміст, лише дорогу до нього.';
  });
  abtn(row, 'Видалити файл', '', function(){
    box.classList.add('nofile'); box.classList.remove('noshort');
    short.classList.add('bad'); $('.badge', short).textContent = '✕';
    say.textContent = 'Файл у Кошику — ярлик лишився, але став битим: веде в нікуди.';
  });
  abtn(row, 'Спочатку', 'q', reset);
  reset();
});


/* ─────────────────────────────────────────────────────────────────────
   C21 · .regroup — перегрупування: що куди переїхало
   <div class="regroup" data-from="6238 − (5238 + 120)"
                        data-to="(6238 − 5238) − 120"></div>
   Числа їдуть зі старого запису в новий, за ними тягнуться стрілки, а знак,
   який змінився, підсвічується. Показує те, чого не видно в готовому
   записі: куди подівся кожен доданок і чому «+» став «−».
   ───────────────────────────────────────────────────────────────────── */
/* data-mode="mono" (з 22.10.2026, 7-І алг. 26) — множники одночлена: числа, «(−5)», букви
   зі степенем (a²), «−a»; їдуть так само, як числа: 4a² · (−5)ac → 4 · (−5) · a² · a · c */
function monoTok(s){
  var T = [], i = 0, n = s.length, sup = '⁰¹²³⁴⁵⁶⁷⁸⁹';
  function letter(j){ return /[a-zA-Zа-яА-ЯіїєґІЇЄҐ]/.test(s.charAt(j)); }
  while(i < n){
    var c = s.charAt(i);
    if(c === ' '){ i++; continue; }
    if(c === '·' || c === '*'){ T.push({k:'o', v:'·'}); i++; continue; }
    if(c === '('){ var j0 = s.indexOf(')', i); if(j0 < 0) return null; T.push({k:'n', s:s.slice(i, j0 + 1)}); i = j0 + 1; continue; }
    if(/[0-9−-]/.test(c)){
      var j = i + 1;
      while(j < n && /[0-9,]/.test(s.charAt(j))) j++;
      if(j === i + 1 && c !== '−' && c !== '-' || j > i + 1){ T.push({k:'n', s:s.slice(i, j)}); i = j; continue; }
      if(!letter(j)) return null;
      i++; c = '−' + s.charAt(j); j++;          /* «−a»: мінус їде разом з буквою */
      while(j < n && sup.indexOf(s.charAt(j)) >= 0){ c += s.charAt(j); j++; }
      T.push({k:'n', s:c, L:1}); i = j; continue;
    }
    if(letter(i)){
      var j1 = i + 1;
      while(j1 < n && sup.indexOf(s.charAt(j1)) >= 0) j1++;
      T.push({k:'n', s:s.slice(i, j1), L:1}); i = j1; continue;
    }
    return null;
  }
  return T.length ? T : null;
}
$$('.regroup').forEach(function(box){
  var MONO = box.dataset.mode === 'mono', TK = MONO ? monoTok : opTok;
  var A = TK(box.dataset.from || ''), B = TK(box.dataset.to || '');
  if(!A || !B) return;
  box.textContent = '';

  function line(toks, cls){
    var d = el('div','rline ' + cls);
    toks.forEach(function(t,i){
      var e = el('span', t.k === 'o' ? 'op' : (t.k === 'n' ? 'n' + (t.L ? ' lt' : '') : 'br'));
      e.textContent = t.s != null ? t.s : opText(t);
      e.dataset.i = i;
      d.appendChild(e);
    });
    return d;
  }
  var l1 = line(A,'from'), l2 = line(B,'to');
  var arr = el('div','rarr');
  arr.innerHTML = '<svg preserveAspectRatio="none"><g></g></svg>';
  box.appendChild(l1); box.appendChild(arr); box.appendChild(l2);
  /* data-ans — необовʼязковий останній рядок: що вийшло після перестановки */
  var ans = null;
  if(box.dataset.ans){ ans = el('div','rans'); ans.textContent = box.dataset.ans; box.appendChild(ans); }
  var say = asay(box);

  /* знак, який змінився: порівнюємо послідовності дій */
  var opsA = [], opsB = [];
  A.forEach(function(t,i){ if(t.k === 'o') opsA.push(i); });
  B.forEach(function(t,i){ if(t.k === 'o') opsB.push(i); });
  var changed = [];
  opsB.forEach(function(bi,k){
    if(opsA[k] != null && A[opsA[k]].v !== B[bi].v) changed.push(bi);
  });

  /* кожне число зі старого запису шукає себе в новому */
  var used = {}, pairs = [];
  $$('.n', l2).forEach(function(nb){
    var v = nb.textContent;
    var na = null;
    $$('.n', l1).forEach(function(x){ if(!na && !used[x.dataset.i] && x.textContent === v) na = x; });
    if(na){ used[na.dataset.i] = 1; pairs.push({a:na, b:nb}); }
  });

  /* Кроки — пробілом (вчитель, 01.10.2026: «усі анімації по пробілу»):
     по одному числу за крок, останній крок — «усе на місцях» і data-ans. */
  var marks = el('div','hmk');
  marks.innerHTML = new Array(pairs.length + 2).join('<i class="hide"></i>');
  box.appendChild(marks);
  /* слайд масштабується transform-ом (fit), тож координати ділимо на масштаб */
  function geo(){
    var br = box.getBoundingClientRect(), k = box.offsetWidth ? br.width / box.offsetWidth : 1;
    return { br: br, k: k || 1 };
  }
  function pt(e, G){
    var r = e.getBoundingClientRect();
    return { l: (r.left - G.br.left) / G.k, t: (r.top - G.br.top) / G.k, w: r.width / G.k, h: r.height / G.k };
  }
  function arrows(n, anim){
    var G = geo(), svg = $('svg', arr), g = $('g', arr);
    var W0 = box.offsetWidth, H0 = box.offsetHeight;
    svg.setAttribute('viewBox', '0 0 ' + W0 + ' ' + H0);
    svg.style.width = W0 + 'px'; svg.style.height = H0 + 'px';
    svg.style.left = '0'; svg.style.top = '0';
    var html = '';
    for(var q = 0; q < n; q++){
      var a = pt(pairs[q].a, G), b = pt(pairs[q].b, G);
      var ax = a.l + a.w / 2, ay = a.t + a.h, bx = b.l + b.w / 2, by = b.t, my = (ay + by) / 2;
      html += '<path class="rp' + (anim && q === n - 1 ? '' : ' st') + '" d="M ' + ax.toFixed(1) + ' ' + ay.toFixed(1) +
        ' C ' + ax.toFixed(1) + ' ' + my.toFixed(1) + ', ' + bx.toFixed(1) + ' ' + my.toFixed(1) +
        ', ' + bx.toFixed(1) + ' ' + by.toFixed(1) + '"></path>';
    }
    g.innerHTML = html;
    $$('.ghost', box).forEach(function(gh){ gh.parentNode.removeChild(gh); });
    if(anim && n){
      var p = pairs[n - 1], A = pt(p.a, G), B = pt(p.b, G);
      var gh = el('span','ghost'); gh.textContent = p.a.textContent;
      gh.style.left = A.l + 'px'; gh.style.top = A.t + 'px';
      box.appendChild(gh);
      p.b.style.opacity = '.18';
      setTimeout(function(){ gh.style.transform = 'translate(' + (B.l - A.l) + 'px,' + (B.t - A.t) + 'px)'; }, 30);
      setTimeout(function(){ if(gh.parentNode){ gh.parentNode.removeChild(gh); } if(box.__at >= n) p.b.style.opacity = '1'; }, 850);
    }
  }
  var nA = $$('.n', l1), nB = $$('.n', l2);
  function stay(p){ return nA.indexOf(p.a) === nB.indexOf(p.b); }
  box.__at = -1;
  box.__paint = function(){
    var st = 0;
    $$('i.hide', marks).forEach(function(x){ if(x.classList.contains('on')) st++; });
    if(st === box.__at){ if(st && box.offsetWidth && box.__drawn !== st){ box.__drawn = st; arrows(Math.min(st, pairs.length), false); } return; }
    var fwd = st > box.__at;
    box.__at = st;
    var n = Math.min(st, pairs.length), done = st > pairs.length;
    box.classList.toggle('done', done);
    $$('.n', l1).forEach(function(e){ e.style.opacity = ''; });
    $$('.n', l2).forEach(function(e){ e.style.opacity = ''; });
    pairs.forEach(function(p, q){ if(q < n){ p.a.style.opacity = '.25'; p.b.style.opacity = '1'; } });
    $$('.chg', l2).forEach(function(e){ e.classList.remove('chg'); });
    if(done) changed.forEach(function(i){ var e = $('[data-i="' + i + '"]', l2); if(e) e.classList.add('chg'); });
    var WH = MONO ? 'Множник ' : 'Число ';
    say.textContent = st === 0 ? (MONO ? 'Дивимось, куди переїде кожен множник — по одному.' : 'Дивимось, куди переїде кожне число — по одному.')
      : done && MONO ? 'Усе на місцях: числа — попереду, однакові букви — поруч. Добуток від перестановки не змінився.'
      : done ? (changed.length ? 'Усе на місцях. Знак, що змінився, підсвічено.'
                               : 'Усе на місцях. Числа ті самі — змінився лише порядок, а рахувати стало зручніше.')
      : (stay(pairs[n - 1]) ? WH + pairs[n - 1].a.textContent + ' лишається на своєму місці.'
                            : WH + pairs[n - 1].a.textContent + (MONO ? ' переїхав' : ' переїхало') + ' на своє нове місце.');
    fit();
    box.__drawn = box.offsetWidth ? st : -1;
    if(box.offsetWidth) arrows(n, fwd && !done && st === n);
  };
  on(W,'resize',function(){ if(box.__at > 0) setTimeout(function(){ arrows(Math.min(box.__at, pairs.length), false); }, 160); });
  box.__paint();
});


/* ─────────────────────────────────────────────────────────────────────
   C22 · .subst — підстановка значення: буква зникає, число стає на її місце
   <div class="subst" data-var="a" data-value="6" data-expr="9a − 7"></div>
   data-fin="Ліва частина: {}." — підпис останнього кадру ({} — число) замість «Відповідь: …».
   Перший пробіл — буква тане, на її місці спалахує число (і зʼявляється
   знак множення, якщо буква стояла біля числа). Далі — звичайні кроки
   обчислення, ті самі, що в .ordops.
   ───────────────────────────────────────────────────────────────────── */
$$('.subst').forEach(function(box){
  var V = box.dataset.var || 'a', VAL = box.dataset.value;
  /* кілька букв (з 22.10.2026): data-var="a,b" data-value="3,4" — кожна своє число */
  var VS = V.split(',').map(function(x){ return x.trim(); }),
      VALS = (VAL == null ? '' : VAL).split(VS.length > 1 ? (VAL.indexOf(';') >= 0 ? ';' : ',') : '\u0000').map(function(x){ return x.trim(); });
  var PH = VS.map(function(v,i){ return v + ' ставимо ' + VALS[i]; }).join(', замість ');
  /* data-list="Василь|9a − 7; Михайло|95 − 10a" — кілька виразів одного завдання:
     тоді кроки веде кнопка, а не пробіл (інакше на слайд лягло б 15 пробілів). */
  var LIST = (box.dataset.list || '').split(';')
    .map(function(x){ return x.trim(); }).filter(Boolean)
    .map(function(x){
      var p = x.split('|');
      return {lab: p.length > 1 ? p[0].trim() : '',
              ex: (p[1] || p[0]).trim(),
              cell: p[2] ? p[2].trim() : ''};   /* куди вписати відповідь */
    });
  var EX = box.dataset.expr || (LIST[0] ? LIST[0].ex : '');
  if(VAL == null || !EX){ return; }
  box.textContent = '';

  /* розбір виразу з буквою: число | буква | дія | дужка */
  function tok(ex){
    var T = [], i = 0;
    while(i < ex.length){
      var c = ex.charAt(i);
      if(c === ' '){ i++; continue; }
      if(VS.indexOf(c) >= 0){ T.push({k:'v', i:VS.indexOf(c)}); i++; continue; }
      /* показник степеня: x² → після підстановки 3², рахує .ordops (з 04.10.2026) */
      if('⁰¹²³⁴⁵⁶⁷⁸⁹'.indexOf(c) >= 0){
        var j3 = i; while(j3 < ex.length && '⁰¹²³⁴⁵⁶⁷⁸⁹'.indexOf(ex.charAt(j3)) >= 0) j3++;
        T.push({k:'p', s: ex.slice(i,j3)}); i = j3; continue;
      }
      if(c >= '0' && c <= '9'){
        var j2 = i; while(j2 < ex.length && /[0-9.,]/.test(ex.charAt(j2))) j2++;
        T.push({k:'n', s: ex.slice(i,j2)}); i = j2; continue;
      }
      if('+-−·*×:/÷()'.indexOf(c) >= 0){ T.push({k:'o', s:c}); i++; continue; }
      i++;
    }
    return T;
  }
  /* вираз після підстановки: біля числа дописуємо знак множення */
  function subst(T){
    var out = '';
    T.forEach(function(t,k){
      if(t.k === 'v'){
        var pr = T[k-1];
        if(pr && (pr.k === 'n' || (pr.k === 'o' && pr.s === ')'))) out += ' · ';
        out += VALS[t.i];
      } else if(t.k === 'p') out += t.s;
      else out += (t.s === '(' || t.s === ')' ? t.s : ' ' + t.s + ' ');
    });
    return out;
  }
  var T = tok(EX), F = opFrames(opTok(subst(T)));
  /* data-fin="Ліва частина: {}." — свій підпис останнього кадру замість «Відповідь: …»
     (перевірка кореня рівняння: 58 — це ліва частина, а не відповідь; 03.11.2026) */
  if(box.dataset.fin && F.length){ var FL = F[F.length-1]; FL.say = box.dataset.fin.replace('{}', anum(FL.t[0].v)); }

  var view = el('div','sv'), say = asay(box), ol = el('ol','olog');
  box.appendChild(view); box.appendChild(say); box.appendChild(ol);
  /* кроків: один на підстановку + стільки, скільки дій у виразі */
  var STEPS = F.length;                         /* F[0] — вираз із числом, далі дії */
  for(var k = 0; k < STEPS; k++) ol.appendChild(el('li','hide'));

  function drawStart(){
    view.innerHTML = '';
    T.forEach(function(t){
      var e = el('span', t.k === 'v' ? 'v' : (t.k === 'o' ? 'o' : ''));
      e.textContent = t.k === 'v' ? VS[t.i] : t.s;
      view.appendChild(e);
    });
  }
  function drawFrame(n, pop){
    var f = F[n];
    view.innerHTML = '';
    var i2 = 0;
    while(i2 < f.t.length){
      var e;
      if(f.act && i2 === f.act[0]){
        e = el('span','act'); e.textContent = opJoin(f.t, f.act[0], f.act[1]); i2 = f.act[1] + 1;
      } else {
        e = el('span', f.t[i2].k === 'o' ? 'o' : '');
        if(i2 === f.nw && pop) e.className += ' nw';
        if(f.t.length === 1) e.className += ' fin';
        e.textContent = opText(f.t[i2]); i2++;
      }
      view.appendChild(e);
    }
  }
  if(LIST.length){
    /* Кілька виразів одного завдання. КОЖЕН крок — окремий пробіл, нічого не
       перемикається само (вчитель, 25.09.2026): підстановка — крок, кожна дія —
       крок. Коли вираз дорахований, відповідь сама стає в клітинку таблиці
       (третє поле в data-list). */
    var lab = el('div','slab');
    box.insertBefore(lab, view);
    var ITEM = LIST.map(function(it){
      var tt = tok(it.ex);
      return {lab: it.lab, cell: it.cell, T: tt, F: opFrames(opTok(subst(tt)))};
    });
    /* Кроків на вираз: показати його З БУКВОЮ, підставити число, далі кожна дія.
       Крок із буквою обовʼязковий — інакше клас не бачить, що саме підставляють. */
    ol.innerHTML = '';
    ITEM.forEach(function(it, idx){
      it.steps = it.F.length + (idx ? 1 : 0);   /* перший вираз уже видно з буквою */
      for(var k = 0; k < it.steps; k++) ol.appendChild(el('li','hide'));
    });
    box.__at = -1;
    box.__paint = function(){
      var shown = 0;
      $$('li', ol).forEach(function(li){ if(li.classList.contains('on')) shown++; });
      if(shown === box.__at) return;
      var pop = shown > box.__at;
      box.__at = shown;
      if(shown <= 0){                      /* нічого не відкрито — перший вираз із буквою */
        T = ITEM[0].T; F = ITEM[0].F; lab.textContent = ITEM[0].lab;
        box.classList.remove('gone'); drawStart();
        say.textContent = 'Замість ' + PH + '.';
        fit(); return;
      }
      /* знайти, чий це вираз і який крок усередині нього */
      var k = 0, left = shown;
      while(k < ITEM.length - 1 && left > ITEM[k].steps){ left -= ITEM[k].steps; k++; }
      var it = ITEM[k], off = k ? 1 : 0;    /* у наступних виразів перший крок — буква */
      T = it.T; F = it.F; lab.textContent = it.lab;
      if(off && left <= 1){
        box.classList.remove('gone'); drawStart();
        say.textContent = (it.lab ? it.lab + ': ' : '') + 'замість ' + PH + '.';
        fit(); return;
      }
      box.classList.add('gone');
      var n = Math.max(0, Math.min(F.length - 1, left - 1 - off));
      drawFrame(n, pop);
      say.textContent = (left - off) === 1 ? 'Буква зникла — на її місці ' + VAL + '.'
                                           : (F[n].say || '');
      if(left >= it.steps && it.cell){
        var c = D.querySelector(it.cell);
        if(c){ c.textContent = anum(F[F.length-1].t[0].v); c.classList.add('ans','on'); }
      }
      fit();
    };
    lab.textContent = ITEM[0].lab;
    T = ITEM[0].T; F = ITEM[0].F;
    drawStart();
    say.textContent = 'Замість ' + PH + '.';
    return;
  }
  box.__at = -1;
  box.__paint = function(){
    var shown = 0;
    $$('li', ol).forEach(function(li){ if(li.classList.contains('on')) shown++; });
    if(shown > STEPS) shown = STEPS;
    var pop = shown !== box.__at;
    /* крок 0 — ще буква; крок 1 — щойно підставили; далі — обчислення */
    if(shown === 0){
      box.classList.remove('gone');
      drawStart();
      say.textContent = VS.length > 1 ? 'Замість кожної букви ставимо її значення: ' + VS.map(function(v,i){ return v + ' = ' + VALS[i]; }).join(', ') + '.'
        : 'Замість букви ' + V + ' скрізь ставимо її значення — ' + VAL + '.';
    } else {
      if(pop && shown === 1){
        /* спершу буква тане, і лише потім на її місці число */
        box.classList.add('gone');
        setTimeout(function(){ if(box.__at === 1){ drawFrame(0, true); } }, 260);
        say.textContent = 'Буква зникла — на її місці число ' + VAL + '.';
      } else {
        drawFrame(shown - 1, pop);
        say.textContent = F[shown-1].say || '';
      }
    }
    box.__at = shown;
    fit();
  };
  box.__paint();
});

/* ─────────────────────────────────────────────────────────────────────
   C23 · .jump — стрибки по числовій прямій: який знак ставимо замість ✳
   <div class="jump" data-start="120" data-steps="50,70,30,100"
        data-target="170" data-unit=""></div>
   Клас каже знак, учитель тисне «+» або «−» — стрибок малюється дугою,
   і видно, чи прилетіли в ціль. Мінус, що завів би нижче нуля, не дається:
   у 5 класі від меншого числа більше не віднімаємо.
   ───────────────────────────────────────────────────────────────────── */
$$('.jump').forEach(function(box){
  var st0 = parseFloat(box.dataset.start) || 0,
      tgt = parseFloat(box.dataset.target);
  var NV = (box.dataset.steps || '').split(',').map(function(x){
    return Math.abs(parseFloat(x.replace('−','-').replace(/\s/g,'')));
  }).filter(function(x){ return !isNaN(x); });
  if(!NV.length) return;
  var N = NV.length, tot = NV.reduce(function(a,b){ return a+b; }, 0);
  var HI = Math.max(st0 + tot, isNaN(tgt) ? 0 : tgt), LO = 0;
  var W0 = 40, W1 = 660, Y = 116;
  function X(v){ return W0 + (W1 - W0) * (v - LO) / (HI - LO || 1); }
  /* крок поділок: щоб їх було 6…14 */
  var stp = 10; [10,20,25,50,100,200,250,500].some(function(k){
    stp = k; return (HI - LO) / k <= 14;
  });

  box.textContent = '';
  var xr = el('div','jx'); box.appendChild(xr);
  var svg = el('div');
  var ticks = '';
  for(var t = LO; t <= HI + 1e-9; t += stp){
    ticks += '<line class="tk" x1="' + X(t) + '" y1="' + (Y - 7) + '" x2="' + X(t) + '" y2="' + (Y + 7) + '"></line>' +
             '<text class="tl" x="' + X(t) + '" y="' + (Y + 26) + '">' + anum(t) + '</text>';
  }
  var goal = isNaN(tgt) ? '' :
    '<line class="goal" x1="' + X(tgt) + '" y1="' + (Y - 40) + '" x2="' + X(tgt) + '" y2="' + (Y + 34) + '"></line>' +
    '<text class="goalt" x="' + X(tgt) + '" y="' + (Y + 56) + '">ціль ' + anum(tgt) + '</text>';
  svg.innerHTML =
    '<svg viewBox="0 0 700 172" role="img" aria-label="Числова пряма зі стрибками">' +
      '<g class="arcs"></g>' + ticks + goal +
      '<line class="ax" x1="' + W0 + '" y1="' + Y + '" x2="' + (W1 + 14) + '" y2="' + Y + '"></line>' +
      '<path class="ax" d="M' + (W1 + 14) + ' ' + Y + ' l-11 -6 v12 z" style="fill:currentColor"></path>' +
      '<circle class="dot" cx="' + X(st0) + '" cy="' + Y + '" r="8"></circle>' +
    '</svg>';
  box.appendChild(svg.firstChild);
  var sv = $('svg', box), arcs = $('.arcs', sv), dot = $('.dot', sv);
  var say = asay(box), row = arow(box);

  var sg = [], cur = st0;                   /* sg[i] = +1 / −1, поки не обрано — немає */

  function expr(){
    var h = '<span>' + anum(st0) + '</span>';
    for(var i = 0; i < N; i++){
      h += (sg[i] === undefined
              ? '<span class="st' + (i === sg.length ? ' act' : '') + '">✳</span>'
              : '<span class="sg">' + (sg[i] > 0 ? '+' : '−') + '</span>') +
           '<span>' + anum(NV[i]) + '</span>';
    }
    if(!isNaN(tgt)) h += '<span class="sg"> = </span><span class="tg">' + anum(tgt) + '</span>';
    xr.innerHTML = h;
  }
  function arc(i, from, to, sign){
    var x1 = X(from), x2 = X(to), mid = (x1 + x2) / 2, h = Y - 30 - Math.min(24, Math.abs(x2 - x1) / 7);
    var p = D.createElementNS('http://www.w3.org/2000/svg','path');
    p.setAttribute('class','arc on');
    p.setAttribute('d','M' + x1 + ' ' + (Y - 10) + ' Q' + mid + ' ' + h + ' ' + x2 + ' ' + (Y - 10));
    var len = 0; try{ len = p.getTotalLength(); }catch(e){}
    p.style.setProperty('--len', (len || Math.abs(x2 - x1) * 1.4) + 'px');
    arcs.appendChild(p);
    var a = D.createElementNS('http://www.w3.org/2000/svg','path');
    a.setAttribute('class','ah on');
    a.setAttribute('d', sign > 0 ? 'M' + x2 + ' ' + (Y - 8) + ' l-10 -9 l14 1 z'
                                 : 'M' + x2 + ' ' + (Y - 8) + ' l10 -9 l-14 1 z');
    arcs.appendChild(a);
    var l = D.createElementNS('http://www.w3.org/2000/svg','text');
    l.setAttribute('class','alab on'); l.setAttribute('x', mid); l.setAttribute('y', h - 4);
    l.textContent = (sign > 0 ? '+' : '−') + anum(NV[i]);
    arcs.appendChild(l);
  }
  function redraw(){
    arcs.innerHTML = '';
    var v = st0;
    for(var i = 0; i < sg.length; i++){ var nx = v + sg[i] * NV[i]; arc(i, v, nx, sg[i]); v = nx; }
    cur = v;
    dot.setAttribute('cx', X(cur));
    var hit = sg.length === N && !isNaN(tgt) && cur === tgt;
    dot.classList.toggle('hit', hit);
    expr(); fit();
  }
  function put(sign){
    var i = sg.length;
    if(i >= N){ say.textContent = 'Усі знаки вже стоять. «Крок назад» — і пробуємо інакше.'; return; }
    if(sign < 0 && cur - NV[i] < 0){
      say.textContent = 'Мінус тут не підходить: від ' + anum(cur) + ' відняти ' + anum(NV[i]) +
                        ' не можемо — у 5 класі від меншого більше не віднімаємо.';
      return;
    }
    sg.push(sign); redraw();
    if(sg.length < N){
      say.textContent = (sign > 0 ? 'Стрибок вправо на ' : 'Стрибок уліво на ') + anum(NV[i]) +
                        ': тепер ми на ' + anum(cur) + '.';
    } else if(isNaN(tgt)){
      say.textContent = 'Прилетіли в ' + anum(cur) + '.';
    } else if(cur === tgt){
      say.textContent = 'Влучили: ' + anum(cur) + ' = ' + anum(tgt) + '. Знаки підібрані.';
    } else {
      say.textContent = 'Промах: ' + anum(cur) + ' замість ' + anum(tgt) + '. Різниця ' +
                        anum(Math.abs(cur - tgt)) + ' — шукаємо, який знак повернути.';
    }
  }
  abtn(row, '+', '', function(){ put(1); });
  abtn(row, '−', '', function(){ put(-1); });
  abtn(row, 'Крок назад', 'q', function(){
    if(!sg.length){ say.textContent = 'Ще жодного знака не поставили.'; return; }
    sg.pop(); redraw();
    say.textContent = 'Забрали останній знак — стоїмо на ' + anum(cur) + '.';
  });
  abtn(row, 'Спочатку', 'q', function(){
    sg = []; redraw();
    say.textContent = 'Починаємо з ' + anum(st0) + '. Який знак замість першої зірочки?';
  });
  redraw();
  say.textContent = 'Починаємо з ' + anum(st0) + '. Який знак замість першої зірочки?';
});

/* ─────────────────────────────────────────────────────────────────────
   C24 · .sgn — мінус виходить зі знаменника
   <div class="sgn" data-num="5" data-den="1 − x"></div>
   Два кроки пробілом. Перший: доданки в знаменнику міняються місцями, і
   за це перед дужкою стає мінус. Другий: мінус виходить зі знаменника
   перед дріб. Учень має побачити, чому a − b і b − a — це той самий
   знаменник з точністю до знака, і чому після цього дроби можна додавати.
   ───────────────────────────────────────────────────────────────────── */
$$('.sgn').forEach(function(box){
  var num   = box.dataset.num || 'a',
      den   = box.dataset.den || '1 − x',
      parts = den.split(/\s*[−–—-]\s*/);
  if(parts.length < 2) return;
  var A = parts[0].trim(), B = parts[1].trim();

  box.textContent = '';
  var view = el('div','sview');
  view.innerHTML =
    '<span class="lead">−</span>' +
    '<span class="fr"><span class="n">' + num + '</span>' +
    '<span class="d"><span class="den">' +
      '<span class="mn"></span><span class="br"></span>' +
      '<span class="tok ta"></span><span class="op"> − </span><span class="tok tb"></span>' +
      '<span class="br2"></span>' +
    '</span></span></span>';
  box.appendChild(view);

  var rule = el('div','rule');
  rule.innerHTML = A + ' − ' + B + ' = <b>−(' + B + ' − ' + A + ')</b>';
  box.appendChild(rule);

  var say = asay(box);

  /* два порожні кроки: пробіл відкриває їх по одному, як будь-яку відповідь */
  var marks = el('div','sgm');
  marks.innerHTML = '<i class="hide"></i><i class="hide"></i>';
  box.appendChild(marks);

  var lead = $('.lead', view), mn = $('.mn', view), br = $('.br', view),
      br2 = $('.br2', view), dn = $('.den', view),
      ta = $('.ta', view), tb = $('.tb', view);

  var TXT = [
    'Знаменник ' + A + ' − ' + B + ', а в сусідньому дробі — ' + B + ' − ' + A + '. Знаменники протилежні.',
    'Міняємо доданки місцями. Щоб вираз не змінився, перед дужкою ставимо мінус.',
    'Мінус зі знаменника виносимо перед дріб — тепер знаменники однакові.'
  ];

  box.__at = -1;
  box.__paint = function(){
    var n = 0;
    $$('i.hide', marks).forEach(function(i){ if(i.classList.contains('on')) n++; });
    if(n === box.__at) return;
    var was = box.__at;
    box.__at = n;

    var o1 = ta.getBoundingClientRect(), o2 = tb.getBoundingClientRect();

    ta.textContent = n >= 1 ? B : A;
    tb.textContent = n >= 1 ? A : B;
    mn.textContent  = n === 1 ? '−' : '';
    br.textContent  = n === 1 ? '(' : '';
    br2.textContent = n === 1 ? ')' : '';
    dn.classList.toggle('neg', n === 1);
    lead.classList.toggle('on', n >= 2);
    ta.classList.toggle('act', n === 1);
    tb.classList.toggle('act', n === 1);
    ta.classList.toggle('nw', n >= 2);
    tb.classList.toggle('nw', n >= 2);
    say.textContent = TXT[n > 2 ? 2 : n];

    /* доданки справді переїжджають місцями, а не просто перемальовуються */
    if(was === 0 && n === 1 && o1.width){
      var n1 = ta.getBoundingClientRect(), n2 = tb.getBoundingClientRect();
      ta.style.transition = 'none'; tb.style.transition = 'none';
      ta.style.transform = 'translateX(' + (o2.left - n1.left) + 'px)';
      tb.style.transform = 'translateX(' + (o1.left - n2.left) + 'px)';
      requestAnimationFrame(function(){
        ta.style.transition = ''; tb.style.transition = '';
        ta.style.transform = '';  tb.style.transform = '';
      });
    } else {
      ta.style.transform = ''; tb.style.transform = '';
    }
    fit();
  };
  box.__paint();
});

/* ─────────────────────────────────────────────────────────────────────
   C50 · .flip — ділення дробів: дільник перевертається, «:» стає «·»
   <div class="flip" data-a="a|b" data-b="c|d" data-res="a · d|b · c"></div>
   Чисельник і знаменник — через «|», можна з розміткою (<span class="m">x</span>).
   Кроки пробілом. Перший: чисельник і знаменник дільника міняються
   місцями (справді переїжджають), двокрапка перетворюється на крапку,
   під діленим — «не чіпаємо». Другий (якщо є data-res): «= результат».
   Учень має побачити, що ділення дробів — це множення на перевернутий
   дільник, а ділене лишається як було.
   ───────────────────────────────────────────────────────────────────── */
$$('.flip').forEach(function(box){
  function parts(s, d1, d2){ var p = (s || '').split('|'); return [p[0] || d1, p[1] || d2]; }
  var A = parts(box.dataset.a, 'a', 'b'), B = parts(box.dataset.b, 'c', 'd'),
      R = box.dataset.res ? parts(box.dataset.res, '', '') : null;
  /* у всіх трьох дробах однакова будова, інакше дільник сідає нижче за ділене */
  function fr(p, c){ return '<span class="fr' + (c ? ' ' + c : '') + '"><span class="n"><span class="fx">' + p[0] +
                            '</span></span><span class="d"><span class="fx">' + p[1] + '</span></span></span>'; }

  box.textContent = '';
  var view = el('div','flv');
  view.innerHTML =
    '<span class="fcol fa">' + fr(A) + '<span class="tag">ділене</span></span>' +
    '<span class="fop">:</span>' +
    '<span class="fcol fb">' + fr(B, 'fdiv') + '<span class="tag">дільник</span></span>' +
    (R ? '<span class="fres"><span class="feq">=</span>' + fr(R) + '</span>' : '');
  box.appendChild(view);
  var say = asay(box);

  var K = R ? 2 : 1;
  var marks = el('div','hmk');
  marks.innerHTML = new Array(K + 1).join('<i class="hide"></i>');
  box.appendChild(marks);

  var op = $('.fop', view), fb = $('.fb', view), fa = $('.fa', view),
      bn = $('.fdiv .n .fx', view), bd = $('.fdiv .d .fx', view),
      ta = $('.fa .tag', view), tb = $('.fb .tag', view), res = $('.fres', view);

  var TXT = [
    'Ділимо дріб на дріб. Хто тут ділене, а хто дільник?',
    'Дільник перевертаємо: чисельник і знаменник міняються місцями. Ділення стає множенням. Ділене не чіпаємо.',
    'Далі — звичайне множення дробів: чисельник на чисельник, знаменник на знаменник.'
  ];

  box.__at = -1;
  box.__paint = function(){
    var n = 0;
    $$('i.hide', marks).forEach(function(i){ if(i.classList.contains('on')) n++; });
    if(n === box.__at) return;
    var was = box.__at;
    box.__at = n;

    var flip = n >= 1, wasFlip = was >= 1;
    var o1 = bn.getBoundingClientRect(), o2 = bd.getBoundingClientRect();
    bn.innerHTML = flip ? B[1] : B[0];
    bd.innerHTML = flip ? B[0] : B[1];
    op.textContent = flip ? '·' : ':';
    op.classList.toggle('nw', flip);
    fb.classList.toggle('on', flip);
    fa.classList.toggle('keep', flip);
    ta.textContent = flip ? 'не чіпаємо' : 'ділене';
    tb.textContent = flip ? 'обернений до дільника' : 'дільник';
    if(res) res.classList.toggle('on', n >= 2);
    say.textContent = TXT[Math.min(n, 2)];

    /* чисельник і знаменник справді переїжджають, а не просто перемальовуються */
    if(was >= 0 && flip !== wasFlip && o1.height){
      var k = box.getBoundingClientRect().width / (box.offsetWidth || 1) || 1;
      var n1 = bn.getBoundingClientRect(), n2 = bd.getBoundingClientRect();
      bn.style.transition = 'none'; bd.style.transition = 'none';
      bn.style.transform = 'translateY(' + ((o2.top - n1.top) / k) + 'px)';
      bd.style.transform = 'translateY(' + ((o1.top - n2.top) / k) + 'px)';
      requestAnimationFrame(function(){ requestAnimationFrame(function(){
        bn.style.transition = ''; bd.style.transition = '';
        bn.style.transform = '';  bd.style.transform = '';
      }); });
    } else {
      bn.style.transform = ''; bd.style.transform = '';
    }
    fit();
  };
  box.__paint();
});

/* ─────────────────────────────────────────────────────────────────────
   C·conv · пряма й обернена теорема: умова й висновок міняються місцями (з 23.10.2026)
     <div class="conv" data-p="відповідні кути рівні" data-q="прямі паралельні"
          data-name="Ознака паралельності|Властивість відповідних кутів" data-ok="1"></div>
     Пробіл: «Якщо [умова], то [висновок]» → другий рядок: картки
     переїжджають навхрест (умова стає висновком) → вердикт: data-ok="1" —
     ✓ «обернена теорема: <друга назва>»; data-ok="0" — ✗ і data-why
     (контрприклад). Колір картки йде за змістом, підпис «умова/висновок» —
     за місцем.
   ───────────────────────────────────────────────────────────────────── */
$$('.conv').forEach(function(box){
  var nm = (box.dataset.name || 'Пряма теорема|').split('|'), ok = box.dataset.ok !== '0';
  var p = box.dataset.p || '', q = box.dataset.q || '';
  function card(cls, tag, s){ return '<span class="cv-c ' + cls + '"><i>' + tag + '</i>' + s + '</span>'; }
  function row(cls, tag, a, ca, b, cb){
    return '<div class="cv-row ' + cls + '"><div class="cv-tag">' + tag + '</div><div class="cv-st">Якщо ' +
      card(ca, 'умова', a) + ', то ' + card(cb, 'висновок', b) + '.</div></div>';
  }
  box.innerHTML = row('cv-1', nm[0], p, 'cv-p', q, 'cv-q') + row('cv-2', 'Міняємо місцями', q, 'cv-q', p, 'cv-p') +
    '<div class="cv-v ' + (ok ? 'ok' : 'no') + '">' + (ok ? '✓ Правильне — це теорема, обернена до даної' + (nm[1] ? ': ' + nm[1].toLowerCase() : '') + '.'
      : '✗ Неправильне' + (box.dataset.why ? ': ' + box.dataset.why : '') + '. Оберненої теореми немає.') + '</div>';
  var r2 = $('.cv-2', box), v = $('.cv-v', box);
  var pairs = [[$('.cv-2 .cv-q', box), $('.cv-1 .cv-q', box)], [$('.cv-2 .cv-p', box), $('.cv-1 .cv-p', box)]];
  var marks = el('div','hmk');
  marks.innerHTML = '<i class="hide"></i><i class="hide"></i>';
  box.appendChild(marks);
  box.__at = -1;
  box.__paint = function(){
    var st = 0;
    $$('i.hide', marks).forEach(function(x){ if(x.classList.contains('on')) st++; });
    if(st === box.__at) return;
    var fwd = st === 1 && box.__at === 0;
    box.__at = st;
    r2.classList.toggle('on', st >= 1);
    if(fwd) pairs.forEach(function(pr){   /* FLIP: картка стартує з місця в першому рядку */
      var d = pr[0], s = pr[1];
      d.style.transition = 'none';
      d.style.transform = 'translate(' + (s.offsetLeft - d.offsetLeft) + 'px,' + (s.offsetTop - d.offsetTop) + 'px)';
      void d.offsetWidth;
      d.style.transition = '';
      d.style.transform = 'none';
    });
    v.classList.toggle('on', st >= 2);
    $('.cv-tag', r2).textContent = st >= 2 ? (ok ? 'Обернена теорема' : 'Обернене твердження') : 'Міняємо місцями';
    fit();
  };
  box.__paint();
});

/* ─────────────────────────────────────────────────────────────────────
   C25 · .hist — гістограма яскравостей, два режими, кроки — пробілом
   «рахуємо» (типово):
     <div class="hist" data-img="0,64,128,64,…"></div>
     Таблиця N×N ліворуч, вісь 0…255 праворуч. Кожен крок бере одне
     значення: усі клітинки з ним спалахують і гаснуть, а його стовпчик
     виростає до їхньої кількості. Учень бачить, що гістограма — це
     просто «скільки пікселів кожної яскравості», і що форма фото зникла.
     data-levels="0,64,128,192,255" — які значення рахувати (типово — усі,
     що є в таблиці, за зростанням).
   «розтягуємо»:
     <div class="hist" data-mode="stretch" data-vals="90:2,100:5,110:9"></div>
     Пари «яскравість:кількість». Крок 1 — позначаємо min і max. Крок 2 —
     кожен стовпчик переїжджає на (v − min)·255/(max − min): купка
     розповзається на всю вісь. Висота стовпчиків не міняється — пікселів
     стільки ж, змінилась лише їхня яскравість.
   Далі цим самим компонентом — поріг (урок 8, Оцу).
   ───────────────────────────────────────────────────────────────────── */
$$('.hist').forEach(function(box){
  var stretch = box.dataset.mode === 'stretch';
  function nums(s){ return (s || '').split(/[,\s]+/).map(Number).filter(function(x){ return !isNaN(x); }); }
  function pct(v){ return (v/255*100) + '%'; }
  function gray(v){ return 'rgb(' + v + ',' + v + ',' + v + ')'; }

  var BARS = [], A = [], N = 0, top = 1, mn = 0, mx = 255;
  if(stretch){
    (box.dataset.vals || '').split(',').forEach(function(p){
      var q = p.split(':').map(Number);
      if(q.length === 2 && !isNaN(q[0]) && !isNaN(q[1])) BARS.push({v:q[0], c:q[1]});
    });
    if(!BARS.length) return;
    mn = Math.min.apply(null, BARS.map(function(b){ return b.v; }));
    mx = Math.max.apply(null, BARS.map(function(b){ return b.v; }));
    if(mx === mn) return;
    BARS.forEach(function(b){ b.nv = Math.round((b.v - mn)*255/(mx - mn)); });
  } else {
    A = nums(box.dataset.img);
    if(!A.length) return;
    N = Math.round(Math.sqrt(A.length));
    var LV = box.dataset.levels ? nums(box.dataset.levels)
      : A.slice().sort(function(a,b){ return a-b; }).filter(function(v,i,s){ return !i || v !== s[i-1]; });
    LV.forEach(function(v){ BARS.push({v:v, c:A.filter(function(x){ return x === v; }).length}); });
  }
  top = Math.max.apply(null, BARS.map(function(b){ return b.c; })) || 1;

  box.textContent = '';
  var wrap = el('div','hw'); box.appendChild(wrap);
  var cells = [];
  if(!stretch){
    var g = el('div','hg');
    g.style.gridTemplateColumns = 'repeat(' + N + ',1fr)';
    A.forEach(function(v){
      var d = el('div','cl'); d.textContent = v;
      d.style.background = gray(v); d.style.color = v > 128 ? '#111' : '#eee';
      g.appendChild(d); cells.push(d);
    });
    wrap.appendChild(g);
  }
  var ch = el('div','hch');
  ch.innerHTML = '<p class="hcap">скільки пікселів кожної яскравості</p>';
  var pl = el('div','hpl'), ax = el('div','hax');
  ch.appendChild(pl); ch.appendChild(ax); wrap.appendChild(ch);
  [0,64,128,192,255].forEach(function(t){
    var s = el('span'); s.textContent = t; s.style.left = pct(t); ax.appendChild(s);
  });
  var w = Math.max(2.2, Math.min(9, 56/BARS.length)) + '%';
  BARS.forEach(function(b){
    b.el = el('div','hb'); b.el.style.left = pct(b.v); b.el.style.width = w;
    b.el.innerHTML = '<b></b>'; pl.appendChild(b.el);
  });
  var mA, mB, fm;
  if(stretch){
    mA = el('div','hm'); mB = el('div','hm');
    mA.innerHTML = '<i></i>'; mB.innerHTML = '<i></i>';
    pl.appendChild(mA); pl.appendChild(mB);
    fm = el('p','hf'); fm.textContent = 'нове = (старе − ' + mn + ') · 255 / (' + mx + ' − ' + mn + ')';
    box.appendChild(fm);
  }
  var say = asay(box);

  /* порожні кроки: пробіл відкриває їх по одному, як будь-яку відповідь */
  var marks = el('div','hmk'), K = stretch ? 2 : BARS.length;
  marks.innerHTML = new Array(K + 1).join('<i class="hide"></i>');
  box.appendChild(marks);

  box.__at = -1;
  box.__paint = function(){
    var n = 0;
    $$('i.hide', marks).forEach(function(i){ if(i.classList.contains('on')) n++; });
    if(n === box.__at) return;
    box.__at = n;
    if(stretch){
      BARS.forEach(function(b){
        b.el.style.height = (b.c/top*88) + '%';
        b.el.style.left = pct(n >= 2 ? b.nv : b.v);
        $('b', b.el).textContent = '';
      });
      mA.classList.toggle('on', n >= 1); mB.classList.toggle('on', n >= 1);
      mA.style.left = pct(n >= 2 ? 0 : mn); mB.style.left = pct(n >= 2 ? 255 : mx);
      $('i', mA).textContent = n >= 2 ? mn + ' → 0' : 'min = ' + mn;
      $('i', mB).textContent = n >= 2 ? mx + ' → 255' : 'max = ' + mx;
      fm.classList.toggle('on', n >= 2);
      say.textContent = n === 0 ? 'Усі пікселі стиснулись між ' + mn + ' і ' + mx + ': фото сіре й «пласке».'
        : n === 1 ? 'Найтемніший піксель — ' + mn + ', найсвітліший — ' + mx + '. Решта шкали 0…255 порожня.'
        : 'Кожну яскравість перераховуємо за формулою: min стає 0, max — 255. Стовпчики ті самі, лише розʼїхались.';
    } else {
      BARS.forEach(function(b, k){
        var open = k < n;
        b.el.style.height = open ? (b.c/top*88) + '%' : '0';
        b.el.classList.toggle('now', k === n - 1);
        $('b', b.el).textContent = open ? b.c : '';
      });
      var cur = n ? BARS[n-1].v : null, past = BARS.slice(0, n).map(function(b){ return b.v; });
      cells.forEach(function(d, i){
        d.classList.toggle('now', A[i] === cur);
        d.classList.toggle('done', past.indexOf(A[i]) >= 0 && A[i] !== cur);
      });
      say.textContent = n === 0 ? 'Пробіл — беремо по одній яскравості й рахуємо, скільки таких клітинок.'
        : 'Яскравість ' + cur + ' — ' + BARS[n-1].c + ' пікс.'
          + (n === BARS.length ? ' Разом ' + A.length + ' — розкладено всі пікселі, а від самої картинки лишились тільки стовпчики.' : '');
    }
    fit();
  };
  box.__paint();
});

/* ─────────────────────────────────────────────────────────────────────
   C26 · .ocr — конвеєр розпізнавання тексту: фото → числа → поріг → букви → голос
     <div class="ocr" data-word="ХЛІБ"></div>
     Слово малюється на «аркуші з тінню» (праворуч темніше) як сітка
     пікселів. Пробіл — наступна станція:
       1 · числа — у кожній клітинці її яскравість;
       2 · поріг — світліше за T стає білим, темніше чорним: тінь зникла;
       3 · букви — рамки навколо кожної букви й розпізнані літери;
       4 · голос — рядок тексту й кнопка «Послухати» (speechSynthesis).
     Учень бачить: машина читає ті самі числа, що й у гістограмі, і кожна
     станція — вже знайома операція.
     data-t — поріг (типово — посередині між найсвітлішим чорнилом і
     найтемнішим папером); data-shade="0" — без тіні.
   ───────────────────────────────────────────────────────────────────── */
$$('.ocr').forEach(function(box){
  var word = (box.dataset.word || 'ХЛІБ').toUpperCase().slice(0, 6);
  var L = word.length, CW = 7, GAP = 1, H = 9, S = 8;
  var W = L*CW + (L - 1)*GAP + 2;              /* +1 стовпчик поля з кожного боку */
  var shade = box.dataset.shade === '0' ? 0 : 1;

  /* покриття чорнилом кожної клітинки: букву малюємо у 8 разів більшою й усереднюємо */
  var cv = D.createElement('canvas'); cv.width = W*S; cv.height = H*S;
  var cx = cv.getContext('2d'), cov = [];
  if(cx){
    cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height);
    cx.fillStyle = '#000'; cx.textAlign = 'center'; cx.textBaseline = 'middle';
    cx.font = '900 ' + (H*S*0.92) + 'px Arial, "Helvetica Neue", sans-serif';
    for(var k = 0; k < L; k++){
      var x0 = (1 + k*(CW + GAP))*S;
      cx.save(); cx.beginPath(); cx.rect(x0, 0, CW*S, H*S); cx.clip();
      cx.fillText(word[k], x0 + CW*S/2, H*S/2 + S*0.35, CW*S*0.96);
      cx.restore();
    }
    var px = cx.getImageData(0, 0, cv.width, cv.height).data;
    for(var r = 0; r < H; r++) for(var c = 0; c < W; c++){
      var sum = 0;
      for(var yy = 0; yy < S; yy++) for(var xx = 0; xx < S; xx++)
        sum += px[((r*S + yy)*cv.width + c*S + xx)*4];
      cov.push(1 - sum/(S*S*255));
    }
  }
  if(!cov.length) return;

  /* яскравість: папір 232 → 118 у тіні праворуч, чорнило 44 → 22 */
  var V = cov.map(function(q, i){
    var f = shade ? (i % W)/(W - 1) : 0;
    var paper = 232 - 114*f*f, ink = 44 - 22*f;
    return Math.round(paper*(1 - q) + ink*q);
  });
  var inkMax = 0, paperMin = 255;
  V.forEach(function(v, i){
    if(cov[i] > .6) inkMax = Math.max(inkMax, v);
    if(cov[i] < .08) paperMin = Math.min(paperMin, v);
  });
  var T = parseFloat(box.dataset.t);
  if(isNaN(T)) T = Math.round((inkMax + paperMin)/2);

  box.textContent = '';
  var st = el('div','ost');
  var NAMES = ['📷 фото','🔢 числа','◐ поріг ' + T,'🔤 букви','🔊 голос'];
  var chips = NAMES.map(function(t, i){
    var c = el('span','och'); c.innerHTML = '<b>' + (i + 1) + '</b> ' + t; st.appendChild(c); return c;
  });
  box.appendChild(st);

  var gw = el('div','ogw'), g = el('div','og');
  g.style.gridTemplateColumns = 'repeat(' + W + ',1fr)';
  var cells = V.map(function(v){ var d = el('div','cl'); g.appendChild(d); return d; });
  gw.appendChild(g);
  var frames = [];
  for(var k2 = 0; k2 < L; k2++){
    var fr = el('div','ofr');
    fr.style.left = ((1 + k2*(CW + GAP))/W*100) + '%';
    fr.style.width = (CW/W*100) + '%';
    fr.innerHTML = '<i>' + word[k2] + '</i>';
    gw.appendChild(fr); frames.push(fr);
  }
  box.appendChild(gw);

  var out = el('div','oout');
  out.innerHTML = '<span class="otx"></span><span class="owv"><i></i><i></i><i></i><i></i><i></i></span>';
  box.appendChild(out);
  var row = arow(box);
  abtn(row, '🔊 Послухати', '', function(){
    try{
      var u = new SpeechSynthesisUtterance(word.toLowerCase()); u.lang = 'uk-UA';
      speechSynthesis.cancel(); speechSynthesis.speak(u);
    }catch(e){}
  });
  var say = asay(box);

  var marks = el('div','hmk');
  marks.innerHTML = new Array(5).join('<i class="hide"></i>');
  box.appendChild(marks);

  box.__at = -1;
  box.__paint = function(){
    var n = 0;
    $$('i.hide', marks).forEach(function(i){ if(i.classList.contains('on')) n++; });
    if(n === box.__at) return;
    box.__at = n;
    chips.forEach(function(c, i){ c.classList.toggle('now', i === n); c.classList.toggle('done', i < n); });
    cells.forEach(function(d, i){
      var v = V[i], b = n >= 2 ? (v > T ? 255 : 0) : v;
      d.style.background = 'rgb(' + b + ',' + b + ',' + b + ')';
      d.style.color = b > 128 ? '#111' : '#eee';
      d.textContent = n === 1 ? v : n === 2 ? (b ? '1' : '0') : '';
      d.classList.toggle('dim', n >= 3);
    });
    frames.forEach(function(f){ f.classList.toggle('on', n >= 3); });
    out.classList.toggle('on', n >= 4);
    row.classList.toggle('off', n < 4);
    $('.otx', out).textContent = n >= 4 ? '«' + word.toLowerCase() + '»' : '';
    say.textContent = [
      'Камера сфотографувала аркуш. Праворуч на нього лягла тінь.',
      'Для машини це лише таблиця ' + W + ' × ' + H + ' = ' + (W*H) + ' чисел: папір ' + V[0] + ', у тіні ' + paperMin + ', чорнило ' + inkMax + ' і темніше.',
      'Поріг ' + T + ': світліше — біле (1), темніше — чорне (0). Тінь зникла, лишились самі букви.',
      'Машина шукає знайомі обриси й підписує кожну рамку буквою.',
      'Букви стали текстом, а текст — голосом. Так працюють Lookout і Be My Eyes.'
    ][n];
    fit();
  };
  box.__paint();
});

/* ─────────────────────────────────────────────────────────────────────
   C27 · .colmul — множення стовпчиком: кожна цифра — окремий крок по пробілу
     <div class="colmul" data-a="182" data-b="14"></div>
     Як .colsub: праворуч журнал кроків (li.hide — їх гортає пробіл),
     ліворуч стовпчик і пояснення дитячою мовою. Множимо на кожну цифру
     нижнього числа справа наліво; перенос пишемо дрібно над наступною
     цифрою верхнього числа. Другий неповний добуток зсуваємо на клітинку
     вліво (окремий крок «чому зсуваємо»), нуль у нижньому числі — рядок
     нулів не пишемо. Далі неповні добутки додаємо стовпчиком, по розряду
     за крок, з переносами над першим рядком.
     data-zeros="aside" — нулі в кінці множників відставляємо вбік (за
     пунктиром), рахуємо стовпчиком без них, а в кінці дописуємо до
     відповіді (як 4259 · 8700 у підручнику: 4259 · 87, потім «00»).
   ───────────────────────────────────────────────────────────────────── */
$$('.colmul').forEach(function(box){
  var a = String(box.dataset.a||'').replace(/\D/g,''), b = String(box.dataset.b||'').replace(/\D/g,'');
  if(!a || !b) return;
  a = String(+a); b = String(+b);
  /* нулі вбік: множимо без них, дописуємо в кінці */
  var A0 = a, B0 = b, za = 0, zb = 0;
  if(box.dataset.zeros === 'aside'){
    za = a.length - a.replace(/0+$/,'').length; if(za === a.length) za = 0;
    zb = b.length - b.replace(/0+$/,'').length; if(zb === b.length) zb = 0;
    a = a.slice(0, a.length - za); b = b.slice(0, b.length - zb);
  }
  var Z = za + zb, zOut = false, ZS = new Array(Z + 1).join('0');
  var R = String(+a * +b), W = Math.max(R.length, a.length, b.length);
  var NOM = ['одиниці','десятки','сотні','тисячі','десятки тисяч','сотні тисяч','мільйони','десятки мільйонів','сотні мільйонів'];
  var GEN = ['одиниць','десятків','сотень','тисяч','десятків тисяч','сотень тисяч','мільйонів','десятків мільйонів','сотень мільйонів'];
  var UNDER = ['під одиницями','під десятками','під сотнями','під тисячами','під десятками тисяч','під сотнями тисяч','під мільйонами'];
  function nm(k, arr){ return arr[k] || ('розряд ' + (k + 1)); }
  function fmt(x){ return String(x).replace(/\B(?=(\d{3})+(?!\d))/g,' '); }
  var A = a.split('').reverse().map(Number), B = b.split('').reverse().map(Number);
  var jobs = [];                                  /* неповні добутки: цифра нижнього числа ≠ 0 */
  B.forEach(function(d, j){ if(d) jobs.push(j); });
  var many = jobs.length > 1;

  var carry = [], pd = jobs.map(function(){ return []; }), res = [], acar = [], xed = [];
  var snaps = [], log = [];
  function snap(hi, sh, lg){
    snaps.push({ carry:carry.slice(), pd:pd.map(function(r){ return r.slice(); }), res:res.slice(),
                 acar:acar.slice(), xed:xed.slice(), hi:hi || [], z:zOut });
    log.push({ sh:sh, lg:lg });
  }
  snap([], 'Записали ' + fmt(a) + ' · ' + fmt(b),
    'Пишемо одне число під іншим так, щоб останні цифри стояли одна під одною — по правому краю. ' +
    'Множимо на кожну цифру нижнього числа по черзі, починаючи з одиниць — справа наліво.');
  if(Z){
    var zhi = [];
    for(var zi = 0; zi < za; zi++) zhi.push(['aZ', Z - 1 - zi]);
    for(var zj = 0; zj < zb; zj++) zhi.push(['bZ', Z - 1 - zj]);
    snap(zhi, 'Нулі в кінці — вбік: ' + fmt(a) + ' · ' + fmt(b),
      'У кінці ' + (za && zb ? 'обох чисел' : za ? 'першого числа' : 'другого числа') + ' стоять нулі. Їх відставляємо вбік, за пунктир, ' +
      'а числа пишемо так, щоб під одною стояли останні цифри БЕЗ нулів. Рахуємо ' + fmt(a) + ' · ' + fmt(b) +
      ' — коротше й легше. Нулі не губимо: допишемо їх у кінці.');
  }

  jobs.forEach(function(j, q){
    var d = B[j];
    /* нулі в нижньому числі між цифрами */
    for(var z = (q ? jobs[q-1] + 1 : 0); z < j; z++){
      snap([['b', z]], 'Цифра 0 — рядок нулів не пишемо',
        'У нижньому числі ' + nm(z, NOM) + ' — це 0. Будь-яке число, помножене на 0, дає 0, тож рядок із самих нулів не пишемо. ' +
        'Але розряд пропускати не можна: наступний рядок зсунемо ще на одну клітинку.');
    }
    if(q){
      xed = carry.slice();
      carry = [];
      snap([['b', j]], 'Тепер множимо на ' + d + ' (' + nm(j, NOM) + ')',
        'Беремо наступну цифру нижнього числа — ' + d + '. Вона стоїть у розряді «' + nm(j, NOM) + '», тобто це не ' + d +
        ', а ' + d + (j === 1 ? '0' : j === 2 ? '00' : '0'.repeat(j)) + '. Тому перша цифра цього рядка стає ' + nm(j, UNDER) +
        ': зсуваємо рядок на ' + (j === 1 ? 'одну клітинку' : j + ' клітинки') + ' вліво. Старі переноси закреслюємо — вони вже не потрібні.');
    }
    var c = 0;
    for(var i = 0; i < A.length; i++){
      var p = A[i] * d, t = p + c, last = i === A.length - 1;
      var lg = d + ' · ' + A[i] + ' = ' + p + '. ';
      var sh = d + ' · ' + A[i] + ' = ' + p;
      if(c){ lg += 'Згадуємо число над цифрою ' + A[i] + ' — там ' + c + ': ' + p + ' + ' + c + ' = ' + t + '. '; sh += ' + ' + c + ' = ' + t; }
      var hi = [['a', i], ['b', j], ['p' + q, i + j]];
      if(last){
        pd[q][i + j] = t % 10;
        if(t >= 10){ pd[q][i + j + 1] = Math.floor(t / 10); hi.push(['p' + q, i + j + 1]); }
        lg += 'Це остання цифра верхнього числа, тож пишемо ' + t + ' повністю' + (t >= 10 ? ' — обидві цифри.' : '.');
        c = 0;
      } else {
        pd[q][i + j] = t % 10;
        c = Math.floor(t / 10);
        if(c){
          carry[i + 1] = c; hi.push(['w', i + 1]);
          lg += 'Пишемо ' + (t % 10) + ', а ' + c + ' ' + (c === 1 ? 'десяток' : c < 5 ? 'десятки' : 'десятків') +
                ' несемо далі — пишемо дрібно над цифрою ' + A[i + 1] + '.';
        } else {
          carry[i + 1] = null;
          lg += t < 10 ? 'Однозначне — просто пишемо ' + t + ', нести нічого.' : '';
        }
      }
      snap(hi, sh, lg);
    }
  });

  if(many){
    xed = carry.slice();
    carry = [];
    snap([], 'Додаємо неповні добутки',
      'Кожен рядок — це «неповний добуток»: скільки дає множення на одну цифру. Щоб отримати відповідь, рядки додаємо стовпчиком, ' +
      'теж справа наліво. Порожня клітинка — це 0.');
    var ac = 0;
    for(var k = 0; k < R.length; k++){
      var terms = [], hiA = [];
      pd.forEach(function(r, q2){ if(r[k] != null){ terms.push(r[k]); hiA.push(['p' + q2, k]); } });
      var sum = terms.reduce(function(x, y){ return x + y; }, 0) + ac;
      var expr = terms.join(' + ') + (ac ? ' + ' + ac : '');
      var lastCol = k === R.length - 1, plain = terms.length === 1 && !ac;
      res[k] = sum % 10;
      if(lastCol && sum >= 10) res[k + 1] = Math.floor(sum / 10);
      if(ac) hiA.push(['w2', k]);
      hiA.push(['r', k]);
      var NM = nm(k, NOM).charAt(0).toUpperCase() + nm(k, NOM).slice(1);
      var txt = NM + ': ';
      if(plain) txt += 'тут лише ' + terms[0] + ' — просто зносимо вниз.';
      else {
        txt += terms.join(' + ') + (ac ? ' і ще ' + ac + ' перенесений згори' : '') + ' = ' + sum + '. ';
      }
      var nc = lastCol ? 0 : Math.floor(sum / 10);
      if(nc){ acar[k + 1] = nc; hiA.push(['w2', k + 1]); txt += 'Пишемо ' + (sum % 10) + ', а ' + nc + ' переносимо в розряд ' + nm(k + 1, GEN) + ' — дрібно над стовпчиком.'; }
      else if(!plain) txt += 'Пишемо ' + sum + '.';
      snap(hiA, nm(k, NOM) + ': ' + (plain ? terms[0] + ' ↓' : expr + ' = ' + sum), txt);
      ac = nc;
      if(lastCol) break;
    }
  } else {
    R.split('').reverse().forEach(function(ch, k){ res[k] = +ch; });
  }
  function rnd(x){ var m = Math.pow(10, String(x).length - 1); return Math.round(x / m) * m; }
  if(Z){
    zOut = true;
    var rhi = [];
    for(var zr = 0; zr < Z; zr++) rhi.push([(many ? 'r' : 'p0') + 'Z', zr]);
    snap(rhi, 'Дописуємо ' + ZS + ': ' + fmt(R) + ' → ' + fmt(R + ZS),
      fmt(a) + ' · ' + fmt(b) + ' = ' + fmt(R) + '. Тепер повертаємо відкладені нулі: ' +
      (za && zb ? za + ' з першого числа і ' + zb + ' з другого — разом ' + Z : Z) + '. ' +
      'Дописуємо їх справа до відповіді: ' + fmt(R + ZS) + '.');
  }
  var R1 = R;
  a = A0; b = B0; R = R + ZS;
  var ra = rnd(+a), rb = rnd(+b);
  snap([], 'Відповідь: ' + fmt(a) + ' · ' + fmt(b) + ' = ' + fmt(R),
    'Відповідь: ' + fmt(a) + ' · ' + fmt(b) + ' = ' + fmt(R) + '.' + (function(){
      var est = [[a, ra], [b, rb]].filter(function(p){ return String(p[0]).length > 1 && +p[0] !== p[1]; })
        .map(function(p){ return fmt(p[0]) + ' ≈ ' + fmt(p[1]); }).join(', ');
      return est ? ' Прикидка: ' + est + ', а ' + fmt(ra) + ' · ' + fmt(rb) + ' = ' + fmt(ra * rb) +
                   ' — відповідь того ж розміру, схоже на правду.' : '';
    })());

  /* таблиця */
  var tb = el('table','cl'), cells = {};
  function row(key, cls, op){
    var r = el('tr', cls || ''); var o = el('td','op'); o.textContent = op || ''; r.appendChild(o);
    cells[key] = [];
    for(var c2 = W - 1; c2 >= 0; c2--){ var td = el('td'); cells[key][c2] = td; r.appendChild(td); }
    if(Z){
      cells[key + 'Z'] = [];
      for(var c3 = Z - 1; c3 >= 0; c3--){ var tz = el('td', 'z' + (c3 === Z - 1 ? ' zs' : '')); cells[key + 'Z'][c3] = tz; r.appendChild(tz); }
    }
    tb.appendChild(r); return r;
  }
  row('w','w'); row('a',''); var rb = row('b','ln','×');
  if(many) row('w2','w');
  /* лінія під множниками й — якщо рядків кілька — під останнім неповним добутком */
  pd.forEach(function(_, q){ row('p' + q, many && q === pd.length - 1 ? 'ln' : '', q === 1 ? '+' : ''); });
  if(many) row('r','');
  A.forEach(function(v, i){ cells.a[i].textContent = v; });
  B.forEach(function(v, j){ cells.b[j].textContent = v; });
  for(var zq = 0; zq < za; zq++) { cells.aZ[Z - 1 - zq].textContent = 0; cells.aZ[Z - 1 - zq].classList.add('zq'); }
  for(var zw = 0; zw < zb; zw++) { cells.bZ[Z - 1 - zw].textContent = 0; cells.bZ[Z - 1 - zw].classList.add('zq'); }

  var say = el('div','say');
  var ol = el('ol','cs-log');
  log.forEach(function(L, i){ var li = el('li', i ? 'hide' : '', L.sh); ol.appendChild(li); });
  var left = el('div','cs-l'); left.appendChild(tb); left.appendChild(say);
  box.appendChild(left); box.appendChild(ol);

  box.__paint = function(){
    var lis = $$('li', ol), shown = 0;
    lis.forEach(function(li, i){ if(!i || li.classList.contains('on')) shown = i + 1; });
    var s = snaps[shown - 1];
    lis.forEach(function(li, i){ li.classList.toggle('now', i === shown - 1); li.classList.toggle('past', i < shown - 1); });
    Object.keys(cells).forEach(function(key){ cells[key].forEach(function(td){ td.classList.remove('hi','x'); }); });
    for(var c4 = 0; c4 < W; c4++){
      var cw = s.carry[c4] != null ? s.carry[c4] : (s.xed[c4] != null ? s.xed[c4] : '');
      cells.w[c4].textContent = cw;
      if(s.carry[c4] == null && s.xed[c4] != null) cells.w[c4].classList.add('x');
      if(many){
        cells.w2[c4].textContent = s.acar[c4] != null ? s.acar[c4] : '';
        cells.r[c4].textContent = s.res[c4] != null ? s.res[c4] : '';
      }
      s.pd.forEach(function(r, q){ cells['p' + q][c4].textContent = r[c4] != null ? r[c4] : ''; });
    }
    if(Z){
      var rz = cells[(many ? 'r' : 'p0') + 'Z'];
      for(var c6 = 0; c6 < Z; c6++) rz[c6].textContent = s.z ? 0 : '';
    }
    s.hi.forEach(function(h){ var c5 = cells[h[0]] && cells[h[0]][h[1]]; if(c5) c5.classList.add('hi'); });
    say.textContent = log[shown - 1].lg.replace(/ ([−=→+·]) /g, ' $1 ');
    fit();
  };
  box.__paint();
});

/* ─────────────────────────────────────────────────────────────────────
   C27a · .coldiv — ділення куточком: кожна дія — окремий крок по пробілу
     <div class="coldiv" data-a="2832" data-b="12"></div>
     Як .colmul: праворуч журнал кроків (li.hide — їх гортає пробіл),
     ліворуч куточок і пояснення дитячою мовою, між ними — стовпчик
     «кратні дільника»: 12, 24, 36 … росте й зупиняється на найбільшому,
     що вміщається в неповне ділене, — так видно, звідки цифра частки.
     Кроки: перше неповне ділене (і скільки цифр буде в частці — крапками) →
     цифра частки → множимо → віднімаємо → зносимо наступну цифру. Неповне
     ділене менше за дільник — окремий крок «пишемо 0 у частку». Нулі, що
     лишились у кінці діленого, — одним кроком у частку. Останній крок —
     перевірка множенням.
   ───────────────────────────────────────────────────────────────────── */
$$('.coldiv').forEach(function(box){
  var a = String(box.dataset.a||'').replace(/\D/g,''), b = String(box.dataset.b||'').replace(/\D/g,'');
  if(!a || !b || +b === 0 || +a < +b) return;
  a = String(+a); b = String(+b);
  var B = +b, W = a.length, Qs = String(Math.floor(+a / B));
  function fmt(x){ return String(x).replace(/\B(?=(\d{3})+(?!\d))/g,' '); }
  function pl(n, one, few, many){ var m = n % 10, h = n % 100;
    return n + ' ' + (m === 1 && h !== 11 ? one : m >= 2 && m <= 4 && (h < 12 || h > 14) ? few : many); }

  /* перше неповне ділене */
  var f = 1; while(+a.slice(0, f) < B) f++;
  var QL = W - f + 1;
  var G = {}, ul = {}, Q = [], K = null, hi = [], snaps = [], log = [], row = 0;
  function put(r, endCol, s, cls){
    for(var i = 0; i < W + 1; i++){ var k = r + ',' + (i - 1); if(G[k] && G[k][1] !== 'mn') delete G[k]; }
    s = String(s);
    for(var j = 0; j < s.length; j++) G[r + ',' + (endCol - s.length + 1 + j)] = [s.charAt(j), cls || ''];
  }
  function cellsOf(r, endCol, len){ var o = []; for(var j = 0; j < len; j++) o.push(r + ',' + (endCol - j)); return o; }
  function snap(sh, lg){
    snaps.push({ G: JSON.stringify(G), ul: Object.keys(ul), Q: Q.slice(), K: K, hi: hi.slice() });
    log.push({ sh: sh, lg: lg }); hi = [];
  }
  put(0, W - 1, a);
  snap('Записали ' + fmt(a) + ' : ' + fmt(b),
    'Ділене пишемо зліва, за рискою — дільник ' + fmt(b) + ', під ним буде частка. ' +
    'Ділимо зліва направо — з найстарших розрядів, не так, як множимо.');

  var pos = f - 1, cur = +a.slice(0, f);
  hi = cellsOf(0, pos, f);
  for(var qi = 0; qi < QL; qi++) Q.push('•');
  snap('Перше неповне ділене: ' + cur,
    (f > 1 ? 'Чи можна ' + a.slice(0, f - 1) + ' поділити на ' + fmt(b) + '? Ні, ' + a.slice(0, f - 1) + ' < ' + fmt(b) +
      '. Беремо на одну цифру більше: ' + cur + '. ' : cur + ' ≥ ' + fmt(b) + ' — уже можна ділити. ') +
    'Це перше неповне ділене. ' + (W - f ? 'Після нього в діленому лишилось ' + pl(W - f, 'цифра', 'цифри', 'цифр') + ', тож ' : '') +
    'у частці буде ' + pl(QL, 'цифра', 'цифри', 'цифр') + ' — ставимо ' + pl(QL, 'крапку', 'крапки', 'крапок') + '.');

  var qn = 0;                                   /* яку цифру частки пишемо */
  var minusRow = 0, minusEnd = pos, minusLen = f;
  while(true){
    var q = Math.floor(cur / B), p = q * B, rem = cur - p;
    /* 1. цифра частки */
    K = { n: B, q: q, cur: cur, up: Math.min(9, q + 1) };
    Q[qn] = String(q); hi = ['Q' + qn];
    if(q === 0){
      snap(cur + ' < ' + fmt(b) + ' → у частку 0',
        cur + ' менше за ' + fmt(b) + ' — жодного разу не вміщається. У частку пишемо 0 — цифру пропускати не можна, ' +
        'інакше частка вийде в 10 разів меншою.');
    } else {
      snap(cur + ' : ' + fmt(b) + ' → ' + q,
        'Скільки разів ' + fmt(b) + ' вміщається в ' + cur + '? Рахуємо кратні: ' +
        (q < 9 ? fmt(B * q) + ' ще вміщається, а ' + fmt(B * (q + 1)) + ' > ' + cur + ' — уже забагато. '
               : fmt(B * 9) + ' ≤ ' + cur + ' — більше 9 не буває. ') +
        'У частку пишемо ' + q + '.');
      K = null;
      /* 2. множимо */
      var rp = row + 1;
      put(rp, pos, p);
      hi = cellsOf(rp, pos, String(p).length).concat(['Q' + qn, 'D']);
      cellsOf(rp, pos, Math.max(String(p).length, String(cur).length)).forEach(function(k){ ul[k] = 1; });
      G[minusRow + ',' + (minusEnd - minusLen)] = ['−', 'mn'];
      snap(q + ' · ' + fmt(b) + ' = ' + p,
        'Множимо цифру частки на дільник: ' + q + ' · ' + fmt(b) + ' = ' + p + '. Пишемо ' + p + ' під ' + cur +
        ' так, щоб останні цифри стояли одна під одною, і ставимо мінус — зараз будемо віднімати.');
      /* 3. віднімаємо */
      var rr = row + 2;
      put(rr, pos, rem);
      hi = cellsOf(rr, pos, String(rem).length);
      snap(cur + ' − ' + p + ' = ' + rem,
        cur + ' − ' + p + ' = ' + rem + '. Остача ' + rem + ' < ' + fmt(b) + ' — так і має бути. ' +
        'Якби вийшло більше або стільки ж, як дільник, — цифру частки треба було б узяти більшою.');
      row = rr;
      cur = rem;
    }
    qn++;
    if(pos === W - 1) break;
    /* нулі в кінці, коли остача 0 */
    var rest = a.slice(pos + 1);
    if(cur === 0 && /^0+$/.test(rest)){
      for(var z = 0; z < rest.length; z++) Q[qn + z] = '0';
      hi = []; for(var z2 = 0; z2 < rest.length; z2++) hi.push('Q' + (qn + z2));
      snap('Лишились нулі → ' + rest + ' у частку',
        'Остача 0, а в діленому лишились самі нулі: ' + rest + '. 0 : ' + fmt(b) + ' = 0, тож кожен такий нуль просто ' +
        'дописуємо в частку — ' + rest.length + ' ' + (rest.length === 1 ? 'нуль' : rest.length < 5 ? 'нулі' : 'нулів') + '.');
      qn += rest.length; pos = W - 1;
      break;
    }
    /* 4. зносимо наступну цифру */
    pos++;
    var d = a.charAt(pos), was = cur;
    cur = cur * 10 + (+d);
    put(row, pos, cur);
    minusRow = row; minusEnd = pos; minusLen = String(cur).length;
    hi = [row + ',' + pos, '0,' + pos];
    snap('Зносимо ' + d + ' → ' + cur,
      'Зносимо вниз наступну цифру діленого — ' + d + '. ' +
      (was === 0 ? 'Остача була 0, тож нуль попереду не пишемо: ' : 'До остачі ' + was + ' дописуємо ' + d + ': ') +
      'нове неповне ділене ' + cur + '.');
  }

  K = null; hi = []; for(var qa = 0; qa < QL; qa++) hi.push('Q' + qa);
  var fr = cur;
  var chk = fmt(Qs) + ' · ' + fmt(b) + (fr ? ' + ' + fr : '') + ' = ' + fmt(+Qs * B + fr);
  snap('Перевірка: ' + chk,
    (fr ? 'Неповна частка ' + fmt(Qs) + ', остача ' + fr + ': ' + fmt(a) + ' : ' + fmt(b) + ' = ' + fmt(Qs) + ' (ост. ' + fr + '). ' : 'Остача 0 — поділилось націло: ' + fmt(a) + ' : ' + fmt(b) + ' = ' + fmt(Qs) + '. ') +
    'Перевіряємо множенням: ' + chk + ' — збіглося з діленим, отже, правильно.');

  /* таблиця */
  var rows = row + 1, RW = Math.max(b.length, QL) + 1;
  var tb = el('table','cl'), cells = {};
  for(var r = 0; r < Math.max(rows, 2); r++){
    var tr = el('tr');
    for(var c = -1; c < W; c++){ var td = el('td', c < 0 ? 'op' : ''); cells[r + ',' + c] = td; tr.appendChild(td); }
    for(var j = 0; j < RW; j++){
      /* риска куточка: зліва в рядках 0–1, знизу під дільником */
      var tr2 = el('td', 'rt' + (j === 0 && r < 2 ? ' bar' : '') + (r === 0 ? ' dv' : ''));
      if(r === 0 && j > 0 && j <= b.length){ tr2.textContent = b.charAt(j - 1); cells['D' + (j - 1)] = tr2; }
      if(r === 1 && j > 0) cells['Q' + (j - 1)] = tr2;
      tr.appendChild(tr2);
    }
    tb.appendChild(tr);
  }
  var kp = el('div','cd-k');
  var say = el('div','say');
  var ol = el('ol','cs-log');
  log.forEach(function(L, i){ ol.appendChild(el('li', i ? 'hide' : '', L.sh)); });
  var left = el('div','cs-l'), top = el('div','cd-t');
  top.appendChild(tb); top.appendChild(kp);
  left.appendChild(top); left.appendChild(say);
  box.appendChild(left); box.appendChild(ol);

  var lastK = '';
  box.__paint = function(){
    var lis = $$('li', ol), shown = 0;
    lis.forEach(function(li, i){ if(!i || li.classList.contains('on')) shown = i + 1; });
    var s = snaps[shown - 1], g = JSON.parse(s.G);
    lis.forEach(function(li, i){ li.classList.toggle('now', i === shown - 1); li.classList.toggle('past', i < shown - 1); });
    Object.keys(cells).forEach(function(k){
      var td = cells[k]; td.classList.remove('hi','ul','mn');
      if(k.charAt(0) === 'Q') td.textContent = '';
      else if(k.charAt(0) !== 'D') td.textContent = '';
    });
    Object.keys(g).forEach(function(k){ var td = cells[k]; if(!td) return; td.textContent = g[k][0]; if(g[k][1]) td.classList.add(g[k][1]); });
    s.ul.forEach(function(k){ if(cells[k]) cells[k].classList.add('ul'); });
    s.Q.forEach(function(ch, i){ if(cells['Q' + i]) cells['Q' + i].textContent = ch; });
    s.hi.forEach(function(k){
      if(k === 'D'){ for(var i = 0; i < b.length; i++) cells['D' + i].classList.add('hi'); return; }
      if(cells[k]) cells[k].classList.add('hi');
    });
    /* кратні дільника */
    var key = s.K ? s.K.n + ':' + s.K.cur : '';
    if(key !== lastK){
      kp.textContent = '';
      if(s.K){
        kp.appendChild(el('b', '', 'кратні ' + fmt(s.K.n)));
        var lisK = [];
        for(var m = 1; m <= s.K.up; m++){
          var v = s.K.n * m, ok = m === s.K.q, no = v > s.K.cur;
          var li = el('div', 'k' + (ok ? ' ok' : '') + (no ? ' no' : ''),
            fmt(s.K.n) + ' · ' + m + ' = ' + fmt(v) + (no ? ' &gt; ' + s.K.cur : ok ? ' ≤ ' + s.K.cur : ''));
          li.style.transitionDelay = (m - 1) * 0.35 + 's';
          kp.appendChild(li); lisK.push(li);
        }
        void kp.offsetWidth;
        lisK.forEach(function(li){ li.classList.add('in'); });
      }
      lastK = key;
    }
    kp.classList.toggle('off', !s.K);
    say.textContent = log[shown - 1].lg;
    fit();
  };
  box.__paint();
});

/* ─────────────────────────────────────────────────────────────────────
   C28 · .packs — множення як додавання однакових доданків
     <div class="packs" data-n="3" data-k="4"></div>
     data-n — скільки в одній коробці, data-k — скільки коробок (до 8).
     Пробіл: коробки зʼявляються по одній, під ними росте сума «3 + 3 + …»;
     потім сума згортається в «3 · 4 = 12» з підписами «скільки в коробці /
     скільки коробок»; останній крок — назви: множник · множник = добуток.
     data-item="🍬" — замість кружечків (типово — кружечки, без шрифтів).
     data-mode="div" — ДІЛЕННЯ (з 08.10.2026): усього n · k, розкладаємо по n;
     коробки наповнюються по одній, під ними «лишилось …»; потім «12 : 3 = 4»
     з підписами «усього / скільки в одній / скільки коробок», далі назви
     ділене : дільник = частка, останній крок — перевірка множенням 4 · 3 = 12.
     data-r="4" (лише з data-mode="div", з 14.10.2026) — ДІЛЕННЯ З ОСТАЧЕЮ:
     усього n · k + r; після останньої коробки окремий крок — «лишилось r,
     на коробку треба n: r < n» (зайві лежать поруч у штриховій рамці), далі
     19 : 5 = 3 (ост. 4), назви з «неповна частка» й «остача», перевірка
     5 · 3 + 4 = 19. Остача завжди менша за n (більшу двигун обрізає).
     data-q="up" | "down" (лише з data-r, з 15.10.2026) — ЗМІСТ ОСТАЧІ В ЗАДАЧІ:
     ще один крок після перевірки. up — «скільки коробок треба, щоб забрати
     все?»: остача стає ще однією (неповною) коробкою, k + 1; down — «скільки
     ПОВНИХ коробок?»: остача блякне, у відповідь іде лише неповна частка k.
     data-per="хв" (лише множення, з 16.11.2026) — ЗАДАЧІ НА РОБОТУ: коробка —
     одна хвилина (година…), під нею «1 хв», «2 хв» — скільки часу минуло;
     data-lab="тарілок за 1 хв|хвилин|тарілок усього" — підписи під 4 · 5 = 20,
     data-nm="N — продуктивність|t — час|A — робота" — останній крок замість
     «множник · множник = добуток»; data-what="тарілок" — слово в підказках.
   ───────────────────────────────────────────────────────────────────── */
$$('.packs').forEach(function(box){
  var dv = box.dataset.mode === 'div';
  var n = Math.max(1, Math.min(12, parseInt(box.dataset.n, 10) || 3));
  var k = Math.max(1, Math.min(8, parseInt(box.dataset.k, 10) || 4));
  var item = box.dataset.item || '';
  var r = dv ? Math.max(0, Math.min(n - 1, parseInt(box.dataset.r, 10) || 0)) : 0;
  var qq = r && /^(up|down)$/.test(box.dataset.q || '') ? box.dataset.q : '';
  var PER = dv ? '' : (box.dataset.per || ''), WH = box.dataset.what || '';
  var LAB = String(box.dataset.lab || '').split('|'), NMS = String(box.dataset.nm || '').split('|');
  box.textContent = '';
  var shelf = el('div','pk-sh'), bxs = [];
  for(var i = 0; i < k; i++){
    var bx = el('div','pk-b');
    bx.style.gridTemplateColumns = 'repeat(' + Math.min(n, n > 6 ? Math.ceil(n / 2) : n) + ',1fr)';
    for(var t = 0; t < n; t++){ var it = el('i', item ? 'em' : ''); if(item) it.textContent = item; bx.appendChild(it); }
    var cap = el('b'); cap.textContent = PER ? (i + 1) + ' ' + PER : n; bx.appendChild(cap);
    shelf.appendChild(bx); bxs.push(bx);
  }
  var lo = null;
  if(r){
    lo = el('div','pk-b pk-r');
    lo.style.gridTemplateColumns = 'repeat(' + r + ',1fr)';
    for(var t2 = 0; t2 < r; t2++){ var it2 = el('i', item ? 'em' : ''); if(item) it2.textContent = item; lo.appendChild(it2); }
    var cap2 = el('b'); cap2.textContent = 'ост. ' + r; lo.appendChild(cap2);
    shelf.appendChild(lo);
  }
  box.appendChild(shelf);
  var sum = el('div','pk-sum'), mul = el('div','pk-mul');
  mul.innerHTML = dv
    ? '<span class="f1"><em>' + (n * k + r) + '</em><small></small></span><span class="o">:</span>' +
      '<span class="f2"><em>' + n + '</em><small></small></span><span class="o">=</span>' +
      '<span class="f3"><em>' + k + '</em><small></small></span>' +
      (r ? '<span class="f4"><em>(ост. ' + r + ')</em><small></small></span>' : '')
    : '<span class="f1"><em>' + n + '</em><small></small></span><span class="o">·</span>' +
      '<span class="f2"><em>' + k + '</em><small></small></span><span class="o">=</span>' +
      '<span class="f3"><em>' + (n * k) + '</em><small></small></span>';
  var chk = el('div','pk-sum');
  box.appendChild(sum); box.appendChild(mul); if(dv) box.appendChild(chk);
  var say = asay(box);
  var marks = el('div','hmk');
  marks.innerHTML = new Array(k + (dv ? 4 : 3) + (r ? 1 : 0) + (qq ? 1 : 0)).join('<i class="hide"></i>');
  box.appendChild(marks);

  box.__at = -1;
  box.__paint = function(){
    var st = 0;
    $$('i.hide', marks).forEach(function(x){ if(x.classList.contains('on')) st++; });
    if(st === box.__at) return;
    box.__at = st;
    var shown = Math.min(st, k);
    bxs.forEach(function(b2, i2){ b2.classList.toggle('on', i2 < shown); b2.classList.toggle('now', i2 === shown - 1 && st <= k); });
    var terms = []; for(var q = 0; q < shown; q++) terms.push(n);
    if(dv){
      var all = n * k + r, rem = all - n * shown, nm = st > k + 1;
      if(r){
        /* з остачею: після коробок окремий крок «на коробку не вистачає» */
        var s2 = st - k;   /* 1 — остача, 2 — запис, 3 — назви, 4 — перевірка, 5 — питання задачі */
        lo.classList.toggle('on', s2 >= 1); lo.classList.toggle('now', s2 === 1 || (s2 >= 5 && qq === 'up'));
        lo.classList.toggle('pk-up', s2 >= 5 && qq === 'up');
        lo.classList.toggle('pk-dn', s2 >= 5 && qq === 'down');
        $('b', lo).textContent = s2 >= 5 && qq === 'up' ? '+1 коробка' : 'ост. ' + r;
        sum.textContent = 'Було ' + all + (shown ? ' · розклали ' + (n * shown) : '') + ' · лишилось ' + rem;
        sum.classList.toggle('gone', s2 >= 2);
        mul.classList.toggle('on', s2 >= 2);
        nm = s2 >= 3;
        $('.f1 small', mul).textContent = nm ? 'ділене' : 'усього';
        $('.f2 small', mul).textContent = nm ? 'дільник' : 'скільки в одній';
        $('.f3 small', mul).textContent = nm ? 'неповна частка' : 'скільки коробок';
        $('.f4 small', mul).textContent = nm ? 'остача' : 'лишилось';
        mul.classList.toggle('named', nm);
        chk.textContent = s2 >= 5 && qq ? (qq === 'up' ? 'Коробок треба: ' + k + ' + 1 = ' + (k + 1) : 'Повних коробок: ' + k + ', остача ' + r + ' — у відповідь не йде')
          : s2 >= 4 ? 'Перевірка: ' + n + ' · ' + k + ' + ' + r + ' = ' + all : '';
        say.textContent = st === 0 ? 'Усього ' + all + '. Розкладаємо по ' + n + ' в коробку. Скільки коробок вийде? Пробіл — наповнюємо по одній.'
          : st < k ? 'Коробок: ' + shown + '. Лишилось ' + rem + ' — наповнюємо далі.'
          : st === k ? 'Коробок: ' + shown + '. Лишилось ' + rem + '. Чи вистачить на ще одну коробку?'
          : s2 === 1 ? 'Ні: на коробку треба ' + n + ', а є лише ' + r + '. ' + r + ' < ' + n + ' — це остача. Вона завжди менша за те, на що ділимо.'
          : s2 === 2 ? 'По ' + n + ' вміщається в ' + all + ' повних ' + k + (k === 1 ? ' раз' : k < 5 ? ' рази' : ' разів') + ', і ще ' + r + ' лишається. Записуємо: ' + all + ' : ' + n + ' = ' + k + ' (ост. ' + r + ').'
          : s2 === 3 ? 'Ділене і дільник — як завжди. Частка тепер «неповна»: поділилось не все. Те, що лишилось, — остача.'
          : s2 === 4 ? 'Щоб повернути ділене: дільник множимо на неповну частку й додаємо остачу.'
          : qq === 'up' ? 'Питання: скільки коробок треба, щоб забрати ВСЕ? ' + r + ' теж треба кудись покласти — беремо ще одну, неповну: ' + k + ' + 1 = ' + (k + 1) + '.'
          : 'Питання: скільки ПОВНИХ коробок? Остача ' + r + ' коробку не заповнить — у відповідь іде неповна частка ' + k + '.';
        fit();
        return;
      }
      sum.textContent = 'Було ' + all + (shown ? ' · розклали ' + (n * shown) : '') + ' · лишилось ' + rem;
      sum.classList.toggle('gone', st > k);
      mul.classList.toggle('on', st > k);
      $('.f1 small', mul).textContent = nm ? 'ділене' : 'усього';
      $('.f2 small', mul).textContent = nm ? 'дільник' : 'скільки в одній';
      $('.f3 small', mul).textContent = nm ? 'частка' : 'скільки коробок';
      mul.classList.toggle('named', nm);
      chk.textContent = st > k + 2 ? 'Перевірка: ' + k + ' · ' + n + ' = ' + all : '';
      say.textContent = st === 0 ? 'Усього ' + all + '. Розкладаємо по ' + n + ' в коробку. Скільки коробок вийде? Пробіл — наповнюємо по одній.'
        : st <= k ? 'Коробок: ' + shown + '. Лишилось ' + rem + (rem ? ' — наповнюємо далі.' : ' — усе розклали!')
        : st === k + 1 ? 'Скільки разів по ' + n + ' вміщається в ' + all + '? ' + k + '. Записуємо коротко: ' + all + ' : ' + n + ' = ' + k + '.'
        : st === k + 2 ? 'Число, яке ділимо, — ділене. На яке ділимо — дільник. Результат — частка.'
        : 'Ділення — обернене до множення: частка · дільник = ділене.';
      fit();
      return;
    }
    sum.textContent = shown ? terms.join(' + ') + ' = ' + (n * shown) : '';
    sum.classList.toggle('gone', st > k);
    mul.classList.toggle('on', st > k);
    var names = st > k + 1;
    $('.f1 small', mul).textContent = names ? (NMS[0] || 'множник') : (LAB[0] || 'скільки в одній');
    $('.f2 small', mul).textContent = names ? (NMS[1] || 'множник') : (LAB[1] || 'скільки разів (коробок)');
    $('.f3 small', mul).textContent = names ? (NMS[2] || 'добуток') : (LAB[2] || 'усього');
    mul.classList.toggle('named', names);
    if(PER){
      say.textContent = st === 0 ? 'За 1 ' + PER + ' — ' + n + (WH ? ' ' + WH : '') + '. Пробіл — ' + PER + ' за ' + PER + '.'
        : st <= k ? 'Минуло ' + shown + ' ' + PER + '. Усього — ще ' + n + ': ' + (n * shown) + (WH ? ' ' + WH : '') + '.'
        : !names ? 'Щоразу додаємо те саме ' + n + ' — отже, множимо: ' + n + ' · ' + k + ' = ' + (n * k) + '. За 1 ' + PER + ' · скільки ' + PER + ' = уся робота.'
        : 'Скільки роблять за 1 ' + PER + ' — продуктивність N. Скільки ' + PER + ' — час t. Усе зроблене — робота A: A = N · t.';
      fit(); return;
    }
    say.textContent = st === 0 ? 'У кожній коробці по ' + n + '. Пробіл — ставимо коробки по одній.'
      : st <= k ? 'Коробок: ' + shown + '. Усього — додаємо ще ' + n + ': ' + (n * shown) + '.'
      : !names ? 'Щоб не писати «' + n + ' +» ' + k + (k === 1 ? ' раз' : k < 5 ? ' рази' : ' разів') + ', пишемо коротко: ' + n + ' · ' + k + '. Однакові доданки — це множення.'
      : 'Числа, які множимо, — множники. Результат — добуток.';
    fit();
  };
  box.__paint();
});

/* ─────────────────────────────────────────────────────────────────────
   C38 · .pow — однакові множники згортаються в степінь
     <div class="pow" data-base="3" data-n="5"></div>
     data-base — основа (число або буква), data-n — показник (2…21).
     Пробіл: множники стають по одному, під кожним — його номер; дужка
     «5 множників»; ланцюжок згортається в 3⁵ з підписами «основа /
     показник»; як читаємо; для числової основи далі — сходинки
     3 · 3 = 9, 9 · 3 = 27 … до відповіді (data-calc="no" — без них).
     data-mode="open" — навпаки: степінь розгортається в добуток
     (b³ = b · b · b), сходинки лише з data-calc="yes".
     Більше 8 множників — три перші, «…» і останній.
   ───────────────────────────────────────────────────────────────────── */
function supNum(v){ return String(v).replace(/\d/g, function(d){ return '⁰¹²³⁴⁵⁶⁷⁸⁹'.charAt(+d); }); }
var POW_ORD = ['', 'першому', 'другому', 'третьому', 'четвертому', 'пʼятому', 'шостому', 'сьомому',
  'восьмому', 'девʼятому', 'десятому', 'одинадцятому', 'дванадцятому', 'тринадцятому', 'чотирнадцятому',
  'пʼятнадцятому', 'шістнадцятому', 'сімнадцятому', 'вісімнадцятому', 'девʼятнадцятому', 'двадцятому',
  'двадцять першому'];
function powWord(n){
  var d = n % 10, h = n % 100;
  return n + ' ' + (d === 1 && h !== 11 ? 'множник' : (d >= 2 && d <= 4 && (h < 12 || h > 14)) ? 'множники' : 'множників');
}
$$('.pow').forEach(function(box){
  var B = (box.dataset.base || '3').trim();
  var n = Math.max(2, Math.min(21, parseInt(box.dataset.n, 10) || 2));
  var open = box.dataset.mode === 'open';
  var num = /^\d+$/.test(B), bv = num ? parseInt(B, 10) : 0;
  var calc = num && n <= 8 && (open ? box.dataset.calc === 'yes' : box.dataset.calc !== 'no');
  box.textContent = '';

  /* які множники видно: усі, або 1, 2, 3, …, n */
  var vis = [];
  if(n <= 8){ for(var i = 1; i <= n; i++) vis.push(i); }
  else vis = [1, 2, 3, 0, n];

  var line = el('div','pw-line');
  var fs = el('div','pw-fs'), row = el('div','pw-row'), items = [];
  vis.forEach(function(k, j){
    if(j){ var o = el('span','pw-o'); o.textContent = '·'; row.appendChild(o); items.push(o); }
    var f = el('span','pw-f' + (k ? '' : ' dots'));
    f.innerHTML = '<em>' + (k ? B : '…') + '</em><small>' + (k || '') + '</small>';
    row.appendChild(f); items.push(f);
  });
  var br = el('div','pw-br'); br.innerHTML = '<i></i><b>' + powWord(n) + '</b>';
  fs.appendChild(row); fs.appendChild(br);
  var eq = el('span','pw-eq'); eq.textContent = '=';
  var big = el('div','pw-big');
  big.innerHTML = '<span class="pw-b"><em>' + B + '</em><small>основа</small></span>' +
                  '<span class="pw-e"><small>показник</small><em>' + n + '</em></span>' +
                  '<span class="pw-v"></span>';
  if(open){ line.appendChild(big); line.appendChild(eq); line.appendChild(fs); }
  else    { line.appendChild(fs); line.appendChild(eq); line.appendChild(big); }
  box.appendChild(line);
  var ladder = el('div','pw-calc'); box.appendChild(ladder);
  var say = asay(box);

  /* кадри */
  var read = 'Читаємо: «' + B + ' у ' + POW_ORD[n] + ' степені»' +
             (n === 2 ? ' або «' + B + ' у квадраті»' : n === 3 ? ' або «' + B + ' у кубі»' : '') + '.';
  var F = [], k2;
  if(!open){
    F.push({f:0, say:'Множимо ' + B + ' саме на себе. Пробіл — ставимо множники по одному.'});
    vis.forEach(function(k, j){
      F.push({f:j + 1, say: k ? 'Множників: ' + k + '.' : 'І так далі — аж до ' + n + '-го.'});
    });
    F.push({f:vis.length, br:1, say:'Усі множники однакові, їх ' + n + '. Писати довго — є коротший запис.'});
    F.push({f:vis.length, br:1, big:1, fold:1,
            say:B + ' пишемо один раз — це основа. Скільки разів — маленьке число вгорі праворуч, показник.'});
    F.push({f:vis.length, br:1, big:1, fold:1, say:read});
  } else {
    F.push({f:0, big:1, say:'Основа ' + B + ' — що множимо. Показник ' + n + ' — скільки однакових множників.'});
    vis.forEach(function(k, j){
      F.push({f:j + 1, big:1, eq:1, say: k ? 'Множників: ' + k + '.' : 'І так далі — аж до ' + n + '-го.'});
    });
    F.push({f:vis.length, br:1, big:1, eq:1, say:B + supNum(n) + ' — це ' + powWord(n) + ', і кожен — ' + B + '. А НЕ ' + B + ' · ' + n + '!'});
  }
  if(calc){
    var p = bv, last = F[F.length - 1];
    for(k2 = 2; k2 <= n; k2++){
      var q = p * bv;
      F.push({f:last.f, br:1, big:1, eq:last.eq, fold:last.fold, calc:k2 - 1,
              say: k2 === 2 ? 'Рахуємо сходинками: щоразу множимо ще на ' + B + '.'
                 : k2 === n ? 'Останній множник — і відповідь.' : 'Множимо ще на ' + B + '.'});
      p = q;
    }
    F[F.length - 1].val = p;
    F[F.length - 1].say = B + supNum(n) + ' = ' + anum(p) + '. Множили ' + (n - 1) +
      (n - 1 === 1 ? ' раз' : n - 1 < 5 ? ' рази' : ' разів') + ', бо множників ' + n + '.';
  }
  var steps = [];
  (function(){ var p2 = bv; for(var s = 2; s <= n; s++){ steps.push(anum(p2) + ' · ' + B + ' = ' + anum(p2 * bv)); p2 *= bv; } })();

  var marks = el('div','hmk');
  marks.innerHTML = new Array(F.length).join('<i class="hide"></i>');
  box.appendChild(marks);

  box.__at = -1;
  box.__paint = function(){
    var st = 0;
    $$('i.hide', marks).forEach(function(x){ if(x.classList.contains('on')) st++; });
    if(st >= F.length) st = F.length - 1;
    if(st === box.__at) return;
    box.__at = st;
    var f = F[st];
    /* items: множник, ·, множник … — множник j стоїть на позиції 2j */
    items.forEach(function(it, i3){
      var j3 = Math.ceil(i3 / 2);              /* до якого множника належить */
      it.classList.toggle('on', j3 < f.f);
      it.classList.toggle('now', i3 === 2 * (f.f - 1) && !f.br);
    });
    br.classList.toggle('on', !!f.br);
    big.classList.toggle('on', !!f.big);
    eq.classList.toggle('on', !!(f.big && (open ? f.eq : true)));
    line.classList.toggle('fold', !!f.fold);
    ladder.innerHTML = '';
    if(f.calc){
      for(var c = 0; c < f.calc; c++){
        var sp = el('span', c === f.calc - 1 ? 'now' : '');
        sp.textContent = steps[c];
        ladder.appendChild(sp);
      }
    }
    $('.pw-v', big).textContent = f.val != null ? '= ' + anum(f.val) : '';
    say.textContent = f.say;
    fit();
  };
  box.__paint();
});

/* ─────────────────────────────────────────────────────────────────────
   C·powop · множення й ділення степенів з однаковою основою (з 15.10.2026)
     <div class="powop" data-base="a" data-m="3" data-n="2"></div>
     <div class="powop" data-op="div" data-base="a" data-m="5" data-n="3"></div>
     data-m, data-n — показники (1…8), data-base — буква або число.
     mul: a³ · a² → кожен степінь розгортається у свої множники (два кольори)
     → дужки зникають, множники нумеруються підряд 1…5 → a³⁺² → a⁵:
     показники ДОДАЄМО. div (m > n): a⁵ : a³ → дріб, зверху 5 множників,
     знизу 3 → пари скорочуються (кожне a знизу забирає одне a зверху)
     → лишилось 2 → a⁵⁻³ → a²: показники ВІДНІМАЄМО.
   ───────────────────────────────────────────────────────────────────── */
/* .powop з data-op="pow" — степінь степеня, data-op="prod" — степінь добутку (з 19.10.2026)
     <div class="powop" data-op="pow" data-base="a" data-m="3" data-n="4"></div>
       (a³)⁴ = a³ · a³ · a³ · a³ — під записом групи множників кольорами,
       дужки зникають, множники нумеруються 1…12 → a³⁺³⁺³⁺³ → a³·⁴ → a¹²:
       показники МНОЖИМО (m · n ≤ 16).
     <div class="powop" data-op="prod" data-base="ab" data-n="3"></div>
       (ab)³ = ab · ab · ab = (a · a · a) · (b · b · b) = a³b³; у основі
       до трьох множників, число першим: data-base="2xy" → … = 2⁴x⁴y⁴ = 16x⁴y⁴. */
function powopPP(box){
  var isPow = box.dataset.op === 'pow';
  var n = Math.max(2, Math.min(isPow ? 8 : 5, parseInt(box.dataset.n, 10) || 3));
  function it(c){ return /^[A-Za-zА-Яа-яІіЇїЄєҐґ]$/.test(c) ? '<i class="m">' + c + '</i>' : c; }
  function P(cls, h){ return '<span class="po-p ' + cls + '">' + h + '</span>'; }
  function EQ(k){ return P('po-eq e' + k, '='); }
  var DOT = '<span class="po-dot">·</span>';
  box.textContent = '';
  var line = el('div', 'po-line'), F = [];
  box.appendChild(line);
  if(isPow){
    var B = (box.dataset.base || 'a').trim(), bb = it(B);
    var m = Math.max(2, Math.min(8, parseInt(box.dataset.m, 10) || 3));
    if(m * n > 16) n = Math.max(2, Math.floor(16 / m));
    var R = m * n, cmp = [], sum = [], ill = '';
    for(var i = 0; i < n; i++){
      var g = i % 2 ? 'g2' : 'g1';
      cmp.push('<span class="' + g + '">' + bb + '<sup>' + m + '</sup></span>');
      sum.push('<span class="' + g + '">' + m + '</span>');
      ill += (i ? DOT : '') + '<span class="po-g"><span class="po-par">(</span>';
      for(var j = 0; j < m; j++) ill += (j ? DOT : '') + '<span class="po-f ' + g + '"><b>' + bb + '</b><small></small></span>';
      ill += '<span class="po-par">)</span></span>';
    }
    line.innerHTML = P('po-src on', '(' + bb + '<sup>' + m + '</sup>)<sup>' + n + '</sup>') +
      EQ(1) + P('s1', cmp.join(DOT)) + EQ(4) + P('s4', bb + '<sup>' + sum.join('+') + '</sup>') +
      EQ(5) + P('s5', bb + '<sup>' + m + '·' + n + '</sup>') + EQ(6) + P('po-fin s6', bb + '<sup>' + R + '</sup>');
    var il = el('div', 'po-line po-ill'); il.innerHTML = P('s2', ill); box.appendChild(il);
    var Bm = B + supNum(m);
    F = [
      '(' + Bm + ')' + supNum(n) + ' — степінь, основа якого сама є степенем. Як записати його одним степенем?',
      'Піднести до ' + POW_ORD[n] + ' степеня — взяти ' + Bm + ' множником ' + n + ' рази' + (n > 4 ? '' : '') + '.',
      'Кожне ' + Bm + ' — це ' + powWord(m) + ' ' + B + '. Розгорнемо.',
      'Дужки не потрібні — рахуємо всі множники підряд: ' + R + '.',
      'Множимо степені з однаковою основою — показники додаємо: ' + new Array(n + 1).join(m + ' + ').slice(0, -3) + '.',
      'Число ' + m + ' додали ' + n + ' рази — це ' + m + ' · ' + n + '.',
      'Степінь степеня: показники МНОЖИМО. (' + Bm + ')' + supNum(n) + ' = ' + B + supNum(R) + ', а НЕ ' + B + supNum(m + n) + '!'
    ];
    F.forEach(function(x, k){ if(n > 4) F[k] = x.replace(n + ' рази', n + ' разів'); });
  } else {
    var T = String(box.dataset.base || 'ab').replace(/\s/g, '').match(/\d+(?:,\d+)?|[^\d]/g) || ['a','b'];
    T = T.slice(0, 3);
    var G = ['g1', 'g2', 'g3'], one = '', grp = [], fin = '', num = /^\d/.test(T[0]) ? T[0] : '';
    T.forEach(function(t, k){ one += '<span class="' + G[k] + '">' + it(t) + '</span>'; });
    T.forEach(function(t, k){
      var h = '<span class="po-par">(</span>';
      for(var j = 0; j < n; j++) h += (j ? DOT : '') + '<span class="' + G[k] + '">' + it(t) + '</span>';
      grp.push(h + '<span class="po-par">)</span>');
      fin += '<span class="' + G[k] + '">' + it(t) + '<sup>' + n + '</sup></span>';
    });
    var rep = []; for(var r = 0; r < n; r++) rep.push(one);
    var nv = num ? Math.pow(parseFloat(num.replace(',', '.')), n) : 0;
    var nvs = num ? String(Math.round(nv * 1e6) / 1e6).replace('.', ',') : '';
    var rest = ''; T.slice(1).forEach(function(t, k){ rest += '<span class="' + G[k + 1] + '">' + it(t) + '<sup>' + n + '</sup></span>'; });
    line.innerHTML = P('po-src on', '(' + one + ')<sup>' + n + '</sup>') + EQ(1) + P('s1', rep.join(DOT)) +
      EQ(2) + P('s2', grp.join(DOT)) + EQ(3) + P(num ? 's3' : 'po-fin s3', fin) +
      (num ? EQ(4) + P('po-fin s4', '<span class="g1">' + nvs + '</span>' + rest) : '');
    var w = T.join(''), lw = T.map(function(t){ return t + supNum(n); }).join('');
    F = [
      '(' + w + ')' + supNum(n) + ' — степінь добутку. Як його спростити?',
      'За означенням: ' + w + ' множником ' + n + (n > 4 ? ' разів.' : ' рази.'),
      'Від перестановки множників добуток не змінюється: збираємо однакові разом.',
      'Кожен множник піднесли до ' + POW_ORD[n] + ' степеня: (' + w + ')' + supNum(n) + ' = ' + lw + '.'
    ];
    if(num) F.push(num + supNum(n) + ' = ' + nvs + ' — обчислюємо число: ' + nvs + T.slice(1).map(function(t){ return t + supNum(n); }).join('') + '.');
  }
  var marks = el('div', 'hmk');
  marks.innerHTML = new Array(F.length).join('<i class="hide"></i>');
  box.appendChild(marks);
  var say = asay(box);
  var facs = $$('.po-ill .po-f', box), ilw = $('.po-ill', box);
  box.__at = -1;
  box.__paint = function(){
    var st = trStep(marks, F.length);
    if(st === box.__at) return;
    box.__at = st;
    for(var k = 1; k < F.length; k++){
      $$('.e' + k + ',.s' + k, box).forEach(function(e){ e.classList.toggle('on', st >= k); });
    }
    if(isPow){
      ilw.classList.toggle('flat', st >= 3);
      facs.forEach(function(t, i){ $('small', t).textContent = st >= 3 ? i + 1 : ''; });
    }
    say.textContent = F[st];
    fit();
  };
  box.__paint();
}
/* .powop з data-op="root" — одночлен як квадрат / куб одночлена (з 05.11.2026, 7-І алг. 29, № 409)
     <div class="powop" data-op="root" data-n="2" data-parts="121=11; a18=a9; b2=b; c4=c2"></div>
       Степінь добутку НАВПАКИ: 121a¹⁸b²c⁴ → кожен множник по черзі як квадрат
       (121 = 11², a¹⁸ = (a⁹)² — показник ділимо на 2) → 11² · (a⁹)² · b² · (c²)² → (11a⁹bc²)².
       Частини «множник=основа» через «;», до 4; число може бути −125, 0,25, 8/27;
       буква з показником — «a18». Для n = 2 останній крок — «підходить і (−…)²»;
       data-alt="no" — без нього. */
function powopRoot(box){
  var n = Math.max(2, Math.min(5, parseInt(box.dataset.n, 10) || 2));
  var G = ['g1', 'g2', 'g3', 'g4'];
  var PR = String(box.dataset.parts || '121=11; a18=a9').split(';').map(function(s){
    var q = s.split('='); return [q[0].trim(), (q[1] || '').trim()];
  }).filter(function(q){ return q[0]; }).slice(0, 4);
  function isL(t){ return /^[A-Za-zА-Яа-яІіЇїЄєҐґ]/.test(t); }
  function lexp(t){ var m = t.match(/^(.)(\d*)$/); return m ? [m[1], m[2]] : [t, '']; }
  function num(t){
    t = t.replace(/^-/, '−');
    var neg = t.charAt(0) === '−', a = neg ? t.slice(1) : t, h;
    if(a.indexOf('/') > 0){ var f = a.split('/'); h = '<span class="fr"><span class="n">' + f[0] + '</span><span class="d">' + f[1] + '</span></span>'; }
    else h = a;
    return { h: (neg ? '−' : '') + h, wrap: neg || a.indexOf('/') > 0 || a.indexOf(',') > 0, frac: a.indexOf('/') > 0 };
  }
  function mono(t){                       /* «a18» → a¹⁸, «b» → b, число → як є */
    if(!isL(t)) return num(t).h;
    var q = lexp(t); return '<i class="m">' + q[0] + '</i>' + (q[1] && q[1] !== '1' ? '<sup>' + q[1] + '</sup>' : '');
  }
  function powd(t){                       /* основа в степені n: 11², (a⁹)², b², (−5)³ */
    if(isL(t)){ var q = lexp(t); return q[1] && q[1] !== '1' ? '(' + mono(t) + ')<sup>' + n + '</sup>' : mono(t) + '<sup>' + n + '</sup>'; }
    var v = num(t); return (v.wrap ? '(' + v.h + ')' : v.h) + '<sup>' + n + '</sup>';
  }
  function P(cls, h){ return '<span class="po-p ' + cls + '">' + h + '</span>'; }
  var DOT = '<span class="po-dot">·</span>';
  var src = '', pw = '', base = '', alt = '';
  PR.forEach(function(q, k){
    src += '<span class="' + G[k] + '">' + mono(q[0]) + '</span>';
    pw += (k ? P('po-dot r' + (k + 1), '·') : '') + P('r' + (k + 1) + ' ' + G[k], powd(q[1]));
    var bh = mono(q[1]);
    base += '<span class="' + G[k] + '">' + bh + '</span>';
  });
  var K = PR.length, neg0 = /^[−-]/.test(PR[0][1]);
  var wantAlt = n % 2 === 0 && box.dataset.alt !== 'no';
  box.textContent = '';
  var line = el('div', 'po-line'); box.appendChild(line);
  line.innerHTML = P('po-src on', src) + P('po-eq e1', '=') + pw + P('po-eq e' + (K + 1), '=') +
    P('po-fin s' + (K + 1), '(' + base + ')<sup>' + n + '</sup>') +
    (wantAlt ? P('s' + (K + 2), '&nbsp;або&nbsp;(−' + base.replace(/^(<span class="g1">)−/, '$1') + ')<sup>' + n + '</sup>') : '');
  $$('.po-eq.e1', box).forEach(function(e){ e.classList.add('s1'); });
  var plain = function(t){ return t.replace(/<sup>(\d+)<\/sup>/g, function(_, d){ return supNum(d); }).replace(/<[^>]+>/g, ''); };
  var W = n === 2 ? 'квадрат' : n === 3 ? 'куб' : POW_ORD[n] + ' степінь';
  var F = [plain(src) + ' — треба записати як ' + W + ' одночлена: ( … )' + supNum(n) + '. Беремо множники по одному.'];
  PR.forEach(function(q){
    var a = plain(mono(q[0])), b = plain(mono(q[1]));
    if(isL(q[0])){
      var e0 = lexp(q[0])[1] || '1', e1 = lexp(q[1])[1] || '1';
      F.push(+e1 === 1 ? a + ' — це вже ' + b + supNum(n) + '.'
        : a + ' = (' + b + ')' + supNum(n) + ': показник ділимо на ' + n + ' — ' + e0 + ' : ' + n + ' = ' + e1 + '.');
    } else {
      var bb = plain(num(q[1]).h);
      F.push(a + ' = ' + (num(q[1]).wrap ? '(' + bb + ')' : bb) + supNum(n) + ', бо ' + new Array(n + 1).join(bb + ' · ').slice(0, -3) + ' = ' + a + '.');
    }
  });
  F.push('Однаковий показник — множники під одні дужки (степінь добутку навпаки): ' + plain(src) + ' = (' + plain(base) + ')' + supNum(n) + '.');
  if(wantAlt) F.push('У парному степені мінус зникає, тож підходить і (−' + plain(base).replace(/^−/, '') + ')' + supNum(n) + '.');
  var marks = el('div', 'hmk');
  marks.innerHTML = new Array(F.length).join('<i class="hide"></i>');
  box.appendChild(marks);
  var say = asay(box);
  box.__at = -1;
  box.__paint = function(){
    var st = trStep(marks, F.length);
    if(st === box.__at) return;
    box.__at = st;
    for(var k = 1; k < F.length; k++){
      $$('.r' + k, box).forEach(function(e){ e.classList.toggle('on', st >= k); });
      $$('.s' + k + ',.e' + k, box).forEach(function(e){ e.classList.toggle('on', st >= k); });
    }
    say.textContent = F[st];
    fit();
  };
  box.__paint();
}
/* .powop data-op="div" з m ≤ n — нульовий і відʼємний показник (з 25.11.2026, 8-К алг. 37)
     <div class="powop" data-op="div" data-base="a" data-m="3" data-n="5"></div>  → a⁻² = 1/a²
     <div class="powop" data-op="div" data-base="a" data-m="3" data-n="3"></div>  → a⁰ = 1
   Два шляхи до одного числа. Рядок 1 — дробом: зверху m множників, знизу n,
   пари скорочуються, лишається 1 (m = n) або 1/aᵏ. Рядок 2 — за правилом
   ділення степенів: показники віднімаємо, m − n = 0 чи −k. Рядок 3 — висновок,
   тобто означення: a⁰ = 1, a⁻ᵏ = 1/aᵏ. Раніше m ≤ n мовчки ставало n = m − 1. */
function powopNeg(box, B, m, n){
  var K = n - m;
  var lt = /^[A-Za-zА-Яа-яІіЇїЄєҐґ]$/.test(B);
  var bb = lt ? '<i class="m">' + B + '</i>' : B;
  function pw(e, c){ return '<span class="' + (c || '') + '">' + bb + '<sup>' + e + '</sup></span>'; }
  function fac(k, g){
    var h = '';
    for(var i = 0; i < k; i++){
      if(i) h += '<span class="po-dot">·</span>';
      h += '<span class="po-f ' + g + '"><b>' + bb + '</b><small></small></span>';
    }
    return h;
  }
  var E = K ? '−' + K : '0';
  var Es = K ? '⁻' + supNum(K) : '⁰';
  var one = K ? '<span class="po-frac"><span class="po-num">1</span><span class="po-den">' + pw(K) + '</span></span>' : '1';
  var src = pw(m, 'g1') + ' <span class="po-o">:</span> ' + pw(n, 'g2');
  box.textContent = '';
  var l1 = el('div', 'po-line'), l2 = el('div', 'po-line'), l3 = el('div', 'po-line');
  l1.innerHTML = '<span class="po-p po-src on">' + src + '</span>' +
    '<span class="po-p po-eq e1">=</span>' +
    '<span class="po-p po-exp po-frac"><span class="po-num">' + fac(m, 'g1') + '</span><span class="po-den">' + fac(n, 'g2') + '</span></span>' +
    '<span class="po-p po-eq e2">=</span>' +
    '<span class="po-p po-cr">' + one + '</span>';
  l2.innerHTML = '<span class="po-p po-src2">' + src + '</span>' +
    '<span class="po-p po-eq e3">=</span>' +
    '<span class="po-p po-res">' + bb + '<sup><span class="g1">' + m + '</span>−<span class="g2">' + n + '</span></sup></span>' +
    '<span class="po-p po-eq e4">=</span>' +
    '<span class="po-p po-fin">' + pw(E) + '</span>';
  l3.innerHTML = '<span class="po-p po-def">' + pw(E) + ' = ' + one + '</span>';
  box.appendChild(l1); box.appendChild(l2); box.appendChild(l3);
  var say = asay(box);
  var top = $$('.po-num .po-f', l1), bot = $$('.po-den .po-f', l1);
  var F = [
    {say:'Ділимо ' + B + supNum(m) + ' на ' + B + supNum(n) + (K ? ' — менший степінь на більший.' : ' — степінь на такий самий.') + ' Що вийде? Порахуємо двома способами.'},
    {exp:1, say:'Спосіб 1 — дробом: зверху ' + powWord(m) + ' ' + B + ', знизу — ' + powWord(n) + '.'},
    {exp:1, cut:1, say:'Кожне ' + B + ' зверху скорочується з одним ' + B + ' знизу. Пар — ' + m + '.'},
    {exp:1, cut:1, cr:1, say: K ? 'Зверху лишилась 1, знизу — ' + powWord(K) + ' ' + B + ': вийшло 1/' + B + supNum(K) + '.'
                                : 'Скоротилось усе — дріб дорівнює 1.'},
    {exp:1, cut:1, cr:1, res:1, say:'Спосіб 2 — за правилом ділення степенів: показники віднімаємо.'},
    {exp:1, cut:1, cr:1, res:1, fin:1, say: m + ' − ' + n + ' = ' + E + (K ? ': показник відʼємний!' : ': показник нуль!')},
    {exp:1, cut:1, cr:1, res:1, fin:1, def:1, say:'Число те саме, тож ' + B + Es + ' = ' + (K ? '1/' + B + supNum(K) : '1') + '. Так і домовились (' + B + ' ≠ 0).'}
  ];
  var marks = el('div', 'hmk');
  marks.innerHTML = new Array(F.length).join('<i class="hide"></i>');
  box.appendChild(marks);
  box.__at = -1;
  box.__paint = function(){
    var st = 0;
    $$('i.hide', marks).forEach(function(x){ if(x.classList.contains('on')) st++; });
    if(st >= F.length) st = F.length - 1;
    if(st === box.__at) return;
    box.__at = st;
    var f = F[st];
    function on(sel, v, root){ $(sel, root).classList.toggle('on', !!v); }
    on('.e1', f.exp, l1); on('.po-exp', f.exp, l1);
    bot.forEach(function(t, i){ var c = !!f.cut && i < m; t.classList.toggle('cut', c); t.style.transitionDelay = c ? (i * .25) + 's' : '0s'; });
    top.forEach(function(t, i){ t.classList.toggle('cut', !!f.cut); t.style.transitionDelay = f.cut ? (i * .25) + 's' : '0s'; });
    on('.e2', f.cr, l1); on('.po-cr', f.cr, l1);
    on('.po-src2', f.res, l2); on('.e3', f.res, l2); on('.po-res', f.res, l2);
    on('.e4', f.fin, l2); on('.po-fin', f.fin, l2);
    on('.po-def', f.def, l3);
    say.textContent = f.say;
    fit();
  };
  box.__paint();
}

$$('.powop').forEach(function(box){
  if(box.dataset.op === 'pow' || box.dataset.op === 'prod'){ powopPP(box); return; }
  if(box.dataset.op === 'root'){ powopRoot(box); return; }
  var B = (box.dataset.base || 'a').trim();
  var dv = box.dataset.op === 'div';
  var m = Math.max(1, Math.min(8, parseInt(box.dataset.m, 10) || 3));
  var n = Math.max(1, Math.min(8, parseInt(box.dataset.n, 10) || 2));
  if(dv && n >= m){ powopNeg(box, B, m, n); return; }
  if(n < 1){ n = 1; m = 2; }
  var R = dv ? m - n : m + n;
  var lt = /^[A-Za-zА-Яа-яІіЇїЄєҐґ]$/.test(B);
  var bb = lt ? '<i class="m">' + B + '</i>' : B;
  function pw(e, c){ return '<span class="' + (c || '') + '">' + bb + '<sup>' + e + '</sup></span>'; }
  function fac(k, g){
    var h = '';
    for(var i = 0; i < k; i++){
      if(i) h += '<span class="po-dot">·</span>';
      h += '<span class="po-f ' + g + '"><b>' + bb + '</b><small></small></span>';
    }
    return h;
  }
  box.textContent = '';
  var line = el('div','po-line');
  var op = dv ? ':' : '·';
  line.innerHTML =
    '<span class="po-p po-src">' + pw(m,'g1') + ' <span class="po-o">' + op + '</span> ' + pw(n,'g2') + '</span>' +
    '<span class="po-p po-eq e1">=</span>' +
    (dv
      ? '<span class="po-p po-exp po-frac"><span class="po-num">' + fac(m,'g1') + '</span><span class="po-den">' + fac(n,'g2') + '</span></span>'
      : '<span class="po-p po-exp"><span class="po-g"><span class="po-par">(</span>' + fac(m,'g1') + '<span class="po-par">)</span></span>' +
        '<span class="po-dot po-mid">·</span>' +
        '<span class="po-g po-g2"><span class="po-par">(</span>' + fac(n,'g2') + '<span class="po-par">)</span></span></span>') +
    '<span class="po-p po-eq e2">=</span>' +
    '<span class="po-p po-res">' + bb + '<sup><span class="g1">' + m + '</span>' + (dv ? '−' : '+') + '<span class="g2">' + n + '</span></sup></span>' +
    '<span class="po-p po-eq e3">=</span>' +
    '<span class="po-p po-fin">' + bb + '<sup>' + R + '</sup></span>';
  box.appendChild(line);
  var say = asay(box);
  var top = $$(dv ? '.po-num .po-f' : '.po-f', line);
  var bot = dv ? $$('.po-den .po-f', line) : [];
  var g2 = dv ? null : $('.po-g2', line);

  var F = [];
  F.push({say:'Два степені з однаковою основою ' + B + '. ' + (dv ? 'Ділимо' : 'Множимо') + ' — а що вийде? Розгорнемо кожен степінь.'});
  if(!dv){
    F.push({exp:1, one:1, say:B + supNum(m) + ' — це ' + powWord(m) + ' ' + B + '.'});
    F.push({exp:1, say:B + supNum(n) + ' — ще ' + powWord(n) + ' ' + B + '.'});
    F.push({exp:1, flat:1, say:'Дужки не потрібні — множимо підряд. Рахуємо всі множники: ' + R + '.'});
    F.push({exp:1, flat:1, res:1, say:'Множників ' + B + ' стільки, скільки було в обох степенях разом: ' + m + ' + ' + n + '.'});
    F.push({exp:1, flat:1, res:1, fin:1, say:'Основа та сама, показники ДОДАЄМО: ' + B + supNum(m) + ' · ' + B + supNum(n) + ' = ' + B + supNum(R) + '. А НЕ ' + B + supNum(m * n) + '!'});
  } else {
    F.push({exp:1, say:'Ділення запишемо дробом: зверху ' + powWord(m) + ' ' + B + ', знизу — ' + powWord(n) + '.'});
    F.push({exp:1, cut:1, say:'Кожне ' + B + ' знизу скорочується з одним ' + B + ' зверху. Пар — ' + n + '.'});
    F.push({exp:1, cut:1, res:1, say:'Зверху лишилось ' + m + ' − ' + n + ' = ' + R + (R === 1 ? ' множник.' : R < 5 ? ' множники.' : ' множників.')});
    F.push({exp:1, cut:1, res:1, fin:1, say:'Основа та сама, показники ВІДНІМАЄМО: ' + B + supNum(m) + ' : ' + B + supNum(n) + ' = ' + B + supNum(R) + '.' + (m % n ? '' : ' А НЕ ' + B + supNum(m / n) + '!')});
  }
  var marks = el('div','hmk');
  marks.innerHTML = new Array(F.length).join('<i class="hide"></i>');
  box.appendChild(marks);

  box.__at = -1;
  box.__paint = function(){
    var st = 0;
    $$('i.hide', marks).forEach(function(x){ if(x.classList.contains('on')) st++; });
    if(st >= F.length) st = F.length - 1;
    if(st === box.__at) return;
    box.__at = st;
    var f = F[st];
    $('.po-src', line).classList.add('on');
    $('.e1', line).classList.toggle('on', !!f.exp);
    $('.po-exp', line).classList.toggle('on', !!f.exp);
    if(g2){ g2.classList.toggle('off', !!f.one); $('.po-mid', line).classList.toggle('off', !!f.one); }
    line.classList.toggle('flat', !!f.flat);
    top.forEach(function(t, i){ $('small', t).textContent = f.flat ? i + 1 : ''; });
    if(dv){
      bot.forEach(function(t, i){ t.classList.toggle('cut', !!f.cut); t.style.transitionDelay = f.cut ? (i * .25) + 's' : '0s'; });
      top.forEach(function(t, i){ var c = !!f.cut && i < n; t.classList.toggle('cut', c); t.style.transitionDelay = c ? (i * .25) + 's' : '0s'; });
    }
    $('.e2', line).classList.toggle('on', !!f.res);
    $('.po-res', line).classList.toggle('on', !!f.res);
    $('.e3', line).classList.toggle('on', !!f.fin);
    $('.po-fin', line).classList.toggle('on', !!f.fin);
    say.textContent = f.say;
    fit();
  };
  box.__paint();
});

/* ─────────────────────────────────────────────────────────────────────
   C·parax · аксіома паралельності: пряма обертається навколо точки K (з 15.10.2026)
     <div class="parax"></div>   data-labels="K,b,a" — підписи точки, даної й паралельної прямої
     Пробіл: пряма через K повертається (50° → 30° → 15° → 6° → 0° → −8°);
     точка перетину X з b тікає вбік, на 6° — уже за екраном (стрілка «перетин
     далі»), на 0° спільної точки немає — a ∥ b; далі X виринає з іншого боку.
     Останній крок — знову 0°: «лише одна пряма через K паралельна b».
   <div class="parax" data-mode="prop"></div>   data-labels="a,b,c,N" (з 23.10.2026)
     Властивість паралельних: a ∥ c, b ∥ c ⇒ a ∥ b, від супротивного.
     Пробіл: три паралельні → припущення (штрихом): a і b сходяться в N →
     через N дві прямі ∥ c → суперечність з аксіомою → a і b знову ∥.
   ───────────────────────────────────────────────────────────────────── */
$$('.parax').forEach(function(box){
  if(box.dataset.mode === 'prop') return paraxProp(box);
  var L = (box.dataset.labels || 'K,b,a').split(',');
  var W = 600, H = 250, KX = 300, KY = 70, BY = 200;
  var NS = 'http://www.w3.org/2000/svg';
  box.innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="аксіома паралельності">' +
    '<line class="px-b" x1="10" y1="' + BY + '" x2="' + (W - 10) + '" y2="' + BY + '"/>' +
    '<text class="px-t" x="' + (W - 30) + '" y="' + (BY - 10) + '">' + L[1] + '</text>' +
    '<g class="px-r" style="transform-origin:' + KX + 'px ' + KY + 'px"><line x1="' + (KX - 1400) + '" y1="' + KY + '" x2="' + (KX + 1400) + '" y2="' + KY + '"/></g>' +
    '<text class="px-a" x="40" y="' + (KY - 10) + '">' + L[2] + '</text>' +
    '<circle class="px-x" r="6" cx="0" cy="' + BY + '"/>' +
    '<text class="px-xt" x="0" y="' + (BY + 30) + '">X</text>' +
    '<g class="px-far"><path d=""/><text x="0" y="' + (BY + 32) + '"></text></g>' +
    '<circle class="px-k" r="6" cx="' + KX + '" cy="' + KY + '"/>' +
    '<text class="px-t" x="' + (KX + 10) + '" y="' + (KY - 12) + '">' + L[0] + '</text>' +
    '</svg>';
  var say = asay(box);
  var A = [50, 30, 15, 6, 0, -8, 0];
  var S = [
    'Через точку ' + L[0] + ' проводимо пряму. Вона перетинає ' + L[1] + ' у точці X.',
    'Повертаємо пряму навколо ' + L[0] + ' — точка X тікає праворуч.',
    'Ще трохи — X ще далі.',
    'X уже за межею екрана. Але перетин є: пряма нескінченна, десь там вони зустрінуться.',
    'Лише в цьому положенні спільної точки немає: ' + L[2] + ' ∥ ' + L[1] + '.',
    'Повернули далі — і X виринув зліва. Знову перетин.',
    'Висновок: через точку ' + L[0] + ', що не лежить на прямій ' + L[1] + ', проходить лише ОДНА пряма, паралельна ' + L[1] + '. Це аксіома паралельності.'
  ];
  var marks = el('div','hmk');
  marks.innerHTML = new Array(A.length).join('<i class="hide"></i>');
  box.appendChild(marks);
  var r = $('.px-r', box), X = $('.px-x', box), XT = $('.px-xt', box), far = $('.px-far', box), at = $('.px-a', box);
  box.__at = -1;
  box.__paint = function(){
    var st = 0;
    $$('i.hide', marks).forEach(function(x){ if(x.classList.contains('on')) st++; });
    if(st >= A.length) st = A.length - 1;
    if(st === box.__at) return;
    box.__at = st;
    var th = A[st];
    r.style.transform = 'rotate(' + th + 'deg)';   /* центр — K, задано в CSS через transform-origin */
    var par = th === 0;
    box.classList.toggle('par', par);
    box.classList.toggle('fin', st === A.length - 1);
    at.style.opacity = par ? 1 : 0;
    var x = par ? null : KX + (BY - KY) / Math.tan(th * Math.PI / 180);   /* rotate(+θ): праворуч пряма йде вниз */
    var inside = x != null && x > 20 && x < W - 20;
    X.style.opacity = XT.style.opacity = inside ? 1 : 0;
    if(inside){ X.setAttribute('cx', x.toFixed(1)); XT.setAttribute('x', (x - 8).toFixed(1)); }
    var off = x != null && !inside;
    far.style.opacity = off ? 1 : 0;
    if(off){
      var right = x > W / 2, ex = right ? W - 18 : 18, d = right ? -1 : 1;
      $('path', far).setAttribute('d', 'M' + (ex + d * 40) + ' ' + (BY + 14) + 'H' + ex + 'm' + (d * 10) + ' -7l' + (-d * 10) + ' 7l' + (d * 10) + ' 7');
      var t = $('text', far); t.setAttribute('x', right ? W - 170 : 20); t.textContent = right ? 'X — далі →' : '← X — далі';
    }
    say.textContent = S[st];
    fit();
  };
  box.__paint();
});

function paraxProp(box){
  box.classList.add('px-prop');
  var L = (box.dataset.labels || 'a,b,c,N').split(',');
  var W = 600, H = 250, AY = 50, BY = 125, CY = 215, NX = 300, NY = 88, TH = 9;
  function line(cls, y, lab){
    return '<g class="' + cls + '" style="transform-origin:' + NX + 'px ' + y + 'px"><line x1="-600" y1="' + y + '" x2="1200" y2="' + y + '"/>' +
      '<text x="' + (W - 32) + '" y="' + (y - 10) + '">' + lab + '</text></g>';
  }
  box.innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="властивість паралельних прямих">' +
    '<line class="px-c" x1="10" y1="' + CY + '" x2="' + (W - 10) + '" y2="' + CY + '"/>' +
    '<text class="px-ct" x="' + (W - 32) + '" y="' + (CY - 10) + '">' + L[2] + '</text>' +
    line('px-l px-la', AY, L[0]) + line('px-l px-lb', BY, L[1]) +
    '<circle class="px-n" r="6" cx="' + NX + '" cy="' + NY + '"/><text class="px-nt" x="' + (NX - 8) + '" y="' + (NY - 16) + '">' + L[3] + '</text>' +
    '</svg>';
  var la = $('.px-la', box), lb = $('.px-lb', box);
  var S = [
    'Дано: ' + L[0] + ' ∥ ' + L[2] + ' і ' + L[1] + ' ∥ ' + L[2] + '. Довести: ' + L[0] + ' ∥ ' + L[1] + '.',
    'Припустимо протилежне: ' + L[0] + ' і ' + L[1] + ' не паралельні, а перетинаються в деякій точці ' + L[3] + '.',
    'Тоді через точку ' + L[3] + ' проходять дві різні прямі ' + L[0] + ' і ' + L[1] + ' — і обидві паралельні ' + L[2] + '.',
    'Але за аксіомою через ' + L[3] + ' проходить лише одна пряма, паралельна ' + L[2] + '. Суперечність — отже, ' + L[0] + ' ∥ ' + L[1] + '.'
  ];
  var say = asay(box);
  var marks = el('div','hmk');
  marks.innerHTML = new Array(S.length).join('<i class="hide"></i>');
  box.appendChild(marks);
  box.__at = -1;
  box.__paint = function(){
    var st = 0;
    $$('i.hide', marks).forEach(function(x){ if(x.classList.contains('on')) st++; });
    if(st >= S.length) st = S.length - 1;
    if(st === box.__at) return;
    box.__at = st;
    var asm = st === 1 || st === 2;
    /* припущення: обидві прямі зсуваються до N і нахиляються в різні боки */
    la.style.transform = asm ? 'translate(0px,' + (NY - AY) + 'px) rotate(' + (-TH) + 'deg)' : 'none';
    lb.style.transform = asm ? 'translate(0px,' + (NY - BY) + 'px) rotate(' + TH + 'deg)' : 'none';
    box.classList.toggle('asm', asm);
    box.classList.toggle('two', st === 2);
    box.classList.toggle('fin', st === 3);
    say.textContent = S[st];
    fit();
  };
  box.__paint();
}

/* ─────────────────────────────────────────────────────────────────────
   C·setsq · побудова паралельної прямої косинцем і лінійкою (з 15.10.2026)
     <div class="setsq"></div>   data-labels="a,b,B"
     Пробіл: дано пряму a й точку B → косинець катетом на a → лінійка до
     другого катета → косинець ковзає вздовж лінійки до B → вздовж катета
     проводимо b → інструменти прибрано: b ∥ a (обидві ⟂ краю лінійки).
   ───────────────────────────────────────────────────────────────────── */
$$('.setsq').forEach(function(box){
  var L = (box.dataset.labels || 'a,b,B').split(',');
  var AY = 200, BX = 380, BY = 92, X0 = 210, TW = 240, TH = 80;
  box.innerHTML = '<svg viewBox="0 0 600 250" role="img" aria-label="побудова паралельної прямої">' +
    '<line class="ss-a" x1="20" y1="' + AY + '" x2="580" y2="' + AY + '"/>' +
    '<text x="560" y="' + (AY - 10) + '">' + L[0] + '</text>' +
    '<line class="ss-b" x1="20" y1="' + BY + '" x2="580" y2="' + BY + '"/>' +
    '<text class="ss-bt" x="560" y="' + (BY - 10) + '">' + L[1] + '</text>' +
    '<g class="ss-ru"><rect x="' + (X0 - 26) + '" y="4" width="26" height="242"/>' +
      '<path d="M' + (X0 - 26) + ' 40h10M' + (X0 - 26) + ' 60h6M' + (X0 - 26) + ' 80h10M' + (X0 - 26) + ' 100h6M' + (X0 - 26) + ' 120h10M' + (X0 - 26) + ' 140h6M' + (X0 - 26) + ' 160h10M' + (X0 - 26) + ' 180h6M' + (X0 - 26) + ' 200h10M' + (X0 - 26) + ' 220h6"/></g>' +
    '<g class="ss-tr"><path d="M' + X0 + ' ' + AY + 'h' + TW + 'L' + X0 + ' ' + (AY - TH) + 'z"/>' +
      '<path class="ss-ra" d="M' + X0 + ' ' + (AY - 16) + 'h16v16"/></g>' +
    '<circle class="pt ss-p" r="6" cx="' + BX + '" cy="' + BY + '"/>' +
    '<text x="' + (BX + 8) + '" y="' + (BY + 30) + '">' + L[2] + '</text>' +
    '</svg>';
  var say = asay(box);
  var S = [
    'Дано пряму ' + L[0] + ' і точку ' + L[2] + ', що їй не належить. Треба провести через ' + L[2] + ' пряму, паралельну ' + L[0] + '.',
    'Прикладаємо косинець одним катетом до прямої ' + L[0] + '.',
    'До другого катета щільно прикладаємо лінійку. Лінійку далі тримаємо нерухомо!',
    'Косинець ковзає вздовж лінійки — доки катет не дійде до точки ' + L[2] + '.',
    'Вздовж катета проводимо пряму ' + L[1] + ' через точку ' + L[2] + '.',
    'Прибираємо інструменти: ' + L[1] + ' ∥ ' + L[0] + '. Чому? Обидві прямі перпендикулярні до краю лінійки.'
  ];
  var marks = el('div','hmk');
  marks.innerHTML = new Array(S.length).join('<i class="hide"></i>');
  box.appendChild(marks);
  var tr = $('.ss-tr', box), ru = $('.ss-ru', box);
  box.__at = -1;
  box.__paint = function(){
    var st = 0;
    $$('i.hide', marks).forEach(function(x){ if(x.classList.contains('on')) st++; });
    if(st >= S.length) st = S.length - 1;
    if(st === box.__at) return;
    box.__at = st;
    tr.style.opacity = st >= 1 && st <= 4 ? 1 : 0;
    ru.style.opacity = st >= 2 && st <= 4 ? 1 : 0;
    tr.style.transform = 'translateY(' + (st >= 3 ? BY - AY : 0) + 'px)';
    box.classList.toggle('drawn', st >= 4);
    box.classList.toggle('fin', st >= 5);
    say.textContent = S[st];
    fit();
  };
  box.__paint();
});

/* ─────────────────────────────────────────────────────────────────────
   C·transv · кути при перетині двох прямих січною; ознака паралельності (з 21.10.2026)
     <div class="transv"></div>                       data-mode="names" (типово)
       Пробіл: прямі a, b і січна c → вісім кутів з номерами (як мал. 9.1
       Істера: 1–4 при M, 5–8 при N) → внутрішні (смуга між a і b) →
       внутрішні односторонні 4 і 5, 3 і 6 → внутрішні різносторонні 4 і 6,
       3 і 5 → відповідні 1 і 5, 2 і 6, 3 і 7, 4 і 8: хрест кутів при M
       зʼїжджає по січній і лягає на хрест при N.
     <div class="transv" data-mode="turn" data-phi="60" data-turn="35,20,8,0,-10,0"></div>
       ∠1 при a стоїть (φ), пряма b обертається навколо N на кути data-turn
       (нахил b, градуси); ∠2 біжить, точка перетину X тікає за екран; лише
       коли ∠2 = ∠1, перетину немає. Останній 0 — висновок «ознака».
     <div class="transv" data-mode="proof" data-phi="60"></div>
       Доведення від супротивного (мал. 9.2–9.4): припускаємо перетин у F →
       кут α при M переїжджає по січній у N → промені NF і NF₁ різні, а кути
       з NM обидва α — суперечність → a ∥ b.
     З 23.10.2026 — властивості кутів при паралельних прямих (§ 10):
     <div class="transv" data-mode="conv" data-phi="60"></div>
       Обернена до ознаки, від супротивного: a ∥ b, ∠1 і ∠2 відповідні →
       припущення ∠1 ≠ ∠2 (a нахилена, штрихом) → MB₁ під кутом ∠2 →
       MB₁ ∥ b за ознакою → дві паралельні b через M → a лягає на MB₁.
     <div class="transv" data-mode="cons"></div>
       Наслідки: ∠4 = ∠6 (∠2 відповідний до ∠6 їде по січній, ∠2 і ∠4
       вертикальні) → ∠4 + ∠5 = 180° (∠5 і ∠6 суміжні, ∠6 = ∠4).
     <div class="transv" data-mode="vals" data-given="2" data-val="140"></div>
       Один кут відомий → вертикальний → суміжні → хрест їде на другу точку;
       під кресленням рядок ∠1 … ∠8 заповнюється. Креслення будується під
       даний кут (data-phi не потрібен).
     data-labels="a,b,c,M,N" — підписи прямих і точок.
   ───────────────────────────────────────────────────────────────────── */
$$('.transv').forEach(function(box){
  var mode = box.dataset.mode || 'names';
  box.classList.add('tv-' + mode);
  var L = (box.dataset.labels || 'a,b,c,M,N').split(',');
  var phi = parseFloat(box.dataset.phi) || 62;
  /* vals: креслення під даний кут — ∠2, ∠4, ∠6, ∠8 дорівнюють φ, решта 180° − φ */
  if(mode === 'vals' && !box.dataset.phi && box.dataset.val){
    var gv0 = parseFloat(box.dataset.val);
    phi = (parseInt(box.dataset.given, 10) || 2) % 2 ? 180 - gv0 : gv0;
  }
  var W = 600, H = 250, AY = 70, BY = 185, R = Math.PI / 180;
  var sh = (BY - AY) / Math.tan(phi * R);
  var MX = 300 + sh / 2, NX = 300 - sh / 2;
  function f(n){ return (+n).toFixed(1); }
  function P(x, y, t, r){ return [x + r * Math.cos(t * R), y - r * Math.sin(t * R)]; }
  function seg(x, y, t, r){ var a = P(x, y, t, r), b = P(x, y, t + 180, r); return 'M' + f(a[0]) + ' ' + f(a[1]) + 'L' + f(b[0]) + ' ' + f(b[1]); }
  /* сектор і дуга від t1 до t2 проти годинникової (математично; на екрані теж) */
  function arcd(x, y, t1, t2, r){
    var a = P(x, y, t1, r), b = P(x, y, t2, r);
    return 'M' + f(a[0]) + ' ' + f(a[1]) + 'A' + r + ' ' + r + ' 0 ' + ((t2 - t1) > 180 ? 1 : 0) + ' 0 ' + f(b[0]) + ' ' + f(b[1]);
  }
  function wedge(x, y, t1, t2, r){ return 'M' + f(x) + ' ' + f(y) + 'L' + arcd(x, y, t1, t2, r).slice(1) + 'Z'; }
  /* чотири кути при вершині: пряма з напрямком β, січна вгору φ */
  function quad(b){ return { UR: [b, phi], UL: [phi, b + 180], LL: [b + 180, phi + 180], LR: [phi + 180, b + 360] }; }
  function txt(x, y, s, c){ return '<text' + (c ? ' class="' + c + '"' : '') + ' x="' + f(x) + '" y="' + f(y) + '">' + s + '</text>'; }
  var cTop = P(NX, BY, phi, 250);
  var base = '<path class="tv-c" d="' + seg(NX, BY, phi, 330) + '"/>' + txt(cTop[0] + 10, Math.max(22, cTop[1] + 28), L[2]) +
             '<path class="tv-a" d="M10 ' + AY + 'H' + (W - 10) + '"/>' + txt(W - 32, AY - 10, L[0]);
  var pts = '<circle class="tv-pt" r="5" cx="' + f(MX) + '" cy="' + AY + '"/><circle class="tv-pt" r="5" cx="' + f(NX) + '" cy="' + BY + '"/>';
  var say, S = [], paint;

  /* вісім кутів з номерами (мал. 9.1 Істера: 1–4 при M, 5–8 при N); gv — вершина,
     чий хрест кутів може їхати по січній (tv-gh), gc — класи його клинів */
  var POS = { M: [MX, AY], N: [NX, BY] }, Q = quad(0);
  var NUM = [['M','UL',1],['M','UR',2],['M','LR',3],['M','LL',4],['N','UL',5],['N','UR',6],['N','LR',7],['N','LL',8]];
  function eight(label, gv, gc){
    var w = '', n = '', gh = '';
    NUM.forEach(function(q){
      var v = POS[q[0]], t = Q[q[1]], mid = (t[0] + t[1]) / 2, p = P(v[0], v[1], mid, 40);
      w += '<path class="tv-w" data-k="' + q[2] + '" d="' + wedge(v[0], v[1], t[0], t[1], 28) + '"/>';
      n += txt(p[0] - 6, p[1] + 7, q[2], 'tv-n');
      if(q[0] === gv) gh += '<path class="tv-w ' + gc(q[2]) + '" d="' + wedge(v[0], v[1], t[0], t[1], 28) + '"/>';
    });
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + label + '">' +
      '<rect class="tv-band" x="0" y="' + AY + '" width="' + W + '" height="' + (BY - AY) + '"/>' + w +
      '<g class="tv-gh">' + gh + '</g>' + base +
      '<path class="tv-b" d="M10 ' + BY + 'H' + (W - 10) + '"/>' + txt(W - 32, BY - 10, L[1]) + pts + n + '</svg>';
  }
  function hl(cm){
    $$('svg > .tv-w', box).forEach(function(p){
      p.setAttribute('class', 'tv-w' + (cm[p.dataset.k] ? ' w' + cm[p.dataset.k] : ''));
    });
  }
  function slide(ghost, on, from, to){
    ghost.style.opacity = on ? 1 : 0;
    ghost.style.transform = on ? 'translate(' + f(POS[to][0] - POS[from][0]) + 'px,' + (POS[to][1] - POS[from][1]) + 'px)' : 'none';
  }

  if(mode === 'names'){
    box.innerHTML = eight('кути при перетині двох прямих січною', 'M', function(k){ return 'w' + k; });
    var ST = [
      [{}, 'Пряма ' + L[2] + ' перетинає прямі ' + L[0] + ' і ' + L[1] + ' у двох точках. Таку пряму називають січною для ' + L[0] + ' і ' + L[1] + '.'],
      [{}, 'Утворилось вісім кутів: 1, 2, 3, 4 — при першій точці, 5, 6, 7, 8 — при другій.'],
      [{3:2, 4:2, 5:2, 6:2}, 'Смуга між прямими ' + L[0] + ' і ' + L[1] + ' — «всередині». Кути 3, 4, 5, 6 лежать у ній — це внутрішні кути.'],
      [{4:1, 5:1, 3:2, 6:2}, 'Внутрішні односторонні — обидва всередині й з одного боку від січної: 4 і 5; 3 і 6.'],
      [{4:1, 6:1, 3:2, 5:2}, 'Внутрішні різносторонні — обидва всередині, але з різних боків від січної: 4 і 6; 3 і 5.'],
      [{1:1, 5:1, 2:2, 6:2, 3:3, 7:3, 4:4, 8:4}, 'Відповідні — однаково розміщені при своїх точках. Хрест з кутами 1–4 зʼїжджає по січній — і лягає на 5–8: 1 і 5; 2 і 6; 3 і 7; 4 і 8.']
    ];
    S = ST;
    var band = $('.tv-band', box), ghost = $('.tv-gh', box);
    paint = function(st){
      hl(ST[st][0]);
      box.classList.toggle('nums', st >= 1);
      band.style.opacity = st === 2 ? 1 : 0;
      slide(ghost, st === 5, 'M', 'N');
      say.textContent = ST[st][1];
    };
  }

  else if(mode === 'cons'){
    /* наслідки з теореми про відповідні кути: ∠4 = ∠6 (через ∠2), ∠4 + ∠5 = 180° (через ∠6) */
    box.innerHTML = eight('наслідки: внутрішні різносторонні й односторонні кути при паралельних прямих', 'M', function(k){ return k === 2 ? 'w1' : 'tv-no'; });
    box.classList.add('nums');
    var CS = [
      [{4:1, 6:1}, 0, L[0] + ' ∥ ' + L[1] + '. Кути 4 і 6 — внутрішні різносторонні. Чи рівні вони?'],
      [{2:1, 6:1}, 1, '∠2 і ∠6 — відповідні. ' + L[0] + ' ∥ ' + L[1] + ', тому ∠2 = ∠6: кут 2 зʼїжджає по січній і лягає на кут 6.'],
      [{2:1, 4:1}, 0, '∠2 і ∠4 — вертикальні, тому ∠4 = ∠2.'],
      [{4:1, 6:1}, 0, 'Отже, ∠4 = ∠6: внутрішні різносторонні кути рівні.'],
      [{4:2, 5:2}, 0, 'Кути 4 і 5 — внутрішні односторонні. Чому дорівнює їх сума?'],
      [{5:2, 6:1}, 0, '∠5 і ∠6 — суміжні: ∠5 + ∠6 = 180°.'],
      [{4:1, 5:2}, 0, 'А ∠6 = ∠4 (щойно довели). Тому ∠4 + ∠5 = 180°: сума внутрішніх односторонніх — 180°.']
    ];
    S = CS;
    var cg = $('.tv-gh', box);
    paint = function(st){
      hl(CS[st][0]);
      slide(cg, !!CS[st][1], 'M', 'N');
      box.classList.toggle('fin', st === CS.length - 1);
      say.textContent = CS[st][2];
    };
  }

  else if(mode === 'vals'){
    /* один кут відомий → решта сім: вертикальний, суміжні, хрест їде на другу вершину */
    var gk = parseInt(box.dataset.given, 10) || 2, gvv = parseFloat(box.dataset.val) || phi;
    var acute = { 2:1, 4:1, 6:1, 8:1 };   /* UR і LL при кожній вершині — це φ */
    var u = 180 - gvv, vOf = function(k){ return acute[k] === acute[gk] ? gvv : u; };
    var GV = gk <= 4 ? 'M' : 'N', OV = GV === 'M' ? 'N' : 'M', off = GV === 'M' ? 0 : 4;
    var vert = { 1:3, 2:4, 3:1, 4:2 }, rel = (gk - 1) % 4 + 1, vk = vert[rel] + off;
    var adj = [1, 2, 3, 4].filter(function(k){ return k !== rel && k !== vert[rel]; }).map(function(k){ return k + off; });
    var cls = function(k){ return vOf(k) === gvv ? 'w1' : 'w2'; };
    box.innerHTML = eight('за одним кутом знайти решту сім', GV, cls);
    box.classList.add('nums');
    var vals = el('div', 'tv-vals');
    for(var k = 1; k <= 8; k++) vals.innerHTML += '<span data-k="' + k + '">∠' + k + ' = <b>?</b></span>';
    box.appendChild(vals);
    var known = [[gk], [gk, vk], [gk, vk].concat(adj), [1, 2, 3, 4, 5, 6, 7, 8], [1, 2, 3, 4, 5, 6, 7, 8]];
    S = [
      'Відомо: ∠' + gk + ' = ' + gvv + '°.',
      '∠' + vk + ' — вертикальний до ∠' + gk + ', тому ∠' + vk + ' = ' + gvv + '°.',
      '∠' + adj[0] + ' і ∠' + adj[1] + ' — суміжні з ∠' + gk + ': 180° − ' + gvv + '° = ' + u + '°.',
      L[0] + ' ∥ ' + L[1] + ': відповідні кути рівні — хрест кутів зʼїжджає по січній на другу точку.',
      'Чотири кути по ' + gvv + '° і чотири по ' + u + '°.'
    ];
    var vg = $('.tv-gh', box);
    paint = function(st){
      var kn = {};
      known[st].forEach(function(k){ kn[k] = 1; });
      var cm = {};
      for(var k = 1; k <= 8; k++) if(kn[k]) cm[k] = cls(k) === 'w1' ? 1 : 2;
      hl(cm);
      $$('span', vals).forEach(function(s){
        var k = +s.dataset.k, on = !!kn[k];
        s.classList.toggle('on', on);
        $('b', s).textContent = on ? vOf(k) + '°' : '?';
      });
      slide(vg, st === 3, GV, OV);
      box.classList.toggle('fin', st === 4);
      say.textContent = S[st];
    };
  }

  else if(mode === 'conv'){
    /* теорема про відповідні кути (обернена до ознаки), від супротивного:
       припущення — a нахилена (штрихом), MB₁ під кутом ∠2 → MB₁ ∥ b → дві паралельні через M */
    var TB = 13, rb1 = P(MX, AY, 0, 230);
    box.innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="властивість відповідних кутів при паралельних прямих">' +
      '<path class="tv-c" d="' + seg(NX, BY, phi, 330) + '"/>' + txt(cTop[0] + 10, Math.max(22, cTop[1] + 28), L[2]) +
      '<path class="tv-b tv-b0" d="M10 ' + BY + 'H' + (W - 10) + '"/><text class="tv-bt0" x="' + (W - 32) + '" y="' + (BY - 10) + '">' + L[1] + '</text>' +
      '<path class="tv-arc tv-arc2" d="' + arcd(NX, BY, 0, phi, 30) + '"/>' + txt(P(NX, BY, phi / 2, 46)[0] - 6, P(NX, BY, phi / 2, 46)[1] + 8, '2', 'tv-n tv-al2') +
      '<g class="tv-m1"><path class="tv-ray" d="M' + f(MX - 230) + ' ' + AY + 'L' + f(rb1[0]) + ' ' + AY + '"/>' +
        '<path class="tv-arc tv-arcm" d="' + arcd(MX, AY, 0, phi, 46) + '"/>' + txt(rb1[0] - 18, AY + 28, 'B₁', 'tv-f1') + '</g>' +
      '<path class="tv-am" d=""/><text class="tv-amt" x="0" y="0">' + L[0] + '</text>' +
      '<path class="tv-arc tv-arc1" d=""/><text class="tv-n tv-al" x="0" y="0">1</text>' +
      pts + txt(MX - 34, AY - 12, L[3]) + txt(NX - 36, BY + 26, L[4]) + '</svg>';
    var am = $('.tv-am', box), amt = $('.tv-amt', box), a1 = $('.tv-arc1', box), l1 = $('.tv-al', box);
    var drawA = function(b){
      am.setAttribute('d', seg(MX, AY, b, 900));
      var e = P(MX, AY, b, 205); amt.setAttribute('x', f(e[0])); amt.setAttribute('y', f(e[1] - 12));
      a1.setAttribute('d', arcd(MX, AY, b, phi, 30));
      var m = P(MX, AY, (b + phi) / 2, 50); l1.setAttribute('x', f(m[0] - 6)); l1.setAttribute('y', f(m[1] + 8));
    };
    var BT = [0, TB, TB, TB, 0];
    S = [
      'Дано: ' + L[0] + ' ∥ ' + L[1] + ', ' + L[2] + ' — січна. ∠1 і ∠2 — відповідні. Довести: ∠1 = ∠2.',
      'Припустимо протилежне: ∠1 ≠ ∠2. Малюємо так, ніби ' + L[0] + ' йде під іншим кутом (штрихом).',
      'Проведемо через ' + L[3] + ' пряму ' + L[3] + 'B₁ так, щоб відповідний кут дорівнював ∠2.',
      'За ознакою ' + L[3] + 'B₁ ∥ ' + L[1] + '. А за умовою ще й ' + L[0] + ' ∥ ' + L[1] + '. Через ' + L[3] + ' — дві прямі, паралельні ' + L[1] + '!',
      'Це суперечить аксіомі паралельності: така пряма лише одна. Отже, ' + L[0] + ' збігається з ' + L[3] + 'B₁, і ∠1 = ∠2.'
    ];
    var pb = 0;
    drawA(0);
    paint = function(st){
      atween(box, pb, BT[st], 800, drawA); pb = BT[st];
      box.classList.toggle('asm', st >= 1 && st <= 3);
      box.classList.toggle('mb', st >= 2 && st <= 3);
      box.classList.toggle('two', st === 3);
      box.classList.toggle('fin', st === 4);
      say.textContent = S[st];
    };
  }

  else if(mode === 'turn'){
    var T = (box.dataset.turn || '35,20,8,0,-10,0').split(',').map(parseFloat);
    box.innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="ознака паралельності: пряма b обертається">' + base +
      '<path class="tv-arc" d="' + arcd(MX, AY, 0, phi, 30) + '"/>' + txt(MX + 34, AY - 12, '1', 'tv-n tv-al') +
      '<path class="tv-b" d=""/><text class="tv-bt" x="0" y="0">' + L[1] + '</text>' +
      '<path class="tv-arc tv-arc2" d=""/><text class="tv-n tv-al2" x="0" y="0">2</text>' +
      '<circle class="tv-x" r="6" cx="0" cy="' + AY + '"/><text class="tv-xt" x="0" y="' + (AY - 14) + '">X</text>' +
      '<g class="tv-far"><path d=""/><text x="0" y="' + (AY + 34) + '"></text></g>' +
      pts + txt(MX - 34, AY + 28, L[3]) + txt(NX - 36, BY + 26, L[4]) +
      '<text class="tv-cnt" x="14" y="28"></text></svg>';
    var bl = $('.tv-b', box), bt = $('.tv-bt', box), a2 = $('.tv-arc2', box), l2 = $('.tv-al2', box),
        X = $('.tv-x', box), XT = $('.tv-xt', box), far = $('.tv-far', box), cnt = $('.tv-cnt', box);
    var draw = function(b){
      bl.setAttribute('d', seg(NX, BY, b, 900));
      var e = P(NX, BY, b, 268); bt.setAttribute('x', f(e[0])); bt.setAttribute('y', f(e[1] + (b > 0 ? 26 : -10)));
      a2.setAttribute('d', arcd(NX, BY, b, phi, 30));
      var m = P(NX, BY, (b + phi) / 2, 46); l2.setAttribute('x', f(m[0] - 6)); l2.setAttribute('y', f(m[1] + 8));
      var x = Math.abs(b) < 0.3 ? null : NX + (BY - AY) / Math.tan(b * R);
      var inside = x != null && x > 20 && x < W - 20;
      X.style.opacity = XT.style.opacity = inside ? 1 : 0;
      if(inside){ X.setAttribute('cx', f(x)); XT.setAttribute('x', f(x - 8)); }
      var off = x != null && !inside;
      far.style.opacity = off ? 1 : 0;
      if(off){
        var right = x > W / 2, ex = right ? W - 18 : 18, d = right ? -1 : 1;
        $('path', far).setAttribute('d', 'M' + (ex + d * 40) + ' ' + (AY + 46) + 'H' + ex + 'm' + (d * 10) + ' -7l' + (-d * 10) + ' 7l' + (d * 10) + ' 7');
        var t = $('text', far); t.setAttribute('x', right ? W - 170 : 20); t.textContent = right ? 'X — далі →' : '← X — далі';
      }
      cnt.textContent = '∠1 = ' + phi + '°    ∠2 = ' + Math.round(phi - b) + '°';
    };
    T.forEach(function(b, i){
      var v = Math.round(phi - b), was0 = T.slice(0, i).indexOf(0) >= 0;
      if(i === T.length - 1 && b === 0 && was0) S.push('Висновок: якщо при перетині двох прямих січною відповідні кути рівні, то прямі паралельні. Це ознака паралельності прямих.');
      else if(b === 0) S.push('∠2 = ∠1 = ' + phi + '°. Лише в цьому положенні спільної точки немає: ' + L[0] + ' ∥ ' + L[1] + '.');
      else if(i === 0) S.push('Відповідні кути 1 і 2 різні: ' + phi + '° і ' + v + '°. Прямі ' + L[0] + ' і ' + L[1] + ' перетинаються в точці X.');
      else if(was0) S.push('∠2 = ' + v + '° — уже ' + (v > phi ? 'більший' : 'менший') + ' за ∠1. X виринула з іншого боку: знову перетин.');
      else S.push('Повертаємо ' + L[1] + ': ∠2 = ' + v + '° — ближче до ∠1. Точка X тікає далі.');
    });
    var prev = T[0];
    draw(prev);
    paint = function(st){
      var b = T[st];
      atween(box, prev, b, 800, draw); prev = b;
      box.classList.toggle('par', b === 0);
      box.classList.toggle('fin', st === T.length - 1);
      say.textContent = S[st];
    };
  }

  else {   /* proof */
    var FX = W - 40, g = Math.atan2(BY - AY, FX - NX) / R, rb = P(MX, AY, 0, 200);
    box.innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="доведення ознаки паралельності від супротивного">' + base +
      '<path class="tv-b tv-b0" d="M10 ' + BY + 'H' + (W - 10) + '"/><text class="tv-bt0" x="' + (W - 32) + '" y="' + (BY - 10) + '">' + L[1] + '</text>' +
      '<path class="tv-arc" d="' + arcd(MX, AY, 0, phi, 30) + '"/>' + txt(MX + 36, AY - 10, 'α', 'tv-al') +
      '<g class="tv-g0"><path class="tv-arc tv-arc2" d="' + arcd(NX, BY, 0, phi, 30) + '"/>' + txt(NX + 36, BY - 10, 'α', 'tv-al2') + '</g>' +
      '<g class="tv-fg"><path class="tv-f" d="M' + f(P(NX, BY, g + 180, 80)[0]) + ' ' + f(P(NX, BY, g + 180, 80)[1]) + 'L' + FX + ' ' + AY + '"/>' +
        '<circle class="tv-x" r="6" cx="' + FX + '" cy="' + AY + '"/>' + txt(FX + 4, AY - 12, 'F', 'tv-xt') +
        '<path class="tv-arc tv-arcf" d="' + arcd(NX, BY, g, phi, 44) + '"/>' + txt(P(NX, BY, (g + phi) / 2, 58)[0], P(NX, BY, (g + phi) / 2, 58)[1] + 6, 'α', 'tv-alf') + '</g>' +
      '<g class="tv-cp"><path class="tv-arc" d="' + arcd(MX, AY, 0, phi, 30) + '"/><path class="tv-ray" d="M' + f(MX) + ' ' + AY + 'L' + f(rb[0]) + ' ' + AY + '"/>' +
        txt(rb[0] - 10, AY + 26, 'F₁', 'tv-f1') + '</g>' +
      pts + txt(MX - 34, AY - 10, L[3]) + txt(NX - 36, BY + 26, L[4]) + '</svg>';
    S = [
      'Дано: при перетині прямих ' + L[0] + ' і ' + L[1] + ' січною ' + L[2] + ' відповідні кути рівні — обидва α. Довести: ' + L[0] + ' ∥ ' + L[1] + '.',
      'Припустимо протилежне: ' + L[0] + ' і ' + L[1] + ' не паралельні, а перетинаються в деякій точці F. Тоді ∠' + L[3] + L[4] + 'F = α.',
      'Не змінюючи міри, переносимо кут α при ' + L[3] + ' по січній — так, щоб точка ' + L[3] + ' потрапила в ' + L[4] + '. Його сторона стала променем ' + L[4] + 'F₁.',
      'Тепер при ' + L[4] + ' два кути з променем ' + L[4] + L[3] + ': ∠' + L[3] + L[4] + 'F = α і ∠' + L[3] + L[4] + 'F₁ = α. Промені ' + L[4] + 'F і ' + L[4] + 'F₁ різні, а кути — рівні?',
      'Так не буває: від променя ' + L[4] + L[3] + ' в один бік можна відкласти лише один кут α. Суперечність — отже, припущення хибне: ' + L[0] + ' ∥ ' + L[1] + '.'
    ];
    var cp = $('.tv-cp', box);
    paint = function(st){
      box.classList.toggle('asm', st >= 1 && st <= 3);
      box.classList.toggle('two', st === 3);
      box.classList.toggle('fin', st === 4);
      cp.style.opacity = st >= 2 && st <= 3 ? 1 : 0;
      cp.style.transform = st >= 2 ? 'translate(' + f(NX - MX) + 'px,' + (BY - AY) + 'px)' : 'none';
      say.textContent = S[st];
    };
  }

  say = asay(box);   /* після innerHTML — інакше розмітка режиму його стирає */
  var marks = el('div','hmk');
  marks.innerHTML = new Array(S.length).join('<i class="hide"></i>');
  box.appendChild(marks);
  box.__at = -1;
  box.__paint = function(){
    var st = 0;
    $$('i.hide', marks).forEach(function(x){ if(x.classList.contains('on')) st++; });
    if(st >= S.length) st = S.length - 1;
    if(st === box.__at) return;
    box.__at = st;
    paint(st);
    fit();
  };
  box.__paint();
});

/* ─────────────────────────────────────────────────────────────────────
   C39 · .sqcube — звідки «квадрат» і «куб» числа
     <div class="sqcube" data-sq="4" data-cu="3"></div>
     data-sq — сторона квадрата з клітинок (2…8): пробіл — ряд клітинок,
     у кінці 4 · 4 = 4² = 16. data-cu — ребро куба з кубиків (2…5):
     пробіл — шар кубиків, у кінці 3 · 3 · 3 = 3³ = 27. Можна одне з двох;
     обидва — стоять поруч, спершу квадрат, потім куб.
   ───────────────────────────────────────────────────────────────────── */
$$('.sqcube').forEach(function(box){
  var NS = 'http://www.w3.org/2000/svg';
  var a = parseInt(box.dataset.sq, 10), c = parseInt(box.dataset.cu, 10);
  a = a ? Math.max(2, Math.min(8, a)) : 0;
  c = c ? Math.max(2, Math.min(5, c)) : 0;
  if(!a && !c) a = 4;
  box.textContent = '';
  var parts = el('div','sc-parts'); box.appendChild(parts);
  function svg(w, h){
    var s = D.createElementNS(NS, 'svg');
    s.setAttribute('viewBox', w.join(' '));
    s.setAttribute('aria-hidden', 'true');
    return s;
  }
  function node(t, at, par){
    var e = D.createElementNS(NS, t);
    for(var k in at) e.setAttribute(k, at[k]);
    par.appendChild(e);
    return e;
  }
  function pts(arr){ return arr.map(function(p){ return p[0].toFixed(2) + ',' + p[1].toFixed(2); }).join(' '); }

  var F = [], sqCells = [], cuCubes = [], sqF, cuF;
  if(a){
    var pa = el('div','sc-part'), U = 10, m = 9;
    var sv = svg([-m, -2, a * U + m + 2, a * U + m + 2]);
    for(var r = 0; r < a; r++) for(var q = 0; q < a; q++){
      var cell = node('rect', {x:q * U + 0.6, y:r * U + 0.6, width:U - 1.2, height:U - 1.2, rx:1.4, 'class':'c'}, sv);
      cell.__row = r; sqCells.push(cell);
    }
    node('rect', {x:0, y:0, width:a * U, height:a * U, 'class':'fr'}, sv);
    var t1 = node('text', {x:a * U / 2, y:a * U + 7, 'class':'lb'}, sv); t1.textContent = a;
    var t2 = node('text', {x:-4.5, y:a * U / 2 + 2, 'class':'lb'}, sv); t2.textContent = a;
    pa.appendChild(sv);
    sqF = el('div','sc-f'); pa.appendChild(sqF);
    parts.appendChild(pa);
    F.push({sq:0, cu:0, say:'Квадрат зі стороною ' + a + '. Пробіл — заповнюємо клітинками ряд за рядом.'});
    for(var k = 1; k <= a; k++) F.push({sq:k, cu:0, say:'Рядів: ' + k + ', у кожному ' + a + '. Клітинок: ' + a + ' · ' + k + ' = ' + (a * k) + '.'});
    F.push({sq:a + 1, cu:0, say:'Клітинок у квадраті ' + a + ' · ' + a + '. Тому ' + a + '² кажуть «' + a + ' у квадраті» — квадрат числа ' + a + '.'});
  }
  if(c){
    var pc = el('div','sc-part'), cs = 10 * Math.cos(Math.PI / 6), sn = 5, H = 10;
    var P = function(x, y, z){ return [(x - y) * cs, (x + y) * sn - z * H]; };
    var sv2 = svg([-c * cs - 4, -c * H - 4, 2 * c * cs + 18, 2 * c * H + 14]);
    /* силует цілого куба — блідо, щоб було видно, куди ростемо */
    node('polygon', {points: pts([P(0,0,c), P(c,0,c), P(c,0,0), P(c,c,0), P(0,c,0), P(0,c,c)]), 'class':'gh'}, sv2);
    var list = [];
    for(var z = 0; z < c; z++) for(var y = 0; y < c; y++) for(var x = 0; x < c; x++) list.push([x, y, z]);
    list.sort(function(p1, p2){ return (p1[0] + p1[1] + p1[2]) - (p2[0] + p2[1] + p2[2]) || p1[2] - p2[2]; });
    list.forEach(function(p){
      var x = p[0], y = p[1], z = p[2];
      var g = node('g', {'class':'cb'}, sv2);
      node('polygon', {points: pts([P(x,y,z+1), P(x+1,y,z+1), P(x+1,y+1,z+1), P(x,y+1,z+1)]), 'class':'t'}, g);
      node('polygon', {points: pts([P(x+1,y,z), P(x+1,y+1,z), P(x+1,y+1,z+1), P(x+1,y,z+1)]), 'class':'r'}, g);
      node('polygon', {points: pts([P(x,y+1,z), P(x+1,y+1,z), P(x+1,y+1,z+1), P(x,y+1,z+1)]), 'class':'l'}, g);
      g.__z = z; cuCubes.push(g);
    });
    var e1 = P(c / 2, c, 0), e2 = P(c, c / 2, 0), e3 = P(c, 0, c / 2);
    var l1 = node('text', {x:e1[0] - 4, y:e1[1] + 7, 'class':'lb'}, sv2); l1.textContent = c;
    var l2 = node('text', {x:e2[0] + 4, y:e2[1] + 7, 'class':'lb'}, sv2); l2.textContent = c;
    var l3 = node('text', {x:e3[0] + 6, y:e3[1] + 2, 'class':'lb'}, sv2); l3.textContent = c;
    pc.appendChild(sv2);
    cuF = el('div','sc-f'); pc.appendChild(cuF);
    parts.appendChild(pc);
    var base = a ? a + 1 : 0;
    F.push({sq:base, cu:0, say:'Куб із ребром ' + c + '. Пробіл — кладемо кубики шар за шаром.'});
    for(var w = 1; w <= c; w++) F.push({sq:base, cu:w, say:'Шарів: ' + w + ', у кожному ' + c + ' · ' + c + ' = ' + (c * c) + '. Кубиків: ' + (c * c * w) + '.'});
    F.push({sq:base, cu:c + 1, say:'Кубиків ' + c + ' · ' + c + ' · ' + c + '. Тому ' + c + '³ кажуть «' + c + ' у кубі» — куб числа ' + c + '.'});
  }
  var say = asay(box);
  var marks = el('div','hmk');
  marks.innerHTML = new Array(F.length).join('<i class="hide"></i>');
  box.appendChild(marks);

  box.__at = -1;
  box.__paint = function(){
    var st = 0;
    $$('i.hide', marks).forEach(function(x){ if(x.classList.contains('on')) st++; });
    if(st >= F.length) st = F.length - 1;
    if(st === box.__at) return;
    box.__at = st;
    var f = F[st];
    sqCells.forEach(function(e){
      e.classList.toggle('on', e.__row < f.sq);
      e.classList.toggle('now', e.__row === f.sq - 1 && f.sq <= a);
    });
    cuCubes.forEach(function(g){
      g.classList.toggle('on', g.__z < f.cu);
      g.classList.toggle('now', g.__z === f.cu - 1 && f.cu <= c);
    });
    if(sqF) sqF.innerHTML = f.sq > a ? a + ' · ' + a + ' = <b>' + a + '²</b> = ' + (a * a)
                         : f.sq ? a + ' · ' + f.sq + ' = ' + (a * f.sq) : '&nbsp;';
    if(cuF) cuF.innerHTML = f.cu > c ? c + ' · ' + c + ' · ' + c + ' = <b>' + c + '³</b> = ' + (c * c * c)
                         : f.cu ? c + ' · ' + c + ' · ' + f.cu + ' = ' + (c * c * f.cu) : '&nbsp;';
    say.textContent = f.say;
    fit();
  };
  box.__paint();
});

/* ─────────────────────────────────────────────────────────────────────
   Трапеція — спільне для C40–C42: SVG-вузли й дуги кутів.
   Кути — у градусах «як у математиці» (вісь y угору); у SVG y униз,
   тому дуга проти годинникової стрілки — sweep-flag 0.
   ───────────────────────────────────────────────────────────────────── */
function trSvg(box, vb, label){
  var NS = 'http://www.w3.org/2000/svg';
  var s = D.createElementNS(NS, 'svg');
  s.setAttribute('viewBox', vb); s.setAttribute('role', 'img');
  s.setAttribute('aria-label', label);
  var w = el('div', 'tr-svg'); w.appendChild(s); box.appendChild(w);
  s.__n = function(t, at){
    var e = D.createElementNS(NS, t);
    for(var k in at) e.setAttribute(k, at[k]);
    s.appendChild(e); return e;
  };
  return s;
}
function trArc(c, r, a0, a1){
  function p(a){ return [c[0] + r*Math.cos(a*Math.PI/180), c[1] - r*Math.sin(a*Math.PI/180)]; }
  var p0 = p(a0), p1 = p(a1);
  return 'M ' + p0[0].toFixed(1) + ' ' + p0[1].toFixed(1) + ' A ' + r + ' ' + r + ' 0 ' +
         (Math.abs(a1 - a0) > 180 ? 1 : 0) + ' 0 ' + p1[0].toFixed(1) + ' ' + p1[1].toFixed(1);
}
function trPts(arr){ return arr.map(function(p){ return p[0].toFixed(1) + ',' + p[1].toFixed(1); }).join(' '); }
function trAt(e, p, dx, dy){ e.setAttribute('x', (p[0] + (dx||0)).toFixed(1)); e.setAttribute('y', (p[1] + (dy||0)).toFixed(1)); }
function trStep(marks, n){
  var st = 0;
  $$('i.hide', marks).forEach(function(x){ if(x.classList.contains('on')) st++; });
  return Math.min(st, n - 1);
}
function trTick(e, p, q){
  var mx = (p[0]+q[0])/2, my = (p[1]+q[1])/2, dx = q[0]-p[0], dy = q[1]-p[1];
  var L = Math.sqrt(dx*dx + dy*dy) || 1, nx = -dy/L*8, ny = dx/L*8;
  e.setAttribute('x1', mx+nx); e.setAttribute('y1', my+ny);
  e.setAttribute('x2', mx-nx); e.setAttribute('y2', my-ny);
}

/* ─────────────────────────────────────────────────────────────────────
   C40 · .tr180 — кути при бічній стороні трапеції: разом 180°
     <div class="tr180" data-angles="65,45,80,110"></div>
     Пробіл — верхня основа їде вздовж своєї прямої, ∠A змінюється на
     наступне число з data-angles, ∠B = 180° − ∠A, лічильник суми стоїть.
     Останній крок — чому: основи паралельні, бічна — січна, кути
     односторонні. data-labels="A,B,C,D" — свої букви.
   ───────────────────────────────────────────────────────────────────── */
$$('.tr180').forEach(function(box){
  var L = (box.dataset.labels || 'A,B,C,D').split(',');
  var AS = (box.dataset.angles || '65,45,80,110').split(',').map(Number)
             .filter(function(x){ return x >= 25 && x <= 155; });
  if(!AS.length) AS = [65];
  var Y0 = 200, Y1 = 80, H = Y0 - Y1, AX = 110, DX = 380, TOP = 120;
  box.textContent = '';
  var s = trSvg(box, '0 0 470 240', 'Трапеція, у якої зсувається верхня основа');
  s.__n('line', {x1:8, y1:Y0, x2:462, y2:Y0, 'class':'pl'});
  s.__n('line', {x1:8, y1:Y1, x2:462, y2:Y1, 'class':'pl'});
  var poly = s.__n('polygon', {'class':'sh'});
  var sec = s.__n('line', {'class':'sec'});
  var aA = s.__n('path', {'class':'aA'}), aB = s.__n('path', {'class':'aB'});
  var vA = s.__n('text', {'class':'vA'}), vB = s.__n('text', {'class':'vB'});
  var lb = [0,1,2,3].map(function(i){ var t = s.__n('text', {'class':'lb'}); t.textContent = L[i]; return t; });
  var sum = el('div', 'tr-f'); box.appendChild(sum);
  var say = asay(box);
  var F = [{a:AS[0], say:'Трапеція ' + L.join('') + ': основи ' + L[0] + L[3] + ' і ' + L[1] + L[2] +
            ' паралельні. Дивимось на два кути при бічній стороні ' + L[0] + L[1] + '.'}];
  for(var i = 1; i < AS.length; i++)
    F.push({a:AS[i], say:'Зсуваємо верхню основу: ∠' + L[0] + ' = ' + AS[i] + '°, ∠' + L[1] + ' = ' +
            (180 - AS[i]) + '°. Кути змінились — сума ні.'});
  F.push({a:AS[AS.length-1], fin:true, say:L[0] + L[3] + ' ∥ ' + L[1] + L[2] + ', а ' + L[0] + L[1] +
          ' — січна. ∠' + L[0] + ' і ∠' + L[1] + ' — односторонні кути, тому їхня сума завжди 180°.'});
  var marks = el('div', 'hmk');
  marks.innerHTML = new Array(F.length).join('<i class="hide"></i>');
  box.appendChild(marks);
  var cur = AS[0];
  function draw(a){
    var bx = AX + H/Math.tan(a*Math.PI/180);
    var A = [AX, Y0], B = [bx, Y1], C = [bx + TOP, Y1], Dd = [DX, Y0];
    poly.setAttribute('points', trPts([A, B, C, Dd]));
    sec.setAttribute('x1', A[0]); sec.setAttribute('y1', A[1]);
    sec.setAttribute('x2', B[0]); sec.setAttribute('y2', B[1]);
    aA.setAttribute('d', trArc(A, 26, 0, a));
    aB.setAttribute('d', trArc(B, 26, a + 180, 360));
    var ra = a/2*Math.PI/180, rb = (a/2 + 270)*Math.PI/180;
    trAt(vA, [A[0] + 50*Math.cos(ra), A[1] - 50*Math.sin(ra) + 6]);
    trAt(vB, [B[0] + 50*Math.cos(rb), B[1] - 50*Math.sin(rb) + 6]);
    var ai = Math.round(a);
    vA.textContent = ai + '°'; vB.textContent = (180 - ai) + '°';
    trAt(lb[0], A, -14, 20); trAt(lb[1], B, -10, -10); trAt(lb[2], C, 10, -10); trAt(lb[3], Dd, 14, 20);
    sum.innerHTML = '∠' + L[0] + ' + ∠' + L[1] + ' = ' + ai + '° + ' + (180 - ai) + '° = <b>180°</b>';
  }
  box.__at = -1;
  box.__paint = function(){
    var st = trStep(marks, F.length);
    if(st === box.__at) return;
    box.__at = st;
    var f = F[st], from = cur;
    box.classList.toggle('fin', !!f.fin);
    say.textContent = f.say;
    cur = f.a;
    if(from !== f.a) atween(box, from, f.a, 650, draw); else draw(f.a);
    fit();
  };
  box.__paint();
});

/* ─────────────────────────────────────────────────────────────────────
   C43 · .zz — ламана між паралельними прямими: допоміжна пряма (з 05.11.2026, 7-І геом. 20, № 233)
     <div class="zz" data-c="80" data-a="50"></div>
     CD ∥ AB, ламана C–M–A, ∠DCM = data-c, ∠BAM = data-a, шукаємо ∠CMA.
     Пробіл — через M штрихом проростає пряма MK ∥ AB (тоді й ∥ CD) →
     ∠CMA ділиться на дві частини двома кольорами → копія ∠C повертається
     навколо середини CM і лягає на ∠CMK (різносторонні) → те саме з ∠A →
     ∠CMA = c + a. Креслення в масштабі (c + a < 180). data-labels="C,D,M,A,B,K".
   ───────────────────────────────────────────────────────────────────── */
$$('.zz').forEach(function(box){
  var L = (box.dataset.labels || 'C,D,M,A,B,K').split(',');
  var c = Math.max(25, Math.min(110, parseFloat(box.dataset.c) || 80));
  var a = Math.max(25, Math.min(110, parseFloat(box.dataset.a) || 50));
  if(c + a > 170) a = 170 - c;
  var Y1 = 50, Y0 = 220, YM = 135, MX = 330, R = Math.PI/180;
  var M = [MX, YM], C = [MX - (YM - Y1)/Math.tan(c*R), Y1], A = [MX - (Y0 - YM)/Math.tan(a*R), Y0];
  box.textContent = '';
  var s = trSvg(box, '0 0 470 260', 'Ламана між паралельними прямими і допоміжна пряма');
  s.__n('line', {x1:20, y1:Y1, x2:455, y2:Y1, 'class':'ln'});
  s.__n('line', {x1:20, y1:Y0, x2:455, y2:Y0, 'class':'ln'});
  var aux = s.__n('line', {'class':'aux', x1:MX, y1:YM, x2:MX, y2:YM});
  s.__n('polyline', {'class':'sh zz-br', points:trPts([C, M, A])});
  s.__n('path', {'class':'zc', d:trArc(C, 30, -c, 0)});
  s.__n('path', {'class':'za', d:trArc(A, 30, 0, a)});
  var pC = s.__n('path', {'class':'zc zp'}), pA = s.__n('path', {'class':'za zp'});
  var mC = s.__n('path', {'class':'zc zmv'}), mA = s.__n('path', {'class':'za zmv'});
  s.__n('path', {'class':'zq', d:trArc(M, 22, 180 - c, 180 + a)});
  function T(cls){ return s.__n('text', {'class':'vv ' + cls}); }
  var vC = T('zc'), vA = T('za'), vM = T('zq'), tC = T('zc zmv'), tA = T('za zmv');
  vC.textContent = tC.textContent = Math.round(c) + '°';
  vA.textContent = tA.textContent = Math.round(a) + '°';
  vM.textContent = '?';
  function lab(p, an, r){ return [p[0] + r*Math.cos(an*R), p[1] - r*Math.sin(an*R) + 6]; }
  trAt(vC, lab(C, -c/2, 54)); trAt(vA, lab(A, a/2, 56)); trAt(vM, lab(M, 180 + (a - c)/2, 44));
  [[C, L[0], -12, -10], [[445, Y1], L[1], 0, -10], [M, L[2], 16, 6], [A, L[3], -12, 24], [[445, Y0], L[4], 0, 24]]
    .forEach(function(q){ var t = s.__n('text', {'class':'lb'}); t.textContent = q[1]; trAt(t, q[0], q[2], q[3]); });
  var kL = s.__n('text', {'class':'lb zk'}); kL.textContent = L[5]; trAt(kL, [40, YM], 0, -10);
  var row = el('div', 'tr-f'); box.appendChild(row);
  var say = asay(box);
  var cd = L[0] + L[1], ab = L[3] + L[4], mk = L[2] + L[5], cm = L[0] + L[2], am = L[3] + L[2];
  var ang = '∠' + L[0] + L[2] + L[3], p1 = '∠' + L[0] + L[2] + L[5], p2 = '∠' + L[5] + L[2] + L[3];
  var cs = Math.round(c) + '°', as = Math.round(a) + '°';
  var F = [
    {say: cd + ' ∥ ' + ab + '. Знайти ' + ang + '. Біля точки ' + L[2] + ' немає паралельних прямих — кути ' + cs + ' і ' + as + ' туди не «дістають».',
     row: ang + ' = ?'},
    {say: 'Проведемо через ' + L[2] + ' допоміжну пряму ' + mk + ' ∥ ' + ab + '. Тоді й ' + mk + ' ∥ ' + cd + ': дві прямі, паралельні третій.',
     row: mk + ' ∥ ' + ab + ', ' + mk + ' ∥ ' + cd},
    {say: 'Пряма ' + mk + ' ділить ' + ang + ' на дві частини.', row: ang + ' = ' + p1 + ' + ' + p2},
    {say: cd + ' ∥ ' + mk + ', ' + cm + ' — січна. ' + p1 + ' і ∠' + L[1] + L[0] + L[2] + ' — внутрішні різносторонні, тому рівні: ' + cs + '.',
     row: ang + ' = ' + cs + ' + ' + p2},
    {say: ab + ' ∥ ' + mk + ', ' + am + ' — січна. ' + p2 + ' = ∠' + L[4] + L[3] + L[2] + ' = ' + as + ' — теж внутрішні різносторонні.',
     row: ang + ' = ' + cs + ' + ' + as},
    {say: 'Отже, ' + ang + ' = ' + cs + ' + ' + as + ' = ' + Math.round(c + a) + '°.',
     row: ang + ' = ' + cs + ' + ' + as + ' = <b>' + Math.round(c + a) + '°</b>'}
  ];
  var marks = el('div', 'hmk');
  marks.innerHTML = new Array(F.length).join('<i class="hide"></i>');
  box.appendChild(marks);
  function rot(P, Q, t){                   /* P повертається на 180°·t навколо середини PQ */
    var O = [(P[0] + Q[0])/2, (P[1] + Q[1])/2], k = 180*t*R, dx = P[0] - O[0], dy = P[1] - O[1];
    return [O[0] + dx*Math.cos(k) - dy*Math.sin(k), O[1] + dx*Math.sin(k) + dy*Math.cos(k)];
  }
  function moveC(t){ var P = rot(C, M, t); mC.setAttribute('d', trArc(P, 30, -c - 180*t, -180*t)); trAt(tC, lab(P, -c/2 - 180*t, 54)); }
  function moveA(t){ var P = rot(A, M, t); mA.setAttribute('d', trArc(P, 30, -180*t, a - 180*t)); trAt(tA, lab(P, a/2 - 180*t, 56)); }
  pC.setAttribute('d', trArc(M, 30, 180 - c, 180)); pA.setAttribute('d', trArc(M, 30, 180, 180 + a));
  moveC(0); moveA(0);
  box.__at = -1;
  box.__paint = function(){
    var st = trStep(marks, F.length), was = box.__at;
    if(st === was) return;
    box.__at = st;
    for(var k = 1; k < F.length; k++) box.classList.toggle('z' + k, st >= k);
    aux.setAttribute('x1', st >= 1 ? 20 : MX); aux.setAttribute('x2', st >= 1 ? 455 : MX);
    if(st === 3 && was === 2) atween(box, 0, 1, 900, moveC); else moveC(st >= 3 ? 1 : 0);
    if(st === 4 && was === 3) atween(box, 0, 1, 900, moveA); else moveA(st >= 4 ? 1 : 0);
    say.textContent = F[st].say;
    row.innerHTML = F[st].row;
    fit();
  };
  box.__paint();
});

/* ─────────────────────────────────────────────────────────────────────
   C41 · .trisos — рівнобічна трапеція: дві висоти й рівні трикутники
     <div class="trisos" data-angle="60"></div>
     Пробіл — висота BK, висота CM, прямокутник KBCM, трикутники ABK і
     DCM, △ABK переїжджає на △DCM і збігається, висновок ∠A = ∠D, AK = MD.
     data-angle — гострий кут при основі; data-abk="1" — у кінці ще
     ∠ABK = 90° − ∠A (задачі «висота утворює з бічною стороною кут…»).
     data-labels="A,B,C,D,K,M" — свої букви.
   ───────────────────────────────────────────────────────────────────── */
$$('.trisos').forEach(function(box){
  var L = (box.dataset.labels || 'A,B,C,D,K,M').split(',');
  var a = Math.max(35, Math.min(80, parseFloat(box.dataset.angle) || 60));
  var abk = box.dataset.abk === '1';
  var Y0 = 200, Y1 = 80, h = Y0 - Y1, off = h/Math.tan(a*Math.PI/180);
  var A = [70, Y0], Dd = [390, Y0], B = [70 + off, Y1], C = [390 - off, Y1];
  var K = [B[0], Y0], M = [C[0], Y0];
  box.textContent = '';
  var s = trSvg(box, '0 0 460 240', 'Рівнобічна трапеція з двома висотами');
  var rect = s.__n('polygon', {'class':'rc', points:trPts([K, B, C, M])});
  var t1 = s.__n('polygon', {'class':'t1', points:trPts([A, B, K])});
  var t2 = s.__n('polygon', {'class':'t2', points:trPts([Dd, C, M])});
  var mv = s.__n('polygon', {'class':'tmv', points:trPts([A, B, K])});
  s.__n('polygon', {'class':'sh', points:trPts([A, B, C, Dd])});
  var hB = s.__n('line', {'class':'ht h1', x1:B[0], y1:B[1], x2:K[0], y2:K[1]});
  var hC = s.__n('line', {'class':'ht h2', x1:C[0], y1:C[1], x2:M[0], y2:M[1]});
  var rB = s.__n('path', {'class':'ra h1', d:'M ' + (K[0]+12) + ' ' + Y0 + ' L ' + (K[0]+12) + ' ' + (Y0-12) + ' L ' + K[0] + ' ' + (Y0-12)});
  var rC = s.__n('path', {'class':'ra h2', d:'M ' + (M[0]-12) + ' ' + Y0 + ' L ' + (M[0]-12) + ' ' + (Y0-12) + ' L ' + M[0] + ' ' + (Y0-12)});
  var k1 = s.__n('line', {'class':'tk'}), k2 = s.__n('line', {'class':'tk'});
  trTick(k1, A, B); trTick(k2, Dd, C);
  var aA = s.__n('path', {'class':'an', d:trArc(A, 24, 0, a)});
  var aD = s.__n('path', {'class':'an', d:trArc(Dd, 24, 180 - a, 180)});
  var vA = s.__n('text', {'class':'vv an'}), vD = s.__n('text', {'class':'vv an'});
  trAt(vA, [A[0] + 46*Math.cos(a/2*Math.PI/180), A[1] - 46*Math.sin(a/2*Math.PI/180) + 6]);
  trAt(vD, [Dd[0] - 46*Math.cos(a/2*Math.PI/180), Dd[1] - 46*Math.sin(a/2*Math.PI/180) + 6]);
  vA.textContent = vD.textContent = Math.round(a) + '°';
  var aK = s.__n('path', {'class':'ab', d:trArc(B, 22, 180 + a, 270)});
  var vK = s.__n('text', {'class':'vv ab'});
  trAt(vK, [B[0] - 14, B[1] + 44]); vK.textContent = Math.round(90 - a) + '°';
  [[A,L[0],-14,20],[B,L[1],-8,-10],[C,L[2],8,-10],[Dd,L[3],14,20],[K,L[4],0,24],[M,L[5],0,24]].forEach(function(q){
    var t = s.__n('text', {'class':'lb'}); t.textContent = q[1]; trAt(t, q[0], q[2], q[3]);
  });
  var ab = L[0]+L[1], cd = L[3]+L[2], bk = L[1]+L[4], cm = L[2]+L[5];
  var F = [
    {c:'', say:'Рівнобічна трапеція: бічні сторони рівні, ' + ab + ' = ' + L[2]+L[3] + '. Чому кути при основі теж рівні?'},
    {c:'s1', say:'Опускаємо висоту ' + bk + ' на більшу основу.'},
    {c:'s1 s2', say:'І висоту ' + cm + '. ' + L[4]+L[1]+L[2]+L[5] + ' — прямокутник, тому ' + bk + ' = ' + cm + '.'},
    {c:'s1 s2 s3', say:'Прямокутні трикутники ' + L[0]+L[1]+L[4] + ' і ' + L[3]+L[2]+L[5] + ': гіпотенузи ' + ab + ' = ' + cd + ', катети ' + bk + ' = ' + cm + '.'},
    {c:'s1 s2 s3 s4', mv:true, say:'Переносимо △' + L[0]+L[1]+L[4] + ' на △' + L[3]+L[2]+L[5] + ' — вони збігаються повністю.'},
    {c:'s1 s2 s3 s4 s5', mv:true, say:'Отже, ∠' + L[0] + ' = ∠' + L[3] + ' і ' + L[0]+L[4] + ' = ' + L[5]+L[3] + '.' +
      (abk ? ' А в △' + L[0]+L[1]+L[4] + ': ∠' + L[0]+L[1]+L[4] + ' = 90° − ∠' + L[0] + '.' : '')}
  ];
  var marks = el('div', 'hmk');
  marks.innerHTML = new Array(F.length).join('<i class="hide"></i>');
  box.appendChild(marks);
  var say = asay(box), was = false;
  function place(k){
    var src = [A, B, K], dst = [Dd, C, M];
    mv.setAttribute('points', trPts(src.map(function(p, i){
      return [p[0] + (dst[i][0]-p[0])*k, p[1] + (dst[i][1]-p[1])*k]; })));
  }
  box.__at = -1;
  box.__paint = function(){
    var st = trStep(marks, F.length);
    if(st === box.__at) return;
    box.__at = st;
    var f = F[st];
    ['s1','s2','s3','s4','s5'].forEach(function(c){ box.classList.toggle(c, (' ' + f.c + ' ').indexOf(' ' + c + ' ') >= 0); });
    box.classList.toggle('abk', abk);
    if(f.mv && !was) atween(box, 0, 1, 800, place); else place(f.mv ? 1 : 0);
    was = !!f.mv;
    say.textContent = f.say;
    fit();
  };
  box.__paint();
});

/* ─────────────────────────────────────────────────────────────────────
   C42 · .trkind — види трапеції: одна фігура перетікає
     <div class="trkind"></div>
     Пробіл — довільна → прямокутна (бічна ⊥ основам) → рівнобічна
     (бічні рівні) → бічні стали паралельними: це вже паралелограм, НЕ
     трапеція. Праворуч список ознак, що вмикається разом із фігурою.
   ───────────────────────────────────────────────────────────────────── */
$$('.trkind').forEach(function(box){
  if(box.dataset.mode) return;            /* трикутник — окремий блок нижче */
  var SH = {
    gen:  [[60,200],[150,90],[280,90],[380,200]],
    rt:   [[60,200],[60,90],[260,90],[380,200]],
    iso:  [[60,200],[150,90],[290,90],[380,200]],
    par:  [[60,200],[150,90],[470,90],[380,200]]
  };
  var F = [
    {k:'gen', nm:'трапеція', p:[1,0,0,0], say:'Трапеція: дві сторони паралельні (основи), дві інші — ні (бічні сторони).'},
    {k:'rt',  nm:'прямокутна трапеція', p:[1,1,0,0], say:'Бічна сторона стала перпендикулярною до основ — два прямі кути. Це прямокутна трапеція.'},
    {k:'iso', nm:'рівнобічна трапеція', p:[1,0,1,0], say:'Бічні сторони рівні — рівнобічна трапеція. Вона симетрична, як дзеркало.'},
    {k:'par', nm:'паралелограм — НЕ трапеція', p:[1,0,0,1], bad:true, say:'Якщо й бічні сторони стали паралельними — це вже паралелограм. У трапеції паралельна лише ОДНА пара сторін.'}
  ];
  box.textContent = '';
  var s = trSvg(box, '0 0 530 250', 'Трапеція, що змінює вид');
  var poly = s.__n('polygon', {'class':'sh'});
  var r0 = s.__n('path', {'class':'ra'}), r1 = s.__n('path', {'class':'ra'});
  var k1 = s.__n('line', {'class':'tk'}), k2 = s.__n('line', {'class':'tk'});
  var b1 = s.__n('line', {'class':'bs'}), b2 = s.__n('line', {'class':'bs'});
  var nm = s.__n('text', {'class':'nm', x:265, y:238});
  var side = el('ul', 'tr-prop');
  side.innerHTML = ['основи паралельні — і лише вони','бічна сторона ⊥ основам','бічні сторони рівні','бічні сторони теж паралельні']
    .map(function(t){ return '<li><b>·</b><span>' + t + '</span></li>'; }).join('');
  box.appendChild(side);
  var pr = $$('li', side), say = asay(box);
  var marks = el('div', 'hmk');
  marks.innerHTML = new Array(F.length).join('<i class="hide"></i>');
  box.appendChild(marks);
  var cur = SH.gen.map(function(p){ return p.slice(); });
  function paint(){
    poly.setAttribute('points', trPts(cur));
    var A = cur[0], B = cur[1], C = cur[2], Dd = cur[3];
    r0.setAttribute('d', 'M ' + (A[0]+13) + ' ' + A[1] + ' L ' + (A[0]+13) + ' ' + (A[1]-13) + ' L ' + A[0] + ' ' + (A[1]-13));
    r1.setAttribute('d', 'M ' + (B[0]+13) + ' ' + B[1] + ' L ' + (B[0]+13) + ' ' + (B[1]+13) + ' L ' + B[0] + ' ' + (B[1]+13));
    trTick(k1, A, B); trTick(k2, Dd, C);
    [[b1, B, C], [b2, A, Dd]].forEach(function(q){
      var mx = (q[1][0]+q[2][0])/2, my = q[1][1];
      q[0].setAttribute('x1', mx-8); q[0].setAttribute('y1', my-7);
      q[0].setAttribute('x2', mx+2); q[0].setAttribute('y2', my);
    });
  }
  box.__at = -1;
  box.__paint = function(){
    var st = trStep(marks, F.length);
    if(st === box.__at) return;
    var first = box.__at < 0;
    box.__at = st;
    var f = F[st], to = SH[f.k], from = cur.map(function(p){ return p.slice(); });
    box.classList.remove('gen','rt','iso','par');
    box.classList.add(f.k);
    nm.textContent = f.nm; say.textContent = f.say;
    f.p.forEach(function(v, i){
      pr[i].classList.toggle('on', !!v); pr[i].classList.toggle('bad', !!(v && f.bad && i === 3));
      $('b', pr[i]).textContent = v ? (f.bad && i === 3 ? '✗' : '✓') : '·';
    });
    if(first){ cur = to.map(function(p){ return p.slice(); }); paint(); }
    else atween(box, 0, 1, 650, function(k){
      cur = from.map(function(p, i){ return [p[0] + (to[i][0]-p[0])*k, p[1] + (to[i][1]-p[1])*k]; });
      paint();
    });
    fit();
  };
  box.__paint();
});

/* ─────────────────────────────────────────────────────────────────────
   C42a · .trkind data-mode — види ТРИКУТНИКА: одна фігура перетікає
     <div class="trkind" data-mode="ang"></div> — за кутами: вершина C
       їде вздовж прямої, кут B росте (живе число): гострокутний (усі кути
       гострі) → прямокутний (∠B = 90°, квадратик) → тупокутний.
     <div class="trkind" data-mode="side"></div> — за сторонами (живі
       довжини в см): різносторонній → рівнобедрений (риски на рівних
       сторонах) → рівносторонній (окремий випадок рівнобедреного).
     data-labels="A,B,C" — свої букви. Праворуч ознаки, як у трапеції.
   ───────────────────────────────────────────────────────────────────── */
$$('.trkind[data-mode]').forEach(function(box){
  if(/^(iso|mba|bis)/.test(box.dataset.mode)) return;
  var sd = box.dataset.mode === 'side';
  var L = (box.dataset.labels || 'A,B,C').split(',');
  var A = sd ? [110,230] : [80,210], B = sd ? [310,230] : [330,210];
  var F = sd ? [
    {c:[170,120], nm:'різносторонній трикутник', p:[1,0,0], tk:[0,0,0],
     say:'Усі три сторони різної довжини — різносторонній трикутник.'},
    {c:[210,110], nm:'рівнобедрений трикутник', p:[0,1,0], tk:[1,1,0],
     say:'Вершина ' + L[2] + ' стала посередині: ' + L[0] + L[2] + ' = ' + L[1] + L[2] + '. Дві сторони рівні — рівнобедрений трикутник: рівні сторони — бічні, третя — основа.'},
    {c:[210,56.8], nm:'рівносторонній трикутник', p:[0,1,1], tk:[1,1,1],
     say:'Вершина піднялась — і третя сторона зрівнялась з бічними. Усі три сторони рівні — рівносторонній трикутник, окремий випадок рівнобедреного.'}
  ] : [
    {c:[230,50], nm:'гострокутний трикутник', p:[1,0,0],
     say:'Усі три кути гострі — кожен менший від 90°. Це гострокутний трикутник.'},
    {c:[330,50], nm:'прямокутний трикутник', p:[0,1,0],
     say:'Вершина ' + L[2] + ' поїхала — кут ' + L[1] + ' виріс до 90°. Один кут прямий — прямокутний трикутник.'},
    {c:[410,50], nm:'тупокутний трикутник', p:[0,0,1],
     say:'Їдемо далі — кут ' + L[1] + ' став більшим за 90°. Один кут тупий — тупокутний трикутник.'}
  ];
  var PR = sd ? ['усі сторони різні', 'дві сторони рівні', 'усі три сторони рівні']
              : ['усі кути гострі', 'один кут прямий', 'один кут тупий'];
  box.textContent = '';
  var s = trSvg(box, sd ? '50 22 320 276' : '34 16 436 258',
                sd ? 'Трикутник, що змінює вид за сторонами' : 'Трикутник, що змінює вид за кутами');
  var poly = s.__n('polygon', {'class':'sh'});
  var arcs = [0,1,2].map(function(){ return s.__n('path', {'class':'ta'}); });
  var sq = s.__n('path', {'class':'ta big'});
  var tks = [0,1,2].map(function(){ return s.__n('line', {'class':'tk'}); });
  var lbs = L.slice(0, 3).map(function(t){ var e = s.__n('text', {'class':'lb'}); e.textContent = t; return e; });
  var vals = (sd ? [0,1,2] : [0]).map(function(){ return s.__n('text', {'class':'tv'}); });
  var nm = s.__n('text', {'class':'nm', x: sd ? 210 : 252, y: sd ? 292 : 268});
  if(sd){ arcs.forEach(function(a){ a.style.display = 'none'; }); sq.style.display = 'none'; }
  var list = el('ul', 'tr-prop');
  list.innerHTML = PR.map(function(t){ return '<li><b>·</b><span>' + t + '</span></li>'; }).join('');
  box.appendChild(list);
  var pr = $$('li', list), say = asay(box);
  var marks = el('div', 'hmk');
  marks.innerHTML = new Array(F.length).join('<i class="hide"></i>');
  box.appendChild(marks);
  function unit(p, q){ var dx = q[0]-p[0], dy = q[1]-p[1], n = Math.sqrt(dx*dx + dy*dy) || 1; return [dx/n, dy/n, n]; }
  function angle(v, p, q){ var u = unit(v, p), w = unit(v, q); return Math.acos(Math.max(-1, Math.min(1, u[0]*w[0] + u[1]*w[1])))*180/Math.PI; }
  function paint(C){
    var V = [A, B, C], g = [(A[0]+B[0]+C[0])/3, (A[1]+B[1]+C[1])/3];
    poly.setAttribute('points', trPts(V));
    V.forEach(function(v, i){ var u = unit(g, v); trAt(lbs[i], [v[0] + u[0]*20, v[1] + u[1]*20], 0, 7); });
    if(sd){
      [[0,2],[1,2],[0,1]].forEach(function(e, i){
        var p = V[e[0]], q = V[e[1]], m = [(p[0]+q[0])/2, (p[1]+q[1])/2], u = unit(g, m);
        trTick(tks[i], p, q);
        trAt(vals[i], [m[0] + u[0]*36, m[1] + u[1]*36], 0, 6);
        vals[i].textContent = anum(Math.round(unit(p, q)[2]/4)/10) + ' см';
      });
      return;
    }
    V.forEach(function(v, i){
      var q = qcAng(v, V[(i+2)%3], V[(i+1)%3], i === 1 ? 26 : 22, 50);
      arcs[i].setAttribute('d', q.d);
      if(i === 1) trAt(vals[0], q.mid, 0, 6);
    });
    var b = angle(B, A, C), rt = Math.abs(b - 90) < 0.5;
    var ua = unit(B, A), uc = unit(B, C), d = 15;
    sq.setAttribute('d', 'M ' + (B[0]+ua[0]*d).toFixed(1) + ' ' + (B[1]+ua[1]*d).toFixed(1) +
      ' L ' + (B[0]+ua[0]*d+uc[0]*d).toFixed(1) + ' ' + (B[1]+ua[1]*d+uc[1]*d).toFixed(1) +
      ' L ' + (B[0]+uc[0]*d).toFixed(1) + ' ' + (B[1]+uc[1]*d).toFixed(1));
    sq.style.opacity = rt ? 1 : 0; arcs[1].style.opacity = rt ? 0 : 1;
    arcs[1].classList.toggle('big', b > 89.5); vals[0].classList.toggle('big', b > 89.5);
    vals[0].textContent = Math.round(b) + '°';
  }
  function ticks(f){ if(sd) tks.forEach(function(t, i){ t.style.opacity = f.tk[i] ? 1 : 0; }); }
  var cur = F[0].c.slice();
  box.__at = -1;
  box.__paint = function(){
    var st = trStep(marks, F.length);
    if(st === box.__at) return;
    var first = box.__at < 0;
    box.__at = st;
    var f = F[st], to = f.c, from = cur.slice();
    nm.textContent = f.nm; say.textContent = f.say;
    f.p.forEach(function(v, i){ pr[i].classList.toggle('on', !!v); $('b', pr[i]).textContent = v ? '✓' : '·'; });
    if(first){ cur = to.slice(); paint(cur); ticks(f); }
    else { ticks(F[0]); atween(box, 0, 1, 700, function(k){
      cur = [from[0] + (to[0]-from[0])*k, from[1] + (to[1]-from[1])*k];
      paint(cur);
      if(k >= 1) ticks(f);
    }); }
    fit();
  };
  box.__paint();
});

/* ─────────────────────────────────────────────────────────────────────
   C42b · .trkind data-mode="iso" | "isot" — рівнобедрений трикутник: копія
     перевертається навколо вертикалі й лягає на той самий трикутник.
     <div class="trkind" data-mode="iso"></div> — властивість: AC = BC →
       △ACB = △BCA за I ознакою → ∠A = ∠B.
     <div class="trkind" data-mode="isot"></div> — ознака: ∠A = ∠B →
       △ACB = △BCA за II ознакою → AC = BC.
     data-labels="A,B,C" (C — вершина проти основи). Рядки праворуч
     зʼявляються лише разом зі своїм кроком.
   ───────────────────────────────────────────────────────────────────── */
$$('.trkind[data-mode^="iso"]').forEach(function(box){
  var inv = box.dataset.mode === 'isot';
  var L = (box.dataset.labels || 'A,B,C').split(','), a = L[0], b = L[1], c = L[2];
  var A = [110,230], B = [310,230], C = [210,64], X = 210;
  var ANG = '∠' + a + ' = ∠' + b, SID = a + c + ' = ' + b + c;
  var T1 = '△' + a + c + b + ' = △' + b + c + a;
  var ST = inv ? [
    {p: ANG, say: 'Дано трикутник, у якого ' + ANG + '. Сторони поки не порівнюємо — саме це й доводимо.'},
    {p: a + b + ' — спільна сторона', say: 'Беремо копію трикутника й перевертаємо її: ' + a + ' лягає на ' + b + ', а ' + b + ' — на ' + a + '. Сторона ' + a + b + ' лягла сама на себе.'},
    {p: T1 + ' — за II ознакою', say: 'Сторона і два прилеглі кути рівні: трикутник дорівнює своїй перевернутій копії.'},
    {p: SID, say: 'Відповідні сторони рівних трикутників рівні: ' + SID + '. Трикутник рівнобедрений.'}
  ] : [
    {p: SID, say: 'Трикутник рівнобедрений: ' + SID + ', основа — ' + a + b + '.'},
    {p: '∠' + c + ' — спільний', say: 'Беремо копію трикутника й перевертаємо її: ' + c + a + ' лягає на ' + c + b + ', ' + c + b + ' — на ' + c + a + '. Кут ' + c + ' лишився на місці.'},
    {p: T1 + ' — за I ознакою', say: 'Дві сторони й кут між ними рівні: трикутник дорівнює своїй перевернутій копії.'},
    {p: ANG, say: 'Кут ' + a + ' ліг на кут ' + b + ': відповідні кути рівних трикутників. ' + ANG + '.'}
  ];
  box.textContent = '';
  var s = trSvg(box, '50 22 320 250', inv ? 'Ознака рівнобедреного трикутника' : 'Властивість кутів рівнобедреного трикутника');
  s.__n('polygon', {'class':'sh', points: trPts([A, B, C])});
  var copy = s.__n('polygon', {'class':'cp'});
  var tk = [s.__n('line', {'class':'tk'}), s.__n('line', {'class':'tk'})];
  trTick(tk[0], A, C); trTick(tk[1], B, C);
  var arc = [[A, B, C], [B, C, A]].map(function(t){
    return s.__n('path', {'class':'ta big', d: qcAng(t[0], t[1], t[2], 34, 50).d});
  });
  var ac = s.__n('path', {'class':'ta', d: qcAng(C, A, B, 34, 50).d});
  var ab = s.__n('line', {'class':'bs'}); qcLine(ab, A, B);
  [[a, 92, 248], [b, 328, 248], [c, 210, 52]].forEach(function(t){
    var e = s.__n('text', {'class':'lb', x: t[1], y: t[2]}); e.textContent = t[0];
  });
  var list = el('ul', 'tr-prop');
  list.innerHTML = ST.map(function(t){ return '<li><b>·</b><span>' + t.p + '</span></li>'; }).join('');
  box.appendChild(list);
  var pr = $$('li', list), say = asay(box);
  var marks = el('div', 'hmk');
  marks.innerHTML = new Array(ST.length).join('<i class="hide"></i>');
  box.appendChild(marks);
  function flip(k){ copy.setAttribute('points', trPts([A, B, C].map(function(p){ return [X + (p[0] - X)*k, p[1]]; }))); }
  box.__at = -1;
  box.__paint = function(){
    var st = trStep(marks, ST.length);
    if(st === box.__at) return;
    var was = box.__at; box.__at = st;
    pr.forEach(function(li, i){
      li.classList.toggle('on', i <= st); $('b', li).textContent = i <= st ? '✓' : '·';
      $('span', li).style.visibility = i <= st ? 'visible' : 'hidden';
    });
    var sides = inv ? st >= 3 : true, ang = inv ? true : st >= 3;
    tk.forEach(function(t){ t.style.opacity = sides ? 1 : 0; });
    arc.forEach(function(t){ t.style.opacity = ang ? 1 : 0; });
    ac.style.opacity = !inv && st >= 1 ? 1 : 0;
    ab.style.opacity = inv && st >= 1 ? 1 : 0;
    copy.style.opacity = st >= 1 ? 1 : 0;
    say.textContent = ST[st].say;
    if(st >= 1 && was === 0) atween(box, 1, -1, 1300, flip);
    else if(!(st === 2 && was === 1)) flip(st >= 1 ? -1 : 1);
    fit();
  };
  box.__paint();
});

/* ─────────────────────────────────────────────────────────────────────
   C42c · .trkind data-mode="mba" — медіана, бісектриса й висота з однієї
     вершини. Пробіл: медіана AM (риски BM = MC) → бісектриса AL (рівні
     дужки при A) → висота AH (квадратик) → вершина їде, трикутник стає
     тупокутним: основа висоти — на продовженні BC (штрих) → вершина стає
     над серединою (AB = AC): три відрізки злились в один.
     <div class="trkind" data-mode="mba"></div>
     data-labels="A,B,C,M,L,H" — свої букви.
   C42d · .trkind data-mode="bis" — теорема про бісектрису рівнобедреного:
     AB = AC, AN — бісектриса → половина △BAN перевертається навколо AN і
     лягає на △CAN (I ознака) → BN = NC, медіана → ∠BNA = ∠CNA, суміжні,
     по 90°, висота.  data-labels="A,B,C,N".
   ───────────────────────────────────────────────────────────────────── */
function trUnit(p, q){ var dx = q[0]-p[0], dy = q[1]-p[1], n = Math.sqrt(dx*dx + dy*dy) || 1; return [dx/n, dy/n, n]; }
function trSq(v, p, q, d){
  var a = trUnit(v, p), b = trUnit(v, q);
  return 'M ' + (v[0]+a[0]*d).toFixed(1) + ' ' + (v[1]+a[1]*d).toFixed(1) +
    ' L ' + (v[0]+a[0]*d+b[0]*d).toFixed(1) + ' ' + (v[1]+a[1]*d+b[1]*d).toFixed(1) +
    ' L ' + (v[0]+b[0]*d).toFixed(1) + ' ' + (v[1]+b[1]*d).toFixed(1);
}
$$('.trkind[data-mode="mba"]').forEach(function(box){
  var L = (box.dataset.labels || 'A,B,C,M,L,H').split(',');
  var a = L[0], b = L[1], c = L[2], m = L[3], l = L[4], h = L[5];
  var B = [80,230], C = [340,230];
  var ST = [
    {A:[120,60], p:'', say:'Трикутник ' + a + b + c + '. З вершини ' + a + ' проведемо до сторони ' + b + c + ' три різні відрізки.'},
    {A:[120,60], p:a + m + ' — медіана: ' + b + m + ' = ' + m + c, say:'Медіана сполучає вершину із серединою протилежної сторони: ' + m + ' — середина ' + b + c + ', ' + b + m + ' = ' + m + c + '.'},
    {A:[120,60], p:a + l + ' — бісектриса: ∠' + b + a + l + ' = ∠' + l + a + c, say:'Бісектриса ділить кут ' + a + ' навпіл і доходить до протилежної сторони: ∠' + b + a + l + ' = ∠' + l + a + c + '.'},
    {A:[120,60], p:a + h + ' — висота: ' + a + h + ' ⊥ ' + b + c, say:'Висота — перпендикуляр з вершини до прямої ' + b + c + ': кут при ' + h + ' прямий. Три відрізки — три різні точки ' + h + ', ' + l + ', ' + m + '.'},
    {A:[30,90], p:'кут ' + b + ' тупий — ' + h + ' за межами ' + b + c, say:'Кут ' + b + ' став тупим: перпендикуляр з ' + a + ' падає на продовження сторони ' + b + c + ' (штрих). Висота — до прямої, а не лише до відрізка.'},
    {A:[210,50], p:a + b + ' = ' + a + c + ' — усі три збіглися', say:'Вершина стала над серединою: ' + a + b + ' = ' + a + c + ', трикутник рівнобедрений. Медіана, бісектриса й висота до основи злились в один відрізок.'}
  ];
  box.textContent = '';
  var s = trSvg(box, '0 24 380 256', 'Медіана, бісектриса і висота трикутника');
  var ext = s.__n('line', {'class':'pl ex'});
  var poly = s.__n('polygon', {'class':'sh'});
  var sm = s.__n('line', {'class':'sg md'}), sb = s.__n('line', {'class':'sg bi'}), sh = s.__n('line', {'class':'sg ht'});
  var tk = [s.__n('line', {'class':'tk'}), s.__n('line', {'class':'tk'})];
  var ar = [s.__n('path', {'class':'ta bi'}), s.__n('path', {'class':'ta bi'})];
  var sq = s.__n('path', {'class':'ta ht'});
  var lb = [a, b, c, m, l, h].map(function(t){ var e = s.__n('text', {'class':'lb'}); e.textContent = t; return e; });
  var list = el('ul', 'tr-prop');
  list.innerHTML = ST.slice(1).map(function(t){ return '<li><b>·</b><span>' + t.p + '</span></li>'; }).join('');
  box.appendChild(list);
  var pr = $$('li', list), say = asay(box);
  var marks = el('div', 'hmk');
  marks.innerHTML = new Array(ST.length).join('<i class="hide"></i>');
  box.appendChild(marks);
  var st = 0;
  function show(e, on){ e.style.opacity = on ? 1 : 0; }
  function paint(A){
    var M = [(B[0]+C[0])/2, B[1]];
    var ab = trUnit(A, B)[2], ac = trUnit(A, C)[2];
    var Lp = [(B[0]*ac + C[0]*ab)/(ab + ac), B[1]];
    var H = [A[0], B[1]];
    poly.setAttribute('points', trPts([A, B, C]));
    qcLine(sm, A, M); qcLine(sb, A, Lp); qcLine(sh, A, H);
    qcLine(ext, [Math.min(H[0], B[0]) - 14, B[1]], B);
    trTick(tk[0], B, M); trTick(tk[1], M, C);
    ar[0].setAttribute('d', qcAng(A, B, Lp, 30, 50).d);
    ar[1].setAttribute('d', qcAng(A, Lp, C, 36, 50).d);
    sq.setAttribute('d', trSq(H, A, C, 13));
    trAt(lb[0], A, 0, -10); trAt(lb[1], B, H[0] < B[0] ? 10 : -14, 24); trAt(lb[2], C, 14, 24);
    var one = Math.abs(M[0] - A[0]) < 1;
    lb[3].textContent = one ? m + ' = ' + l + ' = ' + h : m;
    trAt(lb[3], M, 0, 26); trAt(lb[4], Lp, 0, 26); trAt(lb[5], H, 0, 26);
    show(sm, st >= 1); tk.forEach(function(t){ show(t, st >= 1); }); show(lb[3], st >= 1);
    show(sb, st >= 2); ar.forEach(function(t){ show(t, st >= 2); }); show(lb[4], st >= 2 && !one);
    show(sh, st >= 3); show(sq, st >= 3); show(lb[5], st >= 3 && !one);
    show(ext, st >= 3 && H[0] < B[0] - 1);
  }
  var cur = ST[0].A.slice();
  box.__at = -1;
  box.__paint = function(){
    var k = trStep(marks, ST.length);
    if(k === box.__at) return;
    var first = box.__at < 0;
    box.__at = st = k;
    pr.forEach(function(li, i){
      var on = i < st; li.classList.toggle('on', on); $('b', li).textContent = on ? '✓' : '·';
      $('span', li).style.visibility = on ? 'visible' : 'hidden';
    });
    say.textContent = ST[st].say;
    var to = ST[st].A, from = cur.slice();
    if(first || (to[0] === from[0] && to[1] === from[1])){ cur = to.slice(); paint(cur); }
    else atween(box, 0, 1, 900, function(t){
      cur = [from[0] + (to[0]-from[0])*t, from[1] + (to[1]-from[1])*t]; paint(cur);
    });
    fit();
  };
  box.__paint();
});
$$('.trkind[data-mode="bis"]').forEach(function(box){
  var L = (box.dataset.labels || 'A,B,C,N').split(',');
  var a = L[0], b = L[1], c = L[2], n = L[3];
  var A = [210,56], B = [90,236], C = [330,236], N = [210,236], X = 210;
  var ST = [
    {p:a + b + ' = ' + a + c + ', ∠' + b + a + n + ' = ∠' + c + a + n, say:'Дано: трикутник рівнобедрений, ' + a + b + ' = ' + a + c + ', основа ' + b + c + '. ' + a + n + ' — бісектриса: ∠' + b + a + n + ' = ∠' + c + a + n + '.'},
    {p:'△' + b + a + n + ' = △' + c + a + n + ' — за I ознакою', say:'Перегинаємо по ' + a + n + ': ' + a + b + ' лягає на ' + a + c + ' (рівні сторони, рівні кути), ' + a + n + ' — спільна. Трикутники рівні за I ознакою.'},
    {p:b + n + ' = ' + n + c + ' ⇒ ' + a + n + ' — медіана', say:'Точка ' + b + ' лягла на ' + c + ': відповідні сторони ' + b + n + ' = ' + n + c + '. ' + n + ' — середина основи, ' + a + n + ' — медіана.'},
    {p:'∠' + b + n + a + ' = ∠' + c + n + a + ' = 90° ⇒ ' + a + n + ' — висота', say:'∠' + b + n + a + ' = ∠' + c + n + a + ' — відповідні кути, і вони суміжні: разом 180°, тобто по 90°. ' + a + n + ' ⊥ ' + b + c + ' — висота.'}
  ];
  box.textContent = '';
  var s = trSvg(box, '50 22 320 250', 'Бісектриса рівнобедреного трикутника — медіана і висота');
  s.__n('polygon', {'class':'sh', points: trPts([A, B, C])});
  var copy = s.__n('polygon', {'class':'cp'});
  var seg = s.__n('line', {'class':'sg bi'}); qcLine(seg, A, N);
  var tk = [s.__n('line', {'class':'tk'}), s.__n('line', {'class':'tk'})];
  trTick(tk[0], A, B); trTick(tk[1], A, C);
  var tn = [0,1].map(function(){ return s.__n('line', {'class':'tk md'}); });
  trTick(tn[0], B, N); trTick(tn[1], N, C);
  var ar = [s.__n('path', {'class':'ta bi', d: qcAng(A, B, N, 30, 50).d}), s.__n('path', {'class':'ta bi', d: qcAng(A, N, C, 30, 50).d})];
  var sq = s.__n('path', {'class':'ta ht', d: trSq(N, A, C, 14)});
  [[a, 210, 44], [b, 74, 256], [c, 346, 256], [n, 210, 262]].forEach(function(t){
    var e = s.__n('text', {'class':'lb', x: t[1], y: t[2]}); e.textContent = t[0];
  });
  var list = el('ul', 'tr-prop');
  list.innerHTML = ST.map(function(t){ return '<li><b>·</b><span>' + t.p + '</span></li>'; }).join('');
  box.appendChild(list);
  var pr = $$('li', list), say = asay(box);
  var marks = el('div', 'hmk');
  marks.innerHTML = new Array(ST.length).join('<i class="hide"></i>');
  box.appendChild(marks);
  function flip(k){ copy.setAttribute('points', trPts([B, A, N].map(function(p){ return [X + (p[0] - X)*k, p[1]]; }))); }
  box.__at = -1;
  box.__paint = function(){
    var st = trStep(marks, ST.length);
    if(st === box.__at) return;
    var was = box.__at; box.__at = st;
    pr.forEach(function(li, i){
      li.classList.toggle('on', i <= st); $('b', li).textContent = i <= st ? '✓' : '·';
      $('span', li).style.visibility = i <= st ? 'visible' : 'hidden';
    });
    tk.forEach(function(t){ t.style.opacity = 1; });
    ar.forEach(function(t){ t.style.opacity = 1; });
    tn.forEach(function(t){ t.style.opacity = st >= 2 ? 1 : 0; });
    sq.style.opacity = st >= 3 ? 1 : 0;
    copy.style.opacity = st >= 1 ? 1 : 0;
    say.textContent = ST[st].say;
    if(st >= 1 && was === 0) atween(box, 1, -1, 1300, flip);
    else flip(st >= 1 ? -1 : 1);
    fit();
  };
  box.__paint();
});

/* ─────────────────────────────────────────────────────────────────────
   Коло й чотирикутник — спільне для C46–C47. Кути — як у трапеції:
   у градусах, вісь y угору. Вершини й точки дотику йдуть ЗА годинниковою
   стрілкою, тобто кути в data-at спадають (з точністю до 360°).
   ───────────────────────────────────────────────────────────────────── */
function qcPt(o, r, a){ return [o[0] + r*Math.cos(a*Math.PI/180), o[1] - r*Math.sin(a*Math.PI/180)]; }
function qcCw(from, to){ return ((from - to) % 360 + 360) % 360; }
/* Дужка кута при вершині v між променями на p і q; mid — місце для числа. */
function qcAng(v, p, q, r, lr){
  var a1 = Math.atan2(v[1]-p[1], p[0]-v[0])*180/Math.PI, a2 = Math.atan2(v[1]-q[1], q[0]-v[0])*180/Math.PI;
  var d = ((a2 - a1) % 360 + 360) % 360;
  if(d > 180){ a1 = a2; d = 360 - d; }
  return {d:trArc(v, r, a1, a1 + d), mid:qcPt(v, lr, a1 + d/2)};
}
function qcLine(e, p, q){
  e.setAttribute('x1', p[0].toFixed(1)); e.setAttribute('y1', p[1].toFixed(1));
  e.setAttribute('x2', q[0].toFixed(1)); e.setAttribute('y2', q[1].toFixed(1));
}

/* ─────────────────────────────────────────────────────────────────────
   C46 · .qinsc — вписаний чотирикутник: дві дуги складаються в коло
     <div class="qinsc" data-at="200,120,40,290"></div>
     Пробіл — ∠A і дуга BCD, на яку він спирається; ∠C і дуга BAD, що
     домальовує коло; дуги разом 360°; тому ∠A + ∠C = 180°; те саме для
     ∠B + ∠D. data-at — де на колі стоять A, B, C, D (градуси, за
     годинниковою стрілкою); data-labels="A,B,C,D" — свої букви.
   ───────────────────────────────────────────────────────────────────── */
$$('.qinsc').forEach(function(box){
  var L = (box.dataset.labels || 'A,B,C,D').split(',');
  var DEF = [200,120,40,290];
  var T = (box.dataset.at || '').split(',').map(Number);
  function ok(t){
    if(t.length !== 4 || t.some(isNaN)) return false;
    var g = [0,1,2,3].map(function(i){ return qcCw(t[i], t[(i+1)%4]); });
    return g[0] + g[1] + g[2] + g[3] === 360 && Math.min.apply(null, g) >= 30;
  }
  if(!ok(T)) T = DEF;
  var O = [230,140], R = 108;
  var V = T.map(function(a){ return qcPt(O, R, a); });
  var arc1 = qcCw(T[1], T[3]), arc2 = 360 - arc1;       /* дуги BCD і BAD */
  var arc3 = qcCw(T[2], T[0]);                          /* дуга CDA */
  var AN = [arc1/2, arc3/2, arc2/2, (360 - arc3)/2];
  var n1 = L[1]+L[2]+L[3], n2 = L[1]+L[0]+L[3];
  box.textContent = '';
  var s = trSvg(box, '0 0 460 280', 'Чотирикутник, вписаний у коло');
  s.__n('circle', {'class':'cr', cx:O[0], cy:O[1], r:R});
  s.__n('polygon', {'class':'sh', points:trPts(V)});
  var p1 = s.__n('path', {'class':'ar a1'}), p2 = s.__n('path', {'class':'ar a2'});
  V.forEach(function(v, i){
    var g = qcAng(v, V[(i+3)%4], V[(i+1)%4], 22, 42);
    s.__n('path', {'class':'am m' + i, d:g.d});
    var t = s.__n('text', {'class':'vv m' + i}); t.textContent = anum(AN[i]) + '°'; trAt(t, g.mid, 0, 6);
    var lb = s.__n('text', {'class':'lb'}); lb.textContent = L[i]; trAt(lb, qcPt(O, R + 18, T[i]), 0, 7);
  });
  var f = el('div', 'tr-f'); box.appendChild(f);
  f.innerHTML =
    '<span class="f1">∠' + L[0] + ' = ½ дуги ' + n1 + ' = ' + anum(AN[0]) + '°</span>' +
    '<span class="f2">∠' + L[2] + ' = ½ дуги ' + n2 + ' = ' + anum(AN[2]) + '°</span><br>' +
    '<span class="f3">дуги разом: ' + arc1 + '° + ' + arc2 + '° = 360°</span>' +
    '<span class="f4">∠' + L[0] + ' + ∠' + L[2] + ' = ½ · 360° = <b>180°</b></span><br>' +
    '<span class="f5">∠' + L[1] + ' + ∠' + L[3] + ' = ' + anum(AN[1]) + '° + ' + anum(AN[3]) + '° = <b>180°</b></span>';
  var q = L.join('');
  var F = [
    'Чотирикутник ' + q + ' вписаний у коло: усі чотири вершини лежать на колі. Як повʼязані протилежні кути ' + L[0] + ' і ' + L[2] + '?',
    '∠' + L[0] + ' — вписаний кут: вершина на колі, сторони — хорди. Він спирається на дугу ' + n1 + ' і дорівнює її половині.',
    '∠' + L[2] + ' теж вписаний. Він спирається на дугу ' + n2 + ' — на решту кола.',
    'Дві дуги разом — усе коло, тобто 360°.',
    'Кожен кут — половина своєї дуги, тому разом вони — половина кола: ∠' + L[0] + ' + ∠' + L[2] + ' = 180°.',
    'Для другої пари міркування те саме: ∠' + L[1] + ' + ∠' + L[3] + ' = 180°. У вписаному чотирикутнику сума протилежних кутів дорівнює 180°.'
  ];
  var marks = el('div', 'hmk');
  marks.innerHTML = new Array(F.length).join('<i class="hide"></i>');
  box.appendChild(marks);
  var say = asay(box);
  function arc(p, start, len){ p.setAttribute('d', len < .5 ? 'M 0 0' : trArc(O, R, start - len, start)); }
  box.__at = -1;
  box.__paint = function(){
    var st = trStep(marks, F.length);
    if(st === box.__at) return;
    var prev = box.__at; box.__at = st;
    for(var i = 1; i <= 5; i++) box.classList.toggle('s' + i, st >= i);
    say.textContent = F[st];
    if(st === 1 && prev === 0){ arc(p2, T[3], 0); atween(box, 0, arc1, 700, function(v){ arc(p1, T[1], v); }); }
    else if(st === 2 && prev === 1){ arc(p1, T[1], arc1); atween(box, 0, arc2, 700, function(v){ arc(p2, T[3], v); }); }
    else {
      if(box.__tw) cancelAnimationFrame(box.__tw);
      arc(p1, T[1], st >= 1 ? arc1 : 0); arc(p2, T[3], st >= 2 ? arc2 : 0);
    }
    fit();
  };
  box.__paint();
});

/* ─────────────────────────────────────────────────────────────────────
   C47 · .qcirc — описаний чотирикутник: кольорові відрізки дотичних
     <div class="qcirc" data-at="190,70,-20,-100"></div>
     Пробіл — з вершини A два рівні відрізки дотичних (a), далі b, потім
     c і d; сторони AB і CD злітають у смужку a + b + c + d, сторони AD і
     BC — у другу; смужки однакові → AB + CD = AD + BC.
     data-at — де на колі точки дотику сторін AB, BC, CD, DA (градуси,
     за годинниковою стрілкою); data-labels="A,B,C,D,P,L,K,T" — свої букви
     (вершини, потім точки дотику на AB, BC, CD, DA).
   ───────────────────────────────────────────────────────────────────── */
$$('.qcirc').forEach(function(box){
  var L = (box.dataset.labels || 'A,B,C,D,P,L,K,T').split(',');
  var DEF = [190,70,-20,-100];
  var T = (box.dataset.at || '').split(',').map(Number);
  function gaps(t){ return [0,1,2,3].map(function(i){ return qcCw(t[(i+3)%4], t[i]); }); }
  function ok(t){
    if(t.length !== 4 || t.some(isNaN)) return false;
    var g = gaps(t);
    return g[0] + g[1] + g[2] + g[3] === 360 && Math.min.apply(null, g) >= 50 && Math.max.apply(null, g) <= 130;
  }
  if(!ok(T)) T = DEF;
  var O = [130,140], R = 62, G = gaps(T);               /* G[i] — кут між радіусами біля вершини i */
  var V = G.map(function(g, i){ return qcPt(O, R/Math.cos(g/2*Math.PI/180), T[i] + g/2); });
  var P = T.map(function(a){ return qcPt(O, R, a); });  /* точки дотику на AB, BC, CD, DA */
  var LEN = G.map(function(g){ return R*Math.tan(g/2*Math.PI/180); });
  var NM = ['a','b','c','d'], KS = ['k1','k2','k3','k3'];
  box.textContent = '';
  var s = trSvg(box, '0 0 600 250', 'Чотирикутник, описаний навколо кола');
  s.__n('polygon', {'class':'sh', points:trPts(V)});
  s.__n('circle', {'class':'cr', cx:O[0], cy:O[1], r:R});
  function out(p, k){ var dx = p[0]-O[0], dy = p[1]-O[1], n = Math.sqrt(dx*dx + dy*dy) || 1; return [p[0] + dx/n*k, p[1] + dy/n*k]; }
  /* вершина i тримає два відрізки: до точки дотику i (своя сторона) і (i+3)%4 (попередня) */
  V.forEach(function(v, i){
    [P[i], P[(i+3)%4]].forEach(function(t){
      qcLine(s.__n('line', {'class':'sg g' + i + ' ' + KS[i]}), v, t);
      var m = out([(v[0]+t[0])/2, (v[1]+t[1])/2], 14);
      var e = s.__n('text', {'class':'sl g' + i + ' ' + KS[i]}); e.textContent = NM[i]; trAt(e, m, 0, 6);
    });
  });
  P.forEach(function(p, i){
    s.__n('circle', {'class':'tp', cx:p[0].toFixed(1), cy:p[1].toFixed(1), r:3.5});
    var e = s.__n('text', {'class':'lb'}); e.textContent = L[4+i]; trAt(e, qcPt(O, R - 15, T[i]), 0, 7);
  });
  V.forEach(function(v, i){ var e = s.__n('text', {'class':'lb'}); e.textContent = L[i]; trAt(e, out(v, 16), 0, 7); });
  /* смужки: 1 — AB + CD, 2 — AD + BC; шматок = [вершина, точка дотику, номер відрізка] */
  var sum = LEN[0] + LEN[1] + LEN[2] + LEN[3], X0 = 300, Kx = Math.min(1, 280/sum);
  var ROWS = [
    {y:92,  k:'k4', nm:L[0]+L[1] + ' + ' + L[2]+L[3], pcs:[[V[0],P[0],0],[P[0],V[1],1],[V[2],P[2],2],[P[2],V[3],3]]},
    {y:182, k:'k5', nm:L[0]+L[3] + ' + ' + L[1]+L[2], pcs:[[V[0],P[3],0],[P[3],V[3],3],[V[1],P[1],1],[P[1],V[2],2]]}
  ];
  var FL = [];
  ROWS.forEach(function(r, ri){
    var x = X0, t = s.__n('text', {'class':'st ' + r.k, x:X0, y:r.y - 20}); t.textContent = r.nm;
    r.pcs.forEach(function(pc){
      var w = LEN[pc[2]]*Kx;
      FL.push({set:ri, e:s.__n('line', {'class':'fl g' + pc[2] + ' ' + r.k}), p:pc[0], q:pc[1], P:[x + 1.5, r.y], Q:[x + w - 1.5, r.y]});
      var e = s.__n('text', {'class':'sl g' + pc[2] + ' ' + r.k}); e.textContent = NM[pc[2]]; trAt(e, [x + w/2, r.y + 24]);
      x += w;
    });
  });
  var eq = s.__n('text', {'class':'eq k6', x:X0 + sum*Kx/2, y:147}); eq.textContent = '=';
  var f = el('div', 'tr-f k6'); box.appendChild(f);
  f.innerHTML = L[0]+L[1] + ' + ' + L[2]+L[3] + ' = <b>' + L[0]+L[3] + ' + ' + L[1]+L[2] + '</b>';
  var F = [
    'Чотирикутник ' + L.slice(0,4).join('') + ' описаний навколо кола: коло дотикається до всіх чотирьох сторін — у точках ' + L.slice(4).join(', ') + '.',
    'З вершини ' + L[0] + ' до кола йдуть два відрізки дотичних — ' + L[0]+L[4] + ' і ' + L[0]+L[7] + '. Відрізки дотичних з однієї точки рівні: позначимо їх a.',
    'Так само з вершини ' + L[1] + ': ' + L[1]+L[4] + ' = ' + L[1]+L[5] + ' = b.',
    'З вершини ' + L[2] + ': ' + L[2]+L[5] + ' = ' + L[2]+L[6] + ' = c. З вершини ' + L[3] + ': ' + L[3]+L[6] + ' = ' + L[3]+L[7] + ' = d. Кожна сторона складена з двох кольорових відрізків.',
    'Викладаємо в смужку протилежні сторони ' + L[0]+L[1] + ' і ' + L[2]+L[3] + ': вийшло a + b + c + d.',
    'Тепер дві інші сторони — ' + L[0]+L[3] + ' і ' + L[1]+L[2] + ': a + d + b + c.',
    'Смужки однакові: вони з тих самих чотирьох відрізків. Отже, ' + L[0]+L[1] + ' + ' + L[2]+L[3] + ' = ' + L[0]+L[3] + ' + ' + L[1]+L[2] + ' — суми протилежних сторін рівні.'
  ];
  var marks = el('div', 'hmk');
  marks.innerHTML = new Array(F.length).join('<i class="hide"></i>');
  box.appendChild(marks);
  var say = asay(box);
  function place(set, k){
    FL.forEach(function(o){
      if(o.set !== set) return;
      qcLine(o.e, [o.p[0] + (o.P[0]-o.p[0])*k, o.p[1] + (o.P[1]-o.p[1])*k],
                  [o.q[0] + (o.Q[0]-o.q[0])*k, o.q[1] + (o.Q[1]-o.q[1])*k]);
    });
  }
  box.__at = -1;
  box.__paint = function(){
    var st = trStep(marks, F.length);
    if(st === box.__at) return;
    var prev = box.__at; box.__at = st;
    for(var i = 1; i <= 6; i++) box.classList.toggle('s' + i, st >= i);
    say.textContent = F[st];
    if(st === 4 && prev === 3){ place(1, 0); atween(box, 0, 1, 900, function(k){ place(0, k); }); }
    else if(st === 5 && prev === 4){ place(0, 1); atween(box, 0, 1, 900, function(k){ place(1, k); }); }
    else {
      if(box.__tw) cancelAnimationFrame(box.__tw);
      place(0, st >= 4 ? 1 : 0); place(1, st >= 5 ? 1 : 0);
    }
    fit();
  };
  box.__paint();
});

/* ─────────────────────────────────────────────────────────────────────
   C51 · .thales — теорема Фалеса: рівні відрізки переходять на другу сторону
     <div class="thales" data-n="3" data-a="3" data-angle="18" data-turn="36"></div>
     Пробіл — на одній стороні кута рівні відрізки (риски, по data-a см);
     через точки ростуть паралельні прямі; на другій стороні — рівні
     відрізки з довжинами; другу сторону повертають (data-angle → data-turn):
     числа біжать, але між собою лишаються рівні; останній крок — теорема.
     data-n — скільки точок (3–5); data-labels="O,A,B" — свої букви.
   ───────────────────────────────────────────────────────────────────── */
function thSub(n){ return String(n).split('').map(function(d){ return '₀₁₂₃₄₅₆₇₈₉'[+d]; }).join(''); }
function thRad(x){ return x*Math.PI/180; }
/* Ланцюжок рівних відрізків між сусідніми точками: «A₁A₂ = A₂A₃ = …»;
   з багатьма відрізками — перші два, «…» і останній */
function thSeg(names){
  var out = [];
  for(var i = 0; i + 1 < names.length; i++) out.push(names[i] + names[i+1]);
  if(out.length > 4) out = [out[0], out[1], '…', out[out.length - 1]];
  return out.join(' = ');
}
function thPts(P, from, to){ var r = []; for(var k = from; k <= to; k++) r.push(P + thSub(k)); return r; }
$$('.thales').forEach(function(box){
  var L = (box.dataset.labels || 'O,A,B').split(',');
  var n = Math.max(3, Math.min(5, +box.dataset.n || 3));
  var a = +String(box.dataset.a || '3').replace(',', '.') || 3;
  function cl(v, d){ v = +v; return isNaN(v) || !v ? d : Math.max(10, Math.min(45, v)); }
  var b0 = cl(box.dataset.angle, 18), b1 = cl(box.dataset.turn, 36);
  var G = 75;                                           /* напрям паралельних прямих */
  var O = [0, 0], d = 330/(n + .6), T = [];
  for(var k = 0; k < n; k++) T.push(d*.6 + k*d);
  var A = T.map(function(t){ return [O[0] + t, O[1]]; });
  function Bs(beta){ return T.map(function(t){ return qcPt(O, t*Math.sin(thRad(G))/Math.sin(thRad(G - beta)), beta); }); }
  function blen(beta){ return Math.round(a*Math.sin(thRad(G))/Math.sin(thRad(G - beta))*10)/10; }
  /* рамка креслення — за всіма положеннями другої сторони */
  var X0 = -30, X1 = A[n-1][0] + 60, Y0 = 0;
  for(var j = 0; j <= 8; j++){
    var bb = Bs(b0 + (b1 - b0)*j/8), rr = bb[n-1];
    var top = qcPt(O, Math.sqrt(rr[0]*rr[0] + rr[1]*rr[1]) + 45, b0 + (b1 - b0)*j/8);
    X0 = Math.min(X0, bb[0][0] - 40); X1 = Math.max(X1, top[0] + 30); Y0 = Math.min(Y0, top[1] - 30);
  }
  box.textContent = '';
  var s = trSvg(box, X0.toFixed(0) + ' ' + Y0.toFixed(0) + ' ' + (X1 - X0).toFixed(0) + ' ' + (62 - Y0).toFixed(0), 'Теорема Фалеса: паралельні прямі перетинають сторони кута');
  qcLine(s.__n('line', {'class':'sd'}), O, [X1 - 20, O[1]]);
  var sideB = s.__n('line', {'class':'sd'});
  var PL = A.map(function(){ return s.__n('line', {'class':'pl2'}); });
  var TB = [], NB = [], BP = [], BL = [];
  for(k = 0; k < n; k++){
    if(k < n - 1){
      trTick(s.__n('line', {'class':'tk ka'}), A[k], A[k+1]);
      var e = s.__n('text', {'class':'nm ka'}); e.textContent = anum(a) + ' см';
      trAt(e, [(A[k][0] + A[k+1][0])/2, O[1]], 0, 50);
      TB.push(s.__n('line', {'class':'tk kb'}));
      NB.push(s.__n('text', {'class':'nm kb'}));
    }
    s.__n('circle', {'class':'pt ka', cx:A[k][0].toFixed(1), cy:A[k][1], r:4});
    var t = s.__n('text', {'class':'lb ka'}); t.textContent = L[1] + thSub(k + 1); trAt(t, A[k], 0, 27);
    BP.push(s.__n('circle', {'class':'pt kb', r:4}));
    BL.push(s.__n('text', {'class':'lb kb'})); BL[k].textContent = L[2] + thSub(k + 1);
  }
  var ol = s.__n('text', {'class':'lb'}); ol.textContent = L[0]; trAt(ol, O, -16, 8);
  function draw(beta, g){
    var B = Bs(beta), last = B[n-1];
    var r = Math.sqrt(Math.pow(last[0] - O[0], 2) + Math.pow(last[1] - O[1], 2));
    qcLine(sideB, O, qcPt(O, r + 45, beta));
    var u = [Math.cos(thRad(beta)), -Math.sin(thRad(beta))], nv = [u[1], -u[0]];
    var w = [Math.cos(thRad(G)), -Math.sin(thRad(G))];
    PL.forEach(function(e, i){
      var q = [B[i][0] + w[0]*16, B[i][1] + w[1]*16];
      qcLine(e, [A[i][0] - w[0]*14, A[i][1] - w[1]*14],
                [A[i][0] + (q[0] - A[i][0])*g, A[i][1] + (q[1] - A[i][1])*g]);
    });
    var txt = anum(blen(beta)) + ' см';
    for(var i = 0; i < n; i++){
      BP[i].setAttribute('cx', B[i][0].toFixed(1)); BP[i].setAttribute('cy', B[i][1].toFixed(1));
      trAt(BL[i], [B[i][0] + u[0]*14 + nv[0]*18, B[i][1] + u[1]*14 + nv[1]*18], 0, 7);
      if(i < n - 1){
        trTick(TB[i], B[i], B[i+1]);
        trAt(NB[i], [(B[i][0] + B[i+1][0])/2 + nv[0]*26, (B[i][1] + B[i+1][1])/2 + nv[1]*26], 0, 6);
        NB[i].textContent = txt;
      }
    }
  }
  var f = el('div', 'tr-f'); box.appendChild(f);
  f.innerHTML = thSeg(thPts(L[1], 1, n)) + ' ⇒ <b>' + thSeg(thPts(L[2], 1, n)) + '</b>';
  var pts = thPts(L[1], 1, n);
  var F = [
    'Кут з вершиною ' + L[0] + '. Проведемо паралельні прямі, що перетинають обидві його сторони. Що вийде на сторонах?',
    'На одній стороні відкладемо рівні відрізки: ' + thSeg(thPts(L[1], 1, n)) + ' = ' + anum(a) + ' см.',
    'Через точки ' + pts.join(', ') + ' проводимо паралельні прямі до перетину з другою стороною кута.',
    'На другій стороні теж рівні відрізки: ' + thSeg(thPts(L[2], 1, n)) + ' = ' + anum(blen(b0)) + ' см.',
    'Повертаємо другу сторону: тепер кожен відрізок ' + anum(blen(b1)) + ' см — довжина інша, але відрізки знову рівні між собою.',
    'Теорема Фалеса: якщо паралельні прямі, які перетинають сторони кута, відтинають на одній стороні рівні відрізки, то вони відтинають рівні відрізки і на другій стороні.'
  ];
  var marks = el('div', 'hmk');
  marks.innerHTML = new Array(F.length).join('<i class="hide"></i>');
  box.appendChild(marks);
  var say = asay(box);
  box.__at = -1;
  box.__paint = function(){
    var st = trStep(marks, F.length);
    if(st === box.__at) return;
    var prev = box.__at; box.__at = st;
    for(var i = 1; i <= 5; i++) box.classList.toggle('s' + i, st >= i);
    say.textContent = F[st];
    if(st === 2 && prev === 1) atween(box, 0, 1, 900, function(g){ if(box.__at === 2) draw(b0, g); });
    else if(st === 4 && prev === 3) atween(box, b0, b1, 1400, function(v){ if(box.__at === 4) draw(v, 1); });
    else {
      if(box.__tw) cancelAnimationFrame(box.__tw);
      draw(st >= 4 ? b1 : b0, st >= 2 ? 1 : 0);
    }
    fit();
  };
  box.__paint();
});

/* ─────────────────────────────────────────────────────────────────────
   C51a · .thgen — узагальнена теорема Фалеса: пропорційні відрізки
     <div class="thgen" data-ratio="2:3" data-angle="22" data-turn="38"></div>
     Кут O, AB ∥ CD (жирні). Пробіл — OA і AC розбиваються на рівні
     частинки (p і q); через точки поділу ростуть паралельні; на другій
     стороні теж p і q рівних частинок; OA, OB і AC, BD фарбуються,
     OA : AC = OB : BD = p : q; другу сторону повертають — довжини інші,
     частинок так само; останній крок — теорема.
     data-labels="O,A,C,B,D" — свої букви; p + q ≤ 8.
   ───────────────────────────────────────────────────────────────────── */
$$('.thgen').forEach(function(box){
  var L = (box.dataset.labels || 'O,A,C,B,D').split(',');
  var R = String(box.dataset.ratio || '2:3').split(':').map(Number);
  var p = Math.max(1, R[0] || 2), q = Math.max(1, R[1] || 3);
  if(p + q > 8){ p = 2; q = 3; }
  var N = p + q;
  function cl(v, d){ v = +v; return isNaN(v) || !v ? d : Math.max(10, Math.min(45, v)); }
  var b0 = cl(box.dataset.angle, 22), b1 = cl(box.dataset.turn, 38);
  var G = 70, O = [0, 0], d = 380/(N + .5), T = [];
  for(var k = 1; k <= N; k++) T.push(k*d);
  var A = T.map(function(t){ return [t, 0]; });
  function Bs(beta){ return T.map(function(t){ return qcPt(O, t*Math.sin(thRad(G))/Math.sin(thRad(G - beta)), beta); }); }
  var X0 = -30, X1 = A[N-1][0] + 50, Y0 = 0;
  for(var j = 0; j <= 8; j++){
    var bt = b0 + (b1 - b0)*j/8, rr = Bs(bt)[N-1];
    var top = qcPt(O, Math.sqrt(rr[0]*rr[0] + rr[1]*rr[1]) + 40, bt);
    X1 = Math.max(X1, top[0] + 30); Y0 = Math.min(Y0, top[1] - 30);
  }
  box.textContent = '';
  var s = trSvg(box, X0.toFixed(0) + ' ' + Y0.toFixed(0) + ' ' + (X1 - X0).toFixed(0) + ' ' + (66 - Y0).toFixed(0), 'Узагальнена теорема Фалеса: паралельні прямі відтинають пропорційні відрізки');
  /* кольорові відрізки — під сторонами */
  var cA1 = s.__n('line', {'class':'g1'}), cA2 = s.__n('line', {'class':'g2'});
  var cB1 = s.__n('line', {'class':'g1'}), cB2 = s.__n('line', {'class':'g2'});
  qcLine(cA1, O, A[p-1]); qcLine(cA2, A[p-1], A[N-1]);
  qcLine(s.__n('line', {'class':'sd'}), O, [X1 - 15, 0]);
  var sideB = s.__n('line', {'class':'sd'});
  var PL = [];
  for(k = 0; k < N; k++) PL.push(s.__n('line', {'class': (k === p-1 || k === N-1) ? 'pm' : 'pl2'}));
  var DB = [];
  for(k = 0; k < N; k++){
    var main = (k === p-1 || k === N-1);
    s.__n('circle', {'class':'pt' + (main ? '' : ' du'), cx:A[k][0].toFixed(1), cy:0, r: main ? 4.5 : 3.2});
    DB.push(s.__n('circle', {'class':'pt' + (main ? '' : ' dv'), r: main ? 4.5 : 3.2}));
  }
  var nA1 = s.__n('text', {'class':'nm du'}), nA2 = s.__n('text', {'class':'nm du'});
  nA1.textContent = p + ' ч.'; nA2.textContent = q + ' ч.';
  trAt(nA1, [A[p-1][0]/2, 0], 0, 46); trAt(nA2, [(A[p-1][0] + A[N-1][0])/2, 0], 0, 46);
  var nB1 = s.__n('text', {'class':'nm dv'}), nB2 = s.__n('text', {'class':'nm dv'});
  nB1.textContent = p + ' ч.'; nB2.textContent = q + ' ч.';
  function lab(t, P, dx, dy){ var e = s.__n('text', {'class':'lb'}); e.textContent = t; trAt(e, P, dx, dy); return e; }
  lab(L[0], O, -16, 8); lab(L[1], A[p-1], 0, 27); lab(L[2], A[N-1], 0, 27);
  var lB = lab(L[3], [0, 0]), lD = lab(L[4], [0, 0]);
  function draw(beta, g){
    var B = Bs(beta), last = B[N-1];
    var r = Math.sqrt(last[0]*last[0] + last[1]*last[1]);
    qcLine(sideB, O, qcPt(O, r + 40, beta));
    qcLine(cB1, O, B[p-1]); qcLine(cB2, B[p-1], B[N-1]);
    var u = [Math.cos(thRad(beta)), -Math.sin(thRad(beta))], nv = [u[1], -u[0]];
    var w = [Math.cos(thRad(G)), -Math.sin(thRad(G))];
    PL.forEach(function(e, i){
      var gg = (i === p-1 || i === N-1) ? 1 : g;
      var qq = [B[i][0] + w[0]*16, B[i][1] + w[1]*16];
      qcLine(e, [A[i][0] - w[0]*14, A[i][1] - w[1]*14],
                [A[i][0] + (qq[0] - A[i][0])*gg, A[i][1] + (qq[1] - A[i][1])*gg]);
    });
    for(var i = 0; i < N; i++){ DB[i].setAttribute('cx', B[i][0].toFixed(1)); DB[i].setAttribute('cy', B[i][1].toFixed(1)); }
    trAt(lB, [B[p-1][0] + u[0]*14 + nv[0]*18, B[p-1][1] + u[1]*14 + nv[1]*18], 0, 7);
    trAt(lD, [last[0] + u[0]*14 + nv[0]*18, last[1] + u[1]*14 + nv[1]*18], 0, 7);
    trAt(nB1, [B[p-1][0]/2 + nv[0]*30, B[p-1][1]/2 + nv[1]*30], 0, 6);
    trAt(nB2, [(B[p-1][0] + last[0])/2 + nv[0]*30, (B[p-1][1] + last[1])/2 + nv[1]*30], 0, 6);
  }
  var f = el('div', 'tr-f'); box.appendChild(f);
  f.innerHTML = L[0] + L[1] + ' : ' + L[1] + L[2] + ' = <b>' + L[0] + L[3] + ' : ' + L[3] + L[4] + '</b> = ' + p + ' : ' + q;
  var F = [
    'Кут ' + L[0] + ', ' + L[1] + L[3] + ' ∥ ' + L[2] + L[4] + '. Порівняємо відношення ' + L[0] + L[1] + ' : ' + L[1] + L[2] + ' і ' + L[0] + L[3] + ' : ' + L[3] + L[4] + '.',
    'Розібʼємо сторону на рівні частинки: ' + L[0] + L[1] + ' — ' + p + ' ч., ' + L[1] + L[2] + ' — ' + q + ' ч.',
    'Через кожну точку поділу проводимо пряму, паралельну ' + L[1] + L[3] + '.',
    'За теоремою Фалеса на другій стороні частинки теж рівні: ' + L[0] + L[3] + ' — ' + p + ' ч., ' + L[3] + L[4] + ' — ' + q + ' ч.',
    'Отже, обидва відношення дорівнюють ' + p + ' : ' + q + ' — відрізки пропорційні.',
    'Повертаємо другу сторону: довжини інші, а частинок так само ' + p + ' і ' + q + ' — відношення те саме.',
    'Узагальнена теорема Фалеса: паралельні прямі, які перетинають сторони кута, відтинають на сторонах кута пропорційні відрізки.'
  ];
  var marks = el('div', 'hmk');
  marks.innerHTML = new Array(F.length).join('<i class="hide"></i>');
  box.appendChild(marks);
  var say = asay(box);
  box.__at = -1;
  box.__paint = function(){
    var st = trStep(marks, F.length);
    if(st === box.__at) return;
    var prev = box.__at; box.__at = st;
    for(var i = 1; i <= 6; i++) box.classList.toggle('s' + i, st >= i);
    say.textContent = F[st];
    if(st === 2 && prev === 1) atween(box, 0, 1, 900, function(g){ if(box.__at === 2) draw(b0, g); });
    else if(st === 5 && prev === 4) atween(box, b0, b1, 1400, function(v){ if(box.__at === 5) draw(v, 1); });
    else {
      if(box.__tw) cancelAnimationFrame(box.__tw);
      draw(st >= 5 ? b1 : b0, st >= 2 ? 1 : 0);
    }
    fit();
  };
  box.__paint();
});

/* ─────────────────────────────────────────────────────────────────────
   C51b · .simtri — подібні трикутники: накладання кутів
     <div class="simtri" data-sides="8,10,12" data-k="2" data-turn="40"></div>
     Більший △ABC і менший △A₁B₁C₁, повернутий. Пробіл — менший
     повертається й лягає кутом A₁ на кут A (∠A = ∠A₁), далі B₁ на B, C₁
     на C — кожна пара рівних кутів фарбується своїм кольором; менший
     вертається на місце, відповідні сторони фарбуються парами з
     довжинами; під ними відношення AB/A₁B₁ = … = k; останній крок —
     означення: △ABC ∼ △A₁B₁C₁, k — коефіцієнт подібності.
     data-sides — AB, BC, CA більшого (через кому або «;», якщо є
     десяткові); data-k — у скільки разів він більший (1,2…4);
     data-turn — поворот меншого на старті (−90…90°);
     data-labels="A,B,C,A₁,B₁,C₁" — свої букви, порядок = відповідність.
   ───────────────────────────────────────────────────────────────────── */
$$('.simtri').forEach(function(box){
  var L = (box.dataset.labels || '').split(',');
  if(L.length !== 6) L = 'A,B,C,A₁,B₁,C₁'.split(',');
  var raw = box.dataset.sides || '8,10,12';
  var S = raw.split(/;/.test(raw) ? ';' : ',').map(function(v){ return parseFloat(String(v).replace(',', '.')); });
  function tri(t){ return t.length === 3 && t.every(function(v){ return v > 0; }) &&
    t[0] < t[1] + t[2] && t[1] < t[0] + t[2] && t[2] < t[0] + t[1]; }
  if(!tri(S)) S = [8,10,12];
  var k = parseFloat(String(box.dataset.k || '2').replace(',', '.'));
  if(!(k >= 1.2 && k <= 4)) k = 2;
  /* data-mode="eq" (з 19.11.2026, 7-І геом. 24) — РІВНІ трикутники: k = 1, другий лягає
     на перший повністю; далі відповідні кути, відповідні сторони рівні, запис △ABC = △KLM */
  /* data-mode="esas" | "easa" (з 25.11.2026, 7-І геом. 25) — ПЕРША й ДРУГА ОЗНАКИ РІВНОСТІ:
     геометрія як у eq (k = 1), кроки — як в ознаках подібності: лише дане в ознаці, далі накладання */
  /* data-mode="esss" (з 15.12.2026, 7-І геом. 31) — ТРЕТЯ ОЗНАКА РІВНОСТІ: три пари рівних сторін,
     далі накладання — сторона на сторону, третя вершина однозначна (дві відстані від кінців) */
  var EQ = /^(eq|esas|easa|esss)$/.test(box.dataset.mode || '');
  if(EQ) k = 1;
  var turn = parseFloat(box.dataset.turn); if(isNaN(turn)) turn = 40;
  turn = Math.max(-90, Math.min(90, turn));
  /* A — ліва нижня, C — права нижня, B — угорі; AB = S[0], BC = S[1], CA = S[2] */
  var c = S[0], a = S[1], b = S[2];
  var bx = (c*c + b*b - a*a)/(2*b), by = Math.sqrt(Math.max(1e-6, c*c - bx*bx));
  var x0 = Math.min(0, bx), x1 = Math.max(b, bx);
  var sc = Math.min(250/(x1 - x0), 180/by) * (EQ ? 0.78 : 1);
  var A = [40 + (0 - x0)*sc, 225], C = [40 + (b - x0)*sc, 225], B = [40 + (bx - x0)*sc, 225 - by*sc];
  var V = [A, B, C];
  var G = [(A[0]+B[0]+C[0])/3, (A[1]+B[1]+C[1])/3];
  var loc = V.map(function(p){ return [(p[0]-G[0])/k, (p[1]-G[1])/k]; });   /* менший — відносно свого центра */
  var R0 = Math.max.apply(null, loc.map(function(p){ return Math.sqrt(p[0]*p[0] + p[1]*p[1]); }));
  var right = Math.max(A[0], B[0], C[0]);
  var P0 = {t:turn, c:[right + 40 + R0, EQ ? 150 : 130]};
  var W = P0.c[0] + R0 + 30;
  /* data-mode="lem" — менший одразу лежить у куті A більшого (пряма B₁C₁ ∥ BC), справа місця не треба */
  if(box.dataset.mode === 'lem'){ P0 = at(0); W = right + 40; }
  function at(i){ var v = V[i]; return {t:0, c:[v[0] + (G[0]-v[0])/k, v[1] + (G[1]-v[1])/k]}; }
  var POSE = [P0, at(0), at(1), at(2), P0, P0, P0];
  var n1 = L[0]+L[1]+L[2], n2 = L[3]+L[4]+L[5];
  box.textContent = '';
  var s = trSvg(box, '0 0 ' + W.toFixed(0) + (EQ ? ' 280' : ' 260'), (EQ ? 'Рівні трикутники ' : 'Подібні трикутники ') + n1 + ' і ' + n2);
  var PR = [[0,1],[1,2],[2,0]];                         /* сторони: AB, BC, CA */
  s.__n('polygon', {'class':'bg', points:trPts(V)});
  PR.forEach(function(q, i){ qcLine(s.__n('line', {'class':'sd p' + i}), V[q[0]], V[q[1]]); });
  V.forEach(function(v, i){                              /* дуг стільки, який кут: 1, 2, 3 */
    for(var j = 0; j <= i; j++) s.__n('path', {'class':'ar a' + i, d:qcAng(v, V[(i+2)%3], V[(i+1)%3], 30 + 7*j, 0).d});
  });
  function out(p, o, d){
    var dx = p[0]-o[0], dy = p[1]-o[1], l = Math.sqrt(dx*dx + dy*dy) || 1;
    return [p[0] + dx/l*d, p[1] + dy/l*d];
  }
  V.forEach(function(v, i){ var t = s.__n('text', {'class':'lb'}); t.textContent = L[i]; trAt(t, out(v, G, 20), 0, 7); });
  function sideLab(P, Q, o, txt, cls){
    var m = [(P[0]+Q[0])/2, (P[1]+Q[1])/2], t = s.__n('text', {'class':'ln ' + cls});
    t.textContent = txt; trAt(t, out(m, o, 17), 0, 6); return t;
  }
  PR.forEach(function(q, i){ sideLab(V[q[0]], V[q[1]], G, anum(S[i]), 't' + i); });
  /* менший трикутник — група, яку повертаємо й переносимо */
  var g = s.__n('g', {'class':'sm'});
  function gn(t, at){ var e = s.__n(t, at); g.appendChild(e); return e; }
  gn('polygon', {'class':'smf', points:trPts(loc)});
  PR.forEach(function(q, i){ qcLine(gn('line', {'class':'sd p' + i}), loc[q[0]], loc[q[1]]); });
  loc.forEach(function(v, i){
    for(var j = 0; j <= i; j++) gn('path', {'class':'ar a' + i, d:qcAng(v, loc[(i+2)%3], loc[(i+1)%3], 19 + 6*j, 0).d});
  });
  var SL = [3,4,5].map(function(i){ var t = s.__n('text', {'class':'lb'}); t.textContent = L[i]; return t; });
  function world(P){
    var r = P.t*Math.PI/180, co = Math.cos(r), si = Math.sin(r);
    return loc.map(function(p){ return [P.c[0] + p[0]*co - p[1]*si, P.c[1] + p[0]*si + p[1]*co]; });
  }
  var w0 = world(P0);
  PR.forEach(function(q, i){ sideLab(w0[q[0]], w0[q[1]], P0.c, anum(S[i]/k), 'lsm t' + i); });
  function draw(P){
    g.setAttribute('transform', 'translate(' + P.c[0].toFixed(1) + ' ' + P.c[1].toFixed(1) + ') rotate(' + P.t.toFixed(2) + ')');
    world(P).forEach(function(p, i){
      var hit = Math.abs(p[0]-V[i][0]) + Math.abs(p[1]-V[i][1]) < 2;
      trAt(SL[i], out(p, P.c, 18), 0, 7);
      SL[i].style.opacity = hit ? 0 : '';               /* вершина лягла на вершину — буква ховається за дугами */
    });
  }
  function fr(n, d){ return '<span class="fr"><span class="n">' + n + '</span><span class="d">' + d + '</span></span>'; }
  var sn = [L[0]+L[1], L[1]+L[2], L[2]+L[0]], sm = [L[3]+L[4], L[4]+L[5], L[5]+L[3]];
  var q = el('div', 'tr-f st-q'); box.appendChild(q);
  q.innerHTML = [0,1,2].map(function(i){
    return '<span class="q' + i + '">' + fr(sn[i], sm[i]) + ' = ' + fr(anum(S[i]), anum(S[i]/k)) + ' = ' + anum(k) + '</span>';
  }).join('');
  var dn = el('div', 'tr-f st-d'); box.appendChild(dn);
  dn.innerHTML = '△' + n1 + ' ∼ △' + n2 + ':&ensp;' + fr(sn[0], sm[0]) + ' = ' + fr(sn[1], sm[1]) + ' = ' + fr(sn[2], sm[2]) + ' = <b>k = ' + anum(k) + '</b>';
  if(EQ){
    q.innerHTML = [0,1,2].map(function(i){ return '<span class="q' + i + '">' + sn[i] + ' = ' + sm[i] + '</span>'; }).join('') +
      [0,1,2].map(function(i){ return '<span class="q' + i + '">∠' + L[i] + ' = ∠' + L[i+3] + '</span>'; }).join('');
    dn.innerHTML = '<b>△' + n1 + ' = △' + n2 + '</b>';
  }
  var F = [
    'Два трикутники різного розміру: △' + n1 + ' і △' + n2 + '. Чи однакова в них форма?',
    'Повертаємо △' + n2 + ' і кладемо кут ' + L[3] + ' на кут ' + L[0] + ' — кути збіглися: ∠' + L[0] + ' = ∠' + L[3] + '.',
    'Тепер кут ' + L[4] + ' на кут ' + L[1] + ' — теж збіглися: ∠' + L[1] + ' = ∠' + L[4] + '.',
    'І кут ' + L[5] + ' на кут ' + L[2] + ': ∠' + L[2] + ' = ∠' + L[5] + '. Рівні кути — відповідні, їхні вершини — відповідні вершини.',
    'Відповідні сторони сполучають відповідні вершини: ' + sn[0] + ' і ' + sm[0] + ', ' + sn[1] + ' і ' + sm[1] + ', ' + sn[2] + ' і ' + sm[2] + '.',
    'Ділимо кожну сторону на відповідну — щоразу ' + anum(k) + '. Відповідні сторони пропорційні.',
    'Кути рівні, сторони пропорційні — трикутники подібні: △' + n1 + ' ∼ △' + n2 + '. Число k = ' + anum(k) + ' — коефіцієнт подібності.'
  ];
  if(EQ) F = [
    'Два трикутники: △' + n1 + ' і △' + n2 + '. Чи можна сумістити їх накладанням?',
    'Накладаємо △' + n2 + ' на △' + n1 + ' — збіглися повністю, отже, трикутники рівні. Вершина ' + L[3] + ' лягла на ' + L[0] + ': ∠' + L[0] + ' = ∠' + L[3] + '.',
    'Вершина ' + L[4] + ' лягла на ' + L[1] + ': ∠' + L[1] + ' = ∠' + L[4] + '.',
    'Вершина ' + L[5] + ' лягла на ' + L[2] + ': ∠' + L[2] + ' = ∠' + L[5] + '. Кути, що сумістилися, — відповідні.',
    'Сторони, що сумістилися, — відповідні, вони рівні: ' + sn[0] + ' і ' + sm[0] + ', ' + sn[1] + ' і ' + sm[1] + ', ' + sn[2] + ' і ' + sm[2] + '.',
    'У рівних трикутників відповідні сторони й відповідні кути рівні.',
    'Записуємо так, щоб відповідні вершини стояли на однакових місцях: △' + n1 + ' = △' + n2 + '.'
  ];
  /* data-mode="lem" | "aa" | "sas" | "sss" (з 23.11.2026, 8-К геом. 24) — ЛЕМА й ТРИ ОЗНАКИ
     подібності. Кроками підсвічується лише те, що дано в ознаці (кути — дугами, сторони —
     кольором і відношенням = k); далі менший лягає кутом A₁ на кут A — B₁C₁ стає ∥ BC, і
     лема (пряма, паралельна стороні, відтинає подібний) дає висновок. lem — менший уже
     в куті A: ∠A спільний, ∠B = ∠B₁ і ∠C = ∠C₁ відповідні, сторони пропорційні.
     Кроки — класи k-* (накопичуються) замість s1…s6. */
  var CR = /^(lem|aa|sas|sss|esas|easa|esss)$/.test(box.dataset.mode || '') ? box.dataset.mode : '', KS = null;
  if(CR){
    box.classList.add('cr');
    var A0 = at(0);
    POSE = CR === 'lem' ? [P0,P0,P0,P0,P0,P0] : [P0,P0,P0,P0,A0,A0];
    var an = function(i, pre){ return '<span class="qa' + i + '">' + (pre || '') + '∠' + L[i] + ' = ∠' + L[i+3] + '</span>'; };
    var rt = function(i){ return '<span class="q' + i + '">' + fr(sn[i], sm[i]) + ' = ' + fr(anum(S[i]), anum(S[i]/k)) + ' = ' + anum(k) + '</span>'; };
    var NM = {aa:'за двома кутами', sas:'за двома сторонами й кутом між ними', sss:'за трьома сторонами'};
    var ov = 'Кладемо кут ' + L[3] + ' на кут ' + L[0] + ': сторона ' + L[4]+L[5] + ' лягла паралельно ' + L[1]+L[2];
    var lm = 'За лемою відтятий трикутник подібний △' + n1 + '. Отже, △' + n1 + ' ∼ △' + n2 + ' — ';
    var eqs = function(i){ return '<span class="q' + i + '">' + sn[i] + ' = ' + sm[i] + '</span>'; };
    if(CR === 'esas' || CR === 'easa' || CR === 'esss'){
      var EN = CR === 'esas' ? 'за двома сторонами і кутом між ними' : CR === 'easa' ? 'за стороною і двома прилеглими кутами' : 'за трьома сторонами';
      var fin = 'Усі три вершини збіглися — трикутники рівні: △' + n1 + ' = △' + n2 + ' — ' + EN + '.';
      if(CR === 'esss'){
        KS = [[], ['t0'], ['t1'], ['t2'], ['ov'], ['dn']];
        q.innerHTML = eqs(0) + eqs(1) + eqs(2);
        F = [
          'Чи рівні △' + n1 + ' і △' + n2 + '? Кутів не знаємо — порівняємо лише три сторони.',
          'Дано: ' + sn[0] + ' = ' + sm[0] + '.',
          'Дано: ' + sn[1] + ' = ' + sm[1] + '.',
          'Дано: ' + sn[2] + ' = ' + sm[2] + ' — усі три пари сторін рівні.',
          'Накладаємо: ' + L[3]+L[4] + ' — на ' + L[0]+L[1] + ' (сторони рівні). Точка ' + L[5] + ' віддалена від ' + L[3] + ' на ' + sm[2] + ', а від ' + L[4] + ' — на ' + sm[1] + '; з цього боку від ' + L[0]+L[1] + ' така точка одна — ' + L[2] + '. Тож ' + L[5] + ' лягла на ' + L[2] + '.',
          fin
        ];
      } else if(CR === 'esas'){
        KS = [[], ['a0'], ['t0'], ['t2'], ['ov'], ['dn']];
        q.innerHTML = an(0) + eqs(0) + eqs(2);
        F = [
          'Чи рівні △' + n1 + ' і △' + n2 + '? Порівняємо лише дві сторони й кут між ними.',
          'Дано: ∠' + L[0] + ' = ∠' + L[3] + '.',
          'Дано: ' + sn[0] + ' = ' + sm[0] + ' — одна сторона цього кута.',
          'Дано: ' + sn[2] + ' = ' + sm[2] + ' — друга сторона того самого кута.',
          'Накладаємо: ' + L[3] + ' — на ' + L[0] + '; кути рівні, тож промінь ' + L[3]+L[4] + ' ліг на ' + L[0]+L[1] + ', а ' + L[3]+L[5] + ' — на ' + L[0]+L[2] + '. Відрізки рівні, тож ' + L[4] + ' лягла на ' + L[1] + ', а ' + L[5] + ' — на ' + L[2] + '.',
          fin
        ];
      } else {
        KS = [[], ['t0'], ['a0'], ['a1'], ['ov'], ['dn']];
        q.innerHTML = eqs(0) + an(0) + an(1);
        F = [
          'Чи рівні △' + n1 + ' і △' + n2 + '? Порівняємо лише одну сторону й два кути при ній.',
          'Дано: ' + sn[0] + ' = ' + sm[0] + '.',
          'Дано: ∠' + L[0] + ' = ∠' + L[3] + ' — кут при цій стороні.',
          'Дано: ∠' + L[1] + ' = ∠' + L[4] + ' — другий кут при тій самій стороні.',
          'Накладаємо: ' + L[3] + ' — на ' + L[0] + ', ' + L[4] + ' — на ' + L[1] + ' (сторони рівні). Кути рівні, тож промінь ' + L[3]+L[5] + ' ліг на ' + L[0]+L[2] + ', а ' + L[4]+L[5] + ' — на ' + L[1]+L[2] + ': точка ' + L[5] + ', де вони перетинаються, лягла на ' + L[2] + '.',
          fin
        ];
      }
      dn.innerHTML = '<b>△' + n1 + ' = △' + n2 + '</b> — ' + EN;
    } else if(CR === 'lem'){
      KS = [[], ['a0'], ['a1'], ['a2'], ['r'], ['dn']];
      q.innerHTML = '<span class="qa0">∠' + L[0] + ' — спільний</span>' + an(1) + an(2) +
        '<span class="qlr">' + fr(L[3]+L[4], L[0]+L[1]) + ' = ' + fr(L[3]+L[5], L[0]+L[2]) + ' = ' + fr(L[4]+L[5], L[1]+L[2]) + '</span>';
      dn.innerHTML = '<b>△' + n1 + ' ∼ △' + n2 + '</b>';
      F = [
        'Пряма ' + L[4]+L[5] + ' паралельна стороні ' + L[1]+L[2] + ' і перетинає дві інші сторони. Чи подібний відтятий △' + n2 + ' до △' + n1 + '?',
        'Кут ' + L[0] + ' — спільний для обох трикутників.',
        '∠' + L[1] + ' = ∠' + L[4] + ' — відповідні кути при паралельних прямих ' + L[1]+L[2] + ' і ' + L[4]+L[5] + ' та січній ' + L[0]+L[1] + '.',
        '∠' + L[2] + ' = ∠' + L[5] + ' — так само, січна ' + L[0]+L[2] + '. Усі три кути рівні.',
        'Сторони пропорційні — це дає узагальнена теорема Фалеса.',
        'Кути рівні, сторони пропорційні: △' + n1 + ' ∼ △' + n2 + '. Пряма, паралельна стороні, відтинає подібний трикутник.'
      ];
    } else if(CR === 'aa'){
      KS = [[], ['a0'], ['a1'], ['a2'], ['ov'], ['dn']];
      q.innerHTML = an(0) + an(1) + an(2, '⇒ ');
      F = [
        'Чи подібні △' + n1 + ' і △' + n2 + '? Перевіряти всі кути й усі сторони не будемо — досить двох кутів.',
        'Дано: ∠' + L[0] + ' = ∠' + L[3] + '.',
        'Дано: ∠' + L[1] + ' = ∠' + L[4] + '.',
        'Тоді й третя пара рівна: ∠' + L[2] + ' = 180° − ∠' + L[0] + ' − ∠' + L[1] + ' = ∠' + L[5] + '.',
        ov + ' — відповідні кути при ' + L[1] + ' рівні.',
        lm + NM.aa + '.'
      ];
    } else if(CR === 'sas'){
      KS = [[], ['a0'], ['t0'], ['t2'], ['ov'], ['dn']];
      q.innerHTML = an(0) + rt(0) + rt(2);
      F = [
        'Чи подібні △' + n1 + ' і △' + n2 + '? Перевіримо лише кут і дві сторони, що його утворюють.',
        'Дано: ∠' + L[0] + ' = ∠' + L[3] + ' — кут між сторонами, які порівнюємо.',
        sn[0] + ' : ' + sm[0] + ' = ' + anum(k) + '.',
        sn[2] + ' : ' + sm[2] + ' = ' + anum(k) + ' — те саме число: сторони при рівному куті пропорційні.',
        ov + ': обидві сторони кута скоротились в однакове число разів.',
        lm + NM.sas + '.'
      ];
    } else {
      KS = [[], ['t0'], ['t1'], ['t2'], ['ov'], ['dn']];
      q.innerHTML = rt(0) + rt(1) + rt(2);
      F = [
        'Чи подібні △' + n1 + ' і △' + n2 + '? Кутів не знаємо — лише сторони.',
        sn[0] + ' : ' + sm[0] + ' = ' + anum(k) + '.',
        sn[1] + ' : ' + sm[1] + ' = ' + anum(k) + '.',
        sn[2] + ' : ' + sm[2] + ' = ' + anum(k) + ' — усі три відношення однакові.',
        ov + ' — кут лягає точно, бо всі сторони скоротились в однакове число разів.',
        lm + NM.sss + '.'
      ];
    }
    if(NM[CR]) dn.innerHTML = '<b>△' + n1 + ' ∼ △' + n2 + '</b> — ' + NM[CR];
  }
  var marks = el('div', 'hmk');
  marks.innerHTML = new Array(F.length).join('<i class="hide"></i>');
  box.appendChild(marks);
  var say = asay(box);
  box.__at = -1;
  box.__paint = function(){
    var st = trStep(marks, F.length);
    if(st === box.__at) return;
    var prev = box.__at; box.__at = st;
    if(KS){
      var on = {};
      KS.forEach(function(ts, j){ ts.forEach(function(t){ on[t] = on[t] || j <= st; }); });
      Object.keys(on).forEach(function(t){ box.classList.toggle('k-' + t, on[t]); });
    } else for(var i = 1; i <= 6; i++) box.classList.toggle('s' + i, st >= i);
    say.textContent = F[st];
    var P = POSE[st];
    if(st === prev + 1 && prev >= 0 && POSE[prev] !== P){
      var Q = POSE[prev];
      atween(box, 0, 1, 900, function(u){
        if(box.__at === st) draw({t:Q.t + (P.t - Q.t)*u, c:[Q.c[0] + (P.c[0]-Q.c[0])*u, Q.c[1] + (P.c[1]-Q.c[1])*u]});
      });
    } else {
      if(box.__tw) cancelAnimationFrame(box.__tw);
      draw(P);
    }
    fit();
  };
  box.__paint();
});

/* ─────────────────────────────────────────────────────────────────────
   C60 · .polysim — зведення подібних членів многочлена
     <div class="polysim" data-expr="4x² + 3x − x² + 5x − 7" data-deg="2"></div>
     Пробіл — члени многочлена; далі кожна група подібних фарбується своїм
     кольором («однакова буквена частина»); рядок (4 − 1)x² + (3 + 5)x − 7;
     многочлен стандартного вигляду 3x² + 8x − 7; з data-deg — його степінь.
     Члени — ціле число (або десятковий дріб з комою) і буквена частина.
   ───────────────────────────────────────────────────────────────────── */
$$('.polysim').forEach(function(box){
  var MIN = '−';
  /* data-from (з 19.11.2026, 7-І алг. 35) — сума / різниця многочленів у дужках:
     data-from="(5x² − 8x + 7) − (2x² − 6x − 5)" замість data-expr. Спершу по кроку на
     кожні дужки: «+» перед дужками — члени переписуються з тими самими знаками; «−» —
     знак КОЖНОГО члена змінюється на протилежний (знак підсвічено); далі — як завжди. */
  var GR = [], from = String(box.dataset.from || '').trim();
  if(from){
    var rb = /([+\-−]?)\s*\(([^()]*)\)/g, mb;
    while((mb = rb.exec(from))) GR.push({ sg: (mb[1] === '-' || mb[1] === MIN) ? -1 : 1, s: mb[2] });
  }
  var re = /\s*([+\-−]?)\s*([^+\-−]+)/g, m, T = [], guard = 0;
  function terms(src, gs, gi){
    re.lastIndex = 0;
    while((m = re.exec(src)) && guard++ < 20){
      var body = m[2].replace(/\s+/g, '');
      if(!body) continue;
      var mm = body.match(/^(\d+(?:,\d+)?)?(.*)$/), o = (m[1] === '-' || m[1] === MIN) ? -1 : 1;
      T.push({ sg: gs*o, o: o, g: gi, fl: gs < 0,
               k: mm[1] ? parseFloat(mm[1].replace(',', '.')) : 1,
               v: mm[2], raw: body });
    }
  }
  if(GR.length) GR.forEach(function(g, gi){ terms(g.s, g.sg, gi); });
  else terms(String(box.dataset.expr || '').trim(), 1, -1);
  if(!T.length) return;
  var O = GR.length;
  function num(v){ return String(Math.round(v*1000)/1000).replace('.', ','); }
  function lit(v){ return v.replace(/([a-zа-яіїєґ])/gi, '<i>$1</i>'); }
  function mono(k, v){ return (v && k === 1 ? '' : num(k)) + lit(v); }
  /* групи подібних — у порядку першої появи */
  var G = [], key = {};
  T.forEach(function(t, i){
    if(!(t.v in key)){ key[t.v] = G.length; G.push({ v: t.v, idx: [] }); }
    G[key[t.v]].idx.push(i);
  });
  var multi = G.filter(function(g){ return g.idx.length > 1; });
  box.textContent = '';
  function row(cls){ var d = el('div', 'ps-l ' + cls); box.appendChild(d); return d; }
  if(O){
    var r0 = row('ps-0');
    r0.innerHTML = GR.map(function(g, gi){
      var inner = T.filter(function(t){ return t.g === gi; }).map(function(t, j){
        return (j ? (t.o < 0 ? ' − ' : ' + ') : (t.o < 0 ? MIN : '')) + mono(t.k, t.v);
      }).join('');
      return '<span>' + (gi ? (g.sg < 0 ? ' − ' : ' + ') : (g.sg < 0 ? MIN : '')) + '(' + inner + ')</span>';
    }).join('');
  }
  var r1 = row('ps-1'), r2 = row('ps-2'), r3 = row('ps-3');
  if(O) r1.innerHTML = '<span class="ps-eq">= </span>';
  var spans = [];
  T.forEach(function(t, i){
    var g = el('span', 'ps-t');
    g.innerHTML = '<b class="sg">' + (i ? ' ' + (t.sg < 0 ? MIN : '+') + ' ' : (t.sg < 0 ? MIN : '')) + '</b>' + mono(t.k, t.v);
    r1.appendChild(g); spans.push(g);
  });
  /* рядок 2: (4 − 1)x² + (3 + 5)x − 7 */
  var h2 = [], h3 = [], first3 = true;
  G.forEach(function(g, gi){
    var s = 0;
    g.idx.forEach(function(i){ s += T[i].sg*T[i].k; });
    var ci = multi.indexOf(g);
    var cls = ci >= 0 ? ' class="c' + (ci % 4) + '"' : '';
    var lead = gi ? ' + ' : '';
    if(g.idx.length > 1){
      var inner = g.idx.map(function(i, j){
        var t = T[i]; return (j ? (t.sg < 0 ? ' − ' : ' + ') : (t.sg < 0 ? MIN : '')) + num(t.k);
      }).join('');
      h2.push(lead + '<span' + cls + '>(' + inner + ')' + lit(g.v) + '</span>');
    } else {
      var t = T[g.idx[0]];
      h2.push((gi ? (t.sg < 0 ? ' − ' : ' + ') : (t.sg < 0 ? MIN : '')) + mono(t.k, t.v));
    }
    g.s = s; g.cls = cls;
  });
  /* стандартний вигляд — члени за спаданням степеня */
  function deg(v){
    var SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹', d = 0, re2 = /([a-zа-яіїєґ])([⁰¹²³⁴⁵⁶⁷⁸⁹]*)/gi, q;
    while((q = re2.exec(v))){ d += q[2] ? +q[2].split('').map(function(c){ return SUP.indexOf(c); }).join('') : 1; }
    return d;
  }
  G.slice().sort(function(a, b){ return deg(b.v) - deg(a.v); }).forEach(function(g){
    if(g.s === 0) return;
    h3.push((first3 ? (g.s < 0 ? MIN : '') : (g.s < 0 ? ' − ' : ' + ')) + '<span' + g.cls + '>' + mono(Math.abs(g.s), g.v) + '</span>');
    first3 = false;
  });
  r2.innerHTML = '= ' + h2.join('');
  r3.innerHTML = '= ' + (h3.length ? h3.join('') : '0');
  var plain = function(h){ var d = D.createElement('div'); d.innerHTML = h; return d.textContent; };
  var F = O ? ['Кожен многочлен записали в дужках. Щоб одержати многочлен стандартного вигляду, спершу розкриваємо дужки.']
            : ['Многочлен — сума одночленів. Його члени: ' + T.map(function(t){ return (t.sg < 0 ? MIN : '') + plain(mono(t.k, t.v)); }).join(';  ') + '.'];
  GR.forEach(function(g, gi){
    F.push(g.sg < 0 ? 'Перед дужками «−»: прибираємо дужки й змінюємо знак КОЖНОГО члена на протилежний (підсвічено).'
                    : (gi ? 'Перед дужками «+»' : 'Перед першими дужками знака немає') + ': прибираємо дужки, знаки членів не змінюються.');
  });
  multi.forEach(function(g){
    F.push('Подібні: ' + g.idx.map(function(i){ return (T[i].sg < 0 ? MIN : '') + plain(mono(T[i].k, T[i].v)); }).join(' і ') +
           ' — однакова буквена частина ' + plain(lit(g.v)) + '.');
  });
  F.push('Зводимо: коефіцієнти подібних додаємо, буквену частину переписуємо.');
  F.push('Многочлен стандартного вигляду — подібних членів більше немає.');
  if(box.dataset.deg) F.push('Степінь многочлена — найбільший зі степенів його членів: ' + box.dataset.deg + '.');
  var marks = el('div', 'hmk');
  marks.innerHTML = new Array(F.length).join('<i class="hide"></i>');
  box.appendChild(marks);
  var say = asay(box);
  box.__at = -1;
  box.__paint = function(){
    var st = trStep(marks, F.length);
    if(st === box.__at) return;
    box.__at = st;
    spans.forEach(function(s, i){
      var t = T[i];
      s.className = 'ps-t' + (O && st < t.g + 1 ? ' off' : '') + (t.fl && st >= t.g + 1 ? ' fl' : '');
    });
    box.classList.toggle('o1', st >= 1);
    multi.forEach(function(g, ci){
      if(st >= O + ci + 1) g.idx.forEach(function(i){ spans[i].classList.add('c' + (ci % 4)); });
    });
    var k2 = O + multi.length + 1;
    box.classList.toggle('s2', st >= k2);
    box.classList.toggle('s3', st >= k2 + 1);
    box.classList.toggle('s4', st >= k2 + 2);
    say.textContent = F[st];
    fit();
  };
  box.__paint();
});

/* ─────────────────────────────────────────────────────────────────────
   C52 · .divseg — поділ відрізка на рівні частини (побудова за Фалесом)
     <div class="divseg" data-n="5"></div>
     <div class="divseg" data-ratio="2:5"></div> — поділ у відношенні
     Пробіл — з A росте довільний промінь; циркуль відкладає n рівних
     кроків C₁ … Cₙ; пряма CₙB; паралельні їй через Cₙ₋₁ … C₁ по одній;
     за теоремою Фалеса AB поділено на n рівних частин. З data-ratio ще
     крок: m частин і k частин фарбуються, точка Dₘ ділить AB у відношенні.
     data-labels="A,B,C,D" — свої букви.
   ───────────────────────────────────────────────────────────────────── */
function dsParts(m){
  var d = m % 10, h = m % 100;
  return m + ' ' + (d === 1 && h !== 11 ? 'частина' : d >= 2 && d <= 4 && (h < 12 || h > 14) ? 'частини' : 'частин');
}
$$('.divseg').forEach(function(box){
  var L = (box.dataset.labels || 'A,B,C,D').split(',');
  var R = String(box.dataset.ratio || '').split(':').map(Number);
  var ratio = R.length === 2 && R[0] > 0 && R[1] > 0 && R[0] + R[1] <= 10;
  var n = ratio ? R[0] + R[1] : Math.max(2, Math.min(10, +box.dataset.n || 5));
  var A = [30, 205], B = [490, 205], RA = 32, RL = 340, sp = RL/n;
  var u = [Math.cos(thRad(RA)), -Math.sin(thRad(RA))], nv = [u[1], -u[0]];
  var C = [], D = [];
  for(var k = 0; k <= n; k++){
    C.push([A[0] + u[0]*sp*k, A[1] + u[1]*sp*k]);
    D.push([A[0] + (B[0] - A[0])*k/n, A[1]]);
  }
  box.textContent = '';
  var s = trSvg(box, '0 0 520 270', 'Поділ відрізка на рівні частини');
  var ray = s.__n('line', {'class':'ray'});
  var rl = s.__n('text', {'class':'lb cr0'}); rl.textContent = L[2];
  trAt(rl, [A[0] + u[0]*(RL + 52), A[1] + u[1]*(RL + 52)], 0, 7);
  var G1, G2;
  if(ratio){
    G1 = s.__n('line', {'class':'gr g1 k6'}); qcLine(G1, A, D[R[0]]);
    G2 = s.__n('line', {'class':'gr g2 k6'}); qcLine(G2, D[R[0]], B);
  }
  qcLine(s.__n('line', {'class':'sd'}), A, B);
  var CB = s.__n('line', {'class':'cb'});
  var PAR = [];
  for(k = n - 1; k >= 1; k--) PAR.push({k:k, e:s.__n('line', {'class':'par'})});
  var CP = [];
  for(k = 1; k <= n; k++){
    var g = [];
    g.push(s.__n('path', {'class':'arc cp', d:trArc(C[k-1], sp, RA - 14, RA + 14)}));
    var tk = s.__n('line', {'class':'tk cp'}); trTick(tk, C[k-1], C[k]); g.push(tk);
    g.push(s.__n('circle', {'class':'pt cp', cx:C[k][0].toFixed(1), cy:C[k][1].toFixed(1), r:4}));
    var t = s.__n('text', {'class':'lb cp'}); t.textContent = L[2] + thSub(k);
    trAt(t, [C[k][0] + nv[0]*20 - u[0]*4, C[k][1] + nv[1]*20 - u[1]*4], 0, 7); g.push(t);
    CP.push(g);
  }
  for(k = 0; k < n; k++){
    trTick(s.__n('line', {'class':'tk k5'}), D[k], D[k+1]);
    if(k > 0){
      s.__n('circle', {'class':'pt k5', cx:D[k][0].toFixed(1), cy:D[k][1], r:4});
      var e = s.__n('text', {'class':'lb k5'}); e.textContent = L[3] + thSub(k); trAt(e, D[k], 0, 28);
    }
  }
  [[A, L[0]], [B, L[1]]].forEach(function(p){
    s.__n('circle', {'class':'pt', cx:p[0][0], cy:p[0][1], r:4.5});
    var e = s.__n('text', {'class':'lb'}); e.textContent = p[1]; trAt(e, p[0], 0, 28);
  });
  if(ratio){
    var t1 = s.__n('text', {'class':'nm t1 k6'}); t1.textContent = dsParts(R[0]); trAt(t1, [(A[0] + D[R[0]][0])/2, A[1]], 0, 56);
    var t2 = s.__n('text', {'class':'nm t2 k6'}); t2.textContent = dsParts(R[1]); trAt(t2, [(D[R[0]][0] + B[0])/2, A[1]], 0, 56);
  }
  function grow(e, p, q, g){
    qcLine(e, p, [p[0] + (q[0] - p[0])*g, p[1] + (q[1] - p[1])*g]);
    e.style.visibility = g > .001 ? '' : 'hidden';           /* без крапки від кінця лінії */
  }
  function draw(st, g){
    grow(ray, A, [A[0] + u[0]*(RL + 40), A[1] + u[1]*(RL + 40)], st > 1 ? 1 : st === 1 ? g : 0);
    rl.classList.toggle('on', st > 1 || (st === 1 && g > .95));
    var kc = st > 2 ? n : st === 2 ? Math.ceil(g*n - 1e-6) : 0;
    CP.forEach(function(gr, i){ gr.forEach(function(x){ x.classList.toggle('on', i < kc); }); });
    grow(CB, C[n], B, st > 3 ? 1 : st === 3 ? g : 0);
    var m = st > 4 ? n - 1 : st === 4 ? g*(n - 1) : 0;
    PAR.forEach(function(o, j){
      var q = [D[o.k][0] + (D[o.k][0] - C[o.k][0])*.07, D[o.k][1] + (D[o.k][1] - C[o.k][1])*.07];
      grow(o.e, C[o.k], q, Math.max(0, Math.min(1, m - j)));
    });
  }
  var last = L[2] + thSub(n), cs = [];
  for(k = n - 1; k >= 1; k--) cs.push(L[2] + thSub(k));
  if(cs.length > 3) cs = [cs[0], '…', cs[cs.length - 1]];
  var ab = L[0] + L[1];
  var F = [
    ratio ? 'Треба поділити відрізок ' + ab + ' у відношенні ' + R[0] + ' : ' + R[1] + '. Разом це ' + R[0] + ' + ' + R[1] + ' = ' + n + ' рівних частин. Лінійка без поділок — міряти не можна.'
          : 'Треба поділити відрізок ' + ab + ' на ' + n + ' рівних частин. Лінійка без поділок — міряти не можна.',
    'З точки ' + L[0] + ' проводимо довільний промінь ' + L[0] + L[2] + '.',
    'Циркулем відкладаємо на промені ' + n + ' рівних відрізків: ' + thSeg([L[0]].concat(thPts(L[2], 1, n))) + '.',
    'Сполучаємо останню точку ' + last + ' з точкою ' + L[1] + '.',
    'Через ' + cs.join(', ') + ' косинцем і лінійкою проводимо прямі, паралельні ' + last + L[1] + '.',
    'За теоремою Фалеса ці прямі поділили ' + ab + ' на ' + n + ' рівних частин: ' + thSeg([L[0]].concat(thPts(L[3], 1, n - 1), [L[1]])) + '.'
  ];
  if(ratio) F.push('Беремо ' + dsParts(R[0]) + ' і ' + dsParts(R[1]) + ': точка ' + L[3] + thSub(R[0]) + ' ділить ' + ab + ' у відношенні ' + R[0] + ' : ' + R[1] + ', тобто ' + L[0] + L[3] + thSub(R[0]) + ' : ' + L[3] + thSub(R[0]) + L[1] + ' = ' + R[0] + ' : ' + R[1] + '.');
  var marks = el('div', 'hmk');
  marks.innerHTML = new Array(F.length).join('<i class="hide"></i>');
  box.appendChild(marks);
  var say = asay(box);
  box.__at = -1;
  box.__paint = function(){
    var st = trStep(marks, F.length);
    if(st === box.__at) return;
    var prev = box.__at; box.__at = st;
    for(var i = 1; i <= 6; i++) box.classList.toggle('s' + i, st >= i);
    say.textContent = F[st];
    var ms = [0, 700, 300*n, 700, 450*(n - 1)][st];
    if(st >= 1 && st <= 4 && prev === st - 1) atween(box, 0, 1, ms, function(g){ if(box.__at === st) draw(st, g); });
    else {
      if(box.__tw) cancelAnimationFrame(box.__tw);
      draw(st, 1);
    }
    fit();
  };
  box.__paint();
});

/* ─────────────────────────────────────────────────────────────────────
   C54 · .ruler — лінійка з поділками: вимір, побудова, сума частин (5 кл.)
     <div class="ruler" data-len="4,3"></div>
     Вимір (типово): лінійку спершу прикладають неправильно — краєм, а не
     нулем (✗, хибне число), далі нуль їде під кінець K; цілі сантиметри
     фарбуються, потім міліметри; KL = 4 см 3 мм = 43 мм.
     <div class="ruler" data-mode="build" data-len="5,2"></div>
     Побудова: точка A навпроти нуля, олівець веде до цілих сантиметрів,
     ще мм — точка B; лінійка зникає, лишається AB = 5 см 2 мм.
     <div class="ruler" data-mode="sum" data-len="7" data-at="4,5"></div>
     Сума: точка M на AB; міряємо AM (нуль під A), MB (нуль їде під M),
     AB (нуль під A); AM + MB = AB у міліметрах.
     data-len, data-at — сантиметри (кома чи крапка, до 0,1);
     data-labels — «K,L» / «A,B» / «A,B,M».
   ───────────────────────────────────────────────────────────────────── */
function ruMm(v){ return Math.round(parseFloat(String(v || 0).replace(',', '.'))*10); }
function ruTxt(mm){
  var c = Math.floor(mm/10), m = mm % 10;
  return (c ? c + ' см' : '') + (c && m ? ' ' : '') + (m || !c ? m + ' мм' : '');
}
$$('.ruler').forEach(function(box){
  var mode = box.dataset.mode === 'build' || box.dataset.mode === 'sum' ? box.dataset.mode : 'measure';
  var L = (box.dataset.labels || (mode === 'sum' ? 'A,B,M' : mode === 'build' ? 'A,B' : 'K,L')).split(',');
  var len = Math.max(5, Math.min(110, ruMm(box.dataset.len) || 43));
  var at = mode === 'sum' ? Math.max(3, Math.min(len - 3, ruMm(box.dataset.at) || Math.round(len/2))) : 0;
  var R = Math.max(6, Math.ceil(len/10) + 1);                 /* сантиметрів на лінійці */
  var S = Math.min(48, 500/R), X0 = 34, SY = 40, RY = 48, RH = 50;
  var W = X0 + (R + .6)*S + 24;
  function px(mm){ return X0 + mm*S/10; }
  box.textContent = '';
  var s = trSvg(box, '0 0 ' + W.toFixed(0) + ' ' + (mode === 'measure' ? 128 : 104), 'Лінійка з поділками');
  /* відрізок і точки */
  var seg = s.__n('line', {'class':'ru-sd'});
  var gA = s.__n('line', {'class':'ru-g g1'}), gB = s.__n('line', {'class':'ru-g g2'});
  /* лінійка — група, що їздить */
  var rg = s.__n('g', {'class':'ru-rl'});
  function rn(t, a){ var e = D.createElementNS('http://www.w3.org/2000/svg', t); for(var k in a) e.setAttribute(k, a[k]); rg.appendChild(e); return e; }
  rn('rect', {'class':'ru-body', x:(-.5*S).toFixed(1), y:0, width:((R + 1)*S).toFixed(1), height:RH, rx:4});
  var h1 = rn('rect', {'class':'ru-h1', x:0, y:0, height:24, width:0});
  var h2 = rn('rect', {'class':'ru-h2', x:0, y:0, height:24, width:0});
  for(var i = 0; i <= R*10; i++){
    var x = (i*S/10).toFixed(1), hh = i % 10 === 0 ? 17 : i % 5 === 0 ? 12 : 7;
    rn('line', {'class':'ru-tk' + (i % 10 ? '' : ' cm'), x1:x, y1:0, x2:x, y2:hh});
    if(i % 10 === 0){ var tn = rn('text', {'class':'ru-n', x:x, y:36}); tn.textContent = i/10; }
  }
  var unit = rn('text', {'class':'ru-u', x:((R + .25)*S).toFixed(1), y:46}); unit.textContent = 'см';
  /* хибне показання, олівець */
  var bad = s.__n('text', {'class':'ru-bad'});
  var pen = s.__n('path', {'class':'ru-pen', d:'M0 0 L7 -14 L-7 -14 Z M-7 -14 L-7 -48 L7 -48 L7 -14'});
  function pt(mm, name, dy){
    var g = s.__n('g', {'class':'ru-p'});
    var c = D.createElementNS('http://www.w3.org/2000/svg', 'circle');
    c.setAttribute('cx', px(mm).toFixed(1)); c.setAttribute('cy', SY); c.setAttribute('r', 4.5); g.appendChild(c);
    var t = D.createElementNS('http://www.w3.org/2000/svg', 'text');
    t.setAttribute('class', 'lb'); trAt(t, [px(mm), SY], 0, dy || -14); t.textContent = name; g.appendChild(t);
    return g;
  }
  var P0 = pt(0, L[0]), P1 = pt(len, L[1]), PM = mode === 'sum' ? pt(at, L[2]) : null;
  var f = el('div', 'ru-f'); if(mode !== 'build') box.appendChild(f);   /* у побудові підсумок — у підписі */

  function setR(zero, show){                                   /* zero — мм, де стоїть нуль лінійки */
    rg.setAttribute('transform', 'translate(' + px(zero).toFixed(1) + ' ' + RY + ')');
    rg.style.opacity = show ? 1 : 0;
  }
  function hl(mm){                                             /* цілі см — h1, мм — h2 */
    var c = Math.floor(mm/10)*10;
    h1.setAttribute('width', (c*S/10).toFixed(1));
    h2.setAttribute('x', (c*S/10).toFixed(1)); h2.setAttribute('width', ((mm - c)*S/10).toFixed(1));
  }
  function grow(e, a, b, g){ qcLine(e, [px(a), SY], [px(a + (b - a)*g), SY]); e.style.visibility = g > .001 ? '' : 'hidden'; }
  function vis(e, on){ if(e) e.style.opacity = on ? 1 : 0; }

  var c0 = Math.floor(len/10), m0 = len % 10, ab = L[0] + L[1], F, draw;
  if(mode === 'measure'){
    var wrong = len - 5;
    F = [
      'Відрізок ' + ab + '. Яка його довжина? Беремо лінійку.',
      'Так НЕ можна: до ' + L[0] + ' приставили край лінійки, а не нуль. ' + L[1] + ' навпроти «' + ruTxt(wrong) + '» — це неправда.',
      'Нуль лінійки — точно під кінцем ' + L[0] + '. Лінійка лежить уздовж відрізка.',
      c0 ? 'Рахуємо цілі сантиметри від нуля до ' + L[1] + ': ' + (c0 > 5 ? '1, 2, …, ' + c0 : Array.apply(null, Array(c0)).map(function(_, k){ return k + 1; }).join(', ')) + ' — це ' + c0 + ' см.'
         : 'Цілого сантиметра немає: ' + L[1] + ' стоїть раніше за 1.',
      m0 ? 'Від ' + c0 + ' до ' + L[1] + ' ще ' + m0 + ' маленьк' + (m0 === 1 ? 'а поділка' : m0 < 5 ? 'і поділки' : 'их поділок') + ' — це ' + m0 + ' мм.'
         : L[1] + ' точно навпроти ' + c0 + ' — міліметрів немає.',
      ab + ' = ' + ruTxt(len) + (c0 && m0 ? '. 1 см = 10 мм, тому ' + ruTxt(len) + ' = ' + c0*10 + ' мм + ' + m0 + ' мм = ' + len + ' мм.' : c0 ? ' = ' + len + ' мм.' : '.')
    ];
    draw = function(st, g){
      grow(seg, 0, len, 1); vis(P0, 1); vis(P1, 1); vis(pen, 0); vis(gA, 0); vis(gB, 0);
      var z = st < 1 ? 0 : st === 1 ? 5 : st === 2 ? 5 - 5*g : 0;
      setR(z, st >= 1);
      if(st === 1){ bad.textContent = '✗ ' + ruTxt(wrong); trAt(bad, [px(len), RY], 0, RH + 22); }
      vis(bad, st === 1);
      hl(st >= 4 ? len : st === 3 ? Math.floor(len/10)*10*g : 0);
      if(st < 4) h2.setAttribute('width', 0);
      f.textContent = st >= 5 ? ab + ' = ' + ruTxt(len) + (c0 && m0 ? ' = ' + len + ' мм' : '') : '';
    };
  } else if(mode === 'build'){
    F = [
      'Побудуємо відрізок ' + ab + ' = ' + ruTxt(len) + '. Кладемо лінійку.',
      'Ставимо точку ' + L[0] + ' точно навпроти нуля.',
      c0 ? 'Ведемо олівцем уздовж лінійки до ' + c0 + ' см.' : 'Ведемо олівцем уздовж лінійки.',
      m0 ? 'І ще ' + m0 + ' маленьк' + (m0 === 1 ? 'а поділка' : m0 < 5 ? 'і поділки' : 'их поділок') + ' — ' + m0 + ' мм. Ставимо точку ' + L[1] + '.'
         : 'Ставимо точку ' + L[1] + ' навпроти ' + c0 + '.',
      'Прибираємо лінійку: ' + ab + ' = ' + ruTxt(len) + (c0 && m0 ? ' (' + len + ' мм)' : '') + '.'
    ];
    draw = function(st, g){
      setR(0, st < 4); vis(bad, 0); vis(gA, 0); vis(gB, 0); hl(0);
      vis(P0, st >= 1); vis(P1, st >= 3);
      var cm = c0*10, e = st < 2 ? 0 : st === 2 ? cm*g : st === 3 ? cm + (len - cm)*g : len;
      grow(seg, 0, len, e/len);
      pen.setAttribute('transform', 'translate(' + px(e).toFixed(1) + ' ' + SY + ') rotate(30)');
      vis(pen, st === 2 || st === 3);
      f.textContent = st >= 4 ? ab + ' = ' + ruTxt(len) : '';
    };
  } else {
    var am = at, mb = len - at, M = L[2];
    F = [
      'Точка ' + M + ' лежить на відрізку ' + ab + '. Виміряємо ' + L[0] + M + ', ' + M + L[1] + ' і ' + ab + '.',
      L[0] + M + ': нуль під ' + L[0] + ', ' + M + ' навпроти ' + ruTxt(am) + '. ' + L[0] + M + ' = ' + ruTxt(am) + '.',
      M + L[1] + ': пересуваємо лінійку — нуль під ' + M + '. ' + M + L[1] + ' = ' + ruTxt(mb) + '.',
      ab + ': знову нуль під ' + L[0] + '. ' + ab + ' = ' + ruTxt(len) + '.',
      'Частини разом дають увесь відрізок: ' + L[0] + M + ' + ' + M + L[1] + ' = ' + ab + ', ' + am + ' мм + ' + mb + ' мм = ' + len + ' мм.'
    ];
    draw = function(st, g){
      grow(seg, 0, len, 1); vis(P0, 1); vis(P1, 1); vis(PM, 1); vis(bad, 0); vis(pen, 0);
      var z = st === 2 ? at*g : st === 3 ? at*(1 - g) : 0;
      setR(z, st >= 1 && st <= 3);
      hl(st === 1 ? am : st === 2 ? (g > .95 ? mb : 0) : st === 3 ? (g > .95 ? len : 0) : 0);
      grow(gA, 0, at, st === 1 || st >= 3 ? 1 : 0); grow(gB, at, len, st >= 2 ? 1 : 0);
      vis(gA, st === 1 || st >= 3); vis(gB, st >= 2);
      f.textContent = st >= 4 ? L[0] + M + ' + ' + M + L[1] + ' = ' + ab + ':  ' + am + ' мм + ' + mb + ' мм = ' + len + ' мм' : '';
    };
  }
  var marks = el('div', 'hmk');
  marks.innerHTML = new Array(F.length).join('<i class="hide"></i>');
  box.appendChild(marks);
  var say = asay(box);
  var TW = mode === 'measure' ? {2:700, 3:600} : mode === 'build' ? {2:900, 3:500} : {2:700, 3:700};
  box.__at = -1;
  box.__paint = function(){
    var st = trStep(marks, F.length);
    if(st === box.__at) return;
    var prev = box.__at; box.__at = st;
    say.textContent = F[st];
    if(TW[st] && prev === st - 1) atween(box, 0, 1, TW[st], function(g){ if(box.__at === st) draw(st, g); });
    else {
      if(box.__tw) cancelAnimationFrame(box.__tw);
      draw(st, 1);
    }
    fit();
  };
  box.__paint();
});

/* ─────────────────────────────────────────────────────────────────────
   C53 · .midline — середня лінія трикутника
     <div class="midline" data-ab="8"></div>
     Пробіл — середини K і L сторін AC і BC (риски); відрізок KL — середня
     лінія; копія KL без повороту зсувається на AB (KL ∥ AB), друга копія
     заповнює AB рівно (KL = ½AB); вершина C їде — KL так само ∥ AB і
     тієї ж довжини; останній крок — властивість.
     data-ab — довжина AB, см.
     <div class="midline" data-mode="four" data-sides="16,10,14"></div>
     Пробіл — середини всіх сторін (сторони діляться навпіл); три середні
     лінії ділять трикутник на 4; копія кожної лягає на половину
     паралельної сторони; периметр трикутника з середніх ліній — половина.
     data-sides — AB, BC, CA; data-unit="дм" — інша одиниця;
     data-labels="A,B,C,K,L,M" — свої букви (K на AC, L на BC, M на AB).
   ───────────────────────────────────────────────────────────────────── */
function mlMid(p, q){ return [(p[0] + q[0])/2, (p[1] + q[1])/2]; }
function mlAdd(p, d){ return [p[0] + d[0], p[1] + d[1]]; }
function mlSub(p, q){ return [p[0] - q[0], p[1] - q[1]]; }
function mlMix(p, q, k){ return [p[0] + (q[0] - p[0])*k, p[1] + (q[1] - p[1])*k]; }
/* Точка на відстані r від p у бік від g (назовні трикутника) */
function mlOut(p, g, r){
  var d = mlSub(p, g), L = Math.sqrt(d[0]*d[0] + d[1]*d[1]) || 1;
  return [p[0] + d[0]/L*r, p[1] + d[1]/L*r];
}
/* data-mode="trap" — середня лінія трапеції (доведення за Істером, § 10):
     <div class="midline" data-mode="trap" data-ad="10" data-bc="6"></div>
     Пробіл — середини E і F бічних сторін, EF — середня лінія; промінь BF до
     перетину з прямою AD у точці M; △BCF повертається навколо F на 180° і
     лягає на △MDF (BF = FM, DM = BC); EF — середня лінія △ABM, тож EF ∥ AD;
     AM = AD + BC → EF = (AD + BC) : 2; останній крок — властивість.
     data-ad, data-bc — основи (AD > BC); data-unit; data-labels="A,B,C,D,E,F,M" (03.11.2026) */
function mlTrap(box){
  var L = (box.dataset.labels || 'A,B,C,D,E,F,M').split(',');
  var unit = box.dataset.unit || 'см';
  var ad = +String(box.dataset.ad || '10').replace(',', '.') || 10;
  var bc = +String(box.dataset.bc || '6').replace(',', '.') || 6;
  if(!(bc > 0 && ad > bc)){ ad = 10; bc = 6; }
  var k = 440/(ad + bc);
  var A = [0, 240], Dd = [ad*k, 240], M = [(ad + bc)*k, 240];
  var B = [ad*k*0.22, 70], C = [ad*k*0.22 + bc*k, 70];
  var E = mlMid(A, B), F = mlMid(C, Dd);
  var G = [(A[0] + B[0] + C[0] + Dd[0])/4, (A[1] + B[1] + C[1] + Dd[1])/4];
  var mid = (ad + bc)/2;
  box.textContent = '';
  box.classList.add('mltr');
  var s = trSvg(box, '-30 20 520 270', 'Середня лінія трапеції');
  var TQ = s.__n('polygon', {'class':'ml-q'});                 /* △ABM */
  var SD = s.__n('polygon', {'class':'sd'});
  var EX1 = s.__n('line', {'class':'ml-ex'}), EX2 = s.__n('line', {'class':'ml-ex'});
  var ROT = s.__n('polygon', {'class':'ml-rot'});
  var ML = s.__n('line', {'class':'ml'});
  var TK = [0,1,2,3].map(function(i){ return s.__n('line', {'class':'tk ml-tk' + (i >> 1)}); });
  var P = {A:A, B:B, C:C, D:Dd, E:E, F:F, M:M};
  ['A','B','C','D','E','F','M'].forEach(function(nm, j){
    var cls = j === 6 ? ' ml-x' : j >= 4 ? ' ml-m' : '';
    var c = s.__n('circle', {'class':'pt' + cls, r:4});
    c.setAttribute('cx', P[nm][0].toFixed(1)); c.setAttribute('cy', P[nm][1].toFixed(1));
    var t = s.__n('text', {'class':'lb' + cls}); t.textContent = L[j];
    trAt(t, nm === 'M' || nm === 'D' || nm === 'A' ? [P[nm][0], P[nm][1] + 26] : mlOut(P[nm], G, 24), 0, 7);
  });
  function num(cls, txt, p){ var t = s.__n('text', {'class':'nm ' + cls}); t.textContent = txt; trAt(t, p, 0, 6); return t; }
  num('ml-n0', anum(ad), [mlMid(A, Dd)[0], 262]);
  num('ml-n0', anum(bc), [mlMid(B, C)[0], 50]);
  num('ml-n5', anum(bc), [mlMid(Dd, M)[0], 262]);
  num('ml-n6', anum(mid) + ' ' + unit, [mlMid(E, F)[0], E[1] - 14]);
  SD.setAttribute('points', trPts([A, B, C, Dd]));
  TQ.setAttribute('points', trPts([A, B, M]));
  qcLine(ML, E, F); qcLine(EX1, F, M); qcLine(EX2, Dd, M);
  trTick(TK[0], A, E); trTick(TK[1], E, B); trTick(TK[2], C, F); trTick(TK[3], F, Dd);
  function rot(th){
    var c = Math.cos(th), sn = Math.sin(th);
    ROT.setAttribute('points', trPts([B, C, F].map(function(p){
      var dx = p[0] - F[0], dy = p[1] - F[1];
      return [F[0] + dx*c - dy*sn, F[1] + dx*sn + dy*c];
    })));
  }
  var a0 = L[0], b0 = L[1], c0 = L[2], d0 = L[3], e0 = L[4], f0 = L[5], m0 = L[6], u = ' ' + unit;
  var f = el('div', 'tr-f'); box.appendChild(f);
  f.innerHTML = '<i>' + e0 + f0 + '</i> || <i>' + a0 + d0 + '</i>, &nbsp;<i>' + e0 + f0 + '</i> = (<i>' + a0 + d0 + '</i> + <i>' + b0 + c0 + '</i>) : 2';
  var T = [
    'Трапеція ' + a0 + b0 + c0 + d0 + ': основи ' + a0 + d0 + ' = ' + anum(ad) + u + ' і ' + b0 + c0 + ' = ' + anum(bc) + u + '. Сполучимо середини бічних сторін.',
    e0 + ' — середина ' + a0 + b0 + ', ' + f0 + ' — середина ' + c0 + d0 + '. Відрізок ' + e0 + f0 + ' — середня лінія трапеції.',
    'Проведемо промінь ' + b0 + f0 + ' до перетину з прямою ' + a0 + d0 + ' у точці ' + m0 + '.',
    'Повертаємо △' + b0 + c0 + f0 + ' навколо ' + f0 + ' на 180°: він лягає точно на △' + m0 + d0 + f0 + ' (' + c0 + f0 + ' = ' + f0 + d0 + ', кути при ' + f0 + ' вертикальні). Отже, ' + b0 + f0 + ' = ' + f0 + m0 + ' і ' + d0 + m0 + ' = ' + b0 + c0 + ' = ' + anum(bc) + u + '.',
    'Тепер ' + e0 + f0 + ' — середня лінія △' + a0 + b0 + m0 + ': ' + e0 + ' — середина ' + a0 + b0 + ', ' + f0 + ' — середина ' + b0 + m0 + '. Тому ' + e0 + f0 + ' ∥ ' + a0 + d0 + ', а отже, і ∥ ' + b0 + c0 + '.',
    a0 + m0 + ' = ' + a0 + d0 + ' + ' + d0 + m0 + ' = ' + anum(ad) + ' + ' + anum(bc) + ' = ' + anum(ad + bc) + u + ', тож ' + e0 + f0 + ' = ' + anum(ad + bc) + ' : 2 = ' + anum(mid) + u + '.',
    'Середня лінія трапеції паралельна основам і дорівнює їх півсумі.'
  ];
  var marks = el('div', 'hmk');
  marks.innerHTML = new Array(T.length).join('<i class="hide"></i>');
  box.appendChild(marks);
  var say = asay(box);
  box.__at = -1;
  box.__paint = function(){
    var st = trStep(marks, T.length);
    if(st === box.__at) return;
    var prev = box.__at; box.__at = st;
    for(var i = 1; i <= 6; i++) box.classList.toggle('s' + i, st >= i);
    say.textContent = T[st];
    if(st === 3 && prev === 2) atween(box, 0, 1, 1400, function(g){ if(box.__at === 3) rot(Math.PI*g); });
    else { if(box.__tw) cancelAnimationFrame(box.__tw); rot(st >= 3 ? Math.PI : 0); }
    fit();
  };
  box.__paint();
}
$$('.midline').forEach(function(box){
  if(box.dataset.mode === 'trap'){ mlTrap(box); return; }
  var L = (box.dataset.labels || 'A,B,C,K,L,M').split(',');
  var four = box.dataset.mode === 'four';
  var unit = box.dataset.unit || 'см';
  var A, B, C0, C1, len;
  if(four){
    var sd = String(box.dataset.sides || '16,10,14').split(',').map(function(x){ return +String(x).replace(',', '.'); });
    var c = sd[0], a = sd[1], b = sd[2];
    if(!(a > 0 && b > 0 && c > 0 && a + b > c && a + c > b && b + c > a)){ c = 16; a = 10; b = 14; }
    var cx = (b*b + c*c - a*a)/(2*c), cy = Math.sqrt(Math.max(1, b*b - cx*cx));
    var x0 = Math.min(0, cx), x1 = Math.max(c, cx), k = Math.min(420/(x1 - x0), 220/cy);
    A = [(0 - x0)*k, 240]; B = [(c - x0)*k, 240]; C0 = [(cx - x0)*k, 240 - cy*k]; C1 = C0;
    len = {AB:c, BC:a, CA:b};
  } else {
    var ab = +String(box.dataset.ab || '8').replace(',', '.') || 8;
    A = [20, 240]; B = [420, 240]; C0 = [130, 30]; C1 = [350, 50];
    len = {AB:ab};
  }
  box.textContent = '';
  box.classList.toggle('ml4', four);
  var s = trSvg(box, '-40 -10 520 315', four ? 'Три середні лінії трикутника' : 'Середня лінія трикутника');
  /* малюємо знизу вгору: заливки, сторони, копії, середні лінії, риски, точки, підписи */
  var F4 = four ? [0,1,2,3].map(function(i){ return s.__n('polygon', {'class':'ml-q' + (i === 3 ? ' ml-in' : '')}); }) : [];
  var SD = s.__n('polygon', {'class':'sd'});
  var CP = [0, 1, 2].slice(0, four ? 3 : 2).map(function(j){ return s.__n('line', {'class':'ml-cp ml-c' + j}); });
  var ML = [s.__n('line', {'class':'ml'})];
  if(four){ ML.push(s.__n('line', {'class':'ml'})); ML.push(s.__n('line', {'class':'ml'})); }
  var TK = [];                       /* риски половин: по дві на кожну сторону */
  for(var i = 0; i < (four ? 6 : 4); i++) TK.push(s.__n('line', {'class':'tk ml-tk' + (i >> 1)}));
  var PT = {}, LB = {};
  ['A','B','C','K','L','M'].forEach(function(nm, j){
    if(!four && nm === 'M') return;
    PT[nm] = s.__n('circle', {'class':'pt' + (j >= 3 ? ' ml-m' : ''), r:4});
    LB[nm] = s.__n('text', {'class':'lb' + (j >= 3 ? ' ml-m' : '')}); LB[nm].textContent = L[j];
  });
  var NM = {};
  function num(key, cls){ NM[key] = s.__n('text', {'class':'nm ' + cls}); return NM[key]; }
  if(four){
    ['AB','BC','CA'].forEach(function(q){ num(q, 'ml-n0').textContent = anum(len[q]); });
    ['AB','BC','CA'].forEach(function(q){ num(q + '1', 'ml-n1').textContent = anum(len[q]/2); num(q + '2', 'ml-n1').textContent = anum(len[q]/2); });
    ['KL','LM','MK'].forEach(function(q){ num(q, 'ml-n3').textContent = anum({KL:len.AB, LM:len.CA, MK:len.BC}[q]/2); });
  } else {
    num('AB', 'ml-n0').textContent = anum(len.AB) + ' ' + unit;
    num('c1', 'ml-n4').textContent = anum(len.AB/2);
    num('c2', 'ml-n4').textContent = anum(len.AB/2);
    num('KL', 'ml-n4').textContent = anum(len.AB/2) + ' ' + unit;
  }
  function draw(st, C, g){
    var G = [(A[0] + B[0] + C[0])/3, (A[1] + B[1] + C[1])/3];
    var K = mlMid(A, C), Lp = mlMid(B, C), M = mlMid(A, B);
    var P = {A:A, B:B, C:C, K:K, L:Lp, M:M};
    SD.setAttribute('points', trPts([A, B, C]));
    for(var nm in PT){
      PT[nm].setAttribute('cx', P[nm][0].toFixed(1)); PT[nm].setAttribute('cy', P[nm][1].toFixed(1));
      trAt(LB[nm], mlOut(P[nm], G, nm === 'K' || nm === 'L' || nm === 'M' ? 24 : 22), 0, 7);
    }
    var halves = four ? [[A, K, K, C], [B, Lp, Lp, C], [A, M, M, B]] : [[A, K, K, C], [B, Lp, Lp, C]];
    halves.forEach(function(h, j){ trTick(TK[2*j], h[0], h[1]); trTick(TK[2*j + 1], h[2], h[3]); });
    /* підпис довжини біля відрізка pq, назовні від g */
    function lab(key, p, q, r){ if(NM[key]) trAt(NM[key], mlOut(mlMid(p, q), G, r), 0, 6); }
    if(four){
      lab('AB', A, B, 30); lab('BC', B, C, 30); lab('CA', C, A, 30);
      lab('AB1', A, M, 24); lab('AB2', M, B, 24); lab('BC1', B, Lp, 24); lab('BC2', Lp, C, 24);
      lab('CA1', C, K, 24); lab('CA2', K, A, 24);
      F4[0].setAttribute('points', trPts([A, M, K])); F4[1].setAttribute('points', trPts([M, B, Lp]));
      F4[2].setAttribute('points', trPts([K, Lp, C])); F4[3].setAttribute('points', trPts([K, Lp, M]));
      /* середні лінії і куди лягають їхні копії: KL → AM, LM → CK, MK → BL */
      var seg = [[K, Lp, A, M], [Lp, M, C, K], [M, K, B, Lp]];
      seg.forEach(function(q, j){
        qcLine(ML[j], q[0], q[1]);
        var d = mlSub(q[2], q[0]), kk = st >= 4 ? 1 : st === 3 ? g : 0;
        qcLine(CP[j], mlAdd(q[0], [d[0]*kk, d[1]*kk]), mlAdd(q[1], [d[0]*kk, d[1]*kk]));
        var mid = mlMid(q[0], q[1]);
        trAt(NM[['KL','LM','MK'][j]], mlMix(mid, G, -0.35), 0, 6);
      });
    } else {
      trAt(NM.AB, mlMid(A, B), 0, 58);
      trAt(NM.c1, mlMid(A, M), 0, 30); trAt(NM.c2, mlMid(M, B), 0, 30);
      qcLine(ML[0], K, Lp);
      trAt(NM.KL, mlOut(mlMid(K, Lp), G, 20), 0, 4);
      /* копія 1: K → A (лягає на AM), копія 2: K → M (лягає на MB) */
      [[A, 3], [M, 4]].forEach(function(t, j){
        var d = mlSub(t[0], K), kk = st > t[1] ? 1 : st === t[1] ? g : 0;
        qcLine(CP[j], mlAdd(K, [d[0]*kk, d[1]*kk]), mlAdd(Lp, [d[0]*kk, d[1]*kk]));
      });
    }
  }
  var f = el('div', 'tr-f'); box.appendChild(f);
  var a0 = L[0], b0 = L[1], c0 = L[2], k0 = L[3], l0 = L[4], m0 = L[5];
  var F;
  if(four){
    var u = ' ' + unit, P1 = len.AB + len.BC + len.CA;
    f.innerHTML = '<i>P</i><sub>' + k0 + l0 + m0 + '</sub> = ½ · <i>P</i><sub>' + a0 + b0 + c0 + '</sub>';
    F = [
      'Трикутник ' + a0 + b0 + c0 + ': ' + a0 + b0 + ' = ' + anum(len.AB) + u + ', ' + b0 + c0 + ' = ' + anum(len.BC) + u + ', ' + c0 + a0 + ' = ' + anum(len.CA) + u + '. Проведемо всі три середні лінії.',
      m0 + ', ' + l0 + ', ' + k0 + ' — середини сторін ' + a0 + b0 + ', ' + b0 + c0 + ', ' + c0 + a0 + ': кожна сторона ділиться навпіл — ' + anum(len.AB/2) + ' і ' + anum(len.AB/2) + ', ' + anum(len.BC/2) + ' і ' + anum(len.BC/2) + ', ' + anum(len.CA/2) + ' і ' + anum(len.CA/2) + '.',
      'Сполучаємо середини: три середні лінії ' + k0 + l0 + ', ' + l0 + m0 + ', ' + m0 + k0 + '. Трикутник розпався на чотири трикутники.',
      'Копія кожної середньої лінії лягає на половину паралельної їй сторони: ' + k0 + l0 + ' = ' + anum(len.AB/2) + ', ' + l0 + m0 + ' = ' + anum(len.CA/2) + ', ' + m0 + k0 + ' = ' + anum(len.BC/2) + '. Чотири трикутники рівні.',
      'Периметр ' + a0 + b0 + c0 + ' = ' + anum(len.AB) + ' + ' + anum(len.BC) + ' + ' + anum(len.CA) + ' = ' + anum(P1) + u + '. Периметр ' + k0 + l0 + m0 + ' = ' + anum(len.AB/2) + ' + ' + anum(len.BC/2) + ' + ' + anum(len.CA/2) + ' = ' + anum(P1/2) + u + ' — удвічі менший.'
    ];
  } else {
    f.innerHTML = '<i>' + k0 + l0 + '</i> <span class="ml-par">∥</span> <i>' + a0 + b0 + '</i>, &nbsp;<i>' + k0 + l0 + '</i> = ½ <i>' + a0 + b0 + '</i>';
    F = [
      'Трикутник ' + a0 + b0 + c0 + ', ' + a0 + b0 + ' = ' + anum(len.AB) + ' ' + unit + '. Візьмемо середини двох інших сторін і сполучимо їх. Що вийде?',
      k0 + ' — середина ' + a0 + c0 + ', ' + l0 + ' — середина ' + b0 + c0 + ': ' + a0 + k0 + ' = ' + k0 + c0 + ', ' + b0 + l0 + ' = ' + l0 + c0 + '.',
      'Відрізок ' + k0 + l0 + ' сполучає середини двох сторін. Це середня лінія трикутника ' + a0 + b0 + c0 + '.',
      'Зсуваємо копію ' + k0 + l0 + ' униз, не повертаючи: вона лягає точно на ' + a0 + b0 + '. Отже, ' + k0 + l0 + ' ∥ ' + a0 + b0 + '.',
      'Ще одна копія — і ' + a0 + b0 + ' заповнено рівно двома: ' + k0 + l0 + ' = ' + anum(len.AB) + ' : 2 = ' + anum(len.AB/2) + ' ' + unit + '.',
      'Рухаємо вершину ' + c0 + ': трикутник уже інший, а ' + k0 + l0 + ' так само паралельна ' + a0 + b0 + ' і дорівнює ' + anum(len.AB/2) + ' ' + unit + '.',
      'Середня лінія трикутника паралельна третій стороні й дорівнює її половині.'
    ];
  }
  var marks = el('div', 'hmk');
  marks.innerHTML = new Array(F.length).join('<i class="hide"></i>');
  box.appendChild(marks);
  var say = asay(box);
  box.__at = -1;
  box.__paint = function(){
    var st = trStep(marks, F.length);
    if(st === box.__at) return;
    var prev = box.__at; box.__at = st;
    for(var i = 1; i <= 6; i++) box.classList.toggle('s' + i, st >= i);
    say.textContent = F[st];
    var slide = four ? st === 3 : st === 3 || st === 4;
    if(slide && prev === st - 1) atween(box, 0, 1, 1000, function(g){ if(box.__at === st) draw(st, C0, g); });
    else if(!four && st === 5 && prev === 4) atween(box, 0, 1, 1400, function(g){ if(box.__at === 5) draw(5, mlMix(C0, C1, g), 1); });
    else {
      if(box.__tw) cancelAnimationFrame(box.__tw);
      draw(st, !four && st >= 5 ? C1 : C0, 1);
    }
    fit();
  };
  box.__paint();
});

/* ─────────────────────────────────────────────────────────────────────
   C35 · .dom — доменне імʼя розбираємо справа наліво
     <div class="dom" data-name="school.regionserv.ua"
          data-notes="Україна|сервер даних|імʼя ресурсу"></div>
     Пробіл — наступний домен справа: спалахує, під ним рівень і підказка
     (data-notes — справа наліво, через «|»). Останній крок — висновок.
   ───────────────────────────────────────────────────────────────────── */
$$('.dom').forEach(function(box){
  var parts = String(box.dataset.name || 'ranok.com.ua').split('.');
  var notes = String(box.dataset.notes || '').split('|');
  var n = parts.length;
  box.textContent = '';
  var line = el('div','dm-line'), cells = [];
  parts.forEach(function(p, i){
    if(i){ var d = el('span','dm-dot'); d.textContent = '.'; line.appendChild(d); }
    var c = el('span','dm-c');
    var nm = el('b'); nm.textContent = p;
    var lv = el('small','dm-lv'); lv.textContent = (n - i) + '-й рівень';
    var nt = el('small','dm-nt'); nt.textContent = notes[n - 1 - i] || '';
    c.appendChild(nm); c.appendChild(lv); c.appendChild(nt);
    line.appendChild(c); cells.push(c);
  });
  var arrow = el('div','dm-ar'); arrow.textContent = '← читаємо справа наліво';
  box.appendChild(line); box.appendChild(arrow);
  var say = asay(box);
  var marks = el('div','hmk');
  marks.innerHTML = new Array(n + 2).join('<i class="hide"></i>');
  box.appendChild(marks);
  box.__at = -1;
  box.__paint = function(){
    var st = 0;
    $$('i.hide', marks).forEach(function(x){ if(x.classList.contains('on')) st++; });
    if(st === box.__at) return;
    box.__at = st;
    cells.forEach(function(c, i){
      var k = n - i;                              /* рівень цього домену */
      c.classList.toggle('on', st >= k);
      c.classList.toggle('now', st === k);
    });
    arrow.classList.toggle('on', st >= 1);
    var cur = parts[n - st];
    say.textContent = st === 0
      ? 'Адреса ' + parts.join('.') + ' складається з ' + n + (n < 5 ? ' доменів' : ' доменів') + ', відокремлених крапками. З якого кінця її читати?'
      : st <= n
      ? 'Домен ' + st + '-го рівня: «' + cur + '»' + (notes[st - 1] ? ' — ' + notes[st - 1] : '') + '.' +
        (st === 1 ? ' Він стоїть найправіше.' : '')
      : 'Рівень зростає справа наліво: від найзагальнішого (' + parts[n - 1] + ') до конкретного ресурсу (' + parts[0] + ').';
    fit();
  };
  box.__paint();
});

/* ─────────────────────────────────────────────────────────────────────
   C36 · .req — запит біжить мережею й повертається сторінкою
     <div class="req" data-site="ranok.com.ua" data-link="abetka.ukrlife.org"></div>
     Компʼютер → провайдер → інтернет → сервер сайту; сторінка вертається
     тим самим шляхом. Далі клік по гіперпосиланню — запит іде на ІНШИЙ
     сервер (data-link). Один пробіл — один перебіг конверта.
   ───────────────────────────────────────────────────────────────────── */
$$('.req').forEach(function(box){
  var site = box.dataset.site || 'ranok.com.ua', link = box.dataset.link || '';
  box.textContent = '';
  var map = el('div','rq-map');
  var N = {
    pc:  { x:9,  y:50, ic:'💻', t:'Мій компʼютер' },
    isp: { x:34, y:50, ic:'🏢', t:'Провайдер' },
    net: { x:60, y:50, ic:'🌐', t:'Інтернет' },
    s1:  { x:89, y:link ? 24 : 50, ic:'🗄️', t:site },
    s2:  { x:89, y:77, ic:'🗄️', t:link }
  };
  var ns = link ? ['pc','isp','net','s1','s2'] : ['pc','isp','net','s1'];
  var svg = D.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 100 100'); svg.setAttribute('preserveAspectRatio','none'); svg.setAttribute('class','rq-ln');
  [['pc','isp'],['isp','net'],['net','s1']].concat(link ? [['net','s2']] : []).forEach(function(e){
    var l = D.createElementNS('http://www.w3.org/2000/svg','line');
    l.setAttribute('x1',N[e[0]].x); l.setAttribute('y1',N[e[0]].y); l.setAttribute('x2',N[e[1]].x); l.setAttribute('y2',N[e[1]].y);
    svg.appendChild(l);
  });
  map.appendChild(svg);
  ns.forEach(function(k){
    var d = el('div','rq-n'); d.style.left = N[k].x + '%'; d.style.top = N[k].y + '%';
    d.innerHTML = '<span class="ic">' + N[k].ic + '</span><span class="tt"></span>';
    $('.tt', d).textContent = N[k].t;
    map.appendChild(d); N[k].el = d;
  });
  var env = el('div','rq-env'); env.textContent = '✉️'; map.appendChild(env);
  box.appendChild(map);
  var say = asay(box);
  /* кроки: шлях конверта, що в ньому, які вузли світяться, текст */
  var S = [
    { path:['pc'], ic:'✉️', say:'Набираємо ' + site + ' і тиснемо Enter. Компʼютер складає запит: «дай мені цю сторінку».' },
    { path:['pc','isp'], ic:'✉️', say:'Запит спершу йде до провайдера — організації, яка підключає нас до інтернету.' },
    { path:['isp','net'], ic:'✉️', say:'Провайдер передає запит у глобальну мережу — інтернет, мережу з мільярдів компʼютерів.' },
    { path:['net','s1'], ic:'✉️', say:'За доменним імʼям ' + site + ' мережа знаходить потрібний сервер — компʼютер, де лежить сайт.' },
    { path:['s1','net','isp','pc'], ic:'📄', say:'Сервер надсилає вебсторінку назад тим самим шляхом. Браузер показує її на екрані.' }
  ];
  if(link){
    S.push({ path:['pc','isp','net','s2'], ic:'✉️', say:'Клацаємо гіперпосилання — і новий запит летить уже до ІНШОГО сервера: ' + link + '.' });
    S.push({ path:['s2','net','isp','pc'], ic:'📄', say:'Нова сторінка прийшла з іншого компʼютера, можливо з іншої країни. Так працює гіпертекст.' });
  }
  var marks = el('div','hmk');
  marks.innerHTML = new Array(S.length).join('<i class="hide"></i>');
  box.appendChild(marks);
  function place(x, y){ env.style.left = x + '%'; env.style.top = y + '%'; }
  function lit(path){ ns.forEach(function(k){ N[k].el.classList.toggle('on', path.indexOf(k) >= 0); }); }
  box.__at = -1;
  box.__paint = function(){
    var st = 0;
    $$('i.hide', marks).forEach(function(x){ if(x.classList.contains('on')) st++; });
    if(st === box.__at) return;
    var fwd = st === box.__at + 1;
    box.__at = st;
    var s = S[st], P = s.path.map(function(k){ return N[k]; });
    env.textContent = s.ic;
    lit(s.path);
    say.textContent = s.say;
    if(fwd && P.length > 1){
      var segs = P.length - 1;
      atween(box, 0, segs, 700 * segs, function(v){
        var i = Math.min(segs - 1, Math.floor(v)), f = v - i;
        place(P[i].x + (P[i+1].x - P[i].x) * f, P[i].y + (P[i+1].y - P[i].y) * f);
      });
    } else { var L = P[P.length - 1]; place(L.x, L.y); }
    fit();
  };
  box.__paint();
});

/* ─────────────────────────────────────────────────────────────────────
   C34 · .fan — кути складаються в 180°: вертикальний кут переїжджає,
     а три кути з одного боку прямої заповнюють розгорнутий кут.
     <div class="fan" data-v="M" data-rays="A:180,B:120,C:100,P:0,L:-60,K:-80"
          data-arcs="B-C:20,L-P:60,A-K:?" data-flip="B-C" data-line="A-P"></div>
     data-rays — промені з вершини: імʼя і напрям у градусах (0 — праворуч,
       проти годинникової). Імʼя з «_» не підписується (мал. без букв).
     data-arcs — кути між двома променями: число (градуси), «?» (шукаємо)
       або підпис («1», «2»…), якщо чисел немає.
     data-flip — кут, який переїжджає на вертикальний (промені-доповнення
       мають бути в data-rays). data-line — розгорнутий кут.
     Три кроки по пробілу: переїзд → півколо 180° → відповідь.
   ───────────────────────────────────────────────────────────────────── */
$$('.fan').forEach(function(box){
  var NS = 'http://www.w3.org/2000/svg', V = box.dataset.v || '';
  function sv(tag, at){ var e = D.createElementNS(NS, tag); for(var k in at) e.setAttribute(k, at[k]); return e; }
  var rays = {}, order = [];
  String(box.dataset.rays || '').split(',').forEach(function(x){
    var m = x.split(':'); if(m.length < 2) return;
    var nm = m[0].trim(); rays[nm] = +m[1]; order.push(nm);
  });
  function norm(a){ a %= 360; return a < 0 ? a + 360 : a; }
  function opp(nm){
    var want = norm(rays[nm] + 180), best = null;
    order.forEach(function(o){ if(Math.abs(norm(rays[o]) - want) < 0.5) best = o; });
    return best;
  }
  var arcs = String(box.dataset.arcs || '').split(',').map(function(x){
    var m = x.split(':'), r = m[0].trim().split('-');
    return { r1:r[0], r2:r[1], key:m[0].trim(), lab:(m[1] || '').trim(),
             nm: r[0].charAt(0) === '_' || r[1].charAt(0) === '_' };   /* без букв — підпис «1» це імʼя, не градуси */
  }).filter(function(a){ return a.r1 in rays && a.r2 in rays; });
  function span(a){                       /* кут від r1 до r2 коротшим шляхом: [початок, розмах] */
    var s = norm(rays[a.r1]), e = norm(rays[a.r2]), d = norm(e - s);
    return d <= 180 ? [s, d] : [e, 360 - d];
  }
  function isNum(l, a){ return /^\d+$/.test(l) && !(a && a.nm); }
  function nameOf(r1, r2, a){
    if(r1.charAt(0) === '_' || r2.charAt(0) === '_') return '∠' + (a ? a.lab : '');
    return r1 < r2 ? '∠' + r1 + V + r2 : '∠' + r2 + V + r1;
  }
  var flip = null, find = null;
  arcs.forEach(function(a){ if(a.key === box.dataset.flip) flip = a; if(a.lab === '?') find = a; });
  var ln = String(box.dataset.line || '').split('-');
  if(!flip || ln.length < 2 || !(ln[0] in rays) || !(ln[1] in rays)) return;
  var o1 = opp(flip.r2), o2 = opp(flip.r1);
  var fs = span(flip), fmid = fs[0] + fs[1] / 2 + 180;

  /* бік прямої, де збираються кути: середина переїханого кута */
  var la = norm(rays[ln[0]]), lb = norm(rays[ln[1]]);
  var side = norm(fmid - lb) < 180 ? lb : la;               /* півколо від side проти годинникової на 180° */

  var R = 150, r0 = 52;
  var svg = sv('svg', { viewBox:'-225 -205 450 410', role:'img' });
  function pt(ang, rad){ var q = ang * Math.PI / 180; return [ (rad * Math.cos(q)).toFixed(1), (-rad * Math.sin(q)).toFixed(1) ]; }
  function sector(s, d, rad){
    var p1 = pt(s, rad), p2 = pt(s + d, rad);
    return 'M0,0 L' + p1 + ' A' + rad + ',' + rad + ' 0 ' + (d > 180 ? 1 : 0) + ' 0 ' + p2 + ' Z';
  }
  var half = sv('path', { d:sector(side, 180, R - 12), 'class':'fn-half' });
  svg.appendChild(half);
  order.forEach(function(nm){
    var e = pt(rays[nm], R);
    svg.appendChild(sv('line', { x1:0, y1:0, x2:e[0], y2:e[1], 'class':'fn-ray' }));
    if(nm.charAt(0) !== '_'){
      var t = pt(rays[nm], R + 26), tx = sv('text', { x:t[0], y:+t[1] + 9, 'class':'fn-rn', 'text-anchor':'middle' });
      tx.textContent = nm; svg.appendChild(tx);
    }
  });
  svg.appendChild(sv('circle', { cx:0, cy:0, r:3.6, 'class':'fn-pt' }));
  if(V){ var vt = sv('text', { x:10, y:-10, 'class':'fn-rn' }); vt.textContent = V; svg.appendChild(vt); }
  var gs = {};
  arcs.forEach(function(a, i){
    var s = span(a), g = sv('g', { 'class':'fn-arc' + (a === find ? ' fn-find' : a === flip ? ' fn-flip' : '') });
    var rad = r0 + (i % 2) * 10;
    g.appendChild(sv('path', { d:sector(s[0], s[1], rad) }));
    var lr = rad + (s[1] < 30 ? 40 : 28), lp = pt(s[0] + s[1] / 2, lr), lt = sv('text', { x:lp[0], y:+lp[1] + 9, 'text-anchor':'middle' });
    lt.textContent = a.lab === '?' ? '?' : isNum(a.lab, a) ? a.lab + '°' : a.lab;
    svg.appendChild(g); svg.appendChild(lt);        /* підпис окремо: при переїзді не перевертається */
    lt.setAttribute('class', g.getAttribute('class'));
    gs[a.key] = { g:g, t:lt, a:a, mid:s[0] + s[1] / 2, lr:lr };
  });
  box.textContent = '';
  box.appendChild(svg);
  var say = asay(box);
  var marks = el('div','hmk');
  marks.innerHTML = '<i class="hide"></i><i class="hide"></i><i class="hide"></i>';
  box.appendChild(marks);

  /* кути на півколі по порядку */
  var onSide = arcs.map(function(a){
    var s = span(a), mid = a === flip ? norm(fmid) : norm(s[0] + s[1] / 2);
    return { a:a, mid:mid, name: a === flip ? nameOf(o1, o2, a) : nameOf(a.r1, a.r2, a) };
  }).filter(function(x){ return norm(x.mid - side) < 180; })
    .sort(function(x, y){ return norm(x.mid - side) - norm(y.mid - side); });
  var fName = nameOf(flip.r1, flip.r2, flip), vName = nameOf(o1, o2, flip);
  var known = onSide.filter(function(x){ return x.a !== find && isNum(x.a.lab, x.a); }).map(function(x){ return +x.a.lab; });
  var res = find ? 180 - known.reduce(function(p, q){ return p + q; }, 0) : null;
  var lnName = (ln[0].charAt(0) === '_') ? 'розгорнутий кут' : 'розгорнутий кут ' + ln[0] + V + ln[1];

  box.__at = -1;
  box.__paint = function(){
    var st = 0;
    $$('i.hide', marks).forEach(function(x){ if(x.classList.contains('on')) st++; });
    if(st === box.__at) return;
    var prev = box.__at; box.__at = st;
    var F = gs[flip.key], G = F.g;
    function turn(v){
      G.setAttribute('transform', v ? 'rotate(' + (-v).toFixed(1) + ')' : '');
      var q = pt(F.mid + v, F.lr); F.t.setAttribute('x', q[0]); F.t.setAttribute('y', +q[1] + 9);
    }
    if(st >= 1 && prev === 0) atween(box, 0, 180, 800, turn);
    else turn(st >= 1 ? 180 : 0);
    G.classList.toggle('now', st === 1);
    half.classList.toggle('on', st >= 2);
    if(find){ gs[find.key].g.classList.toggle('on', st >= 3); gs[find.key].t.classList.toggle('on', st >= 3); gs[find.key].t.textContent = st >= 3 ? res + '°' : '?'; }
    var givens = arcs.filter(function(a){ return a !== find; })
      .map(function(a){ return nameOf(a.r1, a.r2, a) + (isNum(a.lab, a) ? ' = ' + a.lab + '°' : ''); });
    var names = onSide.map(function(x){ return x.name; });
    say.textContent = st === 0
      ? (find ? 'Дано: ' + givens.join(', ') + '. Шукаємо ' + nameOf(find.r1, find.r2, find) + '.'
              : 'Шукаємо суму ' + arcs.map(function(a){ return nameOf(a.r1, a.r2, a); }).sort().join(' + ') + '.')
      : st === 1 && fName === vName
      ? 'Кут, вертикальний до ' + fName + ', дорівнює йому. Переносимо ' + fName + ' на протилежний бік — між іншими кутами.'
      : st === 1
      ? fName + ' і ' + vName + ' — вертикальні, отже рівні. Переносимо ' + (isNum(flip.lab, flip) ? flip.lab + '°' : fName) +
        ' на протилежний бік: ' + vName + (isNum(flip.lab, flip) ? ' = ' + flip.lab + '°' : ' = ' + fName) + '.'
      : st === 2
      ? names.join(', ') + ' разом заповнюють ' + lnName + ' — це 180°.'
      : find
      ? nameOf(find.r1, find.r2, find) + ' = 180° − ' + known.map(function(k){ return k + '°'; }).join(' − ') + ' = ' + res + '°.'
      : names.join(' + ') + ' = 180°, тобто ' +
        arcs.map(function(a){ return '∠' + a.lab; }).sort().join(' + ') + ' = 180°.';
    fit();
  };
  box.__paint();
});

/* ─────────────────────────────────────────────────────────────────────
   C33 · .shl — множення на 10, 100, 1000: розряди їдуть уліво
     <div class="shl" data-n="23" data-by="10,100,1000"></div>
     Таблиця розрядів. На кожен множник — два кроки по пробілу:
     1) новий рядок: цифри числа виїжджають на 1/2/3 розряди ліворуч
        (одиниці стали десятками…), праві клітинки лишились порожні;
     2) порожні розряди заповнюються нулями, праворуч — «= 230».
     Останній крок — правило «скільки нулів у множнику, стільки дописуємо».
   ───────────────────────────────────────────────────────────────────── */
/* .shl data-mode="std" — стандартний вигляд числа (8 кл., алгебра § 11)
     <div class="shl" data-mode="std" data-n="4700000"></div>   ·   data-n="0,00032"
     Цифри в клітинках, кома — між ними. Кроки:
     1) «де має стати кома?» — місце після першої ненульової цифри (1 ≤ a < 10);
     2) кома переходить туди: над кожною пройденою цифрою дуга з номером стрибка,
        стара кома блякне; ліворуч — порядок додатний, праворуч — відʼємний;
     3) запис a · 10ⁿ, нулі в кінці мантиси блякнуть (їх не пишемо), порядок числа. */
function shlStd(box){
  var raw = String(box.dataset.n || '4700000').replace(/\s/g,'').replace('.', ',');
  var ip = raw.split(',')[0] || '0', fp = raw.split(',')[1] || '';
  var ds = (ip + fp).split(''), orig = ip.length, fnz = -1;
  for(var i = 0; i < ds.length; i++){ if(ds[i] !== '0'){ fnz = i; break; } }
  if(fnz < 0) fnz = 0;
  var tgt = fnz + 1, p = orig - tgt;
  var last = ds.length - 1; while(last > fnz && ds[last] === '0') last--;
  var mant = ds[fnz] + (last > fnz ? ',' + ds.slice(fnz + 1, last + 1).join('') : '');
  var shown = ip.replace(/\B(?=(\d{3})+(?!\d))/g,' ') + (fp ? ',' + fp : '');
  var SUP = {'0':'⁰','1':'¹','2':'²','3':'³','4':'⁴','5':'⁵','6':'⁶','7':'⁷','8':'⁸','9':'⁹','-':'⁻'};
  function sup(k){ return String(k).split('').map(function(ch){ return SUP[ch] || ch; }).join(''); }
  var res = shown + ' = ' + mant + ' · 10<sup>' + (p < 0 ? '−' + (-p) : p) + '</sup>';
  box.textContent = '';
  var row = el('div','sd-row'), gaps = [], cols = [];
  for(var g = 0; g <= ds.length; g++){
    gaps[g] = el('span','sd-g'); row.appendChild(gaps[g]);
    if(g < ds.length){
      var col = el('span','sd-c'), arc = el('i','sd-a'), d = el('b','sd-d', ds[g]);
      col.appendChild(arc); col.appendChild(d); row.appendChild(col);
      cols.push({ arc:arc, d:d });
    }
  }
  box.appendChild(row);
  var rl = el('div','sd-res', res); box.appendChild(rl);
  var say = asay(box), steps = 3;
  var marks = el('div','hmk');
  marks.innerHTML = new Array(steps + 1).join('<i class="hide"></i>');
  box.appendChild(marks);
  var ap = Math.abs(p), dir = p > 0 ? 'ліворуч' : 'праворуч';
  function zn(k){ var a = k % 10, b = k % 100; return a === 1 && b !== 11 ? 'знак' : (a >= 2 && a <= 4 && (b < 12 || b > 14)) ? 'знаки' : 'знаків'; }
  box.__at = -1;
  box.__paint = function(){
    var st = 0;
    $$('i.hide', marks).forEach(function(x){ if(x.classList.contains('on')) st++; });
    if(st === box.__at) return;
    var fwd = st > box.__at; box.__at = st;
    gaps.forEach(function(x){ x.className = 'sd-g'; x.textContent = ''; });
    cols.forEach(function(c){ c.d.className = 'sd-d'; c.arc.className = 'sd-a'; c.arc.textContent = ''; c.arc.style.animationDelay = ''; c.arc.style.animation = ''; });
    if(st < 2){ gaps[orig].textContent = ','; if(!fp) gaps[orig].className = 'sd-g gh0'; }
    if(st >= 1) cols[fnz].d.className = 'sd-d hi';
    if(st === 1) gaps[tgt].className = 'sd-g tg';
    if(st >= 2){
      gaps[orig].textContent = ','; gaps[orig].className = 'sd-g gh';
      gaps[tgt].textContent = ','; gaps[tgt].className = 'sd-g';
      for(var h = 1; h <= ap; h++){
        var c = cols[p > 0 ? orig - h : orig + h - 1];
        c.arc.className = 'sd-a on'; c.arc.textContent = h;
        if(fwd && st === 2) c.arc.style.animationDelay = (h * 0.35) + 's'; else c.arc.style.animation = 'none';
      }
    }
    if(st >= 3){ for(var z = 0; z < ds.length; z++) if(z < fnz || z > last) cols[z].d.className = 'sd-d off'; }
    rl.classList.toggle('on', st >= 3);
    var pw = '10' + (p < 0 ? '⁻' + sup(ap) : sup(p));
    say.textContent = st === 0
      ? 'Стандартний вигляд: a · 10ⁿ, де 1 ≤ a < 10. Де має стати кома, щоб перед нею була рівно одна ненульова цифра?'
      : st === 1
      ? 'Кома — одразу після першої ненульової цифри ' + ds[fnz] + ': тоді a = ' + mant + ', і 1 ≤ ' + mant + ' < 10.'
      : st === 2
      ? (ap ? 'Кома перейшла на ' + ap + ' ' + zn(ap) + ' ' + dir + ': a в 10' + (ap > 1 ? sup(ap) : '') + ' разів ' + (p > 0 ? 'менше' : 'більше') +
          ' за число, тому множимо на ' + pw + '. ' + (p > 0 ? 'Кома пішла ліворуч — порядок додатний.' : 'Кома пішла праворуч — порядок відʼємний.')
          : 'Кома вже на місці: множимо на 10⁰ = 1.')
      : 'Записуємо: ' + mant + ' · ' + pw + (last < ds.length - 1 ? '. Нулі в кінці не пишемо' : '') + '. Порядок числа — ' + (p < 0 ? '−' + ap : p) + '.';
    fit();
  };
  box.__paint();
}

$$('.shl').forEach(function(box){
  if(box.dataset.mode === 'std'){ shlStd(box); return; }
  var n = String(box.dataset.n || '23').replace(/\D/g,'') || '23';
  n = String(+n);
  var by = String(box.dataset.by || '10,100,1000').split(',').map(function(x){ return x.replace(/\D/g,''); })
             .filter(function(x){ return /^10+$/.test(x); });
  if(!by.length) by = ['10'];
  var ks = by.map(function(m){ return m.length - 1; });
  var C = Math.max(4, n.length + Math.max.apply(null, ks));
  var NM = ['одиниці','десятки','сотні','тисячі','дес. тисяч','сот. тисяч','мільйони','дес. мільйонів'];
  var INS = ['одиницями','десятками','сотнями','тисячами','десятками тисяч','сотнями тисяч','мільйонами','десятками мільйонів'];
  function fmt(x){ return String(x).replace(/\B(?=(\d{3})+(?!\d))/g,' '); }
  box.textContent = '';
  var tb = el('table','sh-t'), head = el('tr','sh-h');
  head.appendChild(el('th','lb'));
  for(var c = C - 1; c >= 0; c--) head.appendChild(el('th', '', NM[c] || ''));
  head.appendChild(el('th','rs'));
  tb.appendChild(head);
  var rows = [];
  function mkRow(label, k){
    var r = el('tr','sh-r'), cells = [];
    r.appendChild(el('td','lb', label));
    for(var c2 = C - 1; c2 >= 0; c2--){ var td = el('td'); cells[c2] = td; r.appendChild(td); }
    var rs = el('td','rs'); r.appendChild(rs);
    tb.appendChild(r);
    return { tr:r, cells:cells, rs:rs, k:k };
  }
  var base = mkRow(fmt(n), 0);
  n.split('').reverse().forEach(function(d, i){ base.cells[i].innerHTML = '<b>' + d + '</b>'; });
  by.forEach(function(m, q){ rows.push(mkRow(fmt(n) + ' · ' + fmt(m), ks[q])); });
  box.appendChild(tb);
  var say = asay(box);
  var steps = by.length * 2 + 1;
  var marks = el('div','hmk');
  marks.innerHTML = new Array(steps + 1).join('<i class="hide"></i>');
  box.appendChild(marks);
  function plural(k){ return k === 1 ? 'розряд' : 'розряди'; }

  box.__at = -1;
  box.__paint = function(){
    var st = 0;
    $$('i.hide', marks).forEach(function(x){ if(x.classList.contains('on')) st++; });
    if(st === box.__at) return;
    var fwd = st > box.__at;
    box.__at = st;
    rows.forEach(function(R, q){
      var phase = st >= q * 2 + 2 ? 2 : st >= q * 2 + 1 ? 1 : 0;   /* 0 — нема, 1 — поїхали, 2 — нулі */
      R.tr.classList.toggle('on', phase > 0);
      R.cells.forEach(function(td){ td.innerHTML = ''; td.classList.remove('hi','gap'); });
      if(phase){
        var anim = fwd && phase === 1 && st === q * 2 + 1;
        n.split('').reverse().forEach(function(d, i){
          var b = el('b', anim ? 'mv' : '', d);
          b.style.setProperty('--k', R.k);
          R.cells[i + R.k].appendChild(b);
        });
        for(var z = 0; z < R.k; z++){
          R.cells[z].classList.add(phase === 2 ? 'hi' : 'gap');
          if(phase === 2) R.cells[z].innerHTML = '<b class="z">0</b>';
        }
      }
      R.rs.textContent = phase === 2 ? '= ' + fmt(n + new Array(R.k + 1).join('0')) : '';
    });
    var q = Math.floor((st - 1) / 2), R = rows[q];
    var top = n.length - 1;
    say.textContent = st === 0
      ? 'Число ' + fmt(n) + ': ' + n.split('').map(function(d, i){ return d + ' — ' + (NM[top - i] || ''); }).join(', ') +
        '. Що станеться з кожною цифрою, якщо помножити на ' + fmt(by[0]) + '?'
      : st === steps
      ? 'Правило: множимо на 10, 100, 1000 — дописуємо справа стільки нулів, скільки їх у множнику. ' +
        'Це тому, що кожна цифра переїжджає на стільки ж розрядів ліворуч.'
      : st % 2 === 1
      ? 'Множимо на ' + fmt(by[q]) + ': кожна цифра стає в ' + fmt(by[q]) + ' разів більшою — переїжджає на ' + R.k + ' ' + plural(R.k) +
        ' ліворуч: одиниці стали ' + INS[R.k] + (n.length > 1 ? ', десятки — ' + INS[R.k + 1] : '') + '. А праворуч — порожньо.'
      : 'Порожній розряд не можна пропустити — там пишемо 0. ' + fmt(n) + ' · ' + fmt(by[q]) + ' = ' +
        fmt(n + new Array(R.k + 1).join('0')) + ': дописали ' + R.k + ' ' + (R.k === 1 ? 'нуль' : 'нулі') + '.';
    fit();
  };
  box.__paint();
});

/* ─────────────────────────────────────────────────────────────────────
   C37 · .rainbow — розподільна властивість «веселкою», в обидва боки
     <div class="rainbow" data-mul="7" data-in="a + 2"></div>
     <div class="rainbow" data-mul="3" data-in="a + 7" data-side="right"></div>
     <div class="rainbow" data-mul="15" data-in="100 + 2" data-side="right"></div>
     <div class="rainbow" data-mode="collect" data-expr="7b + 5b"></div>
   Розкриття дужок: від множника до КОЖНОГО доданка в дужках по черзі
   виростає дуга, під нею зʼявляється добуток (7 · a, потім + 7 · 2),
   далі — запис без крапок (7a + 14). Якщо в дужках лише числа — ще крок:
   сума (1500 + 30 = 1530).
   collect — навпаки: дуги збирають однакові букви в одну за дужки,
   7b + 5b → (7 + 5) · b → 12b. Букву без числа (x) читаємо як 1x.
   poly (з 06.12.2026, 7-І алг. 42) — многочлен на многочлен:
     <div class="rainbow" data-mode="poly" data-mul="2x − 7" data-in="x − 3"></div>
     дуги 1, 2, … від кожного члена першої дужки до кожного члена другої (перший член — зверху,
     другий — знизу, як схема в підручнику), рядок добутків зі знаком «+»/«−» між ними,
     далі одночлени, далі — подібні зведено (якщо є).
   Кожен крок — пробіл; рядок, що відкрився останнім, підсвічено.
   ───────────────────────────────────────────────────────────────────── */
$$('.rainbow').forEach(function(box){
  var MUL = '·', MIN = '−';
  function fmt(v){ return spaceNum(v); }
  /* доданок: знак, число (може бути порожнє), буква (може бути порожня) */
  function terms(s){
    var out = [], re = /([+\-−])?(\d*)([a-zа-яіїєґ]?)/gi, m, guard = 0;
    s = String(s || '').replace(/\s+/g,'');       /* пробіли геть: інакше збігом стає пробіл і зʼїдає знак */
    while(s && (m = re.exec(s)) && guard++ < 20){
      if(!m[0]){ re.lastIndex++; continue; }
      if(!m[2] && !m[3]) return null;
      out.push({ sg: m[1] ? (m[1] === '+' ? '+' : MIN) : '+', k: m[2] ? +m[2] : null, v: m[3] || '' });
      if(re.lastIndex >= s.length) break;
    }
    return out.length ? out : null;
  }
  function tTxt(t){ return (t.k == null ? '' : fmt(t.k)) + t.v; }
  function mono(k, v){ return v ? (k === 1 ? v : fmt(k) + v) : fmt(k); }   /* 7a, a, 14 */

  /* mono — одночлен на многочлен: −3ab(5a² − 2ab + b²); степені — надрядковими цифрами */
  var SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹';
  function monoP(s){
    s = String(s || '').replace(/\s+/g,'').replace(/^\((.*)\)$/,'$1').replace(/-/g, MIN);
    var m = /^([+−])?(\d+(?:[.,]\d+)?)?((?:[a-zа-яіїєґ][⁰¹²³⁴⁵⁶⁷⁸⁹]*)*)$/i.exec(s);
    if(!m || (!m[2] && !m[3])) return null;
    var L = {}, re = /([a-zа-яіїєґ])([⁰¹²³⁴⁵⁶⁷⁸⁹]*)/gi, q;
    while((q = re.exec(m[3]))){
      var e = q[2] ? +q[2].split('').map(function(c){ return SUP.indexOf(c); }).join('') : 1;
      L[q[1]] = (L[q[1]] || 0) + e;
    }
    return { sg: m[1] === MIN ? -1 : 1, k: m[2] ? parseFloat(m[2].replace(',','.')) : 1, kx: !!m[2], L: L,
             ab: s.replace(/^[+−]/,'') };
  }
  function polyT(s){
    s = String(s || '').replace(/\s+/g,'').replace(/-/g, MIN);
    var parts = s.match(/[+−]?[^+−]+/g); if(!parts) return null;
    var out = parts.map(monoP);
    return out.some(function(x){ return !x; }) ? null : out;
  }
  function supN(n){ return n > 1 ? String(n).split('').map(function(c){ return SUP[+c]; }).join('') : ''; }
  function dec(v){ return String(Math.round(v * 1e9) / 1e9).replace('.', ','); }
  function mTxt(k, L){
    var lt = Object.keys(L).sort().map(function(c){ return c + supN(L[c]); }).join('');
    return (k === 1 && lt ? '' : dec(k)) + lt;
  }
  var monoM = box.dataset.mode === 'mono', polyM = box.dataset.mode === 'poly';
  var collect = box.dataset.mode === 'collect';
  var T = monoM || polyM ? polyT(box.dataset.in) : terms(collect ? box.dataset.expr : box.dataset.in);
  var MM = monoM ? monoP(box.dataset.mul) : null;
  var PA = polyM ? polyT(box.dataset.mul) : null;
  var M = monoM ? (MM ? 1 : 0) : polyM ? (PA ? 1 : 0) : +(String(box.dataset.mul || '').replace(/\D/g,''));
  if(!T || (!collect && !M)) return;
  var right = box.dataset.side === 'right';
  box.textContent = '';
  var top = el('div','rb-l rb-top'), svgW = el('div','rb-arc');
  svgW.innerHTML = '<svg><g></g></svg>';
  var lines = [], marks = el('div','hmk');
  function sp(cls, txt){ var s = el('span', cls); s.textContent = txt; return s; }

  var anchors = [], target = null, steps = [], fin;
  var aAnch = [], NP = 0;
  if(polyM){
    /* (2x − 7)(x − 3): дуги від кожного члена першої дужки до кожного члена другої,
       перший член — дуги зверху, другий — знизу (як схема в підручнику), номер на кожній дузі */
    box.classList.add('rb-mono','rb-poly');
    var A = PA; NP = A.length * T.length;
    function abS(t, i){ return (!i && t.sg < 0 ? MIN : '') + t.ab; }
    top.appendChild(sp('br','('));
    A.forEach(function(t,i){ if(i) top.appendChild(sp('op', t.sg < 0 ? MIN : '+')); aAnch.push(top.appendChild(sp(i % 2 ? 'rb-m rb-m2' : 'rb-m', abS(t,i)))); });
    top.appendChild(sp('br',')')); top.appendChild(sp('br','('));
    T.forEach(function(t,i){ if(i) top.appendChild(sp('op', t.sg < 0 ? MIN : '+')); anchors.push(top.appendChild(sp('rb-t', abS(t,i)))); });
    top.appendChild(sp('br',')'));
    var mEl = aAnch[0];
    var prod = el('div','rb-l rb-p'), simp = el('div','rb-l rb-s'), R = [], k2 = 0;
    A.forEach(function(a,i){ T.forEach(function(b,j){
      var sg = a.sg * b.sg, g = el('span','rb-g');
      if(k2 || sg < 0) g.appendChild(sp('op', sg < 0 ? MIN : '+'));
      g.appendChild(sp('rb-m', a.ab)); g.appendChild(sp('op', MUL)); g.appendChild(sp('rb-t', b.ab));
      prod.appendChild(g);
      var L = {}, q;
      for(q in a.L) L[q] = a.L[q];
      for(q in b.L) L[q] = (L[q] || 0) + b.L[q];
      var r = { sg: sg, k: a.k * b.k, L: L, a: a, b: b };
      R.push(r);
      var h = el('span','rb-g');
      if(k2) h.appendChild(sp('op', sg < 0 ? MIN : '+'));
      h.appendChild(sp('rb-r', (!k2 && sg < 0 ? MIN : '') + mTxt(r.k, r.L)));
      simp.appendChild(h);
      k2++;
    }); });
    /* подібні: однакова буквена частина */
    function key(L){ return Object.keys(L).sort().map(function(c){ return c + L[c]; }).join(''); }
    var grp = [], gi = {};
    R.forEach(function(r){ var kk = key(r.L); if(!(kk in gi)){ gi[kk] = grp.length; grp.push({ L: r.L, v: 0, n: 0, m: [] }); }
      var g = grp[gi[kk]]; g.v += r.sg * r.k; g.n++; g.m.push(r); });
    var fT = grp.filter(function(g){ return Math.abs(g.v) > 1e-9; });
    fin = fT.length ? fT.map(function(g,i){ return (i ? (g.v < 0 ? ' − ' : ' + ') : (g.v < 0 ? MIN : '')) + mTxt(Math.abs(g.v), g.L); }).join('') : '0';
    var like = grp.filter(function(g){ return g.n > 1; });
    lines = [prod, simp];
    if(like.length){ var res = el('div','rb-l rb-s'); res.appendChild(sp('op','=')); res.appendChild(sp('rb-r', fin)); lines.push(res); }
    [top, prod, simp].concat(like.length ? [lines[2]] : []).forEach(function(l){ $$('span', l).forEach(function(e){
      if(/[⁰¹²³⁴⁵⁶⁷⁸⁹]/.test(e.textContent) && !e.children.length)
        e.innerHTML = e.textContent.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, function(z){
          return '<sup>' + z.split('').map(function(ch){ return SUP.indexOf(ch); }).join('') + '</sup>'; });
    }); });
    function sw(x){ return x < 0 ? '«−»' : '«+»'; }
    R.forEach(function(r,k){
      steps.push({ arc: k, say: 'Дуга ' + (k + 1) + ': ' + (r.a.sg < 0 ? MIN : '') + r.a.ab + ' множимо на ' + (r.b.sg < 0 ? MIN : '') + r.b.ab +
        '; знаки ' + sw(r.a.sg) + ' і ' + sw(r.b.sg) + ' → ' + sw(r.sg) + '.' +
        (k === NP - 1 ? ' Кожен член першої дужки помножено на кожен член другої: ' + NP + ' добутки.' : '') });
    });
    steps.push({ say: 'Кожен добуток — одночленом: ' + R.map(function(r){ return (r.sg < 0 ? MIN : '+') + mTxt(r.k, r.L); }).join(', ') +
      '.' + (like.length ? '' : ' Подібних немає. Відповідь: ' + fin + '.') });
    if(like.length) steps.push({ say: 'Зводимо подібні: ' + like.map(function(g){
      return g.m.map(function(r,i){ return (i ? (r.sg < 0 ? ' − ' : ' + ') : (r.sg < 0 ? MIN : '')) + mTxt(r.k, r.L); }).join('') + ' = ' +
        (Math.abs(g.v) > 1e-9 ? (g.v < 0 ? MIN : '') + mTxt(Math.abs(g.v), g.L) : '0'); }).join('; ') + '. Відповідь: ' + fin + '.' });
  } else if(monoM){
    box.classList.add('rb-mono');
    var mAb = (MM.sg < 0 ? MIN : '') + MM.ab;
    var mEl = sp('rb-m', right && MM.sg < 0 ? '(' + mAb + ')' : mAb);
    if(!right) top.appendChild(mEl);                 /* 5x(3x − 7): крапки перед дужкою не пишемо */
    top.appendChild(sp('br','('));
    T.forEach(function(t,i){
      if(i) top.appendChild(sp('op', t.sg < 0 ? MIN : '+'));
      anchors.push(top.appendChild(sp('rb-t', (!i && t.sg < 0 ? MIN : '') + t.ab)));   /* перший мінус — при члені */
    });
    top.appendChild(sp('br',')'));
    if(right){ top.appendChild(sp('op', MUL)); top.appendChild(mEl); }
    /* добутки: 5x · 3x − 5x · 7;  −3ab · 5a² − 3ab · (−2ab);  3x² · 2x − 5x · 2x */
    var prod = el('div','rb-l rb-p'), simp = el('div','rb-l rb-s'), R = [];
    T.forEach(function(t,i){
      var g = el('span','rb-g'), tS = t.sg < 0 ? '(' + MIN + t.ab + ')' : t.ab;
      if(right){
        if(i) g.appendChild(sp('op', t.sg < 0 ? MIN : '+'));
        g.appendChild(sp('rb-t', (!i && t.sg < 0 ? MIN : '') + t.ab)); g.appendChild(sp('op', MUL));
        g.appendChild(sp('rb-m', MM.sg < 0 ? '(' + mAb + ')' : mAb));
      } else if(MM.sg > 0){
        if(i) g.appendChild(sp('op', t.sg < 0 ? MIN : '+'));
        g.appendChild(sp('rb-m', mAb)); g.appendChild(sp('op', MUL)); g.appendChild(sp('rb-t', i ? t.ab : tS));
      } else {
        if(i) g.appendChild(sp('op', MIN));
        g.appendChild(sp('rb-m', i ? MM.ab : mAb)); g.appendChild(sp('op', MUL)); g.appendChild(sp('rb-t', tS));
      }
      prod.appendChild(g);
      var L = {}, k;
      for(k in MM.L) L[k] = MM.L[k];
      for(k in t.L) L[k] = (L[k] || 0) + t.L[k];
      var r = { sg: MM.sg * t.sg, k: MM.k * t.k, L: L };
      R.push(r);
      var h = el('span','rb-g');
      if(i) h.appendChild(sp('op', r.sg < 0 ? MIN : '+'));
      h.appendChild(sp('rb-r', (!i && r.sg < 0 ? MIN : '') + mTxt(r.k, r.L)));
      simp.appendChild(h);
    });
    lines = [prod, simp];
    /* надрядкові ² ³ у моноширинному шрифті стоять окремою клітинкою — показуємо їх як <sup> */
    [top, prod, simp].forEach(function(l){ $$('span', l).forEach(function(e){
      if(/[⁰¹²³⁴⁵⁶⁷⁸⁹]/.test(e.textContent) && !e.children.length)
        e.innerHTML = e.textContent.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, function(z){
          return '<sup>' + z.split('').map(function(ch){ return SUP.indexOf(ch); }).join('') + '</sup>'; });
    }); });
    fin = R.map(function(r,i){ return (i ? (r.sg < 0 ? ' − ' : ' + ') : (r.sg < 0 ? MIN : '')) + mTxt(r.k, r.L); }).join('');
    T.forEach(function(t,i){
      steps.push({ arc: i, say: 'Дуга ' + (i + 1) + ': ' + mAb + ' множимо на ' + (t.sg < 0 ? MIN : '') + t.ab +
        (i ? '' : ' — на перший член многочлена') + (i === T.length - 1 ? '. Кожен член отримав свій множник.' : '.') });
    });
    function sgW(s){ return s < 0 ? '«−»' : '«+»'; }
    T.forEach(function(t,i){
      var r = R[i], parts = [];
      parts.push('знаки ' + sgW(MM.sg) + ' і ' + sgW(t.sg) + ' → ' + sgW(r.sg));
      if(MM.kx || t.kx) parts.push('числа ' + dec(MM.k) + ' · ' + dec(t.k) + ' = ' + dec(r.k));
      var lets = Object.keys(r.L).sort().map(function(c){
        var a = MM.L[c] || 0, b = t.L[c] || 0;
        return a && b ? c + supN(a) + ' · ' + c + supN(b) + ' = ' + c + supN(a + b) : c + supN(a || b);
      });
      if(lets.length) parts.push('букви ' + lets.join(', '));
      steps.push({ say: (i + 1) + '-й добуток: ' + parts.join('; ') + '. Пишемо ' + (r.sg < 0 ? MIN : '+') + mTxt(r.k, r.L) + '.' +
        (i === T.length - 1 ? ' Відповідь: ' + fin + '.' : '') });
    });
  } else if(!collect){
    /* верхній рядок: 7 · (a + 2)  або  (a + 7) · 3 */
    var mEl = sp('rb-m', fmt(M));
    if(!right){ top.appendChild(mEl); top.appendChild(sp('op', MUL)); }
    top.appendChild(sp('br','('));
    T.forEach(function(t,i){
      if(i || t.sg === MIN) top.appendChild(sp('op', t.sg));
      anchors.push(top.appendChild(sp('rb-t', tTxt(t))));
    });
    top.appendChild(sp('br',')'));
    if(right){ top.appendChild(sp('op', MUL)); top.appendChild(mEl); }
    /* рядок добутків — росте по доданку */
    var prod = el('div','rb-l rb-p');
    T.forEach(function(t,i){
      var g = el('span','rb-g');
      if(i || t.sg === MIN) g.appendChild(sp('op', t.sg));
      g.appendChild(sp('rb-m', fmt(M)));
      g.appendChild(sp('op', MUL));
      g.appendChild(sp('rb-t', tTxt(t)));
      if(right){ g.textContent = ''; if(i || t.sg === MIN) g.appendChild(sp('op', t.sg));
        g.appendChild(sp('rb-t', tTxt(t))); g.appendChild(sp('op', MUL)); g.appendChild(sp('rb-m', fmt(M))); }
      prod.appendChild(g);
    });
    /* рядок без дужок і крапок */
    var vals = T.map(function(t){ return { sg: t.sg, k: M * (t.k == null ? 1 : t.k), v: t.v }; });
    var simp = el('div','rb-l rb-s');
    vals.forEach(function(t,i){
      if(i || t.sg === MIN) simp.appendChild(sp('op', t.sg));
      simp.appendChild(sp('rb-r', mono(t.k, t.v)));
    });
    lines = [prod, simp];
    var allNum = vals.every(function(t){ return !t.v; });
    if(allNum){
      var sum = vals.reduce(function(a,t){ return t.sg === MIN ? a - t.k : a + t.k; }, 0);
      var tot = el('div','rb-l rb-s');
      tot.appendChild(sp('op','='));
      tot.appendChild(sp('rb-r', fmt(sum)));
      lines.push(tot);
      fin = fmt(sum);
    } else fin = simp.textContent.replace(/\s+/g,' ');
    T.forEach(function(t,i){
      steps.push({ arc: i, say: 'Дуга ' + (i + 1) + ': множник ' + fmt(M) + ' іде до доданка ' + tTxt(t) +
        ' — пишемо ' + (right ? tTxt(t) + ' · ' + fmt(M) : fmt(M) + ' · ' + tTxt(t)) +
        (i ? '. Знак «' + t.sg + '» між ними лишається, як був у дужках.' : '.') });
    });
    steps.push({ say: 'Дужок більше немає. Множимо числа, букву пишемо поруч без крапки: ' +
      vals.map(function(t,i){ return (right ? tTxt(T[i]) + ' · ' + fmt(M) : fmt(M) + ' · ' + tTxt(T[i])) + ' = ' + mono(t.k, t.v); }).join(', ') + '.' });
    if(allNum) steps.push({ say: 'Лишилось порахувати: ' + vals.map(function(t,i){
      return (i ? ' ' + t.sg + ' ' : (t.sg === MIN ? MIN : '')) + fmt(t.k); }).join('') + ' = ' + fin + '.' });
  } else {
    /* 7b + 5b → (7 + 5) · b → 12b */
    var V = T[0].v;
    box.classList.add('rb-col');
    if(!V || T.some(function(t){ return t.v !== V; })) return;
    T.forEach(function(t,i){
      if(i || t.sg === MIN) top.appendChild(sp('op', t.sg));
      if(t.k != null) top.appendChild(sp('rb-t', fmt(t.k)));
      anchors.push(top.appendChild(sp('rb-v', V)));
    });
    var out = el('div','rb-l rb-p');
    out.appendChild(sp('br','('));
    T.forEach(function(t,i){
      if(i || t.sg === MIN) out.appendChild(sp('op', t.sg));
      out.appendChild(sp('rb-t', fmt(t.k == null ? 1 : t.k)));
    });
    out.appendChild(sp('br',')'));
    out.appendChild(sp('op', MUL));
    target = out.appendChild(sp('rb-v', V));
    var K = T.reduce(function(a,t){ var k = t.k == null ? 1 : t.k; return t.sg === MIN ? a - k : a + k; }, 0);
    var res = el('div','rb-l rb-s');
    res.appendChild(sp('op','='));
    res.appendChild(sp('rb-r', K ? mono(K, V) : '0'));
    lines = [out, res];
    fin = K ? mono(K, V) : '0';
    var bare = T.filter(function(t){ return t.k == null; }).length;
    T.forEach(function(t,i){
      steps.push({ arc: i, say: 'Дуга ' + (i + 1) + ': забираємо букву ' + V + ' з доданка ' + tTxt(t) + ' — ' +
        (t.k == null ? 'числа тут не видно, отже це 1' + V + ': лишається 1.' : 'число ' + t.k + ' лишається.') });
    });
    steps.push({ say: 'Усі ' + V + ' зібрали в одну й винесли за дужки. Числа — в дужках зі своїми знаками' +
      (bare ? ' (там, де числа не видно, пишемо 1)' : '') + '.' });
    steps.push({ say: 'Рахуємо в дужках: ' + T.map(function(t,i){ var k = t.k == null ? 1 : t.k;
      return (i ? ' ' + t.sg + ' ' : (t.sg === MIN ? MIN : '')) + k; }).join('') + ' = ' + K + '. Відповідь: ' + fin + '.' });
  }

  box.appendChild(svgW);
  box.appendChild(top);
  lines.forEach(function(l){ box.appendChild(l); });
  var say = asay(box);
  marks.innerHTML = new Array(steps.length + 1).join('<i class="hide"></i>');
  box.appendChild(marks);

  var drawn = 0;
  function arcs(n, anim){
    var g = $('g', svgW), svg = $('svg', svgW);
    g.innerHTML = '';
    var br = box.getBoundingClientRect();
    if(!br.width || !box.offsetWidth) return;
    var k = br.width / box.offsetWidth || 1;           /* слайд масштабує fit() через transform */
    svg.setAttribute('viewBox','0 0 ' + box.offsetWidth + ' ' + box.offsetHeight);
    svg.style.width = box.offsetWidth + 'px'; svg.style.height = box.offsetHeight + 'px';
    function c(e){ var r = e.getBoundingClientRect(); return { x: (r.left - br.left + r.width / 2) / k, t: (r.top - br.top) / k, b: (r.bottom - br.top) / k }; }
    var html = '';
    if(polyM){
      var m = T.length;
      for(var q = 0; q < n; q++){
        var ia = Math.floor(q / m), jb = q % m, pa = c(aAnch[ia]), pb = c(anchors[jb]), up = ia % 2 === 0;
        var hh = Math.max(16, (pa.b - pa.t) * .7) * (1 + jb * .45);
        var yy = up ? Math.min(pa.t, pb.t) + 2 : Math.max(pa.b, pb.b) - 2, ctl = up ? yy - hh : yy + hh, ap = up ? yy - hh * .75 : yy + hh * .75;
        html += '<path class="rb-a' + (ia % 2 ? ' dn' : '') + (anim && q === n - 1 ? ' go' : '') + '" d="M ' + pa.x.toFixed(1) + ' ' + yy.toFixed(1) +
          ' C ' + pa.x.toFixed(1) + ' ' + ctl.toFixed(1) + ', ' + pb.x.toFixed(1) + ' ' + ctl.toFixed(1) + ', ' + pb.x.toFixed(1) + ' ' + yy.toFixed(1) + '"></path>' +
          '<text class="rb-n" x="' + ((pa.x + pb.x) / 2).toFixed(1) + '" y="' + ap.toFixed(1) + '">' + (q + 1) + '</text>';
      }
    } else if(!collect){
      var a = c(mEl), lift = Math.max(18, (a.b - a.t) * .9);
      for(var i = 0; i < n; i++){
        var b = c(anchors[i]), y = Math.min(a.t, b.t) + 2, h = lift * (1 + i * .3);
        html += '<path class="rb-a' + (anim && i === n - 1 ? ' go' : '') + '" d="M ' + a.x.toFixed(1) + ' ' + y.toFixed(1) +
          ' C ' + a.x.toFixed(1) + ' ' + (y - h).toFixed(1) + ', ' + b.x.toFixed(1) + ' ' + (y - h).toFixed(1) + ', ' +
          b.x.toFixed(1) + ' ' + y.toFixed(1) + '"></path>';
      }
    } else if(n){
      /* вершина — над серединою виразу: кожна буква піднімається туди своєю дугою */
      var f0 = c(anchors[0]), fN = c(anchors[anchors.length - 1]);
      var tr = top.getBoundingClientRect(), ax = (f0.x + fN.x) / 2, ay = (tr.top - br.top) / k + 4;
      var R = Math.max(9, (f0.b - f0.t) * .42);
      var cy = ay + R;
      for(var j = 0; j < n; j++){
        var p = c(anchors[j]), y0 = p.t + 2;
        /* дуга закінчується на краю кружка, з боку своєї букви */
        var dx = p.x - ax, dy = y0 - cy, L = Math.sqrt(dx * dx + dy * dy) || 1;
        var ex = ax + dx / L * R, ey = cy + dy / L * R;
        html += '<path class="rb-a' + (anim && j === n - 1 ? ' go' : '') + '" d="M ' + p.x.toFixed(1) + ' ' + y0.toFixed(1) +
          ' C ' + p.x.toFixed(1) + ' ' + ((y0 + cy) / 2).toFixed(1) + ', ' + ex.toFixed(1) + ' ' + (ey + (y0 - ey) * .35).toFixed(1) + ', ' +
          ex.toFixed(1) + ' ' + ey.toFixed(1) + '"></path>';
      }
      html += '<circle class="rb-dot" cx="' + ax.toFixed(1) + '" cy="' + (ay + R).toFixed(1) + '" r="' + R.toFixed(1) + '"></circle>' +
        '<text class="rb-dl" x="' + ax.toFixed(1) + '" y="' + (ay + R).toFixed(1) + '">' + V + '</text>';
    }
    g.innerHTML = html;
  }

  box.__at = -1;
  box.__paint = function(force){
    var st = 0;
    $$('i.hide', marks).forEach(function(x){ if(x.classList.contains('on')) st++; });
    if(st === box.__at && !force){ if(st && box.offsetWidth && box.__drawn !== st){ box.__drawn = st; arcs(drawn, false); } return; }
    var fwd = st > box.__at;
    box.__at = st;
    var nArc = 0;
    if(polyM){
      nArc = Math.min(st, NP);
      $$('.rb-g', lines[0]).forEach(function(g,i){ g.classList.toggle('on', i < nArc); });
      lines[0].classList.toggle('on', st > 0);
      $$('.rb-g', lines[1]).forEach(function(g){ g.classList.toggle('on', st > NP); });
      lines[1].classList.toggle('on', st > NP);
      if(lines[2]) lines[2].classList.toggle('on', st > NP + 1);
      var mA = Math.ceil(nArc / T.length);
      aAnch.forEach(function(e,i){ e.classList.toggle('hit', i < mA); });
      anchors.forEach(function(e,i){ e.classList.toggle('hit', nArc > 0 && (nArc >= T.length || i < nArc)); });
    } else if(monoM){
      nArc = Math.min(st, T.length);
      $$('.rb-g', lines[0]).forEach(function(g,i){ g.classList.toggle('on', i < nArc); });
      lines[0].classList.toggle('on', st > 0);
      $$('.rb-g', lines[1]).forEach(function(g,i){ g.classList.toggle('on', i < st - T.length); });
      lines[1].classList.toggle('on', st > T.length);
      anchors.forEach(function(e,i){ e.classList.toggle('hit', i < nArc); });
      mEl.classList.toggle('hit', nArc > 0);
    } else if(!collect){
      nArc = Math.min(st, T.length);
      $$('.rb-g', lines[0]).forEach(function(g,i){ g.classList.toggle('on', i < nArc); });
      lines[0].classList.toggle('on', st > 0);
      for(var q = 1; q < lines.length; q++) lines[q].classList.toggle('on', st >= T.length + q);
      anchors.forEach(function(e,i){ e.classList.toggle('hit', i < nArc); });
      mEl.classList.toggle('hit', nArc > 0);
    } else {
      nArc = Math.min(st, T.length);
      lines[0].classList.toggle('on', st >= T.length + 1);
      lines[1].classList.toggle('on', st >= T.length + 2);
      anchors.forEach(function(e,i){ e.classList.toggle('hit', i < nArc); });
    }
    var last = null;
    lines.forEach(function(l){ l.classList.remove('now'); if(l.classList.contains('on')) last = l; });
    if(last) last.classList.add('now');
    say.textContent = st === 0
      ? (polyM ? 'Многочлен на многочлен: КОЖЕН член першої дужки множимо на КОЖЕН член другої — ' + PA.length + ' · ' + T.length + ' = ' + NP + ' добутки.' :
         monoM ? 'Одночлен ' + (MM.sg < 0 ? MIN : '') + MM.ab + ' має помножитися на КОЖНИЙ член многочлена в дужках.' :
         collect ? 'Що спільного в доданках? Дивимось на букви.' :
         'Множник ' + fmt(M) + ' стоїть ' + (right ? 'після дужок' : 'перед дужками') + '. Він має дістатися до КОЖНОГО доданка в дужках.')
      : steps[st - 1].say;
    fit();
    drawn = nArc;
    box.__drawn = box.offsetWidth ? st : -1;
    arcs(nArc, fwd && !force);
  };
  on(W,'resize',function(){ if(box.__at > 0) setTimeout(function(){ arcs(drawn, false); }, 160); });
  box.__paint();
});

/* ─────────────────────────────────────────────────────────────────────
   C43 · .sepia — один піксель проходить через формули фільтра, кроки — пробілом
     <div class="sepia" data-rgb="230,200,150"></div>
     Ліворуч піксель «до»: квадратик кольору й три стовпчики R, G, B із
     числами. Посередині три формули. Кожен крок рахує один новий канал:
     у формулу підставляються числа, праворуч виростає стовпчик. Що вилізло
     за 255, стирчить над лінією — останній крок його обрізає (np.clip,
     далі .astype(np.uint8) відкидає дробову частину) і фарбує квадратик
     «після». Учень бачить: фільтр — арифметика над трьома числами, та
     сама для кожного пікселя.
     data-m="0.393,0.769,0.189,…" — інші 9 коефіцієнтів (типово — сепія).
   ───────────────────────────────────────────────────────────────────── */
$$('.sepia').forEach(function(box){
  function nums(s){ return (s || '').split(/[,\s]+/).filter(Boolean).map(Number).filter(function(x){ return !isNaN(x); }); }
  var P = nums(box.dataset.rgb); if(P.length !== 3) return;
  var M = nums(box.dataset.m); if(M.length !== 9) M = [.393,.769,.189,.349,.686,.168,.272,.534,.131];
  var NM = ['R','G','B'];
  var RAW = [0,1,2].map(function(k){ return M[3*k]*P[0] + M[3*k+1]*P[1] + M[3*k+2]*P[2]; });
  var OUT = RAW.map(function(v){ return Math.max(0, Math.min(255, Math.floor(v))); });
  var TOP = Math.max(255, Math.max.apply(null, RAW)) * 1.06;
  function dec(v){ return String(Math.round(v*10)/10).replace('.', ','); }
  function rgb(a){ return 'rgb(' + a.join(',') + ')'; }
  function h(v){ return (v/TOP*100) + '%'; }

  box.textContent = '';
  var wrap = el('div','sp-w'); box.appendChild(wrap);
  function part(cap){
    var p = el('div','sp-p'), sw = el('div','sp-sw'), bs = el('div','sp-bs'), bars = [];
    p.appendChild(el('p','sp-cap', cap)); p.appendChild(sw); p.appendChild(bs);
    NM.forEach(function(n, k){
      var c = el('div','sp-c sp-' + n), b = el('div','sp-b');
      b.innerHTML = '<b></b>'; c.appendChild(b); c.appendChild(el('i', '', n)); bs.appendChild(c); bars.push(b);
    });
    return {p:p, sw:sw, bs:bs, bars:bars};
  }
  var A = part('до'), B = part('після'), F = el('div','sp-f'), rows = [];
  var lim = el('div','sp-lim', '<i>255</i>'); lim.style.bottom = h(255); B.bs.appendChild(lim);
  NM.forEach(function(n, k){
    var r = el('div','sp-r');
    r.innerHTML = '<span class="g">' + n + '′ = ' + dec(M[3*k]) + '·R + ' + dec(M[3*k+1]) + '·G + ' + dec(M[3*k+2]) + '·B</span>' +
      '<span class="n">= ' + dec(M[3*k]) + '·' + P[0] + ' + ' + dec(M[3*k+1]) + '·' + P[1] + ' + ' + dec(M[3*k+2]) + '·' + P[2] +
      ' = <b>' + dec(RAW[k]) + '</b></span>';
    F.appendChild(r); rows.push(r);
  });
  wrap.appendChild(A.p); wrap.appendChild(F); wrap.appendChild(B.p);
  A.sw.style.background = rgb(P);
  A.bars.forEach(function(b, k){ b.style.height = h(P[k]); $('b', b).textContent = P[k]; });
  var say = asay(box);

  var marks = el('div','hmk');
  marks.innerHTML = new Array(5).join('<i class="hide"></i>');
  box.appendChild(marks);

  box.__at = -1;
  box.__paint = function(){
    var n = 0;
    $$('i.hide', marks).forEach(function(i){ if(i.classList.contains('on')) n++; });
    if(n === box.__at) return;
    box.__at = n;
    var cut = n >= 4;
    rows.forEach(function(r, k){ r.classList.toggle('on', k < n); r.classList.toggle('now', k === n - 1 && !cut); });
    B.bars.forEach(function(b, k){
      var open = k < n, v = cut ? OUT[k] : RAW[k];
      b.style.height = open ? h(v) : '0';
      b.classList.toggle('over', open && !cut && RAW[k] > 255);
      $('b', b).textContent = !open ? '' : cut ? (RAW[k] > 255 ? dec(RAW[k]) + ' → ' : '') + OUT[k] : dec(RAW[k]);
    });
    lim.classList.toggle('on', n >= 1);
    B.sw.style.background = cut ? rgb(OUT) : '';
    B.sw.classList.toggle('on', cut);
    var over = RAW.some(function(v){ return v > 255; });
    say.textContent = n === 0 ? 'Піксель (' + P.join(', ') + '). Фільтр не бачить картинки — лише ці три числа.'
      : !cut ? NM[n-1] + '′ = ' + dec(RAW[n-1]) + (RAW[n-1] > 255 ? ' — більше за 255! Такої яскравості в пікселі не буває.' : '.')
      : (over ? 'np.clip: що вище за 255, обрізаємо до 255. ' : '') + 'Дробову частину відкидаємо — новий піксель (' + OUT.join(', ') + '). Те саме — з кожним пікселем фото.';
    fit();
  };
  box.__paint();
});

/* ─────────────────────────────────────────────────────────────────────
   C44 · .poster — постеризація: 256 відтінків злипаються в сходинки, кроки — пробілом
     <div class="poster" data-step="32" data-v="200"></div>
     Дві смуги 0…255: «було» — плавний перехід, «стало» — спершу така сама.
     1) шкалу ріжуть на шматки по step;  2) кожен шматок у «стало» стає
     одним кольором — своїм початком;  3) на «було» — число v і v // step;
     4) на «стало» — куди воно впало: v // step · step. Учень бачить, звідки
     «плакатні» плями: сусідні яскравості потрапляють на одну сходинку.
   ───────────────────────────────────────────────────────────────────── */
$$('.poster').forEach(function(box){
  var S = parseInt(box.dataset.step, 10) || 32, V = parseInt(box.dataset.v, 10);
  if(S < 2 || S > 128) return;
  if(isNaN(V)) V = 200;
  var K = Math.ceil(256 / S), q = Math.floor(V / S), NV = q * S;
  function pct(v){ return (v/256*100) + '%'; }
  function gray(v){ return 'rgb(' + v + ',' + v + ',' + v + ')'; }

  box.textContent = '';
  function strip(cap){
    var w = el('div','ps-s'), st = el('div','ps-st');
    w.appendChild(el('p','ps-cap', cap)); w.appendChild(st); box.appendChild(w);
    return st;
  }
  var top = strip('було: 256 відтінків'), bot = strip('стало: <b>' + K + '</b> відтінків');
  var bands = [], lines = [];
  for(var k = 0; k < K; k++){
    var b = el('div','ps-b'); b.style.left = pct(k*S); b.style.width = pct(Math.min(S, 256 - k*S));
    b.style.background = gray(k*S); b.style.color = k*S > 120 ? '#111' : '#eee';
    if(S >= 16) b.textContent = k*S;
    bot.appendChild(b); bands.push(b);
  }
  [top, bot].forEach(function(st){
    for(var k = 1; k < K; k++){ var l = el('div','ps-l'); l.style.left = pct(k*S); st.appendChild(l); lines.push(l); }
  });
  var ax = el('div','ps-ax'); top.parentNode.insertBefore(ax, top.nextSibling);
  for(var k2 = 0; k2 <= K; k2 += (K > 8 ? 2 : 1)){
    var s = el('span'); s.textContent = Math.min(k2*S, 256); s.style.left = pct(Math.min(k2*S, 256)); ax.appendChild(s);
  }
  var mA = el('div','ps-m', '<i>' + V + '</i>'); mA.style.left = pct(V + .5); top.appendChild(mA);
  var mB = el('div','ps-m', '<i>' + NV + '</i>'); mB.style.left = pct(NV + .5); bot.appendChild(mB);
  var fm = el('p','ps-f'); box.appendChild(fm);
  var say = asay(box);

  var marks = el('div','hmk');
  marks.innerHTML = new Array(5).join('<i class="hide"></i>');
  box.appendChild(marks);

  box.__at = -1;
  box.__paint = function(){
    var n = 0;
    $$('i.hide', marks).forEach(function(i){ if(i.classList.contains('on')) n++; });
    if(n === box.__at) return;
    box.__at = n;
    lines.forEach(function(l){ l.classList.toggle('on', n >= 1); });
    bands.forEach(function(b, k){ b.classList.toggle('on', n >= 2); b.classList.toggle('now', n >= 3 && k === q); });
    mA.classList.toggle('on', n >= 3); mB.classList.toggle('on', n >= 4);
    fm.innerHTML = n < 3 ? '' : V + ' // ' + S + ' = <b>' + q + '</b>' + (n >= 4 ? '  →  ' + q + ' · ' + S + ' = <b>' + NV + '</b>' : '');
    say.textContent = n === 0 ? 'Плавний перехід від чорного до білого — 256 різних яскравостей.'
      : n === 1 ? 'Ріжемо шкалу на шматки по ' + S + ': 256 / ' + S + ' = ' + K + ' сходинок.'
      : n === 2 ? 'Кожен шматок фарбуємо одним кольором — його початком. Замість 256 відтінків лишилось ' + K + '.'
      : n === 3 ? 'Беремо піксель ' + V + '. // — ділення без остачі: ' + q + ' повних сходинок до нього.'
      : V + ' → ' + NV + '. І ' + NV + ', і ' + (NV + S - 1) + ' — усі падають на ту саму сходинку: сусіди злипаються в пляму.';
    fit();
  };
  box.__paint();
});

/* ─────────────────────────────────────────────────────────────────────
   C45 · .srch — пошуковий запит: слова із запиту світяться в сторінках
     <div class="srch" data-queries='птахи|птахи України|"птахи України"|птахи України -зоопарк'
          data-pages="Назва::текст сторінки|Назва::текст|Назва::текст"></div>
     Пробіл — наступний запит у рядку пошуку. У міністорінках світяться
     слова із запиту (ціле слово, без урахування регістру), сторінки
     перешиковуються: більше збігів — лівіше. "фраза в лапках" — потрібні
     ці слова поруч і в цьому порядку; -слово — сторінку з цим словом не
     показуємо. Останній крок — висновок. data-says="…|…" — свої підписи
     до кроків (перший — до порожнього рядка).
   ───────────────────────────────────────────────────────────────────── */
$$('.srch').forEach(function(box){
  var WORD = /[A-Za-zА-Яа-яІіЇїЄєҐґ0-9ʼ'’]+/g;
  function low(s){ return String(s).toLowerCase().replace(/['’]/g, 'ʼ'); }
  var queries = String(box.dataset.queries || 'птахи|птахи України').split('|');
  var says = box.dataset.says ? String(box.dataset.says).split('|') : [];
  var pages = String(box.dataset.pages || '').split('|').map(function(raw, i){
    var cut = raw.indexOf('::');
    return { i: i, title: cut < 0 ? 'Сторінка ' + (i + 1) : raw.slice(0, cut), text: cut < 0 ? raw : raw.slice(cut + 2) };
  });
  box.textContent = '';

  var bar = el('div','sr-bar');
  var lab = el('span','sr-lab'); lab.textContent = 'Пошук';
  var qEl = el('span','sr-q'), nEl = el('span','sr-n');
  bar.appendChild(lab); bar.appendChild(qEl); bar.appendChild(nEl);
  var row = el('div','sr-row');
  box.appendChild(bar); box.appendChild(row);

  /* текст картки — по слову в <span>, щоб підсвітка не міняла висоту */
  function fill(host, text, words){
    var last = 0, m;
    WORD.lastIndex = 0;
    while((m = WORD.exec(text))){
      if(m.index > last) host.appendChild(D.createTextNode(text.slice(last, m.index)));
      var w = el('span','sr-w'); w.textContent = m[0];
      host.appendChild(w); words.push({ el: w, w: low(m[0]) });
      last = m.index + m[0].length;
    }
    if(last < text.length) host.appendChild(D.createTextNode(text.slice(last)));
  }
  pages.forEach(function(p){
    p.card = el('div','sr-p'); p.words = [];
    var h = el('h4'), t = el('p');
    fill(h, p.title, p.words);
    p.split = p.words.length;                 /* межа заголовок | текст: фраза через неї не тягнеться */
    fill(t, p.text, p.words);
    p.badge = el('span','sr-b');
    p.card.appendChild(h); p.card.appendChild(t); p.card.appendChild(p.badge);
    row.appendChild(p.card);
  });

  /* запит → слова, фрази в лапках, слова з дефісом */
  function parse(q){
    var out = { plus: [], phr: [], neg: [] };
    String(q).replace(/"([^"]*)"|«([^»]*)»|(-?)([^\s"«»]+)/g, function(all, a, b, minus, w){
      if(a != null || b != null){
        var ws = low(a != null ? a : b).match(WORD) || [];
        if(ws.length) out.phr.push(ws);
      } else {
        var one = (low(w).match(WORD) || [])[0];
        if(one) (minus ? out.neg : out.plus).push(one);
      }
      return all;
    });
    return out;
  }
  function showQuery(q){
    qEl.textContent = '';
    String(q).split(/(\s+)/).forEach(function(part){
      if(!part) return;
      var s = el('span', part.charAt(0) === '-' ? 'neg' : /["«»]/.test(part) ? 'quo' : '');
      s.textContent = part; qEl.appendChild(s);
    });
  }
  function score(p, Q){
    var hit = [], ban = [], seen = {}, k, j, ok;
    p.words.forEach(function(x, idx){
      if(Q.neg.indexOf(x.w) >= 0) ban.push(idx);
      if(Q.plus.indexOf(x.w) >= 0){ hit.push(idx); seen[x.w] = 1; }
    });
    var phrOk = true;
    Q.phr.forEach(function(ws){
      var found = false;
      for(k = 0; k + ws.length <= p.words.length; k++){
        if(k < p.split && k + ws.length > p.split) continue;
        ok = true;
        for(j = 0; j < ws.length; j++) if(p.words[k + j].w !== ws[j]){ ok = false; break; }
        if(ok){ found = true; for(j = 0; j < ws.length; j++) hit.push(k + j); }
      }
      if(!found) phrOk = false;
    });
    var kinds = Object.keys(seen).length + (phrOk ? Q.phr.length : 0);
    var need = Q.plus.length + Q.phr.length;
    return { hit: hit, ban: ban, kinds: kinds, n: hit.length,
             off: ban.length > 0 || !phrOk || (need > 0 && hit.length === 0),
             why: ban.length ? 'є слово після дефіса' : !phrOk ? 'немає такої фрази' : 'жодного слова' };
  }

  var say = asay(box);
  var marks = el('div','hmk');
  marks.innerHTML = new Array(queries.length + 2).join('<i class="hide"></i>');
  box.appendChild(marks);
  box.__at = -1;
  box.__paint = function(){
    var st = 0;
    $$('i.hide', marks).forEach(function(x){ if(x.classList.contains('on')) st++; });
    if(st === box.__at) return;
    box.__at = st;
    var qi = Math.min(st, queries.length) - 1;           /* −1 — рядок пошуку ще порожній */
    var q = qi < 0 ? '' : queries[qi], Q = parse(q), found = 0;
    showQuery(q);
    var was = pages.map(function(p){ return p.card.offsetLeft; });
    pages.forEach(function(p){
      p.r = qi < 0 ? { hit: [], ban: [], kinds: 0, n: 0, off: false } : score(p, Q);
      p.words.forEach(function(x, idx){
        x.el.classList.toggle('hit', p.r.hit.indexOf(idx) >= 0 && p.r.ban.indexOf(idx) < 0);
        x.el.classList.toggle('ban', p.r.ban.indexOf(idx) >= 0);
      });
      p.card.classList.toggle('off', p.r.off);
      if(!p.r.off && qi >= 0) found++;
      p.badge.textContent = qi < 0 ? '' : p.r.off ? 'не показано: ' + p.r.why : 'збігів: ' + p.r.n;
    });
    var order = pages.slice().sort(function(a, b){
      return (a.r.off - b.r.off) || (b.r.kinds - a.r.kinds) || (b.r.n - a.r.n) || (a.i - b.i);
    });
    order.forEach(function(p, k){
      p.card.style.order = k;
      p.card.classList.toggle('top', qi >= 0 && k === 0 && !p.r.off);
    });
    nEl.textContent = qi < 0 ? '' : 'знайдено: ' + found + ' із ' + pages.length;
    /* переїзд картки на нове місце: offsetLeft — у пікселях розкладки, масштаб fit() його не чіпає */
    pages.forEach(function(p, k){
      var dx = was[k] - p.card.offsetLeft;
      if(!dx) return;
      p.card.style.transition = 'none';
      p.card.style.transform = 'translateX(' + dx + 'px)';
      void p.card.offsetWidth;
      p.card.style.transition = 'transform .55s cubic-bezier(.2,.8,.2,1),opacity .4s,border-color .3s';
      p.card.style.transform = '';
    });
    var auto;
    if(qi < 0) auto = 'Пошукова система не «розуміє питання». Вона шукає слова із запиту в текстах сторінок. Який запит напишемо?';
    else if(st > queries.length) auto = 'Ключові слова — це слова, які мають стояти в тексті потрібної сторінки. Що точніший запит, то менше зайвого.';
    else if(Q.neg.length) auto = 'Дефіс перед словом: сторінку, де є «' + Q.neg.join('», «') + '», не показувати.';
    else if(Q.phr.length) auto = 'Лапки: шукати саме цю фразу — слова поруч і в такому порядку.';
    else if(Q.plus.length > 1) auto = 'Кілька ключових слів: вище та сторінка, де є всі слова із запиту.';
    else auto = 'Одне слово — підходить майже все: знайдено ' + found + ' із ' + pages.length + '. Запит занадто широкий.';
    say.textContent = says[Math.min(st, queries.length + 1)] || auto;
    fit();
  };
  box.__paint();
});

/* ─────────────────────────────────────────────────────────────────────
   C48 · .pult — пульт фільтра: живе фото з повзунками (не кроки, а руки)
     <div class="pult"><img src="data:image/jpeg;base64,…" alt=""></div>
     <div class="pult" data-targets="100,1,0,0|0,64,0,1"><img …></div>
     Повзунки: яскравість (−100…100), сепія (0…100 %), сходинки (крок 1, 16,
     32, 64, 128), кнопка «негатив». Порядок дій завжди той самий:
     яскравість → сепія → негатив → сходинки. Під фото — числа ОДНОГО пікселя
     «було → стало» (клік по фото обирає інший): учень бачить, що фільтр —
     та сама арифметика для кожного пікселя.
     data-targets — режим «вгадай рецепт»: поруч фото-ціль і лічильник
     схожості; рецепт цілі — «сепія,крок,яскравість,негатив», кілька цілей
     через «|». Схожість 100 % лише коли всі числа збіглися.
     Без <img> малюється проста сцена (небо, сонце, пагорб) — щоб компонент
     жив у шаблоні без мережі. «Своє фото» — файл з компʼютера, нікуди не
     вантажиться. data-px="0.5,0.6" — де стоїть піксель-зразок (частки).
   ───────────────────────────────────────────────────────────────────── */
$$('.pult').forEach(function(box){
  var PW = 320, PH = 240, STEPS = [1, 16, 32, 64, 128];
  var img = box.querySelector('img');
  function recipe(raw){
    var a = String(raw).split(',').map(function(x){ return parseInt(x, 10) || 0; });
    return { s: Math.max(0, Math.min(100, a[0])), k: STEPS.indexOf(a[1]) < 0 ? 1 : a[1],
             b: Math.max(-100, Math.min(100, a[2])), n: a[3] ? 1 : 0 };
  }
  var goals = box.dataset.targets ? String(box.dataset.targets).split('|').map(recipe) : [];
  var game = goals.length > 0, gi = 0;
  var R = { s: 0, k: 1, b: 0, n: 0 };
  var at = String(box.dataset.px || '0.5,0.6').split(',').map(parseFloat);
  if(!(at[0] >= 0 && at[0] <= 1)) at[0] = .5;
  if(!(at[1] >= 0 && at[1] <= 1)) at[1] = .6;

  box.textContent = '';
  if(img) box.appendChild(img);
  if(game) box.classList.add('game');
  function view(cap, cls){
    var f = el('figure','pu-f' + (cls ? ' ' + cls : '')), c = el('canvas','pu-c');
    c.width = PW; c.height = PH;
    f.appendChild(c); f.appendChild(el('figcaption', '', cap));
    views.appendChild(f);
    return c;
  }
  var views = el('div','pu-v'); box.appendChild(views);
  var cv = view(game ? 'ваше фото' : 'клацніть по фото — інший піксель'), cx = cv.getContext('2d');
  var gv = game ? view('ціль', 'pu-goal') : null, gx = gv ? gv.getContext('2d') : null;
  var panel = el('div','pu-p'); box.appendChild(panel);

  function slider(label, min, max, step, val){
    var r = el('label','pu-r'), s = el('input','pu-s'), n = el('b','pu-n');
    s.type = 'range'; s.min = min; s.max = max; s.step = step; s.value = val;
    r.appendChild(el('span','pu-l', label)); r.appendChild(s); r.appendChild(n);
    panel.appendChild(r);
    on(s,'input', read);
    on(s,'change', function(){ read(); s.blur(); });   /* інакше пробіл і стрілки лишаються в повзунка */
    return { s: s, n: n };
  }
  var sB = slider('яскравість', -100, 100, 10, 0);
  var sS = slider('сепія', 0, 100, 10, 0);
  var sK = slider('сходинки', 0, STEPS.length - 1, 1, 0);
  var row = arow(panel);
  var bN = abtn(row, 'негатив', '', function(){ R.n = R.n ? 0 : 1; paint(); });
  abtn(row, 'скинути', 'q', function(){ set({ s: 0, k: 1, b: 0, n: 0 }); });
  var file = el('input'); file.type = 'file'; file.accept = 'image/*'; file.style.display = 'none';
  panel.appendChild(file);
  abtn(row, 'своє фото', 'q', function(){ file.click(); });
  var gBtns = [];
  if(goals.length > 1) goals.forEach(function(g, i){
    gBtns.push(abtn(row, 'ціль ' + (i + 1), '', function(){ gi = i; set({ s: 0, k: 1, b: 0, n: 0 }); }));
  });
  var px = el('p','pu-px'); panel.appendChild(px);
  var rc = el('p','pu-rc'); panel.appendChild(rc);
  var meter = null, mBar = null, mTxt = null;
  if(game){
    meter = el('div','pu-m'); mBar = el('i'); mTxt = el('b');
    meter.appendChild(mBar); meter.appendChild(mTxt); panel.appendChild(meter);
  }
  var say = game ? asay(panel) : null;   /* у пульті підказку каже рядок «рецепт» */
  on(box,'click', function(e){ e.stopPropagation(); });   /* клік по пульту — не «наступний слайд» */

  var orig = null, mine = cx.createImageData(PW, PH), goal = gx ? gx.createImageData(PW, PH) : null;

  /* Запасна сцена: небо, сонце, пагорб, будиночок, доріжка. */
  function scene(){
    var g = cx.createLinearGradient(0, 0, 0, PH * .65);
    g.addColorStop(0, 'rgb(110,160,220)'); g.addColorStop(1, 'rgb(170,205,240)');
    cx.fillStyle = g; cx.fillRect(0, 0, PW, PH);
    cx.fillStyle = 'rgb(250,220,120)'; cx.beginPath(); cx.arc(PW * .78, PH * .19, PH * .1, 0, 6.2832); cx.fill();
    cx.fillStyle = 'rgb(70,140,60)'; cx.beginPath(); cx.moveTo(0, PH * .66);
    for(var x = 0; x <= PW; x += 8) cx.lineTo(x, PH * .63 + PH * .06 * Math.sin(x / 40));
    cx.lineTo(PW, PH); cx.lineTo(0, PH); cx.fill();
    cx.fillStyle = 'rgb(200,60,50)'; cx.fillRect(PW * .14, PH * .48, PW * .25, PH * .23);
    cx.fillStyle = 'rgb(110,60,40)'; cx.beginPath(); cx.moveTo(PW * .1, PH * .48); cx.lineTo(PW * .265, PH * .34);
    cx.lineTo(PW * .43, PH * .48); cx.fill();
    cx.fillStyle = 'rgb(230,200,150)'; cx.beginPath(); cx.moveTo(PW * .48, PH * .75); cx.lineTo(PW * .56, PH * .75);
    cx.lineTo(PW * .7, PH); cx.lineTo(PW * .34, PH); cx.fill();
  }
  /* Фото вписуємо з обрізанням до 4:3 — пропорції не псуємо. */
  function take(im){
    var w = im.naturalWidth || im.width, h = im.naturalHeight || im.height;
    if(!w || !h) return false;
    var k = Math.max(PW / w, PH / h), dw = w * k, dh = h * k;
    cx.drawImage(im, (PW - dw) / 2, (PH - dh) / 2, dw, dh);
    return true;
  }
  function grab(){
    try{ orig = cx.getImageData(0, 0, PW, PH).data; }
    catch(e){ scene(); orig = cx.getImageData(0, 0, PW, PH).data; }
  }
  function one(r, g, b, Q){
    var p = Q.s / 100, K = Q.k;
    r += Q.b; g += Q.b; b += Q.b;
    r = r < 0 ? 0 : r > 255 ? 255 : r; g = g < 0 ? 0 : g > 255 ? 255 : g; b = b < 0 ? 0 : b > 255 ? 255 : b;
    if(p){
      var sr = .393 * r + .769 * g + .189 * b, sg = .349 * r + .686 * g + .168 * b, sb = .272 * r + .534 * g + .131 * b;
      r += ((sr > 255 ? 255 : sr) - r) * p; g += ((sg > 255 ? 255 : sg) - g) * p; b += ((sb > 255 ? 255 : sb) - b) * p;
    }
    r = Math.floor(r); g = Math.floor(g); b = Math.floor(b);   /* як .sepia і astype(uint8): дріб відкидаємо */
    if(Q.n){ r = 255 - r; g = 255 - g; b = 255 - b; }
    if(K > 1){ r = Math.floor(r / K) * K; g = Math.floor(g / K) * K; b = Math.floor(b / K) * K; }
    return [r, g, b];
  }
  function run(out, Q){
    for(var i = 0; i < orig.length; i += 4){
      var c = one(orig[i], orig[i + 1], orig[i + 2], Q);
      out[i] = c[0]; out[i + 1] = c[1]; out[i + 2] = c[2]; out[i + 3] = 255;
    }
  }
  function words(Q){
    var a = [];
    if(Q.b) a.push('яскравість ' + (Q.b > 0 ? '+' : '−') + Math.abs(Q.b));
    if(Q.s) a.push('сепія ' + Q.s + ' %');
    if(Q.n) a.push('негатив');
    if(Q.k > 1) a.push('сходинки по ' + Q.k);
    return a.length ? a.join(' → ') : 'нічого не змінено';
  }
  function sw(c){ return '<i class="pu-sw" style="background:rgb(' + c.join(',') + ')"></i>(' + c.join(', ') + ')'; }

  function read(){
    R.b = parseInt(sB.s.value, 10) || 0; R.s = parseInt(sS.s.value, 10) || 0;
    R.k = STEPS[parseInt(sK.s.value, 10) || 0];
    paint();
  }
  function set(Q){
    R = { s: Q.s, k: Q.k, b: Q.b, n: Q.n };
    sB.s.value = R.b; sS.s.value = R.s; sK.s.value = STEPS.indexOf(R.k);
    paint();
  }
  function paint(){
    if(!orig) return;
    sB.n.textContent = (R.b > 0 ? '+' : R.b < 0 ? '−' : '') + Math.abs(R.b);
    sS.n.textContent = R.s + ' %';
    sK.n.textContent = R.k === 1 ? '256 відтінків' : 'по ' + R.k + ' · ' + (256 / R.k) + ' відт.';
    bN.setAttribute('aria-pressed', R.n ? 'true' : 'false');
    gBtns.forEach(function(b, i){ b.setAttribute('aria-pressed', i === gi ? 'true' : 'false'); });
    run(mine.data, R);
    cx.putImageData(mine, 0, 0);
    var X = Math.min(PW - 1, Math.round(at[0] * (PW - 1))), Y = Math.min(PH - 1, Math.round(at[1] * (PH - 1))), o = (Y * PW + X) * 4;
    var was = [orig[o], orig[o + 1], orig[o + 2]], now = [mine.data[o], mine.data[o + 1], mine.data[o + 2]];
    cx.lineWidth = 3; cx.strokeStyle = '#000'; cx.beginPath(); cx.arc(X, Y, 7, 0, 6.2832); cx.stroke();
    cx.lineWidth = 1.5; cx.strokeStyle = '#fff'; cx.beginPath(); cx.arc(X, Y, 7, 0, 6.2832); cx.stroke();
    px.innerHTML = 'піксель: ' + sw(was) + ' → ' + sw(now);
    rc.innerHTML = 'рецепт: <b>' + words(R) + '</b>';
    if(game){
      run(goal.data, goals[gi]);
      gx.putImageData(goal, 0, 0);
      var d = 0, a = mine.data, t = goal.data;
      for(var i = 0; i < a.length; i += 4) d += Math.abs(a[i] - t[i]) + Math.abs(a[i + 1] - t[i + 1]) + Math.abs(a[i + 2] - t[i + 2]);
      var pc = d === 0 ? 100 : Math.min(99, Math.floor(100 - d / (PW * PH * 3 * 255) * 100));
      mBar.style.width = pc + '%'; mTxt.textContent = 'схожість ' + pc + ' %';
      meter.classList.toggle('ok', pc === 100);
      say.textContent = pc === 100 ? 'Рецепт вгадано: ' + words(R) + '. Фільтр — це набір чисел, а не «магія».'
        : 'Підберіть повзунки так, щоб ваше фото збіглося з ціллю. Порядок дій: яскравість → сепія → негатив → сходинки.';
    }
  }

  on(cv,'click', function(e){
    var r = cv.getBoundingClientRect();
    if(!r.width || !r.height) return;
    at = [Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), Math.max(0, Math.min(1, (e.clientY - r.top) / r.height))];
    paint();
  });
  on(file,'change', function(){
    var f = file.files && file.files[0];
    if(!f || !W.FileReader) return;
    var fr = new FileReader();
    fr.onload = function(){
      var im = new Image();
      im.onload = function(){ cx.fillStyle = '#000'; cx.fillRect(0, 0, PW, PH); if(take(im)){ grab(); paint(); } };
      im.src = fr.result;
    };
    fr.readAsDataURL(f);
  });

  /* Початковий стан — синхронно: сцена або вже розкодоване фото; фото, що ще вантажиться, підмінить сцену. */
  scene();
  if(img && img.complete && img.naturalWidth) take(img);
  else if(img) on(img,'load', function(){ if(take(img)){ grab(); paint(); fit(); } });
  grab(); paint(); fit();
});

/* ─────────────────────────────────────────────────────────────────────
   C49 · .ppt — макет вікна PowerPoint, кроки — пробілом
     <div class="ppt" data-parts="file,tabs,ribbon,thumbs,slide,notes,views"></div>
       Режим «частини» (типовий): пробіл — наступна частина вікна
       підсвічується, отримує номер і підпис. Можна: title (рядок заголовка),
       file, tabs, ribbon, thumbs, slide, notes, status, views, zoom.
     <div class="ppt" data-mode="slides" data-title="Мій котик Мурчик"
          data-sub="презентація учня 5-З класу"
          data-slides="Раціон Мурчика|Розваги Мурчика|Дякуємо за увагу"
          data-move="3>2"></div>
       Режим «слайди»: пробіл 1 — титульний слайд заповнено; далі кожен
       пробіл — «Створити слайд»: на панелі зліва зʼявляється мініатюра,
       в області слайда — звичайний макет (заголовок + текст); останній
       пробіл — мініатюра № 3 перетягується на місце № 2, номери
       перераховуються. data-move не задано — без кроку перетягування.
     <div class="ppt" data-mode="layout" data-layouts="title,obj,two,cmp,cap,only"></div>
       Режим «макет»: «Макет ▾» на вкладці «Основне» підсвічено, кожен
       пробіл — слайд отримує наступний макет; на слайді — контейнери
       штрихом з підписами (для заголовка, для тексту, комбінований — з
       піктограмами вставлення таблиці, діаграми, малюнка, відео).
       Можна: title, obj, two, cmp, cap, only, blank.
     <div class="ppt" data-mode="theme" data-slides="Розваги Мурчика|Раціон Мурчика"></div>
       Режим «тема»: 1 — вкладка «Конструктор», на стрічці колекція тем;
       2 — клацнули тему: тло, шрифти й кольори змінились на ВСІХ слайдах;
       3 — контекстне меню «Застосувати до виділених слайдів»: інша тема
       лише на виділеному слайді № 2; 4 — «Варіанти»: та сама тема, інша
       колірна гама.
     <div class="ppt" data-mode="show" data-slides="Розваги Мурчика|Раціон Мурчика"></div>
       Режим «показ» (05.11.2026, 5-З інф. 20): 1 — вкладка «Слайд-шоу»,
       «З початку» (F5) і «З поточного слайда» (Shift + F5); 2 — показ на весь
       екран; 3 — вказівник у лівому нижньому куті: елементи керування;
       4 ◁ ▷ — слайд 2; 5 ✎ — перо підкреслює заголовок; 6 ▦ — усі слайди
       мініатюрами; 7 ⊕ — масштаб частини слайда; 8 ⋯ — режим доповідача;
       9 — Esc, знову редактор.
     <div class="ppt" data-mode="link" data-slides="Зміст|Розваги Мурчика|Раціон Мурчика"></div>
       Режим «гіперпосилання»: слайд 2 — зміст із назвами слайдів 3 і далі.
       1 — рядок виділено, Вставлення → Гіперпосилання; 2 — вікно: «місцем
       у документі» → «3. Розваги Мурчика»; 3 — рядок став посиланням;
       4 — показ: вказівник над посиланням; 5 — клацнули: слайд 3;
       6 — Вставлення → Фігури → Кнопки дій: «Додому» в правому нижньому куті;
       7 — «Перейти за гіперпосиланням: Слайд… → Зміст»; 8 — показ слайда 3,
       кнопка; 9 — клацнули: знову зміст.
   ───────────────────────────────────────────────────────────────────── */
$$('.ppt').forEach(function(box){
  var mode = /^(slides|layout|theme|show|link)$/.test(box.dataset.mode || '') ? box.dataset.mode : 'parts';
  var title = box.dataset.title || 'Мій котик Мурчик';
  var sub = box.dataset.sub || 'презентація учня 5 класу';
  var extra = box.dataset.slides ? String(box.dataset.slides).split('|')
            : mode === 'link' ? ['Зміст', 'Розваги Мурчика', 'Раціон Мурчика']
            : ['Розваги', 'Раціон', 'Дякуємо за увагу'];
  var mv = String(box.dataset.move || '').match(/^(\d+)\s*>\s*(\d+)$/);
  var PARTS = {
    title:  ['рядок заголовка',              'Угорі — назва файлу й програми: «Презентація1 — PowerPoint».'],
    file:   ['кнопка «Файл»',                'Тут створюють, відкривають і зберігають презентацію.'],
    tabs:   ['вкладки',                      'Основне, Вставлення, Конструктор… Клацнув вкладку — змінилась стрічка під нею.'],
    ribbon: ['стрічка інструментів',         'Кнопки, зібрані в групи. На вкладці «Основне» — «Створити слайд» і «Макет».'],
    thumbs: ['панель перегляду слайдів',     'Мініатюри всіх слайдів по порядку. Тут їх додають, перетягують, вилучають.'],
    slide:  ['область відображення слайда',  'Великим — слайд, який зараз редагуємо.'],
    notes:  ['область нотаток',              'Підказки для доповідача: глядачі їх не бачать.'],
    status: ['рядок стану',                  'Номер слайда й скільки їх усього: «Слайд 1 з 1».'],
    views:  ['кнопки режиму перегляду',      'Звичайний режим, сортувальник слайдів і показ на весь екран.'],
    zoom:   ['масштаб',                      'Повзунок: слайд більший чи менший на екрані, сам слайд не змінюється.']
  };
  var order = mode === 'parts'
    ? String(box.dataset.parts || 'file,tabs,ribbon,thumbs,slide,notes,views').split(',').map(function(s){ return s.trim(); }).filter(function(k){ return PARTS[k]; })
    : [];
  box.textContent = '';
  var win = el('div', 'pp-win'), P = {};
  function part(k, node){ node.dataset.pp = k; P[k] = node; var n = el('span', 'pp-n'); node.appendChild(n); return node; }
  /* рядок заголовка */
  var tb = part('title', el('div', 'pp-title'));
  var fname = el('span', 'pp-fn'); fname.textContent = 'Презентація1 — PowerPoint';
  tb.appendChild(fname);
  var wb = el('span', 'pp-wb'); wb.innerHTML = '<i>─</i><i>▢</i><i>✕</i>'; tb.appendChild(wb);
  win.appendChild(tb);
  /* вкладки з кнопкою «Файл» */
  var tabs = el('div', 'pp-tabs');
  var fb = part('file', el('span', 'pp-file')); fb.insertBefore(D.createTextNode('Файл'), fb.firstChild);
  tabs.appendChild(fb);
  var tl = part('tabs', el('span', 'pp-tl'));
  ['Основне', 'Вставлення', 'Конструктор', 'Переходи', 'Анімація', 'Показ слайдів'].forEach(function(t, i){
    var s = el('span', i ? '' : 'cur'); s.textContent = t; tl.insertBefore(s, tl.lastChild);
  });
  tabs.appendChild(tl); win.appendChild(tabs);
  /* стрічка */
  var rb = part('ribbon', el('div', 'pp-rib'));
  var gSl = el('div', 'pp-g'), newBtn = el('span', 'pp-big'), lay = el('span', 'pp-sm');
  newBtn.innerHTML = '<b>＋</b>Створити слайд'; lay.textContent = 'Макет ▾';
  gSl.appendChild(newBtn); gSl.appendChild(lay);
  var gl = el('small'); gl.textContent = 'Слайди'; gSl.appendChild(gl);
  rb.insertBefore(gSl, rb.firstChild);
  [['Шрифт', '<b>Ж</b> <i>К</i> <u>П</u>'], ['Абзац', '≡ ☰ ⋮']].forEach(function(g){
    var d = el('div', 'pp-g'), c = el('span', 'pp-sm'); c.innerHTML = g[1]; d.appendChild(c);
    var l = el('small'); l.textContent = g[0]; d.appendChild(l); rb.insertBefore(d, rb.lastChild);
  });
  win.appendChild(rb);
  /* режим «тема»: колекція тем і варіанти на вкладці «Конструктор» */
  var TH = [['Office', 0], ['Ретроспектива', 1], ['Іон', 2], ['Сектор', 3], ['Інтеграл', 4]], sws = [], vars = [], ctx = null, gTh = null, gVar = null;
  if(mode === 'theme'){
    gTh = el('div', 'pp-g pp-gt'); var row = el('span', 'pp-sws');
    TH.forEach(function(t){ var w = el('span', 'pp-sw th-' + t[1]); w.innerHTML = '<i>Аа</i>'; w.title = t[0]; row.appendChild(w); sws.push(w); });
    gTh.appendChild(row); var l1 = el('small'); l1.textContent = 'Теми'; gTh.appendChild(l1);
    ctx = el('span', 'pp-ctx'); ctx.innerHTML = 'Застосувати до всіх слайдів<br><b>Застосувати до виділених слайдів</b>'; gTh.appendChild(ctx);
    gVar = el('div', 'pp-g pp-gt'); var row2 = el('span', 'pp-sws');
    for(var vi = 0; vi < 3; vi++){ var w2 = el('span', 'pp-sw pp-vr th-1' + (vi ? ' v' + vi : '')); row2.appendChild(w2); vars.push(w2); }
    gVar.appendChild(row2); var l2 = el('small'); l2.textContent = 'Варіанти'; gVar.appendChild(l2);
    rb.appendChild(gTh); rb.appendChild(gVar);
  }
  /* режими «показ» і «гіперпосилання»: свої групи на стрічці */
  var bStart = null, bCur = null, bLink = null, bFig = null;
  function grp(label, html){
    var g = el('div', 'pp-g pp-gt'), out = [];
    html.forEach(function(h){ var b = el('span', 'pp-big'); b.innerHTML = h; g.appendChild(b); out.push(b); });
    var l = el('small'); l.textContent = label; g.appendChild(l); rb.appendChild(g); return out;
  }
  if(mode === 'show'){
    var bs = grp('Почати показ слайдів', ['<b>▶</b>З початку <i>F5</i>', '<b>▷</b>З поточного слайда <i>Shift + F5</i>']);
    bStart = bs[0]; bCur = bs[1];
  }
  if(mode === 'link'){
    bFig = grp('Ілюстрації', ['<b>◇</b>Фігури ▾'])[0];
    bLink = grp('Посилання', ['<b>⛓</b>Гіперпосилання'])[0];
  }
  if(mode === 'show' || mode === 'link'){
    $$('span', tl).forEach(function(x){ if(x.textContent === 'Показ слайдів') x.textContent = 'Слайд-шоу'; });
  }
  /* тіло: мініатюри + слайд + нотатки */
  var body = el('div', 'pp-body');
  var th = part('thumbs', el('div', 'pp-th'));
  var main = el('div', 'pp-main');
  var sl = part('slide', el('div', 'pp-sl'));
  var slIn = el('div', 'pp-slin'); sl.insertBefore(slIn, sl.firstChild);
  var nt = part('notes', el('div', 'pp-nt')); nt.insertBefore(D.createTextNode('Клацніть, щоб додати нотатки'), nt.firstChild);
  main.appendChild(sl); main.appendChild(nt);
  body.appendChild(th); body.appendChild(main); win.appendChild(body);
  /* рядок стану */
  var stb = part('status', el('div', 'pp-st'));
  var stt = el('span', 'pp-stt'); stb.insertBefore(stt, stb.firstChild);
  var vw = part('views', el('span', 'pp-vw')); vw.insertBefore(D.createTextNode('▭ ▦ ▶'), vw.firstChild);
  var zm = part('zoom', el('span', 'pp-zm')); zm.insertBefore(D.createTextNode('－ ━━●━━ ＋  60%'), zm.firstChild);
  stb.appendChild(vw); stb.appendChild(zm); win.appendChild(stb);
  /* показ на весь екран (поверх вікна) і діалогові вікна */
  var show = null, ss = null, ssIn = null, ink = null, ctl = null, cIc = [], grid = null, more = null, dlg = null;
  if(mode === 'show' || mode === 'link'){
    show = el('div', 'pp-show'); ss = el('div', 'pp-ss'); ssIn = el('div', 'pp-slin');
    ss.appendChild(ssIn); show.appendChild(ss);
    ink = el('div', 'pp-ink'); ss.appendChild(ink);
    ctl = el('div', 'pp-ctl');
    ['◁', '▷', '✎', '▦', '⊕', '⋯'].forEach(function(c){ var i = el('i'); i.textContent = c; ctl.appendChild(i); cIc.push(i); });
    show.appendChild(ctl);
    grid = el('div', 'pp-grid'); show.appendChild(grid);
    more = el('div', 'pp-more'); more.innerHTML = '<b>Режим доповідача</b><br>Параметри екрана<br>Завершити показ'; show.appendChild(more);
    win.appendChild(show);
    dlg = el('div', 'pp-dlg'); win.appendChild(dlg);
  }
  box.appendChild(win);
  var say = asay(box);

  /* слайди: {t: заголовок, s: підзаголовок/текст, kind: 'title'|'body'} */
  function face(node, s, big){
    node.textContent = '';
    node.className = (big ? 'pp-slin ' : 'pp-mi ') + (s.kind === 'title' ? 'k-title' : 'k-body');
    var h = el('div', 'pp-h'), p = el('div', 'pp-p');
    h.textContent = s.t || (big ? 'Клацніть, щоб додати заголовок' : '');
    p.textContent = s.s || (big ? (s.kind === 'title' ? 'Клацніть, щоб додати підзаголовок' : '• Клацніть, щоб додати текст') : '');
    h.classList.toggle('ph', !s.t); p.classList.toggle('ph', !s.s);
    node.appendChild(h); node.appendChild(p);
  }
  var thumbs = [];                       /* DOM-мініатюри, у порядку створення */
  function mkThumb(){
    var w = el('div', 'pp-tw'), num = el('span', 'pp-tn'), mi = el('div', 'pp-mi');
    w.appendChild(num); w.appendChild(mi); th.insertBefore(w, th.lastChild);
    thumbs.push({ w: w, num: num, mi: mi });
  }
  var maxN = (mode === 'slides' || mode === 'theme' || mode === 'show' || mode === 'link') ? 1 + extra.length : 1;
  for(var i = 0; i < maxN; i++) mkThumb();
  th.style.height = 'calc(' + Math.max(4, maxN) + ' * var(--pp-pitch) + var(--pp-pad))';

  /* режим «макет»: контейнери кожного макета */
  var LAY = {
    title: ['Титульний слайд',      'Контейнер для заголовка й контейнер для підзаголовка.', [['h', 'заголовок'], ['t', 'підзаголовок']]],
    obj:   ['Заголовок і обʼєкт',   'Контейнер для заголовка і великий комбінований контейнер.', [['h', 'заголовок'], ['c', '']]],
    two:   ['Два обʼєкти',          'Заголовок і два комбіновані контейнери поруч.', [['h', 'заголовок'], ['c', ''], ['c', '']]],
    cmp:   ['Порівняння',           'Заголовок, два контейнери для тексту і під ними два комбіновані.', [['h', 'заголовок'], ['t', 'текст'], ['t', 'текст'], ['c', ''], ['c', '']]],
    cap:   ['Вміст із підписом',    'Зліва заголовок і текст, справа комбінований контейнер — під фото чи малюнок.', [['h', 'заголовок'], ['c', ''], ['t', 'текст']]],
    only:  ['Лише заголовок',       'Один контейнер — для заголовка; решту слайда заповнюємо самі.', [['h', 'заголовок']]],
    blank: ['Пустий слайд',         'Жодного контейнера.', []]
  };
  var lays = mode === 'layout'
    ? String(box.dataset.layouts || 'title,obj,two,cmp,cap,only').split(',').map(function(x){ return x.trim(); }).filter(function(k){ return LAY[k]; })
    : [];
  function layOut(node, k, big){
    node.textContent = '';
    node.className = (big ? 'pp-slin' : 'pp-mi') + ' pp-lay L-' + k;
    LAY[k][2].forEach(function(c){
      var d = el('div', 'pp-k k-' + c[0]);
      if(big){
        if(c[0] === 'c'){ d.innerHTML = '<span>комбінований контейнер</span><span class="pp-ic">▦ ▥ ▣ ▶</span>'; }
        else d.textContent = 'контейнер: ' + c[1];
      }
      node.appendChild(d);
    });
  }
  var steps = mode === 'parts' ? order.length + 1
            : mode === 'layout' ? lays.length
            : mode === 'theme' ? 4
            : mode === 'show' || mode === 'link' ? 9
            : 1 + extra.length + (mv ? 1 : 0);
  var marks = el('div', 'hmk');
  marks.innerHTML = new Array(steps + 1).join('<i class="hide"></i>');
  box.appendChild(marks);
  box.__at = -1;

  function slideState(st){
    /* список слайдів у поточному порядку + який вибрано */
    var list = [{ kind: 'title', t: st >= 1 ? title : '', s: st >= 1 ? sub : '', id: 0 }];
    var made = Math.max(0, Math.min(extra.length, st - 1));
    for(var j = 0; j < made; j++) list.push({ kind: 'body', t: extra[j], s: '', id: j + 1 });
    var sel = list.length - 1, moved = false;
    if(mv && st >= 1 + extra.length + 1){
      var from = +mv[1] - 1, to = +mv[2] - 1;
      if(list[from] && list[to]){ var x = list.splice(from, 1)[0]; list.splice(to, 0, x); sel = to; moved = true; }
    }
    return { list: list, sel: sel, moved: moved };
  }

  box.__paint = function(){
    var st = 0;
    $$('i.hide', marks).forEach(function(x){ if(x.classList.contains('on')) st++; });
    if(st === box.__at) return;
    box.__at = st;
    if(mode === 'parts'){
      Object.keys(P).forEach(function(k){
        var idx = order.indexOf(k), node = P[k];
        node.classList.toggle('on', idx >= 0 && idx < st);
        node.classList.toggle('now', idx >= 0 && idx === st - 1);
        $('.pp-n', node).textContent = idx >= 0 ? String(idx + 1) : '';
      });
      face(slIn, { kind: 'title' }, true);
      thumbs.forEach(function(t, i){ face(t.mi, { kind: 'title' }, false); t.num.textContent = i + 1; t.w.style.top = 'calc(var(--pp-pad) + ' + i + ' * var(--pp-pitch))'; t.w.classList.add('in', 'sel'); });
      stt.textContent = 'Слайд 1 з 1';
      var k = order[st - 1];
      say.textContent = st === 0
        ? 'Так виглядає вікно PowerPoint. Що де — назвемо по черзі.'
        : st <= order.length
        ? st + ' — ' + PARTS[k][0] + '. ' + PARTS[k][1]
        : 'Усі ' + order.length + ' частин названо. Найважливіші для роботи: стрічка, панель слайдів зліва й область слайда.';
    } else if(mode === 'layout'){
      var k2 = st === 0 ? 'title' : lays[st - 1];
      layOut(slIn, k2, true);
      thumbs.forEach(function(t, i){ layOut(t.mi, k2, false); t.num.textContent = i + 1; t.w.style.top = 'calc(var(--pp-pad) + ' + i + ' * var(--pp-pitch))'; t.w.classList.add('in', 'sel'); });
      lay.classList.toggle('now', st >= 1);
      lay.textContent = st >= 1 ? 'Макет: ' + LAY[k2][0] + ' ▾' : 'Макет ▾';
      stt.textContent = 'Слайд 1 з 1';
      say.textContent = st === 0
        ? 'Новий слайд — макет «Титульний слайд». Штрихові рамки — контейнери: місця для обʼєктів.'
        : 'Основне → Макет ▾ → «' + LAY[k2][0] + '». ' + LAY[k2][1];
    } else if(mode === 'theme'){
      var list = [{ kind: 'title', t: title, s: sub }];
      extra.forEach(function(x){ list.push({ kind: 'body', t: x, s: '' }); });
      var sel = st >= 3 ? Math.min(1, list.length - 1) : 0;
      function themeOf(i){
        if(st >= 3 && i === sel) return 'th-3';
        if(st >= 4) return 'th-1 v2';
        if(st >= 2) return 'th-1';
        return 'th-0';
      }
      $$('span', tl).forEach(function(x){ if(!x.classList.contains('pp-n')) x.classList.toggle('cur', st >= 1 ? x.textContent === 'Конструктор' : x.textContent === 'Основне'); });
      rb.classList.toggle('des', st >= 1);
      gTh.classList.toggle('now', st === 1 || st === 2 || st === 3);
      gVar.classList.toggle('now', st === 4);
      sws.forEach(function(w, i){ w.classList.toggle('pick', (st === 2 && i === 1) || (st === 3 && i === 3)); });
      vars.forEach(function(w, i){ w.classList.toggle('pick', st === 4 && i === 2); });
      ctx.classList.toggle('on', st === 3);
      list.forEach(function(s, i){
        var t = thumbs[i];
        t.w.classList.add('in'); t.w.classList.toggle('sel', i === sel);
        t.w.style.top = 'calc(var(--pp-pad) + ' + i + ' * var(--pp-pitch))';
        t.num.textContent = i + 1;
        face(t.mi, s, false); t.mi.className += ' ' + themeOf(i);
      });
      face(slIn, list[sel], true); slIn.className += ' ' + themeOf(sel);
      stt.textContent = 'Слайд ' + (sel + 1) + ' з ' + list.length;
      say.textContent = st === 0
        ? 'Презентація без оформлення: біле тло, чорний текст на всіх слайдах.'
        : st === 1
        ? 'Вкладка «Конструктор» — на стрічці колекція тем. Наводимо вказівник — бачимо, як виглядатиме слайд.'
        : st === 2
        ? 'Клацнули тему «Ретроспектива» — змінились УСІ слайди разом: тло, шрифти, кольори.'
        : st === 3
        ? 'Виділили слайд 2, правою кнопкою на темі «Сектор» → «Застосувати до виділених слайдів». Змінився лише він.'
        : '«Варіанти»: та сама тема «Ретроспектива», інша колірна гама — і знову на всіх її слайдах.';
    } else if(mode === 'show' || mode === 'link'){
      ppShowLink(st);
    } else {
      var S = slideState(st);
      thumbs.forEach(function(t){ t.w.classList.remove('in', 'sel', 'lift'); });
      S.list.forEach(function(s, pos){
        var t = thumbs[s.id];
        t.w.classList.add('in');
        t.w.classList.toggle('sel', pos === S.sel);
        t.w.classList.toggle('lift', S.moved && pos === S.sel);
        t.w.style.top = 'calc(var(--pp-pad) + ' + pos + ' * var(--pp-pitch))';
        t.num.textContent = pos + 1;
        face(t.mi, s, false);
      });
      thumbs.forEach(function(t, i){ if(!t.w.classList.contains('in')) t.w.style.top = 'calc(var(--pp-pad) + ' + i + ' * var(--pp-pitch))'; });
      face(slIn, S.list[S.sel], true);
      newBtn.classList.toggle('now', st >= 2 && st <= 1 + extra.length);
      th.classList.toggle('drag', S.moved);
      stt.textContent = 'Слайд ' + (S.sel + 1) + ' з ' + S.list.length;
      var made = S.list.length - 1;
      say.textContent = st === 0
        ? 'Нова презентація — один титульний слайд: місце для заголовка й підзаголовка.'
        : st === 1
        ? 'Титульний слайд: заголовок — назва презентації, підзаголовок — хто автор.'
        : st <= 1 + extra.length
        ? '«Створити слайд» (вкладка «Основне») — зʼявився слайд ' + (made + 1) + ', звичайний: заголовок і текст. Заголовок: «' + extra[made - 1] + '».'
        : 'Слайд ' + mv[1] + ' перетягнули на панелі зліва на місце ' + mv[2] + '. Номери слайдів перерахувались самі.';
    }
    fit();
  };

  /* ── режими «показ» і «гіперпосилання» ── */
  var LST = [{ kind: 'title', t: title, s: sub }].concat(extra.map(function(x){ return { kind: 'body', t: x, s: '' }; }));
  function tab(name){
    $$('span', tl).forEach(function(x){ if(!x.classList.contains('pp-n')) x.classList.toggle('cur', x.textContent === name); });
    rb.classList.toggle('des', name !== 'Основне');
  }
  /* слайд «Зміст» (режим link, слайд 2): назви слайдів 3 і далі рядками; lk — класи першого рядка */
  function faceX(node, i, big, lk, btn){
    var s = LST[i];
    if(mode === 'link' && i === 1){
      face(node, { kind: 'body', t: s.t, s: ' ' }, big);
      var p = $('.pp-p', node); p.textContent = '';
      LST.slice(2).forEach(function(x, j){
        var d = el('div', 'pp-lk'); d.textContent = x.t; p.appendChild(d);
        if(j === 0 && lk) lk.split(' ').forEach(function(c){ if(c) d.classList.add(c); });
      });
    } else face(node, s, big);
    if(btn){ var b = el('span', 'pp-abtn' + (btn === 'now' ? ' now' : '')); b.textContent = '⌂'; node.appendChild(b); }
  }
  function thumbsAt(sel, lk, btn3){
    LST.forEach(function(s, i){
      var t = thumbs[i];
      t.w.classList.add('in'); t.w.classList.toggle('sel', i === sel);
      t.w.style.top = 'calc(var(--pp-pad) + ' + i + ' * var(--pp-pitch))';
      t.num.textContent = i + 1;
      faceX(t.mi, i, false, lk, btn3 && i === 2 ? 'on' : '');
    });
    stt.textContent = 'Слайд ' + (sel + 1) + ' з ' + LST.length;
  }
  function ppShowLink(st){
    cIc.forEach(function(i){ i.classList.remove('now'); });
    grid.classList.remove('on'); more.classList.remove('on'); ss.classList.remove('zoom'); ink.classList.remove('on');
    dlg.className = 'pp-dlg';
    if(mode === 'show'){
      tab(st >= 1 ? 'Слайд-шоу' : 'Основне');
      bStart.classList.toggle('now', st === 1);
      bCur.classList.toggle('now', st === 9);
      var sel = st >= 9 ? 1 : 0, cur = st >= 4 ? 1 : 0;
      thumbsAt(sel, '', false);
      faceX(slIn, sel, true, '', '');
      show.classList.toggle('on', st >= 2 && st <= 8);
      ctl.classList.toggle('on', st >= 3 && st <= 8);
      faceX(ssIn, cur, true, '', '');
      if(st === 4){ cIc[0].classList.add('now'); cIc[1].classList.add('now'); }
      if(st >= 5 && st <= 8) cIc[st - 3].classList.add('now');
      ink.classList.toggle('on', st >= 5 && st <= 8);
      if(st === 6){
        grid.textContent = '';
        LST.forEach(function(s, i){ var w = el('div', 'pp-gw' + (i === cur ? ' sel' : '')), m = el('div'); w.appendChild(m); face(m, s, false); grid.appendChild(w); });
        grid.classList.add('on');
      }
      ss.classList.toggle('zoom', st === 7);
      more.classList.toggle('on', st === 8);
      say.textContent = [
        'Презентація готова. Як показати її глядачам на весь екран?',
        'Вкладка «Слайд-шоу»: «З початку» (клавіша F5) — з першого слайда; «З поточного слайда» (Shift + F5) — з того, що зараз вибраний.',
        'F5 — показ на весь екран. Глядачі бачать лише слайд: ні стрічки, ні панелей.',
        'Навели вказівник у лівий нижній кут — зʼявились приховані елементи керування показом.',
        '◁ ▷ — попередній і наступний слайд. Перейшли на слайд 2.',
        '✎ — вказівник, маркер або перо: підкреслюємо головне просто під час показу.',
        '▦ — усі слайди мініатюрами: клацнув потрібний — перейшов на нього.',
        '⊕ — збільшити окрему частину слайда, щоб глядачі роздивились.',
        '⋯ — інші елементи: режим доповідача, параметри екрана.',
        'Esc — показ завершено, ми знову в редакторі. Вибрали слайд 2 — Shift + F5 почне показ саме з нього.'
      ][st];
    } else {
      var ins = (st >= 1 && st <= 3) || st === 6 || st === 7;
      tab(ins ? 'Вставлення' : 'Основне');
      bLink.classList.toggle('now', st === 1);
      bFig.classList.toggle('now', st === 6);
      var lk = st === 0 ? '' : st <= 2 ? 'sel' : 'lnk', sel2 = st >= 5 ? 2 : 1, hasBtn = st >= 6;
      thumbsAt(sel2, lk, hasBtn);
      faceX(slIn, sel2, true, lk, hasBtn && sel2 === 2 ? (st === 6 ? 'now' : 'on') : '');
      if(st === 2){
        dlg.innerHTML = '<div class="pp-dt">Додавання гіперпосилання</div><div class="pp-dc"><div class="pp-dl"><small>Звʼязати з:</small>' +
          '<span>файлом, вебсторінкою</span><span class="pick">місцем у документі</span><span>новим документом</span><span>електронною поштою</span></div>' +
          '<div class="pp-dr"><small>Виберіть місце в документі:</small><span>Перший слайд</span><span>Останній слайд</span><span>Заголовки слайдів:</span>' +
          LST.map(function(s, i){ return '<span class="in' + (i === 2 ? ' pick' : '') + '">' + (i + 1) + '. ' + s.t + '</span>'; }).join('') +
          '</div></div><div class="pp-df"><span>☐ Показати та повернутися</span><b>ОК</b></div>';
        dlg.classList.add('on');
      }
      if(st === 7){
        dlg.innerHTML = '<div class="pp-dt">Настроювання дії</div><div class="pp-dc"><div class="pp-dr"><small>По клацанню миші</small>' +
          '<span>○ Немає</span><span class="pick">◉ Перейти за гіперпосиланням:</span><span class="in">Слайд… ▾</span>' +
          LST.map(function(s, i){ return '<span class="in' + (i === 1 ? ' pick' : '') + '">' + (i + 1) + '. ' + s.t + '</span>'; }).join('') +
          '</div></div><div class="pp-df"><span></span><b>ОК</b></div>';
        dlg.classList.add('on');
      }
      var sh = st === 4 || st === 5 || st === 8 || st === 9;
      show.classList.toggle('on', sh);
      ctl.classList.remove('on');
      if(sh) faceX(ssIn, st === 5 || st === 8 ? 2 : 1, true, st === 4 ? 'lnk hov' : 'lnk', st === 5 || st === 8 ? (st === 8 ? 'now' : 'on') : '');
      say.textContent = [
        'Слайд 2 — «' + LST[1].t + '»: рядки з назвами слайдів 3 і 4. Зробимо їх посиланнями.',
        'Виділили рядок «' + LST[2].t + '» → вкладка «Вставлення» → «Гіперпосилання».',
        'У вікні: звʼязати з «місцем у документі» → слайд «3. ' + LST[2].t + '» → ОК. Прапорець «Показати та повернутися» — показ сам повернеться до змісту.',
        'Рядок став гіперпосиланням: інший колір і підкреслення.',
        'Під час показу вказівник над посиланням стає рукою…',
        '…клацнули — і одразу слайд 3. А як повернутися до змісту?',
        'Вставлення → Фігури → Кнопки дій → «Додому». Малюємо кнопку в правому нижньому куті слайда 3.',
        '«Додому» веде на перший слайд. Міняємо: «Перейти за гіперпосиланням» → «Слайд…» → «2. ' + LST[1].t + '» → ОК.',
        'Показ: на слайді 3 — кнопка ⌂…',
        '…клацнули — знову зміст. Кнопку можна скопіювати на слайд 4.'
      ][st];
    }
  }
  box.__paint();
});

/* ─────────────────────────────────────────────────────────────────────
   C54 · .arr — список як ряд шафок з номерами; кроки — пробілом
     <div class="arr" data-name="a" data-vals="4,-3.8,0,3.5,-4,5.1,-2"
          data-ops="get:3|set:4:+3|append:6|len|bad:7"></div>
       Шафка — елемент: зверху значення, під нею індекс (з 0) та імʼя a[i].
       Зліва — код; кожен пробіл виконує наступну дію, рядок підсвічується,
       праворуч від нього зʼявляється те, що надрукує Python.
       Дії (через «|»):
         get:i      print(a[i]) — шафка світиться, виводиться значення
         set:i:3    a[i] = 3;  set:i:+3 → a[i] = a[i] + 3 (також -, *, **2)
         append:v   a.append(v) — нова шафка приїжджає в кінець
         len        print(len(a)) — шафки перелічуються
         bad:i      print(a[i]) за межами — порожня шафка, IndexError
         all        print(a)
         for:+10    for i in range(n): a[i] = a[i] + 10 (також **2, *2 …)
         for:sum / for:prod / for:sumsq / for:sumpos — накопичення в змінній
         for:cnt>7  лічильник за умовою: if a[i] > 7: k = k + 1 (також <, >=, <=, ==;
                    data-acc — імʼя лічильника, типово k)
         for:max / for:min — пошук найбільшого: m = a[0], далі порівняння
         get:-1     відʼємний індекс — шафка з кінця (data-neg — другий ряд
                    номерів -7 … -1 під шафками)
         slice:2:6  print(a[2:6]); також slice:1:8:2, slice:4:, slice:::-1,
                    slice:9:5:-1 — вибрані шафки нумеруються по черзі, шафка j
                    («не входить») — червоним пунктиром
         plus:10,12 print(a + [10, 12]) · times:2  print(a * 2)
         in:3       print(3 in a) · sum / min / max — print(sum(a)) …
         insert:1:3 a.insert(1, 3) · remove:4 · pop:2 (x = a.pop(2)) · pop
         count:4    print(a.count(4)) · index:4 (немає — ValueError) · clear
         sort · sort:rev  a.sort() / a.sort(reverse=True)
         sel        сортування вибором: мінімум решти ↔ її перша шафка, крок за кроком
       Рядки без print — праворуч сірий коментар «# a = [...]».
       data-wide — код зверху, шафки під ним на всю ширину (довгий список).
       Цикл: один пробіл — одна шафка (стрілка i переходить, значення
       змінюється або додається до лічильника), наприкінці — print.
       data-acc="suma" — імʼя змінної-лічильника (типово suma / dob).
       data-str="інформатика" — РЯДОК замість списку: у шафках символи (пропуск — ␣),
         угорі коду рядок a = '…'. Дії: get:i, get:-1, len, all, slice:…, in:форм,
         count:и, find:лич, startswith:вел, plus: Іванна, times:2, upper, lower,
         replace:ина:ний, split:и (split: — за пропуском), set:0:і → TypeError
         (символ рядка не замінити).
   ───────────────────────────────────────────────────────────────────── */
$$('.arr').forEach(function(box){
  var NM = box.dataset.name || 'a', NEG = box.hasAttribute('data-neg'), STR = box.hasAttribute('data-str');
  function P(s){ s = String(s).trim(); return { v: parseFloat(s), f: s.indexOf('.') >= 0 }; }
  function Q(x){ return x.v < 0 ? '(' + F(x) + ')' : F(x); }   /* відʼємне в дії — у дужках */
  function F(x){
    if(x.s != null) return x.s;
    if(x.f){ var r = Number(x.v.toPrecision(12)); return Number.isInteger(r) ? r + '.0' : String(r); }
    return String(Math.round(x.v));
  }
  function calc(a, op, b){
    var v = op === '+' ? a.v + b.v : op === '-' ? a.v - b.v : op === '*' ? a.v * b.v : Math.pow(a.v, b.v);
    return { v: v, f: a.f || b.f };
  }
  function parseExpr(e){                      /* «+3», «**2», «3» */
    var m = /^(\*\*|[+\-*])(.+)$/.exec(e);
    return m ? { op: m[1], b: P(m[2]) } : { op: '=', b: P(e) };
  }
  function exprCode(i, e){
    var x = parseExpr(e);
    if(x.op === '=') return NM + '[' + i + '] = ' + F(x.b);
    return NM + '[' + i + '] = ' + NM + '[' + i + ']' + (x.op === '**' ? '**' : ' ' + x.op + ' ') + F(x.b);
  }
  function opWord(x){ return x.op === '+' ? 'додаємо ' + F(x.b) : x.op === '-' ? 'віднімаємо ' + F(x.b) :
    x.op === '*' ? 'множимо на ' + F(x.b) : x.op === '**' ? 'підносимо до степеня ' + F(x.b) : 'кладемо ' + F(x.b); }
  function apply(v, x){ return x.op === '=' ? { v: x.b.v, f: x.b.f } : calc(v, x.op, x.b); }
  function find(a, x){ for(var q = 0; q < a.length; q++) if(a[q].v === x.v) return q; return -1; }
  function lst(a){ return '[' + a.map(F).join(', ') + ']'; }
  function pyslice(L, txt){                   /* зріз як у Python: «2:6», «1:8:2», «::-1», «-4:-1» */
    var t = txt.split(':'), A = t[0], B = t[1], C = t.length > 2 && t[2] !== '' ? +t[2] : 1, idx = [], i, j, stop = -1;
    function nrm(x, lo, hi){ x = +x; if(x < 0) x += L; return Math.max(lo, Math.min(hi, x)); }
    if(C > 0){ i = A === '' ? 0 : nrm(A, 0, L); j = B === '' || B == null ? L : nrm(B, 0, L);
      for(var q = i; q < j; q += C) idx.push(q); if(j < L) stop = j; }
    else { i = A === '' ? L - 1 : nrm(A, -1, L - 1); j = B === '' || B == null ? -1 : nrm(B, -1, L - 1);
      for(var q2 = i; q2 > j; q2 += C) idx.push(q2); if(j >= 0) stop = j; }
    var from = A === '' ? (C > 0 ? 'з початку' : 'з кінця') : 'від шафки ' + i + (+A < 0 ? ' (' + A + ')' : '');
    var to = B === '' || B == null ? (C > 0 ? 'до кінця' : 'до початку') : 'до шафки ' + j + (+B < 0 ? ' (' + B + ')' : '') + ' — її вже НЕ беремо';
    var by = C === 1 ? '' : C === -1 ? ', ідемо назад по одній' : C > 0 ? ', крок ' + C + ' (кожна ' + C + '-га)' : ', крок ' + C + ' — назад через ' + (-C - 1);
    return { idx: idx, stop: stop, say: 'Беремо ' + from + ' ' + to + by + '.' };
  }

  var init = STR ? Array.from(box.dataset.str || '').map(function(c){ return { s: c }; })
    : String(box.dataset.vals || '').split(',').filter(function(s){ return s.trim() !== ''; }).map(P);
  var ops = String(box.dataset.ops || 'get:0').split('|');

  /* Рядки коду й кроки. Крок — функція над станом S + номер рядка + підпис. */
  var lines = [], steps = [];
  var n = init.length;                        /* поточна довжина (для range) */

  /* data-str: рядок як шафки символів */
  function Sx(a){ return a.map(function(x){ return x.s; }).join(''); }
  function qs(t){ return "'" + t + "'"; }
  function hits(t, sub){ var r = [], q = 0; if(!sub) return r; while((q = t.indexOf(sub, q)) >= 0){ r.push(q); q += sub.length; } return r; }
  function span(at, L){ var r = []; for(var q = 0; q < L; q++) r.push(at + q); return r; }
  function caseNote(t, sub){ return t.indexOf(sub) < 0 && t.toLowerCase().indexOf(sub.toLowerCase()) >= 0 ? ' Велика й мала літери — різні символи.' : ''; }
  function strOp(p){
    var k = p[0], arg = p.slice(1).join(':'), L;
    function add(code, run){ L = lines.push(code) - 1; var me = L; steps.push({ line: me, run: function(S){ run(S, me, Sx(S.a)); } }); return 1; }
    if(k === 'all') return add('print(' + NM + ')', function(S, L, t){ S.out[L] = t; S.sel = span(0, t.length);
      S.say = 'print(' + NM + ') друкує весь рядок — без лапок.'; });
    if(k === 'slice') return add('print(' + NM + '[' + arg + '])', function(S, L){
      var r = pyslice(S.a.length, arg), got = r.idx.map(function(q){ return S.a[q].s; }).join('');
      S.sel = r.idx; S.selNum = 1; S.stop = r.stop; S.out[L] = got;
      S.say = r.say + ' Символи з шафок ' + (r.idx.length ? r.idx.join(', ') : '— жодної') + ' складаються в новий рядок ' + qs(got) + '.'; });
    if(k === 'in') return add('print(' + qs(arg) + ' in ' + NM + ')', function(S, L, t){
      var at = t.indexOf(arg); S.out[L] = at >= 0 ? 'True' : 'False';
      if(at >= 0){ S.sel = span(at, arg.length); S.say = qs(arg) + ' стоїть у рядку підряд, починаючи з шафки № ' + at + ' — True.'; }
      else { S.sel = []; S.say = 'Шукаємо ' + qs(arg) + ' підряд і саме в такому порядку — ніде немає: False.' + caseNote(t, arg); } });
    if(k === 'count') return add('print(' + NM + '.count(' + qs(arg) + '))', function(S, L, t){
      var h = hits(t, arg); S.sel = []; h.forEach(function(q){ S.sel = S.sel.concat(span(q, arg.length)); });
      S.out[L] = String(h.length);
      S.say = h.length ? 'count шукає ' + qs(arg) + ' зліва направо: з шафок ' + h.join(', ') + ' — разом ' + h.length + '.'
        : qs(arg) + ' не трапилось жодного разу — count дає 0.' + caseNote(t, arg); });
    if(k === 'find') return add('print(' + NM + '.find(' + qs(arg) + '))', function(S, L, t){
      var at = t.indexOf(arg); S.out[L] = String(at);
      if(at >= 0){ S.sel = span(at, arg.length); S.say = 'find повертає номер шафки, з якої ' + qs(arg) + ' починається ВПЕРШЕ: ' + at + '.'; }
      else { S.sel = []; S.say = qs(arg) + ' у рядку немає — find повертає -1 (без помилки).' + caseNote(t, arg); } });
    if(k === 'startswith') return add('print(' + NM + '.startswith(' + qs(arg) + '))', function(S, L, t){
      var ok = t.indexOf(arg) === 0; S.out[L] = ok ? 'True' : 'False'; S.sel = ok ? span(0, arg.length) : [0];
      S.say = ok ? 'Перші ' + arg.length + ' символи — саме ' + qs(arg) + ': True.'
        : 'Рядок починається з ' + qs(t.slice(0, arg.length)) + ', а не з ' + qs(arg) + ': False.' + caseNote(t.slice(0, arg.length), arg); });
    if(k === 'plus') return add('print(' + NM + ' + ' + qs(arg) + ')', function(S, L, t){
      S.out[L] = t + arg; S.sel = span(0, t.length);
      S.say = '+ склеює рядки: спершу всі символи ' + NM + ', одразу за ними ' + qs(arg) + '. Пропуск — теж символ. Сам ' + NM + ' не змінився.'; });
    if(k === 'times') return add('print(' + NM + ' * ' + arg + ')', function(S, L, t){
      S.out[L] = new Array(+arg + 1).join(t); S.sel = span(0, t.length);
      S.say = '* повторює рядок ' + arg + ' рази поспіль, без пропусків: ' + (t.length * +arg) + ' символів.'; });
    if(k === 'upper' || k === 'lower') return add('print(' + NM + '.' + k + '())', function(S, L, t){
      var r = k === 'upper' ? t.toUpperCase() : t.toLowerCase(); S.out[L] = r;
      S.sel = []; for(var q = 0; q < t.length; q++) if(r[q] !== t[q]) S.sel.push(q);
      S.say = k + ' дає НОВИЙ рядок, де всі літери ' + (k === 'upper' ? 'великі' : 'малі') + '; ' + NM + ' лишився ' + qs(t) + '.'; });
    if(k === 'replace') return add('print(' + NM + '.replace(' + qs(p[1]) + ', ' + qs(p.slice(2).join(':')) + '))', function(S, L, t){
      var h = hits(t, p[1]), to = p.slice(2).join(':'); S.sel = []; h.forEach(function(q){ S.sel = S.sel.concat(span(q, p[1].length)); });
      S.out[L] = t.split(p[1]).join(to);
      S.say = h.length ? 'replace міняє КОЖНЕ ' + qs(p[1]) + ' (шафки ' + S.sel.join(', ') + ') на ' + qs(to) + ' і дає новий рядок; ' + NM + ' не змінився.'
        : qs(p[1]) + ' у рядку немає — замінювати нічого, рядок той самий.'; });
    if(k === 'split') return add('print(' + NM + '.split(' + (arg ? qs(arg) : '') + '))', function(S, L, t){
      var parts = arg ? t.split(arg) : t.split(/\s+/).filter(function(w){ return w !== ''; });
      S.sel = []; if(arg) hits(t, arg).forEach(function(q){ S.sel = S.sel.concat(span(q, arg.length)); });
      else for(var q = 0; q < t.length; q++) if(t[q] === ' ') S.sel.push(q);
      S.out[L] = '[' + parts.map(qs).join(', ') + ']';
      S.say = 'split ріже рядок у підсвічених шафках (' + (arg ? qs(arg) : 'пропуски') + '); розділювач зникає, шматки стають елементами списку — їх ' + parts.length + '.'; });
    if(k === 'set') return add(NM + '[' + p[1] + '] = ' + qs(p.slice(2).join(':')), function(S, L){
      S.hi = +p[1]; S.out[L] = 'TypeError'; S.err[L] = 1;
      S.say = 'Символ рядка замінити не можна — рядок незмінний. Python зупиняється з TypeError. Потрібен НОВИЙ рядок: зріз і +, або replace.'; });
    return 0;
  }
  if(STR) lines.push(NM + ' = ' + qs(Sx(init)));

  ops.forEach(function(o){
    var p = o.split(':'), k = p[0];
    if(STR && strOp(p)) return;
    if(k === 'get' || k === 'bad'){
      var i = +p[1], L = lines.push('print(' + NM + '[' + i + '])') - 1;
      steps.push({ line: L, run: function(S){
        var ki = i < 0 ? S.a.length + i : i;
        S.hi = ki;
        if(i < 0 && ki >= 0){ S.out[L] = F(S.a[ki]);
          S.say = NM + '[' + i + '] — ' + (-i) + '-га шафка з кінця' + (i === -1 ? ' (остання)' : '') + ', тобто ' + NM + '[' + ki + ']: ' +
            S.a.length + ' − ' + (-i) + ' = ' + ki + '. У ній лежить ' + F(S.a[ki]) + '.'; }
        else if(i < S.a.length){ S.out[L] = F(S.a[i]);
          S.say = NM + '[' + i + '] — шафка з номером ' + i + '. У ній лежить ' + F(S.a[i]) + '.' +
            (i === 0 ? ' Номери в Python починаються з нуля.' : ''); }
        else { S.ghost = i; S.out[L] = 'IndexError'; S.err[L] = 1;
          S.say = 'Шафки з номером ' + i + ' немає: останній номер ' + (S.a.length - 1) + '. Python зупиняється з помилкою IndexError: list index out of range.'; }
      }});
    } else if(k === 'set'){
      var si = +p[1], sx = parseExpr(p.slice(2).join(':')), SL = lines.push(exprCode(si, p.slice(2).join(':'))) - 1;
      steps.push({ line: SL, run: function(S){
        var was = S.a[si]; S.a[si] = apply(was, sx); S.hi = si; S.chg = si;
        S.say = sx.op === '=' ? 'У шафку № ' + si + ' кладемо ' + F(sx.b) + ' — старе значення ' + F(was) + ' зникає.'
          : 'Беремо з шафки № ' + si + ' значення ' + F(was) + ', ' + opWord(sx) + ' і кладемо назад: ' + F(S.a[si]) + '.';
      }});
    } else if(k === 'append'){
      var av = P(p[1]), AL = lines.push(NM + '.append(' + F(av) + ')') - 1; n++;
      steps.push({ line: AL, run: function(S){
        S.a.push(av); S.hi = S.a.length - 1; S.chg = S.hi; S.add = S.hi;
        S.say = 'append додає нову шафку в кінець списку. Її номер — ' + S.hi + ', а шафок стало ' + S.a.length + '.';
      }});
    } else if(k === 'len'){
      var LL = lines.push('print(len(' + NM + '))') - 1;
      steps.push({ line: LL, run: function(S){
        S.cnt = 1; S.out[LL] = String(S.a.length);
        S.say = 'len рахує шафки: їх ' + S.a.length + '. Останній номер на одиницю менший — ' + (S.a.length - 1) + '.';
      }});
    } else if(k === 'all'){
      var PL = lines.push('print(' + NM + ')') - 1;
      steps.push({ line: PL, run: function(S){
        S.out[PL] = '[' + S.a.map(F).join(', ') + ']';
        S.say = 'print(' + NM + ') показує весь список у квадратних дужках.';
      }});
    } else if(k === 'slice'){
      var inside = p.slice(1).join(':'), SLL = lines.push('print(' + NM + '[' + inside + '])') - 1;
      steps.push({ line: SLL, run: function(S){
        var r = pyslice(S.a.length, inside), got = r.idx.map(function(q){ return S.a[q]; });
        S.sel = r.idx; S.selNum = 1; S.stop = r.stop;
        S.out[SLL] = '[' + got.map(F).join(', ') + ']';
        S.say = r.say + ' Шафки: ' + (r.idx.length ? r.idx.join(', ') : 'жодної') + ' → [' + got.map(F).join(', ') + '].';
      }});
    } else if(k === 'plus' || k === 'times'){
      var arg = p[1], PLL = lines.push('print(' + NM + (k === 'plus' ? ' + [' + arg.split(',').join(', ') + ']' : ' * ' + arg) + ')') - 1;
      steps.push({ line: PLL, run: function(S){
        var res;
        if(k === 'plus'){ var ex = arg.split(',').map(P); res = S.a.concat(ex);
          S.say = '+ склеює списки: спершу всі шафки ' + NM + ', за ними — ' + ex.length + ' нових. Сам ' + NM + ' не змінився.'; }
        else { res = []; for(var t = 0; t < +arg; t++) res = res.concat(S.a);
          S.say = '* повторює список ' + arg + ' рази поспіль: ' + (S.a.length * +arg) + ' елементів. Сам ' + NM + ' не змінився.'; }
        S.out[PLL] = '[' + res.map(F).join(', ') + ']'; S.sel = S.a.map(function(_, q){ return q; });
      }});
    } else if(k === 'in'){
      var iv = P(p[1]), INL = lines.push('print(' + F(iv) + ' in ' + NM + ')') - 1;
      steps.push({ line: INL, run: function(S){
        var at = find(S.a, iv);
        S.out[INL] = at >= 0 ? 'True' : 'False';
        if(at >= 0){ S.sel = [at]; S.say = F(iv) + ' є в шафці № ' + at + ' — True. Скільки разів і де — in не каже, лише «так» чи «ні».'; }
        else { S.sel = []; S.say = 'Переглянули всі ' + S.a.length + ' шафок — ' + F(iv) + ' немає ніде: False.'; }
      }});
    } else if(k === 'sum' || k === 'min' || k === 'max'){
      var FNL = lines.push('print(' + k + '(' + NM + '))') - 1;
      steps.push({ line: FNL, run: function(S){
        if(k === 'sum'){ var tot = S.a.reduce(function(u, x){ return calc(u, '+', x); }, { v: 0, f: false });
          S.out[FNL] = F(tot); S.sel = S.a.map(function(_, q){ return q; });
          S.say = 'sum додає значення всіх шафок: ' + S.a.map(Q).join(' + ') + ' = ' + F(tot) + '.'; }
        else { var b = 0; S.a.forEach(function(x, q){ if(k === 'max' ? x.v > S.a[b].v : x.v < S.a[b].v) b = q; });
          S.out[FNL] = F(S.a[b]); S.sel = [b];
          S.say = (k === 'max' ? 'max — найбільше значення' : 'min — найменше значення') + ': ' + F(S.a[b]) + ' (шафка № ' + b + '). Номер шафки функція не повертає — лише значення.'; }
      }});
    } else if(k === 'insert'){
      var ii = +p[1], ivv = P(p[2]), ISL = lines.push(NM + '.insert(' + ii + ', ' + F(ivv) + ')') - 1; n++;
      steps.push({ line: ISL, run: function(S){
        S.a.splice(ii, 0, ivv); S.add = ii; S.chg = ii; S.mv = ii + 1; S.note[ISL] = 1; S.out[ISL] = NM + ' = ' + lst(S.a);
        S.say = 'insert ставить ' + F(ivv) + ' у шафку № ' + ii + '. Усі шафки праворуч посунулись на одну: їхні номери зросли на 1. Шафок стало ' + S.a.length + '.';
      }});
    } else if(k === 'remove'){
      var rv = P(p[1]), RML = lines.push(NM + '.remove(' + F(rv) + ')') - 1; n--;
      steps.push({ line: RML, run: function(S){
        var at = find(S.a, rv);
        if(at < 0){ S.out[RML] = 'ValueError'; S.err[RML] = 1; S.say = F(rv) + ' у списку немає — remove зупиняє програму з помилкою ValueError.'; return; }
        var later = find(S.a.slice(at + 1), rv);
        S.a.splice(at, 1); S.mv = at; S.note[RML] = 1; S.out[RML] = NM + ' = ' + lst(S.a);
        S.say = 'remove шукає ' + F(rv) + ' зліва направо: перша — у шафці № ' + at + '. Її прибрано, шафки праворуч посунулись ліворуч.' +
          (later >= 0 ? ' Друга ' + F(rv) + ' лишилась: remove прибирає лише першу.' : '');
      }});
    } else if(k === 'pop'){
      var hasI = p.length > 1 && p[1] !== '', pi = +p[1], POL = lines.push('x = ' + NM + '.pop(' + (hasI ? pi : '') + ')') - 1; n--;
      steps.push({ line: POL, run: function(S){
        var at = hasI ? (pi < 0 ? S.a.length + pi : pi) : S.a.length - 1, x = S.a[at];
        S.a.splice(at, 1); if(at < S.a.length) S.mv = at; S.note[POL] = 1;
        S.out[POL] = 'x = ' + F(x) + ', ' + NM + ' = ' + lst(S.a);
        S.say = (hasI ? 'pop(' + pi + ') виймає шафку № ' + at : 'pop() без номера виймає останню шафку') +
          ': значення ' + F(x) + ' потрапляє в x, а шафка зникає.' + (at < S.a.length ? ' Номери тих, що праворуч, зменшились на 1.' : '');
      }});
    } else if(k === 'count'){
      var cv = P(p[1]), CNL = lines.push('print(' + NM + '.count(' + F(cv) + '))') - 1;
      steps.push({ line: CNL, run: function(S){
        S.sel = []; S.a.forEach(function(x, q){ if(x.v === cv.v) S.sel.push(q); }); S.selNum = 1;
        S.out[CNL] = String(S.sel.length);
        S.say = S.sel.length ? 'count перелічує шафки зі значенням ' + F(cv) + ': номери ' + S.sel.join(', ') + ' — разом ' + S.sel.length + '.'
          : F(cv) + ' не трапилось жодного разу — count дає 0 (без помилки).';
      }});
    } else if(k === 'index'){
      var xv = P(p[1]), IXL = lines.push('print(' + NM + '.index(' + F(xv) + '))') - 1;
      steps.push({ line: IXL, run: function(S){
        var at = find(S.a, xv);
        if(at < 0){ S.out[IXL] = 'ValueError'; S.err[IXL] = 1; S.sel = [];
          S.say = F(xv) + ' у списку немає — index зупиняє програму з помилкою ValueError. Тому спершу перевіряють: if ' + F(xv) + ' in ' + NM + '.'; }
        else { S.sel = [at]; S.out[IXL] = String(at);
          S.say = 'index шукає ' + F(xv) + ' зліва направо й повертає номер ПЕРШОЇ такої шафки: ' + at + '.'; }
      }});
    } else if(k === 'clear'){
      var CLL = lines.push(NM + '.clear()') - 1; n = 0;
      steps.push({ line: CLL, run: function(S){ S.a = []; S.note[CLL] = 1; S.out[CLL] = NM + ' = []'; S.say = 'clear прибирає всі шафки: список порожній, len(' + NM + ') = 0.'; }});
    } else if(k === 'sort'){
      var rv0 = p[1] === 'rev', SOL = lines.push(NM + '.sort(' + (rv0 ? 'reverse=True' : '') + ')') - 1;
      steps.push({ line: SOL, run: function(S){
        S.a.sort(function(x, y){ return rv0 ? y.v - x.v : x.v - y.v; });
        S.mv = 0; S.note[SOL] = 1; S.out[SOL] = NM + ' = ' + lst(S.a);
        S.say = 'sort переставляє елементи ' + (rv0 ? 'від найбільшого до найменшого (reverse=True — навпаки)' : 'від найменшого до найбільшого') +
          '. Змінюється сам список ' + NM + '; номери шафок лишаються на місці.';
      }});
    } else if(k === 'sel'){                    /* сортування вибором: мінімум невідсортованої частини ↔ її перша шафка */
      var sn = n, SF = lines.push('for i in range(' + (sn - 1) + '):') - 1;
      var S1 = lines.push('    m = min(' + NM + '[i:])') - 1, S2 = lines.push('    k = ' + NM + '.index(m, i)') - 1;
      var S3 = lines.push('    ' + NM + '[i], ' + NM + '[k] = ' + NM + '[k], ' + NM + '[i]') - 1, SP = lines.push('print(' + NM + ')') - 1;
      var mnAt = function(a, i){ var b = i; for(var q = i; q < a.length; q++) if(a[q].v < a[b].v) b = q; return b; };
      for(var js = 0; js < sn - 1; js++) (function(i){
        steps.push({ line: S2, run: function(S){
          var b = mnAt(S.a, i); S.ptr = i; S.hi = b;
          S.say = 'i = ' + i + ': серед шафок від № ' + i + ' до кінця найменше — ' + F(S.a[b]) + ' (шафка № ' + b + ').';
        }});
        steps.push({ line: S3, run: function(S){
          var b = mnAt(S.a, i), t = S.a[i], same = b === i; S.ptr = i; S.a[i] = S.a[b]; S.a[b] = t; S.chg = i;
          S.note[S3] = 1; S.out[S3] = lst(S.a);
          S.say = (same ? F(t) + ' уже на своєму місці — обмін нічого не змінив.' : 'Міняємо місцями шафки № ' + i + ' і № ' + b + '.') +
            ' Шафка № ' + i + ' готова, її більше не чіпаємо.';
        }});
      })(js);
      steps.push({ line: SP, run: function(S){
        S.ptr = -1; S.sel = S.a.map(function(_, q){ return q; }); S.out[SP] = lst(S.a);
        S.say = 'Вистачило ' + (sn - 1) + ' кроків на ' + sn + ' елементів: остання шафка стала на місце сама.';
      }});
    } else if(k === 'for' && /^(max|min)$/.test(p[1])){
      var mm = p[1], big = mm === 'max', mvn = box.dataset.acc || 'm', mn = n, sg = big ? '>' : '<';
      var ML0 = lines.push(mvn + ' = ' + NM + '[0]') - 1, MLF = lines.push('for i in range(1, ' + mn + '):') - 1;
      var MLB = lines.push('    if ' + NM + '[i] ' + sg + ' ' + mvn + ': ' + mvn + ' = ' + NM + '[i]') - 1, MLP = lines.push('print(' + mvn + ')') - 1;
      steps.push({ line: ML0, run: function(S){
        S.acc = { n: mvn, x: S.a[0] }; S.log = [[0, F(S.a[0]), 'беремо: ' + mvn + ' = ' + F(S.a[0])]]; S.logN = mvn; S.hi = 0; S.best = 0;
        S.say = 'Спершу вважаємо ' + (big ? 'найбільшим' : 'найменшим') + ' значення першої шафки: ' + mvn + ' = ' + F(S.a[0]) + '. Цикл почнеться з i = 1.';
      }});
      for(var jm = 1; jm < mn; jm++) (function(j){
        steps.push({ line: MLB, run: function(S){
          S.ptr = j; S.hi = j; var v = S.a[j], was = S.acc.x, yes = big ? v.v > was.v : v.v < was.v;
          if(yes){ S.acc.x = v; S.acc.flash = 1; S.best = j; }
          S.log.push([j, F(v), F(v) + ' ' + sg + ' ' + F(was) + '? ' + (yes ? 'так → ' + mvn + ' = ' + F(v) : 'ні')]);
          S.say = 'i = ' + j + ': ' + F(v) + ' ' + sg + ' ' + F(was) + '? ' + (yes ? 'Так — нове ' + (big ? 'найбільше' : 'найменше') + ': ' + mvn + ' = ' + F(v) + '.' : 'Ні — ' + mvn + ' лишається ' + F(was) + '.');
        }});
      })(jm);
      steps.push({ line: MLP, run: function(S){
        S.ptr = -1; S.hi = -1; S.sel = [S.best]; S.out[MLP] = F(S.acc.x);
        S.say = 'Усі шафки переглянуто один раз. ' + (big ? 'Найбільше' : 'Найменше') + ' — ' + F(S.acc.x) + ' (шафка № ' + S.best + '). Так рахує й вбудована ' + mm + '(' + NM + ').';
      }});
    } else if(k === 'for'){
      var mode = p.slice(1).join(':'), m = n;
      var cm = /^cnt(>=|<=|==|>|<)(-?[\d.]+)$/.exec(mode);
      var accum = !!cm || /^(sum|prod|sumsq|sumpos)$/.test(mode);
      var acc = box.dataset.acc || (cm ? 'k' : mode === 'prod' ? 'dob' : 'suma');
      var cmT = cm ? cm[1] + ' ' + cm[2] : '', cmV = cm ? parseFloat(cm[2]) : 0;
      var cmOk = function(x){ return !cm ? false : cm[1] === '>' ? x > cmV : cm[1] === '<' ? x < cmV : cm[1] === '>=' ? x >= cmV : cm[1] === '<=' ? x <= cmV : x === cmV; };
      var IL = -1, BL, FL, PRL;
      if(accum) IL = lines.push(acc + (mode === 'prod' ? ' = 1' : ' = 0')) - 1;
      FL = lines.push('for i in range(' + m + '):') - 1;
      var body = mode === 'sum' ? acc + ' = ' + acc + ' + ' + NM + '[i]'
        : mode === 'prod' ? acc + ' = ' + acc + ' * ' + NM + '[i]'
        : mode === 'sumsq' ? acc + ' = ' + acc + ' + ' + NM + '[i]*' + NM + '[i]'
        : mode === 'sumpos' ? 'if ' + NM + '[i] > 0: ' + acc + ' = ' + acc + ' + ' + NM + '[i]'
        : cm ? 'if ' + NM + '[i] ' + cmT + ': ' + acc + ' = ' + acc + ' + 1'
        : exprCode('i', mode);
      BL = lines.push('    ' + body) - 1;
      PRL = lines.push('print(' + (accum ? acc : NM) + ')') - 1;
      var fx = accum ? null : parseExpr(mode);
      if(accum) steps.push({ line: IL, run: function(S){
        S.acc = { n: acc, x: mode === 'prod' ? { v: 1, f: false } : { v: 0, f: false } }; S.log = []; S.logN = acc;
        S.say = cm ? 'Лічильник ' + acc + ' = 0: ще не знайшли жодного елемента ' + cmT + '.' : 'Лічильник ' + acc + (mode === 'prod' ? ' = 1: для добутку починаємо з одиниці (множення на 1 нічого не змінює).' : ' = 0: для суми починаємо з нуля.');
      }});
      for(var j = 0; j < m; j++) (function(j){
        steps.push({ line: BL, run: function(S){
          S.ptr = j; S.hi = j;
          var v = S.a[j];
          if(accum){
            var was = S.acc.x, now = was, w = '';
            if(mode === 'sum'){ now = calc(was, '+', v); w = F(was) + ' + ' + Q(v); }
            else if(mode === 'prod'){ now = calc(was, '*', v); w = F(was) + ' · ' + Q(v); }
            else if(mode === 'sumsq'){ now = calc(was, '+', calc(v, '*', v)); w = F(was) + ' + ' + Q(v) + ' · ' + Q(v); }
            else if(cm){ if(cmOk(v.v)){ now = { v: was.v + 1, f: false }; w = F(was) + ' + 1'; } }
            else { if(v.v > 0){ now = calc(was, '+', v); w = F(was) + ' + ' + F(v); } }
            S.acc.x = now; S.acc.flash = 1;
            if(cm){
              var yes = cmOk(v.v);
              S.log.push([j, F(v), F(v) + ' ' + cmT + '? ' + (yes ? 'так → ' + acc + ' = ' + F(now) : 'ні')]);
              S.say = 'i = ' + j + ': ' + NM + '[' + j + '] = ' + F(v) + '. ' + F(v) + ' ' + cmT + '? ' +
                (yes ? 'Так — ' + acc + ' = ' + w + ' = ' + F(now) + '.' : 'Ні — ' + acc + ' не змінюється: ' + F(now) + '.');
              return;
            }
            S.log.push([j, F(v), w ? w + ' = ' + F(now) : F(now)]);
            S.say = 'i = ' + j + ': ' + NM + '[' + j + '] = ' + F(v) + '. ' +
              (mode === 'sumpos' && !(v.v > 0) ? F(v) + ' > 0? Ні — ' + acc + ' не змінюється: ' + F(now) + '.'
                : (mode === 'sumpos' ? F(v) + ' > 0? Так. ' : '') + acc + ' = ' + w + ' = ' + F(now) + '.');
          } else {
            S.a[j] = apply(v, fx); S.chg = j;
            S.say = 'i = ' + j + ': ' + NM + '[' + j + '] було ' + F(v) + ', ' + opWord(fx) + ' → ' + F(S.a[j]) + '.' +
              (j === m - 1 ? ' Це остання шафка: range(' + m + ') дає номери від 0 до ' + (m - 1) + '.' : '');
          }
        }});
      })(j);
      steps.push({ line: PRL, run: function(S){
        S.ptr = -1; S.hi = -1;
        var what = cm ? 'стільки елементів ' + cmT : { sum: 'сума всіх елементів', prod: 'добуток усіх елементів', sumsq: 'сума квадратів усіх елементів', sumpos: 'сума додатних елементів' }[mode];
        S.out[PRL] = accum ? F(S.acc.x) : '[' + S.a.map(F).join(', ') + ']';
        S.say = 'Цикл пройшов усі ' + m + ' шафок. ' + (accum ? 'У ' + acc + ' — ' + F(S.acc.x) + ': це ' + what + '.' : 'Кожне значення змінено на місці.');
      }});
    }
  });

  /* розмітка */
  box.textContent = '';
  var wrap = el('div','ar-wrap'), code = el('div','ar-code'), right = el('div','ar-right');
  var lnEls = lines.map(function(t){
    var d = el('div','ar-ln'), tx = el('span','ar-tx'), out = el('span','ar-out');
    tx.textContent = t; d.appendChild(tx); d.appendChild(out); code.appendChild(d); return d;
  });
  var row = el('div','ar-row'), accEl = el('div','ar-acc'), logEl = el('table','ar-log'), left = el('div','ar-left');
  right.appendChild(row); right.appendChild(accEl);
  left.appendChild(code); left.appendChild(logEl);           /* журнал — під кодом, ліва колонка нижча */
  wrap.appendChild(left); wrap.appendChild(right); box.appendChild(wrap);
  var say = asay(box);
  var marks = el('div','hmk');
  marks.innerHTML = new Array(steps.length + 1).join('<i class="hide"></i>');
  box.appendChild(marks);

  function cell(k, x, S){
    var c = el('div','ar-c'), v = el('b','ar-v'), ix = el('span','ar-i'), nm = el('small','ar-n'), pt = el('span','ar-p');
    v.textContent = x ? (x.s === ' ' ? '␣' : F(x)) : '?'; ix.textContent = k; nm.textContent = NM + '[' + k + ']'; pt.textContent = 'i = ' + k;
    c.appendChild(pt); c.appendChild(v); c.appendChild(ix); c.appendChild(nm);
    if(S.hi === k) c.classList.add('hi');
    if(S.chg === k) c.classList.add('chg');
    if(S.add === k) c.classList.add('add');
    if(S.ptr === k) c.classList.add('ptr');
    if(S.ptr > k) c.classList.add('past');
    if(!x) c.classList.add('ghost');
    if(S.cnt){ c.classList.add('cnt'); c.setAttribute('data-c', k + 1); }
    if(S.sel && S.sel.length){ var at = S.sel.indexOf(k); if(at >= 0){ c.classList.add('sel'); if(S.selNum){ c.classList.add('cnt'); c.setAttribute('data-c', at + 1); } } else if(x) c.classList.add('off'); }
    if(S.stop === k) c.classList.add('stop');
    if(S.mv >= 0 && k >= S.mv && x) c.classList.add('mv');
    if(NEG && x){ var ng = el('span','ar-ng'); ng.textContent = k - S.a.length; c.appendChild(ng); }
    return c;
  }
  box.__at = -1;
  box.__paint = function(){
    var st = 0;
    $$('i.hide', marks).forEach(function(x){ if(x.classList.contains('on')) st++; });
    if(st === box.__at) return;
    box.__at = st;
    var S = { a: init.map(function(x){ return x.s != null ? { s: x.s } : { v: x.v, f: x.f }; }), out: {}, err: {}, note: {}, hi: -1, chg: -1, add: -1, ptr: -1, ghost: -1, cnt: 0, acc: null, log: null, say: '',
              sel: null, selNum: 0, stop: -1, mv: -1, best: -1 };
    var cur = -1, done = {};
    for(var k = 0; k < st; k++){
      if(S.acc) S.acc.flash = 0;
      S.hi = S.chg = S.add = S.ghost = S.stop = S.mv = -1; S.cnt = 0; S.sel = null; S.selNum = 0;
      steps[k].run(S); cur = steps[k].line; done[cur] = 1;
    }
    lnEls.forEach(function(d, i){
      d.classList.toggle('now', i === cur);
      d.classList.toggle('done', !!done[i] && i !== cur);
      var o = d.lastChild; o.textContent = S.out[i] != null ? (S.note[i] ? '# ' : '→ ') + S.out[i] : '';
      d.classList.toggle('err', !!S.err[i]);
      d.classList.toggle('nt', !!S.note[i]);
    });
    row.textContent = '';
    S.a.forEach(function(x, k){ row.appendChild(cell(k, x, S)); });
    if(S.ghost >= 0) row.appendChild(cell(S.ghost, null, S));
    accEl.textContent = '';
    if(S.acc){ accEl.style.display = ''; var an = el('span'), av = el('b');
      an.textContent = S.acc.n + ' = '; av.textContent = F(S.acc.x);
      accEl.appendChild(an); accEl.appendChild(av); accEl.classList.toggle('flash', !!S.acc.flash); }
    else accEl.style.display = 'none';
    /* журнал циклу: те, що учні пишуть у зошит стовпчиком, лишається на екрані */
    logEl.textContent = '';
    if(S.log && S.log.length){
      logEl.style.display = '';
      var hr = el('tr'); ['i', NM + '[i]', S.logN].forEach(function(t){ var th = el('th'); th.textContent = t; hr.appendChild(th); });
      logEl.appendChild(hr);
      S.log.forEach(function(r, q){ var tr = el('tr'); if(q === S.log.length - 1 && S.ptr >= 0) tr.className = 'now';
        r.forEach(function(t){ var td = el('td'); td.textContent = t; tr.appendChild(td); }); logEl.appendChild(tr); });
    } else logEl.style.display = 'none';
    say.textContent = st === 0 && STR
      ? 'Рядок ' + NM + ' = ' + qs(Sx(init)) + ' — ' + init.length + ' символів, кожен у своїй шафці з номером. Що виведе код? Спершу прогноз, потім пробіл.'
      : st === 0
      ? (init.length ? 'Список ' + NM + ' — ' + init.length + ' шафок у ряд. Під кожною — її номер (індекс).'
                     : 'Список ' + NM + ' = [] порожній: шафок ще немає.') + ' Що виведе код? Спершу прогноз, потім пробіл.'
      : S.say;
    fit();
  };
  box.__paint();
});

/* ─────────────────────────────────────────────────────────────────────
   C55 · .bal — рівняння як терези: що робиш з однією шальою — те саме з другою
     <div class="bal" data-eq="8x + 22 = 110" data-ops="-22|:8"></div>
       Ліва шаля — мішечки x (скільки разів x) і гиря з числом (або червона
       кулька «−9» для x − 9), права — гиря з числом. Записи в зошит
       стовпчиком ростуть праворуч (.box.nb).
       Дії (через «|»):
         -22   два пробіли: знімаємо 22 зліва — терези хиляться; знімаємо
               22 справа — знову рівно, у зошит «8x = 110 − 22 = 88»
         +9    так само, але додаємо (для x − 9 = 75)
         :8    один пробіл: 8 мішечків → 1, гиря ділиться на 8 рівних частин
       Останній пробіл — перевірка підстановкою в початкове рівняння.
       data-x="y" — інша буква.
   ───────────────────────────────────────────────────────────────────── */
$$('.bal').forEach(function(box){
  var X = box.dataset.x || 'x';
  var eq = String(box.dataset.eq || 'x + 15 = 40').replace(/−/g, '-').replace(/\s+/g, '');
  var m = /^(\d*)([a-zа-яіїєґ])(?::(\d+))?([+-]\d+)?=(\d+)$/i.exec(eq);
  if(!m){ box.textContent = 'bal: не розібрано рівняння ' + eq; return; }
  if(m[2]) X = m[2];
  var A0 = m[1] ? +m[1] : 1, D0 = m[3] ? +m[3] : 1, B0 = m[4] ? +m[4] : 0, C0 = +m[5];
  var ops = String(box.dataset.ops || (B0 > 0 ? '-' + B0 : B0 < 0 ? '+' + (-B0) : '') + (A0 > 1 ? '|:' + A0 : '') + (D0 > 1 ? '|*' + D0 : ''))
    .split('|').filter(Boolean);
  function mx(){ return '<span class="m">' + X + '</span>'; }
  function lhs(a, b, d){
    return (a > 1 ? a : '') + mx() + (d > 1 ? ' : ' + d : '') + (b > 0 ? ' + ' + b : b < 0 ? ' − ' + (-b) : '');
  }
  /* кроки: функції над станом */
  var steps = [];
  ops.forEach(function(o){
    var k = o.charAt(0), n = +o.slice(1);
    if(k === '-' || k === '+'){
      var sg = k === '-' ? -1 : 1, w = k === '-' ? 'знімаємо' : 'додаємо';
      steps.push(function(S){
        S.b += sg * n; S.tilt = sg; S.ghostL = k === '-' ? n : 0;
        S.say = 'З лівої шальки ' + w + ' ' + n + (k === '-' ? '' : ' — кулька «−' + n + '» гаситься') +
          '. Терези ' + (sg < 0 ? 'піднялись зліва' : 'опустились зліва') + ': рівноваги немає! Що зробити з правою шалькою?';
      });
      steps.push(function(S){
        var was = S.c; S.c += sg * n; S.tilt = 0; S.ghostL = 0; S.oldR = was;
        S.rec.push(lhs(S.a, S.b, S.d) + ' = ' + was + (k === '-' ? ' − ' : ' + ') + n + ' = <b>' + S.c + '</b>');
        S.say = 'З правої — те саме: ' + w + ' ' + n + '. ' + was + (k === '-' ? ' − ' : ' + ') + n + ' = ' + S.c + '. Знову рівно.';
      });
    } else if(k === '*'){
      steps.push(function(S){
        var was = S.c; S.c = was * n; S.d = 1; S.mul = n; S.oldR = was;
        S.rec.push(lhs(S.a, S.b, S.d) + ' = ' + was + ' · ' + n + ' = <b>' + S.c + '</b>');
        S.say = 'Зліва лише ' + n + '-а частина мішечка (' + X + ' : ' + n + '). Беремо обидві шальки ' + n + ' рази: ' + n +
          ' частин складаються в цілий мішечок, а справа ' + was + ' · ' + n + ' = ' + S.c + '. Ділення прибирає множення — і навпаки.';
      });
    } else if(k === ':'){
      steps.push(function(S){
        var was = S.c; S.c = was / n; S.a = S.a / n; S.split = n; S.oldR = was;
        S.rec.push(lhs(S.a, S.b, S.d) + ' = ' + was + ' : ' + n + ' = <b>' + S.c + '</b>');
        S.say = 'Зліва ' + n + ' однакових мішечків — ділимо обидві шальки на ' + n + ' рівних частин і лишаємо одну. ' + was + ' : ' + n + ' = ' + S.c + '.';
      });
    }
  });
  steps.push(function(S){
    var v = S.c, l = A0 * v / D0 + B0;
    S.check = (A0 > 1 ? A0 + ' · ' + v : v) + (D0 > 1 ? ' : ' + D0 : '') + (B0 > 0 ? ' + ' + B0 : B0 < 0 ? ' − ' + (-B0) : '') + ' = ' + l + (l === C0 ? ' ✓' : ' ✗');
    S.say = 'Перевірка: ставимо ' + v + ' замість ' + X + ' у початкове рівняння — ' + S.check + '. Корінь знайдено.';
  });

  box.textContent = '';
  var wrap = el('div','bl-wrap'), scale = el('div','bl-scale'), beam = el('div','bl-beam');
  var panL = el('div','bl-pan l'), panR = el('div','bl-pan r'), stand = el('div','bl-stand');
  beam.appendChild(panL); beam.appendChild(panR);
  scale.appendChild(beam); scale.appendChild(stand);
  var rec = el('div','box nb bl-rec');
  wrap.appendChild(scale); wrap.appendChild(rec); box.appendChild(wrap);
  var say = asay(box);
  var marks = el('div','hmk');
  marks.innerHTML = new Array(steps.length + 1).join('<i class="hide"></i>');
  box.appendChild(marks);

  function bags(a){
    var h = '';
    if(a <= 8) for(var i = 0; i < a; i++) h += '<span class="bl-bag">' + X + '</span>';
    else h = '<span class="bl-bag wide">' + a + X + '</span>';
    return h;
  }
  box.__at = -1;
  box.__paint = function(){
    var st = 0;
    $$('i.hide', marks).forEach(function(x){ if(x.classList.contains('on')) st++; });
    if(st === box.__at) return;
    box.__at = st;
    var S = { a: A0, b: B0, c: C0, d: D0, tilt: 0, ghostL: 0, split: 0, mul: 0, oldR: null, rec: [], check: '', say: '' };
    for(var k = 0; k < st; k++){ S.split = 0; S.mul = 0; S.oldR = null; steps[k](S); }
    var L = S.d > 1 ? '<span class="bl-bag part">' + X + ' : ' + S.d + '</span>' : bags(S.a);
    if(S.mul) L = '<span class="bl-bag">' + X + '</span>';
    if(S.split) L = '<span class="bl-bag">' + X + '</span><span class="bl-cut">' + bags(S.split - 1) + '</span>';
    if(S.b > 0) L += '<span class="bl-w">' + S.b + '</span>';
    if(S.b < 0) L += '<span class="bl-ball">−' + (-S.b) + '</span>';
    if(S.ghostL) L += '<span class="bl-w gone">' + S.ghostL + '</span>';
    panL.innerHTML = '<div class="bl-in">' + L + '</div>';
    panR.innerHTML = S.mul ? '<div class="bl-in"><span class="bl-w big"><s>' + S.oldR + ' · ' + S.mul + '</s> ' + S.c + '</span></div>' : '<div class="bl-in"><span class="bl-w big">' +
      (S.oldR != null ? '<s>' + S.oldR + '</s> ' : '') + S.c + '</span></div>';
    scale.style.setProperty('--tilt', S.tilt);
    var h = '<div class="bl-l0">' + lhs(A0, B0, D0) + ' = ' + C0 + '</div>';
    S.rec.forEach(function(r, i){ h += '<div class="bl-l' + (i === S.rec.length - 1 && !S.check ? ' now' : '') + '">' + r + '</div>'; });
    if(S.check) h += '<div class="bl-l ck">Перевірка: ' + S.check + '</div>';
    rec.innerHTML = h;
    say.textContent = st === 0
      ? 'Рівняння — це терези в рівновазі: ліва частина важить стільки ж, скільки права. Наша мета — щоб зліва лишився один мішечок ' + X + '.'
      : S.say;
    fit();
  };
  box.__paint();
});

/* ─────────────────────────────────────────────────────────────────────
   C56 · .receipt — касовий чек: ціна · кількість = вартість (5-З, 13.11.2026)
     <div class="receipt" data-price="15" data-n="4" data-item="🍦" data-name="морозиво"></div>
     Пробіл: у кошик по одному падають товари з ціником, у чеку росте рядок
     за рядком і «Разом» 15, 30, 45, 60; далі 15 · 4 = 60 з підписами
     «ціна · кількість = вартість»; останній крок — формула C = a · n.
     data-mode="price" data-sum="60" data-n="3" — ЦІНА: чек на 60 грн відомий,
       ціники «? грн»; кроками кожен товар отримує свою рівну частку, далі
       60 : 3 = 20 «вартість : кількість = ціна», формула a = C : n.
     data-mode="count" data-sum="300" data-price="75" — КІЛЬКІСТЬ: у гаманці
       300 грн, купуємо по одному, «лишилось 225, 150 …» до нуля; далі
       300 : 75 = 4 «вартість : ціна = кількість», формула n = C : a.
     data-unit="грн" (гроші), data-per="кг" — одиниця товару (типово «шт.»).
     Кількість — до 8.
   ───────────────────────────────────────────────────────────────────── */
$$('.receipt').forEach(function(box){
  var md = /^(price|count)$/.test(box.dataset.mode || '') ? box.dataset.mode : 'cost';
  var a = parseInt(box.dataset.price, 10) || 0, n = parseInt(box.dataset.n, 10) || 0, C = parseInt(box.dataset.sum, 10) || 0;
  if(md === 'cost'){ a = a || 15; n = n || 4; C = a * n; }
  else if(md === 'price'){ n = n || 3; C = C || 60; a = Math.round(C / n); }
  else { a = a || 75; C = C || 300; n = Math.round(C / a); }
  n = Math.max(1, Math.min(8, n));
  var U = box.dataset.unit || 'грн', P = box.dataset.per || 'шт.', item = box.dataset.item || '🛒', nm = box.dataset.name || 'товар';
  box.textContent = '';
  var wrap = el('div','rc-w'), cart = el('div','rc-cart'), bill = el('div','rc-bill'), its = [], lines = [];
  for(var i = 0; i < n; i++){
    var it = el('div','rc-it'); it.innerHTML = '<span class="e">' + item + '</span><b>' + (md === 'price' ? '?' : a) + ' ' + U + '</b>';
    cart.appendChild(it); its.push(it);
  }
  var head = el('div','rc-h'); head.textContent = md === 'count' ? 'У гаманці: ' + C + ' ' + U : 'Чек';
  bill.appendChild(head);
  for(var j = 0; j < n; j++){
    var ln = el('div','rc-ln'); ln.innerHTML = '<span>' + (j + 1) + '. ' + nm + ', 1 ' + P + '</span><span>' + a + ' ' + U + '</span>';
    bill.appendChild(ln); lines.push(ln);
  }
  var tot = el('div','rc-tot'); bill.appendChild(tot);
  wrap.appendChild(cart); wrap.appendChild(bill); box.appendChild(wrap);
  var L = md === 'cost' ? [[a,'ціна','a'],['·'],[n,'кількість','n'],['='],[C,'вартість','C']]
        : md === 'price' ? [[C,'вартість','C'],[':'],[n,'кількість','n'],['='],[a,'ціна','a']]
        : [[C,'вартість','C'],[':'],[a,'ціна','a'],['='],[n,'кількість','n']];
  var mul = el('div','rc-mul');
  mul.innerHTML = L.map(function(x){ return x.length === 1 ? '<span class="o">' + x[0] + '</span>'
      : '<span class="f ' + x[2] + '"><em>' + x[0] + '</em><small>' + x[1] + '</small></span>'; }).join('');
  var fm = el('div','rc-fm');
  fm.innerHTML = md === 'cost' ? '<i class="C">C</i> = <i class="a">a</i> · <i class="n">n</i>'
    : md === 'price' ? '<i class="a">a</i> = <i class="C">C</i> : <i class="n">n</i>'
    : '<i class="n">n</i> = <i class="C">C</i> : <i class="a">a</i>';
  box.appendChild(mul); box.appendChild(fm);
  var say = asay(box);
  var marks = el('div','hmk');
  marks.innerHTML = new Array(n + 3).join('<i class="hide"></i>');
  box.appendChild(marks);
  function pl(k, f1, f2, f5){ k = Math.abs(k) % 100; var k1 = k % 10;
    return k > 10 && k < 20 ? f5 : k1 === 1 ? f1 : k1 >= 2 && k1 <= 4 ? f2 : f5; }

  box.__at = -1;
  box.__paint = function(){
    var st = 0;
    $$('i.hide', marks).forEach(function(x){ if(x.classList.contains('on')) st++; });
    if(st === box.__at) return;
    box.__at = st;
    var k = Math.min(st, n);
    its.forEach(function(e, q){
      e.classList.toggle('on', md === 'price' || q < k);
      e.classList.toggle('now', q === k - 1 && st <= n);
      if(md === 'price') $('b', e).textContent = (q < k ? a : '?') + ' ' + U;
    });
    lines.forEach(function(e, q){ e.classList.toggle('on', q < k); e.classList.toggle('now', q === k - 1 && st <= n); });
    tot.textContent = md === 'cost' ? 'Разом: ' + (a * k) + ' ' + U
      : md === 'price' ? 'Разом: ' + C + ' ' + U + (k && k < n ? ' · розподілили ' + (a * k) : '')
      : 'Лишилось: ' + (C - a * k) + ' ' + U;
    mul.classList.toggle('on', st > n);
    fm.classList.toggle('on', st > n + 1);
    say.textContent = md === 'cost'
      ? (st === 0 ? '1 ' + P + ' коштує ' + a + ' ' + U + ' — це ціна. Пробіл — кладемо в кошик по одному.'
        : st <= n ? 'У кошику ' + k + '. У чеку ще рядок по ' + a + ' ' + U + ': разом ' + (a * k) + '.'
        : st === n + 1 ? 'Не додаємо ' + a + ' ' + n + ' ' + pl(n,'раз','рази','разів') + ' — множимо: ціна на кількість. Те, що в «Разом», — вартість.'
        : 'Вартість дорівнює ціні, помноженій на кількість: C = a · n.')
      : md === 'price'
      ? (st === 0 ? 'За ' + n + ' ' + P + ' — ' + C + ' ' + U + ' разом. Скільки коштує 1 ' + P + '? Пробіл — ділимо чек порівну.'
        : st <= n ? 'На кожен по ' + a + ' ' + U + '. Розподілили ' + (a * k) + ' з ' + C + '.'
        : st === n + 1 ? 'Вартість ділимо на кількість — отримуємо ціну: ' + C + ' : ' + n + ' = ' + a + '.'
        : 'Ціна дорівнює вартості, поділеній на кількість: a = C : n.')
      : (st === 0 ? 'Маємо ' + C + ' ' + U + ', 1 ' + P + ' коштує ' + a + '. Скільки купимо? Пробіл — купуємо по одному.'
        : st <= n ? 'Купили ' + k + '. Лишилось ' + (C - a * k) + ' ' + U + (C - a * k ? '.' : ' — гроші закінчились.')
        : st === n + 1 ? 'Скільки разів ціна вміщається у вартості — стільки й купимо: ' + C + ' : ' + a + ' = ' + n + '.'
        : 'Кількість дорівнює вартості, поділеній на ціну: n = C : a.');
    fit();
  };
  box.__paint();
});

/* ─────────────────────────────────────────────────────────────────────
   C57 · .eqop — рівняння: що з лівою частиною, те саме з правою (5-З, 13.11.2026)
     <div class="eqop" data-eq="7x + 9 = 72"></div>
     Угорі дві рамки: «ліва частина» = «права частина», праворуч — дія за
     рискою «| − 9», як пишуть у класі. Внизу (.box.nb) росте запис у зошит:
       7x + 9 = 72 | − 9
       7x = 63     | : 7
       x = 9       і перевірка.
     На кожну дію чотири пробіли: дія за рискою → вона в лівій частині
     (7x + 9 − 9) → та сама в правій (72 − 9) → нове рівняння рядком.
     Останній пробіл — перевірка підстановкою.
     Вигляд рівнянь: kx = c, x + b = c, x − b = c, kx ± b = c, x : a = c,
     x : a ± b = c. Дії підбираються самі. data-x="y" — інша буква.
     data-steps — будь-яке лінійне рівняння, кроки пише автор, як у зошиті
     (рядки через «;», дія за «|»; останній рядок — корінь):
       data-steps="2(x + 3) + 4 = 20 | − 4; 2(x + 3) = 16 | : 2; x + 3 = 8 | − 3; x = 5"
       data-steps="5x + 4 = 2x + 25 | − 2x; 3x + 4 = 25 | − 4; 3x = 21 | : 3; x = 7"
     Перевірку двигун рахує сам (підстановка в обидві частини).
     data-full — детальний запис у зошит (5-З, 16.11.2026: «більше детально
     писати у зошит по усім діям»): після кожної дії ще рядок, де вона
     виконана з обома частинами (7x + 9 − 9 = 72 − 9), а перевірка — по
     одній дії (7 · 9 + 9 = 63 + 9 = 72).
   ───────────────────────────────────────────────────────────────────── */
$$('.eqop').forEach(function(box){
  var X = box.dataset.x || 'x';
  var XV = '<i class="v">' + X + '</i>';
  function IT(t){ return String(t).replace(/-/g, '−').split(X).join(XV); }
  var S, ops, x0, chk, MAN = !!box.dataset.steps;
  if(MAN){
    var rows0 = box.dataset.steps.split(';').map(function(z){ return z.trim(); }).filter(Boolean);
    S = []; ops = [];
    rows0.forEach(function(z, i){
      var pp = z.split('|'), lr = pp[0].split('=');
      S.push({lt: IT(lr[0].trim()), rt: IT((lr[1] || '').trim()), L0: lr[0].trim(), R0: (lr[1] || '').trim()});
      if(i < rows0.length - 1){
        var o2 = (pp[1] || '').trim().replace(/-/g, '−');
        ops.push({o: o2.charAt(0), v: IT(o2.slice(1).trim())});
      }
    });
    x0 = S[S.length - 1].R0;
    var sub = function(t){   /* 5x → 5 · 7, 2(x → 2(…, x → 7 */
      return t.replace(/-/g, '−').replace(new RegExp('(\\d)' + X, 'g'), '$1 · ' + x0).split(X).join(x0); };
    var val = function(t){
      var e = sub(t).replace(/−/g, '-').replace(/·/g, '*').replace(/:/g, '/').replace(/(\d)\s*\(/g, '$1*(');
      if(!/^[\d\s+\-*\/().]+$/.test(e)) return '?';
      try { var v = Function('return (' + e + ')')(); return Math.round(v * 1000) / 1000; } catch(er){ return '?'; }
    };
    var L0 = S[0].L0, R0 = S[0].R0, lv = val(L0), rv = val(R0);
    chk = sub(L0) + ' = ' + lv + (R0.indexOf(X) >= 0 ? ', ' + sub(R0) + ' = ' + rv : '') + (lv === rv ? '' : ' ≠ ' + rv);
  } else {
  var eq = String(box.dataset.eq || '7x + 9 = 72').replace(/−/g, '-').replace(/\s+/g, '');
  var m = /^(\d*)([a-zа-яіїєґ])(?::(\d+))?([+-]\d+)?=(\d+)$/i.exec(eq);
  if(!m) return;
  S = [{k: m[1] ? +m[1] : 1, d: m[3] ? +m[3] : 1, b: m[4] ? +m[4] : 0, r: +m[5]}];
  ops = []; var p0 = S[0];
  if(p0.b > 0) ops.push({o:'−', v:p0.b}); else if(p0.b < 0) ops.push({o:'+', v:-p0.b});
  if(p0.k > 1) ops.push({o:':', v:p0.k});
  if(p0.d > 1) ops.push({o:'·', v:p0.d});
  ops.forEach(function(op){
    var p = S[S.length - 1], q = {k:p.k, d:p.d, b:p.b, r:p.r};
    if(op.o === '−'){ q.b = 0; q.r = p.r - op.v; }
    else if(op.o === '+'){ q.b = 0; q.r = p.r + op.v; }
    else if(op.o === ':'){ q.k = 1; q.r = p.r / op.v; }
    else { q.d = 1; q.r = p.r * op.v; }
    S.push(q);
  });
  function L(s){ var t = (s.k > 1 ? s.k : '') + XV; if(s.d > 1) t += ' : ' + s.d;
    if(s.b > 0) t += ' + ' + s.b; else if(s.b < 0) t += ' − ' + (-s.b); return t; }
  function N(v){ return v < 0 ? '−' + (-v) : String(v); }
  x0 = S[S.length - 1].r; var o = S[0];
  chk = (o.k > 1 ? o.k + ' · ' : '') + x0 + (o.d > 1 ? ' : ' + o.d : '') + (o.b > 0 ? ' + ' + o.b : o.b < 0 ? ' − ' + (-o.b) : '') + ' = ' + o.r;
  S.forEach(function(q){ q.lt = L(q); q.rt = N(q.r); });
  }
  function OP(op){ return '<b class="op">' + op.o + ' ' + op.v + '</b>'; }
  var FULL = box.hasAttribute('data-full');
  /* «7 · 9 + 9» → «7 · 9 + 9 = 63 + 9 = 72»: по одній дії, спершу найглибші
     дужки, у них спершу · і :, потім + і − зліва направо */
  function chain(t){
    var e = String(t).replace(/-/g, '−').replace(/\s+/g, ' ').trim(), out = [e], n = 0;
    var R = function(v){ return Math.round(v * 1000) / 1000; };
    var one = function(g){
      var m1 = /(−?\d+(?:\.\d+)?) ([·:]) (\d+(?:\.\d+)?)/.exec(g) || /(−?\d+(?:\.\d+)?) ([+−]) (\d+(?:\.\d+)?)/.exec(g);
      if(!m1) return null;
      var a = +m1[1].replace('−', '-'), b = +m1[3], v = m1[2] === '·' ? a * b : m1[2] === ':' ? a / b : m1[2] === '+' ? a + b : a - b;
      return g.slice(0, m1.index) + String(R(v)).replace('-', '−') + g.slice(m1.index + m1[0].length);
    };
    while(n++ < 20){
      var pm = /\(([^()]*)\)/.exec(e), nx;
      if(pm){
        var g = one(pm[1]);
        var pre = e.slice(0, pm.index), post = e.slice(pm.index + pm[0].length);
        if(g === null){ e = pre.replace(/(\d)\s*$/, '$1 · ') + pm[1] + post; continue; }   /* лишилось число — дужки геть */
        nx = / [+−·:] /.test(g) ? pre + '(' + g + ')' + post : pre.replace(/(\d)\s*$/, '$1 · ') + g + post;
      } else { nx = one(e); if(nx === null) break; }
      e = nx; out.push(e);
    }
    return out.join(' = ');
  }
  if(FULL){
    if(MAN){
      var L0f = S[0].L0, R0f = S[0].R0;
      var subf = function(t){ return t.replace(/-/g, '−').replace(new RegExp('(\\d)' + X, 'g'), '$1 · ' + x0).replace(new RegExp('(\\d)\\(', 'g'), '$1 · (').split(X).join(x0); };
      chk = chain(subf(L0f)) + (R0f.indexOf(X) >= 0 ? ';  ' + chain(subf(R0f)) : '');
    } else {
      chk = chain(chk.split(' = ')[0]);
    }
  }

  box.textContent = '';
  var top = el('div','eo-w');
  var ls = el('div','eo-s'), rs = el('div','eo-s'), eqs = el('span','eo-eq'), act = el('span','eo-a');
  ls.innerHTML = '<small>ліва частина</small><div class="t"></div>';
  rs.innerHTML = '<small>права частина</small><div class="t"></div>';
  eqs.textContent = '=';
  top.appendChild(ls); top.appendChild(eqs); top.appendChild(rs); top.appendChild(act);
  var rec = el('div','box nb eo-rec'), grd = el('div','eo-g'), rows = [];
  rec.appendChild(grd);
  var mids = [];
  S.forEach(function(s, i){
    var ln = el('div','ln');
    ln.innerHTML = '<span class="e">' + s.lt + ' = ' + s.rt + '</span>' + (ops[i] ? '<span class="bar">| ' + ops[i].o + ' ' + ops[i].v + '</span>' : '');
    grd.appendChild(ln); rows.push(ln);
    if(FULL && ops[i]){   /* дія, виконана з обома частинами */
      var mn = el('div','ln mid'), oo = ' ' + ops[i].o + ' ' + ops[i].v;
      mn.innerHTML = '<span class="e">' + s.lt + oo + ' = ' + s.rt + oo + '</span><span class="bar"></span>';
      grd.appendChild(mn); mids.push(mn);
    }
  });
  var ck = el('div','ck'); ck.textContent = 'Перевірка: ' + chk + ' ✓'; rec.appendChild(ck);
  var wrap = el('div','eo'); wrap.appendChild(top); wrap.appendChild(rec); box.appendChild(wrap);
  var say = asay(box);
  var marks = el('div','hmk');
  marks.innerHTML = new Array(ops.length * 4 + 2).join('<i class="hide"></i>');
  box.appendChild(marks);

  box.__at = -1;
  box.__paint = function(){
    var st = 0;
    $$('i.hide', marks).forEach(function(x){ if(x.classList.contains('on')) st++; });
    if(st === box.__at) return;
    box.__at = st;
    var last = ops.length * 4, i = st >= last ? ops.length : Math.floor(st / 4), ph = st >= last ? 0 : st % 4;
    if(st > 0 && st <= last && st % 4 === 0){ i = st / 4; ph = 0; }
    var s = S[i], op = ops[i];
    var lt = s.lt, rt = s.rt;
    if(ph >= 2) lt += ' ' + OP(op);
    if(ph >= 3) rt += ' ' + OP(op);
    $('.t', ls).innerHTML = lt; $('.t', rs).innerHTML = rt;
    ls.classList.toggle('hot', ph === 2); rs.classList.toggle('hot', ph === 3);
    act.innerHTML = ph >= 1 ? '| ' + op.o + ' ' + op.v : '';
    act.classList.toggle('on', ph >= 1);
    rows.forEach(function(r, q){
      r.classList.toggle('on', q <= i);
      r.classList.toggle('now', q === i && st < last + 1);
      r.classList.toggle('wb', q < i || (q === i && ph >= 1));
    });
    mids.forEach(function(r, q){ r.classList.toggle('on', q < i || (q === i && ph >= 3 && st <= last)); });
    ck.classList.toggle('on', st > last);
    var what = !op ? '' : MAN ? 'Що заважає ' + X + '? Прибираємо: ' + op.o + ' ' + op.v.replace(/<[^>]+>/g, '')
      : op.o === '−' ? 'Число ' + op.v + ' додається — щоб його прибрати, віднімаємо ' + op.v
      : op.o === '+' ? 'Число ' + op.v + ' віднімається — щоб його прибрати, додаємо ' + op.v
      : op.o === ':' ? X + ' помножено на ' + op.v + ' — щоб лишився сам ' + X + ', ділимо на ' + op.v
      : X + ' поділено на ' + op.v + ' — щоб лишився сам ' + X + ', множимо на ' + op.v;
    var TX = function(h){ return String(h).replace(/<[^>]+>/g, ''); };
    var calc = op ? TX(s.rt) + ' ' + op.o + ' ' + TX(op.v) + ' = ' + TX(S[i + 1].rt) : '';
    say.textContent = st > last ? 'Перевірка: ставимо ' + x0 + ' замість ' + X + ' у початкове рівняння: ' + chk + ' ✓. Корінь знайдено.'
      : FULL && ph === 3 ? 'Те саме — з правою. У зошит: ' + $('.e', mids[i]).textContent + ', а праворуч рахуємо: ' + calc + '.'
      : st === 0 ? 'Ліва частина — до знака «=», права — після. Що робимо з лівою частиною, те саме робимо з правою — і рівність не порушується.'
      : i === ops.length ? 'Лишився сам ' + X + ': ' + X + ' = ' + TX(s.rt) + '. Останній пробіл — перевірка.'
      : ph === 0 ? 'Нове рівняння: ' + $('.e', rows[i]).textContent + '. Що ще заважає ' + X + '?'
      : ph === 1 ? what + '. Дію пишемо за рискою: | ' + op.o + ' ' + op.v + '.'
      : ph === 2 ? 'Ліва частина: ' + op.o + ' ' + op.v + '.'
      : 'Те саме — з правою: ' + calc + '.';
    fit();
  };
  box.__paint();
});

/* ─────────────────────────────────────────────────────────────────────
   C58 · .wrd — вікно Word: створити, налаштувати, зберегти, відкрити
   (5-З інф. 24, 19.11.2026). Брат .ppt для текстового процесора.
     <div class="wrd" data-mode="new" data-text="Тарас Шевченко|учень 5-З класу|Ліцей № 1"></div>
       «новий»: початковий екран Word → «Пустий документ» → порожня
       сторінка з курсором → кожен пробіл — ще один абзац (Enter).
     <div class="wrd" data-mode="page"></div>
       «параметри»: Макет → Розмір → A5; Поля → Настроювані поля → вікно
       «Параметри сторінки» (по 2 см) → поля штрихом; Орієнтація →
       Книжкова; Вигляд → «За шириною сторінки»; Основне → шрифт → розмір.
       data-size="A5" data-mg="2" data-font="Times New Roman" data-fsize="14".
     <div class="wrd" data-mode="save" data-name="Вправа 14" data-folder="5-З Шевченко"></div>
       «зберегти»: Файл → Зберегти як → Огляд → «Збереження документа»:
       своя папка → імʼя файлу, тип «Документ Word (*.docx)» → «Зберегти» →
       у рядку заголовка нове імʼя.
     <div class="wrd" data-mode="open" data-name="Вправа 14" data-folder="5-З Шевченко"></div>
       «відкрити»: Word запущено знову, файл у «Останніх» → «Відкрити» →
       «Відкриття документа», файл у своїй папці → «Відкрити» → текст на місці.
     data-text — абзаци документа через «|» (у режимах new, save, open).
     Кроки — пробілом (мітки .hmk); під вікном підпис: що зробили й навіщо.
   З 25.11.2026 (5-З інф. 25, § 15) — режими з вбудованим текстом (data-text не читають),
   масштаб «за шириною», праворуч угорі — клавіші чи дія мишею, внизу — буфер обміну:
     <div class="wrd" data-mode="sel"></div>   виділення: Shift + стрілки, двічі клацнути —
       слово, тричі — абзац, ліве поле — рядок, Ctrl + A — усе, клацання — зняти.
     <div class="wrd" data-mode="clip"></div>  вирізати / вставити (перемістити «Вівторок»),
       Delete не кладе в буфер, Ctrl + C — копія в буфері, текст на місці.
     <div class="wrd" data-mode="edit"></div>  три помилки: зайвий символ (Delete),
       пропущений (вставити), неправильний (Delete + правильний).
     <div class="wrd" data-mode="fmt"></div>   властивості символів: шрифт, розмір, К, колір
       для абзацу; П і Ж — для окремих слів.
     <div class="wrd" data-mode="ex15"></div>  вправа 15 (§ 15) точно за підручником: текст
       Arial 10; 1-й абзац Arial 12 К червоний; 2-й Times New Roman 14 П; 3-й 14 Ж,
       інтервал «Ущільнений» 0,8 пт (Ctrl + D → «Додатково»).
     <div class="wrd" data-mode="par" data-part="align|ind|int"></div>  § 16: абзаци — ¶, вирівнювання (центр, праворуч, за шириною),
                                              лінійка (перший рядок, лівий і правий відступ, виступ), вікно «Абзац», інтервали
     <div class="wrd" data-mode="gimn" data-part="paste"></div>  ПР № 4 (Гімн України): paste — вставити
       з буфера й розкласти рядки по абзацах; song — куплет (Calibri 30, Ж, жовтий на синьому).
     <div class="wrd" data-mode="gimn" data-part="join|p1|rest"></div>  ПР № 5 (абзаци Гімну, 5-З інф. 30, 11.12.2026):
       join — вісім абзаців → три (Delete перед ¶); p1 — куплет у вікні «Абзац» (за шириною, міжрядковий 0,8);
       rest — приспів за правим краєм, підпис по центру з інтервалом перед 15 пт, звірка зі зразком.
   ───────────────────────────────────────────────────────────────────── */
$$('.wrd').forEach(function(box){
  var md = /^(new|page|save|open|sel|clip|edit|fmt|ex15|gimn|par)$/.test(box.dataset.mode || '') ? box.dataset.mode : 'new';
  var RICH = /^(sel|clip|edit|fmt|ex15|gimn|par)$/.test(md);
  var PR5 = md === 'gimn' && /^(join|p1|rest)$/.test(box.dataset.part || '');   /* ПР № 5: абзаци Гімну */
  /* data-text="" — без абзаців: у режимі new лише створити документ */
  var TXT = String(box.hasAttribute('data-text') ? box.dataset.text : 'Тарас Шевченко|учень 5-З класу|Ліцей № 1').split('|').filter(function(t){ return t.trim(); });
  var NAME = box.dataset.name || 'Вправа 14', FOLD = box.dataset.folder || '5-З Шевченко';
  var SIZE = box.dataset.size || 'A5', MG = box.dataset.mg || '2';
  var FONT = box.dataset.font || 'Times New Roman', FS = box.dataset.fsize || '14';
  function E(t){ return String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'); }
  var SZ = ['A4 · 21 × 29,7 см', 'A5 · 14,8 × 21 см', 'Letter · 21,6 × 27,9 см'];
  var szi = SIZE === 'A4' ? 0 : SIZE === 'Letter' ? 2 : 1;
  /* стан вікна; кожен крок — латка до попереднього стану */
  var base = {title: 'Документ1', tab: 'home', hot: '', menu: null, start: 0, lines: 0, a5: 0, mg: 0, fit: 0,
              font: 'Calibri', fs: '11', bs: null, dlg: null, say: ''};
  var P = [];
  if(md === 'new'){
    P.push({start: 1, say: 'Запускаємо Word: «Пуск» → Word або ярлик на робочому столі. Відкрився початковий екран.'});
    P.push({start: 2, say: 'Клацаємо «Пустий документ» — створюємо новий документ.'});
    P.push({start: 0, say: 'Новий документ «Документ1». Курсор блимає там, де зʼявиться текст.'});
    TXT.forEach(function(t, i){
      P.push({lines: i + 1, say: 'Набираємо «' + t + '»' + (i < TXT.length - 1 ? ' і натискаємо Enter — новий абзац.' : '. Текст уведено.')});
    });
  } else if(md === 'page'){
    P.push({say: 'Документ створено. Спершу — параметри сторінки, потім текст.'});
    P.push({tab: 'layout', hot: 'size', menu: {k: 'size', it: SZ, pick: -1}, say: 'Вкладка «Макет» → «Розмір»: список розмірів паперу.'});
    P.push({menu: {k: 'size', it: SZ, pick: szi}, a5: szi === 1 ? 1 : 0, say: 'Обираємо ' + SZ[szi].split(' · ')[0] + (szi === 1 ? ' — сторінка стала меншою: удвічі менша за A4.' : '.')});
    P.push({hot: 'mg', menu: {k: 'mg', it: ['Звичайні', 'Вузькі', 'Широкі', 'Настроювані поля…'], pick: 3}, say: '«Поля» → «Настроювані поля…».'});
    P.push({menu: null, dlg: {k: 'mg'}, say: 'Вікно «Параметри сторінки»: верхнє, нижнє, ліве й праве — по ' + MG + ' см → «ОК».'});
    P.push({dlg: null, hot: '', mg: 1, say: 'Поля — штрихом: на них основного тексту не буде.'});
    P.push({hot: 'or', menu: {k: 'or', it: ['Книжкова', 'Альбомна'], pick: 0}, say: '«Орієнтація» → «Книжкова»: сторінка стоїть вертикально.'});
    P.push({tab: 'view', hot: 'fitw', menu: null, fit: 1, say: 'Вкладка «Вигляд» → «За шириною сторінки». Сторінка та сама — змінилось лише те, як її видно.'});
    P.push({tab: 'home', hot: 'font', font: FONT, say: 'Вкладка «Основне», група «Шрифт» → ' + FONT + '.'});
    P.push({hot: 'fs', fs: FS, say: 'Розмір — ' + FS + '. Накреслення звичайне: Ж, К, П не натиснуті.'});
  } else if(md === 'save'){
    base.lines = TXT.length;
    P.push({say: 'Текст набрано, але він лише в памʼяті компʼютера: закрили Word без збереження — і тексту немає.'});
    P.push({bs: {pick: 'saveas'}, say: '«Файл» → «Зберегти як».'});
    P.push({bs: {pick: 'saveas', hot: 'browse'}, say: '«Огляд» — папку обираємо самі.'});
    P.push({bs: null, dlg: {k: 'save', at: 'docs', hot: 'fold'}, say: 'Вікно «Збереження документа». Відкриваємо свою папку «' + FOLD + '».'});
    P.push({dlg: {k: 'save', at: 'fold', hot: 'name', typed: 1}, say: 'Імʼя файлу — «' + NAME + '». Тип — «Документ Word (*.docx)»: розширення .docx Word допише сам.'});
    P.push({dlg: {k: 'save', at: 'fold', hot: 'ok', typed: 1}, say: 'Кнопка «Зберегти».'});
    P.push({dlg: null, title: NAME, say: 'У рядку заголовка — «' + NAME + '»: файл збережено. Далі зберігаємо в той самий файл: Ctrl + S.'});
  } else if(RICH){
    base.fit = 1; base.kb = ''; base.ms = ''; base.clip = null;
    var CUR = '<span class="wd-cur"></span>';
    var hl = function(t, sub, cls, css){
      var i = t.indexOf(sub); if(i < 0) return E(t);
      return E(t.slice(0, i)) + '<span class="' + cls + '"' + (css ? ' style="' + css + '"' : '') + '>' + E(sub) + '</span>' + E(t.slice(i + sub.length));
    };
    var cu = function(t, sub){ var i = t.indexOf(sub); return E(t.slice(0, i)) + CUR + E(t.slice(i)); };
    var all = function(t, cls, css){ return '<span class="' + cls + '"' + (css ? ' style="' + css + '"' : '') + '>' + E(t) + '</span>'; };
    var A3 = ['Україна — найбільша за площею країна Європи.', 'Територію України омивають Чорне та Азовське моря.', 'Державними символами України є Гімн, Прапор і малий Герб.'];
    var pl = A3.map(E);
    var w = function(i, h){ var r = pl.slice(); r[i] = h; return r; };
    if(md === 'sel'){
      P.push({html: w(0, cu(A3[0], 'найбільша')), ms: 'клацнути', say: 'Щоб змінити частину тексту, її спершу виділяють. Ставимо курсор на початок фрагмента.'});
      P.push({html: w(0, hl(A3[0], 'найбільша', 'wd-sel')), ms: '', kb: 'Shift + →', say: 'Утримуємо Shift і натискаємо → : кожне натискання додає до виділення ще один символ. Виділене підсвічується.'});
      P.push({html: w(0, hl(A3[0], 'Європи', 'wd-sel')), kb: '', ms: 'двічі клацнути на слові', say: 'Мишею: двічі клацнути на слові — виділиться слово.'});
      P.push({html: w(1, all(A3[1], 'wd-sel')), ms: 'тричі клацнути на слові', say: 'Тричі клацнути на слові — виділиться весь абзац.'});
      P.push({html: w(2, all(A3[2], 'wd-sel')), ms: 'клацнути на лівому полі', say: 'Клацнути на лівому полі навпроти рядка — виділиться рядок. Двічі на лівому полі — абзац.'});
      P.push({html: A3.map(function(t){ return all(t, 'wd-sel'); }), ms: '', kb: 'Ctrl + A', say: 'Ctrl + A — виділиться весь текст документа.'});
      P.push({html: w(1, cu(A3[1], 'Чорне')), kb: '', ms: 'клацнути на сторінці', say: 'Щоб зняти виділення, клацаємо будь-де на сторінці. Курсор стає туди, де клацнули.'});
    } else if(md === 'clip'){
      var D = ['Понеділок', 'Середа', 'Вівторок', 'ааааа'], d = D.map(E);
      P.push({html: d, clip: '', say: 'Дні тижня переплутані: вівторок має стояти перед середою. А «ааааа» — зайвий рядок.'});
      P.push({html: [d[0], d[1], all(D[2], 'wd-sel'), d[3]], ms: 'двічі клацнути', say: 'Виділяємо «Вівторок».'});
      P.push({html: [d[0], d[1], d[3]], ms: '', kb: 'Ctrl + X', hot: 'cut', clip: D[2], say: 'Вирізати — Ctrl + X: фрагмент зник з документа, але не пропав — він у буфері обміну.'});
      P.push({html: [d[0], CUR + d[1], d[3]], kb: '', hot: '', ms: 'клацнути', say: 'Ставимо курсор на початок рядка «Середа» — туди, куди переносимо.'});
      P.push({html: [d[0], all(D[2], 'wd-fix'), d[1], d[3]], ms: '', kb: 'Ctrl + V', hot: 'paste', say: 'Вставити — Ctrl + V: фрагмент із буфера став на місце курсора. Вирізали й вставили — отже, перемістили.'});
      P.push({html: [d[0], d[2], d[1], all(D[3], 'wd-sel')], kb: '', hot: '', ms: 'двічі клацнути', say: 'Виділяємо зайве «ааааа».'});
      P.push({html: [d[0], d[2], d[1]], ms: '', kb: 'Delete', say: 'Delete — видалити: рядок зник, а в буфер не потрапив — там досі «Вівторок». Вирізане можна вставити, видалене — ні.'});
      P.push({html: [all(D[0], 'wd-sel'), d[2], d[1]], kb: 'Ctrl + C', hot: 'copy', clip: D[0], say: 'Копіювати — Ctrl + C: текст лишився на місці, а копія — у буфері. Вставляти її можна скільки завгодно разів.'});
    } else if(md === 'edit'){
      var ER = function(x){ return '<span class="wd-err">' + x + '</span>'; }, FX = function(x){ return '<span class="wd-fix">' + x + '</span>'; };
      var w1 = ['Украйїна', 'Укра' + CUR + 'йїна', 'Укра' + CUR + 'їна', 'Україна'], w2 = ['найбльша', 'найб' + CUR + 'льша', 'найб' + FX('і') + CUR + 'льша', 'найбільша'], w3 = ['площою', 'площ' + CUR + 'ою', 'площ' + CUR + 'ю', 'площ' + FX('е') + CUR + 'ю', 'площею'];
      var line = function(a, ea, b, eb, c, ec){ return [(ea ? ER(a) : a) + ' — ' + (eb ? ER(b) : b) + ' за ' + (ec ? ER(c) : c) + ' країна Європи.']; };
      P.push({html: line(w1[0], 1, w2[0], 1, w3[0], 1), say: 'Червона хвиля — слова з помилками. Помилки бувають трьох видів: зайвий символ, пропущений і неправильний.'});
      P.push({html: line(w1[1], 1, w2[0], 1, w3[0], 1), ms: 'клацнути', say: 'Зайвий символ «й». Ставимо курсор перед ним…'});
      P.push({html: line(w1[2], 0, w2[0], 1, w3[0], 1), ms: '', kb: 'Delete', say: '…і натискаємо Delete — він видаляє символ праворуч від курсора. Backspace видалив би символ ліворуч.'});
      P.push({html: line(w1[3], 0, w2[1], 1, w3[0], 1), kb: '', ms: 'клацнути', say: 'Пропущений символ: ставимо курсор між «б» і «л»…'});
      P.push({html: line(w1[3], 0, w2[2], 0, w3[0], 1), ms: '', kb: 'і', say: '…і набираємо «і». Решта слова посунулась праворуч.'});
      P.push({html: line(w1[3], 0, w2[3], 0, w3[1], 1), kb: '', ms: 'клацнути', say: 'Неправильний символ: «о» замість «е». Ставимо курсор перед ним…'});
      P.push({html: line(w1[3], 0, w2[3], 0, w3[2], 1), ms: '', kb: 'Delete', say: '…Delete — видаляємо неправильний символ…'});
      P.push({html: line(w1[3], 0, w2[3], 0, w3[3], 0), kb: 'е', say: '…і набираємо правильний «е». Помилок немає — червона хвиля зникла.'});
    } else if(md === 'gimn'){
      var GM = ['Ще не вмерла України і слава, і воля,', 'Ще нам, браття молодії, усміхнеться доля.', 'Згинуть наші воріженьки, як роса на сонці.', 'Запануєм і ми, браття, у своїй сторонці.', 'Приспів:', 'Душу й тіло ми положим за нашу свободу,', 'І покажем, що ми, браття, козацького роду.'];
      var Z0 = 'font-size:' + (box.dataset.part !== 'song' ? '1.02em' : '.9em'), gr = GM.map(function(t){ return all(t, '', Z0); });
      if(PR5){
        /* ПР № 5 (с. 98–99): Гімн після ПР № 4 — сім абзаців → три (Delete в кінці рядка), далі вікно «Абзац» на кожен */
        var KU = 'font-size:.86em;font-weight:800;color:#ffd500;background:#0057b8', PR = 'font-size:.86em;font-weight:800;color:#0057b8;background:#ffd500',
            AU = 'font-size:.86em;font-family:\'Times New Roman\',Times,serif;font-style:italic;text-decoration:underline';
        var AUT = all('П. Чубинський', '', AU);
        var ku = function(a, b){ return all(GM.slice(a, b).join(' '), '', KU); }, pr = function(a, b){ return all(GM.slice(a, b).join(' '), '', PR); };
        var seven = GM.map(function(t, i){ return all(t, '', i < 4 ? KU : PR); }).concat([AUT]);
        var V0 = {al: 'Ліворуч', l: '0 см', r: '0 см', fl: '(немає)', fv: '', b: '0 пт', a: '0 пт', ls: 'Одинарний', lv: ''};
        var V = function(p){ return Object.assign({}, V0, p); };
        base.pil = 1; base.pst = ['', '', ''];
        P.push({html: seven, say: 'Відкрили «Практична робота 4». Кнопка ¶ показує: знак абзацу — в кінці кожного рядка. Абзаців вісім, а треба три: куплет, приспів, підпис.'});
        P.push({html: [ku(0, 1) + CUR, ku(1, 2), ku(2, 3), ku(3, 4)].concat(seven.slice(4)), ms: 'клацнути в кінці рядка', say: 'Курсор — у кінець першого рядка, просто перед знаком ¶.'});
        P.push({html: [ku(0, 2) + CUR, ku(2, 3), ku(3, 4)].concat(seven.slice(4)), ms: '', kb: 'Delete', say: 'Delete видаляє знак ¶ праворуч від курсора: другий рядок приєднався до першого. Між словами — пробіл.'});
        P.push({html: [ku(0, 4), pr(4, 7), AUT], kb: 'Delete', pst: ['', '', ''], say: 'Так само в кінці 2-го і 3-го рядків: куплет — один абзац. У приспіві — двічі: «Приспів:» і два рядки злились у другий абзац. Підпис — третій.'});
        P.push({html: [CUR + ku(0, 4), pr(4, 7), AUT], kb: '', ms: 'правою кнопкою → «Абзац…»', dlg: {k: 'par', hot: 'al', v: V({al: 'За шириною'})}, say: 'Куплет: курсор у ньому (виділяти не треба) → правою кнопкою → «Абзац…». Вирівнювання — «За шириною».'});
        P.push({ms: '', dlg: {k: 'par', hot: 'ind', v: V({al: 'За шириною'})}, say: 'Відступи: ліворуч 0 см, праворуч 0 см, перший рядок — «(немає)».'});
        P.push({dlg: {k: 'par', hot: 'int', v: V({al: 'За шириною', ls: 'Множник', lv: '0,8'})}, say: 'Інтервал перед — 0 пт, після — 0 пт. Міжрядковий — «Множник», значення 0,8. «ОК».'});
        P.push({dlg: null, pst: ['text-align:justify;line-height:1.08', '', ''], say: 'Куплет рівний з обох боків, рядки стали тісніші: множник 0,8 — менше за одинарний.'});
        P.push({html: [ku(0, 4), CUR + pr(4, 7), AUT], ms: 'правою кнопкою → «Абзац…»', dlg: {k: 'par', hot: 'al', v: V({al: 'За правим краєм'})}, say: 'Приспів: курсор у ньому → «Абзац…». Вирівнювання — «За правим краєм», відступи 0, інтервали 0, міжрядковий — одинарний.'});
        P.push({ms: '', dlg: null, pst: ['text-align:justify;line-height:1.08', 'text-align:right', ''], say: 'Приспів притиснуто до правого краю.'});
        P.push({html: [ku(0, 4), pr(4, 7), CUR + AUT], ms: 'правою кнопкою → «Абзац…»', dlg: {k: 'par', hot: 'int', v: V({al: 'По центру', b: '15 пт'})}, say: 'Підпис: «Абзац…». Вирівнювання — «По центру», інтервал перед — 15 пт, міжрядковий — одинарний.'});
        P.push({ms: '', dlg: null, html: [ku(0, 4), pr(4, 7), AUT], pst: ['text-align:justify;line-height:1.08', 'text-align:right', 'text-align:center;margin-top:.9em'], say: 'Підпис посередині й відсунутий від приспіву на 15 пт — без порожнього Enter. Порівнюємо зі зразком на с. 99: збігається.'});
      } else if(box.dataset.part !== 'song'){
        var v1 = GM[0] + ' ' + GM[1], v2 = GM[2] + ' ' + GM[3], v3 = GM[5] + ' ' + GM[6];
        var lump = function(t){ return all(t, '', Z0); };
        P.push({html: [CUR], clip: 'текст Гімну', say: 'Текст Гімну знайшли в браузері, виділили й натиснули Ctrl + C — він у буфері обміну. У Word створили порожній документ.'});
        P.push({html: [lump(v1), lump(v2), lump(GM[4]), lump(v3) + CUR], kb: 'Ctrl + V', hot: 'paste', say: 'Вставити — Ctrl + V. Рядки злиплися: по два в одному абзаці. А за умовою кожен рядок — окремий абзац.'});
        P.push({html: [gr[0], CUR + gr[1], lump(v2), gr[4], lump(v3)], kb: 'Enter', hot: '', say: 'Курсор перед «Ще нам» → Enter: рядок став окремим абзацом.'});
        P.push({html: gr.slice(), kb: '', say: 'Так само ще двічі: перед «Запануєм» і перед «І покажем». Тепер сім абзаців: чотири рядки куплета, слово «Приспів:» і два рядки приспіву.'});
      } else {
        var gs = function(css){ return GM.map(function(t, i){ return i < 4 ? all(t, 'wd-sel', css) : gr[i]; }); };
        var G2 = 'font-size:1.1em', G3 = G2 + ';font-weight:800', G4 = G3 + ';color:#ffd500', G5 = G4 + ';background:#0057b8';
        P.push({html: gr.slice(), say: 'Текст на місці. Оформлюємо куплет — перші чотири абзаци. З чого починаємо?'});
        P.push({html: gs(Z0), ms: 'протягнути лівим полем', say: 'Виділяємо: протягуємо мишею лівим полем навпроти чотирьох рядків.'});
        P.push({html: gs(G2), ms: '', hot: 'fs', font: 'Calibri', fs: '30', say: 'Шрифт уже Calibri. Розмір → 30: літери стали великі.'});
        P.push({html: gs(G3), hot: 'b', say: 'Ж — жирний.'});
        P.push({html: gs(G4), hot: 'col', say: 'Колір шрифту (літера А) → жовтий. На білому жовте майже не видно — далі буде тло.'});
        P.push({html: GM.map(function(t, i){ return i < 4 ? all(t, '', G5) : gr[i]; }), hot: 'mk', say: 'Колір виділення тексту (маркер) → синій: це тло за літерами. Інтервал звичайний — його не змінюємо. Куплет готовий.'});
      }
    } else if(md === 'par'){
      /* § 16: властивості абзацу — вирівнювання, відступи (лінійка), інтервали; стиль <p> — у pst, лінійка — rul {f, l, r} в em */
      var PT = ['Абзац — частина тексту від одного натискання Enter до наступного. Він може мати кілька рядків.',
                'Рядки абзацу можна вирівняти за лівим краєм, по центру, за правим краєм або за шириною сторінки.',
                'Відступи й інтервали роблять текст охайним. Їх задають для кожного абзацу окремо.'];
      var pp = PT.map(E);
      var c = function(i){ var r = pp.slice(); r[i] = CUR + r[i]; return r; };
      var ind = function(f, l, r){ return 'padding-left:' + l + 'em;padding-right:' + r + 'em;text-indent:' + (f - l) + 'em'; };
      base.pst = ['', '', '']; base.pil = 0; base.rul = null;
      P.push({html: pp, say: 'Три абзаци. Де закінчується абзац? Там, де натиснули Enter.'});
      P.push({hot: 'pil', pil: 1, say: 'Основне → кнопка ¶ «Відобразити всі знаки»: знак ¶ стоїть у кінці кожного абзацу. На друк він не виходить.'});
      P.push({html: c(1), hot: '', ms: 'клацнути в абзаці', say: 'Щоб змінити властивості абзацу, досить поставити в нього курсор — виділяти не треба.'});
      P.push({ms: '', hot: 'ac', pst: ['', 'text-align:center', ''], say: 'Вирівнювання «По центру»: кожен рядок посередині. Так оформлюють заголовки.'});
      P.push({hot: 'ar', pst: ['', 'text-align:right', ''], say: '«За правим краєм»: рядки притиснуті праворуч. Так пишуть підпис або дату.'});
      P.push({hot: 'aj', pst: ['', 'text-align:justify', ''], say: '«За шириною»: рядки рівні з обох боків — Word розтягує пропуски між словами. Останній рядок — як звичайно, ліворуч.'});
      P.push({html: c(0), hot: '', rul: {f: 0, l: 0, r: 0}, ms: 'клацнути в абзаці', say: 'Курсор — у першому абзаці. Над текстом — лінійка (Вигляд → Лінійка). Її маркери показують відступи абзацу, де стоїть курсор.'});
      P.push({hot: 'rf', ms: 'тягнемо верхній трикутник', rul: {f: 2, l: 0, r: 0}, pst: [ind(2, 0, 0), 'text-align:justify', ''], say: 'Верхній трикутник — відступ першого рядка: тягнемо праворуч — зсувається лише перший рядок («червоний рядок»).'});
      P.push({html: c(2), hot: '', ms: 'клацнути в абзаці', rul: {f: 0, l: 0, r: 0}, say: 'Тепер третій абзац: у нього відступів ще немає — маркери біля полів.'});
      P.push({hot: 'rl', ms: 'тягнемо нижній прямокутник', rul: {f: 2, l: 2, r: 0}, pst: [ind(2, 0, 0), 'text-align:justify', ind(2, 2, 0)], say: 'Нижній прямокутник — лівий відступ: увесь абзац відсувається від лівого поля.'});
      P.push({hot: 'rr', ms: 'тягнемо правий трикутник', rul: {f: 2, l: 2, r: 3}, pst: [ind(2, 0, 0), 'text-align:justify', ind(2, 2, 3)], say: 'Трикутник праворуч — правий відступ: рядки закінчуються раніше, ніж поле.'});
      P.push({hot: 'rf', ms: 'тягнемо верхній трикутник ліворуч', rul: {f: 0, l: 2, r: 3}, pst: [ind(2, 0, 0), 'text-align:justify', ind(0, 2, 3)], say: 'Виступ: перший рядок починається лівіше за інші. Відступ першого рядка — праворуч, виступ — ліворуч.'});
      P.push({hot: '', ms: 'правою кнопкою → «Абзац…»', dlg: {k: 'par', hot: 'ind'}, say: 'Точно, у сантиметрах, — у вікні «Абзац» (значок у куті групи «Абзац» або правою кнопкою → «Абзац…»): відступ ліворуч, праворуч і перший рядок — відступ чи виступ.'});
      P.push({ms: '', dlg: {k: 'par', hot: 'int'}, say: 'Там само — інтервали: перед абзацом і після нього (у пунктах, пт) та міжрядковий — між рядками абзацу. Далі «ОК».'});
      P.push({html: c(1), dlg: null, rul: {f: 0, l: 0, r: 0}, pst: [ind(2, 0, 0), 'text-align:justify;margin:.6em 0 .3em;line-height:1.45', ind(0, 2, 3)], say: 'Другий абзац: інтервал перед — 12 пт, після — 6 пт, міжрядковий — множник 1,25. Проміжки між абзацами робимо так, а не порожніми Enter.'});
    } else if(md === 'ex15'){
      var AR = 'font-family:Arial,Helvetica,sans-serif', TN = 'font-family:\'Times New Roman\',Times,serif';
      var B0 = AR + ';font-size:.91em', Q1 = AR + ';font-size:1.09em', Q2 = Q1 + ';font-style:italic', Q3 = Q2 + ';color:#d0312d';
      var R1 = AR + ';font-size:.91em', R2 = TN + ';font-size:.91em', R3 = TN + ';font-size:1.27em', R4 = R3 + ';text-decoration:underline';
      var T1 = AR + ';font-size:1.27em', T2 = T1 + ';font-weight:800', T3 = T2 + ';letter-spacing:-.07em';
      var x = function(a, b, c){ return [a, b, c]; };
      var a0 = all(A3[0], '', B0), b0 = all(A3[1], '', B0), c0 = all(A3[2], '', B0), a4 = all(A3[0], '', Q3), b4 = all(A3[1], '', R4);
      P.push({html: x(a0, b0, c0), font: 'Arial', fs: '10', say: 'Вправа 15: текст уже набрано — Arial, 10, звичайний. Тепер кожен абзац оформлюємо по-своєму.'});
      P.push({html: x(all(A3[0], 'wd-sel', B0), b0, c0), ms: 'тричі клацнути', say: 'Перший абзац: тричі клацаємо на ньому — виділено весь абзац.'});
      P.push({html: x(all(A3[0], 'wd-sel', Q1), b0, c0), ms: '', hot: 'fs', fs: '12', say: 'Шрифт уже Arial — лишаємо. Розмір → 12.'});
      P.push({html: x(all(A3[0], 'wd-sel', Q2), b0, c0), hot: 'i', say: 'К — курсив.'});
      P.push({html: x(all(A3[0], 'wd-sel', Q3), b0, c0), hot: 'col', say: 'Колір шрифту → червоний. Перший абзац готовий.'});
      P.push({html: x(a4, all(A3[1], 'wd-sel', R1), c0), hot: '', font: 'Arial', fs: '10', ms: 'тричі клацнути', say: 'Другий абзац: виділяємо. На панелі знову Arial 10 — це параметри саме цього абзацу.'});
      P.push({html: x(a4, all(A3[1], 'wd-sel', R2), c0), ms: '', hot: 'font', font: 'Times New Roman', say: 'Шрифт → Times New Roman: у літер зʼявились засічки.'});
      P.push({html: x(a4, all(A3[1], 'wd-sel', R3), c0), hot: 'fs', fs: '14', say: 'Розмір → 14.'});
      P.push({html: x(a4, all(A3[1], 'wd-sel', R4), c0), hot: 'u', say: 'П — підкреслений.'});
      P.push({html: x(a4, b4, all(A3[2], 'wd-sel', B0)), hot: '', font: 'Arial', fs: '10', ms: 'тричі клацнути', say: 'Третій абзац: виділяємо.'});
      P.push({html: x(a4, b4, all(A3[2], 'wd-sel', T1)), ms: '', hot: 'fs', fs: '14', say: 'Розмір → 14.'});
      P.push({html: x(a4, b4, all(A3[2], 'wd-sel', T2)), hot: 'b', say: 'Ж — жирний.'});
      P.push({html: x(a4, b4, all(A3[2], 'wd-sel', T3)), hot: '', kb: 'Ctrl + D', say: 'Інтервал між символами — на панелі такої кнопки немає. Ctrl + D → вікно «Шрифт» → вкладка «Додатково» → «Інтервал: Ущільнений», на 0,8 пт → «ОК». Літери зсунулись тісніше.'});
      P.push({html: x(a4, b4, all(A3[2], '', T3) + CUR), kb: '', ms: 'клацнути на сторінці', say: 'Знімаємо виділення: три абзаци — три різні оформлення, бо кожного разу змінювали лише виділене.'});
    } else {
      var F1 = 'font-family:Arial,Helvetica,sans-serif;font-size:1.27em', F2 = F1 + ';font-style:italic', F3 = F2 + ';color:#d0312d';
      P.push({html: pl, say: 'Шрифт, розмір, накреслення, колір — властивості символів. Змінюють їх для виділеного фрагмента — одразу для всіх його символів.'});
      P.push({html: w(0, all(A3[0], 'wd-sel')), ms: 'тричі клацнути', say: 'Виділяємо перший абзац.'});
      P.push({html: w(0, all(A3[0], 'wd-sel', 'font-family:Arial,Helvetica,sans-serif')), ms: '', hot: 'font', font: 'Arial', say: 'Вкладка «Основне», група «Шрифт»: шрифт → Arial. Змінився вигляд літер.'});
      P.push({html: w(0, all(A3[0], 'wd-sel', F1)), hot: 'fs', fs: '14', say: 'Розмір → 14 пт. Літери більшають.'});
      P.push({html: w(0, all(A3[0], 'wd-sel', F2)), hot: 'i', say: 'К — курсив: літери нахилились.'});
      P.push({html: w(0, all(A3[0], 'wd-sel', F3)), hot: 'col', say: 'Колір шрифту — червоний.'});
      var p0 = all(A3[0], '', F3);
      P.push({html: [p0, hl(A3[1], 'Чорне та Азовське моря', 'wd-sel', 'text-decoration:underline'), pl[2]], hot: 'u', font: 'Calibri', fs: '11', ms: 'протягнути мишею', say: 'Інший фрагмент: протягуємо мишею по «Чорне та Азовське моря» і натискаємо П — підкреслений.'});
      P.push({html: [p0, hl(A3[1], 'Чорне та Азовське моря', '', 'text-decoration:underline'), hl(A3[2], 'Гімн, Прапор і малий Герб', 'wd-sel', 'font-weight:800')], hot: 'b', say: 'І ще один: «Гімн, Прапор і малий Герб» → Ж — жирний.'});
      P.push({html: [p0, hl(A3[1], 'Чорне та Азовське моря', '', 'text-decoration:underline'), hl(A3[2], 'Гімн, Прапор і малий Герб', '', 'font-weight:800') + CUR], hot: '', ms: 'клацнути на сторінці', say: 'Знімаємо виділення: формат змінився лише там, де текст був виділений.'});
    }
  } else {
    P.push({start: 3, say: 'Word запустили знову. Наш документ — у списку «Останні»; а якщо його там немає — «Відкрити».'});
    P.push({start: 4, say: '«Відкрити» → «Огляд».'});
    P.push({start: 0, dlg: {k: 'open', at: 'fold', hot: 'file'}, say: 'Вікно «Відкриття документа»: своя папка «' + FOLD + '», клацаємо файл «' + NAME + '.docx».'});
    P.push({dlg: {k: 'open', at: 'fold', hot: 'ok', sel: 1}, say: 'Кнопка «Відкрити».'});
    P.push({dlg: null, title: NAME, lines: TXT.length, say: 'Документ відкрився з тим самим текстом — працюємо далі. Те саме дає подвійне клацання по файлу в папці.'});
  }
  var S = [], cur = base;
  P.forEach(function(p){ cur = Object.assign({}, cur, p); S.push(cur); });
  /* par: data-part — частина послідовності (align 0–5 · ind 6–11 · int 12–14), стан накопичено з попередніх */
  if(md === 'par' && /^(align|ind|int)$/.test(box.dataset.part || '')) S = box.dataset.part === 'align' ? S.slice(0, 6) : box.dataset.part === 'ind' ? S.slice(6, 12) : S.slice(11);
  /* ПР № 5: join 0–3 · p1 3–7 · rest 7–11 (стан накопичено з попередніх) */
  if(PR5) S = box.dataset.part === 'join' ? S.slice(0, 4) : box.dataset.part === 'p1' ? S.slice(3, 8) : S.slice(7);

  function B(s, k, html, cls){
    return '<span class="wd-b' + (cls ? ' ' + cls : '') + (s.hot === k ? ' now' : '') + '">' + html + menu(s, k) + '</span>';
  }
  function menu(s, k){
    if(!s.menu || s.menu.k !== k) return '';
    return '<span class="wd-menu">' + s.menu.it.map(function(t, i){ return '<i' + (i === s.menu.pick ? ' class="pk"' : '') + '>' + E(t) + '</i>'; }).join('') + '</span>';
  }
  function rib(s){
    if(md === 'par' || PR5){
      var al = function(k, a){ return B(s, k, '<span class="wd-x wd-alg ' + a + '"><i></i><i></i><i></i><i></i></span>'); };
      return '<div class="wd-g">' + B(s, 'font', E(s.font) + ' ▾', 'wd-in wd-fo') + B(s, 'fs', E(s.fs) + ' ▾', 'wd-in') + '<small>Шрифт</small></div>'
        + '<div class="wd-g">' + al('al', 'l') + al('ac', 'c') + al('ar', 'r') + al('aj', 'j') + B(s, 'pil', '<b class="wd-x">¶</b>') + '<small>Абзац ↘</small></div>';
    }
    if(RICH) return '<div class="wd-g">' + B(s, 'paste', '<b>▤</b>Вставити') + '<span class="wd-col">' + B(s, 'cut', '✂ Вирізати') + B(s, 'copy', '❐ Копіювати') + '</span><small>Буфер обміну</small></div>'
      + '<div class="wd-g">' + B(s, 'font', E(s.font) + ' ▾', 'wd-in wd-fo') + B(s, 'fs', E(s.fs) + ' ▾', 'wd-in')
      + B(s, 'b', '<b class="wd-x">Ж</b>') + B(s, 'i', '<i class="wd-x">К</i>') + B(s, 'u', '<u class="wd-x">П</u>') + (md === 'gimn' ? B(s, 'mk', '<span class="wd-x wd-mk">✎</span>') : '') + B(s, 'col', '<span class="wd-x wd-a">А</span>') + '<small>Шрифт</small></div>';
    if(s.tab === 'layout') return '<div class="wd-g">' + B(s, 'mg', '<b>▣</b>Поля ▾') + B(s, 'or', '<b>▯</b>Орієнтація ▾') + B(s, 'size', '<b>▭</b>Розмір ▾') + '<small>Параметри сторінки</small></div>';
    if(s.tab === 'view') return '<div class="wd-g">' + B(s, 'zoom', '<b>⌕</b>Масштаб') + B(s, 'z100', '100 %') + B(s, 'one', '<b>▯</b>Одна сторінка') + B(s, 'fitw', '<b>↔</b>За шириною сторінки') + '<small>Масштаб</small></div>';
    return '<div class="wd-g">' + B(s, 'font', E(s.font) + ' ▾', 'wd-in wd-fo') + B(s, 'fs', E(s.fs) + ' ▾', 'wd-in') + '<span class="wd-bi"><b>Ж</b> <i>К</i> <u>П</u></span><small>Шрифт</small></div>'
      + '<div class="wd-g"><span class="wd-bi">≡ ☰ ⋮</span><small>Абзац</small></div>';
  }
  function page(s){
    var t = '';
    if(s.html){
      var rl = '';
      if(s.rul) rl = '<div class="wd-rul"><i class="f' + (s.hot === 'rf' ? ' now' : '') + '" style="left:' + s.rul.f + 'em"></i><i class="l' + (s.hot === 'rl' ? ' now' : '') + '" style="left:' + s.rul.l + 'em"></i><i class="r' + (s.hot === 'rr' ? ' now' : '') + '" style="right:' + s.rul.r + 'em"></i></div>';
      return '<div class="wd-pg fit rich' + (md === 'gimn' ? ' gm' : '') + (md === 'par' || PR5 ? ' par' : '') + '"><div class="wd-tx">' + rl + '<div class="wd-ar">' + s.html.map(function(h, i){
        return '<p' + (s.pst && s.pst[i] ? ' style="' + s.pst[i] + '"' : '') + '>' + h + (s.pil ? '<span class="wd-pil">¶</span>' : '') + '</p>'; }).join('') + '</div></div></div>';
    }
    for(var i = 0; i < s.lines; i++) t += '<p>' + E(TXT[i]) + '</p>';
    var st = (s.font !== 'Calibri' ? 'font-family:&quot;' + E(s.font) + '&quot;,Times,serif;' : '') + (s.fs !== '11' ? 'font-size:' + (Math.round(+s.fs / 11 * 100) / 100) + 'em' : '');
    return '<div class="wd-pg' + (s.a5 ? ' a5' : '') + (s.fit ? ' fit' : '') + '"><div class="wd-tx"><div class="wd-ar' + (s.mg ? ' mg' : '') + '"' + (st ? ' style="' + st + '"' : '') + '>'
      + t + '<span class="wd-cur"></span></div></div></div>';
  }
  function row(cls, ic, txt, small){ return '<span class="wd-row' + (cls ? ' ' + cls : '') + '"><i class="wd-ic ' + ic + '"></i><span>' + txt + (small ? ' <small>' + small + '</small>' : '') + '</span></span>'; }
  function start(s){
    var rec = s.start >= 3 ? row('', 'd', E(NAME) + '.docx', 'Документи › ' + E(FOLD)) : '<span class="wd-empty">Тут зʼявляться документи, які ви відкривали.</span>';
    return '<div class="wd-ov"><div class="wd-nav"><i>Головна</i><i' + (s.start === 2 ? ' class="now"' : '') + '>Створити</i><i' + (s.start === 4 ? ' class="now"' : '') + '>Відкрити</i></div>'
      + '<div class="wd-main"><h4>Доброго дня</h4><span class="wd-tile' + (s.start === 2 ? ' now' : '') + '"><i></i>Пустий документ</span>'
      + '<p class="wd-h5">Останні</p>' + rec + '</div></div>';
  }
  function bs(s){
    var it = ['Головна', 'Створити', 'Відкрити', 'Відомості', 'Зберегти', 'Зберегти як', 'Друк', 'Закрити'];
    return '<div class="wd-ov"><div class="wd-nav"><i>←</i>' + it.map(function(t){ return '<i' + (t === 'Зберегти як' ? ' class="now"' : '') + '>' + t + '</i>'; }).join('') + '</div>'
      + '<div class="wd-main"><h4>Зберегти як</h4>' + row('', 'f', 'Останні') + row('', 'f', 'Цей ПК') + row(s.bs.hot === 'browse' ? 'now' : '', 'f', 'Огляд') + '</div></div>';
  }
  function dlg(s){
    var d = s.dlg, h = '';
    if(d.k === 'par'){
      var f = function(l, v, hot){ return '<span class="wd-f"><span>' + l + '</span><span class="wd-fi' + (hot ? ' now' : '') + '">' + v + '</span></span>'; };
      var I = d.hot === 'ind', N = d.hot === 'int';
      var v = d.v || {al: 'За шириною', l: '0,5 см', r: '0,7 см', fl: 'Відступ', fv: '1 см', b: '12 пт', a: '6 пт', ls: 'Множник', lv: '1,25'};
      return '<div class="wd-dlg"><div class="wd-dh"><span>Абзац</span><span>✕</span></div><div class="wd-dt"><b>Відступи та інтервали</b> · Положення на сторінці</div>'
        + f('Вирівнювання:', v.al, d.hot === 'al') + '<div class="wd-2">' + f('Ліворуч:', v.l, I) + f('Праворуч:', v.r, I) + f('Перший рядок:', v.fl, I) + f('на:', v.fv || '&nbsp;', I)
        + f('Перед:', v.b, N) + f('Після:', v.a, N) + f('Міжрядковий:', v.ls, N) + f('значення:', v.lv || '&nbsp;', N) + '</div>'
        + '<div class="wd-btns"><span class="wd-btn pri' + (N ? ' now' : '') + '">ОК</span><span class="wd-btn">Скасувати</span></div></div>';
    }
    if(d.k === 'mg'){
      h = '<div class="wd-dh"><span>Параметри сторінки</span><span>✕</span></div><div class="wd-dt"><b>Поля</b> · Папір · Макет</div><div class="wd-2">';
      ['Верхнє', 'Нижнє', 'Ліве', 'Праве'].forEach(function(f){ h += '<span class="wd-f"><span>' + f + ':</span><span class="wd-fi now">' + E(MG) + ' см</span></span>'; });
      return '<div class="wd-dlg">' + h + '</div><span class="wd-f"><span>Орієнтація:</span><span class="wd-fi">Книжкова</span></span><div class="wd-btns"><span class="wd-btn pri now">ОК</span><span class="wd-btn">Скасувати</span></div></div>';
    }
    var sv = d.k === 'save', inF = d.at === 'fold';
    h = '<div class="wd-dh"><span>' + (sv ? 'Збереження документа' : 'Відкриття документа') + '</span><span>✕</span></div>'
      + '<div class="wd-path">Цей ПК › Документи' + (inF ? ' › <b>' + E(FOLD) + '</b>' : '') + '</div>'
      + '<div class="wd-pn"><div class="wd-tree">' + row('', 'f', 'Робочий стіл') + row('sel', 'f', 'Документи') + row('', 'f', 'Завантаження') + row('', 'f', 'Цей ПК') + '</div><div class="wd-list">';
    if(!inF) h += row(d.hot === 'fold' ? 'now' : '', 'f', E(FOLD)) + row('', 'f', 'Фото з екскурсії');
    else if(sv) h += '<span class="wd-empty">Папка порожня — тут зʼявиться наш файл.</span>';
    else h += row(d.hot === 'file' ? 'now' : d.sel ? 'sel' : '', 'd', E(NAME) + '.docx');
    h += '</div></div>'
      + '<span class="wd-f"><span>Імʼя файлу:</span><span class="wd-fi' + (d.hot === 'name' ? ' now' : '') + '">' + (sv ? (d.typed ? E(NAME) : 'Документ1') : (d.hot === 'file' || d.sel ? E(NAME) + '.docx' : '')) + '</span></span>'
      + '<span class="wd-f"><span>Тип файлу:</span><span class="wd-fi">' + (sv ? 'Документ Word (*.docx)' : 'Усі документи Word') + '</span></span>'
      + '<div class="wd-btns"><span class="wd-btn pri' + (d.hot === 'ok' ? ' now' : '') + '">' + (sv ? 'Зберегти' : 'Відкрити') + '</span><span class="wd-btn">Скасувати</span></div>';
    return '<div class="wd-dlg">' + h + '</div>';
  }
  var TABS = [['', 'Файл'], ['home', 'Основне'], ['', 'Вставлення'], ['', 'Конструктор'], ['layout', 'Макет'], ['', 'Посилання'], ['view', 'Вигляд']];
  box.textContent = '';
  var win = el('div', 'wd-win'); box.appendChild(win);
  var say = asay(box);
  var marks = el('div', 'hmk');
  marks.innerHTML = new Array(S.length).join('<i class="hide"></i>');
  box.appendChild(marks);
  box.__at = -1;
  box.__paint = function(){
    var st = 0;
    $$('i.hide', marks).forEach(function(x){ if(x.classList.contains('on')) st++; });
    if(st === box.__at) return;
    box.__at = st;
    var s = S[Math.min(st, S.length - 1)], words = 0;
    for(var i = 0; i < s.lines; i++) words += TXT[i].split(/\s+/).filter(Boolean).length;
    if(s.html) words = s.html.map(function(h){ return h.replace(/<[^>]*>/g, ''); }).join(' ').split(/\s+/).filter(function(x){ return /[A-Za-zА-Яа-яІіЇїЄєҐґ]/.test(x); }).length;
    var kb = s.kb ? '<span class="wd-kb">' + s.kb.split(' + ').map(function(k){ return '<kbd>' + E(k) + '</kbd>'; }).join(' + ') + '</span>'
      : s.ms ? '<span class="wd-kb wd-ms">' + E(s.ms) + '</span>' : '';
    var clip = s.clip == null ? '' : '<span class="wd-clip"><small>Буфер обміну</small>' + (s.clip ? '<b>' + E(s.clip) + '</b>' : '<i>порожньо</i>') + '</span>';
    win.innerHTML = '<div class="wd-title"><span class="wd-fn">' + E(s.title) + ' — Word</span><span class="wd-wb"><i>─</i><i>▢</i><i>✕</i></span></div>'
      + '<div class="wd-tabs">' + TABS.map(function(t, i){
          return '<span class="' + (i ? (t[0] && t[0] === s.tab ? 'cur' : '') : 'wd-file' + (s.bs ? ' now' : '')) + '">' + t[1] + '</span>'; }).join('') + '</div>'
      + '<div class="wd-rib">' + rib(s) + '</div>'
      + '<div class="wd-body">' + page(s) + kb + clip + '</div>'
      + '<div class="wd-st"><span>Сторінка 1 з 1 · Слів: ' + words + '</span><span>' + (s.fit ? '－ ━━━●━ ＋  ширина' : '－ ━━●━━ ＋  100 %') + '</span></div>'
      + (s.start ? start(s) : '') + (s.bs ? bs(s) : '') + (s.dlg ? dlg(s) : '');
    say.textContent = s.say;
    fit();
  };
  box.__paint();
});

/* ─────────────────────────────────────────────────────────────────────
   C61 · PYX — маленький Python для .typ і .ifx (9-А інф. 13, 24.11.2026)
     Вирази з типами int / float / str / bool, як у справжньому Python:
     '5' + '3' = '53', 7 / 2 = 3.5, 7 // 2 = 3, 5 > 3 = True, and/or/not,
     ланцюжок 1 < x < 9; функції int float str bool type len abs round
     min max input print. Помилки — з тим самим текстом, що й у Python
     (TypeError, ValueError, ZeroDivisionError, NameError).
       PYX.run(рядок, env, ctx) — «a = вираз» або вираз (print(...));
         ctx.input() дає наступне введене значення, ctx.out — надруковане.
       PYX.subst(вираз, env) — той самий текст, імена замінено значеннями.
   ───────────────────────────────────────────────────────────────────── */
var PYX = (function(){
  var KW = { and: 1, or: 1, not: 1, True: 1, False: 1, None: 1 };
  function V(t, v){ return { t: t, v: v }; }
  function err(kind, msg){ var e = new Error(msg); e.py = kind + ': ' + msg; return e; }
  function fstr(x){
    if(x !== x) return 'nan'; if(x === Infinity) return 'inf'; if(x === -Infinity) return '-inf';
    var s = String(x); if(/e/.test(s)) return s.replace(/e\+?/, 'e+').replace('e+-', 'e-');
    return s.indexOf('.') < 0 ? s + '.0' : s;
  }
  function str(a){
    if(a.t === 'int') return String(a.v);
    if(a.t === 'float') return fstr(a.v);
    if(a.t === 'bool') return a.v ? 'True' : 'False';
    if(a.t === 'type') return "<class '" + a.v + "'>";
    if(a.t === 'none') return 'None';
    return a.v;
  }
  function repr(a){
    if(a.t !== 'str') return str(a);
    return a.v.indexOf("'") >= 0 && a.v.indexOf('"') < 0 ? '"' + a.v + '"' : "'" + a.v.replace(/'/g, "\\'") + "'";
  }
  function truthy(a){ return a.t === 'str' ? a.v.length > 0 : a.t === 'none' ? false : a.t === 'type' ? true : !!a.v; }
  function isN(a){ return a.t === 'int' || a.t === 'float' || a.t === 'bool'; }
  function n(a){ return a.t === 'bool' ? (a.v ? 1 : 0) : a.v; }
  function nt(a, b){ return a.t === 'float' || b.t === 'float' ? 'float' : 'int'; }
  function tn(a){ return a.t === 'none' ? 'NoneType' : a.t; }
  function unsup(op, a, b){ return err('TypeError', "unsupported operand type(s) for " + op + ": '" + tn(a) + "' and '" + tn(b) + "'"); }

  function lex(s){
    var T = [], re = /\s*(?:(\d+\.\d*|\.\d+|\d+)|('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*")|([A-Za-z_Ѐ-ӿ][A-Za-z0-9_Ѐ-ӿ]*)|(\*\*|\/\/|==|!=|<=|>=|[-+*\/%<>(),=]))/g, m, i = 0;
    while(i < s.length){
      re.lastIndex = i; m = re.exec(s);
      if(!m || m.index !== i){ if(/^\s*$/.test(s.slice(i))) break; throw err('SyntaxError', 'invalid syntax'); }
      var st = m.index + m[0].length - (m[1] || m[2] || m[3] || m[4]).length;
      if(m[1] != null) T.push({ k: 'num', s: m[1], a: st, b: re.lastIndex });
      else if(m[2] != null) T.push({ k: 'str', s: m[2], a: st, b: re.lastIndex });
      else if(m[3] != null) T.push({ k: KW[m[3]] ? 'kw' : 'name', s: m[3], a: st, b: re.lastIndex });
      else T.push({ k: 'op', s: m[4], a: st, b: re.lastIndex });
      i = re.lastIndex;
    }
    return T;
  }
  function unq(s){ return s.slice(1, -1).replace(/\\(.)/g, function(_, c){ return c === 'n' ? '\n' : c === 't' ? '\t' : c; }); }

  function arith(op, a, b){
    if(op === '+'){
      if(a.t === 'str' && b.t === 'str') return V('str', a.v + b.v);
      if(a.t === 'str') throw err('TypeError', 'can only concatenate str (not "' + tn(b) + '") to str');
      if(isN(a) && isN(b)) return V(nt(a, b), n(a) + n(b));
      throw unsup('+', a, b);
    }
    if(op === '*'){
      if(a.t === 'str' && (b.t === 'int' || b.t === 'bool')) return V('str', new Array(Math.max(0, n(b)) + 1).join(a.v));
      if(b.t === 'str' && (a.t === 'int' || a.t === 'bool')) return V('str', new Array(Math.max(0, n(a)) + 1).join(b.v));
      if(isN(a) && isN(b)) return V(nt(a, b), n(a) * n(b));
      if(a.t === 'str' || b.t === 'str') throw err('TypeError', "can't multiply sequence by non-int of type '" + tn(a.t === 'str' ? b : a) + "'");
      throw unsup('*', a, b);
    }
    if(!isN(a) || !isN(b)) throw unsup(op, a, b);
    var x = n(a), y = n(b);
    if(op === '-') return V(nt(a, b), x - y);
    if(op === '/'){ if(y === 0) throw err('ZeroDivisionError', 'division by zero'); return V('float', x / y); }
    if(op === '//'){ if(y === 0) throw err('ZeroDivisionError', nt(a, b) === 'int' ? 'integer division or modulo by zero' : 'float floor division by zero'); return V(nt(a, b), Math.floor(x / y)); }
    if(op === '%'){ if(y === 0) throw err('ZeroDivisionError', nt(a, b) === 'int' ? 'integer modulo by zero' : 'float modulo'); return V(nt(a, b), ((x % y) + y) % y); }
    if(op === '**') return V(nt(a, b) === 'int' && y >= 0 ? 'int' : 'float', Math.pow(x, y));
    throw err('SyntaxError', 'invalid syntax');
  }
  function cmp(op, a, b){
    if(op === '==' || op === '!='){
      var eq = isN(a) && isN(b) ? n(a) === n(b) : a.t === b.t && a.v === b.v;
      return op === '==' ? eq : !eq;
    }
    var x, y;
    if(isN(a) && isN(b)){ x = n(a); y = n(b); }
    else if(a.t === 'str' && b.t === 'str'){ x = a.v; y = b.v; }
    else throw err('TypeError', "'" + op + "' not supported between instances of '" + tn(a) + "' and '" + tn(b) + "'");
    return op === '<' ? x < y : op === '>' ? x > y : op === '<=' ? x <= y : x >= y;
  }
  function rnd(x, d){
    var p = Math.pow(10, d || 0), v = x * p, f = Math.floor(v), r = v - f;
    var o = Math.abs(r - 0.5) < 1e-9 ? (f % 2 === 0 ? f : f + 1) : Math.round(v);
    return o / p;
  }
  var FN = {
    int: function(A){ var a = A[0]; if(!a) return V('int', 0);
      if(a.t === 'str'){ var s = a.v.trim(); if(/^[+-]?\d+$/.test(s)) return V('int', parseInt(s, 10));
        throw err('ValueError', "invalid literal for int() with base 10: " + repr(a)); }
      if(isN(a)) return V('int', a.v < 0 ? Math.ceil(n(a)) : Math.floor(n(a)));
      throw err('TypeError', "int() argument must be a string, a bytes-like object or a real number, not '" + tn(a) + "'"); },
    float: function(A){ var a = A[0]; if(!a) return V('float', 0);
      if(a.t === 'str'){ var s = a.v.trim(); if(/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(s)) return V('float', parseFloat(s));
        throw err('ValueError', "could not convert string to float: " + repr(a)); }
      if(isN(a)) return V('float', n(a));
      throw err('TypeError', "float() argument must be a string or a real number, not '" + tn(a) + "'"); },
    str: function(A){ return V('str', A[0] ? str(A[0]) : ''); },
    bool: function(A){ return V('bool', A[0] ? truthy(A[0]) : false); },
    type: function(A){ return V('type', tn(A[0])); },
    len: function(A){ if(A[0].t !== 'str') throw err('TypeError', "object of type '" + tn(A[0]) + "' has no len()"); return V('int', Array.from(A[0].v).length); },
    abs: function(A){ return V(A[0].t === 'float' ? 'float' : 'int', Math.abs(n(A[0]))); },
    round: function(A){ var x = n(A[0]); return A.length > 1 ? V('float', rnd(x, n(A[1]))) : V('int', rnd(x, 0)); },
    max: function(A){ return A.reduce(function(m, a){ return cmp('>', a, m) ? a : m; }); },
    min: function(A){ return A.reduce(function(m, a){ return cmp('<', a, m) ? a : m; }); }
  };

  function evalT(T, env, ctx){
    var p = 0;
    function pk(s){ return T[p] && (T[p].k === 'op' || T[p].k === 'kw') && T[p].s === s; }
    function eat(s){ if(!pk(s)) throw err('SyntaxError', 'invalid syntax'); p++; }
    function orE(){ var a = andE(); while(pk('or')){ p++; var b = andE(); a = truthy(a) ? a : b; } return a; }
    function andE(){ var a = notE(); while(pk('and')){ p++; var b = notE(); a = truthy(a) ? b : a; } return a; }
    function notE(){ if(pk('not')){ p++; return V('bool', !truthy(notE())); } return cmpE(); }
    function cmpE(){
      var a = addE(), res = null;
      while(T[p] && T[p].k === 'op' && /^(==|!=|<=|>=|<|>)$/.test(T[p].s)){
        var op = T[p++].s, b = addE(), r = cmp(op, a, b);
        res = res === null ? r : res && r; a = b;
      }
      return res === null ? a : V('bool', res);
    }
    function addE(){ var a = mulE(); while(pk('+') || pk('-')){ var op = T[p++].s; a = arith(op, a, mulE()); } return a; }
    function mulE(){ var a = unE(); while(pk('*') || pk('/') || pk('//') || pk('%')){ var op = T[p++].s; a = arith(op, a, unE()); } return a; }
    function unE(){
      if(pk('-')){ p++; var a = unE(); if(!isN(a)) throw err('TypeError', "bad operand type for unary -: '" + tn(a) + "'"); return V(a.t === 'float' ? 'float' : 'int', -n(a)); }
      if(pk('+')){ p++; return unE(); }
      return powE();
    }
    function powE(){ var a = atom(); if(pk('**')){ p++; a = arith('**', a, unE()); } return a; }
    function atom(){
      var t = T[p++];
      if(!t) throw err('SyntaxError', 'invalid syntax');
      if(t.k === 'num') return t.s.indexOf('.') >= 0 ? V('float', parseFloat(t.s)) : V('int', parseInt(t.s, 10));
      if(t.k === 'str') return V('str', unq(t.s));
      if(t.k === 'kw'){ if(t.s === 'True') return V('bool', true); if(t.s === 'False') return V('bool', false); if(t.s === 'None') return V('none', null); }
      if(t.k === 'op' && t.s === '('){ var e = orE(); eat(')'); return e; }
      if(t.k === 'name'){
        if(pk('(')){
          p++; var A = [];
          if(!pk(')')){ A.push(orE()); while(pk(',')){ p++; A.push(orE()); } }
          eat(')');
          if(t.s === 'print'){ ctx.out.push(A.map(str).join(' ')); return V('none', null); }
          if(t.s === 'input'){ var s = ctx.input ? ctx.input() : ''; ctx.typed.push(s); return V('str', s); }
          if(FN[t.s]) return FN[t.s](A);
          throw err('NameError', "name '" + t.s + "' is not defined");
        }
        if(!(t.s in env)) throw err('NameError', "name '" + t.s + "' is not defined");
        return env[t.s];
      }
      throw err('SyntaxError', 'invalid syntax');
    }
    var v = orE();
    if(p < T.length) throw err('SyntaxError', 'invalid syntax');
    return v;
  }
  function evalS(s, env, ctx){ return evalT(lex(s), env, ctx || { out: [], typed: [] }); }
  function run(line, env, ctx){
    ctx = ctx || {}; ctx.out = []; ctx.typed = [];
    var m = /^\s*([A-Za-z_Ѐ-ӿ][A-Za-z0-9_Ѐ-ӿ]*)\s*=(?!=)\s*(.+)$/.exec(line), r = { out: ctx.out, typed: ctx.typed };
    try{
      if(m){ r.name = m[1]; r.old = env[m[1]]; r.val = evalS(m[2], env, ctx); r.expr = m[2]; env[m[1]] = r.val; }
      else { r.expr = line.trim(); r.val = evalS(line, env, ctx); }
    } catch(e){ if(!e.py) throw e; r.err = e.py; }
    return r;
  }
  function subst(s, env){                     /* імена → значення; функції й ключові слова лишаються */
    var T = lex(s), o = '', at = 0;
    T.forEach(function(t, i){
      if(t.k === 'name' && (t.s in env) && !(T[i + 1] && T[i + 1].s === '(')){ o += s.slice(at, t.a) + repr(env[t.s]); at = t.b; }
    });
    return o + s.slice(at);
  }
  /* атоми умови: «a >= 10 and h >= 130» → ['a >= 10', 'h >= 130'] — для кроку «True and False» */
  function parts(s){
    var T = lex(s), out = [], st = 0, d = 0;
    T.forEach(function(t){
      if(t.s === '(') d++; else if(t.s === ')') d--;
      else if(d === 0 && t.k === 'kw' && (t.s === 'and' || t.s === 'or')){ out.push([st, t.a]); st = t.b; }
    });
    out.push([st, s.length]);
    return out.map(function(r){ return s.slice(r[0], r[1]).trim(); });
  }
  var WORD = { int: 'ціле число', float: 'дробове число', str: 'текст (рядок)', bool: 'логічне значення', type: 'тип', none: 'нічого' };
  return { V: V, run: run, evalS: evalS, subst: subst, parts: parts, str: str, repr: repr, truthy: truthy, word: WORD, lex: lex };
})();

/* ─────────────────────────────────────────────────────────────────────
   C62 · .typ — змінні як коробки з наклейкою типу (9-А інф. 13)
     <div class="typ" data-code="a = 14|h = 1.62|name = 'Оля'|ok = a > 10|print(type(h))"></div>
       Зліва код; пробіл виконує рядок, праворуч від нього — вивід Python.
       Праворуч «памʼять»: кожна змінна — коробка з імʼям, значенням і
       наклейкою int / float / str / bool; тип змінився — наклейка
       перевертається (n = int(n)). Рядок з input() — «рядок::що ввели»:
         data-code="n = input()::5|m = input()::3|print(n + m)|n = int(n)|m = int(m)|print(n + m)"
       — '5' + '3' склеюються в '53', після int() — 8.
       data-say="…|…" — свій підпис до кроку (порожній — автоматичний).
       Помилка (TypeError …) — червоним праворуч від рядка.
   ───────────────────────────────────────────────────────────────────── */
$$('.typ').forEach(function(box){
  var lines = String(box.dataset.code || '').split('|').map(function(l){ var q = l.split('::'); return { code: q[0], inp: q.slice(1) }; });
  var says = box.dataset.say ? box.dataset.say.split('|') : [];
  box.textContent = '';
  var wrap = el('div', 'ty-wrap'), code = el('div', 'ty-code'), mem = el('div', 'ty-mem');
  var lnEls = lines.map(function(l){
    var d = el('div', 'ty-ln'), tx = el('span', 'ty-tx'), out = el('span', 'ty-out');
    tx.textContent = l.code; d.appendChild(tx); d.appendChild(out); code.appendChild(d); return d;
  });
  var right = el('div', 'ty-right'), cap = el('div', 'ty-cap', 'памʼять');
  right.appendChild(cap); right.appendChild(mem);
  wrap.appendChild(code); wrap.appendChild(right); box.appendChild(wrap);
  var say = asay(box);
  var marks = el('div', 'hmk');
  marks.innerHTML = new Array(lines.length + 1).join('<i class="hide"></i>');
  box.appendChild(marks);

  function auto(r, l){
    var P = PYX;
    if(r.err) return 'Python зупиняється з помилкою: ' + r.err.split(':')[0] + '. ' +
      (/concatenate|unsupported operand/.test(r.err) ? 'Текст і число не додаються — спершу перетворити: int(…) або str(…).' :
       /invalid literal|could not convert/.test(r.err) ? 'Цей текст не схожий на число такого типу.' : '');
    if(r.name){
      var v = r.val, s = r.name + ' = ' + P.repr(v) + ' — ' + P.word[v.t] + ', наклейка ' + v.t + '.';
      if(r.typed.length) s = 'input() завжди повертає ТЕКСТ: ввели ' + r.typed.join(', ') + (v.t === 'str' ? ' — у коробці ' + P.repr(v) + ' з наклейкою str, а не число.' : ' → ' + r.expr.replace(/input\(\)/, "'" + r.typed[0] + "'") + ' = ' + P.repr(v) + ', наклейка ' + v.t + '.');
      else if(r.old && r.old.t !== v.t) s = r.expr + ': ' + P.repr(r.old) + ' → ' + P.repr(v) + '. Наклейка змінилась: ' + r.old.t + ' → ' + v.t + '.';
      else if(/[<>=!]=|[<>]|\band\b|\bor\b|\bnot\b/.test(r.expr)) s = r.name + ' = ' + r.sub + ' → ' + P.repr(v) + ': порівняння дає True або False — тип bool.';
      else if(r.sub !== r.expr) s = r.name + ' = ' + r.sub + ' = ' + P.repr(v) + ' — ' + P.word[v.t] + ' (' + v.t + ').';
      return s;
    }
    var m = /^print\((.*)\)$/.exec(r.expr), inner = m ? m[1] : r.expr;
    if(/^type\(/.test(inner)) return 'type() називає тип значення: ' + r.out.join(' ') + '.';
    var sub = PYX.subst(inner, r.env0);
    var t = sub !== inner ? 'Підставляємо: ' + sub + ' → ' + r.out.join(' ') + '.' : 'Python друкує: ' + r.out.join(' ') + '.';
    if(/'[^']*'\s*\+\s*'/.test(sub)) t += ' Текст + текст — склеювання, а не додавання.';
    return t;
  }
  box.__at = -1;
  box.__paint = function(){
    var st = 0;
    $$('i.hide', marks).forEach(function(x){ if(x.classList.contains('on')) st++; });
    if(st === box.__at) return;
    box.__at = st;
    var env = {}, order = [], last = null, outs = {}, errs = {}, chg = null, flip = null, txt = '';
    for(var k = 0; k < st; k++){
      var l = lines[k], q = l.inp.slice(), env0 = {};
      for(var nm in env) env0[nm] = env[nm];
      var sub = '';
      var mm = /^\s*[A-Za-z_Ѐ-ӿ][A-Za-z0-9_Ѐ-ӿ]*\s*=(?!=)\s*(.+)$/.exec(l.code);
      try{ sub = mm ? PYX.subst(mm[1], env) : ''; }catch(e){}
      var r = PYX.run(l.code, env, { input: function(){ return q.length ? q.shift() : ''; } });
      r.env0 = env0; r.sub = sub;
      if(r.name && order.indexOf(r.name) < 0) order.push(r.name);
      chg = r.name || null; flip = r.name && r.old && r.old.t !== r.val.t ? r.name : null;
      if(r.err) errs[k] = '✗ ' + r.err;
      else if(r.out.length) outs[k] = '→ ' + r.out.join('\n→ ');
      else if(r.typed.length) outs[k] = '# ввели ' + r.typed.join(', ');
      last = k; txt = (says[k] && says[k].trim()) || auto(r, l);
    }
    lnEls.forEach(function(d, i){
      d.classList.toggle('now', i === last);
      d.classList.toggle('done', i < st && i !== last);
      d.classList.toggle('err', !!errs[i]);
      d.classList.toggle('nt', !errs[i] && !!outs[i] && outs[i].charAt(0) === '#');
      d.lastChild.textContent = errs[i] || outs[i] || '';
    });
    mem.textContent = '';
    order.forEach(function(nm){
      var v = env[nm], b = el('div', 'ty-box ty-' + v.t + (nm === chg ? ' chg' : '') + (nm === flip ? ' flip' : ''));
      var n1 = el('span', 'ty-nm'), vv = el('b', 'ty-v'), lb = el('span', 'ty-lb');
      n1.textContent = nm; vv.textContent = PYX.repr(v); lb.textContent = v.t;
      b.appendChild(n1); b.appendChild(vv); b.appendChild(lb); mem.appendChild(b);
    });
    if(!order.length){ var e0 = el('div', 'ty-empty'); e0.textContent = 'ще порожньо'; mem.appendChild(e0); }
    say.textContent = st === 0 ? 'Що зʼявиться в памʼяті й що надрукує Python? Спершу прогноз, потім пробіл.' : txt;
    fit();
  };
  box.__paint();
});

/* ─────────────────────────────────────────────────────────────────────
   C63 · .ifx — розвилка if / elif / else (9-А інф. 13, вибір учителя)
     <div class="ifx" data-set="x = int(input())" data-runs="12|5"
          data-br="x > 7::print('більше за 7')|::print('не більше за 7')"></div>
       Зліва код (будується з data-set і data-br), праворуч блок-схема:
       ромб з умовою, «так →» до своєї дії, «ні ↓» до наступної умови;
       гілка з порожньою умовою — else, середні — elif, без неї — лише if.
       data-set — рядки до розвилки через «;» (input() бере значення
       прогону); data-runs — прогони через «|», кілька введень — через «,».
       Кроки пробілом: уведення → у ромбі підставлено числа (12 > 7) →
       [для and/or — True and False] → True / False, світиться гілка →
       виконується лише одна дія, решта блякне. Під кодом — журнал
       прогонів «введено · що спрацювало · вивід».
   ───────────────────────────────────────────────────────────────────── */
$$('.ifx').forEach(function(box){
  var SET = String(box.dataset.set || '').split(';').map(function(s){ return s.trim(); }).filter(Boolean);
  var RUNS = String(box.dataset.runs || '').split('|').map(function(r){ return r.split(',').map(function(s){ return s.trim(); }); });
  var BR = String(box.dataset.br || '').split('|').map(function(b){ var q = b.split('::'); return { c: q[0].trim(), body: (q[1] || '').trim() }; });
  if(!RUNS.length) RUNS = [[]];
  /* рядки коду */
  var lines = [], setL = [], hdrL = [], bodyL = [];
  SET.forEach(function(s){ setL.push(lines.length); lines.push(s); });
  BR.forEach(function(b, i){
    hdrL.push(lines.length);
    lines.push(b.c ? (i === 0 ? 'if ' : 'elif ') + b.c + ':' : 'else:');
    bodyL.push(lines.length); lines.push('    ' + b.body);
  });
  var hasElse = BR.length && !BR[BR.length - 1].c;
  /* кроки */
  var steps = [];
  RUNS.forEach(function(run, ri){
    SET.forEach(function(s, si){ steps.push({ r: ri, k: 'set', i: si }); });
    var env = {}, q = run.slice();
    SET.forEach(function(s){ PYX.run(s, env, { input: function(){ return q.length ? q.shift() : ''; } }); });
    for(var bi = 0; bi < BR.length; bi++){
      var b = BR[bi];
      if(!b.c){ steps.push({ r: ri, k: 'body', i: bi }); break; }
      steps.push({ r: ri, k: 'sub', i: bi });
      if(PYX.parts(b.c).length > 1) steps.push({ r: ri, k: 'parts', i: bi });
      steps.push({ r: ri, k: 'res', i: bi });
      var ok = false; try{ ok = PYX.truthy(PYX.evalS(b.c, env)); }catch(e){}
      if(ok){ steps.push({ r: ri, k: 'body', i: bi }); break; }
      if(bi === BR.length - 1) steps.push({ r: ri, k: 'none', i: bi });
    }
  });

  box.textContent = '';
  var wrap = el('div', 'if-wrap'), left = el('div', 'if-left'), code = el('div', 'if-code'), logEl = el('table', 'if-log');
  var lnEls = lines.map(function(t){
    var d = el('div', 'if-ln'), tx = el('span', 'if-tx'), out = el('span', 'if-out');
    tx.textContent = t; d.appendChild(tx); d.appendChild(out); code.appendChild(d); return d;
  });
  left.appendChild(code); left.appendChild(logEl);
  var fl = el('div', 'if-fl'), vars = el('div', 'if-vars');
  fl.appendChild(vars);
  var dms = [], ys = [], ns = [], bods = [];
  BR.forEach(function(b, i){
    var row = el('div', 'if-r' + (b.c ? '' : ' else'));
    if(b.c){
      var dm = el('div', 'if-dm');
      dm.innerHTML = '<svg viewBox="0 0 100 50" preserveAspectRatio="none" aria-hidden="true"><polygon points="50,1 99,25 50,49 1,25" vector-effect="non-scaling-stroke"/></svg>';
      var c1 = el('span', 'if-c'), c2 = el('span', 'if-e');
      c1.textContent = b.c; dm.appendChild(c1); dm.appendChild(c2);
      var y = el('div', 'if-y', '<span>так</span>');
      row.appendChild(dm); row.appendChild(y); dms[i] = dm; ys[i] = y;
    }
    var bd = el('div', 'if-b'); bd.textContent = b.body; if(!b.c){ var lb = el('small', 'if-bl'); lb.textContent = 'else'; bd.insertBefore(lb, bd.firstChild); }
    row.appendChild(bd); bods[i] = bd;
    fl.appendChild(row);
    if(b.c && (i < BR.length - 1 || !hasElse)){
      var nn = el('div', 'if-n', '<span>ні</span>'); fl.appendChild(nn); ns[i] = nn;
      if(i === BR.length - 1){ var end = el('div', 'if-end'); end.textContent = 'далі програма'; fl.appendChild(end); ns[i].__end = end; }
    }
  });
  wrap.appendChild(left); wrap.appendChild(fl); box.appendChild(wrap);
  var say = asay(box);
  var marks = el('div', 'hmk');
  marks.innerHTML = new Array(steps.length + 1).join('<i class="hide"></i>');
  box.appendChild(marks);

  function vtxt(env){ return Object.keys(env).map(function(k){ return k + ' = ' + PYX.repr(env[k]); }).join(', '); }
  box.__at = -1;
  box.__paint = function(){
    var st = 0;
    $$('i.hide', marks).forEach(function(x){ if(x.classList.contains('on')) st++; });
    if(st === box.__at) return;
    box.__at = st;
    var log = [], env = {}, q = [], cur = -1, outs = {}, notes = {}, D = {}, txt = '', run = -1, fired = -1, typed = [];
    function reset(ri){ env = {}; q = RUNS[ri].slice(); outs = {}; notes = {}; D = { dm: {}, y: {}, n: {}, b: {}, e: {} }; fired = -1; typed = []; run = ri; }
    for(var k = 0; k < st; k++){
      var S = steps[k];
      if(S.r !== run) reset(S.r);
      var b = BR[S.i];
      if(S.k === 'set'){
        var r = PYX.run(SET[S.i], env, { input: function(){ return q.length ? q.shift() : ''; } });
        cur = setL[S.i]; typed = typed.concat(r.typed);
        if(r.typed.length) notes[cur] = '# ввели ' + r.typed.join(', ');
        txt = r.typed.length ? 'Прогін ' + (S.r + 1) + ': уводимо ' + r.typed.join(', ') + ' → ' + vtxt(env) + '.' : vtxt(env) + '.';
      } else if(S.k === 'sub'){
        cur = hdrL[S.i]; D.dm[S.i] = 'now'; D.e[S.i] = PYX.subst(b.c, env);
        txt = 'Підставляємо: ' + D.e[S.i] + ' — правда чи ні?';
      } else if(S.k === 'parts'){
        cur = hdrL[S.i]; D.dm[S.i] = 'now';
        var pp = PYX.parts(b.c), ops = PYX.lex(b.c).filter(function(t){ return t.k === 'kw' && (t.s === 'and' || t.s === 'or'); });
        var e = '';
        pp.forEach(function(p, j){ var v = '?'; try{ v = PYX.str(PYX.evalS(p, env)); }catch(x){} e += (j ? ' ' + ops[j - 1].s + ' ' : '') + v; });
        D.e[S.i] = e;
        txt = 'Кожне порівняння окремо: ' + e + '. ' + (ops[0] && ops[0].s === 'and' ? 'and — правда, лише коли ОБИДВІ частини True.' : 'or — правда, коли ХОЧ ОДНА частина True.');
      } else if(S.k === 'res'){
        cur = hdrL[S.i];
        var ok = false; try{ ok = PYX.truthy(PYX.evalS(b.c, env)); }catch(x){}
        D.e[S.i] = (D.e[S.i] ? D.e[S.i] + ' → ' : '') + (ok ? 'True' : 'False');
        D.dm[S.i] = ok ? 't' : 'f';
        if(ok){ D.y[S.i] = 1; txt = 'True — ідемо стрілкою «так».'; }
        else { if(ns[S.i]) D.n[S.i] = 1;
          var nx = BR[S.i + 1];
          txt = 'False — стрілкою «ні»: ' + (nx ? (nx.c ? 'перевіряємо наступну умову (elif).' : 'до else.') : 'дію під if пропускаємо.'); }
      } else if(S.k === 'body'){
        cur = bodyL[S.i]; fired = S.i; D.b[S.i] = 'now';
        var rr = PYX.run(b.body, env, {});
        if(rr.out.length) outs[cur] = '→ ' + rr.out.join(' ');
        if(rr.err) outs[cur] = '✗ ' + rr.err;
        txt = (b.c ? 'Виконується дія гілки «так». ' : 'Жодна умова не справдилась — виконується else. ') +
              (BR.length > 1 ? 'Інші дії Python пропускає: спрацьовує лише одна гілка.' : '');
        log.push([typed.join(', '), b.c ? b.c : 'else', rr.out.join(' ') || '—']);
      } else if(S.k === 'none'){
        cur = -1; D.end = 1;
        txt = 'Умова False, а else немає — програма нічого не друкує й іде далі.';
        log.push([typed.join(', '), '—', '—']);
      }
    }
    lnEls.forEach(function(d, i){
      d.classList.toggle('now', i === cur);
      var skip = fired >= 0 && bodyL.indexOf(i) >= 0 && bodyL.indexOf(i) !== fired;
      d.classList.toggle('skip', skip);
      d.classList.toggle('nt', !!notes[i] && !outs[i]);
      d.classList.toggle('err', !!outs[i] && outs[i].charAt(0) === '✗');
      d.lastChild.textContent = outs[i] || notes[i] || '';
    });
    vars.textContent = vtxt(env);
    vars.style.visibility = run >= 0 && Object.keys(env).length ? '' : 'hidden';
    BR.forEach(function(b, i){
      if(dms[i]){
        dms[i].className = 'if-dm' + (run >= 0 && D.dm[i] ? ' ' + D.dm[i] : '');
        dms[i].lastChild.textContent = run >= 0 && D.e[i] ? D.e[i] : '';
        ys[i].classList.toggle('on', run >= 0 && !!D.y[i]);
      }
      if(ns[i]){ ns[i].classList.toggle('on', run >= 0 && !!D.n[i]); if(ns[i].__end) ns[i].__end.classList.toggle('on', run >= 0 && !!D.end); }
      bods[i].classList.toggle('now', run >= 0 && fired === i);
      bods[i].classList.toggle('skip', run >= 0 && fired >= 0 && fired !== i);
    });
    logEl.textContent = '';
    if(log.length){
      logEl.style.display = '';
      var hr = el('tr'); ['введено', 'спрацювало', 'вивід'].forEach(function(t){ var th = el('th'); th.textContent = t; hr.appendChild(th); });
      logEl.appendChild(hr);
      log.forEach(function(r){ var tr = el('tr'); r.forEach(function(t){ var td = el('td'); td.textContent = t; tr.appendChild(td); }); logEl.appendChild(tr); });
    } else logEl.style.display = 'none';
    say.textContent = st === 0
      ? 'Що надрукує програма' + (RUNS[0].length ? ', якщо ввести ' + RUNS[0].join(', ') : '') + '? Спершу прогноз, потім пробіл.'
      : txt;
    fit();
  };
  box.__paint();
});

/* ─────────────────────────────────────────────────────────────────────
   C64 · .hyp — графік оберненої пропорційності y = k/x (8-К алг. 44, 11.12.2026)
     <div class="hyp" data-k="6" data-xs="-6;-4;-3;-2;-1;1;2;3;4;6" data-flip="-6"></div>
     Пробіл: таблиця — додатні x, y = k : x, точки падають на площину → відʼємні x →
     x = 0 не можна (осі червоніють: гіпербола їх не перетинає) → плавна гілка через
     точки, тягнеться до осей і не торкається → друга гілка → чверті за знаком k;
     data-flip — k міняє знак живим числом, гілки переїжджають у II і IV (або навпаки).
     data-xs — через «;» (у десяткових кома), data-r — межа осей (типово сама рахує).
   Читання графіка (8-К алг. 45, 14.12.2026): data-ask="x:-2;2,5|y:10;-4|neg|pos|k:1;2;3" —
     після побудови (або одразу, з data-mode="read" — графік уже готовий) кожен пробіл:
     x — від x на осі пунктир до гілки й далі до осі y (значення функції);
     y — від y на осі до гілки й до осі x (значення аргументу);
     neg / pos — частина графіка під / над віссю x і відповідні x на осі;
     k — прямокутник від початку координат до точки графіка: x · y = k для кожної точки.
     data-notab — без таблиці (задача «за графіком»).
   ───────────────────────────────────────────────────────────────────── */
function hyNum(t){ return parseFloat(String(t).trim().replace('−', '-').replace(',', '.')); }
function hyTxt(v){ return (v < 0 ? '−' : '') + anum(Math.abs(v)); }
/* .hyp data-fn="sq" — графік y = x² (8-К алг. 50, 18.12.2026): той самий принцип, що в гіперболи.
     <div class="hyp" data-fn="sq" data-xs="-3;-2;-1;0;1;2;3"></div>
     Пробіл: таблиця y = x · x → x ≥ 0 точками → відʼємні x: ті самі y, точки дзеркальні (пунктир пар)
     → права гілка від вершини → ліва гілка, парабола, вершина (0; 0) → вісь y — вісь симетрії →
     y ≥ 0: нижня півплощина порожня. data-mode="read" — графік одразу; data-ask="x:-2,5;1,5|y:4;3,5"
     — від x до параболи й до осі y; від y — до обох гілок і вниз до осі x (два значення ±). */
/* .hyp data-fn="sq" data-mode="eq" — графічний розвʼязок рівняння x² = g(x) (8-К алг. 51, 21.12.2026).
     <div class="hyp" data-fn="sq" data-mode="eq" data-eq="line:-2;3" data-gt="3 − 2x"></div>
     data-eq: "line:k;b" — пряма y = kx + b; "hyp:k" — гіпербола y = k/x. data-gt — як записано праву частину.
     Пробіл: ліва й права частини — дві функції → парабола → другий графік за точками → спільні точки
     (зупинка: скільки?) → пунктир до осі x: корені — абсциси (x, не y) → перевірка підстановкою
     (для неточних — «між цілими»). data-mode="eqr" — усе намальовано одразу (малюнок-відповідь).
     data-r — межа x, data-ry / data-yb — межі y вгору / вниз. */
function hyEq(box){
  var RD = box.dataset.mode === 'eqr';
  var q = (box.dataset.eq || 'line:-2;3').split(':'), KIND = q[0].trim() === 'hyp' ? 'hyp' : 'line';
  var pr = (q[1] || '').split(';').map(hyNum);
  var K = isFinite(pr[0]) ? pr[0] : 1, B = KIND === 'line' && isFinite(pr[1]) ? pr[1] : 0;
  if(KIND === 'hyp' && !K) K = 1;
  var g = KIND === 'line' ? function(x){ return K*x + B; } : function(x){ return K/x; };
  var GT = box.dataset.gt || (KIND === 'line' ? (K ? hyTxt(K) + 'x' : '') + (B ? (K ? (B < 0 ? ' − ' : ' + ') + anum(Math.abs(B)) : hyTxt(B)) : (K ? '' : '0')) : hyTxt(K) + '/x');
  var r6 = function(v){ return Math.round(v*1e6)/1e6; };
  var R = [];
  if(KIND === 'line'){
    var Dd = K*K + 4*B;
    if(Math.abs(Dd) < 1e-9) R = [K/2];
    else if(Dd > 0) R = [(K - Math.sqrt(Dd))/2, (K + Math.sqrt(Dd))/2];
  } else R = [Math.cbrt(K)];
  R = R.map(r6);
  var mxr = 0, myr = 1;
  R.forEach(function(x){ mxr = Math.max(mxr, Math.abs(x)); myr = Math.max(myr, x*x); });
  var RX = Math.max(3, +box.dataset.r || Math.ceil(mxr) + 1);
  var RY = +box.dataset.ry || Math.max(5, Math.ceil(myr) + 2);
  var lo = 0;
  if(KIND === 'line') [-RX, RX].forEach(function(x){ lo = Math.min(lo, g(x)); });
  else if(K < 0) lo = -4;
  var YB = +box.dataset.yb || Math.max(2, Math.min(5, Math.ceil(-lo)));
  var S = Math.min(34, 380/(RY + YB), 400/(2*RX));
  var PL = 24, PR = 30, PT = 30, PB = 16, W = 2*RX*S + PL + PR, H = (RY + YB)*S + PT + PB;
  function X(x){ return PL + (x + RX)*S; } function Y(y){ return PT + (RY - y)*S; }
  var CX = X(0), CY = Y(0), stx = RX > 6 ? 2 : 1, sty = RY > 12 ? 2 : 1;
  box.textContent = '';
  var s = trSvg(box, '0 0 ' + W.toFixed(0) + ' ' + H.toFixed(0), 'Графічний розвʼязок рівняння x² = ' + GT);
  var t, gg;
  for(gg = -RX; gg <= RX; gg++) if(gg) s.__n('line', {'class':'hy-g', x1:X(gg), y1:Y(-YB), x2:X(gg), y2:Y(RY)});
  for(gg = -YB; gg <= RY; gg++) if(gg) s.__n('line', {'class':'hy-g', x1:X(-RX), y1:Y(gg), x2:X(RX), y2:Y(gg)});
  var axX = s.__n('line', {'class':'hy-ax', x1:X(-RX) - 6, y1:CY, x2:X(RX) + 10, y2:CY});
  s.__n('line', {'class':'hy-ax', x1:CX, y1:Y(-YB) + 6, x2:CX, y2:Y(RY) - 10});
  s.__n('path', {'class':'hy-ar', d:'M' + (X(RX) + 16) + ' ' + CY + ' l-10 -5 v10 z'});
  s.__n('path', {'class':'hy-ar', d:'M' + CX + ' ' + (Y(RY) - 16) + ' l-5 10 h10 z'});
  var tx = s.__n('text', {'class':'hy-l', x:X(RX) + 4, y:CY + 20}); tx.textContent = 'x';
  var ty = s.__n('text', {'class':'hy-l', x:CX + 10, y:Y(RY) - 4}); ty.textContent = 'y';
  for(t = stx; t < RX; t += stx) [t, -t].forEach(function(v){ var a = s.__n('text', {'class':'hy-n', x:X(v), y:CY + 15}); a.textContent = hyTxt(v); });
  for(t = sty; t < RY; t += sty){ var b = s.__n('text', {'class':'hy-n', x:CX - 12, y:Y(t) + 4}); b.textContent = hyTxt(t); }
  for(t = sty; t < YB; t += sty){ var b2 = s.__n('text', {'class':'hy-n', x:CX - 12, y:Y(-t) + 4}); b2.textContent = hyTxt(-t); }
  var o = s.__n('text', {'class':'hy-n', x:CX - 9, y:CY + 15}); o.textContent = '0';
  var pa = s.__n('path', {'class':'hy-c'}), gb = s.__n('path', {'class':'hy-c g2'});
  var f1 = s.__n('text', {'class':'hy-f'}); f1.textContent = 'y = x²';
  var f2 = s.__n('text', {'class':'hy-f g2'}); f2.textContent = 'y = ' + GT;
  var ov = s.__n('g', {'class':'hy-ov'});
  function on(tg, at, txt){
    var e = D.createElementNS('http://www.w3.org/2000/svg', tg);
    for(var k in at) e.setAttribute(k, at[k]);
    if(txt != null) e.textContent = txt;
    ov.appendChild(e); return e;
  }
  /* крива f на [a, b], частка fr; поза полем — розрив */
  function curve(f, a, b, fr){
    var n = 140, m = Math.round(n*fr), d = '', pen = false;
    for(var i = 0; i <= m; i++){
      var x = a + (b - a)*i/n, y = f(x);
      if(!isFinite(y) || y > RY + .05 || y < -YB - .05){ pen = false; continue; }
      d += (pen ? ' L' : ' M') + X(x).toFixed(1) + ' ' + Y(y).toFixed(1); pen = true;
    }
    return d;
  }
  function gpath(fr){
    if(KIND === 'line') return curve(g, -RX, RX, fr);
    var e = .02;
    return curve(g, -RX, -e, Math.min(1, fr*2)) + (fr > .5 ? curve(g, e, RX, (fr - .5)*2) : '');
  }
  /* точки для побудови другого графіка */
  var PTS = [];
  if(KIND === 'line'){
    [0, 1, 2, -1, -2, 3, -3].forEach(function(x){
      if(PTS.length < 2 && Math.abs(x) < RX && g(x) <= RY && g(x) >= -YB && (PTS.length === 0 || x !== PTS[0])) PTS.push(x);
    });
  } else [-4, -2, -1, 1, 2, 4].forEach(function(x){ if(Math.abs(x) < RX && Math.abs(g(x)) <= (g(x) > 0 ? RY : YB) && Math.abs(K/x) === Math.abs(r6(K/x))) PTS.push(x); });
  var pz = function(v){ return v < 0 ? '(' + hyTxt(v) + ')' : hyTxt(v); };
  var pt = function(x){ return '(' + hyTxt(x) + '; ' + hyTxt(r6(g(x))) + ')'; };
  var exact = function(x){ return Math.abs(x*10 - Math.round(x*10)) < 1e-6; };
  var rtx = function(x){ return exact(x) ? hyTxt(Math.round(x*10)/10) : '≈ ' + hyTxt(Math.round(x*10)/10); };
  var NR = R.length;
  var F = [
    'Розвʼязуємо графічно x² = ' + GT + '. Ліва частина — функція y = x², права — функція y = ' + GT + '. Будуємо обидва графіки в одній системі координат.',
    'y = x² — парабола: вершина (0; 0), точки (±1; 1), (±2; 4).',
    KIND === 'line' ? 'y = ' + GT + ' — пряма. Досить двох точок: ' + PTS.map(pt).join(' і ') + '.'
                    : 'y = ' + GT + ' — гіпербола, k = ' + hyTxt(K) + ': точки ' + PTS.map(pt).join(', ') + '.',
    NR ? 'Скільки спільних точок у графіків? — ' + (NR === 1 ? 'Одна' : 'Дві') + '. Кожна спільна точка дає корінь рівняння.'
       : 'Скільки спільних точок у графіків? — Жодної. Отже, рівняння коренів не має.'
  ];
  if(NR){
    F.push('Корінь — це x спільної точки (не y!): опускаємо пунктир на вісь x. ' +
      (NR === 1 ? 'x ' + (exact(R[0]) ? '= ' : '') + rtx(R[0]) : 'x = ' + rtx(R[0]) + ', x = ' + rtx(R[1])) + '.');
    var ex = R.filter(exact), ap = R.filter(function(x){ return !exact(x); });
    var chk = ex.map(function(x){ var v = Math.round(x*10)/10;
      return 'x = ' + hyTxt(v) + ': ' + pz(v) + '² = ' + hyTxt(r6(v*v)) + ', права частина = ' + hyTxt(r6(g(v))) + ' ✓'; });
    var bt = ap.map(function(x){ return 'корінь між ' + hyTxt(Math.floor(x)) + ' і ' + hyTxt(Math.floor(x) + 1) + ' — точніше з графіка не видно'; });
    F.push('Перевірка підстановкою — графік міг бути неточним. ' + chk.concat(bt).join('; ') + '.');
  }
  if(RD) F = ['Графіки y = x² і y = ' + GT + ' в одній системі координат. ' + (NR ? 'Корені — x спільних точок: ' + R.map(rtx).join('; ') + '.' : 'Спільних точок немає — коренів немає.')];
  function show(e, v){ e.style.opacity = v ? 1 : 0; }
  function seg(p, q2, f){
    if(f <= 0) return;
    on('line', {'class':'hy-d', x1:p[0].toFixed(1), y1:p[1].toFixed(1),
      x2:(p[0] + (q2[0] - p[0])*Math.min(1, f)).toFixed(1), y2:(p[1] + (q2[1] - p[1])*Math.min(1, f)).toFixed(1)});
  }
  function draw(st, gq){
    if(RD) st = 9, gq = 1;
    while(ov.firstChild) ov.removeChild(ov.firstChild);
    var xm = Math.min(RX, Math.sqrt(RY));
    pa.setAttribute('d', st >= 1 ? curve(function(x){ return x*x; }, -xm, xm, st === 1 ? gq : 1) : '');
    show(f1, st >= 1 && !(st === 1 && gq < 1));
    trAt(f1, [X(-xm*.92), Y(Math.min(RY, xm*xm)*.86)], -6, 0);
    if(st >= 2){
      PTS.forEach(function(x, i){ if(st > 2 || gq >= (i + .5)/(PTS.length + 1)) on('circle', {'class':'hy-p g2', cx:X(x).toFixed(1), cy:Y(g(x)).toFixed(1), r:5.5}); });
      var gf = st > 2 ? 1 : Math.max(0, (gq*(PTS.length + 1) - PTS.length));
      gb.setAttribute('d', gf > 0 ? gpath(gf) : '');
    } else gb.setAttribute('d', '');
    var lx = KIND === 'line' ? (g(RX*.8) <= RY && g(RX*.8) >= -YB ? RX*.8 : -RX*.8) : (K > 0 ? RX*.75 : RX*.75);
    var ly = Math.max(-YB + .5, Math.min(RY - .5, g(lx)));
    show(f2, st > 2 || (st === 2 && gq >= 1));
    trAt(f2, [X(lx), Y(ly)], lx > 0 ? -40 : 10, ly > 0 ? -12 : 22);
    if(st >= 3) R.forEach(function(x, i){
      if(st === 3 && gq < (i + .5)/NR) return;
      on('circle', {'class':'hy-dot', cx:X(x).toFixed(1), cy:Y(x*x).toFixed(1), r:7});
    });
    axX.classList.toggle('touch', st === 4);
    if(st >= 4) R.forEach(function(x, i){
      var li = st > 4 ? 1 : Math.max(0, Math.min(1, gq*NR - i)); if(li <= 0) return;
      var p0 = [X(x), Y(x*x)], p1 = [X(x), CY];
      seg(p0, p1, li);
      if(li >= 1){
        on('circle', {'class':'hy-dot s', cx:p1[0].toFixed(1), cy:p1[1].toFixed(1), r:5});
        on('text', {'class':'hy-a', x:p1[0].toFixed(1), y:(CY + 20).toFixed(1), 'text-anchor':'middle'}, 'x = ' + rtx(x).replace('≈ ', '≈'));
      }
    });
  }
  var marks = el('div', 'hmk');
  marks.innerHTML = new Array(F.length).join('<i class="hide"></i>');
  box.appendChild(marks);
  var say = asay(box);
  var TW = RD ? {} : {1:900, 2:1400, 3:700, 4:900};
  box.__at = -1;
  box.__paint = function(){
    var st = trStep(marks, F.length);
    if(st === box.__at) return;
    var prev = box.__at; box.__at = st;
    say.textContent = F[st];
    if(TW[st] && prev === st - 1) atween(box, 0, 1, TW[st], function(v){ if(box.__at === st) draw(st, v); });
    else { if(box.__tw) cancelAnimationFrame(box.__tw); draw(st, 1); }
    fit();
  };
  box.__paint();
}
function hySq(box){
  if(box.dataset.mode === 'eq' || box.dataset.mode === 'eqr'){ hyEq(box); return; }
  var raw = box.dataset.xs || '-3;-2;-1;0;1;2;3';
  var XS = raw.split(';').map(hyNum).filter(function(x){ return isFinite(x); }).sort(function(a, b){ return a - b; });
  var RD = box.dataset.mode === 'read';
  var ASK = (box.dataset.ask || '').split('|').map(function(a){ return a.trim(); }).filter(Boolean).map(function(a){
    var p = a.split(':');
    return {t:p[0].trim(), v:(p[1] || '').split(';').map(hyNum).filter(function(v){ return isFinite(v); })};
  });
  var mx = 0, my = 0;
  XS.forEach(function(x){ mx = Math.max(mx, Math.abs(x)); });
  ASK.forEach(function(a){ a.v.forEach(function(v){
    if(a.t === 'x' || a.t === 'o') mx = Math.max(mx, Math.abs(v)); else my = Math.max(my, v);
  }); });
  var RX = Math.max(2, +box.dataset.r || Math.ceil(mx) + 1);
  var RY = Math.max(Math.ceil(mx*mx) + 1, Math.ceil(my) + 1), YB = 2;
  var S = Math.min(34, 380/(RY + YB), 400/(2*RX));
  var PL = 24, PR = 30, PT = 30, PB = 16, W = 2*RX*S + PL + PR, H = (RY + YB)*S + PT + PB;
  function X(x){ return PL + (x + RX)*S; } function Y(y){ return PT + (RY - y)*S; }
  var CX = X(0), CY = Y(0), stx = RX > 6 ? 2 : 1, sty = RY > 12 ? 2 : 1;
  var sq = function(x){ return Math.round(x*x*10000)/10000; };
  box.textContent = '';
  var tb = el('table', 'hy-t'), r1 = el('tr'), r2 = el('tr');
  var thx = el('th'); thx.textContent = 'x'; r1.appendChild(thx);
  var thy = el('th'); thy.textContent = 'y'; r2.appendChild(thy);
  var cols = [];
  XS.forEach(function(x){
    var a = el('td'), b = el('td'); a.textContent = hyTxt(x); r1.appendChild(a); r2.appendChild(b);
    cols.push({x:x, a:a, b:b});
  });
  tb.appendChild(r1); tb.appendChild(r2); box.appendChild(tb);
  if(box.hasAttribute('data-notab')) tb.style.display = 'none';
  var s = trSvg(box, '0 0 ' + W.toFixed(0) + ' ' + H.toFixed(0), 'Графік функції y = x² на координатній площині');
  var low = s.__n('rect', {'class':'hy-no', x:X(-RX), y:CY, width:2*RX*S, height:YB*S});
  var g;
  for(g = -RX; g <= RX; g++) if(g) s.__n('line', {'class':'hy-g', x1:X(g), y1:Y(-YB), x2:X(g), y2:Y(RY)});
  for(g = -YB; g <= RY; g++) if(g) s.__n('line', {'class':'hy-g', x1:X(-RX), y1:Y(g), x2:X(RX), y2:Y(g)});
  var axX = s.__n('line', {'class':'hy-ax', x1:X(-RX) - 6, y1:CY, x2:X(RX) + 10, y2:CY});
  var axY = s.__n('line', {'class':'hy-ax', x1:CX, y1:Y(-YB) + 6, x2:CX, y2:Y(RY) - 10});
  s.__n('path', {'class':'hy-ar', d:'M' + (X(RX) + 16) + ' ' + CY + ' l-10 -5 v10 z'});
  s.__n('path', {'class':'hy-ar', d:'M' + CX + ' ' + (Y(RY) - 16) + ' l-5 10 h10 z'});
  var tx = s.__n('text', {'class':'hy-l', x:X(RX) + 4, y:CY + 20}); tx.textContent = 'x';
  var ty = s.__n('text', {'class':'hy-l', x:CX + 10, y:Y(RY) - 4}); ty.textContent = 'y';
  var t;
  for(t = stx; t < RX; t += stx) [t, -t].forEach(function(v){ var a = s.__n('text', {'class':'hy-n', x:X(v), y:CY + 15}); a.textContent = hyTxt(v); });
  for(t = sty; t < RY; t += sty){ var b = s.__n('text', {'class':'hy-n', x:CX - 12, y:Y(t) + 4}); b.textContent = hyTxt(t); }
  var o = s.__n('text', {'class':'hy-n', x:CX - 9, y:CY + 15}); o.textContent = '0';
  var sym = s.__n('text', {'class':'hy-a', x:CX + 8, y:Y(RY*.62), 'text-anchor':'start'}); sym.textContent = 'вісь симетрії';
  var cv = [s.__n('path', {'class':'hy-c'}), s.__n('path', {'class':'hy-c'})];   /* x > 0, x < 0 */
  var pr = s.__n('g');
  var fn = s.__n('text', {'class':'hy-f'}); fn.textContent = 'y = x²';
  var vx = s.__n('circle', {'class':'hy-dot', cx:CX, cy:CY, r:6});
  var vt = s.__n('text', {'class':'hy-a', x:CX + 10, y:CY - 10, 'text-anchor':'start'}); vt.textContent = 'вершина (0; 0)';
  cols.forEach(function(c){ c.p = s.__n('circle', {'class':'hy-p', r:5.5, cx:X(c.x).toFixed(1), cy:Y(sq(c.x)).toFixed(1)}); });
  var ov = s.__n('g', {'class':'hy-ov'});
  function on(par, tg, at, txt){
    var e = D.createElementNS('http://www.w3.org/2000/svg', tg);
    for(var k in at) e.setAttribute(k, at[k]);
    if(txt != null) e.textContent = txt;
    par.appendChild(e); return e;
  }
  var XM = Math.min(RX, Math.sqrt(RY));
  function branch(sign, fr){
    var n = 60, m = Math.max(2, Math.round(n*fr)), d = '';
    for(var i = 0; i < m; i++){ var x = sign*XM*i/(n - 1); d += (i ? ' L' : 'M') + X(x).toFixed(1) + ' ' + Y(x*x).toFixed(1); }
    return fr > .001 ? d : '';
  }
  var F = [
    'Будуємо графік y = x². Складаємо таблицю: y = x · x.',
    'x ≥ 0: 0² = 0, 1² = 1, 2² = 4… Кожна пара (x; y) — точка на площині.',
    'Відʼємні x: (−2)² = 4, як і 2². Протилежні x дають той самий y — точки дзеркальні.',
    'Зʼєднуємо точки плавною лінією від (0; 0) праворуч: що далі від нуля, то крутіше вгору.',
    'Ліва частина — дзеркально. Графік y = x² — парабола, (0; 0) — її вершина, дві частини — гілки.',
    'Вісь y ділить параболу навпіл: (−x)² = x². Вісь y — вісь симетрії параболи.',
    'x² ≥ 0 для будь-якого x: нижче осі x графіка немає. Вісь x він лише торкається — у вершині. y ≥ 0.'
  ];
  if(RD) F = ['Графік y = x² — парабола. Читаємо його: від однієї осі — до параболи — до другої осі.'];
  var NB = F.length;
  var rt = function(v){ var r = Math.sqrt(v), q = Math.round(r*10)/10; return Math.abs(q*q - v) < 1e-9 ? hyTxt(q) : '≈ ' + hyTxt(q); };
  ASK.forEach(function(a){
    if(a.t === 'x') F.push('Значення функції: від x на осі x — до параболи, звідти — до осі y. ' +
      a.v.map(function(v){ return 'x = ' + hyTxt(v) + ' → y = ' + hyTxt(sq(v)); }).join('; ') + '.');
    else if(a.t === 'y') F.push('Значення аргументу: від y на осі y — до обох гілок, звідти — до осі x. ' +
      a.v.map(function(v){ return v ? 'y = ' + hyTxt(v) + ' → x = −' + rt(v).replace('≈ ', '') + ' або x = ' + rt(v).replace('≈ ', '') + (rt(v).charAt(0) === '≈' ? ' (приблизно)' : '') : 'y = 0 → x = 0'; }).join('; ') + '.');
    else if(a.t === 'o') F.push('Знаменник дорівнює нулю при ' + a.v.map(function(v){ return 'x = ' + hyTxt(v); }).join(' і ') +
      ' — ці x не можна брати. Точк' + (a.v.length > 1 ? 'и ' : 'у ') + a.v.map(function(v){ return '(' + hyTxt(v) + '; ' + hyTxt(sq(v)) + ')'; }).join(', ') +
      ' виколюємо: порожній кружечок на параболі.');
  });
  function show(e, v){ e.style.opacity = v ? 1 : 0; }
  function draw(st, gg){
    var pos = cols.filter(function(c){ return c.x >= 0; });
    var neg = cols.filter(function(c){ return c.x < 0; }).reverse();
    function lit(list, from){
      list.forEach(function(c, i){
        var v = st > from || (st === from && gg >= (i + .5)/list.length);
        c.b.textContent = v ? hyTxt(sq(c.x)) : '';
        c.b.classList.toggle('on', st === from && v); c.a.classList.toggle('on', st === from && v);
        show(c.p, v); c.v = v;
      });
    }
    lit(pos, 1); lit(neg, 2);
    while(pr.firstChild) pr.removeChild(pr.firstChild);
    if(st === 2) neg.forEach(function(c){
      if(c.v && pos.some(function(p){ return Math.abs(p.x + c.x) < 1e-9; }))
        on(pr, 'line', {'class':'hy-pr', x1:X(c.x).toFixed(1), y1:Y(sq(c.x)).toFixed(1), x2:X(-c.x).toFixed(1), y2:Y(sq(c.x)).toFixed(1)});
    });
    cv[0].setAttribute('d', st >= 3 ? branch(1, st === 3 ? gg : 1) : '');
    cv[1].setAttribute('d', st >= 4 ? branch(-1, st === 4 ? gg : 1) : '');
    show(vx, st >= 4); show(vt, st >= 4 && st < 7); show(fn, st >= 4);
    trAt(fn, [X(XM*.78), Y(XM*XM*.6)], 10, 0);
    axY.classList.toggle('sym', st === 5); show(sym, st === 5);
    low.classList.toggle('on', st === 6); axX.classList.toggle('touch', st === 6);
  }
  function seg(p, q, f){
    if(f <= 0) return;
    on(ov, 'line', {'class':'hy-d', x1:p[0].toFixed(1), y1:p[1].toFixed(1),
      x2:(p[0] + (q[0] - p[0])*Math.min(1, f)).toFixed(1), y2:(p[1] + (q[1] - p[1])*Math.min(1, f)).toFixed(1)});
  }
  function lab(p, txt, anc, dx, dy){ on(ov, 'text', {'class':'hy-a', x:(p[0] + dx).toFixed(1), y:(p[1] + dy).toFixed(1), 'text-anchor':anc}, txt); }
  function dot(p, cl){ on(ov, 'circle', {'class':'hy-dot' + (cl || ''), cx:p[0].toFixed(1), cy:p[1].toFixed(1), r:cl ? 5 : 6}); }
  function ask(a, gg){
    while(ov.firstChild) ov.removeChild(ov.firstChild);
    if(!a) return;
    var n = a.v.length;
    a.v.forEach(function(v, i){
      var li = Math.max(0, Math.min(1, gg*n - i)); if(li <= 0) return;
      if(a.t === 'o'){
        var ph = [X(v), Y(sq(v))];
        on(ov, 'circle', {'class':'hy-hole', cx:ph[0].toFixed(1), cy:ph[1].toFixed(1), r:(7*Math.min(1, li*1.5)).toFixed(1)});
        if(li >= 1) lab(ph, 'x ≠ ' + hyTxt(v), v < 0 ? 'end' : 'start', v < 0 ? -11 : 11, 5);
        return;
      }
      if(a.t === 'x'){
        var w = sq(v), p0 = [X(v), CY], p1 = [X(v), Y(w)], p2 = [CX, Y(w)];
        dot(p0, ' s'); lab(p0, hyTxt(v), 'middle', 0, 18);
        seg(p0, p1, li*2);
        if(li >= .5){ dot(p1); seg(p1, p2, (li - .5)*2); }
        if(li >= 1){ dot(p2, ' s'); lab(p2, hyTxt(w), v > 0 ? 'end' : 'start', v > 0 ? -8 : 8, 5); }
        return;
      }
      var r = Math.sqrt(v), q0 = [CX, Y(v)];
      dot(q0, ' s'); lab(q0, hyTxt(v), 'end', -8, -6);
      [-1, 1].forEach(function(sg){
        if(!r && sg < 0) return;
        var q1 = [X(sg*r), Y(v)], q2 = [X(sg*r), CY];
        seg(q0, q1, li*2);
        if(li >= .5){ dot(q1); seg(q1, q2, (li - .5)*2); }
        if(li >= 1){ dot(q2, ' s'); lab(q2, (sg < 0 && r ? '−' : '') + rt(v).replace('≈ ', '≈'), 'middle', 0, 18); }
      });
    });
  }
  function frame(st, gg){
    if(st < NB && !RD){ ask(null); draw(st, gg); return; }
    draw(4, 1); show(vt, false); ask(st >= NB ? ASK[st - NB] : null, gg);
  }
  var marks = el('div', 'hmk');
  marks.innerHTML = new Array(F.length).join('<i class="hide"></i>');
  box.appendChild(marks);
  var say = asay(box);
  var TW = RD ? {} : {1:900, 2:900, 3:900, 4:900};
  ASK.forEach(function(a, i){ TW[NB + i] = 500 + 700*Math.max(1, a.v.length); });
  box.__at = -1;
  box.__paint = function(){
    var st = trStep(marks, F.length);
    if(st === box.__at) return;
    var prev = box.__at; box.__at = st;
    say.textContent = F[st];
    if(TW[st] && prev === st - 1) atween(box, 0, 1, TW[st], function(v){ if(box.__at === st) frame(st, v); });
    else { if(box.__tw) cancelAnimationFrame(box.__tw); frame(st, 1); }
    fit();
  };
  box.__paint();
}
$$('.hyp').forEach(function(box){
  if(box.dataset.fn === 'sq'){ hySq(box); return; }
  var K = hyNum(box.dataset.k || '6'); if(!K || !isFinite(K)) K = 6;
  var raw = box.dataset.xs || '-6;-4;-3;-2;-1;1;2;3;4;6';
  var XS = raw.split(raw.indexOf(';') >= 0 ? ';' : ',').map(hyNum)
    .filter(function(x){ return x && isFinite(x); }).sort(function(a, b){ return a - b; });
  var FL = box.dataset.flip ? hyNum(box.dataset.flip) : 0; if(!isFinite(FL)) FL = 0;
  var RD = box.dataset.mode === 'read';
  var ASK = (box.dataset.ask || '').split('|').map(function(a){ return a.trim(); }).filter(Boolean).map(function(a){
    var p = a.split(':');
    return {t:p[0].trim(), v:(p[1] || '').split(';').map(hyNum).filter(function(v){ return v && isFinite(v); })};
  });
  if(RD || ASK.length) FL = 0;
  var big = 0;
  XS.forEach(function(x){ big = Math.max(big, Math.abs(x), Math.abs(K/x), FL ? Math.abs(FL/x) : 0); });
  var R = Math.max(3, Math.min(14, +box.dataset.r || Math.ceil(big) + 1));
  var W = 400, C = W/2, S = (C - 22)/R, step = R > 7 ? 2 : 1;
  function X(x){ return C + x*S; } function Y(y){ return C - y*S; }
  box.textContent = '';
  /* таблиця */
  var tb = el('table', 'hy-t'), r1 = el('tr'), r2 = el('tr');
  var thx = el('th'); thx.textContent = 'x'; r1.appendChild(thx);
  var thy = el('th'); thy.textContent = 'y'; r2.appendChild(thy);
  var cols = [];
  var cut = XS.filter(function(x){ return x < 0; }).length;
  XS.forEach(function(x, i){
    if(i === cut){
      var zx = el('td', 'z'), zy = el('td', 'z'); zx.textContent = '0'; zy.textContent = '✗';
      r1.appendChild(zx); r2.appendChild(zy); cols.zero = [zx, zy];
    }
    var a = el('td'), b = el('td'); a.textContent = hyTxt(x); r1.appendChild(a); r2.appendChild(b);
    cols.push({x:x, a:a, b:b});
  });
  if(!cols.zero){ var zx2 = el('td', 'z'), zy2 = el('td', 'z'); zx2.textContent = '0'; zy2.textContent = '✗'; r1.appendChild(zx2); r2.appendChild(zy2); cols.zero = [zx2, zy2]; }
  tb.appendChild(r1); tb.appendChild(r2); box.appendChild(tb);
  if(box.hasAttribute('data-notab')) tb.style.display = 'none';
  /* площина */
  var s = trSvg(box, '0 0 ' + W + ' ' + W, 'Графік функції y = k/x на координатній площині');
  var Q = [[1, -1], [-1, -1], [-1, 1], [1, 1]].map(function(q, i){   /* I, II, III, IV */
    return s.__n('rect', {'class':'hy-q', x:q[0] > 0 ? C : C - R*S, y:q[1] < 0 ? C - R*S : C, width:R*S, height:R*S});
  });
  for(var g = -R; g <= R; g++){
    if(!g) continue;
    s.__n('line', {'class':'hy-g', x1:X(g), y1:Y(-R), x2:X(g), y2:Y(R)});
    s.__n('line', {'class':'hy-g', x1:X(-R), y1:Y(g), x2:X(R), y2:Y(g)});
  }
  ['I', 'II', 'III', 'IV'].forEach(function(t, i){
    var q = [[1, 1], [-1, 1], [-1, -1], [1, -1]][i];
    var e = s.__n('text', {'class':'hy-qn', x:X(q[0]*R*.82), y:Y(q[1]*R*.82) + 6}); e.textContent = t;
  });
  var axX = s.__n('line', {'class':'hy-ax', x1:X(-R) - 6, y1:C, x2:X(R) + 10, y2:C});
  var axY = s.__n('line', {'class':'hy-ax', x1:C, y1:Y(-R) + 6, x2:C, y2:Y(R) - 10});
  s.__n('path', {'class':'hy-ar', d:'M' + (X(R) + 16) + ' ' + C + ' l-10 -5 v10 z'});
  s.__n('path', {'class':'hy-ar', d:'M' + C + ' ' + (Y(R) - 16) + ' l-5 10 h10 z'});
  var tx = s.__n('text', {'class':'hy-l', x:X(R) + 4, y:C + 20}); tx.textContent = 'x';
  var ty = s.__n('text', {'class':'hy-l', x:C + 10, y:Y(R) - 4}); ty.textContent = 'y';
  for(var t = step; t < R; t += step){
    [t, -t].forEach(function(v){
      var a = s.__n('text', {'class':'hy-n', x:X(v), y:C + 15}); a.textContent = hyTxt(v);
      var b = s.__n('text', {'class':'hy-n', x:C - 12, y:Y(v) + 4}); b.textContent = hyTxt(v);
    });
  }
  var o = s.__n('text', {'class':'hy-n', x:C - 9, y:C + 15}); o.textContent = '0';
  var cv = [s.__n('path', {'class':'hy-c'}), s.__n('path', {'class':'hy-c'})];   /* x > 0, x < 0 */
  var fn = s.__n('text', {'class':'hy-f'});
  cols.forEach(function(c){ c.p = s.__n('circle', {'class':'hy-p', r:5.5}); });
  var ov = s.__n('g', {'class':'hy-ov'});
  function on(t, at, txt){
    var e = D.createElementNS('http://www.w3.org/2000/svg', t);
    for(var k in at) e.setAttribute(k, at[k]);
    if(txt != null) e.textContent = txt;
    ov.appendChild(e); return e;
  }
  /* гілка: від осі y назовні, частка fr довжини */
  function branch(sign, k, fr){
    var t0 = Math.max(Math.abs(k)/R, .04), t1 = R, n = 70, d = '', m = Math.max(2, Math.round(n*fr));
    for(var i = 0; i < m; i++){
      var tt = t0*Math.pow(t1/t0, i/(n - 1)), x = sign*tt, y = k/x;
      if(Math.abs(y) > R) y = y > 0 ? R : -R;
      d += (i ? ' L' : 'M') + X(x).toFixed(1) + ' ' + Y(y).toFixed(1);
    }
    return fr > .001 ? d : '';
  }
  var kTxt = function(k){ return 'y = ' + (k < 0 ? '−' : '') + anum(Math.abs(k)) + '/x'; };
  var qq = function(k){ return k > 0 ? 'I і III' : 'II і IV'; };
  var F = [
    'Будуємо графік ' + kTxt(K) + '. Складаємо таблицю: y = ' + hyTxt(K) + ' : x.',
    'Додатні x: рахуємо y. Кожна пара (x; y) — точка на площині.',
    'Відʼємні x: ' + hyTxt(K) + ' ділимо на відʼємне — y ' + (K > 0 ? 'теж відʼємний' : 'додатний') + '. Ще точки.',
    'x = 0 брати не можна: на нуль не ділять. Тому графік не перетинає вісь y. І y = 0 ніколи не буде — вісь x теж не перетинає.',
    'Зʼєднуємо точки плавною лінією — це гілка. Що більший x, то ближче вона до осі x, але не торкається її. Так само біля осі y.',
    'Друга гілка — через точки з відʼємними x. Графік ' + kTxt(K) + ' — гіпербола: дві гілки.',
    'k ' + (K > 0 ? '> 0' : '< 0') + ' — гілки в ' + qq(K) + ' чвертях.'
  ];
  if(FL) F.push('А якщо k = ' + hyTxt(FL) + '? Знак y зміниться: гілки переїжджають у ' + qq(FL) + ' чверті.');
  if(RD) F = ['Графік ' + kTxt(K) + ' — гіпербола. Читаємо його: від однієї осі — до гілки — до другої осі.'];
  var NB = F.length;
  var pz = function(v){ return v < 0 ? '(' + hyTxt(v) + ')' : hyTxt(v); };
  var r3 = function(v){ return Math.round(v*1000)/1000; };
  var xNeg = function(sg){ return sg*(K > 0 ? 1 : -1) < 0; };   /* y знаку sg — при x < 0? */
  ASK.forEach(function(a){
    if(a.t === 'x') F.push('Значення функції: від x на осі x — до графіка, звідти — до осі y. ' +
      a.v.map(function(v){ return 'x = ' + hyTxt(v) + ' → y = ' + hyTxt(r3(K/v)); }).join('; ') + '.');
    else if(a.t === 'y') F.push('Значення аргументу: від y на осі y — до графіка, звідти — до осі x. ' +
      a.v.map(function(v){ return 'y = ' + hyTxt(v) + ' → x = ' + hyTxt(r3(K/v)); }).join('; ') + '.');
    else if(a.t === 'neg') F.push('y < 0 — частина графіка під віссю x. Її точки мають x ' + (xNeg(-1) ? '< 0' : '> 0') +
      '. Отже, функція відʼємна при x ' + (xNeg(-1) ? '< 0' : '> 0') + '.');
    else if(a.t === 'pos') F.push('y > 0 — частина графіка над віссю x. Функція додатна при x ' + (xNeg(1) ? '< 0' : '> 0') + '.');
    else if(a.t === 'k') F.push('Кожна точка графіка: x · y = ' + hyTxt(K) + '. ' +
      a.v.map(function(v){ return hyTxt(v) + ' · ' + pz(r3(K/v)) + ' = ' + hyTxt(K); }).join('; ') +
      '. Тому k = x · y.');
  });
  function show(e, v){ e.style.opacity = v ? 1 : 0; }
  function draw(st, gg){
    var k = st === 7 ? K + (FL - K)*gg : K, kf = st === 7 && gg > .5 ? FL : K;
    var pos = cols.filter(function(c){ return c.x > 0; }), neg = cols.filter(function(c){ return c.x < 0; });
    function lit(list, from, cur){
      list.forEach(function(c, i){
        var v = st > from || (st === from && gg >= (i + .5)/list.length);
        c.b.textContent = v ? hyTxt(Math.round(kf/c.x*1000)/1000) : '';
        c.b.classList.toggle('on', st === from && v); c.a.classList.toggle('on', st === from && v);
        c.p.setAttribute('cx', X(c.x).toFixed(1)); c.p.setAttribute('cy', Y(k/c.x).toFixed(1));
        show(c.p, v);
      });
    }
    lit(pos, 1); lit(neg, 2);
    cols.zero.forEach(function(z){ z.classList.toggle('vis', st >= 3); });
    axX.classList.toggle('bad', st === 3); axY.classList.toggle('bad', st === 3);
    cv[0].setAttribute('d', st >= 4 ? branch(1, k, st === 4 ? gg : 1) : '');
    cv[1].setAttribute('d', st >= 5 ? branch(-1, k, st === 5 ? gg : 1) : '');
    var kq = st === 7 ? (gg > .5 ? FL : K) : K;
    Q.forEach(function(r, i){ r.classList.toggle('on', st >= 6 && ((kq > 0) === (i === 0 || i === 2))); });
    fn.textContent = kTxt(kq);
    var fx = Math.min(R*.55, Math.max(1.2, Math.abs(kq)/R*3)), fy = kq/fx;
    trAt(fn, [X(fx), Y(Math.max(-R, Math.min(R, fy)))], 12, kq > 0 ? -10 : 22);
    show(fn, st >= 5);
  }
  function seg(p, q, f, cls){
    if(f <= 0) return;
    on('line', {'class':cls || 'hy-d', x1:p[0].toFixed(1), y1:p[1].toFixed(1),
      x2:(p[0] + (q[0] - p[0])*Math.min(1, f)).toFixed(1), y2:(p[1] + (q[1] - p[1])*Math.min(1, f)).toFixed(1)});
  }
  function lab(p, t, anc, dx, dy){ on('text', {'class':'hy-a', x:(p[0] + dx).toFixed(1), y:(p[1] + dy).toFixed(1), 'text-anchor':anc}, t); }
  function ask(a, gg){
    while(ov.firstChild) ov.removeChild(ov.firstChild);
    if(!a) return;
    if(a.t === 'neg' || a.t === 'pos'){
      var sg = a.t === 'neg' ? -1 : 1, xs = xNeg(sg) ? -1 : 1, cl = a.t === 'neg' ? 'n' : 'p';
      var hl = on('path', {'class':'hy-hl ' + cl, d:branch(xs, K, 1)}); hl.style.opacity = gg;
      seg([C, C], [X(xs*R), C], gg, 'hy-xs ' + cl);
      if(gg >= 1) lab([X(xs*R*.55), C], 'x ' + (xs < 0 ? '< 0' : '> 0'), 'middle', 0, sg > 0 ? 24 : -12);
      return;
    }
    var n = a.v.length;
    a.v.forEach(function(v, i){
      var li = Math.max(0, Math.min(1, gg*n - i)); if(li <= 0) return;
      var w = K/v;
      if(a.t === 'k'){
        var px = X(v), py = Y(w), f = li;
        var qx = C + (px - C)*f, qy = C + (py - C)*f;
        on('rect', {'class':'hy-k', x:Math.min(C, qx).toFixed(1), y:Math.min(C, qy).toFixed(1),
          width:Math.abs(qx - C).toFixed(1), height:Math.abs(qy - C).toFixed(1)});
        if(li >= 1){
          on('circle', {'class':'hy-dot', cx:px.toFixed(1), cy:py.toFixed(1), r:6});
          lab([px, py], hyTxt(v) + ' · ' + pz(r3(w)) + ' = ' + hyTxt(K), v > 0 ? 'start' : 'end', v > 0 ? 9 : -9, w > 0 ? -8 : 18);
        }
        return;
      }
      var p0, p1, p2;
      if(a.t === 'x'){ p0 = [X(v), C]; p1 = [X(v), Y(w)]; p2 = [C, Y(w)]; }
      else { p0 = [C, Y(v)]; p1 = [X(w), Y(v)]; p2 = [X(w), C]; }
      on('circle', {'class':'hy-dot s', cx:p0[0].toFixed(1), cy:p0[1].toFixed(1), r:5});
      seg(p0, p1, li*2); if(li >= .5){ on('circle', {'class':'hy-dot', cx:p1[0].toFixed(1), cy:p1[1].toFixed(1), r:6}); seg(p1, p2, (li - .5)*2); }
      if(a.t === 'x'){
        lab(p0, hyTxt(v), 'middle', 0, w > 0 ? 18 : -9);
        if(li >= 1){ on('circle', {'class':'hy-dot', cx:p2[0], cy:p2[1].toFixed(1), r:5}); lab(p2, hyTxt(r3(w)), v > 0 ? 'end' : 'start', v > 0 ? -8 : 8, 5); }
      } else {
        lab(p0, hyTxt(v), w > 0 ? 'end' : 'start', w > 0 ? -8 : 8, 5);
        if(li >= 1){ on('circle', {'class':'hy-dot', cx:p2[0].toFixed(1), cy:p2[1], r:5}); lab(p2, hyTxt(r3(w)), 'middle', 0, v > 0 ? 18 : -9); }
      }
    });
  }
  function frame(st, gg){
    if(st < NB && !RD){ ask(null); draw(st, gg); return; }
    draw(5, 1); ask(st >= NB ? ASK[st - NB] : null, gg);
  }
  var marks = el('div', 'hmk');
  marks.innerHTML = new Array(F.length).join('<i class="hide"></i>');
  box.appendChild(marks);
  var say = asay(box);
  var TW = RD ? {} : {1:900, 2:900, 4:900, 5:900, 7:1400};
  ASK.forEach(function(a, i){ TW[NB + i] = a.t === 'neg' || a.t === 'pos' ? 900 : 500 + 700*Math.max(1, a.v.length); });
  box.__at = -1;
  box.__paint = function(){
    var st = trStep(marks, F.length);
    if(st === box.__at) return;
    var prev = box.__at; box.__at = st;
    say.textContent = F[st];
    if(TW[st] && prev === st - 1) atween(box, 0, 1, TW[st], function(v){ if(box.__at === st) frame(st, v); });
    else {
      if(box.__tw) cancelAnimationFrame(box.__tw);
      frame(st, 1);
    }
    fit();
  };
  box.__paint();
});

/* ─────────────────────────────────────────────────────────────────────
   C66 · .wire — периметр як довжина дроту (5-З мат. 84, 18.12.2026)
     <div class="wire" data-a="6" data-b="4" data-sq></div>   data-unit="см"
     Пробіл: прямокутник ABCD з дроту, кути прямі → протилежні сторони рівні (пари кольорів)
     → дріт розрізають у A і розгинають у пряму: P — довжина дроту → P = a + b + a + b
     → однакові кольори зʼїжджаються: P = 2a + 2b = 2(a + b);
     data-sq — з того самого дроту квадрат: дріт ділиться на 4 рівні частини (P : 4),
     згинається — P = 4a.
     data-find — навпаки, шукаємо сторону (5-З мат. 85): b = «?» → дріт розгинається →
       дужка над половиною дроту «P : 2 = a + b» (друга половина блякне) → b = P : 2 − a.
     data-find="diff" data-d="3" — «одна сторона на 3 більша» (a = b + 3): обидві «?» →
       половина дроту → від неї відрізаємо зайві 3 (червоне) → решта — дві однакові частини,
       (P : 2 − 3) : 2 = b → a = b + 3.
   ───────────────────────────────────────────────────────────────────── */
$$('.wire').forEach(function(box){
  var A = hyNum(box.dataset.a || '6'), B = hyNum(box.dataset.b || '4'), U = box.dataset.unit || 'см';
  if(!(A > 0)) A = 6; if(!(B > 0)) B = 4;
  var P = 2*(A + B), SQ = box.hasAttribute('data-sq'), SS = P/4;
  var FIND = box.hasAttribute('data-find') ? (box.dataset.find === 'diff' ? 'diff' : 'b') : '', DD = hyNum(box.dataset.d || '0');
  if(FIND === 'diff'){ if(!(DD > 0)) DD = A - B; A = B + DD; P = 2*(A + B); SQ = false; }
  if(FIND) SQ = false;
  var W = 440, X0 = 20, Y0 = FIND ? 74 : 46;
  var sc = Math.min((W - 2*X0)/P, 150/Math.max(B, SQ ? SS : 0, 1), 150/Math.max(A, 1)*3);
  var N = function(v){ return anum(Math.round(v*1000)/1000); };
  box.textContent = '';
  var s = trSvg(box, '0 0 ' + W + ' ' + Math.round(Y0 + Math.max(B, SQ ? SS : 0)*sc + 40), 'Прямокутник з дроту розгинається в пряму');
  var crn = s.__n('g', {'class':'wi-cr'});
  var segs = [0, 1, 2, 3].map(function(i){ return s.__n('line', {'class':'wi-s'}); });
  var dots = [0, 1, 2, 3].map(function(){ return s.__n('circle', {'class':'wi-d', r:4.5}); });
  var lab = [0, 1, 2, 3].map(function(){ return s.__n('text', {'class':'wi-l'}); });
  var vl = ['A', 'B', 'C', 'D'].map(function(t){ var e = s.__n('text', {'class':'wi-v'}); e.textContent = t; return e; });
  var br = s.__n('path', {'class':'wi-br'}), brt = s.__n('text', {'class':'wi-p'});
  var hx = s.__n('path', {'class':'wi-x'}), hb = s.__n('path', {'class':'wi-hb'}), ht = s.__n('text', {'class':'wi-ht'}), hk = s.__n('path', {'class':'wi-hk'});
  var fx = el('div', 'wi-f'); box.appendChild(fx);
  var LEN = [A, B, A, B], NM = ['a', 'b', 'a', 'b'];
  var F = [
    {say:'Прямокутник ABCD зігнули з дроту. Усі кути прямі. Довжина a = ' + N(A) + ' ' + U + ', ширина b = ' + N(B) + ' ' + U + '.', f:''},
    {say:'Протилежні сторони прямокутника рівні: AB = DC = a, BC = AD = b.', f:'AB = DC = <i>a</i>, &nbsp;BC = AD = <i>b</i>'},
    {say:'Розрізаємо дріт у вершині A і розгинаємо. Довжина всього дроту — це периметр P.', f:'<i>P</i> — довжина всього дроту'},
    {say:'Дріт — це всі чотири сторони підряд.', f:'<i>P</i> = <i>a</i> + <i>b</i> + <i>a</i> + <i>b</i> = ' + [A, B, A, B].map(N).join(' + ') + ' = ' + N(P) + ' ' + U},
    {say:'Однакові сторони — разом: дві a і дві b.', f:'<i>P</i> = 2<i>a</i> + 2<i>b</i> = 2(<i>a</i> + <i>b</i>) = 2 · (' + N(A) + ' + ' + N(B) + ') = ' + N(P) + ' ' + U}
  ];
  if(SQ){
    F.push({say:'З того самого дроту — квадрат: ділимо дріт на 4 рівні частини.', f:N(P) + ' : 4 = ' + N(SS) + ' ' + U});
    F.push({say:'Згинаємо. У квадрата всі сторони рівні, тому P = 4a.', f:'<i>P</i> = <i>a</i> + <i>a</i> + <i>a</i> + <i>a</i> = 4<i>a</i> = 4 · ' + N(SS) + ' = ' + N(P) + ' ' + U});
  }
  var H = P/2, REV = 99;
  if(FIND === 'b'){
    REV = 4;
    F = [
      {say:'Прямокутник ABCD з дроту. Відомо: P = ' + N(P) + ' ' + U + ', a = ' + N(A) + ' ' + U + '. Друга сторона b — невідома.', f:'<i>P</i> = ' + N(P) + ' ' + U + ', <i>a</i> = ' + N(A) + ' ' + U + ', <i>b</i> = ?'},
      {say:'Протилежні сторони рівні: дві сторони a і дві сторони b.', f:'AB = DC = <i>a</i>, &nbsp;BC = AD = <i>b</i>'},
      {say:'Розгинаємо дріт: уся його довжина — периметр, a + b + a + b.', f:'<i>P</i> = <i>a</i> + <i>b</i> + <i>a</i> + <i>b</i> = ' + N(P) + ' ' + U},
      {say:'Половина дроту — це одна сторона a і одна сторона b. Ділимо периметр навпіл.', f:'<i>a</i> + <i>b</i> = <i>P</i> : 2 = ' + N(P) + ' : 2 = ' + N(H) + ' ' + U},
      {say:'З половини забираємо відому сторону a — лишається b.', f:'<i>b</i> = ' + N(H) + ' − ' + N(A) + ' = ' + N(B) + ' ' + U}
    ];
  } else if(FIND === 'diff'){
    REV = 6;
    F = [
      {say:'Прямокутник з дроту, P = ' + N(P) + ' ' + U + '. Обидві сторони невідомі, але одна на ' + N(DD) + ' ' + U + ' більша за іншу.', f:'<i>P</i> = ' + N(P) + ' ' + U + ', одна сторона на ' + N(DD) + ' ' + U + ' більша'},
      {say:'Протилежні сторони рівні: дві довші й дві коротші.', f:'довша = коротша + ' + N(DD)},
      {say:'Розгинаємо дріт: уся його довжина — периметр.', f:'<i>P</i> = ' + N(P) + ' ' + U},
      {say:'Половина дроту — одна довша й одна коротша сторона.', f:'довша + коротша = ' + N(P) + ' : 2 = ' + N(H) + ' ' + U},
      {say:'Довша має зайві ' + N(DD) + ' ' + U + '. Відрізаємо їх — що лишилось?', f:N(H) + ' − ' + N(DD) + ' = ' + N(H - DD) + ' ' + U},
      {say:'Лишились дві ОДНАКОВІ частини — дві коротші сторони. Ділимо навпіл.', f:'коротша: ' + N(H - DD) + ' : 2 = ' + N(B) + ' ' + U},
      {say:'Довша — на ' + N(DD) + ' більша. Перевірка: 2 · (' + N(A) + ' + ' + N(B) + ') = ' + N(P) + '.', f:'довша: ' + N(B) + ' + ' + N(DD) + ' = ' + N(A) + ' ' + U}
    ];
  }
  function lerp(p, q, t){ return p + (q - p)*t; }
  function sm(t){ return t*t*(3 - 2*t); }
  /* стан → 4 відрізки: довжини, кути, зсуви вздовж прямої */
  function geom(st, g){
    var L = LEN.slice(), th = [0, 90, 180, 270], t = 0, ord = null, sw = 0, cl = ['wi-0', 'wi-0', 'wi-0', 'wi-0'], sq = 0;
    if(st >= 1) cl = ['wa', 'wb', 'wa', 'wb'];
    if(st === 2) t = sm(g); if(st >= 3) t = 1;
    if(st === 4){ ord = sm(g); sw = Math.sin(Math.PI*g); }
    if(st >= 5){ ord = 1; }
    if(st === 5){ var k = sm(g); L = L.map(function(l){ return lerp(l, SS, k); }); if(g > .5) cl = ['ws', 'ws', 'ws', 'ws']; }
    if(st >= 6){ L = [SS, SS, SS, SS]; cl = ['ws', 'ws', 'ws', 'ws']; t = 1 - sm(st === 6 ? g : 1); sq = 1; }
    var out = [];
    if(ord === null){
      var x = X0, y = Y0;
      for(var i = 0; i < 4; i++){
        var a = th[i]*(1 - t)*Math.PI/180, x2 = x + L[i]*sc*Math.cos(a), y2 = y + L[i]*sc*Math.sin(a);
        out.push({x1:x, y1:y, x2:x2, y2:y2, c:cl[i], n:i}); x = x2; y = y2;
      }
      return {seg:out, rect:t === 0 && st <= 1, sq:false};
    }
    /* пряма з перестановкою a, b, a, b → a, a, b, b; для квадрата — згинання з тієї ж послідовності */
    var o1 = [0, 2, 1, 3], pos0 = [], pos1 = [], c0 = X0, c1 = X0, j;
    for(j = 0; j < 4; j++){ pos0[j] = c0; c0 += L[j]*sc; }
    for(j = 0; j < 4; j++){ pos1[o1[j]] = c1; c1 += L[o1[j]]*sc; }
    if(sq){
      var x3 = X0, y3 = Y0;
      for(j = 0; j < 4; j++){
        var a3 = th[j]*(1 - t)*Math.PI/180, n = o1[j], xx = x3 + L[n]*sc*Math.cos(a3), yy = y3 + L[n]*sc*Math.sin(a3);
        out[n] = {x1:x3, y1:y3, x2:xx, y2:yy, c:cl[n], n:n}; x3 = xx; y3 = yy;
      }
      return {seg:out, rect:false, sq:t === 0};
    }
    for(j = 0; j < 4; j++){
      var xs = lerp(pos0[j], pos1[j], ord), dy = (j === 1 || j === 2) ? -26*sw*(j === 1 ? 1 : -1) : 0;
      out[j] = {x1:xs, y1:Y0 + dy, x2:xs + L[j]*sc, y2:Y0 + dy, c:cl[j], n:j};
    }
    return {seg:out, rect:false, sq:false};
  }
  function draw(st, g){
    var G = FIND ? geom(Math.min(st, 3), st > 3 ? 1 : g) : geom(st, g);
    G.seg.forEach(function(q, i){
      var e = segs[i];
      e.setAttribute('x1', q.x1.toFixed(1)); e.setAttribute('y1', q.y1.toFixed(1));
      e.setAttribute('x2', q.x2.toFixed(1)); e.setAttribute('y2', q.y2.toFixed(1));
      e.setAttribute('class', 'wi-s ' + q.c);
      dots[i].setAttribute('cx', q.x1.toFixed(1)); dots[i].setAttribute('cy', q.y1.toFixed(1));
      var dx = q.x2 - q.x1, dy = q.y2 - q.y1, d = Math.sqrt(dx*dx + dy*dy) || 1, nx = dy/d, ny = -dx/d;
      var t = lab[i];
      t.setAttribute('x', ((q.x1 + q.x2)/2 + nx*16).toFixed(1)); t.setAttribute('y', ((q.y1 + q.y2)/2 + ny*16 + 5).toFixed(1));
      var len = Math.round(d/sc*100)/100;
      t.textContent = st >= 5 ? N(st === 5 && g < 1 ? Math.round(len) : SS) : (st >= 1 ? NM[i] + ' = ' : '') + N(LEN[i]);
      if(FIND === 'b' && i % 2 === 1 && st < REV) t.textContent = 'b = ?';
      if(FIND === 'b' && i % 2 === 0) t.textContent = 'a = ' + N(A);
      if(FIND === 'diff') t.textContent = st >= REV ? N(LEN[i]) : (i % 2 ? '?' : '? + ' + N(DD));
      e.style.opacity = t.style.opacity = FIND && st >= 3 && i >= 2 ? .22 : 1;
      t.setAttribute('class', 'wi-l ' + (q.c === 'wi-0' ? '' : q.c));
      vl[i].style.opacity = G.rect ? 1 : 0;
    });
    if(G.rect){
      var cs = [[X0, Y0, 1, 1], [X0 + A*sc, Y0, -1, 1], [X0 + A*sc, Y0 + B*sc, -1, -1], [X0, Y0 + B*sc, 1, -1]];
      cs.forEach(function(c, i){ trAt(vl[i], [c[0], c[1]], c[2] < 0 ? 8 : -16, c[3] < 0 ? 18 : -8); });
    }
    var k = '', ss = G.sq ? SS*sc : B*sc, aa = G.sq ? SS*sc : A*sc;
    if(G.rect || G.sq){
      var m = 11;
      k = 'M' + (X0 + m) + ' ' + Y0 + ' v' + m + ' h-' + m +
          ' M' + (X0 + aa - m) + ' ' + Y0 + ' v' + m + ' h' + m +
          ' M' + (X0 + aa - m) + ' ' + (Y0 + ss) + ' v-' + m + ' h' + m +
          ' M' + (X0 + m) + ' ' + (Y0 + ss) + ' v-' + m + ' h-' + m;
    }
    while(crn.firstChild) crn.removeChild(crn.firstChild);
    if(k){ var pth = D.createElementNS('http://www.w3.org/2000/svg', 'path'); pth.setAttribute('d', k); crn.appendChild(pth); }
    var line = st >= 3 && st <= 5 || (st === 2 && g >= 1);
    br.setAttribute('d', line ? 'M' + X0 + ' ' + (Y0 + 40) + ' v8 H' + (X0 + P*sc) + ' v-8' : '');
    if(FIND) line = st >= 3 || (st === 2 && g >= 1);
    brt.textContent = line ? 'P = ' + N(P) + ' ' + U : '';
    var yh = Y0 - 34, xh = X0 + H*sc;
    hb.setAttribute('d', FIND && st >= 3 ? 'M' + X0 + ' ' + (yh + 6) + ' v-8 H' + xh.toFixed(1) + ' v8' : '');
    ht.textContent = FIND && st >= 3 ? 'P : 2 = ' + N(H) + ' ' + U : '';
    trAt(ht, [(X0 + xh)/2, yh - 8], 0, 0);
    hx.setAttribute('d', FIND === 'diff' && st >= 4 ? 'M' + X0 + ' ' + Y0 + ' H' + (X0 + DD*sc).toFixed(1) : '');
    var xm = X0 + (DD + B)*sc;
    hk.setAttribute('d', FIND === 'diff' && st >= 5 ? 'M' + xm.toFixed(1) + ' ' + (Y0 - 12) + ' V' + (Y0 + 12) : '');
    trAt(brt, [X0 + P*sc/2, Y0 + 70], 0, 0);
  }
  var marks = el('div', 'hmk');
  marks.innerHTML = new Array(F.length).join('<i class="hide"></i>');
  box.appendChild(marks);
  var say = asay(box);
  var TW = {2:1600, 4:1100, 5:1000, 6:1500};
  box.__at = -1;
  box.__paint = function(){
    var st = trStep(marks, F.length);
    if(st === box.__at) return;
    var prev = box.__at; box.__at = st;
    say.textContent = F[st].say; fx.innerHTML = F[st].f;
    if(TW[st] && prev === st - 1) atween(box, 0, 1, TW[st], function(v){ if(box.__at === st) draw(st, v); });
    else { if(box.__tw) cancelAnimationFrame(box.__tw); draw(st, 1); }
    fit();
  };
  box.__paint();
});

/* ─────────────────────────────────────────────────────────────────────
   C67 · .pyth — теорема Піфагора площами, доведення як у підручнику (8-К геом. 34, 21.12.2026)
     <div class="pyth" data-a="3" data-b="4"></div>   data-labels="A,B,C,D"  ·  data-unit="см"
     Пробіл: △ABC, ∠C = 90°, катети a = BC, b = AC, гіпотенуза c = AB → на сторонах ростуть квадрати
     a², b², c² → висота CD, продовжена, ріже квадрат на гіпотенузі на два прямокутники
     (зупинка: яка площа лівого?) → AC² = AB · AD: квадрат b² перетікає в лівий прямокутник
     → BC² = AB · BD: квадрат a² — у правий → разом увесь квадрат: c² = a² + b².
   ───────────────────────────────────────────────────────────────────── */
$$('.pyth').forEach(function(box){
  var A = hyNum(box.dataset.a || '3'), B = hyNum(box.dataset.b || '4'), U = box.dataset.unit || '';
  if(!(A > 0)) A = 3; if(!(B > 0)) B = 4;
  var L = (box.dataset.labels || 'A,B,C,D').split(',').map(function(t){ return t.trim(); });
  var C = Math.sqrt(A*A + B*B), AD = B*B/C, BD = A*A/C, H = A*B/C;
  var N = function(v){ return anum(Math.round(v*100)/100); };
  var u2 = U ? ' ' + U + '²' : '';
  /* координати (y — вгору): A(0;0), B(c;0), C над AB */
  var pA = [0, 0], pB = [C, 0], pC = [AD, H], pD = [AD, 0];
  function sqOut(p, q, far){
    var dx = q[0] - p[0], dy = q[1] - p[1], n = [-dy, dx];
    var mx = (p[0] + q[0])/2, my = (p[1] + q[1])/2;
    if((far[0] - mx)*n[0] + (far[1] - my)*n[1] > 0) n = [dy, -dx];
    return [p, q, [q[0] + n[0], q[1] + n[1]], [p[0] + n[0], p[1] + n[1]]];
  }
  var sqB = sqOut(pA, pC, pB), sqA = sqOut(pB, pC, pA), sqC = sqOut(pA, pB, pC);
  var rL = [pA, pD, [AD, -C], [0, -C]], rR = [pB, pD, [AD, -C], [C, -C]];
  var all = sqB.concat(sqA, sqC), x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  all.forEach(function(p){ x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); });
  var W = 420, M = 26, S = (W - 2*M)/(x1 - x0), Hh = (y1 - y0)*S + 2*M;
  function P(p){ return [M + (p[0] - x0)*S, M + (y1 - p[1])*S]; }
  function pts(q){ return q.map(function(p){ var r = P(p); return r[0].toFixed(1) + ',' + r[1].toFixed(1); }).join(' '); }
  function mix(q1, q2, t){ return q1.map(function(p, i){ return [p[0] + (q2[i][0] - p[0])*t, p[1] + (q2[i][1] - p[1])*t]; }); }
  function cen(q){ var x = 0, y = 0; q.forEach(function(p){ x += p[0]; y += p[1]; }); return [x/q.length, y/q.length]; }
  box.textContent = '';
  var s = trSvg(box, '0 0 ' + W + ' ' + Math.round(Hh), 'Теорема Піфагора: квадрати на сторонах прямокутного трикутника');
  var gC = s.__n('polygon', {'class':'py-sq c'}), gL = s.__n('polygon', {'class':'py-r b'}), gR = s.__n('polygon', {'class':'py-r a'});
  var gB = s.__n('polygon', {'class':'py-sq b'}), gA = s.__n('polygon', {'class':'py-sq a'});
  var mB = s.__n('polygon', {'class':'py-m b'}), mA = s.__n('polygon', {'class':'py-m a'});
  var cut = s.__n('line', {'class':'py-h'});
  var tri = s.__n('polygon', {'class':'py-t', points:pts([pA, pB, pC])});
  var rc = s.__n('path', {'class':'py-rc'});
  var tA = s.__n('text', {'class':'py-n a'}), tB = s.__n('text', {'class':'py-n b'}), tC = s.__n('text', {'class':'py-n c'});
  var tL = s.__n('text', {'class':'py-n b'}), tR = s.__n('text', {'class':'py-n a'});
  var la = s.__n('text', {'class':'py-s a'}), lb = s.__n('text', {'class':'py-s b'}), lc = s.__n('text', {'class':'py-s c'});
  var vt = [pA, pB, pC, pD].map(function(p, i){ var e = s.__n('text', {'class':'py-v'}); e.textContent = L[i] || ''; return e; });
  /* прямий кут у C */
  (function(){
    var k = Math.min(A, B)*.16, ua = [(pA[0] - pC[0])/B, (pA[1] - pC[1])/B], ub = [(pB[0] - pC[0])/A, (pB[1] - pC[1])/A];
    var p1 = [pC[0] + ua[0]*k, pC[1] + ua[1]*k], p2 = [p1[0] + ub[0]*k, p1[1] + ub[1]*k], p3 = [pC[0] + ub[0]*k, pC[1] + ub[1]*k];
    var q1 = P(p1), q2 = P(p2), q3 = P(p3);
    rc.setAttribute('d', 'M' + q1[0].toFixed(1) + ' ' + q1[1].toFixed(1) + ' L' + q2[0].toFixed(1) + ' ' + q2[1].toFixed(1) + ' L' + q3[0].toFixed(1) + ' ' + q3[1].toFixed(1));
  })();
  function put(e, p, dx, dy){ var r = P(p); e.setAttribute('x', (r[0] + (dx || 0)).toFixed(1)); e.setAttribute('y', (r[1] + (dy || 0)).toFixed(1)); }
  function mid(p, q){ return [(p[0] + q[0])/2, (p[1] + q[1])/2]; }
  put(vt[0], pA, -14, 6); put(vt[1], pB, 14, 6); put(vt[2], pC, 0, -10); put(vt[3], pD, 9, 18);
  la.textContent = 'a'; lb.textContent = 'b'; lc.textContent = 'c';
  put(la, mid(pB, pC), 12, -4); put(lb, mid(pA, pC), -12, -4); put(lc, mid(pA, pB), -16, -6);
  var fx = el('div', 'py-f'); box.appendChild(fx);
  var nA = N(A*A), nB = N(B*B), nC = N(C*C);
  var F = [
    {say:'△' + L[0] + L[1] + L[2] + ' — прямокутний, ∠' + L[2] + ' = 90°. Катети a = ' + L[1] + L[2] + ' = ' + N(A) + ', b = ' + L[0] + L[2] + ' = ' + N(B) + '; гіпотенуза c = ' + L[0] + L[1] + ' = ' + N(C) + '.', f:''},
    {say:'На кожній стороні будуємо квадрат. Їхні площі: a², b² і c².', f:'a² = ' + nA + ', &nbsp;b² = ' + nB + ', &nbsp;c² = ' + nC},
    {say:'Проводимо висоту ' + L[2] + L[3] + ' і продовжуємо її: квадрат на гіпотенузі ділиться на два прямокутники. Яка площа лівого?', f:''},
    {say:'Лівий прямокутник має сторони ' + L[0] + L[1] + ' і ' + L[0] + L[3] + ': його площа ' + L[0] + L[1] + ' · ' + L[0] + L[3] + '.', f:L[0] + L[1] + ' · ' + L[0] + L[3] + ' = ' + N(C) + ' · ' + N(AD) + ' = ' + nB},
    {say:'За теоремою про середні пропорційні: ' + L[0] + L[2] + '² = ' + L[0] + L[1] + ' · ' + L[0] + L[3] + '. Квадрат на катеті b має ту саму площу, що й лівий прямокутник.', f:L[0] + L[2] + '² = ' + L[0] + L[1] + ' · ' + L[0] + L[3] + ' &nbsp;(' + nB + ' = ' + nB + ')'},
    {say:'Так само ' + L[1] + L[2] + '² = ' + L[0] + L[1] + ' · ' + L[1] + L[3] + ': квадрат на катеті a — це правий прямокутник.', f:L[1] + L[2] + '² = ' + L[0] + L[1] + ' · ' + L[1] + L[3] + ' &nbsp;(' + nA + ' = ' + N(C) + ' · ' + N(BD) + ')'},
    {say:'Два прямокутники разом — увесь квадрат на гіпотенузі. Отже, квадрат гіпотенузи дорівнює сумі квадратів катетів.', f:'<i>c</i>² = <i>a</i>² + <i>b</i>² &nbsp;&nbsp;' + nC + ' = ' + nA + ' + ' + nB}
  ];
  function show(e, v){ e.style.opacity = v ? 1 : 0; }
  function grow(q, base, t){ return [q[0], q[1], [q[1][0] + (q[2][0] - q[1][0])*t, q[1][1] + (q[2][1] - q[1][1])*t], [q[0][0] + (q[3][0] - q[0][0])*t, q[0][1] + (q[3][1] - q[0][1])*t]]; }
  function sm(t){ return t*t*(3 - 2*t); }
  function draw(st, g){
    var gr = st === 1 ? sm(g) : (st > 1 ? 1 : 0);
    [[gA, sqA], [gB, sqB], [gC, sqC]].forEach(function(z){ z[0].setAttribute('points', pts(grow(z[1], 0, Math.max(gr, .001)))); show(z[0], st >= 1); });
    put(tA, cen(sqA), 0, 6); put(tB, cen(sqB), 0, 6); put(tC, cen(sqC), 0, 6);
    tA.textContent = 'a² = ' + nA; tB.textContent = 'b² = ' + nB; tC.textContent = 'c² = ' + nC;
    show(tA, st >= 1 && gr >= 1); show(tB, st >= 1 && gr >= 1); show(tC, st >= 1 && st < 2 && gr >= 1);
    var ct = st === 2 ? sm(g) : (st > 2 ? 1 : 0), c0 = P(pC), c1 = P([AD, -C*ct]);
    cut.setAttribute('x1', c0[0].toFixed(1)); cut.setAttribute('y1', c0[1].toFixed(1));
    cut.setAttribute('x2', c1[0].toFixed(1)); cut.setAttribute('y2', c1[1].toFixed(1));
    show(cut, st >= 2); show(vt[3], st >= 2);
    gL.setAttribute('points', pts(rL)); gR.setAttribute('points', pts(rR));
    gL.classList.toggle('on', st >= 3); gR.classList.toggle('on', st >= 5);
    gL.classList.toggle('full', st >= 4 && (st > 4 || g >= 1)); gR.classList.toggle('full', st >= 5 && (st > 5 || g >= 1));
    put(tL, cen(rL), 0, 6); put(tR, cen(rR), 0, 6);
    tL.textContent = L[0] + L[1] + ' · ' + L[0] + L[3]; tR.textContent = L[0] + L[1] + ' · ' + L[1] + L[3];
    show(tL, st >= 3); show(tR, st >= 5);
    if(st >= 4){ tL.textContent = nB; } if(st >= 5 && (st > 5 || g >= 1)){ tR.textContent = nA; }
    if(st === 3) tL.textContent = L[0] + L[1] + ' · ' + L[0] + L[3];
    var mb = st === 4 ? sm(g) : (st > 4 ? 1 : 0), ma = st === 5 ? sm(g) : (st > 5 ? 1 : 0);
    mB.setAttribute('points', pts(mix(sqB, rL, mb))); show(mB, st === 4 && g < 1);
    mA.setAttribute('points', pts(mix(sqA, rR, ma))); show(mA, st === 5 && g < 1);
    gB.classList.toggle('done', st >= 4); gA.classList.toggle('done', st >= 5);
    gC.classList.toggle('win', st >= 6);
    if(st >= 6){ tC.textContent = 'c² = ' + nC; show(tC, true); show(tL, false); show(tR, false); }
  }
  var marks = el('div', 'hmk');
  marks.innerHTML = new Array(F.length).join('<i class="hide"></i>');
  box.appendChild(marks);
  var say = asay(box);
  var TW = {1:1100, 2:900, 4:1500, 5:1500, 6:700};
  box.__at = -1;
  box.__paint = function(){
    var st = trStep(marks, F.length);
    if(st === box.__at) return;
    var prev = box.__at; box.__at = st;
    say.textContent = F[st].say; fx.innerHTML = F[st].f;
    if(TW[st] && prev === st - 1) atween(box, 0, 1, TW[st], function(v){ if(box.__at === st) draw(st, v); });
    else { if(box.__tw) cancelAnimationFrame(box.__tw); draw(st, 1); }
    fit();
  };
  box.__paint();
});

/* ─────────────────────────────────────────────────────────────────────
   C68 · .sqsum — квадрат суми площами (7-І алг. 51, 21.12.2026)
     <div class="sqsum" data-a="3" data-b="2"></div>   data-a / data-b — пропорції сторін (і числа, якщо data-num)
     Пробіл: квадрат зі стороною a + b, площа (a + b)² → дві лінії ділять його на чотири частини
     (зупинка: які площі?) → a² і b² → два прямокутники ab → разом 2ab → (a + b)² = a² + 2ab + b²;
     прямокутники гаснуть — без них a² + b² не заповнює квадрат (типова помилка).
     data-mode="diff" — квадрат різниці: квадрат a → у куті (a − b)² → відрізаємо праву смугу ab →
     нижню смугу ab → кутовий b² відрізали двічі, повертаємо один → (a − b)² = a² − 2ab + b².
     data-num — замість букв числа: (3 + 2)² = 9 + 12 + 4 = 25.
   ───────────────────────────────────────────────────────────────────── */
$$('.sqsum').forEach(function(box){
  var A = hyNum(box.dataset.a || '3'), B = hyNum(box.dataset.b || '2');
  if(!(A > 0)) A = 3; if(!(B > 0)) B = 2;
  var DF = box.dataset.mode === 'diff', NUM = box.hasAttribute('data-num');
  if(DF && B >= A) B = A/2;
  var Wd = 330, M = 34, side = DF ? A : A + B, S = (Wd - 2*M)/side;
  var na = NUM ? anum(A) : 'a', nb = NUM ? anum(B) : 'b';
  var sq = function(v){ return anum(Math.round(v*v*1000)/1000); };
  box.textContent = '';
  var s = trSvg(box, '0 0 ' + Wd + ' ' + Wd, DF ? 'Квадрат різниці площами' : 'Квадрат суми площами');
  function R(x, y, w, h, cls){ return s.__n('rect', {'class':'sq-r ' + cls, x:(M + x*S).toFixed(1), y:(M + y*S).toFixed(1), width:(w*S).toFixed(1), height:(h*S).toFixed(1)}); }
  function T(x, y, txt, cls){ var e = s.__n('text', {'class':'sq-t ' + (cls || ''), x:(M + x*S).toFixed(1), y:(M + y*S + 6).toFixed(1)}); e.innerHTML = txt; return e; }
  function Ln(x1, y1, x2, y2, cls){ return s.__n('line', {'class':'sq-l ' + (cls || ''), x1:(M + x1*S).toFixed(1), y1:(M + y1*S).toFixed(1), x2:(M + x2*S).toFixed(1), y2:(M + y2*S).toFixed(1)}); }
  var fx = el('div', 'sq-f'); box.appendChild(fx);
  var F, parts, draw;
  if(!DF){
    var big = R(0, 0, A + B, A + B, 'big');
    var pa = R(0, 0, A, A, 'a'), pb = R(A, A, B, B, 'b'), p1 = R(A, 0, B, A, 'ab'), p2 = R(0, A, A, B, 'ab');
    var l1 = Ln(A, 0, A, A + B, 'cut'), l2 = Ln(0, A, A + B, A, 'cut');
    var ta = T(A/2, A/2, na + '²'), tb = T(A + B/2, A + B/2, nb + '²'), t1 = T(A + B/2, A/2, na + nb === 'ab' ? 'ab' : na + '·' + nb), t2 = T(A/2, A + B/2, na + nb === 'ab' ? 'ab' : na + '·' + nb);
    T(A/2, -.42, na, 'sd'); T(A + B/2, -.42, nb, 'sd'); T(-.42, A/2, na, 'sd'); T(-.42, A + B/2, nb, 'sd');
    Ln(0, -.2, A + B, -.2, 'dim'); Ln(-.2, 0, -.2, A + B, 'dim');
    var tt = T((A + B)/2, (A + B)/2, '(' + na + ' + ' + nb + ')²', 'all');
    var two = NUM ? '2 · ' + na + ' · ' + nb : '2ab';
    F = [
      {say:'Квадрат зі стороною ' + na + ' + ' + nb + '. Його площа — (' + na + ' + ' + nb + ')².', f:'(<i>' + na + '</i> + <i>' + nb + '</i>)²'},
      {say:'Ділимо кожну сторону на ' + na + ' і ' + nb + ' й проводимо дві лінії: квадрат розпався на чотири частини. Які в них площі?', f:'(<i>' + na + '</i> + <i>' + nb + '</i>)² = ?'},
      {say:'Два квадрати: ' + na + ' на ' + na + ' і ' + nb + ' на ' + nb + ' — площі ' + na + '² і ' + nb + '².', f:'(<i>' + na + '</i> + <i>' + nb + '</i>)² = <i>' + na + '</i>² + … + <i>' + nb + '</i>²'},
      {say:'Ще два прямокутники ' + na + ' на ' + nb + ' — їх два, і вони однакові.', f:'(<i>' + na + '</i> + <i>' + nb + '</i>)² = <i>' + na + '</i>² + <i>' + na + nb + '</i> + <i>' + na + nb + '</i> + <i>' + nb + '</i>²'},
      {say:'Два однакові прямокутники разом — подвоєний добуток.', f:'(<i>' + na + '</i> + <i>' + nb + '</i>)² = <i>' + na + '</i>² + ' + (NUM ? two : '2<i>ab</i>') + ' + <i>' + nb + '</i>²' + (NUM ? ' = ' + sq(A) + ' + ' + anum(2*A*B) + ' + ' + sq(B) + ' = ' + sq(A + B) : '')},
      {say:'Типова помилка — «' + na + '² + ' + nb + '²»: без двох прямокутників квадрат неповний. Квадрат суми дорівнює квадрату першого, плюс подвоєний добуток, плюс квадрат другого.', f:'(<i>' + na + '</i> + <i>' + nb + '</i>)² ≠ <i>' + na + '</i>² + <i>' + nb + '</i>²'}
    ];
    draw = function(st, g){
      function sh(e, v){ e.style.opacity = v; }
      sh(tt, st === 0 ? 1 : 0);
      sh(l1, st >= 1 ? (st === 1 ? g : 1) : 0); sh(l2, st >= 1 ? (st === 1 ? g : 1) : 0);
      [pa, pb].forEach(function(e){ e.classList.toggle('on', st >= 2); });
      [ta, tb].forEach(function(e){ sh(e, st >= 2 ? 1 : 0); });
      [p1, p2].forEach(function(e){ e.classList.toggle('on', st >= 3 && st !== 5); e.classList.toggle('pair', st === 4); e.classList.toggle('gap', st === 5); });
      [t1, t2].forEach(function(e){ sh(e, st >= 3 && st !== 5 ? 1 : 0); });
      big.classList.toggle('bad', st === 5);
    };
  } else {
    var c = A - B;
    var big2 = R(0, 0, A, A, 'big a on');
    var core = R(0, 0, c, c, 'res');
    var sr = R(c, 0, B, A, 'cutv'), sb = R(0, c, A, B, 'cuth'), cr = R(c, c, B, B, 'corner');
    var dl = [T(c/2, -.42, na + ' − ' + nb, 'sd'), T(c + B/2, -.42, nb, 'sd'), T(-.62, c/2, na + ' − ' + nb, 'sd'), T(-.42, c + B/2, nb, 'sd')];
    var dA = [T(A/2, -.42, na, 'sd'), T(-.42, A/2, na, 'sd')];
    Ln(0, -.2, A, -.2, 'dim'); Ln(-.2, 0, -.2, A, 'dim');
    var tA = T(A/2, A/2, na + '²', 'all'), tc = T(c/2, c/2, '(' + na + ' − ' + nb + ')²');
    var tr = T(c + B/2, (A)/2 - .3, '−' + (NUM ? na + '·' + nb : 'ab'), 'm'), tbt = T(c/2, c + B/2, '−' + (NUM ? na + '·' + nb : 'ab'), 'm'), tcr = T(c + B/2, c + B/2, '+' + nb + '²', 'p');
    F = [
      {say:'Квадрат зі стороною ' + na + ', площа ' + na + '².', f:'<i>' + na + '</i>²'},
      {say:'Від кожної сторони відкладаємо ' + nb + ': у куті лишається квадрат зі стороною ' + na + ' − ' + nb + '. Шукаємо його площу.', f:'(<i>' + na + '</i> − <i>' + nb + '</i>)² = ?'},
      {say:'Відрізаємо праву смугу: ' + na + ' на ' + nb + ', площа ' + na + nb + '.', f:'(<i>' + na + '</i> − <i>' + nb + '</i>)² = <i>' + na + '</i>² − <i>' + na + nb + '</i> …'},
      {say:'Відрізаємо нижню смугу — теж ' + na + ' на ' + nb + '. Стоп: що з кутовим квадратиком?', f:'(<i>' + na + '</i> − <i>' + nb + '</i>)² = <i>' + na + '</i>² − <i>' + na + nb + '</i> − <i>' + na + nb + '</i> …'},
      {say:'Кутовий квадрат ' + nb + '² ми відрізали двічі — у обох смугах. Один раз повертаємо: + ' + nb + '².', f:'(<i>' + na + '</i> − <i>' + nb + '</i>)² = <i>' + na + '</i>² − 2<i>' + na + nb + '</i> + <i>' + nb + '</i>²'},
      {say:'Квадрат різниці дорівнює квадрату першого, мінус подвоєний добуток, плюс квадрат другого. Наприкінці «плюс», не «мінус»!', f:'(<i>' + na + '</i> − <i>' + nb + '</i>)² = <i>' + na + '</i>² − 2<i>' + na + nb + '</i> + <i>' + nb + '</i>²'}
    ];
    draw = function(st, g){
      function sh(e, v){ e.style.opacity = v; }
      sh(tA, st === 0 ? 1 : 0); sh(tc, st >= 1 ? 1 : 0);
      dl.forEach(function(e){ sh(e, st >= 1 ? 1 : 0); }); dA.forEach(function(e){ sh(e, st === 0 ? 1 : 0); });
      core.classList.toggle('on', st >= 1);
      sr.classList.toggle('on', st >= 2); sb.classList.toggle('on', st >= 3);
      cr.classList.toggle('twice', st === 3); cr.classList.toggle('back', st >= 4);
      sh(tr, st >= 2 ? 1 : 0); sh(tbt, st >= 3 ? 1 : 0); sh(tcr, st >= 4 ? 1 : 0);
    };
  }
  var marks = el('div', 'hmk');
  marks.innerHTML = new Array(F.length).join('<i class="hide"></i>');
  box.appendChild(marks);
  var say = asay(box);
  box.__at = -1;
  box.__paint = function(){
    var st = trStep(marks, F.length);
    if(st === box.__at) return;
    var prev = box.__at; box.__at = st;
    say.textContent = F[st].say; fx.innerHTML = F[st].f;
    if(st === 1 && prev === 0) atween(box, 0, 1, 700, function(v){ if(box.__at === st) draw(st, v); });
    else { if(box.__tw) cancelAnimationFrame(box.__tw); draw(st, 1); }
    fit();
  };
  box.__paint();
});

/* ─────────────────────────────────────────────────────────────────────
   C69 · .fnc — виклик функції «стрибком» (9-А інф. 17, 22.12.2026, вибір учителя)
     <div class="fnc" data-name="total"
          data-def="def total(a):|    s = 0|    for x in a:|        s = s + x|    return s"
          data-main="b = [2, 4, 6]|r = total(b)|print(r)"
          data-steps="d1; def|m1; b=[2, 4, 6]|m2; call; a=[2, 4, 6]|d2; s=0|…|d5; ret 12|m2; r=12|m3; out 12"></div>
       Зліва код: угорі опис функції (def), унизу основна програма. Праворуч
       «памʼять програми» і «кімната функції» — вона відкривається на виклику
       й закривається після return (її змінні зникають).
       data-steps — сценарій, крок = пробіл, кроки через «|»:
         «dN» / «mN» — рядок N опису функції / основної програми (з 1);
         далі через «;»: def — Python лише запамʼятовує функцію (тіло НЕ
         виконується); call — виклик, аргумент перелітає в параметр;
         ret V — return, V перелітає назад у рядок виклику; out V — print;
         імʼя=значення — змінна в кімнаті (рядок d) чи в памʼяті програми (m);
         «:: текст» у кінці — свій підпис (без нього — автоматичний).
       Сценарій пише автор уроку: двигун Python не виконує, тож значення
       рахувати скриптом.
   ───────────────────────────────────────────────────────────────────── */
$$('.fnc').forEach(function(box){
  var name = box.dataset.name || 'f';
  var defL = String(box.dataset.def || '').split('|'), mainL = String(box.dataset.main || '').split('|');
  var steps = String(box.dataset.steps || '').split('|').map(function(s){
    var p = s.split('::'), say = p.slice(1).join('::').trim(), t = p[0].split(';').map(function(x){ return x.trim(); }).filter(Boolean);
    var o = { at: t[0] || '', say: say, def: false, call: false, ret: null, out: null, set: [] };
    t.slice(1).forEach(function(x){
      var m;
      if(x === 'def') o.def = true;
      else if(x === 'call') o.call = true;
      else if((m = /^ret\s+(.*)$/.exec(x))) o.ret = m[1];
      else if((m = /^out\s+(.*)$/.exec(x))) o.out = m[1];
      else if((m = /^([A-Za-z_Ѐ-ӿ][\wЀ-ӿ]*)\s*=\s*(.*)$/.exec(x))) o.set.push([m[1], m[2]]);
    });
    return o;
  });
  box.textContent = '';
  var wrap = el('div', 'fn-wrap'), code = el('div', 'fn-code'), right = el('div', 'fn-right');
  var lines = {};
  function block(cls, cap, arr, pre){
    var b = el('div', 'fn-blk ' + cls); b.appendChild(el('div', 'fn-cap', cap));
    arr.forEach(function(t, i){
      var d = el('div', 'fn-ln'), tx = el('span', 'fn-tx'), nt = el('span', 'fn-nt');
      tx.textContent = t; d.appendChild(tx); d.appendChild(nt); b.appendChild(d); lines[pre + (i + 1)] = d;
    });
    code.appendChild(b); return b;
  }
  var bDef = block('fn-def', 'опис функції', defL, 'd'), bMain = block('fn-main', 'основна програма', mainL, 'm');
  var pMain = el('div', 'fn-pan'), memMain = el('div', 'fn-mem');
  pMain.appendChild(el('div', 'fn-cap', 'памʼять програми')); pMain.appendChild(memMain);
  var pRoom = el('div', 'fn-pan fn-room'), capRoom = el('div', 'fn-cap'), memRoom = el('div', 'fn-mem');
  pRoom.appendChild(capRoom); pRoom.appendChild(memRoom);
  var pOut = el('div', 'fn-pan fn-outp'), outBox = el('div', 'fn-print');
  pOut.appendChild(el('div', 'fn-cap', 'вивід')); pOut.appendChild(outBox);
  right.appendChild(pMain); right.appendChild(pRoom); right.appendChild(pOut);
  wrap.appendChild(code); wrap.appendChild(right); box.appendChild(wrap);
  var say = asay(box);
  var marks = el('div', 'hmk');
  marks.innerHTML = new Array(steps.length + 1).join('<i class="hide"></i>');
  box.appendChild(marks);

  function boxes(mem, order, vals, chg){
    mem.textContent = '';
    order.forEach(function(nm){
      var b = el('div', 'fn-box' + (nm === chg ? ' chg' : '') + (vals[nm] === null ? ' fnv' : ''));
      var n1 = el('span', 'fn-nm'), v = el('b', 'fn-v');
      n1.textContent = nm; v.textContent = vals[nm] === null ? 'функція' : vals[nm];
      b.appendChild(n1); b.appendChild(v); mem.appendChild(b);
    });
    if(!order.length) mem.appendChild(el('div', 'fn-empty', 'порожньо'));
  }
  function fly(from, to, text){
    if(!from || !to) return;
    var w = wrap.getBoundingClientRect(), k = w.width / (wrap.offsetWidth || 1) || 1;
    var a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
    var c = el('span', 'fn-fly'); c.textContent = text; wrap.appendChild(c);
    c.style.left = ((a.left - w.left) / k + 8) + 'px'; c.style.top = ((a.top - w.top) / k) + 'px';
    var dx = (b.left - a.left) / k, dy = (b.top - a.top) / k;
    void c.offsetWidth;
    c.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
    setTimeout(function(){ if(c.parentNode) c.parentNode.removeChild(c); }, 1100);
  }

  box.__at = -1;
  box.__paint = function(){
    var st = 0;
    $$('i.hide', marks).forEach(function(x){ if(x.classList.contains('on')) st++; });
    if(st === box.__at) return;
    var prev = box.__at; box.__at = st;
    var mo = [], mv = {}, ro = [], rv = {}, open = false, closed = null, callAt = null, notes = {}, outs = [];
    var cur = null, chg = null, retd = false, auto = '', args = '';
    for(var k = 0; k < st; k++){
      var s = steps[k], inDef = s.at.charAt(0) === 'd';
      chg = null; cur = s.at; closed = null;
      if(!inDef && retd){ closed = ro.slice(); open = false; ro = []; rv = {}; retd = false; }
      if(s.def){ if(mo.indexOf(name) < 0) mo.push(name); mv[name] = null; chg = name;
        auto = 'def лише описує функцію ' + name + ': Python запамʼятовує її, а рядки всередині поки НЕ виконує.'; }
      if(s.call){ open = true; ro = []; rv = {}; callAt = s.at; args = s.set.map(function(p){ return p[0] + ' = ' + p[1]; }).join(', ');
        auto = 'Виклик ' + name + '(…): Python стрибає в опис функції, аргумент лягає в параметр: ' + args + '.'; }
      s.set.forEach(function(p){
        var o = (inDef || s.call) ? ro : mo, v = (inDef || s.call) ? rv : mv;
        if(o.indexOf(p[0]) < 0) o.push(p[0]); v[p[0]] = p[1]; chg = p[0];
      });
      if(!s.call && !s.def && s.set.length){
        var a1 = s.set.map(function(p){ return p[0] + ' = ' + p[1]; }).join(', ');
        auto = inDef ? 'У кімнаті функції: ' + a1 + '.' : (closed ? 'Результат виклику записуємо: ' + a1 + '. Кімната функції закрилась — її змінні зникли.' : a1 + '.');
      }
      if(s.ret != null){ retd = true; if(callAt) notes[callAt] = '→ ' + s.ret;
        auto = 'return ' + s.ret + ': функція закінчилась, значення ' + s.ret + ' повертається туди, звідки її викликали.'; }
      if(s.out != null){ outs.push(s.out); notes[s.at] = (notes[s.at] ? notes[s.at] + '  ' : '') + '⇒ ' + s.out;
        if(!s.set.length && s.ret == null) auto = 'Python друкує: ' + s.out + '.'; }
      if(!s.def && !s.call && !s.set.length && s.ret == null && s.out == null) auto = inDef ? 'Виконується рядок функції.' : 'Виконується рядок програми.';
      if(k === st - 1) auto = s.say || auto;
    }
    var inFn = open && cur && cur.charAt(0) === 'd';
    Object.keys(lines).forEach(function(key){
      var d = lines[key];
      d.classList.toggle('now', key === cur);
      d.classList.toggle('call', open && key === callAt && key !== cur);
      d.lastChild.textContent = notes[key] || '';
    });
    bDef.classList.toggle('act', inFn);
    bMain.classList.toggle('wait', inFn);
    boxes(memMain, mo, mv, inFn ? null : chg);
    if(open){ pRoom.className = 'fn-pan fn-room'; capRoom.textContent = 'кімната функції ' + name; boxes(memRoom, ro, rv, chg); }
    else if(closed){ pRoom.className = 'fn-pan fn-room gone'; capRoom.textContent = 'кімната ' + name + ' закрилась'; memRoom.textContent = '';
      memRoom.appendChild(el('div', 'fn-empty', (closed.length ? closed.join(', ') + ' — зникли' : 'порожньо'))); }
    else { pRoom.className = 'fn-pan fn-room off'; capRoom.textContent = 'кімната функції ' + name; memRoom.textContent = '';
      memRoom.appendChild(el('div', 'fn-empty', 'зачинена — функцію ще не викликали')); }
    outBox.textContent = outs.join('\n');
    say.textContent = st === 0 ? 'Прогноз: який рядок Python виконає першим? Потім пробіл.' : auto;
    fit();
    if(st === prev + 1 && st > 0){
      var s1 = steps[st - 1];
      if(s1.call) fly(lines[s1.at], memRoom.firstChild, s1.set.length ? s1.set[0][1] : '…');
      else if(s1.ret != null) fly(lines[s1.at], lines[callAt], s1.ret);
    }
  };
  box.__paint();
});

/* ─────────────────────────────────────────────────────────────────────
   C65 · .akind — кут і види кутів без градусів (5-З мат. 74, 11.12.2026)
     <div class="akind"></div>   data-labels="A,O,B"  ·  data-turn="50,130" — гострий і тупий
     data-mode="build" — будуємо від променя OA косинцем: прямий (квадратик) → гострий
     всередині прямого → тупий поза ним → розгорнутий (5-З мат. 75)
     data-mode="split" — розгорнутий ∠COD промінь OK ділить: гострий ↔ тупий, або два
     прямі; зупинка на «а який ∠COK?»  data-labels="C,O,D,K"
     Пробіл: два промені з однієї точки — кут, вершина й сторони → назва ∠AOB / ∠O
     (вершина посередині) → сторона OB повертається до прямої — розгорнутий →
     аркуш перегнули навпіл — прямий (квадратик) → менший за прямий — гострий
     (прямий лишається штрихом для порівняння) → більший за прямий, менший за
     розгорнутий — тупий. Принцип .trkind data-mode="ang", але на самому куті.
   ───────────────────────────────────────────────────────────────────── */
/* .akind data-mode="build" — будуємо кути від променя косинцем;
   data-mode="split" — розгорнутий кут промінь ділить на гострий і тупий (або два прямі). */
function akMode(box){
  var split = box.dataset.mode === 'split';
  var L = (box.dataset.labels || (split ? 'C,O,D,K' : 'A,O,B')).split(',');
  var TU = (box.dataset.turn || '50,130').split(',').map(Number);
  var AC = Math.max(15, Math.min(80, TU[0] || 50)), OB = Math.max(100, Math.min(165, TU[1] || 130));
  var O = [200, 200], R = 165;
  function P(a, r){ return [O[0] + r*Math.cos(a*Math.PI/180), O[1] - r*Math.sin(a*Math.PI/180)]; }
  function arc(a0, a1, r){ var q0 = P(a0, r), q1 = P(a1, r); return 'M' + O[0] + ' ' + O[1] + ' L' + q0[0].toFixed(1) + ' ' + q0[1].toFixed(1) + ' A' + r + ' ' + r + ' 0 0 0 ' + q1[0].toFixed(1) + ' ' + q1[1].toFixed(1) + ' Z'; }
  box.textContent = '';
  var s = trSvg(box, split ? '0 14 400 216' : '0 14 400 216', split ? 'Розгорнутий кут, поділений променем' : 'Будуємо кути косинцем');
  var sec = s.__n('path', {'class':'ak-sec'}), sec2 = s.__n('path', {'class':'ak-sec b'});
  var ghost = s.__n('line', {'class':'ak-gh', x1:O[0], y1:O[1], x2:O[0], y2:O[1] - R});
  var tri = split ? null : s.__n('path', {'class':'ak-tri', d:'M' + O[0] + ' ' + O[1] + ' L' + (O[0] + 150) + ' ' + O[1] + ' L' + O[0] + ' ' + (O[1] - 110) + ' Z M' + (O[0] + 22) + ' ' + (O[1] - 22) + ' L' + (O[0] + 62) + ' ' + (O[1] - 22) + ' L' + (O[0] + 22) + ' ' + (O[1] - 52) + ' Z'});
  var rA = s.__n('line', {'class':'ak-r', x1:O[0], y1:O[1]});
  var rC = split ? s.__n('line', {'class':'ak-r', x1:O[0], y1:O[1]}) : null;
  var rB = s.__n('line', {'class':'ak-r b on', x1:O[0], y1:O[1]});
  var sq = s.__n('path', {'class':'ak-sq'});
  s.__n('circle', {'class':'ak-o', cx:O[0], cy:O[1], r:5});
  var tA = s.__n('text', {'class':'ak-l'}), tO = s.__n('text', {'class':'ak-l'}), tB = s.__n('text', {'class':'ak-l'});
  var tC = split ? s.__n('text', {'class':'ak-l'}) : null;
  tA.textContent = split ? L[2] : L[0]; tO.textContent = L[1]; tB.textContent = split ? L[3] : L[2];
  if(tC) tC.textContent = L[0];
  var nm = el('div', 'ak-n'); box.appendChild(nm);
  var o = L[1], F;
  if(split){
    var K = L[3], kod = '∠' + K + o + L[2], cok = '∠' + L[0] + o + K;
    F = [
      {a: AC, say: 'Розгорнутий кут ' + L[0] + o + L[2] + '. Промінь ' + o + K + ' ділить його на два кути: ' + kod + ' і ' + cok + '.', nm: kod + ' і ' + cok},
      {a: AC, say: 'Штрих — прямий кут, половина розгорнутого. ' + o + K + ' всередині прямого, тому ' + kod + ' — гострий. А який ' + cok + '?', nm: kod + ' — гострий, ' + cok + ' — ?', gh: 1},
      {a: AC, say: cok + ' містить увесь прямий кут і ще шматок — він більший за прямий, але менший за розгорнутий: тупий.', nm: kod + ' — гострий → ' + cok + ' — тупий', gh: 1},
      {a: 90, say: 'Промінь ' + o + K + ' ліг на штрих — обидва кути прямі.', nm: 'обидва — прямі', gh: 1},
      {a: OB, say: 'Тепер ' + kod + ' — тупий, і другий кут став гострим. Розгорнутий кут ділиться на гострий і тупий або на два прямі.', nm: kod + ' — тупий → ' + cok + ' — гострий', gh: 1}
    ];
  } else {
    var ab = '∠' + L[0] + o + L[2];
    F = [
      {a: 90, say: 'Дано промінь ' + o + L[0] + '. Від нього будуємо кути з вершиною ' + o + '.', nm: 'промінь ' + o + L[0], hideB: 1},
      {a: 90, say: 'Прикладаємо косинець: його прямий кут — у точку ' + o + ', один катет — уздовж ' + o + L[0] + '.', nm: 'косинець — у вершину', hideB: 1, tri: 1},
      {a: 90, say: 'Уздовж другого катета проводимо промінь ' + o + L[2] + '. Кут ' + ab + ' — прямий.', nm: ab + ' — прямий', tri: 1},
      {a: 90, say: 'Прибираємо косинець і ставимо у вершині квадратик — знак прямого кута.', nm: ab + ' — прямий', sq: 1},
      {a: AC, say: 'Гострий: другу сторону проводимо всередині прямого кута (штрих).', nm: 'гострий — всередині прямого', gh: 1},
      {a: OB, say: 'Тупий: другу сторону — поза прямим кутом, але не на продовженні ' + o + L[0] + '.', nm: 'тупий — поза прямим', gh: 1},
      {a: 180, say: 'Розгорнутий: друга сторона — продовження променя ' + o + L[0] + ' за вершину, по лінійці.', nm: 'розгорнутий — одна пряма', gh: 1}
    ];
  }
  function draw(a, st){
    var f = F[st], pa = P(0, R), pb = P(a, split ? R - 10 : R);
    rA.setAttribute('x2', pa[0].toFixed(1)); rA.setAttribute('y2', pa[1].toFixed(1));
    if(rC){ var pc = P(180, R); rC.setAttribute('x2', pc[0].toFixed(1)); rC.setAttribute('y2', pc[1].toFixed(1)); trAt(tC, P(180, R + 4), -4, 22); }
    rB.setAttribute('x2', pb[0].toFixed(1)); rB.setAttribute('y2', pb[1].toFixed(1));
    rB.style.opacity = f.hideB ? 0 : 1;
    var right = Math.abs(a - 90) < .5;
    sec.setAttribute('d', arc(0, a, 42));
    sec.style.opacity = (f.hideB || (right && !split)) ? 0 : 1;
    sec2.setAttribute('d', arc(a, 180, 34));
    sec2.style.opacity = split && !right ? 1 : 0;
    sq.setAttribute('d', 'M' + (O[0] + 20) + ' ' + O[1] + ' L' + (O[0] + 20) + ' ' + (O[1] - 20) + ' L' + O[0] + ' ' + (O[1] - 20) + (split ? ' L' + (O[0] - 20) + ' ' + (O[1] - 20) + ' L' + (O[0] - 20) + ' ' + O[1] : ''));
    sq.style.opacity = (right && (f.sq || split)) ? 1 : 0;
    if(split && right) sec.style.opacity = 0;
    ghost.style.opacity = f.gh && !right ? 1 : 0;
    if(tri) tri.classList.toggle('on', !!f.tri);
    trAt(tA, P(0, R + 4), 4, 22); trAt(tB, P(a, (split ? R - 10 : R) + 18), 0, 6); trAt(tO, O, 0, 26);
    tB.style.opacity = f.hideB ? 0 : 1;
  }
  var marks = el('div', 'hmk');
  marks.innerHTML = new Array(F.length).join('<i class="hide"></i>');
  box.appendChild(marks);
  var say = asay(box);
  box.__at = -1;
  box.__paint = function(){
    var st = trStep(marks, F.length);
    if(st === box.__at) return;
    var prev = box.__at, from = prev >= 0 ? F[prev].a : F[st].a; box.__at = st;
    say.textContent = F[st].say;
    nm.textContent = F[st].nm || '';
    if(prev === st - 1 && from !== F[st].a) atween(box, from, F[st].a, 900, function(v){ if(box.__at === st) draw(v, st); });
    else { if(box.__tw) cancelAnimationFrame(box.__tw); draw(F[st].a, st); }
    fit();
  };
  box.__paint();
}
$$('.akind').forEach(function(box){
  if(box.dataset.mode === 'build' || box.dataset.mode === 'split'){ akMode(box); return; }
  var L = (box.dataset.labels || 'A,O,B').split(',');
  var TU = (box.dataset.turn || '50,130').split(',').map(Number);
  var AC = Math.max(15, Math.min(80, TU[0] || 50)), OB = Math.max(100, Math.min(165, TU[1] || 130));
  var O = [200, 200], R = 165;
  function P(a, r){ return [O[0] + r*Math.cos(a*Math.PI/180), O[1] - r*Math.sin(a*Math.PI/180)]; }
  box.textContent = '';
  var s = trSvg(box, '0 14 400 216', 'Кут: вершина і дві сторони');
  var sec = s.__n('path', {'class':'ak-sec'});
  var ghost = s.__n('line', {'class':'ak-gh', x1:O[0], y1:O[1], x2:O[0], y2:O[1] - R});
  var rA = s.__n('line', {'class':'ak-r', x1:O[0], y1:O[1]}), rB = s.__n('line', {'class':'ak-r b', x1:O[0], y1:O[1]});
  var fold = s.__n('line', {'class':'ak-fold', x1:O[0], y1:O[1], x2:O[0], y2:O[1] - R});
  var sq = s.__n('path', {'class':'ak-sq'});
  var dot = s.__n('circle', {'class':'ak-o', cx:O[0], cy:O[1], r:5});
  var tA = s.__n('text', {'class':'ak-l'}), tO = s.__n('text', {'class':'ak-l'}), tB = s.__n('text', {'class':'ak-l'});
  tA.textContent = L[0]; tO.textContent = L[1]; tB.textContent = L[2];
  var nm = el('div', 'ak-n'); box.appendChild(nm);
  var ang = L[0] + L[1] + L[2];
  var F = [
    {a: 60, say: 'Кут — фігура з двох променів, що виходять з однієї точки. Точка ' + L[1] + ' — вершина кута, промені ' + L[1] + L[0] + ' і ' + L[1] + L[2] + ' — його сторони.'},
    {a: 60, say: 'Назва: ∠' + ang + ' або ∠' + L[1] + '. Буква вершини завжди посередині.', nm: '∠' + ang + ' = ∠' + L[1]},
    {a: 180, say: 'Повертаємо сторону ' + L[1] + L[2] + ', доки сторони не утворять пряму. Це розгорнутий кут.', nm: 'розгорнутий'},
    {a: 90, say: 'Розгорнутий кут перегнули навпіл — вийшов прямий кут. У вершині його позначають квадратиком. Перевіряють косинцем.', nm: 'прямий', fold: 1},
    {a: AC, say: 'Кут, менший за прямий, — гострий. Штрих — прямий кут для порівняння: сторона ' + L[1] + L[2] + ' всередині прямого.', nm: 'гострий — менший за прямий', gh: 1},
    {a: OB, say: 'Кут, більший за прямий, але менший за розгорнутий, — тупий.', nm: 'тупий — більший за прямий, менший за розгорнутий', gh: 1}
  ];
  function draw(a, st){
    var pa = P(0, R), pb = P(a, R);
    rA.setAttribute('x2', pa[0].toFixed(1)); rA.setAttribute('y2', pa[1].toFixed(1));
    rB.setAttribute('x2', pb[0].toFixed(1)); rB.setAttribute('y2', pb[1].toFixed(1));
    var r = 42, q0 = P(0, r), q1 = P(a, r);
    sec.setAttribute('d', 'M' + O[0] + ' ' + O[1] + ' L' + q0[0].toFixed(1) + ' ' + q0[1].toFixed(1) + ' A' + r + ' ' + r + ' 0 0 0 ' + q1[0].toFixed(1) + ' ' + q1[1].toFixed(1) + ' Z');
    var right = Math.abs(a - 90) < .5;
    sec.style.opacity = right ? 0 : 1;
    sq.setAttribute('d', 'M' + (O[0] + 20) + ' ' + O[1] + ' L' + (O[0] + 20) + ' ' + (O[1] - 20) + ' L' + O[0] + ' ' + (O[1] - 20));
    sq.style.opacity = right ? 1 : 0;
    trAt(tA, P(0, R + 4), 4, 22); trAt(tB, P(a, R + 18), 0, 6); trAt(tO, O, 0, 26);
    var f = F[st];
    ghost.style.opacity = f.gh ? 1 : 0;
    fold.style.opacity = f.fold ? .55 : 0;
    rB.classList.toggle('on', st >= 2);
    tO.classList.toggle('on', st <= 1); dot.classList.toggle('on', st <= 1);
  }
  var marks = el('div', 'hmk');
  marks.innerHTML = new Array(F.length).join('<i class="hide"></i>');
  box.appendChild(marks);
  var say = asay(box);
  box.__at = -1;
  box.__paint = function(){
    var st = trStep(marks, F.length);
    if(st === box.__at) return;
    var prev = box.__at, from = prev >= 0 ? F[prev].a : F[st].a; box.__at = st;
    say.textContent = F[st].say;
    nm.textContent = F[st].nm || '';
    if(prev === st - 1 && from !== F[st].a) atween(box, from, F[st].a, 900, function(v){ if(box.__at === st) draw(v, st); });
    else { if(box.__tw) cancelAnimationFrame(box.__tw); draw(F[st].a, st); }
    fit();
  };
  box.__paint();
});

/* ─────────────────────────────────────────────────────────────────────
   A11 · загальний таймер уроку
   Урок фактично 40 хв (вчитель, 18.09.2026: «не встигаємо»), тому основна
   лінія планується на 35 хв, а тут видно, скільки лишилось до дзвінка.
   Інша тривалість — атрибутом data-lesson="35" на <html>.
   Клік по чипу або U — почати / пауза; подвійний клік або Shift+U — спочатку.
   Час рахуємо від мітки Date.now(), а не лічильником тиків: у фоновій
   вкладці setInterval гальмує, і чип відставав би від справжнього дзвінка.
   ───────────────────────────────────────────────────────────────────── */
var LES_MIN  = parseFloat(root.dataset.lesson) || 40;
var LES_ALL  = LES_MIN * 60;
var LES_WARN = 300;                       /* останні 5 хв — бурштин */
var LES_KEY  = KEY + ':lesson';
var lesBox = null, lesAcc = 0, lesT0 = 0, lesRun = false, lesInt = null, lesTouched = false;

function lesSpent(){ return lesAcc + (lesRun ? (Date.now() - lesT0) / 1000 : 0); }
function lesPaint(){
  if(!lesBox) return;
  var left = LES_ALL - lesSpent(), over = left < -0.5, a = Math.abs(Math.round(left));
  $('.m', lesBox).textContent = (over ? '−' : '') + Math.floor(a / 60);
  $('.s', lesBox).textContent = ('0' + (a % 60)).slice(-2);
  $('.cap', lesBox).textContent = (!lesRun && lesTouched) ? 'пауза' : 'урок';
  lesBox.classList.toggle('run',  lesRun);
  lesBox.classList.toggle('idle', !lesTouched);
  lesBox.classList.toggle('warn', !over && left <= LES_WARN);
  lesBox.classList.toggle('over', over);
}
function lesSave(){
  ls(LES_KEY, JSON.stringify({ a: Math.round(lesSpent()), r: lesRun ? 1 : 0, at: Date.now() }));
}
function lesBeat(go){
  if(lesInt){ clearInterval(lesInt); lesInt = null; }
  if(go) lesInt = setInterval(function(){ lesPaint(); lesSave(); }, 500);
}
function lesStart(){
  if(lesRun || !lesBox) return;
  lesRun = true; lesTouched = true; lesT0 = Date.now();
  lesBeat(true); lesPaint(); lesSave();
}
function lesPause(){
  if(!lesRun) return;
  lesAcc = lesSpent(); lesRun = false; lesT0 = 0;
  lesBeat(false); lesPaint(); lesSave();
}
function lesToggle(){ if(lesRun) lesPause(); else lesStart(); }
function lesReset(){
  lesAcc = 0; lesT0 = 0; lesRun = false; lesTouched = false;
  lesBeat(false); lesPaint(); lsDel(LES_KEY);
}
/* Перший рух по слайдах = урок почався: вчителеві не треба пам'ятати
   ще про одну клавішу перед класом. */
function lesAuto(){ if(lesBox && !lesTouched) lesStart(); }

(function(){
  var host = topic || bar;
  if(!host) return;
  lesBox = el('button','lesson');
  lesBox.id = 'lesson';
  lesBox.type = 'button';
  lesBox.title = 'Таймер уроку · ' + LES_MIN + ' хв (U) — клік: почати / пауза, подвійний клік: спочатку';
  lesBox.innerHTML = '<span class="cap">урок</span>' +
    '<span class="cl"><b class="m">0</b><i>:</i><b class="s">00</b></span>';
  host.appendChild(lesBox);
  on(lesBox,'click',function(e){ e.stopPropagation(); lesToggle(); });
  on(lesBox,'dblclick',function(e){ e.stopPropagation(); lesReset(); });
  try{
    var st = JSON.parse(ls(LES_KEY) || 'null');
    /* Відкрили той самий дек іншого дня — старий відлік не тягнемо. */
    if(st && Date.now() - st.at < 3 * 3600e3){
      lesTouched = true;
      lesAcc = st.a + (st.r ? (Date.now() - st.at) / 1000 : 0);
      if(st.r){ lesRun = true; lesT0 = Date.now(); lesBeat(true); }
    } else if(st) lsDel(LES_KEY);
  }catch(err){}
  lesPaint();
})();
on(D,'visibilitychange',function(){ if(!D.hidden) lesPaint(); });

/* ─────────────────────────────────────────────────────────────────────
   керування
   ───────────────────────────────────────────────────────────────────── */
function fsToggle(){
  if(D.fullscreenElement) D.exitFullscreen();
  else root.requestFullscreen && root.requestFullscreen();
}
function bind(id,fn){ var b = $('#'+id); if(b) on(b,'click',function(e){ e.stopPropagation(); fn(); }); }
bind('next',next); bind('prev',prev); bind('fs',fsToggle);
bind('btnOv',toggleOv); bind('btnHelp',openHelp); bind('btnTh',toggleThPop);
bind('btnInk',function(){ setInk(inkMode === 'off' ? 'pen' : 'off'); });
bind('btnLow',function(){ setLow(!root.hasAttribute('data-low')); });

var downXY = null;
on(sheet,'pointerdown',function(e){ downXY = [e.clientX, e.clientY]; });
on(sheet,'click',function(e){
  if(e.target.closest && e.target.closest('button, a, input, textarea, .numline, .quiz, .roster, .mode.pick, details')) return;
  /* тягнули мишею — це виділення тексту, а не «далі» */
  if(downXY){
    var dx = e.clientX - downXY[0], dy = e.clientY - downXY[1];
    downXY = null;
    if(dx*dx + dy*dy > 36) return;
  }
  var sel = W.getSelection && W.getSelection();
  if(sel && !sel.isCollapsed && String(sel).trim()) return;
  next();
});

on(D,'keydown',function(e){
  if(/^(INPUT|TEXTAREA|SELECT)$/.test(D.activeElement && D.activeElement.tagName)) return;
  if(D.querySelector('dialog[open]') && e.code !== 'Escape') return;
  var k = e.code;
  if(e.key === '?'){ e.preventDefault(); openHelp(); return; }
  if(k === 'Escape'){
    if(help.className === 'dlg-old' && help.hasAttribute('open')){ e.preventDefault(); help.close(); return; }
    if(ov.classList.contains('on')){ e.preventDefault(); closeOv(); return; }
    if(inkMode !== 'off'){ e.preventDefault(); setInk('off'); return; }
    if(black.style.display === 'block'){ e.preventDefault(); toggleBlack(); return; }
    return;
  }
  if(ov.classList.contains('on')) return;
  if(k === 'KeyZ' && (e.ctrlKey || e.metaKey)){ e.preventDefault(); undoInk(); return; }
  if(e.ctrlKey || e.metaKey) return;          /* Cmd+C, Ctrl+P тощо — браузерові */
  if(k === 'ArrowRight' || k === 'Space' || k === 'PageDown' || k === 'Enter'){ e.preventDefault(); next(); }
  else if(k === 'ArrowLeft' || k === 'PageUp'){ e.preventDefault(); prev(); }
  else if(k === 'Home'){ e.preventDefault(); go(0,false); }
  else if(k === 'End'){ e.preventDefault(); go(slides.length-1,true); }
  else if(k === 'KeyO'){ e.preventDefault(); toggleOv(); }
  else if(k === 'KeyT'){ var b = $('.timer', slides[cur]); if(b){ e.preventDefault(); toggleTimer(b); } }
  else if(k === 'KeyU'){ e.preventDefault(); if(e.shiftKey) lesReset(); else lesToggle(); }
  else if(k === 'KeyF'){ e.preventDefault(); fsToggle(); }
  else if(k === 'KeyD'){ e.preventDefault(); setInk(inkMode === 'pen' ? 'off' : 'pen'); }
  else if(k === 'KeyL'){ e.preventDefault(); setInk(inkMode === 'laser' ? 'off' : 'laser'); }
  else if(k === 'KeyC'){ e.preventDefault(); if(e.shiftKey) clearAllInk(); else clearInk(); }
  else if(k === 'KeyE'){ e.preventDefault(); setInk(inkMode === 'erase' ? 'pen' : 'erase'); }
  else if(k === 'KeyB'){ e.preventDefault(); toggleBlack(); }
  else if(k === 'KeyH'){ e.preventDefault(); setLow(!root.hasAttribute('data-low')); }
  else if(k === 'KeyY'){ e.preventDefault(); cycleTheme(); }
  else if(k === 'KeyP'){ e.preventDefault(); toggleProj(); }
});

/* ─────────────────────────────────────────────────────────────────────
   старт
   ───────────────────────────────────────────────────────────────────── */
slides.forEach(function(s){ resetTimer(s); syncSteps(s); });
slides.forEach(function(s,i){ if(i !== 0) s.classList.remove('on'); });
slides[0].classList.add('on');
var st = startIndex();
if(st.i) applyState(st.i,false); else paint();
if(st.ask !== false) offerResume(st.ask);
remember();
setTimeout(fit, 60);

})();

/* ═══════════════════════════════════════════════════════════════════════
   D12 · поле крапель mimory (21.10.2026). Набір і орбіти — LiquidBackground.tsx
   лендингу mimory.space; кольори — класи .k1….k5 у стилях (тон предмета й тема).
   Гортання слайда — не поштовх швидкості (легкі краплі від нього відлітали через
   пів екрана, 5-З урок 42), а обмежене відставання цілі: стеля LAG px, ціль плавно
   повертається додому, крапля без пружини підтягується за нею.
   ═══════════════════════════════════════════════════════════════════════ */
(function(){
  if(!document.body || document.getElementById('mm-field')) return;
  var SET=[
    [13,20,300,1,225,145,.055,.041,0.0,1.35,17],[40,46,235,2,230,175,.043,.062,1.7,1.05,21],
    [79,18,275,3,220,165,.061,.037,3.1,1.20,15],[56,58,215,4,240,160,.038,.057,4.4,0.95,24],
    [90,74,170,5,200,210,.067,.045,2.2,0.75,13],[21,79,255,2,235,155,.049,.053,5.6,1.15,19],
    [63,33,104,4,290,230,.083,.071,0.9,0.42,9],[34,66,88,5,305,245,.074,.089,3.8,0.36,8]];
  var field=document.createElement('div'),layer=document.createElement('div');
  field.id='mm-field';field.setAttribute('aria-hidden','true');layer.className='mm-blur';field.appendChild(layer);
  document.body.insertBefore(field,document.body.firstChild);
  var drops=SET.map(function(d){
    var el=document.createElement('i');el.className='k'+d[3];el.style.setProperty('--mm-m',d[10]+'s');
    layer.appendChild(el);
    return {el:el,x:d[0],y:d[1],r:d[2],ax:d[4],ay:d[5],fx:d[6],fy:d[7],ph:d[8],m:d[9],ox:0,oy:0,tx:0,ty:0};
  });
  var W=0,H=0,S=1;
  function size(){W=layer.offsetWidth;H=layer.offsetHeight;S=Math.max(.55,Math.min(1.35,window.innerWidth/1440));
    drops.forEach(function(d){d.el.style.width=d.el.style.height=d.r*S+'px'})}
  size();window.addEventListener('resize',size);
  function place(t){drops.forEach(function(d){var p=d.r*S,
    x=d.x/100*W+Math.sin(t*d.fx*2*Math.PI+d.ph)*d.ax*S*.6+d.ox-p/2,
    y=d.y/100*H+Math.cos(t*d.fy*2*Math.PI+d.ph*1.3)*d.ay*S*.6+d.oy-p/2;
    d.el.style.transform='translate3d('+x.toFixed(1)+'px,'+y.toFixed(1)+'px,0)'})}
  /* headless Chrome (check_decks.py, скріни.py): нескінченні rAF і CSS-анімація під blur з
     --virtual-time-budget проганяють тисячі кадрів; у паралельному прогоні — тайм-аут.
     Краплі ставимо один раз і зупиняємо (.still) */
  /* Фон нерухомий за замовчуванням (учитель, 23.10.2026); рух — лише з data-still="0" на <html> */
  if(/HeadlessChrome/.test(navigator.userAgent) ||
     document.documentElement.getAttribute('data-still') !== '0' ||
     (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)){
    field.className = 'still'; place(0); return; }

  var LAG=38,cur=null,all=[].slice.call(document.querySelectorAll('.slide'));
  function cap(v){return Math.max(-LAG,Math.min(LAG,v))}
  function watch(){
    var on=document.querySelector('.slide.on');
    if(!on || on===cur) return;
    if(cur){var dir=all.indexOf(on)>all.indexOf(cur)?1:-1;
      drops.forEach(function(d,i){var k=Math.sqrt(d.m);
        d.tx=cap(d.tx-dir*(14+4*(i%3))/k); d.ty=cap(d.ty+((i%2)?-1:1)*6/k)})}
    cur=on;
  }
  new MutationObserver(watch).observe(document.getElementById('sheet')||document.body,
    {subtree:true,attributes:true,attributeFilter:['class']});
  watch();

  var t0=performance.now(),last=t0;
  function tick(now){
    var dt=Math.min(3,(now-last)/16.67);last=now;
    if(!document.hidden && document.documentElement.getAttribute('data-proj')!=='1'){
      drops.forEach(function(d){
        var back=Math.pow(.985,dt),ease=1-Math.pow(1-.035/Math.max(.6,d.m),dt);
        d.tx*=back; d.ty*=back; d.ox+=(d.tx-d.ox)*ease; d.oy+=(d.ty-d.oy)*ease;
      });
      place((now-t0)/1000);
    }
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
})();
