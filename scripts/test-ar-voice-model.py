"""Launch against scripts/preview-ar.mjs on 4185 after npm run build."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

bundle = next(Path('dist/assets').glob('vosk-*.js')).name
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'))
    page = browser.new_page()
    page.route('**/probe.html', lambda route: route.fulfill(
        content_type='text/html', body='<html><body>Voice model probe</body></html>'))
    page.goto('http://127.0.0.1:4185/probe.html')
    result = page.evaluate("""async path=>{
      const {loadVosk}=await import('/assets/'+path);
      const model=await loadVosk(p=>{window.progress=p});
      const result={supported:model.supported,progress:window.progress};
      const ctx=new AudioContext()
      await ctx.resume()
      const track=ctx.createMediaStreamDestination().stream.getAudioTracks()[0]
      let calls=0
      navigator.mediaDevices.getUserMedia=async()=>{calls++; return new MediaStream([track])}
      const listen=()=>new Promise((resolve,reject)=>{
        const cap=model.listen({handsFree:true,clarifying:()=>false},()=>resolve(cap),reject)
      })
      const first=await listen()
      first.pause()
      if(track.enabled) throw Error('mic not gated')
      const again=await listen()
      if(calls!==1 || !track.enabled) throw Error('mic reopened')
      again.abort()
      model.dispose()
      if(track.readyState!=='ended') throw Error('mic not stopped')
      await ctx.close()
      return result;
    }""", bundle)
    assert result == {'supported':True,'progress':100}, result
    browser.close()
    print('Actual bundled on-device voice model loaded; no microphone captured.')
