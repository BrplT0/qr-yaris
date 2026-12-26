'use strict';

const statusEl = document.getElementById('status');
const pad = document.getElementById('pad');
const buttons = [...document.querySelectorAll('button[data-key]')];
const socket = io();

function loadPlayerId() {
  let id = null;
  try { id = localStorage.getItem('playerId'); } catch { /* gizli mod */ }
  if (!id) {
    // crypto.randomUUID yerel ağda (http) yok.
    id = Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
    try { localStorage.setItem('playerId', id); } catch { /* gizli mod */ }
  }
  return id;
}

const playerId = loadPlayerId();
const input = { gas: false, left: false, right: false, nitro: false };
const pointers = new Map(buttons.map((b) => [b, new Set()]));

function send() {
  // Kopukken gönderme: eski girdiler yeniden bağlanınca oynatılmasın.
  if (socket.connected) socket.emit('input', input);
}

function update(button) {
  const down = pointers.get(button).size > 0;
  button.classList.toggle('down', down);
  const key = button.dataset.key;
  if (input[key] === down) return;
  input[key] = down;
  if (down && navigator.vibrate) navigator.vibrate(15);
  send();
}

function releaseAll() {
  for (const button of buttons) {
    pointers.get(button).clear();
    update(button);
  }
}

for (const button of buttons) {
  button.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (window.matchMedia('(orientation: portrait)').matches) return;
    try { button.setPointerCapture(e.pointerId); } catch { /* işaretçi çoktan kalkmış */ }
    pointers.get(button).add(e.pointerId);
    update(button);
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    button.addEventListener(type, (e) => {
      pointers.get(button).delete(e.pointerId);
      update(button);
    });
  }
}

document.addEventListener('contextmenu', (e) => e.preventDefault());
// Ad kutusu dışında dokunma varsayılanları engellenir.
for (const type of ['touchstart', 'touchmove']) {
  document.addEventListener(type, (e) => { if (e.target.id !== 'nameInput') e.preventDefault(); }, { passive: false });
}
document.addEventListener('visibilitychange', () => { if (document.hidden) releaseAll(); });
window.addEventListener('blur', releaseAll);

socket.on('connect', () => {
  releaseAll();
  socket.emit('player:join', { playerId, name: loadName() });
});

const $ = (id) => document.getElementById(id);
const header = $('top');
const menu = $('menu');
const nameInput = $('nameInput');
let you = null;
let room = { phase: 'lobby', chaos: true, autoGas: false, track: 'oval', tracks: [] };
let wrong = false;

function loadName() {
  try { return localStorage.getItem('name') || ''; } catch { return ''; }
}

function render() {
  const role = you && you.role;
  const driving = role === 'driver';
  const moderator = Boolean(you && you.moderator);
  const lobby = room.phase === 'lobby';
  const over = room.phase === 'finished';

  if (you && you.color) {
    header.style.background = you.color;
    $('name').textContent = (you.moderator ? '👑 ' : '') + you.name;
  }
  pad.hidden = !driving;
  $('gas').hidden = room.autoGas;
  $('reset').hidden = !(driving && (lobby || room.phase === 'racing'));
  const current = room.tracks.find((t) => t.id === room.track);
  $('track').hidden = !(moderator && lobby);
  $('track').textContent = current ? `Pist: ${current.name.split('— ')[1]} ▸` : 'Pist';
  menu.hidden = !(role && role !== 'replaced' && (lobby || (over && moderator)));
  nameInput.hidden = !lobby;
  if (you && document.activeElement !== nameInput) nameInput.value = you.name || '';
  for (const [id, label] of [['chaos', 'Kaos Modu'], ['autoGas', 'Otomatik Gaz']]) {
    $(id).hidden = !(moderator && lobby);
    $(id).textContent = (room[id] ? '[x] ' : '[ ] ') + label;
    $(id).classList.toggle('on', room[id]);
  }
  $('start').hidden = !(moderator && (lobby || over));
  $('start').textContent = over ? 'TEKRAR OYNA' : 'YARIŞI BAŞLAT';
  $('toLobby').hidden = !(moderator && over);

  let status = '';
  if (role === 'replaced') status = 'Kontrol başka sekmeye geçti.';
  else if (role === 'waiting') status = 'Yarış sürüyor, sonraki yarışı bekle…';
  else if (role === 'driver') {
    status = { lobby: moderator ? 'Moderatör sensin' : 'Moderatör başlatacak', countdown: 'Hazır ol…', racing: 'Yarış başladı!', finished: 'Yarış bitti!' }[room.phase];
  }
  const warn = wrong && driving && room.phase === 'racing';
  statusEl.textContent = warn ? '↩ TERS YÖN' : status;
  statusEl.classList.toggle('wrong', warn);
}

// touchstart engellendiği için telefonda 'click' oluşmaz, pointerup kullanılır.
const tap = (id, action) => $(id).addEventListener('pointerup', () => { nameInput.blur(); action(); });
tap('start', () => socket.emit('race:start'));
tap('toLobby', () => socket.emit('race:lobby'));
for (const key of ['chaos', 'autoGas']) tap(key, () => socket.emit('settings', { [key]: !room[key] }));

tap('track', () => {
  const next = room.tracks[(room.tracks.findIndex((t) => t.id === room.track) + 1) % room.tracks.length];
  if (next) socket.emit('settings', { track: next.id });
});
tap('reset', () => socket.emit('reset'));

// Düzen tercihi telefonda saklanır.
let swapped = false;
try { swapped = localStorage.getItem('swap') === '1'; } catch { /* gizli mod */ }
pad.classList.toggle('swap', swapped);
tap('swap', () => {
  releaseAll();
  swapped = !swapped;
  pad.classList.toggle('swap', swapped);
  try { localStorage.setItem('swap', swapped ? '1' : '0'); } catch { /* gizli mod */ }
});

// Dikey tutuşta girdiler sıfırlanır.
const portrait = window.matchMedia('(orientation: portrait)');
portrait.addEventListener('change', releaseAll);

// Android: ilk dokunuşta tam ekran ve yatay kilit (iPhone desteklemez).
let askedFullscreen = false;
document.addEventListener('pointerup', (e) => {
  if (askedFullscreen || e.pointerType === 'mouse' || e.target.id === 'nameInput') return;
  askedFullscreen = true;
  const root = document.documentElement;
  if (!root.requestFullscreen) return;
  root.requestFullscreen()
    .then(() => screen.orientation?.lock?.('landscape'))
    .catch(() => { /* desteklenmiyorsa uyarı ekranı yeter */ });
});

socket.on('vibe', (type) => buzz(navigator, type));

socket.on('hud', (hud) => {
  $('nitro').style.setProperty('--fill', `${Math.round(hud.nitro * 100)}%`);
  $('nitro').classList.toggle('empty', hud.nitro === 0 && !hud.boost);
  $('nitro').classList.toggle('boost', hud.boost);
  if (hud.wrong !== wrong) {
    wrong = hud.wrong;
    if (wrong && navigator.vibrate) navigator.vibrate(80);
    render();
  }
});

nameInput.addEventListener('input', () => {
  const name = nameInput.value.trim();
  if (!name) return;
  try { localStorage.setItem('name', name); } catch { /* gizli mod */ }
  socket.emit('name', name);
});
nameInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') nameInput.blur(); });

socket.on('disconnect', () => {
  releaseAll();
  pad.hidden = true;
  menu.hidden = true;
  statusEl.textContent = 'Bağlantı koptu, yeniden deneniyor…';
});

socket.on('you', (data) => {
  // Girdiler yalnız rol değişince sıfırlanır; ad yazarken tuşlar bırakılmaz.
  if (!you || you.role !== data.role) releaseAll();
  you = { ...you, ...data };
  render();
});

socket.on('room', (data) => {
  if (data.autoGas !== room.autoGas) releaseAll();
  room = data;
  render();
});

setInterval(send, 100);
