import type { Shape } from "./geometry";

/**
 * The top rung of the ladder: a WebGL2 shader that draws the backdrop and the glass
 * in one pass. Each shape is a signed distance field; the shader bends the backdrop
 * at the rim, splits colour slightly at the edge, frosts the body from the backdrop's
 * mipmaps, adds a specular rim lit from the top left and a soft float shadow, and
 * veils itself over bright content so labels stay legible. Shapes closer than the
 * merge distance flow into each other through a smooth union.
 */

export const MAX_SHAPES = 3;

export interface LensMaterial {
  /** Frost strength as a mip level of the backdrop. */
  readonly blurLevel: number;
  /** Tint colour, 0 to 1 channels, and its strength. */
  readonly tint: readonly [number, number, number];
  readonly tintAmount: number;
  /** Rim refraction in CSS pixels. */
  readonly refraction: number;
  /** Colour split at the rim, 0 to 1. */
  readonly dispersion: number;
  readonly specular: number;
  /** Colour the legibility veil darkens toward (the canvas token). */
  readonly veil: readonly [number, number, number];
  /** Maximum strength of the legibility veil. */
  readonly veilAmount: number;
}

export interface LensFrame {
  readonly source: TexImageSource;
  /** Stage size in CSS pixels. */
  readonly width: number;
  readonly height: number;
  readonly pixelRatio: number;
  readonly shapes: readonly Shape[];
  /** Distance under which shapes start to merge, in CSS pixels. */
  readonly mergeDistance: number;
  readonly material: LensMaterial;
}

const VERTEX = `#version 300 es
in vec2 aPosition;
void main() { gl_Position = vec4(aPosition, 0.0, 1.0); }
`;

const FRAGMENT = `#version 300 es
precision highp float;

uniform sampler2D uScene;
uniform vec2 uSize;
uniform float uRatio;
uniform vec4 uRect[${MAX_SHAPES}];
uniform float uRadius[${MAX_SHAPES}];
uniform int uCount;
uniform float uMerge;
uniform float uBlur;
uniform vec3 uTint;
uniform float uTintAmount;
uniform float uRefraction;
uniform float uDispersion;
uniform float uSpecular;
uniform vec3 uVeil;
uniform float uVeilAmount;

out vec4 outColor;

float roundedRect(vec2 p, vec4 rect, float radius) {
  vec2 half_ = rect.zw * 0.5;
  float r = min(radius, min(half_.x, half_.y));
  vec2 q = abs(p - (rect.xy + half_)) - half_ + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

float smoothMin(float a, float b, float k) {
  if (k <= 0.0) return min(a, b);
  float h = max(k - abs(a - b), 0.0) / k;
  return min(a, b) - h * h * k * 0.25;
}

float field(vec2 p) {
  float d = 1e5;
  for (int i = 0; i < ${MAX_SHAPES}; i++) {
    if (i >= uCount) break;
    d = smoothMin(d, roundedRect(p, uRect[i], uRadius[i]), uMerge);
  }
  return d;
}

vec3 scene(vec2 p, float lod) {
  return textureLod(uScene, clamp(p / uSize, vec2(0.0), vec2(1.0)), lod).rgb;
}

float luminance(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }

void main() {
  vec2 p = vec2(gl_FragCoord.x, uSize.y * uRatio - gl_FragCoord.y) / uRatio;
  float d = field(p);
  vec3 backdrop = scene(p, 0.0);

  // Float shadow under the glass: soft, offset down, only outside the shape.
  float shadowDistance = field(p - vec2(0.0, 6.0));
  float shadow = (1.0 - smoothstep(-4.0, 22.0, shadowDistance)) * 0.32 * step(0.0, d);
  vec3 outside = backdrop * (1.0 - shadow);

  if (d > 1.5) {
    outColor = vec4(outside, 1.0);
    return;
  }

  float e = 0.75;
  vec2 normal = normalize(vec2(field(p + vec2(e, 0.0)) - field(p - vec2(e, 0.0)),
                               field(p + vec2(0.0, e)) - field(p - vec2(0.0, e))) + 1e-6);
  float bezel = 16.0;
  float depth = clamp(-d / bezel, 0.0, 1.0);
  float rim = (1.0 - depth) * (1.0 - depth);

  // Refraction: the rim shows content from just beyond the edge, compressed.
  vec2 bend = normal * rim * uRefraction;
  vec2 offsetR = bend * (1.0 + uDispersion);
  vec2 offsetB = bend * (1.0 - uDispersion);

  // Frost from the backdrop's mipmaps, with a small rotated disc of taps.
  vec3 body = vec3(0.0);
  const int TAPS = 6;
  for (int i = 0; i < TAPS; i++) {
    float a = 6.2831853 * (float(i) + 0.5) / float(TAPS);
    vec2 tap = vec2(cos(a), sin(a)) * (1.5 + uBlur * 1.6);
    body.r += scene(p + offsetR + tap, uBlur).r;
    body.g += scene(p + bend + tap, uBlur).g;
    body.b += scene(p + offsetB + tap, uBlur).b;
  }
  body /= float(TAPS);

  // Adaptive veil: darken over bright backdrops so white labels keep their contrast.
  float around = luminance(scene(p, 6.5));
  float veil = smoothstep(0.08, 0.35, around) * uVeilAmount;
  vec3 glass = mix(body, uTint, uTintAmount);
  glass = mix(glass, uVeil, veil);

  // Specular: a bright rim lit from the top left, a fainter return on the far side.
  vec2 light = normalize(vec2(-1.0, -1.25));
  float facing = dot(normal, light);
  float edgeLine = 1.0 - smoothstep(0.0, 2.2, -d);
  float sheen = 1.0 - smoothstep(0.0, bezel, -d);
  float spec = edgeLine * (0.22 + 0.78 * pow(max(facing, 0.0), 1.6))
             + edgeLine * 0.35 * pow(max(-facing, 0.0), 2.0)
             + sheen * 0.10 * pow(max(facing, 0.0), 3.0);
  glass += vec3(spec * uSpecular);

  float coverage = clamp(0.5 - d * uRatio, 0.0, 1.0);
  outColor = vec4(mix(outside, glass, coverage), 1.0);
}
`;

export class LensRenderer {
  private readonly gl: WebGL2RenderingContext;
  private readonly program: WebGLProgram;
  private readonly texture: WebGLTexture;
  private readonly buffer: WebGLBuffer;
  private readonly uniforms: Record<string, WebGLUniformLocation | null>;
  private readonly rect = new Float32Array(MAX_SHAPES * 4);
  private readonly radius = new Float32Array(MAX_SHAPES);

  /** Returns `undefined` when WebGL2 or the shader is not available. */
  static create(canvas: HTMLCanvasElement): LensRenderer | undefined {
    const gl = canvas.getContext("webgl2", { antialias: false, alpha: false, premultipliedAlpha: false, powerPreference: "high-performance" });
    if (!gl) return undefined;
    try {
      return new LensRenderer(gl);
    } catch {
      return undefined;
    }
  }

  private constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.program = link(gl, compile(gl, gl.VERTEX_SHADER, VERTEX), compile(gl, gl.FRAGMENT_SHADER, FRAGMENT));
    const buffer = gl.createBuffer();
    const texture = gl.createTexture();
    if (!buffer || !texture) throw new Error("WebGL resources unavailable");
    this.buffer = buffer;
    this.texture = texture;

    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const position = gl.getAttribLocation(this.program, "aPosition");
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    const names = [
      "uScene", "uSize", "uRatio", "uRect", "uRadius", "uCount", "uMerge", "uBlur", "uTint", "uTintAmount",
      "uRefraction", "uDispersion", "uSpecular", "uVeil", "uVeilAmount",
    ];
    this.uniforms = Object.fromEntries(names.map((name) => [name, gl.getUniformLocation(this.program, name)]));
  }

  /** The GPU the browser reports, when it exposes it. Software renderers show up here. */
  rendererName(): string {
    const gl = this.gl;
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    const name: unknown = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    return typeof name === "string" ? name : "Unknown";
  }

  isContextLost(): boolean {
    return this.gl.isContextLost();
  }

  render(frame: LensFrame): void {
    const gl = this.gl;
    const u = this.uniforms;
    const canvas = gl.canvas;
    const width = Math.round(frame.width * frame.pixelRatio);
    const height = Math.round(frame.height * frame.pixelRatio);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    gl.viewport(0, 0, width, height);
    gl.useProgram(this.program);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, frame.source);
    gl.generateMipmap(gl.TEXTURE_2D);

    const count = Math.min(MAX_SHAPES, frame.shapes.length);
    this.rect.fill(0);
    this.radius.fill(0);
    for (let index = 0; index < count; index += 1) {
      const shape = frame.shapes[index];
      if (!shape) continue;
      this.rect.set([shape.x, shape.y, shape.width, shape.height], index * 4);
      this.radius[index] = shape.radius;
    }

    const m = frame.material;
    gl.uniform1i(u.uScene ?? null, 0);
    gl.uniform2f(u.uSize ?? null, frame.width, frame.height);
    gl.uniform1f(u.uRatio ?? null, frame.pixelRatio);
    gl.uniform4fv(u.uRect ?? null, this.rect);
    gl.uniform1fv(u.uRadius ?? null, this.radius);
    gl.uniform1i(u.uCount ?? null, count);
    gl.uniform1f(u.uMerge ?? null, frame.mergeDistance);
    gl.uniform1f(u.uBlur ?? null, m.blurLevel);
    gl.uniform3f(u.uTint ?? null, m.tint[0], m.tint[1], m.tint[2]);
    gl.uniform1f(u.uTintAmount ?? null, m.tintAmount);
    gl.uniform1f(u.uRefraction ?? null, m.refraction);
    gl.uniform1f(u.uDispersion ?? null, m.dispersion);
    gl.uniform1f(u.uSpecular ?? null, m.specular);
    gl.uniform3f(u.uVeil ?? null, m.veil[0], m.veil[1], m.veil[2]);
    gl.uniform1f(u.uVeilAmount ?? null, m.veilAmount);

    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  dispose(): void {
    const gl = this.gl;
    gl.deleteTexture(this.texture);
    gl.deleteBuffer(this.buffer);
    gl.deleteProgram(this.program);
  }
}

function compile(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error("Cannot create shader");
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader) ?? "unknown error";
    gl.deleteShader(shader);
    throw new Error(`Shader did not compile: ${log}`);
  }
  return shader;
}

function link(gl: WebGL2RenderingContext, vertex: WebGLShader, fragment: WebGLShader): WebGLProgram {
  const program = gl.createProgram();
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(program) ?? "unknown error";
    gl.deleteProgram(program);
    throw new Error(`Program did not link: ${log}`);
  }
  return program;
}
