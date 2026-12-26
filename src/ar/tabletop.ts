import * as T from 'three';
import type { PieceInstancePool } from '../game/pieceInstances';
import type { WizardMaterials } from '../game/materials';
import { SurfaceScan } from './surfaceScan';
import { Placement } from './match';
import type { Effects } from './battle';
import { TableScene } from './scene';
import { framebufferScale, requestTableRate, type Preset } from './quality';
import type { StockfishEngineController } from '../game/ai';
import { TablePlay, type Setup } from './play';
import { ArDiagnostics } from './diagnostics';
import { voiceControl } from './voice';
import { ArPuzzlePlay } from './puzzlePlay';
import { puzzleCommands, type PuzzleCommand } from './puzzleCommands';
import './tabletop.css';

const unsupported = 'This browser can’t start spatial AR. Try Chrome on an ARCore-compatible Android phone with Google Play Services for AR enabled. Regular play is still available.';

export async function availability(secure: boolean, xr?: XRSystem) {
  if (!secure) return 'Open this game over HTTPS or on localhost to use AR.';
  try {
    return await xr?.isSessionSupported('immersive-ar') ? '' : unsupported;
  } catch {
    return 'This browser blocked spatial tracking. Check site permissions or return to regular play.';
  }
}

function controls() {
  const hud = document.createElement('section');
  hud.className = 'ar-hud';
  hud.hidden = true;
  hud.innerHTML = `
    <header><div><strong role="status">Starting camera…</strong><small class="ar-info"></small>
      <small class="ar-losses" hidden></small><small class="ar-perf" hidden></small></div><button data-action="exit">Exit AR</button></header>
    <footer hidden>
      <div class="ar-speech" role="status"></div>
      <div class="ar-puzzle-feedback" role="status" hidden></div>
      <details class="ar-puzzle-details" hidden><summary>Puzzle result</summary><div class="ar-puzzle-result"></div>
        <button data-puzzle="review">Review solution</button></details>
      <div data-panel="game">
        <button data-action="lock">Lock board</button>
        <button data-action="adjust">Adjust board</button>
        <button data-action="mic">Mic off</button>
        <button data-action="undo">Undo</button>
        <button data-action="retry" hidden>Retry Stockfish</button>
        <button data-action="draw" hidden>Offer draw</button>
        <div class="ar-puzzle-actions" hidden>
          <button data-puzzle="hint">Hint</button><button data-puzzle="retry puzzle">Retry</button>
          <button data-puzzle="show solution">Solution</button><button data-puzzle="skip puzzle">Skip</button>
          <button data-puzzle="next puzzle">Next</button>
        </div>
      </div>
      <div data-panel="adjust" hidden>
        <div><button data-action="smaller" aria-label="Smaller board">−</button><output></output><button data-action="larger" aria-label="Larger board">+</button>
        <button data-action="rotate">Rotate 45°</button></div>
        <div><button data-action="place">Reposition</button><button data-action="done">Done</button></div>
      </div>
      <div data-panel="promotion" role="group" aria-label="Promote pawn to" hidden><button data-action="q">Queen</button><button data-action="r">Rook</button><button data-action="b">Bishop</button><button data-action="n">Knight</button></div>
    </footer>`;
  // Suppress XR select only for touches on real controls.
  hud.addEventListener('beforexrselect', e => {
    if (e.target instanceof Element && e.target.closest('header,footer')) e.preventDefault();
  });
  document.body.append(hud);
  return hud;
}

export async function openTabletop(renderer: T.WebGLRenderer, mats: WizardMaterials, env: T.Texture | null,
  reduced: boolean, effects: Effects, host: {
    ongoing: boolean;
    puzzle?: boolean;
    online: boolean;
    engine: StockfishEngineController;
    pieces: PieceInstancePool;
    begin: (elo: number, seconds: number) => Setup;
  }) {
  const dialog = document.createElement('dialog');
  dialog.className = 'ar-dialog';
  if(host.puzzle) dialog.dataset.puzzle="true";
  dialog.setAttribute('aria-labelledby', 'ar-title');
  dialog.innerHTML = `<h2 id="ar-title">Play in AR</h2>
    <p role="status">Checking this device…</p>
    <fieldset hidden>
      <label>Opponent<select id="ar-elo"><option value="0">Local player</option>
        <option value="600">Stockfish · 600</option><option value="1200">Stockfish · 1200</option>
        <option value="1800">Stockfish · 1800</option><option value="2400">Stockfish · 2400</option></select></label>
      <label>Clock<select id="ar-clock"><option value="0">Unlimited</option>
        <option value="180">3 minutes</option><option value="300">5 minutes</option><option value="600">10 minutes</option></select></label>
    </fieldset>
    <label hidden>AR effects<select id="ar-quality"><option value="auto">Auto</option>
      <option value="performance">Performance</option><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></select></label>
    <label hidden>Voice engine<select id="ar-voice"><option value="offline">On-device (recommended)</option>
      <option value="browser">Browser (Google voice)</option></select></label>
    <div><button id="ar-back">Back</button><button id="ar-start" hidden>Start AR</button></div>`;
  const message = dialog.querySelector('p')!;
  const start = dialog.querySelector<HTMLButtonElement>('#ar-start')!;
  const back = dialog.querySelector<HTMLButtonElement>('#ar-back')!;
  const hud = controls();
  const difficulty = dialog.querySelector<HTMLSelectElement>('#ar-elo')!;
  difficulty.addEventListener('change', () => {
    if (Number(difficulty.value)) void host.engine.ensureReady();
  });
  document.body.append(dialog);
  try {
    let finish!: () => void;
    const closed = new Promise<void>(resolve => { finish = resolve; });
    back.onclick = finish;
    dialog.oncancel = finish;
    dialog.showModal();
    const problem = await Promise.race([availability(window.isSecureContext, navigator.xr), closed]);
    if (problem === undefined || !dialog.open) return;
    dialog.querySelectorAll<HTMLElement>(':scope > label[hidden]').forEach(label => label.hidden = !!problem);
    dialog.querySelector('fieldset')!.hidden = !!problem || host.ongoing;
    message.textContent = problem || (host.puzzle ? "Tactical Archive · Keep the board placed between puzzles." : host.online ? 'Room clocks keep running.' :
      host.ongoing ? 'Your clock pauses during placement.' : 'You play White against the engine.') +
      (host.puzzle ? ' Exit AR to return to the Tactical Archive.' : ' Exit AR to continue in the same arena.') +
      ' Scan a flat surface and tap to place. On-device voice loads a speech model when requested. Browser voice is optional and may send audio online.';
    start.hidden = !!problem;
    if (!problem) start.focus();
    let busy = false;
    dialog.oncancel = e => { e.preventDefault(); if (!busy) finish(); };
    start.onclick = async () => {
      if (busy) return;
      busy = start.disabled = back.disabled = true;
      message.textContent = 'Allow spatial tracking to start…';
      try {
        // Keep the request directly inside a fresh user activation.
        const value = (id:string) => Number(dialog.querySelector<HTMLSelectElement>(id)!.value);
        const voice = dialog.querySelector<HTMLSelectElement>('#ar-voice')!.value;
        effects.preset = dialog.querySelector<HTMLSelectElement>('#ar-quality')!.value as Preset;
        effects.audio.unlock();
        const session = await navigator.xr!.requestSession('immersive-ar', {
          requiredFeatures: ['local', 'hit-test', 'dom-overlay'], domOverlay: {root: hud},
        });
        let setup: Setup;
        try {
          setup = host.begin(value('#ar-elo'), value('#ar-clock'));
          setup.voice = voice === 'browser' ? 'browser' : 'offline';
        } catch (error) {
          await session.end();
          throw error;
        }
        // A hidden modal would still make the XR overlay inert.
        dialog.close();
        hud.hidden = false;
        try {
          await runSession(session, renderer, mats, env, reduced, effects, hud, setup, host.pieces);
        } finally {
          hud.hidden = true;
        }
        finish();
      } catch (error) {
        const interrupted = !dialog.open;
        if (interrupted) dialog.showModal();
        const name = error instanceof DOMException ? error.name : '';
        message.textContent = name === 'NotAllowedError' || name === 'SecurityError'
          ? 'AR permission was denied. Allow camera and spatial tracking in site settings to retry.'
          : name === 'NotSupportedError' ? 'This device needs WebXR surface detection and on-screen controls to play in AR.'
          : 'AR stopped. Return to the board and check tracking before trying again.';
        busy = start.disabled = back.disabled = false;
        if (interrupted) {
          start.hidden = true;
          dialog.querySelector('fieldset')!.hidden = true;
          back.textContent = 'Return to board';
        } else start.textContent = 'Retry AR';
        back.focus();
      }
    };
    await closed;
  } finally {
    dialog.close();
    hud.remove();
    dialog.remove();
  }
}

async function runSession(session: XRSession, renderer: T.WebGLRenderer, mats: WizardMaterials,
  env: T.Texture | null, reduced: boolean, effects: Effects, hud: HTMLElement, setup: Setup, pieces: PieceInstancePool) {
  const oldShadow = renderer.shadowMap.enabled;
  const oldAlpha = renderer.getClearAlpha();
  const xr = renderer.xr;
  const events = new AbortController();
  const {signal} = events;
  let ended = false;
  let stopping = false;
  let failed = false;
  const finished = new Promise<void>(resolve => {
    session.addEventListener('end', () => { ended = true; resolve(); }, {once: true});
  });
  const stop = () => {
    if (ended || stopping) return;
    stopping = true;
    void session.end().catch(() => { /* Already ending. */ });
  };
  const fail = () => { failed = true; stop(); };
  renderer.domElement.addEventListener('webglcontextlost', fail, {signal});
  window.addEventListener('pagehide', stop, {signal});
  hud.querySelector<HTMLButtonElement>('[data-action=exit]')!.onclick = stop;
  let table: TableScene | undefined;
  let pool: PieceInstancePool | undefined;
  try {
    const viewer = await session.requestReferenceSpace('viewer');
    const scan = new SurfaceScan(session, viewer, signal);
    await scan.start();
    if (ended || stopping) return;
    pool = pieces.forTabletop();
    table = new TableScene(mats, env, pool, reduced, effects, setup.chess);
    renderer.shadowMap.enabled = false;
    renderer.setClearAlpha(0);
    xr.enabled = true;
    xr.setReferenceSpaceType('local');
    xr.setFramebufferScaleFactor(framebufferScale(effects.preset));
    xr.setFoveation(effects.preset === 'high' ? 0 : effects.preset === 'medium' ? .5 : 1);
    await xr.setSession(session);
    if (ended || stopping) return;
    void requestTableRate(session);
    const space = xr.getReferenceSpace()!;
    const frame = bindGame(session, renderer, space, scan, table, hud, signal, setup, stop, fail);
    xr.setAnimationLoop((time, f) => {
      if (ended || stopping) return;
      try { frame(time, f); } catch (error) { console.error('AR frame failed', error); fail(); }
    });
    await finished;
    if (failed) throw Error('XR interrupted');
  } finally {
    events.abort();
    hud.querySelector<HTMLButtonElement>('[data-action=exit]')!.onclick = null;
    xr.setAnimationLoop(null);
    if (!ended) {
      stop();
      await finished;
    }
    // r174 starts its window loop on XR exit. The host owns its own RAF.
    renderer.setAnimationLoop(null);
    xr.enabled = false;
    xr.setReferenceSpaceType('local-floor');
    xr.setFramebufferScaleFactor(1);
    xr.setFoveation(1);
    renderer.setClearAlpha(oldAlpha);
    renderer.shadowMap.enabled = oldShadow;
    renderer.info.reset();
    // Also return the loan if session setup failed partway through.
    try { table?.dispose(); } finally { pool?.dispose(); }
    hud.querySelector('footer')!.hidden = true;
  }
}

function bindGame(session: XRSession, renderer: T.WebGLRenderer, space: XRReferenceSpace,
  scan: SurfaceScan, table: TableScene, hud: HTMLElement, signal: AbortSignal, setup: Setup,
  stop: () => void, fail: () => void) {
  const camera = new T.PerspectiveCamera(55, 1, .015, 20);
  const placement = new Placement();
  const status = hud.querySelector('strong')!;
  const footer = hud.querySelector('footer')!;
  const output = hud.querySelector('output')!;
  const smaller = hud.querySelector<HTMLButtonElement>('[data-action=smaller]')!;
  const larger = hud.querySelector<HTMLButtonElement>('[data-action=larger]')!;
  let tracking = false;
  let lastTracked = 0;
  let placed = false;
  let adjust = false;
  let yaw = 0;
  let locked = false;
  const lock = hud.querySelector<HTMLButtonElement>('[data-action=lock]')!;
  const settings = hud.querySelector<HTMLButtonElement>('[data-action=adjust]')!;
  const puzzle = setup.puzzle ? new ArPuzzlePlay(table,setup.puzzle,hud) : undefined;
  const play = puzzle ?? new TablePlay(table, setup);
  if (puzzle) {
    hud.classList.add('ar-training');
    hud.querySelector<HTMLElement>('.ar-puzzle-feedback')!.hidden=false;
    hud.querySelector<HTMLElement>('.ar-puzzle-actions')!.hidden=false;
  }
  signal.addEventListener('abort', () => play.dispose(), {once:true});
  const info = hud.querySelector<HTMLElement>('.ar-info')!;
  const losses = hud.querySelector<HTMLElement>('.ar-losses')!;
  const perf = hud.querySelector<HTMLElement>('.ar-perf')!;
  const metrics = setup.diagnostics ? new ArDiagnostics(renderer,perf,signal) : undefined;
  // Explicit developer probes are restricted to untimed local boards.
  const probe = import.meta.env.DEV && metrics && !setup.puzzle && !setup.online && !setup.elo && !setup.seconds
    ? new URLSearchParams(location.search).get('arProbe') : null;
  const cameraOnly = probe === 'camera';
  const boardOnly = probe === 'board';
  const undo = hud.querySelector<HTMLButtonElement>('[data-action=undo]')!;
  const draw = hud.querySelector<HTMLButtonElement>('[data-action=draw]')!;
  const retry = hud.querySelector<HTMLButtonElement>('[data-action=retry]')!;
  undo.hidden = !!setup.online || !!puzzle;
  const canPlay = () => !cameraOnly && !boardOnly && placed && tracking && !adjust && play.human();
  // TablePlay.human() already checks game-over state cached by match revision.
  const voice = voiceControl(table,hud,()=>placed && tracking && !adjust &&
      !table.match.promotion && (puzzle ? puzzle.canNavigate() : canPlay()),
    refresh,signal,setup.voice,undefined,puzzle ? {
      phrases:puzzleCommands, canMove:canPlay, command:command=>puzzle.command(command)
    }:undefined);

  function refresh() {
    lock.textContent = locked ? 'Unlock board' : 'Lock board';
    lock.setAttribute('aria-pressed', String(locked));
    settings.disabled = locked || table.busy || !!puzzle?.loading;
    const visible = placed && tracking && !adjust;
    play.update(visible && !table.busy, visible);
    undo.disabled = !play.canUndo;
    retry.hidden = !play.canRetry || table.busy;
    const room = setup.online?.state;
    draw.hidden = !room || room.phase !== 'play';
    draw.disabled = !setup.online?.connected || room?.offer === room?.side;
    draw.textContent = room?.offer ? room.offer === room.side ? 'Offered' : 'Accept draw' : 'Offer draw';
    updateClocks();
    if(puzzle) {
      const details=hud.querySelector<HTMLDetailsElement>('.ar-puzzle-details')!;
      const hidden=hud.querySelector<HTMLElement>('.ar-puzzle-result')!.hidden;
      if(details.hidden!==hidden){details.hidden=hidden;details.open=!hidden;}
    }
    losses.hidden = !play.captures;
    losses.textContent = play.captures.replace(/^ · /, '');
    status.classList.toggle('ar-check', visible && !table.busy && setup.chess.inCheck());
    voice.sync();
    const panel = table.match.promotion ? 'promotion' : adjust ? 'adjust' : 'game';
    status.textContent = !tracking ? 'Move slowly to restore tracking' :
      !placed ? placement.ready ? 'Tap to place the board' : 'Scan a flat surface slowly' :
      adjust ? 'Adjust board' : table.match.promotion ? 'Promote pawn' : table.busy ? (table.comic || 'Moving…') : play.status;
    footer.hidden = !placed || !tracking;
    hud.querySelectorAll<HTMLElement>('[data-panel]').forEach(el => el.hidden = el.dataset.panel !== panel);
    const cm = Math.round(table.width * 100);
    output.value = cm + ' cm';
    smaller.disabled = cm <= 28;
    larger.disabled = cm >= 88;
  }

  function reset() {
    locked = placed = adjust = false;
    void scan.start().catch(fail);
    tracking = false;
    voice.interrupt();
    table.battle.suspend();
    table.root.visible = table.reticle.visible = false;
    placement.reset();
    refresh();
  }
  table.notify = refresh;
  refresh();
  space.addEventListener('reset', reset, {signal});
  session.addEventListener('visibilitychange', () => {
    tracking = false;
    voice.interrupt();
    table.battle.suspend();
    placement.reset();
    refresh();
  }, {signal});

  hud.addEventListener('click', event => {
    if (!placed || !tracking || !(event.target instanceof HTMLButtonElement)) return;
    const action = event.target.dataset.action;
    if (event.target.closest('[hidden]') || event.target.disabled || table.busy) return;
    if (puzzle && event.target.dataset.puzzle) {
      puzzle.command(event.target.dataset.puzzle as PuzzleCommand|'review'); return;
    }
    if (locked && ['adjust','larger','smaller','place','rotate'].includes(action ?? '')) return;
    switch (action) {
      case 'undo': play.undo(); break;
      case 'retry': play.retry(); break;
      case 'draw': setup.online?.send({type:'draw'}); break;
      case 'lock': locked = !locked; break;
      case 'adjust': adjust = true; break;
      case 'done': adjust = false; break;
      case 'place': reset(); break;
      case 'larger': table.resize(.04); break;
      case 'smaller': table.resize(-.04); break;
      case 'rotate': table.root.rotation.y += Math.PI / 4; break;
      case 'q': case 'r': case 'b': case 'n':
        if (canPlay()) table.changed(table.match.promote(action)); break;
      default: return;
    }
    refresh();
  }, {signal});

  session.addEventListener('select', e => {
    if (!tracking || adjust || session.visibilityState !== 'visible') return;
    // Select events aren't animation frames. Only query getViewerPose in the XR loop.
    if (performance.now()-lastTracked > 300) return;
    if (!placed) {
      if (!placement.fresh()) return;
      table.place(placement.point, yaw + ((puzzle?.playerColor ?? setup.human) === 'b' ? Math.PI : 0));
      placed = true;
      scan.stop();
    } else {
      if (!canPlay()) return;
      const pose = e.frame.getPose(e.inputSource.targetRaySpace, space);
      if (!pose) return;
      table.pick(pose.transform.matrix);
    }
    refresh();
  }, {signal});

  function updateClocks() {
    const text = play.clocks;
    if (info.textContent !== text) info.textContent = text;
  }

  let lastInfo = 0;
  let warm = renderer.extensions.has('KHR_parallel_shader_compile');
  return (time: number, frame: XRFrame) => {
    if (setup.online && !setup.online.state) return stop();
    metrics?.begin();
    if (time-lastInfo > 250) {
      lastInfo = time;
      if(!puzzle) updateClocks();
    }
    metrics?.beforePose();
    const viewer = frame.getViewerPose(space);
    metrics?.poseRead();
    const valid = !!viewer && !viewer.emulatedPosition && session.visibilityState === 'visible';
    if (valid) lastTracked = performance.now();
    if (tracking !== valid) {
      // Hidden sessions can deliver network updates without any XR frames.
      if (valid && setup.online) play.frame();
      tracking = valid;
      if (!valid) { voice.interrupt(); table.battle.suspend(); placement.reset(); }
      refresh();
    }
    play.frame();
    voice.frame();

    if (!viewer || !valid) {
      metrics?.lost();
      table.root.visible = table.reticle.visible = false;
      return;
    }
    table.root.visible = placed && !cameraOnly;
    table.reticle.visible = false;
    if (!placed && valid) {
      const before = placement.ready;
      const hit = scan.sample(frame, space);
      placement.sample(hit?.transform.matrix);
      if (before !== placement.ready) refresh();
      if (placement.ready) {
        table.reticle.visible = true;
        table.reticle.position.copy(placement.point);
        const eye = viewer.transform.position;
        yaw = Math.atan2(eye.x - placement.point.x, eye.z - placement.point.z);
      }
    }
    if (table.root.visible) table.update(time, viewer.transform.matrix, viewer.views.length === 1 ? viewer.views[0] : undefined,
      renderer.getRenderTarget()?.height ?? renderer.domElement.height);
    // Queue shader compilation once on a stable hit. No offscreen draws or
    // wait for completion. Include the exact lights used during play.
    if (warm && placement.ready && !placed && !cameraOnly) {
      warm = false;
      table.root.visible = true;
      try {
        renderer.compile(table.scene, camera);
        table.battle.prepareBatches(renderer, camera, table.scene);
      }
      finally { table.root.visible = false; }
    }
    const scene = table.root.visible ? table.scene : table.scanScene;
    renderer.info.reset();
    if (boardOnly) table.hidePiecesForProbe();
    if (!metrics) return renderer.render(scene, camera);
    metrics.beforeRender();
    try { renderer.render(scene, camera); }
    finally { metrics.afterRender(); }
    const state = !placed ? 'scan' : cameraOnly ? 'camera' : !table.root.visible ? 'offscreen' : boardOnly ? 'board' :
      table.busy ? 'move' : play.searching ? 'AI' : puzzle ? 'puzzle' : 'full';
    metrics.sample(time,state,table.battle.quality.tier,table.geometryLevel,voice.state,voice.stats,play.searchMs,puzzle ? table : undefined);
  };
}
