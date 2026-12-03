// 임무 13 — 건축물 소방시설 종합점검 (중앙상가). 이상 시설은 출동할 때마다 무작위로 정해진다.
import * as THREE from 'three';
import { Mission } from './mission.js';
import { QUIZ } from '../data/quizzes.js';
import { Human } from '../character/human.js';
import { add, PROPS_MAT as PM, std } from '../world/props.js';
import { labelTexture } from '../world/textures.js';
import { buildCorridorInterior } from '../world/interior-gen.js';
import { LAYOUT } from '../world/world.js';

const mulberry = (a) => () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const V = (x, y, z) => new THREE.Vector3(x, y, z);

export class MallInspectionMission extends Mission {
  constructor(G, def) {
    super(G, def);
    this.items = [];
    this.inside = false;
    this.talked = false;
    this.reported = false;
    this.seed = (G.seed13 != null ? G.seed13 : (Math.random() * 4294967296) >>> 0) >>> 0;
  }

  quizPool() { return QUIZ.m13; }

  async setup() {
    const G = this.G, W = G.world, P = G.player;
    const rnd = mulberry(this.seed);
    const pick = (a) => a[Math.floor(rnd() * a.length)];
    const chance = (p) => rnd() < p;
    const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
    const year = new Date().getFullYear();
    G.fx.clearAll();
    W.showZone('outdoor');
    P.setGear({});
    P.setMask(false);
    P.resetStats(G.progress);
    P.allowed = { hose: false, ext: false, tic: false };
    P.equip(null);
    const site = LAYOUT.siteS;
    P.teleport(V(site.spawn[0], 0, site.spawn[1]), 0);

    // ── 내부 생성
    if (W.intS) { W.intS.dispose(); W.intS = null; }
    const I = (W.intS = buildCorridorInterior(W, {
      origin: LAYOUT.interiorS, H: 3.4, halfW: 14, depth: 20, corr: 2.2, rows: [6.5, 6.5, 7], wall: '#d8cfbd',
      rooms: [
        { side: 'L', row: 0, name: '카페', kind: 'shop' }, { side: 'L', row: 1, name: '편의점', kind: 'shop' }, { side: 'L', row: 2, name: '창고', kind: 'storage' },
        { side: 'R', row: 0, name: '미용실', kind: 'shop' }, { side: 'R', row: 1, name: '학원', kind: 'shop' }, { side: 'R', row: 2, name: '방재실', kind: 'control' },
      ],
    }));
    I.group.visible = false;
    this.I = I;
    const C = I.corr, D = I.depth, grp = I.group;
    const own = (o) => { grp.add(o); this.addProp(o); return o; };
    const room = (side, row) => I.rooms.find((r) => r.side === side && r.row === row);
    const plate = (g, txt, y, ry, o = {}) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(o.w || 0.4, o.h || 0.16), new THREE.MeshBasicMaterial({ map: labelTexture(txt, { w: 256, h: 100, bg: o.bg || '#c8281f', fg: '#fff', font: 'bold 44px sans-serif' }) })); m.position.y = y; m.rotation.y = ry; g.add(m); return m; };
    const reg = (it) => {
      this.items.push(it);
      this.addInteract({
        pos: it.stand, radius: it.radius || 2.1, label: it.label, hold: it.hold || 0, enabled: () => !it.judged && !this.reported,
        onUse: () => (it.type === 'det' ? this.testDet(it) : this.judge(it)),
      });
      return it;
    };

    // ── 감지기 6 (복도 2 + 호실 4) — 1~2개 불량
    const detSpots = [[0, 5], [0, 14], [room('L', 0).cx, room('L', 0).cz + 1.7], [room('L', 1).cx, room('L', 1).cz + 1.7], [room('R', 0).cx, room('R', 0).cz + 1.7], [room('R', 1).cx, room('R', 1).cz + 1.7]]; // 호실 조명(중앙)과 겹치지 않게 비켜 설치
    const badDet = new Set(shuffle([0, 1, 2, 3, 4, 5]).slice(0, chance(0.5) ? 2 : 1));
    detSpots.forEach(([x, z], i) => {
      const g = new THREE.Group(); g.position.copy(I.p(x, I.H - 0.04, z));
      add(g, new THREE.CylinderGeometry(0.16, 0.16, 0.07, 18), std('#f2f2ee', 0.5), 0, 0, 0);
      const led = add(g, new THREE.SphereGeometry(0.03, 8, 6), std('#2a8a3a', 0.4, 0, { emissive: '#2a8a3a', emissiveIntensity: 1.2 }), 0, -0.05, 0.1);
      own(g);
      const bad = badDet.has(i);
      reg({ id: `det${i}`, type: 'det', grp: 'det', label: `감지기 ${i + 1} 작동시험`, ok: !bad, why: '작동시험에 반응하지 않음(불량)', led, stand: I.p(x, 0, z), pos: I.p(x, I.H - 0.3, z), hold: 1.2, radius: 2.6, name: `감지기 ${i + 1}` });
    });

    // ── 소화기 5 — 1~3대 이상
    const kinds = ['old', 'gauge', 'pin', 'hose', 'sign'];
    // 소화기는 벽면(두께 0.26 → 표면 ±0.13)에 딱 붙여 설치: wall=벽 표면 x, n=열린 공간 쪽 방향
    const WS = 0.13;
    const extList = [
      { wall: -(C - WS), n: 1, z: 1.7, place: '복도 입구 쪽' },
      { wall: C - WS, n: -1, z: 12.4, place: '복도 중간' },
      { wall: -(C + WS), n: -1, z: room('L', 1).cz + 1.6, place: '편의점 안' },
      { wall: C + WS, n: 1, z: room('R', 0).cz + 1.6, place: '미용실 안' },
      { wall: C + WS, n: 1, z: room('R', 2).cz + 1.6, place: '방재실 안' },
    ].map((e) => ({ ...e, at: [e.wall + e.n * 0.11, e.z], stand: [e.wall + e.n * 1.1, e.z], face: e.n }));
    const badExt = new Map();
    shuffle([0, 1, 2, 3, 4]).slice(0, 1 + Math.floor(rnd() * 3)).forEach((i) => badExt.set(i, pick(kinds)));
    extList.forEach((s, i) => {
      const k = badExt.get(i);
      const spec = { made: year - 2 - Math.floor(rnd() * 6), gauge: 'ok', pin: true, hose: true, sign: true };
      if (k === 'old') spec.made = year - 11 - Math.floor(rnd() * 4);
      if (k === 'gauge') spec.gauge = 'low';
      if (k === 'pin') spec.pin = false;
      if (k === 'hose') spec.hose = false;
      if (k === 'sign') spec.sign = false;
      const why = { old: `제조 ${spec.made}년 — 내용연수(10년) 초과`, gauge: '압력계 지침이 적색(저압)', pin: '안전핀·봉인이 없음', hose: '호스에 균열(노즐 파손)', sign: '소화기 표지가 없음' }[k];
      const e = new THREE.Group(); e.position.copy(I.p(s.at[0], 0, s.at[1]));
      add(e, new THREE.CylinderGeometry(0.09, 0.09, 0.45, 18), PM.red, 0, 0.5, 0);
      add(e, new THREE.SphereGeometry(0.09, 14, 8), PM.red, 0, 0.74, 0);
      add(e, new THREE.CylinderGeometry(0.03, 0.03, 0.08, 8), PM.black, 0, 0.82, 0);
      add(e, new THREE.CylinderGeometry(0.05, 0.05, 0.02, 14), std(spec.gauge === 'ok' ? '#2a9a4a' : '#d02a22', 0.4), 0, 0.7, 0.09 * s.face, { rx: Math.PI / 2 });
      if (spec.pin) add(e, new THREE.TorusGeometry(0.03, 0.006, 6, 12), PM.silver, 0.05, 0.8, 0);
      if (spec.hose) add(e, new THREE.CylinderGeometry(0.012, 0.012, 0.3, 6), PM.black, 0.08, 0.6, 0.02);
      own(e);
      if (spec.sign) { const sg = new THREE.Group(); sg.position.copy(I.p(s.wall + s.n * 0.02, 1.5, s.at[1])); sg.add(new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.14), new THREE.MeshBasicMaterial({ map: labelTexture('소화기', { w: 256, h: 96, bg: '#c8281f', fg: '#fff', font: 'bold 54px sans-serif' }) }))); sg.rotation.y = s.face > 0 ? Math.PI / 2 : -Math.PI / 2; own(sg); }
      reg({ id: `ext${i}`, type: 'ext', grp: 'ext', label: `소화기 ${i + 1} 점검 (${s.place})`, ok: !k, why, spec, place: s.place, stand: I.p(s.stand[0], 0, s.stand[1]), pos: I.p(s.at[0], 1.0, s.at[1]), name: `소화기 ${i + 1}` });
    });

    // ── 유도등 3 — 0~1개 이상
    const lightBad = chance(0.65) ? Math.floor(rnd() * 3) : -1;
    const lightKind = pick(['off', 'covered']);
    [{ n: '출입구 유도등', x: 0, z: 0.25, y: 2.55, ry: Math.PI, st: [0, 1.6] }, { n: '복도 통로유도등', x: 0, z: 8.2, y: 2.75, ry: 0, st: [0, 8.2] }, { n: '비상구 유도등', x: 0, z: D - 0.25, y: 2.5, ry: 0, st: [0, D - 1.8] }].forEach((s, i) => {
      const bad = lightBad === i;
      const off = bad && lightKind === 'off';
      const g = new THREE.Group(); g.position.copy(I.p(s.x, s.y, s.z)); g.rotation.y = s.ry;
      const body = add(g, new THREE.BoxGeometry(0.62, 0.26, 0.07), std('#e6e6e0', 0.5), 0, 0, 0);
      const face = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.2), new THREE.MeshStandardMaterial({ map: labelTexture(i === 1 ? '비상구 →' : '비상구', { w: 256, h: 96, bg: off ? '#2a3a30' : '#0f7d3d', fg: off ? '#445' : '#fff', font: 'bold 56px sans-serif' }), emissive: off ? '#000' : '#14a85a', emissiveIntensity: off ? 0 : 1.3 }));
      face.position.z = 0.04; g.add(face); void body;
      if (bad && lightKind === 'covered') add(g, new THREE.BoxGeometry(0.7, 0.34, 0.05), std('#e8c32a', 0.8), 0, 0, 0.09);
      own(g);
      reg({ id: `lt${i}`, type: 'light', grp: 'path', label: `${s.n} 점검`, ok: !bad, why: off ? '유도등이 꺼져 있음(소등)' : '표지를 현수막이 가리고 있음', mode: bad ? lightKind : 'ok', stand: I.p(s.st[0], 0, s.st[1]), pos: I.p(s.x, s.y, s.z), name: s.n });
    });

    // ── 방화문 2 (방재실 / 비상구) — 0~2개 이상
    const fdKind = [chance(0.5) ? pick(['wedge', 'closer']) : 'ok', chance(0.5) ? pick(['locked', 'closer']) : 'ok'];
    [{ n: '방재실 방화문', x: C, z: room('R', 2).cz, st: [0.6, room('R', 2).cz - 0.5], side: 'room' }, { n: '비상구 방화문', x: 0, z: D, st: [-0.7, D - 2.0], side: 'back' }].forEach((s, i) => {
      const k = fdKind[i];
      const g = new THREE.Group(); g.position.copy(I.p(s.x, 0, s.z));
      if (s.side === 'room') { // 문짝: 문틀 한쪽(z=-0.8)에 경첩을 두고 방 안쪽으로 90° 열려 벽에 닿지 않게
        const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.9, 2.1, 0.07), std('#6b7076', 0.5, 0.5)); leaf.position.set(0.7, 1.05, -0.78); g.add(leaf);
        if (k === 'wedge') { const w = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.09, 0.12), std('#b58a5a', 0.8)); w.position.set(1.0, 0.045, -0.6); w.rotation.y = 0.4; g.add(w); }
      } else {
        const leaf = new THREE.Mesh(new THREE.BoxGeometry(1.7, 2.1, 0.07), std('#5c6a62', 0.5, 0.5)); leaf.position.set(0, 1.05, 0.12); g.add(leaf);
        if (k === 'locked') { const ch = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.025, 6, 14), std('#4a4d52', 0.4, 0.8)); ch.position.set(0.5, 1.0, 0.07); g.add(ch); const lk = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.14, 0.06), std('#d4a82a', 0.4, 0.8)); lk.position.set(0.5, 0.8, 0.07); g.add(lk); }
        plate(g, '방화문', 1.75, Math.PI, { w: 0.5, h: 0.18 }).position.z = 0.075;
      }
      own(g);
      const why = { wedge: '고임목으로 문을 열어 고정(자동으로 닫히지 않음)', closer: '도어클로저(자동폐쇄장치) 파손 — 닫히지 않음', locked: '비상구가 체인·자물쇠로 잠겨 있음' }[k];
      reg({ id: `fd${i}`, type: 'door', grp: 'path', label: `${s.n} 점검`, ok: k === 'ok', why, mode: k, isExit: s.side === 'back', stand: I.p(s.st[0], 0, s.st[1]), pos: I.p(s.x, 1.4, s.z), name: s.n, radius: 2.5 });
    });

    // ── 피난 통로 적치물 2곳 — 0~2곳
    [{ n: '비상구 앞 통로', at: [0.55, D - 0.8], dim: [1.5, 1.0, 0.9], st: [0, D - 2.6] }, { n: '창고 앞 복도', at: [-1.2, room('L', 2).cz - 0.9], dim: [1.5, 1.3, 1.0], st: [0.3, room('L', 2).cz - 2.4] }].forEach((s, i) => {
      const has = chance(0.55);
      let box = null, sd = null;
      if (has) {
        box = W.box(grp, s.dim[0], s.dim[1], s.dim[2], I.p(s.at[0], 0, 0).x, s.dim[1] / 2, I.p(0, 0, s.at[1]).z, std('#b58a5a', 0.85), { solid: true, tag: 'clutter', water: false, view: false });
        sd = I.track(W.solids[W.solids.length - 1]); this.addProp(box);
        const b2 = W.box(grp, 0.7, 0.5, 0.7, I.p(s.at[0] + 0.1, 0, 0).x, s.dim[1] + 0.25, I.p(0, 0, s.at[1]).z, std('#9a7448', 0.85), { cast: false }); this.addProp(b2); box = [box, b2];
      }
      reg({ id: `pa${i}`, type: 'path', grp: 'path', label: `${s.n} 확인`, ok: !has, why: '피난통로에 물건이 적치됨', has, box, sd, dimS: s.dim, stand: I.p(s.st[0], 0, s.st[1]), pos: I.p(s.at[0], 1.0, s.at[1]), name: s.n });
    });

    // ── 옥내소화전함
    {
      const hk = chance(0.6) ? pick(['nohose', 'nonozzle', 'lamp', 'blocked']) : 'ok';
      const g = new THREE.Group(); g.position.copy(I.p(C - 0.13 - 0.11, 0, 5.7));
      const cab = new THREE.MeshStandardMaterial({ map: labelTexture('옥내소화전', { w: 256, h: 340, bg: '#b4231b', fg: '#fff', font: 'bold 44px sans-serif' }), roughness: 0.5 });
      add(g, new THREE.BoxGeometry(0.22, 1.2, 0.7), cab, 0, 1.35, 0);
      const lamp = add(g, new THREE.SphereGeometry(0.05, 10, 8), std(hk === 'lamp' ? '#3a1a18' : '#ff3a2a', 0.4, 0, { emissive: hk === 'lamp' ? '#000' : '#ff3a2a', emissiveIntensity: hk === 'lamp' ? 0 : 1.6 }), -0.115, 2.1, 0);
      void lamp; own(g);
      if (hk === 'blocked') { const bb = W.box(grp, 1.0, 0.9, 0.8, I.p(C - 1.0, 0, 0).x, 0.45, I.p(0, 0, 5.7).z, std('#b58a5a', 0.85), { solid: true, tag: 'clutter', water: false, view: false }); I.track(W.solids[W.solids.length - 1]); this.addProp(bb); }
      const why = { nohose: '호스가 비치되어 있지 않음', nonozzle: '관창(노즐)이 분실됨', lamp: '위치표시등이 꺼져 있음', blocked: '함 앞에 물건이 쌓여 개방이 불가능함' }[hk];
      reg({ id: 'hyd', type: 'hydrant', grp: 'panel', label: '옥내소화전함 점검', ok: hk === 'ok', why, mode: hk, stand: I.p(C - 1.9, 0, 5.7 - 0.6), pos: I.p(C - 0.2, 1.4, 5.7), name: '옥내소화전함' });
    }

    // ── 수신기 (방재실)
    {
      const R2 = room('R', 2);
      const sc = pick(['bell', 'bell', 'battery', 'ok', 'ok']);
      const g = new THREE.Group(); g.position.copy(I.p(I.halfW - 0.13 - 0.15, 1.35, R2.cz - 1.4));
      add(g, new THREE.BoxGeometry(0.3, 0.9, 0.7), std('#7a2a24', 0.45, 0.4), 0, 0, 0);
      const pl = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.62), new THREE.MeshBasicMaterial({ map: labelTexture('수신기 ▣', { w: 256, h: 256, bg: '#7a2a24', fg: '#fff', font: 'bold 44px sans-serif' }) }));
      pl.rotation.y = -Math.PI / 2; pl.position.x = -0.155; g.add(pl);
      own(g);
      const why = { bell: '경종(음향장치) 스위치가 정지 위치', battery: '예비전원(축전지) 이상 표시등 점등', ok: '' }[sc];
      reg({ id: 'panel', type: 'panel', grp: 'panel', label: '자동화재탐지설비 수신기 확인', ok: sc === 'ok', why, mode: sc, stand: I.p(I.halfW - 1.9, 0, R2.cz - 1.4), pos: I.p(I.halfW - 0.3, 1.5, R2.cz - 1.4), name: '수신기', radius: 2.4 });
    }

    // ── 관계인 (소방안전관리자)
    const mgr = new Human({ skin: '#c99472', hair: '#2a1d16', shirt: '#496a8c', pants: '#2c2f3a', scale: 1.0 });
    mgr.root.position.copy(I.p(-0.7, 0, 3.9)); mgr.root.rotation.y = Math.PI * 0.85;
    grp.add(mgr.root); this.humans.push(mgr); this.mgr = mgr;
    I.track(G.world.solid(mgr.root.position.x, 0.9, mgr.root.position.z, 0.7, 1.8, 0.7, 'person', { water: false, view: false }));
    this.addInteract({ pos: V(mgr.root.position.x + 1.1, 0, mgr.root.position.z - 0.5), radius: 2.2, label: '관계인(소방안전관리자)과 면담', enabled: () => !this.reported && this.inside, onUse: () => this.talk() });

    // ── 출입 / 퇴실
    const door = LAYOUT.siteS.door;
    this.doorPos = V(door[0], 0, door[1]);
    this.addInteract({ pos: this.doorPos, radius: 2.6, label: '상가 출입구로 들어가기', enabled: () => !this.inside, onUse: () => this.enter() });
    this.addInteract({ pos: I.p(0, 0, 1.0), radius: 1.6, label: '밖으로 나가기', enabled: () => this.inside, onUse: () => this.leave() });

    this.addObj('enter', '중앙상가 출입구로 이동 (E)')
      .addObj('talk', '관계인(소방안전관리자) 면담')
      .addObj('det', '감지기 6곳 작동시험', '0/6')
      .addObj('ext', '소화기 5대 점검·판정', '0/5')
      .addObj('path', '피난·방화시설 점검 (유도등·방화문·통로)', '0/7')
      .addObj('panel', '옥내소화전·수신기 점검', '0/2')
      .addObj('report', '점검 결과를 관계인에게 통보');
    this.setActive('enter');
    this.total = this.items.length;
    G.ui.toast('이상 시설은 출동 때마다 달라집니다. 건물 안의 모든 시설을 하나씩 확인하세요', 'info');
  }

  enter() {
    const G = this.G, P = G.player, I = this.I;
    this.inside = true;
    G.world.showZone('mall');
    P.teleport(I.p(0, 0, 1.8), 0);
    G.camRig.dist = 3.3; G.camRig.pitch = 0.22;
    G.camRig.update(0, P, null, { free: false });
    this.complete('enter'); this.setActive(this.talked ? 'det' : 'talk');
    G.ui.banner('🏢 중앙상가 1층 — 종합점검 시작', 2200);
  }

  leave() {
    const G = this.G, P = G.player, W = G.world;
    this.inside = false;
    W.showZone('outdoor');
    G.engine.setDensity(G.engine.zone.density);
    P.teleport(V(this.doorPos.x, 0, this.doorPos.z - 1.2), Math.PI);
    G.ui.toast('건물 밖으로 나왔습니다', 'info');
  }

  async talk() {
    const G = this.G;
    G.state = 'modal';
    if (!this.talked) {
      await G.ui.ask(`<div class="talk"><div class="who">🧑‍💼 관계인 (소방안전관리자)</div>
        <p>"오셨군요. 이 건물은 근린생활시설(상가) 1층입니다. 복도 좌우로 카페·편의점·창고·미용실·학원·방재실이 있습니다."</p>
        <p>"점검에 협조하겠습니다. 문제가 있는 시설은 점검이 끝난 뒤 알려 주세요. 바로 조치하겠습니다."</p></div>`, [{ label: '점검을 시작합니다', primary: true, value: true }]);
      G.ui.close(); G.resume();
      this.talked = true; this.complete('talk'); this.setActive('det');
      return;
    }
    const left = this.items.filter((x) => !x.judged).length;
    if (left > 0) {
      await G.ui.ask(`<div class="talk"><div class="who">🧑‍💼 관계인</div><p>"아직 확인하지 못한 시설이 ${left}곳 남았습니다. 점검을 마치고 오세요."</p></div>`, [{ label: '확인', primary: true, value: true }]);
      G.ui.close(); G.resume(); return;
    }
    await this.report();
  }

  async testDet(d) {
    const G = this.G;
    d.judged = true;
    if (d.ok) { d.led.material.color.set('#e02a1a'); d.led.material.emissive.set('#e02a1a'); G.ui.toast(`${d.name}: 작동 확인 (적색 표시등 점등) — 정상`, 'good'); G.sfx.ok(); }
    else { G.ui.toast(`${d.name}: 시험기에 반응 없음 — 불량! 점검표에 기록됩니다`, 'bad'); G.sfx.bad(); d.found = true; }
    this.afterJudge(d);
  }

  rows(list) { return list.map(([k, v, warn]) => `<p>${k}: <b${warn ? ' style="color:#ff8a6a"' : ''}>${v}</b></p>`).join(''); }

  async judge(it) {
    const G = this.G;
    G.state = 'modal';
    let html = '', btns = [{ label: '✅ 적합 (이상 없음)', value: 'ok' }, { label: '❌ 부적합 (불량)', primary: true, value: 'bad' }, { label: '나중에 다시', value: 'later' }];
    const yr = new Date().getFullYear();
    if (it.type === 'ext') {
      const s = it.spec;
      html = `<div class="who">🧯 ${it.name} 점검 — ${it.place} (분말 ABC)</div>` + this.rows([['제조연월', `${s.made}년 (올해 ${yr}년)`], ['지시압력계', s.gauge === 'ok' ? '🟢 녹색(정상 범위)' : '🔴 적색(저압)', s.gauge !== 'ok'], ['안전핀·봉인', s.pin ? '있음' : '없음(이탈)', !s.pin], ['호스·노즐', s.hose ? '이상 없음' : '호스 균열·노즐 파손', !s.hose], ['소화기 표지', s.sign ? '부착됨' : '없음', !s.sign]]);
    } else if (it.type === 'light') {
      html = `<div class="who">🟢 ${it.name} 점검</div>` + this.rows([['점등 상태', it.mode === 'off' ? '꺼짐(소등)' : '켜짐(녹색)', it.mode === 'off'], ['표시면', it.mode === 'covered' ? '현수막이 일부를 가리고 있음' : '가리는 물건 없음', it.mode === 'covered'], ['예비전원 전환 시험', it.mode === 'off' ? '점등되지 않음' : '정상']]);
    } else if (it.type === 'door') {
      const m = it.mode;
      html = `<div class="who">🚪 ${it.name} 점검</div>` + this.rows([
        ['문 상태', m === 'wedge' ? '고임목으로 열려 고정됨' : m === 'closer' ? '반쯤 열린 채 닫히지 않음' : m === 'locked' ? '체인·자물쇠로 잠김' : '닫힘 유지(손을 놓으면 자동으로 닫힘)', m !== 'ok'],
        ['도어클로저', m === 'closer' ? '파손(암이 빠져 있음)' : '정상 작동', m === 'closer'],
        [it.isExit ? '비상구 개방' : '출입 구조', m === 'locked' ? '안에서 열리지 않음' : '손잡이로 즉시 개방 가능', m === 'locked']]);
    } else if (it.type === 'path') {
      html = `<div class="who">🚧 ${it.name} 확인</div>` + this.rows([['통로 상태', it.has ? '상자·물건이 쌓여 있음' : '비어 있음', it.has], ['피난 방향 표지', '식별 가능']]) + '<p>※ 피난통로·방화구획 주변에는 물건을 쌓아 둘 수 없습니다.</p>';
    } else if (it.type === 'hydrant') {
      const m = it.mode;
      html = `<div class="who">🧯 옥내소화전함 점검</div>` + this.rows([['함 앞 공간', m === 'blocked' ? '상자가 쌓여 문을 열 수 없음' : '장애물 없음', m === 'blocked'], ['위치표시등(적색)', m === 'lamp' ? '꺼짐' : '점등', m === 'lamp'], ['호스', m === 'nohose' ? '없음' : '정상 비치(결속·꼬임 없음)', m === 'nohose'], ['관창(노즐)', m === 'nonozzle' ? '분실' : '비치됨', m === 'nonozzle']]);
    } else if (it.type === 'panel') {
      const m = it.mode;
      const ph = {
        bell: '<p>🟢 주전원 &nbsp; 🟢 예비전원 &nbsp; 🟡 <b>경종 정지</b> 표시등 점등</p><p>경종(음향장치) 스위치가 \'정지\' 위치에 있습니다.</p>',
        battery: '<p>🟢 주전원 &nbsp; 🟡 <b>예비전원 감시 이상</b> 점등 · 축전지 전압 저하</p><p>정전 시 수신기가 작동하지 못할 수 있습니다.</p>',
        ok: '<p>🟢 주전원 &nbsp; 🟢 예비전원 &nbsp; 🟢 회로 정상 · 경종 정상 위치</p><p>화재·고장·정지 표시가 없습니다.</p>',
      }[m];
      const opt = {
        bell: [{ label: '경종 스위치를 정상 위치로 복구하고 기록한다', value: 'good' }, { label: '이상 없음 — 그대로 둔다', value: 'w1' }, { label: '수신기 전원을 끈다', value: 'w2' }],
        battery: [{ label: '예비전원 불량으로 기록하고 축전지 교체를 통보한다', value: 'good' }, { label: '복구 스위치만 눌러 표시등을 끈다', value: 'w1' }, { label: '주전원이 정상이므로 이상 없음으로 기록한다', value: 'w2' }],
        ok: [{ label: '이상 없음으로 기록한다', value: 'good' }, { label: '경종 정지 스위치를 눌러 둔다', value: 'w1' }, { label: '화재 신호 점검을 위해 수신기를 초기화한다', value: 'w2' }],
      }[m];
      const sh = opt.map((o, k) => ({ o, k, r: Math.sin(k * 12.9898 + this.seed * 0.001) })).sort((a, b) => a.r - b.r).map((x) => x.o);
      this.cur = it;
      const v = await G.ui.ask(`<div class="talk"><div class="who">📟 자동화재탐지설비 수신기</div>${ph}<p>어떻게 조치하시겠습니까?</p></div>`, [...sh, { label: '나중에 다시', value: 'later' }]);
      G.ui.close(); G.resume();
      if (v === 'later') return;
      it.judged = true;
      if (v === 'good') { G.ui.toast(m === 'ok' ? '수신기 이상 없음 — 정확한 판단' : `정확한 조치: ${it.why} → 기록`, 'good'); G.sfx.ok(); if (m !== 'ok') it.found = true; }
      else this.mistake(m === 'ok' ? '정상인 수신기를 잘못 조작·판정했습니다' : `수신기 조치 오류 — ${it.why} 상태를 올바르게 처리하지 못했습니다`, 80);
      this.afterJudge(it);
      return;
    }
    this.cur = it;
    const v = await G.ui.ask(`<div class="talk">${html}</div>`, btns);
    G.ui.close(); G.resume();
    if (v === 'later') return;
    it.judged = true;
    const saidBad = v === 'bad';
    if (saidBad === !it.ok) {
      G.sfx.ok();
      if (!it.ok) {
        it.found = true;
        G.ui.toast(`${it.name}: 부적합 — ${it.why}`, 'good');
        if (it.type === 'path' && it.has) this.clearClutter(it);
      } else G.ui.toast(`${it.name}: 적합 판정`, 'good');
    } else if (it.ok) this.mistake(`${it.name}은(는) 이상이 없는데 부적합으로 판정했습니다`, 50);
    else this.mistake(`${it.name}의 문제(${it.why})를 놓쳤습니다`, 70);
    this.afterJudge(it);
  }

  clearClutter(it) {
    for (const b of [].concat(it.box || [])) { b.parent && b.parent.remove(b); }
    if (it.sd) { it.sd.active = false; const k = this.G.world.solids.indexOf(it.sd); if (k >= 0) this.G.world.solids.splice(k, 1); }
  }

  afterJudge(it) {
    const cnt = (g) => this.items.filter((x) => x.grp === g && x.judged).length, all = (g) => this.items.filter((x) => x.grp === g).length;
    for (const g of ['det', 'ext', 'path', 'panel']) {
      this.setCount(g, `${cnt(g)}/${all(g)}`);
      if (cnt(g) === all(g)) { this.complete(g); }
    }
    const left = this.items.filter((x) => !x.judged).length;
    if (left === 0) { this.setActive('report'); this.G.ui.banner('점검 완료 — 관계인에게 결과를 통보하세요', 2600); }
    else { const nxt = ['det', 'ext', 'path', 'panel'].find((g) => cnt(g) < all(g)); this.setActive(nxt); }
  }

  async report() {
    const G = this.G;
    this.reported = true;
    G.state = 'modal';
    const bad = this.items.filter((x) => !x.ok), found = bad.filter((x) => x.found), missed = bad.filter((x) => !x.found);
    const list = bad.map((x) => `<li>${x.found ? '✔' : '✖'} ${x.name}: ${x.why}</li>`).join('');
    const v = await G.ui.ask(`<div class="talk"><div class="who">📝 점검 결과 통보 — 중앙상가 1층</div>
      <p>총 ${this.items.length}개 시설 중 불량 <b>${bad.length}건</b> · 발견 ${found.length}건 · 놓침 ${missed.length}건</p>
      <ul style="text-align:left">${list}</ul>
      <p>관계인에게 어떻게 조치하시겠습니까?</p></div>`, [
      { label: '불량 사항을 점검표에 기록하고 관계인에게 시정을 통보한다', primary: true, value: 'good' },
      { label: '말로만 알려 주고 기록은 남기지 않는다', value: 'w1' },
      { label: '점검자가 현장에서 직접 모두 교체·수리한다', value: 'w2' },
    ]);
    G.ui.close(); G.resume();
    if (v !== 'good') this.mistake('점검 결과는 서면(점검표)으로 기록하고 관계인에게 시정을 통보해야 합니다 — 시정은 관계인의 책임입니다', 60);
    this.complete('report');
    G.ui.banner('종합점검 완료');
    setTimeout(() => this.finish(true), 900);
  }

  update() {
    const I = this.I; if (!I || this.reported) { this.markerTarget = null; return; }
    const P = this.G.player;
    if (!this.inside) { this.markerTarget = { pos: V(this.doorPos.x, 2.6, this.doorPos.z), label: '중앙상가 출입구' }; return; }
    if (!this.talked) { const p = this.mgr.root.position; this.markerTarget = { pos: V(p.x, 2.1, p.z), label: '관계인 면담' }; return; }
    let best = null, bd = 1e9;
    for (const it of this.items) { if (it.judged) continue; const d = Math.hypot(it.stand.x - P.pos.x, it.stand.z - P.pos.z); if (d < bd) { bd = d; best = it; } }
    if (best) { this.markerTarget = { pos: V(best.pos.x, Math.max(1.2, best.pos.y), best.pos.z), label: best.label.replace(/ 점검.*| 확인| 작동시험/, '') }; return; }
    const p = this.mgr.root.position; this.markerTarget = { pos: V(p.x, 2.1, p.z), label: '결과 통보 (관계인)' };
  }

  teardown() {
    const W = this.G.world;
    if (W.intS) { W.showZone('outdoor'); W.intS.dispose(); W.intS = null; }
  }
}
