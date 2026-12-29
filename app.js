// Menü-App. Daten: MENUS und PHOTOS aus menus.js, persönlicher Stand in der Artifact-Datenbank.
{
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt() + ';');
const FOODS = 'Pasta,Reis,Kartoffeln,Wraps,Poulet,Tofu,Fisch,Hackfleisch,Rindfleisch,Lamm,Falafel,Tomaten,Randen,Avocado,Käse,Broccoli,Eier,Lachs,Peperoni,Mozzarella,Feta,Crevetten,Salat,Brot,Spinat,Gurke,Pilze,Rüebli,Mais,Zucchetti,Süsskartoffeln,Linsen,Kichererbsen,Bohnen,Nudeln,Thon,Truten,Quinoa,Couscous,Gnocchi,Hummus,Blumenkohl,Erbsen,Kokosmilch,Nüsse,Joghurt,Hüttenkäse,Quark,Spargeln,Aubergine,Oliven,Ananas,Kabis,Polenta,Pfirsich'.split(',');

/* ---------- Zustand und Speicherung ---------- */
const ROWS = [2, 2, 4, 3];         // Anzahl in den Zeilen 1–4 zu Beginn, danach der Rest; frei verschiebbar
const DEFAULTS = { foods: { list: FOODS, v: 3, rows: ROWS }, likes: { list: [], counted: [] }, short: { list: [] }, fav: { list: [] }, checks: { map: {} }, never: { list: [] }, no: { map: {} } };
const S = structuredClone(DEFAULTS);
const own = new Map();            // von Claude ergänzte Menüs
let col = null;                   // Datenbank-Collection, null = nur lokal
const dirty = new Set(), busy = new Set();

// Alte Reihenfolge einmalig auf die neuen Zeilen umstellen, eigene Lebensmittel bleiben.
const order2 = d => {
  const g = FOODS.slice(0, 11), list = d.list || FOODS;
  if (!(d.v >= 2)) return { rows: ROWS, list: [...g, ...FOODS.filter(f => f === 'Randen'), ...list.filter(f => !g.includes(f) && f !== 'Randen')], v: 3 };
  const rows = Array.isArray(d.rows) && d.rows.length === 4 && d.rows.every(n => Number.isInteger(n) && n >= 0) ? d.rows : ROWS;
  return d.v === 2 && !list.includes('Randen') ? { rows, list: list.toSpliced(rows.reduce((a, n) => a + n, 0), 0, 'Randen'), v: 3 } : { ...d, list, rows, v: 3 };
};
const saveLocal = () => { try { localStorage.setItem('menuapp', JSON.stringify({ S, own: [...own.values()] })); } catch {} };
function loadLocal() {
  try {
    const d = JSON.parse(localStorage.getItem('menuapp') || 'null');
    if (!d) return;
    for (const k in DEFAULTS) if (d.S?.[k]) S[k] = k === 'foods' ? order2(d.S[k]) : d.S[k];
    for (const m of d.own || []) if (valid(photoFix(m))) own.set(m.id, m);
  } catch {}
}
function save(key) {
  saveLocal();
  if (!col) return;
  dirty.add(key);
  if (!busy.has(key)) push(key);
}
async function push(key) {        // pro Dokument immer nur ein Schreibvorgang
  busy.add(key);
  let tries = 0;
  await new Promise(r => setTimeout(r, 250));
  while (dirty.has(key)) {
    dirty.delete(key);
    const m = own.get(key);
    try { await col.doc(key).set(structuredClone(m || S[key])); tries = 0; }
    catch (e) {
      if (e?.code === 'unavailable' && tries++ < 1) { dirty.add(key); await new Promise(r => setTimeout(r, 1500)); }
      else toast('Speichern nicht möglich');
    }
  }
  busy.delete(key);
}
function takeSnapshot(snap) {
  let deckChanged = false;
  for (const d of snap.docs) {
    if (dirty.has(d.id) || busy.has(d.id)) continue;
    const v = structuredClone(d.data());
    if (d.id === 'foods') S.foods = order2(v);
    else if (d.id in DEFAULTS) S[d.id] = { ...structuredClone(DEFAULTS[d.id]), ...v };
    else if (d.id.startsWith('m-') && valid(photoFix(v))) { if (!own.has(d.id)) deckChanged = true; own.set(d.id, v); }
  }
  saveLocal();
  return deckChanged;
}

/* ---------- Menüs ---------- */
const base = new Map(MENUS.map(m => [m.id, m]));
const get = id => base.get(id) || own.get(id);
const all = () => [...base.values(), ...own.values()];
const strs = (a, min, max, len) => Array.isArray(a) && a.length >= min && a.length <= max && a.every(x => typeof x === 'string' && x.trim() && x.length <= len);
const valid = m => !!m && typeof m.id === 'string' && typeof m.n === 'string' && m.n.length > 2 && m.n.length <= 60 && typeof m.d === 'string' && m.d.length <= 120
  && Number.isInteger(m.t) && m.t >= 3 && m.t <= 20 && strs(m.z, 1, 7, 30) && strs(m.k, 1, 10, 70) && strs(m.s, 2, 6, 200) && m.f in PHOTOS;
// Von Claude ergänzte Menüs mit einem alten Foto bekommen das ähnlichste neue.
const photoFix = m => { if (m && Array.isArray(m.z) && !(m.f in PHOTOS)) { const n = f => PHOTOS[f].z.filter(x => m.z.includes(x)).length * 2 - PHOTOS[f].z.length * .5; m.f = Object.keys(PHOTOS).sort((a, b) => n(b) - n(a))[0]; } return m; };
const salad = m => /salat/i.test(m.n);
const src = m => 'bilder/' + m.f + '.jpg';
const has = (m, food) => { const f = food.toLowerCase(); return m.z.some(z => { z = z.toLowerCase(); return z === f || (f === 'fisch' && (z === 'lachs' || z === 'thon')); }); };

const seen = new Set();
let turn = 0, cur = null, nxt = null;
const DAY = 20 * 3600e3;
const hits = m => S.likes.list.filter(f => has(m, f)).length;   // wie viele angeklickte Lebensmittel drin sind
function draw(list) {             // zufällig, obere Lebensmittel etwas wahrscheinlicher
  const top = S.foods.list.slice(0, 10);
  const w = list.map(m => (1 + (top.some(f => has(m, f)) ? .5 : 0)) * (salad(m) ? 1.7 : 1) * (S.fav.list.includes(m.id) ? .3 : 1) * 4 ** Math.max(0, hits(m) - 1));
  let r = Math.random() * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < list.length; i++) if ((r -= w[i]) <= 0) return list[i];
  return list[list.length - 1] || null;
}
function pickMenu(skip) {
  const open = all().filter(m => !S.never.list.includes(m.id) && !S.short.list.includes(m.id) && m !== skip);
  if (!open.length) return null;
  let pool = open.filter(m => !seen.has(m.id) && !(Date.now() - (S.no.map[m.id] || 0) < DAY));
  if (!pool.length) { seen.clear(); pool = open; }
  const likes = S.likes.list, wish = pool.filter(m => hits(m));
  if (wish.length) pool = wish;   // zuerst alles mit angeklickten Lebensmitteln, erst danach anderes
  const andere = pool.filter(m => m.f !== skip?.f && m.f !== cur?.f); if (andere.length) pool = andere;   // möglichst nie zweimal dasselbe Foto hintereinander
  if (wish.length) for (let i = 0; i < likes.length; i++) {   // jedes angeklickte Lebensmittel kommt abwechselnd dran
    const food = likes[turn++ % likes.length], hit = pool.filter(m => has(m, food));
    if (hit.length) return draw(hit);
  }
  return draw(pool);
}
function freshDeck() { cur = pickMenu(); if (cur) seen.add(cur.id); nxt = cur && pickMenu(cur); if (nxt) seen.add(nxt.id); }

/* ---------- Seiten ---------- */
const PAGES = ['start', 'sort', 'swipe', 'short', 'fav', 'recipe'];
let page = 'start', from = 'short', recipe = null;
function go(p) {
  page = p;
  for (const x of PAGES) $(x).hidden = x !== p;
  hideToast();
  if (p === 'swipe' && !cur) freshDeck();
  render();
}
function render() {
  if (page === 'start') { if (!drag) renderPick(); }
  else if (page === 'sort') { if (!drag) renderOrder(); }
  else if (page === 'swipe') renderDeck();
  else if (page === 'short' || page === 'fav') { if (!row) renderLists(); }
  else if (page === 'recipe') renderRecipe();
  $('count').textContent = S.short.list.filter(get).length;
}
document.addEventListener('click', e => { const b = e.target.closest('[data-go]'); if (b) go(b.dataset.go); });

/* ---------- Auswahl ---------- */
function rowsHtml(btn) {
  const b = S.foods.list.map(btn); let i = 0;
  const z = S.foods.rows.map((n, k) => `<div class="row ${k < 2 ? 'big' : 'mid'}">${b.slice(i, i += n).join('')}</div>`);
  return `<div class="sec">${z[0]}${z[1]}</div><div class="sec">${z[2]}${z[3]}</div><div class="sec"><div class="rest">${b.slice(i).join('')}</div></div>`;
}
function renderPick() {
  $('pick').innerHTML = rowsHtml(f => `<button type="button" aria-pressed="${S.likes.list.includes(f)}">${esc(f)}</button>`);
}
$('pick').onclick = e => {
  const b = e.target.closest('button'); if (!b || dragged) { dragged = false; return; }
  const f = b.textContent, on = !S.likes.list.includes(f);
  S.likes.list = on ? [...S.likes.list, f] : S.likes.list.filter(x => x !== f);
  if (!on) S.likes.counted = S.likes.counted.filter(x => x !== f);
  b.setAttribute('aria-pressed', on);
  cur = null; save('likes');
};
$('resetLikes').onclick = () => {
  const old = structuredClone(S.likes); if (!old.list.length) return;
  S.likes = { list: [], counted: [] }; cur = null; save('likes'); render();
  toast('Auswahl gelöscht', () => { S.likes = old; cur = null; save('likes'); render(); });
};
$('toMenus').onclick = () => {
  const neu = S.likes.list.filter(f => !S.likes.counted.includes(f));
  if (neu.length) {               // Lust gehabt: beim nächsten Mal ein paar Plätze weiter oben
    const l = [...S.foods.list], [r1, r2, r3, r4] = S.foods.rows, g = [r1 + r2 + r3 + r4, r1 + r2, 0];
    for (const f of [...l].filter(f => neu.includes(f))) { const i = l.indexOf(f); l.splice(i, 1); l.splice(Math.max(g.find(x => i >= x), i - 3), 0, f); }
    S.foods.list = l; S.likes.counted = [...S.likes.list];
    save('foods'); save('likes');
    for (const f of neu) if (all().filter(m => has(m, f)).length < 2) grow({ food: f });
  }
  go('swipe');
};

/* ---------- Sortieren ---------- */
const O = $('order'), B = $('plus'), I = $('food');
let drag = null;                  // {root, el, ghost, x, y, timer}; root = Startseite oder Sortierseite
let dragged = false;
addEventListener('pointerdown', () => { dragged = false; }, true);
function renderOrder() { O.innerHTML = rowsHtml(f => `<button type="button">${esc(f)}</button>`); }
const orderNow = (root = O) => { S.foods = { v: 3, list: [...root.querySelectorAll('button')].map(e => e.textContent), rows: [...root.querySelectorAll('.row')].map(z => z.children.length) }; save('foods'); };
function lift() {
  if (!drag) return;
  dragged = true; drag.root.classList.add('lifted'); drag.el.classList.add('drag'); if (drag.root === O) B.classList.add('bin');
  const g = document.createElement('div'); g.className = 'ghost'; g.textContent = drag.el.textContent;
  document.body.append(g); drag.ghost = g; place(drag.x, drag.y); autoScroll();
}
const place = (x, y) => { drag.ghost.style.left = x + 'px'; drag.ghost.style.top = y + 'px'; };
function autoScroll() {           // am Rand der Liste mitscrollen
  if (!drag?.ghost) return;
  const box = drag.root.closest('.scroll'), r = box.getBoundingClientRect();
  if (!B.classList.contains('over')) {
    if (drag.y < r.top + 45) box.scrollTop -= 7; else if (drag.y > r.bottom - 45 && drag.y < r.bottom + 10) box.scrollTop += 7;
  }
  requestAnimationFrame(autoScroll);
}
for (const root of [O, $('pick')]) {
root.addEventListener('pointerdown', e => {
  const el = e.target.closest('button'); dragged = false; if (!el || drag) return;
  drag = { root, el, x: e.clientX, y: e.clientY, touch: e.pointerType !== 'mouse', id: e.pointerId };
  drag.timer = setTimeout(lift, 300);
});
root.addEventListener('contextmenu', e => e.preventDefault());
// Auf dem Handy: vor dem Anheben scrollt die Liste, danach wird gezogen.
root.addEventListener('touchmove', e => { if (drag?.ghost) e.preventDefault(); }, { passive: false });
}
addEventListener('pointermove', e => {
  if (!drag || e.pointerId !== drag.id) return;
  if (!drag.ghost) {
    if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 8) return;
    clearTimeout(drag.timer);
    if (drag.touch && Math.abs(e.clientY - drag.y) > Math.abs(e.clientX - drag.x)) { drag = null; dragged = true; return; }
    lift();
  }
  drag.x = e.clientX; drag.y = e.clientY; place(e.clientX, e.clientY);
  const h = document.elementFromPoint(e.clientX, e.clientY);
  B.classList.toggle('over', !!h?.closest('#plus'));
  const t = h?.closest('#order button, #pick button'); if (t === drag.el) return;
  if (!t) { const z = h?.closest('.row, .rest'); if (z && z !== drag.el.parentNode) z.append(drag.el); return; }   // freie Stelle einer anderen Zeile
  const r = t.getBoundingClientRect(); e.clientX < r.left + r.width / 2 ? t.before(drag.el) : t.after(drag.el);
});
function endDrag(e) {
  if (!drag || e.pointerId !== drag.id) return;
  clearTimeout(drag.timer);
  const { el, ghost, root } = drag; drag = null;
  el.classList.remove('drag'); root.classList.remove('lifted');
  if (ghost) {
    ghost.remove();
    if (e.type === 'pointerup' && B.classList.contains('over')) removeFood(el); else orderNow(root);
  }
  B.classList.remove('bin', 'over');
  if (ghost && page === 'start') renderPick();   // nur nach echtem Ziehen, sonst ginge der Klick verloren
}
addEventListener('pointerup', endDrag); addEventListener('pointercancel', endDrag);
function removeFood(el) {
  const f = el.textContent, old = S.foods, likes = structuredClone(S.likes);
  el.remove(); orderNow();
  if (S.likes.list.includes(f)) { S.likes = { list: S.likes.list.filter(x => x !== f), counted: S.likes.counted.filter(x => x !== f) }; cur = null; save('likes'); }
  toast(f + ' gelöscht', () => { S.foods = old; S.likes = likes; cur = null; save('foods'); save('likes'); render(); });
}
O.addEventListener('click', e => { const b = e.target.closest('button'); if (b && !dragged) { O.querySelector('.row').prepend(b); $('orderBox').scrollTop = 0; orderNow(); } dragged = false; });
function addFood() {
  if (I.hidden) { I.hidden = false; $('done').hidden = true; I.focus(); return; }
  const f = I.value.trim().replace(/\s+/g, ' ');
  if (f && !S.foods.list.some(x => x.toLowerCase() === f.toLowerCase())) { S.foods.list = S.foods.list.toSpliced(S.foods.rows.reduce((a, n) => a + n, 0), 0, f); save('foods'); renderOrder(); $('orderBox').scrollTop = 0; }
  I.value = ''; I.hidden = true; $('done').hidden = false;
}
B.onclick = () => { if (!dragged) addFood(); dragged = false; };
I.onkeydown = e => { if (e.key === 'Enter') addFood(); if (e.key === 'Escape') { I.value = ''; addFood(); } };

/* ---------- Wischen ---------- */
const deck = $('deck');
const info = m => `<h2>${esc(m.n)}</h2><p>${esc(m.d)}</p><span class="time">${m.t} Min.</span><div class="main">${esc(m.z.join(', '))}</div>`;
const card = (m, cls) => `<article class="card ${cls}" data-id="${esc(m.id)}"><img class="photo" src="${src(m)}" alt="" draggable="false"><div class="info">${info(m)}</div>${cls === 'front' ? '<div class="tag"></div>' : ''}</article>`;
let flying = false, pull = null;
function renderDeck(force) {
  if (flying || pull) return;
  if (cur && (S.never.list.includes(cur.id) || S.short.list.includes(cur.id))) { cur = null; }
  if (!cur) freshDeck();
  const key = (cur?.id || '') + '|' + (nxt?.id || '');
  if (!force && deck.dataset.key === key) return;
  deck.dataset.key = key;
  deck.innerHTML = cur ? (nxt ? card(nxt, 'back') : '') + card(cur, 'front') : '<div class="empty">Keine Menüs mehr übrig</div>';
}
const TAG = { yes: ['Ja', '#2f7d3b'], no: ['Nein', '#7a6557'], never: ['Nie', '#d93a22'] };
const dirOf = (x, y) => y < 0 && -y > Math.abs(x) ? 'never' : x < 0 ? 'yes' : 'no';
function tag(el, act, a) { const t = el.querySelector('.tag'); t.textContent = TAG[act][0]; t.style.background = TAG[act][1]; t.style.opacity = a; }
function decide(act) {
  const el = deck.querySelector('.front'); if (!el || flying || !cur) return;
  flying = true; hideToast();
  const m = cur; tag(el, act, 1); el.classList.add('fly');
  el.style.transform = act === 'never' ? 'translateY(-115%)' : `translateX(${act === 'yes' ? -115 : 115}%) rotate(${act === 'yes' ? -9 : 9}deg)`;
  if (act === 'yes') { S.short.list = [m.id, ...S.short.list]; save('short'); }
  if (act === 'no') { S.no.map[m.id] = Date.now(); for (const k in S.no.map) if (Date.now() - S.no.map[k] > DAY) delete S.no.map[k]; save('no'); }
  if (act === 'never') { S.never.list = [...S.never.list, m.id]; save('never'); }
  if (act !== 'never') grow({ like: act === 'yes', from: m });
  setTimeout(() => {
    flying = false;
    cur = nxt && !S.never.list.includes(nxt.id) ? nxt : pickMenu(m);
    if (cur) seen.add(cur.id);
    nxt = cur && pickMenu(cur); if (nxt) seen.add(nxt.id);
    render();
    if (act === 'never' && page === 'swipe') toast('Kommt nie wieder', () => { S.never.list = S.never.list.filter(x => x !== m.id); save('never'); nxt = cur; cur = m; render(); });
  }, 260);
}
deck.addEventListener('pointerdown', e => { if (flying || pull || !cur) return; pull = { x: e.clientX, y: e.clientY, dx: 0, dy: 0, id: e.pointerId, el: deck.querySelector('.front') }; pull.el.classList.remove('home'); });
addEventListener('pointermove', e => {
  if (!pull || e.pointerId !== pull.id) return;
  pull.dx = e.clientX - pull.x; pull.dy = Math.min(0, e.clientY - pull.y);
  const d = Math.max(Math.abs(pull.dx), -pull.dy);
  pull.el.style.transform = `translate(${pull.dx}px,${pull.dy}px) rotate(${pull.dx / 30}deg)`;
  tag(pull.el, dirOf(pull.dx, pull.dy), Math.min(1, Math.max(0, (d - 15) / 75)));
});
function endPull(e) {
  if (!pull || e.pointerId !== pull.id) return;
  const { dx, dy, el } = pull; pull = null;
  if (e.type === 'pointerup' && Math.max(Math.abs(dx), -dy) > 90) return decide(dirOf(dx, dy));
  el.classList.add('home'); el.style.transform = ''; el.querySelector('.tag').style.opacity = 0; render();
}
addEventListener('pointerup', endPull); addEventListener('pointercancel', endPull);
$('swipe').addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b) decide(b.dataset.act); });
addEventListener('keydown', e => {
  if (page !== 'swipe' || e.repeat) return;
  const a = { ArrowLeft: 'yes', ArrowRight: 'no', ArrowUp: 'never' }[e.key];
  if (a) { e.preventDefault(); decide(a); }
});

/* ---------- Shortlist und Favoriten ---------- */
const isFav = id => S.fav.list.includes(id);
function setFav(id, on) {
  S.fav.list = on ? [id, ...S.fav.list.filter(x => x !== id)] : S.fav.list.filter(x => x !== id);
  save('fav');
  if (!on && S.checks.map[id]) { delete S.checks.map[id]; save('checks'); }
}
const rowHtml = m => `<div class="sw"><b class="gs" aria-hidden="true">★</b><svg aria-hidden="true"><use href="#i-bin"/></svg><div class="it" data-id="${esc(m.id)}"><button type="button" class="open"><img src="${src(m)}" alt="" draggable="false"><span><b>${esc(m.n)}</b><small>${m.t} Min.</small></span></button><button type="button" class="star" aria-pressed="${isFav(m.id)}" aria-label="Favorit: ${esc(m.n)}">${isFav(m.id) ? '★' : '☆'}</button></div></div>`;
function renderLists() {
  const id = page === 'fav' ? 'fav' : 'short';
  $(id + 'List').innerHTML = S[id].list.map(get).filter(Boolean).map(rowHtml).join('');
}
let row = null, swiped = false;
for (const id of ['short', 'fav']) {
  const L = $(id + 'List');
  L.addEventListener('pointerdown', e => { const el = e.target.closest('.it'); swiped = false; if (el && !row) row = { el, x: e.clientX, dx: 0, id: e.pointerId, list: id }; });
  L.addEventListener('click', e => {
    const el = e.target.closest('.it'); if (swiped) { swiped = false; return; } if (!el) return;
    const m = el.dataset.id;
    if (e.target.closest('.star')) { toggleFav(m, id === 'fav'); return; }
    recipe = m; from = id; go('recipe'); $('recipeBody').scrollTop = 0;
  });
}
function toggleFav(m, undo) {
  const old = [...S.fav.list], on = !isFav(m), checks = S.checks.map[m];
  setFav(m, on); render();
  if (!on && undo) toast('Aus Favoriten entfernt', () => { S.fav.list = old; if (checks) { S.checks.map[m] = checks; save('checks'); } save('fav'); render(); });
}
addEventListener('pointermove', e => {
  if (!row || e.pointerId !== row.id) return;
  row.dx = e.clientX - row.x; if (row.list === 'fav') row.dx = Math.min(0, row.dx);
  if (Math.abs(row.dx) < 8 && !swiped) return;
  swiped = true; const w = row.el.parentNode;
  row.el.classList.add('mv'); row.el.style.transform = `translateX(${row.dx}px)`;
  w.classList.toggle('on', row.dx < 0); w.classList.toggle('gold', row.dx > 0);
});
function endRow(e) {
  if (!row || e.pointerId !== row.id) return;
  const { el, dx, list } = row, m = el.dataset.id, up = e.type === 'pointerup';
  if (!swiped) { row = null; return; }
  el.classList.remove('mv');
  const del = up && dx < -80, star = up && dx > 80;
  el.style.transform = del ? 'translateX(-110%)' : '';
  setTimeout(() => {
    row = null; el.parentNode.classList.remove('on', 'gold');
    if (del && list === 'fav') toggleFav(m, true);
    else if (del) {
      const old = [...S.short.list];
      S.short.list = old.filter(x => x !== m); save('short'); render();
      toast('Entfernt', () => { S.short.list = old; save('short'); render(); });
    } else { if (star && !isFav(m)) setFav(m, true); render(); }
  }, 180);
}
addEventListener('pointerup', endRow); addEventListener('pointercancel', endRow);
$('resetShort').onclick = () => {
  const old = [...S.short.list]; if (!old.length) return;
  S.short.list = []; save('short'); render();
  toast('Shortlist geleert', () => { S.short.list = old; save('short'); render(); });
};

/* ---------- Rezept ---------- */
let recipeKey = '';
function renderRecipe() {
  const m = get(recipe); if (!m) return go(from);
  const fav = isFav(m.id), done = S.checks.map[m.id] || [], c = PHOTOS[m.f];
  $('recipeStar').textContent = fav ? '★' : '☆'; $('recipeStar').setAttribute('aria-pressed', fav);
  const key = JSON.stringify([m.id, fav, done]); if (key === recipeKey && $('recipeBody').firstChild) return;
  recipeKey = key;
  $('recipeBody').innerHTML = `<img class="photo" src="${src(m)}" alt=""><div class="info">${info(m)}</div><div class="txt"><h3>So gehts</h3><ol>${m.s.map(x => `<li>${esc(x)}</li>`).join('')}</ol>`
    + (fav ? `<h3>Einkaufsliste</h3><div class="buy">${m.k.map((x, i) => `<label><input type="checkbox" id="k${i}" ${done.includes(i) ? 'checked' : ''}><span>${esc(x)}</span></label>`).join('')}</div>` : '')
    + `<p class="credit">Foto: <a href="${esc(c.u)}" target="_blank" rel="noopener">${esc(c.c)}</a>, ${c.lu ? `<a href="${esc(c.lu)}" target="_blank" rel="noopener">${esc(c.l)}</a>` : esc(c.l)}, verkleinert</p></div>`;
}
$('recipeBody').addEventListener('change', () => {
  const on = [...$('recipeBody').querySelectorAll('.buy input')].flatMap((x, i) => x.checked ? [i] : []);
  S.checks.map[recipe] = on; recipeKey = JSON.stringify([recipe, true, on]); save('checks');
});
$('recipeStar').onclick = () => toggleFav(recipe, true);
$('back').onclick = () => go(from);

/* ---------- Hinweis mit Rückgängig ---------- */
let toastTimer = 0;
function toast(text, undo) {
  const t = $('toast'); clearTimeout(toastTimer);
  t.firstElementChild.textContent = text; t.lastElementChild.hidden = !undo;
  t.lastElementChild.onclick = () => { hideToast(); undo?.(); };
  t.hidden = false; toastTimer = setTimeout(hideToast, 5000);
}
function hideToast() { $('toast').hidden = true; }

/* ---------- Sammlung wächst: Claude erfindet neue Menüs ---------- */
let sample = null, growing = false, pauseUntil = 0, stopped = false;
const queue = [];
let growTimer = 0;
// Gebündelt anfragen (4 Menüs auf einmal), das schont das Claude-Kontingent.
function grow(job) {
  if (stopped) return;
  queue.push(job); if (queue.length > 12) queue.shift();
  clearTimeout(growTimer);
  if (job.food || queue.length >= 4) runGrow(); else growTimer = setTimeout(runGrow, 8000);
}
const shuffle = a => a.map(x => [Math.random(), x]).sort((x, y) => x[0] - y[0]).map(x => x[1]);
function photosFor(job) {         // passende, selten benutzte Fotos vorschlagen
  const used = {}; for (const m of all()) used[m.f] = (used[m.f] || 0) + 1;
  const food = job.food || (S.likes.list.length ? S.likes.list[Math.floor(Math.random() * S.likes.list.length)] : null);
  const score = f => { const z = PHOTOS[f].z; let s = -(used[f] || 0) * .8;
    if (food && z.some(x => x.toLowerCase() === food.toLowerCase())) s += 3;
    if (job.from) { const same = z.filter(x => has(job.from, x)).length; s += job.like ? same : -same; if (f === job.from.f) s -= 4; }
    return s; };
  return { food, list: shuffle(Object.keys(PHOTOS)).sort((a, b) => score(b) - score(a)).slice(0, 6) };
}
async function runGrow() {
  if (growing || !sample || !queue.length || Date.now() < pauseUntil) return;
  growing = true;
  const jobs = queue.splice(0, 4), names = all().map(m => m.n);
  const tasks = jobs.map((j, i) => {
    const p = photosFor(j);
    return `Menü ${i + 1}: ${j.from ? (j.like ? `ähnlich wie «${j.from.n}» (${j.from.z.join(', ')}), aber klar anders` : `deutlich anders als «${j.from.n}»`) : 'freie Wahl'}${p.food ? `; wenn es zum Foto passt, mit ${p.food}` : ''}. Fotos zur Wahl: ${p.list.map(f => `${f} = ${PHOTOS[f].d} (${PHOTOS[f].z.join(', ')})`).join(' | ')}`;
  });
  const prompt = `Erfinde ${jobs.length} neue Menüs für eine Person, die gesünder essen will, kaum kochen kann und Fastfood mag. Sie liebt Salate und ganz einfache Klassiker (z. B. Tomaten-Mozzarella-Randen-Salat, Reis mit Poulet und Gemüse, Pasta mit fertiger Sauce, Rösti mit Spiegelei, gefüllte Tortillas).
Regeln: gesund, schmackhaft, sehr einfach, höchstens 20 Minuten inklusive allem, Zutaten aus dem Schweizer Supermarkt, 1 Person, Mittag- oder Abendessen. Schweizer Hochdeutsch, nie ß (Poulet, Rüebli, Peperoni, Zucchetti, Crevetten). Fleisch, Geflügel und Fisch immer ganz durchgaren und das im Schritt sagen.
Wähle pro Menü genau ein Foto aus seiner Liste. Das Menü muss zu dem passen, was auf diesem Foto zu sehen ist; variiere Beilage, Sauce oder Gewürz.
${tasks.join('\n')}
Diese Namen gibt es schon, nimm andere: ${names.slice(-250).join('; ')}
Lebensmittelnamen in z möglichst aus dieser Liste: ${S.foods.list.join(', ')}
Antworte nur mit einem JSON-Array, ein Objekt pro Menü:
[{"n":"Name, höchstens 40 Zeichen","d":"ein kurzer, appetitlicher Satz","t":15,"z":["2 bis 5 Hauptzutaten, ohne Gewürze, Öl, Wasser"],"k":["Einkauf mit Menge, z. B. 150 g Poulet"],"s":["3 bis 5 kurze Schritte"],"f":"Foto-Kürzel"}]`;
  let ok = false;
  try {
    const out = await sample.json(prompt, { cache: false, modelTier: 'default' });
    ok = true;
    for (const r of Array.isArray(out) ? out.slice(0, jobs.length) : []) {
      const m = { id: 'm-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7), n: r?.n, d: r?.d, t: Math.round(Number(r?.t)), z: r?.z, k: r?.k, s: r?.s, f: r?.f };
      if (!valid(m) || all().some(x => x.n.toLowerCase() === m.n.toLowerCase())) continue;
      own.set(m.id, m); save(m.id);
    }
  } catch (e) {
    if (e?.code === 'rate_limited') { pauseUntil = Date.now() + 15 * 60e3; queue.unshift(...jobs); toast('Neue Menüs erst später wieder, Limit erreicht'); }
    else if (['not_granted', 'sampling_disabled', 'not_declared', 'capability_disabled', 'capability_removed'].includes(e?.code)) { stopped = true; queue.length = 0; toast('Neue Menüs sind ausgeschaltet'); }
  }
  growing = false;
  if (ok && queue.length) { clearTimeout(growTimer); if (queue.length >= 4) runGrow(); else growTimer = setTimeout(runGrow, 8000); }
}

/* ---------- Start ---------- */
async function boot() {
  loadLocal();
  const show = () => { if (!$('load').hidden) { $('load').hidden = true; go('start'); } };
  if (!window.claude?.use) return show();
  claude.use('sample').then(s => { sample = s; runGrow(); }).catch(() => {});
  const late = setTimeout(() => { show(); toast('Offline: Änderungen werden nicht abgeglichen'); }, 10000);
  try {
    const [db, user] = await Promise.all([claude.use('db'), claude.use('user')]);
    const uid = await user?.id();
    if (!db || !uid) { clearTimeout(late); return show(); }
    const c = db.collection('data/users/' + uid);
    c.onSnapshot(snap => {
      if (snap.metadata.fromCache && !col) return;   // erst bestätigten Stand übernehmen
      clearTimeout(late); col = c;
      takeSnapshot(snap); show(); render();
    }, () => { clearTimeout(late); col = null; show(); toast('Abgleich unterbrochen, bitte neu öffnen'); });
  } catch { clearTimeout(late); show(); }
}
boot();
}
