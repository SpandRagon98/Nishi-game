import { createEffect, type InteractivitySchema } from "remotion";

/**
 * Old film, lightly: the game's own film pass (apps/client/src/cine/story/Stage.tsx, FilmEffect) ported
 * to a Remotion effect, plus the scene grade's saturation and a soft vignette. Moving grain strongest in
 * the mids, faded and lifted blacks, a cold teal grade (cool), a breath of flicker, now and then a speck
 * of dust or a hairline scratch. The per-frame values come from filmAt(frame), so a render is repeatable.
 */
type FilmParams = {
  readonly seed?: number;
  readonly flicker?: number;
  readonly scratchX?: number;
  readonly scratch?: number;
  readonly cool?: number;
  readonly grain?: number;
  readonly sat?: number;
  readonly vignette?: number;
};

const schema = {
  seed: { type: "number", min: 0, max: 1, step: 0.001, default: 0, description: "Grain seed", hiddenFromList: false },
  flicker: { type: "number", min: 0.8, max: 1.2, step: 0.001, default: 1, description: "Flicker", hiddenFromList: false },
  scratchX: { type: "number", min: 0, max: 1, step: 0.01, default: 0.5, description: "Scratch x", hiddenFromList: false },
  scratch: { type: "number", min: 0, max: 0.1, step: 0.001, default: 0, description: "Scratch strength", hiddenFromList: false },
  cool: { type: "number", min: 0, max: 1, step: 0.01, default: 1, description: "Cold grade", hiddenFromList: false },
  grain: { type: "number", min: 0, max: 3, step: 0.01, default: 1.4, description: "Grain", hiddenFromList: false },
  sat: { type: "number", min: 0, max: 1.5, step: 0.01, default: 1, description: "Saturation", hiddenFromList: false },
  vignette: { type: "number", min: 0, max: 1, step: 0.01, default: 0.35, description: "Vignette", hiddenFromList: false },
} as const satisfies InteractivitySchema;

const resolve = (p: FilmParams) => ({
  seed: p.seed ?? 0,
  flicker: p.flicker ?? 1,
  scratchX: p.scratchX ?? 0.5,
  scratch: p.scratch ?? 0,
  cool: p.cool ?? 1,
  grain: p.grain ?? 1.4,
  sat: p.sat ?? 1,
  vignette: p.vignette ?? 0.35,
});

const VERT = `#version 300 es
in vec2 aPos;
out vec2 vUv;
void main() { vUv = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }`;

const FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uSource;
uniform vec2 uRes;
uniform float uSeed, uFlicker, uCool, uGrain, uSat, uVig;
uniform vec3 uScratch;
float h12(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
void main() {
  vec2 uv = vUv;
  vec4 src = texture(uSource, uv);
  vec3 c = src.rgb;
  c = mix(vec3(dot(c, vec3(0.299, 0.587, 0.114))), c, uSat);
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  // grain: clumps a touch bigger than a pixel, strongest in the mids
  vec2 px = floor(uv * uRes / 1.4);
  float g = h12(px + uSeed * 517.0) + h12(px * 1.7 + uSeed * 211.0) - 1.0;
  c *= 1.0 + g * (0.11 + 0.1 * smoothstep(0.02, 0.3, l) * (1.0 - smoothstep(0.5, 1.0, l))) * uGrain;
  c += g * 0.006 * uGrain;
  // faded stock: the blacks lifted a little, a little less colour, the light breathing
  c = mix(vec3(dot(c, vec3(0.299, 0.587, 0.114))), c, 0.9);
  c = c * 0.95 + mix(vec3(0.022, 0.018, 0.013), vec3(0.008, 0.014, 0.02), uCool);
  float lc = dot(c, vec3(0.299, 0.587, 0.114));
  c = mix(c, c * mix(vec3(0.84, 0.98, 1.08), vec3(0.96, 1.0, 1.03), smoothstep(0.04, 0.55, lc)), uCool);
  c *= uFlicker;
  // dust: one cell in a few thousand catches a speck this frame
  float aspect = uRes.x / uRes.y;
  vec2 cell = uv * vec2(aspect, 1.0) * 60.0;
  vec2 id = floor(cell);
  if (h12(id + uSeed * 97.0) > 0.9993) {
    vec2 o = vec2(h12(id + 3.1 + uSeed), h12(id + 7.7 + uSeed)) * 0.6 + 0.2;
    float s = 0.06 + 0.12 * h12(id + 1.3);
    c *= 1.0 - 0.55 * (1.0 - smoothstep(s * 0.5, s, length(fract(cell) - o)));
  }
  // a hairline scratch, some frames
  float sx = abs(uv.x - uScratch.x) * uRes.x;
  c += uScratch.z * (1.0 - smoothstep(0.4, 1.2, sx)) * (0.6 + 0.4 * h12(vec2(floor(uv.y * 90.0), uSeed)));
  // the lens falling off toward the corners
  c *= 1.0 - uVig * smoothstep(0.35, 1.05, length((uv - 0.5) * vec2(aspect, 1.0)));
  outColor = vec4(c, src.a);
}`;

type State = {
  gl: WebGL2RenderingContext;
  program: WebGLProgram;
  vao: WebGLVertexArrayObject;
  vbo: WebGLBuffer;
  texture: WebGLTexture;
  u: Record<string, WebGLUniformLocation | null>;
};

const compile = (gl: WebGL2RenderingContext, type: number, src: string) => {
  const s = gl.createShader(type)!;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`film(): ${gl.getShaderInfoLog(s)}`);
  return s;
};

export const film = createEffect<FilmParams, State>({
  type: "com.nishi.film",
  label: "film()",
  documentationLink: null,
  backend: "webgl2",
  calculateKey: (p) => `film-${Object.values(resolve(p)).join("-")}`,
  setup: (target) => {
    const gl = target.getContext("webgl2", { premultipliedAlpha: true, alpha: true, preserveDrawingBuffer: true });
    if (!gl) throw new Error("Could not get a WebGL2 context for film().");
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    const program = gl.createProgram()!;
    gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, VERT));
    gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(`film(): ${gl.getProgramInfoLog(program)}`);
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    const vbo = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const aPos = gl.getAttribLocation(program, "aPos");
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
    const texture = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) {
      gl.texParameteri(gl.TEXTURE_2D, k, v);
    }
    const u = Object.fromEntries(
      ["uSource", "uRes", "uSeed", "uFlicker", "uCool", "uGrain", "uSat", "uVig", "uScratch"].map((n) => [n, gl.getUniformLocation(program, n)]),
    );
    return { gl, program, vao, vbo, texture, u };
  },
  apply: ({ source, width, height, params, state, flipSourceY }) => {
    const p = resolve(params);
    const { gl, u } = state;
    gl.viewport(0, 0, width, height);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, flipSourceY);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, state.texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source as TexImageSource);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.useProgram(state.program);
    gl.uniform1i(u.uSource, 0);
    gl.uniform2f(u.uRes, width, height);
    gl.uniform1f(u.uSeed, p.seed);
    gl.uniform1f(u.uFlicker, p.flicker);
    gl.uniform1f(u.uCool, p.cool);
    gl.uniform1f(u.uGrain, p.grain);
    gl.uniform1f(u.uSat, p.sat);
    gl.uniform1f(u.uVig, p.vignette);
    gl.uniform3f(u.uScratch, p.scratchX, 0, p.scratch);
    gl.bindVertexArray(state.vao);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  },
  cleanup: ({ gl, program, vao, vbo, texture }) => {
    gl.deleteTexture(texture);
    gl.deleteBuffer(vbo);
    gl.deleteProgram(program);
    gl.deleteVertexArray(vao);
  },
  schema,
  validateParams: () => undefined,
});

/** the film's state at a frame: the game drives these with Math.random each frame; here a seeded run */
const mulberry = (a: number) => () => {
  a |= 0;
  a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const FRAMES: { seed: number; flicker: number; scratchX: number; scratch: number }[] = [];
{
  const rnd = mulberry(1999);
  let flick = 1;
  let left = 0;
  let x = 0.5;
  const dt = 1 / 30;
  for (let f = 0; f < 4000; f++) {
    flick += (0.965 + rnd() * 0.07 - flick) * 0.35;
    if (left > 0) left -= dt;
    else if (rnd() < dt * 0.15) {
      left = 0.25 + rnd() * 0.5;
      x = 0.1 + rnd() * 0.8;
    }
    FRAMES.push({ seed: rnd(), flicker: flick, scratchX: x, scratch: left > 0 ? 0.02 : 0 });
  }
}
export const filmAt = (frame: number) => FRAMES[Math.max(0, Math.min(FRAMES.length - 1, frame))];
