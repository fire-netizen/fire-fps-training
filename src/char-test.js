import * as THREE from 'three';
import { Human } from './character/human.js';
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setSize(1400, 760); renderer.shadowMap.enabled = true; renderer.toneMapping = THREE.ACESFilmicToneMapping;
document.getElementById('c').append(renderer.domElement);
const scene = new THREE.Scene(); scene.background = new THREE.Color('#8fa3b8');
scene.add(new THREE.HemisphereLight(0xcfe0ff, 0x4a4038, 1.6));
const sun = new THREE.DirectionalLight(0xffe0b8, 3); sun.position.set(-4, 8, 6); sun.castShadow = true; scene.add(sun);
const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 20), new THREE.MeshStandardMaterial({ color: '#555b55' })); floor.rotation.x = -Math.PI/2; floor.receiveShadow = true; scene.add(floor);
const cam = new THREE.PerspectiveCamera(32, 1400/760, .1, 100);
const mode = new URLSearchParams(location.search).get('v') || 'front';
const list = [];
function mk(gear, st, tool, x, o={}) { const h = new Human(o); h.setGear(gear); if (tool) h.setTool(tool); h.root.position.x = x; scene.add(h.root); list.push([h, st]); return h; }
const full = { pants:1, boots:1, coat:1, hood:1, scba:1, helmet:1, gloves:1 };
mk({}, { speed: 0 }, null, -5.2);
mk(full, { speed: 0 }, null, -3.6);
mk({ ...full, mask:1 }, { speed: 2.6 }, null, -2.0);
mk(full, { speed: 5.2 }, null, -0.4);
mk(full, { speed: 0.0, aim: 1, aimPitch: .2 }, 'hose', 1.4);
mk(full, { speed: 1.5, crouch: 1 }, null, 3.2);
const f = mk(full, { speed: 1.5, carry: 1 }, null, 5.0);
const sv = new Human({ skin:'#e0b08c', shirt:'#7a8fb5', pants:'#4a4f5e', hair:'#3a2a1e' }); sv.carriedBy(f); list.push([sv,{}]);
const lie = new Human({ skin:'#d6a07c', shirt:'#b55f5f', pants:'#3d4457', longHair:true, hair:'#2a1b14' }); lie.setLying(true); lie.root.position.set(-6.8,0,0); lie.root.rotation.y=.5; scene.add(lie.root); list.push([lie,{}]);
const t0 = performance.now();
let T = 0;
for (let i = 0; i < 60; i++) { for (const [h, st] of list) h.update(1/30, st); }
function frame() {
  for (const [h, st] of list) h.update(1/60, st);
  renderer.render(scene, cam);
}
const views = {
  front: () => { cam.position.set(0, 1.5, 11); cam.lookAt(-0.8, 1.0, 0); },
  back: () => { cam.position.set(0, 1.6, -11); cam.lookAt(-0.8, 1.0, 0); },
  close: () => { cam.position.set(-3.6, 1.62, 3.0); cam.lookAt(-3.6, 1.45, 0); cam.fov = 28; cam.updateProjectionMatrix(); },
  side: () => { cam.position.set(12, 1.4, 0); cam.lookAt(0, .95, 0); },
  tps: () => { cam.position.set(1.4 + 1.2, 2.3, -3.4); cam.lookAt(1.4, 1.3, 1.5); cam.fov=45; cam.updateProjectionMatrix(); },
  hose: () => { cam.position.set(1.4, 1.7, 3.4); cam.lookAt(1.4, 1.2, 0); cam.fov=40; cam.updateProjectionMatrix(); },
  carry: () => { cam.position.set(7.2, 1.7, 3.2); cam.lookAt(5.0, 1.1, 0); cam.fov=38; cam.updateProjectionMatrix(); },
};
views[mode]();
frame(); frame();
window.__done = true;
