/*
 * The beam: the app's own light, as wide as the room that is left, behind a pane of glass.
 * One quad for each block that holds a canvas. It draws when the room changes, drifts for a few seconds and comes
 * to rest. Without WebGL, or without a graphics chip to run it, the still strip stays.
 */
(() => {
  "use strict";
  const lit = new WeakSet();
  const all = () => document.querySelectorAll("[data-beam]").forEach((canvas) => mount(canvas.parentElement, canvas));
  // A block written into the page after it loaded brings a canvas of its own.
  document.addEventListener("pf:embed", all);
  all();

  /** The colour the block stands on, so the dark around the light is the page's own. */
  function ground(element) {
    for (let node = element; node; node = node.parentElement) {
      const [r, g, b, a = 1] = (getComputedStyle(node).backgroundColor.match(/[\d.]+/g) ?? []).map(Number);
      if (a > 0.99) return [r / 255, g / 255, b / 255];
    }
    return [0, 0, 0];
  }

  function mount(hero, canvas) {
    if (lit.has(canvas)) return;
    lit.add(canvas);
    /** The ruler says how much room there is. A block without one says it itself. */
    const ruler = hero.querySelector("[data-ruler]") ?? hero;
    /** A block that is told its room in jumps lets the pane travel there. */
    const glides = "glide" in hero.dataset;
    /** The room may be told before the beam is there, so the last one is kept. */
    let told = null;
    const keep = ({ detail }) => { told = detail; };
    ruler.addEventListener("pf:room", keep);
    /** The section comes after the cover, so the beam is set up as it scrolls in and costs the first screen nothing. */
    const door = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      door.disconnect();
      ruler.removeEventListener("pf:room", keep);
      light();
    });
    door.observe(hero);

    function light() {
      const gl = canvas.getContext("webgl", { alpha: false, antialias: false, powerPreference: "low-power", failIfMajorPerformanceCaveat: true });
      if (!gl) return;
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");

      const VERTEX = "attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}";
      const FRAGMENT = `
precision highp float;
uniform sampler2D light;
uniform vec2 size;
uniform vec3 ground;
uniform float wall, half_, heat, time, head, read, foot, column;
float grain(vec2 p) { return fract(sin(dot(floor(p), vec2(12.9898, 78.233))) * 43758.5453); }
vec3 beam(vec2 at) {
  float u = at.x / wall;
  if (u < 0. || u > 1.) return vec3(0.);
  float v = clamp(at.y / size.y, 0., 1.);
  u += .012 * sin(v * 3.1 + time * .45) * (1. - heat * .6);
  vec3 c = texture2D(light, vec2(clamp(u, 0., 1.), v)).rgb;
  c = max(c - vec3(.05, .07, .11), 0.) * 1.12;
  float l = dot(c, vec3(.3, .55, .15));
  return mix(c, l * vec3(1.75, .62, .26), heat * .86);
}
void main() {
  vec2 at = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y);
  float d = (at.x - wall) / half_;
  vec3 c;
  if (abs(d) < 1.) {
    /* A rounded pane: it gathers the light on its left and turns it over. */
    float bend = d * abs(d);
    float reach = min(half_ * 7., wall * .8);
    float x = wall - reach * (.12 + .88 * (.5 + .5 * bend));
    c = vec3(beam(vec2(x - 5., at.y)).r, beam(vec2(x, at.y)).g, beam(vec2(x + 5., at.y)).b);
    float rim = pow(abs(d), 7.);
    c = c * (1.05 + .4 * rim) + vec3(.05) + vec3(.55, .62, .66) * rim * (.35 + .65 * smoothstep(size.y, 0., at.y));
  } else if (d <= -1.) {
    c = beam(at);
    c *= 1. - .35 * exp((at.x - wall + half_) / (half_ * 1.4));
  } else {
    /* What gets through falls off in the dark beyond it. */
    float away = (at.x - wall - half_);
    c = beam(vec2(wall - half_ * 3., at.y)) * .3 * exp(-away / (half_ * 2.6));
  }
  /* Words need a dark ground: the light is held back behind them and free everywhere else. */
  float hold = .3 - .06 * heat;
  float side = smoothstep(column * .62, column * 1.5, at.x);
  float under = smoothstep(head - 20., head + 150., at.y);
  float top = mix(hold, 1., side + under - side * under);
  float low = mix(1., mix(.42 - .2 * heat, 1., side), smoothstep(read - 120., read + 6., at.y));
  float end = 1. - smoothstep(foot - 1., foot + 1., at.y);
  c *= (.84 + .7 * heat) * top * low * end;
  c += (grain(gl_FragCoord.xy) - .5) * (.03 + .16 * dot(c, vec3(.33)));
  gl_FragColor = vec4(ground + c, 1.);
}`;

      const program = gl.createProgram();
      for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        gl.attachShader(program, shader);
      }
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
      gl.useProgram(program);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      const place = gl.getAttribLocation(program, "p");
      gl.enableVertexAttribArray(place);
      gl.vertexAttribPointer(place, 2, gl.FLOAT, false, 0, 0);
      const at = Object.fromEntries(["size", "ground", "wall", "half_", "heat", "time", "head", "read", "foot", "column"].map((name) => [name, gl.getUniformLocation(program, name)]));

      let wall = told?.wall ?? 0;
      /** Where the pane is drawn, which trails the room in a block that glides. */
      let shown = wall;
      let share = told?.share ?? 1;
      let scale = 1;
      let frame = 0;
      let last = 0;
      let inView = false;
      let ready = false;
      /** The light waits to be seen before it opens. */
      let arrived = false;
      /** The light opens once, from a thread to where the ruler stands. */
      let opened = reduce.matches ? 1 : 0;
      let since = 0;
      /** The drift runs on its own clock, which slows to a stop once nobody is pulling. */
      const REST = 4000;
      let restAt = 0;
      let drift = 0;
      /** Four late frames in a row while it opens: this device draws on request only. */
      let late = 0;
      let slow = false;

      function measure() {
        const box = hero.getBoundingClientRect();
        // The light is soft, so a lower density looks the same and costs less.
        scale = Math.min(window.devicePixelRatio || 1, box.width > 900 ? 1.25 : 1.75);
        canvas.width = Math.round(box.width * scale);
        canvas.height = Math.round(box.height * scale);
        gl.viewport(0, 0, canvas.width, canvas.height);
        // Without a heading, a reading or a ruler of its own, the whole block is words: the light is held all the way down.
        const edge = (selector, side, other) => {
          const part = hero.querySelector(selector);
          return (part ? part.getBoundingClientRect()[side] - box.top : other) * scale;
        };
        gl.uniform2f(at.size, canvas.width, canvas.height);
        gl.uniform3f(at.ground, ...ground(hero));
        gl.uniform1f(at.head, edge("[data-hero-head]", "bottom", box.height));
        gl.uniform1f(at.read, edge("[data-hero-read]", "top", box.height + 400));
        gl.uniform1f(at.foot, edge("[data-slider]", "top", box.height + 4));
        gl.uniform1f(at.half_, (box.width > 900 ? 36 : 20) * scale);
        gl.uniform1f(at.column, (box.width > 900 ? box.width * 0.5 : box.width * 2) * scale);
      }

      function draw(time) {
        frame = 0;
        if (!ready) return;
        if (!since && arrived) {
          since = time;
          restAt = time + REST;
        }
        late = opened > 0 && opened < 1 && last && time - last > 30 ? late + 1 : 0;
        if (late > 3 && !slow) {
          slow = true;
          document.documentElement.classList.add("slow-beam");
        }
        if (slow) opened = 1;
        const energy = reduce.matches || slow ? 0 : Math.min(1, Math.max(0, (restAt - time) / 1500));
        drift += (Math.min(64, time - last) / 1000) * energy;
        if (opened < 1 && arrived) opened = Math.min(1, (time - since) / 1400);
        const ease = 1 - (1 - opened) ** 4;
        shown = glides && !reduce.matches && last ? shown + (wall - shown) * (1 - Math.exp(-Math.min(64, time - last) / 150)) : wall;
        const moving = Math.abs(wall - shown) > 0.5;
        gl.uniform1f(at.wall, shown * scale * (0.06 + 0.94 * ease));
        gl.uniform1f(at.heat, Math.min(1, Math.max(0, (0.3 - share) / 0.22)));
        gl.uniform1f(at.time, drift);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        last = time;
        if (arrived && (opened < 1 || energy > 0 || moving) && inView) frame = requestAnimationFrame(idle);
      }

      function idle(time) {
        if (opened < 1 || wall !== shown || time - last > 32) draw(time);
        else frame = requestAnimationFrame(idle);
      }

      const ask = () => { if (!frame) frame = requestAnimationFrame(draw); };

      ruler.addEventListener("pf:room", ({ detail }) => {
        wall = detail.wall;
        share = detail.share;
        restAt = performance.now() + REST;
        if (!ready) return;
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(draw);
      });
      new ResizeObserver(() => { measure(); ask(); }).observe(hero);
      new IntersectionObserver((entries) => {
        const entry = entries[entries.length - 1];
        inView = entry.isIntersecting;
        arrived = arrived || entry.intersectionRatio >= 0.4;
        if (inView) ask();
      }, { threshold: [0, 0.4] }).observe(hero);
      canvas.addEventListener("webglcontextlost", () => { ready = false; delete hero.dataset.lit; });

      const image = new Image();
      image.onload = () => {
        gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, image);
        for (const [key, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, key, value);
        ready = true;
        measure();
        hero.dataset.lit = "";
        ask();
      };
      image.src = "data:image/webp;base64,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";
    }
  }
})();
