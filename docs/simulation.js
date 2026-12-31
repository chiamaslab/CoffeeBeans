"use strict";

// Keep the static page's replay format and draw order in sync with simulation.py.
globalThis.CoffeeBeansSimulation = (() => {
  const MAX_BEANS = 1000;
  const MAX_SEED = Number.MAX_SAFE_INTEGER;
  const WORD_RANGE = 2 ** 32;

  function randomSeed() {
    const [low, high] = crypto.getRandomValues(new Uint32Array(2));
    return (high & 0x1fffff) * WORD_RANGE + low;
  }

  // Python's random.Random seeds MT19937 with the absolute integer's 32-bit
  // words, least significant first. A safe JavaScript integer takes one or two.
  function pythonRandomIndex(seed) {
    const magnitude = Math.abs(seed);
    const words = [magnitude >>> 0];
    if (magnitude >= WORD_RANGE) words.push(Math.floor(magnitude / WORD_RANGE));

    const mt = new Uint32Array(624);
    mt[0] = 19650218;
    function mix(value, multiplier) {
      return Math.imul(value ^ (value >>> 30), multiplier);
    }
    for (let i = 1; i < mt.length; i++) mt[i] = mix(mt[i - 1], 1812433253) + i;

    // The two passes of MT19937's init_by_array wrap at the last state word.
    let index = 1;
    function advance() {
      if (++index === mt.length) {
        mt[0] = mt[mt.length - 1];
        index = 1;
      }
    }
    for (let i = 0; i < mt.length; i++) {
      const j = i % words.length;
      mt[index] = (mt[index] ^ mix(mt[index - 1], 1664525)) + words[j] + j;
      advance();
    }
    for (let i = 1; i < mt.length; i++) {
      mt[index] = (mt[index] ^ mix(mt[index - 1], 1566083941)) - index;
      advance();
    }
    mt[0] = 0x80000000;
    index = mt.length;

    function nextWord() {
      if (index === mt.length) {
        for (let i = 0; i < mt.length; i++) {
          const pair = (mt[i] & 0x80000000) | (mt[(i + 1) % mt.length] & 0x7fffffff);
          mt[i] = mt[(i + 397) % mt.length] ^ (pair >>> 1) ^ (pair & 1 ? 0x9908b0df : 0);
        }
        index = 0;
      }
      let y = mt[index++];
      y ^= y >>> 11;
      y ^= (y << 7) & 0x9d2c5680;
      y ^= (y << 15) & 0xefc60000;
      return y ^ (y >>> 18);
    }

    // Both shuffle and randrange sample the top limit.bit_length() bits,
    // discarding out-of-range values even when limit is a power of two.
    return function randomIndex(limit) {
      const shift = Math.clz32(limit);
      let value;
      do { value = nextWord() >>> shift; } while (value >= limit);
      return value;
    };
  }

  function checkInteger(value, name, min, max) {
    if (!Number.isInteger(value) || value < min || value > max) {
      throw new RangeError(`${name} must be a whole number between ${min.toLocaleString("en-US")} and ${max.toLocaleString("en-US")}.`);
    }
  }

  function simulate(payload) {
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      throw new TypeError("Send a JSON object with black and white bean counts.");
    }
    const keys = Object.keys(payload);
    if (!keys.includes("black") || !keys.includes("white")) {
      throw new TypeError("Both black and white bean counts are required.");
    }
    if (keys.some(key => !["black", "white", "seed"].includes(key))) {
      throw new TypeError("Only black, white, and seed are accepted.");
    }
    const { black, white } = payload;
    checkInteger(black, "Black beans", 0, MAX_BEANS);
    checkInteger(white, "White beans", 0, MAX_BEANS);
    const total = black + white;
    if (total < 1 || total > MAX_BEANS) {
      throw new RangeError("Start with between 1 and 1,000 beans in total.");
    }
    const seed = payload.seed ?? randomSeed();
    checkInteger(seed, "Seed", -MAX_SEED, MAX_SEED);
    const randomIndex = pythonRandomIndex(seed);
    const initial = Array.from({ length: total }, (_, i) => ({
      id: `bean-${i}`, color: i < black ? "black" : "white",
    }));
    for (let i = total - 1; i > 0; i--) {
      const j = randomIndex(i + 1);
      [initial[i], initial[j]] = [initial[j], initial[i]];
    }

    const pool = initial.slice();
    function draw() {
      const i = randomIndex(pool.length);
      const bean = pool[i];
      pool[i] = pool[pool.length - 1];
      pool.pop();
      return bean;
    }

    const events = [];
    let remainingBlack = black;
    for (let step = 1; step < total; step++) {
      const first = draw(), second = draw();
      const color = first.color === second.color ? "white" : "black";
      const added = { id: `bean-${total + step - 1}`, color };
      pool.push(added);
      if (first.color === "black") remainingBlack--;
      if (second.color === "black") remainingBlack--;
      if (color === "black") remainingBlack++;
      events.push({
        step, removed: [first.id, second.id], added,
        black: remainingBlack, white: pool.length - remainingBlack,
      });
    }
    return { seed, initial, events, black, white };
  }

  return { simulate };
})();
