import * as T from 'three';
import type { ClockVisualState } from '../cathedral';
import type { Library } from './kit';

export function displayTime(ms: number, unlimited: boolean) {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return unlimited ? '∞' : Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}

type ClockKit = {
  library: Library['library'];
  materials: Pick<Library['materials'], 'bronze' | 'iron' | 'limestone'>;
};

function createDial(white: boolean, faceGeometry: T.CircleGeometry) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const c = canvas.getContext('2d')!;
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  const dial = new T.Group();
  const face = new T.Mesh(faceGeometry, new T.MeshBasicMaterial({ map: texture, fog: false }));
  face.position.z = 0.105;
  dial.add(face);
  let previous = '';
  function update(state: ClockVisualState) {
    const ms = white ? state.whiteMs : state.blackMs;
    const active = state.running && state.activeColor === (white ? 'w' : 'b');
    const time = displayTime(ms, state.unlimited);
    const key = time + active;
    if (key === previous) return;
    previous = key;
    face.material.color.setScalar(!state.unlimited && ms <= 0 ? 0.38 : 1);
    const tint = !state.unlimited && ms <= 30000 ? '#ff8974' : white ? '#bceeff' : '#ffb874';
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

// Presentation only. Timing, pauses and increments belong to the match controller.
export function createClocks(kit: ClockKit) {
  const root = new T.Group();
  const plinth = new T.CylinderGeometry(0.76, 0.85, 1.51, 8);
  const face = new T.CircleGeometry(1, 64);
  const pair = [false, true].map((white) => {
    const mount = new T.Group();
    const stem = new T.Group();
    const { dial, update } = createDial(white, face);
    mount.add(stem, dial);
    root.add(mount);
    return { mount, stem, dial, update, side: white ? 1 : -1 };
  });
  // Keep the two independently painted faces. Hardware and supports share
  // paired draws in the clock root's local coordinates.
  const hardware = (shape: T.BufferGeometry, material: T.Material) => {
    const mesh = new T.InstancedMesh(shape, material, 2);
    mesh.frustumCulled = false;
    root.add(mesh);
    return mesh;
  };
  const bases = hardware(plinth.translate(0, -1.025, 0), kit.materials.limestone);
  const stems = kit.library.get('hourglass')!.map(part =>
    hardware(part.geometry, part.material.name === 'ormolu' ? kit.materials.bronze : kit.materials.limestone));
  const rims = hardware(new T.TorusGeometry(1, .057, 8, 64).translate(0, 0, .09), kit.materials.bronze);
  const housings = hardware(new T.CylinderGeometry(1.04, .91, .2, 32).rotateX(Math.PI / 2), kit.materials.iron);
  const local = new T.Matrix4();
  function setClockState(state: ClockVisualState) {
    for (const clock of pair) clock.update(state);
  }

  let layoutChanged = true;
  function layout(view: string, aspect: number, gameplay: boolean, reversed = view === 'black') {
    layoutChanged = true;
    const diagonal = view === 'angle' || view === 'aisle';
    const portrait = aspect < 0.85;
    // Narrow screens have more space beyond the back rank. The dials occupy
    // the far steps there so they do not cover a rook or fall outside the frame.
    const rear = portrait && (gameplay || view === 'hall' || view === 'wide' || view === 'aisle');
    const scale = rear && gameplay ? 1.68 : 1.04;
    const height = rear ? 2.65 : 1.81;
    const yaw = rear ? Math.atan2(7.4, 8.8) : 0.52;
    root.rotation.y = diagonal ? (reversed ? -yaw : yaw) : 0;
    for (const { mount, stem, dial, side } of pair) {
      const offset = rear ? 4.55 : diagonal ? 8.66 : 7.37;
      mount.position.set(side * offset, 0, rear ? (reversed ? 8.13 : -8.13) : 0);
      stem.position.y = -0.265;
      stem.scale.set(1.12, (height - stem.position.y - 0.82 * scale) / 1.4, 1.12);
      dial.scale.setScalar(scale);
      dial.position.y = height;
      const i = side > 0 ? 1 : 0;
      mount.updateMatrix();
      stem.updateMatrix();
      bases.setMatrixAt(i, mount.matrix);
      local.multiplyMatrices(mount.matrix, stem.matrix);
      for (const mesh of stems) mesh.setMatrixAt(i, local);
    }
    bases.instanceMatrix.needsUpdate = true;
    for (const mesh of stems) mesh.instanceMatrix.needsUpdate = true;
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
  function update(camera: T.Camera, _free: boolean) {
    if (!root.visible) return;
    orientation.copy(root.quaternion).invert().multiply(camera.quaternion);
    if (!layoutChanged && pair[0].dial.quaternion.equals(orientation)) return;
    layoutChanged = false;
    for (let i = 0; i < pair.length; i++) {
      const { mount, dial } = pair[i];
      dial.quaternion.copy(orientation);
      dial.updateMatrix();
      local.multiplyMatrices(mount.matrix, dial.matrix);
      rims.setMatrixAt(i, local);
      housings.setMatrixAt(i, local);
    }
    rims.instanceMatrix.needsUpdate = housings.instanceMatrix.needsUpdate = true;
  }
  function dialPosition(color: 'w' | 'b') {
    return pair[color === 'w' ? 1 : 0].dial.getWorldPosition(new T.Vector3());
  }
  return { root, layout, setClockState, update, fit, dialPosition };
}
