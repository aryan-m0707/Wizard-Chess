import { CommandSession, hints, positionKey } from '../voice/session';
import { browserSpeech, type Capture } from '../voice/speech';
import type { TableScene } from './scene';

export function voiceControl(table: TableScene, hud: HTMLElement, allowed: () => boolean,
  refresh: () => void, signal: AbortSignal) {
  const button = hud.querySelector<HTMLButtonElement>('[data-action=mic]')!;
  const feedback = hud.querySelector<HTMLElement>('.ar-speech')!;
  const provider = browserSpeech();
  let commands = new CommandSession();
  let enabled = false, sequence = 0, clarifying = false;
  let mic: Capture | undefined, timer: number | undefined;
  const position = () => ({chess: table.match.chess, matchId: 'table', revision: table.match.revision,
    canMove: enabled && allowed()});
  function label(text: string) {
    button.textContent = text;
    button.setAttribute('aria-pressed', String(enabled));
  }
  function pause() {
    window.clearTimeout(timer);
    timer = undefined;
    mic?.abort();
    mic = undefined;
    table.battle.audio.setMicrophoneActive(false);
    commands = new CommandSession();
    clarifying = false;
    label(!provider.supported ? 'No mic' : enabled ? 'Mic paused' : 'Mic off');
    feedback.textContent = '';
  }
  function listen() {
    timer = undefined;
    if (!enabled || !allowed() || signal.aborted) return;
    const key = positionKey(position());
    label('Starting mic…');
    try {
      mic = provider.listen({lang:'en-IN', local:false, handsFree:true, hints:hints(table.match.chess),
        clarifying: () => clarifying}, () => {
        label('Listening · Stop');
        table.battle.audio.setMicrophoneActive(true);
      }, outcome => {
        mic = undefined;
        table.battle.audio.setMicrophoneActive(false);
        label('Mic on');
        if ('error' in outcome) {
          if (!['no-speech','phrases-not-supported','multiple'].includes(outcome.error)) {
            enabled = false;
            pause();
            feedback.textContent = 'Voice unavailable · tap to move';
            return;
          }
        } else {
          const result = commands.receive(position(), {sequence: ++sequence, position:key,
            text:outcome.final[0], alternatives:outcome.final.slice(1), uncertain:outcome.uncertain});
          if ('move' in result) {
            table.changed(table.match.submit(result.move));
            refresh();
          } else if (result.kind === 'ambiguous') {
            clarifying = true;
            feedback.textContent = 'Say option number · ' + result.candidates.map((m,i) => (i+1)+' '+m.san).join(' · ');
          } else if (['cancelled','expired'].includes(result.kind)) {
            clarifying = false;
            feedback.textContent = 'Say a new move';
          } else if (!clarifying) feedback.textContent = 'Try again · e.g. Knight F3';
        }
        sync();
      });
    } catch {
      enabled = false;
      pause();
      feedback.textContent = 'Mic unavailable · tap to move';
    }
  }
  function sync() {
    if (!enabled) return;
    if (!allowed()) pause();
    else if (!mic && timer === undefined) timer = window.setTimeout(listen, 400);
  }
  button.disabled = !provider.supported;
  pause();
  button.addEventListener('click', () => {
    enabled = !enabled;
    if (!enabled || !allowed()) pause();
    else listen();
  }, {signal});
  signal.addEventListener('abort', () => { enabled = false; pause(); provider.dispose?.(); }, {once:true});
  return sync;
}
