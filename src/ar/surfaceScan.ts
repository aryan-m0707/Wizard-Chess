// An active WebXR hit-test source asks the runtime for surface intersections
// every frame, even when JavaScript never reads them. Only scan until placed.
export class SurfaceScan {
  private source?: XRHitTestSource;
  private pending?: Promise<void>;

  constructor(private session: XRSession, private viewer: XRReferenceSpace, private signal: AbortSignal) {
    signal.addEventListener('abort', () => this.stop(), {once: true});
  }

  start(): Promise<void> {
    if (this.source || this.signal.aborted) return Promise.resolve();
    return this.pending ??= this.open().finally(() => { this.pending = undefined; });
  }

  private async open() {
    const source = await this.session.requestHitTestSource?.({space: this.viewer});
    if (!source) throw new DOMException('Hit testing unavailable', 'NotSupportedError');
    this.source = source;
    if (this.signal.aborted) this.stop();
  }

  sample(frame: XRFrame, space: XRReferenceSpace) {
    return this.source && frame.getHitTestResults(this.source)[0]?.getPose(space);
  }

  stop() {
    try { this.source?.cancel(); } catch { /* Runtime already reclaimed the source. */ }
    this.source = undefined;
  }
}
