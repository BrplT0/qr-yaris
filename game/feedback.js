'use strict';

const HIT_COOLDOWN_MS = 400;

const createFeedback = () => ({ nitroHeld: false, hitWait: 0 });

// Bir adımın olayları: her çarpışma ve her nitro basışı için bir kez.
function feedback(state, { wallHit, carHit, nitroPressed, boost }, ms) {
  const events = [];
  state.hitWait = Math.max(0, state.hitWait - ms);
  if ((wallHit || carHit) && state.hitWait === 0) {
    events.push(wallHit ? 'wall' : 'car');
    state.hitWait = HIT_COOLDOWN_MS;
  }
  // Depo boşken basılı tutup driftle damla damla dolması yeni olay saymaz.
  if (!nitroPressed) state.nitroHeld = false;
  else if (boost && !state.nitroHeld) {
    events.push('nitro');
    state.nitroHeld = true;
  }
  return events;
}

module.exports = { HIT_COOLDOWN_MS, createFeedback, feedback };
