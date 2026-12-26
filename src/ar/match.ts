import { Chess, type Move, type Square } from 'chess.js';
import { Matrix4, Raycaster, Vector3 } from 'three';

export type Promotion = 'q' | 'r' | 'b' | 'n';

// A hit pose's local Y points along the surface normal. Reject walls, ceilings
// and steep slopes. Require consecutive nearby hits before accepting a tap.
export class Placement {
  readonly point = new Vector3();
  private count = 0;
  private lastHit = 0;
  private readonly origin = new Vector3();
  private readonly hit = new Vector3();
  get ready() { return this.count >= 4; }
  reset() { this.count = 0; }
  fresh(now = performance.now()) { return this.ready && now - this.lastHit < 250; }
  sample(matrix?: Float32Array, now = performance.now()) {
    if (!matrix || !(matrix[5] >= .97 && matrix[5] <= 1.001) ||
        !Number.isFinite(matrix[12]+matrix[13]+matrix[14])) return this.reset();
    if (now - this.lastHit >= 250) this.reset();
    this.lastHit = now;
    const next = this.hit.fromArray(matrix, 12);
    if (!this.count || this.point.distanceToSquared(next) > .04 ** 2 ||
        this.origin.distanceToSquared(next) > .04 ** 2) {
      this.origin.copy(next);
      this.point.copy(next);
      this.count = 1;
    } else {
      this.point.lerp(next, this.ready ? .28 : .45);
      if (++this.count === 4) this.origin.copy(this.point);
    }
  }
}

// Both the chessboard and the articulated proxies are in game units.
export function localPointer(pose: Float32Array, world: Matrix4) {
  const local = world.clone().invert().multiply(new Matrix4().fromArray(pose));
  return new Raycaster(new Vector3().setFromMatrixPosition(local),
    new Vector3(0, 0, -1).transformDirection(local));
}

export class TableMatch {
  revision = 0;
  send?: (uci: string) => void;
  beforeMove?: () => boolean;
  submitOverride?: (input:{from:string;to:string;promotion?:string})=>void;
  selected?: Square;
  moves: Move[] = [];
  promotion?: Square;
  constructor(readonly chess = new Chess()) {}

  get status() {
    const white = this.chess.turn() === 'w';
    if (this.chess.isCheckmate()) return white ? 'Checkmate · Black wins' : 'Checkmate · White wins';
    if (this.chess.isStalemate()) return 'Stalemate';
    if (this.chess.isDraw()) return 'Draw';
    if (this.promotion) return 'Promote pawn';
    return (white ? 'White' : 'Black') + ' to move' + (this.chess.inCheck() ? ' · Check' : '');
  }

  tap(square?: Square): Move | undefined {
    if (this.promotion || this.chess.isGameOver()) return;
    const target = this.moves.find(m => m.to === square);
    if (target) {
      if (target.promotion) {
        this.promotion = target.to;
        return;
      }
      return this.play(target.to);
    }
    this.selected = square && square !== this.selected && this.chess.get(square)?.color === this.chess.turn()
      ? square : undefined;
    this.moves = this.selected ? this.chess.moves({square: this.selected, verbose: true}) : [];
  }

  promote(piece: Promotion) {
    if (this.promotion) return this.play(this.promotion, piece);
  }

  private play(to: Square, promotion?: Promotion) {
    return this.submit({from: this.selected!, to, promotion});
  }

  submit(input: {from:string; to:string; promotion?:string}) {
    if (this.submitOverride) {
      this.clear();
      this.submitOverride(input);
      return;
    }
    if (this.send) {
      this.send(input.from + input.to + (input.promotion ?? ''));
      this.clear();
      return;
    }
    if (this.beforeMove && !this.beforeMove()) return;
    const move = this.chess.move(input);
    this.clear();
    return move;
  }

  clear() {
    this.revision++;
    this.selected = this.promotion = undefined;
    this.moves = [];
  }
}
