import * as T from 'three';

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
