import * as T from 'three';
import type { Hall } from './kit';
import { motes } from './motes';

// The same leadwork that fills the windows falls across the stone. Match
// the light field's world projection and let its mipmaps soften the edges.
export function projectGlass(c: CanvasRenderingContext2D, hall: Hall, pixels: number) {
  c.save();
  c.translate(512, 512);
  c.scale(pixels, -pixels);
  for (const side of [-1, 1]) {
    c.save();
    c.scale(side, side);
    c.globalAlpha = .81;
    c.drawImage(hall.kit.materials.rose.map!.image, -9, 15, 18, 24);
    for (let i = -2; i <= 2; i++) {
      c.save();
      c.translate(16, 14.8 * i - 3);
      c.rotate(-1.34);
      c.globalAlpha = .62;
      c.drawImage(hall.kit.materials.glass.map!.image, -4, -6, 8, 19);
      c.restore();
    }
    c.restore();
  }
  c.restore();
}

// A ribbon spans each shaft. Expand across the view perpendicular to
// its light path, so orbiting never reveals the edge of a flat card.
export function cathedralLight(hall: Hall, group: T.Group) {
  if (hall.quality === 'low') return;
  const high = hall.quality === 'high';
  const beams = new T.InstancedBufferGeometry();
  const quad = new T.PlaneGeometry();
  beams.setIndex(quad.index);
  beams.setAttribute('position',quad.attributes.position);
  const sources: number[] = [], targets: number[] = [];
  for (const side of [-1,1]) {
    sources.push(0,28,50*side,7);
    targets.push(0,-2,27*side,9);
    for (let i = -2; i <= 2; i++) {
      if (!high && Math.abs(i) === 2) continue;
      sources.push(39*side,18,14.8*i,3.8);
      targets.push(11*side,-2,14.8*i-4*side,5.4);
    }
  }
  beams.instanceCount = sources.length / 4;
  beams.setAttribute('source',new T.InstancedBufferAttribute(new Float32Array(sources),4));
  beams.setAttribute('targetPoint',new T.InstancedBufferAttribute(new Float32Array(targets),4));
  const material = new T.ShaderMaterial({
    transparent: true, blending: T.AdditiveBlending, depthWrite: false,
    side: T.DoubleSide, forceSinglePass: true,
    uniforms: { time: hall.kit.time, gain: { value: high ? .16 : .105 } },
    vertexShader: `
      attribute vec4 source, targetPoint;
      varying vec2 vUv;
      varying float fade;
      void main(){
        vUv = position.xy+.5;
        vec4 path = mix(source,targetPoint,vUv.y);
        vec3 axis = normalize(targetPoint.xyz-source.xyz);
        vec3 across = cross(axis,normalize(cameraPosition-source.xyz));
        vec3 p = path.xyz + across * position.x * 2. * path.w / max(.2,length(across));
        vec2 eye = cameraPosition.xz/max(.01,length(cameraPosition.xz));
        fade = (1.-smoothstep(-1.,3.,dot(eye,source.xz))) * smoothstep(.12,.4,length(across));
        // The whole shaft has the same fade. Clip fully dark quads before rasterization.
        gl_Position = fade <= 0. ? vec4(2.,2.,2.,1.) : projectionMatrix * viewMatrix * vec4(p,1.);
      }`,
    fragmentShader: `
      varying vec2 vUv;
      varying float fade;
      uniform float time, gain;
      void main(){
        float x = vUv.x;
        float y = vUv.y;
        float bars = .65+.19*sin(37.*x)+.12*sin(93.*x+.17*sin(time*.28))+.04*sin(227.*x);
        float envelope = smoothstep(0.,.08,y)*(1.-smoothstep(.18,1.,y));
        float edge = smoothstep(0.,.38,min(x,1.-x));
        vec3 light = mix(vec3(.26,.51,1.),vec3(.93,.56,.44),pow(.5+.5*cos(19.*x),4.));
        gl_FragColor = vec4(light,fade*gain*bars*edge*envelope);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const rays = new T.Mesh(beams,material);
  rays.name = 'Clerestory rays';
  rays.frustumCulled = false;
  group.add(rays);
  group.add(motes(hall, high ? 420 : 140, 0xffe4b2, (i,random) => {
    const k = i % beams.instanceCount * 4;
    const t = .22 + random()*.76;
    return [0,1,2].map(j => T.MathUtils.lerp(sources[k+j],targets[k+j],t) + 8*random()-4);
  }));
}
