import type { WebGLRenderer } from 'three';
import type { VoiceStats } from '../voice/speech';

// Opt-in. Measure application work separately from XR callback spacing.
// The browser does not expose the camera compositor's GPU time or temperature.
export class ArDiagnostics {
  private readonly intervals = new Float32Array(180);
  private readonly gl: WebGL2RenderingContext;
  private readonly timer: {TIME_ELAPSED_EXT:number; GPU_DISJOINT_EXT:number} | null;
  private query?: WebGLQuery;
  private active = false;
  private frames = 0;
  private lastStats?: VoiceStats;
  private chunks = 0;
  private samples = 0;
  private worker = 0;
  private poseAt = 0;
  private gpu?: number;
  private previous = 0;
  private count = 0;
  private elapsed = 0;
  private cpu = 0;
  private submit = 0;
  private pose = 0;
  private started = 0;
  private submitAt = 0;
  private longTasks = 0;
  private readonly rows: string[] = [];
  private readonly start = performance.now();
  private readonly save: HTMLButtonElement;
  private lastHeap = 0;
  private heapDrops = 0;
  constructor(private renderer:WebGLRenderer, private output:HTMLElement, signal:AbortSignal) {
    this.gl = renderer.getContext() as WebGL2RenderingContext;
    this.timer = this.gl.getExtension('EXT_disjoint_timer_query_webgl2');
    this.save = document.createElement('button');
    this.save.textContent = 'Save stats';
    this.save.onclick = () => {
      const header = 's,mode,tier,width,height,fps,p95Ms,cpuMs,submitMs,poseMs,gpuMs,draws,triangles,lod,mic,chunks,audioMs,workerMs,queue,finalMs,aiMs,longTasks,heapMB,heapDrops,window1pctLow,transitions,lastTransitionMs,retainedRigs,geometries,textures,xrHz,supportedHz,programs,foveation';
      const url = URL.createObjectURL(new Blob([[header,...this.rows].join('\n')],{type:'text/csv'}));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'wizard-ar.csv';
      link.click();
      setTimeout(()=>URL.revokeObjectURL(url),30000);
    };
    output.closest('header')!.append(this.save);
    let observer:PerformanceObserver|undefined;
    if (globalThis.PerformanceObserver?.supportedEntryTypes?.includes('longtask')) {
      observer = new PerformanceObserver(list => {this.longTasks += list.getEntries().length;});
      observer.observe({type:'longtask'});
    }
    signal.addEventListener('abort',()=>{
      observer?.disconnect();
      if (this.query) this.gl.deleteQuery(this.query);
      this.save.remove();
    },{once:true});
  }
  begin() { this.started = performance.now(); }
  beforePose() { this.poseAt = performance.now(); }
  poseRead() { this.pose += performance.now()-this.poseAt; }
  beforeRender() {
    const gl = this.gl, ext = this.timer;
    if (ext) {
      if (this.query && gl.getQueryParameter(this.query,gl.QUERY_RESULT_AVAILABLE)) {
        this.gpu = gl.getParameter(ext.GPU_DISJOINT_EXT) ? undefined :
          gl.getQueryParameter(this.query,gl.QUERY_RESULT)/1e6;
        gl.deleteQuery(this.query);
        this.query = undefined;
      }
      if (!this.query && this.frames++ % 12 === 0 && !gl.getQuery(ext.TIME_ELAPSED_EXT,gl.CURRENT_QUERY)) {
        const q = gl.createQuery();
        if (q) {
          this.query = q;
          gl.beginQuery(ext.TIME_ELAPSED_EXT,q);
          this.active = true;
        }
      }
    }
    this.submitAt = performance.now();
  }
  afterRender() {
    if (this.active) {
      this.gl.endQuery(this.timer!.TIME_ELAPSED_EXT);
      this.active = false;
    }
    const end = performance.now();
    this.cpu += end-this.started;
    this.submit += end-this.submitAt;
  }
  lost() {
    this.previous = this.count = this.elapsed = this.cpu = this.submit = this.pose = 0;
    this.output.hidden = false;
    if (this.output.textContent !== 'Tracking lost') this.output.textContent = 'Tracking lost';
  }
  sample(time:number, mode:string, tier:string, lod:number, mic:string, stats?:VoiceStats, ai?:number, puzzle?:{transitions:number;transitionMs:number;retainedRigs:number}) {
    const dt = time-this.previous;
    const first = !this.previous;
    this.previous = time;
    if (first || dt <= 0) {
      this.cpu = this.submit = this.pose = 0;
      return;
    }
    this.intervals[this.count++] = dt;
    this.elapsed += dt;
    if (this.elapsed < 1000 && this.count < this.intervals.length) return;
    const render = this.renderer.info.render;
    const session = this.renderer.xr.getSession();
    const target = this.renderer.getRenderTarget();
    const width = target?.width ?? this.gl.drawingBufferWidth;
    const height = target?.height ?? this.gl.drawingBufferHeight;
    const round = (v:number) => Math.round(v*10)/10;
    const fps = round(1000*this.count/this.elapsed);
    const sorted = this.intervals.subarray(0,this.count).sort();
    const p95 = Math.round(sorted[Math.ceil(this.count*.95)-1]);
    const tail=Math.max(1,Math.ceil(this.count*.01));
    let worst=0;
    for(let i=this.count-tail;i<this.count;i++) worst+=sorted[i];
    const low=round(1000*tail/worst);
    const cpu = round(this.cpu/this.count);
    const gpu = this.gpu === undefined ? undefined : round(this.gpu);
    const heap = (performance as Performance & {memory?:{usedJSHeapSize:number}}).memory?.usedJSHeapSize;
    if (heap && heap < this.lastHeap) this.heapDrops++;
    this.lastHeap = heap ?? 0;
    const seconds = Math.round((performance.now()-this.start)/1000);
    const lag = Math.round(stats?.lagMs ?? 0);
    if (stats !== this.lastStats) {
      this.lastStats = stats;
      this.chunks = this.samples = this.worker = 0;
    }
    const chunks = (stats?.chunks ?? 0) - this.chunks;
    const samples = (stats?.samplesMs ?? 0) - this.samples;
    const worker = (stats?.workerMs ?? 0) - this.worker;
    this.chunks += chunks;
    this.samples += samples;
    this.worker += worker;
    if (mic === 'listening' && chunks) mic = 'audio';
    this.rows.push([seconds,mode,tier,width,height,fps,p95,cpu,round(this.submit/this.count),
      round(this.pose/this.count),gpu,render.calls,render.triangles,lod,mic,chunks,
      Math.round(samples),Math.round(worker),stats?.pending,lag,
      ai && Math.round(ai),this.longTasks,heap && round(heap/1e6),this.heapDrops,low,puzzle?.transitions,
      puzzle && round(puzzle.transitionMs),puzzle?.retainedRigs,this.renderer.info.memory.geometries,this.renderer.info.memory.textures,
      session?.frameRate,session?.supportedFrameRates?.join('|'),this.renderer.info.programs?.length,this.renderer.xr.getFoveation()].join(','));
    if (this.rows.length > 1800) this.rows.shift();
    this.gpu = undefined;
    this.output.hidden = false;
    this.output.textContent = mode+' · '+fps+' FPS · p95 '+p95+' ms\nCPU '+cpu+' · GPU '+(gpu ?? '–')+' ms\n'+
      render.calls+' draws · L'+lod+' · '+mic+(lag ? ' '+lag+' ms' : '');
    this.elapsed = this.count = this.cpu = this.submit = this.pose = this.longTasks = 0;
  }
}
