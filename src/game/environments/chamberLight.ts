import * as T from 'three';
import type { Hall } from './kit';
import { motes } from './motes';

// Only raised seals receive the shifting light. The compass on the court
// shares this material but has a horizontal normal and remains unchanged.
function illuminateSeals(hall: Hall) {
  const { dial, amethyst } = hall.kit.materials;
  amethyst.emissive.setHex(0x673bc0);
  dial.onBeforeCompile = shader => {
    shader.uniforms.time = hall.kit.time;
    shader.vertexShader = 'varying float seal;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
       seal = step(2.,instanceMatrix[3].y);`);
    shader.fragmentShader = 'uniform float time; varying float seal;\n'+shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `vec2 p = vMapUv-.5;
       float beam = max(0.,dot(normalize(p),vec2(cos(time*.24),sin(time*.24))));
       float gleam = seal*(.38+1.75*pow(beam,8.));
       outgoingLight += gleam * vec3(.64,.38,.87)*diffuseColor.r;
       #include <opaque_fragment>`);
  };
}

// A scrolling veil entirely below the dais. One small repeating texture
// provides both broad eddies and fine breaks in the mist.
function groundMist(hall: Hall) {
  const high = hall.quality === 'high';
  const data = new Uint8Array(64*64);
  let seed = 31;
  for (let i = 0; i < data.length; i++) {
    seed = seed * 16807 % 2147483647;
    data[i] = seed % 256;
  }
  const noise = new T.DataTexture(data,64,64,T.RedFormat);
  noise.wrapS = noise.wrapT = T.RepeatWrapping;
  noise.magFilter = noise.minFilter = T.LinearFilter;
  noise.needsUpdate = true;
  const geometry = new T.RingGeometry(14,45,64);
  geometry.rotateX(-Math.PI/2);
  const material = new T.ShaderMaterial({
    transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    uniforms: { time: hall.kit.time, noiseMap: { value: noise }, density: { value: high ? .093 : .067 } },
    vertexShader: `
      varying vec2 p;
      void main(){
        p = position.xz;
        gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec2 p;
      uniform float time, density;
      uniform sampler2D noiseMap;
      float mist(vec2 uv){
        vec2 i = floor(uv), f = fract(uv);
        return texture2D(noiseMap,(i+f*f*(3.-2.*f)+.5)/64.).r;
      }
      void main(){
        float r = length(p);
        float band = smoothstep(14.,18.,r)*(1.-smoothstep(35.,45.,r));
        vec2 wind = vec2(.045,-.019)*time;
        vec2 uv = p*vec2(.16,.32);
        float detail = mist(uv*2.7+wind.yx);
        float d = .60*mist(uv-wind+detail*.54)+.28*detail+.12*mist(uv*6.1-wind);
        gl_FragColor = vec4(vec3(.37,.39,.68),density*band*smoothstep(.34,.81,d));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const veil = new T.Mesh(geometry,material);
  veil.name = 'Chapel mist';
  veil.position.y = -1.06;
  material.addEventListener('dispose',() => noise.dispose());
  return veil;
}

export function chamberLight(hall: Hall, group: T.Group) {
  illuminateSeals(hall);
  hall.moonMaterial.color.setRGB(.63,.21,1.9);
  const relics = hall.windows.filter(p => p.y > 8 && p.y < 12);
  if (hall.quality !== 'low') {
    group.add(groundMist(hall));
    group.add(motes(hall,hall.quality === 'high' ? 320 : 104,0xd6b5ff,(i,random) => {
      const p = relics[i%relics.length];
      return [p.x + random()*9-4.5,p.y+random()*10-5,p.z+random()*10-5];
    }));
  }
  return (time: number) => {
    const pulse = Math.sin(time*.72);
    hall.kit.materials.amethyst.emissiveIntensity = 1.68 + .54*pulse;
    hall.kit.materials.astral.color.setRGB(.68+.18*pulse,.48+.09*pulse,1.65+.36*pulse);
  };
}
