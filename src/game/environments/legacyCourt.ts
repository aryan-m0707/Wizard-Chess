import * as T from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { paint, lancet, standard } from './art';

// All shrine parts share this frame. Local +Z faces inward, Y=0 is the nave floor.
export const shrines: [number,number,number][] = [
  [-10.6,-20.8,0.25],[10.6,-20.8,-0.25],
  [-10.6,20.8,Math.PI-0.25],[10.6,20.8,Math.PI+0.25],
  [-18.6,0,Math.PI/2],[18.6,0,-Math.PI/2],
];
export const hearths = [[-14.6,0],[14.6,0],[-8.4,-17],[8.4,-17],[-8.4,17],[8.4,17]];

type Finishes = Record<'marbleDark'|'gold'|'banner',T.MeshStandardMaterial>;
const tau = 2*Math.PI;

// Radial bronze marquetry repeats on the raised court and the sun windows.
function seal(c:CanvasRenderingContext2D, glass:boolean) {
  c.translate(512,512);
  const ring = (r:number,width:number,ink:string) => {
    c.beginPath();
    c.arc(0,0,r,0,tau);
    c.lineWidth=width;
    c.strokeStyle=ink;
    c.stroke();
  };
  const gold = glass ? '#ffd384' : '#d4a561';
  if (glass) {
    c.fillStyle='#0a1825';
    c.fillRect(-512,-512,1024,1024);
    for(let i=0;i<16;i++){
      c.rotate(tau/16);
      c.beginPath();
      c.moveTo(0,-434);
      c.bezierCurveTo(113,-319,73,-223,0,-63);
      c.bezierCurveTo(-73,-223,-113,-319,0,-434);
      const colors=c.createLinearGradient(0,-404,0,-128);
      colors.addColorStop(0,i%2?'#123d58':'#701b29');
      colors.addColorStop(.46,i%2?'#22899b':'#b45b31');
      colors.addColorStop(.87,i%2?'#a7ebec':'#ffd06c');
      c.fillStyle=colors;
      c.fill();
      c.strokeStyle='#f5ad50';
      c.lineWidth=6;
      c.stroke();
      c.strokeStyle='#14182a';
      c.lineWidth=6;
      c.beginPath();
      c.moveTo(0,-410);
      c.lineTo(0,-185);
      c.moveTo(-56,-310);
      c.lineTo(56,-310);
      c.stroke();
      c.beginPath();
      c.arc(0,-320,32,0,tau);
      c.fillStyle='#151a32';
      c.fill();
      c.lineWidth=5;
      c.strokeStyle=gold;
      c.stroke();
      c.beginPath();
      c.arc(0,-320,14,0,tau);
      c.fillStyle='#92dadf';
      c.fill();
    }
    ring(139,20,'#0d1930');
    ring(137,6,gold);
    ring(67,132,'#142844');
    c.beginPath();
    for(let i=0;i<24;i++) {
      const r=i%2?50:119;
      c.lineTo(r*Math.cos(tau*i/24),r*Math.sin(tau*i/24));
    }
    c.closePath();
    c.fillStyle='#ffdd86';
    c.fill();
    ring(31,25,'#b96924');
    ring(14,28,'#fff4b0');
  }
  ring(452,95,glass?'#142738':'rgba(12,24,34,.82)');
  for(const r of [399,408,429,478,495]) ring(r,r===495?6:2.5,gold);
  for(let i=0;i<64;i++){
    c.rotate(tau/64);
    c.beginPath();
    c.moveTo(0,-475);
    c.lineTo(15,-454);
    c.lineTo(0,-432);
    c.lineTo(-15,-454);
    c.closePath();
    c.fillStyle=i%4===0?gold:glass?'#67b9bb':'#316064';
    c.fill();
    c.lineWidth=2;
    c.strokeStyle=gold;
    c.stroke();
    if (i%4===0) {
      c.beginPath();
      c.moveTo(-18,-398);
      c.lineTo(0,glass?-145:-347);
      c.lineTo(18,-398);
      c.fillStyle=gold;
      c.fill();
    }
  }
}

export function dressCourt(root:T.Group, frames:T.Matrix4[], mats:Finishes, statues:boolean) {
  const trim=mats.gold.clone();
  trim.vertexColors=false;
  trim.color.set(0xe3b061);
  trim.metalness=0.72;
  trim.emissive.set(0x341904);
  const stone=mats.marbleDark.clone();
  stone.vertexColors=false;
  stone.color.set(0xada8a0);
  const batch = (parts:T.BufferGeometry[], material:T.Material, matrices:T.Matrix4[]) => {
    const geo=parts.length===1 ? parts[0] : mergeGeometries(parts);
    const mesh=new T.InstancedMesh(geo,material,matrices.length);
    matrices.forEach((m,i)=>mesh.setMatrixAt(i,m));
    mesh.receiveShadow=true;
    mesh.raycast=()=>{};
    root.add(mesh);
    return mesh;
  };
  const translate=(x:number,y:number,z:number)=>new T.Matrix4().makeTranslation(x,y,z);
  const brass:T.BufferGeometry[]=[], marble:T.BufferGeometry[]=[];
  function band(r:number,h:number,y:number) {
    brass.push(new T.CylinderGeometry(r,r,h,8,1,true).translate(0,y,0));
  }
  if (statues) {
    // Follow the original octagonal plinth, with collars around each projecting tier.
    band(2.91,0.13,0.12);
    band(2.67,0.10,0.59);
    band(2.27,0.06,0.94);
    band(2.26,0.06,2.24);
    band(2.56,0.12,2.74);
  }
  // Paired engaged columns and three nested pointed archivolts.
  for (const sign of [-1,1]) {
    const x=sign*3.52;
    marble.push(new T.CylinderGeometry(.51,.68,10,10).translate(x,5,-2.8));
    for(const y of [.4,9.6]) {
      marble.push(new T.CylinderGeometry(.86,.89,.8,8).translate(x,y,-2.8));
      for(const offset of [-.28,.28]) brass.push(new T.CylinderGeometry(.91,.91,.12,8,1,true).translate(x,y+offset,-2.8));
    }
    for (const line of [-.23,.23]) {
      brass.push(new T.CylinderGeometry(.045,.07,8.7,5,1,true).translate(x+line,5,-2.25));
    }
    for (const [r,depth,width] of [[3.5,-2.8,.53],[3.09,-2.46,.085],[3.85,-2.4,.105]]) {
      const curve=new T.QuadraticBezierCurve3(new T.Vector3(sign*r,9.94,depth),
        new T.Vector3(sign*r,13,depth),new T.Vector3(0,15.7+(r-3.5),depth));
      (width>.2?marble:brass).push(new T.TubeGeometry(curve,12,width,6,false));
    }
  }
  batch(marble,stone,frames);
  batch(brass,trim,frames);

  const arch=new T.Shape();
  arch.moveTo(-3.4,.2);
  arch.lineTo(-3.4,10);
  arch.quadraticCurveTo(-3.4,13,0,15.5);
  arch.quadraticCurveTo(3.4,13,3.4,10);
  arch.lineTo(3.4,.2);
  const window=new T.ShapeGeometry(arch,12);
  const uv=window.attributes.uv;
  for(let i=0;i<uv.count;i++) uv.setXY(i,uv.getX(i)/6.8+.5,uv.getY(i)/15.5);
  const glass=new T.MeshBasicMaterial({map:paint(lancet,512),color:0x70858f,side:T.DoubleSide});
  batch([window.translate(0,0,-3.15)],glass,frames);
  const suns=[translate(0,19.8,-39.5),translate(0,18.8,39.1).multiply(new T.Matrix4().makeRotationY(Math.PI))];
  const disc=new T.MeshBasicMaterial({map:paint(c=>seal(c,true)),side:T.DoubleSide});
  batch([new T.CircleGeometry(5.3,64)],disc,suns);
  // Recessed stone surround, engaged shafts and brass archivolts tie each
  // roundel to the portal below instead of hanging the disc in open space.
  const surround:T.BufferGeometry[]=[new T.TorusGeometry(5.84,.55,8,56).translate(0,0,-.32)];
  const fillets:T.BufferGeometry[]=[new T.TorusGeometry(5.37,.15,6,64),new T.TorusGeometry(6.21,.09,6,64)];
  for(const sign of [-1,1]) {
    const x=6.5*sign;
    surround.push(new T.CylinderGeometry(.61,.83,21,10).translate(x,-10,-.2));
    const arch=new T.QuadraticBezierCurve3(new T.Vector3(x,0,0),
      new T.Vector3(x,4.6,0),new T.Vector3(0,9.2,0));
    surround.push(new T.TubeGeometry(arch,14,.59,6,false));
    fillets.push(new T.TubeGeometry(arch,14,.115,6,false).translate(0,0,.54));
    for(const y of [-16,-8,-.7,0]) fillets.push(new T.CylinderGeometry(.91,.92,.22,10).translate(x,y,-.2));
  }
  batch(surround,stone,suns);
  batch(fillets,trim,suns);
  const standardMap=paint(standard,512);
  mats.banner.emissiveMap=standardMap;
  mats.banner.emissive.set(0xd19977);
  // Opaque cutouts leave the original tiled stone visible between the metal inlays.
  const inlay=new T.MeshStandardMaterial({map:paint(c=>seal(c,false)),alphaTest:.45,roughness:.5,metalness:.38});
  const horizontal=(size:number)=>new T.PlaneGeometry(size,size).rotateX(-Math.PI/2);
  batch([horizontal(18.75)],inlay,[translate(0,-.466,0)]);
  // Weave the same heraldry into the long approaches on either side of the dais.
  const runner=new T.MeshStandardMaterial({map:standardMap,color:0x714e56,roughness:.84});
  const carpet=new T.PlaneGeometry(5.6,18.6).rotateX(-Math.PI/2);
  batch([carpet],runner,[translate(0,-.861,-21.7),
    translate(0,-.861,21.7).multiply(new T.Matrix4().makeRotationY(Math.PI))]);
  const shade=new T.MeshBasicMaterial({transparent:true,depthWrite:false,map:paint(c=>{
    const g=c.createRadialGradient(512,512,0,512,512,510);
    g.addColorStop(0,'#010310f5');
    g.addColorStop(.55,'#030411bd');
    g.addColorStop(1,'#04081800');
    c.fillStyle=g;
    c.fillRect(0,0,1024,1024);
  },128)});
  const contacts=frames.map(m=>m.clone().multiply(translate(0,.015,0)));
  for (const [x,z] of hearths) contacts.push(translate(x,-.843,z).scale(new T.Vector3(.34,1,.34)));
  for (const x of [-25.2,25.2]) for (let i=-4.5;i<=4.5;i++) {
    contacts.push(translate(x,-.864,i*7.2).scale(new T.Vector3(.72,1,.72)));
  }
  batch([horizontal(9.6)],shade,contacts);
  const spill=new T.MeshBasicMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending,map:paint(c=>{
    const g=c.createRadialGradient(512,512,0,512,512,510);
    g.addColorStop(0,'#ff9c42ab');
    g.addColorStop(.35,'#ec77264d');
    g.addColorStop(1,'#bb451400');
    c.fillStyle=g;
    c.fillRect(0,0,1024,1024);
  },128)});
  batch([horizontal(9)],spill,hearths.map(([x,z])=>translate(x,-.852,z)));
}
