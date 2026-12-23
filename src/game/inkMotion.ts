import * as T from 'three';
import { ink, cream, palette, noise, spike, stroke, wordmark } from './inkBrush';
import type { InkPortraits } from './inkPortraits';
import { squareToWorld, type PieceRig } from './types';

const { smoothstep: ease, clamp } = T.MathUtils;
const words = ['FSSHT','TAP','SWISH','TOK'];

// Non-blocking marks share one transparent layer. A new move, undo or
// context change cancels the previous warning, never the underlying input.
export class InkMotion {
  private readonly c = document.createElement('canvas').getContext('2d')!;
  private readonly from = new T.Vector3();
  private readonly to = new T.Vector3();
  private readonly p = new T.Vector3();
  private actor?: PieceRig;
  private start = 0;
  private landed = 0;
  private variant = -1;
  private warning = false;
  private reduced = false;
  private low = false;
  progress = 0;

  constructor(private readonly source: HTMLCanvasElement, private readonly portraits: InkPortraits) {
    this.c.canvas.className = 'manhwa-ink';
    this.c.canvas.setAttribute('aria-hidden','true');
  }

  private show(actor: PieceRig, warning: boolean, low: boolean, reduced: boolean) {
    this.actor = actor;
    this.warning = warning;
    this.low = low;
    this.reduced = reduced;
    this.start = performance.now();
    this.progress = this.landed = 0;
    if (!this.c.canvas.isConnected) this.source.after(this.c.canvas);
  }

  begin(actor: PieceRig, destination: string, low: boolean, reduced: boolean) {
    this.cancel();
    if (reduced) return;
    this.variant = (this.variant+1+2*Math.floor(Math.random()*2))%words.length;
    this.from.copy(actor.root.position);
    this.to.copy(squareToWorld(destination));
    this.show(actor,false,low,false);
  }

  land() {
    if (!this.actor || this.warning) return;
    this.progress = 1;
    this.landed = performance.now();
  }

  check(king: PieceRig, low: boolean, reduced: boolean) {
    this.show(king,true,low,reduced);
    this.portraits.prepare(king.color,'k',false,0,low,true);
  }

  cancel() {
    this.actor = undefined;
    this.c.canvas.remove();
  }

  draw(camera: T.PerspectiveCamera) {
    const actor = this.actor;
    if (!actor) return;
    const now = performance.now();
    const age = (now-this.start)/1000;
    const after = this.landed ? (now-this.landed)/1000 : 0;
    if (age > (this.warning ? .84 : 2) || after > .21) return this.cancel();
    const w = this.source.clientWidth, h = this.source.clientHeight;
    if (!w || !h) return;
    const c = this.c, canvas = c.canvas;
    const ratio = Math.min(devicePixelRatio,1.5,Math.sqrt((this.low ? 640000 : 1500000)/(w*h)));
    if (canvas.width !== Math.round(w*ratio) || canvas.height !== Math.round(h*ratio)) {
      canvas.width = Math.round(w*ratio);
      canvas.height = Math.round(h*ratio);
    }
    c.setTransform(ratio,0,0,ratio,0,0);
    c.clearRect(0,0,w,h);
    if (this.warning) return this.king(actor,w,h,age,camera);
    const p = this.p.copy(this.from).setY(.15).project(camera);
    if (Math.abs(p.z)>1) return;
    const ax = (1+p.x)*w*.5, ay = (1-p.y)*h*.5;
    p.copy(this.to).setY(.15).project(camera);
    if (Math.abs(p.z)>1) return;
    const dx = (1+p.x)*w*.5-ax, dy = (1-p.y)*h*.5-ay;
    const angle = Math.atan2(dy,dx);
    const size = clamp(Math.min(w,h)*.067,23,64);
    const colors = palette(actor), v = this.variant, t = this.progress;
    p.copy(actor.root.position);
    p.y += .15;
    p.project(camera);
    const x = (1+p.x)*w*.5, y = (1-p.y)*h*.5;
    c.save();
    c.translate(x,y);
    c.rotate(angle);
    c.globalAlpha = ease(t,0,.21)*(1-ease(after,0,.13));
    for (let i=0;i<(this.low ? 6 : 11);i++) {
      const length = Math.min(size*3,Math.hypot(dx,dy))*(.37+.6*noise(i+v))*ease(t,0,.6);
      const off = (i%2 ? -1 : 1)*size*(.25+.4*noise(i+v+20));
      spike(c,-size*.18,off,-length,off*.22,1+size*.026, i%3===0 ? ink : i%2 ? colors.hot : cream);
    }
    c.restore();
    if (this.landed) {
      c.save();
      c.translate(x,y);
      c.globalAlpha = 1-ease(after,.035,.2);
      for (let i=0;i<9;i++) {
        const a = i*2.399+v, r = size*(.47+after*2);
        spike(c,r*Math.cos(a),r*.46*Math.sin(a),size*.51*Math.cos(a),size*.4*Math.sin(a),2.6,colors.bright);
      }
      c.restore();
    }
    const emphasis = v%2 ? ease(t,.64,.95) : ease(t,.06,.45);
    c.save();
    c.globalAlpha = emphasis*(1-ease(after,.07,.21));
    c.translate(clamp(x+(dx<0 ? 1 : -1)*size*1.35,size*1.4,w-size*1.4),clamp(y-size*.89,32,h-28));
    wordmark(c,words[v],size*(v%2 ? 1.42 : 1.94)*(.72+.28*emphasis+.16*Math.sin(Math.PI*after/.21)),
      colors,-.16+clamp(dy/(Math.abs(dx)+50),-.16,.16));
    c.restore();
  }

  private king(actor: PieceRig, w: number, h: number, age: number, camera: T.Camera) {
    const c = this.c, white = actor.color === 'w', colors = palette(actor);
    const width = Math.min(w*.98,h*1.04,860), height = width*.265;
    const reveal = this.reduced ? 1 : ease(age,0,.115)-ease(age,.7,.84);
    const art = this.portraits.get(actor.color,'k',true);
    if (!this.reduced) this.portraits.prepare(actor.color,'k',false,ease(age,.04,.71),this.low,true);
    // Place the strip away from the threatened rank when the board is flipped.
    const kingY = this.p.copy(actor.root.position).project(camera).y;
    const y = kingY>0 ? h*.72 : h*.33;
    c.save();
    c.globalAlpha = this.reduced ? 1 : reveal;
    c.translate(w*.5+(white ? -1 : 1)*(1-reveal)*width*.45,y);
    c.scale(width/760,height/200);
    c.rotate(white ? -.045 : .045);
    c.beginPath();
    c.moveTo(-374,-65); c.lineTo(371,-90); c.lineTo(324,63); c.lineTo(-336,89); c.closePath();
    stroke(c,ink,19); stroke(c,cream,10); stroke(c,ink,6);
    c.clip();
    const side = white ? -1 : 1;
    const bg = c.createRadialGradient(side*177,-15,10,side*177,-15,460);
    bg.addColorStop(0,cream); bg.addColorStop(.34,colors.field);
    bg.addColorStop(.62,colors.deep); bg.addColorStop(1,'#991731');
    c.fillStyle = bg;
    c.fillRect(-400,-130,800,260);
    for (let i=0;i<56;i++) {
      const dy = (noise(i)-.5)*270;
      spike(c,i%2 ? 380 : -380,dy,(i%2 ? -1 : 1)*(75+noise(i+6)*200),-dy*.44,
        1+noise(i+19)*5,i%3 ? ink : colors.hot);
    }
    if (art) {
      c.save();
      c.translate(side*176,0);
      c.scale(side,-1);
      const size = this.reduced ? 350 : 325+42*ease(age,0,.65);
      c.shadowColor = ink;
      c.shadowOffsetX = 6;
      c.drawImage(art,-size*.5,-size*.6,size,size);
      c.restore();
    }
    c.translate(-side*127,-3);
    wordmark(c,'CHECK!',this.reduced ? 324 : 310+24*ease(age,.1,.21),{...colors,hot:'#ff323a'},-.076);
    c.restore();
  }
}
