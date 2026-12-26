// Stable square/type reuse. Only detached proxies enter the free lists;
// a live rig never participates in both the raycast list and the free pool.
export interface Cell<S extends string = string> {square:S; color:string; type:string}
export class RigReconciler<S extends string, R extends Cell<string>> {
  readonly active = new Map<S,R>();
  private readonly free = new Map<string,R[]>();
  created = 0;
  get retained() { return this.created; }
  private key(cell:Cell) { return cell.color + cell.type; }
  private release(square:S, rig:R, detach:(rig:R)=>void) {
    this.active.delete(square);
    detach(rig);
    const key = this.key(rig);
    let list = this.free.get(key);
    if (!list) this.free.set(key,list=[]);
    list.push(rig);
  }
  sync(cells:readonly (Cell<S>|null)[][], create:(cell:Cell<S>)=>R,
    attach:(rig:R,cell:Cell<S>)=>void, detach:(rig:R)=>void,
    reset:(rig:R,cell:Cell<S>)=>void, resetAll=false) {
    // Board indices match chess.js (rank 8 down to rank 1).
    for (const [sq,rig] of this.active) {
      const cell = cells[8-Number(sq[1])]?.[sq.charCodeAt(0)-97];
      if (!cell || cell.type!==rig.type || cell.color!==rig.color) this.release(sq,rig,detach);
      else if (resetAll) reset(rig,cell);
    }
    for (const row of cells) for (const cell of row) {
      if (!cell || this.active.has(cell.square)) continue;
      let rig = this.free.get(this.key(cell))?.pop();
      if (!rig) { rig=create(cell); this.created++; }
      reset(rig,cell);
      this.active.set(cell.square,rig);
      attach(rig,cell);
    }
  }
}
