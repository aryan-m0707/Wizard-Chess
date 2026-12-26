import * as T from 'three';
import type { Relief } from './relief';

// Positions are in view space after model and instance transforms. The sphere
// keeps the near plane clear. The cone only covers the projected court between
// the eye and the near edge of play. Neither reaches the opposite aisle.
const field = `
  uniform vec4 courtRay;
  uniform vec4 lensWake;
  float obstruction(vec3 p) {
    float near2 = dot(p,p);
    // Most fragments are on the far side of the court. The cone ends
    // 3.8 units short of its centre, and the two lens spheres reach
    // at most 2.8 + .65 units. Skip both fields outside that bound.
    if (near2 > max(12.25,courtRay.w*courtRay.w)) return 0.;
    float proximity = 0.;
    if (near2 < 12.25) {
      vec3 delta = p-lensWake.xyz;
      proximity = 1.-smoothstep(.36,7.84,min(near2,dot(delta,delta)));
    }
    float along = dot(p,courtRay.xyz);
    float depth = courtRay.w-along;
    if (depth <= 3.8 || along <= 0. || lensWake.w <= 0.) return proximity;
    float radius = 6.95*along/courtRay.w;
    float cross2 = max(0.,near2-along*along);
    float mask = 1.-smoothstep(radius*radius,(radius+1.55)*(radius+1.55),cross2);
    return max(proximity,lensWake.w*mask*smoothstep(3.8,6.,depth));
  }
`;

export class SightlineFade {
  private readonly seen = new WeakSet<T.Material>();
  private readonly ray = { value: new T.Vector4() };
  private readonly wake = { value: new T.Vector4() };
  private readonly previous = new T.Vector3();
  private readonly offset = new T.Vector3();
  private readonly inverse = new T.Quaternion();
  private lookingAtCourt = true;

  update(camera: T.Camera, dt: number) {
    const eye = camera.position;
    const inverse = this.inverse.copy(camera.quaternion).invert();
    const axis = this.offset.set(0, 0.85, 0).sub(eye);
    const distance = Math.max(0.01,axis.length());
    axis.multiplyScalar(1/distance).applyQuaternion(inverse);
    this.ray.value.set(axis.x,axis.y,axis.z,distance);

    // A Schmitt trigger keeps tiny reversals at the edge of the field of
    // view from switching the board guard repeatedly. Ease out over ~200ms.
    const wake = this.wake.value;
    if (-axis.z > 0.88) this.lookingAtCourt = true;
    if (-axis.z < 0.77) this.lookingAtCourt = false;
    const gain = T.MathUtils.damp(wake.w, Number(this.lookingAtCourt), 16, dt);
    // The trailing volume retains clearance briefly on the way out. Limit
    // its reach during preset jumps so it cannot fade a neighbouring bay.
    if (!this.previous.lengthSq()) this.previous.copy(eye);
    const lag = this.offset.subVectors(this.previous,eye).clampLength(0,0.65).multiplyScalar(Math.exp(-dt*10));
    this.previous.copy(eye).add(lag);
    lag.applyQuaternion(inverse);
    wake.set(lag.x,lag.y,lag.z,gain);
  }

  // Install once per shared material. Opaque geometry keeps depth testing
  // and writing. Screen-stable coverage avoids sorting nested arches and
  // aligns the front and back faces of each obstruction.
  install(root: T.Object3D) {
    const seen = this.seen;
    root.traverse(object => {
      if (!(object instanceof T.Mesh || object instanceof T.Sprite)) return;
      for (const material of [object.material].flat()) {
        if (seen.has(material) || material.name === 'floor' || material.name === 'Cathedral_Floor'
            || material.name === 'solidShell') continue;
        seen.add(material);
        if (material instanceof T.ShaderMaterial) {
          if (!material.uniforms.uIntensity && !material.uniforms.glow) continue;
          material.uniforms.courtRay = this.ray;
          material.uniforms.lensWake = this.wake;
          material.vertexShader = field + 'varying float lensAlpha;\n' + material.vertexShader.replace(
            'void main() {', 'void main() { lensAlpha=1.-obstruction(modelViewMatrix[3].xyz);'
          ).replace('eye.xy +=', 'lensAlpha=1.-obstruction(eye.xyz); eye.xy +=');
          material.fragmentShader = 'varying float lensAlpha;\n' + material.fragmentShader.replace(
            /}\s*$/, 'gl_FragColor.a *= lensAlpha; }');
          continue;
        }
        const compile = material.onBeforeCompile.bind(material);
        const key = material.customProgramCacheKey();
        material.customProgramCacheKey = () => key + '/sightline';
        material.onBeforeCompile = (shader: T.WebGLProgramParametersWithUniforms, renderer: T.WebGLRenderer) => {
          compile(shader,renderer);
          shader.uniforms.courtRay = this.ray;
          shader.uniforms.lensWake = this.wake;
          const vary = 'varying vec3 lensPosition;\n';
          shader.vertexShader = vary + shader.vertexShader.replace('#include <clipping_planes_vertex>',
            'lensPosition=mvPosition.xyz;\n#include <clipping_planes_vertex>');
          shader.fragmentShader = vary + field + shader.fragmentShader.replace('#include <clipping_planes_fragment>',
            `#include <clipping_planes_fragment>
             float obscured = obstruction(lensPosition);
             if (obscured > 0.) {
               float heightAboveCourt = dot(viewMatrix[1].xyz,lensPosition)+cameraPosition.y;
               float threshold = fract(52.982 * fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
               if (obscured*smoothstep(-.24,.12,heightAboveCourt) > threshold) discard;
             }`);
        };
      }
    });
  }
}

// Diameter thresholds refer to physical pixels. Hold the current mesh through
// small zoom reversals. No transition changes the material or the outer radius.
export function ornamentLevel(px: number, previous: number, bias: number) {
  const size = px / bias;
  if (size > (previous === 0 ? 42 : 54)) return 0;
  if (size < (previous === 2 ? 20 : 15)) return 2;
  return 1;
}

// Moving dials, shadow casters and combat meshes keep independent transforms.
export class ArenaVisibility {
  private readonly ornaments: {
    spheres: T.Sphere[]; restore: number; level: number; select: (level: number) => void;
  }[] = [];
  private lastPixels = 0;
  private lastBias = 1;

  protected trackOrnament(shape: T.BufferGeometry, transforms: T.Matrix4[], select: (level: number) => void, restore = 54) {
    if (!shape.boundingSphere) shape.computeBoundingSphere();
    const sphere = shape.boundingSphere!;
    const spheres = transforms.map(m => sphere.clone().applyMatrix4(m));
    this.ornaments.push({ spheres, restore, select, level: 0 });
  }

  private readonly replacements: { mesh: T.InstancedMesh; relief: Relief }[] = [];

  restoreInstances() {
    for (const { mesh, relief } of this.replacements) {
      mesh.geometry = relief.shapes[0];
      relief.shapes[1].dispose();
    }
    this.replacements.length = 0;
  }

  protected readonly packed: { mesh: T.BatchedMesh; bounds: T.Box3[] }[] = [];
  private readonly staticBatches: {
    mesh: T.InstancedMesh; matrices: T.Matrix4[]; bounds: T.Box3[]; drawn: Int32Array; colors?: Float32Array;
  }[] = [];
  private readonly projection = new T.Matrix4();
  private readonly previousProjection = new T.Matrix4();
  private readonly frustum = new T.Frustum();
  private readonly animated: { object: T.Object3D; envelope: T.Sphere }[] = [];

  trackMotion(object: T.Object3D, envelope: T.Sphere) {
    this.animated.push({ object, envelope });
  }

  trackInstances(mesh: T.InstancedMesh, matrices?: T.Matrix4[], billboard = false, relief?: Relief) {
    if (mesh.castShadow) return;
    const source = matrices ?? Array.from({ length: mesh.count }, (_, i) => {
      const matrix = new T.Matrix4();
      mesh.getMatrixAt(i, matrix);
      return matrix;
    });
    const shape = mesh.geometry;
    if (relief) {
      this.trackOrnament(shape, source, level => { mesh.geometry = relief.shapes[level]; }, relief.restore);
      this.replacements.push({ mesh, relief });
    }
    if (!shape.boundingBox) shape.computeBoundingBox();
    mesh.computeBoundingSphere();
    const bounds = source.map(matrix => {
      // Quads rotate in view space, so include the full diagonal on all axes.
      const box = billboard
        ? new T.Box3().expandByPoint(new T.Vector3().setFromMatrixPosition(matrix))
            .expandByScalar(matrix.getMaxScaleOnAxis() * Math.SQRT1_2)
        : shape.boundingBox!.clone().applyMatrix4(matrix);
      return box.expandByScalar(.35);
    });
    const colors = mesh.instanceColor ? new Float32Array(mesh.instanceColor.array) : undefined;
    this.staticBatches.push({ mesh, matrices: source, bounds, colors, drawn: Int32Array.from(source, (_, i) => i) });
  }

  // Keep whole columns and recesses on the far side. Slicing through them
  // with the near plane exposed hollow surfaces and clipped the pavement.
  // Compact the draw buffer only for instances wholly outside the camera
  // frustum. Padded world boxes include flame deformation and small shakes.
  cullOutsideView(camera: T.Camera, height = 0, bias = 1) {
    camera.updateMatrixWorld();
    this.projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    // Static world bounds cannot change while the view and lens are fixed.
    if (this.projection.equals(this.previousProjection) && this.lastPixels === height && this.lastBias === bias) return;
    this.lastPixels = height;
    this.lastBias = bias;
    this.frustum.setFromProjectionMatrix(this.projection);
    if (height) {
      const view = camera.matrixWorldInverse.elements;
      const scale = height * camera.projectionMatrix.elements[5];
      for (const item of this.ornaments) {
        // A fallback InstancedMesh shares the finest level needed by its visible instances.
        let px = 0;
        for (const sphere of item.spheres) {
          if (!this.frustum.intersectsSphere(sphere)) continue;
          const { center: p, radius } = sphere;
          const depth = -(view[2]*p.x + view[6]*p.y + view[10]*p.z + view[14]);
          px = Math.max(px, radius * scale / Math.max(.01, depth - radius));
        }
        if (!px) continue;
        // Pressure may postpone a downgrade reversal slightly, never by an
        // entire hysteresis band. Offscreen instances cannot pin a batch high.
        const next = ornamentLevel(px * 54 / item.restore, item.level, Math.min(bias, 1.18));
        if (next === item.level) continue;
        item.select(next);
        item.level = next;
      }
    }
    this.previousProjection.copy(this.projection);
    for (const { object, envelope } of this.animated) {
      object.visible = this.frustum.intersectsSphere(envelope);
    }
    for (const { mesh, bounds } of this.packed) {
      let any = false;
      for (let i = 0; i < bounds.length; i++) {
        const visible = this.frustum.intersectsBox(bounds[i]);
        mesh.setVisibleAt(i, visible);
        any ||= visible;
      }
      mesh.visible = any;
    }
    for (const { mesh, matrices, bounds, drawn, colors } of this.staticBatches) {
      let count = 0, changed = false;
      for (let i = 0; i < bounds.length; i++) {
        if (!this.frustum.intersectsBox(bounds[i])) continue;
        if (drawn[count] !== i) {
          mesh.setMatrixAt(count, matrices[i]);
          if (colors) mesh.instanceColor!.setXYZ(count, colors[3*i], colors[3*i+1], colors[3*i+2]);
          drawn[count] = i;
          changed = true;
        }
        count++;
      }
      mesh.count = count;
      mesh.visible = count > 0;
      if (changed) {
        mesh.instanceMatrix.needsUpdate = true;
        if (colors) mesh.instanceColor!.needsUpdate = true;
      }
    }
  }
}
