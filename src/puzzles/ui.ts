import { DIFFICULTY_OPTIONS, PUZZLE_CATEGORIES, formatThemeLabel, getCategoryInfo } from './catalog';
import { getAccuracy, getAverageSolveMs, isProvisional } from './progression';
import type {
  PuzzleCategory,
  PuzzleCompletionSummary,
  PuzzleDifficulty,
  PuzzleProgressState,
  TrainingPreset,
} from './types';
import './puzzles.css';

export interface ArenaOption {
  id: string;
  label: string;
}

export interface StepItem {
  san?: string;
  isPlayer?: boolean;
}

export interface PuzzleUIHandlers {
  onCloseDashboard(): void;
  onStartPuzzle(category: PuzzleCategory, difficulty: PuzzleDifficulty): void;
  onQuickPuzzle(): void;
  onContinueTraining(): void;
  onPrefChange(partial: Partial<PuzzleProgressState['prefs']>): void;
  onHint(): void;
  onRetry(): void;
  onSkip(): void;
  onSolution(): void;
  onNext(): void;
  onReviewSolution(): void;
  onStepTo(index: number): void;
  onStepFirst(): void;
  onStepPrev(): void;
  onStepNext(): void;
  onStepLast(): void;
  onOpenDashboard(): void;
  onExitToMenu(): void;
  onToggleAnalysis(): void;
}

function fmtDuration(ms: number): string {
  if (!ms || ms < 0) return '0s';
  const totalSec = Math.round(ms / 1000);
  if (totalSec < 60) return `${totalSec}s`;
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}m ${s}s`;
}

function esc(value: string): string {
  return value.replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!
  ));
}

const PRESET_OPTIONS: readonly { id: TrainingPreset; label: string }[] = [
  { id: 'standard', label: 'Standard' },
  { id: 'fast-classic', label: 'Fast Classic' },
  { id: 'manhwa', label: 'Manhwa' },
  { id: 'mobile-lite', label: 'Mobile Lite' },
];

export class PuzzleUI {
  readonly dashboardEl: HTMLElement;
  readonly hudEl: HTMLElement;
  private completeCardEl: HTMLElement;
  private feedbackEl: HTMLElement;
  private manhwaBannerEl: HTMLElement;
  private stepperWrapEl: HTMLElement;
  private movesRailEl: HTMLElement;
  private feedbackTimer = 0;
  private bannerTimer = 0;
  private arenas: readonly ArenaOption[];
  private handlers: PuzzleUIHandlers;

  constructor(root: HTMLElement, arenas: readonly ArenaOption[], handlers: PuzzleUIHandlers) {
    this.arenas = arenas;
    this.handlers = handlers;

    this.dashboardEl = document.createElement('section');
    this.dashboardEl.className = 'puzzle-dashboard hidden';
    this.dashboardEl.id = 'puzzle-dashboard';
    this.dashboardEl.setAttribute('aria-label', 'Chess Puzzles Dashboard');

    this.hudEl = document.createElement('div');
    this.hudEl.className = 'puzzle-hud hidden';
    this.hudEl.id = 'puzzle-hud';
    this.hudEl.innerHTML = `
      <div class="puzzle-top-banner" role="status" aria-live="polite">
        <div class="puzzle-top-main">
          <div class="puzzle-top-left">
            <span class="puzzle-side-dot w" id="pz-side-dot" aria-hidden="true"></span>
            <span class="puzzle-objective-text" id="pz-objective">Loading…</span>
          </div>
          <div class="puzzle-top-right">
            <span class="puzzle-meta-line" id="pz-meta"></span>
            <button type="button" class="puzzle-top-icon puzzle-analysis-btn" id="pz-btn-analysis" aria-pressed="false" title="Toggle Stockfish Analysis (A)" aria-label="Toggle analysis">
              <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M3 15.5h14M5 12V9M10 12V5M15 12V7.5"/>
              </svg>
              <span>Analysis</span>
            </button>
            <button type="button" class="puzzle-top-icon" id="pz-btn-menu" title="Main Menu" aria-label="Main Menu">
              <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">
                <path d="M5 5l10 10M15 5 5 15"/>
              </svg>
            </button>
          </div>
        </div>
        <div class="puzzle-eval-bar hidden" id="pz-eval-bar" aria-label="Position evaluation">
          <div class="puzzle-eval-white" id="pz-eval-white" style="width:50%"></div>
          <span class="puzzle-eval-label" id="pz-eval-label">0.0</span>
        </div>
      </div>

      <div class="puzzle-manhwa-banner" id="pz-manhwa-banner" aria-hidden="true"></div>
      <div class="puzzle-complete-card hidden" id="pz-complete-card" role="region" aria-label="Puzzle result"></div>

      <div class="puzzle-bottom-bar">
        <div class="puzzle-feedback" id="pz-feedback" role="status" aria-live="polite"></div>

        <div class="puzzle-stepper hidden" id="pz-stepper" aria-label="Move navigation">
          <div class="puzzle-step-btns">
            <button type="button" class="puzzle-step-btn" id="pz-step-first" aria-label="Start" title="Start (Home)">
              <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 4v12M14 5l-5 5 5 5"/></svg>
            </button>
            <button type="button" class="puzzle-step-btn" id="pz-step-prev" aria-label="Previous move" title="Back (←)">
              <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12.5 5 7.5 10l5 5"/></svg>
            </button>
            <button type="button" class="puzzle-step-btn" id="pz-step-next" aria-label="Next move" title="Forward (→)">
              <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7.5 5l5 5-5 5"/></svg>
            </button>
            <button type="button" class="puzzle-step-btn" id="pz-step-last" aria-label="End" title="End (End)">
              <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M15 4v12M6 5l5 5-5 5"/></svg>
            </button>
          </div>
          <div class="puzzle-moves-rail" id="pz-moves-rail"></div>
        </div>

        <div class="puzzle-controls-row" role="toolbar" aria-label="Puzzle controls">
          <button type="button" class="puzzle-ctrl-btn" id="pz-btn-hint" title="Hint (H)">
            <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 2.5a5 5 0 0 0-3.2 8.8c.7.6 1.2 1.4 1.2 2.2v.5h4v-.5c0-.8.5-1.6 1.2-2.2A5 5 0 0 0 10 2.5ZM8.5 17h3"/></svg>
            <span>Hint</span>
          </button>
          <button type="button" class="puzzle-ctrl-btn" id="pz-btn-retry" title="Retry (R)">
            <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 9A5.5 5.5 0 1 1 6 14M4.5 5v4h4"/></svg>
            <span>Retry</span>
          </button>
          <button type="button" class="puzzle-ctrl-btn" id="pz-btn-solution" title="View solution step by step">
            <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 10s3-5 7.5-5 7.5 5 7.5 5-3 5-7.5 5-7.5-5-7.5-5Z"/><circle cx="10" cy="10" r="2"/></svg>
            <span>Solve</span>
          </button>
          <button type="button" class="puzzle-ctrl-btn" id="pz-btn-skip" title="Skip puzzle">
            <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 5l6 5-6 5V5ZM11 5l6 5-6 5V5Z"/></svg>
            <span>Skip</span>
          </button>
          <button type="button" class="puzzle-ctrl-btn" id="pz-btn-dash" title="Categories">
            <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><path d="M3 3h6v6H3zM11 3h6v6h-6zM3 11h6v6H3zM11 11h6v6h-6z"/></svg>
            <span>Topics</span>
          </button>
          <button type="button" class="puzzle-ctrl-btn accent" id="pz-btn-next" title="Next puzzle (N)">
            <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 4l6 6-6 6"/></svg>
            <span>Next</span>
          </button>
        </div>
      </div>`;

    root.append(this.dashboardEl, this.hudEl);
    this.completeCardEl = this.hudEl.querySelector('#pz-complete-card')!;
    this.feedbackEl = this.hudEl.querySelector('#pz-feedback')!;
    this.manhwaBannerEl = this.hudEl.querySelector('#pz-manhwa-banner')!;
    this.stepperWrapEl = this.hudEl.querySelector('#pz-stepper')!;
    this.movesRailEl = this.hudEl.querySelector('#pz-moves-rail')!;

    this.hudEl.querySelector('#pz-btn-hint')!.addEventListener('click', () => this.handlers.onHint());
    this.hudEl.querySelector('#pz-btn-retry')!.addEventListener('click', () => this.handlers.onRetry());
    this.hudEl.querySelector('#pz-btn-solution')!.addEventListener('click', () => this.handlers.onSolution());
    this.hudEl.querySelector('#pz-btn-skip')!.addEventListener('click', () => this.handlers.onSkip());
    this.hudEl.querySelector('#pz-btn-next')!.addEventListener('click', () => this.handlers.onNext());
    this.hudEl.querySelector('#pz-btn-dash')!.addEventListener('click', () => this.handlers.onOpenDashboard());
    this.hudEl.querySelector('#pz-btn-menu')!.addEventListener('click', () => this.handlers.onExitToMenu());
    this.hudEl.querySelector('#pz-btn-analysis')!.addEventListener('click', () => this.handlers.onToggleAnalysis());
    this.hudEl.querySelector('#pz-step-first')!.addEventListener('click', () => this.handlers.onStepFirst());
    this.hudEl.querySelector('#pz-step-prev')!.addEventListener('click', () => this.handlers.onStepPrev());
    this.hudEl.querySelector('#pz-step-next')!.addEventListener('click', () => this.handlers.onStepNext());
    this.hudEl.querySelector('#pz-step-last')!.addEventListener('click', () => this.handlers.onStepLast());
  }

  renderDashboard(progress: PuzzleProgressState): void {
    const prov = isProvisional(progress);
    const acc = getAccuracy(progress);
    const avgMs = getAverageSolveMs(progress);
    const selectedCat = progress.prefs.category;
    const selectedDiff = progress.prefs.difficulty;

    const diffButtons = DIFFICULTY_OPTIONS.map((d) => `
      <button type="button" class="puzzle-seg-btn" data-pz-diff="${d.id}"
        aria-pressed="${selectedDiff === d.id}" title="${esc(d.range)}">${esc(d.label)}</button>
    `).join('');

    const presetButtons = PRESET_OPTIONS.map((p) => `
      <button type="button" class="puzzle-seg-btn" data-pz-preset="${p.id}"
        aria-pressed="${progress.prefs.preset === p.id}">${esc(p.label)}</button>
    `).join('');

    const arenaOptions = this.arenas.map((a) => `
      <option value="${esc(a.id)}" ${progress.prefs.arenaId === a.id ? 'selected' : ''}>${esc(a.label)}</option>
    `).join('');

    // Never expose raw total or per-category puzzle counts.
    const catCards = PUZZLE_CATEGORIES.map((c) => {
      const catStat = c.id === 'mixed' ? undefined : progress.byCategory[c.id];
      const statLabel = catStat && catStat.attempted > 0
        ? `${catStat.solved}/${catStat.attempted}`
        : '';
      return `
        <button type="button" class="puzzle-cat-card" data-pz-cat="${c.id}" aria-pressed="${selectedCat === c.id}">
          <div class="puzzle-cat-top">
            <svg viewBox="0 0 24 24" aria-hidden="true">${c.icon}</svg>
            ${statLabel ? `<span class="puzzle-cat-stat">${statLabel}</span>` : ''}
          </div>
          <span class="puzzle-cat-name">${esc(c.label)}</span>
          <span class="puzzle-cat-desc">${esc(c.shortDesc)}</span>
        </button>`;
    }).join('');

    const activityRows = progress.recentActivity.length
      ? progress.recentActivity.slice(0, 6).map((a) => {
          const info = getCategoryInfo(a.category);
          const sign = a.ratingDelta >= 0 ? '+' : '';
          return `
            <div class="puzzle-activity-row">
              <span>${esc(info.label)} · ${a.rating}</span>
              <span class="${a.solved ? 'puzzle-act-ok' : 'puzzle-act-miss'}">${a.solved ? 'Solved' : 'Missed'} ${sign}${a.ratingDelta}</span>
              <span>${fmtDuration(a.timeMs)}</span>
            </div>`;
        }).join('')
      : `<p class="puzzle-empty-note">Complete your first puzzle to start tracking accuracy, streaks, and category progress.</p>`;

    this.dashboardEl.innerHTML = `
      <div class="puzzle-sheet" role="dialog" aria-modal="true" aria-labelledby="pz-dash-title">
        <header class="puzzle-header">
          <div class="puzzle-title-group">
            <h2 id="pz-dash-title">Tactical Archive</h2>
            <p class="puzzle-subtitle">Focused tactical training · Independent of match clocks &amp; Elo</p>
          </div>
          <div class="puzzle-header-right">
            <div class="puzzle-rating-plate" title="Puzzle training rating (distinct from competitive match Elo)">
              <strong>${progress.rating}${prov ? '?' : ''}</strong>
              <span>Puzzle Rating${prov ? ' · Provisional' : ''}</span>
            </div>
            <button type="button" class="puzzle-close-btn" id="pz-dash-close" aria-label="Back to Main Menu">
              <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">
                <path d="M5 5l10 10M15 5 5 15"/>
              </svg>
            </button>
          </div>
        </header>

        <div class="puzzle-cta-row">
          <button type="button" class="puzzle-cta-btn primary" id="pz-continue-btn">
            <div>
              <strong>Continue Training</strong>
              <small>${esc(getCategoryInfo(selectedCat).label)} · ${esc(DIFFICULTY_OPTIONS.find((d) => d.id === selectedDiff)?.label ?? 'Matched')}</small>
            </div>
            <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 4l6 6-6 6"/></svg>
          </button>
          <button type="button" class="puzzle-cta-btn" id="pz-quick-btn">
            <div>
              <strong>Quick Puzzle</strong>
              <small>Mixed tactic near ${progress.rating}</small>
            </div>
            <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true"><path d="M11 2 4 11h5l-1 7 7-9h-5l1-7Z"/></svg>
          </button>
          <div class="puzzle-difficulty-group">
            <span class="puzzle-field-label">Difficulty</span>
            <div class="puzzle-seg-row">${diffButtons}</div>
          </div>
        </div>

        <div class="puzzle-main-grid">
          <div>
            <h3 class="puzzle-section-title">Tactical Categories</h3>
            <div class="puzzle-cat-grid">${catCards}</div>
          </div>

          <aside class="puzzle-side-col">
            <div class="puzzle-panel-box">
              <h3 class="puzzle-section-title">Personal Training Stats</h3>
              <div class="puzzle-stats-grid">
                <div class="puzzle-stat-cell"><strong>${progress.solved}</strong><span>Solved</span></div>
                <div class="puzzle-stat-cell"><strong>${acc}%</strong><span>Accuracy (${progress.attempted})</span></div>
                <div class="puzzle-stat-cell"><strong>${progress.currentStreak}</strong><span>Streak (Best ${progress.bestStreak})</span></div>
                <div class="puzzle-stat-cell"><strong>${avgMs ? fmtDuration(avgMs) : '–'}</strong><span>Avg Time</span></div>
              </div>
            </div>

            <div class="puzzle-panel-box">
              <h3 class="puzzle-section-title">Training Presentation</h3>
              <div class="puzzle-preset-controls">
                <div>
                  <span class="puzzle-field-label">Preset · Animation speed &amp; graphics style</span>
                  <div class="puzzle-seg-row" style="margin-top:6px">${presetButtons}</div>
                </div>
                <div class="puzzle-select-pair">
                  <label class="puzzle-inline-select">
                    <span>Style</span>
                    <select id="pz-visual-select">
                      <option value="classic" ${progress.prefs.visualStyle === 'classic' ? 'selected' : ''}>Classic</option>
                      <option value="manhwa" ${progress.prefs.visualStyle === 'manhwa' ? 'selected' : ''}>Manhwa</option>
                    </select>
                  </label>
                  <label class="puzzle-inline-select">
                    <span>Arena</span>
                    <select id="pz-arena-select">${arenaOptions}</select>
                  </label>
                </div>
              </div>
            </div>

            <div class="puzzle-panel-box">
              <h3 class="puzzle-section-title">Recent Activity</h3>
              <div class="puzzle-activity-list">${activityRows}</div>
            </div>
          </aside>
        </div>

        <footer class="puzzle-attribution">
          <span>Source: Lichess Puzzle Database (CC0 1.0 Public Domain) · Cached for offline play</span>
        </footer>
      </div>`;

    this.dashboardEl.querySelector('#pz-dash-close')!.addEventListener('click', () => this.handlers.onCloseDashboard());
    this.dashboardEl.querySelector('#pz-continue-btn')!.addEventListener('click', () => this.handlers.onContinueTraining());
    this.dashboardEl.querySelector('#pz-quick-btn')!.addEventListener('click', () => this.handlers.onQuickPuzzle());

    this.dashboardEl.querySelectorAll<HTMLButtonElement>('[data-pz-diff]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.handlers.onPrefChange({ difficulty: btn.dataset.pzDiff as PuzzleDifficulty });
      });
    });

    this.dashboardEl.querySelectorAll<HTMLButtonElement>('[data-pz-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const preset = btn.dataset.pzPreset as TrainingPreset;
        if (preset === 'fast-classic') {
          this.handlers.onPrefChange({ preset, visualStyle: 'classic', reducedAnimations: true });
        } else if (preset === 'manhwa') {
          this.handlers.onPrefChange({ preset, visualStyle: 'manhwa', reducedAnimations: false });
        } else if (preset === 'mobile-lite') {
          this.handlers.onPrefChange({ preset, visualStyle: 'classic', reducedAnimations: true });
        } else {
          this.handlers.onPrefChange({ preset, visualStyle: 'classic', reducedAnimations: false });
        }
      });
    });

    this.dashboardEl.querySelectorAll<HTMLButtonElement>('[data-pz-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cat = btn.dataset.pzCat as PuzzleCategory;
        this.handlers.onPrefChange({ category: cat });
        this.handlers.onStartPuzzle(cat, selectedDiff);
      });
    });

    this.dashboardEl.querySelector<HTMLSelectElement>('#pz-visual-select')!.addEventListener('change', (e) => {
      this.handlers.onPrefChange({ visualStyle: (e.currentTarget as HTMLSelectElement).value as 'classic' | 'manhwa' });
    });

    this.dashboardEl.querySelector<HTMLSelectElement>('#pz-arena-select')!.addEventListener('change', (e) => {
      this.handlers.onPrefChange({ arenaId: (e.currentTarget as HTMLSelectElement).value });
    });
  }

  updateStepper(steps: readonly StepItem[], activeIndex: number, mode: 'play' | 'solution'): void {
    const show = steps.length > 1 || mode === 'solution';
    this.stepperWrapEl.classList.toggle('hidden', !show);
    if (!show) return;

    (this.hudEl.querySelector('#pz-step-first') as HTMLButtonElement).disabled = activeIndex <= 0;
    (this.hudEl.querySelector('#pz-step-prev') as HTMLButtonElement).disabled = activeIndex <= 0;
    (this.hudEl.querySelector('#pz-step-next') as HTMLButtonElement).disabled = activeIndex >= steps.length - 1;
    (this.hudEl.querySelector('#pz-step-last') as HTMLButtonElement).disabled = activeIndex >= steps.length - 1;

    this.movesRailEl.innerHTML = steps.map((s, idx) => {
      if (idx === 0) {
        return `<button type="button" class="puzzle-move-chip ${activeIndex === 0 ? 'active' : ''}" data-step="0">Start</button>`;
      }
      const num = Math.ceil(idx / 2);
      const label = idx % 2 === 1 ? `${num}. ${s.san ?? ''}` : `${s.san ?? ''}`;
      return `<button type="button" class="puzzle-move-chip ${activeIndex === idx ? 'active' : ''}" data-step="${idx}">${esc(label)}</button>`;
    }).join('');

    this.movesRailEl.querySelectorAll<HTMLButtonElement>('[data-step]').forEach((btn) => {
      btn.addEventListener('click', () => this.handlers.onStepTo(Number(btn.dataset.step)));
    });
    this.movesRailEl.querySelector<HTMLButtonElement>('.puzzle-move-chip.active')?.scrollIntoView({
      inline: 'nearest',
      block: 'nearest',
    });
  }

  showDashboard(): void {
    this.dashboardEl.classList.remove('hidden');
    this.hudEl.classList.add('hidden');
    this.hideCompletion();
    this.dashboardEl.querySelector<HTMLButtonElement>('#pz-continue-btn')?.focus({ preventScroll: true });
  }

  hideDashboard(): void {
    this.dashboardEl.classList.add('hidden');
  }

  showHud(): void {
    this.dashboardEl.classList.add('hidden');
    this.hudEl.classList.remove('hidden');
  }

  hideAll(): void {
    this.dashboardEl.classList.add('hidden');
    this.hudEl.classList.add('hidden');
    this.hideCompletion();
    this.clearFeedback();
  }

  updateHeader(info: {
    objective: string;
    playerColor: 'w' | 'b';
    category: PuzzleCategory;
    rating: number;
  }): void {
    const dot = this.hudEl.querySelector('#pz-side-dot')!;
    dot.className = `puzzle-side-dot ${info.playerColor}`;
    this.hudEl.querySelector('#pz-objective')!.textContent =
      `${info.objective} · ${info.playerColor === 'w' ? 'White' : 'Black'}`;
    this.hudEl.querySelector('#pz-meta')!.textContent =
      `${getCategoryInfo(info.category).label} · ${info.rating}`;
  }

  setAnalysisState(enabled: boolean, evalData?: { whiteCp: number; whiteMate?: number; pending?: boolean }): void {
    const btn = this.hudEl.querySelector<HTMLButtonElement>('#pz-btn-analysis')!;
    btn.setAttribute('aria-pressed', String(enabled));
    const bar = this.hudEl.querySelector<HTMLElement>('#pz-eval-bar')!;
    bar.classList.toggle('hidden', !enabled);
    if (!enabled) return;
    const whiteFill = this.hudEl.querySelector<HTMLElement>('#pz-eval-white')!;
    const label = this.hudEl.querySelector<HTMLElement>('#pz-eval-label')!;
    if (!evalData || evalData.pending) {
      label.textContent = '…';
      return;
    }
    let whitePct = 50;
    let text = '0.0';
    if (evalData.whiteMate !== undefined) {
      if (evalData.whiteMate > 0 || evalData.whiteCp > 50000) {
        whitePct = 100;
        text = `M${Math.abs(evalData.whiteMate) || ''}`.replace(/^M$/, '#');
      } else {
        whitePct = 0;
        text = `-M${Math.abs(evalData.whiteMate) || ''}`.replace(/^-M$/, '-#');
      }
    } else {
      const pawns = evalData.whiteCp / 100;
      // Smooth logistic curve mapping centipawns -> 0..100% bar width.
      whitePct = Math.max(4, Math.min(96, 50 + 50 * Math.tanh(evalData.whiteCp / 420)));
      text = `${pawns >= 0 ? '+' : ''}${pawns.toFixed(1)}`;
    }
    whiteFill.style.width = `${whitePct.toFixed(1)}%`;
    label.textContent = text;
    label.classList.toggle('on-white', whitePct >= 50);
  }

  setControlsDisabled(disabled: boolean, finished = false): void {
    (this.hudEl.querySelector('#pz-btn-hint') as HTMLButtonElement).disabled = disabled || finished;
    (this.hudEl.querySelector('#pz-btn-solution') as HTMLButtonElement).disabled = disabled || finished;
    (this.hudEl.querySelector('#pz-btn-retry') as HTMLButtonElement).disabled = disabled;
    (this.hudEl.querySelector('#pz-btn-skip') as HTMLButtonElement).disabled = disabled;
  }

  showFeedback(message: string, tone: 'ok' | 'bad' | 'hint' | 'neutral' = 'neutral', durationMs = 2600): void {
    clearTimeout(this.feedbackTimer);
    this.feedbackEl.textContent = message;
    this.feedbackEl.className = `puzzle-feedback visible ${tone === 'neutral' ? '' : tone}`;
    if (durationMs > 0) {
      this.feedbackTimer = window.setTimeout(() => {
        this.feedbackEl.classList.remove('visible');
      }, durationMs);
    }
  }

  clearFeedback(): void {
    clearTimeout(this.feedbackTimer);
    this.feedbackEl.className = 'puzzle-feedback';
    this.feedbackEl.textContent = '';
  }

  showManhwaBanner(text: string): void {
    clearTimeout(this.bannerTimer);
    this.manhwaBannerEl.textContent = text;
    this.manhwaBannerEl.classList.add('visible');
    this.bannerTimer = window.setTimeout(() => {
      this.manhwaBannerEl.classList.remove('visible');
    }, 1500);
  }

  showCompletion(summary: PuzzleCompletionSummary): void {
    const sign = summary.ratingDelta >= 0 ? '+' : '';
    const themeLabel = summary.themes.slice(0, 2).map(formatThemeLabel).join(' · ') || getCategoryInfo(summary.category).label;
    const title = summary.solved ? 'Puzzle Solved' : summary.revealed ? 'Solution Ready' : 'Puzzle Missed';
    this.completeCardEl.innerHTML = `
      <div class="puzzle-complete-head ${summary.solved ? 'solved' : 'failed'}">
        <h3>${title}</h3>
        <span class="puzzle-delta ${summary.ratingDelta >= 0 ? 'pos' : 'neg'}">${sign}${summary.ratingDelta} (${summary.newRating}${summary.provisional ? '?' : ''})</span>
      </div>
      <div class="puzzle-complete-meta">
        <span>${esc(themeLabel)}</span>
        <span>Attempts: ${summary.attempts}</span>
        <span>Time: ${fmtDuration(summary.timeMs)}</span>
      </div>
      <div class="puzzle-explanation">${esc(summary.explanation)}</div>
      <div class="puzzle-solution-line">Line: ${esc(summary.solutionSan.join(' '))}</div>
      <div class="puzzle-complete-actions">
        <button type="button" class="puzzle-ctrl-btn" id="pz-res-review"><span>Step Through</span></button>
        <button type="button" class="puzzle-ctrl-btn accent" id="pz-res-next"><span>Next Puzzle</span></button>
      </div>`;
    this.completeCardEl.classList.remove('hidden');
    this.completeCardEl.querySelector('#pz-res-review')!.addEventListener('click', () => this.handlers.onReviewSolution());
    this.completeCardEl.querySelector('#pz-res-next')!.addEventListener('click', () => this.handlers.onNext());
  }

  hideCompletion(): void {
    this.completeCardEl.classList.add('hidden');
  }

  dispose(): void {
    clearTimeout(this.feedbackTimer);
    clearTimeout(this.bannerTimer);
    this.dashboardEl.remove();
    this.hudEl.remove();
  }
}
