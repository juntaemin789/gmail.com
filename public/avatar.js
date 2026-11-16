// 사람 모양 아바타. 키 약 1.75m, 앞쪽이 +z 방향.
// 무릎과 팔꿈치가 있어서 걷기, 앉기, 기대어 눕기, 물건 들기, 몸짓을 할 수 있음.
import * as THREE from '/vendor/three.module.js';

export const SKINS = ['#f7dcc8', '#efc4a2', '#d9a47c', '#b07a55', '#7a5238'];
export const HAIR_STYLES = ['짧은 머리', '단발', '긴 머리', '묶은 머리', '모자', '민머리'];
export const HAIR_COLORS = ['#1f1b18', '#4a3222', '#8a5a2b', '#d0aa62', '#b9bac2', '#a8403c'];
export const TOPS = ['#e9ecef', '#2f3640', '#c0392b', '#2e6fd1', '#2f9e6a', '#e8a530', '#8e5fc7', '#e58fb0'];
export const BOTTOMS = ['#2c3e50', '#1c1c1f', '#3d5a80', '#b8a78a', '#6b4f3a', '#7f8c8d'];
export const EMOTES = { wave: '👋', laugh: '😄', clap: '👏', stretch: '🙆' };
const HIP = 0.86; // 엉덩이 높이

export function randomLook() {
  const r = (n) => Math.floor(Math.random() * n);
  return { skin: r(SKINS.length), hair: r(4), hairColor: r(HAIR_COLORS.length), top: r(TOPS.length), bottom: r(BOTTOMS.length) };
}

function mesh(geo, mat, x, y, z, parent) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  parent.add(m);
  return m;
}
const std = (color, rough) => new THREE.MeshStandardMaterial({ color, roughness: rough == null ? 0.8 : rough });

export function makeAvatar(look) {
  const g = new THREE.Group();
  const skin = std(SKINS[look.skin] || SKINS[0], 0.65);
  const top = std(TOPS[look.top] || TOPS[0], 0.85);
  const bottom = std(BOTTOMS[look.bottom] || BOTTOMS[0], 0.9);
  const hairMat = std(HAIR_COLORS[look.hairColor] || HAIR_COLORS[0], 0.6);
  const shoe = std('#f1f1f1', 0.6);
  const dark = std('#22242a', 0.4);

  // rig: 엉덩이를 중심으로 움직이는 몸 전체 (앉으면 낮아지고, 기대면 뒤로 젖혀짐)
  const rig = new THREE.Group();
  rig.position.y = HIP;
  g.add(rig);

  // 다리: 엉덩이 → 허벅지 → 무릎 → 종아리 → 신발
  const thighGeo = new THREE.CapsuleGeometry(0.095, 0.25, 4, 12);
  const shinGeo = new THREE.CapsuleGeometry(0.083, 0.27, 4, 12);
  const shoeGeo = new THREE.BoxGeometry(0.15, 0.09, 0.27);
  const legs = [-1, 1].map((side) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.105, 0, 0);
    rig.add(hip);
    mesh(thighGeo, bottom, 0, -0.2, 0, hip);
    const knee = new THREE.Group();
    knee.position.y = -0.42;
    hip.add(knee);
    mesh(shinGeo, bottom, 0, -0.2, 0, knee);
    mesh(shoeGeo, shoe, 0, -0.395, 0.045, knee);
    return { hip, knee };
  });

  // 골반과 상체 (상의가 골반을 덮도록 아래로 길게)
  mesh(new THREE.CapsuleGeometry(0.15, 0.08, 4, 12), bottom, 0, 0.02, 0, rig).scale.set(1.15, 1, 0.8);
  mesh(new THREE.CapsuleGeometry(0.2, 0.36, 8, 20), top, 0, 0.31, 0, rig).scale.set(1.1, 1, 0.72);
  mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.1, 10), skin, 0, 0.61, 0, rig);

  // 팔: 어깨 → 위팔 → 팔꿈치 → 아래팔 → 손
  const upperGeo = new THREE.CapsuleGeometry(0.062, 0.16, 4, 10);
  const foreGeo = new THREE.CapsuleGeometry(0.055, 0.16, 4, 10);
  const handGeo = new THREE.SphereGeometry(0.066, 10, 8);
  const arms = [-1, 1].map((side) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.285, 0.51, 0);
    rig.add(shoulder);
    mesh(upperGeo, top, 0, -0.13, 0, shoulder);
    const elbow = new THREE.Group();
    elbow.position.y = -0.27;
    shoulder.add(elbow);
    mesh(foreGeo, top, 0, -0.12, 0, elbow);
    const hand = new THREE.Group();
    hand.position.y = -0.28;
    elbow.add(hand);
    mesh(handGeo, skin, 0, 0, 0, hand);
    return { shoulder, elbow, hand, side };
  });

  // 머리
  const head = new THREE.Group();
  head.position.set(0, 0.8, 0);
  head.scale.setScalar(1.08);
  rig.add(head);
  mesh(new THREE.SphereGeometry(0.17, 24, 18), skin, 0, 0, 0, head).scale.set(1.02, 1.1, 1.06);
  const eyeGeo = new THREE.SphereGeometry(0.02, 8, 6);
  mesh(eyeGeo, dark, -0.06, 0.015, 0.165, head).castShadow = false;
  mesh(eyeGeo, dark, 0.06, 0.015, 0.165, head).castShadow = false;
  mesh(new THREE.SphereGeometry(0.022, 8, 6), skin, 0, -0.03, 0.178, head).castShadow = false; // 코

  // 머리 모양
  const cap = () => new THREE.SphereGeometry(0.182, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.52);
  const style = look.hair;
  if (style === 4) { // 모자
    const capMat = std(BOTTOMS[look.bottom] || BOTTOMS[0], 0.8);
    mesh(cap(), capMat, 0, 0.03, 0, head).scale.set(1, 1.02, 1.05);
    mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.02, 16, 1, false, -Math.PI / 2, Math.PI), capMat, 0, 0.06, 0.13, head);
    mesh(new THREE.SphereGeometry(0.176, 16, 10, 0, Math.PI, Math.PI * 0.3, Math.PI * 0.4), hairMat, 0, 0, 0, head).rotation.y = Math.PI;
  } else if (style !== 5) {
    const c = mesh(cap(), hairMat, 0, 0.012, -0.012, head);
    c.scale.set(1.05, 1.12, 1.1);
    c.rotation.x = -0.38;
    if (style === 1 || style === 2) { // 단발, 긴 머리: 뒤와 옆을 덮는 머리카락
      const len = style === 1 ? 0.2 : 0.42;
      const side = hairMat.clone(); side.side = THREE.DoubleSide;
      mesh(new THREE.CylinderGeometry(0.185, style === 1 ? 0.19 : 0.17, len, 18, 1, true, Math.PI * 0.62, Math.PI * 1.76), side, 0, 0.03 - len / 2, -0.012, head);
    } else if (style === 3) { // 묶은 머리
      mesh(new THREE.SphereGeometry(0.075, 12, 10), hairMat, 0, 0.13, -0.17, head);
    } else { // 짧은 머리: 뒤통수
      mesh(new THREE.SphereGeometry(0.18, 16, 10, 0, Math.PI, Math.PI * 0.35, Math.PI * 0.32), hairMat, 0, 0.005, -0.005, head).rotation.y = Math.PI;
    }
  }

  g.userData = {
    rig, legs, arms, head, phase: Math.random() * 10, walk: 0, clock: Math.random() * 10,
    pose: 'stand', seatH: 0.5, item: 'none', itemMesh: null, emote: null, emoteT: 0
  };
  return g;
}

// 손에 드는 물건. 팔을 앞으로 굽혔을 때 위쪽이 손의 +z 방향이라 그쪽으로 세움
function makeItem(kind) {
  const f = new THREE.Group();
  if (kind === 'coffee' || kind === 'tea') {
    const cup = mesh(new THREE.CylinderGeometry(0.042, 0.034, 0.11, 14), std(kind === 'coffee' ? '#f4f1ea' : '#cfe3d4', 0.5), 0, -0.02, 0.075, f);
    cup.rotation.x = Math.PI / 2;
    const band = mesh(new THREE.CylinderGeometry(0.044, 0.04, 0.045, 14), std(kind === 'coffee' ? '#8a5a3a' : '#f4f1ea', 0.9), 0, -0.02, 0.07, f);
    band.rotation.x = Math.PI / 2;
    mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.012, 14), std(kind === 'coffee' ? '#2a2a2e' : '#7a5a3a', 0.5), 0, -0.02, 0.135, f).rotation.x = Math.PI / 2;
  } else if (kind === 'soda') {
    mesh(new THREE.CylinderGeometry(0.033, 0.033, 0.12, 14), std('#d63b3b', 0.3), 0, -0.02, 0.075, f).rotation.x = Math.PI / 2;
    mesh(new THREE.CylinderGeometry(0.031, 0.031, 0.008, 14), std('#c9ced6', 0.3), 0, -0.02, 0.138, f).rotation.x = Math.PI / 2;
  } else if (kind === 'skewer') {
    mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.3, 6), std('#d9b88a'), 0, -0.02, 0.12, f).rotation.x = Math.PI / 2;
    [0.14, 0.19, 0.24].forEach((z, i) => mesh(new THREE.SphereGeometry(0.03, 8, 6), std(i === 1 ? '#6f9e4a' : '#b5632b', 0.7), 0, -0.02, z, f));
  } else if (kind === 'book') {
    const b = mesh(new THREE.BoxGeometry(0.3, 0.2, 0.03), std('#2f5d8a', 0.8), -0.27, 0.02, 0.05, f);
    b.rotation.x = -0.5;
    mesh(new THREE.BoxGeometry(0.27, 0.18, 0.012), std('#f6f2e8', 0.9), -0.27, 0.027, 0.068, f).rotation.x = -0.5;
  }
  return f;
}

// 자세(stand / sit / lie)와 손에 든 물건을 바꿈
export function setAvatarState(g, state) {
  const u = g.userData;
  if (state.pose) u.pose = state.pose;
  if (state.h != null) u.seatH = state.h;
  if (state.item != null && state.item !== u.item) {
    if (u.itemMesh) { u.arms[1].hand.remove(u.itemMesh); disposeAvatar(u.itemMesh); u.itemMesh = null; }
    u.item = state.item;
    if (state.item !== 'none') { u.itemMesh = makeItem(state.item); u.arms[1].hand.add(u.itemMesh); }
  }
}
export function playEmote(g, kind) {
  if (!EMOTES[kind]) return;
  g.userData.emote = kind;
  g.userData.emoteT = 0;
}

// 매 프레임: 걷기, 숨쉬기, 앉기, 물건 들기, 몸짓을 관절 각도로 표현
export function animateAvatar(g, moving, dt) {
  const u = g.userData;
  const k = 1 - Math.exp(-dt * 10);                 // 목표 각도로 부드럽게 다가가는 정도
  const to = (obj, axis, v) => { obj.rotation[axis] += (v - obj.rotation[axis]) * k; };
  const seated = u.pose !== 'stand';
  u.walk += ((moving && !seated ? 1 : 0) - u.walk) * k;
  u.phase += dt * (moving ? 9 : 1.6);
  u.clock += dt;
  const s = Math.sin(u.phase), w = u.walk;

  // 몸: 높이와 기울기
  const lean = u.pose === 'lie' ? -0.62 : seated ? -0.08 : 0.05 * w;
  const rigY = seated ? u.seatH + 0.1 : HIP + Math.abs(Math.cos(u.phase)) * 0.03 * w + Math.sin(u.clock * 1.6) * 0.004;
  u.rig.position.y += (rigY - u.rig.position.y) * k;
  let leanNow = lean, headX = 0, headY = seated ? Math.sin(u.clock * 0.3) * 0.2 : Math.sin(u.clock * 0.55) * 0.12 * (1 - w);

  // 다리
  u.legs.forEach((leg, i) => {
    const dir = i === 0 ? 1 : -1;
    if (seated) {
      to(leg.hip, 'x', -Math.PI / 2 - lean + (u.pose === 'lie' ? 0.25 : 0));
      to(leg.knee, 'x', u.pose === 'lie' ? 0.75 : Math.PI / 2);
    } else {
      to(leg.hip, 'x', s * dir * 0.62 * w);
      to(leg.knee, 'x', Math.max(0, -s * dir) * 0.95 * w + 0.04);
    }
  });

  // 팔: [어깨 앞뒤, 팔꿈치, 어깨 옆으로 들기]
  const pose = [[0, -0.12, 0], [0, -0.12, 0]];
  if (seated) { pose[0] = [-0.3, -0.75, 0]; pose[1] = [-0.3, -0.75, 0]; }
  else { pose[0][0] = -s * 0.5 * w; pose[1][0] = s * 0.5 * w; pose[0][1] -= 0.35 * w; pose[1][1] -= 0.35 * w; }

  if (u.item === 'book') { // 두 손으로 들고 내려다봄
    pose[0] = [-0.55, -1.35, 0]; pose[1] = [-0.55, -1.35, 0]; headX = 0.38; headY *= 0.2;
  } else if (u.item !== 'none') { // 오른손에 들고 가끔 한 모금
    const sip = (u.clock % 7) > 5.6 && !moving ? Math.sin(((u.clock % 7) - 5.6) / 1.4 * Math.PI) : 0;
    pose[1] = [-0.35 - 0.75 * sip, -1.2 - 0.85 * sip, 0];
    headX = -0.12 * sip;
  }

  if (u.emote) {
    u.emoteT += dt;
    const t = u.emoteT, fast = Math.sin(t * 13);
    if (u.emote === 'wave') { pose[1] = [0, -0.5 + fast * 0.45, 2.55]; }
    else if (u.emote === 'laugh') { leanNow -= 0.12 + Math.abs(fast) * 0.05; headX = -0.25; u.rig.position.y += Math.abs(fast) * 0.012; }
    else if (u.emote === 'clap') { pose[0] = [-1.05, -0.95, -0.28 - fast * 0.14]; pose[1] = [-1.05, -0.95, 0.28 + fast * 0.14]; }
    else if (u.emote === 'stretch') { const up = Math.min(1, t * 2); pose[0] = [0, -0.1, -2.85 * up]; pose[1] = [0, -0.1, 2.85 * up]; leanNow -= 0.14 * up; headX = -0.3 * up; }
    if (t > 2.4) u.emote = null;
  }

  u.arms.forEach((arm, i) => {
    to(arm.shoulder, 'x', pose[i][0]);
    to(arm.elbow, 'x', pose[i][1]);
    // 팔을 옆으로 드는 각도: 왼팔은 음수, 오른팔은 양수 방향
    to(arm.shoulder, 'z', arm.side * 0.09 + (u.emote === 'clap' ? -pose[i][2] : pose[i][2]));
  });
  to(u.rig, 'x', leanNow);
  to(u.head, 'x', headX - (u.pose === 'lie' ? lean * 0.6 : 0));
  to(u.head, 'y', headY);
}

export function disposeAvatar(g) {
  g.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
}
