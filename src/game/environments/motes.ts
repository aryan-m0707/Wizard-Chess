import * as T from 'three';
import type { Hall } from './kit';

// One immutable point buffer. Slow drift and scintillation stay on the GPU.
// Fade anything on the camera side before it can cross the court.
export function motes(hall: Hall, count: number, tint: number,
  place: (i: number, random: () => number) => number[]) {
  const positions = [];
  let seed = 413;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (let i = 0; i < count; i++) positions.push(...place(i, random));
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  const material = new T.ShaderMaterial({
    uniforms: { time: hall.kit.time, ink: { value: new T.Color(tint) } },
    transparent: true, blending: T.AdditiveBlending, depthWrite: false,
    vertexShader: `
      uniform float time;
      varying float brightness;
      void main(){
        float seed = dot(position,vec3(3.74,7.71,4.12));
        float t = time * .34 + seed;
        vec3 p = position + vec3(.53*sin(t),.96*sin(t*.73),.41*cos(t*.84));
        vec4 eye = viewMatrix * vec4(p,1.);
        gl_Position = projectionMatrix * eye;
        gl_PointSize = clamp((90.+47.*sin(3.*seed)) / max(1.,-eye.z),1.4,4.6);
        brightness = (.49+.41*sin(t*2.))*(1.-smoothstep(-4.,1.,dot(p,normalize(cameraPosition))));
        if (brightness <= 0.) gl_Position = vec4(2.,2.,2.,1.);
      }`,
    fragmentShader: `
      varying float brightness;
      uniform vec3 ink;
      void main(){
        vec2 q = gl_PointCoord*2.-1.;
        gl_FragColor = vec4(ink*1.7,brightness*max(0.,1.-dot(q,q)));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const points = new T.Points(geometry, material);
  points.name = 'Atmospheric motes';
  return points;
}
