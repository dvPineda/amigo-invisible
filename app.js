import { SUPABASE_URL, SUPABASE_ANON_KEY, YEAR, BUDGET, ORGANIZER, EVENT_DATE, EVENT_PLACE } from './config.js';
import * as music from './music.js';
import * as sfx from './sfx.js';

const $ = (sel) => document.querySelector(sel);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

const KEY_CODE = 'ai-family-code';
const KEY_RESULT = 'ai-result';
const TITLES = /^(tito|tita|primo|prima|abuelo|abuela)$/i;
// [box, lid, ribbon]. Always 5 gifts, whoever is left: the count must not hint at anything.
const GIFT_COLORS = [
  ['#C8323C', '#E0525A', '#FFC93C'], ['#2F6B4F', '#3F8A66', '#FCEFD2'], ['#6B3FA0', '#8556BF', '#8FF0E0'],
  ['#F2B447', '#FFD46E', '#C8323C'], ['#2B5DA8', '#3F75C4', '#FFC93C'],
];
const SVG_NS = 'http://www.w3.org/2000/svg';

// ---------------------------------------------------------------- family code from the link

const hash = new URLSearchParams(location.hash.slice(1));
if (hash.get('k')) {
  localStorage.setItem(KEY_CODE, hash.get('k'));
  history.replaceState(null, '', location.pathname + location.search);  // keep it out of screenshots
}
const familyCode = () => localStorage.getItem(KEY_CODE);
addEventListener('hashchange', () => location.reload());

// ---------------------------------------------------------------- backend

async function rpc(fn, args) {
  let res;
  try {
    res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: { apikey: SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify(args),
    });
  } catch {
    throw new Error('network');
  }
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(body?.message || 'network');
  return body;
}

// ---------------------------------------------------------------- helpers

function el(tag, className, text) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text != null) e.textContent = text;
  return e;
}

function show(id) {
  document.querySelectorAll('.screen').forEach((s) => { s.hidden = s.id !== id; });
  scrollTo(0, 0);
  [...document.querySelectorAll(`#${id} h1`)].find((h) => h.getClientRects().length)?.focus({ preventScroll: true });
}

function initial(name) {
  const words = name.split(' ').filter((w) => !TITLES.test(w));
  return (words[0] || name)[0].toUpperCase();
}

// Name chip, used for "who" and "ban".
function nameCard(name) {
  const b = el('button', 'chip', name);
  b.type = 'button';
  b.dataset.name = name;
  return b;
}

// ---------------------------------------------------------------- music (always starts off: a tap on the switch is what lets the browser play sound)

function setMusic(on) {
  document.querySelectorAll('[data-music]').forEach((b) => b.setAttribute('aria-pressed', String(on)));
  if (on) music.start(); else music.stop();
}
document.querySelectorAll('[data-music]').forEach((b) => {
  b.addEventListener('click', () => setMusic(b.getAttribute('aria-pressed') !== 'true'));
});

function savedResult() {
  try {
    const r = JSON.parse(localStorage.getItem(KEY_RESULT));
    return r?.year === YEAR ? r : null;
  } catch {
    return null;
  }
}

// Bottom sheet confirm. Resolves true only on "yes" (and the typed word, if asked).
function ask(content, { yes = 'Sí', no = 'No', typed = null, seal = null, lead = null, note = null } = {}) {
  const dlg = $('#sheet');
  const input = $('#sheet-input');
  $('#sheet-text').replaceChildren(content);
  $('#sheet-text').classList.toggle('big', !!seal);
  $('#sheet-seal').textContent = seal ?? '';
  $('#sheet-seal').hidden = !seal;
  $('.sheet-body').classList.toggle('has-seal', !!seal);
  $('#sheet-lead').textContent = lead ?? '';
  $('#sheet-lead').hidden = !lead;
  $('#sheet-note').textContent = note ?? '';
  $('#sheet-note').hidden = !note;
  $('#sheet-yes').textContent = yes;
  $('#sheet-no').textContent = no;
  $('#sheet-field').hidden = !typed;
  input.value = '';
  dlg.returnValue = '';
  dlg.showModal();
  if (typed) input.focus();
  return new Promise((resolve) => {
    dlg.addEventListener('close', () => {
      resolve(dlg.returnValue === 'yes' && (!typed || input.value.trim().toUpperCase() === typed));
    }, { once: true });
  });
}
$('#sheet').addEventListener('click', (e) => { if (e.target === e.currentTarget) e.currentTarget.close(); });

// ---------------------------------------------------------------- state

const state = { giver: null, ban: null, names: [] };

// ---------------------------------------------------------------- errors

function showError(err, retry) {
  const kind = err?.message;
  const go = { label: 'Volver al inicio', action: goHome };
  let title = '¡Vaya! Algo ha salido mal';
  let text = `Avisa a ${ORGANIZER} para que lo arregle.`;
  if (kind === 'network') {
    title = '¡Uy! Se ha apagado la chispa';
    text = 'No hemos podido hablar con la chimenea. Revisa que tienes internet y vuelve a intentarlo.';
    if (retry) Object.assign(go, { label: 'Reintentar', action: retry });
  } else if (kind === 'already_drawn') {
    title = '¡Este nombre ya tiene amigo invisible!';
    text = `Si eres tú y has perdido tu carta, pídele a ${ORGANIZER} que te la reinicie.`;
    Object.assign(go, { label: 'Volver a los nombres', action: loadPeople });
  } else if (kind === 'bad_code') {
    title = '¡Falta la llave mágica!';
    text = 'Abre el enlace que te mandaron por WhatsApp.';
  } else {
    console.error(err);
  }
  $('#error-title').textContent = title;
  $('#error-text').textContent = text;
  $('#btn-error').textContent = go.label;
  $('#btn-error').onclick = go.action;
  show('error');
}

// ---------------------------------------------------------------- 1. welcome

function goHome() {
  const r = savedResult();
  $('#welcome-new').hidden = !!r;
  $('#welcome-saved').hidden = !r;
  if (r) {
    $('#saved-giver').textContent = r.giver;
    $('#saved-seal').textContent = initial(r.giver);
  }
  show('welcome');
}

$('#btn-start').addEventListener('click', loadPeople);
$('#btn-other').addEventListener('click', loadPeople);
$('#btn-saved').addEventListener('click', () => {
  const r = savedResult();
  if (r) showResult(r.giver, r.receiver);
});

// ---------------------------------------------------------------- 2. who are you?

async function loadPeople() {
  if (!familyCode()) return showError(new Error('bad_code'));
  const btn = $('#btn-start');
  btn.disabled = true;
  try {
    renderPeople(await rpc('people', { p_family_code: familyCode(), p_year: YEAR }));
    show('who');
  } catch (e) {
    showError(e, loadPeople);
  } finally {
    btn.disabled = false;
  }
}

// Groups come from the database as "house · parents". Only house names live here
// (docs/ is public); people's names always come from the database.
const STAR = 'La estrella de la familia';
const HOUSE_ICONS = { 'Casa del Acebo': '🌿', 'Casa del Abeto': '🌲', 'Casa del Cascabel': '🔔', 'Casa del Turrón': '🍪' };

function groupTitle(fam, star) {
  const [house, parents] = fam.split(' · ');
  const icon = () => { const s = el('span', 'house-icon', star ? '⭐' : HOUSE_ICONS[house] ?? '🎁'); s.setAttribute('aria-hidden', 'true'); return s; };
  const h2 = el('h2');
  h2.append(icon(), el('span', 'house-name', house));
  if (star) h2.append(icon());
  if (parents) h2.append(el('small', 'house-parents', parents));
  return h2;
}

function renderPeople(people) {
  state.names = people.map((p) => p.name);  // for the spell's name orbit
  const families = [...new Set(people.map((p) => p.family))];
  let house = 0;
  $('#people').replaceChildren(...families.map((fam) => {
    const star = fam === STAR;
    const group = el('div', star ? 'family top-star' : `family fam-${house++ % 5}`);
    const list = el('div', 'chips');
    for (const p of people.filter((x) => x.family === fam)) {
      const card = nameCard(p.name);
      if (p.has_drawn) {
        card.disabled = true;
        const done = el('span', 'done', '✓');
        done.setAttribute('aria-hidden', 'true');
        card.prepend(done);
        card.append(el('span', 'sr-only', ' (ya tiene amigo invisible)'));
      } else {
        card.addEventListener('click', () => confirmPerson(p.name));
      }
      list.append(card);
    }
    group.append(groupTitle(fam, star), list);
    return group;
  }));
}

async function confirmPerson(name) {
  const ok = await ask(`¿Eres ${name}?`, {
    yes: '¡Sí, soy yo!', no: 'No, me he equivocado', seal: initial(name),
    lead: 'Vas a sacar el amigo invisible de…', note: 'Solo se puede sacar una vez, ¡así que asegúrate!',
  });
  if (ok) chooseBan(name);
}

// ---------------------------------------------------------------- 3. optional ban

async function chooseBan(giver) {
  state.giver = giver;
  state.ban = null;
  let options, excluded;
  try {
    [options, excluded] = await Promise.all([
      rpc('ban_options', { p_family_code: familyCode(), p_year: YEAR, p_giver: giver }),
      rpc('exclusions', { p_family_code: familyCode(), p_giver: giver }),
    ]);
  } catch (e) {
    return showError(e, () => chooseBan(giver));
  }
  if (!options.length) return startGifts(true);
  $('#ban-excluded-list').replaceChildren(...excluded.map((name) => el('li', 'chip locked', name)));
  $('#ban-excluded').hidden = !excluded.length;
  $('#ban-list').replaceChildren(...options.map((name) => {
    const card = nameCard(name);
    card.setAttribute('aria-pressed', 'false');
    card.addEventListener('click', () => selectBan(state.ban === name ? null : name));  // tap again to undo
    return card;
  }));
  selectBan(null);
  show('ban');
}

function selectBan(name) {
  state.ban = name;
  document.querySelectorAll('#ban-list .chip').forEach((c) => {
    c.setAttribute('aria-pressed', String(c.dataset.name === name));
  });
  const go = $('#btn-ban-go');
  go.classList.toggle('gold', !name);
  go.classList.toggle('ember', !!name);
  go.textContent = name ? `Librarme de ${name}` : '¡No, que decida la magia!';
  $('#btn-ban-clear').hidden = !name;
}

$('#btn-ban-go').addEventListener('click', () => startGifts());
$('#btn-ban-clear').addEventListener('click', () => selectBan(null));

// ---------------------------------------------------------------- 3b. the spell, 4. pick a gift

// Everyone's first names in two rings around the magic circle (long names outside).
function fillOrbit() {
  const short = state.names.map((n) => n.split(' ').filter((w) => !TITLES.test(w)).join(' ') || n);
  const byLength = short.map((n, i) => ({ n, i })).sort((a, b) => b.n.length - a.n.length);
  const outer = Math.ceil(byLength.length / 2);
  $('#orbit').replaceChildren(...byLength.map(({ n, i }, k) => {
    const ring = k < outer ? 0 : 1;
    const count = ring ? byLength.length - outer : outer;
    const angle = ((ring ? k - outer + 0.5 : k) * 360) / count;
    const slip = el('span', ring ? 'slip inner' : 'slip');
    slip.style.cssText = `--a:${angle}deg;--i:${i};--rev:${byLength.length - 1 - i}`;  // --rev: last to appear goes in first
    slip.append(el('i', null, n));
    return slip;
  }));
}

// The spell in 3 acts: names orbit, fly into the wand one by one, golden flash.
async function startGifts(noBanNeeded = false) {
  const lead = $('#spell-lead');
  const magic = $('#spell .magic');
  magic.classList.remove('suck', 'flash');
  fillOrbit();
  lead.textContent = noBanNeeded ? 'Esta vez no hace falta librarse de nadie… ¡Mezclando los nombres!' : 'Mezclando los nombres…';
  show('spell');
  sfx.twinkle(3.2);
  await sleep(3200);
  lead.textContent = 'Echando polvo de estrellas…';
  magic.classList.add('suck');  // names fly into the wand one by one (see .magic.suck .slip)
  sfx.zips(state.names.length, 0.1);
  await sleep(state.names.length * 100 + 900);
  lead.textContent = '¡Abracadabra!';
  magic.classList.add('flash');
  sfx.abracadabra();
  await sleep(900);
  renderGifts();
}

// Swap gifts in pairs, animating each from its old spot along a little arc (FLIP).
async function shuffleGifts(grid, pairs) {
  const items = [...grid.children];
  const before = new Map(items.map((b) => [b, b.getBoundingClientRect()]));
  const order = items.slice();
  for (const [a, b] of pairs) [order[a], order[b]] = [order[b], order[a]];
  grid.append(...order);
  for (const b of items) {
    const r0 = before.get(b);
    const r1 = b.getBoundingClientRect();
    const dx = r0.left - r1.left;
    const dy = r0.top - r1.top;
    if (!dx && !dy) continue;
    const lift = dx > 0 ? -36 : 36;  // the two gifts of a pair pass above and below each other
    b.animate([
      { transform: `translate(${dx}px, ${dy}px)` },
      { transform: `translate(${dx / 2}px, ${dy / 2 + lift}px) scale(1.1)`, offset: 0.5 },
      { transform: 'none' },
    ], { duration: 650, easing: 'ease-in-out' });
  }
  await sleep(700);
}

function giftSvg() {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 64 64');
  svg.setAttribute('aria-hidden', 'true');
  for (const [id, cls] of [['i-gift-box', null], ['i-gift-lid', 'lid']]) {
    const use = document.createElementNS(SVG_NS, 'use');
    use.setAttribute('href', `#${id}`);
    if (cls) use.setAttribute('class', cls);
    svg.append(use);
  }
  return svg;
}

// intro: gifts drop down the chimney one by one, then swap places twice. Taps wait until they settle.
async function renderGifts(intro = true) {
  const grid = $('#gift-grid');
  const title = $('#gifts-title');
  const hint = $('#gifts-hint');
  const motion = intro && !reduceMotion.matches;
  const gifts = GIFT_COLORS.map(([box, lid, rib], i) => {
    const b = el('button', 'gift');
    b.type = 'button';
    b.disabled = intro;
    b.style.cssText = `--box:${box};--lid:${lid};--rib:${rib};--i:${i}`;
    b.append(giftSvg());
    b.addEventListener('click', () => openGift(b));
    return b;
  });
  grid.replaceChildren(...gifts);
  grid.classList.remove('ready');
  grid.classList.toggle('arriving', motion);
  if (intro) {
    title.replaceChildren('¡Los ', el('span', null, 'regalos'), ' bajan por la chimenea!');
    hint.textContent = 'Espera un momentito…';
  }
  show('gifts');
  if (motion) {
    sfx.drops(gifts.length, 0.45, 0.25);  // as each one lands
    await sleep(1800);
    grid.classList.remove('arriving');  // moving a node restarts its CSS animations: drop only once
    title.replaceChildren('¡', el('span', null, 'Barajando'), ' los regalos!');
    sfx.riffle(0.65);
    await shuffleGifts(grid, [[0, 4], [1, 3]]);
    await sleep(120);
    sfx.riffle(0.65);
    await shuffleGifts(grid, [[0, 2], [3, 4]]);
  } else if (intro) {
    await sleep(800);
  }
  title.replaceChildren('¡Elige un ', el('span', null, 'regalo'), '!');
  hint.textContent = 'Toca uno para abrirlo';
  [...grid.children].forEach((b, i) => { b.setAttribute('aria-label', `Regalo ${i + 1}`); b.disabled = false; });
  grid.classList.remove('arriving');
  grid.classList.add('ready');
}

// Lights out: the chosen gift moves from its spot to the middle of a dark stage, under a spotlight.
// It is moved into #stage (page level) so the dark covers everything, fireplace included.
async function spotlight(box) {
  const stage = $('#stage');
  const r = box.getBoundingClientRect();
  const holder = el('div', 'gift-holder');  // keeps the other gifts where they are
  holder.style.width = `${r.width}px`;
  box.replaceWith(holder);
  Object.assign(box.style, { position: 'fixed', left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, margin: '0' });
  $('#stage-text').textContent = '¡Abriendo…!';
  stage.prepend(box);
  stage.hidden = false;
  stage.getBoundingClientRect();  // let the fade start from transparent
  stage.classList.add('on');
  const dx = innerWidth / 2 - (r.left + r.width / 2);
  const dy = innerHeight * 0.44 - (r.top + r.height / 2);
  const scale = Math.min(1.8, (innerWidth * 0.5) / r.width);
  await box.animate([{ transform: 'none' }, { transform: `translate(${dx}px, ${dy}px) scale(${scale})` }],
    { duration: reduceMotion.matches ? 0 : 900, easing: 'cubic-bezier(.3, 1.2, .5, 1)', fill: 'forwards' }).finished;
}

function lightsOn() {
  const stage = $('#stage');
  stage.classList.remove('on');
  setTimeout(() => { stage.hidden = true; stage.querySelectorAll('.gift').forEach((g) => g.remove()); }, 600);
}

async function openGift(box) {
  document.querySelectorAll('.gift').forEach((b) => {
    b.disabled = true;
    if (b !== box) b.classList.add('dim');
  });
  $('#gifts-title').replaceChildren('¡', el('span', null, 'Abriendo'), '…!');
  $('#gifts-hint').textContent = '';  // the stage shows the captions now; this one would ghost through the dark
  const roll = sfx.drumroll();
  let receiver;
  try {
    // The box is just for fun: the server picks. The spotlight and the shake are the suspense.
    [receiver] = await Promise.all([
      rpc('draw', { p_family_code: familyCode(), p_year: YEAR, p_giver: state.giver, p_ban: state.ban }),
      spotlight(box).then(() => { box.classList.add('shake'); $('#stage-text').textContent = '¡Que no mire nadie!'; return sleep(1500); }),
    ]);
  } catch (e) {
    roll.stop();
    lightsOn();
    return showError(e, () => renderGifts(false));  // retry without replaying the intro
  }
  localStorage.setItem(KEY_RESULT, JSON.stringify({ year: YEAR, giver: state.giver, receiver }));
  roll.stop();
  sfx.tada();
  box.classList.replace('shake', 'open');
  $('#stage-text').textContent = '¡Tachán!';
  if (!reduceMotion.matches) {
    await sleep(400);
    const colors = ['#FFC93C', '#C8323C', '#8FF0E0', '#2F6B4F', '#FF7A2F', '#FCEFD2'];
    window.confetti?.({ particleCount: 150, spread: 100, origin: { y: 0.44 }, colors });
    setTimeout(() => window.confetti?.({ particleCount: 80, spread: 140, origin: { y: 0.35 }, colors }), 300);
    await sleep(500);
  }
  showResult(state.giver, receiver);
  lightsOn();
}

// ---------------------------------------------------------------- result

function showResult(giver, receiver) {
  $('#result-giver').textContent = giver;
  $('#result-seal').textContent = initial(giver);
  $('#result-name').textContent = receiver;
  $('#result-budget').textContent = `Máx. ${BUDGET} €`;
  $('#result-date').textContent = EVENT_DATE;
  $('#result-date-box').hidden = !EVENT_DATE;
  $('#result-place').textContent = EVENT_PLACE;
  $('#result-place-box').hidden = !EVENT_PLACE;
  show('result');
  const live = $('#live');
  live.textContent = '';
  setTimeout(() => { live.textContent = `${giver}, tu amigo invisible es ${receiver}`; }, 100);
}

$('#btn-ok').addEventListener('click', () => {
  $('#live').textContent = '';
  goHome();
});

// ---------------------------------------------------------------- admin (#admin)

let adminKey = null;  // memory only, never stored
let adminCode = null;
let report = null;

const CHECKS = [
  ['givers_unique', 'Nadie regala dos veces'],
  ['receivers_unique', 'Nadie recibe dos regalos'],
  ['no_self_draw', 'Nadie se ha tocado a sí mismo'],
  ['exclusions_respected', 'Padres e hijos no se tocan'],
  ['bans_respected', 'Se respeta a quien se han librado'],
  ['everyone_gives_and_receives', 'Todos dan y reciben un regalo'],
];

function adminMsg(text) { $('#admin-msg').textContent = text; }

async function adminCall(fn, extra = {}) {
  try {
    return await rpc(fn, { p_family_code: adminCode, p_admin_key: adminKey, p_year: YEAR, ...extra });
  } catch (e) {
    const msgs = { network: 'Ups, no hay conexión', bad_code: 'Código familiar incorrecto', bad_key: 'Clave incorrecta' };
    adminMsg(msgs[e.message] ?? `Error: ${e.message}`);
    throw e;
  }
}

async function adminLoad() {
  report = await adminCall('admin_report');
  adminMsg('');
  $('#admin-login').hidden = true;
  $('#admin-panel').hidden = false;
  renderChecks();
  renderPairs(false);
  const givers = report.pairs.map((p) => p.giver).sort((a, b) => a.localeCompare(b, 'es'));
  $('#reset-who').replaceChildren(...givers.map((g) => el('option', null, g)));
  $('#btn-reset-one').disabled = !givers.length;
}

const BADGES = { ok: '✓', wait: '…', fail: '✕' };

function checkRow(kind, status, label, detail) {
  const li = el('li');
  const i = el('span', `badge ${kind}`, BADGES[kind]);
  i.setAttribute('aria-hidden', 'true');
  li.append(i, el('span', null, label), el('span', 'sr-only', ` (${status})`));
  if (detail) li.append(el('span', 'detail', detail));
  return li;
}

function renderChecks() {
  const c = report.checks;
  const dc = c.drawn_count;
  const broken = CHECKS.some(([key]) => c[key].ok === false);
  const offenders = (v) => (v || []).map((o) => (typeof o === 'string' ? o : `${o.giver} → ${o.receiver}`)).join(', ');
  const rows = [
    c.all_ok ? checkRow('ok', 'correcto', 'Todo correcto')
      : broken ? checkRow('fail', 'falla', 'Hay un problema')
      : checkRow('wait', 'pendiente', 'Todo bien por ahora, faltan personas'),
    checkRow(dc.ok ? 'ok' : 'wait', dc.ok ? 'completo' : 'pendiente', `Han sacado: ${dc.count} / ${dc.total}`,
      dc.missing.length ? `Faltan: ${dc.missing.join(', ')}` : ''),
    ...CHECKS.map(([key, label]) => {
      const v = c[key];
      if (v.ok === null) return checkRow('wait', 'pendiente', label, 'Cuando todos hayan sacado');
      return checkRow(v.ok ? 'ok' : 'fail', v.ok ? 'correcto' : 'falla', label,
        v.ok ? '' : offenders(v.offenders) || offenders(v.missing_receivers));
    }),
  ];
  rows[0].classList.add('total');
  $('#checks').replaceChildren(...rows);
}

function renderPairs(visible) {
  $('#pairs').hidden = !visible;
  $('#btn-pairs').textContent = visible ? 'Ocultar parejas' : 'Mostrar parejas (¡spoiler!)';
  $('#pairs tbody').replaceChildren(...(visible ? report.pairs : []).map((p) => {
    const tr = el('tr');
    tr.append(el('td', null, p.giver), el('td', null, p.receiver), el('td', null, p.ban ?? '—'));
    return tr;
  }));
}

function initAdmin() {
  $('#admin-code-field').hidden = !!familyCode();
  $('#admin-login').addEventListener('submit', async (e) => {
    e.preventDefault();
    adminCode = familyCode() || $('#admin-code').value.trim();
    adminKey = $('#admin-key').value;
    $('#admin-key').value = '';
    await adminLoad().catch(() => {});
  });
  $('#btn-refresh').addEventListener('click', () => adminLoad().catch(() => {}));
  $('#btn-pairs').addEventListener('click', async () => {
    if (!$('#pairs').hidden) return renderPairs(false);
    const ok = await ask('¿Seguro? Verás quién regala a quién, también tu propio amigo invisible.',
      { yes: 'Mostrar', no: 'Cancelar' });
    if (ok) renderPairs(true);
  });
  $('#btn-reset-one').addEventListener('click', async () => {
    const who = $('#reset-who').value;
    if (!who) return;
    const q = document.createDocumentFragment();
    q.append('¿Borrar el sorteo de ', el('strong', null, who), '? Podrá volver a sacar.');
    if (!(await ask(q, { yes: 'Borrar', no: 'Cancelar' }))) return;
    await adminCall('admin_reset_person', { p_giver: who }).then(adminLoad).catch(() => {});
  });
  $('#btn-reset-all').addEventListener('click', async () => {
    const ok = await ask(`Escribe REINICIAR para borrar todo el sorteo de ${YEAR}.`,
      { yes: 'Borrar todo', no: 'Cancelar', typed: 'REINICIAR' });
    if (ok) await adminCall('admin_reset_round').then(adminLoad).catch(() => {});
  });
  show('admin');
}

// ---------------------------------------------------------------- start

// A saved card is stale once the organizer resets that person or the whole round (e.g. after test draws).
async function dropStaleResult() {
  const r = savedResult();
  if (!r || !familyCode()) return;
  try {
    const people = await rpc('people', { p_family_code: familyCode(), p_year: YEAR });
    if (people.some((p) => p.name === r.giver && !p.has_drawn)) {
      localStorage.removeItem(KEY_RESULT);
      goHome();
    }
  } catch { /* offline: keep the card */ }
}

if (hash.has('admin')) initAdmin();
else { goHome(); dropStaleResult(); }
