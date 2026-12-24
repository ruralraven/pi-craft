// Minimal WebGL1 renderer for Pi Craft: chunk meshes, fog, target outline, particles, stars.
import { FLOATS_PER_VERTEX } from './mesher.js';

const VS = `
attribute vec3 aPos;
attribute vec2 aUv;
attribute vec4 aLight; // shade, ao, sky, glow
uniform mat4 uProj;
uniform mat4 uView;
uniform vec3 uOffset;
varying vec2 vUv;
varying vec4 vLight;
varying float vDist;
varying vec3 vWorld;
void main() {
  vec3 world = aPos + uOffset;
  vec4 viewPos = uView * vec4(world, 1.0);
  gl_Position = uProj * viewPos;
  vUv = aUv;
  vLight = aLight;
  vDist = length(viewPos.xyz);
  vWorld = world;
}
`;

const FS = `
precision mediump float;
uniform sampler2D uAtlas;
uniform vec3 uFogColor;
uniform float uFogNear;
uniform float uFogFar;
uniform float uDaylight;
uniform float uAlphaCut;
uniform float uOpacity;
uniform vec3 uTint;
varying vec2 vUv;
varying vec4 vLight;
varying float vDist;
varying vec3 vWorld;
void main() {
  vec4 tex = texture2D(uAtlas, vUv);
  if (tex.a < uAlphaCut) discard;
  float sky = mix(0.22, 1.0, vLight.z) * uDaylight;
  float light = max(sky, vLight.w);
  vec3 col = tex.rgb * vLight.x * vLight.y * light * uTint;
  float fog = clamp((vDist - uFogNear) / max(0.001, uFogFar - uFogNear), 0.0, 1.0);
  fog = fog * fog * (3.0 - 2.0 * fog);
  col = mix(col, uFogColor, fog);
  gl_FragColor = vec4(col, tex.a * uOpacity);
}
`;

const LINE_VS = `
attribute vec3 aPos;
uniform mat4 uProj;
uniform mat4 uView;
void main() { gl_Position = uProj * uView * vec4(aPos, 1.0); }
`;
const LINE_FS = `
precision mediump float;
uniform vec4 uColor;
void main() { gl_FragColor = uColor; }
`;

const PART_VS = `
attribute vec3 aPos;
attribute vec3 aColor;
uniform mat4 uProj;
uniform mat4 uView;
uniform float uSize;
varying vec3 vColor;
void main() {
  vec4 vp = uView * vec4(aPos, 1.0);
  gl_Position = uProj * vp;
  gl_PointSize = uSize / max(1.0, -vp.z) * 40.0;
  vColor = aColor;
}
`;
const PART_FS = `
precision mediump float;
uniform float uAlpha;
varying vec3 vColor;
void main() { gl_FragColor = vec4(vColor, uAlpha); }
`;

const SKY_VS = `
attribute vec3 aPos;
uniform mat4 uProj;
uniform mat4 uViewRot;
varying float vY;
void main() {
  vec4 p = uProj * uViewRot * vec4(aPos * 300.0, 1.0);
  gl_Position = p.xyww;
  vY = aPos.y;
}
`;
const SKY_FS = `
precision mediump float;
uniform vec3 uTop;
uniform vec3 uHorizon;
varying float vY;
void main() {
  float t = clamp(vY * 1.6, 0.0, 1.0);
  gl_FragColor = vec4(mix(uHorizon, uTop, t), 1.0);
}
`;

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

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    const opts = { antialias: false, alpha: false, depth: true, stencil: false, powerPreference: 'low-power', preserveDrawingBuffer: false };
    const gl = canvas.getContext('webgl', opts) || canvas.getContext('experimental-webgl', opts);
    if (!gl) throw new Error('WebGL is not available');
    this.gl = gl;
    this.uint32 = !!gl.getExtension('OES_element_index_uint');

    this.prog = program(gl, VS, FS);
    this.lineProg = program(gl, LINE_VS, LINE_FS);
    this.partProg = program(gl, PART_VS, PART_FS);
    this.skyProg = program(gl, SKY_VS, SKY_FS);

    const a = (p, n) => gl.getAttribLocation(p, n);
    const u = (p, n) => gl.getUniformLocation(p, n);
    this.attr = { pos: a(this.prog, 'aPos'), uv: a(this.prog, 'aUv'), light: a(this.prog, 'aLight') };
    this.uni = {};
    for (const n of ['uProj', 'uView', 'uOffset', 'uAtlas', 'uFogColor', 'uFogNear', 'uFogFar', 'uDaylight', 'uAlphaCut', 'uOpacity', 'uTint']) this.uni[n] = u(this.prog, n);
    this.lineAttr = a(this.lineProg, 'aPos');
    this.lineUni = { proj: u(this.lineProg, 'uProj'), view: u(this.lineProg, 'uView'), color: u(this.lineProg, 'uColor') };
    this.partAttr = { pos: a(this.partProg, 'aPos'), color: a(this.partProg, 'aColor') };
    this.partUni = { proj: u(this.partProg, 'uProj'), view: u(this.partProg, 'uView'), size: u(this.partProg, 'uSize'), alpha: u(this.partProg, 'uAlpha') };
    this.skyAttr = a(this.skyProg, 'aPos');
    this.skyUni = { proj: u(this.skyProg, 'uProj'), view: u(this.skyProg, 'uViewRot'), top: u(this.skyProg, 'uTop'), horizon: u(this.skyProg, 'uHorizon') };

    this.proj = new Float32Array(16);
    this.view = new Float32Array(16);
    this.chunks = new Map();
    this.texture = null;

    this.lineBuf = gl.createBuffer();
    this.partBuf = gl.createBuffer();
    this.skyBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.skyBuf);
    const s = 1;
    const cube = [];
    const faces = [
      [-s,-s,-s, s,-s,-s, s,s,-s, -s,-s,-s, s,s,-s, -s,s,-s],
      [-s,-s,s, s,s,s, s,-s,s, -s,-s,s, -s,s,s, s,s,s],
      [-s,-s,-s, -s,s,-s, -s,s,s, -s,-s,-s, -s,s,s, -s,-s,s],
      [s,-s,-s, s,s,s, s,s,-s, s,-s,-s, s,-s,s, s,s,s],
      [-s,s,-s, s,s,-s, s,s,s, -s,s,-s, s,s,s, -s,s,s],
      [-s,-s,-s, s,-s,s, s,-s,-s, -s,-s,-s, -s,-s,s, s,-s,s],
    ];
    for (const f of faces) cube.push(...f);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(cube), gl.STATIC_DRAW);

    this.stars = this.makeStars();
    this.starBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.starBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.stars, gl.STATIC_DRAW);
    this.starCount = this.stars.length / 6;

    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.disable(gl.CULL_FACE);
  }

  makeStars() {
    const arr = [];
    let seed = 99;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let i = 0; i < 260; i++) {
      const th = rnd() * Math.PI * 2;
      const y = rnd() * 0.9 + 0.05;
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      const b = 0.6 + rnd() * 0.4;
      arr.push(Math.cos(th) * r * 280, y * 280, Math.sin(th) * r * 280, b, b, b);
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
    glViewport(this.gl, w, h);
    this.aspect = w / h;
  }

  setChunkMesh(key, meshes) {
    const gl = this.gl;
    this.deleteChunk(key);
    const entry = {
      opaque: uploadMesh(gl, meshes.opaque),
      cutout: uploadMesh(gl, meshes.cutout),
      water: uploadMesh(gl, meshes.water),
    };
    this.chunks.set(key, entry);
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

  render(frame) {
    const gl = this.gl;
    this.stats = { draws: 0, tris: 0 };
    perspective(this.proj, frame.fov, this.aspect || 1, 0.08, 600);
    const eye = frame.eye;
    const c = [eye[0] + frame.forward[0], eye[1] + frame.forward[1], eye[2] + frame.forward[2]];
    lookAt(this.view, eye, c, [0, 1, 0]);

    gl.disable(gl.BLEND);
    gl.depthMask(true);
    gl.clearColor(frame.fogColor[0], frame.fogColor[1], frame.fogColor[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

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

      if (frame.starAlpha > 0.01) {
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
        gl.useProgram(this.partProg);
        gl.uniformMatrix4fv(this.partUni.proj, false, this.proj);
        gl.uniformMatrix4fv(this.partUni.view, false, rot);
        gl.uniform1f(this.partUni.size, 2.2);
        gl.uniform1f(this.partUni.alpha, frame.starAlpha);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.starBuf);
        gl.enableVertexAttribArray(this.partAttr.pos);
        gl.vertexAttribPointer(this.partAttr.pos, 3, gl.FLOAT, false, 24, 0);
        gl.enableVertexAttribArray(this.partAttr.color);
        gl.vertexAttribPointer(this.partAttr.color, 3, gl.FLOAT, false, 24, 12);
        gl.drawArrays(gl.POINTS, 0, this.starCount);
        gl.disableVertexAttribArray(this.partAttr.color);
        gl.disable(gl.BLEND);
      }
      gl.depthMask(true);
    }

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
    gl.uniform3f(this.uni.uTint, 1, 1, 1);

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

    if (frame.target) this.drawOutline(frame.target);
    if (frame.particles && frame.particles.length) this.drawParticles(frame.particles);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.uniform1f(this.uni.uAlphaCut, 0.01);
    gl.uniform1f(this.uni.uOpacity, 0.68);
    const waterSorted = entries.slice().sort((a, b) => {
      const da = chunkDist(a.key, eye), db = chunkDist(b.key, eye);
      return db - da;
    });
    for (const it of waterSorted) this.drawMesh(it.e.water);
    gl.depthMask(true);
    gl.disable(gl.BLEND);

    const err = gl.getError();
    if (err !== gl.NO_ERROR) this.lastError = err;
    return this.stats;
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

function glViewport(gl, w, h) { gl.viewport(0, 0, w, h); }

function chunkDist(key, eye) {
  const p = key.split(',');
  const cx = (+p[0] + 0.5) * 16, cz = (+p[1] + 0.5) * 16;
  return (cx - eye[0]) * (cx - eye[0]) + (cz - eye[2]) * (cz - eye[2]);
}

