// Turns per-frame face measurements into short, reviewable episodes.
// These are estimates for a teacher to review, never automatic proof of cheating.

const BLENDSHAPE_KEYS = ['eyeLookInLeft','eyeLookInRight','eyeLookOutLeft','eyeLookOutRight','eyeLookDownLeft','eyeLookDownRight','eyeBlinkLeft','eyeBlinkRight','jawOpen'];

// Eye direction and mouth opening from MediaPipe face blendshape scores (0–1).
export function readBlendshapes(categories) {
  const score = Object.fromEntries(BLENDSHAPE_KEYS.map(key => [key, 0]));
  for (const item of categories || []) if (item && item.categoryName in score) score[item.categoryName] = Number(item.score) || 0;
  const blinking = (score.eyeBlinkLeft + score.eyeBlinkRight) / 2 > 0.5;
  return {
    // Positive: eyes turned towards the student's left; negative: right.
    gazeX: blinking ? 0 : ((score.eyeLookOutLeft + score.eyeLookInRight) - (score.eyeLookInLeft + score.eyeLookOutRight)) / 2,
    gazeDown: blinking ? 0 : (score.eyeLookDownLeft + score.eyeLookDownRight) / 2,
    jawOpen: score.jawOpen,
  };
}

// Width of the first face as a share of the frame, from normalized landmarks.
export function faceWidth(landmarks) {
  if (!landmarks?.length) return null;
  let min = 1, max = 0;
  for (const point of landmarks) { if (point.x < min) min = point.x; if (point.x > max) max = point.x; }
  return Math.max(0, max - min);
}

export const SIGNAL_RULES = {
  multiple: { minSeconds: 1.5 },
  absent: { minSeconds: 3 },
  direction: { minSeconds: 3 },
  gaze: { minSeconds: 2.5 },
  talking: { minSeconds: 4 },
  distance: { minSeconds: 5 },
};

export function createSignalTracker({ turnDegrees = 22, pitchDegrees = 25, gazeSideways = 0.5, gazeDown = 0.65, minFaceWidth = 0.12, talkWindowMs = 4000, flushAfterMs = 30000 } = {}) {
  const open = new Map();
  let mouth = [];
  function talking(sample, now) {
    if (!Number.isFinite(sample.jawOpen)) { mouth = []; return false; }
    mouth.push([now, sample.jawOpen]);
    mouth = mouth.filter(([at]) => now - at <= talkWindowMs);
    if (mouth.length < 4) return false;
    const values = mouth.map(([, value]) => value), mean = values.reduce((a, b) => a + b, 0) / values.length;
    const spread = Math.max(...values) - Math.min(...values), deviation = Math.sqrt(values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length);
    // Repeated opening and closing, not one yawn or a constantly open mouth.
    return spread > 0.25 && deviation > 0.08;
  }
  function current(sample, now) {
    const active = new Set();
    if (sample.count === 0) { active.add('absent'); mouth = []; return active; }
    if (sample.count > 1) { active.add('multiple'); return active; }
    const turned = Number.isFinite(sample.yaw) && Number.isFinite(sample.pitch) && (Math.abs(sample.yaw) > turnDegrees || Math.abs(sample.pitch) > pitchDegrees);
    if (turned) active.add('direction');
    else if (Math.abs(sample.gazeX || 0) > gazeSideways || (sample.gazeDown || 0) > gazeDown) active.add('gaze');
    if (Number.isFinite(sample.faceWidth) && sample.faceWidth < minFaceWidth) active.add('distance');
    if (talking(sample, now)) active.add('talking');
    return active;
  }
  function close(signal, now, episodes) {
    const started = open.get(signal); open.delete(signal);
    const seconds = (now - started) / 1000;
    if (seconds >= SIGNAL_RULES[signal].minSeconds) episodes.push({ signal, seconds: Math.round(seconds) });
  }
  return {
    // Returns finished episodes; long episodes are reported every 30 seconds.
    update(sample, now) {
      const active = current(sample, now), episodes = [];
      for (const signal of [...open.keys()]) if (!active.has(signal)) close(signal, now, episodes);
      for (const signal of active) {
        if (!open.has(signal)) open.set(signal, now);
        else if (now - open.get(signal) >= flushAfterMs) { close(signal, now, episodes); open.set(signal, now); }
      }
      return episodes;
    },
    active: () => [...open.keys()],
    flush(now) { const episodes = []; for (const signal of [...open.keys()]) close(signal, now, episodes); mouth = []; return episodes; },
    reset() { open.clear(); mouth = []; },
  };
}
