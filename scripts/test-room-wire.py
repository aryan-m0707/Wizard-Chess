"""Exercise the actual local Worker using independent browser origins and sessions."""
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    b = p.chromium.launch(channel="msedge", headless=True)
    def guest():
        page = b.new_page()
        page.route("**/favicon.ico",lambda r:r.fulfill(status=204))
        page.set_default_timeout(7000)
        page.goto("http://127.0.0.1:4185/assets/halls/B.webp")
        page.evaluate("""async ()=>{
          window.token=await (await fetch('http://127.0.0.1:8787/guest',{method:'POST'})).text()
          window.connect=(path,auth=token)=>{
            window.state=null
            window.ws=new WebSocket('ws://127.0.0.1:8787/'+path,['chess',auth])
            ws.onmessage=e=>window.state=JSON.parse(e.data)
          }
          window.send=msg=>ws.send(JSON.stringify({round:0,...msg}))
        }""")
        return page
    a,c,d = guest(),guest(),guest()
    d.evaluate("connect('ABCDEFGHJKLM')")
    d.wait_for_function("state?.fatal?.includes('expired')")
    a.evaluate("connect('create?clock=300%2B0&color=w&hall=B')")
    a.wait_for_function('state?.code')
    code = a.evaluate("state.code")
    a.evaluate("send({type:'name',name:'White'})")
    c.evaluate("code=>connect(code)",code)
    c.wait_for_function("state?.side==='b'")
    a.wait_for_function('state.players.b?.connected')
    d.evaluate("code=>connect(code)",code)
    d.wait_for_function("state?.fatal?.includes('taken')")
    d.evaluate("code=>connect(code,'invalid')",code)
    d.wait_for_function("state?.fatal?.includes('session')")
    c.evaluate("ws.close()")
    a.wait_for_function('!state.players.b.connected')
    c.evaluate("code=>connect(code)",code)
    c.wait_for_function("state?.side==='b'")
    c.evaluate("send({type:'name',name:'Black'})")
    for page in (a,c):
        page.evaluate("send({type:'ready',ready:true})")
    for page in (a,c):
        page.wait_for_function("state.phase==='loading'")
        page.evaluate("send({type:'loaded',round:1})")
    a.wait_for_function("state.phase==='play'")
    a.evaluate("send({type:'move',round:1,ply:0,uci:'e2e4'})")
    for page in (a,c):
        page.wait_for_function("state.moves?.length===1")
    assert a.evaluate("[state.ms,state.since,state.fen]")==c.evaluate("[state.ms,state.since,state.fen]")
    a.evaluate("send({type:'move',round:1,ply:0,uci:'e2e4'})")
    a.wait_for_function("state.error==='Stale move.'")
    c.evaluate("send({type:'resign',round:1})")
    a.wait_for_function("state.result?.winner==='w'")
    for round_no,line in enumerate([
        'f2f3 e7e5 g2g4 d8h4',
        'e2e4 a7a6 e4e5 d7d5 e5d6',
        'e2e4 e7e5 g1f3 b8c6 f1e2 g8f6 e1g1',
        'a2a4 h7h5 a4a5 h5h4 a5a6 h4h3 a6b7 h3g2 b7a8q',
        'g1f3 g8f6 f3g1 f6g8 g1f3 g8f6 f3g1 f6g8'
    ],2):
        for page in (a,c):
            page.wait_for_function("state.phase==='ended'")
            page.evaluate("send({type:'rematch',ready:true,round:state.round})")
        for page in (a,c):
            page.wait_for_function("state.phase==='loading'")
            page.evaluate("send({type:'loaded',round:state.round})")
        for page in (a,c):
            page.wait_for_function("state.phase==='play'")
        white,black=(a,c) if round_no%2 else (c,a)
        for n,uci in enumerate(line.split()):
            (white,black)[n%2].evaluate("uci=>send({type:'move',round:state.round,ply:state.moves.length,uci})",uci)
            for page in (a,c):
                page.wait_for_function("n=>state.moves?.length===n",arg=n+1)
            assert a.evaluate('state.fen')==c.evaluate('state.fen')
        if round_no in (2,6):
            assert a.evaluate('state.result.reason')==('checkmate' if round_no==2 else 'draw')
        else:
            c.evaluate("send({type:'resign',round:state.round})")
    b.close()
    print("Two-seat checkmate, en passant, castle, promotion, repetition and rematches passed.")
    print("Room creation, signed seats, full room, invalid session, disconnect and rejoin passed.")
