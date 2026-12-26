import { Matrix4, type Camera } from 'three';

// Consume the game's existing half-second windows. Only background work has
// a short response time. Presets, resolution and combat stay with Auto.
export class EnvironmentBudget {
  pressure = 0;
  private slow = 0;
  private fast = 0;
  private changed = -Infinity;
  private cost = 0;
  private readonly view = new Matrix4();
  private movingUntil = 0;
  private ambientTime = 0;
  private shadowTime = 0;
  private settleShadow = false;
  private shadowFrames = 0;
  private cpu = 0;
  cpuMs = 0;
  gpuMs?: number;
  height = 0;
  detailBias = 1;
  ambientDelta = 0;
  density = 1;

  recordCpu(ms: number) { this.cpu += ms; }

  sample(count: number, fps: number, p95: number, elapsed: number, mobile: boolean, gpu?: number) {
    this.cpuMs = this.cpu / count;
    this.cpu = 0;
    this.gpuMs = gpu;
    const ms = Math.min(50, Math.max(1000 / Math.max(1, fps), this.cpuMs, gpu ?? 0));
    this.cost = this.cost ? this.cost * .65 + ms * .35 : ms;
    const strained = this.cost > (mobile ? 22 : 19) || p95 > (mobile ? 37 : 28);
    const clear = this.cost < 17.8 && p95 < 21;
    this.slow = strained ? this.slow + 1 : 0;
    this.fast = clear ? this.fast + 1 : 0;
    if (this.slow >= 3 && this.pressure < 2 && elapsed - this.changed >= 2) {
      this.pressure++;
    } else if (this.fast >= 10 && this.pressure && elapsed - this.changed >= 6) {
      this.pressure--;
    } else return;
    this.slow = this.fast = 0;
    this.changed = elapsed;
  }

  reset() {
    this.slow = this.fast = this.cost = this.pressure = this.cpu = this.ambientTime = 0;
    this.changed = -Infinity;
    this.gpuMs = undefined;
    this.shadowTime = this.shadowFrames = this.movingUntil = this.cpuMs = 0;
    this.settleShadow = false;
    this.density = 1;
  }

  frame(camera: Camera, height: number, dt: number, elapsed: number, active: boolean,
        discrete: boolean, mobile: boolean, autoParticles: boolean) {
    this.height = height;
    camera.updateMatrixWorld();
    if (!this.view.equals(camera.matrixWorld)) {
      this.view.copy(camera.matrixWorld);
      this.movingUntil = elapsed + .25;
    }
    const busy = active || elapsed < this.movingUntil;
    const load = Math.min(2, this.pressure + Number(busy && this.pressure > 0));
    this.detailBias = (discrete ? .75 : mobile ? 1.2 : 1) * (1 + .15 * load);
    const target = autoParticles ? 1 - .15 * load : 1;
    this.density += Math.max(-dt * .25, Math.min(dt * .25, target - this.density));
    // Only slow, absolute-time ambient motion uses this clock. Camera-facing
    // effects, the board, fire, dials and all combat still follow every frame.
    this.ambientTime += dt;
    const hz = load === 2 ? 20 : load === 1 || !busy && !discrete ? 30 : 60;
    this.ambientDelta = this.ambientTime >= 1 / hz - .001 ? this.ambientTime : 0;
    if (this.ambientDelta) this.ambientTime = 0;
  }

  refreshShadow(dirtyOrActive: boolean, dt: number, discrete: boolean) {
    const urgent = dirtyOrActive || this.settleShadow;
    this.settleShadow = dirtyOrActive;
    this.shadowTime += dt;
    this.shadowFrames++;
    // Retain the original cadence on fast discrete cards. A time ceiling
    // keeps slow breathing shadows current on slower hardware.
    const limit = this.pressure ? 8 : discrete ? 4 : 6;
    if (!urgent && this.shadowFrames < limit &&
        (this.shadowFrames < 4 || this.shadowTime < .124)) return false;
    this.shadowTime = this.shadowFrames = 0;
    return true;
  }
}

// One outstanding asynchronous measurement at most. Never wait for a result
// or compete with a profiler for the WebGL time-elapsed target.
export class ArenaGpuTimer {
  private readonly ext: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null;
  private query?: WebGLQuery;
  private frame = 0;
  private active = false;
  private total = 0;
  private samples = 0;

  constructor(private gl: WebGL2RenderingContext) {
    this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  }

  begin() {
    const { gl, ext, query } = this;
    if (!ext || this.frame++ % 13) return;
    if (query) {
      if (!gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) return;
      if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) {
        this.total += gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6;
        this.samples++;
      }
      gl.deleteQuery(query);
      this.query = undefined;
    }
    if (gl.getQuery(ext.TIME_ELAPSED_EXT, gl.CURRENT_QUERY)) return;
    this.query = gl.createQuery() ?? undefined;
    if (!this.query) return;
    gl.beginQuery(ext.TIME_ELAPSED_EXT, this.query);
    this.active = true;
  }

  end() {
    if (this.active) this.gl.endQuery(this.ext!.TIME_ELAPSED_EXT);
    this.active = false;
  }

  read() {
    const result = this.samples ? this.total / this.samples : undefined;
    this.samples = this.total = 0;
    return result;
  }

  reset() {
    if (this.query) this.gl.deleteQuery(this.query);
    this.query = undefined;
    this.active = false;
    this.read();
  }
}
