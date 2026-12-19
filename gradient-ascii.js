// Vanilla-JS port of GradientASCII (horizon shape, dark mode). Usage: createGradientASCII(container) → dispose()
const COLORS = ["#5a12f0", "#f6f4ff", "#c7b5ff", "#8f6bff"];
const CHARS = " =+xX0S8#@", FONT = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
const CELL = 18, CW = 60, CH = 100, MAX_TRAIL = 24, MAX_CLICKS = 4;
const CLICK_LIFE = 1.2, TRAIL_LIFE = 0.7, TRAIL_STEP = 0.015, INTRO = 2.4;

const VERTEX = `#version 300 es
out vec2 vUv;
void main(){vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));vUv=p;gl_Position=vec4(p*2.0-1.0,0.0,1.0);}`;

const HASH = `float hash12(vec2 p){vec3 q=fract(vec3(p.xyx)*0.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}`;

const FIELD = `#version 300 es
precision highp float;
uniform float uAspect,uTime,uIntro,uFrame;
uniform vec3 uRamp[4];
uniform vec4 uTrail[24];
uniform vec4 uClicks[4];
in vec2 vUv;
layout(location=0) out vec4 outColor;
layout(location=1) out vec4 outAux;
${HASH}
vec2 hash22(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(0.1031,0.103,0.0973));q+=dot(q,q.yzx+33.33);return fract((q.xx+q.yz)*q.zy)*2.0-1.0;}
float noise(vec2 p){
  vec2 i=floor(p),f=fract(p),u=f*f*f*(f*(f*6.0-15.0)+10.0);
  float a=dot(hash22(i),f),b=dot(hash22(i+vec2(1,0)),f-vec2(1,0)),c=dot(hash22(i+vec2(0,1)),f-vec2(0,1)),d=dot(hash22(i+vec2(1,1)),f-vec2(1,1));
  return 0.5+0.5*mix(mix(a,b,u.x),mix(c,d,u.x),u.y);
}
vec3 labToRgb(vec3 v){
  float l=v.x+0.3963377774*v.y+0.2158037573*v.z,m=v.x-0.1055613458*v.y-0.0638541728*v.z,s=v.x-0.0894841775*v.y-1.2914855480*v.z;
  l=l*l*l;m=m*m*m;s=s*s*s;
  return vec3(4.0767416621*l-3.3077115913*m+0.2309699292*s,-1.2684380046*l+2.6097574011*m-0.3413193965*s,-0.0041960863*l-0.7034186147*m+1.7076147010*s);
}
vec3 encode(vec3 c){c=clamp(c,0.0,1.0);return mix(c*12.92,1.055*pow(c,vec3(1.0/2.4))-0.055,step(0.0031308,c));}
vec3 horizon(vec2 p,out float order){
  float span=0.5*max(uAspect,1.0),x=p.x/span;
  float edge=p.y-(-0.17-0.2*x*x+0.02*sin(uTime*0.6));
  float rim=0.38*smoothstep(-0.135,0.42,edge);
  vec2 sun=vec2(0.08*sin(uTime*0.31)*span,0.58);
  float sky=mix(0.55,1.0,smoothstep(0.2,0.95,length((p-sun)/vec2(0.95*span,0.75))));
  order=clamp(edge*1.3,0.0,1.0);
  return vec3(rim,sky,smoothstep(0.18,0.62,edge));
}
vec4 tone(float t){
  float x=smoothstep(0.3,1.0,t)*3.0;int i=int(floor(x));
  return vec4(mix(uRamp[i],uRamp[min(i+1,3)],fract(x)),smoothstep(0.0,0.38,t));
}
void main(){
  vec2 p=(vUv-0.5)*vec2(uAspect,1.0),q=p;
  q+=(vec2(noise(q*1.6+vec2(0.0,uTime*0.3)),noise(q*1.6+vec2(4.3,-uTime*0.24)))-0.5)*0.09;
  float order;vec3 shape=horizon(q,order);
  float reveal=clamp((uIntro*1.45-order)/0.45,0.0,1.0);reveal=reveal*reveal*(3.0-2.0*reveal);
  float scramble=0.0;
  for(int i=0;i<24;i++){vec4 t=uTrail[i];if(t.z<=0.0)continue;vec2 d=p-t.xy;scramble=max(scramble,t.z*exp(-dot(d,d)/0.01));}
  for(int i=0;i<4;i++){vec4 c=uClicks[i];if(c.w<=0.0)continue;scramble=max(scramble,exp(-pow((length(p-c.xy)-c.z*0.75)/0.06,2.0))*c.w);}
  vec2 t=clamp(shape.xy*mix(0.7,1.0,reveal),0.0,1.0);
  vec4 m=mix(tone(t.x),tone(t.y),shape.z);
  float alpha=m.a*reveal,dither=(hash12(gl_FragCoord.xy+uFrame*13.7)-0.5)/255.0;
  outColor=clamp(vec4(encode(labToRgb(m.rgb))*alpha+dither,alpha+dither),0.0,1.0);
  outAux=vec4(reveal,scramble,0.0,1.0);
}`;

const COMPOSITE = `#version 300 es
precision highp float;
uniform sampler2D uField,uAux,uAtlas;
uniform vec2 uResolution,uCell,uOffset,uAtlasGrid;
uniform float uCount,uGlyphTime,uFrame;
in vec2 vUv;
out vec4 outColor;
${HASH}
float glyph(float index,vec2 local,vec2 coord){
  vec2 g=vec2(mod(index,uAtlasGrid.x),floor(index/uAtlasGrid.x)),c=coord/uAtlasGrid;
  return textureGrad(uAtlas,vec2((g.x+local.x)/uAtlasGrid.x,(g.y+1.0-local.y)/uAtlasGrid.y),dFdx(c),dFdy(c)).a;
}
vec4 glyphAt(vec2 px){
  vec2 coord=(px-uOffset)/uCell,cell=floor(coord),local=coord-cell;
  vec2 uv=clamp(((cell+0.5)*uCell+uOffset)/uResolution,vec2(0.0),vec2(1.0));
  vec4 field=texture(uField,uv),aux=texture(uAux,uv);
  float value=dot(field.rgb,vec3(0.2126,0.7152,0.0722));
  float pick=hash12(cell),level=hash12(cell*1.73+4.1);
  float tick=floor(uGlyphTime*9.0+level*9.0);
  float wobble=(hash12(cell*2.31+tick*17.7)-0.5)*0.08+(level-0.5)*0.1;
  float tone=clamp(pow(value,0.75)+wobble,0.0,1.0);
  float index=floor(tone*(uCount-1.0)+0.5);
  float decode=max(aux.g,1.0-aux.r);
  if(decode>0.02){float f=floor(uGlyphTime*20.0);if(hash12(cell*3.7+f*5.3)<decode*1.25)index=1.0+floor(hash12(cell+f*1.37)*(uCount-1.0));}
  float present=step(pick,0.8*mix(1.0,0.3+tone*1.1,0.55));
  float alpha=0.85*present*smoothstep(0.03,0.1,value)*glyph(index,local,coord)*mix(1.0,0.35+0.65*level,0.55);
  return vec4((field.rgb*0.55+vec3(0.03)*field.a)*alpha,0.6*field.a*alpha);
}
void main(){
  vec4 c=texture(uField,vUv)*0.9+glyphAt(gl_FragCoord.xy);
  float grain=(hash12(gl_FragCoord.xy+uFrame*vec2(17.0,59.0))+hash12(gl_FragCoord.xy*1.31+uFrame*7.0)-1.0)*0.08;
  c.rgb+=grain*(0.25+clamp(c.a,0.0,1.0))*0.5;
  c.a=clamp(c.a,0.0,1.0);c.rgb=clamp(c.rgb,0.0,c.a);
  outColor=c;
}`;

const toLinear = v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toLab = hex => {
  const [r, g, b] = [1, 3, 5].map(i => toLinear(parseInt(hex.substr(i, 2), 16) / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
};

function build(gl, src) {
  const sh = (type, code) => { const o = gl.createShader(type); gl.shaderSource(o, code); gl.compileShader(o); return o; };
  const p = gl.createProgram();
  gl.attachShader(p, sh(gl.VERTEX_SHADER, VERTEX));
  gl.attachShader(p, sh(gl.FRAGMENT_SHADER, src));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { console.warn(gl.getProgramInfoLog(p)); return null; }
  const u = {};
  for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) {
    const name = gl.getActiveUniform(p, i).name.replace(/\[0\]$/, "");
    u[name] = gl.getUniformLocation(p, name);
  }
  return { p, u };
}

function setupTexture(gl, t) {
  gl.bindTexture(gl.TEXTURE_2D, t);
  [[gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]].forEach(([k, v]) => gl.texParameteri(gl.TEXTURE_2D, k, v));
}

export function createGradientASCII(container) {
  const canvas = document.createElement("canvas");
  canvas.className = "ascii-canvas";
  canvas.setAttribute("aria-hidden", "true");
  container.append(canvas);
  const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false });
  const field = gl && build(gl, FIELD), comp = gl && build(gl, COMPOSITE);
  if (!field || !comp) return () => canvas.remove(); // falls back to the solid violet background

  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const ramp = new Float32Array(COLORS.flatMap(toLab));
  const vao = gl.createVertexArray(), fb = gl.createFramebuffer();
  const tex = [0, 1].map(() => { const t = gl.createTexture(); setupTexture(gl, t); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); return t; });

  // Glyph atlas
  const list = [...new Set(CHARS)], cols = Math.min(16, list.length), rows = Math.ceil(list.length / cols);
  const atlasCanvas = Object.assign(document.createElement("canvas"), { width: CW * cols, height: CH * rows });
  const ctx = atlasCanvas.getContext("2d");
  Object.assign(ctx, { font: `300 ${CH * 0.78}px ${FONT}`, textAlign: "center", textBaseline: "middle", fillStyle: "#fff" });
  list.forEach((ch, i) => ctx.fillText(ch, (i % cols) * CW + CW / 2, Math.floor(i / cols) * CH + CH / 2 + 3));
  const atlas = gl.createTexture();
  setupTexture(gl, atlas);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, atlasCanvas);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);

  const clicks = [], trail = [];
  const trailData = new Float32Array(MAX_TRAIL * 4), clickData = new Float32Array(MAX_CLICKS * 4);
  let time = 0, glyphTime = 0, intro = reduce ? 1 : 0, seed = 0, grainClock = 0, raf = 0, last = 0, dead = false, ratio = 1, fw = 1, fh = 1;

  const draw = () => {
    const W = canvas.width, H = canvas.height, aspect = W / H;
    gl.bindVertexArray(vao);
    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    gl.viewport(0, 0, fw, fh);
    gl.useProgram(field.p);
    const f = field.u;
    gl.uniform1f(f.uAspect, aspect); gl.uniform1f(f.uTime, time); gl.uniform1f(f.uIntro, intro); gl.uniform1f(f.uFrame, seed);
    gl.uniform3fv(f.uRamp, ramp); gl.uniform4fv(f.uTrail, trailData); gl.uniform4fv(f.uClicks, clickData);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, W, H);
    gl.useProgram(comp.p);
    const c = comp.u, cellH = CELL * ratio, cellW = cellH * (CW / CH);
    [tex[0], tex[1], atlas].forEach((t, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); });
    gl.uniform1i(c.uField, 0); gl.uniform1i(c.uAux, 1); gl.uniform1i(c.uAtlas, 2);
    gl.uniform2f(c.uResolution, W, H); gl.uniform2f(c.uCell, cellW, cellH);
    gl.uniform2f(c.uOffset, (W - Math.ceil(W / cellW) * cellW) / 2, (H - Math.ceil(H / cellH) * cellH) / 2);
    gl.uniform2f(c.uAtlasGrid, cols, rows); gl.uniform1f(c.uCount, list.length);
    gl.uniform1f(c.uGlyphTime, glyphTime); gl.uniform1f(c.uFrame, seed);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  const resize = () => {
    ratio = Math.min(devicePixelRatio || 1, 1.5);
    canvas.width = Math.max(1, Math.round(container.clientWidth * ratio));
    canvas.height = Math.max(1, Math.round(container.clientHeight * ratio));
    fw = Math.max(1, canvas.width >> 1); fh = Math.max(1, canvas.height >> 1);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    tex.forEach((t, i) => {
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, fw, fh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0);
    });
    draw(); wake();
  };

  const step = dt => {
    trail.forEach(p => p.age += dt);
    while (trail.length && trail[trail.length - 1].age > TRAIL_LIFE) trail.pop();
    for (let i = 0; i < MAX_TRAIL; i++) {
      const p = trail[i], k = p ? 1 - p.age / TRAIL_LIFE : 0;
      trailData.set(p ? [p.x, p.y, k * k, 0] : [0, 0, 0, 0], i * 4);
    }
    clicks.forEach(c => c.age += dt);
    while (clicks.length && clicks[clicks.length - 1].age > CLICK_LIFE) clicks.pop();
    for (let i = 0; i < MAX_CLICKS; i++) {
      const c = clicks[i], k = c ? c.age / CLICK_LIFE : 1;
      clickData.set(c ? [c.x, c.y, c.age, Math.min(1, c.age / 0.08) * (1 - k) * (1 - k)] : [0, 0, 0, 0], i * 4);
    }
  };

  const frame = now => {
    raf = 0;
    if (dead || document.hidden) return;
    const dt = last ? Math.min(0.05, Math.max(0.001, (now - last) / 1000)) : 1 / 60;
    last = now;
    if (!reduce) {
      time += dt * 0.5; glyphTime += dt; grainClock += dt;
      if (grainClock > 1 / 24) { grainClock = 0; seed = (seed + 1) % 97; }
    }
    if (intro < 1) intro = Math.min(1, intro + dt / INTRO);
    step(dt); draw();
    if (!reduce || intro < 1 || clicks.length || trail.length) raf = requestAnimationFrame(frame); else last = 0;
  };
  function wake() { if (!raf && !dead && !document.hidden) raf = requestAnimationFrame(frame); }

  const locate = e => ({ x: (e.clientX / innerWidth - 0.5) * (innerWidth / innerHeight), y: 1 - e.clientY / innerHeight - 0.5 });
  const onMove = e => {
    if (reduce) return;
    const p = locate(e), head = trail[0];
    if (head && Math.hypot(p.x - head.x, p.y - head.y) < TRAIL_STEP) return;
    trail.unshift({ ...p, age: 0 }); trail.length = Math.min(trail.length, MAX_TRAIL); wake();
  };
  const onDown = e => { if (reduce) return; clicks.unshift({ ...locate(e), age: 0 }); clicks.length = Math.min(clicks.length, MAX_CLICKS); wake(); };
  const onVis = () => { last = 0; wake(); };

  const ro = new ResizeObserver(resize);
  ro.observe(container);
  addEventListener("pointermove", onMove, { passive: true });
  addEventListener("pointerdown", onDown, { passive: true });
  document.addEventListener("visibilitychange", onVis);

  return () => {
    dead = true; cancelAnimationFrame(raf); ro.disconnect();
    removeEventListener("pointermove", onMove); removeEventListener("pointerdown", onDown);
    document.removeEventListener("visibilitychange", onVis);
    gl.getExtension("WEBGL_lose_context")?.loseContext(); canvas.remove();
  };
}
