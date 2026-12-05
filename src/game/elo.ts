export const ELO_MIN = 400;
export const ELO_MAX = 3000;
export const ELO_STEP = 100;
export const ELO_DEFAULT = 1200;
export const STOCKFISH_MIN_UCI_ELO = 1320;
export const STOCKFISH_MAX_UCI_ELO = 3190;

export type RankTierId =
  | 'newbie'
  | 'beginner'
  | 'apprentice'
  | 'intermediate'
  | 'advanced'
  | 'expert'
  | 'master'
  | 'grandmaster'
  | 'archmage';

export interface EloRankInfo {
  id: RankTierId;
  name: string;
  minElo: number;
  maxElo: number;
  description: string;
  emblemSvg: string;
}

export const ELO_RANK_TIERS: EloRankInfo[] = [
  {
    id: 'newbie',
    name: 'Newbie',
    minElo: 400,
    maxElo: 700,
    description: 'Unrefined acolyte. Leaves pieces undefended and misses simple forks.',
    emblemSvg:
      '<svg viewBox="0 0 36 36" fill="none" aria-hidden="true"><circle cx="18" cy="18" r="12" stroke="currentColor" stroke-width="1.4" opacity="0.5"/><path d="M18 10v16M13 22h10" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><circle cx="18" cy="10" r="2" fill="currentColor"/></svg>',
  },
  {
    id: 'beginner',
    name: 'Beginner',
    minElo: 800,
    maxElo: 1000,
    description: 'Novice warder. Spots direct captures but falters under sustained pressure.',
    emblemSvg:
      '<svg viewBox="0 0 36 36" fill="none" aria-hidden="true"><path d="M18 5l10 6v14l-10 6-10-6V11l10-6Z" stroke="currentColor" stroke-width="1.4" opacity="0.65"/><path d="M18 11v14M13 18h10" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
  },
  {
    id: 'apprentice',
    name: 'Apprentice',
    minElo: 1100,
    maxElo: 1300,
    description: 'Cathedral initiate. Develops pieces soundly with occasional tactical slips.',
    emblemSvg:
      '<svg viewBox="0 0 36 36" fill="none" aria-hidden="true"><path d="M18 4l11 7v14l-11 7-11-7V11l11-7Z" stroke="currentColor" stroke-width="1.4"/><path d="M14 25h8l-1.5-9.5L18 11l-2.5 4.5L14 25Z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>',
  },
  {
    id: 'intermediate',
    name: 'Intermediate',
    minElo: 1400,
    maxElo: 1600,
    description: 'Seasoned duelist. Punishes hanging pieces and calculates clean combinations.',
    emblemSvg:
      '<svg viewBox="0 0 36 36" fill="none" aria-hidden="true"><path d="M18 4l12 8-4 15H10L6 12l12-8Z" stroke="currentColor" stroke-width="1.4"/><path d="M12 22l6-12 6 12H12Z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><circle cx="18" cy="18" r="1.8" fill="currentColor"/></svg>',
  },
  {
    id: 'advanced',
    name: 'Advanced',
    minElo: 1700,
    maxElo: 1900,
    description: 'Iron tactician. Controls key diagonals and defends King safety tightly.',
    emblemSvg:
      '<svg viewBox="0 0 36 36" fill="none" aria-hidden="true"><path d="M8 26l2-13 5 4 3-9 3 9 5-4 2 13H8Z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M7 29.5h22" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/><circle cx="18" cy="5.5" r="1.6" fill="currentColor"/></svg>',
  },
  {
    id: 'expert',
    name: 'Expert',
    minElo: 2000,
    maxElo: 2200,
    description: 'Sanctum strategist. Builds long-term positional squeezes and sharp sacrifices.',
    emblemSvg:
      '<svg viewBox="0 0 36 36" fill="none" aria-hidden="true"><circle cx="18" cy="18" r="13" stroke="currentColor" stroke-width="1.2" opacity="0.45"/><path d="M9 25l2-12 4.5 3.5L18 8l2.5 8.5L25 13l2 12H9Z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M18 4v3M7 18h3M26 18h3" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>',
  },
  {
    id: 'master',
    name: 'Master',
    minElo: 2300,
    maxElo: 2400,
    description: 'Royal commander. Ruthless endgame precision and deep tactical foresight.',
    emblemSvg:
      '<svg viewBox="0 0 36 36" fill="none" aria-hidden="true"><path d="M18 3l12 7v16l-12 7-12-7V10l12-7Z" stroke="currentColor" stroke-width="1.4"/><path d="M10 24l1.8-10.5L15.5 17 18 9.5 20.5 17l3.7-3.5L26 24H10Z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><circle cx="18" cy="6.5" r="1.4" fill="currentColor"/></svg>',
  },
  {
    id: 'grandmaster',
    name: 'Grandmaster',
    minElo: 2500,
    maxElo: 2700,
    description: 'High Sovereign. Relentless calculation; exploits the slightest tempo slip.',
    emblemSvg:
      '<svg viewBox="0 0 36 36" fill="none" aria-hidden="true"><path d="M18 2.5l13 7.5v16l-13 7.5-13-7.5V10l13-7.5Z" stroke="currentColor" stroke-width="1.35"/><path d="M9.5 24.5 11.5 13l4 3.5L18 8.5l2.5 8 4-3.5 2 11.5h-17Z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M12 27.5h12" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/><circle cx="18" cy="5.5" r="1.7" fill="currentColor"/></svg>',
  },
  {
    id: 'archmage',
    name: 'Archmage',
    minElo: 2800,
    maxElo: 3000,
    description: 'Supreme Arcane Intellect. Near-infallible Stockfish strength.',
    emblemSvg:
      '<svg viewBox="0 0 36 36" fill="none" aria-hidden="true"><circle cx="18" cy="18" r="14.5" stroke="currentColor" stroke-width="1.2" opacity="0.5"/><path d="M18 2l3.8 8.2L30 14l-8.2 3.8L18 26l-3.8-8.2L6 14l8.2-3.8L18 2Z" stroke="currentColor" stroke-width="1.45" stroke-linejoin="round"/><path d="M11 27.5h14M13.5 30.5h9" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/><circle cx="18" cy="14" r="2.2" fill="currentColor"/></svg>',
  },
];

export function clampElo(elo: number): number {
  const rounded = Math.round(elo / ELO_STEP) * ELO_STEP;
  return Math.max(ELO_MIN, Math.min(ELO_MAX, rounded));
}

export function getEloRankInfo(elo: number): EloRankInfo {
  const clamped = clampElo(elo);
  return (
    ELO_RANK_TIERS.find((t) => clamped >= t.minElo && clamped <= t.maxElo) ??
    ELO_RANK_TIERS[2]
  );
}

const RANK_BOUNDARY_ELOS = [400, 800, 1100, 1400, 1700, 2000, 2300, 2500, 2800, 3000];

export interface EloSliderInstance {
  setValue: (elo: number, emit?: boolean) => void;
  getValue: () => number;
}

/**
 * Mounts a custom dark-fantasy horizontal Elo difficulty slider into `container`.
 * No native `<input type="range">` element is used.
 */
export function mountEloSlider(
  container: HTMLElement,
  initialElo: number,
  onChange: (elo: number) => void
): EloSliderInstance {
  let currentElo = clampElo(initialElo);
  let dragging = false;

  container.innerHTML = `
    <div class="elo-widget">
      <div class="elo-header">
        <div class="elo-rank-badge">
          <span class="elo-emblem" data-elo-emblem></span>
          <div class="elo-rank-copy">
            <span class="elo-rank-name" data-elo-rank></span>
            <span class="elo-rank-note" data-elo-calib></span>
          </div>
        </div>
        <div class="elo-readout">
          <span class="elo-num" data-elo-num></span>
          <span class="elo-unit">Elo</span>
        </div>
      </div>

      <p class="elo-desc" data-elo-desc></p>

      <div class="elo-control-row">
        <button type="button" class="elo-step-btn" data-elo-dec aria-label="Decrease Elo by 100" title="-100 Elo">
          <svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M3.5 8h9" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>
        </button>

        <div
          class="elo-track-hit"
          role="slider"
          tabindex="0"
          aria-label="Adversary Rating"
          aria-valuemin="${ELO_MIN}"
          aria-valuemax="${ELO_MAX}"
          aria-valuenow="${currentElo}"
          aria-valuetext="${currentElo} Elo"
          data-elo-slider
        >
          <div class="elo-track">
            <div class="elo-fill" data-elo-fill></div>
            <div class="elo-ticks" data-elo-ticks></div>
          </div>
          <div class="elo-thumb" data-elo-thumb>
            <span class="elo-thumb-diamond"></span>
          </div>
        </div>

        <button type="button" class="elo-step-btn" data-elo-inc aria-label="Increase Elo by 100" title="+100 Elo">
          <svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M8 3.5v9M3.5 8h9" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>
        </button>
      </div>

      <div class="elo-scale-labels">
        <span>400 · Newbie</span>
        <span>1200 · Default</span>
        <span>3000 · Archmage</span>
      </div>
    </div>
  `;

  const emblemEl = container.querySelector('[data-elo-emblem]') as HTMLElement;
  const rankEl = container.querySelector('[data-elo-rank]') as HTMLElement;
  const calibEl = container.querySelector('[data-elo-calib]') as HTMLElement;
  const numEl = container.querySelector('[data-elo-num]') as HTMLElement;
  const descEl = container.querySelector('[data-elo-desc]') as HTMLElement;
  const sliderEl = container.querySelector('[data-elo-slider]') as HTMLElement;
  const fillEl = container.querySelector('[data-elo-fill]') as HTMLElement;
  const ticksEl = container.querySelector('[data-elo-ticks]') as HTMLElement;
  const thumbEl = container.querySelector('[data-elo-thumb]') as HTMLElement;
  const decBtn = container.querySelector('[data-elo-dec]') as HTMLButtonElement;
  const incBtn = container.querySelector('[data-elo-inc]') as HTMLButtonElement;

  // Render engraved tick notches along track
  ticksEl.innerHTML = RANK_BOUNDARY_ELOS.map((val) => {
    const pct = ((val - ELO_MIN) / (ELO_MAX - ELO_MIN)) * 100;
    return `<span class="elo-tick" style="left:${pct.toFixed(2)}%"></span>`;
  }).join('');

  const render = () => {
    const info = getEloRankInfo(currentElo);
    const pct = ((currentElo - ELO_MIN) / (ELO_MAX - ELO_MIN)) * 100;
    emblemEl.innerHTML = info.emblemSvg;
    emblemEl.setAttribute('data-tier', info.id);
    rankEl.textContent = info.name;
    calibEl.textContent =
      currentElo < STOCKFISH_MIN_UCI_ELO
        ? 'Estimated · Calibrated Tactical Limiter'
        : 'Stockfish 17.1 · UCI_Elo';
    numEl.textContent = String(currentElo);
    descEl.textContent = info.description;
    fillEl.style.width = `${pct}%`;
    thumbEl.style.left = `${pct}%`;
    sliderEl.setAttribute('aria-valuenow', String(currentElo));
    sliderEl.setAttribute('aria-valuetext', `${currentElo} Elo, ${info.name}`);
    decBtn.disabled = currentElo <= ELO_MIN;
    incBtn.disabled = currentElo >= ELO_MAX;
  };

  const setValue = (elo: number, emit = false) => {
    const next = clampElo(elo);
    if (next === currentElo && !emit) {
      render();
      return;
    }
    const changed = next !== currentElo;
    currentElo = next;
    render();
    if (emit && changed) {
      onChange(currentElo);
    }
  };

  const updateFromClientX = (clientX: number) => {
    const rect = sliderEl.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const raw = ELO_MIN + ratio * (ELO_MAX - ELO_MIN);
    setValue(raw, true);
  };

  sliderEl.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    dragging = true;
    sliderEl.classList.add('is-dragging');
    sliderEl.focus();
    sliderEl.setPointerCapture?.(e.pointerId);
    updateFromClientX(e.clientX);
  });

  sliderEl.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    updateFromClientX(e.clientX);
  });

  const stopDrag = (e: PointerEvent) => {
    if (!dragging) return;
    dragging = false;
    sliderEl.classList.remove('is-dragging');
    if (sliderEl.hasPointerCapture?.(e.pointerId)) {
      sliderEl.releasePointerCapture(e.pointerId);
    }
  };
  sliderEl.addEventListener('pointerup', stopDrag);
  sliderEl.addEventListener('pointercancel', stopDrag);

  sliderEl.addEventListener('keydown', (e) => {
    let next: number | null = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') next = currentElo + ELO_STEP;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') next = currentElo - ELO_STEP;
    else if (e.key === 'PageUp') next = currentElo + ELO_STEP * 3;
    else if (e.key === 'PageDown') next = currentElo - ELO_STEP * 3;
    else if (e.key === 'Home') next = ELO_MIN;
    else if (e.key === 'End') next = ELO_MAX;
    if (next !== null) {
      e.preventDefault();
      setValue(next, true);
    }
  });

  decBtn.addEventListener('click', () => setValue(currentElo - ELO_STEP, true));
  incBtn.addEventListener('click', () => setValue(currentElo + ELO_STEP, true));

  render();
  return {
    setValue,
    getValue: () => currentElo,
  };
}
