/* Calistenia Skill Lab v3 — datos personales solo en el navegador */
(()=>{
"use strict";
const KEY="calistenia_unificado_v3";
const OLD_CATALOG="calistenia_skill_lab_gold_v1",OLD_LAB="calistenia_performance_lab_v1",OLD_STANDALONE="calistenia_progreso_v2";
const $=id=>document.getElementById(id);
const h=x=>String(x??"").replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,9);
const num=(x,otherwise=0)=>x!==""&&x!=null&&Number.isFinite(Number(x))?Number(x):otherwise;
const localDate=(d=new Date())=>{let q=new Date(d);return q.getFullYear()+"-"+String(q.getMonth()+1).padStart(2,"0")+"-"+String(q.getDate()).padStart(2,"0");};
const dateText=d=>{try{return new Date(d+"T12:00:00").toLocaleDateString("es-CO",{day:"numeric",month:"short",year:"numeric"});}catch{return d||"—";}};
const copy=v=>JSON.parse(JSON.stringify(v));
const cats={empuje:"Empuje",traccion:"Tracción",fondos:"Fondos",core:"Core",piernas:"Piernas",handstand:"Handstand",palancas:"Palancas",planche:"Planche",suelo:"Suelo",rehab:"Piernas +",personal:"Personales"};
let catalog=[],state=null,view="hoy",timerId=null,iso=null,restAlerted=false,historyUndo=null,trainingMode="quick",skillsLimit=30;
const getSaved=k=>{try{return JSON.parse(localStorage.getItem(k)||"null");}catch{return null;}};
const defaults=()=>({schemaVersion:3,createdAt:Date.now(),updatedAt:Date.now(),lastBackupAt:null,
 custom:[],progress:{},routines:[],sessions:[],tests:[],body:[],activeSession:null,ui:{weeklyGoal:4,cycleStart:localDate(),nextRoutine:0,selectedRoutine:"",showHelp:true},
 legacySnapshots:{},migratedAt:null});
function skill(id){return catalog.find(x=>x.id===id)||state.custom.find(x=>x.id===id)||{id,name:"Ejercicio no disponible",cat:"personal",level:1,unit:"rep",siguientes:[]};}
function allSkills(){return [...catalog,...state.custom];}
function makeStep(id,sets=3,low=6,high=12,rir=2,rest=120,unit){const s=skill(id);return {id:uid(),skillId:id,sets,low,high,rir,rest,unit:unit||(s.unit==="s"?"s":"rep"),variant:s.name};}
function makeRoutine(name,focus,ids){return {id:uid(),name,focus,items:ids.map(x=>makeStep(...x))};}
function initialRoutines(){return [
 makeRoutine("Superior A","Tracción + empuje",[["cali-29",3,5,10,2,180],["cali-34",3,6,12,2,150],["cali-21",2,8,12,2,120],["cali-101",2,6,12,2,120]]),
 makeRoutine("Inferior A","Piernas y tobillos, según tolerancia",[["cali-51",2,8,12,3,120],["pierna-19",3,10,15,2,90],["cali-41",2,8,12,3,90]]),
 makeRoutine("Superior B","Técnica + volumen",[["cali-101",3,8,12,2,120],["cali-112",2,6,12,2,120],["cali-22",3,8,12,2,150],["cali-31",2,15,25,3,90,"s"]]),
 makeRoutine("Inferior B","Estabilidad y posterior",[["cali-51",2,8,12,3,120],["cali-55",2,6,10,3,120],["pierna-19",2,10,15,2,90],["cali-109",2,15,30,3,60,"s"]])
];}
function oldToRoutine(r,source){const steps=Array.isArray(r.items)?r.items:Array.isArray(r.steps)?r.steps:[];return {id:source+"-"+String(r.id||uid()),name:String(r.name||"Rutina recuperada"),focus:String(r.focus||r.note||"Recuperada"),items:steps.map(st=>({id:uid(),skillId:st.skillId||st.exerciseId||"",sets:Math.max(1,num(st.sets,3)),low:Math.max(1,num(st.low,st.target||6)),high:Math.max(1,num(st.high,st.target||12)),rir:num(st.rir,2),rest:num(st.rest,st.restSec||120),unit:st.unit==="s"||st.unit==="seconds"?"s":"rep",variant:String(st.variant||skill(st.skillId).name)})).filter(x=>x.skillId)};}
function migrateLabSession(s){return {id:"lab-"+String(s.id||uid()),routineId:"lab-"+String(s.routineId||""),name:s.routineName||"Sesión anterior",date:s.date||localDate(s.createdAt),energy:num(s.readiness,3),weight:s.bodyWeight||"",completed:true,source:"laboratorio anterior",lines:(s.entries||[]).map(e=>({skillId:e.skillId,variant:e.variant||skill(e.skillId).name,rest:num(e.rest,120),load:num(e.load),low:0,high:0,rirTarget:2,unit:"rep",setsTarget:(e.sets||[]).length,series:(e.sets||[]).filter(z=>num(z.reps)>0||num(z.seconds)>0).map(z=>({reps:num(z.reps),seconds:num(z.seconds),rir:z.rir===""?null:num(z.rir),quality:e.quality||"limpia",pain:num(e.pain),at:s.date||localDate()}))})),notes:s.notes||""};}
function migrateCatalogSession(s){const steps=s.steps||[];return {id:"old-"+String(s.id||uid()),routineId:"old-"+String(s.routineId||""),name:s.name||"Sesión anterior",date:localDate(s.started||s.finished||Date.now()),energy:null,weight:"",completed:s.completed!==false,source:"catálogo anterior",lines:steps.map(st=>({skillId:st.skillId,variant:skill(st.skillId).name,rest:num(st.rest,90),load:0,low:0,high:num(st.target),rirTarget:2,unit:st.unit==="s"?"s":"rep",setsTarget:num(st.sets,1),series:(s.entries||[]).filter(e=>e.stepId===st.id||(!e.stepId&&e.skillId===st.skillId)).map(e=>({reps:e.unit==="s"?0:num(e.v),seconds:e.unit==="s"?num(e.v):0,rir:null,quality:"no registrada",pain:null,at:e.date||s.finished}))})),notes:""};}
function normalizeState(s){const d=defaults();if(!s||typeof s!=="object")return d;
let o={...d,...s,schemaVersion:3};o.custom=Array.isArray(s.custom)?s.custom:[];o.progress=s.progress&&typeof s.progress==="object"?s.progress:{};for(const k of ["routines","sessions","tests","body"])o[k]=Array.isArray(s[k])?s[k]:[];o.ui={...d.ui,...(s.ui||{})};o.legacySnapshots=s.legacySnapshots&&typeof s.legacySnapshots==="object"?s.legacySnapshots:{};return o;}
function migrate(){let old=getSaved(OLD_CATALOG),lab=getSaved(OLD_LAB),stand=getSaved(OLD_STANDALONE);
const d=defaults();d.legacySnapshots={catalog:old?copy(old):null,laboratorio:lab?copy(lab):null,catalogoAnterior:stand?copy(stand):null};
d.migratedAt=Date.now();d.custom=Array.isArray(old?.custom)?copy(old.custom):[];
d.progress=copy(old?.progress||stand?.progress||{});
const aliases={"suelo-04":"cali-18","fundamentos-19":"cali-24","barra-15":"cali-35","barra-14":"cali-37","barra-23":"cali-49","suelo-16":"cali-56","suelo-19":"cali-59","fundamentos-11":"cali-63","barra-28":"cali-75"};
for(const [from,to] of Object.entries(aliases)){if(d.progress[from]&&!d.progress[to])d.progress[to]=copy(d.progress[from]);}
const catR=Array.isArray(old?.routines)?old.routines:[],labR=Array.isArray(lab?.routines)?lab.routines:[];
d.routines=catR.length?catR.map(x=>oldToRoutine(x,"old")):labR.length?labR.map(x=>oldToRoutine(x,"lab")):initialRoutines();
if(catR.length&&labR.length){const used=new Set(d.routines.map(x=>x.name.toLowerCase()));for(const rr of labR){if(!used.has(String(rr.name).toLowerCase())){d.routines.push(oldToRoutine(rr,"lab"));used.add(String(rr.name).toLowerCase());}}}
d.sessions=[...(Array.isArray(old?.sessions)?old.sessions:[]).map(migrateCatalogSession),...(Array.isArray(lab?.sessions)?lab.sessions:[]).map(migrateLabSession)];
d.tests=Array.isArray(lab?.tests)?copy(lab.tests):[];d.body=Array.isArray(lab?.body)?copy(lab.body):[];
return d;}
function save(){state.updatedAt=Date.now();try{localStorage.setItem(KEY,JSON.stringify(state));$("sync-status").textContent="✓ Guardado local";}catch(e){$("sync-status").textContent="⚠ Sin guardar";toast("El navegador no pudo guardar. Exporta una copia.");}}
function toast(msg){const el=$("toast");el.textContent=msg;el.hidden=false;clearTimeout(toast._t);toast._t=setTimeout(()=>el.hidden=true,3300);}
function downloadJSON(){state.lastBackupAt=Date.now();save();const payload={app:"calistenia-skill-lab",schemaVersion:3,exportedAt:new Date().toISOString(),data:state};const url=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:"application/json"}));const a=document.createElement("a");a.href=url;a.download="Calistenia_3_respaldo_"+localDate()+".json";a.click();setTimeout(()=>URL.revokeObjectURL(url),2500);toast("Respaldo completo exportado.");renderSettings();}
function show(page){if(state.activeSession&&page==="hoy"){}view=page;document.querySelectorAll(".page").forEach(el=>el.classList.toggle("active",el.id==="page-"+page));document.querySelectorAll("[data-nav]").forEach(el=>{el.classList.toggle("active",el.dataset.nav===page);el.setAttribute("aria-current",el.dataset.nav===page?"page":"false");});if(page==="hoy")renderHome();if(page==="entrenar")renderTraining();if(page==="habilidades")renderSkills();if(page==="progreso")renderProgress();window.scrollTo({top:0,behavior:"instant"});}
function sessionDay(s){return /^\d{4}-\d{2}-\d{2}$/.test(s.date||"")?s.date:localDate(s.date||Date.now());}
function sessionsByDay(){const m=new Map();for(const s of state.sessions){let key=sessionDay(s);m.set(key,(m.get(key)||0)+1);}return m;}
function sessionsInWeek(){const today=new Date();const off=(today.getDay()+6)%7;today.setHours(0,0,0,0);today.setDate(today.getDate()-off);return state.sessions.filter(s=>new Date(sessionDay(s)+"T12:00:00")>=today).length;}
function monthlySessions(){return state.sessions.filter(s=>sessionDay(s).slice(0,7)===localDate().slice(0,7));}
function latestSession(){return state.sessions.slice().sort((a,b)=>(sessionDay(b)).localeCompare(sessionDay(a)))[0];}
function nextRoutine(){if(!state.routines.length)return null;return state.routines[state.ui.nextRoutine%state.routines.length];}
function weeklyMean(){const now=new Date();let in28=state.sessions.filter(s=>new Date(sessionDay(s)+"T12:00:00")>=new Date(now.getTime()-28*86400000));return (in28.length/4).toFixed(1);}
function achievements(){let a=[];if(state.sessions.length)a.push("Primera sesión registrada");if(state.sessions.length>=10)a.push("10 sesiones completadas");if(state.tests.length)a.push("Primera prueba de fuerza");if(Object.values(state.progress).some(p=>p.status==="dominado"))a.push("Primera habilidad dominada");return a;}
function renderHome(){const w=$("welcome");const ms=monthlySessions(),week=sessionsInWeek(),goal=Math.max(1,num(state.ui.weeklyGoal,4)),r=nextRoutine(),last=latestSession(),actual=state.activeSession;
w.innerHTML=state.migratedAt&&!state.lastBackupAt?'<div class="message">Tus registros anteriores se han copiado al almacén nuevo sin borrar los originales. Descarga el primer respaldo para conservar esta migración. <button class="tiny" data-act="backup">Respaldar ahora</button></div>':state.lastBackupAt&&Date.now()-state.lastBackupAt>7*86400000?'<div class="message warn">Hace más de siete días que no descargas un respaldo. <button class="tiny" data-act="backup">Descargar copia</button></div>':"";
if(actual){$("today-hero").innerHTML='<div class="hero"><div><span class="label">ENTRENAMIENTO EN CURSO</span><h2>'+h(actual.name)+'</h2><p>Tu progreso se conserva aunque salgas de esta pantalla.</p><button class="primary" data-act="resume">▶ Continuar entrenamiento</button></div></div>';}
else if(r){$("today-hero").innerHTML='<div class="hero"><div><span class="label">TU PRÓXIMA RUTINA</span><h2>'+h(r.name)+'</h2><p>'+h(r.focus||"")+" · "+r.items.length+' ejercicios</p><div class="hero-actions"><button class="primary" data-act="start" data-id="'+h(r.id)+'">▶ Empezar rutina</button><button class="ghost" data-act="routines">Ver rutinas</button></div></div><div class="ring" style="--pct:'+Math.min(100,week/goal*100)+'%"><div><strong>'+week+'/'+goal+'</strong><small>esta semana</small></div></div></div>';}
else{$("today-hero").innerHTML='<div class="nothing">Crea una rutina para comenzar. <button class="primary" data-act="routines">Configurar</button></div>';}
$("home-kpis").innerHTML=[
["Sesiones este mes",ms.length],["Promedio semanal (28 días)",weeklyMean()],["Última sesión",last?dateText(sessionDay(last)):"—"],["Logros",achievements().length]
].map(x=>'<div class="kpi"><strong>'+h(x[1])+'</strong><span>'+h(x[0])+'</span></div>').join("");
const now=new Date(),year=now.getFullYear(),month=now.getMonth(),first=new Date(year,month,1),lastDay=new Date(year,month+1,0).getDate(),offset=(first.getDay()+6)%7,counts=sessionsByDay();
let cells=["L","M","M","J","V","S","D"].map(x=>'<div class="cal-head">'+x+"</div>").join("");
for(let j=0;j<offset;j++)cells+='<div aria-hidden="true"></div>';
for(let i=1;i<=lastDay;i++){const date=localDate(new Date(year,month,i)),n=counts.get(date)||0;cells+='<div class="day '+(n?"active ":"")+(date===localDate()?"today":"")+'" title="'+h(date)+": "+n+' sesión(es)" aria-label="'+h(date)+": "+n+' sesión(es)">'+i+"</div>";}
$("calendar-card").innerHTML='<div class="split"><h2 class="card-title">Calendario de actividad</h2><span class="pill">'+now.toLocaleDateString("es-CO",{month:"long",year:"numeric"})+'</span></div><div class="calendar">'+cells+'</div><p class="small muted" style="margin-top:14px">Dorado: hubo entrenamiento. Los días de descanso no son fallos.</p>';
const ins=[];if(last)ins.push("Última sesión: "+last.name+" el "+dateText(sessionDay(last))+".");if(state.tests.length)ins.push(state.tests.length+" prueba(s) de fuerza registradas.");if(state.body.length)ins.push(state.body.length+" medición(es) corporales.");if(!ins.length)ins.push("Registra tu primera sesión y aquí aparecerán observaciones automáticas.");
$("home-insights").innerHTML='<h2 class="card-title">Tu evolución</h2><div class="statrow"><span>Sesiones de las últimas 4 semanas</span><strong>'+state.sessions.filter(s=>Date.now()-new Date(sessionDay(s)).getTime()<28*86400000).length+'</strong></div><div class="statrow"><span>Constancia mensual</span><strong>'+ms.length+' sesiones</strong></div>'+ins.map(x=>'<p class="small">'+h(x)+'</p>').join("")+'<h3 class="card-title">Hitos</h3>'+(achievements().length?achievements().map(x=>'<div class="pill good" style="margin:3px">◆ '+h(x)+'</div>').join(""):'<p class="muted small">Aparecerán conforme entrenes.</p>');
let steps=[["Configurar una rutina",state.routines.length>0],["Registrar primera sesión",state.sessions.length>0],["Realizar primera prueba",state.tests.length>0]];
$("home-onboarding").innerHTML='<div class="section-head"><h2>Tu primer ciclo · 6 semanas</h2><span class="pill">'+steps.filter(x=>x[1]).length+'/3 pasos iniciales</span></div><div class="card">'+steps.map(x=>'<div class="step"><input type="checkbox" disabled '+(x[1]?"checked":"")+' aria-label="'+h(x[0])+'"><div>'+h(x[0])+'</div></div>').join("")+'<p class="small muted">La guía se marca sola. Conserva tus ejercicios principales unas 4–6 semanas; luego compara resultados.</p></div>';}
