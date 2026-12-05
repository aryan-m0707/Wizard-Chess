export interface FantasySliderOptions {
  label: string;
  min: number;
  max: number;
  step?: number;
  initial: number;
  formatValue?: (val: number) => string;
  onChange: (val: number) => void;
}

export interface FantasySliderInstance {
  setValue: (val: number, emit?: boolean) => void;
  getValue: () => number;
}

/**
 * Custom dark-fantasy horizontal slider matching the Elo track & diamond handle design.
 */
export function mountFantasySlider(
  container: HTMLElement,
  opts: FantasySliderOptions
): FantasySliderInstance {
  const step = opts.step ?? 1;
  const format = opts.formatValue ?? ((v: number) => `${Math.round(v)}%`);
  const clamp = (v: number) => {
    const stepped = Math.round(v / step) * step;
    return Math.max(opts.min, Math.min(opts.max, stepped));
  };

  let value = clamp(opts.initial);
  let dragging = false;

  container.innerHTML = `
    <div class="fslider">
      <div class="slider-meta">
        <span class="setting-label">${opts.label}</span>
        <span class="slider-value" data-fs-val></span>
      </div>
      <div class="elo-control-row fslider-row">
        <div
          class="elo-track-hit"
          role="slider"
          tabindex="0"
          aria-label="${opts.label}"
          aria-valuemin="${opts.min}"
          aria-valuemax="${opts.max}"
          aria-valuenow="${value}"
          data-fs-track
        >
          <div class="elo-track">
            <div class="elo-fill" data-fs-fill></div>
          </div>
          <div class="elo-thumb" data-fs-thumb>
            <span class="elo-thumb-diamond"></span>
          </div>
        </div>
      </div>
    </div>
  `;

  const valEl = container.querySelector('[data-fs-val]') as HTMLElement;
  const trackEl = container.querySelector('[data-fs-track]') as HTMLElement;
  const fillEl = container.querySelector('[data-fs-fill]') as HTMLElement;
  const thumbEl = container.querySelector('[data-fs-thumb]') as HTMLElement;

  const render = () => {
    const pct = ((value - opts.min) / Math.max(1, opts.max - opts.min)) * 100;
    valEl.textContent = format(value);
    fillEl.style.width = `${pct}%`;
    thumbEl.style.left = `${pct}%`;
    trackEl.setAttribute('aria-valuenow', String(value));
    trackEl.setAttribute('aria-valuetext', format(value));
  };

  const setValue = (nextRaw: number, emit = false) => {
    const next = clamp(nextRaw);
    const changed = next !== value;
    value = next;
    render();
    if (emit && changed) {
      opts.onChange(value);
    }
  };

  const updateFromClientX = (clientX: number) => {
    const rect = trackEl.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    setValue(opts.min + ratio * (opts.max - opts.min), true);
  };

  trackEl.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    dragging = true;
    trackEl.classList.add('is-dragging');
    trackEl.focus();
    trackEl.setPointerCapture?.(e.pointerId);
    updateFromClientX(e.clientX);
  });

  trackEl.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    updateFromClientX(e.clientX);
  });

  const endDrag = (e: PointerEvent) => {
    if (!dragging) return;
    dragging = false;
    trackEl.classList.remove('is-dragging');
    if (trackEl.hasPointerCapture?.(e.pointerId)) {
      trackEl.releasePointerCapture(e.pointerId);
    }
  };
  trackEl.addEventListener('pointerup', endDrag);
  trackEl.addEventListener('pointercancel', endDrag);

  trackEl.addEventListener('keydown', (e) => {
    let next: number | null = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') next = value + step * 5;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') next = value - step * 5;
    else if (e.key === 'Home') next = opts.min;
    else if (e.key === 'End') next = opts.max;
    if (next !== null) {
      e.preventDefault();
      setValue(next, true);
    }
  });

  render();
  return {
    setValue,
    getValue: () => value,
  };
}
