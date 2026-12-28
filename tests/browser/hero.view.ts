// Look at the characters: window.shot({ id, mood, view }) draws one picture.
import * as THREE from 'three';
import { HeroView, loadHero, CAST } from '../../src/beat/hero';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
const r = new THREE.WebGLRenderer({ canvas: document.getElementById('c') as HTMLCanvasElement, antialias: true, preserveDrawingBuffer: true }); r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; r.setPixelRatio(1);
const S = new THREE.Scene(); S.background = new THREE.Color('#8fa3ad'); const key = new THREE.DirectionalLight('#fff', 1); key.position.set(1.8, 3.4, 2.6); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); Object.assign(key.shadow.camera, { left: -1.2, right: 1.2, top: 2.2, bottom: -0.4, near: 0.5, far: 8 }); key.shadow.bias = -0.0006; key.shadow.normalBias = 0.006; S.add(key, key.target); r.toneMapping = THREE.AgXToneMapping; r.toneMappingExposure = 1.15; S.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), 0.03).texture; S.environmentIntensity = 0.5; key.intensity = 2.6; key.color.set('#ffe9d0');
const fl = new THREE.Mesh(new THREE.CircleGeometry(3, 40), new THREE.MeshStandardMaterial({ color: '#8b8478' })); fl.rotation.x = -Math.PI / 2; S.add(fl); 
const V: Record<string, HeroView> = {}, cam = new THREE.PerspectiveCamera(24, 1, 0.05, 50);
const views: Record<string, [number, number, number]> = { front: [0, 0, 1], three: [0.62, 0.05, 0.78], side: [1, 0, 0.02], back: [-0.35, 0.12, -0.94] };
await loadHero();
function draw(o: { id: string; mood?: any; view?: string; full?: boolean; fist?: boolean; dist?: number; at?: number[] }, x: number, y: number, w: number, h: number) {
  const v = (V[o.id] ??= new HeroView(CAST[o.id], 1)); for (const q of Object.values(V)) { S.remove(q.group); } S.add(v.group); const P = v.body.model.standingPose(new THREE.Vector3(), new THREE.Vector3(0, 0, 1)); if (o.fist) P.fistL = true;
  const b = P.wristR.clone().addScaledVector(P.handDirR, 0.16); for (let i = 0; i < 30; i++) v.place(P, b, 0.016, o.mood ?? 'calm', null); (v as any).blinkT = 1; v.place(P, b, 0.016, o.mood ?? 'calm', null);
  const d = views[o.view ?? 'front'], t = o.at ? new THREE.Vector3(...o.at) : o.full ? new THREE.Vector3(0, 0.93, 0) : v.head.clone().add(new THREE.Vector3(0, 0.0, 0)), D = o.dist ?? (o.full ? 5 : 1.05); cam.aspect = w / h; cam.updateProjectionMatrix(); cam.position.copy(t).addScaledVector(new THREE.Vector3(...d).normalize(), D); cam.lookAt(t); r.setViewport(x, y, w, h); r.setScissor(x, y, w, h); r.setScissorTest(true); r.render(S, cam);
}
(window as any).sheet = (list: any[], cols = 4, w = 320, h = 360) => { const rows = Math.ceil(list.length / cols); r.setSize(cols * w, rows * h); list.forEach((o, i) => draw(o, (i % cols) * w, (rows - 1 - Math.floor(i / cols)) * h, w, h)); return r.info.render.triangles; };
(window as any).ready = true;
(window as any).each = (f: (v: HeroView) => void) => Object.values(V).forEach(f);
