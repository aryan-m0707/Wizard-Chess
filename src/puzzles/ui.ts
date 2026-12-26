import { DIFFICULTY_OPTIONS, PUZZLE_CATEGORIES, formatThemeLabel, getCategoryInfo } from './catalog';
import { getAccuracy, getAverageSolveMs, isProvisional } from './progression';
import type {
  PuzzleCategory,
  PuzzleCompletionSummary,
  PuzzleDifficulty,
  PuzzleManifest,
  PuzzleProgressState,
  TrainingPreset,
} from './types';
import './puzzles.css';

export interface ArenaOption {
  id: string;
  label: string;
}

export interface PuzzleUIHandlers {
  onCloseDashboard(): void;
  onStartPuzzle(category: PuzzleCategory, difficulty: PuzzleDifficulty): void;
  onQuickPuzzle(): void;
  onStartAR():void;
  onContinueTraining(): void;
  onPrefChange(partial: Partial<PuzzleProgressState['prefs']>): void;
  onHint(): void;
  onRetry(): void;
  onSkip(): void;
  onSolution(): void;
  onNext(): void;
  onReviewSolution(): void;
  onOpenDashboard(): void;
  onExitToMenu(): void;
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
        <span class="puzzle-side-dot w" id="pz-side-dot" aria-hidden="true"></span>
        <span class="puzzle-objective-text" id="pz-objective">Loading puzzle…</span>
        <span class="puzzle-meta-line" id="pz-meta"></span>
        <span class="puzzle-pips" id="pz-pips" aria-label="Move progress"></span>
      </div>
      <div class="puzzle-manhwa-banner" id="pz-manhwa-banner" aria-hidden="true"></div>
      <div class="puzzle-complete-card hidden" id="pz-complete-card" role="region" aria-label="Puzzle result"></div>
      <div class="puzzle-bottom-bar">
        <div class="puzzle-feedback" id="pz-feedback" role="status" aria-live="polite"></div>
        <div class="puzzle-controls-row" role="toolbar" aria-label="Puzzle controls">
          <button type="button" class="puzzle-ctrl-btn" id="pz-btn-hint" title="Hint (H)">Hint</button>
          <button type="button" class="puzzle-ctrl-btn" id="pz-btn-retry" title="Retry (R)">Retry</button>
          <button type="button" class="puzzle-ctrl-btn" id="pz-btn-solution" title="Show solution">Solution</button>
          <button type="button" class="puzzle-ctrl-btn" id="pz-btn-skip" title="Skip puzzle">Skip</button>
          <button type="button" class="puzzle-ctrl-btn accent" id="pz-btn-next" title="Next puzzle (N)">Next</button>
          <button type="button" class="puzzle-ctrl-btn" id="pz-btn-dash" title="Puzzle Dashboard">Topics</button>
          <button type="button" class="puzzle-ctrl-btn" id="pz-btn-menu" title="Main Menu">Menu</button>
        </div>
      </div>`;

    root.append(this.dashboardEl, this.hudEl);
    this.completeCardEl = this.hudEl.querySelector('#pz-complete-card')!;
    this.feedbackEl = this.hudEl.querySelector('#pz-feedback')!;
    this.manhwaBannerEl = this.hudEl.querySelector('#pz-manhwa-banner')!;

    this.hudEl.querySelector('#pz-btn-hint')!.addEventListener('click', () => this.handlers.onHint());
    this.hudEl.querySelector('#pz-btn-retry')!.addEventListener('click', () => this.handlers.onRetry());
    this.hudEl.querySelector('#pz-btn-solution')!.addEventListener('click', () => this.handlers.onSolution());
    this.hudEl.querySelector('#pz-btn-skip')!.addEventListener('click', () => this.handlers.onSkip());
    this.hudEl.querySelector('#pz-btn-next')!.addEventListener('click', () => this.handlers.onNext());
    this.hudEl.querySelector('#pz-btn-dash')!.addEventListener('click', () => this.handlers.onOpenDashboard());
    this.hudEl.querySelector('#pz-btn-menu')!.addEventListener('click', () => this.handlers.onExitToMenu());
  }

  renderDashboard(progress: PuzzleProgressState, manifest?: PuzzleManifest): void {
    const prov = isProvisional(progress);
    const acc = getAccuracy(progress);
    const avgMs = getAverageSolveMs(progress);
    const selectedCat = progress.prefs.category;
    const selectedDiff = progress.prefs.difficulty;
    const totalCount = manifest?.totalPuzzles ?? 0;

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

    const catCards = PUZZLE_CATEGORIES.map((c) => {
      const catStat = c.id === 'mixed' ? undefined : progress.byCategory[c.id];
      const statLabel = c.id === 'mixed'
        ? (totalCount ? `${(totalCount / 1000).toFixed(1)}k` : 'All')
        : catStat && catStat.attempted > 0
          ? `${catStat.solved}/${catStat.attempted}`
          : '1,800';
      return `
        <button type="button" class="puzzle-cat-card" data-pz-cat="${c.id}" aria-pressed="${selectedCat === c.id}">
          <div class="puzzle-cat-top">
            <svg viewBox="0 0 24 24" aria-hidden="true">${c.icon}</svg>
            <span class="puzzle-cat-stat">${statLabel}</span>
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
            <p class="puzzle-subtitle">${totalCount ? `${totalCount.toLocaleString()} validated puzzles` : 'Loading puzzle catalog…'} · Independent of match clocks &amp; Elo</p>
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
            <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 4l6 6-6 6"/></svg>
          </button>
          <button type="button" class="puzzle-cta-btn" id="pz-quick-btn">
            <div>
              <strong>Quick Puzzle</strong>
              <small>Instant mixed tactic near ${progress.rating}</small>
            </div>
            <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><path d="M11 2 4 11h5l-1 7 7-9h-5l1-7Z"/></svg>
          </button>
          <div class="puzzle-ar-select">
            <button type="button" class="puzzle-cta-btn" id="pz-ar-btn"><div><strong>Play in AR</strong><small>Train on a spatial board</small></div></button>
            <label class="puzzle-inline-select"><span>AR category</span>
              <select id="pz-ar-category">${PUZZLE_CATEGORIES.map(c=>`<option value="${c.id}" ${c.id===selectedCat?'selected':''}>${esc(c.label)}</option>`).join('')}</select>
            </label>
          </div>
          <div class="puzzle-difficulty-group">
            <span class="puzzle-field-label">Difficulty band</span>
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
                  <span class="puzzle-field-label">Preset</span>
                  <div class="puzzle-seg-row" style="margin-top:5px">${presetButtons}</div>
                </div>
                <label class="puzzle-inline-select">
                  <span>Visual mode</span>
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

            <div class="puzzle-panel-box">
              <h3 class="puzzle-section-title">Recent Activity</h3>
              <div class="puzzle-activity-list">${activityRows}</div>
            </div>
          </aside>
        </div>

        <footer class="puzzle-attribution">
          <span>Dataset: Lichess Puzzle Database (CC0 1.0 Public Domain) · Lazy-loaded &amp; cached offline</span>
          <span>Range: ${manifest ? `${manifest.ratingRange[0]}–${manifest.ratingRange[1]}` : '400–3000+'}</span>
        </footer>
      </div>`;

    this.dashboardEl.querySelector('#pz-dash-close')!.addEventListener('click', () => this.handlers.onCloseDashboard());
    this.dashboardEl.querySelector('#pz-continue-btn')!.addEventListener('click', () => this.handlers.onContinueTraining());
    this.dashboardEl.querySelector('#pz-ar-btn')!.addEventListener('click',()=>this.handlers.onStartAR());
    this.dashboardEl.querySelector<HTMLSelectElement>('#pz-ar-category')!.addEventListener('change', e=>
      this.handlers.onPrefChange({category:(e.currentTarget as HTMLSelectElement).value as PuzzleCategory}));
    this.dashboardEl.querySelector('#pz-quick-btn')!.addEventListener('click', () => this.handlers.onQuickPuzzle());

    this.dashboardEl.querySelectorAll<HTMLButtonElement>('[data-pz-diff]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const diff = btn.dataset.pzDiff as PuzzleDifficulty;
        this.handlers.onPrefChange({ difficulty: diff });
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
      const val = (e.currentTarget as HTMLSelectElement).value as 'classic' | 'manhwa';
      this.handlers.onPrefChange({ visualStyle: val });
    });

    this.dashboardEl.querySelector<HTMLSelectElement>('#pz-arena-select')!.addEventListener('change', (e) => {
      const val = (e.currentTarget as HTMLSelectElement).value;
      this.handlers.onPrefChange({ arenaId: val });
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
    step: number;
    totalSteps: number;
    finished?: boolean;
  }): void {
    const dot = this.hudEl.querySelector('#pz-side-dot')!;
    dot.className = `puzzle-side-dot ${info.playerColor}`;
    this.hudEl.querySelector('#pz-objective')!.textContent =
      `${info.objective} · ${info.playerColor === 'w' ? 'White' : 'Black'} to move`;
    this.hudEl.querySelector('#pz-meta')!.textContent =
      `${getCategoryInfo(info.category).label} · ${info.rating}`;
    const pipsEl = this.hudEl.querySelector('#pz-pips')!;
    pipsEl.innerHTML = Array.from({ length: info.totalSteps }, (_, idx) => {
      const cls = info.finished || idx < info.step ? 'done' : idx === info.step ? 'current' : '';
      return `<span class="puzzle-pip ${cls}" aria-hidden="true"></span>`;
    }).join('');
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
    const title = summary.solved ? 'Puzzle Solved' : summary.revealed ? 'Solution Revealed' : 'Puzzle Missed';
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
        <button type="button" class="puzzle-ctrl-btn" id="pz-res-review">Review Solution</button>
        <button type="button" class="puzzle-ctrl-btn accent" id="pz-res-next">Next Puzzle</button>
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
