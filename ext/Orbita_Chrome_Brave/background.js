/* ÓRBITA — Chrome y Brave · Menús contextuales con selector de categoría. */
function initializeMenus(){
  chrome.contextMenus.removeAll(()=>{
    chrome.contextMenus.create({id:'orbita-page',title:'✦ Guardar esta página en Órbita…',contexts:['page']});
    chrome.contextMenus.create({id:'orbita-link',title:'✦ Guardar este enlace en Órbita…',contexts:['link']});
  });
}
chrome.runtime.onInstalled.addListener(()=>{
  initializeMenus();
  chrome.sidePanel?.setPanelBehavior({openPanelOnActionClick:true}).catch(console.warn);
});
chrome.sidePanel?.setPanelBehavior({openPanelOnActionClick:true}).catch(console.warn);
chrome.contextMenus.onClicked.addListener(async(info,tab)=>{
  if(!['orbita-page','orbita-link'].includes(info.menuItemId))return;
  const url=(info.menuItemId==='orbita-link'?info.linkUrl:info.pageUrl)||tab?.url;
  let parsed;try{parsed=new URL(url);if(!['http:','https:','file:'].includes(parsed.protocol))return}catch{return}
  const title=info.menuItemId==='orbita-link'?parsed.hostname:(tab?.title||parsed.hostname);
  // Para elegir dónde guardar, abrimos el escritorio y el diálogo de clasificación.
  const target=chrome.runtime.getURL('dashboard.html')+'?capture='+encodeURIComponent(url)+'&title='+encodeURIComponent(title.slice(0,300));
  try{await chrome.tabs.create({url:target,active:true})}catch(err){console.warn('Órbita: no se pudo abrir el selector',err)}
});

const focusKey=tabId=>'viewer-'+tabId;
async function closeViewer(tabId,status,time=0,remove=true){
  const key=focusKey(tabId);
  const record=(await chrome.storage.session.get(key))[key];
  if(!record)return;
  await chrome.storage.session.remove(key);
  await chrome.alarms.clear(key);
  if(remove)await chrome.tabs.remove(tabId).catch(()=>{});
  await chrome.runtime.sendMessage({token:record.token,status,time}).catch(()=>{});
}
chrome.tabs.onRemoved.addListener(id=>closeViewer(id,'closed',0,false));
chrome.alarms.onAlarm.addListener(alarm=>{
  if(alarm.name.startsWith('viewer-'))closeViewer(Number(alarm.name.slice(7)),'blocked');
});
chrome.tabs.onUpdated.addListener(async(id,change)=>{
  if(!change.url)return;
  const key=focusKey(id),record=(await chrome.storage.session.get(key))[key];
  if(record && change.url!==record.url && change.url!=='about:blank')closeViewer(id,'blocked');
});
async function viewerMessage(msg,sender){
  if(msg.focus && sender.tab && sender.frameId===0){
    const id=sender.tab.id,key=focusKey(id);
    const record=(await chrome.storage.session.get(key))[key];
    if(!record || record.token!==msg.token || record.url!==sender.url)return;
    if(msg.focus==='masked'){
      await chrome.tabs.update(id,{active:true});
      return;
    }
    if(!['ready','playing'].includes(msg.focus))return closeViewer(id,msg.focus,msg.time);
    if(!record.ready){
      await chrome.storage.session.set({[key]:{...record,ready:true}});
      await chrome.alarms.clear(key);
      if(record.end)await chrome.alarms.create(key,{when:record.end});
      await chrome.tabs.update(id,{active:true});
    }
    await chrome.runtime.sendMessage({token:msg.token,status:msg.focus,time:msg.time}).catch(()=>{});
    return;
  }
  if(!sender.url?.startsWith(chrome.runtime.getURL('')))return;
  if(msg.stopFocus){
    for(const [key,val] of Object.entries(await chrome.storage.session.get(null))){
      if(key.startsWith('viewer-') && val.token===msg.stopFocus)await closeViewer(Number(key.slice(7)),'closed');
    }
    return;
  }
  if(!msg.openFocus)return;
  const url=new URL(msg.openFocus);
  if(url.protocol!=='https:' || !/(^|\.)(youtube\.com|instagram\.com|tiktok\.com|vimeo\.com|facebook\.com|fb\.watch)$/.test(url.hostname))return;
  url.hash='orbita-focus-'+msg.token;
  const tab=await chrome.tabs.create({url:'about:blank',active:false});
  const key=focusKey(tab.id),end=msg.seconds?Date.now()+msg.seconds*1000:0;
  try{
    await chrome.storage.session.set({[key]:{url:url.href,token:msg.token,end}});
    await chrome.alarms.create(key,{when:Math.min(end||Infinity,Date.now()+21000)});
    await chrome.declarativeNetRequest.updateSessionRules({addRules:[{id:(tab.id%1000000000)*2+1,priority:1,action:{type:'block'},condition:{tabIds:[tab.id],resourceTypes:['main_frame']}},
      {id:(tab.id%1000000000)*2+2,priority:2,action:{type:'allow'},condition:{tabIds:[tab.id],resourceTypes:['main_frame'],regexFilter:'^'+url.href.split('#')[0].replace(/[.*+?^$(){}|[\]\\]/g,'\\$&')+'(#.*)?$'}}]});
    await chrome.tabs.update(tab.id,{url:url.href});
    return {ok:true,token:msg.token};
  }catch{await closeViewer(tab.id,'blocked');return {ok:false}}
}
chrome.runtime.onMessage.addListener((msg,sender,respond)=>{
  if(!msg.openFocus&&!msg.stopFocus&&!msg.focus)return;
  viewerMessage(msg,sender).then(value=>respond(value||{})).catch(()=>respond({ok:false}));
  return true;
});
chrome.tabs.onRemoved.addListener(id=>chrome.declarativeNetRequest.updateSessionRules({removeRuleIds:[(id%1000000000)*2+1,(id%1000000000)*2+2]}).catch(()=>{}));
