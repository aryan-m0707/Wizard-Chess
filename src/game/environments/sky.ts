import * as T from 'three';
import type { Hall } from './kit';
import { motes } from './motes';

export function nightSky(time = { value: 0 }) {
  const geometry = new T.BufferGeometry();
  const points: number[] = [];
  let seed = 91;
  function random() {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  }
  for (let i = 0; i < 7200; i++) {
    const direction = new T.Vector3().setFromSphericalCoords(
      i % 7 === 0 ? 59 : 79,
      Math.acos(2 * random() - 1),
      random() * 2 * Math.PI
    );
    points.push(...direction.toArray());
  }
  geometry.setAttribute('position', new T.Float32BufferAttribute(points, 3));
  const stars = new T.Points(geometry, new T.ShaderMaterial({
    uniforms: { time },
    transparent: true, blending: T.AdditiveBlending, depthWrite: false,
    vertexShader: `
      uniform float time;
      varying vec3 tint;
      void main(){
        vec4 eye = modelViewMatrix*vec4(position,1.);
        float key = fract(position.y*37.8);
        float bright = pow(key,12.);
        float phase = dot(position,vec3(3.7,.34,.12));
        float pulse = .8+.2*sin(phase+time*(.45+key));
        gl_PointSize = clamp((78.+bright*275.)/max(1.,-eye.z),1.,6.);
        tint = mix(vec3(.49,.74,1.),vec3(1.,.8,.47),smoothstep(.89,1.,sin(phase)));
        tint *= (.47+bright*2.8)*pulse;
        gl_Position = projectionMatrix*eye;
      }`,
    fragmentShader: `
      varying vec3 tint;
      void main(){
        vec2 uv = gl_PointCoord*2.-1.;
        float core = max(0.,1.-dot(uv,uv));
        gl_FragColor=vec4(tint,core*core);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  const dome = new T.Mesh(
    new T.SphereGeometry(85, 32, 16),
    new T.ShaderMaterial({
      side: T.BackSide,
      uniforms: { time },
      vertexShader: `varying vec3 p;
      void main(){p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec3 p;
      uniform float time;
      float hash(vec2 v) {
        vec3 p3=fract(vec3(v.xyx)*.1031);
        p3+=dot(p3,p3.yzx+33.33);
        return fract((p3.x+p3.y)*p3.z);
      }
      float noise(vec2 uv){
        vec2 a=floor(uv), t=fract(uv);
        t=t*t*(3.-2.*t);
        return mix(mix(hash(a),hash(a+vec2(1,0)),t.x),mix(hash(a+vec2(0,1)),hash(a+1.),t.x),t.y);
      }
      void main(){
        vec3 d=normalize(p);
        float belt=exp(-3.6*abs(d.y+.12+.26*d.x));
        vec3 sky=mix(vec3(.003,.004,.021),vec3(.039,.078,.24),belt);
        sky+=vec3(.073,.013,.11)*pow(max(0.,d.x*.76+d.y*.65),4.);
        vec2 uv=(d.xy+d.z*vec2(.43,.17))*8.;
        vec2 drift=vec2(sin(time*.017),cos(time*.021))*.39;
        float dust=.5*noise(uv+drift)+.28*noise(uv*2.3-drift)+.15*noise(uv*5.7)+.07*noise(uv*13.);
        float cloud=exp(-7.*abs(d.y-.46*d.x+.39*d.z+.21*dust));
        sky+=mix(vec3(.061,.16,.4),vec3(.29,.094,.45),smoothstep(.21,.78,dust))*cloud*dust*dust*2.8;
        sky+=vec3(.11,.17,.29)*smoothstep(.61,.87,dust)*cloud*cloud;
        sky*=.54+.64*dust;
        gl_FragColor=vec4(sky,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    })
  );
  dome.renderOrder = 4;
  stars.renderOrder = -1;
  return new T.Group().add(stars, dome);
}

export function celestialMotion(hall: Hall, group: T.Group) {
  const sky = nightSky(hall.kit.time);
  group.add(sky);
  const { materials } = hall.kit;
  materials.astral.color.setRGB(.52,1.48,2.85);
  hall.moonMaterial.color.setRGB(.23,.48,1.6);
  // The meridian's metal and inlay batches share three concentric
  // transforms. Precess the two inner rings around their common pivot.
  const meridian = hall.kit.library.get('meridian')!;
  const rings = hall.root.children.filter((mesh): mesh is T.InstancedMesh =>
    mesh instanceof T.InstancedMesh && mesh.name === 'Armillary' &&
    meridian.some(part => part.geometry === mesh.geometry));
  const rest = [new T.Matrix4(), new T.Matrix4(), new T.Matrix4()];
  rest.forEach((matrix,i) => rings[0].getMatrixAt(i,matrix));
  const rotation = new T.Matrix4();
  const pose = new T.Matrix4();
  const center = new T.Vector3().setFromMatrixPosition(rest[0]);
  // The rotating meridians have a common pivot. Bound every possible pose,
  // including off-axis GLB origins, so an edge cannot vanish mid-rotation.
  const envelope = new T.Sphere(center, 0);
  for (const mesh of rings) {
    mesh.geometry.computeBoundingSphere();
    const sphere = mesh.geometry.boundingSphere!;
    envelope.radius = Math.max(envelope.radius, (sphere.center.length() + sphere.radius) *
      Math.max(...rest.map(m => m.getMaxScaleOnAxis())) + .35);
    mesh.frustumCulled = false;
    hall.trackMotion(mesh, envelope);
  }
  hall.radiance(center.toArray(),15);
  if (hall.quality !== 'low') {
    group.add(motes(hall,hall.quality === 'high' ? 112 : 44,0x94cbff,(_,random) => {
      const angle = random()*Math.PI*2;
      const radius = 2.1+random()*3.4;
      return [radius*Math.cos(angle), center.y+radius*Math.sin(angle), center.z+random()*3-1.5];
    }));
  }
  return (time: number) => {
    sky.rotation.y = time*.0018;
    if (!rings[0].visible) return;
    for (let i = 1; i < rest.length; i++) {
      rotation.makeRotationZ(time*(i === 1 ? .036 : -.049));
      pose.multiplyMatrices(rotation,rest[i]).setPosition(center);
      for (const mesh of rings) {
        mesh.setMatrixAt(i,pose);
        mesh.instanceMatrix.needsUpdate = true;
      }
    }
  };
}
