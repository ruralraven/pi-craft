// Minimal WebGL1 renderer for Pi Craft v2:
// Sky + Square Sun & Moon + Stars + Drifting Blocky Clouds + Warm Torch Light + Animated Water
// + Mining Cracks + Blocky Mobs + Spinning 3D Drops + First-Person 3D Hand/Held Item!
import { BLOCKS, TILE, isBlock, itemColor, getToolInfo } from './blocks.js';
import { ATLAS_TILES, ATLAS_PX, FLOATS_PER_VERTEX } from './mesher.js';

const INSET = 0.5 / ATLAS_PX;

const VS = [
  'attribute vec3 aPos;',
  'attribute vec2 aUv;',
  'attribute vec4 aLight;',
  'uniform mat4 uProj;',
  'uniform mat4 uView;',
  'uniform vec3 uOffset;',
  'varying vec2 vUv;',
  'varying vec4 vLight;',
  'varying float vDist;',
  'varying vec3 vWorld;',
  'void main() {',
  '  vec3 world = aPos + uOffset;',
  '  vec4 viewPos = uView * vec4(world, 1.0);',
  '  gl_Position = uProj * viewPos;',
  '  vUv = aUv;',
  '  vLight = aLight;',
  '  vDist = length(viewPos.xyz);',
  '  vWorld = world;',
  '}',
].join('\n');

const FS = [
  'precision mediump float;',
  'uniform sampler2D uAtlas;',
  'uniform vec3 uFogColor;',
  'uniform float uFogNear;',
  'uniform float uFogFar;',
  'uniform float uDaylight;',
  'uniform vec3 uSunTint;',
  'uniform float uAlphaCut;',
  'uniform float uOpacity;',
  'uniform float uTime;',
  'uniform float uWater;',
  'varying vec2 vUv;',
  'varying vec4 vLight;',
  'varying float vDist;',
  'varying vec3 vWorld;',
  'void main() {',
  '  vec2 uv = vUv;',
  '  vec4 tex = texture2D(uAtlas, uv);',
  '  if (tex.a < uAlphaCut) discard;',
  '  float shimmer = uWater > 0.5 ? (0.94 + 0.08 * sin(vWorld.x * 1.9 + uTime * 2.6 + cos(vWorld.z * 1.7 - uTime * 1.8))) : 1.0;',
  '  vec3 skyL = vec3(mix(0.20, 1.0, vLight.z) * uDaylight) * uSunTint;',
  '  vec3 torchL = vec3(1.0, 0.85, 0.58) * vLight.w * 1.15;',
  '  vec3 light = max(skyL, torchL);',
  '  vec3 col = tex.rgb * shimmer * vLight.x * vLight.y * light;',
  '  float fog = clamp((vDist - uFogNear) / max(0.001, uFogFar - uFogNear), 0.0, 1.0);',
  '  fog = fog * fog * (3.0 - 2.0 * fog);',
  '  col = mix(col, uFogColor, fog);',
  '  gl_FragColor = vec4(col, tex.a * uOpacity);',
  '}',
].join('\n');

const BOX_VS = [
  'attribute vec3 aPos;',
  'attribute vec3 aNormal;',
  'attribute vec3 aColor;',
  'uniform mat4 uProj;',
  'uniform mat4 uView;',
  'uniform mat4 uModel;',
  'varying vec3 vColor;',
  'varying float vShade;',
  'varying float vDist;',
  'void main() {',
  '  vec4 wp = uModel * vec4(aPos, 1.0);',
  '  vec4 vp = uView * wp;',
  '  gl_Position = uProj * vp;',
  '  vec3 n = normalize(mat3(uModel) * aNormal);',
  '  vShade = n.y > 0.5 ? 1.0 : (n.y < -0.5 ? 0.55 : (abs(n.z) > 0.5 ? 0.84 : 0.72));',
  '  vColor = aColor;',
  '  vDist = length(vp.xyz);',
  '}',
].join('\n');

const BOX_FS = [
  'precision mediump float;',
  'uniform vec3 uFogColor;',
  'uniform float uFogNear;',
  'uniform float uFogFar;',
  'uniform float uLight;',
  'uniform float uAlpha;',
  'uniform float uFog;',
  'varying vec3 vColor;',
  'varying float vShade;',
  'varying float vDist;',
  'void main() {',
  '  vec3 col = vColor * vShade * uLight;',
  '  if (uFog > 0.5) {',
  '    float fog = clamp((vDist - uFogNear) / max(0.001, uFogFar - uFogNear), 0.0, 1.0);',
  '    col = mix(col, uFogColor, fog * fog);',
  '  }',
  '  gl_FragColor = vec4(col, uAlpha);',
  '}',
].join('\n');

const LINE_VS = 'attribute vec3 aPos; uniform mat4 uProj; uniform mat4 uView; void main(){ gl_Position = uProj * uView * vec4(aPos, 1.0); }';
const LINE_FS = 'precision mediump float; uniform vec4 uColor; void main(){ gl_FragColor = uColor; }';

const PART_VS = [
  'attribute vec3 aPos;',
  'attribute vec3 aColor;',
  'uniform mat4 uProj;',
  'uniform mat4 uView;',
  'uniform float uSize;',
  'varying vec3 vColor;',
  'void main() {',
  '  vec4 vp = uView * vec4(aPos, 1.0);',
  '  gl_Position = uProj * vp;',
  '  gl_PointSize = uSize / max(1.0, -vp.z) * 40.0;',
  '  vColor = aColor;',
  '}',
].join('\n');
const PART_FS = 'precision mediump float; uniform float uAlpha; varying vec3 vColor; void main(){ gl_FragColor = vec4(vColor, uAlpha); }';

const SKY_VS = [
  'attribute vec3 aPos;',
  'uniform mat4 uProj;',
  'uniform mat4 uViewRot;',
  'varying float vY;',
  'void main() {',
  '  vec4 p = uProj * uViewRot * vec4(aPos * 300.0, 1.0);',
  '  gl_Position = p.xyww;',
  '  vY = aPos.y;',
  '}',
].join('\n');
const SKY_FS = [
  'precision mediump float;',
  'uniform vec3 uTop;',
  'uniform vec3 uHorizon;',
  'varying float vY;',
  'void main() {',
  '  float t = clamp(vY * 1.6, 0.0, 1.0);',
  '  gl_FragColor = vec4(mix(uHorizon, uTop, t), 1.0);',
  '}',
].join('\n');

function compile(gl, type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh);
    console.error('Shader compile error: ' + log);
    throw new Error('Shader compile error: ' + log);
  }
  return sh;
}

function program(gl, vs, fs) {
  const p = gl.createProgram();
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vs));
  gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(p);
    console.error('Program link error: ' + log);
    throw new Error('Program link error: ' + log);
  }
  return p;
}

export function perspective(out, fovy, aspect, near, far) {
  const f = 1 / Math.tan(fovy / 2);
  out.fill(0);
  out[0] = f / aspect;
  out[5] = f;
  out[10] = (far + near) / (near - far);
  out[11] = -1;
  out[14] = (2 * far * near) / (near - far);
  return out;
}

export function lookAt(out, eye, center, up) {
  let zx = eye[0] - center[0], zy = eye[1] - center[1], zz = eye[2] - center[2];
  let l = Math.hypot(zx, zy, zz) || 1;
  zx /= l; zy /= l; zz /= l;
  let xx = up[1] * zz - up[2] * zy, xy = up[2] * zx - up[0] * zz, xz = up[0] * zy - up[1] * zx;
  l = Math.hypot(xx, xy, xz) || 1;
  xx /= l; xy /= l; xz /= l;
  const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
  out[0] = xx; out[1] = yx; out[2] = zx; out[3] = 0;
  out[4] = xy; out[5] = yy; out[6] = zy; out[7] = 0;
  out[8] = xz; out[9] = yz; out[10] = zz; out[11] = 0;
  out[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
  out[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
  out[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
  out[15] = 1;
  return out;
}

function mat4Identity(out) {
  out.fill(0);
  out[0] = out[5] = out[10] = out[15] = 1;
  return out;
}

function mat4Mul(out, a, b) {
  const r = new Float32Array(16);
  for (let c = 0; c < 4; c++) {
    for (let row = 0; row < 4; row++) {
      r[c * 4 + row] =
        a[0 * 4 + row] * b[c * 4 + 0] +
        a[1 * 4 + row] * b[c * 4 + 1] +
        a[2 * 4 + row] * b[c * 4 + 2] +
        a[3 * 4 + row] * b[c * 4 + 3];
    }
  }
  out.set(r);
  return out;
}

function mat4TRS(tx, ty, tz, rx, ry, rz, sx, sy, sz) {
  const m = new Float32Array(16);
  const cx = Math.cos(rx), sxr = Math.sin(rx);
  const cy = Math.cos(ry), syr = Math.sin(ry);
  const cz = Math.cos(rz), szr = Math.sin(rz);
  // R = Ry * Rx * Rz
  const r00 = cy * cz + syr * sxr * szr, r01 = cx * szr, r02 = -syr * cz + cy * sxr * szr;
  const r10 = -cy * szr + syr * sxr * cz, r11 = cx * cz, r12 = syr * szr + cy * sxr * cz;
  const r20 = syr * cx, r21 = -sxr, r22 = cy * cx;
  m[0] = r00 * sx; m[1] = r01 * sx; m[2] = r02 * sx; m[3] = 0;
  m[4] = r10 * sy; m[5] = r11 * sy; m[6] = r12 * sy; m[7] = 0;
  m[8] = r20 * sz; m[9] = r21 * sz; m[10] = r22 * sz; m[11] = 0;
  m[12] = tx; m[13] = ty; m[14] = tz; m[15] = 1;
  return m;
}

function uploadMesh(gl, mesh) {
  if (!mesh || mesh.indexCount === 0) return null;
  const vbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, mesh.vertices, gl.STATIC_DRAW);
  const ibo = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);
  return { vbo, ibo, count: mesh.indexCount, type: mesh.indices instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT };
}

// Helper to append a colored unit box (pos3 + normal3 + color3 = 9 floats * 36 verts)
function pushBox(arr, cx, cy, cz, wx, wy, wz, col) {
  const x0 = cx - wx / 2, x1 = cx + wx / 2;
  const y0 = cy - wy / 2, y1 = cy + wy / 2;
  const z0 = cz - wz / 2, z1 = cz + wz / 2;
  const [r, g, b] = col;
  const face = (p0, p1, p2, p3, n) => {
    arr.push(
      p0[0],p0[1],p0[2], n[0],n[1],n[2], r,g,b,
      p1[0],p1[1],p1[2], n[0],n[1],n[2], r,g,b,
      p2[0],p2[1],p2[2], n[0],n[1],n[2], r,g,b,
      p0[0],p0[1],p0[2], n[0],n[1],n[2], r,g,b,
      p2[0],p2[1],p2[2], n[0],n[1],n[2], r,g,b,
      p3[0],p3[1],p3[2], n[0],n[1],n[2], r,g,b
    );
  };
  face([x0,y0,z1],[x1,y0,z1],[x1,y1,z1],[x0,y1,z1],[0,0,1]);
  face([x1,y0,z0],[x0,y0,z0],[x0,y1,z0],[x1,y1,z0],[0,0,-1]);
  face([x1,y0,z1],[x1,y0,z0],[x1,y1,z0],[x1,y1,z1],[1,0,0]);
  face([x0,y0,z0],[x0,y0,z1],[x0,y1,z1],[x0,y1,z0],[-1,0,0]);
  face([x0,y1,z1],[x1,y1,z1],[x1,y1,z0],[x0,y1,z0],[0,1,0]);
  face([x0,y0,z0],[x1,y0,z0],[x1,y0,z1],[x0,y0,z1],[0,-1,0]);
}

function buildTexturedCube(block, size = 1) {
  const s = size / 2;
  const verts = [];
  const tileSize = 1 / ATLAS_TILES;
  const faceData = [
    { tile: block.side, shade: 0.76, p: [[s,-s,s],[s,-s,-s],[s,s,-s],[s,s,s]] },
    { tile: block.side, shade: 0.76, p: [[-s,-s,-s],[-s,-s,s],[-s,s,s],[-s,s,-s]] },
    { tile: block.top, shade: 1.0, p: [[-s,s,s],[s,s,s],[s,s,-s],[-s,s,-s]] },
    { tile: block.bottom, shade: 0.55, p: [[-s,-s,-s],[s,-s,-s],[s,-s,s],[-s,-s,s]] },
    { tile: block.side, shade: 0.88, p: [[-s,-s,s],[s,-s,s],[s,s,s],[-s,s,s]] },
    { tile: block.side, shade: 0.88, p: [[s,-s,-s],[-s,-s,-s],[-s,s,-s],[s,s,-s]] },
  ];
  const uvs = [[0,1],[1,1],[1,0],[0,0]];
  for (const f of faceData) {
    const tu = (f.tile % ATLAS_TILES) / ATLAS_TILES;
    const tv = Math.floor(f.tile / ATLAS_TILES) / ATLAS_TILES;
    const glow = block.glow ? 1 : 0;
    const idx = [0,1,2, 0,2,3];
    for (const k of idx) {
      const pt = f.p[k];
      const u = tu + INSET + uvs[k][0] * (tileSize - 2 * INSET);
      const v = tv + INSET + uvs[k][1] * (tileSize - 2 * INSET);
      verts.push(pt[0], pt[1], pt[2], u, v, f.shade, 1, 1, glow);
    }
  }
  return new Float32Array(verts);
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    const opts = { antialias: false, alpha: false, depth: true, stencil: false, powerPreference: 'low-power', preserveDrawingBuffer: false };
    const gl = canvas.getContext('webgl', opts) || canvas.getContext('experimental-webgl', opts);
    if (!gl) throw new Error('WebGL is not available');
    this.gl = gl;
    this.uint32 = !!gl.getExtension('OES_element_index_uint');

    this.prog = program(gl, VS, FS);
    this.boxProg = program(gl, BOX_VS, BOX_FS);
    this.lineProg = program(gl, LINE_VS, LINE_FS);
    this.partProg = program(gl, PART_VS, PART_FS);
    this.skyProg = program(gl, SKY_VS, SKY_FS);

    const a = (p, n) => gl.getAttribLocation(p, n);
    const u = (p, n) => gl.getUniformLocation(p, n);
    this.attr = { pos: a(this.prog, 'aPos'), uv: a(this.prog, 'aUv'), light: a(this.prog, 'aLight') };
    this.uni = {};
    for (const n of ['uProj', 'uView', 'uOffset', 'uAtlas', 'uFogColor', 'uFogNear', 'uFogFar', 'uDaylight', 'uSunTint', 'uAlphaCut', 'uOpacity', 'uTime', 'uWater']) {
      this.uni[n] = u(this.prog, n);
    }
    this.boxAttr = { pos: a(this.boxProg, 'aPos'), normal: a(this.boxProg, 'aNormal'), color: a(this.boxProg, 'aColor') };
    this.boxUni = {
      proj: u(this.boxProg, 'uProj'), view: u(this.boxProg, 'uView'), model: u(this.boxProg, 'uModel'),
      fogColor: u(this.boxProg, 'uFogColor'), fogNear: u(this.boxProg, 'uFogNear'), fogFar: u(this.boxProg, 'uFogFar'),
      light: u(this.boxProg, 'uLight'), alpha: u(this.boxProg, 'uAlpha'), fog: u(this.boxProg, 'uFog'),
    };
    this.lineAttr = a(this.lineProg, 'aPos');
    this.lineUni = { proj: u(this.lineProg, 'uProj'), view: u(this.lineProg, 'uView'), color: u(this.lineProg, 'uColor') };
    this.partAttr = { pos: a(this.partProg, 'aPos'), color: a(this.partProg, 'aColor') };
    this.partUni = { proj: u(this.partProg, 'uProj'), view: u(this.partProg, 'uView'), size: u(this.partProg, 'uSize'), alpha: u(this.partProg, 'uAlpha') };
    this.skyAttr = a(this.skyProg, 'aPos');
    this.skyUni = { proj: u(this.skyProg, 'uProj'), view: u(this.skyProg, 'uViewRot'), top: u(this.skyProg, 'uTop'), horizon: u(this.skyProg, 'uHorizon') };

    this.proj = new Float32Array(16);
    this.view = new Float32Array(16);
    this.idMat = mat4Identity(new Float32Array(16));
    this.chunks = new Map();
    this.texture = null;

    this.lineBuf = gl.createBuffer();
    this.partBuf = gl.createBuffer();
    this.dynBuf = gl.createBuffer();
    this.crackBuf = gl.createBuffer();

    // Sky cube
    this.skyBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.skyBuf);
    const s = 1, cube = [];
    for (const f of [
      [-s,-s,-s, s,-s,-s, s,s,-s, -s,-s,-s, s,s,-s, -s,s,-s],
      [-s,-s,s, s,s,s, s,-s,s, -s,-s,s, -s,s,s, s,s,s],
      [-s,-s,-s, -s,s,-s, -s,s,s, -s,-s,-s, -s,s,s, -s,-s,s],
      [s,-s,-s, s,s,s, s,s,-s, s,-s,-s, s,-s,s, s,s,s],
      [-s,s,-s, s,s,-s, s,s,s, -s,s,-s, s,s,s, -s,s,s],
      [-s,-s,-s, s,-s,s, s,-s,-s, -s,-s,-s, -s,-s,s, s,-s,s],
    ]) cube.push(...f);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(cube), gl.STATIC_DRAW);

    // Stars
    this.stars = this.makeStars();
    this.starBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.starBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.stars, gl.STATIC_DRAW);
    this.starCount = this.stars.length / 6;

    // Cloud slabs (two detail levels)
    this.clouds = this.makeClouds(22);
    this.cloudsLite = this.makeClouds(10);
    this.cloudBuf = gl.createBuffer();
    this.cloudLiteBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.cloudBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.clouds, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.cloudLiteBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.cloudsLite, gl.STATIC_DRAW);

    // Sun (bright core + warm glow halo) & Cratered Square Moon
    const sunArr = [], sunHaloArr = [], moonArr = [];
    pushBox(sunArr, 0, 0, 0, 20, 20, 1.2, [1.0, 0.97, 0.78]);
    pushBox(sunHaloArr, 0, 0, -0.8, 34, 34, 0.8, [1.0, 0.84, 0.44]);
    pushBox(moonArr, 0, 0, 0, 16, 16, 1.2, [0.92, 0.94, 1.0]);
    // Moon craters on both faces
    pushBox(moonArr, -3.5, 3.0, 0, 4.2, 4.2, 1.5, [0.74, 0.78, 0.86]);
    pushBox(moonArr, 3.8, -2.5, 0, 3.6, 3.2, 1.5, [0.72, 0.76, 0.84]);
    pushBox(moonArr, 2.2, 4.2, 0, 2.4, 2.4, 1.5, [0.78, 0.81, 0.89]);
    pushBox(moonArr, -4.2, -3.8, 0, 2.8, 2.4, 1.5, [0.76, 0.80, 0.88]);
    this.sunBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.sunBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(sunArr), gl.STATIC_DRAW);
    this.sunVerts = sunArr.length / 9;
    this.sunHaloBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.sunHaloBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(sunHaloArr), gl.STATIC_DRAW);
    this.sunHaloVerts = sunHaloArr.length / 9;
    this.moonBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.moonBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(moonArr), gl.STATIC_DRAW);
    this.moonVerts = moonArr.length / 9;

    // Soft circular contact shadow disc (12-segment fan on XZ plane)
    const shArr = [];
    const segs = 12;
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1) / segs) * Math.PI * 2;
      shArr.push(
        0, 0, 0, 0, 1, 0, 0.04, 0.05, 0.07,
        Math.cos(a0), 0, Math.sin(a0), 0, 1, 0, 0.04, 0.05, 0.07,
        Math.cos(a1), 0, Math.sin(a1), 0, 1, 0, 0.04, 0.05, 0.07
      );
    }
    this.shadowBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.shadowBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(shArr), gl.STATIC_DRAW);
    this.shadowVerts = shArr.length / 9;

    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.disable(gl.CULL_FACE);
  }

  makeStars() {
    const arr = [];
    let seed = 99;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let i = 0; i < 360; i++) {
      const th = rnd() * Math.PI * 2;
      const y = rnd() * 0.92 + 0.04;
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      const b = 0.5 + rnd() * 0.5;
      const tint = rnd();
      const cr = tint < 0.2 ? b * 1.0 : tint < 0.4 ? b * 0.85 : b;
      const cg = tint < 0.2 ? b * 0.92 : tint < 0.4 ? b * 0.94 : b;
      const cb = tint < 0.2 ? b * 0.78 : b;
      arr.push(Math.cos(th) * r * 280, y * 280, Math.sin(th) * r * 280, cr, cg, cb);
    }
    return new Float32Array(arr);
  }

  makeClouds(count) {
    const arr = [];
    let seed = 4242;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let i = 0; i < count; i++) {
      const cx = (rnd() - 0.5) * 160;
      const cz = (rnd() - 0.5) * 160;
      const w = 10 + Math.floor(rnd() * 14);
      const d = 8 + Math.floor(rnd() * 10);
      // Shaded 3D layered voxel cloud: cool darker base + bright puffy upper crown
      pushBox(arr, cx, -0.7, cz, w, 1.6, d, [0.85, 0.89, 0.96]);
      pushBox(arr, cx, 0.85, cz, w * 0.82, 1.8, d * 0.78, [0.99, 0.995, 1.0]);
      if (rnd() < 0.75) {
        const ox = (rnd() - 0.5) * w * 0.55;
        const oz = (rnd() - 0.5) * d * 0.55;
        pushBox(arr, cx + ox, -0.5, cz + oz, w * 0.62, 1.5, d * 0.62, [0.87, 0.90, 0.96]);
        pushBox(arr, cx + ox * 0.8, 1.45, cz + oz * 0.8, w * 0.48, 1.5, d * 0.48, [1.0, 1.0, 1.0]);
      }
    }
    return new Float32Array(arr);
  }

  setAtlas(canvas) {
    const gl = this.gl;
    if (this.texture) gl.deleteTexture(this.texture);
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.texture = tex;
  }

  resize(width, height, dprCap) {
    const dpr = Math.min(window.devicePixelRatio || 1, dprCap);
    const w = Math.max(1, Math.floor(width * dpr));
    const h = Math.max(1, Math.floor(height * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.gl.viewport(0, 0, w, h);
    this.aspect = w / h;
  }

  setChunkMesh(key, meshes) {
    const gl = this.gl;
    this.deleteChunk(key);
    this.chunks.set(key, {
      opaque: uploadMesh(gl, meshes.opaque),
      cutout: uploadMesh(gl, meshes.cutout),
      water: uploadMesh(gl, meshes.water),
    });
  }

  deleteChunk(key) {
    const gl = this.gl;
    const e = this.chunks.get(key);
    if (!e) return;
    for (const m of [e.opaque, e.cutout, e.water]) {
      if (m) { gl.deleteBuffer(m.vbo); gl.deleteBuffer(m.ibo); }
    }
    this.chunks.delete(key);
  }

  clearChunks() {
    for (const k of Array.from(this.chunks.keys())) this.deleteChunk(k);
  }

  bindMeshAttribs(m) {
    const gl = this.gl;
    const stride = FLOATS_PER_VERTEX * 4;
    gl.bindBuffer(gl.ARRAY_BUFFER, m.vbo);
    gl.enableVertexAttribArray(this.attr.pos);
    gl.vertexAttribPointer(this.attr.pos, 3, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(this.attr.uv);
    gl.vertexAttribPointer(this.attr.uv, 2, gl.FLOAT, false, stride, 12);
    gl.enableVertexAttribArray(this.attr.light);
    gl.vertexAttribPointer(this.attr.light, 4, gl.FLOAT, false, stride, 20);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.ibo);
  }

  drawMesh(m) {
    if (!m) return;
    this.bindMeshAttribs(m);
    this.gl.drawElements(this.gl.TRIANGLES, m.count, m.type, 0);
    this.stats.draws++;
    this.stats.tris += m.count / 3;
  }

  drawBoxBuffer(buf, vertCount, view, model, light, alpha, fog, frame) {
    const gl = this.gl;
    gl.useProgram(this.boxProg);
    gl.uniformMatrix4fv(this.boxUni.proj, false, this.proj);
    gl.uniformMatrix4fv(this.boxUni.view, false, view);
    gl.uniformMatrix4fv(this.boxUni.model, false, model);
    gl.uniform3fv(this.boxUni.fogColor, frame.underwater ? [0.08, 0.2, 0.42] : frame.fogColor);
    gl.uniform1f(this.boxUni.fogNear, frame.underwater ? 2 : frame.fogNear);
    gl.uniform1f(this.boxUni.fogFar, frame.underwater ? 22 : frame.fogFar);
    gl.uniform1f(this.boxUni.light, light);
    gl.uniform1f(this.boxUni.alpha, alpha);
    gl.uniform1f(this.boxUni.fog, fog ? 1 : 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.enableVertexAttribArray(this.boxAttr.pos);
    gl.vertexAttribPointer(this.boxAttr.pos, 3, gl.FLOAT, false, 36, 0);
    gl.enableVertexAttribArray(this.boxAttr.normal);
    gl.vertexAttribPointer(this.boxAttr.normal, 3, gl.FLOAT, false, 36, 12);
    gl.enableVertexAttribArray(this.boxAttr.color);
    gl.vertexAttribPointer(this.boxAttr.color, 3, gl.FLOAT, false, 36, 24);
    gl.drawArrays(gl.TRIANGLES, 0, vertCount);
    gl.disableVertexAttribArray(this.boxAttr.normal);
    gl.disableVertexAttribArray(this.boxAttr.color);
  }

  render(frame) {
    const gl = this.gl;
    this.stats = { draws: 0, tris: 0 };
    perspective(this.proj, frame.fov, this.aspect || 1, 0.08, 600);
    const eye = frame.eye;
    const c = [eye[0] + frame.forward[0], eye[1] + frame.forward[1], eye[2] + frame.forward[2]];
    const up = frame.tilt ? [Math.sin(frame.tilt), Math.cos(frame.tilt), 0] : [0, 1, 0];
    lookAt(this.view, eye, c, up);

    gl.disable(gl.BLEND);
    gl.depthMask(true);
    gl.clearColor(frame.fogColor[0], frame.fogColor[1], frame.fogColor[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // Sky + Sun + Moon + Stars
    if (!frame.underwater) {
      gl.depthMask(false);
      gl.useProgram(this.skyProg);
      gl.uniformMatrix4fv(this.skyUni.proj, false, this.proj);
      const rot = new Float32Array(this.view);
      rot[12] = 0; rot[13] = 0; rot[14] = 0;
      gl.uniformMatrix4fv(this.skyUni.view, false, rot);
      gl.uniform3fv(this.skyUni.top, frame.skyTop);
      gl.uniform3fv(this.skyUni.horizon, frame.skyHorizon);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.skyBuf);
      gl.enableVertexAttribArray(this.skyAttr);
      gl.vertexAttribPointer(this.skyAttr, 3, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 36);
      gl.disableVertexAttribArray(this.skyAttr);

      // Twinkling stars
      if (frame.starAlpha > 0.01) {
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
        gl.useProgram(this.partProg);
        gl.uniformMatrix4fv(this.partUni.proj, false, this.proj);
        gl.uniformMatrix4fv(this.partUni.view, false, rot);
        gl.uniform1f(this.partUni.size, 2.3);
        gl.uniform1f(this.partUni.alpha, frame.starAlpha * (0.85 + 0.15 * Math.sin(frame.time * 2.4)));
        gl.bindBuffer(gl.ARRAY_BUFFER, this.starBuf);
        gl.enableVertexAttribArray(this.partAttr.pos);
        gl.vertexAttribPointer(this.partAttr.pos, 3, gl.FLOAT, false, 24, 0);
        gl.enableVertexAttribArray(this.partAttr.color);
        gl.vertexAttribPointer(this.partAttr.color, 3, gl.FLOAT, false, 24, 12);
        gl.drawArrays(gl.POINTS, 0, this.starCount);
        gl.disableVertexAttribArray(this.partAttr.color);
        gl.disable(gl.BLEND);
      }

      // Square Sun & Moon orbiting in the sky
      const ang = frame.sunAngle; // radians: PI/2 = noon, -PI/2 = midnight
      const dist = 210;
      const sx = Math.cos(ang) * dist, sy = Math.sin(ang) * dist, sz = -45;
      const sunPitch = Math.atan2(sy, Math.hypot(sx, sz));
      const sunM = mat4TRS(sx, sy, sz, sunPitch, Math.atan2(sx, sz), 0, 1, 1, 1);
      if (sy > -30) {
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        this.drawBoxBuffer(this.sunHaloBuf, this.sunHaloVerts, rot, sunM, 1.0, 0.36, false, frame);
        gl.disable(gl.BLEND);
        this.drawBoxBuffer(this.sunBuf, this.sunVerts, rot, sunM, 1.0, 1.0, false, frame);
      }
      const mx = -sx, my = -sy, mz = -sz;
      const moonPitch = Math.atan2(my, Math.hypot(mx, mz));
      const moonM = mat4TRS(mx, my, mz, moonPitch, Math.atan2(mx, mz), 0, 1, 1, 1);
      if (my > -30) this.drawBoxBuffer(this.moonBuf, this.moonVerts, rot, moonM, 0.96, 1.0, false, frame);

      gl.depthMask(true);
    }

    // Chunks
    gl.useProgram(this.prog);
    gl.uniformMatrix4fv(this.uni.uProj, false, this.proj);
    gl.uniformMatrix4fv(this.uni.uView, false, this.view);
    gl.uniform3f(this.uni.uOffset, 0, 0, 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.uniform1i(this.uni.uAtlas, 0);
    gl.uniform3fv(this.uni.uFogColor, frame.underwater ? [0.08, 0.2, 0.42] : frame.fogColor);
    gl.uniform1f(this.uni.uFogNear, frame.underwater ? 2 : frame.fogNear);
    gl.uniform1f(this.uni.uFogFar, frame.underwater ? 22 : frame.fogFar);
    gl.uniform1f(this.uni.uDaylight, frame.daylight);
    gl.uniform3fv(this.uni.uSunTint, frame.sunTint || [1, 1, 1]);
    gl.uniform1f(this.uni.uTime, frame.time);
    gl.uniform1f(this.uni.uWater, 0);

    const entries = [];
    for (const key of frame.visibleKeys) {
      const e = this.chunks.get(key);
      if (e) entries.push({ e, key });
    }

    gl.uniform1f(this.uni.uAlphaCut, 0.5);
    gl.uniform1f(this.uni.uOpacity, 1);
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    for (const it of entries) this.drawMesh(it.e.opaque);
    for (const it of entries) this.drawMesh(it.e.cutout);

    // Drifting blocky clouds high overhead
    if (!frame.underwater) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      const drift = (frame.time * 0.9) % 160;
      const cx = Math.floor(eye[0] / 160) * 160 + drift;
      const cz = Math.floor(eye[2] / 160) * 160;
      const buf = frame.lite ? this.cloudLiteBuf : this.cloudBuf;
      const vCount = (frame.lite ? this.cloudsLite.length : this.clouds.length) / 9;
      const cLight = 0.25 + 0.75 * frame.daylight;
      this.drawBoxBuffer(buf, vCount, this.view, mat4TRS(cx, 56, cz, 0, 0, 0, 1, 1, 1), cLight, 0.86, true, frame);
      gl.disable(gl.BLEND);
    }

    // Friendly blocky mobs
    if (frame.mobs && frame.mobs.length) this.drawMobs(frame.mobs, frame);

    // Kid-safe night slimes & purple night cubes
    if (frame.nightMobs && frame.nightMobs.length) this.drawNightMobs(frame.nightMobs, frame);

    // Spinning dropped items
    if (frame.drops && frame.drops.length) this.drawDrops(frame.drops, frame);

    // Mining crack overlay
    if (frame.target && frame.crackStage >= 0) this.drawCracks(frame.target, frame.crackStage, frame);

    // Target outline
    if (frame.target) this.drawOutline(frame.target);

    // Particles
    if (frame.particles && frame.particles.length) this.drawParticles(frame.particles);

    // Water (blended, animated shimmer)
    gl.useProgram(this.prog);
    gl.uniformMatrix4fv(this.uni.uProj, false, this.proj);
    gl.uniformMatrix4fv(this.uni.uView, false, this.view);
    gl.uniform3f(this.uni.uOffset, 0, 0, 0);
    gl.uniform1f(this.uni.uWater, 1);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.uniform1f(this.uni.uAlphaCut, 0.01);
    gl.uniform1f(this.uni.uOpacity, 0.68);
    const waterSorted = entries.slice().sort((a, b) => chunkDist(b.key, eye) - chunkDist(a.key, eye));
    for (const it of waterSorted) this.drawMesh(it.e.water);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.uniform1f(this.uni.uWater, 0);

    // First-person 3D hand / held item (always on top of world geometry!)
    if (frame.showHand) this.drawHeldItem(frame);

    const err = gl.getError();
    if (err !== gl.NO_ERROR) this.lastError = err;
    return this.stats;
  }

  drawCracks(t, stage, frame) {
    const gl = this.gl;
    const tile = TILE.CRACK_0 + Math.max(0, Math.min(5, stage));
    const tileSize = 1 / ATLAS_TILES;
    const u0 = (tile % ATLAS_TILES) / ATLAS_TILES + INSET;
    const v0 = Math.floor(tile / ATLAS_TILES) / ATLAS_TILES + INSET;
    const u1 = u0 + tileSize - 2 * INSET, v1 = v0 + tileSize - 2 * INSET;
    const e = 0.004;
    const x0 = t.x - e, y0 = t.y - e, z0 = t.z - e, x1 = t.x + 1 + e, y1 = t.y + 1 + e, z1 = t.z + 1 + e;
    const v = [];
    const q = (p0, p1, p2, p3) => {
      const pts = [p0, p1, p2, p0, p2, p3];
      const uvs = [[u0,v1],[u1,v1],[u1,v0],[u0,v1],[u1,v0],[u0,v0]];
      for (let i = 0; i < 6; i++) v.push(pts[i][0], pts[i][1], pts[i][2], uvs[i][0], uvs[i][1], 1, 1, 1, 1);
    };
    q([x0,y0,z1],[x1,y0,z1],[x1,y1,z1],[x0,y1,z1]);
    q([x1,y0,z0],[x0,y0,z0],[x0,y1,z0],[x1,y1,z0]);
    q([x1,y0,z1],[x1,y0,z0],[x1,y1,z0],[x1,y1,z1]);
    q([x0,y0,z0],[x0,y0,z1],[x0,y1,z1],[x0,y1,z0]);
    q([x0,y1,z1],[x1,y1,z1],[x1,y1,z0],[x0,y1,z0]);
    q([x0,y0,z0],[x1,y0,z0],[x1,y0,z1],[x0,y0,z1]);

    gl.useProgram(this.prog);
    gl.uniformMatrix4fv(this.uni.uProj, false, this.proj);
    gl.uniformMatrix4fv(this.uni.uView, false, this.view);
    gl.uniform3f(this.uni.uOffset, 0, 0, 0);
    gl.uniform1f(this.uni.uWater, 0);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.uniform1f(this.uni.uAlphaCut, 0.05);
    gl.uniform1f(this.uni.uOpacity, 0.9);
    gl.uniform1f(this.uni.uDaylight, frame.daylight);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.crackBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.DYNAMIC_DRAW);
    const stride = FLOATS_PER_VERTEX * 4;
    gl.enableVertexAttribArray(this.attr.pos);
    gl.vertexAttribPointer(this.attr.pos, 3, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(this.attr.uv);
    gl.vertexAttribPointer(this.attr.uv, 2, gl.FLOAT, false, stride, 12);
    gl.enableVertexAttribArray(this.attr.light);
    gl.vertexAttribPointer(this.attr.light, 4, gl.FLOAT, false, stride, 20);
    gl.drawArrays(gl.TRIANGLES, 0, 36);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }

  drawContactShadow(x, y, z, radius, alpha, frame) {
    const gl = this.gl;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    const model = mat4TRS(x, y + 0.025, z, 0, 0, 0, radius, 1, radius);
    this.drawBoxBuffer(this.shadowBuf, this.shadowVerts, this.view, model, 1.0, alpha, true, frame);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }

  drawMobs(mobs, frame) {
    const gl = this.gl;
    const light = 0.35 + 0.65 * frame.daylight;
    for (const m of mobs) {
      const shR = m.type === 'chicken' ? 0.28 : m.type === 'pig' ? 0.44 : 0.56;
      if (m.shadowY != null) {
        const hGap = Math.max(0, m.y - m.shadowY);
        const sAlpha = Math.max(0, 0.34 - hGap * 0.08);
        if (sAlpha > 0.02) this.drawContactShadow(m.x, m.shadowY, m.z, shR * (1 - Math.min(0.4, hGap * 0.08)), sAlpha, frame);
      }
      const arr = [];
      const sw = Math.sin(m.walkPhase) * 0.16;
      const bounce = Math.abs(Math.sin(m.walkPhase)) * 0.035;
      const hy = Math.sin((frame.time || 0) * 1.4 + (m.seed || 0)) * 0.06;
      if (m.type === 'sheep') {
        const wool = [0.96, 0.96, 0.93], woolShade = [0.89, 0.89, 0.86], face = [0.85, 0.72, 0.62], leg = [0.35, 0.3, 0.25];
        // Puffy layered wool body + tail + neck ruff
        pushBox(arr, 0, 0.78 + bounce, 0, 0.70, 0.64, 1.06, wool);
        pushBox(arr, 0, 0.82 + bounce, 0, 0.76, 0.48, 0.86, woolShade);
        pushBox(arr, 0, 0.90 + bounce, -0.56, 0.22, 0.22, 0.18, wool);
        // Head + wool crown + ears + muzzle + eyes
        pushBox(arr, hy, 0.98 + bounce, 0.62, 0.42, 0.42, 0.44, face);
        pushBox(arr, hy, 1.15 + bounce, 0.56, 0.48, 0.20, 0.42, wool);
        pushBox(arr, hy - 0.25, 1.02 + bounce, 0.56, 0.14, 0.12, 0.16, face);
        pushBox(arr, hy + 0.25, 1.02 + bounce, 0.56, 0.14, 0.12, 0.16, face);
        pushBox(arr, hy, 0.90 + bounce, 0.86, 0.24, 0.14, 0.08, [0.76, 0.62, 0.54]);
        pushBox(arr, hy - 0.11, 1.03 + bounce, 0.85, 0.08, 0.08, 0.03, [0.08, 0.08, 0.08]);
        pushBox(arr, hy + 0.11, 1.03 + bounce, 0.85, 0.08, 0.08, 0.03, [0.08, 0.08, 0.08]);
        // Woolly upper legs + dark hooves
        pushBox(arr, -0.22, 0.24, 0.32 + sw, 0.18, 0.48, 0.18, leg);
        pushBox(arr, 0.22, 0.24, 0.32 - sw, 0.18, 0.48, 0.18, leg);
        pushBox(arr, -0.22, 0.24, -0.32 - sw, 0.18, 0.48, 0.18, leg);
        pushBox(arr, 0.22, 0.24, -0.32 + sw, 0.18, 0.48, 0.18, leg);
      } else if (m.type === 'cow') {
        const hide = [0.36, 0.24, 0.16], spot = [0.92, 0.9, 0.86], horn = [0.82, 0.78, 0.70], udder = [0.94, 0.70, 0.74];
        pushBox(arr, 0, 0.84 + bounce, 0, 0.70, 0.68, 1.14, hide);
        pushBox(arr, 0.14, 0.94 + bounce, 0.10, 0.46, 0.32, 0.44, spot);
        pushBox(arr, -0.18, 0.78 + bounce, -0.26, 0.38, 0.28, 0.38, spot);
        pushBox(arr, 0, 0.48 + bounce, -0.22, 0.30, 0.14, 0.28, udder);
        pushBox(arr, 0, 0.76 + bounce, -0.60, 0.08, 0.34, 0.08, hide);
        // Head + ears + horns + snout + nostrils + eyes
        pushBox(arr, hy, 1.06 + bounce, 0.68, 0.46, 0.46, 0.42, hide);
        pushBox(arr, hy, 0.94 + bounce, 0.91, 0.36, 0.18, 0.12, [0.80, 0.68, 0.64]);
        pushBox(arr, hy - 0.08, 0.95 + bounce, 0.98, 0.05, 0.05, 0.03, [0.22, 0.14, 0.12]);
        pushBox(arr, hy + 0.08, 0.95 + bounce, 0.98, 0.05, 0.05, 0.03, [0.22, 0.14, 0.12]);
        pushBox(arr, hy - 0.14, 1.12 + bounce, 0.90, 0.07, 0.07, 0.03, [0.08, 0.08, 0.08]);
        pushBox(arr, hy + 0.14, 1.12 + bounce, 0.90, 0.07, 0.07, 0.03, [0.08, 0.08, 0.08]);
        pushBox(arr, hy - 0.28, 1.14 + bounce, 0.64, 0.14, 0.10, 0.12, hide);
        pushBox(arr, hy + 0.28, 1.14 + bounce, 0.64, 0.14, 0.10, 0.12, hide);
        pushBox(arr, hy - 0.24, 1.33 + bounce, 0.62, 0.08, 0.18, 0.08, horn);
        pushBox(arr, hy + 0.24, 1.33 + bounce, 0.62, 0.08, 0.18, 0.08, horn);
        pushBox(arr, -0.22, 0.25, 0.36 + sw, 0.18, 0.52, 0.18, hide);
        pushBox(arr, 0.22, 0.25, 0.36 - sw, 0.18, 0.52, 0.18, hide);
        pushBox(arr, -0.22, 0.25, -0.36 - sw, 0.18, 0.52, 0.18, hide);
        pushBox(arr, 0.22, 0.25, -0.36 + sw, 0.18, 0.52, 0.18, hide);
      } else if (m.type === 'pig') {
        const pink = [0.95, 0.64, 0.68], snout = [0.98, 0.52, 0.58], ear = [0.90, 0.55, 0.60];
        pushBox(arr, 0, 0.56 + bounce, 0, 0.64, 0.50, 0.94, pink);
        pushBox(arr, 0, 0.64 + bounce, -0.50, 0.12, 0.12, 0.10, ear); // curly tail
        pushBox(arr, hy, 0.68 + bounce, 0.56, 0.46, 0.42, 0.42, pink);
        pushBox(arr, hy - 0.25, 0.78 + bounce, 0.52, 0.12, 0.14, 0.12, ear);
        pushBox(arr, hy + 0.25, 0.78 + bounce, 0.52, 0.12, 0.14, 0.12, ear);
        pushBox(arr, hy, 0.60 + bounce, 0.80, 0.24, 0.16, 0.12, snout);
        pushBox(arr, hy - 0.06, 0.61 + bounce, 0.87, 0.05, 0.05, 0.03, [0.42, 0.18, 0.22]);
        pushBox(arr, hy + 0.06, 0.61 + bounce, 0.87, 0.05, 0.05, 0.03, [0.42, 0.18, 0.22]);
        pushBox(arr, hy - 0.13, 0.74 + bounce, 0.78, 0.07, 0.07, 0.03, [0.1, 0.1, 0.1]);
        pushBox(arr, hy + 0.13, 0.74 + bounce, 0.78, 0.07, 0.07, 0.03, [0.1, 0.1, 0.1]);
        pushBox(arr, -0.2, 0.18, 0.28 + sw, 0.16, 0.36, 0.16, pink);
        pushBox(arr, 0.2, 0.18, 0.28 - sw, 0.16, 0.36, 0.16, pink);
        pushBox(arr, -0.2, 0.18, -0.28 - sw, 0.16, 0.36, 0.16, pink);
        pushBox(arr, 0.2, 0.18, -0.28 + sw, 0.16, 0.36, 0.16, pink);
      } else {
        // Chicken with folded wings, red comb, beak, wattle, tail feathers
        const white = [0.98, 0.98, 0.96], wing = [0.90, 0.90, 0.86], beak = [0.96, 0.78, 0.2], red = [0.88, 0.16, 0.16];
        pushBox(arr, 0, 0.44 + bounce, 0, 0.38, 0.36, 0.50, white);
        pushBox(arr, -0.22, 0.45 + bounce, -0.02, 0.08, 0.24, 0.36, wing);
        pushBox(arr, 0.22, 0.45 + bounce, -0.02, 0.08, 0.24, 0.36, wing);
        pushBox(arr, 0, 0.56 + bounce, -0.28, 0.16, 0.16, 0.12, wing);
        pushBox(arr, hy, 0.68 + bounce, 0.24, 0.26, 0.30, 0.24, white);
        pushBox(arr, hy, 0.86 + bounce, 0.24, 0.08, 0.10, 0.18, red); // comb
        pushBox(arr, hy, 0.68 + bounce, 0.40, 0.16, 0.08, 0.12, beak);
        pushBox(arr, hy, 0.58 + bounce, 0.36, 0.08, 0.10, 0.06, red); // wattle
        pushBox(arr, hy - 0.10, 0.74 + bounce, 0.37, 0.05, 0.05, 0.02, [0.08, 0.08, 0.08]);
        pushBox(arr, hy + 0.10, 0.74 + bounce, 0.37, 0.05, 0.05, 0.02, [0.08, 0.08, 0.08]);
        pushBox(arr, -0.1, 0.14, sw * 0.6, 0.07, 0.28, 0.07, beak);
        pushBox(arr, 0.1, 0.14, -sw * 0.6, 0.07, 0.28, 0.07, beak);
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, this.dynBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(arr), gl.DYNAMIC_DRAW);
      const model = mat4TRS(m.x, m.y, m.z, 0, m.yaw, 0, 1, 1, 1);
      this.drawBoxBuffer(this.dynBuf, arr.length / 9, this.view, model, light, 1, true, frame);
    }
  }


  drawNightMobs(nightMobs, frame) {
    const gl = this.gl;
    const baseLight = 0.42 + 0.58 * frame.daylight;
    const flashMix = (col, f) => [
      col[0] + (1 - col[0]) * f,
      col[1] + (1 - col[1]) * f,
      col[2] + (1 - col[2]) * f,
    ];
    for (const m of nightMobs) {
      const shR = m.size * 0.62;
      if (m.shadowY != null) {
        const hGap = Math.max(0, m.y - m.shadowY);
        const sAlpha = Math.max(0, 0.36 - hGap * 0.07);
        if (sAlpha > 0.02) this.drawContactShadow(m.x, m.shadowY, m.z, shR * (1 - Math.min(0.4, hGap * 0.07)), sAlpha, frame);
      }
      const arr = [];
      const f = m.hitFlash > 0 ? 0.8 : 0;
      const s = m.size;
      // Cute squash-and-stretch when hopping
      const stretchY = m.onGround ? 0.92 + Math.sin((frame.time || 0) * 5 + m.seed) * 0.05 : Math.max(0.85, Math.min(1.22, 1 + m.vy * 0.03));
      const stretchXZ = 1 / Math.sqrt(stretchY);
      const w = s * stretchXZ;
      const h = s * stretchY;

      if (m.type === 'purple_cube') {
        const body = flashMix([0.52, 0.22, 0.84], f);
        const trim = flashMix([0.72, 0.46, 0.98], f);
        const dark = flashMix([0.32, 0.12, 0.54], f);
        const eye = flashMix([1.0, 0.95, 0.25], f);
        // Main violet cube + glowing lavender crown + cute floating side nubs
        pushBox(arr, 0, h * 0.5, 0, w, h, w, body);
        pushBox(arr, 0, h * 0.94, 0, w * 0.86, h * 0.16, w * 0.86, trim);
        pushBox(arr, 0, h * 0.12, 0, w * 0.92, h * 0.16, w * 0.92, dark);
        const bob = Math.sin((frame.time || 0) * 6 + m.seed) * 0.06;
        pushBox(arr, -w * 0.62, h * 0.52 + bob, 0.04, w * 0.18, h * 0.34, w * 0.24, trim);
        pushBox(arr, w * 0.62, h * 0.52 - bob, 0.04, w * 0.18, h * 0.34, w * 0.24, trim);
        // Bright glowing yellow pixel eyes + tiny brow
        pushBox(arr, -w * 0.22, h * 0.58, w * 0.51, w * 0.18, h * 0.16, 0.05, eye);
        pushBox(arr, w * 0.22, h * 0.58, w * 0.51, w * 0.18, h * 0.16, 0.05, eye);
        pushBox(arr, 0, h * 0.34, w * 0.51, w * 0.28, h * 0.08, 0.04, dark);
      } else {
        // Bouncy Green Slime Cube
        const lime = flashMix([0.34, 0.88, 0.28], f);
        const core = flashMix([0.18, 0.62, 0.16], f);
        const hi = flashMix([0.64, 0.98, 0.52], f);
        const eye = flashMix([0.07, 0.14, 0.07], f);
        pushBox(arr, 0, h * 0.5, 0, w, h, w, lime);
        pushBox(arr, 0, h * 0.44, 0, w * 0.68, h * 0.58, w * 0.68, core);
        pushBox(arr, 0, h * 0.92, 0, w * 0.82, h * 0.12, w * 0.82, hi);
        // Cute pixel eyes + cheerful mouth
        pushBox(arr, -w * 0.21, h * 0.56, w * 0.51, w * 0.17, h * 0.17, 0.05, eye);
        pushBox(arr, w * 0.21, h * 0.56, w * 0.51, w * 0.17, h * 0.17, 0.05, eye);
        pushBox(arr, -w * 0.23, h * 0.60, w * 0.54, w * 0.05, h * 0.05, 0.02, [0.95, 1.0, 0.92]);
        pushBox(arr, w * 0.19, h * 0.60, w * 0.54, w * 0.05, h * 0.05, 0.02, [0.95, 1.0, 0.92]);
        pushBox(arr, 0, h * 0.34, w * 0.51, w * 0.20, h * 0.09, 0.05, eye);
      }

      const data = new Float32Array(arr);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.dynBuf);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
      const model = mat4TRS(m.x, m.y, m.z, 0, m.yaw, 0, 1, 1, 1);
      const mobLight = m.type === 'purple_cube' ? Math.max(baseLight, 0.88) : Math.max(baseLight, 0.68);
      this.drawBoxBuffer(this.dynBuf, data.length / 9, this.view, model, mobLight, 1.0, true, frame);
    }
  }

  drawDrops(drops, frame) {
    const gl = this.gl;
    const light = 0.4 + 0.6 * frame.daylight;
    for (const d of drops) {
      if (d.shadowY != null) {
        const hGap = Math.max(0, d.y - d.shadowY);
        const sAlpha = Math.max(0, 0.28 - hGap * 0.08);
        if (sAlpha > 0.02) this.drawContactShadow(d.x, d.shadowY, d.z, 0.22, sAlpha, frame);
      }
      const bob = Math.sin(d.age * 4.2 + d.spin) * 0.07;
      const model = mat4TRS(d.x, d.y + bob, d.z, 0.2, d.spin, 0, 1, 1, 1);
      if (isBlock(d.id) && BLOCKS[d.id].shape === 'cube') {
        const verts = buildTexturedCube(BLOCKS[d.id], 0.28);
        gl.useProgram(this.prog);
        const mv = mat4Mul(new Float32Array(16), this.view, model);
        gl.uniformMatrix4fv(this.uni.uProj, false, this.proj);
        gl.uniformMatrix4fv(this.uni.uView, false, mv);
        gl.uniform3f(this.uni.uOffset, 0, 0, 0);
        gl.uniform1f(this.uni.uAlphaCut, 0.5);
        gl.uniform1f(this.uni.uOpacity, 1);
        gl.uniform1f(this.uni.uDaylight, frame.daylight);
        gl.uniform3fv(this.uni.uSunTint, frame.sunTint || [1, 1, 1]);
        gl.uniform1f(this.uni.uWater, 0);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.dynBuf);
        gl.bufferData(gl.ARRAY_BUFFER, verts, gl.DYNAMIC_DRAW);
        const stride = FLOATS_PER_VERTEX * 4;
        gl.enableVertexAttribArray(this.attr.pos);
        gl.vertexAttribPointer(this.attr.pos, 3, gl.FLOAT, false, stride, 0);
        gl.enableVertexAttribArray(this.attr.uv);
        gl.vertexAttribPointer(this.attr.uv, 2, gl.FLOAT, false, stride, 12);
        gl.enableVertexAttribArray(this.attr.light);
        gl.vertexAttribPointer(this.attr.light, 4, gl.FLOAT, false, stride, 20);
        gl.drawArrays(gl.TRIANGLES, 0, 36);
      } else {
        const arr = [];
        pushBox(arr, 0, 0, 0, 0.26, 0.26, 0.26, d.color || itemColor(d.id));
        gl.bindBuffer(gl.ARRAY_BUFFER, this.dynBuf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(arr), gl.DYNAMIC_DRAW);
        this.drawBoxBuffer(this.dynBuf, arr.length / 9, this.view, model, light, 1, true, frame);
      }
    }
  }

  drawHeldItem(frame) {
    const gl = this.gl;
    gl.clear(gl.DEPTH_BUFFER_BIT);
    const id = frame.heldId || 0;
    const bobX = Math.cos(frame.bobPhase) * 0.025 * frame.bobAmp;
    const bobY = Math.abs(Math.sin(frame.bobPhase)) * 0.032 * frame.bobAmp;
    const sw = Math.sin(frame.swing * Math.PI);
    const light = 0.42 + 0.58 * frame.daylight;

    if (isBlock(id) && BLOCKS[id].shape === 'cube') {
      const verts = buildTexturedCube(BLOCKS[id], 0.42);
      const model = mat4TRS(
        0.52 + bobX - sw * 0.16,
        -0.44 - bobY + sw * 0.08,
        -0.95 - sw * 0.12,
        0.18 - sw * 0.75,
        0.65 - sw * 0.4,
        -0.1 + sw * 0.3,
        1, 1, 1
      );
      gl.useProgram(this.prog);
      gl.uniformMatrix4fv(this.uni.uProj, false, this.proj);
      gl.uniformMatrix4fv(this.uni.uView, false, model);
      gl.uniform3f(this.uni.uOffset, 0, 0, 0);
      gl.uniform1f(this.uni.uAlphaCut, 0.5);
      gl.uniform1f(this.uni.uOpacity, 1);
      gl.uniform1f(this.uni.uDaylight, Math.max(0.5, frame.daylight));
      gl.uniform1f(this.uni.uWater, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.dynBuf);
      gl.bufferData(gl.ARRAY_BUFFER, verts, gl.DYNAMIC_DRAW);
      const stride = FLOATS_PER_VERTEX * 4;
      gl.enableVertexAttribArray(this.attr.pos);
      gl.vertexAttribPointer(this.attr.pos, 3, gl.FLOAT, false, stride, 0);
      gl.enableVertexAttribArray(this.attr.uv);
      gl.vertexAttribPointer(this.attr.uv, 2, gl.FLOAT, false, stride, 12);
      gl.enableVertexAttribArray(this.attr.light);
      gl.vertexAttribPointer(this.attr.light, 4, gl.FLOAT, false, stride, 20);
      gl.drawArrays(gl.TRIANGLES, 0, 36);
      return;
    }

    const arr = [];
    const tool = getToolInfo(id);
    let model;
    const skin = [0.85, 0.67, 0.53];
    const skinDark = [0.76, 0.58, 0.45];
    const sleeve = [0.18, 0.58, 0.68];
    const sleeveTrim = [0.13, 0.46, 0.56];
    if (tool) {
      const col = tool.color;
      const hi = [Math.min(1, col[0] * 1.18), Math.min(1, col[1] * 1.18), Math.min(1, col[2] * 1.18)];
      const dk = [col[0] * 0.76, col[1] * 0.76, col[2] * 0.76];
      const wood = [0.56, 0.38, 0.20], woodDk = [0.40, 0.26, 0.13];
      // Steve hand gripping the tool handle
      pushBox(arr, 0.04, -0.22, 0.08, 0.16, 0.16, 0.24, skin);
      pushBox(arr, 0.06, -0.25, 0.24, 0.18, 0.18, 0.16, sleeve);
      // True 3D voxel-extruded stepped wooden handle
      for (let i = 0; i < 6; i++) {
        pushBox(arr, 0, -0.22 + i * 0.085, 0, 0.065, 0.09, 0.065, i % 2 === 0 ? wood : woodDk);
      }
      if (tool.tool === 'pickaxe') {
        // Curved voxel pickaxe head with bright top bevel & dark underside
        pushBox(arr, 0, 0.26, 0, 0.14, 0.09, 0.085, hi);
        pushBox(arr, -0.11, 0.24, 0, 0.12, 0.085, 0.08, col);
        pushBox(arr, 0.11, 0.24, 0, 0.12, 0.085, 0.08, col);
        pushBox(arr, -0.20, 0.18, 0, 0.095, 0.09, 0.075, col);
        pushBox(arr, 0.20, 0.18, 0, 0.095, 0.09, 0.075, col);
        pushBox(arr, -0.26, 0.10, 0, 0.075, 0.09, 0.065, dk);
        pushBox(arr, 0.26, 0.10, 0, 0.075, 0.09, 0.065, dk);
      } else if (tool.tool === 'axe') {
        // Sculpted voxel axe head with sharp bevel edge
        pushBox(arr, 0.05, 0.24, 0, 0.14, 0.14, 0.085, dk);
        pushBox(arr, 0.15, 0.22, 0, 0.12, 0.22, 0.075, col);
        pushBox(arr, 0.22, 0.20, 0, 0.06, 0.24, 0.055, hi);
        pushBox(arr, -0.05, 0.24, 0, 0.06, 0.10, 0.08, dk);
      } else {
        // Rounded voxel shovel blade with bevel
        pushBox(arr, 0, 0.24, 0, 0.18, 0.12, 0.075, dk);
        pushBox(arr, 0, 0.34, 0, 0.20, 0.12, 0.065, col);
        pushBox(arr, 0, 0.42, 0, 0.14, 0.07, 0.055, hi);
      }
      model = mat4TRS(0.46 + bobX - sw * 0.18, -0.34 - bobY + sw * 0.1, -0.84 - sw * 0.15, -0.22 - sw * 0.95, -0.52, 0.22 + sw * 0.4, 1, 1, 1);
    } else if (id > 0) {
      const col = itemColor(id);
      if (id === 16) { // Animated flickering Torch in hand
        const fl = 0.88 + 0.24 * Math.sin((frame.time || 0) * 16.0);
        pushBox(arr, 0.05, -0.22, 0.08, 0.15, 0.15, 0.22, skin);
        pushBox(arr, 0, -0.04, 0, 0.09, 0.46, 0.09, [0.55, 0.38, 0.2]);
        pushBox(arr, 0, 0.19, 0, 0.105, 0.07, 0.105, [0.22, 0.18, 0.15]);
        pushBox(arr, 0, 0.26, 0, 0.12 * fl, 0.13 * fl, 0.12 * fl, [1.0, 0.62, 0.12]);
        pushBox(arr, 0, 0.30, 0, 0.07 * fl, 0.10 * fl, 0.07 * fl, [1.0, 0.96, 0.55]);
      } else {
        pushBox(arr, 0, 0, 0, 0.24, 0.24, 0.24, col);
      }
      model = mat4TRS(0.48 + bobX - sw * 0.15, -0.4 - bobY + sw * 0.08, -0.88 - sw * 0.12, 0.1 - sw * 0.7, 0.45, -0.1, 1, 1, 1);
    } else {
      // Shaded Steve-style bare hand + wrist cuff + cyan sleeve
      pushBox(arr, 0, 0, 0, 0.22, 0.22, 0.58, skin);
      pushBox(arr, 0, 0.02, -0.26, 0.225, 0.14, 0.09, skinDark);
      pushBox(arr, 0, 0, 0.28, 0.245, 0.245, 0.07, sleeveTrim);
      pushBox(arr, 0, 0, 0.39, 0.24, 0.24, 0.20, sleeve);
      model = mat4TRS(0.54 + bobX - sw * 0.16, -0.46 - bobY + sw * 0.1, -0.78 - sw * 0.16, 0.22 - sw * 0.75, -0.32 - sw * 0.35, 0.15, 1, 1, 1);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.dynBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(arr), gl.DYNAMIC_DRAW);
    this.drawBoxBuffer(this.dynBuf, arr.length / 9, this.idMat, model, Math.max(0.55, light), 1, false, frame);
  }

  drawOutline(t) {
    const gl = this.gl;
    const e = 0.003;
    const x0 = t.x - e, y0 = t.y - e, z0 = t.z - e, x1 = t.x + 1 + e, y1 = t.y + 1 + e, z1 = t.z + 1 + e;
    const v = new Float32Array([
      x0,y0,z0, x1,y0,z0,  x1,y0,z0, x1,y0,z1,  x1,y0,z1, x0,y0,z1,  x0,y0,z1, x0,y0,z0,
      x0,y1,z0, x1,y1,z0,  x1,y1,z0, x1,y1,z1,  x1,y1,z1, x0,y1,z1,  x0,y1,z1, x0,y1,z0,
      x0,y0,z0, x0,y1,z0,  x1,y0,z0, x1,y1,z0,  x1,y0,z1, x1,y1,z1,  x0,y0,z1, x0,y1,z1,
    ]);
    gl.useProgram(this.lineProg);
    gl.uniformMatrix4fv(this.lineUni.proj, false, this.proj);
    gl.uniformMatrix4fv(this.lineUni.view, false, this.view);
    gl.uniform4f(this.lineUni.color, 0.02, 0.02, 0.02, 0.9);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.lineBuf);
    gl.bufferData(gl.ARRAY_BUFFER, v, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(this.lineAttr);
    gl.vertexAttribPointer(this.lineAttr, 3, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.LINES, 0, 24);
    gl.disableVertexAttribArray(this.lineAttr);
    gl.useProgram(this.prog);
  }

  drawParticles(list) {
    const gl = this.gl;
    const arr = new Float32Array(list.length * 6);
    list.forEach((p, i) => {
      arr[i * 6] = p.x; arr[i * 6 + 1] = p.y; arr[i * 6 + 2] = p.z;
      arr[i * 6 + 3] = p.r; arr[i * 6 + 4] = p.g; arr[i * 6 + 5] = p.b;
    });
    gl.useProgram(this.partProg);
    gl.uniformMatrix4fv(this.partUni.proj, false, this.proj);
    gl.uniformMatrix4fv(this.partUni.view, false, this.view);
    gl.uniform1f(this.partUni.size, 3.0);
    gl.uniform1f(this.partUni.alpha, 1);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.partBuf);
    gl.bufferData(gl.ARRAY_BUFFER, arr, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(this.partAttr.pos);
    gl.vertexAttribPointer(this.partAttr.pos, 3, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(this.partAttr.color);
    gl.vertexAttribPointer(this.partAttr.color, 3, gl.FLOAT, false, 24, 12);
    gl.drawArrays(gl.POINTS, 0, list.length);
    gl.disableVertexAttribArray(this.partAttr.color);
    gl.useProgram(this.prog);
  }
}

function chunkDist(key, eye) {
  const p = key.split(',');
  const cx = (+p[0] + 0.5) * 16, cz = (+p[1] + 0.5) * 16;
  return (cx - eye[0]) * (cx - eye[0]) + (cz - eye[2]) * (cz - eye[2]);
}
