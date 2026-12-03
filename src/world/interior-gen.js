// 건물 내부 생성기 — "중앙 복도 + 좌우 호실" 형태의 실내를 만든다 (상가·병원·호텔 등 재사용 가능).
// 미션이 시작될 때 만들고, 끝나면 dispose() 로 지운다 (실내를 모두 미리 만들어 두지 않아 메모리를 아낀다).
import * as THREE from 'three';
import { labelTexture, plasterTex, tileTex, woodTex, tiled } from './textures.js';
import { std } from './props.js';

const sign = (t, o = {}) => new THREE.MeshStandardMaterial({ map: labelTexture(t, { w: 384, h: 110, bg: '#1d3b5c', fg: '#fff', font: 'bold 52px sans-serif', ...o }), roughness: 0.6 });

/**
 * cfg: { origin:[x,y,z], halfW, depth, H, corr, rows:[길이...], wall, rooms:[{side:'L'|'R', row, name, kind}], zoneName }
 * kind: 'shop' | 'storage' | 'control'
 * 좌표계: 건물 안쪽 로컬 좌표 (x: 좌우, z: 입구(0)에서 안쪽으로). I.p(x,y,z) 로 월드 좌표 변환.
 */
export function buildCorridorInterior(W, cfg) {
  const O = cfg.origin, H = cfg.H || 3.4, HW = cfg.halfW || 14, D = cfg.depth || 20, C = cfg.corr || 2.2;
  const solidStart = W.solids.length;
  const grp = new THREE.Group();
  W.scene.add(grp);
  const wx = (x) => O[0] + x, wz = (z) => O[2] + z;
  const I = { group: grp, O: new THREE.Vector3(...O), lamps: [], H, halfW: HW, depth: D, corr: C, rooms: [], cfg };
  I.p = (x, y, z) => new THREE.Vector3(wx(x), y, wz(z));
  I.spawn = I.p(0, 0, 1.8);
  I.exit = I.p(0, 0, 0.8);

  const wallMat = new THREE.MeshStandardMaterial({ map: tiled(plasterTex(cfg.wall || '#d8cfbd'), 5, 1), roughness: 0.95 });
  const floorMat = new THREE.MeshStandardMaterial({ map: tiled(tileTex(), HW / 2, D / 2), roughness: 0.5 });
  const ceilMat = new THREE.MeshStandardMaterial({ color: '#e2ddd2', roughness: 0.95, side: THREE.DoubleSide });
  const wood = std('#6b4a30', 0.6);
  const steel = std('#aab0b6', 0.35, 0.8);

  const fl = W.mesh(grp, new THREE.PlaneGeometry(HW * 2, D), floorMat, wx(0), 0.01, wz(D / 2), { cast: false }); fl.rotation.x = -Math.PI / 2;
  const ce = W.mesh(grp, new THREE.PlaneGeometry(HW * 2, D), ceilMat, wx(0), H, wz(D / 2)); ce.rotation.x = Math.PI / 2;
  W.solid(wx(0), H + 0.2, wz(D / 2), HW * 2 + 2, 0.4, D + 2, 'ceiling');

  const T = 0.26;
  // 벽 조각: x0..x1 × z0..z1 (한 축은 두께), y0..y1
  const seg = (x0, z0, x1, z1, y0 = 0, y1 = H, mat = wallMat, solid = true) => {
    const w = Math.max(Math.abs(x1 - x0), T), d = Math.max(Math.abs(z1 - z0), T);
    W.box(grp, w, y1 - y0, d, wx((x0 + x1) / 2), (y0 + y1) / 2, wz((z0 + z1) / 2), mat, { solid, tag: 'wall' });
  };
  // 외벽
  seg(-HW, 0, -HW, D); seg(HW, 0, HW, D);
  // 앞벽(출입구 2.8m) / 뒷벽(비상구 1.8m)
  seg(-HW, 0, -1.4, 0); seg(1.4, 0, HW, 0); seg(-1.4, 0, 1.4, 0, 2.3, H);
  seg(-HW, D, -0.9, D); seg(0.9, D, HW, D); seg(-0.9, D, 0.9, D, 2.2, H);
  // 출입문 밖 배경 + 이탈 방지
  const outside = new THREE.Mesh(new THREE.BoxGeometry(2.8, 2.3, 0.1), new THREE.MeshBasicMaterial({ color: '#fff0d8' }));
  outside.position.set(wx(0), 1.15, wz(-0.5)); grp.add(outside);
  W.solid(wx(0), 1.6, wz(-0.9), 3.4, 3.2, 0.6, 'exitblock', { water: false });
  const backOut = new THREE.Mesh(new THREE.BoxGeometry(1.8, 2.2, 0.1), new THREE.MeshBasicMaterial({ color: '#2b3a33' }));
  backOut.position.set(wx(0), 1.1, wz(D + 0.5)); grp.add(backOut);
  W.solid(wx(0), 1.6, wz(D + 0.9), 3.0, 3.2, 0.6, 'exitblock', { water: false });

  const fur = (w, h, d, x, y, z, mat, tag = 'furniture') => W.box(grp, w, h, d, wx(x), y, wz(z), mat, { solid: true, round: 0.03, tag, water: false, view: false });
    const deco = (w, h, d, x, y, z, mat) => W.box(grp, w, h, d, wx(x), y, wz(z), mat, { cast: false });
    I.fur = fur; I.deco = deco;

  // 호실
  const edges = [0]; for (const r of cfg.rows) edges.push(edges[edges.length - 1] + r);
  const doorW = 1.7;
  for (const side of ['L', 'R']) {
    const s = side === 'L' ? -1 : 1;
    cfg.rows.forEach((len, i) => {
      const z0 = edges[i], z1 = edges[i + 1], cz = (z0 + z1) / 2;
      const spec = cfg.rooms.find((r) => r.side === side && r.row === i) || { name: '빈 호실', kind: 'shop' };
      const room = { side, row: i, name: spec.name, kind: spec.kind, z0, z1, cz, x0: s * C, x1: s * HW, cx: s * (C + HW) / 2, s,
        door: I.p(s * C, 0, cz), inside: I.p(s * (C + 2.2), 0, cz), outer: s * (HW - 0.2) };
      I.rooms.push(room);
      // 복도쪽 벽 (출입문 틈)
      seg(s * C, z0, s * C, cz - doorW / 2); seg(s * C, cz + doorW / 2, s * C, z1); seg(s * C, cz - doorW / 2, s * C, cz + doorW / 2, 2.2, H);
      // 호실 사이 칸막이
      if (i > 0) seg(s * C, z0, s * HW, z0);
      // 간판 (복도 쪽)
      W.box(grp, 1.6, 0.42, 0.06, wx(s * (C - 0.16)), 2.62, wz(cz), sign(room.name, room.kind === 'control' ? { bg: '#7a2a24' } : room.kind === 'storage' ? { bg: '#555b61' } : {}), { cast: false });
      // 조명 패널
      W.box(grp, 1.4, 0.06, 0.5, wx(s * (C + HW) / 2), H - 0.04, wz(cz), std('#fff6dc', 0.3, 0, { emissive: '#fff0c8', emissiveIntensity: 1.4 }), { cast: false });
      dress(room, i);
    });
  }
  // 복도 조명
  for (const z of [3.2, 10, 16.8]) {
    W.box(grp, 1.2, 0.06, 0.5, wx(0), H - 0.04, wz(z), std('#fff6dc', 0.3, 0, { emissive: '#fff0c8', emissiveIntensity: 1.6 }), { cast: false });
    I.lamps.push({ pos: new THREE.Vector3(wx(0), H - 0.5, wz(z)), color: '#ffe8c0', intensity: 9, distance: 12 });
  }
  for (const r of I.rooms) {
    if (r.row !== 1) I.lamps.push({ pos: I.p(r.cx, H - 0.5, r.cz), color: '#ffe8c0', intensity: 5, distance: 8 });
  }


  // 호실 내부 치장 — 문 앞 중앙은 비워 둔다 (감지기·소화기 점검 동선)
  function dress(r, i) {
    const s = r.s, ox = s * (HW - 0.6);
    if (r.kind === 'shop') {
      const tint = ['#8a3a2b', '#2f5f8a', '#4a7a3a', '#8a6a2a', '#6a4a8a'][(i * 2 + (s > 0 ? 1 : 0)) % 5];
      // 바깥벽 쪽 진열대 + 계산대
      fur(0.5, 1.8, r.z1 - r.z0 - 2.4, ox, 0.9, r.cz, std(tint, 0.7));
      fur(0.9, 1.0, 2.2, s * (C + 4.2), 0.5, r.z0 + 1.3, wood);
      deco(0.5, 0.06, 0.3, s * (C + 4.2), 1.04, r.z0 + 1.3, std('#2a2d31', 0.5));
      if (r.name.includes('카페')) { for (const dz of [-1.4, 1.4]) { fur(0.7, 0.75, 0.7, s * (C + 7), 0.38, r.cz + dz, wood); } }
    } else if (r.kind === 'storage') {
      const box = std('#b58a5a', 0.85);
      fur(1.4, 1.2, 1.2, s * (HW - 1.2), 0.6, r.z0 + 1.2, box);
      fur(1.4, 1.8, 1.2, s * (HW - 1.2), 0.9, r.z0 + 2.6, box);
      fur(1.2, 0.9, 1.4, s * (HW - 3.2), 0.45, r.z1 - 1.2, box);
      fur(2.0, 0.15, 1.0, s * (C + 3.0), 0.08, r.z1 - 1.0, std('#8a6a3a', 0.8));
    } else if (r.kind === 'control') {
      fur(2.2, 0.8, 0.9, s * (HW - 2.2), 0.4, r.cz + 1.4, steel);
      deco(0.9, 0.5, 0.06, s * (HW - 2.2), 1.2, r.cz + 1.0, std('#10161c', 0.3));
      fur(0.9, 0.5, 0.9, s * (C + 5), 0.25, r.z0 + 1.0, std('#3a3f45', 0.6)); // 펌프 제어반 상자
    }
  }

  // 정리
  I.dispose = () => {
    W.scene.remove(grp);
    grp.traverse((o) => { o.geometry && o.geometry.dispose && o.geometry.dispose(); });
    for (const sd of I._mine) { const k = W.solids.indexOf(sd); if (k >= 0) W.solids.splice(k, 1); }
    I._mine = [];
  };
  I._mine = W.solids.slice(solidStart);
  // 이후 미션이 추가하는 solid 도 같이 지우고 싶으면 I.track(solid)
  I.track = (sd) => { I._mine.push(sd); return sd; };
  return I;
}
