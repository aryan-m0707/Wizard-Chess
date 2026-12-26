"""Synthetic XR poses and common production preview interactions."""
MOCK = """() => {
  // Keep the Three.js XR manager, real renderer and real GLBs. Only supply
  // virtual browser interfaces and a synthetic camera above a flat table.
  window.XRWebGLBinding = undefined;
  window.XRWebGLLayer = class {
    constructor(session,gl,options){window.xrScale=options.framebufferScaleFactor}
    framebufferWidth = window.fitPreview ? innerWidth : 390;
    framebufferHeight = window.fitPreview ? innerHeight : 700;
    getViewport(){
      if(window.fitPreview){
        cam.aspect=this.framebufferWidth/this.framebufferHeight;
        cam.updateProjectionMatrix();
      }
      return {x:0,y:0,width:this.framebufferWidth,height:this.framebufferHeight}
    }
  };
  const gl = g.renderer.getContext();
  gl.makeXRCompatible = async()=>{};
  const cam = g.camera.clone();
  cam.aspect = 390/700; cam.fov = 52; cam.near=.015; cam.far=20;
  cam.position.set(0,.75,.88); cam.lookAt(0,0,0); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  const view = {transform:{matrix:cam.matrixWorld.elements,position:cam.position},projectionMatrix:cam.projectionMatrix.elements};
  window.shiftViewer = (x,scale=1) => {cam.position.set(x,.75*scale,.88*scale);cam.updateMatrixWorld()};
  const space = window.space = new EventTarget();
  const frame = {
    getViewerPose:()=>window.lost ? null : {views:[view],transform:view.transform},
    getHitTestResults:()=>[{getPose:()=>({transform:{matrix:cam.matrix.clone().identity().elements}})}],
    getPose:ray=>({transform:{matrix:ray}})
  };
  class Session extends EventTarget {
    environmentBlendMode = 'alpha-blend';
    visibilityState = 'visible';
    requestReferenceSpace = async()=>space;
    requestHitTestSource = async()=>{window.sourceCancelled=false;return {cancel(){window.sourceCancelled=true}}};
    updateRenderState(){}
    requestAnimationFrame(fn){return requestAnimationFrame(t=>fn(t,frame))}
    cancelAnimationFrame(id){cancelAnimationFrame(id)}
    async end(){this.dispatchEvent(new Event('end'))}
  }
  window.SpeechRecognition = class {
    start(){window.mockMic=this;queueMicrotask(()=>this.onstart())}
    abort(){window.mockMic=null;this.onend()}
    say(transcript){
      this.onresult({results:[Object.assign([{transcript,confidence:1}],{isFinal:true})]});
      window.mockMic=null; this.onend();
    }
  };
  window.deny = true;
  Object.defineProperty(navigator,'xr',{configurable:true,value:{
    isSessionSupported:async()=>true,
    requestSession:async(mode,opts)=>{
      if (window.deny) throw new DOMException('denied','NotAllowedError');
      if(mode!=='immersive-ar'||!opts.requiredFeatures.includes('hit-test')) throw Error('bad session');
      return window.session = new Session();
    }
  }});
  window.tap = (sq='e2', angle=0, width=.48) => {
    const ray = cam.matrix.clone().makeRotationX(-Math.PI/2);
    const x = (sq.charCodeAt(0)-100.5)*1.2*width/11.95, z=(4.5-Number(sq[1]))*1.2*width/11.95;
    ray.setPosition(x*Math.cos(angle)+z*Math.sin(angle),.6,z*Math.cos(angle)-x*Math.sin(angle));
    session.dispatchEvent(Object.assign(new Event('select'),{frame,inputSource:{targetRaySpace:ray.elements}}));
  };
}"""

def enter(page, place=True):
    page.bring_to_front()
    page.select_option('#viewing-mode','ar')
    page.locator('#ar-start').wait_for()
    assert page.is_hidden('#ar-elo')
    page.click('#ar-start')
    page.locator('.ar-hud strong:has-text("Tap to place")').wait_for()
    if place:
        page.evaluate('tap()')
        page.locator('.ar-hud footer').wait_for()
        # Real players see a rendered board before aiming the next ray.
        page.evaluate('()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))')

def leave(page):
    page.click('[data-action=exit]')
    page.wait_for_selector('.ar-hud',state='detached')
    assert page.evaluate('!g.arActive && !g.renderer.xr.isPresenting && !g.appEl.inert && !g.mainMenuOpen')
