"""Vite dev on 5173. Run the real game controller's Stockfish worker without a renderer."""
import os
from playwright.sync_api import sync_playwright

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'))
    page=browser.new_page()
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.goto('http://127.0.0.1:5173/voice/NOTICE.txt')
    page.on('console',lambda m:print(m.text,flush=True) if m.type=='log' else None)
    page.evaluate("""async()=>{
      const {Chess}=await import('/node_modules/chess.js/dist/esm/chess.js')
      const {StockfishEngineController}=await import('/src/game/ai.ts')
      const engine=new StockfishEngineController()
      const assert=(ok,msg)=>{if(!ok)throw Error(msg)}
      for(const elo of [600,1400,2200]){
        const chess=new Chess(), times=[]
        let captures=0
        assert(await engine.ensureReady(),'startup')
        engine.notifyNewGame()
        const interrupted=engine.chooseMove(chess,elo)
        await Promise.resolve()
        engine.cancelSearch()
        assert(await interrupted===null,'uncancelled')
        while(!chess.isGameOver() && times.length<20){
          const reply=await engine.chooseMove(chess,elo)
          assert(reply?.source==='stockfish','unexpected fallback '+elo+' ply '+times.length+' '+chess.fen())
          if(chess.move(reply).captured)captures++
          times.push(engine.lastSearchMs)
        }
        assert(times.length===20 || chess.isGameOver(),'short run')
        console.log(JSON.stringify({elo,plies:times.length,captures,medianMs:times.sort((a,b)=>a-b)[Math.floor(times.length/2)]}))
        engine.dispose()
      }
      const promotion=new Chess('8/1P6/8/8/8/1q6/2k5/K7 w - - 0 1')
      const reply=await engine.chooseMove(promotion,2000)
      assert(reply?.source==='stockfish' && promotion.move(reply).promotion,'missing promotion')
      engine.dispose()
      const worker=window.Worker
      window.Worker=class extends worker{
        postMessage(command,...args){
          if(!String(command).startsWith('go '))super.postMessage(command,...args)
        }
      }
      assert((await engine.chooseMove(new Chess(),600))?.source==='fallback' && engine.getStatus()==='error','silent worker')
      engine.dispose()
      window.Worker=worker
      assert((await engine.chooseMove(new Chess(),600))?.source==='stockfish','restart')
      engine.dispose()
      console.log('promotion, silent search, termination and restart passed')
    }""")
    assert not errors,errors
    browser.close()
