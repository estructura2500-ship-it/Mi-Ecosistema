/* Mi Ecosistema - private cloud sync v1. Data are never committed to GitHub. */
(() => {
  'use strict';
  const APP_KEYS = {
    orbita: ['orbita-mobile-v1'],
    brasa: ['brasa_eventos_tiempo_libre_multitema_v2'],
    basketbrain: ['basquetbrain_v1'],
    pulso: ['pulso_life_os_v2_datos_migrados_20261110'],
    'juego-de-honor': ['juego_de_honor_skill_lab_v6_state','juego_de_honor_skill_lab_v5_state','juego_de_honor_skill_lab_v4_state','juego_de_honor_skill_lab_v2_state'],
    calistenia: ['calistenia_skill_lab_gold_v1'],
    'atlas-fisioterapia': ['atlas-movimiento-v1'],
    patinaje: ['skate-skill-lab-2026-v1']
  };
  const CONFIG_KEY = 'ecosistema_cloud_config_v1';
  const SESSION_KEY = 'ecosistema_cloud_session_v1';
  const META_PREFIX = 'ecosistema_cloud_meta_v1:';
  const OWNER_PREFIX = 'ecosistema_cloud_local_owner_v1:';
  const script = document.currentScript;
  const appId = script?.dataset?.ecosistemaApp || '';
  const allowed = Object.hasOwn(APP_KEYS, appId);
  const nativeSet = Storage.prototype.setItem;
  const nativeRemove = Storage.prototype.removeItem;
  const configured = window.ECOSISTEMA_CLOUD_CONFIG || {url:'https://lrwiqqkcwsizrbtytbqw.supabase.co',key:"sb_publishable_jldukrUoL7tApyQyWFJ_5w_FaMpyK9y"};
  const savedConfig = readJson(CONFIG_KEY);
  let config = savedConfig || {url: configured.url || '', key: configured.key || ''};
  let session = readJson(SESSION_KEY);
  let dialog = null, statusText = '', busy = false, timer = null, conflictRemote = null;
  let applying = false, pendingSync = false;
  const PULSO_SESSION_MS=30*24*60*60*1000;
  let refreshing=null;
  function pulsoSessionValid(candidate=session, now=Date.now()){
    return !!(candidate?.access_token && candidate?.refresh_token && candidate?.user?.id && Number.isFinite(candidate.login_at) && candidate.login_at<=now && now-candidate.login_at<PULSO_SESSION_MS);
  }
  function pulsoAccountMatches(){const owner=localStorage.getItem(OWNER_PREFIX+'pulso');return !owner||owner===session?.user?.id;}
  function pulsoLocked(){return appId==='pulso'&&(!pulsoSessionValid()||!pulsoAccountMatches());}
  function refreshPulsoGate(){
    if(appId!=='pulso'||!document.body)return;
    const locked=pulsoLocked();
    const shell=document.getElementById('shell');if(shell){shell.inert=locked;shell.setAttribute('aria-hidden',String(locked));}
    document.body.classList.toggle('ecs-pulso-locked',locked);
    document.body.classList.remove('pulso-auth-loading');
    if(locked){if(!dialog||dialog.hidden)openDialog();else renderDialog();}
    else if(dialog&&!dialog.hidden){dialog.querySelector('.ecs-close').hidden=false;}
  }
  function expirePulsoSession(){
    if(appId!=='pulso'||!session||pulsoSessionValid())return false;
    const stored=readJson(SESSION_KEY);
    if(stored?.refresh_token===session.refresh_token)nativeRemove.call(localStorage,SESSION_KEY);
    session=null;conflictRemote=null;setStatus('Tu sesión de 30 días terminó. Entra de nuevo; tus datos guardados no se borran.');
    return true;
  }
  // Existing sessions get a single migration timestamp; refreshing access tokens never resets the 30-day clock.
  if(session?.access_token&&session?.refresh_token&&session?.user?.id&&!Number.isFinite(session.login_at)){session.login_at=Date.now();storeJson(SESSION_KEY,session);}
  expirePulsoSession();

  function readJson(key) {
    try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; }
  }
  function storeJson(key, value) { nativeSet.call(localStorage, key, JSON.stringify(value)); }
  function ready() { return document.readyState === 'loading' ? new Promise(r => document.addEventListener('DOMContentLoaded', r, {once:true})) : Promise.resolve(); }
  function escapeHtml(v) { return String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
  function setStatus(message) { statusText = message; const n = document.querySelector('#ecosistema-cloud-status'); if(n) n.textContent = message; }
  function validConfig(c) {
    try {
      const u = new URL(c.url);
      const key = String(c.key || '');
      let isPublic = key.startsWith('sb_publishable_');
      if (!isPublic && key.startsWith('eyJ')) {
        const payload = JSON.parse(atob((key.split('.')[1] || '').replace(/-/g,'+').replace(/_/g,'/')));
        isPublic = payload.role === 'anon';
      }
      return u.protocol === 'https:' && /^[a-z0-9-]+\.supabase\.co$/.test(u.hostname) && !u.username && !u.password && !u.pathname.replace(/\//g,'') && isPublic;
    } catch { return false; }
  }
  function origin() { return config.url.replace(/\/+$/,''); }
  async function api(path, opts={}) {
    if (!validConfig(config)) throw new Error('Primero configura el proyecto Supabase.');
    const h = {'apikey':config.key, 'Content-Type':'application/json'};
    if(opts.auth) h.Authorization = 'Bearer ' + await getToken();
    const response = await fetch(origin()+path, {method:opts.method||'GET',headers:h,body:opts.body===undefined?undefined:JSON.stringify(opts.body),cache:'no-store'});
    const raw = await response.text();
    let data = null; try { data = raw ? JSON.parse(raw) : null; } catch { data = raw; }
    if(!response.ok) {
      const message = (data && (data.msg || data.message || data.error_description || data.error)) || 'Error de conexión con Supabase ('+response.status+').';
      const error = new Error(message); error.status=response.status; throw error;
    }
    return data;
  }
  function persistSession(data, loginAt=Date.now()) {
    session = {access_token:data.access_token,refresh_token:data.refresh_token,expires_at:Date.now()+Math.max(30,Number(data.expires_in||3600)-60)*1000,user:data.user,login_at:loginAt};
    storeJson(SESSION_KEY,session);
  }
  async function getToken() {
    if(expirePulsoSession()){refreshPulsoGate();throw new Error('Inicia sesión nuevamente.');}
    if(!session?.access_token) throw new Error('Inicia sesión para sincronizar.');
    const stored=readJson(SESSION_KEY);
    if(stored?.user?.id===session.user?.id && stored.refresh_token!==session.refresh_token && stored.expires_at>session.expires_at)session=stored;
    if(Date.now()<Number(session.expires_at||0)) return session.access_token;
    if(refreshing)return refreshing;
    const previous=session;
    refreshing=(async()=>{
      try{
        const refreshed=await api('/auth/v1/token?grant_type=refresh_token',{method:'POST',body:{refresh_token:previous.refresh_token}});
        if(!session||session.refresh_token!==previous.refresh_token)throw new Error('La sesión cambió.');
        persistSession(refreshed,previous.login_at||Date.now());
        if(expirePulsoSession()){refreshPulsoGate();throw new Error('Inicia sesión nuevamente.');}
        return session.access_token;
      }catch(err){
        const latest=readJson(SESSION_KEY);
        if(latest?.user?.id===previous.user?.id&&latest.refresh_token!==previous.refresh_token&&latest.expires_at>Date.now()){
          session=latest;if(!expirePulsoSession())return session.access_token;
        }
        if(appId==='pulso'&&[400,401,403].includes(err.status)&&session?.refresh_token===previous.refresh_token){
          const cached=readJson(SESSION_KEY);
          if(cached?.refresh_token===previous.refresh_token)nativeRemove.call(localStorage,SESSION_KEY);
          session=null;conflictRemote=null;setStatus('La sesión dejó de estar activa. Vuelve a entrar; tus datos locales siguen guardados.');refreshPulsoGate();
        }
        throw err;
      }finally{refreshing=null;}
    })();
    return refreshing;
  }
  async function signIn(email,password) {
    const data = await api('/auth/v1/token?grant_type=password',{method:'POST',body:{email,password}});
    persistSession(data); conflictRemote=null; setStatus('Sesión iniciada.');
    if(allowed) await sync();
    refreshPulsoGate();
    if(appId==='pulso'&&!pulsoLocked()&&!conflictRemote)closeDialog();
    return data;
  }
  async function signUp(email,password) {
    const data = await api('/auth/v1/signup',{method:'POST',body:{email,password}});
    if(data.access_token) { persistSession(data); if(allowed) await sync(); }
    return data;
  }
  async function signOut() {
    try {
      if(session?.access_token && validConfig(config)) {
        await api('/auth/v1/logout?scope=local',{auth:true,method:'POST'});
      }
    }catch(err){console.warn('No se pudo revocar la sesión remota; se eliminará la sesión local.',err);}
    nativeRemove.call(localStorage,SESSION_KEY); session=null; conflictRemote=null;
    setStatus('Sesión cerrada. Tus datos locales permanecen en este navegador.');
    refreshPulsoGate();renderDialog();
  }
  function getSnapshot() {
    if(!allowed)return null;
    const keys={};
    for(const key of APP_KEYS[appId]) {
      const raw = localStorage.getItem(key);
      if(raw!==null)keys[key]=raw;
    }
    return Object.keys(keys).length ? {schema:1,keys} : null;
  }
  function hashSnapshot(data) {
    if(!data)return '';
    const str=JSON.stringify(data);
    let hash=2166136261;
    for(let i=0;i<str.length;i++){hash^=str.charCodeAt(i);hash=Math.imul(hash,16777619);}
    return (hash>>>0).toString(16) + ':' + str.length;
  }
  // JSONB changes object-key order. Compare semantic data, not transport order.
  // Keep array order: it can be meaningful in PULSO.
  function sortedSnapshot(value){
    if(Array.isArray(value))return value.map(sortedSnapshot);
    if(value!==null&&typeof value==='object')return Object.fromEntries(Object.keys(value).sort().map(k=>[k,sortedSnapshot(value[k])]));
    return value;
  }
  function digest(data) {
    if(!data||appId!=='pulso')return hashSnapshot(data);
    const keys=Object.fromEntries(Object.keys(data.keys||{}).sort().map(k=>{
      const raw=data.keys[k];let value=raw;
      if(typeof raw==='string'){try{value=JSON.parse(raw);}catch(e){}}
      return [k,sortedSnapshot(value)];
    }));
    return 'v2:'+hashSnapshot(sortedSnapshot({schema:data.schema,keys}));
  }
  function matchesPrior(prior,payload){
    if(!prior||!payload)return false;
    if(prior.digest===digest(payload))return true;
    if(appId!=='pulso'||String(prior.digest).startsWith('v2:'))return false;
    // Migrate the two layouts used by existing local and JSONB snapshots.
    return [payload,{schema:payload.schema,keys:payload.keys},{keys:payload.keys,schema:payload.schema}].some(v=>hashSnapshot(v)===prior.digest);
  }
  function syncDecision(local,remote,prior){
    if(!remote)return local?'push-new':'empty';
    if(!local)return 'pull';
    if(digest(local)===digest(remote.payload))return 'equal';
    if(prior&&matchesPrior(prior,local)&&remote.revision>prior.revision)return 'pull';
    if(prior&&prior.revision===remote.revision&&!matchesPrior(prior,local))return 'push';
    return 'conflict';
  }
  function metaKey(){return META_PREFIX+(session?.user?.id||'')+':'+appId;}
  function saveMeta(revision,payload) {storeJson(metaKey(),{revision,digest:digest(payload),updatedAt:new Date().toISOString()}); if(allowed && session?.user?.id) nativeSet.call(localStorage,OWNER_PREFIX+appId,session.user.id);}
  async function remoteGet(){
    const params = '?app_id=eq.'+encodeURIComponent(appId)+'&select=revision,payload&limit=1';
    const data=await api('/rest/v1/app_snapshots'+params,{auth:true});
    return data?.[0]||null;
  }
  async function remotePut(payload,expected){
    if(JSON.stringify(payload).length>3000000)throw new Error('Los datos superan 3 MB; descarga un respaldo antes de continuar.');
    const revision=await api('/rest/v1/rpc/save_app_snapshot',{auth:true,method:'POST',body:{p_app_id:appId,p_payload:payload,p_expected_revision:expected}});
    saveMeta(Number(revision),payload);
    setStatus('Sincronizado con tu cuenta · '+new Date().toLocaleTimeString('es-CO'));
    return Number(revision);
  }
  function exportEmergency(payload){
    if(!payload)return;
    let backup = payload, prefix = 'Ecosistema_'+appId+'_copia_local_';
    try {
      const raw = payload.keys?.[APP_KEYS[appId]?.[0]];
      if(appId==='brasa' && raw){
        const data=JSON.parse(raw);
        backup={format:'BRASA',version:6,exportedAt:new Date().toISOString(),events:data.events,activeId:data.activeId,leisure:data.leisure};
        prefix='BRASA_respaldo_';
      } else if(appId==='basketbrain' && raw){
        backup=JSON.parse(raw);prefix='Basketbrain_respaldo_';
      }
    }catch(err){console.warn('La copia de emergencia usará el formato universal.',err);}
    const blob=new Blob([JSON.stringify(backup,null,2)],{type:'application/json'});
    const u=URL.createObjectURL(blob),a=document.createElement('a');
    a.href=u;a.download=prefix+new Date().toISOString().slice(0,10)+'.json';
    document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),2000);
  }
  function applyRemote(row){
    if(!row?.payload?.keys)throw new Error('El respaldo remoto no tiene una estructura válida.');
    if(appId==='pulso'){
      const raw=row.payload.keys[APP_KEYS[appId][0]];
      const parsed=typeof raw==='string'?JSON.parse(raw):null;
      if(!parsed || typeof parsed!=='object' || !parsed.days || !Array.isArray(parsed.sessions)){
        throw new Error('La copia remota de PULSO no es válida. No se cambiaron tus datos locales.');
      }
    }
    const previous=getSnapshot();
    if(previous && digest(previous)!==digest(row.payload)){
      // A synchronized baseline is already on the server (including its
      // private revision history); do not trigger downloads on routine pulls.
      const prior=appId==='pulso' ? readJson(metaKey()) : null;
      if(!matchesPrior(prior,previous))exportEmergency(previous);
    }
    applying=true;
    for(const key of APP_KEYS[appId]) {
      if(typeof row.payload.keys[key] === 'string')nativeSet.call(localStorage,key,row.payload.keys[key]);
      else nativeRemove.call(localStorage,key);
    }
    saveMeta(row.revision,row.payload);
    applying=false;
    conflictRemote=null;
    setStatus('Datos de la cuenta recuperados.');
    // PULSO's page observes the committed snapshot without replacing its
    // WebView, navigation, notification bridge or open Android overlay.
    if(appId==='pulso')document.dispatchEvent(new Event('pulso-cloud-applied'));
    else location.reload();
  }
  function showConflict(row) {
    conflictRemote=row;
    setStatus('Hay dos versiones de tus datos. Elige cuál conservar desde «Mi cuenta».');
    renderDialog();
  }
  // A pull can reload the page. Leave open edits alone and retry after
  // the user is done. Local saves still use the existing revision check.
  function pulsoEditing(){
    return appId==='pulso' && !!document.querySelector(
      '.modal-wrap.visible, .task-inline-sheet, .agenda-drag-active, .app input:not([type=checkbox]):focus, .app textarea:focus, .app select:focus, .app [contenteditable=true]:focus');
  }
  function syncPulsoWhenVisible(){
    if(appId==='pulso' && document.visibilityState==='visible' && (!dialog || dialog.hidden))sync();
  }
  async function sync(){
    if(expirePulsoSession()){refreshPulsoGate();return;}
    if(!allowed || !session || !validConfig(config) || busy || !navigator.onLine)return;
    busy=true;
    let current=false;
    try {
      const lastOwner=localStorage.getItem(OWNER_PREFIX+appId);
      if(lastOwner && lastOwner!==session.user?.id) {
        setStatus('Hay registros locales de otra cuenta. Para evitar mezclarlos, usa otro perfil del navegador o guarda una copia y cambia de perfil.');
        return;
      }
      const activeUser=session?.user?.id;
      const remote=await remoteGet();
      if(activeUser!==session?.user?.id || !session)return;
      const local=getSnapshot(), prior=readJson(metaKey());
      const decision=syncDecision(local,remote,prior);
      if(decision==='push-new'||decision==='push'){
        await remotePut(local,remote?.revision||0);conflictRemote=null;current=true;
      }else if(decision==='empty'){
        setStatus('Sesión activa. Aún no hay registros para subir.');conflictRemote=null;current=true;
      }else if(decision==='equal'){
        saveMeta(remote.revision,remote.payload);setStatus('Datos al día.');conflictRemote=null;current=true;
      }else if(decision==='pull'){
        if(!pulsoEditing()){applyRemote(remote);current=true;}
        else setStatus('Hay novedades en la nube. Se aplicarán cuando termines de editar.');
      }else{
        showConflict(remote);
      }
    }catch(err) {setStatus('No se pudo sincronizar: '+err.message);}
    finally {
      busy=false;
      renderDialog();
      if(appId==='pulso'&&current)document.dispatchEvent(new Event('pulso-cloud-current'));
      if(pendingSync) {pendingSync=false;queueSync();}
    }
  }
  function queueSync(){
    if(!allowed || applying || !session || !validConfig(config))return;
    if(busy){pendingSync=true;return;}
    clearTimeout(timer);timer=setTimeout(()=>sync(),1300);
  }
  // Do not intercept internal cloud keys. Only the exact whitelisted app keys trigger a sync.
  if(allowed){
    Storage.prototype.setItem=function(key,value){
      const result=nativeSet.call(this,key,value);
      if(this===localStorage && APP_KEYS[appId].includes(String(key)))queueSync();
      return result;
    };
    window.addEventListener('storage', event => {
      if(event.storageArea===localStorage && APP_KEYS[appId].includes(event.key))queueSync();
    });
  }
  window.addEventListener('online',()=>sync());
  window.addEventListener('focus',()=>{if(allowed && !conflictRemote)sync();});

  function closeDialog(){if(dialog&&!pulsoLocked()){dialog.hidden=true;if(appId==='pulso')sync();}}
  function renderDialog(){
    if(!dialog||dialog.hidden)return;
    const area=dialog.querySelector('#ecosistema-cloud-body');
    dialog.querySelector('.ecs-close').hidden=pulsoLocked();
    const configuredOK=validConfig(config);
    const conf='<h3>Configurar nube privada</h3><p class="ecs-muted">Este paso se hace una vez, después de crear el proyecto y activar las políticas de seguridad.</p><form id="ecs-config-form"><label>URL de Supabase<input name="url" type="url" placeholder="https://tu-proyecto.supabase.co" required></label><label>Clave pública (publishable/anon)<input name="key" autocomplete="off" required></label><button type="submit">Guardar conexión</button></form><p class="ecs-muted">Nunca ingreses aquí una clave service_role o secret. No se envían datos a GitHub.</p>';
    const login='<h3>Tu cuenta privada</h3><p class="ecs-muted">Inicia sesión para proteger y sincronizar tus registros.</p><form id="ecs-login-form"><label>Correo<input name="email" type="email" autocomplete="username" required></label><label>Contraseña<input name="password" type="password" autocomplete="current-password" minlength="8" required></label><div class="ecs-actions"><button type="submit">Iniciar sesión</button><button type="button" id="ecs-register">Crear cuenta</button></div></form><button type="button" id="ecs-reconfigure" class="ecs-secondary">Cambiar proyecto Supabase</button>';
    const account='<h3>Cuenta conectada</h3><p>'+escapeHtml(session?.user?.email||'Cuenta privada')+'</p><p class="ecs-muted">'+(allowed?'Aplicación: '+escapeHtml(appId):'Abre una aplicación para sincronizar sus registros.')+'</p><div class="ecs-actions"><button id="ecs-sync" type="button" '+(allowed?'':'disabled')+'>Sincronizar ahora</button>'+(allowed?'<button id="ecs-history" type="button" class="ecs-secondary">Copias anteriores</button>':'<button id="ecs-overview" type="button" class="ecs-secondary">Estado de mis aplicaciones</button>')+'<button id="ecs-security" type="button" class="ecs-secondary">Seguridad</button><button id="ecs-change-password" type="button" class="ecs-secondary">Cambiar contraseña</button><button id="ecs-signout" type="button" class="ecs-secondary">Cerrar sesión</button></div><div id="ecs-password-content"></div><div id="ecs-security-content"></div><div id="ecs-history-content"></div><div id="ecs-overview-content"></div>';
    const conflicted=conflictRemote ? '<div class="ecs-warning"><strong>Dos versiones distintas</strong><p>Hay datos locales y en la nube. No reemplazaremos ninguno sin tu elección. Al recuperar la nube se descargará una copia de seguridad local antes del cambio.</p><div class="ecs-actions"><button id="ecs-use-cloud" type="button">Usar datos de la nube</button><button id="ecs-use-local" type="button" class="ecs-secondary">Subir mis datos locales</button></div></div>' : '';
    if(appId==='pulso'&&session&&!pulsoAccountMatches()){
      area.innerHTML='<h3>Entra con tu cuenta de PULSO</h3><p>Este dispositivo conserva datos de otra cuenta. No se borrarán ni mezclarán. Cierra sesión y entra con la cuenta original.</p><button type="button" id="ecs-owner-signout">Cerrar sesión</button>';
      area.querySelector('#ecs-owner-signout').onclick=signOut;return;
    }
    area.innerHTML= !configuredOK?conf:!session?login:account+conflicted;
    if(appId==='pulso'&&!session){area.querySelector('#ecs-register')?.remove();area.querySelector('#ecs-reconfigure')?.remove();const p=area.querySelector('.ecs-muted');if(p)p.textContent='Inicia sesión con tu cuenta de PULSO. Se recordará durante 30 días en este dispositivo; tus registros locales no se borran al vencer.';}
    const form=area.querySelector('#ecs-config-form');
    if(form){form.elements.url.value=config.url||'';form.elements.key.value=config.key||'';form.onsubmit=e=>{e.preventDefault();const next={url:form.elements.url.value.trim().replace(/\/+$/,''),key:form.elements.key.value.trim()};if(!validConfig(next)){setStatus('La URL y la clave pública no tienen el formato esperado.');return;}config=next;storeJson(CONFIG_KEY,config);signOut();setStatus('Conexión guardada; inicia sesión.');renderDialog();};}
    const loginForm=area.querySelector('#ecs-login-form');
    if(loginForm){
      loginForm.onsubmit=async e=>{e.preventDefault();const submit=loginForm.querySelector('[type=submit]');if(submit.disabled)return;submit.disabled=true;setStatus('Iniciando sesión…');try{await signIn(loginForm.elements.email.value.trim(),loginForm.elements.password.value);renderDialog();}catch(err){setStatus('No se pudo entrar: '+err.message);}finally{submit.disabled=false;}};
      if(area.querySelector('#ecs-register'))area.querySelector('#ecs-register').onclick=async()=>{setStatus('Creando cuenta…');try{const data=await signUp(loginForm.elements.email.value.trim(),loginForm.elements.password.value);setStatus(data.access_token?'Cuenta creada.':'Cuenta creada. Revisa el correo para verificarla y luego entra.');renderDialog();}catch(err){setStatus('No se pudo crear la cuenta: '+err.message);}};
      if(area.querySelector('#ecs-reconfigure'))area.querySelector('#ecs-reconfigure').onclick=()=>{config={url:'',key:''};nativeRemove.call(localStorage,CONFIG_KEY);signOut();renderDialog();};
    }
    if(session){
      area.querySelector('#ecs-change-password')?.addEventListener('click',()=>{
        const target=area.querySelector('#ecs-password-content');
        if(!target)return;
        if(target.firstChild){target.textContent='';return;}
        target.innerHTML='<h3>Cambiar contraseña</h3><p class="ecs-muted">Define una nueva contraseña para esta misma cuenta. No se modifican tus tareas. Si el servidor exige verificar tu identidad, solicita un código por correo.</p><form id="ecs-password-form"><label>Nueva contraseña<input name="password" type="password" autocomplete="new-password" minlength="8" required></label><label>Confirmar contraseña<input name="confirm" type="password" autocomplete="new-password" minlength="8" required></label><label>Código de verificación (solo si se solicita)<input name="nonce" autocomplete="one-time-code"></label><div class="ecs-actions"><button type="submit">Guardar nueva contraseña</button><button type="button" class="ecs-secondary" id="ecs-password-code">Enviar código</button></div><p role="status" class="ecs-muted" id="ecs-password-status"></p></form>';
        const form=target.querySelector('form'), status=target.querySelector('#ecs-password-status');
        let working=false;
        function lock(value){working=value;form.querySelectorAll('button').forEach(b=>b.disabled=value);}
        form.querySelector('#ecs-password-code').onclick=async()=>{
          if(working)return;lock(true);status.textContent='Solicitando código…';
          try{await api('/auth/v1/reauthenticate',{auth:true});status.textContent='Código solicitado. Revisa tu correo o teléfono verificado.';}catch(err){status.textContent='No se pudo enviar el código: '+err.message;}finally{lock(false);}
        };
        form.onsubmit=async e=>{
          e.preventDefault();if(working)return;
          const password=form.elements.password.value,nonce=form.elements.nonce.value.trim();
          if(password!==form.elements.confirm.value){status.textContent='Las contraseñas no coinciden.';return;}
          lock(true);status.textContent='Guardando contraseña…';
          try{
            const body={password};if(nonce)body.nonce=nonce;
            await api('/auth/v1/user',{auth:true,method:'PUT',body});
            form.reset();status.textContent='Contraseña actualizada. Ya puedes iniciar sesión en el otro dispositivo con la nueva contraseña.';
            setStatus('Contraseña actualizada correctamente.');
          }catch(err){status.textContent='No se pudo cambiar: '+err.message+' Si se exige verificar la identidad, solicita el código.';}finally{lock(false);}
        };
      });
      area.querySelector('#ecs-overview')?.addEventListener('click',async()=>{
        const target=area.querySelector('#ecs-overview-content');
        if(!target)return;
        target.textContent='Consultando el estado de tu almacenamiento privado…';
        try{
          const rows=await api('/rest/v1/app_snapshots?select=app_id,revision,updated_at&order=app_id.asc',{auth:true});
          const known=[['orbita','ÓRBITA móvil'],['brasa','BRASA'],['basketbrain','Basketbrain'],['juego-de-honor','Juego de Honor'],['pulso','PULSO'],['calistenia','Calistenia'],['patinaje','Patinaje'],['atlas-fisioterapia','ATLAS Fisioterapia']];
          const map=new Map((rows||[]).map(row=>[row.app_id,row]));
          target.innerHTML='<p class="ecs-muted">Solo se muestran tus registros. Las aplicaciones sin copia en la nube continúan guardando datos locales hasta que las abras e inicies sesión.</p>'+known.map(([key,label])=>{
            const entry=map.get(key);
            const status=entry?'☁ Copia en la nube · revisión '+Number(entry.revision):'○ Sin copia en la nube';
            return '<div class="ecs-archive"><span>'+escapeHtml(label)+'</span><small>'+escapeHtml(status)+'</small></div>';
          }).join('');
        }catch(err){target.textContent='No se pudo consultar el estado: '+err.message;}
      });
      area.querySelector('#ecs-history')?.addEventListener('click',async()=>{
        const target=area.querySelector('#ecs-history-content');
        if(!target)return;
        target.textContent='Buscando copias privadas…';
        try {
          const rows=await api('/rest/v1/app_snapshot_history?app_id=eq.'+encodeURIComponent(appId)+'&select=backup_day,revision,payload&order=backup_day.desc&limit=14',{auth:true});
          if(!rows?.length){target.textContent='Aún no hay copias anteriores. Se crearán automáticamente al actualizar datos y se conservará un máximo de 14 días con cambios.';return;}
          target.innerHTML='<p class="ecs-muted">Copias privadas disponibles (máximo 14 fechas). Recuperar una copia reemplaza la versión actual solo después de tu confirmación.</p>'+rows.map((backup,index)=>'<div class="ecs-archive"><span>'+escapeHtml(backup.backup_day)+' · v'+Number(backup.revision)+'</span><button class="ecs-secondary" data-ecs-download="'+index+'" type="button">Descargar</button><button data-ecs-restore="'+index+'" type="button">Restaurar</button></div>').join('');
          target.querySelectorAll('[data-ecs-download]').forEach(button=>button.addEventListener('click',()=>{
            const backup=rows[Number(button.dataset.ecsDownload)];
            if(backup?.payload?.schema===1 && backup?.payload?.keys)exportEmergency(backup.payload);
          }));
          target.querySelectorAll('[data-ecs-restore]').forEach(button=>button.addEventListener('click',async()=>{
            const backup=rows[Number(button.dataset.ecsRestore)];
            if(!backup?.payload?.keys || backup.payload.schema!==1){setStatus('La copia seleccionada no tiene un formato compatible.');return;}
            if(!confirm('¿Restaurar los registros del '+backup.backup_day+' en '+appId+'? Esto reemplazará la versión actual en la nube y en este navegador.'))return;
            const local=getSnapshot();
            if(local)exportEmergency(local);
            setStatus('Restaurando copia privada…');
            try {
              const latest=await remoteGet();
              if(!latest)throw new Error('No existe una versión actual para restaurar.');
              if(local && digest(local)!==digest(latest.payload) && !confirm('Tus datos del navegador difieren de la nube. Ya se intentó descargar una copia local. ¿Deseas continuar?'))return;
              const revision=await remotePut(backup.payload,Number(latest.revision));
              applyRemote({revision,payload:backup.payload});
            }catch(err){setStatus('No se pudo restaurar: '+err.message);}
          }));
        }catch(err){setStatus('No se pudieron consultar las copias: '+err.message);target.textContent='';}
      });
      area.querySelector('#ecs-security')?.addEventListener('click',async()=>{
        const target=area.querySelector('#ecs-security-content');
        if(!target)return;
        target.textContent='Revisando las sesiones de tu cuenta…';
        try {
          const records=await api('/rest/v1/rpc/my_security_sessions',{method:'POST',auth:true,body:{}});
          const sessions=Array.isArray(records)?records:[];
          const date=v=>v?new Date(v).toLocaleString('es-CO'):'Sin fecha';
          const maskedIp=v=>{
            const ip=String(v||'');
            if(!ip)return 'IP no disponible';
            if(ip.includes(':'))return ip.split(':').slice(0,2).join(':')+':…';
            const parts=ip.split('.');return parts.length===4?parts.slice(0,2).join('.')+'.x.x':'IP protegida';
          };
          target.innerHTML='<h3>Seguridad de la cuenta</h3>'+
            '<p class="ecs-muted">Sesiones registradas: '+sessions.length+'. No es un contador de visitantes del portal. Dos sesiones también pueden ser tuyas; estos datos no prueban quién utilizó el equipo.</p>'+
            sessions.map(rec=>'<div class="ecs-archive"><div><strong>'+(rec.is_current?'● Sesión actual':'Otra sesión')+'</strong><div class="ecs-muted">Creada: '+escapeHtml(date(rec.created_at))+'<br>Última actividad: '+escapeHtml(date(rec.last_seen_at))+'<br>Red: '+escapeHtml(maskedIp(rec.ip_address))+'<br>'+escapeHtml(String(rec.device||'Navegador no identificado').slice(0,170))+'</div></div></div>').join('')+
            '<p class="ecs-muted">El inicio de sesión se protege con contraseña. Cerrar sesiones no elimina datos guardados localmente en otros dispositivos. Los tokens de acceso antiguos pueden seguir activos hasta vencer.</p>'+
            '<div class="ecs-actions"><button type="button" id="ecs-other-logouts">Cerrar otras sesiones</button><button type="button" id="ecs-refresh-security" class="ecs-secondary">Actualizar</button></div>';
          target.querySelector('#ecs-refresh-security')?.addEventListener('click',()=>area.querySelector('#ecs-security')?.click());
          target.querySelector('#ecs-other-logouts')?.addEventListener('click',async()=>{
            if(!confirm('¿Cerrar todas las demás sesiones de Supabase? Tendrás que volver a iniciar sesión en esos dispositivos.'))return;
            try {
              await api('/auth/v1/logout?scope=others',{method:'POST',auth:true});
              setStatus('Se solicitó cerrar las otras sesiones. Los tokens de acceso antiguos pueden permanecer válidos hasta su vencimiento.');
              target.textContent='Las demás sesiones fueron revocadas. Pulsa «Seguridad» para consultar el estado actualizado.';
            }catch(err){setStatus('No se pudieron cerrar otras sesiones: '+err.message);}
          });
        }catch(err){target.textContent='No fue posible obtener tus sesiones: '+err.message;}
      });
      area.querySelector('#ecs-signout')?.addEventListener('click',signOut);
      area.querySelector('#ecs-sync')?.addEventListener('click',()=>sync());
      area.querySelector('#ecs-use-cloud')?.addEventListener('click',async()=>{
        if(busy||!conflictRemote)return;
        if(!confirm('¿Restaurar la versión de la nube en esta aplicación? Se descargará una copia de tus datos locales antes de sustituirlos.'))return;
        const chosen=conflictRemote.revision;busy=true;
        try{const latest=await remoteGet();if(!latest||latest.revision!==chosen){if(latest)showConflict(latest);setStatus('La copia de la nube cambió. Revisa las versiones antes de elegir.');return;}applyRemote(latest);}
        catch(err){setStatus('No se pudo recuperar la nube: '+err.message);}
        finally{busy=false;renderDialog();if(pendingSync){pendingSync=false;queueSync();}}
      });
      area.querySelector('#ecs-use-local')?.addEventListener('click',async()=>{
        if(busy||!conflictRemote)return;
        if(!confirm('¿Reemplazar la versión en la nube por los datos de este navegador?'))return;
        const chosen=conflictRemote.revision;busy=true;
        try{await remotePut(getSnapshot(),chosen);conflictRemote=null;}
        catch(err){setStatus('Conflicto o error al guardar. Vuelve a sincronizar: '+err.message);}
        finally{busy=false;renderDialog();if(pendingSync){pendingSync=false;queueSync();}}
      });
    }
  }
  function openDialog(){
    if(!dialog){
      const style=document.createElement('style');
      style.textContent='.ecs-open{position:fixed;right:16px;bottom:18px;z-index:99998;background:#172636;color:white;border:1px solid #557d9d;border-radius:100px;padding:10px 15px;cursor:pointer;font:600 13px system-ui;box-shadow:0 5px 20px #0006}.ecs-backdrop{position:fixed;inset:0;z-index:99999;background:#0009;display:grid;place-items:center;padding:16px}.ecs-backdrop[hidden]{display:none}.ecs-panel{width:min(480px,100%);max-height:90vh;overflow:auto;background:#111c29;color:#fafafa;border:1px solid #526171;border-radius:18px;padding:24px;font:14px/1.5 system-ui;box-shadow:0 20px 70px #0008}.ecs-panel h2{margin:0 0 4px;font-size:22px}.ecs-panel h3{font-size:17px;margin:10px 0}.ecs-panel label{display:grid;gap:6px;margin:11px 0}.ecs-panel input{font:inherit;box-sizing:border-box;width:100%;border:1px solid #708195;border-radius:8px;background:#26354a;color:#fff;padding:10px}.ecs-panel button{font:inherit;background:#2a7ec6;color:#fff;border:0;border-radius:8px;padding:10px 13px;cursor:pointer}.ecs-panel button.ecs-secondary{background:#34465a}.ecs-panel button[disabled]{opacity:.5;cursor:default}.ecs-muted{color:#c1cbd8;font-size:12px}.ecs-actions{display:flex;gap:10px;flex-wrap:wrap;margin:13px 0}.ecs-warning{border:1px solid #a97532;border-radius:9px;padding:12px;margin-top:14px;background:#362616}.ecs-archive{display:flex;flex-wrap:wrap;align-items:center;gap:7px;margin:8px 0;padding:8px 0;border-top:1px solid #46576b}.ecs-archive span{flex:1;min-width:120px;font-size:12px}.ecs-close{float:right}.ecs-panel #ecosistema-cloud-status{margin-top:16px;color:#b3dfb8;font-size:12px;min-height:16px}';
      if(appId==='pulso')style.textContent+='.ecs-pulso-locked .ecs-backdrop{background:#080f1d;z-index:2147483647}.ecs-pulso-locked #shell{visibility:hidden;pointer-events:none}.ecs-pulso-locked .ecs-open{display:none}.ecs-pulso-locked{overflow:hidden!important}.ecs-panel .ecs-close[hidden]{display:none!important}';
      document.head.appendChild(style);
      dialog=document.createElement('div');dialog.className='ecs-backdrop';dialog.hidden=true;
      dialog.innerHTML='<div class="ecs-panel" role="dialog" aria-modal="true" aria-label="Cuenta privada del ecosistema"><button type="button" class="ecs-close ecs-secondary" aria-label="Cerrar">✕</button><h2>Mi Ecosistema · Nube privada</h2><div id="ecosistema-cloud-body"></div><div id="ecosistema-cloud-status" role="status"></div></div>';
      dialog.querySelector('.ecs-close').onclick=closeDialog;
      dialog.addEventListener('click',e=>{if(e.target===dialog)closeDialog();});
      document.addEventListener('keydown',e=>{if(e.key==='Escape' && !dialog.hidden)closeDialog();});
      document.body.appendChild(dialog);
    }
    dialog.hidden=false;renderDialog();setStatus(statusText || (session?'Sesión conectada.':'Los datos actuales seguirán en este navegador.'));
  }
  ready().then(()=>{
    const button=document.createElement('button');button.type='button';button.className='ecs-open';
    button.textContent='☁ Mi cuenta';button.title='Almacenamiento y sincronización privados';button.addEventListener('click',openDialog);document.body.appendChild(button);
    if(allowed && session && validConfig(config))sync();
    if(appId==='pulso'){
      refreshPulsoGate();
      function checkPulsoAccess(){if(expirePulsoSession())refreshPulsoGate();else if(pulsoLocked()!==document.body.classList.contains('ecs-pulso-locked'))refreshPulsoGate();}
      document.addEventListener('visibilitychange',()=>{checkPulsoAccess();syncPulsoWhenVisible();});
      window.addEventListener('focus',checkPulsoAccess);
      window.addEventListener('storage',e=>{if(e.key===SESSION_KEY){session=readJson(SESSION_KEY);conflictRemote=null;expirePulsoSession();refreshPulsoGate();if(!pulsoLocked())sync();}});
      setInterval(checkPulsoAccess,10000);
      setInterval(syncPulsoWhenVisible,20000);
    }
  });
  window.EcosistemaCloud={open:openDialog,sync,appId,connected:()=>appId==='pulso'?!pulsoLocked():!!session,configured:()=>validConfig(config),accessAllowed:()=>!pulsoLocked()};
})();
