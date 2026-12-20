from phase5 import open_game,start,sync_playwright
from phase5b import BENCH
from pathlib import Path
import sys,json
out=Path('phase-6')/sys.argv[1]
out.mkdir(parents=True,exist_ok=True)
with sync_playwright() as p:
 b=p.chromium.launch(channel='msedge',headless=True)
 page,errors=open_game(b)
 ev=page.evaluate
 click=page.click
 def shot(label):
  page.wait_for_timeout(440)
  page.screenshot(path=out/(label+'.jpg'),quality=88)
  assert ev('document.documentElement.scrollWidth<=innerWidth')
 shot('menu')
 click('#btn-menu-play')
 shot('setup')
 click('#btn-cancel-new-match')
 ev("g.setGraphicsQuality('high')")
 page.wait_for_function('!g.pendingTier')
 results={}
 for hall in ['B','A','C','legacy']:
  start(page,hall)
  results[hall]=ev(BENCH,['idle',1500])
  if hall=='B': shot('board')
  def drag(y,end):
   page.mouse.move(132,y)
   page.mouse.down()
   page.mouse.move(132,end,steps=9)
   page.mouse.up()
   page.wait_for_timeout(1300)
  ys=[ev('g.camera.position.y')]
  drag(260,320)
  ys.append(ev('g.camera.position.y'))
  drag(320,260)
  ys.append(ev('g.camera.position.y'))
  assert ys[1]>ys[0] and ys[2]<ys[1], (hall,ys)
  results[hall]['elevations']=ys
  print(hall,ys,flush=True)
  if sys.argv[1]=='before':
   ev("""()=>{g.camera.position.set(5,5,17);g.controls.target.set(0,5,0);g.controls.update()}""")
   page.wait_for_timeout(300)
   page.locator('canvas').first.evaluate("""c=>{window.photo=c;window.data=new Promise(r=>requestAnimationFrame(()=>r(c.toDataURL('image/webp',.9).split(',')[1]))) }""")
   import base64
   (out/(hall+'.webp')).write_bytes(base64.b64decode(ev('window.data')))
 (out/'benchmark.json').write_text(json.dumps(results,indent=2)+'\n')
 assert not errors,errors[:1]
 b.close()
