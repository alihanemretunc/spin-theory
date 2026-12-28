// The close-up of ball and sponge as a strip of moments.
import * as THREE from 'three';
import { Macro } from '../../src/beat/macro';
const cv = document.getElementById('c') as HTMLCanvasElement, x = cv.getContext('2d')!, r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); r.setSize(640, 360); r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; const m = new Macro(), S = new THREE.Scene(), C = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ map: m.target.texture })); S.add(q); r.outputColorSpace = THREE.SRGBColorSpace;
[0.04, 0.1, 0.16, 0.22, 0.28, 0.34, 0.4, 0.46, 0.55].forEach((t, i) => { m.start('#f0a93c', 1, 60, true); m.render(r, t); r.setRenderTarget(null); r.render(S, C); x.drawImage(r.domElement, (i % 3) * 427, Math.floor(i / 3) * 240, 427, 240); });
