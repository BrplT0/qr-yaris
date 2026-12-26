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
document.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
document.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
document.addEventListener('visibilitychange', () => { if (document.hidden) releaseAll(); });
window.addEventListener('blur', releaseAll);

socket.on('connect', () => {
  releaseAll();
  socket.emit('player:join', { playerId });
});

socket.on('disconnect', () => {
  releaseAll();
  pad.hidden = true;
  startButton.hidden = true;
  statusEl.textContent = 'Bağlantı koptu, yeniden deneniyor…';
});

const MESSAGES = {
  driver: 'Sürüş sende!',
  waiting: 'Araba dolu, sıranı bekle…',
  replaced: 'Kontrol başka sekmeye geçti.',
};

const startButton = document.getElementById('start');
let myRole = null;
let phase = 'lobby';

const PHASES = { countdown: 'Hazır ol…', racing: 'Yarış başladı!', finished: 'Yarış bitti!' };

function render() {
  const driving = myRole === 'driver';
  pad.hidden = !driving;
  startButton.hidden = !driving || (phase !== 'lobby' && phase !== 'finished');
  startButton.textContent = phase === 'finished' ? 'TEKRAR OYNA' : 'YARIŞI BAŞLAT';
  statusEl.textContent = (driving && PHASES[phase]) || MESSAGES[myRole] || '';
}

// touchstart engellendiği için telefonda 'click' oluşmaz, pointerup kullanılır.
startButton.addEventListener('pointerup', () => socket.emit('race:start'));

socket.on('role', ({ role }) => {
  releaseAll();
  myRole = role;
  render();
});

socket.on('race', (race) => {
  phase = race.phase;
  render();
});

setInterval(send, 100);
