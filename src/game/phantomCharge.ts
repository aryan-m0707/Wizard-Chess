import * as T from 'three';
import { attackTiming } from './attackTiming';
import { squareToWorld, type PieceRig } from './types';
import type { InkPortraits } from './inkPortraits';

import { attackVariants, strike } from './inkStrikes';
import { cracks, ink, cream, sun, palette, noise, stroke, spike, type Brush, wordmark, halftone } from './inkBrush';

const { smoothstep: ease, clamp } = T.MathUtils;

// Cache the hand-cut K R A K ! Path2D once instead of rebuilding per frame.
let krakPath: Path2D | null = null;
function lettering(c: Brush, colors: typeof sun) {
  if (!krakPath) {
    const k = 'M0 4L14 2L11 25L27 0L43 -2L20 30L33 62L16 59L9 36L6 61L-6 64Z';
    const word = new Path2D(k);
    word.addPath(new Path2D(k),new DOMMatrix().translate(124,-3));
    word.addPath(new Path2D('M43 2L71 -2L82 8L77 26L64 33L76 61L60 58L53 37L49 62L36 61ZM56 13L55 23L65 19L67 10Z'
      +'M74 65L101 -4L118 -6L117 57L102 61L104 45L94 47L89 59ZM99 33L106 31L107 14Z'
      +'M169 -6L190 -11L171 37L160 41ZM158 48L171 43L168 57L153 60Z'));
    krakPath = word;
  }
  const word = krakPath;
  c.lineJoin = 'round';
  c.strokeStyle = ink;
  c.translate(-3,6);
  c.lineWidth = 11;
  c.stroke(word);
  c.translate(3,-6);
  c.lineWidth = 8;
  c.stroke(word);
  const paint = c.createLinearGradient(0,3,0,60);
  paint.addColorStop(0,cream);
  paint.addColorStop(.51,colors.bright);
  paint.addColorStop(.54,colors.hot);
  paint.addColorStop(1,colors.bright);
  c.fillStyle = paint;
  c.fill(word,'evenodd');
}

export class InkCapture {
  private readonly panelDuration: number;
  private readonly c = document.createElement('canvas').getContext('2d')!;
  private readonly point = new T.Vector3();
  private readonly origin: T.Vector3;
  private readonly target: T.Vector3;
  private readonly hit: number;
  private readonly colors: typeof sun;
  private readonly dots: CanvasPattern | null;
  private held = false;
  time = 0;
  private opened = 0;
  private readonly started = performance.now();

  // A single vertical kick on contact, sampled on the same clock as the art.
  get recoil() {
    const u = (this.time-this.hit)/.16;
    if (this.reduced || u <= 0 || u >= 1) return 0;
    return Math.sin(u*Math.PI*2)*(1-u)*(this.attacker.type === 'r' ? .105 : .055);
  }

  // A failed asset must never strand the match in the cut-in.
  get introducing() {
    if (this.reduced || this.online) return false;
    return this.opened ? performance.now()-this.opened < this.panelDuration : performance.now()-this.started < 2500;
  }

  constructor(private readonly source: HTMLCanvasElement, private readonly portraits: InkPortraits,
    private readonly attacker: PieceRig, private readonly victim: PieceRig,
    private readonly low: boolean, readonly reduced: boolean, private readonly online: boolean,
    private readonly variant: number, pace: number, readonly styleIndex = 0) {
    this.origin = squareToWorld(attacker.square);
    this.target = squareToWorld(victim.square);
    this.hit = attackTiming(attacker.type,this.origin.distanceTo(this.target)).impact;
    this.panelDuration = online ? this.hit*820/pace : attacker.type === 'n' ? 1320 : 710/pace;
    this.colors = palette(attacker);
    const canvas = this.c.canvas;
    canvas.setAttribute('aria-hidden','true');
    canvas.className = attacker.type === 'n' ? 'knight-ink' : 'manhwa-ink';
    this.source.after(canvas);
    this.dots = halftone(this.c);
    if (!reduced) {
      portraits.prepare(attacker.color,attacker.type,true,0,low);
      portraits.prepare(victim.color,victim.type,false,0,low);
    }
  }

  private panel(rig: PieceRig, w: number, h: number, t: number, first: boolean) {
    const portrait = this.portraits.get(rig.color,rig.type);
    const progress = ease(t,0,.09)-ease(t,1.2,1.32);
    this.portraits.prepare(rig.color,rig.type,first,ease(t,0,1.16),this.low);
    t *= .34;
    if (progress <= 0 || !portrait) return;
    const c = this.c, colors = palette(rig);
    const tall = w < h;
    const flip = this.variant%2 === 1;
    const width = w*(this.online ? .68 : 1)*(tall ? 1.02 : first ? .62 : .48);
    const height = Math.min(h*(tall ? .28 : first ? .48 : .38),width*.69);
    c.save();
    if (flip) { c.translate(w,0); c.scale(-1,1); }
    c.translate(first ? 0 : w, h*(first ? .34 : .68));
    c.scale(first ? 1 : -1,1);
    c.translate(-(1-progress)*width,0);
    c.beginPath();
    c.moveTo(-10,-height*.32);
    c.lineTo(width,-height*.59);
    c.lineTo(width*.78,height*.28);
    c.lineTo(-10,height*.62);
    c.closePath();
    stroke(c,ink,18);
    stroke(c,cream,10);
    stroke(c,ink,6);
    c.clip();
    const x = width*.48, y = height*.12;
    const bg = c.createRadialGradient(x,y,0,x,y,width*.56);
    bg.addColorStop(0,cream);
    bg.addColorStop(.26,colors.bright);
    bg.addColorStop(.56,colors.field);
    bg.addColorStop(1,colors.deep);
    c.fillStyle = bg;
    c.fillRect(-10,-height,width+10,height*2);
    c.fillStyle = this.dots ?? ink;
    c.fillRect(-10,-height,width+10,height*2);
    const rays = this.low ? 36 : 84;
    for (let i=0;i<rays;i++) {
      const at = (noise(i)-.5)*height*1.7;
      const len = width*(.14+noise(i+37)*.25+.05*Math.cos(i+t*17));
      const left = i%2 === 0;
      spike(c,left ? 0 : width,at,left ? len : -len,-at*.55,1+noise(i+6)*4,i%3 ? ink : colors.bright);
    }
    // A second plane of engraved arcs slides behind the fighter.
    c.save();
    c.translate(x,y);
    c.rotate(t*(first ? 1 : -1));
    for (let i=0;i<10;i++) {
      c.rotate(Math.PI/5);
      c.beginPath();
      c.arc(0,0,height*.49,0,.48);
      stroke(c,ink,4);
      stroke(c,colors.bright,2);
      spike(c,height*.49,0,height*.11,0,3,cream);
    }
    c.restore();
    // GL readback has a bottom-left origin. Mirror the reaction to face the attacker.
    c.translate(x+t*width*.14,0);
    c.scale(first ? 1 : -1,-1);
    c.rotate(first ? .14 : -.09);
    const size = height*((rig.type==='n' ? 1.58 : 1.43)+t*.5);
    if (first && !this.low) {
      c.save();
      c.globalCompositeOperation = 'screen';
      for (let i=2;i>0;i--) {
        c.globalAlpha = .39/i;
        c.drawImage(portrait,-size*(.5+i*(.075+t*.12)),-size*.66,size,size);
      }
      c.restore();
    }
    if (!this.low) {
      c.shadowColor = ink;
      c.shadowOffsetX = first ? -6 : 5;
      c.shadowOffsetY = 4;
    }
    c.drawImage(portrait,-size*.5,-size*.66,size,size);
    c.restore();
  }

  draw(camera: T.PerspectiveCamera) {
    const c = this.c, canvas = c.canvas, t = this.time, d = t-this.hit;
    const w = this.source.clientWidth, h = this.source.clientHeight;
    if (!w || !h) return;
    const scale = Math.min(devicePixelRatio,1.5,Math.sqrt((this.low ? 640000 : 1500000)/(w*h)));
    if (canvas.width !== Math.round(w*scale) || canvas.height !== Math.round(h*scale)) {
      canvas.width = Math.round(w*scale);
      canvas.height = Math.round(h*scale);
    }
    // Hold only the illustrated frame. Simulation, controls and clocks run on.
    if (this.held && d < .055) return;
    c.setTransform(scale,0,0,scale,0,0);
    c.clearRect(0,0,w,h);
    if (!this.reduced && (this.online ? d < -.08 : t === 0) &&
        this.portraits.get(this.attacker.color,this.attacker.type) && this.portraits.get(this.victim.color,this.victim.type)) {
      const now = performance.now();
      this.opened ||= now;
      const elapsed = (now-this.opened)*1.32/this.panelDuration;
      if (elapsed < 1.32) {
        c.save();
        c.globalAlpha = (this.online ? .18 : .52)*(ease(elapsed,0,.09)-ease(elapsed,1.2,1.32));
        c.fillStyle = ink;
        c.fillRect(0,0,w,h);
        c.restore();
        this.panel(this.attacker,w,h,elapsed,true);
        this.panel(this.victim,w,h,elapsed,false);
      }
    }
    if (t <= 0 || d > .49) return;
    const colors = this.colors, unit = Math.min(w,h);
    const p = this.point.copy(this.target);
    p.y = Math.min(1.12,this.victim.baseHeight*.62);
    p.project(camera);
    const x = (1+p.x)*w*.5, y = (1-p.y)*h*.5;
    const visible = p.z < 1 && p.z > -1 && x>0 && x<w && y>0 && y<h;
    const fade = 1-ease(d,.27,.48);
    if (!this.reduced) {
      c.save();
      c.globalAlpha = ease(t,0,.12)*(.49-.29*ease(t,.3,.58))*fade;
      c.fillStyle = ink;
      c.fillRect(0,0,w,h);
      c.restore();
      if (this.attacker.type==='n' && d >= 0 && d < .055 && !this.low) {
        c.drawImage(this.source,0,0,w,h);
        c.save();
        c.globalCompositeOperation = 'difference';
        c.fillStyle = this.attacker.color==='w' ? '#b4dfff' : '#ff90bb';
        c.fillRect(0,0,w,h);
        c.restore();
        this.held = true;
      }
      if (visible && d>-.38 && d<.28) {
        c.save();
        c.globalAlpha = ease(d,-.38,-.1)*(1-ease(d,.04,.28));
        const rays = this.low ? 28 : this.attacker.type==='n' ? 94 : 49;
        for (let i=0;i<rays;i++) {
          const a = i*2.39996, dx = Math.cos(a), dy = Math.sin(a);
          const r = Math.min((dx>0 ? w-x : -x)/dx,dy === 0 ? Infinity : (dy>0 ? h-y : -y)/dy);
          const length = Math.max(0,r-unit*.18)*(.22+noise(i)*.75);
          spike(c,x+dx*r,y+dy*r,-dx*length,-dy*length,1+noise(i+2)*5,i%4 ? ink : colors.bright);
        }
        c.restore();
      }
      if (this.attacker.type==='n' && visible && t>.32 && d<.11) {
        p.copy(this.origin).setY(.62).project(camera);
        const ax = (1+p.x)*w*.5, ay = (1-p.y)*h*.5;
        p.copy(this.attacker.root.position);
        p.y += .65;
        p.project(camera);
        const bx = (1+p.x)*w*.5, by = (1-p.y)*h*.5;
        c.save();
        c.globalAlpha = ease(t,.32,.53)*(1-ease(d,0,.11));
        for (let i=0;i<4;i++) {
          c.beginPath();
          c.moveTo(ax,ay+i*5);
          c.quadraticCurveTo((ax+bx)*.5,Math.min(ay,by)-unit*(.16-i*.027),bx,by);
          c.quadraticCurveTo((ax+bx)*.5,Math.min(ay,by)-unit*(.14-i*.024),ax,ay+i*5);
          c.fillStyle = i%2 ? colors.hot : colors.bright;
          c.fill();
        }
        c.restore();
      }
    }
    if (!visible) return;
    if (!this.reduced) {
      p.copy(this.attacker.root.position);
      p.y += this.attacker.baseHeight*.68;
      if (this.attacker.effectOrigin) this.attacker.effectOrigin.getWorldPosition(p);
      p.project(camera);
      c.save();
      c.translate(x,y);
      strike(c,this.attacker.type,colors,d,unit,(1+p.x)*w*.5-x,(1-p.y)*h*.5-y,this.variant,this.styleIndex);
      if (d > -0.02 && d < 0.34 && (this.attacker.type === 'r' || this.styleIndex === 1)) {
        cracks(c,0,0,unit*.16,8,ease(d,-0.02,0.22),colors,this.variant*11+this.styleIndex);
      }
      c.restore();
    }
    if (d < 0) return;
    c.save();
    c.globalAlpha = fade;
    c.translate(x,y);
    const kick = this.reduced ? .4 : ease(d,0,.22);
    const radius = unit*(.065+kick*.14)*(this.attacker.type==='n' ? 1 : .68);
    if (!this.reduced) {
      c.save();
      c.globalAlpha *= 1-ease(d,.09,.32);
      const strokes = [colors.hot,ink,colors.bright,cream];
      for (let i=0;i<(this.low ? 22 : 48);i++) {
        const a = i*2.39996 + this.variant*.77;
        const dx = radius*Math.cos(a), dy = radius*Math.sin(a);
        const size = .38+noise(i)*1.33;
        spike(c,dx*kick*.75,dy*kick*.75,dx*size,dy*size,(1-kick*.85)*unit*(.006+.018*noise(i+9)),
          strokes[i%4]);
      }
      const glow = c.createRadialGradient(0,0,0,0,0,radius*.85);
      glow.addColorStop(0,'#ffffff');
      glow.addColorStop(.28,cream);
      glow.addColorStop(.5,colors.bright+'cc');
      glow.addColorStop(1,colors.hot+'00');
      c.fillStyle = glow;
      c.fillRect(-radius,-radius,radius*2,radius*2);
      c.restore();
      for (let i=0;i<22;i++) {
        const a = i*2.39996, range = unit*(.09+Math.sqrt(d)*(.1+.38*noise(i)));
        spike(c,range*Math.cos(a),range*Math.sin(a)+d*d*unit*.48,14*Math.cos(a),21*Math.sin(a),2+noise(i)*4,
          i%3 ? ink : colors.hot);
      }
    }
    const sz = unit*(this.reduced ? .00124 : .0018+.00043*(1-ease(d,.05,.16)));
    c.translate(clamp(x,sz*108,w-sz*108)-x,clamp(y-unit*.21,sz*56,h-sz*62)-y);
    if (this.attacker.type==='n' && this.styleIndex === 0) {
      c.rotate(-.165);
      c.transform(sz,0,-sz*.12,sz,0,0);
      c.translate(-91,-30);
      lettering(c,colors);
    } else {
      const meta = attackVariants[this.attacker.type][((this.styleIndex % 3) + 3) % 3];
      wordmark(c,meta.word,sz*182,colors,this.variant%2 ? -.19 : -.085);
    }
    c.restore();
  }

  close() {
    this.c.canvas.remove();
  }
}
