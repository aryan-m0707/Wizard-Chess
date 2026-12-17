import * as T from 'three';
import type { Concept, Hall, Quality } from './kit';
import { cathedralLight } from './cathedralLight';
import { celestialMotion } from './sky';
import { chamberLight } from './chamberLight';

// Alpha in the existing irradiance map carries pavement occlusion. The
// distance field is painted once per hall, never during a frame.
export function paintContacts(c: CanvasRenderingContext2D, hall: Hall, pixels: number) {
  c.save();
  c.translate(512, 512);
  c.scale(pixels, -pixels);
  c.globalCompositeOperation = 'destination-out';
  const shade = c.createRadialGradient(0, 0, 0, 0, 0, 1);
  shade.addColorStop(0, 'rgba(0,0,0,.85)');
  shade.addColorStop(.38, 'rgba(0,0,0,.63)');
  shade.addColorStop(.64, 'rgba(0,0,0,.22)');
  shade.addColorStop(1, 'transparent');
  c.fillStyle = shade;
  for (const { x, z, radius } of hall.footings) {
    c.save();
    c.translate(x, z);
    c.scale(radius, radius);
    c.fillRect(-1, -1, 2, 2);
    c.restore();
  }
  c.restore();
}

// A single depth-tested billboard batch replaces the individual glow
// sprites. The prototype viewer keeps its own sprite controls.
function batchLights(hall: Hall, id: Concept) {
  const sources = hall.flares.children as T.Sprite[];
  const material = new T.ShaderMaterial({
    uniforms: { glow: { value: hall.glowMaterial.map }, time: hall.kit.time, chamber: { value: id === 'C' } },
    transparent: true, blending: T.AdditiveBlending, depthWrite: false,
    vertexShader: `
      uniform float time;
      uniform bool chamber;
      varying vec2 vUv;
      varying vec4 tint;
      void main(){
        vec3 p = instanceMatrix[3].xyz;
        vec4 eye = viewMatrix * vec4(p,1.);
        eye.xy += position.xy * instanceMatrix[0].x;
        gl_Position = projectionMatrix * eye;
        vUv = uv;
        bool warm = instanceColor.r > instanceColor.b;
        float phase = dot(p.xz,vec2(7.1,2.3));
        float flicker = .085*sin(time*4.6+phase)+.048*sin(time*11.7+phase*3.);
        float glow = chamber ? .54+.10*sin(time*.72) : .54;
        tint = vec4(instanceColor, warm ? 1.+flicker : glow);
      }`,
    fragmentShader: `
      uniform sampler2D glow;
      varying vec4 tint;
      varying vec2 vUv;
      void main(){
        gl_FragColor = vec4(tint.rgb, tint.a*texture2D(glow,vUv).a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const shape = hall.shape('light quad', () => new T.PlaneGeometry());
  const batch = new T.InstancedMesh(shape, material, sources.length);
  batch.frustumCulled = false;
  batch.name = 'Lantern and window light';
  batch.instanceMatrix.setUsage(T.DynamicDrawUsage);
  hall.root.remove(hall.flares);
  hall.root.add(batch);
  for (const source of sources) source.updateMatrix();
  // Refresh the compacted batch only if a source crosses a cutaway.
  const visible = new Uint8Array(sources.length);
  let dirty = true;
  function sync() {
    for (let i = 0; i < sources.length; i++) {
      const next = Number(sources[i].visible);
      if (visible[i] !== next) dirty = true;
      visible[i] = next;
    }
    if (!dirty) return;
    dirty = false;
    batch.count = 0;
    for (const source of sources) {
      if (!source.visible) continue;
      batch.setMatrixAt(batch.count, source.matrix);
      batch.setColorAt(batch.count++, source.material.color);
    }
    batch.instanceMatrix.needsUpdate = true;
    if (batch.instanceColor) batch.instanceColor.needsUpdate = true;
  }
  if (id !== 'B') hall.glowMaterial.color.setRGB(1.25, .29, .057);
  sync();
  return { sync, dispose: () => material.dispose() };
}

export function createAtmosphere(hall: Hall, id: Concept, group: T.Group) {
  if (id === 'A') cathedralLight(hall, group);
  const animate = id === 'B' ? celestialMotion(hall, group) : id === 'C' ? chamberLight(hall, group) : undefined;
  animate?.(0);
  const particles = group.getObjectByName('Atmospheric motes') as T.Points | undefined;
  const lights = batchLights(hall, id);
  const fires: T.PointLight[] = [];
  if (hall.quality !== 'low') {
    for (const sign of [-1, 1]) {
      const fire = new T.PointLight(0xff8336, 20, 10);
      const corner = id === 'B' ? 6.47 : 8.45;
      fire.position.set(sign * corner, 1.34, -corner);
      group.add(fire);
      fires.push(fire);
    }
  }
  return {
    setParticles(quality: Quality) {
      if (!particles) return;
      const fraction = quality === 'low' ? .24 : quality === 'medium' && hall.quality === 'high' ? .5 : 1;
      const geometry = particles.geometry;
      geometry.setDrawRange(0, Math.round(geometry.attributes.position.count * fraction));
    },
    update(dt: number) {
      const t = hall.kit.time.value += dt;
      if (dt > 0) animate?.(t);
      lights.sync();
      for (let i = 0; i < fires.length; i++) {
        const phase = i * 2.71;
        fires[i].intensity = 20 + 1.33 * Math.sin(4.6*t+phase) + .78 * Math.sin(10.7*t+phase*3);
      }
    },
    dispose: lights.dispose,
  };
}
