/* ÓRBITA — biblioteca local y sincronización opcional */
(() => {
  'use strict';
  const api = typeof chrome !== 'undefined' && chrome.runtime?.id ? chrome : null;
  const isExtension = !!(api?.runtime?.id && api?.storage?.local);
  const KEY = 'orbita-data-v1';
  const view = document.body.dataset.view || 'dashboard';
  const CATS = [
    {id:'chatgpt',name:'ChatGPT',emoji:'✦',iconType:'emoji',iconValue:'✦'}, {id:'correos',name:'Correos',emoji:'✉️',iconType:'emoji',iconValue:'✉️'},
    {id:'proyectos',name:'Mis proyectos',emoji:'🪐',iconType:'emoji',iconValue:'🪐'}, {id:'compras',name:'Compras',emoji:'🛍️',iconType:'emoji',iconValue:'🛍️'},
    {id:'videos',name:'Vídeos y redes',emoji:'▶️',iconType:'emoji',iconValue:'▶️'}, {id:'estudio',name:'Estudio',emoji:'📚',iconType:'emoji',iconValue:'📚'},
    {id:'trabajo',name:'Trabajo',emoji:'💼',iconType:'emoji',iconValue:'💼'}, {id:'ocio',name:'Tiempo libre',emoji:'🎮',iconType:'emoji',iconValue:'🎮'},
    {id:'viagogo',name:'Viagogo',emoji:'🎫',iconType:'domain',iconValue:'https://www.viagogo.com/'},
    {id:'ticketmaster',name:'Ticketmaster',emoji:'🎟️',iconType:'domain',iconValue:'https://www.ticketmaster.com/'},
    {id:'mercadolibre',name:'Mercado Libre',emoji:'🛒',iconType:'domain',iconValue:'https://www.mercadolibre.com.co/'},
    {id:'otros',name:'Otros',emoji:'🔖',iconType:'emoji',iconValue:'🔖'}
  ];
  const initialState = () => ({version:5,feeds:[],createdAt:Date.now(),items:[],categories:structuredClone(CATS),settings:{softWallpaper:false,compact:false,sort:'recent'}});
  let state=initialState(), currentCat='all', keyword='', activeTag='', onlyFav=false, openNotes=new Set(), modal=null, busy=false, dragged=null;
  const $=q=>document.querySelector(q);
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const uid=()=> (globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`);
  const urlValid=v=>{try{return ['http:','https:','file:'].includes(new URL(String(v).trim()).protocol)}catch{return false}};
  const hostname=url=>{try{let u=new URL(url);return u.protocol==='file:'?'Archivo del computador':u.hostname.replace(/^www\./,'')}catch{return 'Enlace'}};
  const siteOrigin=url=>{try{const u=new URL(url);return ['http:','https:'].includes(u.protocol)?u.origin:''}catch{return ''}};
  const faviconForUrl=url=>{const origin=siteOrigin(url);return origin?`https://www.google.com/s2/favicons?sz=64&domain_url=${encodeURIComponent(origin)}`:''};
  const presetDomainByName=name=>{
    const key=String(name||'').trim().toLowerCase();
    const presets={
      'viagogo':'https://www.viagogo.com/','ticketmaster':'https://www.ticketmaster.com/','mercado libre':'https://www.mercadolibre.com.co/',
      'mercadolibre':'https://www.mercadolibre.com.co/','youtube':'https://www.youtube.com/','tiktok':'https://www.tiktok.com/',
      'gmail':'https://mail.google.com/','google drive':'https://drive.google.com/','amazon':'https://www.amazon.com/',
      'temu':'https://www.temu.com/','falabella':'https://www.falabella.com.co/','mercado pago':'https://www.mercadopago.com.co/'
    };
    return presets[key]||'';
  };
  const decideCategoryIcon=(name, sourceUrl='', fallbackEmoji='📁')=>{
    const preset=siteOrigin(sourceUrl)||presetDomainByName(name);
    return preset?{iconType:'domain',iconValue:preset,emoji:fallbackEmoji||'📁'}:{iconType:'emoji',iconValue:fallbackEmoji||'📁',emoji:fallbackEmoji||'📁'};
  };
  const categoryBadgeMarkup=c=>{
    if(c?.iconType==='domain'&&c.iconValue){return `<span class="cat-logo"><img src="${esc(faviconForUrl(c.iconValue)||c.iconValue)}" alt="" loading="lazy"></span>`;}
    return `<span class="cat-emoji">${esc(c?.iconValue||c?.emoji||'📁')}</span>`;
  };
  const extractYouTubeId=url=>identify(url)?.type==='YouTube'?identify(url).key:'';
  const isTikTokUrl=url=>identify(url)?.type==='TikTok';
  async function fetchTikTokThumbnail(url){
    try{
      const res=await fetch(`https://www.tiktok.com/oembed?url=${encodeURIComponent(url)}`,{signal:AbortSignal.timeout(2500)});
      if(!res.ok) throw new Error('Sin respuesta');
      const data=await res.json();
      return data.thumbnail_url||'';
    }catch{return ''}
  }
  async function deriveVisualMeta(tabOrUrl){
    const url=typeof tabOrUrl==='string'?tabOrUrl:(tabOrUrl?.url||'');
    const favicon=(typeof tabOrUrl==='object'&&tabOrUrl?.favIconUrl&&urlValid(tabOrUrl.favIconUrl))?tabOrUrl.favIconUrl:faviconForUrl(url);
    const yt=extractYouTubeId(url);
    if(yt) return {favicon,previewUrl:`https://i.ytimg.com/vi/${yt}/hqdefault.jpg`,previewKind:'youtube'};
    if(isTikTokUrl(url)){
      const thumb=await fetchTikTokThumbnail(url);
      return {favicon,previewUrl:thumb||'',previewKind:thumb?'tiktok':''};
    }
    const cover=await pageThumbnail(url);
    return {favicon,previewUrl:cover,previewKind:cover?'web':''};
  }
  const thumbnailParser=()=>import('./metadata.js');
  async function pageThumbnail(raw){
    let url;try{url=new URL(raw)}catch{return ''}
    if(!/^https?:$/.test(url.protocol)||url.username||url.password)return '';
    if(/\.(?:mp4|webm|mov|m4v|mp3|pdf|zip)(?:$)/i.test(url.pathname))return '';
    try{
      const response=await fetch(url,{credentials:'omit',signal:AbortSignal.timeout(4000)});
      if(response.ok && /html/i.test(response.headers.get('content-type')||'')){
        const reader=response.body.getReader(),decoder=new TextDecoder();
        let html='',size=0;
        try{
          while(size<524288){
            const part=await reader.read();if(part.done)break;
            size+=part.value.length;html+=decoder.decode(part.value,{stream:true});
          }
        }finally{await reader.cancel()}
        const thumb=(await thumbnailParser()).extractThumbnail(html,response.url||url.href);
        if(thumb)return thumb;
      }else await response.body?.cancel();
    }catch{}
    try{
      let auth=await local.get(accountKey);
      if(!auth)return '';
      if(auth.expires_at<Date.now()/1000+100){await syncNow();auth=await local.get(accountKey)}
      const result=await request('/functions/v1/orbita-thumbnail',{url:url.href},auth.access_token);
      return (await thumbnailParser()).imageURL(result.previewUrl,url.href);
    }catch{return ''}
  }
  let updatingThumbnails=false;
  async function updateThumbnails(){
    if(updatingThumbnails)return;
    updatingThumbnails=true;
    const button=$('[data-action="thumbnails"]');
    if(button){button.disabled=true;button.textContent='Buscando portadas…'}
    try{
      const missing=state.items.filter(x=>!x.previewUrl).slice(0,40);
      let found=0,index=0;
      async function worker(){
        while(index<missing.length){
          const item=missing[index++],meta=await deriveVisualMeta(item.url);
          if(!meta.previewUrl)continue;
          await mutate(d=>{
            const current=d.items.find(x=>x.id===item.id);
            if(current && current.url===item.url && !current.previewUrl){
              Object.assign(current,meta,{updatedAt:Date.now()});found++;
            }
          });
        }
      }
      await Promise.all([worker(),worker()]);
      toast(found+' miniaturas añadidas.'+(!found?' Puedes pegar una imagen desde Editar o conectar la nube.':''));
    }catch(err){toast('No se pudieron guardar las miniaturas. '+err.message,true)}
    finally{
      updatingThumbnails=false;
      if(button){button.disabled=false;button.textContent='Actualizar miniaturas'}
    }
  }
  const catById=id=>state.categories.find(c=>c.id===id)||state.categories.find(c=>c.id==='otros')||CATS[CATS.length-1];
  const optionPrefix=c=>c?.iconType==='domain'?'🌐 ':(c?.emoji||c?.iconValue||'📁')+' ';
  const guessCategory=(url,title='')=>{
    let s=(url+' '+title).toLowerCase();
    if(/chatgpt\.com|openai\.com|claude\.ai|gemini\.google\.com/.test(s))return 'chatgpt';
    if(/mail\.google\.com|outlook\.live\.com|outlook\.office\.com|proton\.me|yahoo\.com\/mail/.test(s))return 'correos';
    if(/viagogo\./.test(s))return 'viagogo';
    if(/ticketmaster\./.test(s))return 'ticketmaster';
    if(/mercadolibre\./.test(s))return 'mercadolibre';
    if(/youtube\.com|youtu\.be|tiktok\.com|twitch\.tv|instagram\.com/.test(s))return 'videos';
    if(/amazon\.|falabella\.|temu\.|aliexpress\.|shop\.com|tienda|store\./.test(s))return 'compras';
    if(/notion\.so|airtable\.com|docs\.google\.com|drive\.google\.com/.test(s))return 'proyectos';
    return 'otros';
  };
  // Mantiene compatibilidad con la propiedad "tags" de las versiones anteriores.
  function tagList(raw){
    const parts=Array.isArray(raw)?raw:String(raw||'').split(/[,;\n]/);
    const found=[], used=new Set();
    for(const part of parts){const tag=String(part||'').trim().replace(/^#+/,'').slice(0,32);
      if(!tag||used.has(tag.toLocaleLowerCase('es')))continue;
      found.push(tag);used.add(tag.toLocaleLowerCase('es'));if(found.length>=20)break;
    }
    return found;
  }
  const tagsString=raw=>tagList(raw).join(', ').slice(0,750);
  const tagsEverywhere=()=>[...new Set(state.items.flatMap(x=>tagList(x.tags)))].sort((a,b)=>a.localeCompare(b,'es'));
  function tagsEditorHTML(prefix,raw=''){
    const opts=tagsEverywhere().map(t=>`<option value="${esc(t)}"></option>`).join('');
    return `<div class="field tag-field"><span>Etiquetas — añade todas las que quieras</span><div class="tag-editor" data-tag-editor="${esc(prefix)}"><div class="tag-editor-chips" data-tag-chips></div><div class="tag-editor-row"><input type="text" data-tag-input list="tags-existing-${esc(prefix)}" maxlength="80" placeholder="Ej. Reventa, Don Omar, urgente..." aria-label="Nueva etiqueta"><datalist id="tags-existing-${esc(prefix)}">${opts}</datalist><button type="button" class="btn sm blue" data-tag-add>＋ Añadir</button></div><input type="hidden" name="tags" value="${esc(tagsString(raw))}"></div><small>Puedes inventar etiquetas nuevas o reutilizar las existentes. Escribe y pulsa Enter, coma o «Añadir»; pulsa × para quitar.</small></div>`;
  }
  function setupTagsEditor(prefix,raw=''){
    const host=document.querySelector(`[data-tag-editor="${prefix}"]`);if(!host)return;
    const input=host.querySelector('[data-tag-input]'), container=host.querySelector('[data-tag-chips]'), hidden=host.querySelector('[name="tags"]');
    let selected=tagList(raw);
    const draw=()=>{container.innerHTML=selected.length?selected.map((tag,i)=>`<button type="button" class="tag-editor-chip" data-tag-remove="${i}" title="Quitar etiqueta ${esc(tag)}">#${esc(tag)} <span>×</span></button>`).join(''):'<span class="tag-empty">Sin etiquetas todavía</span>';hidden.value=tagsString(selected)};
    const add=()=>{const text=input.value;for(const t of tagList(text)){
      if(selected.length>=20)break;if(!selected.some(x=>x.toLocaleLowerCase('es')===t.toLocaleLowerCase('es')))selected.push(t);
    }input.value='';draw();input.focus()};
    host.addEventListener('click',e=>{const rem=e.target.closest('[data-tag-remove]');if(rem){selected.splice(Number(rem.dataset.tagRemove),1);draw();return}if(e.target.closest('[data-tag-add]'))add()});
    input.addEventListener('keydown',e=>{if(['Enter',',',';'].includes(e.key)){e.preventDefault();add()}});
    // El último texto escrito también se captura al enviar, aunque no se pulse Añadir.
    input.addEventListener('change',()=>{});
    draw();
  }
  function readTagsEditor(prefix){const host=document.querySelector(`[data-tag-editor="${prefix}"]`);if(!host)return [];
    const existing=host.querySelector('[name="tags"]')?.value||'';
    const pending=host.querySelector('[data-tag-input]')?.value||'';
    return tagList([...tagList(existing),...tagList(pending)]);
  }
  const prettyDate=ts=>new Intl.DateTimeFormat('es-CO',{day:'numeric',month:'short'}).format(new Date(ts||Date.now()));
  const jsonClean=(x, fallback='')=>typeof x==='string'?x.slice(0,50000):fallback;
  function normalize(raw){
    const d=initialState(); if(!raw||typeof raw!=='object')return d;
    // La versión anterior siempre reiniciaba el orden de las categorías. Ahora lo conservamos.
    const inputCats=Array.isArray(raw.categories)?raw.categories:[];
    const cats=[],ids=new Set();
    for(const original of inputCats){
      if(!original||typeof original.id!=='string'||ids.has(original.id))continue;
      const builtin=CATS.find(c=>c.id===original.id);
      if(!builtin&&!/^custom-[a-zA-Z0-9-]{1,60}$/.test(original.id))continue;
      const name=jsonClean(original.name,builtin?.name||'Categoría').trim().slice(0,42)||builtin?.name||'Categoría';
      const emoji=jsonClean(original.emoji,builtin?.emoji||'📁').slice(0,6)||'📁';
      const iconType=(original.iconType==='domain'&&jsonClean(original.iconValue))?'domain':'emoji';
      const iconValue=jsonClean(original.iconValue,builtin?.iconValue||emoji).slice(0,300)||emoji;
      cats.push({id:original.id,name,emoji,iconType,iconValue});ids.add(original.id);
    }
    for(const builtin of CATS){if(!ids.has(builtin.id)){cats.push({...builtin});ids.add(builtin.id)}}
    d.categories=cats;d.feeds=cleanFeeds(raw.feeds);
    d.items=(Array.isArray(raw.items)?raw.items:[]).slice(0,10000).filter(x=>x&&urlValid(x.url)).map(x=>({
      id:jsonClean(x.id,uid()).slice(0,100)||uid(),title:jsonClean(x.title,hostname(x.url)).slice(0,300)||hostname(x.url),url:String(x.url).trim().slice(0,8000),
      category:cats.some(c=>c.id===x.category)?x.category:'otros',notes:jsonClean(x.notes),tags:tagsString(x.tags),
      watch:cleanWatch(x.watch),favorite:!!x.favorite,createdAt:Number(x.createdAt)||Date.now(), updatedAt:Number(x.updatedAt)||Date.now(),
      favicon:jsonClean(x.favicon,faviconForUrl(x.url)).slice(0,8000),previewUrl:jsonClean(x.previewUrl).slice(0,8000),previewKind:jsonClean(x.previewKind).slice(0,30),
      related:(Array.isArray(x.related)?x.related:[]).filter(l=>l&&urlValid(l.url)).slice(0,70).map(l=>({name:jsonClean(l.name,'Oferta').slice(0,120),url:String(l.url).slice(0,8000)}))
    }));
    if(raw.settings&&typeof raw.settings==='object')d.settings={softWallpaper:!!raw.settings.softWallpaper,compact:!!raw.settings.compact,sort:['recent','alpha','oldest','manual'].includes(raw.settings.sort)?raw.settings.sort:'recent'};
    d.createdAt=Number(raw.createdAt)||Date.now();return d;
  }
  async function read(){
    if(isExtension){const res=await api.storage.local.get(KEY);return normalize(res[KEY]);}
    const raw=localStorage.getItem(KEY);
    if(raw)return normalize(JSON.parse(raw));
    const legacy=localStorage.getItem('orbita-mobile-v1');
    if(legacy){
      const migrated=fromMobile(legacy);
      localStorage.setItem(KEY,JSON.stringify(migrated));
      return migrated;
    }
    return initialState()
  }
  async function write(next,sync=true){
    if(next.items.length>10000)throw Error('Límite de 10.000 enlaces.');
    const clean=normalize(next);
    await local.set(KEY,clean);state=clean;render();if(sync)scheduleSync();
  }
  async function mutate(fn){return locked('data',async()=>{const next=await read();await fn(next);await write(next)})}
  function toast(text,error=false){const wrap=$('#toasts');if(!wrap)return;const el=document.createElement('div');el.className='toast'+(error?' error':'');el.textContent=text;wrap.append(el);setTimeout(()=>el.remove(),4400)}
  function applySettings(){document.body.classList.toggle('soft-wallpaper',state.settings.softWallpaper);document.body.classList.toggle('compact',state.settings.compact)}
  function filtered(){
    const arr=state.items.filter(x=>(!videosOnly||identify(x.url))&&(currentCat==='all'||(currentCat==='favorites'?x.favorite:x.category===currentCat))&&(!onlyFav||x.favorite)&&(!activeTag||tagList(x.tags).some(tag=>tag.toLocaleLowerCase('es')===activeTag.toLocaleLowerCase('es')))&&(!keyword||[x.title,x.url,x.notes,x.tags,catById(x.category).name].join(' ').toLowerCase().includes(keyword.toLowerCase())));
    const mode=state.settings.sort;
    if(mode==='manual')return arr; // Respeta el orden guardado del array.
    if(mode==='alpha')return arr.sort((a,b)=>a.title.localeCompare(b.title,'es'));
    if(mode==='oldest')return arr.sort((a,b)=>a.createdAt-b.createdAt);
    return arr.sort((a,b)=>b.createdAt-a.createdAt);
  }
  function rootHTML(){
    return `<div class="app-shell"><header class="topbar"><div class="brand"><img src="assets/icon-48.png" alt="Órbita"><div><b>ÓRBITA</b><small>Biblioteca personal</small></div></div><div class="top-right"><button id="cloudLabel" class="btn sm" data-action="cloud">Conectar nube</button><button type="button" class="icon-btn" data-action="settings" title="Configuración y respaldos" aria-label="Configuración">⚙️</button>${view==='sidebar'?'<button type="button" class="icon-btn" data-action="full" title="Abrir escritorio completo" aria-label="Escritorio completo">↗</button>':''}</div></header>
      <div class="libraryBar"><button data-action="feed">▶ Mi feed</button><button data-action="videos" id="videosOnly">Videos</button><button data-action="thumbnails">Actualizar miniaturas</button>${androidApp?'<button data-action="link-settings">Abrir enlaces de redes</button>':''}<button data-action="add">＋ Guardar enlace</button><button data-action="protection" class="align" id="modeLabel"></button></div>
      <div hidden><span id="total-num"></span><span id="groups-num"></span><span id="fav-num"></span></div>
      <section class="actions" ${isExtension?"":"style=display:none"}><div class="actions-title"><b>⚡ Guardado rápido</b><small>Desde la pestaña que estás utilizando</small></div><button type="button" class="btn primary" data-action="save-close" title="Guardar la pestaña actual y cerrarla">✦ Guardar y cerrar</button><button type="button" class="btn" data-action="save">＋ Guardar pestaña</button><button type="button" class="btn blue" data-action="save-window-close" title="Guarda las pestañas de la ventana actual y cierra las no fijadas">▣ Guardar ventana</button><button type="button" class="btn" data-action="add">＋ Enlace manual</button></section>
      <div class="main-layout"><nav class="sidebar-nav"><div class="section-heading">Tus espacios</div><div class="nav-list" id="nav-list"></div><div class="nav-divider"></div><button type="button" class="nav-item" data-action="new-category"><span class="cat-emoji">⊕</span><span>Crear colección</span></button><button type="button" class="nav-item" data-action="manage-categories"><span class="cat-emoji">☷</span><span>Ordenar categorías</span></button><div class="nav-bottom">Organiza sin límites.<br>Menos pestañas, más claridad.</div></nav>
        <main class="content-panel"><div class="section-head"><div><h2 id="content-title">Todas las páginas</h2><p id="content-sub">Tus enlaces, a un clic de distancia</p></div><div class="section-tools"><label class="search-wrap"><span aria-hidden="true">⌕</span><input id="search" type="search" autocomplete="off" placeholder="Buscar enlaces..." aria-label="Buscar páginas"></label><select class="sort-select" id="sort-select" aria-label="Orden de los enlaces" title="Orden de los enlaces"><option value="recent">Más recientes</option><option value="alpha">Nombre A–Z</option><option value="oldest">Más antiguos</option><option value="manual">Orden manual ⇅</option></select><button type="button" class="icon-btn" data-action="toggle-fav" title="Filtrar favoritos" aria-label="Filtrar favoritos" id="fav-toggle">☆</button></div></div><div class="tag-filters" id="tag-filters" aria-label="Filtrar por etiquetas"></div><div class="link-grid" id="cards"></div></main></div>
      <footer class="footer"><span>ÓRBITA v2.0 · Estética naranja, azul y dorado</span><span>Los enlaces no consumen la RAM de sus páginas cerradas · Respalda tus datos regularmente</span></footer></div><div id="modal-root"></div><div id="toasts" class="toast-wrap" role="status" aria-live="polite"></div>`;
  }
  let videosOnly=false;
  function render(){applySettings();
    $('#videosOnly').classList.toggle('active',videosOnly);
    $('#modeLabel').textContent='◈ '+prefs.mode;
    const nav=$('#nav-list'), cards=$('#cards');if(!nav||!cards)return;
    $('#total-num').textContent=state.items.length;
    $('#groups-num').textContent=new Set(state.items.map(x=>x.category)).size;
    $('#fav-num').textContent=state.items.filter(x=>x.favorite).length;
    const navCats=[{id:'all',name:'Todas las páginas',emoji:'🌐'}, {id:'favorites',name:'Mis favoritos',emoji:'⭐'},...state.categories];
    nav.innerHTML=navCats.map(c=>`<button type="button" class="nav-item ${c.id===currentCat?'active':''}" data-action="filter" data-cat="${esc(c.id)}" title="${esc(c.name)}">${categoryBadgeMarkup(c)}<span>${esc(c.name)}</span>${!['all','favorites'].includes(c.id)?`<span class="category-grip" draggable="true" data-drag-cat="${esc(c.id)}" title="Arrastrar para reordenar esta categoría">⠿</span>`:''}<span class="count">${c.id==='all'?state.items.length:c.id==='favorites'?state.items.filter(x=>x.favorite).length:state.items.filter(x=>x.category===c.id).length}</span></button>`).join('');
    const active=navCats.find(x=>x.id===currentCat)||navCats[0];$('#content-title').textContent=active.name;
    const list=filtered();$('#content-sub').textContent=`${list.length} enlace${list.length!==1?'s':''} · Guardados en tu biblioteca`;
    $('#fav-toggle').textContent=onlyFav?'★':'☆';$('#fav-toggle').style.color=onlyFav?'#ffd16a':'';$('#sort-select').value=state.settings.sort;
    const tagArea=$('#tag-filters'), tags=tagsEverywhere();
    tagArea.innerHTML=tags.length?`<span class="tag-strip-label">ETIQUETAS</span><button type="button" class="tag-filter ${activeTag?'':'selected'}" data-action="tag-filter" data-tag="">Todas</button>${tags.map(tag=>`<button type="button" class="tag-filter ${tag.toLocaleLowerCase('es')===activeTag.toLocaleLowerCase('es')?'selected':''}" data-action="tag-filter" data-tag="${esc(tag)}">#${esc(tag)}</button>`).join('')}`:'';
    if(!list.length){cards.innerHTML=`<div class="empty" style="grid-column:1/-1"><div class="symbol">🌌</div><h3>${state.items.length?'No hay enlaces que coincidan':'Tu universo empieza aquí'}</h3><p>${state.items.length?'Prueba con otra búsqueda o categoría.':'Añade un enlace o importa tu respaldo JSON desde Configuración.'}</p><button type="button" class="btn primary" data-action="add">＋ Agregar mi primer enlace</button></div>`;return;}
    cards.innerHTML=list.map(x=>{const c=catById(x.category);const expanded=openNotes.has(x.id);const related=x.related.map((l,i)=>`<a href="#" data-action="related" data-id="${esc(x.id)}" data-idx="${i}" title="${esc(l.url)}">↗ ${esc(l.name)}</a>`).join('');const preview=x.previewUrl?`<div class="link-preview" ${identify(x.url)?`data-action="play" data-id="${esc(x.id)}"`:""}><img src="${esc(x.previewUrl)}" alt="" loading="lazy" referrerpolicy="no-referrer"><span class="preview-badge ${esc(x.previewKind||'web')}">${x.previewKind==='youtube'?'YouTube':x.previewKind==='tiktok'?'TikTok':'Vista previa'}</span></div>`:'';const avatar=(x.favicon||c.iconType==='domain')?`<span class="site-avatar logo"><img src="${esc(x.favicon||faviconForUrl(c.iconValue))}" alt="" loading="lazy" referrerpolicy="no-referrer"></span>`:`<span class="site-avatar">${esc(c.emoji)}</span>`;const chipIcon=categoryBadgeMarkup(c);return `<article class="link-card" data-item="${esc(x.id)}">${preview}${playButton(x)}<div class="card-top">${avatar}<div class="card-details"><a href="#" data-action="open" data-id="${esc(x.id)}" title="${esc(x.title)}">${esc(x.title)}</a><span class="domain" title="${esc(x.url)}">${esc(hostname(x.url))}</span></div><span class="card-grip" draggable="true" data-drag-item="${esc(x.id)}" title="Arrastrar para ordenar o mover de categoría" aria-label="Arrastrar página">⠿</span><button type="button" class="star ${x.favorite?'active':''}" aria-label="${x.favorite?'Quitar favorito':'Agregar a favoritos'}" title="Favorito" data-action="star" data-id="${esc(x.id)}">${x.favorite?'★':'☆'}</button></div><div class="card-meta"><button type="button" class="chip chip-action" data-action="move-category" data-id="${esc(x.id)}" title="Cambiar de categoría">${chipIcon} <span class="chip-label">${esc(c.name)}</span> <span aria-hidden="true">⌄</span></button><span class="card-date">${prettyDate(x.createdAt)}</span></div><div class="card-tags">${tagList(x.tags).map(tag=>`<button type="button" class="tag-pill" data-action="tag-filter" data-tag="${esc(tag)}">#${esc(tag)}</button>`).join('')}</div><div class="card-actions"><button class="subtle-btn" type="button" data-action="open" data-id="${esc(x.id)}">↗ Abrir</button>${identify(x.url)?`<button class="subtle-btn" type="button" data-action="video-clock" data-id="${esc(x.id)}" title="Cronometrar este video">◷ Tiempo</button>`:''}${identify(x.url)&&prefs.mode!=='Blindado'?`<button class="subtle-btn" type="button" data-action="brave-private" data-id="${esc(x.id)}" title="Abrir en una pestaña privada de Brave">◉ Brave privado</button>`:'' }${view==='sidebar'?`<button class="subtle-btn" type="button" data-action="side-view" data-id="${esc(x.id)}">▣ Ver aquí</button>`:''}<button class="subtle-btn" type="button" data-action="notes" data-id="${esc(x.id)}">☷ Notas ${x.notes||x.related.length?'●':''}</button><button class="subtle-btn" type="button" data-action="edit" data-id="${esc(x.id)}">✎ Editar</button>${state.settings.sort==='manual'?`<button class="subtle-btn move-arrow" type="button" data-action="move-up" data-id="${esc(x.id)}" title="Subir enlace">↑</button><button class="subtle-btn move-arrow" type="button" data-action="move-down" data-id="${esc(x.id)}" title="Bajar enlace">↓</button>`:''}<button class="subtle-btn" type="button" data-action="delete" data-id="${esc(x.id)}" title="Eliminar enlace">×</button></div><div class="card-notes ${expanded?'open':''}"><div class="note-body">${esc(x.notes||'Sin notas todavía. Puedes añadirlas desde Editar.')}</div>${related?`<div class="related">${related}</div>`:''}</div></article>`}).join('');
  }
  function modalHTML(html){$('#modal-root').innerHTML=`<div class="modal-overlay"><div class="modal" role="dialog" aria-modal="true" aria-label="Edición">${html}</div></div>`;modal=$('.modal-overlay');modal.addEventListener('click',e=>{if(e.target===modal)closeModal()});const first=$('.modal input,.modal textarea');first?.focus();}
  function closeModal(){modal=null;$('#modal-root').innerHTML=''}
  const relatedToText=links=>(links||[]).map(x=>`${x.name} | ${x.url}`).join('\n');
  function parseRelated(text){return text.split('\n').map(line=>line.trim()).filter(Boolean).map(line=>{let pos=line.indexOf('|');let name=pos>=0?line.slice(0,pos).trim():'Enlace adicional',url=pos>=0?line.slice(pos+1).trim():line;return{name:name||hostname(url),url}}).filter(l=>urlValid(l.url)).slice(0,70)}
  function editItem(id){const found=state.items.find(x=>x.id===id), x=found||{title:'',url:'',category:'otros',notes:'',tags:'',related:[]};
    modalHTML(`<div class="modal-head"><div><h2>${found?'Editar página':'Guardar enlace manual'}</h2><p class="lead">Guarda el enlace, clasifícalo y añade notas o varias direcciones relacionadas.</p></div><button type="button" class="icon-btn" data-action="modal-close" aria-label="Cerrar">×</button></div><form id="edit-form" data-id="${found?esc(found.id):''}"><label class="field"><span>Nombre del enlace</span><input name="title" required maxlength="300" value="${esc(x.title)}" placeholder="Ej. Cámara para mi celular"></label><label class="field"><span>Dirección URL</span><input name="url" required value="${esc(x.url)}" placeholder="https://... o file:///..."></label><div class="field-row"><label class="field"><span>Colección</span><select name="category">${state.categories.map(c=>`<option value="${esc(c.id)}" ${c.id===x.category?'selected':''}>${esc(optionPrefix(c)+c.name)}</option>`).join('')}</select></label><div class="tag-field-cell">${tagsEditorHTML('edit',x.tags)}</div></div><label class="field"><span>Imagen de miniatura (opcional)</span><input name="cover" type="url" value="${esc(x.previewUrl||'')}" placeholder="https://…/portada.jpg"><small>Se intenta detectar automáticamente. Puedes pegar otra imagen.</small></label><label class="field"><span>Notas personales (se amplían al escribir)</span><textarea name="notes" class="autogrow" rows="4" placeholder="Ideas, referencias, por qué lo guardaste, qué falta revisar...">${esc(x.notes)}</textarea><small>Sin límite visual de altura; puedes escribir notas extensas.</small></label><label class="field"><span>Enlaces relacionados (uno por línea)</span><textarea name="related" class="autogrow" rows="3" placeholder="Oferta de tienda A | https://ejemplo.com/producto">${esc(relatedToText(x.related))}</textarea><small>Formato: Nombre que quieras | https://direccion.com</small></label><div class="modal-foot"><button type="button" class="btn" data-action="modal-close">Cancelar</button><button type="submit" class="btn primary">Guardar cambios</button></div></form>`);
    document.querySelectorAll('textarea.autogrow').forEach(growTextarea);setupTagsEditor('edit',x.tags);
    $('#edit-form').addEventListener('submit',async e=>{e.preventDefault();const f=new FormData(e.currentTarget);const url=String(f.get('url')).trim();if(!urlValid(url)){toast('Ingresa una dirección https://, http:// o file:// válida.',true);return}const title=String(f.get('title')).trim();const editTags=tagsString(readTagsEditor('edit'));if(!title){toast('Escribe un título.',true);return}
      try{
        const manual=String(f.get('cover')||'').trim();
        const image=manual?(await thumbnailParser()).imageURL(manual,url):'';
        if(manual&&!image)throw Error('La miniatura debe ser una dirección http o https.');
        const meta=image?{favicon:faviconForUrl(url),previewUrl:image,previewKind:'web'}:await deriveVisualMeta(url);
        await mutate(d=>{
        if(d.items.some(y=>y.id!==id&&canonical(y.url)===canonical(url)))throw Error('Este enlace ya está guardado.');
        if(found){const item=d.items.find(y=>y.id===id);if(!item)return;if(canonical(item.url)!==canonical(url)){item.watch=cleanWatch();item.previewUrl='';item.previewKind=''}Object.assign(item,{title,url,category:String(f.get('category')),notes:String(f.get('notes')).slice(0,50000),tags:editTags,related:parseRelated(String(f.get('related'))),favicon:meta.favicon||item.favicon||'',previewUrl:meta.previewUrl||item.previewUrl||'',previewKind:meta.previewKind||item.previewKind||'',updatedAt:Date.now()});}else d.items.push({id:uid(),title,url,category:String(f.get('category')),notes:String(f.get('notes')).slice(0,50000),tags:editTags,related:parseRelated(String(f.get('related'))),favorite:false,createdAt:Date.now(),updatedAt:Date.now(),favicon:meta.favicon||'',previewUrl:meta.previewUrl||'',previewKind:meta.previewKind||''})});closeModal();toast('Enlace guardado en Órbita.');}catch(err){toast('No se pudo guardar: '+err.message,true)}
    });
  }
  function growTextarea(el){el.style.height='auto';el.style.height=Math.max(110,el.scrollHeight+3)+'px'}
  function createCategory(){modalHTML(`<div class="modal-head"><div><h2>Nueva colección</h2><p class="lead">Crea tu propia sección para organizar tus páginas. Si indicas el sitio principal, usaremos su logo.</p></div><button type="button" class="icon-btn" data-action="modal-close">×</button></div><form id="category-form"><label class="field"><span>Nombre</span><input required maxlength="42" name="name" placeholder="Ej. Viagogo, Viajes o Música"></label><label class="field"><span>Sitio o enlace principal (opcional)</span><input name="sourceUrl" placeholder="https://www.viagogo.com/"></label><label class="field"><span>Emoji de respaldo</span><input name="emoji" maxlength="6" value="📁"></label><div class="modal-foot"><button type="button" class="btn" data-action="modal-close">Cancelar</button><button type="submit" class="btn primary">Crear colección</button></div></form>`);$('#category-form').addEventListener('submit',async e=>{e.preventDefault();let f=new FormData(e.currentTarget),id='custom-'+uid().replace(/[^a-zA-Z0-9-]/g,'').slice(0,40),name=String(f.get('name')).trim().slice(0,42),emoji=String(f.get('emoji')).trim().slice(0,6)||'📁',sourceUrl=String(f.get('sourceUrl')||'').trim();const icon=decideCategoryIcon(name,sourceUrl,emoji);await mutate(d=>d.categories.push({id,name,emoji,iconType:icon.iconType,iconValue:icon.iconValue}));currentCat=id;closeModal();render();toast('Colección creada.')})}
  function categoryOptions(chosen='',automatic=false){
    return (automatic?'<option value="auto">✨ Clasificación sugerida</option>':'')+state.categories.map(c=>`<option value="${esc(c.id)}" ${c.id===chosen?'selected':''}>${esc(optionPrefix(c)+c.name)}</option>`).join('');
  }
  async function createInlineCategory(select, prefix, sourceUrl=''){
    const container=$('#'+prefix+'-inline');if(!container)return;
    const name=container.querySelector('input[name="newname"]').value.trim().slice(0,42);
    const emoji=container.querySelector('input[name="newemoji"]').value.trim().slice(0,6)||'📁';
    if(!name){toast('Escribe un nombre para la categoría.',true);return}
    const existing=state.categories.find(c=>c.name.toLowerCase()===name.toLowerCase());
    if(existing){select.innerHTML=categoryOptions(existing.id,prefix==='save');select.value=existing.id;container.classList.add('hidden');toast('Ya había una categoría con ese nombre. La seleccioné.');return}
    const id='custom-'+uid().replace(/[^a-zA-Z0-9-]/g,'').slice(0,40);
    const icon=decideCategoryIcon(name, sourceUrl, emoji);
    await mutate(d=>d.categories.push({id,name,emoji,iconType:icon.iconType,iconValue:icon.iconValue}));
    select.innerHTML=categoryOptions(id,prefix==='save');select.value=id;
    container.classList.add('hidden');toast(`Categoría «${name}» creada y seleccionada.`);
  }
  function inlineCreateHTML(prefix){return `<div id="${prefix}-inline" class="inline-category hidden"><label class="field"><span>Nueva categoría</span><input name="newname" maxlength="42" placeholder="Ej. Viagogo, Películas, Trabajo..."></label><label class="field emoji-field"><span>Emoji de respaldo</span><input name="newemoji" maxlength="6" value="📁"></label><button type="button" class="btn blue sm" id="${prefix}-create">Crear y seleccionar</button></div>`}
  function moveItemCategory(id){
    const item=state.items.find(x=>x.id===id);if(!item)return;
    modalHTML(`<div class="modal-head"><div><h2>Mover a una categoría</h2><p class="lead">${esc(item.title)}</p></div><button type="button" class="icon-btn" data-action="modal-close">×</button></div><form id="move-form"><label class="field"><span>Destino</span><select name="category" id="move-select">${categoryOptions(item.category)}</select></label><button type="button" class="category-add-inline" id="move-new">＋ Crear otra categoría</button>${inlineCreateHTML('move')}<div class="modal-foot"><button type="button" class="btn" data-action="modal-close">Cancelar</button><button type="submit" class="btn primary">Mover página</button></div></form>`);
    $('#move-new').addEventListener('click',()=>$('#move-inline').classList.toggle('hidden'));
    $('#move-create').addEventListener('click',()=>createInlineCategory($('#move-select'),'move',item.url).catch(e=>toast(e.message,true)));
    $('#move-form').addEventListener('submit',async e=>{e.preventDefault();const category=$('#move-select').value;await mutate(d=>{const x=d.items.find(z=>z.id===id);if(x){x.category=category;x.updatedAt=Date.now()}});closeModal();toast('Página movida a «'+catById(category).name+'».')});
  }
  async function selectCategoryToSave(action){
    let tabs=[];
    if(action==='save'||action==='save-close')tabs=[await activeTab()];
    else {const win=await focusedWindow();tabs=(await api.tabs.query({windowId:win.id})).filter(t=>urlValid(t.url));}
    if(!tabs.length)throw Error('No hay páginas web para guardar.');
    showSaveChooser(tabs,action);
  }
  function showSaveChooser(tabs,action){
    const side=action==='side-save'||action==='side-save-close';
    const multi=action==='save-window-close', close=action==='save-close'||multi||action==='side-save-close';
    const guessed=multi?'auto':(currentCat!=='all'&&currentCat!=='favorites'?currentCat:guessCategory(tabs[0].url,tabs[0].title));
    const count=tabs.length;const desc=multi?`Se guardarán ${count} pestañas web; las pestañas fijadas seguirán abiertas.`:esc(tabs[0].title||hostname(tabs[0].url));
    const renameField=multi?'':`<label class="field"><span>Nombre personalizado</span><input id="save-title" maxlength="300" value="${esc(tabs[0].title||hostname(tabs[0].url))}" placeholder="Ej. Mejor oferta de celular"></label>`;
    modalHTML(`<div class="modal-head"><div><div class="mini-eyebrow">✦ ARCHIVAR EN ÓRBITA</div><h2>¿Dónde quieres guardar ${multi?'estas páginas':'esta página'}?</h2><p class="lead">${desc}</p></div><button type="button" class="icon-btn" data-action="modal-close">×</button></div><form id="save-form">${renameField}${side?`<label class="field"><span>Dirección que se guardará</span><input id="save-side-url" type="url" required value="${esc(tabs[0].url)}"><small>Si navegaste dentro del visor, comprueba o pega aquí la dirección exacta de esa página.</small></label>`:''}<label class="field"><span>Categoría</span><select id="save-select" name="category">${categoryOptions(guessed,multi)}</select></label><button type="button" class="category-add-inline" id="save-new">＋ Crear una categoría nueva</button>${inlineCreateHTML('save')}${tagsEditorHTML('save')}<p class="save-hint">${side?(close?'Se guardará el enlace antes de cerrar únicamente el visor lateral.':'El visor seguirá abierto después de guardar.'):close?'Al confirmar, la página se guardará antes de cerrar la pestaña. Se conservan las fijadas.':'La página seguirá abierta después de guardarla.'} Puedes cambiar la categoría más adelante desde cualquier tarjeta.</p><div class="modal-foot"><button type="button" class="btn" data-action="modal-close">Cancelar</button><button type="submit" class="btn primary">${close?'✦ Guardar y cerrar':'＋ Guardar en Órbita'}</button></div></form>`);
    $('#save-select').value=guessed;setupTagsEditor('save');
    $('#save-new').addEventListener('click',()=>{$('#save-inline').classList.toggle('hidden');if(!$('#save-inline').classList.contains('hidden'))$('#save-inline input[name="newname"]').focus()});
    $('#save-create').addEventListener('click',()=>createInlineCategory($('#save-select'),'save',tabs[0]?.url||'').catch(e=>toast(e.message,true)));
    $('#save-form').addEventListener('submit',async e=>{
      e.preventDefault();if(busy)return;busy=true;
      const button=e.currentTarget.querySelector('[type="submit"]');button.disabled=true;
      try{
        const inline=$('#save-inline');
        if(inline&&!inline.classList.contains('hidden')&&inline.querySelector('[name="newname"]').value.trim()){
          await createInlineCategory($('#save-select'),'save',tabs[0]?.url||'');
        }
        const cat=$('#save-select').value;
        const customTitle=!multi?String($('#save-title')?.value||'').trim().slice(0,300):'';
        const selectedTags=readTagsEditor('save');
        if(action==='save-window-close'){
          if(!confirm(`¿Guardar ${count} enlaces y cerrar las pestañas no fijadas? Los formularios sin enviar pueden perderse.`)){button.disabled=false;return}
          await saveMany(tabs,true,true,cat,{},selectedTags);
        }else if(side){
          const url=webUrl($('#save-side-url').value);if(!url)throw Error('Introduce una dirección HTTP o HTTPS válida.');
          await saveMany([{url,title:customTitle||hostname(url)}],false,true,cat,customTitle?{[url]:customTitle}:{},selectedTags);
          if(action==='side-save-close')closeSideViewer();
        }else if(action==='external') await saveMany(tabs,false,true,cat,customTitle?{[tabs[0].url]:customTitle}:{},selectedTags)
        else await saveCurrent(action==='save-close',tabs[0],cat,customTitle,selectedTags);
        closeModal();
      }catch(err){toast(err.message||'No se pudo guardar la página.',true);button.disabled=false}
      finally{busy=false}
    });
  }
  function manageCategories(){
    const rows=state.categories.map((c,i)=>`<div class="category-manage-row" data-cat-target="${esc(c.id)}"><span class="manage-category-grip" draggable="true" data-drag-cat="${esc(c.id)}" title="Arrastrar categoría">⠿</span><span class="category-manage-name">${categoryBadgeMarkup(c)} ${esc(c.name)} <small>${state.items.filter(x=>x.category===c.id).length} enlaces</small></span><div class="category-manage-controls"><button type="button" class="mini-btn" title="Subir" data-action="category-up" data-cat="${esc(c.id)}" ${i===0?'disabled':''}>↑</button><button type="button" class="mini-btn" title="Bajar" data-action="category-down" data-cat="${esc(c.id)}" ${i===state.categories.length-1?'disabled':''}>↓</button><button type="button" class="mini-btn" title="Renombrar" data-action="category-rename" data-cat="${esc(c.id)}">✎</button>${c.id.startsWith('custom-')?`<button type="button" class="mini-btn" title="Eliminar colección" data-action="category-remove" data-cat="${esc(c.id)}">×</button>`:''}</div></div>`).join('');
    modalHTML(`<div class="modal-head"><div><h2>Organizar categorías</h2><p class="lead">Arrastra las categorías desde ⠿ para ordenarlas. También puedes usar las flechas, renombrarlas o eliminarlas.</p></div><button type="button" class="icon-btn" data-action="modal-close">×</button></div><div class="category-manage-list">${rows}</div><div class="modal-foot"><button type="button" class="btn" data-action="new-category">＋ Nueva categoría</button><button type="button" class="btn primary" data-action="modal-close">Listo</button></div>`);
  }
  function renameCategory(id){
    const c=state.categories.find(z=>z.id===id);if(!c)return;
    modalHTML(`<div class="modal-head"><div><h2>Renombrar categoría</h2><p class="lead">Los enlaces que contiene se conservarán. Si defines un sitio, usaremos su logo.</p></div><button type="button" class="icon-btn" data-action="modal-close">×</button></div><form id="rename-category-form"><label class="field"><span>Nombre</span><input name="name" maxlength="42" required value="${esc(c.name)}"></label><label class="field"><span>Sitio principal o enlace (opcional)</span><input name="sourceUrl" placeholder="https://..." value="${esc(c.iconType==='domain'?c.iconValue:'')}"></label><label class="field"><span>Emoji de respaldo</span><input name="emoji" maxlength="6" value="${esc(c.emoji||'📁')}"></label><div class="modal-foot"><button type="button" class="btn" data-action="manage-categories">Volver</button><button type="submit" class="btn primary">Guardar</button></div></form>`);
    $('#rename-category-form').addEventListener('submit',async e=>{e.preventDefault();const f=new FormData(e.currentTarget);await mutate(d=>{const item=d.categories.find(x=>x.id===id);if(item){const name=String(f.get('name')).trim().slice(0,42)||item.name;const emoji=String(f.get('emoji')).trim().slice(0,6)||'📁';const sourceUrl=String(f.get('sourceUrl')||'').trim();const icon=decideCategoryIcon(name,sourceUrl,emoji);item.name=name;item.emoji=emoji;item.iconType=icon.iconType;item.iconValue=icon.iconValue}});manageCategories();toast('Nombre actualizado.')});
  }
  async function reorderCategory(id,delta){
    await mutate(d=>{const ix=d.categories.findIndex(c=>c.id===id),next=ix+delta;if(ix<0||next<0||next>=d.categories.length)return;[d.categories[ix],d.categories[next]]=[d.categories[next],d.categories[ix]]});manageCategories();
  }
  async function reorderItem(id,delta){
    const visible=filtered(),i=visible.findIndex(x=>x.id===id),other=visible[i+delta];if(!other)return;
    await mutate(d=>{const a=d.items.findIndex(x=>x.id===id),b=d.items.findIndex(x=>x.id===other.id);if(a<0||b<0)return;[d.items[a],d.items[b]]=[d.items[b],d.items[a]];d.settings.sort='manual'});
  }
  function settingsModal(){modalHTML(`<div class="modal-head"><div><h2>Configuración y respaldos</h2><p class="lead">Guardado local y sincronización opcional con tu cuenta de Mi Ecosistema.</p></div><button type="button" class="icon-btn" data-action="modal-close">×</button></div><div class="notice">⚠️ Guarda periódicamente un respaldo JSON. Desinstalar la extensión o borrar sus datos puede eliminar tu biblioteca. Las pestañas cerradas no se pueden recuperar desde el historial si el enlace no quedó guardado.</div><div class="settings-list"><label class="setting"><span><b>Fondo más tenue</b><p>Reduce la intensidad de la imagen para mejorar la lectura.</p></span><input type="checkbox" id="soft-wallpaper" ${state.settings.softWallpaper?'checked':''}></label><label class="setting"><span><b>Tarjetas compactas</b><p>Muestra más enlaces por pantalla.</p></span><input type="checkbox" id="compact" ${state.settings.compact?'checked':''}></label><div class="setting"><span><b>Exportar biblioteca</b><p>Descarga todas tus categorías, enlaces y notas.</p></span><button class="btn sm" data-action="export">↓ JSON</button></div><div class="setting"><span><b>Importar respaldo</b><p>Restaurará un respaldo de Órbita y reemplazará la biblioteca actual.</p></span><button class="btn sm" data-action="import">↑ JSON</button><input class="hidden" type="file" accept=".json,application/json" id="file-import"></div><div class="setting"><span><b>Crear una colección</b><p>Por ejemplo: música, artículos o viajes.</p></span><button class="btn sm" data-action="new-category">＋ Crear</button></div></div><div class="modal-foot"><button class="btn primary" data-action="modal-close">Listo</button></div>`);
    $('#soft-wallpaper').addEventListener('change',e=>mutate(d=>{d.settings.softWallpaper=e.target.checked}));$('#compact').addEventListener('change',e=>mutate(d=>{d.settings.compact=e.target.checked}));$('#file-import').addEventListener('change',importJSON);
  }
  async function importJSON(e){const file=e.target.files?.[0];if(!file)return;if(file.size>12_000_000){toast('Archivo demasiado grande.',true);return}try{const parsed=JSON.parse(await file.text());if(!parsed||!Array.isArray(parsed.items)||!Array.isArray(parsed.categories))throw Error('Formato de respaldo incorrecto');const clean=fromMobile(JSON.stringify(parsed));if(!confirm(`¿Reemplazar tus ${state.items.length} enlaces por los ${clean.items.length} de este respaldo? Exporta tu biblioteca actual antes de continuar.`))return;await write(clean);closeModal();toast(`${clean.items.length} enlaces restaurados.`)}catch(err){toast('No se pudo importar: '+err.message,true)}}
  function exportJSON(){
    if(androidApp){location.href='orbita://export';return}
    const content=JSON.stringify(state,null,2),blob=new Blob([content],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='ORBITA_respaldo_'+new Date().toISOString().slice(0,10)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1500);toast('Respaldo descargado.')}
  async function openUrl(url){
    if(prefs.mode==='Blindado' && !url.startsWith(portal+'pulso/'))return toast('Navegación bloqueada en modo Blindado.',true);
    if(androidApp && /^https:/.test(url)){location.href=url;return}
    if(!urlValid(url)){toast('Dirección no permitida.',true);return}try{if(isExtension)await api.tabs.create({url,active:true});else window.open(url,'_blank','noopener,noreferrer')}catch(e){toast('No se pudo abrir. Para archivos locales quizá debas habilitar el acceso a URL de archivo de la extensión.',true)}}
  async function focusedWindow(){if(!isExtension)throw Error('Guardar la pestaña actual requiere instalar la extensión. En esta vista de demostración puedes añadir enlaces manualmente.');return await api.windows.getLastFocused({windowTypes:['normal']})}
  async function activeTab(){const win=await focusedWindow();const arr=await api.tabs.query({active:true,windowId:win.id});if(!arr.length)throw Error('No encontré una pestaña activa.');const t=arr[0];if(!urlValid(t.url))throw Error('Abre primero la página que quieres guardar. Las páginas internas del navegador no se pueden guardar desde aquí.');return t}
  async function saveMany(tabList,closeTabs=false,protectWindow=true,selectedCategory='auto',titleOverrides={},additionalTags=[]){
    const allowed=tabList.filter(t=>urlValid(t.url));if(!allowed.length)throw Error('No hay páginas web guardables en esta ventana.');
    const metaPairs=await Promise.all(allowed.map(async t=>[t.url,await deriveVisualMeta(t)]));
    const metaMap=Object.fromEntries(metaPairs);
    let added=0,duplicates=0,moved=0,retitled=0;
    await mutate(d=>{for(const t of allowed){
      const existing=d.items.find(x=>canonical(x.url)===canonical(t.url));
      const cat=selectedCategory==='auto'?guessCategory(t.url,t.title):selectedCategory;
      const customTitle=String(titleOverrides?.[t.url]||'').trim().slice(0,300);
      const title=customTitle||String(t.title||hostname(t.url)).slice(0,300);
      const meta=metaMap[t.url]||{};const mergedTags=tagsString(additionalTags);
      if(existing){duplicates++;let changed=false;if(selectedCategory!=='auto'&&existing.category!==cat){existing.category=cat;moved++;changed=true}if(customTitle&&existing.title!==customTitle){existing.title=customTitle;retitled++;changed=true}if(meta.favicon&&existing.favicon!==meta.favicon){existing.favicon=meta.favicon;changed=true}if(meta.previewUrl&&existing.previewUrl!==meta.previewUrl){existing.previewUrl=meta.previewUrl;existing.previewKind=meta.previewKind||existing.previewKind||'';changed=true}const allTags=tagsString([...tagList(existing.tags),...tagList(mergedTags)]);if(existing.tags!==allTags){existing.tags=allTags;changed=true}if(changed)existing.updatedAt=Date.now();continue}
      d.items.push({id:uid(),title,url:t.url,category:cat,notes:'',tags:mergedTags,related:[],favorite:false,createdAt:Date.now(),updatedAt:Date.now(),favicon:meta.favicon||'',previewUrl:meta.previewUrl||'',previewKind:meta.previewKind||''});added++;
    }});
    if(closeTabs&&isExtension){
      const toClose=allowed.filter(t=>!t.pinned&&typeof t.id==='number');
      if(toClose.length){try{
        const winId=allowed[0].windowId;const all=await api.tabs.query({windowId:winId});
        const ids=toClose.filter(t=>all.some(z=>z.id===t.id&&z.url===t.url)).map(t=>t.id);
        if(ids.length&&protectWindow&&all.filter(t=>!ids.includes(t.id)).length===0){await api.tabs.create({windowId:winId,url:api.runtime.getURL('dashboard.html'),active:true})}
        if(ids.length)await api.tabs.remove(ids);
      }catch(err){toast('Guardadas, pero alguna pestaña no se pudo cerrar: '+err.message,true)}}
    }
    toast(`${added} nueva${added===1?'':'s'} · ${duplicates} ya existía${duplicates===1?'':'n'}${moved?' · '+moved+' movida(s)':''}${retitled?' · '+retitled+' renombrada(s)':''}${closeTabs?' · Cierre solicitado':''}.`);
  }
  async function saveCurrent(close,t,category,customTitle='',additionalTags=[]){
    await saveMany([t],false,true,category,customTitle?{[t.url]:customTitle}:{},additionalTags);
    if(!close)return;
    if(t.pinned){toast('Guardada. La pestaña fijada se mantuvo abierta.');return}
    // Comprobamos que la misma pestaña todavía tiene la misma dirección antes de cerrarla.
    try{const live=await api.tabs.get(t.id);if(live.url!==t.url){toast('Guardada, pero dejé abierta la pestaña porque cambió su dirección.');return}}
    catch{toast('El enlace quedó guardado. La pestaña ya estaba cerrada.');return}
    const all=await api.tabs.query({windowId:t.windowId});
    if(all.length<=1)await api.tabs.create({windowId:t.windowId,url:api.runtime.getURL('dashboard.html'),active:true});
    try{await api.tabs.remove(t.id)}catch(e){toast('Guardada, pero no pude cerrar la pestaña.',true)}
  }
  async function moveDragItemToCategory(itemId,categoryId){
    if(!state.categories.some(c=>c.id===categoryId))return;
    const item=state.items.find(x=>x.id===itemId);if(!item||item.category===categoryId)return;
    await mutate(d=>{const x=d.items.find(i=>i.id===itemId);if(x){x.category=categoryId;x.updatedAt=Date.now()}});
    toast(`Página movida a «${catById(categoryId).name}».`);
  }
  async function dropReorderItem(srcId,dstId,after=false){
    if(srcId===dstId)return;
    await mutate(d=>{
      const origin=d.items.findIndex(i=>i.id===srcId);
      const destination=d.items.find(i=>i.id===dstId);
      if(origin<0||!destination)return;
      const targetCategory=destination.category;
      const [moving]=d.items.splice(origin,1);
      moving.category=targetCategory;moving.updatedAt=Date.now();
      const targetIndex=d.items.findIndex(i=>i.id===dstId);
      if(targetIndex<0)return;
      d.items.splice(targetIndex+(after?1:0),0,moving);
      d.settings.sort='manual';
    });toast('Orden actualizado.');
  }
  async function dropReorderCategory(srcId,dstId,after=false){
    if(srcId===dstId)return;
    await mutate(d=>{
      const origin=d.categories.findIndex(c=>c.id===srcId);
      if(origin<0||d.categories.every(c=>c.id!==dstId))return;
      const [moving]=d.categories.splice(origin,1);
      const targetIndex=d.categories.findIndex(c=>c.id===dstId);
      d.categories.splice(targetIndex+(after?1:0),0,moving);
    });
    if(modal&&$('.category-manage-list'))manageCategories();
    toast('Categorías reordenadas.');
  }
  function clearDragClasses(){document.querySelectorAll('.drop-target,.drag-source').forEach(el=>el.classList.remove('drop-target','drag-source'))}
  function setupDragDrop(){
    document.addEventListener('dragstart',e=>{
      const source=e.target.closest('[data-drag-item],[data-drag-cat]');if(!source)return;
      dragged=source.hasAttribute('data-drag-item')?{kind:'item',id:source.dataset.dragItem}:{kind:'category',id:source.dataset.dragCat};
      const parent=source.closest('.link-card,.nav-item,.category-manage-row');parent?.classList.add('drag-source');
      if(e.dataTransfer){e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain','orbita');}
    });
    document.addEventListener('dragover',e=>{
      if(!dragged)return;
      const nav=e.target.closest('.nav-item[data-cat],.category-manage-row[data-cat-target]');
      const card=e.target.closest('.link-card[data-item]');
      let target=null;
      if(nav){const targetCat=nav.dataset.cat||nav.dataset.catTarget;
        if(dragged.kind==='item'&&state.categories.some(c=>c.id===targetCat))target=nav;
        if(dragged.kind==='category'&&state.categories.some(c=>c.id===targetCat)&&targetCat!==dragged.id)target=nav;
      }else if(card&&dragged.kind==='item'&&card.dataset.item!==dragged.id)target=card;
      if(!target)return;
      e.preventDefault();if(e.dataTransfer)e.dataTransfer.dropEffect='move';
      document.querySelectorAll('.drop-target').forEach(el=>{if(el!==target)el.classList.remove('drop-target')});
      target.classList.add('drop-target');
    });
    document.addEventListener('drop',async e=>{
      if(!dragged)return;
      const drag=dragged;dragged=null;
      const nav=e.target.closest('.nav-item[data-cat],.category-manage-row[data-cat-target]');
      const card=e.target.closest('.link-card[data-item]');
      const targetCat=nav?.dataset.cat||nav?.dataset.catTarget;
      clearDragClasses();
      if(nav&&state.categories.some(c=>c.id===targetCat)){
        if(drag.kind==='item'){e.preventDefault();await moveDragItemToCategory(drag.id,targetCat)}
        else if(drag.kind==='category'){e.preventDefault();const rect=nav.getBoundingClientRect();const horizontal=view==='sidebar'&&!nav.classList.contains('category-manage-row');const ratio=horizontal?(e.clientX-rect.left)/Math.max(rect.width,1):(e.clientY-rect.top)/Math.max(rect.height,1);const sourceIndex=state.categories.findIndex(c=>c.id===drag.id),destIndex=state.categories.findIndex(c=>c.id===targetCat);const after=ratio>.57?true:ratio<.43?false:sourceIndex<destIndex;await dropReorderCategory(drag.id,targetCat,after)}
      }else if(card&&drag.kind==='item'){
        e.preventDefault();const rect=card.getBoundingClientRect();const ratio=(e.clientY-rect.top)/Math.max(rect.height,1);const visible=filtered(),sourceIndex=visible.findIndex(x=>x.id===drag.id),destIndex=visible.findIndex(x=>x.id===card.dataset.item);const after=ratio>.57?true:ratio<.43?false:sourceIndex<destIndex;await dropReorderItem(drag.id,card.dataset.item,after);
      }
    });
    document.addEventListener('dragend',()=>{dragged=null;clearDragClasses()});
  }
  async function dispatch(action,elem){if(busy&&['save','save-close','save-window-close'].includes(action))return;
    const id=elem.dataset.id;const item=()=>state.items.find(x=>x.id===id);
    try{switch(action){
      case 'filter':currentCat=elem.dataset.cat;render();break;
      case 'toggle-fav':onlyFav=!onlyFav;render();break;
      case 'tag-filter':activeTag=activeTag.toLocaleLowerCase('es')===String(elem.dataset.tag||'').toLocaleLowerCase('es')?'':String(elem.dataset.tag||'');render();break;
      case 'notes':openNotes.has(id)?openNotes.delete(id):openNotes.add(id);render();break;
      case 'edit':editItem(id);break;
      case 'add':editItem();break;
      case 'settings':settingsModal();break;
      case 'modal-close':closeModal();break;
      case 'new-category':createCategory();break;
      case 'manage-categories':manageCategories();break;
      case 'category-up':await reorderCategory(elem.dataset.cat,-1);break;
      case 'category-down':await reorderCategory(elem.dataset.cat,1);break;
      case 'category-rename':renameCategory(elem.dataset.cat);break;
      case 'category-remove':{const cat=elem.dataset.cat,c=state.categories.find(x=>x.id===cat),count=state.items.filter(x=>x.category===cat).length;if(c&&cat.startsWith('custom-')&&confirm(`¿Eliminar «${c.name}»? Sus ${count} enlace(s) pasarán a «Otros».`)){await mutate(d=>{d.categories=d.categories.filter(x=>x.id!==cat);d.items.forEach(x=>{if(x.category===cat)x.category='otros'})});if(currentCat===cat)currentCat='otros';manageCategories();toast('Categoría eliminada; enlaces conservados.')}break}
      case 'move-category':moveItemCategory(id);break;
      case 'move-up':await reorderItem(id,-1);break;
      case 'move-down':await reorderItem(id,1);break;
      case 'star':await mutate(d=>{const x=d.items.find(z=>z.id===id);if(x)x.favorite=!x.favorite});break;
      case 'delete':if(item()&&confirm(`¿Eliminar «${item().title}» de tu biblioteca? Esto no cierra ninguna pestaña.`)){await mutate(d=>{d.items=d.items.filter(x=>x.id!==id)});toast('Enlace eliminado.')}break;
      case 'related':{const x=item(),l=x?.related?.[Number(elem.dataset.idx)];if(l)await openUrl(l.url);break}
      case 'thumbnails':
        if(isExtension && api.permissions?.request){
          try{await api.permissions.request({origins:['https://*/*','http://*/*']})}catch{}
        }
        await updateThumbnails();break;
      case 'link-settings':location.href='orbita://link-settings';break;
      case 'cloud':await cloudPanel();break;
      case 'feed':case 'protection':feedPanel();break;
      case 'videos':videosOnly=!videosOnly;render();break;
      case 'video-clock':if(item())showVideoClock(item());break;
      case 'brave-private':if(item())await bravePrivate(item().url);break;
      case 'play':case 'open':
        if(item() && identify(item().url))begin([item()]);
        else if(item())await openUrl(item().url);
        break;
      case 'side-view':if(item()){if(identify(item().url))begin([item()]);else showSideViewer(item().url,item().title)}break;
      case 'save':case 'save-close':case 'save-window-close':await selectCategoryToSave(action);break;
      case 'export':exportJSON();break;
      case 'import':$('#file-import')?.click();break;
      case 'full':if(isExtension)await api.tabs.create({url:api.runtime.getURL('dashboard.html'),active:true});else window.open('dashboard.html','_blank','noopener,noreferrer');break;
      default:break;
    }}catch(err){toast(err.message||'Ocurrió un error inesperado.',true)}
  }

  // Órbita Web: el iframe vive en el panel global, no en cada pestaña.
  const WEB_KEY='orbita-web-v1';
  let webEntries=[], webIndex=-1, webMode='library', webReady=false;
  function webUrl(raw){try{const u=new URL(String(raw).trim());return ['http:','https:'].includes(u.protocol)&&!u.username&&!u.password?u.href:''}catch{return ''}}
  function addressToUrl(raw){
    const input=String(raw||'').trim();if(!input)return '';
    if(/^[a-z][a-z\d+.-]*:/i.test(input)&&!/^https?:/i.test(input)&&! /^(?:localhost|[a-z\d.-]+\.[a-z\d.-]+):\d+(?:[/?#]|$)/i.test(input))return '';
    if(/^https?:/i.test(input))return webUrl(input);
    if(!/\s/.test(input)&&(/^(localhost|\d{1,3}(?:\.\d{1,3}){3})(?:[:/]|$)/i.test(input)||/^[^/]+\.[^/]+/.test(input)))return webUrl('https://'+input);
    return 'https://www.google.com/search?q='+encodeURIComponent(input);
  }
  function persistWeb(){if(!webReady)return;const value={entries:webEntries.slice(-40),index:webIndex,mode:webMode};
    if(isExtension)api.storage.local.set({[WEB_KEY]:value}).catch(console.warn);else try{localStorage.setItem(WEB_KEY,JSON.stringify(value))}catch{}
  }
  function setSideMode(mode,remember=true){
    if(view!=='sidebar'||!$('#orbita-web-tabs'))return;
    if(mode==='web' && prefs.mode==='Blindado'){toast('Navegador desactivado en Blindado.');mode='library'}
    webMode=mode==='web'?'web':'library';const web=webMode==='web';
    $('#orbita-library').hidden=web;$('#orbita-side-tools').hidden=!web;
    $('#web-tab').setAttribute('aria-selected',String(web));$('#library-tab').setAttribute('aria-selected',String(!web));
    document.body.classList.toggle('orbita-web-active',web);
    if(web)window.scrollTo(0,0);
    if(remember)persistWeb();
  }
  function currentWeb(){return webEntries[webIndex]||null}
  function syncWebControls(){
    const entry=currentWeb();$('#side-address').value=entry?.url||'';
    $('#side-view-title').textContent=entry?.title||'Navegador web';
    $('#side-back').disabled=webIndex<=0;$('#side-forward').disabled=webIndex<0||webIndex>=webEntries.length-1;
    for(const id of ['side-reload','side-save','side-save-close','side-full','side-close'])$('#'+id).disabled=!entry;
    $('#side-empty').hidden=!!entry;$('#side-frame').hidden=!entry;$('#side-hint').hidden=!entry;
  }
  function loadWebEntry(){
    const entry=currentWeb();syncWebControls();const frame=$('#side-frame');if(!entry){frame.src='about:blank';return;}
    let target=entry.url;const parsed=new URL(entry.url);
    if(['www.youtube.com','youtube.com','m.youtube.com','youtu.be'].includes(parsed.hostname)){const id=parsed.hostname==='youtu.be'?parsed.pathname.split('/')[1]:parsed.searchParams.get('v')||parsed.pathname.match(/^\/(?:shorts|embed)\/([^/]+)/)?.[1];if(id&&/^[\w-]{11}$/.test(id))target='https://www.youtube.com/embed/'+id;}
    frame.src=target;
  }
  function showSideViewer(url,title){
    if(prefs.mode==='Blindado')return toast('Navegación bloqueada en modo Blindado.');
    if(identify(url)){const saved=state.items.find(x=>canonical(x.url)===canonical(url));if(saved)return begin([saved])}
    
    if(view!=='sidebar'||!$('#side-frame'))return;const clean=webUrl(url);
    if(!clean){toast('El navegador admite direcciones HTTP y HTTPS.',true);return;}
    if(currentWeb()?.url!==clean){webEntries=webEntries.slice(0,webIndex+1);webEntries.push({url:clean,title:String(title||hostname(clean)).slice(0,300)});if(webEntries.length>40)webEntries.shift();webIndex=webEntries.length-1;}
    setSideMode('web',false);loadWebEntry();persistWeb();
  }
  function closeSideViewer(){webEntries=[];webIndex=-1;loadWebEntry();setSideMode('library');}
  async function restoreSideViewer(){
    if(view!=='sidebar')return;
    try{const saved=isExtension?(await api.storage.local.get(WEB_KEY))[WEB_KEY]:JSON.parse(localStorage.getItem(WEB_KEY)||'null');
      if(saved&&Array.isArray(saved.entries)){webEntries=saved.entries.filter(x=>x&&webUrl(x.url)).slice(-40).map(x=>({url:webUrl(x.url),title:String(x.title||hostname(x.url)).slice(0,300)}));webIndex=Math.min(webEntries.length-1,Math.max(-1,Number.isInteger(saved.index)?saved.index:webEntries.length-1));webMode=saved.mode==='web'?'web':'library';}
    }catch(e){console.warn(e)}
    webReady=true;if(prefs.mode==='Blindado')webEntries=[];loadWebEntry();setSideMode(webMode,false);
  }
  function installSideViewer(){
    if(view!=='sidebar')return;
    const top=$('.topbar'), library=document.createElement('div');library.id='orbita-library';
    for(let n=top.nextElementSibling;n;){const next=n.nextElementSibling;library.append(n);n=next;}
    top.after(library);
    const tabs=document.createElement('div');tabs.id='orbita-web-tabs';tabs.setAttribute('role','tablist');tabs.setAttribute('aria-label','Vistas de Órbita');
    tabs.innerHTML=`<button type="button" id="library-tab" role="tab" aria-controls="orbita-library" aria-selected="true">▤ Biblioteca</button><button type="button" id="web-tab" role="tab" aria-controls="orbita-side-tools" aria-selected="false">◎ Navegador</button>`;
    top.after(tabs);library.setAttribute('role','tabpanel');library.setAttribute('aria-labelledby','library-tab');
    const area=document.createElement('section');area.id='orbita-side-tools';area.hidden=true;area.setAttribute('role','tabpanel');area.setAttribute('aria-labelledby','web-tab');
    area.innerHTML=`<form id="side-address-form"><label class="sr-only" for="side-address">Dirección o búsqueda web</label><input id="side-address" type="text" autocomplete="off" spellcheck="false" placeholder="Pega una URL o busca en Google"><button type="submit" class="btn primary" title="Ir">Ir ↵</button></form>
    <div class="side-toolbar"><button type="button" id="side-back" class="btn" title="Dirección anterior de Órbita" aria-label="Atrás">←</button><button type="button" id="side-forward" class="btn" title="Siguiente dirección de Órbita" aria-label="Adelante">→</button><button type="button" id="side-reload" class="btn" title="Recargar dirección" aria-label="Recargar">↻</button><button type="button" id="side-pick" class="btn" title="Abrir una pestaña existente en el visor">▣ Pestañas</button><button type="button" id="side-full" class="btn" title="Abrir dirección en pestaña normal">↗</button><button type="button" id="side-close" class="btn" title="Cerrar solo la página del visor" aria-label="Cerrar página">×</button></div>
    <div class="side-savebar"><button type="button" class="btn" id="side-save">＋ Guardar</button><button type="button" class="btn primary" id="side-save-close">✦ Guardar y cerrar</button></div>
    <div id="side-view-title" class="side-view-title" aria-live="polite">Navegador web</div>
    <div id="side-empty"><span class="web-symbol">◎</span><h2>Tu web, al lado.</h2><p>Introduce una dirección, busca o elige una pestaña abierta. Cambia a Biblioteca sin cerrar el visor.</p><p class="side-hint">Los sitios que bloquean marcos solo se pueden abrir como pestaña normal.</p></div>
    <iframe id="side-frame" title="Página secundaria" hidden referrerpolicy="strict-origin-when-cross-origin" sandbox="allow-scripts allow-same-origin allow-forms allow-presentation" allow="fullscreen"></iframe>
    <p id="side-hint" class="side-hint" hidden>Si no carga, pulsa ↗ para abrir la dirección en una pestaña normal. La barra e historial muestran las direcciones abiertas desde Órbita; los enlaces internos y redirecciones de otros sitios pueden no reflejarse. Para guardar otra dirección, pégala en el diálogo.</p>`;
    tabs.after(area);
    $('#library-tab').addEventListener('click',()=>setSideMode('library'));
    $('#web-tab').addEventListener('click',()=>setSideMode('web'));
    $('#side-address-form').addEventListener('submit',e=>{e.preventDefault();const url=addressToUrl($('#side-address').value);if(!url){toast('Introduce una dirección o búsqueda válida.',true);return;}showSideViewer(url,hostname(url));});
    $('#side-back').addEventListener('click',()=>{if(webIndex>0){webIndex--;loadWebEntry();persistWeb()}});
    $('#side-forward').addEventListener('click',()=>{if(webIndex<webEntries.length-1){webIndex++;loadWebEntry();persistWeb()}});
    $('#side-reload').addEventListener('click',()=>loadWebEntry());
    $('#side-pick').addEventListener('click',async()=>{try{const win=await focusedWindow();const tabs=(await api.tabs.query({windowId:win.id})).filter(t=>webUrl(t.url));if(!tabs.length){toast('No hay pestañas web abiertas.');return}modalHTML(`<div class="modal-head"><div><h2>Ver pestaña abierta</h2><p class="lead">Carga su dirección en el navegador de Órbita. La pestaña original seguirá abierta.</p></div><button type="button" class="icon-btn" data-action="modal-close">×</button></div><div class="side-tab-list">${tabs.map((t,i)=>`<button type="button" class="btn" data-side-index="${i}">${esc(t.title||t.url)}</button>`).join('')}</div>`);document.querySelectorAll('[data-side-index]').forEach(b=>b.addEventListener('click',()=>{const t=tabs[Number(b.dataset.sideIndex)];closeModal();showSideViewer(t.url,t.title)}))}catch(e){toast(e.message,true)}});
    $('#side-full').addEventListener('click',()=>{if(currentWeb())openUrl(currentWeb().url)});
    $('#side-close').addEventListener('click',closeSideViewer);
    for(const [id,action] of [['side-save','side-save'],['side-save-close','side-save-close']])$('#'+id).addEventListener('click',()=>{const entry=currentWeb();if(entry)showSaveChooser([entry],action)});
    syncWebControls();
  }

  // A local baseline allows independent changes from two devices to merge.
  const cloudURL='https://lrwiqqkcwsizrbtytbqw.supabase.co';
  const pubKey='sb_publishable_jldukrUoL7tApyQyWFJ_5w_FaMpyK9y';
  const accountKey='orbita.auth.2', baseKey='orbita.base.2';
  const local = {
    async get(key){return isExtension?(await api.storage.local.get(key))[key]:JSON.parse(localStorage.getItem(key)||'null')},
    async set(key,value){if(isExtension)await api.storage.local.set({[key]:value});else localStorage.setItem(key,JSON.stringify(value))}
  };
  const locked=(name,fn)=>navigator.locks.request('orbita-'+name,fn);
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  function mergeList(prior,here,there){
    const old=new Map(prior.map(x=>[x.id,x])), remote=new Map(there.map(x=>[x.id,x])), mine=new Map(here.map(x=>[x.id,x]));
    const ids=items=>items.map(x=>x.id);
    const remoteOrder=same(ids(prior).filter(id=>mine.has(id)),ids(here).filter(id=>old.has(id)));
    const order=remoteOrder?[...ids(there),...ids(here)]:[...ids(here),...ids(there)];
    const result=[];
    for(const id of new Set(order)){
      const a=mine.get(id),b=remote.get(id),prev=old.get(id);
      if(!a || !b){
        if(!prev || !same(prev,a||b)) result.push(a||b);
        continue;
      }
      const row={...b};
      for(const k of Object.keys(a)){
        if(same(a[k],prev?.[k]) || same(a[k],b[k])) continue;
        if(!prev || same(b[k],prev[k]))row[k]=a[k];
        else if(k==='tags')row[k]=tagsString([...tagList(a[k]),...tagList(b[k])]);
        else if(k==='notes')row[k]=[b[k],a[k]].filter(Boolean).join('\n\n');
        else if(k==='watch')row[k]=a[k].at>b[k].at?a[k]:b[k];
        else if(k==='updatedAt')row[k]=Math.max(a[k],b[k]);
        else if(k==='related')row[k]=[...new Map([...a[k],...b[k]].map(v=>[v.url,v])).values()];
        else throw Error('Ediciones simultáneas en «'+(a.title||a.name)+'». Revisa ambas copias.');
      }
      result.push(row);
    }
    return result;
  }
  function combine(base,here,there){
    if(!there)return here;
    if(!here.items.length && !base && same(here.categories,CATS))return there;
    const items=mergeList(base?.items||[],here.items,there.items);
    if(items.length>10000)throw Error('Límite de 10.000 enlaces. Exporta una copia.');
    const categories=mergeList(base?.categories||CATS,here.categories,there.categories);
    const feeds=mergeList(base?.feeds||[],here.feeds,there.feeds);
    return normalize({...there,items,categories,feeds,settings:base&&!same(here.settings,base.settings)?here.settings:there.settings});
  }
  function fromMobile(raw){
    const data=JSON.parse(raw);
    if(!Array.isArray(data?.items)||!Array.isArray(data?.categories)||data.items.length>10000)throw Error('Revisa tu respaldo móvil en la versión anterior.');
    for(const c of data.categories)if(c.id==='general')c.id='custom-general';
    for(const x of data.items)if(x.category==='general')x.category='custom-general';
    const clean=normalize(data);
    if(clean.items.length!==data.items.length)throw Error('El respaldo móvil contiene enlaces incompatibles.');
    return clean;
  }
  let syncTimer, syncing=false;
  function cloudLabel(value){const el=$('#cloudLabel');if(el)el.textContent=value}
  function scheduleSync(){clearTimeout(syncTimer);syncTimer=setTimeout(syncNow,1300)}
  async function request(path,body,token){
    const res=await fetch(cloudURL+path,{method:body?'POST':'GET',headers:{apikey:pubKey,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(13000)});
    if(!res.ok){
      if(res.status===401 || path.startsWith('/auth/'))throw Error('Revisa tu correo y contraseña o vuelve a iniciar sesión.');
      const error=await res.json().catch(()=>({}));
      if(error.code==='P0001')throw Error('Reintento');
      throw Error('Respuesta de la nube '+res.status);
    }
    return res.json();
  }
  let lastError='';
  async function syncNow(){
    if(syncing)return;
    syncing=true;
    try{
      await locked('sync',async()=>{
        let auth=await local.get(accountKey);
        if(!auth){cloudLabel('Conectar nube');return}
        cloudLabel('Sincronizando…');
        if(auth.expires_at<Date.now()/1000+100){
          auth=await request('/auth/v1/token?grant_type=refresh_token',{refresh_token:auth.refresh_token});
          await local.set(accountKey,auth);
        }
        const user=auth.user.id;
        const base=await local.get(baseKey);
        if(base && base.user!==user)throw Error('Esta copia local pertenece a otra cuenta.');
        const [remote]=await request('/rest/v1/app_snapshots?app_id=eq.orbita-v2&select=revision,payload&limit=1',null,auth.access_token);
        const raw=remote?.payload?.keys?.[KEY];
        if(remote && !raw)throw Error('Formato remoto desconocido.');
        const there=raw?fromMobile(raw):null;
        const here=await read();
        let merged=combine(base?.data,here,there);
        if(!base){
          const [prior]=await request('/rest/v1/app_snapshots?app_id=eq.orbita&select=payload&limit=1',null,auth.access_token);
          const previous=prior?.payload?.keys?.['orbita-mobile-v1']||prior?.payload?.keys?.[KEY];
          if(previous && !remote)merged=combine(null,merged,fromMobile(previous));
        }
        if(!same(merged,there)){
          const payload={schema:2,keys:{[KEY]:JSON.stringify(merged)}};
          await request('/rest/v1/rpc/save_app_snapshot',{p_app_id:'orbita-v2',p_payload:payload,p_expected_revision:remote?.revision||0},auth.access_token);
        }
        await locked('data',async()=>{
          const latest=await read();
          const next=same(latest,here)?merged:combine(here,latest,merged);
          if(!same(latest,next))await write(next,false);
          if(!same(base?.data,merged))await local.set(baseKey,{user,data:merged});
          if(!same(next,merged))scheduleSync();
        });
        lastError='';cloudLabel('Al día');
      });
    }catch(e){
      lastError=e.message;
      if(lastError==='Reintento')scheduleSync();
      cloudLabel('Pendiente');
    }finally{syncing=false}
  }
  async function cloudPanel(){
    const auth=await local.get(accountKey);
    modalHTML('<div class="modal-head"><h2>Biblioteca privada</h2><button class="icon-btn" data-action="modal-close">×</button></div>'+
      (lastError?'<p role="alert">'+esc(lastError)+'</p>':'')+
      (auth?'<p>'+esc(auth.user.email)+'</p><div class="modal-foot"><button class="btn" id="disconnect">Desconectar</button><button class="btn primary" id="now">Sincronizar ahora</button></div>':
      '<p class="lead">Usa tu cuenta de Mi Ecosistema en cada dispositivo. Se combinarán tus enlaces y colecciones con la copia privada de ÓRBITA.</p><form id="login"><label class="field">Correo<input type="email" name="email" required autocomplete="username"></label><label class="field">Contraseña<input type="password" required name="password" autocomplete="current-password"></label><button class="btn primary">Conectar y sincronizar</button></form>')+
      '<p class="lead">Se conserva una copia local en este dispositivo al desconectar.</p>');
    $('#login')?.addEventListener('submit',async e=>{
      e.preventDefault();
      const data=Object.fromEntries(new FormData(e.target));
      const button=e.target.querySelector('button');button.disabled=true;
      try{
        const session=await request('/auth/v1/token?grant_type=password',data);
        const base=await local.get(baseKey);
        if(base && base.user!==session.user.id)throw Error('Esta biblioteca pertenece a otra cuenta.');
        await local.set(accountKey,session);
        closeModal();await syncNow();
        if(lastError)toast(lastError,true);
      }catch(err){toast(err.message,true)}finally{button.disabled=false}
    });
    $('#now')?.addEventListener('click',async()=>{closeModal();await syncNow();toast(lastError||'Sincronización terminada.',!!lastError)});
    $('#disconnect')?.addEventListener('click',async()=>{
      await locked('sync',async()=>{await local.set(accountKey,null)});
      closeModal();cloudLabel('Conectar nube');
    });
  }

  const androidApp=navigator.userAgent.includes('OrbitaAndroid/2');
  const portal='https://estructura2500-ship-it.github.io/Mi-Ecosistema/ecosistema-personal/apps/';
  const platforms=['YouTube','TikTok','Instagram','Facebook','Vimeo','Directo'];
  const preferences={mode:'Estricto',mins:15,count:10,auto:false,swipe:true,loop:false,speed:1,sort:'Manual',include:'',exclude:'',platform:'',shape:'',category:'',purpose:''};
  let prefs={...preferences,...JSON.parse(localStorage.getItem('orbita.player')||'{}')};
  function identify(url){
    try{
      const u=new URL(url), p=u.pathname, host=u.hostname;
      const site=name=>host===name||host.endsWith('.'+name);
      if(!/^https?:$/.test(u.protocol)||u.username||u.password)return;
      const vertical=/\/(shorts|reels?|video)\//.test(p);
      if(site('youtube.com')||site('youtube-nocookie.com')||site('youtu.be')){
        const key=site('youtu.be')?p.split('/')[1]:u.searchParams.get('v')||p.match(/^\/(?:shorts|live|embed)\/([\w-]+)/)?.[1];
        if(/^[\w-]{11}$/.test(key||''))return {type:'YouTube',key,vertical,source:'https://www.youtube.com/watch?v='+key};
      }
      if(site('tiktok.com') && (/\/video\/|^\/t\//.test(p)||/^(vm|vt)\./.test(host)))return {type:'TikTok',key:p.match(/\/video\/(\d+)/)?.[1],vertical:true};
      if(site('instagram.com') && /\/(reels?|p|tv|share)\/[\w-]+/.test(p))return {type:'Instagram',key:p.match(/\/(?:reels?|p|tv)\/([\w-]+)/)?.[1],vertical};
      if((site('facebook.com')&&/\/(reel|watch|videos|share\/[vr])\b/.test(p))||site('fb.watch'))return {type:'Facebook',vertical};
      if(site('vimeo.com')&&/^\/(?:video\/)?\d+/.test(p))return {type:'Vimeo',key:p.match(/\d+/)[0],vertical:false};
      if(/\.(mp4|m4v|webm|ogv|mov)$/i.test(p))return {type:'Directo'};
    }catch{}
  }
  function canonical(url){
    const video=identify(url);
    return video?.key ? video.type+'-'+video.key : url;
  }
  const cleanWatch=w=>({at:+w?.at||0,pos:Math.max(0,+w?.pos||0),seen:!!w?.seen,method:String(w?.method||'').slice(0,30)});
  const cleanFeeds=feeds=>(Array.isArray(feeds)?feeds:[]).filter(f=>f && typeof f.id==='string' && typeof f.name==='string').map(f=>({id:f.id,name:f.name.slice(0,60),options:Object.fromEntries(Object.entries(preferences).filter(([k,v])=>k!=='mode' && typeof f.options?.[k]===typeof v).map(([k])=>[k,f.options[k]]))}));
  const clock=n=>Math.floor(n/60)+':'+String(Math.floor(n%60)).padStart(2,'0');
  const btn=(title,action,main=false)=>'<button type="button" class="btn '+(main?'primary':'')+'" data-vid="'+action+'">'+title+'</button>';
  function playButton(x){
    const v=identify(x.url);
    return v?'<button class="playLink" data-action="play" data-id="'+esc(x.id)+'">▶ '+v.type+(x.watch.pos?' · '+clock(x.watch.pos):x.watch.seen?' · Visto':'')+'</button>':'';
  }
  function buildList(opt){
    const lower=s=>s.toLocaleLowerCase('es');
    const include=tagList(opt.include).map(lower),exclude=tagList(opt.exclude).map(lower);
    const list=state.items.filter(x=>{
      const v=identify(x.url),tags=tagList(x.tags).map(lower);
      if(!v || (opt.mode==='Blindado' && v.type!=='Directo') || (opt.category && x.category!==opt.category) || (opt.platform && v.type!==opt.platform))return false;
      if(opt.shape && (opt.shape==='Vertical')!==!!v.vertical)return false;
      if(include.length && !include.some(t=>tags.includes(t)))return false;
      if(exclude.some(t=>tags.includes(t)))return false;
      if(opt.sort==='Favoritos')return x.favorite;
      if(opt.sort==='Pendientes')return !x.watch.seen;
      if(opt.sort==='Continuar viendo')return x.watch.pos>0;
      if(opt.sort==='Repaso')return x.watch.seen;
      return true;
    });
    if(opt.sort==='Aleatorio')for(let i=list.length-1;i>0;i--){
      const j=Math.floor(Math.random()*(i+1));[list[i],list[j]]=[list[j],list[i]];
    }
    if(['Descubrimiento','Repaso'].includes(opt.sort))list.sort((a,b)=>(a.watch.at||a.createdAt)-(b.watch.at||b.createdAt));
    if(opt.sort==='Continuar viendo')list.sort((a,b)=>b.watch.at-a.watch.at);
    return list.slice(0,opt.count||list.length);
  }
  function feedPanel(seed=prefs,selected=''){
    const o={...preferences,...seed};
    const select=(k,label,values)=>'<label>'+label+'<select name="'+k+'">'+values.map(value=>{
      const [v,title]=Array.isArray(value)?value:[value,value];
      return '<option value="'+esc(v)+'" '+(String(o[k])===String(v)?'selected':'')+'>'+esc(title)+'</option>';
    }).join('')+'</select></label>';
    const field=(k,label,attr='')=>'<label>'+label+'<input name="'+k+'" value="'+esc(o[k])+'" '+attr+'></label>';
    const check=(k,label)=>'<label class="switch"><input type="checkbox" name="'+k+'" '+(o[k]?'checked':'')+'>'+label+'</label>';
    modalHTML('<div class="modal-head"><h2>Mi feed</h2><button class="icon-btn" data-action="modal-close">×</button></div>'+
      '<div class="presets"><button data-preset="">Todos</button>'+state.feeds.map(f=>'<button data-preset="'+esc(f.id)+'">'+esc(f.name)+'</button>').join('')+'</div>'+
      '<form class="feedform" id="feedform">'+
      select('mode','Protección',['Flexible','Estricto','Blindado'])+select('sort','Reproducción',['Manual','Aleatorio','Pendientes','Continuar viendo','Descubrimiento','Repaso','Entrenamiento','Favoritos'])+
      '<small class="wide" id="policy"></small>'+
      select('category','Colección',[['','Todas'],...state.categories.map(c=>[c.id,c.name])])+select('platform','Plataforma',[['','Todas'],...platforms])+
      field('include','Incluir etiquetas','list="alltags" placeholder="Basket, patinaje"')+field('exclude','Excluir etiquetas','list="alltags" placeholder="Humor, vistos"')+
      '<datalist id="alltags">'+tagsEverywhere().map(t=>'<option value="'+esc(t)+'">').join('')+'</datalist>'+
      select('shape','Formato estimado',[['','Todos'],'Vertical','Horizontal'])+select('speed','Velocidad',[0.25,0.5,0.75,1,1.25,1.5,2])+
      field('mins','Minutos','type="number" min="0" max="720" required')+field('count','Videos','type="number" min="0" max="10000" required')+
      check('auto','Avance automático')+check('swipe','Deslizar para cambiar')+check('loop','Repetir video')+
      field('purpose','Objetivo','maxlength="80" placeholder="Practicar frenado"')+
      '<small class="wide">0 permite una sesión sin ese límite. Los controles disponibles dependen de la fuente. Desliza en los márgenes del visor o usa las flechas.</small>'+
      '<small id="metrics" class="wide"></small><div class="wide feedBtns">'+btn('Guardar feed','save')+(selected?btn('Eliminar','remove'):'')+btn('Aplicar','apply')+'<button class="btn primary" id="start">Empezar</button></div></form>');
    const form=$('#feedform');
    function options(){
      const opts={};
      for(const [k,v] of Object.entries(preferences)){
        const input=form.elements[k];
        opts[k]=typeof v==='boolean'?input.checked:typeof v==='number'?Number(input.value):input.value;
      }
      return opts;
    }
    function update(){
      const opt=options();
      $('#policy').textContent=({Blindado:'Solo archivos de video directos. Se bloquean las salidas externas y se exigen ambos límites.',Estricto:'El original requiere confirmación. El reproductor oficial puede incluir sugerencias.',Flexible:'Puedes abrir el original manualmente.'})[opt.mode];
      form.elements.mins.min=form.elements.count.min=opt.mode==='Blindado'?1:0;
      $('#start').textContent='▶ Empezar · '+buildList(opt).length;
    }
    form.oninput=update;update();
    const stats=JSON.parse(localStorage.getItem('orbita.metrics')||'{}');
    $('#metrics').textContent=Object.entries(stats).map(([site,s])=>site+' · '+s.started+' reproducciones iniciadas de '+s.total+' intentos').join('  /  ');
    document.querySelectorAll('[data-preset]').forEach(b=>b.onclick=()=>{
      const f=state.feeds.find(f=>f.id===b.dataset.preset);
      feedPanel({...preferences,...f?.options,mode:prefs.mode},f?.id);
    });
    async function apply(action){
      if(action==='remove'){
        if(confirm('¿Eliminar este feed guardado?')){await mutate(d=>{d.feeds=d.feeds.filter(f=>f.id!==selected)});feedPanel()}
        return;
      }
      if(!form.reportValidity())return;
      const opt=options();
      if(action==='save'){
        const name=prompt('Nombre del feed',state.feeds.find(f=>f.id===selected)?.name||opt.purpose)?.trim();
        if(!name)return;
        const id=selected||uid();
        await mutate(d=>{d.feeds=[...d.feeds.filter(f=>f.id!==id),{id,name,options:opt}]});
        feedPanel(opt,id);toast('Feed guardado.');return;
      }
      prefs=opt;if(view==='sidebar'&&prefs.mode==='Blindado')closeSideViewer();localStorage.setItem('orbita.player',JSON.stringify(prefs));render();
      if(action==='apply'){closeModal();return}
      const list=buildList(opt);
      if(!list.length){toast('No hay videos con esos filtros.',true);return}
      closeModal();begin(list);
    }
    form.querySelectorAll('[data-vid]').forEach(b=>b.onclick=()=>apply(b.dataset.vid));
    form.onsubmit=e=>{e.preventDefault();apply('start')};
  }

  let session=null, player=null;
  const frameHosts={YouTube:'https://www.youtube.com',Vimeo:'https://player.vimeo.com',TikTok:'https://www.tiktok.com'};
  function begin(list){
    if(session)end(false);
    session={list,index:0,until:prefs.mins?Date.now()+prefs.mins*60000:Infinity,seconds:0,started:Date.now(),name:prefs.purpose||list[0].title,previous:Date.now()};
    const panel=document.createElement('section');
    panel.id='cinema';panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');
    document.body.append(panel);$('#root').inert=true;
    let start;
    panel.addEventListener('touchstart',e=>{start=e.touches[0].clientY},{passive:true});
    panel.addEventListener('touchend',e=>{
      const dy=start-e.changedTouches[0].clientY;
      if(prefs.swipe && Math.abs(dy)>75 && !e.target.closest('input,video,button,.tools'))step(Math.sign(dy));
    });
    session.timer=setInterval(()=>{
      if(!session)return;
      const now=Date.now(),left=session.until-now;
      if(player?.playing && now-player.signal<3500)session.seconds+=Math.min(1250,now-session.previous)/1000;
      session.previous=now;
      if(left<=0){end();return}
      if($('#remaining'))$('#remaining').textContent=Number.isFinite(left)?clock(Math.ceil(left/1000)):clock(session.seconds);
      if(player?.video && player.direct)sample(player.video.currentTime,!player.video.paused && player.video.readyState>=2);
      if(player?.playing && now-player.saved>10000)saveProgress();
    },500);
    showVideo();
  }
  function measure(type,field){
    try{
      const stats=JSON.parse(localStorage.getItem('orbita.metrics')||'{}');
      stats[type]??={started:0,total:0};
      stats[type][field]++;
      localStorage.setItem('orbita.metrics',JSON.stringify(stats));
    }catch{}
  }
  function sample(pos,playing){
    if(!player || !Number.isFinite(pos))return;
    if(playing)player.done=false;
    player.pos=Math.max(0,pos);player.playing=playing;player.signal=Date.now();
    if(playing){if(!player.played)measure(player.v.type,'started');clearTimeout(player.timeout);player.played=true}
    if($('#position'))$('#position').textContent=clock(pos);
    if(playing && player.b>player.a && pos>=player.b)seek(player.a);
  }
  function saveProgress(finished=false){
    const p=player;
    if(!p || (!p.played&&!finished))return;
    p.saved=Date.now();
    const watch={at:p.saved,pos:finished?0:Math.floor(p.pos),seen:finished||p.item.watch.seen,method:p.method};
    p.item.watch=watch;
    mutate(d=>{const x=d.items.find(i=>i.id===p.item.id);if(x)x.watch=watch}).catch(()=>toast('No se pudo guardar el progreso.',true));
  }
  function detach(){
    if(!player)return;
    clearInterval(player.poll);clearTimeout(player.timeout);
    if(player.token && isExtension)api.runtime.sendMessage({stopFocus:player.token}).catch(()=>{});
    player.token=null;player.playing=false;
    if($('#stage'))$('#stage').replaceChildren();
    player.frame=null;player.video=null;
  }
  function step(delta){
    if(!session)return;
    const next=session.index+delta;
    if(next<0)return;
    if(next>=session.list.length)return end();
    saveProgress();detach();session.index=next;showVideo();
  }
  function end(summary=true){
    if(!session)return;
    if(videoClock?.running && videoClock.mode==='auto')pauseVideoClock();
    saveProgress();detach();clearInterval(session.timer);
    const {seconds,name}=session;
    session=player=null;$('#cinema')?.remove();$('#root').inert=false;
    if(!summary || seconds<1)return;
    modalHTML('<div class="modal-head"><h2>Sesión terminada</h2><button class="icon-btn" data-action="modal-close">×</button></div><p>'+esc(name)+' · '+clock(seconds)+' de reproducción detectada</p><div class="modal-foot"><button class="btn" data-action="modal-close">Volver</button>'+btn('Registrar en PULSO','pulso',true)+'</div>');
    $('[data-vid="pulso"]').onclick=()=>{
      const hash=new URLSearchParams({orbita:name.slice(0,78),min:String(Math.max(1,Math.round(seconds/60)))});
      openUrl(portal+'pulso/index.html#'+hash);closeModal();
    };
  }
  function completed(){
    if(!player || player.done)return;
    player.done=true;saveProgress(true);player.playing=false;
    if(prefs.loop){replay();return}
    if(prefs.auto && session.index<session.list.length-1){step(1);return}
  }
  function replay(){
    if(!player)return;
    player.done=false;
    if(player.video){
      player.video.currentTime=0;
      player.video.play().catch(()=>{});
    }else if(player.frame){
      seek(0);
      if(player.v.type==='YouTube')yt('playVideo');
      else if(player.v.type==='Vimeo')post({method:'play'});
      else post({type:'play'});
    }else if(player.token){
      // The isolated viewer retains its own replay control.
      $('#message').textContent='Usa reproducir en el visor aislado.';
    }else showVideo();
  }
  async function saveIncoming(item){
    if(!item._incoming)return;
    await mutate(d=>{
      const existing=d.items.find(x=>canonical(x.url)===canonical(item.url));
      if(existing){item.id=existing.id;return}
      d.items.push({...item});
    });
    item._incoming=false;
    toast('Video guardado en ÓRBITA.');
  }
  function showVideo(){
    const item=session.list[session.index];
    if(videoClock?.running && videoClock.key!==canonical(item.url))pauseVideoClock();
    player={item,v:identify(item.url),pos:item.watch.pos,signal:0,saved:Date.now(),a:0,b:0,method:'Interno'};
    const p=player;
    measure(p.v.type,'total');
    $('#cinema').innerHTML='<div class="viewer"><header><button data-vid="end" aria-label="Cerrar visor">×</button><strong>'+esc(prefs.purpose||p.v.type)+'</strong><span>'+(session.index+1)+' / '+session.list.length+'</span><time id="remaining"></time></header>'+
      '<div id="stage"></div><h3>'+esc(item.title)+'</h3><div class="controls">'+btn('↑','prev')+btn('↓','next')+(item._incoming?btn('Guardar en ÓRBITA','saveincoming'): '')+btn('↻ Repetir','replay')+btn('☆','fav')+btn('Nota · <span id="position">'+clock(p.pos)+'</span>','note')+btn('◷ Tiempo','video-clock')+ (prefs.mode!=='Blindado'?btn('◉ Brave privado','private'):'')+btn('•••','tools')+'</div>'+
      '<div class="tools" '+(prefs.sort==='Entrenamiento'?'':'hidden')+'>'+btn('−5 s','back')+btn('A · Inicio','a')+btn('B · Fin','b')+btn('Quitar bucle','clear')+btn('Pantalla completa','full')+btn('Flotante','pip')+btn('Otro método','fallback')+(prefs.mode!=='Blindado'?btn('Abrir original','original'):'')+'<small id="message"></small></div></div>';
    const star=$('[data-vid="fav"]');star.textContent=item.favorite?'★':'☆';
    $('#cinema').onclick=async e=>{
      const b=e.target.closest('[data-vid]');if(!b)return;
      const action=b.dataset.vid;
      if(action==='end')return end();
      if(action==='replay')return replay();
      if(action==='saveincoming'){await saveIncoming(item);b.remove();return}
      if(action==='prev'||action==='next')return step(action==='prev'?-1:1);
      if(action==='tools'){$('.tools').hidden=!$('.tools').hidden;return}
      if(action==='retry'){item.watch.method='';detach();showVideo();return}
      if(action==='fallback')return fallback();
      if(action==='video-clock')return showVideoClock(item);
      if(action==='private')return bravePrivate(item.url);
      if(action==='original')return original(item.url);
      if(action==='fav'){
        await saveIncoming(item);
        await mutate(d=>{const x=d.items.find(x=>x.id===item.id);if(x)x.favorite=!x.favorite});
        item.favorite=state.items.find(x=>x.id===item.id)?.favorite;
        star.textContent=item.favorite?'★':'☆';return;
      }
      if(action==='note'){
        const note=prompt('Nota en '+clock(p.pos));
        if(note?.trim()){await saveIncoming(item);}
        if(note?.trim())await mutate(d=>{const x=d.items.find(x=>x.id===item.id);if(x)x.notes=[x.notes,'['+clock(p.pos)+'] '+note.trim()].filter(Boolean).join('\n')});
        return;
      }
      try{
        if(action==='full')return await (p.frame||p.video||$('#stage')).requestFullscreen();
        if(action==='pip')return await p.video.requestPictureInPicture();
        if(!p.frame && !p.video)throw Error();
        if(action==='back')seek(Math.max(0,p.pos-5));
        if(action==='a'){p.a=p.pos;p.b=0}
        if(action==='b'){if(p.pos<=p.a){$('#message').textContent='Elige un fin posterior al inicio.';return}p.b=p.pos;seek(p.a)}
        if(action==='clear')p.a=p.b=0;
        $('#message').textContent='A '+clock(p.a)+' · B '+clock(p.b);
      }catch{$('#message').textContent='Opción no disponible con esta fuente.'}
    };
    if(prefs.mode==='Blindado' && p.v.type!=='Directo')return protect('Blindado solo admite enlaces directos de video.');
    if(p.v.type==='Directo')return directPlayer();
    if(!p.v.key || !frameHosts[p.v.type] || (item.watch.method==='Solo video' && (isExtension||androidApp)))return fallback();
    embed();
  }

  // Opt-in video clock. Only one video can be timed at once; draft is local.
  const VIDEO_CLOCK_KEY='orbita.videoClock.v1', VIDEO_CLOCK_LIMIT=86400000;
  let videoClock=null, videoClockPanel=null, videoClockLast=Date.now(), videoClockSaved=0;
  const videoClockFormat=ms=>{
    const sec=Math.floor(Math.max(0,ms)/1000);
    return [Math.floor(sec/3600),Math.floor(sec/60)%60,sec%60].map(n=>String(n).padStart(2,'0')).join(':');
  };
  function videoClockElapsed(c=videoClock,now=Date.now()){
    if(!c)return 0;
    return Math.max(0,Math.min(VIDEO_CLOCK_LIMIT,c.ms+(c.running&&c.mode==='manual'?Math.max(0,now-c.since):0)));
  }
  function saveVideoClock(){
    try{if(videoClock)localStorage.setItem(VIDEO_CLOCK_KEY,JSON.stringify(videoClock));else localStorage.removeItem(VIDEO_CLOCK_KEY)}catch{}
  }
  function tickVideoClock(now=Date.now()){
    const diff=Math.max(0,Math.min(1250,now-videoClockLast));
    videoClockLast=now;
    const c=videoClock;
    if(!c?.running)return;
    if(c.mode==='auto' && player && canonical(player.item.url)===c.key &&
      player.playing && now-player.signal<2500){
      c.ms=Math.min(VIDEO_CLOCK_LIMIT,c.ms+diff);
    }
    if(videoClockElapsed(c,now)>=VIDEO_CLOCK_LIMIT){
      c.ms=VIDEO_CLOCK_LIMIT;c.running=false;c.since=0;saveVideoClock();
    }
    if(now-videoClockSaved>=5000){saveVideoClock();videoClockSaved=now}
  }
  function pauseVideoClock(){
    if(!videoClock?.running)return;
    tickVideoClock();
    videoClock.ms=videoClockElapsed();
    videoClock.running=false;videoClock.since=0;
    saveVideoClock();paintVideoClock();
  }
  function toggleVideoClock(){
    if(!videoClock)return;
    if(videoClock.running)return pauseVideoClock();
    if(videoClockElapsed()>=VIDEO_CLOCK_LIMIT)return;
    // Auto needs the matching player; manual can measure outside Orbita.
    if(videoClock.mode==='auto' && (!player||canonical(player.item.url)!==videoClock.key)){
      videoClock.mode='manual';
    }
    videoClock.since=Date.now();videoClockLast=videoClock.since;videoClock.running=true;
    saveVideoClock();paintVideoClock();
  }
  function showVideoClock(item){
    if(!identify(item.url))return;
    const key=canonical(item.url);
    if(videoClock && videoClock.key!==key){
      if(videoClockElapsed()>=1000 && !confirm('Hay tiempo pendiente de otro video. ¿Reemplazar ese cronómetro?'))return;
      pauseVideoClock();videoClock=null;
    }
    if(!videoClock)videoClock={key,title:String(item.title||'Video').slice(0,300),ms:0,running:false,since:0,mode:player&&canonical(player.item.url)===key?'auto':'manual',visible:true};
    videoClock.visible=true;saveVideoClock();paintVideoClock();
  }
  function paintVideoClock(){
    if(!videoClockPanel)return;
    const c=videoClock;
    videoClockPanel.hidden=!c?.visible;
    if(!c?.visible)return;
    const elapsed=videoClockElapsed(), matching=player&&canonical(player.item.url)===c.key;
    const detected=matching&&player.playing&&Date.now()-player.signal<2500;
    videoClockPanel.querySelector('[data-clock-title]').textContent=c.title;
    videoClockPanel.querySelector('[data-clock-time]').textContent=videoClockFormat(elapsed);
    videoClockPanel.querySelector('[data-clock-state]').textContent=c.running?(c.mode==='manual'?'Contando tiempo manual':detected?'Reproducción detectada':'Esperando reproducción'):'En pausa';
    videoClockPanel.querySelector('[data-clock-mode]').textContent=c.mode==='auto'?'Auto':'Manual';
    videoClockPanel.querySelector('[data-clock-mode]').disabled=c.running;
    videoClockPanel.querySelector('[data-clock-start]').textContent=c.running?'Pausar':elapsed?'Continuar':'Iniciar';
    videoClockPanel.querySelector('[data-clock-pulso]').disabled=elapsed<1000;
  }
  function initVideoClock(){
    try{
      const c=JSON.parse(localStorage.getItem(VIDEO_CLOCK_KEY)||'null');
      if(c&&typeof c.key==='string'&&typeof c.title==='string'&&Number.isFinite(c.ms)&&['auto','manual'].includes(c.mode)){
        videoClock={...c,ms:Math.max(0,Math.min(VIDEO_CLOCK_LIMIT,c.ms)),visible:!!c.visible};
        if(c.mode==='auto'||!Number.isFinite(c.since)||c.since<=0){videoClock.running=false;videoClock.since=0;}
      }
    }catch{}
    const style=document.createElement('style');
    style.textContent='#orbita-video-clock{position:fixed;z-index:2147483500;top:max(62px,env(safe-area-inset-top));right:12px;width:min(245px,calc(100vw - 24px));padding:9px 11px;background:#151428f5;border:1px solid #ffb36d66;border-radius:14px;color:#fff;box-shadow:0 8px 26px #0007;font-size:12px;line-height:1.3}#orbita-video-clock[hidden]{display:none}#orbita-video-clock .clock-top,#orbita-video-clock .clock-buttons{display:flex;align-items:center;gap:5px;flex-wrap:wrap}#orbita-video-clock .clock-top strong{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#orbita-video-clock [data-clock-time]{font:700 27px/1.25 system-ui;letter-spacing:.04em;font-variant-numeric:tabular-nums;color:#ffc385}#orbita-video-clock [data-clock-state]{color:#c8c5da;margin-bottom:5px}#orbita-video-clock button{font:inherit;color:#fff;background:#302d48;border:1px solid #ffffff26;padding:6px 8px;border-radius:8px;cursor:pointer;min-height:30px}#orbita-video-clock button:disabled{opacity:.45;cursor:default}#orbita-video-clock [data-clock-start]{background:#ffc385;color:#21182f}';
    document.head.append(style);
    videoClockPanel=document.createElement('aside');videoClockPanel.id='orbita-video-clock';videoClockPanel.setAttribute('aria-label','Cronómetro del video');
    videoClockPanel.innerHTML='<div class="clock-top"><strong data-clock-title></strong><button type="button" data-clock-hide aria-label="Ocultar y pausar cronómetro">×</button></div><div data-clock-time>00:00:00</div><div data-clock-state></div><div class="clock-buttons"><button type="button" data-clock-start>Iniciar</button><button type="button" data-clock-mode title="Cambiar entre reproducción detectada y tiempo manual">Auto</button><button type="button" data-clock-reset title="Reiniciar">↺</button><button type="button" data-clock-pulso>PULSO</button><button type="button" data-clock-move title="Cambiar posición">⇄</button></div>';
    document.body.append(videoClockPanel);
    videoClockPanel.querySelector('[data-clock-start]').onclick=toggleVideoClock;
    videoClockPanel.querySelector('[data-clock-mode]').onclick=()=>{
      if(!videoClock||videoClock.running)return;
      if(videoClock.mode==='manual'&&(!player||canonical(player.item.url)!==videoClock.key)){toast('Abre el video en Órbita para activar la detección automática.',true);return}
      videoClock.mode=videoClock.mode==='auto'?'manual':'auto';saveVideoClock();paintVideoClock();
    };
    videoClockPanel.querySelector('[data-clock-reset]').onclick=()=>{
      if(!videoClock||!confirm('¿Reiniciar el cronómetro de este video?'))return;
      pauseVideoClock();videoClock.ms=0;saveVideoClock();paintVideoClock();
    };
    videoClockPanel.querySelector('[data-clock-hide]').onclick=()=>{
      if(!videoClock)return;pauseVideoClock();videoClock.visible=false;saveVideoClock();paintVideoClock();
    };
    videoClockPanel.querySelector('[data-clock-move]').onclick=()=>{
      const left=videoClockPanel.style.left==='12px';
      videoClockPanel.style.left=left?'auto':'12px';videoClockPanel.style.right=left?'12px':'auto';
    };
    videoClockPanel.querySelector('[data-clock-pulso]').onclick=()=>{
      if(!videoClock||videoClockElapsed()<1000)return;
      pauseVideoClock();
      const sec=Math.floor(videoClockElapsed()/1000);
      const hash=new URLSearchParams({orbita:videoClock.title.slice(0,78),sec:String(sec),min:String(Math.max(1,Math.round(sec/60)))});
      // PULSO opens a prefilled draft. Do not mark sent or clear until the user confirms there.
      openUrl(portal+'pulso/index.html#'+hash);
    };
    setInterval(()=>{tickVideoClock();paintVideoClock()},500);
    window.addEventListener('pagehide',()=>{if(videoClock?.mode==='auto')pauseVideoClock();else saveVideoClock()});
    paintVideoClock();
  }

  async function bravePrivate(raw){
    if(prefs.mode==='Blindado')return toast('Navegación bloqueada en modo Blindado.',true);
    const url=webUrl(raw);
    if(!url||!identify(url))return toast('No es un enlace de video válido.',true);
    if(session)end(false);
    // Never send an external video to a normal browser tab as a privacy fallback.
    modalHTML('<div class="modal-head"><div><h2>Brave privado</h2><p class="lead">Abre el video sin enviarlo a una pestaña normal.</p></div><button type="button" class="icon-btn" data-action="modal-close" aria-label="Cerrar">×</button></div><label class="field"><span>Enlace del video</span><input id="private-video-url" readonly value="'+esc(url)+'"></label><ol><li>Copia el enlace.</li><li>En Android, mantén pulsado el icono de Brave y elige Nueva pestaña privada; o abre Brave y selecciónala en su menú.</li><li>Pega el enlace en la barra de direcciones de esa pestaña y pulsa Ir.</li></ol><p class="lead" id="private-copy-status" role="status">Brave no permite garantizar la apertura privada automática desde Órbita.</p><div class="modal-foot"><button class="btn" data-action="modal-close">Cerrar</button><button type="button" class="btn primary" id="private-copy">Copiar enlace</button></div>');
    const input=$('#private-video-url'),status=$('#private-copy-status');
    const copy=async()=>{
      let copied=false;
      try{await navigator.clipboard.writeText(url);copied=true}catch{}
      if(!copied){try{input.focus();input.select();input.setSelectionRange(0,input.value.length);copied=document.execCommand('copy')}catch{}}
      if(status.isConnected)status.textContent=copied?'Enlace copiado. Abre una pestaña privada de Brave y pégalo allí.':'Selecciona el enlace y usa Copiar en el menú del teléfono.';
    };
    $('#private-copy').addEventListener('click',copy);
    input.addEventListener('click',()=>input.select());
    await copy();
  }
  function original(url){
    if(prefs.mode==='Blindado')return toast('Navegación bloqueada en modo Blindado.',true);
    if(prefs.mode==='Flexible'||confirm('¿Abrir la página original con sus recomendaciones?'))openUrl(url);
  }
  function directPlayer(){
    const p=player,video=document.createElement('video');
    p.video=video;p.direct=true;
    video.controls=true;video.playsInline=true;
    video.onloadedmetadata=()=>{
      if(p!==player)return;
      if(p.pos<video.duration)video.currentTime=p.pos;
      video.playbackRate=prefs.speed;
      if(prefs.auto)video.play().catch(()=>{});
    };
    video.onended=()=>{if(player===p)completed()};
    video.onerror=()=>{if(player===p)protect('La fuente no pudo reproducirse.')};
    $('#stage').append(video);video.src=p.item.url;
  }
  function post(data){
    if(!player?.frame)return;
    const outgoing=player.v.type==='TikTok'?{'x-tiktok-player':true,...data}:JSON.stringify(data);
    player.frame.contentWindow.postMessage(outgoing,frameHosts[player.v.type]);
  }
  function yt(func,args=[]){post({event:'command',func,args})}
  function seek(pos){
    if(player.video)player.video.currentTime=pos;
    else if(player.v.type==='YouTube')yt('seekTo',[pos,true]);
    else if(player.v.type==='Vimeo')post({method:'setCurrentTime',value:pos});
    else post({type:'seekTo',value:pos});
  }
  function embed(){
    const p=player,{key,type}=p.v,frame=document.createElement('iframe');
    const auto=Number(prefs.auto);
    const src={YouTube:'/embed/'+key+'?enablejsapi=1&playsinline=1&rel=0&autoplay='+auto+'&start='+Math.floor(p.pos)+'&origin='+encodeURIComponent(location.origin),
      Vimeo:'/video/'+key+'?autoplay='+auto,
      TikTok:'/player/v1/'+key+'?autoplay='+auto+'&rel=0&description=0&music_info=0'};
    p.frame=frame;
    frame.title=p.item.title;frame.allow='autoplay; fullscreen; picture-in-picture; encrypted-media';frame.allowFullscreen=true;
    frame.sandbox='allow-scripts allow-same-origin allow-presentation';
    frame.referrerPolicy='strict-origin-when-cross-origin';
    frame.src=frameHosts[type]+src[type];
    frame.onload=()=>{
      if(player!==p || !p.frame)return;
      if(type==='YouTube'){
        post({event:'listening',id:1});
        for(const name of ['onStateChange','onError','onReady'])yt('addEventListener',[name]);
      }
      if(type==='Vimeo'){
        for(const value of ['play','pause','timeupdate','ended','error'])post({method:'addEventListener',value});
        post({method:'ping'});
      }
    };
    $('#stage').append(frame);
    p.timeout=setTimeout(()=>{if(p===player && p.frame)fallback()},14000);
  }
  window.addEventListener('message',e=>{
    const p=player;
    if(!p?.frame || e.source!==p.frame.contentWindow || e.origin!==frameHosts[p.v.type])return;
    let d=e.data;
    if(typeof d==='string'){try{d=JSON.parse(d)}catch{return}}
    if(!d)return;
    const event=d.event||d.type||d.method;
    if(['onError','onPlayerError','error'].includes(event))return fallback();
    if(!p.ready && ['onReady','initialDelivery','infoDelivery','ping','ready','onPlayerReady','onStateChange','play'].includes(event)){
      clearTimeout(p.timeout);p.ready=true;
      if(p.pos && p.v.type!=='YouTube')seek(p.pos);
      if(p.v.type==='YouTube')yt('setPlaybackRate',[prefs.speed]);
      if(p.v.type==='Vimeo' && prefs.speed!==1)post({method:'setPlaybackRate',value:prefs.speed});
    }
    const code=event==='onStateChange'?(d.info??d.value):d.info?.playerState;
    if(event==='ended'||(code===0 && p.played))return completed();
    if(event==='play'||code===1)p.playing=true;
    if(event==='pause'||[0,2,3].includes(code))p.playing=false;
    sample(d.info?.currentTime??d.value?.currentTime??d.data?.seconds??p.pos,p.playing);
  });
  function protect(message){
    detach();
    $('#stage').innerHTML='<div class="protect"><strong>Vista protegida</strong><p>'+esc(message)+'</p>'+btn('Reintentar','retry')+btn('Siguiente →','next',true)+(prefs.mode==='Blindado'?'':btn('Abrir original','original')+btn('◉ Brave privado','private'))+'</div>';
  }
  async function fallback(){
    const p=player;
    detach();
    if(prefs.mode==='Blindado'||p.direct)return protect('No hay otro visor compatible en este modo.');
    if(!isExtension&&!androidApp)return protect('Usa la extensión de PC o la app de Android para aislar la página original.');
    p.method='Solo video';p.token=uid();
    let url=p.v.source||p.item.url;
    if(isExtension && p.v.type==='TikTok' && !p.v.key){
      try{
        const result=await fetch(url,{method:'HEAD',credentials:'omit',signal:AbortSignal.timeout(5000)});
        if(identify(result.url)?.type==='TikTok' && identify(result.url).key)url=result.url;
      }catch{}
      if(p!==player || !p.token)return;
    }
    const seconds=Number.isFinite(session.until)?Math.max(1,Math.ceil((session.until-Date.now())/1000)):0;
    $('#stage').innerHTML='<div class="protect">Buscando el reproductor…'+btn('Cancelar','end')+'</div>';
    if(androidApp)location.href='orbita://focus?'+new URLSearchParams({url,seconds});
    else {
      try{
        const result=await api.runtime.sendMessage({openFocus:url,token:p.token,seconds});
        if(result?.ok && player!==p)api.runtime.sendMessage({stopFocus:result.token});
        if(!result?.ok && player===p)protect('No se pudo abrir el visor aislado.');
      }catch{if(player===p)protect('No se pudo abrir el visor aislado.')}
    }
  }
  window.orbitaReceive=(event,time)=>{
    if(!player?.token)return;
    if(event==='playing')sample(time,true);
    if(event==='ready')player.playing=false;
    if(event==='ready' && $('#stage'))$('#stage').innerHTML='<div class="protect">Visor aislado activo</div>';
    if(event==='ended')completed();
    if(event==='blocked'||event==='closed')protect(event==='closed'?'Visor cerrado.':'No se pudo aislar el video con seguridad.');
  };
  if(isExtension)api.runtime.onMessage.addListener(msg=>{if(msg.token && msg.token===player?.token)window.orbitaReceive(msg.status,msg.time)});
  window.orbitaBack=()=>{
    if(session){end();return true}
    if(modal){closeModal();return true}
    return false;
  };
  document.addEventListener('keydown',e=>{
    if(!session)return;
    if(e.key==='Escape')end();
    if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();step(e.key==='ArrowDown'?1:-1)}
  });
  window.addEventListener('pagehide',()=>{if(session)end(false)});

  async function init(){
    $('#root').innerHTML=rootHTML();installSideViewer();
    state=await read();render();setupDragDrop();await restoreSideViewer();
    const search=$('#search');search.addEventListener('input',e=>{keyword=e.target.value;const focused=document.activeElement===search;render();if(focused)search.focus()});
    $('#sort-select').addEventListener('change',async e=>{const mode=e.target.value;await mutate(d=>{d.settings.sort=mode});toast(mode==='manual'?'Usa las flechas ↑ ↓ de cada tarjeta para ordenar.':'Orden cambiado.')});
    document.body.addEventListener('click',e=>{const el=e.target.closest('[data-action]');if(!el)return;e.preventDefault();dispatch(el.dataset.action,el)});
    document.body.addEventListener('input',e=>{if(e.target.matches('textarea.autogrow'))growTextarea(e.target)});
    document.addEventListener('keydown',e=>{if(e.key==='Escape'&&modal)closeModal();if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();(view==='sidebar'&&webMode==='web'?$('#side-address'):$('#search'))?.focus()}});
    if(isExtension&&api.storage?.onChanged)api.storage.onChanged.addListener((changes,area)=>{if(area==='local'&&changes[KEY]){state=normalize(changes[KEY].newValue);render()}});
    function receiveLink(){
    const searchParams=new URLSearchParams(location.hash.length>1?location.hash.slice(1).replace(/^share[?]/,''):location.search);
    const incoming=searchParams.get('open');
    if(incoming){
      history.replaceState(null,'',location.pathname);
      let url;try{url=new URL(incoming)}catch{return}
      if(!['https:','http:'].includes(url.protocol)||url.username||url.password||!["tiktok.com","www.tiktok.com","m.tiktok.com","vt.tiktok.com","vm.tiktok.com","instagram.com","www.instagram.com","m.instagram.com","facebook.com","www.facebook.com","m.facebook.com","web.facebook.com","fb.watch","youtube.com","www.youtube.com","m.youtube.com","music.youtube.com","youtu.be"].includes(url.hostname))return;
      if(session)end(false);
      const found=state.items.find(x=>canonical(x.url)===canonical(url.href));
      if(identify(url.href)){
        begin([found||{id:uid(),title:'Video de '+identify(url.href).type,url:url.href,category:'videos',notes:'',tags:'',related:[],favorite:false,createdAt:Date.now(),updatedAt:Date.now(),watch:cleanWatch(),_incoming:true}]);
      }else{
        showSaveChooser([{url:url.href,title:url.hostname}],'external');
      }
      return;
    }
    const captured=searchParams.get('capture')||searchParams.get('url')||searchParams.get('text')?.match(/https?:\/\/[^\s<>]+/)?.[0];
    if(captured&&urlValid(captured)&&(isExtension||/^https?:/.test(captured))){if(session)end(false);
      const title=searchParams.get('title')||hostname(captured);
      setTimeout(()=>showSaveChooser([{url:captured,title}], 'external'),100);
      history.replaceState(null,'',location.pathname);
    }
    }
    receiveLink();
    if(!androidApp&&!isExtension)window.addEventListener('beforeinstallprompt',e=>{
      e.preventDefault();
      if($('#installOrbita'))return;
      const b=document.createElement('button');b.id='installOrbita';b.className='btn sm';b.textContent='Instalar';
      b.onclick=async()=>{await e.prompt();b.remove()};
      $('.top-right').prepend(b);
    });
    document.addEventListener('error',e=>{
      if(e.target.tagName!=='IMG')return;
      const wrap=e.target.parentElement;
      if(wrap.classList.contains('site-avatar')||wrap.classList.contains('cat-logo'))wrap.textContent='◎';
      if(wrap.classList.contains('link-preview'))wrap.hidden=true;
    },true);
    window.addEventListener('hashchange',receiveLink);
    window.addEventListener('storage',async e=>{if(e.key==='orbita.player'&&e.newValue){prefs=JSON.parse(e.newValue);if(view==='sidebar'&&prefs.mode==='Blindado')closeSideViewer();if(session)end(false);render()}if(e.key===KEY){state=await read();render()}});
    if(!isExtension && location.protocol==='https:' && 'serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(console.warn);
    setInterval(()=>{if(!document.hidden)syncNow()},60000);
    window.addEventListener('focus',scheduleSync);window.addEventListener('online',scheduleSync);
    syncNow();
    initVideoClock();
  }
  init().catch(err=>{console.error(err);document.body.textContent='No se pudo iniciar Órbita. Revisa la consola: '+err.message});
})();
