'use strict';

const VIBE_MS = { hit: 45, nitro: 130 };

// iPhone Safari'de navigator.vibrate yoktur: sessizce geçilir.
function buzz(nav, type) {
  if (typeof nav.vibrate !== 'function' || !VIBE_MS[type]) return false;
  nav.vibrate(VIBE_MS[type]);
  return true;
}
