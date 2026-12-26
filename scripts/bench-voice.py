"""Replay local mono speech WAVs through Vosk and the voice panel on a Vite dev server.

python scripts/bench-voice.py DIRECTORY http://127.0.0.1:5173
DIRECTORY contains 0.wav, 1.wav, ... and cases.json with rows
[spoken phrase, expected SAN or "" for noncommands, setup SAN sequence or FEN].
Only generated MediaStreams are used. No microphone or cloud service.

To synthesize fixtures locally in a NEW directory with test-only piper-tts:
python scripts/bench-voice.py DIRECTORY --synthesize MODEL.onnx opening
Repeat with a different directory for variation. Use --broad after the
server URL to compare the original broader grammar.
"""
import base64
import json
import statistics
import sys
import wave
from pathlib import Path
from playwright.sync_api import sync_playwright

SETUP = """async () => {
  const html = await (await fetch('/')).text()
  document.body.replaceChildren(new DOMParser().parseFromString(html,'text/html').body)
  const { Chess } = await import('/node_modules/chess.js/dist/esm/chess.js')
  const { VoicePanel } = await import('/src/voice/panel.ts')
  const ctx = new AudioContext({sampleRate:16000})
  await ctx.resume()
  let chess, played, start, elapsed, audio, heard, stats
  const panel = new VoicePanel({
    settings: () => ({voiceWake:false, voiceConfirm:false}),
    silence: () => {},
    position: () => ({chess,matchId:'trial',revision:0,canMove:true}),
    play: move => {
      played = chess.move(move.san).san
      elapsed = performance.now() - start
    }
  })
  navigator.mediaDevices.getUserMedia = async () => {
    const destination = ctx.createMediaStreamDestination()
    audio.connect(destination)
    return destination.stream
  }
  chess = new Chess()
  panel.toggle()
  const cold=performance.now()
  await panel.switchEngine(false)
  console.log('modelMs',performance.now()-cold)
  if (!panel.offline) throw Error('Vosk unavailable')
  const handle = panel.handle.bind(panel)
  panel.handle = (key, result) => {
    stats = {...panel.capture?.stats}
    heard = result
    return handle(key, result)
  }
  const sleep = ms => new Promise(r=>setTimeout(r,ms))
  window.trial = async ([data,setup]) => {
    chess = setup.includes('/') ? new Chess(setup) : new Chess()
    if (!setup.includes('/')) for (const san of setup.split(' ').filter(Boolean)) chess.move(san)
    played = elapsed = heard = stats = null
    audio = ctx.createBufferSource()
    audio.buffer = await ctx.decodeAudioData(Uint8Array.from(atob(data), c=>c.charCodeAt(0)).buffer)
    panel.resume()
    document.querySelector('#voice-auto').click()
    const requested=performance.now()
    const timeout = performance.now()+12000
    while (!document.querySelector('#voice-panel[data-listening]')) {
      if(performance.now()>timeout) throw Error(document.querySelector('#voice-status').textContent)
      await sleep(10)
    }
    start = performance.now()
    audio.start()
    const duration = audio.buffer.duration * 1000
    while (!played && !panel.pending && performance.now()-start < duration+1800) await sleep(20)
    const samples=audio.buffer.getChannelData(0)
    let tail=samples.length-1
    while(tail && Math.abs(samples[tail])<.012) tail--
    const result = {played, elapsed, duration, heard, stats, mic:start-requested, speechEnd:1000*tail/16000,
      confirm:panel.pending?.move?.san, choice:!!panel.pending && !panel.pending.move}
    panel.reset()
    audio.disconnect()
    return result
  }
}"""


def report(rows):
    moves = [r for r in rows if r['expected']]
    times = [r['elapsed'] for r in moves if r['played'] == r['expected']]
    tail = [r['elapsed'] - r['duration'] for r in moves if r['played'] == r['expected']]
    end = [r['elapsed'] - r['speechEnd'] for r in moves if r['played'] == r['expected']]
    for label, values in [('estimated speech end to move',end), ('mic ready',[r['mic'] for r in rows]),
                          ('endpoint to decoder final',[r['heard']['decodeMs'] for r in rows if (r['heard'] or {}).get('decodeMs') is not None])]:
        if values:
            print(label, 'n',len(values),'median ms',round(statistics.median(values)), 'P95 ms',round(sorted(values)[-1-len(values)//20]))
    print('Commands', len(moves), 'correct first attempt', len(times),
          'repeated', sum('repeat' in r for r in moves),
          'clarifications', sum(r['choice'] for r in moves),
          'correct previews', sum(r.get('confirm') == r['expected'] for r in moves),
          'incorrect auto', sum(bool(r['played']) and r['played'] != r['expected'] for r in rows),
          'noncommands', len(rows)-len(moves),
          'median audio start to move ms', round(statistics.median(times)) if times else None,
          'median audio end to move ms', round(statistics.median(tail)) if tail else None)


if __name__ == '__main__':
    folder = Path(sys.argv[1])
    if sys.argv[2] == '--synthesize':
        from piper_tts import PiperVoice
        voice = PiperVoice.load(sys.argv[3])
        fixtures = Path(__file__).with_name('voice-audio-cases.json')
        cases = json.loads(fixtures.read_text(encoding='utf8'))[sys.argv[4]]
        folder.mkdir(parents=True, exist_ok=False)
        (folder/'cases.json').write_text(json.dumps(cases), encoding='utf8')
        for i, (phrase, _, _) in enumerate(cases):
            with wave.open(str(folder/f'{i}.wav'), 'wb') as output:
                voice.synthesize_wav(phrase, output)
        sys.exit()
    cases = json.loads((folder/'cases.json').read_text(encoding='utf8'))
    rows = []
    with sync_playwright() as p:
        browser = p.chromium.launch(channel='msedge',args=['--autoplay-policy=no-user-gesture-required'])
        page = browser.new_page()
        page.goto(sys.argv[2] + '/voice/NOTICE.txt')
        if '--broad' in sys.argv:
            # Test-only swap. Production always uses the restricted grammar.
            def broad(route):
                res = route.fetch()
                original = '[...restricted, ...hints]'
                assert original in res.text()
                route.fulfill(response=res, body=res.text().replace(original, '[...vocabulary, ...hints]'))
            page.route('**/src/voice/vosk.ts*', broad)
        page.on('console',lambda m:print(m.text) if 'modelMs' in m.text else None)
        page.evaluate(SETUP)
        for i, (phrase, expected, setup) in enumerate(cases):
            data = base64.b64encode((folder/f'{i}.wav').read_bytes()).decode()
            result = page.evaluate('args=>trial(args)', [data, setup])
            if '--once' not in sys.argv and expected and not (result['played'] or result.get('confirm') or result['choice']):
                result['repeat'] = page.evaluate('args=>trial(args)', [data, setup])
            rows.append(dict(phrase=phrase, expected=expected, **result))
            print(json.dumps(rows[-1]), flush=True)
        browser.close()
    report(rows)
