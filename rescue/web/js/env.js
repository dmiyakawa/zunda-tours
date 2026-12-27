// 場面ごとの映り込み用の環境マップ。小さな世界（空・地面・光る板）を作って PMREM に通す。
import * as THREE from 'three';

export function makeEnvironment(renderer, { top = 0x0a0c14, horizon = 0x2a1a22, bottom = 0x1a0e12, sun = null, sunColor = 0xfff0dc, strips = [] } = {}) {
  const s = new THREE.Scene();
  const dome = new THREE.Mesh(new THREE.SphereGeometry(50, 48, 32), new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: { a: { value: new THREE.Color(top) }, b: { value: new THREE.Color(horizon) }, c: { value: new THREE.Color(bottom) } },
    vertexShader: 'varying vec3 p; void main(){ p = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `uniform vec3 a,b,c; varying vec3 p;
      void main(){ float y = normalize(p).y; vec3 k = y > 0. ? mix(b,a,pow(y,.45)) : mix(b,c,pow(-y,.4)); gl_FragColor = vec4(k,1.); }`,
  }));
  s.add(dome);
  const card = (dir, w, h, color, power) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }));
    m.position.copy(dir).normalize().multiplyScalar(30);
    m.lookAt(0, 0, 0);
    s.add(m);
  };
  if (sun) card(sun, 9, 9, sunColor, 14);
  for (const q of strips) card(new THREE.Vector3(...q.dir), q.w, q.h, q.color, q.power);
  const g = new THREE.PMREMGenerator(renderer);
  const rt = g.fromScene(s, 0.01, 0.1, 100);
  g.dispose();
  s.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
  return rt.texture;
}
