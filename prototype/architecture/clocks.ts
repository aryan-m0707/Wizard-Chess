import * as T from 'three';
import type { ClockVisualState } from '../../src/game/cathedral';
import type { Library } from './kit';

function createDial(white: boolean, kit: Library) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const c = canvas.getContext('2d')!;
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  const dial = new T.Group();
  const face = new T.Mesh(new T.CircleGeometry(1, 64), new T.MeshBasicMaterial({ map: texture, fog: false }));
  face.position.z = 0.105;
  const rim = new T.Mesh(new T.TorusGeometry(1, 0.057, 8, 64), kit.materials.bronze);
  rim.position.z = 0.09;
  const housing = new T.Mesh(new T.CylinderGeometry(1.04, 0.91, 0.2, 32), kit.materials.iron);
  housing.rotation.x = Math.PI / 2;
  dial.add(housing, rim, face);
  let previous = '';
  function update(state: ClockVisualState) {
    const seconds = Math.ceil((white ? state.whiteMs : state.blackMs) / 1000);
    const active = state.running && state.activeColor === (white ? 'w' : 'b');
    const time = state.unlimited
      ? '∞'
      : Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
    const key = time + active;
    if (key === previous) return;
    previous = key;
    const tint = white ? '#bceeff' : '#ffb874';
    c.setTransform(1, 0, 0, 1, 256, 256);
    const enamel = c.createRadialGradient(0, 0, 60, 0, 0, 250);
    enamel.addColorStop(0, '#050710');
    enamel.addColorStop(0.79, white ? '#102235' : '#2f1716');
    enamel.addColorStop(1, '#070811');
    c.fillStyle = enamel;
    c.fillRect(-256, -256, 512, 512);
    for (const radius of [194, 232, 240]) {
      c.strokeStyle = active ? tint : '#b88949';
      c.lineWidth = radius === 232 ? 6 : 3;
      c.beginPath();
      c.arc(0, 0, radius, 0, Math.PI * 2);
      c.stroke();
    }
    c.save();
    for (let i = 0; i < 60; i++) {
      c.rotate(Math.PI / 30);
      c.fillStyle = i % 5 ? '#c28d53' : tint;
      c.fillRect(-3, 204, i % 5 ? 5 : 9, i % 5 ? 12 : 21);
    }
    c.restore();
    c.textAlign = 'center';
    c.fillStyle = tint;
    c.font = 'bold 48px Georgia';
    c.fillText(white ? 'WHITE' : 'BLACK', 0, -69);
    c.shadowColor = tint;
    c.shadowBlur = active ? 17 : 7;
    c.font = 'bold 138px Georgia';
    c.fillStyle = '#fff5dc';
    c.fillText(time, 0, 62, 366);
    c.fillStyle = tint;
    c.beginPath();
    for (let i = 0; i < 16; i++) {
      const r = i % 2 ? 10 : i % 4 ? 20 : 36;
      c.lineTo(r * Math.cos((i * Math.PI) / 8), 127 + r * Math.sin((i * Math.PI) / 8));
    }
    c.fill();
    c.shadowBlur = 0;
    texture.needsUpdate = true;
  }
  return { dial, update };
}

// Preview the same state shape consumed by the game without starting a match.
export function createClocks(kit: Library) {
  const root = new T.Group();
  const plinth = new T.CylinderGeometry(0.76, 0.85, 1.51, 8);
  const pair = [false, true].map((white) => {
    const mount = new T.Group();
    const stem = new T.Group();
    for (const part of kit.library.get('hourglass')!) {
      stem.add(
        new T.Mesh(
          part.geometry,
          part.material.name === 'ormolu' ? kit.materials.bronze : kit.materials.limestone
        )
      );
    }
    const { dial, update } = createDial(white, kit);
    const base = new T.Mesh(plinth, kit.materials.limestone);
    base.position.y = -1.025;
    mount.add(stem, dial, base);
    root.add(mount);
    return { mount, stem, dial, update, side: white ? 1 : -1 };
  });
  const state: ClockVisualState = {
    whiteMs: 600000,
    blackMs: 600000,
    activeColor: 'w',
    running: false,
    unlimited: false,
  };
  let started = 0;
  function preview(mode: string) {
    state.activeColor = mode === 'black' ? 'b' : 'w';
    root.visible = mode !== 'hidden';
    state.running = mode === 'white' || mode === 'black';
    started = performance.now();
  }
  function layout(view: string, aspect: number, gameplay: boolean) {
    const diagonal = view === 'angle' || view === 'aisle';
    const portrait = aspect < 0.85;
    // Narrow screens have more space beyond the back rank. The dials occupy
    // the far steps there so they do not cover a rook or fall outside the frame.
    const rear = portrait && (gameplay || view === 'hall' || view === 'wide' || view === 'aisle');
    const scale = rear && gameplay ? 1.68 : 1.04;
    const height = rear ? 2.65 : 1.81;
    root.rotation.y = diagonal ? (rear ? Math.atan2(7.4, 8.8) : 0.52) : 0;
    for (const { mount, stem, dial, side } of pair) {
      const offset = rear ? 4.55 : diagonal ? 8.66 : 7.37;
      mount.position.set(side * offset, 0, rear ? (view === 'black' ? 8.13 : -8.13) : 0);
      stem.position.y = -0.265;
      stem.scale.set(1.12, (height - stem.position.y - 0.82 * scale) / 1.4, 1.12);
      dial.scale.setScalar(scale);
      dial.position.y = height;
    }
  }

  function fit(camera: T.PerspectiveCamera) {
    if (!root.visible) return 0;
    root.updateMatrixWorld();
    let tangent = 0;
    for (const { dial } of pair) {
      const p = dial.getWorldPosition(new T.Vector3()).applyMatrix4(camera.matrixWorldInverse);
      const radius = dial.scale.x * 1.11;
      tangent = Math.max(
        tangent,
        (Math.abs(p.x) + radius) / (-p.z - 0.18) / camera.aspect / 0.96,
        (Math.abs(p.y) + radius) / (-p.z - 0.18) / 0.8
      );
    }
    return tangent;
  }

  const orientation = new T.Quaternion();
  const sightline = new T.Vector3();
  const position = new T.Vector3();
  function update(now: number, camera: T.Camera, free: boolean) {
    if (!root.visible) return;
    // A near-side clock can mask the board during a side-on orbit.
    // Use the same foreground cutaway principle as the stone arcade.
    sightline.copy(camera.position).normalize();
    const remaining = Math.max(0, 600000 - (now - started));
    state.whiteMs = state.running && state.activeColor === 'w' ? remaining : 600000;
    state.blackMs = state.running && state.activeColor === 'b' ? remaining : 600000;
    orientation.copy(root.quaternion).invert().multiply(camera.quaternion);
    for (const clock of pair) {
      clock.mount.getWorldPosition(position);
      clock.mount.visible = !free || position.dot(sightline) < 3.8;
      clock.dial.quaternion.copy(orientation);
      clock.update(state);
    }
  }
  return { root, layout, preview, update, fit };
}
