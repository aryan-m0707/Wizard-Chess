import * as T from 'three';

export function nightSky() {
  const geometry = new T.BufferGeometry();
  const points: number[] = [];
  let seed = 91;
  function random() {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  }
  for (let i = 0; i < 7200; i++) {
    const direction = new T.Vector3().setFromSphericalCoords(
      79,
      Math.acos(2 * random() - 1),
      random() * 2 * Math.PI
    );
    points.push(...direction.toArray());
  }
  geometry.setAttribute('position', new T.Float32BufferAttribute(points, 3));
  const stars = new T.Points(geometry, new T.PointsMaterial({ color: 0xcceaff, size: 0.135, fog: false }));
  const dome = new T.Mesh(
    new T.SphereGeometry(85, 32, 16),
    new T.ShaderMaterial({
      side: T.BackSide,
      vertexShader: `varying vec3 p;
      void main(){p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec3 p;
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
        vec3 sky=mix(vec3(.004,.006,.025),vec3(.05,.11,.32),belt);
        sky+=vec3(.073,.013,.11)*pow(max(0.,d.x*.76+d.y*.65),4.);
        vec2 uv=(d.xy+d.z*vec2(.43,.17))*8.;
        float dust=.5*noise(uv)+.28*noise(uv*2.3)+.15*noise(uv*5.7)+.07*noise(uv*13.);
        float cloud=exp(-7.*abs(d.y-.46*d.x+.39*d.z+.21*dust));
        sky+=vec3(.21,.115,.43)*cloud*pow(dust,2.)*2.5;
        sky*=.54+.64*dust;
        gl_FragColor=vec4(sky,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    })
  );
  return new T.Group().add(stars, dome);
}
