/*
 * Perpetuals Finance case page. No dependencies. Each part starts only if its markup is on the page.
 * The distance figures follow the demo's rule: they round toward danger, never away from it.
 */
(() => {
  "use strict";

  /** Markets of the module: price in thousandths of a dollar and leverage limit, as the demo's saved prices of 22 December 2026. */
  const MARKETS = { SOL: { mills: 57332, max: 20 }, BTC: { mills: 45284000, max: 40 } };
  /** Said aloud. No state is called safe: with no warning the app says so and shows no word. */
  const WORD = { safe: "No warning", caution: "Caution", danger: "Danger" };
  /** Shown. Caution always carries its cause, as in the app; with no warning the line stays, empty. */
  const LABEL = { ...WORD, safe: "\u00a0", caution: "Caution · under 5%" };
  /** Width and weight of the figure in each state, as in the app. */
  const AXES = { safe: [125, 400], caution: [106, 520], danger: [88, 680] };

  /**
   * The move that liquidates a new long at leverage L, as [top, bottom]. Maintenance is half the initial margin at
   * the market's limit M, 1 / 2M, so the move is (1/L − 1/2M) / (1 − 1/2M). Kept as whole numbers,
   * (2M − L) / L(2M − 1), so no reading depends on floating point.
   */
  const move = (market, leverage) => {
    const twice = 2 * MARKETS[market].max;
    return [twice - leverage, leverage * (twice - 1)];
  };

  /** Share of the room that is left. 20% of price opens it whole. */
  const share = (market, leverage) => {
    const [top, bottom] = move(market, leverage);
    return Math.min(1, (5 * top) / bottom);
  };

  /** Everything the page says about a new long at one leverage. */
  function reading(market, leverage) {
    const [top, bottom] = move(market, leverage);
    const tenths = Math.floor((1000 * top) / bottom);
    const distance = tenths === 1000 ? "100" : tenths >= 10 ? (tenths / 10).toFixed(1) : (Math.floor((10000 * top) / bottom) / 100).toFixed(2);
    const state = 50 * top < bottom ? "danger" : 20 * top < bottom ? "caution" : "safe";
    // Rounded up, toward the price, as in the demo.
    const cents = Math.ceil((MARKETS[market].mills * (bottom - top)) / (10 * bottom));
    const liquidation = `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    return {
      distance: `${distance}%`,
      state,
      liquidation,
      room: share(market, leverage),
      text: `${leverage}X. Liquidation price ${liquidation}, ${distance}% below. ${WORD[state]}.`,
    };
  }

  /**
   * The open SOL long of the demo: $70 at 5X, entry $55.92. Prices in cents. A line rests on round returns, 5% of the
   * margin apart, which at 5X is 1% of the entry. A stop past the entry keeps part of the gain.
   */
  const TRADE = { entry: 5592, mark: 57.332, floor: 45.88307692, margin: 70, size: 350 };
  const EXITS = {
    takeProfit: { name: "Take profit", low: 3, high: 20 },
    stopLoss: { name: "Stop loss", low: -17, high: 2 },
  };
  const signed = (value, before, after) => `${Number(value) > 0 ? "+" : Number(value) < 0 ? "−" : ""}${before}${value.replace("-", "")}${after}`;

  /** What a line says on one of its steps: the price it rounds to, and the return and the result at that price. */
  function exit(step) {
    const cents = Math.round((TRADE.entry * (100 + step)) / 100);
    const move = (cents - TRADE.entry) / TRADE.entry;
    const share = (move * TRADE.size) / TRADE.margin;
    return {
      share,
      price: `$${(cents / 100).toFixed(2)}`,
      ret: signed((share * 100).toFixed(2), "", "%"),
      result: signed((move * TRADE.size).toFixed(2), "$", ""),
    };
  }

  /** The nearest step a line may rest on, and why it goes no further. A take profit past the scale is typed. */
  function rest(side, wanted) {
    const { low, high } = EXITS[side];
    const step = Math.min(high, Math.max(low, wanted));
    if (wanted === step || (side === "takeProfit" && wanted > step)) return { step, why: "" };
    if (side === "takeProfit") return { step, why: "Set it above the current price, $57.33." };
    return { step, why: wanted < step ? "Set it above $45.89, where it is liquidated." : "Set it below the current price, $57.33." };
  }

  if (typeof module !== "undefined") module.exports = { reading, MARKETS, exit, rest, EXITS };
  if (typeof document === "undefined") return;

  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  const clamp = (x, low, high) => Math.min(high, Math.max(low, x));

  /** Sets the figure, its state and the label together. There is only ever one figure: its own step shows the change. */
  function show(root, { distance, state }) {
    root.querySelector("[data-figure]").textContent = distance;
    root.querySelector("[data-word]").textContent = LABEL[state];
    root.dataset.state = state;
  }

  /**
   * The leverage ruler hangs from the room, and its needle is the handle of the room's edge. More leverage lies to
   * the left, toward liquidation, so pulling the needle left closes the room. The ticks, one for each 1X, are evenly
   * spaced and fill the width at every step of both markets. Same detents, spring and fling as the demo's ruler.
   */
  function ruler(root) {
    const surface = root.querySelector("[data-pull]");
    const slider = root.querySelector("[data-slider]");
    /** The first pull is the page's own, so the reader sees that the glass moves. Any touch ends it. */
    let shows = [];
    let taken = false;
    const take = () => {
      taken = true;
      shows.forEach(clearTimeout);
      shows = [];
    };
    const ticks = root.querySelector("[data-ticks]");
    const needle = root.querySelector("[data-needle]");
    const box = root.querySelector("[data-value-box]");
    const light = root.querySelector(".pf-light");
    const reader = root.querySelector(".pf-reading");
    const price = root.querySelector("[data-price]");
    const switcher = root.querySelector("[data-markets]");
    /** The least travel for one step. From about 28X on a phone a step costs this much, so one pull reaches Danger. */
    const LEAST_TRAVEL = 2.2;
    /** The travel a change of state holds for, so the eye sees the type step before the figure moves on. */
    const GATE_TRAVEL = 10;
    const FASTEST = 120;
    /** The market the page opens on is the one its markup has pressed. */
    let market = switcher.querySelector('[aria-pressed="true"]').dataset.market;
    let gates = [];
    let leverage = 5;
    let position = 5;
    let target = 5;
    let velocity = 0;
    let response = 0.35;
    let frame = 0;
    let last = 0;
    let rolled = 0;
    let held = 0;
    let drag = null;
    let bars = [];
    let width = 0;
    let edge = 0;
    let unit = 36;
    let grow = 1;

    /** The room's right edge at any leverage: 20% of price is the width of the text column. */
    const reach = (at) => edge + (width - 2 * edge) * share(market, at);

    function measure() {
      width = slider.clientWidth;
      edge = parseFloat(getComputedStyle(reader).paddingLeft);
      grow = parseFloat(getComputedStyle(root).getPropertyValue("--grow"));
      // From 5X, the fifteen steps to SOL's limit fill the light, so there is always a tick at its far edge.
      unit = Math.max(36, (reach(5) - edge) / 15);
      paint();
    }

    function build() {
      const { max } = MARKETS[market];
      const state = (at) => reading(market, at).state;
      gates = Array.from({ length: max - 1 }, (_, index) => index + 1.5).filter((at) => state(at - 0.5) !== state(at + 0.5));
      bars = Array.from({ length: max }, (_, index) => {
        const line = document.createElement("b");
        const label = document.createElement("u");
        label.textContent = String(index + 1);
        return { line, label };
      });
      ticks.replaceChildren(...bars.flatMap(({ line, label }) => [line, label]));
      slider.setAttribute("aria-valuemax", String(max));
    }

    function paint() {
      const handle = reach(position);
      const swell = 2.6 * unit;
      light.style.clipPath = `inset(0 ${(width - handle).toFixed(2)}px 0 0)`;
      needle.style.transform = `translateX(${handle.toFixed(2)}px)`;
      root.dispatchEvent(new CustomEvent("pf:room", { detail: { wall: handle, share: share(market, position) } }));
      const half = box.offsetWidth / 2;
      box.style.transform = `translateX(${clamp(handle, half + 4, width - half - 4).toFixed(2)}px)`;
      bars.forEach(({ line, label }, index) => {
        const offset = (position - index - 1) * unit;
        const x = handle + offset;
        const hidden = x < -unit || x > width + unit;
        line.hidden = label.hidden = hidden;
        if (hidden) return;
        const near = Math.abs(offset);
        const lens = reduce.matches || near >= swell ? 0 : Math.cos((Math.PI * offset) / (2 * swell)) ** 2;
        const height = (44 + 14 * lens) * grow;
        const clear = clamp((near - unit * 0.35) / (unit * 0.55), 0, 1);
        line.style.transform = `translateX(${x.toFixed(2)}px) scaleY(${(height / (58 * grow)).toFixed(4)})`;
        line.style.opacity = (clear * (0.64 + 0.08 * lens)).toFixed(3);
        label.style.transform = `translate(${x.toFixed(2)}px, ${(height + 6).toFixed(1)}px)`;
        label.style.opacity = (clear * (0.72 + 0.28 * lens)).toFixed(3);
      });
    }

    function announce(rolls) {
      const now = reading(market, leverage);
      show(root, now);
      document.dispatchEvent(new CustomEvent("pf:left", { detail: { ...now, leverage, market } }));
      price.textContent = now.liquidation;
      slider.setAttribute("aria-valuenow", String(leverage));
      slider.setAttribute("aria-valuetext", now.text);
      const next = Object.assign(document.createElement("span"), { textContent: `${leverage}X` });
      next.dataset.value = "";
      if (rolls) next.dataset.roll = rolls;
      box.replaceChildren(next);
    }

    function settle() {
      const now = clamp(Math.round(position), 1, MARKETS[market].max);
      if (now === leverage) return;
      const time = performance.now();
      const rolls = time - rolled > 120 && !reduce.matches ? (now > leverage ? "up" : "down") : "";
      rolled = time;
      leverage = now;
      announce(rolls);
    }

    function tick(time) {
      const elapsed = Math.min(48, time - last);
      last = time;
      const w = (2 * Math.PI) / response;
      for (let done = 0; done < elapsed; done += 4) {
        const dt = Math.min(4, elapsed - done) / 1000;
        velocity += (-w * w * (position - target) - 2 * w * velocity) * dt;
        position = Math.max(1, position + velocity * dt);
      }
      const rest = Math.abs(position - target) < 0.002 && Math.abs(velocity) < 0.02;
      if (rest) {
        position = target;
        velocity = 0;
      }
      settle();
      paint();
      frame = rest || drag ? 0 : requestAnimationFrame(tick);
    }

    function go(to, seconds = 0.35) {
      target = clamp(to, 1, MARKETS[market].max);
      response = seconds;
      if (reduce.matches) {
        position = target;
        velocity = 0;
        settle();
        paint();
      } else if (!frame) {
        last = performance.now();
        frame = requestAnimationFrame(tick);
      }
    }

    function halt() {
      cancelAnimationFrame(frame);
      frame = 0;
      velocity = 0;
    }

    /** The needle stays under the finger, except for the short hold where the state changes. */
    function pull(distance) {
      const parts = Math.ceil(Math.abs(distance) / 2);
      for (let part = 0; part < parts; part += 1) {
        const step = distance / parts;
        if (held > 0) {
          held -= Math.abs(step);
          continue;
        }
        const from = position;
        const travel = share(market, position) < 1 ? Math.max(LEAST_TRAVEL, reach(position - 0.5) - reach(position + 0.5)) : 40;
        position = clamp(position - step / travel, 1, MARKETS[market].max);
        const gate = gates.find((at) => (from - at) * (position - at) < 0);
        if (gate) {
          position = gate + Math.sign(position - from) * 0.02;
          held = GATE_TRAVEL;
        }
      }
    }

    function release(event) {
      if (!drag) return;
      const { samples, moved, onTicks } = drag;
      const first = samples[0];
      const final = samples[samples.length - 1];
      drag = null;
      if (moved < 6) {
        // A click or a tap: the ruler goes to the tick that was under it.
        const at = event.clientX - slider.getBoundingClientRect().left;
        return go(onTicks && event.type === "pointerup" ? Math.round(position + (reach(position) - at) / unit) : leverage, 0.6);
      }
      if (event.type === "pointerup" && final.time > first.time && event.timeStamp - final.time <= 80) {
        velocity = clamp((final.at - first.at) / ((final.time - first.time) / 1000), -FASTEST, FASTEST);
      }
      go(Math.round(position + velocity * 0.325));
    }

    slider.setAttribute("role", "slider");
    slider.setAttribute("aria-label", "Leverage");
    slider.setAttribute("aria-valuemin", "1");
    slider.tabIndex = 0;
    surface.addEventListener("pointerdown", (event) => {
      take();
      if (event.button !== 0 || event.target.closest("[data-markets]")) return;
      halt();
      held = 0;
      surface.setPointerCapture(event.pointerId);
      const onTicks = slider.contains(event.target) && !event.target.closest("[data-needle]");
      drag = { x: event.clientX, moved: 0, onTicks, samples: [{ at: position, time: event.timeStamp }] };
    });
    surface.addEventListener("pointermove", (event) => {
      if (!drag) return;
      const distance = event.clientX - drag.x;
      drag.x = event.clientX;
      drag.moved += Math.abs(distance);
      pull(distance);
      drag.samples.push({ at: position, time: event.timeStamp });
      while (drag.samples.length > 2 && event.timeStamp - drag.samples[0].time > 90) drag.samples.shift();
      settle();
      paint();
    });
    surface.addEventListener("pointerup", release);
    surface.addEventListener("pointercancel", release);
    // Left and right follow the needle on screen, as a right to left range does; up and down follow the value.
    slider.addEventListener("focus", take);
    slider.addEventListener("keydown", (event) => {
      take();
      const from = frame ? target : leverage;
      const steps = { ArrowLeft: 1, ArrowUp: 1, ArrowRight: -1, ArrowDown: -1, PageUp: 5, PageDown: -5 };
      if (event.key in steps) go(from + steps[event.key]);
      else if (event.key === "Home") go(1, 0.45);
      else if (event.key === "End") go(MARKETS[market].max, 0.45);
      else return;
      event.preventDefault();
    });

    switcher.hidden = false;
    switcher.addEventListener("click", (event) => {
      const button = event.target.closest("[data-market]");
      if (!button || button.dataset.market === market) return;
      take();
      halt();
      market = button.dataset.market;
      for (const each of switcher.children) each.setAttribute("aria-pressed", String(each === button));
      leverage = position = target = Math.min(leverage, MARKETS[market].max);
      build();
      announce("");
      paint();
    });

    build();
    announce("");
    measure();
    if (!reduce.matches) {
      // Once most of the ruler is in view, the glass pulls itself a single time, unless somebody has taken it by then.
      const seen = new IntersectionObserver(([entry]) => {
        if (!entry.isIntersecting) return;
        seen.disconnect();
        if (taken) return;
        shows = [[1200, 16], [2600, 5]].map(([wait, to]) => setTimeout(() => {
          if (!document.documentElement.classList.contains("slow-beam")) go(to, 1.3);
        }, wait));
      }, { threshold: 0.6 });
      seen.observe(surface);
    }
    new ResizeObserver(() => {
      if (slider.clientWidth !== width) measure();
    }).observe(slider);
  }

  /**
   * The Leverage sheet of the app, live. It has the app's ruler: 36px a step, the same lens, fling and spring. Until
   * somebody takes it, it pulls itself up and down while it is in view. The first touch, click or key hands it over.
   */
  function dial(root) {
    const STEP = 36;
    const LENS = 2.6 * STEP;
    const market = root.dataset.dial;
    const { max } = MARKETS[market];
    // The tour ends on the most the market allows, so it differs with the market.
    const TOUR = max > 20 ? [[10, 1500], [22, 1700], [40, 2200], [22, 1300], [5, 2400]] : [[10, 1500], [15, 1700], [20, 2200], [12, 1300], [5, 2400]];
    const section = root.closest("section");
    const slider = root.querySelector("[data-slider]");
    const ticks = root.querySelector("[data-ticks]");
    const finger = root.querySelector("[data-finger]");
    const value = root.querySelector("[data-value-box]");
    const size = root.querySelector("[data-size]");
    const price = root.querySelector("[data-price]");
    const toggle = root.querySelector("[data-auto]");
    const chips = [...root.querySelectorAll("[data-to]")];
    const bars = Array.from({ length: max }, (_, index) => {
      const line = document.createElement("b");
      const label = document.createElement("u");
      label.textContent = String(index + 1);
      return { line, label };
    });
    let leverage = 5;
    let position = 5;
    let target = 5;
    let velocity = 0;
    let response = 0.35;
    let frame = 0;
    let last = 0;
    let rolled = 0;
    let width = 0;
    let drag = null;
    let auto = !reduce.matches;
    let inView = false;
    let timer = 0;
    let stop = 0;
    let from = 5;

    function paint() {
      const centre = width / 2;
      bars.forEach(({ line, label }, index) => {
        const offset = (index + 1 - position) * STEP;
        const near = Math.abs(offset);
        const hidden = near > centre + STEP;
        line.hidden = label.hidden = hidden;
        if (hidden) return;
        const lens = reduce.matches || near >= LENS ? 0 : Math.cos((Math.PI * offset) / (2 * LENS)) ** 2;
        const accent = clamp(1 - Math.abs(near - STEP) / (STEP / 2), 0, 1);
        const base = Math.min(1, near / (STEP / 2)) * (0.64 + 0.08 * lens);
        const x = (centre + offset).toFixed(2);
        const height = 44 + 23 * lens;
        line.style.transform = `translateX(${x}px) scaleY(${(height / 67).toFixed(4)})`;
        line.style.opacity = (base + (0.9 - base) * accent).toFixed(3);
        line.style.backgroundColor = accent > 0 ? `color-mix(in srgb, var(--accent) ${(accent * 100).toFixed(1)}%, #fff)` : "";
        label.style.transform = `translate(${x}px, ${(-height - 4).toFixed(1)}px)`;
        label.style.opacity = (clamp((near - STEP * 0.35) / (STEP * 0.55), 0, 1) * (0.64 + 0.36 * lens)).toFixed(3);
      });
      // The finger that shows the way travels with the ruler, as one does.
      finger.style.transform = `translateX(${clamp((from - position) * STEP, -96, 96).toFixed(1)}px)`;
    }

    function announce(rolls) {
      const now = reading(market, leverage);
      show(root, now);
      root.style.setProperty("--m", now.room.toFixed(4));
      price.textContent = now.liquidation;
      size.textContent = `$${(70 * leverage).toLocaleString("en-US")}.00`;
      slider.setAttribute("aria-valuenow", String(leverage));
      slider.setAttribute("aria-valuetext", now.text);
      for (const chip of chips) chip.setAttribute("aria-pressed", String(Number(chip.dataset.to) === leverage));
      const next = Object.assign(document.createElement("span"), { textContent: `${leverage}X` });
      if (rolls) next.dataset.roll = rolls;
      value.replaceChildren(next);
      section.dispatchEvent(new CustomEvent("pf:dial", { detail: { ...now, name: market } }));
      if (!auto) document.dispatchEvent(new CustomEvent("pf:left", { detail: { ...now, leverage, market } }));
    }

    function settle() {
      const now = clamp(Math.round(position), 1, max);
      if (now === leverage) return;
      const time = performance.now();
      const rolls = time - rolled > 120 && !reduce.matches ? (now > leverage ? "up" : "down") : "";
      rolled = time;
      leverage = now;
      announce(rolls);
    }

    function tick(time) {
      const elapsed = Math.min(48, time - last);
      last = time;
      const w = (2 * Math.PI) / response;
      for (let done = 0; done < elapsed; done += 4) {
        const dt = Math.min(4, elapsed - done) / 1000;
        velocity += (-w * w * (position - target) - 2 * w * velocity) * dt;
        position += velocity * dt;
      }
      const rest = Math.abs(position - target) < 0.002 && Math.abs(velocity) < 0.02;
      if (rest) {
        position = target;
        velocity = 0;
      }
      settle();
      paint();
      frame = rest || drag ? 0 : requestAnimationFrame(tick);
    }

    function go(to, seconds) {
      target = clamp(to, 1, max);
      response = seconds;
      if (reduce.matches) {
        position = target;
        settle();
        paint();
      } else if (!frame) {
        last = performance.now();
        frame = requestAnimationFrame(tick);
      }
    }

    function halt() {
      cancelAnimationFrame(frame);
      frame = 0;
      velocity = 0;
    }

    function tour() {
      clearTimeout(timer);
      if (!auto || !inView) return;
      const [to, rest] = TOUR[stop];
      stop = (stop + 1) % TOUR.length;
      from = position;
      root.dataset.pulling = "";
      go(to, 1.5);
      setTimeout(() => delete root.dataset.pulling, 1100);
      timer = setTimeout(tour, 900 + rest);
    }

    /** Hands the ruler to the reader, or back to itself. */
    function hand(over) {
      if (auto === !over) return;
      auto = !over;
      clearTimeout(timer);
      delete root.dataset.pulling;
      toggle.firstElementChild.textContent = auto ? "Pause" : "Play";
      root.toggleAttribute("data-taken", over);
      if (auto) {
        stop = 0;
        tour();
      } else {
        announce("");
      }
    }

    function release(event) {
      if (!drag) return;
      const { samples, moved, x } = drag;
      const first = samples[0];
      const final = samples[samples.length - 1];
      drag = null;
      if (moved < 6) {
        // A tap goes to the bar under it.
        const centre = slider.getBoundingClientRect().left + width / 2;
        return go(event.type === "pointerup" ? Math.round(position + (x - centre) / STEP) : leverage, 0.45);
      }
      if (event.type === "pointerup" && final.time > first.time && event.timeStamp - final.time <= 80) {
        velocity = (final.at - first.at) / ((final.time - first.time) / 1000);
      }
      go(Math.round(position + velocity * 0.325), 0.35);
    }

    slider.setAttribute("role", "slider");
    slider.setAttribute("aria-label", "Leverage, live example");
    slider.setAttribute("aria-valuemin", "1");
    slider.setAttribute("aria-valuemax", String(max));
    slider.tabIndex = 0;
    slider.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) return;
      hand(true);
      halt();
      slider.setPointerCapture(event.pointerId);
      drag = { x: event.clientX, moved: 0, samples: [{ at: position, time: event.timeStamp }] };
    });
    slider.addEventListener("pointermove", (event) => {
      if (!drag) return;
      const distance = event.clientX - drag.x;
      drag.x = event.clientX;
      drag.moved += Math.abs(distance);
      // Past either end the ruler gives a little, and no more.
      const past = position < 1 || position > max ? 0.3 : 1;
      position = clamp(position - (distance / STEP) * past, 0.4, max + 0.6);
      drag.samples.push({ at: position, time: event.timeStamp });
      while (drag.samples.length > 2 && event.timeStamp - drag.samples[0].time > 90) drag.samples.shift();
      settle();
      paint();
    });
    slider.addEventListener("pointerup", release);
    slider.addEventListener("pointercancel", release);
    slider.addEventListener("keydown", (event) => {
      const steps = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 5, PageDown: -5 };
      const begin = frame && !auto ? target : leverage;
      const to = { Home: 1, End: max }[event.key] ?? (event.key in steps ? begin + steps[event.key] : 0);
      if (!to && !(event.key in steps)) return;
      hand(true);
      go(to, 0.35);
      event.preventDefault();
    });
    // Reached with the keyboard, it holds still to be read.
    slider.addEventListener("focus", () => {
      if (slider.matches(":focus-visible") && !drag) {
        hand(true);
        go(leverage, 0.35);
      }
    });
    for (const chip of chips) {
      chip.addEventListener("click", () => {
        hand(true);
        go(Number(chip.dataset.to), 0.45);
      });
    }
    toggle.addEventListener("click", () => {
      const over = auto;
      hand(over);
      if (over) go(leverage, 0.35);
    });
    toggle.hidden = reduce.matches;
    if (reduce.matches) root.dataset.taken = "";

    ticks.replaceChildren(...bars.flatMap(({ line, label }) => [line, label]));
    announce("");
    new ResizeObserver(() => {
      width = slider.clientWidth;
      paint();
    }).observe(slider);
    new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      clearTimeout(timer);
      if (inView) timer = setTimeout(tour, 700);
    }, { threshold: 0.6 }).observe(root.querySelector("[data-sheet]"));
  }

  /** The switch between the blocks as set, one under each figure, and the blocks on one width, where height is ink. */
  function ink(root) {
    const switcher = root.querySelector("[data-ink-switch]");
    switcher.hidden = false;
    switcher.addEventListener("click", (event) => {
      const button = event.target.closest("[data-mode]");
      if (!button || button === switcher) return;
      root.dataset.mode = button.dataset.mode;
      for (const each of switcher.children) each.setAttribute("aria-pressed", String(each === button));
    });
  }

  /** The rule at work: one state goes in, and the figure steps on the four screens at once. */
  function machine(root) {
    const LEVERAGE = { safe: 5, caution: 25, danger: 32 };
    const switcher = root.querySelector("[data-states]");
    const buttons = [...switcher.children];
    let timer = 0;

    function set(state) {
      const now = reading("BTC", LEVERAGE[state]);
      const write = (selector, text) => root.querySelectorAll(selector).forEach((element) => { element.textContent = text; });
      root.dataset.state = state;
      root.style.setProperty("--m", String(now.room));
      write("[data-out]", now.distance);
      write("[data-price]", now.liquidation);
      write("[data-word]", LABEL[state]);
      write("[data-name]", state);
      write("[data-wdth]", String(AXES[state][0]));
      write("[data-wght]", String(AXES[state][1]));
      for (const button of buttons) button.setAttribute("aria-pressed", String(button.dataset.set === state));
    }

    switcher.hidden = false;
    switcher.addEventListener("click", (event) => {
      const button = event.target.closest("[data-set]");
      if (!button) return;
      clearTimeout(timer);
      watch.disconnect();
      set(button.dataset.set);
    });
    // It runs once, Safe to Danger, when the reader gets there.
    const watch = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      watch.disconnect();
      timer = setTimeout(() => {
        set("caution");
        timer = setTimeout(() => set("danger"), 1100);
      }, 900);
    }, { threshold: 0.35 });
    if (reduce.matches) return;
    set("safe");
    watch.observe(root);
  }

  /** The trade: one figure and its room, stuck to the top, following the sections and the films beside it. */
  function trade(root) {
    const band = root.querySelector("[data-band]");
    const room = band.querySelector(".pf-room");
    const asset = band.querySelector("[data-asset]");
    const coin = band.querySelector("[data-coin]");
    const result = root.querySelector("[data-result]");
    const after = result.querySelector("[data-after]");
    const act = result.closest("section");
    const actFilm = act.querySelector("[data-cue]");
    const actScreen = actFilm.querySelector(".pf-screen");
    const marks = [...root.querySelectorAll("[data-mark]")].map((element) => {
      const [distance, wide, state, name] = element.dataset.mark.split("|");
      const film = element.previousElementSibling?.querySelector?.(".pf-film .pf-screen");
      return { element, distance, room: wide, state, name, film, hold: Number(element.dataset.hold ?? 0) };
    });
    const resultMark = marks.find(({ hold }) => hold);
    const actMark = marks.find(({ element }) => element === act);

    let current = null;
    let shown = null;
    let timer = 0;
    let queued = false;
    let waiting = false;
    /** What each film with data-steps shows now, by section. */
    const live = new Map();

    function set(next) {
      if (shown && shown.distance === next.distance && shown.name === next.name) return;
      shown = next;
      show(band, next);
      room.style.setProperty("--d", String(next.room));
      asset.textContent = next.name;
      if (coin) coin.src = coin.src.replace(/coin-[a-z]+\.svg$/, `coin-${next.name.toLowerCase()}.svg`);
    }

    function refresh() {
      if (!current) return;
      const section = current.element.closest("section");
      if (section === act) set(waiting ? actMark : resultMark);
      else set(live.get(section) ?? current);
    }

    /** One state for the line and the band: the position as it stands, or the result. Only Replay takes the result back. */
    function hold(waits) {
      clearTimeout(timer);
      waiting = waits;
      result.classList.toggle("is-waiting", waits);
      after.textContent = (waits ? actMark : resultMark).distance;
      after.dataset.s = (waits ? actMark : resultMark).state;
      refresh();
    }

    /** The film is not coming, or the reader has gone past it: the result stands, and the film rests on it too. */
    function finish() {
      if (!waiting) return;
      hold(false);
      actFilm.dispatchEvent(new Event("pf:rest"));
    }

    // Until the reader gets there, the line reads as the position does: 1.5%, in the Danger width.
    if (!reduce.matches && result.getBoundingClientRect().top > window.innerHeight) hold(true);

    function update() {
      queued = false;
      const high = window.innerHeight;
      // Gone past means both are gone. A small scroll while the film is still there does not end it.
      if (waiting && Math.max(result.getBoundingClientRect().bottom, actScreen.getBoundingClientRect().bottom) < high * 0.15) finish();
      const reached = ({ element, film, hold: early }) =>
        element.getBoundingClientRect().top < high * (early ? 0.8 : 0.5) && !(film && film.getBoundingClientRect().bottom > high * 0.35);
      const mark = marks.filter(reached).pop() ?? marks[0];
      if (mark === current) return;
      current = mark;
      clearTimeout(timer);
      // A slow connection: the film may not get there while the reader looks. Its first frame stops this clock.
      if (mark === resultMark && waiting) timer = setTimeout(finish, mark.hold);
      refresh();
    }

    // The live Leverage sheet says what it reads at every step.
    for (const section of root.querySelectorAll("section")) {
      section.addEventListener("pf:dial", ({ detail }) => {
        live.set(section, detail);
        refresh();
      });
    }

    // data-steps is what a film reads, taken from the film: a market, then frame:distance at 60 frames a second.
    for (const film of root.querySelectorAll("[data-steps]")) {
      const section = film.closest("section");
      const steps = [];
      let name = "";
      for (const token of film.dataset.steps.split(" ")) {
        const [frame, percent] = token.split(":");
        if (percent) steps.push({ from: frame / 60, name, distance: `${percent}%`, room: Math.min(1, percent / 20), state: percent < 2 ? "danger" : percent < 5 ? "caution" : "safe" });
        else name = token;
      }
      const follow = (step) => {
        live.set(section, step);
        refresh();
      };
      // A still shows a film at its narrowest, and that is also where a film that plays once comes to rest.
      const narrowest = () => follow(steps.reduce((least, step) => (step.room < least.room ? step : least)));
      if (reduce.matches || !film.dataset.mp4) narrowest();
      else follow(steps[0]);
      film.addEventListener("pf:frame", ({ detail }) => follow(steps.filter(({ from }) => from <= detail + 0.004).pop()));
      if ("once" in film.dataset) {
        film.addEventListener("pf:replay", () => follow(steps[0]));
        film.addEventListener("pf:refused", () => {
          narrowest();
          film.dispatchEvent(new Event("pf:rest"));
        });
      }
      reduce.addEventListener("change", narrowest);
    }
    // The line, the band and the film step on one frame.
    actFilm.addEventListener("pf:frame", ({ detail }) => {
      clearTimeout(timer);
      if (waiting && detail >= Number(actFilm.dataset.cue)) hold(false);
    });
    // Asked for from the button under the film, the replay brings the figure and the film back into view first.
    actFilm.addEventListener("pf:replay", () => {
      hold(true);
      const line = result.getBoundingClientRect();
      const screen = actScreen.getBoundingClientRect();
      const top = Math.min(line.top, screen.top) - band.offsetHeight - 12;
      if (Math.min(line.top, screen.top) < band.offsetHeight || line.bottom > window.innerHeight) window.scrollBy({ top, behavior: "smooth" });
    });
    actFilm.addEventListener("pf:refused", finish);
    reduce.addEventListener("change", finish);

    const onScroll = () => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(update);
    };
    new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) window.addEventListener("scroll", onScroll, { passive: true });
      else window.removeEventListener("scroll", onScroll);
      onScroll();
    }).observe(root);

    // The band hides what passes under the site's nav only while it is held there: before that, the screen above ends there.
    new IntersectionObserver(([entry]) => {
      band.toggleAttribute("data-stuck", entry.intersectionRatio < 1 && entry.boundingClientRect.top < window.innerHeight / 2);
    }, { rootMargin: "-102px 0px 0px", threshold: [0, 1] }).observe(band);
  }

  /**
   * A film lies over its poster, so nothing moves when it arrives. It loads one screen before the reader gets to it,
   * plays only while it is in view, and stays paused if the reader paused it. Reduced motion keeps the still.
   * "pf:frame" carries the second on screen. A film with data-once tells a story that ends: it begins at data-start,
   * plays once and rests on its last frame, and its button offers the whole of it again. With data-cue it also waits
   * for the figure it moves.
   */
  /** A round control shows one icon and keeps its name in words for a screen reader. */
  function face(button, icon, word) {
    button.dataset.show = icon;
    button.querySelector("[data-word]").textContent = word;
  }

  function film(figure) {
    const { mp4, stillAlt, start, cue } = figure.dataset;
    const once = "once" in figure.dataset;
    // A film of two takes has a second still beside it, for when there is no film.
    const screen = figure.querySelector(".pf-screen:not(.pf-other)");
    const poster = screen.querySelector("img");
    const still = screen.querySelector("source");
    const button = figure.querySelector("button");
    const posterAlt = poster.alt;
    const stillMedia = still?.media;

    let video = null;
    let wanted = true;
    let inView = false;
    let rested = false;
    let ran = false;
    let first = Boolean(cue);

    /** At rest the still of the result lies under the film, so it shows wherever the film cannot get to its end. */
    function describe() {
      if (still) still.media = rested ? "all" : stillMedia;
      poster.alt = rested || reduce.matches ? stillAlt : posterAlt;
    }
    describe();

    const say = (name, detail) => figure.dispatchEvent(new CustomEvent(name, { detail }));

    function watch(_, frame) {
      if (!video) return;
      if (!video.paused && !video.seeking) say("pf:frame", frame?.mediaTime ?? video.currentTime);
      if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(watch);
      else video.addEventListener("timeupdate", () => watch(), { once: true });
    }

    const atEnd = () => Boolean(video) && !video.seeking && video.duration - video.currentTime < 0.25;

    /** To the last frame, where the result is, whether or not the film ever ran. A host without byte ranges cannot jump there. */
    function rest() {
      rested = true;
      describe();
      if (video?.duration && !atEnd()) video.currentTime = video.duration - 0.02;
      video?.classList.toggle("is-on", atEnd());
      update();
    }

    function load() {
      video = document.createElement("video");
      Object.assign(video, { muted: true, loop: !once, playsInline: true, preload: "auto" });
      video.setAttribute("aria-hidden", "true");
      video.append(Object.assign(document.createElement("source"), { src: mp4, type: "video/mp4" }));
      video.addEventListener("loadedmetadata", () => {
        if (rested) rest();
        else if (start) video.currentTime = Number(start);
      }, { once: true });
      video.addEventListener("playing", () => {
        ran = true;
        video?.classList.add("is-on");
      });
      video.addEventListener("seeked", () => { if (rested) video?.classList.toggle("is-on", atEnd()); });
      video.addEventListener("ended", rest);
      screen.append(video);
      video.lastElementChild.addEventListener("error", () => say("pf:refused"));
      button.dataset.ready = "";
      watch();
    }

    function update() {
      if (!video) return;
      if (wanted && inView && !rested) {
        video.play().catch((error) => {
          // A browser that refuses to start a film by itself, as in a low power mode, gets a Play button.
          if (error.name !== "NotAllowedError") return;
          wanted = false;
          say("pf:refused");
          update();
        });
      } else video.pause();
      const word = rested && ran ? "Replay" : wanted && !rested ? "Pause" : "Play";
      face(button, word.toLowerCase(), word);
    }

    button.addEventListener("click", () => {
      if (rested) {
        rested = false;
        describe();
        wanted = true;
        first = false;
        inView = true;
        video.currentTime = 0;
        say("pf:replay");
      } else wanted = !wanted;
      update();
    });
    figure.addEventListener("pf:rest", rest);
    const near = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting || reduce.matches || video) return;
      load();
      update();
    }, { rootMargin: "100% 0px" });
    near.observe(figure);
    // The first run of a film with a cue waits for the figure it moves, so the reader sees both step.
    const moved = cue ? figure.closest("section").querySelector("[data-result]") : null;
    const views = new Set();
    const seen = new IntersectionObserver((entries) => {
      for (const { target, isIntersecting } of entries) views[isIntersecting ? "add" : "delete"](target);
      if (views.has(moved) || (views.size && moved?.getBoundingClientRect().bottom < window.innerHeight * 0.15)) first = false;
      inView = !first && views.size > 0;
      update();
    }, { threshold: cue ? 0.3 : 0.5 });
    seen.observe(poster);
    if (moved) seen.observe(moved);
    reduce.addEventListener("change", () => {
      describe();
      video?.remove();
      video = null;
      delete button.dataset.ready;
      near.unobserve(figure);
      near.observe(figure);
    });
  }

  /**
   * The product film. It loads one screen before the reader gets to it and plays without sound while it is in view.
   * Music is the reader's choice, and stops with the picture. Reduced motion loads nothing until somebody presses Play.
   */
  function reel(root) {
    const { src, srcSmall } = root.dataset;
    const screen = root.querySelector(".pf-screen");
    const play = root.querySelector("[data-reel-play]");
    const music = root.querySelector("[data-reel-music]");
    let video = null;
    let wanted = !reduce.matches;
    let inView = false;

    function load() {
      video = document.createElement("video");
      Object.assign(video, { muted: true, loop: true, playsInline: true, preload: "auto" });
      video.setAttribute("aria-hidden", "true");
      video.src = window.innerWidth < 720 ? srcSmall : src;
      video.addEventListener("playing", () => video.classList.add("is-on"));
      // Without the film the poster stays, with no controls for something that is not there.
      video.addEventListener("error", () => { play.hidden = music.hidden = true; });
      screen.append(video);
    }

    function update() {
      if (wanted && inView && !document.hidden) {
        if (!video) load();
        video.play().catch((error) => {
          // A browser that refuses to start a film by itself, as in a low power mode, gets a Play button.
          if (error.name !== "NotAllowedError") return;
          wanted = false;
          update();
        });
      } else video?.pause();
      const sound = Boolean(video) && !video.muted;
      face(play, wanted ? "pause" : "play", wanted ? "Pause" : "Play");
      face(music, sound ? "on" : "off", sound ? "off" : "on");
    }

    play.addEventListener("click", () => {
      wanted = !wanted;
      inView = true;
      update();
    });
    music.addEventListener("click", () => {
      if (!video) load();
      video.muted = !video.muted;
      if (!video.muted) wanted = inView = true;
      update();
    });
    document.addEventListener("visibilitychange", update);
    reduce.addEventListener("change", () => {
      wanted = !reduce.matches;
      update();
    });
    new IntersectionObserver(([entry], near) => {
      if (!entry.isIntersecting || reduce.matches) return;
      near.disconnect();
      if (!video) load();
    }, { rootMargin: "100% 0px" }).observe(root);
    new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      update();
    }, { threshold: 0.4 }).observe(screen);
    play.hidden = music.hidden = false;
    update();
  }

  /** The page signs off with the trade as the reader left it on the ruler. */
  function signoff(root) {
    const line = root.querySelector("[data-left]");
    const figure = root.querySelector("[data-figure]");
    let room = 0.949;
    /** The glass takes the room in pixels of this block, so it is told again when the block changes width. */
    const tell = (share = room) => root.dispatchEvent(new CustomEvent("pf:room", { detail: { wall: share * root.clientWidth, share } }));
    document.addEventListener("pf:left", ({ detail }) => {
      room = detail.room;
      root.dataset.state = detail.state;
      root.style.setProperty("--room", room.toFixed(3));
      figure.textContent = detail.distance;
      line.textContent = `You left your ${detail.market} trade at ${detail.leverage}X.`;
      tell();
    });
    new ResizeObserver(() => tell("open" in root.dataset ? 1 : room)).observe(root);

    // Not written anywhere: hold the mark as long as the app asks in Danger, and the room opens all the way.
    const mark = root.querySelector(".pf-mark");
    // The one hint: a ring around the mark, shown once when the sign-off arrives and again under the pointer.
    const hold = document.createElement("span");
    const ring = document.createElement("i");
    hold.className = "pf-mark-hold";
    ring.className = "pf-mark-ring";
    ring.setAttribute("aria-hidden", "true");
    mark.replaceWith(hold);
    hold.append(mark, ring);
    const seen = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      seen.disconnect();
      hold.dataset.seen = "";
    }, { threshold: 0.9 });
    seen.observe(hold);
    let held = 0;
    mark.addEventListener("pointerdown", (event) => {
      if (event.button !== 0 || "open" in root.dataset) return;
      hold.dataset.holding = "";
      held = setTimeout(() => {
        const left = line.textContent;
        root.dataset.open = "";
        line.textContent = "700 ms: that is how a Danger order is sent.";
        tell(0.02);
        setTimeout(() => "open" in root.dataset && tell(1), 480);
        held = setTimeout(() => {
          delete root.dataset.open;
          line.textContent = left;
          tell();
        }, 3600);
      }, 700);
    });
    for (const type of ["pointerup", "pointerleave", "pointercancel"]) {
      mark.addEventListener(type, () => {
        delete hold.dataset.holding;
        if (!("open" in root.dataset)) clearTimeout(held);
      });
    }
    mark.addEventListener("contextmenu", (event) => event.preventDefault());
  }

  /**
   * Auto close on the chart, live: take profit and stop loss as two lines over the day's price, as in the app. The
   * lines show the way until somebody takes one. The light between them is the room the trade is given.
   */
  function exits(root) {
    const PLOT = 220;
    const BEST = 1.15;
    const WORST = -1.1174359;
    /** Half a grip, the least between two of them, and how far from one a finger still takes it. */
    const HALF = 12;
    const APART = 28;
    const REACH = 30;
    const TOUR = [["stopLoss", -18, 2400], ["stopLoss", 2, 2600], ["takeProfit", 20, 1700], ["stopLoss", -5, 700], ["takeProfit", 10, 2200]];
    const yOf = (share) => (PLOT * (BEST - share)) / (BEST - WORST);
    const stepAt = (y) => Math.round((BEST - (y / PLOT) * (BEST - WORST)) / 0.05);
    const plot = root.querySelector("[data-plot]");
    const kept = root.querySelector("[data-kept]");
    const floor = root.querySelector("[data-floor]");
    const entry = root.querySelector("[data-word-entry]");
    const finger = root.querySelector("[data-finger]");
    const why = root.querySelector("[data-why]");
    const toggle = root.querySelector("[data-auto]");
    const lines = Object.keys(EXITS).map((side) => {
      const line = root.querySelector(`[data-exit="${side}"]`);
      return {
        side,
        line,
        step: side === "takeProfit" ? 10 : -5,
        y: 0,
        grip: line.querySelector("[data-grip]"),
        word: line.querySelector(".pf-exit-word"),
        amount: line.querySelector("[data-amount]"),
        price: root.querySelector(`[data-price="${side}"]`),
        result: root.querySelector(`[data-outcome="${side}"]`),
      };
    });
    const [profit, loss] = lines;
    let auto = !reduce.matches;
    let inView = false;
    let timer = 0;
    let frame = 0;
    let stop = 0;
    let drag = null;

    function paint() {
      for (const each of lines) {
        const now = exit(each.step);
        each.y = yOf(now.share);
        each.line.style.transform = `translateY(${each.y.toFixed(1)}px)`;
        each.price.textContent = now.price;
        each.result.textContent = `${now.ret} · ${now.result} before fees`;
        each.amount.textContent = now.result;
        each.grip.setAttribute("aria-valuenow", String(Math.round(now.share * 100)));
        each.grip.setAttribute("aria-valuetext", `${now.price}, ${now.ret}, ${now.result} before fees`);
      }
      // Two lines that are close keep their price, and their grips move apart.
      const middle = (profit.y + loss.y) / 2;
      const close = loss.y - profit.y < APART;
      const high = Math.max(HALF, close ? middle - APART / 2 : profit.y);
      profit.at = high;
      loss.at = close ? high + APART : loss.y;
      for (const each of lines) each.grip.style.top = `${(each.at - each.y).toFixed(1)}px`;
      kept.style.top = `${profit.y.toFixed(1)}px`;
      kept.style.height = `${(loss.y - profit.y).toFixed(1)}px`;
      root.style.setProperty("--m", ((loss.y - profit.y) / (yOf(-0.85) - yOf(1))).toFixed(3));
      // Words stand away from the entry, and on the other side where the edge or liquidation leaves them no room.
      profit.word.toggleAttribute("data-under", profit.y < 24);
      loss.word.toggleAttribute("data-under", loss.y <= yOf(-0.8974359) - 24);
      // The entry's words give way to those of the stop, never the other way round.
      const top = entry.offsetTop;
      const under = loss.y + 3 < top + 18 && loss.y + 21 > top;
      entry.style.opacity = under && entry.offsetLeft + entry.offsetWidth + 6 > loss.word.offsetLeft ? "0" : "";
    }

    function ask(each, wanted) {
      const { step, why: reason } = rest(each.side, wanted);
      if (why.textContent !== reason) why.textContent = reason;
      floor.toggleAttribute("data-lit", each === loss && wanted < step);
      if (step === each.step) return;
      each.step = step;
      paint();
    }

    function tour() {
      clearTimeout(timer);
      if (!auto || !inView) return;
      const [side, to, wait] = TOUR[stop];
      stop = (stop + 1) % TOUR.length;
      const each = lines.find((line) => line.side === side);
      const from = each.step;
      const began = performance.now() + 260;
      const length = 420 + Math.abs(to - from) * 55;
      root.dataset.pulling = "";
      finger.style.top = `${each.at.toFixed(1)}px`;
      const pull = (time) => {
        const t = clamp((time - began) / length, 0, 1);
        ask(each, Math.round(from + (to - from) * (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2)));
        finger.style.top = `${each.at.toFixed(1)}px`;
        if (t < 1) frame = requestAnimationFrame(pull);
        else {
          delete root.dataset.pulling;
          timer = setTimeout(tour, wait);
        }
      };
      frame = requestAnimationFrame(pull);
    }

    /** Hands the lines to the reader, or back to themselves. */
    function hand(over) {
      if (auto === !over) return;
      auto = !over;
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      delete root.dataset.pulling;
      toggle.firstElementChild.textContent = auto ? "Pause" : "Play";
      // Spoken only once the reader is the one who moves them.
      why.setAttribute("aria-live", over ? "polite" : "off");
      if (auto) {
        stop = 0;
        tour();
      }
    }

    function release(event) {
      if (drag?.pointer !== event.pointerId) return;
      delete drag.each.grip.dataset.held;
      drag = null;
    }

    for (const each of lines) {
      const { grip, side } = each;
      const { name, low, high } = EXITS[side];
      grip.setAttribute("role", "slider");
      grip.setAttribute("aria-label", `${name} line, live example`);
      grip.setAttribute("aria-orientation", "vertical");
      grip.setAttribute("aria-valuemin", String(low * 5));
      grip.setAttribute("aria-valuemax", String(high * 5));
      grip.tabIndex = 0;
      grip.addEventListener("keydown", (event) => {
        const by = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 5, PageDown: -5 }[event.key];
        const to = by ? each.step + by : { Home: low, End: high }[event.key];
        if (to === undefined) return;
        hand(true);
        ask(each, to);
        event.preventDefault();
      });
      grip.addEventListener("focus", () => {
        if (grip.matches(":focus-visible")) hand(true);
      });
    }
    plot.addEventListener("pointerdown", (event) => {
      if (event.button !== 0 || drag || !event.target.closest("[data-grip]")) return;
      hand(true);
      const y = event.clientY - plot.getBoundingClientRect().top;
      // The nearest one, so two that are close never fight over the finger.
      const each = Math.abs(profit.at - y) <= Math.abs(loss.at - y) ? profit : loss;
      if (Math.abs(each.at - y) > REACH) return;
      plot.setPointerCapture(event.pointerId);
      drag = { each, pointer: event.pointerId, offset: each.y - y };
      each.grip.dataset.held = "";
      ask(each, each.step);
    });
    plot.addEventListener("pointermove", (event) => {
      if (drag?.pointer !== event.pointerId) return;
      ask(drag.each, stepAt(event.clientY - plot.getBoundingClientRect().top + drag.offset));
    });
    plot.addEventListener("pointerup", release);
    plot.addEventListener("pointercancel", release);
    toggle.addEventListener("click", () => hand(auto));
    toggle.hidden = reduce.matches;

    paint();
    new ResizeObserver(paint).observe(plot);
    new IntersectionObserver(([seen]) => {
      inView = seen.isIntersecting;
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      delete root.dataset.pulling;
      if (inView) timer = setTimeout(tour, 900);
    }, { threshold: 0.6 }).observe(root.querySelector("[data-sheet]"));
  }

  /**
   * A flow told by scroll. The phone stays in place while its section passes, the scroll moves through the frames of
   * the recording, and each line arrives beside it. Reduced motion keeps the still of the result and the plain text.
   */
  function scrolly(root) {
    if (reduce.matches) return;
    const figure = root.querySelector("[data-seq]");
    const canvas = figure.querySelector("canvas");
    const context = canvas.getContext("2d");
    const beats = [...root.querySelectorAll(".pf-beat")];
    const count = Number(figure.dataset.count);
    const keys = figure.dataset.keys.split(" ").map((key) => key.split(":").map(Number));
    const frames = new Array(count);
    let wanted = 0;
    let drawn = -1;
    let queued = false;

    root.dataset.on = "";

    /** The frame asked for, or the nearest one that has arrived. */
    function draw() {
      let at = -1;
      for (let reach = 0; reach < count && at < 0; reach += 1) {
        if (frames[wanted - reach]) at = wanted - reach;
        else if (frames[wanted + reach]) at = wanted + reach;
      }
      if (at < 0 || at === drawn) return;
      drawn = at;
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.drawImage(frames[at], 0, 0, canvas.width, canvas.height);
      figure.dataset.live = "";
    }

    /** Where the reader is among the lines: 1 when the second is level with the phone, 1.5 halfway to the third. */
    function place() {
      const held = figure.getBoundingClientRect();
      const stuck = parseFloat(getComputedStyle(figure).top) || 0;
      const first = beats[0].getBoundingClientRect();
      const beside = held.left >= first.right || held.right <= first.left;
      const level = beside ? stuck + held.height / 2 : (stuck + held.height + window.innerHeight) / 2;
      const middles = beats.map((beat) => (beat.firstElementChild.getBoundingClientRect().top + beat.lastElementChild.getBoundingClientRect().bottom) / 2);
      const passed = middles.filter((middle) => middle <= level).length;
      const index = Math.min(middles.length - 2, Math.max(0, passed - 1));
      return index + (level - middles[index]) / (middles[index + 1] - middles[index]);
    }

    function update() {
      queued = false;
      const high = window.innerHeight;
      for (const beat of beats) if (beat.getBoundingClientRect().top < high * 0.86) beat.classList.add("is-in");
      const at = Math.min(keys[keys.length - 1][0], Math.max(keys[0][0], place()));
      const next = Math.max(1, keys.findIndex(([until]) => until >= at));
      const [from, first] = keys[next - 1];
      const [until, last] = keys[next];
      wanted = Math.round(until === from ? last : first + ((last - first) * (at - from)) / (until - from));
      draw();
    }

    function ask() {
      if (queued) return;
      queued = true;
      requestAnimationFrame(update);
    }

    new IntersectionObserver(([seen], watcher) => {
      if (!seen.isIntersecting) return;
      watcher.disconnect();
      for (let index = 0; index < count; index += 1) {
        const frame = new Image();
        frame.decoding = "async";
        frame.addEventListener("load", () => {
          frames[index] = frame;
          if (drawn !== wanted) draw();
        });
        frame.src = `${figure.dataset.seq}${String(index).padStart(3, "0")}.webp`;
      }
    }, { rootMargin: "100% 0px" }).observe(root);

    window.addEventListener("scroll", ask, { passive: true });
    window.addEventListener("resize", ask);
    update();
  }

  /**
   * An order that gets no answer. It is sent, nothing comes back, and it waits in Positions until the reader answers
   * for the exchange. The words are the app's own; the waits are shorter than its 10 and 60 seconds.
   */
  function wait(root) {
    const SENT = 2400;
    const SILENT = 9000;
    const WORDS = {
      idle: ["", "Open long · $70"],
      sending: ["", "Opening long…"],
      unknown: ["No answer yet. It may have opened. Follow it in Positions.", "Checking…"],
      still: ["Still checking. Do not place it again.", "Checking…"],
      absent: ["Not placed. Nothing was charged.", "Try again"],
      found: ["", "Done"],
    };
    const send = root.querySelector("[data-send]");
    const note = root.querySelector("[data-note]");
    const title = root.querySelector("[data-title]");
    const detail = root.querySelector("[data-detail]");
    const trail = root.querySelector("[data-trail]");
    const said = root.querySelector("[data-said]");
    const answers = [...root.querySelectorAll("[data-answer]")];
    let phase = "unknown";
    let timer = 0;
    let taken = reduce.matches;

    function go(next, speak) {
      clearTimeout(timer);
      phase = next;
      root.dataset.phase = next;
      const [words, label] = WORDS[next];
      const pending = next === "unknown" || next === "still";
      // The last words stay while they fade, so the line never jumps.
      if (words) note.textContent = words;
      send.textContent = label;
      send.setAttribute("aria-disabled", String(pending || next === "sending"));
      title.textContent = next === "found" ? "Long SOL opened after a delay" : "Review";
      trail.textContent = next === "found" ? "" : "Pending";
      if (next === "found") detail.textContent = "17.9% to liquidation";
      else if (pending) detail.textContent = next === "still" ? WORDS.still[0] : "Checking this order · $70.18 held";
      for (const answer of answers) answer.setAttribute("aria-disabled", String(!pending || answer.dataset.answer === next));
      if (speak) said.textContent = words || (next === "found" ? title.textContent : "");
      if (next === "sending") timer = setTimeout(() => go("unknown", speak), reduce.matches ? 0 : SENT);
      // Nobody answers: after its minute, the app says so and keeps waiting.
      if (next === "unknown" && !reduce.matches) timer = setTimeout(() => go("still", speak), SILENT);
    }

    send.addEventListener("click", () => {
      taken = true;
      if (send.getAttribute("aria-disabled") === "true") return;
      go(phase === "found" ? "idle" : "sending", true);
    });
    for (const answer of answers) {
      answer.addEventListener("click", () => {
        taken = true;
        if (answer.getAttribute("aria-disabled") !== "true") go(answer.dataset.answer, true);
      });
    }

    root.querySelector("[data-answers]").hidden = false;
    // With motion reduced it opens on the state itself, and nothing moves until it is asked to.
    go(reduce.matches ? "unknown" : "idle");
    if (reduce.matches) return;
    new IntersectionObserver(([entry], seen) => {
      if (!entry.isIntersecting) return;
      seen.disconnect();
      // Left alone, it sends itself once. What follows is the point: nothing.
      timer = setTimeout(() => {
        if (taken || phase !== "idle") return;
        root.dataset.pulling = "";
        timer = setTimeout(() => {
          delete root.dataset.pulling;
          if (!taken && phase === "idle") go("sending");
        }, 520);
      }, 900);
    }, { threshold: 0.6 }).observe(send);
  }

  /**
   * The button of an order that opens in Danger, as in the app: held for 700 ms it sends, let go early it says how it
   * works, and a tap or a key gets a question that listens after the same 700 ms.
   */
  function hold(root) {
    const HOLD = 700;
    const TAP = 300;
    const HINT = 1600;
    const DRIFT = 24;
    const SENT = 1600;
    const WORDS = {
      rest: ["Hold to open long · $70", ""],
      holding: ["Hold to open long · $70", ""],
      short: ["Hold until it fills", "Not sent. Hold until it fills."],
      asking: ["Confirm: open long · $70", "This position opens in Danger. Press again to confirm."],
      sent: ["Opening long…", "Opening long…"],
    };
    const button = root.querySelector("[data-press]");
    const label = root.querySelector("[data-label]");
    const said = root.querySelector("[data-said]");
    let phase = "rest";
    let since = 0;
    let timer = 0;
    let finger;
    let began;
    let lifted = -Infinity;
    let taken = reduce.matches;

    function go(next, at = 0) {
      clearTimeout(timer);
      phase = next;
      since = at;
      if (next !== "holding") delete root.dataset.pulling;
      root.dataset.phase = next;
      button.dataset.holdPhase = next === "short" ? "rest" : next;
      button.setAttribute("aria-disabled", String(next === "sent"));
      label.textContent = next === "holding" && reduce.matches ? "Keep holding" : WORDS[next][0];
      said.textContent = WORDS[next][1];
      if (next === "holding") timer = setTimeout(() => go("sent"), HOLD);
      if (next === "short") timer = setTimeout(() => go("rest"), HINT);
      if (next === "sent") timer = setTimeout(() => go("rest"), SENT);
    }

    button.addEventListener("pointerdown", (event) => {
      if (event.button !== 0 || phase === "sent" || phase === "holding") return;
      taken = true;
      // With the question on the button, this press can only be its answer, and the click brings it.
      const holds = phase !== "asking";
      finger = { id: event.pointerId, at: event.timeStamp, holds };
      if (!holds) return;
      button.setPointerCapture?.(event.pointerId);
      go("holding", event.timeStamp);
    });
    button.addEventListener("pointermove", (event) => {
      if (finger?.id !== event.pointerId || !finger.holds || phase !== "holding") return;
      const box = button.getBoundingClientRect();
      const { clientX: x, clientY: y } = event;
      const inside = x >= box.left - DRIFT && x <= box.right + DRIFT && y >= box.top - DRIFT && y <= box.bottom + DRIFT;
      if (!inside) go("short");
    });
    const lift = (event) => {
      if (finger?.id !== event.pointerId) return;
      const { at, holds } = finger;
      finger = undefined;
      if (!holds) {
        began = at;
        return;
      }
      lifted = event.timeStamp;
      if (phase !== "holding") return;
      const tap = event.type === "pointerup" && event.timeStamp - since < TAP;
      go(tap ? "asking" : "short", event.timeStamp);
    };
    for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) button.addEventListener(type, lift);
    button.addEventListener("click", (event) => {
      const from = began ?? event.timeStamp;
      began = undefined;
      // The click that follows a finger was already heard as its lift.
      if (phase === "sent" || event.timeStamp - lifted < 400) return;
      taken = true;
      if (phase === "rest" || phase === "short") go("asking", event.timeStamp);
      else if (phase === "asking" && from - since >= HOLD) go("sent");
    });
    button.addEventListener("keydown", (event) => {
      // A key that is kept down repeats its click: it would answer its own question.
      if ((event.key === "Enter" || event.key === " ") && event.repeat) event.preventDefault();
      if (event.key === "Escape" && phase === "asking") go("rest");
    });
    button.addEventListener("blur", () => phase === "asking" && go("rest"));
    button.addEventListener("contextmenu", (event) => event.preventDefault());
    document.addEventListener("pointerdown", (event) => {
      if (phase === "asking" && !button.contains(event.target)) go("rest");
    }, true);

    if (reduce.matches) return;
    new IntersectionObserver(([entry], seen) => {
      if (!entry.isIntersecting) return;
      seen.disconnect();
      // Left alone, a finger holds it once, all the way.
      timer = setTimeout(() => {
        if (taken || phase !== "rest") return;
        root.dataset.pulling = "";
        timer = setTimeout(() => taken || go("holding", performance.now()), 420);
      }, 900);
    }, { threshold: 0.6 }).observe(button);
  }

  /** Left alone, a slider shows its own point once: it visits these values, then waits for a hand. */
  function wander(range, stops) {
    if (reduce.matches) return;
    let taken = false;
    for (const type of ["pointerdown", "keydown"]) range.addEventListener(type, () => (taken = true));
    new IntersectionObserver(([entry], seen) => {
      if (!entry.isIntersecting) return;
      seen.disconnect();
      let from = Number(range.value);
      let index = 0;
      let start;
      const frame = (now) => {
        if (taken) return;
        start ??= now;
        const [to, ms, pause] = stops[index];
        const t = clamp((now - start) / ms, 0, 1);
        const eased = t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2;
        range.value = String(from + (to - from) * eased);
        range.dispatchEvent(new Event("input"));
        if (now - start >= ms + pause) {
          from = to;
          index += 1;
          start = undefined;
          if (index === stops.length) return;
        }
        requestAnimationFrame(frame);
      };
      setTimeout(() => requestAnimationFrame(frame), 800);
    }, { threshold: 0.9 }).observe(range);
  }

  /** Distance is cut, never rounded up: the figure may only err toward danger. */
  function rounds(root) {
    const range = root.querySelector("[data-range]");
    const shown = root.querySelector("[data-shown]");
    const exact = root.querySelector("[data-exact]");
    function read() {
      const thousandths = Math.round(Number(range.value) * 1000);
      exact.textContent = `${(thousandths / 1000).toFixed(3)}%`;
      shown.textContent = `${(Math.floor(thousandths / 100) / 10).toFixed(1)}%`;
      range.setAttribute("aria-valuetext", `Exact ${exact.textContent}, shown as ${shown.textContent}`);
    }
    range.addEventListener("input", read);
    read();
    wander(range, [[1.299, 1500, 500], [1.3, 200, 1000], [1.266, 1200, 0]]);
  }

  /** Danger is entered under 2% at once and left only at 2.5%: the state remembers where it came from. */
  function calm(root) {
    const range = root.querySelector("[data-range]");
    const shown = root.querySelector("[data-shown]");
    const word = root.querySelector("[data-word]");
    let state = "caution";
    function read() {
      const tenths = Math.round(Number(range.value) * 10);
      state = tenths < 20 || (state === "danger" && tenths < 25) ? "danger" : "caution";
      root.dataset.state = state;
      shown.dataset.s = state;
      shown.textContent = `${(tenths / 10).toFixed(1)}%`;
      word.textContent = WORD[state];
      range.setAttribute("aria-valuetext", `${shown.textContent}, ${WORD[state]}`);
    }
    range.addEventListener("input", read);
    read();
    wander(range, [[1.9, 1100, 800], [2.4, 1100, 1000], [1.9, 900, 500], [2.3, 900, 0]]);
  }

  /**
   * Four Homes went back: a deck. The reader sends the top screen to the back by dragging it away, by a tap or with
   * the arrows, and the words beside it follow the screen on top.
   */
  function deck(root) {
    const row = root.querySelector("ol");
    const cards = [...row.children];
    const side = root.querySelector("[data-side]");
    const count = side.querySelector("[data-count]");
    const tried = side.querySelector("[data-tried]");
    const why = side.querySelector("[data-why]");
    /** Cards from the top of the deck to its back. */
    const order = cards.map((_, index) => index);
    const flight = reduce.matches ? 0 : 240;
    let busy = false;
    let touched = false;
    let drag;

    function lay(flying) {
      order.forEach((index, depth) => {
        if (cards[index] !== flying) cards[index].dataset.depth = String(depth);
      });
      const words = cards[order[0]].querySelector("p");
      count.textContent = String(order[0] + 1);
      why.textContent = words.querySelector("span").textContent;
      tried.textContent = [...words.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE).map((node) => node.textContent).join("").trim();
    }

    /** Forward, the top card leaves to one side and comes back last. Backward, the last card leaves and comes back on top. */
    function turn(forward, toward) {
      if (busy) return;
      busy = true;
      touched = true;
      const card = cards[forward ? order[0] : order.at(-1)];
      if (forward) order.push(order.shift());
      else order.unshift(order.pop());
      if (forward) card.dataset.fly = "";
      if (flight) {
        card.style.transform = `translate(${toward * 70}%, 4%) rotate(${toward * 12}deg)`;
        card.style.opacity = "0";
      }
      lay(card);
      const land = () => {
        delete card.dataset.fly;
        card.dataset.depth = String(forward ? cards.length - 1 : 0);
        card.style.transform = "";
        card.style.opacity = "";
        busy = false;
      };
      if (flight) setTimeout(land, flight);
      else land();
    }

    row.addEventListener("pointerdown", (event) => {
      const card = cards[order[0]];
      if (busy || event.button !== 0 || !card.contains(event.target)) return;
      drag = { id: event.pointerId, x: event.clientX, dx: 0, card };
      card.setPointerCapture(event.pointerId);
      card.dataset.drag = "";
    });
    row.addEventListener("pointermove", (event) => {
      if (!drag || event.pointerId !== drag.id) return;
      drag.dx = event.clientX - drag.x;
      if (flight) drag.card.style.transform = `translate(${drag.dx}px, ${Math.abs(drag.dx) * 0.05}px) rotate(${drag.dx / 20}deg)`;
    });
    for (const type of ["pointerup", "pointercancel"]) {
      row.addEventListener(type, (event) => {
        if (!drag || event.pointerId !== drag.id) return;
        const { card, dx } = drag;
        drag = undefined;
        delete card.dataset.drag;
        const far = Math.abs(dx) > Math.min(90, card.offsetWidth * 0.3);
        const tap = type === "pointerup" && Math.abs(dx) < 6;
        if (far || tap) turn(true, dx > 0 ? 1 : -1);
        else card.style.transform = "";
      });
    }
    side.querySelector("[data-next]").addEventListener("click", () => turn(true, -1));
    side.querySelector("[data-prev]").addEventListener("click", () => turn(false, -1));

    for (const image of row.querySelectorAll("img")) image.draggable = false;
    row.removeAttribute("tabindex");
    side.hidden = false;
    root.dataset.on = "";
    lay();
    side.querySelector("[data-note]").setAttribute("aria-live", "polite");

    // Left alone, the top screen leans out once to show that it can be taken.
    if (!flight) return;
    new IntersectionObserver(([entry], seen) => {
      if (!entry.isIntersecting) return;
      seen.disconnect();
      setTimeout(() => {
        if (touched || drag) return;
        const card = cards[order[0]];
        card.style.transform = "translate(-9%, 1%) rotate(-5deg)";
        setTimeout(() => {
          if (!touched && !drag) card.style.transform = "";
        }, 520);
      }, 700);
    }, { threshold: 0.7 }).observe(row);
  }

  /** Light sections that reach the site's fixed nav ask for solid ink behind it. */
  const under = new Set();
  const nav = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) under[isIntersecting ? "add" : "delete"](target);
    document.documentElement.classList.toggle("on-paper", under.size > 0);
  }, { rootMargin: "0px 0px -100% 0px" });
  for (const paper of document.querySelectorAll(".pf-paper")) nav.observe(paper);

  /** The live app. The web version loads inside the phone only when the reader asks, so the page stays light until then. */
  function live(root) {
    const glass = root.querySelector("[data-screen]");
    const over = root.querySelector("[data-over]");
    const go = root.querySelector("[data-start]");
    const said = root.querySelector("[data-said]");
    if (!glass || !over || !go || !said) return;
    over.hidden = false;
    // On a phone the frame would shrink the app under a finger's reach: there the phone itself opens the app whole.
    if (!window.matchMedia("(min-width: 700px)").matches) {
      const door = document.createElement("a");
      const note = document.createElement("span");
      door.className = go.className;
      door.href = root.dataset.src;
      door.target = "_blank";
      door.rel = "noopener";
      door.textContent = "Open the demo";
      note.className = "pf-vh";
      note.textContent = " (opens in a new tab)";
      door.append(note);
      go.replaceWith(door);
      const part = root.closest("section");
      const words = part?.querySelector(".pf-text .pf-body");
      if (part) part.dataset.tap = "";
      if (words) words.textContent = "On a phone the web version opens full screen, with real prices and simulated money. Open a trade, raise the leverage and watch the distance to liquidation answer.";
      return;
    }
    new ResizeObserver(() => glass.style.setProperty("--k", String(glass.clientWidth / 402))).observe(glass);
    go.addEventListener("click", () => {
      const frame = document.createElement("iframe");
      frame.title = "Perpetuals Finance, live demo";
      frame.src = root.dataset.src;
      frame.addEventListener("load", () => {
        over.hidden = true;
        root.dataset.on = "";
        frame.focus();
      }, { once: true });
      go.hidden = true;
      said.textContent = "Loading the app…";
      glass.append(frame);
    }, { once: true });
  }

  /** The app icon, across its whole tile: the picture leans toward the pointer and a light follows it. */
  function tilt(root) {
    if (reduce.matches || !window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    root.addEventListener("pointermove", (event) => {
      const box = root.getBoundingClientRect();
      const x = (event.clientX - box.left) / box.width;
      const y = (event.clientY - box.top) / box.height;
      root.style.setProperty("--px", (x * 2 - 1).toFixed(3));
      root.style.setProperty("--py", (y * 2 - 1).toFixed(3));
      root.style.setProperty("--x", `${(x * 100).toFixed(1)}%`);
      root.style.setProperty("--y", `${(y * 100).toFixed(1)}%`);
      root.style.setProperty("--on", "1");
    });
    root.addEventListener("pointerleave", () => {
      for (const name of ["--px", "--py", "--on"]) root.style.removeProperty(name);
    });
  }

  /** The outline of the three pieces of the P, in shares of its picture's width. The bowl is drawn as short straight steps. */
  const PIECES = [[[0.05, 0.09], ...bowl(0.62, 0.38, 0.32, -0.33), [0.05, 0.42]], [[0.07, 0.46], ...bowl(0.62, 0.43, 0.33, 0.31).reverse(), [0.07, 0.75]], [[0.09, 0.83], [0.44, 0.82], [0.44, 1.11], [0.09, 1.12]]];

  /** A quarter of an ellipse, from its top or its bottom round to its right side. */
  function bowl(x, y, wide, tall) {
    return Array.from({ length: 9 }, (_, step) => {
      const turn = (step / 8) * (Math.PI / 2);
      return [x + wide * Math.sin(turn), y + tall * Math.cos(turn)];
    });
  }

  /** How far a point is from the P: zero under the glass, its outline up close, and a circle once the wave is well away. */
  function fromMark(x, y) {
    let near = Infinity;
    for (const piece of PIECES) {
      let inside = false;
      for (let i = 0, j = piece.length - 1; i < piece.length; j = i, i += 1) {
        const [ax, ay] = piece[j];
        const [bx, by] = piece[i];
        const run = Math.min(1, Math.max(0, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)));
        near = Math.min(near, Math.hypot(x - ax - (bx - ax) * run, y - ay - (by - ay) * run));
        if (by > y !== ay > y && x < ((ax - bx) * (y - by)) / (ay - by) + bx) inside = !inside;
      }
      if (inside) return 0;
    }
    const away = Math.min(1, near / 0.6);
    const round = away * away * (3 - 2 * away);
    return near * (1 - round) + (Math.hypot(x - 0.46, y - 0.52) - 0.46) * round;
  }

  /** The glass P goes down and the light behind it moves: one wave leaves its outline and rounds off on the way out. */
  function ripple(root) {
    const LIFE = 1300;
    const canvas = document.createElement("canvas");
    const pen = canvas.getContext("2d");
    if (!pen) return;
    canvas.className = "pf-kit-wave";
    canvas.setAttribute("aria-hidden", "true");
    root.prepend(canvas);
    /** Per point: distance to the P, and how much its slope faces the light, up and to the left. */
    let field = null;
    let drops = [];
    let frame = 0;

    const measure = () => {
      const wide = root.clientWidth;
      const tall = root.clientHeight;
      const width = Math.min(128, Math.round(wide / 3));
      const height = Math.round((width * tall) / wide);
      if (field && field.width === width && field.height === height) return;
      canvas.width = width;
      canvas.height = height;
      // The picture is 54% of the tile, centred, and set 5% of itself to the right.
      const unit = width * 0.54;
      const left = (width - unit) / 2 + unit * 0.05;
      const top = (height - (unit * 910) / 781) / 2;
      const far = Float32Array.from({ length: width * height }, (_, i) => fromMark(((i % width) - left) / unit, (Math.floor(i / width) - top) / unit));
      const lit = far.map((_, i) => {
        const x = i % width;
        const across = far[x < width - 1 ? i + 1 : i] - far[x ? i - 1 : i];
        const down = far[i + width < far.length ? i + width : i] - far[i >= width ? i - width : i];
        return -(across * 0.5 + down * 0.86) * unit * 0.5;
      });
      field = { width, height, far, lit, image: pen.createImageData(width, height) };
    };

    const draw = (now) => {
      const { far, lit, image } = field;
      const pixels = image.data;
      drops = drops.filter((start) => now - start < LIFE);
      const waves = drops.map((start) => {
        const age = Math.max(0, now - start) / LIFE;
        return { front: 1.15 * (1 - (1 - age) ** 1.8), force: Math.min(1, age * 14) * (1 - age) ** 1.5 };
      });
      for (let i = 0, k = 0; i < far.length; i += 1, k += 4) {
        let light = 0;
        for (const { front, force } of waves) {
          const behind = (far[i] - front) / 0.1;
          if (far[i] === 0 || behind > 2.4 || behind < -4) continue;
          const swell = Math.exp(-behind * behind * (behind > 0 ? 1.1 : 0.28)) * force;
          light += swell * (Math.sin(behind * 2.6) * lit[i] + Math.cos(behind * 2.6) * 0.3);
        }
        const tone = light > 0 ? 255 : 0;
        pixels[k] = tone;
        pixels[k + 1] = tone;
        pixels[k + 2] = tone;
        pixels[k + 3] = Math.min(255, Math.abs(light) * 160);
      }
      pen.putImageData(image, 0, 0);
      frame = drops.length ? requestAnimationFrame(draw) : 0;
    };

    const drop = () => {
      if (reduce.matches) return;
      measure();
      // The glass takes 140 ms to go down. The wave leaves as it lands.
      drops = [...drops.slice(-2), performance.now() + 70];
      if (!frame) frame = requestAnimationFrame(draw);
    };
    root.addEventListener("pointerenter", measure, { passive: true });
    // A touch counts when it lifts where it landed, so a finger that scrolls past the tile starts nothing.
    let landed = null;
    root.addEventListener("pointerdown", (event) => {
      landed = [event.clientX, event.clientY];
      if (event.pointerType !== "touch" && event.button === 0) drop();
    });
    root.addEventListener("pointerup", (event) => {
      if (event.pointerType === "touch" && landed && Math.hypot(event.clientX - landed[0], event.clientY - landed[1]) < 10) drop();
    });
  }

  /** One font, two axes. The four text styles are the app's own, and the sliders go between them. */
  function stretch(root) {
    const out = root.querySelector("[data-out]");
    const styles = [...root.querySelectorAll("[data-style]")];
    const axes = [...root.querySelectorAll("[data-axis]")];
    const set = () => {
      out.style.fontVariationSettings = axes.map((input) => `"${input.dataset.axis}" ${input.value}`).join(", ");
      for (const input of axes) input.previousElementSibling.querySelector("output").textContent = input.value;
    };
    for (const button of styles) {
      button.addEventListener("click", () => {
        const [size, line, wdth, wght, words] = button.dataset.style.split("|");
        out.style.fontSize = `${size}px`;
        out.style.lineHeight = `${line}px`;
        out.style.letterSpacing = size > 20 ? "-0.02em" : "0";
        out.textContent = words;
        axes[0].value = wdth;
        axes[1].value = wght;
        for (const other of styles) other.setAttribute("aria-pressed", String(other === button));
        set();
      });
    }
    for (const input of axes) {
      input.addEventListener("input", () => {
        for (const button of styles) button.setAttribute("aria-pressed", "false");
        set();
      });
    }
  }

  /** A colour names its token: the same value as Figma, SwiftUI and CSS write it. */
  function tokens(root) {
    const picks = [...root.querySelectorAll("[data-token]")];
    const slots = ["name", "value", "swift", "palette", "css", "written"].map((name) => [...root.querySelectorAll(`[data-${name}]`)]);
    const dot = root.querySelector("[data-dot]");
    for (const button of picks) {
      button.addEventListener("click", () => {
        const parts = button.dataset.token.split("|");
        slots.forEach((places, index) => {
          for (const place of places) place.textContent = parts[index];
        });
        dot.style.background = button.querySelector("i").style.background;
        for (const other of picks) other.setAttribute("aria-pressed", String(other === button));
      });
    }
  }

  /**
   * Text arrives with the scroll: a heading comes up word by word and the copy under it follows. Only what sits below
   * the first screen is held back, so nothing the page opens on waits for this script. Once a line has arrived it is
   * left exactly as it was written.
   */
  function arrive(root) {
    if (reduce.matches || !("IntersectionObserver" in window)) return;
    const HELD = "h2, h3, p, li, dt, dd, figcaption, .pf-eyebrow";
    // Live parts place and move their own words, so what sits inside one is left to it.
    const APART = ".pf-beat, .pf-sheet, .pf-band, .pf-module, [data-deck], [aria-live], [role='status'], [hidden], .pf-rv";
    const PLAIN = "pf-eyebrow";
    const high = window.innerHeight;
    const lines = [];

    for (const line of root.querySelectorAll(HELD)) {
      if (line.closest(APART) || !line.textContent.trim()) continue;
      const outer = line.parentElement.closest(HELD);
      // An eyebrow inside its heading fades by itself while the heading's words rise. Anything else nested moves once.
      if (outer && !(line.classList.contains(PLAIN) && outer.matches("h2"))) continue;
      if ([...line.attributes].some(({ name }) => name.startsWith("data-"))) continue;
      const box = line.getBoundingClientRect();
      if (!box.height || box.top < high) continue;
      lines.push(line);
    }

    /** A heading of plain words is split so each can rise; one that holds live parts moves as a block. */
    function split(heading) {
      const parts = [...heading.childNodes];
      const plain = parts.every((part) => part.nodeType === Node.TEXT_NODE || (part.nodeType === Node.ELEMENT_NODE && part.classList.contains(PLAIN)));
      if (!plain) return false;
      let count = 0;
      for (const part of parts) {
        if (part.nodeType !== Node.TEXT_NODE || !part.data.trim()) continue;
        const words = document.createDocumentFragment();
        for (const piece of part.data.split(/(\s+)/)) {
          if (!piece) continue;
          if (!piece.trim()) {
            words.append(piece);
            continue;
          }
          const word = document.createElement("span");
          word.className = "pf-w";
          word.style.setProperty("--w", String(count));
          word.textContent = piece;
          words.append(word);
          count += 1;
        }
        part.replaceWith(words);
      }
      return count;
    }

    /** Puts a heading back as it was written, so nothing reads it word by word afterwards. */
    function join(heading) {
      for (const word of heading.querySelectorAll(".pf-w")) word.replaceWith(word.textContent);
      heading.normalize();
    }

    const said = new Map();
    for (const line of lines) {
      const words = line.matches("h2") ? split(line) : 0;
      said.set(line, words);
      line.classList.add(words ? "pf-rw" : "pf-rv");
    }

    const seen = new IntersectionObserver((entries) => {
      let order = 0;
      for (const { isIntersecting, target } of entries) {
        if (!isIntersecting) continue;
        seen.unobserve(target);
        const words = said.get(target);
        const wait = Math.min(order, 5) * 70;
        order += 1;
        target.style.setProperty("--wait", `${wait}ms`);
        target.classList.add("is-shown");
        setTimeout(() => {
          target.classList.remove("pf-rv", "pf-rw", "is-shown");
          target.style.removeProperty("--wait");
          if (words) join(target);
        }, wait + 900 + words * 40);
      }
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.01 });
    for (const line of lines) seen.observe(line);
  }

  const PARTS = [["[data-ink]", ink], ["[data-trade]", trade], ["[data-mp4]", film], ["[data-machine]", machine], ["[data-reel]", reel], ["[data-signoff]", signoff], ["[data-ruler]", ruler], ["[data-dial]", dial], ["[data-exits]", exits], ["[data-wait]", wait], ["[data-held]", hold], ["[data-round]", rounds], ["[data-calm]", calm], ["[data-deck]", deck], ["[data-live]", live], ["[data-tilt]", tilt], ["[data-tilt]", ripple], ["[data-stretch]", stretch], ["[data-tokens]", tokens], ["[data-scrolly]", scrolly], [".pf[data-embed]", arrive]];

  /** Starts every live part inside a piece of the page. One part that fails must not take the others with it. */
  function boot(scope) {
    for (const [selector, start] of PARTS) {
      scope.querySelectorAll(selector).forEach((element) => {
        try {
          start(element);
        } catch (error) {
          setTimeout(() => { throw error; });
        }
      });
    }
  }
  boot(document);

  // An editor that swaps a block of the page in place brings markup no script has seen. Start it too.
  let asked = 0;
  new MutationObserver((records) => {
    const fresh = new Set();
    for (const { addedNodes } of records) {
      for (const node of addedNodes) {
        if (!(node instanceof Element)) continue;
        if (node.matches(".pf[data-embed]")) fresh.add(node);
        else node.querySelectorAll(".pf[data-embed]").forEach((embed) => fresh.add(embed));
      }
    }
    if (!fresh.size) return;
    // A block written after this page loaded can need rules newer than the sheet it holds: the sheet is asked for again.
    const sheet = document.querySelector('link[rel="stylesheet"][href*="case.css"]');
    if (sheet && Date.now() - asked > 4000) {
      asked = Date.now();
      const next = sheet.cloneNode();
      next.href = `${sheet.href.split("?")[0]}?v=${asked}`;
      next.addEventListener("load", () => sheet.remove());
      sheet.after(next);
    }
    for (const paper of [...under]) if (!paper.isConnected) under.delete(paper);
    document.documentElement.classList.toggle("on-paper", under.size > 0);
    // The beam is drawn by another script, which is told first so that it hears the room a new block sends.
    document.dispatchEvent(new Event("pf:embed"));
    for (const embed of fresh) {
      embed.querySelectorAll(".pf-paper").forEach((paper) => nav.observe(paper));
      boot(embed);
    }
  }).observe(document.body, { childList: true, subtree: true });
})();
