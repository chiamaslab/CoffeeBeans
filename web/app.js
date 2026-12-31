"use strict";

const $ = (id) => document.getElementById(id);
const canvas = $("bean-canvas");
const ctx = canvas.getContext("2d");
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const state = {
  plan: null, beans: new Map(), index: 0, phase: null, playing: false,
  speed: 2, frame: null, lastTime: null, loading: false, width: 0, height: 0,
  beforePositions: new Map(), positions: new Map(),
};

function hash(text) {
  let value = 2166136261;
  for (const char of text) value = Math.imul(value ^ char.charCodeAt(0), 16777619);
  return (value >>> 0) / 4294967296;
}

function layout() {
  const count = state.beans.size;
  if (!count || !state.width) return new Map();
  const usableWidth = state.width - 44;
  const usableHeight = state.height - 42;
  const cols = Math.max(1, Math.ceil(Math.sqrt(count * usableWidth / usableHeight)));
  const rows = Math.ceil(count / cols);
  const spacing = Math.min(76, usableWidth / cols, usableHeight / rows);
  const radius = Math.min(23, spacing * .32);
  const points = new Map();
  let index = 0;
  for (const bean of state.beans.values()) {
    const row = Math.floor(index / cols);
    const itemsInRow = Math.min(cols, count - row * cols);
    const x = state.width / 2 + (index % cols - (itemsInRow - 1) / 2) * spacing;
    const y = state.height / 2 + (row - (rows - 1) / 2) * spacing;
    points.set(bean.id, { x, y, radius, angle: (hash(bean.id) - .5) * 1.35 });
    index++;
  }
  return points;
}

function beanMark(bean, point, selected = false, alpha = 1, scale = 1) {
  if (!point) return;
  const { x, y, radius, angle } = point;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(scale, scale);
  if (selected) {
    ctx.beginPath();
    ctx.ellipse(0, 0, radius * .77 + 5, radius + 5, 0, 0, Math.PI * 2);
    ctx.fillStyle = "#8ce3c721";
    ctx.fill();
    ctx.strokeStyle = "#8ce3c7";
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.ellipse(0, 0, radius * .69, radius, 0, 0, Math.PI * 2);
  ctx.fillStyle = bean.color === "white" ? "#f5f2e6" : "#0b1110";
  ctx.fill();
  ctx.strokeStyle = bean.color === "white" ? "#fffcf5" : "#829086";
  ctx.lineWidth = Math.max(.7, radius * .043);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(radius * .07, -radius * .77);
  ctx.bezierCurveTo(-radius * .36, -radius * .2, radius * .36, radius * .1, -radius * .07, radius * .78);
  ctx.strokeStyle = bean.color === "white" ? "#b6b8a6" : "#617468";
  ctx.lineWidth = Math.max(.6, radius * .065);
  ctx.stroke();
  ctx.restore();
}

function render() {
  ctx.clearRect(0, 0, state.width, state.height);
  // A quiet coordinate field makes the changing arrangement easy to follow.
  ctx.fillStyle = "#ffffff09";
  for (let x = 17; x < state.width; x += 26) {
    for (let y = 10; y < state.height; y += 26) {
      ctx.beginPath(); ctx.arc(x, y, .7, 0, Math.PI * 2); ctx.fill();
    }
  }
  const phase = state.phase;
  const movement = phase && phase.applied && !reducedMotion.matches
    ? Math.min(1, Math.max(0, (phase.elapsed - .64) / .36)) : 1;
  const ease = 1 - Math.pow(1 - movement, 3);
  for (const bean of state.beans.values()) {
    let point = state.positions.get(bean.id);
    if (!point) continue;
    const previous = state.beforePositions.get(bean.id);
    if (previous && movement < 1) {
      point = { ...point, x: previous.x + (point.x - previous.x) * ease,
        y: previous.y + (point.y - previous.y) * ease,
        radius: previous.radius + (point.radius - previous.radius) * ease };
    }
    const picked = phase && !phase.applied && phase.event.removed.includes(bean.id);
    const added = phase && phase.applied && bean.id === phase.event.added.id;
    beanMark(bean, point, picked || added, 1, added && !reducedMotion.matches ? .7 + .3 * ease : 1);
  }
}

function resize() {
  const bounds = $("canvas-wrap").getBoundingClientRect();
  state.width = bounds.width;
  state.height = bounds.height;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(bounds.width * dpr);
  canvas.height = Math.round(bounds.height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  state.positions = layout();
  state.beforePositions = new Map(state.positions);
  render();
}

function slot(id, color) { $(id).className = `bean-slot ${color || "empty"}`; }

function showDraw(phase) {
  const { event, picked, applied } = phase;
  $("draw-eyebrow").textContent = `Draw ${event.step}`;
  slot("draw-first", picked[0].color);
  slot("draw-second", picked[1].color);
  slot("draw-result", applied ? event.added.color : null);
  $("draw-title").textContent = applied
    ? `One ${event.added.color} bean goes back.` : "Two beans come out…";
  $("draw-description").textContent = applied
    ? `${picked[0].color === picked[1].color ? "Same color" : "Different colors"}. ${event.black + event.white} ${event.black + event.white === 1 ? "bean remains" : "beans remain"}.`
    : `Selected: ${picked[0].color} + ${picked[1].color}.`;
}

function updateCounts() {
  const prior = state.plan && state.index ? state.plan.events[state.index - 1] : state.plan;
  const black = prior ? prior.black : 0;
  const white = prior ? prior.white : 0;
  $("black-count").textContent = black;
  $("white-count").textContent = white;
  $("remaining-count").textContent = black + white;
  $("remaining-label").textContent = black + white === 1 ? "bean remaining" : "beans remaining";
  const total = state.plan ? state.plan.events.length : 0;
  $("draw-counter").textContent = `Draw ${state.index} of ${total}`;
  $("progress-fill").style.width = `${total ? state.index / total * 100 : 100}%`;
  $("progress").setAttribute("aria-valuemax", total || 1);
  $("progress").setAttribute("aria-valuenow", total ? state.index : 1);
  canvas.setAttribute("aria-label", `Inside the can: ${black} black beans and ${white} white beans. ${state.index} draws completed.`);
}

function updateControls() {
  const complete = !!state.plan && state.index === state.plan.events.length && !state.phase;
  const unavailable = !state.plan || state.loading;
  const active = state.playing || !!state.phase?.single;
  $("play-button").disabled = unavailable || complete;
  $("step-button").disabled = unavailable || complete || active;
  $("reset-button").disabled = unavailable || (!state.index && !state.phase);
  $("fill-button").disabled = state.loading;
  $("play-label").textContent = complete ? "Complete" : active ? "Pause" : state.index || state.phase ? "Resume" : "Run experiment";
  $("play-icon").textContent = active ? "Ⅱ" : "▶";
  $("status").textContent = state.loading ? "Loading" : !state.plan ? "Unavailable" : complete ? "Complete"
    : state.playing ? "Running" : state.phase && state.phase.single ? "One step" : state.index || state.phase ? "Paused" : "Ready";
  $("status").classList.toggle("running", state.playing);
}

function announce(message) { $("announcement").textContent = message; }

function stopFrames() {
  if (state.frame !== null) cancelAnimationFrame(state.frame);
  state.frame = null;
  state.lastTime = null;
}

function pause() {
  state.playing = false;
  if (state.phase) state.phase.single = false;
  stopFrames();
  updateControls();
  announce(`Paused after ${state.index} draws.`);
}

function beginStep(single = false) {
  const event = state.plan.events[state.index];
  if (!event) return;
  state.phase = { event, picked: event.removed.map((id) => state.beans.get(id)), elapsed: 0, applied: false, single };
  showDraw(state.phase);
  updateControls();
}

function applyStep() {
  const phase = state.phase;
  state.beforePositions = new Map(state.positions);
  for (const id of phase.event.removed) state.beans.delete(id);
  state.beans.set(phase.event.added.id, phase.event.added);
  state.positions = layout();
  const removedPoints = phase.event.removed.map((id) => state.beforePositions.get(id));
  if (removedPoints.every(Boolean)) {
    state.beforePositions.set(phase.event.added.id, {
      ...state.positions.get(phase.event.added.id),
      x: (removedPoints[0].x + removedPoints[1].x) / 2,
      y: (removedPoints[0].y + removedPoints[1].y) / 2,
    });
  }
  phase.applied = true;
  state.index++;
  showDraw(phase);
  updateCounts();
}

function finishStep() {
  const single = state.phase.single;
  state.phase = null;
  const complete = state.index >= state.plan.events.length;
  if (complete) {
    state.playing = false;
    $("draw-eyebrow").textContent = "Experiment complete";
    $("draw-title").textContent = "One bean left.";
    $("draw-description").textContent = "Try another starting point, or reset to replay these draws.";
    announce(`Experiment complete after ${state.index} draws. ${$("bean-canvas").getAttribute("aria-label")}`);
  } else if (single) {
    announce(`Draw ${state.index} complete. ${$("bean-canvas").getAttribute("aria-label")}`);
  }
  updateControls();
  return !single && !complete && state.playing;
}

function tick(time) {
  state.frame = null;
  if (state.lastTime === null) state.lastTime = time;
  let remaining = Math.min((time - state.lastTime) / 1000, .25) * state.speed;
  state.lastTime = time;
  if (!state.phase && state.playing) beginStep();
  while (state.phase) {
    const phase = state.phase;
    const advance = Math.min(remaining, 1 - phase.elapsed);
    phase.elapsed += advance;
    remaining -= advance;
    if (!phase.applied && phase.elapsed >= .64) applyStep();
    if (phase.elapsed < 1) break;
    if (!finishStep()) break;
    beginStep();
    if (remaining <= 0) break;
  }
  render();
  if (state.playing || state.phase?.single) state.frame = requestAnimationFrame(tick);
  else state.lastTime = null;
}

function startFrames() {
  if (state.frame === null) { state.lastTime = null; state.frame = requestAnimationFrame(tick); }
}

function reset() {
  stopFrames();
  state.playing = false;
  state.phase = null;
  state.index = 0;
  state.beans = new Map(state.plan.initial.map((bean) => [bean.id, bean]));
  state.positions = layout();
  state.beforePositions = new Map(state.positions);
  $("draw-eyebrow").textContent = "The next move";
  $("draw-title").textContent = state.beans.size === 1 ? "Already one bean." : "Ready when you are.";
  $("draw-description").textContent = state.beans.size === 1 ? "Add more beans to watch the draws." : "Start the experiment or take it one step at a time.";
  ["draw-first", "draw-second", "draw-result"].forEach((id) => slot(id, null));
  $("seed-display").textContent = `Seed ${state.plan.seed}`;
  updateCounts(); updateControls(); render();
}

async function fillCan(event) {
  if (event) event.preventDefault();
  if (state.loading) return;
  const error = $("setup-error");
  error.hidden = true;
  const blackRaw = $("black-input").value.trim();
  const whiteRaw = $("white-input").value.trim();
  const black = Number(blackRaw);
  const white = Number(whiteRaw);
  const seedRaw = $("seed-input").value.trim();
  const seed = seedRaw === "" ? null : Number(seedRaw);
  if (!blackRaw || !whiteRaw || !Number.isInteger(black) || !Number.isInteger(white) || black < 0 || white < 0 || black + white < 1 || black + white > 1000) {
    error.textContent = "Enter whole numbers, with 1–1,000 beans in total.";
    error.hidden = false; return;
  }
  if ($("seed-input").validity.badInput || (seed !== null && !Number.isSafeInteger(seed))) {
    error.textContent = "Enter a whole-number seed between −9,007,199,254,740,991 and 9,007,199,254,740,991, or leave it blank.";
    error.hidden = false; return;
  }
  pause();
  state.loading = true;
  $("loading").hidden = false;
  updateControls();
  try {
    const response = await fetch("/api/simulate", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ black, white, seed }),
      signal: AbortSignal.timeout(10000),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "The can could not be filled.");
    state.plan = result;
    state.loading = false;
    reset();
    announce(`Can filled with ${black} black beans and ${white} white beans.`);
  } catch (err) {
    error.textContent = err instanceof TypeError || err.name === "TimeoutError"
      ? "Cannot reach the simulation. Make sure the Python app is running, then try Fill can again." : err.message;
    error.hidden = false;
  } finally {
    state.loading = false;
    $("loading").hidden = true;
    updateControls();
  }
}

function setSpeed(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return;
  state.speed = Math.round(Math.min(30, Math.max(.25, number)) * 100) / 100;
  $("speed-number").value = state.speed;
  $("speed-range").value = Math.log(state.speed / .25) / Math.log(120) * 100;
  $("speed-range").setAttribute("aria-valuetext", `${state.speed} hertz`);
}

$("setup-form").addEventListener("submit", fillCan);
$("play-button").addEventListener("click", () => {
  if (state.playing || state.phase?.single) pause();
  else {
    state.playing = true;
    if (state.phase) state.phase.single = false;
    updateControls(); startFrames(); announce("Experiment running.");
  }
});
$("step-button").addEventListener("click", () => {
  if (state.phase && !state.playing) {
    state.phase.single = true;
    updateControls(); startFrames();
  } else if (state.plan && state.index < state.plan.events.length) {
    beginStep(true); startFrames();
  }
});
$("reset-button").addEventListener("click", () => { reset(); announce("Experiment reset to its starting beans."); });
$("speed-range").addEventListener("input", (event) => setSpeed(.25 * Math.pow(120, Number(event.target.value) / 100)));
$("speed-number").addEventListener("change", (event) => setSpeed(event.target.value));
document.addEventListener("visibilitychange", () => {
  if (document.hidden && (state.playing || state.phase)) pause();
});
new ResizeObserver(resize).observe($("canvas-wrap"));
reducedMotion.addEventListener("change", render);
setSpeed(2);
resize();
fillCan();
