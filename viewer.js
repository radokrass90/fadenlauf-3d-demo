import * as THREE from './vendor/three.module.js';
import { GLTFLoader } from './vendor/GLTFLoader.js';
import { RoomEnvironment } from './vendor/RoomEnvironment.js';

const COLORS = { Vogelbeere: '#97231d', Tanne: '#1f4b3a', Schiefer: '#525b66' };

export async function mount(el, { calm }) {
  const canvas = el.querySelector('canvas');
  const gl = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  gl.setPixelRatio(Math.min(devicePixelRatio, 2));
  gl.toneMapping = THREE.NeutralToneMapping; gl.toneMappingExposure = 1.12;
  gl.shadowMap.enabled = true; gl.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(26, 1, .1, 50);
  const pm = new THREE.PMREMGenerator(gl);
  scene.environment = pm.fromScene(new RoomEnvironment(), .04).texture; scene.environmentIntensity = .55; pm.dispose();
  const sun = new THREE.DirectionalLight(0xfff6ea, 2.1); sun.position.set(-2.6, 3.4, 3); sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024); sun.shadow.radius = 8; sun.shadow.bias = -.0008; sun.shadow.normalBias = .02;
  Object.assign(sun.shadow.camera, { left: -1.6, right: 1.6, top: 1.6, bottom: -1.6 }); scene.add(sun);
  const spot = document.createElement('canvas'); spot.width = spot.height = 256;
  const g = spot.getContext('2d'), rg = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  rg.addColorStop(0, 'rgba(22,32,27,.5)'); rg.addColorStop(.45, 'rgba(22,32,27,.2)'); rg.addColorStop(1, 'rgba(22,32,27,0)');
  g.fillStyle = rg; g.fillRect(0, 0, 256, 256);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 1.15), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(spot), transparent: true, depthWrite: false }));
  floor.rotation.x = -Math.PI / 2; floor.position.set(.12, -1.1, 0); scene.add(floor);
  const wool = await new THREE.TextureLoader().loadAsync('media/wool.webp');
  wool.wrapS = wool.wrapT = THREE.RepeatWrapping; wool.anisotropy = 8;

  const tint = { value: new THREE.Color(COLORS.Vogelbeere) }, mix = { value: 1 };
  const { scene: coat } = await new GLTFLoader().loadAsync('media/coat.glb');
  coat.traverse(o => {
    if (!o.isMesh) return;
    o.castShadow = o.receiveShadow = true;
    const m = o.material; m.metalness = 0; m.metalnessMap = null; m.roughness = 1; m.envMapIntensity = 1; m.normalScale?.set(.55, .55);
    if (m.map) m.map.anisotropy = 8;
    /* Nur das rote Tuch umfärben: Knöpfe und Bügel behalten ihre Farbe. */
    m.onBeforeCompile = s => {
      s.uniforms.uTint = tint; s.uniforms.uMix = mix; s.uniforms.uWool = { value: wool };
      s.vertexShader = 'varying vec3 vP; varying vec3 vN0;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = position; vN0 = normal;');
      s.fragmentShader = 'uniform vec3 uTint; uniform float uMix; uniform sampler2D uWool; varying vec3 vP; varying vec3 vN0;\n' + s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
        float hi = max(diffuseColor.g, diffuseColor.b);
        float cloth = smoothstep(.45, .7, (diffuseColor.r - hi) / max(diffuseColor.r, .001));
        float light = pow(clamp(diffuseColor.r / .42, .02, 2.), .45);
        diffuseColor.rgb = mix(diffuseColor.rgb, uTint * light, cloth * uMix);
        /* Wollstruktur aus dem Foto, von drei Seiten projiziert, plus heller Flaum an den Kanten. */
        vec3 tw = pow(abs(normalize(vN0)), vec3(4.)); tw /= tw.x + tw.y + tw.z;
        float nap = texture2D(uWool, vP.zy * 2.6).g * tw.x + texture2D(uWool, vP.xz * 2.6).g * tw.y + texture2D(uWool, vP.xy * 2.6).g * tw.z;
        diffuseColor.rgb *= mix(1., max(.12, 1. + (nap - .5) * 2.3), cloth);`)
        .replace('#include <opaque_fragment>', `float rim = pow(1. - saturate(dot(normalize(vViewPosition), normal)), 2.4);
        outgoingLight += diffuseColor.rgb * rim * cloth * 1.1;
        #include <opaque_fragment>`);
    };
  });
  const pivot = new THREE.Group(); pivot.add(coat); scene.add(pivot);

  let angle = -.45, speed = 0, drag = null, visible = true, idle = !calm, want = { c: tint.value.clone(), m: 1 }, dirty = true;
  const size = () => {
    const w = el.clientWidth, h = el.clientHeight; gl.setSize(w, h, false); cam.aspect = w / h;
    const d = Math.max(1.16 / Math.tan(cam.fov * Math.PI / 360), .74 / Math.tan(cam.fov * Math.PI / 360) / cam.aspect);
    cam.position.set(0, .12, d + .3); cam.lookAt(0, -.04, 0); cam.updateProjectionMatrix(); dirty = true;
  };
  new ResizeObserver(size).observe(el); size();
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe(el);

  const touched = () => { idle = false; el.classList.add('touched'); };
  el.addEventListener('pointerdown', e => { drag = e.clientX; speed = 0; touched(); el.setPointerCapture(e.pointerId); });
  el.addEventListener('pointermove', e => { if (drag === null) return; speed = (e.clientX - drag) * .008; angle += speed; drag = e.clientX; dirty = true; });
  ['pointerup', 'pointercancel'].forEach(t => el.addEventListener(t, () => { drag = null; }));
  el.addEventListener('keydown', e => {
    const d = { ArrowLeft: -.25, ArrowRight: .25 }[e.key]; if (!d) return;
    e.preventDefault(); touched(); angle += d; dirty = true;
  });

  let last = performance.now();
  gl.setAnimationLoop(now => {
    const dt = Math.min(.05, (now - last) / 1000); last = now;
    if (!visible) return;
    if (idle) { angle += dt * .38; dirty = true; }
    if (drag === null && Math.abs(speed) > .0004) { angle += speed; speed *= .94; dirty = true; }
    if (Math.abs(want.m - mix.value) > .002 || (want.m && Math.abs(tint.value.g - want.c.g) + Math.abs(tint.value.r - want.c.r) > .001)) {
      const k = calm ? 1 : 1 - Math.exp(-dt * 9);
      mix.value += (want.m - mix.value) * k; tint.value.lerp(want.c, k); dirty = true;
    }
    if (!dirty) return;
    pivot.rotation.y = angle; gl.render(scene, cam); dirty = false;
  });

  return { color(name) {
    want.c = new THREE.Color(COLORS[name]); dirty = true;
  } };
}
