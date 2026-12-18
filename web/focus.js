// Loaded only in the controlled viewer. Never reveal the page around a player.
(() => {
  const android = window.orbitaNativeFocus;
  const token = location.hash.match(/^#orbita-focus-([a-f0-9-]+)$/)?.[1];
  if (!android && !token) return;
  if (window.orbitaFocusStarted) return;
  window.orbitaFocusStarted = true;
  const style = document.createElement('style');
  style.textContent = [
    'html {background:black!important;overflow:hidden!important}',
    'html body, html body * {visibility:hidden!important;pointer-events:none!important}',
    'html body video[data-orbita-focus] {visibility:visible!important;pointer-events:auto!important;position:fixed!important;',
    'inset:0!important;width:100vw!important;height:100dvh!important;object-fit:contain!important;max-width:none!important;',
    'max-height:none!important;z-index:2147483645!important;transform:none!important;background:black!important}',
    'html body [data-orbita-parent] {transform:none!important;filter:none!important;contain:none!important;overflow:visible!important;clip-path:none!important;opacity:1!important}',
    'html body [data-orbita-exit] {visibility:visible!important;pointer-events:auto!important;position:fixed!important;right:14px!important;',
    'top:14px!important;z-index:2147483647!important;color:white!important;background:#171522!important;border-radius:25px!important;padding:12px!important}'
  ].join('');
  document.documentElement.append(style);
  const initial = location.origin + location.pathname + location.search;
  const isPost = /^\/(?:watch|reels?|shorts|p|tv|videos?|share|t|embed|live)\b/.test(location.pathname) ||
    /\/(?:videos?|reel)\//.test(location.pathname) || (location.hostname.endsWith('vimeo.com') && /^\/\d+/.test(location.pathname));
  let video, masked = false, done = false, timer, deadline = Date.now() + 14000;
  const report = (event, time = 0) => {
    if (android) window.orbitaFocusResult = {event,time};
    else chrome.runtime.sendMessage({focus:event,token,time}).catch(()=>{});
  };
  function finish(event) {
    if (done) return;
    done = true;
    clearInterval(timer);
    video?.removeAttribute('data-orbita-focus');
    video?.pause();
    report(event, video?.currentTime || 0);
  }
  function inspect() {
    if (done) return;
    if (!isPost || !style.isConnected || initial !== location.origin + location.pathname + location.search) return finish('blocked');
    if (video) {
      if (!video.isConnected || video.error) return finish('blocked');
      if (video.ended) return finish('ended');
      if (!video.paused && video.readyState>=2) report('playing',video.currentTime);
      else if(video.paused)report('ready',video.currentTime);
      return;
    }
    if (Date.now() > deadline) return finish('blocked');
    if(!android && !masked && document.body && getComputedStyle(document.body).visibility==='hidden'){
      masked=true;
      report('masked');
    }
    const candidates = [...document.querySelectorAll('video')].filter(v=>{
      const r = v.getBoundingClientRect();
      return r.width > 120 && r.height > 80 && r.bottom > 0 && r.top < innerHeight && r.right>0 && r.left<innerWidth && v.readyState>0;
    });
    const targeted = document.querySelector('#movie_player video, article[role="presentation"] video, [data-e2e="browse-video"] video, [data-e2e="video-detail"] video');
    video = candidates.includes(targeted) ? targeted : candidates.length===1 ? candidates[0] : null;
    if (!video) return;
    for (let node=video.parentElement;node && node!==document.body;node=node.parentElement) node.dataset.orbitaParent='';
    video.controls = true;
    video.loop = false;
    video.dataset.orbitaFocus = '';
    video.addEventListener('ended',()=>finish('ended'),true);
    video.addEventListener('emptied',()=>finish('blocked'),true);
    for (const other of document.querySelectorAll('video'))if(other!==video)other.pause();
    document.addEventListener('play',e=>{if(e.target!==video && e.target instanceof HTMLMediaElement)e.target.pause()},true);
    if (!android) {
      const close=document.createElement('button');
      close.dataset.orbitaExit='';
      close.textContent='× Volver a ÓRBITA';
      close.onclick=()=>finish('closed');
      document.body.append(close);
      if(document.pictureInPictureEnabled){
        const pip=close.cloneNode();
        pip.style.setProperty('right','auto','important');
        pip.style.setProperty('left','14px','important');
        pip.textContent='Flotante';
        pip.onclick=()=>video.requestPictureInPicture().catch(()=>{pip.textContent='No disponible'});
        document.body.append(pip);
      }
    }
    report('ready');
  }
  addEventListener('click',event=>{
    if (event.target===video || event.target.dataset?.orbitaExit!=null) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  },true);
  addEventListener('keydown',event=>{
    if(event.key==='Escape')finish('closed');
  },true);
  for (const type of ['wheel','touchmove']) addEventListener(type,e=>{e.preventDefault();e.stopImmediatePropagation()},{capture:true,passive:false});
  document.addEventListener('DOMContentLoaded',inspect,{once:true});
  timer=setInterval(inspect,350);
  inspect();
})();
