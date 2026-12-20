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
    b.close()
    print("Room creation, signed seats, full room, invalid session, disconnect and rejoin passed.")
