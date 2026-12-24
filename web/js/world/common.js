import * as THREE from 'three';

// 再現性のある乱数
export function rng(seed = 1) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 3D simplex noise + fbm（Ashima Arts / Stefan Gustavson, MIT）
export const NOISE_GLSL = /* glsl */`
vec3 mod289(vec3 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 mod289(vec4 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 permute(vec4 x){return mod289(((x*34.0)+10.0)*x);}
vec4 taylorInvSqrt(vec4 r){return 1.79284291400159-0.85373472095314*r;}
float snoise(vec3 v){
  const vec2 C=vec2(1.0/6.0,1.0/3.0); const vec4 D=vec4(0.0,0.5,1.0,2.0);
  vec3 i=floor(v+dot(v,C.yyy)); vec3 x0=v-i+dot(i,C.xxx);
  vec3 g=step(x0.yzx,x0.xyz); vec3 l=1.0-g; vec3 i1=min(g.xyz,l.zxy); vec3 i2=max(g.xyz,l.zxy);
  vec3 x1=x0-i1+C.xxx; vec3 x2=x0-i2+C.yyy; vec3 x3=x0-D.yyy;
  i=mod289(i);
  vec4 p=permute(permute(permute(i.z+vec4(0.0,i1.z,i2.z,1.0))+i.y+vec4(0.0,i1.y,i2.y,1.0))+i.x+vec4(0.0,i1.x,i2.x,1.0));
  float n_=0.142857142857; vec3 ns=n_*D.wyz-D.xzx;
  vec4 j=p-49.0*floor(p*ns.z*ns.z); vec4 x_=floor(j*ns.z); vec4 y_=floor(j-7.0*x_);
  vec4 x=x_*ns.x+ns.yyyy; vec4 y=y_*ns.x+ns.yyyy; vec4 h=1.0-abs(x)-abs(y);
  vec4 b0=vec4(x.xy,y.xy); vec4 b1=vec4(x.zw,y.zw);
  vec4 s0=floor(b0)*2.0+1.0; vec4 s1=floor(b1)*2.0+1.0; vec4 sh=-step(h,vec4(0.0));
  vec4 a0=b0.xzyw+s0.xzyw*sh.xxyy; vec4 a1=b1.xzyw+s1.xzyw*sh.zzww;
  vec3 p0=vec3(a0.xy,h.x); vec3 p1=vec3(a0.zw,h.y); vec3 p2=vec3(a1.xy,h.z); vec3 p3=vec3(a1.zw,h.w);
  vec4 norm=taylorInvSqrt(vec4(dot(p0,p0),dot(p1,p1),dot(p2,p2),dot(p3,p3)));
  p0*=norm.x; p1*=norm.y; p2*=norm.z; p3*=norm.w;
  vec4 m=max(0.5-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.0); m=m*m;
  return 105.0*dot(m*m,vec4(dot(p0,x0),dot(p1,x1),dot(p2,x2),dot(p3,x3)));
}
float fbm(vec3 p){ float a=0.5, s=0.0; for(int i=0;i<5;i++){ s+=a*snoise(p); p*=2.03; a*=0.5; } return s; }
float fbm3(vec3 p){ float a=0.5, s=0.0; for(int i=0;i<3;i++){ s+=a*snoise(p); p*=2.07; a*=0.5; } return s; }
`;

export function canvasTexture(w, h, draw, { repeat = null, srgb = true } = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(c);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  if (repeat) { tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(repeat[0], repeat[1]); }
  return tex;
}

// 金属パネル（船体・壁）。base: 地の色, line: 溝の色, lights: 窓明かりを描くか
export function panelTexture({ w = 512, h = 512, base = '#5a5f68', line = 'rgba(0,0,0,.45)', seed = 3, cells = 8,
                               lights = null, lightColor = '#ffd890', grime = 0.25 } = {}) {
  const r = rng(seed);
  const color = canvasTexture(w, h, (ctx) => {
    ctx.fillStyle = base; ctx.fillRect(0, 0, w, h);
    // 濃淡
    for (let i = 0; i < 400; i++) {
      ctx.fillStyle = `rgba(${r() < 0.5 ? '0,0,0' : '255,255,255'},${r() * 0.05 * grime * 4})`;
      ctx.fillRect(r() * w, r() * h, r() * w * 0.3, r() * h * 0.3);
    }
    // パネル割り
    const cw = w / cells;
    ctx.strokeStyle = line; ctx.lineWidth = 2;
    for (let y = 0; y < h; y += cw) {
      let x = 0;
      while (x < w) {
        const pw = cw * (1 + Math.floor(r() * 3));
        const ph = cw * (r() < 0.3 ? 2 : 1);
        ctx.strokeRect(x + 1, y + 1, pw - 2, ph - 2);
        if (r() < 0.15) { ctx.fillStyle = 'rgba(0,0,0,.18)'; ctx.fillRect(x + 4, y + 4, pw - 8, ph - 8); }
        x += pw;
      }
    }
    // リベット
    ctx.fillStyle = 'rgba(0,0,0,.35)';
    for (let i = 0; i < 300; i++) ctx.fillRect(Math.floor(r() * w / 8) * 8 + 2, Math.floor(r() * h / 8) * 8 + 2, 2, 2);
  });
  let emissive = null;
  if (lights) {
    emissive = canvasTexture(w, h, (ctx) => {
      ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = lightColor;
      for (let i = 0; i < lights; i++) {
        const x = Math.floor(r() * w / 6) * 6, y = Math.floor(r() * h / 10) * 10;
        const n = 1 + Math.floor(r() * 6);
        for (let k = 0; k < n; k++) if (r() < 0.8) ctx.fillRect(x + k * 6, y, 4, 3);
      }
    });
  }
  return { color, emissive };
}

// 放射状のぼかし円（スプライト用）
export function glowTexture(size = 128, inner = 'rgba(255,255,255,1)', outer = 'rgba(255,255,255,0)', power = 1) {
  return canvasTexture(size, size, (ctx, w) => {
    const g = ctx.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    g.addColorStop(0, inner);
    g.addColorStop(Math.min(0.9, 0.25 * power), inner.replace(/[\d.]+\)$/, '0.5)'));
    g.addColorStop(1, outer);
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, w);
  }, { srgb: false });
}

export function glowSprite(color, size, opacity = 1) {
  const mat = new THREE.SpriteMaterial({
    map: GLOW_TEX(), color, transparent: true, opacity, blending: THREE.AdditiveBlending,
    depthWrite: false, toneMapped: false,
  });
  const s = new THREE.Sprite(mat);
  s.scale.set(size, size, 1);
  return s;
}
let _glow = null;
export const GLOW_TEX = () => (_glow ??= glowTexture(128));

// 発光体用の色（ブルームさせたいので 1 を超える値も使う）
export const hdr = (hex, k = 1) => new THREE.Color(hex).multiplyScalar(k);

export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (t) => t * t * (3 - 2 * t);
export const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const easeIn = (t) => t * t * t;
export const easeOut = (t) => 1 - Math.pow(1 - t, 3);
