import { type Color } from 'chess.js';
import { PuzzleSession, type AlternativeChecker } from '../puzzles/engine';
import { isProvisional, recordAttempt, saveProgress } from '../puzzles/progression';
import { getCategoryInfo } from '../puzzles/catalog';
import type { PuzzleStore } from '../puzzles/store';
import type { PuzzleProgressState, PuzzleRecord } from '../puzzles/types';
import type { TableScene } from './scene';
import type { PuzzleCommand } from './puzzleCommands';

export interface PuzzleTraining {
  first: PuzzleSession;
  store: PuzzleStore;
  progress: PuzzleProgressState;
  checkAlternative?: AlternativeChecker;
  cancelAlternative?: ()=>void;
}

type Input = {from:string;to:string;promotion?:string};
const route = (uci:string): Input => ({from:uci.slice(0,2),to:uci.slice(2,4),promotion:uci[4]});
const side = (color:Color) => color === 'w' ? 'White' : 'Black';

/** XR presentation of the same PuzzleSession and local progression. One
 * asynchronous operation at a time; replies and demos advance on tracked
 * XR frames instead of relying on background window timers. */
export class ArPuzzlePlay {
  private session: PuzzleSession;
  private visible = false;
  private closed = false;
  private busy = false;
  private recorded = false;
  private generation = 0;
  private replyAt = 0;
  private demo: string[] = [];
  private demoAt = 0;
  private prefetch?: Promise<PuzzleRecord>;
  private prefetchRating = 0;
  private notice = '';
  private result = '';
  private verifying = false;
  private verifyDeadline = 0;
  private lastSearchMs?: number;
  private usedEngine = false;
  private started = false;
  private comicUntil = 0;
  private readonly feedback: HTMLElement;
  private readonly completion: HTMLElement;
  private readonly controls: HTMLButtonElement[];
  private orientation: Color;

  constructor(private table:TableScene, private training:PuzzleTraining, hud:HTMLElement) {
    this.session = training.first;
    this.orientation = this.session.playerColor;
    this.feedback = hud.querySelector<HTMLElement>('.ar-puzzle-feedback')!;
    this.completion = hud.querySelector<HTMLElement>('.ar-puzzle-result')!;
    this.controls = Array.from(hud.querySelectorAll<HTMLButtonElement>('[data-puzzle]'));
    table.match.submitOverride = input => {
      const revision=table.match.revision;
      queueMicrotask(()=>{if(revision===table.match.revision)void this.submit(input);});
    };
    this.notice = 'Find the best move.';
    table.puzzleHighlight({lastFrom:this.session.setupMove.from,lastTo:this.session.setupMove.to});
    this.render();
  }
  get playerColor() { return this.session.playerColor; }
  human() {return this.visible && !this.closed && !this.busy && !this.table.busy &&
    !this.session.isFinished && this.session.chess.turn()===this.session.playerColor;}
  canNavigate() {return this.visible && !this.closed && !this.busy && !this.table.busy && !this.table.match.promotion;}
  get status() {return this.session.objective;}
  get clocks() {
    const s=this.session;
    return side(s.playerColor)+' · '+getCategoryInfo(s.puzzle.category).label+' · '+s.puzzle.tier+' '+s.puzzle.rating+
      ' · '+Math.min(s.totalPlayerMoves,s.isSolved?s.totalPlayerMoves:s.currentStep+1)+'/'+s.totalPlayerMoves;
  }
  get captures() {return '';}
  get searching() {return this.verifying;}
  get searchMs() {return this.lastSearchMs;}
  get canRetry() {return false;}
  get canUndo() {return false;}
  get loading() {return this.busy;}
  undo() {}
  retry() {}
  update(active:boolean, visible=active) {
    this.visible=visible;
    if(visible&&!this.started){this.started=true;this.session.restart();}
    if(this.table.comic) this.comicUntil=performance.now()+1000;
    this.render();
  }
  private render() {
    if (this.closed) return;
    const locked = this.busy || this.table.busy || !this.visible;
    for (const button of this.controls) {
      const cmd = button.dataset.puzzle;
      button.disabled = locked || !!this.table.match.promotion ||
        (this.session.isFinished && (cmd==='hint'||cmd==='show solution'));
    }
    const message = this.notice + (this.table.comic ? ' · '+this.table.comic : '');
    if (this.feedback.textContent!==message) this.feedback.textContent=message;
    if (this.completion.textContent!==this.result) this.completion.textContent=this.result;
    this.completion.hidden=!this.result;
  }
  private refresh() {this.render();this.table.notify();}
  private valid(token:number) {return !this.closed && token===this.generation;}
  private async present(input:Input,instant=false) {
    const m=this.table.match.chess.move(input);
    this.table.match.clear();
    await this.table.changed(m,instant);
    if (!this.closed) this.table.puzzleHighlight({lastFrom:m.from,lastTo:m.to});
  }
  private async submit(input:Input) {
    if (!this.human()) return;
    const token=this.generation, s=this.session, promotion=input.promotion as 'q'|'r'|'b'|'n'|undefined;
    // TableMatch has already validated touch/voice legality. The puzzle
    // engine alone decides whether a legal attempt advances its solution.
    this.busy=true;
    this.refresh();
    try {
      const outcome=s.submitMove(input.from,input.to,promotion);
      let accepted=outcome.kind==='complete'||outcome.kind==='correct'||outcome.kind==='alternative';
      if (outcome.kind==='wrong' && this.training.checkAlternative &&
          outcome.san && /[x+]/.test(outcome.san)) {
        this.verifying=true;this.usedEngine=true;this.verifyDeadline=performance.now()+14000;
        this.notice='Evaluating alternative…';this.refresh();
        const searchStarted=performance.now();
        try {accepted=await s.verifyAlternative(input.from,input.to,promotion,this.training.checkAlternative);}
        catch {accepted=false;}
        finally {this.lastSearchMs=performance.now()-searchStarted;this.verifying=false;this.verifyDeadline=0;}
        if (!this.valid(token)) return;
      }
      if (!accepted) {
        this.notice=outcome.message;
        this.table.puzzleHighlight({wrong:input.to});
        this.table.battle.audio.playUiSelect();
        this.busy=false;this.refresh();return;
      }
      await this.present(input);
      if (!this.valid(token)) return;
      this.notice=s.isSolved?'Puzzle solved!':outcome.message;
      if (s.isSolved) this.finish();
      else {this.replyAt=performance.now()+180;this.refresh();}
    } catch (error) {this.recover(error,token);}
  }
  // Update only a pending operation, never scan the puzzle or build move
  // arrays per frame. Tracking loss pauses presentation and its due time.
  frame() {
    if (this.closed) return;
    const now=performance.now();
    if(this.verifyDeadline && now>=this.verifyDeadline){this.verifyDeadline=0;this.training.cancelAlternative?.();}
    if (!this.visible || this.table.busy) return;
    if(this.comicUntil && now>=this.comicUntil){this.comicUntil=0;this.table.comic="";this.render();}
    if (this.replyAt && now>=this.replyAt) {
      this.replyAt=0;
      void this.reply(this.generation);
    } else if (this.demoAt && now>=this.demoAt) {
      this.demoAt=0;
      void this.demoStep(this.generation);
    }
  }
  private async reply(token:number) {
    try {
      const m=this.session.applyOpponentReply();
      if (m) await this.present(m,true);
      if (!this.valid(token)) return;
      if (this.session.isSolved) this.finish();
      else {this.busy=false;this.notice='Find the next move.';this.refresh();}
    } catch(error) {this.recover(error,token);}
  }
  private recover(error:unknown,token:number) {
    if (!this.valid(token)) return;
    console.warn('AR puzzle restored',error);
    this.replyAt=this.demoAt=0;this.demo=[];this.busy=false;
    this.table.loadPuzzle(this.session.chess.fen(),false);
    this.notice='Position restored. Retry if needed.';
    if (this.session.isFinished) this.finish();
    else this.refresh();
  }
  private finish() {
    this.busy=false;
    const s=this.session,p=this.training.progress,delta=this.record();
    const summary=s.buildCompletionSummary(delta,p.rating,isProvisional(p));
    this.result=(summary.solved?'Solved':'Solution revealed')+
      ' · Rating '+p.rating+(delta>=0?' (+': ' (')+delta+') · Streak '+p.currentStreak+
      '\n'+summary.explanation+'\nLine: '+summary.solutionSan.join(' ');
    if(s.isSolved) this.table.battle.audio.playMatchStart();
    this.refresh();
    this.preload();
  }
  private record() {
    if (this.recorded) return 0;
    this.recorded=true;
    const s=this.session,p=this.training.progress;
    const {delta}=recordAttempt(p,{id:s.puzzle.id,category:s.puzzle.category,
      puzzleRating:s.puzzle.rating,solved:s.isSolved,attempts:Math.max(1,s.attemptCount),
      wrongMoves:s.wrongMoveCount,hintsUsed:s.hintCount,timeMs:s.elapsedMs});
    saveProgress(p);
    return delta;
  }
  private pick() {
    const p=this.training.progress;
    return this.training.store.pickNext({category:p.prefs.category,difficulty:p.prefs.difficulty,
      playerRating:p.rating,recentIds:p.recentIds,excludeId:this.session.puzzle.id});
  }
  private preload() {
    if (this.prefetch || this.closed) return;
    this.prefetchRating=this.training.progress.rating;
    // One next record, only after a completed attempt. Store retains its own
    // four-pack LRU. No model, GPU or engine work is queued.
    this.prefetch=this.pick();
    void this.prefetch.catch(()=>{});
  }
  private async next() {
    this.busy=true;this.notice='Loading puzzle…';this.refresh();
    const token=++this.generation;
    try {
      const pending=this.prefetchRating===this.training.progress.rating?this.prefetch:undefined;
      this.prefetch=undefined;
      let puzzle:PuzzleRecord;
      try {puzzle=await (pending??this.pick());}
      catch {puzzle=await this.pick();}
      if (!this.valid(token)) return;
      const next=new PuzzleSession(puzzle);
      if (!this.session.isFinished) this.record();
      if (!this.table.loadPuzzle(next.chess.fen(),this.orientation!==next.playerColor)) throw Error('Board busy');
      this.session=next;this.orientation=next.playerColor;this.recorded=false;
      this.result='';this.notice='Find the best move.';
      this.table.puzzleHighlight({lastFrom:next.setupMove.from,lastTo:next.setupMove.to});
    } catch {
      if (!this.valid(token)) return;
      this.notice='Puzzle pack unavailable. Retry Next or use a cached puzzle.';
    }
    if(this.valid(token)){this.busy=false;this.refresh();}
  }
  command(command:PuzzleCommand|'review') {
    if (!this.canNavigate()) return;
    const s=this.session;
    if(command==='hint') {
      if (s.isFinished) return;
      const hint=s.getHint();
      if(hint){this.table.comic='';this.table.puzzleHighlight(hint);this.notice=hint.message;this.table.battle.audio.playSelect();}
    } else if(command==='retry puzzle') {
      ++this.generation;this.prefetch=undefined;s.retry();
      this.table.loadPuzzle(s.chess.fen(),false);this.result='';this.notice='Position reset.';
      this.table.puzzleHighlight({lastFrom:s.setupMove.from,lastTo:s.setupMove.to});
    } else if(command==='next puzzle'||command==='skip puzzle') {
      void this.next();return;
    } else if(command==='show solution'&&!s.isFinished || command==='review'&&s.isFinished) {
      const review=command==='review';
      if(review) {
        const full=s.getFullSolution();
        this.table.loadPuzzle(full.fen,false);this.demo=full.uciMoves;
      } else {this.demo=s.revealSolution();this.finish();}
      this.table.match.clear();this.busy=true;
      this.notice='Solution playback';this.demoAt=performance.now()+200;
    }
    this.refresh();
  }
  private async demoStep(token:number) {
    try {
      const uci=this.demo.shift();
      if(uci) await this.present(route(uci),true);
      if (!this.valid(token)) return;
      if(this.demo.length) this.demoAt=performance.now()+340;
      else {this.busy=false;this.notice='Solution complete.';this.refresh();}
    } catch(error){this.recover(error,token);}
  }
  dispose() {
    this.closed=true;++this.generation;this.replyAt=this.demoAt=0;this.demo=[];
    if(this.usedEngine) this.training.cancelAlternative?.();
    this.table.match.submitOverride=undefined;
    this.prefetch=undefined;
  }
}
