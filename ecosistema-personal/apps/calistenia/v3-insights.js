/* Calistenia 3.1 · Visualizaciones y comparaciones basadas en registros (sin alterar datos). */
(()=>{"use strict";
const H=x=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const N=(x,d=0)=>x!==""&&x!==null&&x!==undefined&&Number.isFinite(Number(x))?Number(x):d;
const finite=x=>x!==""&&x!==null&&x!==undefined&&Number.isFinite(Number(x));
const day=x=>{let raw=String(x||"");return /^\d{4}-\d\d-\d\d/.test(raw)?raw.slice(0,10):"";};
const iso=d=>{const y=d.getFullYear(),m=String(d.getMonth()+1).padStart(2,"0"),v=String(d.getDate()).padStart(2,"0");return y+"-"+m+"-"+v;};
const dateHuman=x=>{try{return new Date(day(x)+"T12:00:00").toLocaleDateString("es-CO",{day:"numeric",month:"short"});}catch{return x;}};
const avg=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:null;
const round=(v,n=1)=>Number.isFinite(v)?Number(v).toLocaleString("es-CO",{maximumFractionDigits:n}):"—";
const select=(key,items,value)=>'<select class="ins-select" data-i-select="'+key+'" aria-label="'+H(key)+'">'+items.map(([k,n])=>'<option value="'+H(k)+'" '+(String(k)===String(value)?"selected":"")+'>'+H(n)+'</option>').join("")+'</select>';
const catName=x=>({empuje:"Empuje",traccion:"Tracción",fondos:"Fondos",core:"Core",piernas:"Piernas",handstand:"Handstand",palancas:"Palancas",planche:"Planche",suelo:"Suelo",rehab:"Piernas +",personal:"Personal"})[x]||"Otra";
function fingerprint(s){const lines=(s.lines||[]).filter(l=>(l.series||[]).length).map(l=>[
l.skillId,l.unit, ...l.series.map(z=>[N(z.reps),N(z.seconds)])
]);if(!lines.length)return null;return JSON.stringify([day(s.date),lines]);}
function uniqueSessions(state){let seen=new Map(),unique=[],suspects=[];
for(const s of state.sessions||[]){const sig=fingerprint(s);if(!sig){unique.push(s);continue;}const earlier=seen.get(sig);
if(earlier&&s.source&&earlier.source&&s.source!==earlier.source){suspects.push({one:earlier,two:s});continue;}unique.push(s);if(!earlier)seen.set(sig,s);}
return {sessions:unique,suspects};}
function lineIndex(session,id){return (session.lines||[]).findIndex(x=>x.skillId===id);}
function contextComparison(a,b,sa,sb){let reasons=[],cautions=[];if(!a||!b)return {ok:false,status:"No comparable",reasons:["No hay dos registros del mismo ejercicio."],cautions:[]};
if(a.skillId!==b.skillId)reasons.push("Cambió el ejercicio");
if(a.unit!==b.unit)reasons.push("Cambió la unidad (repeticiones/segundos)");
if((a.variant||"").trim().toLowerCase()!==(b.variant||"").trim().toLowerCase())reasons.push("Cambió la variante o asistencia");
if(Math.abs(N(a.load)-N(b.load))>.25)reasons.push("Cambió el lastre");
if(Math.abs(N(a.rest)-N(b.rest))>15)reasons.push("Cambió el descanso planificado");
if((a.series||[]).length!==(b.series||[]).length)reasons.push("Cambió el número de series");
if(sa&&sb&&lineIndex(sa,a.skillId)!==lineIndex(sb,b.skillId))reasons.push("Cambió el orden del ejercicio");
if(sa&&sb){const ix=lineIndex(sa,a.skillId),iy=lineIndex(sb,b.skillId);if(ix>=0&&iy>=0&&ix===iy&&ix>0){const pa=(sa.lines||[]).slice(0,ix).map(x=>x.skillId+"|"+x.unit+"|"+x.series.length).join(";"),pb=(sb.lines||[]).slice(0,iy).map(x=>x.skillId+"|"+x.unit+"|"+x.series.length).join(";");if(pa!==pb)reasons.push("Cambió el trabajo antes del ejercicio");}}
if(a.series?.some(x=>x.quality!=="limpia")||b.series?.some(x=>x.quality!=="limpia"))reasons.push("Técnica distinta o no documentada");
if(a.series?.some(x=>!finite(x.rir))||b.series?.some(x=>!finite(x.rir)))reasons.push("Faltan registros del RIR");
else if(a.series?.length&&b.series?.length){const r1=avg(a.series.map(x=>N(x.rir))),r2=avg(b.series.map(x=>N(x.rir)));if(Math.abs(r1-r2)>1)reasons.push("Cambió el esfuerzo (RIR)");}
if(finite(sa?.energy)&&finite(sb?.energy)&&Math.abs(N(sa.energy)-N(sb.energy))>=2)cautions.push("Energía inicial diferente");
if(finite(sa?.weight)&&finite(sb?.weight)&&Math.abs(N(sa.weight)-N(sb.weight))>Math.max(1.5,.025*N(sb.weight)))cautions.push("Peso corporal diferente");
if(!finite(sa?.energy)||!finite(sb?.energy))cautions.push("Energía no registrada en ambas sesiones");
if(a.series?.some(x=>finite(x.pain)&&N(x.pain)>=5)||b.series?.some(x=>finite(x.pain)&&N(x.pain)>=5))cautions.push("Molestias relevantes registradas");
return {ok:!reasons.length,status:reasons.length?"No comparable":cautions.length?"Comparable con contexto":"Comparable",reasons,cautions};}
function compareTests(a,b){let reasons=[];if(!a||!b)return {ok:false,status:"Sin referencia anterior",reasons:["Hace falta otra prueba de la misma variante."]};
if(a.skillId!==b.skillId)reasons.push("Otro movimiento");
if(a.variant?.trim().toLowerCase()!==b.variant?.trim().toLowerCase())reasons.push("Otra variante");
if(a.unit!==b.unit)reasons.push("Diferente unidad");
if(Math.abs(N(a.load)-N(b.load))>.25)reasons.push("Cambió el lastre");
if(Math.abs(N(a.rest)-N(b.rest))>15)reasons.push("Cambió el descanso");
if(!finite(a.rir)||!finite(b.rir)||Math.abs(N(a.rir)-N(b.rir))>1)reasons.push("RIR diferente o desconocido");
if(a.quality!=="limpia"||b.quality!=="limpia")reasons.push("Técnica no comparable");
if(finite(a.bodyWeight)&&finite(b.bodyWeight)&&Math.abs(N(a.bodyWeight)-N(b.bodyWeight))>Math.max(1.5,.025*N(b.bodyWeight)))reasons.push("Peso corporal diferente");
return {ok:!reasons.length,status:reasons.length?"No comparable":"Comparable",reasons};}
function frameHTML(title,body,note=""){return '<section class="ins-card"><h3>'+title+'</h3>'+body+(note?'<p class="ins-note">'+note+'</p>':"")+'</section>';}
function svgChart(points,{unit="",minZero=false,sample=false,allowConnect=true}={}){const data=points.filter(p=>Number.isFinite(Number(p.value))).map(x=>({...x,value:Number(x.value)}));
if(!data.length)return '<div class="ins-empty"><strong>Sin registros todavía</strong><p>Tu primera medición establecerá el punto de partida. A partir de la segunda podremos comparar.</p></div>';
let w=760,he=250,padL=52,padR=22,top=16,bottom=50;let low=Math.min(...data.map(p=>p.value)),high=Math.max(...data.map(p=>p.value));
let spread=high-low;if(spread<1)spread=Math.max(1,Math.abs(high)*.15);low=minZero?0:Math.max(0,low-spread*.25);high+=spread*.25;if(high<=low)high=low+1;
let x=i=>padL+(i/(Math.max(1,data.length-1)))*(w-padL-padR),y=v=>top+(he-bottom-top)*(high-v)/(high-low);
let lines=[];if(data.length>1){for(let i=1;i<data.length;i++){if(allowConnect&&data[i].link===false)continue;lines.push('<line x1="'+x(i-1)+'" x2="'+x(i)+'" y1="'+y(data[i-1].value)+'" y2="'+y(data[i].value)+'" stroke="'+(sample?"#b58a66":"#e4c27d")+'" stroke-width="3" stroke-linecap="round"/>');}}
let grid=Array.from({length:4},(_,j)=>{const v=low+(high-low)*j/3,yy=y(v);return '<line x1="'+padL+'" y1="'+yy+'" x2="'+(w-padR)+'" y2="'+yy+'" stroke="#494638" stroke-dasharray="3 5"/><text x="5" y="'+(yy+4)+'">'+H(round(v,1))+'</text>';}).join("");
let ticks=data.map((p,i)=>{if(data.length>7&&i%Math.ceil(data.length/6)!==0&&i!==data.length-1)return "";return '<text x="'+x(i)+'" y="'+(he-18)+'" text-anchor="middle">'+H(dateHuman(p.date))+'</text>';}).join("");
let dots=data.map((p,i)=>'<circle cx="'+x(i)+'" cy="'+y(p.value)+'" r="5.5" stroke="#121310" stroke-width="1.4" fill="'+(p.link===false?"#ffbe78":"#f3d595")+'"><title>'+H(p.date)+": "+H(round(p.value,1))+" "+H(unit)+(p.note?" · "+H(p.note):"")+'</title></circle>').join("");
return '<div class="ins-chart-wrap"><svg class="ins-chart" viewBox="0 0 '+w+" "+he+'" role="img" aria-label="Evolución de '+H(unit)+' en '+data.length+' registros"><title>Evolución · '+H(unit)+(sample?" · Datos de ejemplo":"")+'</title>'+grid+lines.join("")+dots+ticks+'<text x="'+(w-padR)+'" y="16" text-anchor="end">'+H(unit)+'</text></svg></div>';}
function dateRangeOptions(){return [["42","6 semanas"],["90","3 meses"],["365","12 meses"],["all","Todo"]];}
function withinDays(date,days){if(days==="all")return true;const t=new Date(day(date)+"T12:00:00").getTime();return Number.isFinite(t)&&t>=Date.now()-N(days,90)*86400000;}
function defaultExercise(sessions,catalog,state){let id=state.ui.insightSkill;const skills=new Set(catalog.map(x=>x.id));if(id&&skills.has(id))return id;for(const s of [...sessions].reverse()){for(const l of s.lines||[]){if(skills.has(l.skillId)&&l.series?.length)return l.skillId;}}return skills.has("cali-29")?"cali-29":catalog[0]?.id;}
function summary(state,sessions){let now=new Date(),lastMonth=sessions.filter(s=>day(s.date).slice(0,7)===iso(now).slice(0,7)),last28=sessions.filter(s=>withinDays(s.date,28));
let dates=new Set(last28.map(x=>day(x.date)));const weekly=last28.length/4;return {monthly:lastMonth.length,weekly,days:dates.size,latest:[...sessions].sort((a,b)=>day(b.date).localeCompare(day(a.date)))[0]||null};}
function samplePoints(kind){let d=new Date();return [6,5,4,3,2,1].map((k,i)=>{let x=new Date(d.getFullYear(),d.getMonth(),d.getDate()-k*7);return {date:iso(x),value:kind==="routine"?[23,26,24,28,31,33][i]:kind==="body"?[65.0,65.2,65.5,65.4,65.8,66.1][i]:kind==="activity"?[2,3,2,3,4,3][i]:[6,7,7,8,9,10][i],link:true};});}
function samplePrompt(ui){return '<div class="ins-demo-switch"><button class="ins-small" data-act="insight-demo">'+(ui.insightDemo?"Ocultar datos ficticios":"Ver ejemplo con datos ficticios")+'</button><span>Los ejemplos no se guardan como entrenamientos.</span></div>';}
function sampleFlag(){return '<div class="ins-sample-flag">EJEMPLO · DATOS FICTICIOS, NO CORRESPONDEN A TU ENTRENAMIENTO</div>';}
function compareLabel(obj){return '<span class="ins-status '+(obj?.ok?"ins-good":"ins-warn")+'">'+H(obj?.status||"Sin referencia")+'</span>';}
function strengthSection(state,catalog,sessions){let ui=state.ui,mode=ui.strengthMode||"exercise",skillId=defaultExercise(sessions,catalog,state),skill=catalog.find(x=>x.id===skillId)||catalog[0]||{name:"Ejercicio",id:""};
let controls='<div class="ins-controls"><label>Mostrar '+select("strengthMode",[["exercise","Ejercicios"],["routine","Rutinas"],["tests","Pruebas"]],mode)+'</label><label>Periodo '+select("insightRange",dateRangeOptions(),ui.insightRange||"90")+'</label></div>';
let inner="",usedSample=false,eligible=sessions.filter(s=>withinDays(s.date,ui.insightRange||"90"));
if(mode==="routine"){const routines=state.routines||[],rid=ui.insightRoutine&&routines.some(x=>x.id===ui.insightRoutine)?ui.insightRoutine:routines[0]?.id,metric=ui.routineMetric||"volume";
let chosen=eligible.filter(x=>x.routineId===rid).sort((a,b)=>day(a.date).localeCompare(day(b.date))),points=chosen.map((s,i)=>{const sets=(s.lines||[]).flatMap(l=>l.unit==="s"?[]:l.series||[]);
let value=metric==="sets"?(s.lines||[]).reduce((n,l)=>n+(l.series||[]).length,0):metric==="retention"?null:sets.reduce((n,z)=>n+N(z.reps),0);
if(metric==="retention"){const ratios=[];for(const l of s.lines||[]){if(l.unit==="s"||l.series.length<2)continue;const first=N(l.series[0].reps),last=N(l.series.at(-1).reps);if(first>0)ratios.push(100*last/first);}value=avg(ratios);}
const p={date:day(s.date),value,link:i===0};if(i>0){const prior=chosen[i-1],a=s.lines||[],b=prior.lines||[];p.link=a.length===b.length&&a.every((l,j)=>contextComparison(l,b[j],s,prior).ok);}return p;}).filter(p=>p.value!==null);
usedSample=!points.length&&!!ui.insightDemo;
let pick=select("insightRoutine",routines.map(x=>[x.id,x.name]),rid||"");let met=select("routineMetric",[["volume","Repeticiones"],["sets","Series realizadas"],["retention","Retención entre series (%)"]],metric);
inner='<div class="ins-controls"><label>Rutina '+pick+'</label><label>Métrica '+met+'</label></div>'+frameHTML("Rendimiento de la rutina",svgChart(points.length?points:ui.insightDemo?samplePoints("routine"):[],{unit:metric==="volume"?"reps":metric==="sets"?"series":"%",sample:!points.length&&!!ui.insightDemo}),"Los cambios de ejercicios, descansos, técnica o volumen rompen la línea entre sesiones. La retención compara la última y la primera serie, pero no mide directamente fuerza máxima.");
if(chosen.length>=2){const latest=chosen.at(-1),previous=chosen.at(-2),links=latest.lines.filter(l=>l.series?.length).map((l,i)=>{const old=previous.lines?.[i],assessment=contextComparison(l,old,latest,previous);return '<div class="ins-row"><span>'+H(catalog.find(x=>x.id===l.skillId)?.name||l.skillId)+'</span><span>'+compareLabel(assessment)+'<small>'+H(assessment.reasons[0]||assessment.cautions[0]||"Misma condición")+'</small></span></div>';}).join("");inner+=frameHTML("Qué es comparable",links);}
}
else if(mode==="tests"){const all=(state.tests||[]).filter(x=>withinDays(x.date,ui.insightRange||"90")),id=skillId,withId=all.filter(x=>x.skillId===id),variants=[...new Set(withId.map(x=>x.variant||"Estándar"))],variant=ui.insightVariant&&variants.includes(ui.insightVariant)?ui.insightVariant:variants[0]||"Estándar";
const selected=withId.filter(x=>(x.variant||"Estándar")===variant).sort((a,b)=>day(a.date).localeCompare(day(b.date)));
let pts=selected.map((t,i)=>({date:t.date,value:N(t.value),link:i===0?true:compareTests(t,selected[i-1]).ok,note:t.rir==null?"RIR no registrado":"RIR "+t.rir}));
usedSample=!pts.length&&!!ui.insightDemo;
inner='<div class="ins-controls"><label>Ejercicio '+select("insightSkill",catalog.map(x=>[x.id,x.name]),skillId)+'</label>'+(variants.length?'<label>Variante '+select("insightVariant",variants.map(x=>[x,x]),variant)+'</label>':"")+'</div>'+frameHTML("Pruebas de fuerza · "+H(skill.name),svgChart(pts.length?pts:ui.insightDemo?samplePoints("strength"):[],{unit:selected[0]?.unit==="s"?"segundos":"repeticiones",sample:!pts.length&&!!ui.insightDemo}),"Únicamente se unen pruebas con igual unidad, variante, carga, descanso similar, esfuerzo (RIR) y técnica.");
inner+=frameHTML("Nueva prueba de referencia",
'<p class="ins-note">Hazla descansado y registra exactamente las condiciones. No necesitas llegar al fallo.</p><div class="ins-controls ins-measure">'+
'<label>Fecha <input id="test-date" class="ins-select" type="date" value="'+iso(new Date())+'"></label>'+
'<label>Variante <input id="test-variant" class="ins-select" value="'+H(variant)+'"></label>'+
'<label>Marca <input id="test-value" class="ins-select" type="number" step="0.1" min="0" max="9999" placeholder="Reps o segundos"></label>'+
'<label>Unidad '+select("testUnit",[["rep","Repeticiones"],["s","Segundos"]],ui.testUnit||"rep")+'</label>'+
'<label>RIR <input id="test-rir" class="ins-select" type="number" min="0" max="8" value="2"></label>'+
'<label>Descanso previo (s) <input id="test-rest" class="ins-select" type="number" min="0" max="3600" value="180"></label>'+
'<label>Lastre (kg) <input id="test-load" class="ins-select" type="number" min="0" step="0.5" value="0"></label>'+
'<label>Peso corporal (kg) <input id="test-bodyweight" class="ins-select" type="number" min="0" step="0.1" placeholder="Opcional"></label>'+
'<label>Dolor/molestia (0–10) <input id="test-pain" class="ins-select" type="number" min="0" max="10" placeholder="Opcional"></label>'+
'<label>Técnica <select id="test-quality" class="ins-select"><option value="limpia">Controlada y completa</option><option value="compensaciones">Con compensaciones</option><option value="incompleta">Rango incompleto</option></select></label>'+
'</div><button class="primary" data-act="save-test">Guardar prueba</button>',
"Elige primero el ejercicio en el filtro superior. Las pruebas aparecen en su propio historial y no se confunden con las series fatigadas de una rutina.");
if(selected.length>=2){const last=selected.at(-1),prev=selected.at(-2),check=compareTests(last,prev);inner+=frameHTML("Última comparación",compareLabel(check)+' <strong>'+H(round(N(last.value)-N(prev.value)))+'</strong> '+H(last.unit==="s"?"segundos":"repeticiones")+(check.reasons.length?'<p class="ins-note">'+H(check.reasons.join(" · "))+'</p>':""));}
}
else{const id=skillId,all=eligible.filter(s=>(s.lines||[]).some(l=>l.skillId===id&&l.series?.length)),variants=[...new Set(all.flatMap(s=>(s.lines||[]).filter(l=>l.skillId===id&&l.series?.length).map(l=>l.variant||"Sin variante")))],variant=ui.insightVariant&&variants.includes(ui.insightVariant)?ui.insightVariant:variants[0]||"";
const metric=ui.strengthMetric||"first",items=all.flatMap(s=>(s.lines||[]).filter(l=>l.skillId===id&&l.series?.length&&(!variant||(l.variant||"Sin variante")===variant)).map(l=>({s,l}))).sort((a,b)=>day(a.s.date).localeCompare(day(b.s.date)));
const isometric=items.length&&items.at(-1).l.unit==="s",choices=isometric?[["first","Primera serie (s)"],["total","Tiempo total (s)"]]:[["first","Primera serie"],["capacity","Reps + RIR"],["total","Repeticiones totales"]];
const selectedMetric=choices.some(([key])=>key===metric)?metric:choices[0][0],pts=items.map(({s,l},i)=>{let first=l.series[0];let value=selectedMetric==="total"?l.series.reduce((n,z)=>n+N(isometric?z.seconds:z.reps),0):selectedMetric==="capacity"?finite(first.rir)?N(first.reps)+N(first.rir):null:N(isometric?first.seconds:first.reps);
const prior=items[i-1];return {date:day(s.date),value,link:i===0||contextComparison(l,prior.l,s,prior.s).ok,note:(first.rir===null?"RIR desconocido":"RIR "+first.rir)+", variante "+l.variant};}).filter(p=>p.value!==null);
usedSample=!pts.length&&!!ui.insightDemo;
const last=items.at(-1),prev=items.at(-2),check=last&&prev?contextComparison(last.l,prev.l,last.s,prev.s):null;
inner='<div class="ins-controls"><label>Movimiento '+select("insightSkill",catalog.map(x=>[x.id,x.name]),id)+'</label><label>Métrica '+select("strengthMetric",choices,selectedMetric)+'</label>'+(variants.length?'<label>Variante '+select("insightVariant",variants.map(x=>[x,x]),variant)+'</label>':"")+'</div>'+
frameHTML(H(skill.name),svgChart(pts.length?pts:ui.insightDemo?samplePoints("strength"):[],{unit:isometric?"segundos":"repeticiones",sample:!pts.length&&!!ui.insightDemo}),"Puntos amarillos: registros. Las líneas se interrumpen si cambian condiciones importantes. Reps + RIR es una estimación orientativa; el total de repeticiones no equivale a fuerza máxima.");
if(check){inner+=frameHTML("Últimas dos sesiones",compareLabel(check)+'<p class="ins-note">'+H(check.reasons.length?check.reasons.join(" · "):check.cautions.length?check.cautions.join(" · "):"Misma variante, serie, descanso, lastre y RIR comparable.")+'</p><div class="ins-row"><span>Última primera serie</span><strong>'+H(last.l.unit==="s"?round(N(last.l.series[0].seconds))+" s":round(N(last.l.series[0].reps))+" reps")+'</strong></div>');}
if(last&&!isometric&&finite(last.s.weight))inner+='<p class="ins-note">Masa corporal + lastre registrado: '+round(N(last.s.weight)+N(last.l.load))+' kg. No equivale a la carga mecánica real del movimiento.</p>';
}
return controls+(usedSample?sampleFlag():"")+inner+samplePrompt(ui);}
function activitySection(state,sessions){const ui=state.ui,now=new Date(),target=N(ui.weeklyGoal,4);let month=String(ui.activityMonth||iso(now).slice(0,7));if(!/^\d{4}-\d{2}$/.test(month))month=iso(now).slice(0,7);
const [yy,mm]=month.split("-").map(Number),start=new Date(yy,mm-1,1),lastDay=new Date(yy,mm,0).getDate(),offset=(start.getDay()+6)%7,counts=new Map();
for(const s of sessions){const k=day(s.date);counts.set(k,(counts.get(k)||0)+1);}
let html=['L','M','M','J','V','S','D'].map(x=>'<span class="ins-dow">'+x+'</span>').join("");for(let i=0;i<offset;i++)html+='<span></span>';
for(let i=1;i<=lastDay;i++){const d=iso(new Date(yy,mm-1,i)),n=counts.get(d)||0;html+='<span class="ins-day '+(n?"on":"")+'" title="'+H(d)+": "+n+' sesión(es)" aria-label="'+H(d)+": "+n+' sesión(es)">'+i+'</span>';}
const thisMonth=sessions.filter(x=>day(x.date).startsWith(month)),recent=sessions.filter(x=>withinDays(x.date,28)),weeks=Array.from({length:8},(_,i)=>{let start=new Date(now);start.setHours(0,0,0,0);start.setDate(start.getDate()-((start.getDay()+6)%7)-(7*(7-i)));let end=new Date(start);end.setDate(end.getDate()+7);return {date:iso(start),value:sessions.filter(s=>{let t=new Date(day(s.date)+"T12:00:00");return t>=start&&t<end;}).length,link:true};});
const mmTable=Array.from({length:6},(_,i)=>{let d=new Date(now.getFullYear(),now.getMonth()-5+i,1),key=iso(d).slice(0,7);return {name:d.toLocaleDateString("es-CO",{month:"short",year:"numeric"}),count:sessions.filter(s=>day(s.date).startsWith(key)).length};});
const weeklyMean=recent.length/4,last=[...sessions].sort((a,b)=>day(b.date).localeCompare(day(a.date)))[0];
let satisfied=weeks.filter(x=>x.value>=target).length;
return '<div class="ins-kpis"><div><strong>'+thisMonth.length+'</strong><span>Sesiones del mes</span></div><div><strong>'+round(weeklyMean,1)+'</strong><span>Promedio por semana (28 días)</span></div><div><strong>'+satisfied+'/8</strong><span>Semanas con meta cumplida</span></div><div><strong>'+H(last?dateHuman(last.date):"—")+'</strong><span>Última sesión</span></div></div>'+
'<div class="ins-controls"><button class="primary" data-act="monthly-report">Ver resumen mensual · Imprimir / Guardar PDF</button></div><div class="ins-grid">'+frameHTML("Calendario de actividad",'<div class="ins-controls"><label>Mes <input class="ins-select" type="month" data-i-select="activityMonth" value="'+H(month)+'"></label></div><div class="ins-calendar">'+html+'</div>',"Dorado: hubo una o más sesiones. Los descansos programados no son días perdidos.")+
frameHTML("Constancia por semanas",svgChart(weeks,{unit:"sesiones por semana",minZero:true}),"Meta semanal actual: "+target+" sesiones. Ajusta este objetivo desde Configuración.")+'</div>'+
frameHTML("Evolución mensual",'<div class="ins-months">'+mmTable.map(x=>'<div class="ins-month-row"><span>'+H(x.name)+'</span><div class="ins-month-track"><span style="width:'+Math.min(100,x.count/Math.max(1,...mmTable.map(y=>y.count))*100)+'%"></span></div><strong>'+x.count+'</strong></div>').join("")+'</div>');}
function measurements(state){const body=(state.body||[]).filter(x=>x&&day(x.date)).map(x=>({...x,date:day(x.date)})),daily=(state.weightLog||[]).filter(x=>x&&day(x.date)&&finite(x.weight)).map(x=>({...x,date:day(x.date)}));return {body,weightLog:daily};}
function rollingWeights(state){const data=measurements(state).weightLog.sort((a,b)=>a.date.localeCompare(b.date));
return data.map((x,i)=>{const end=new Date(x.date+"T12:00:00").getTime();const subset=data.filter(y=>{let t=new Date(y.date+"T12:00:00").getTime();return t<=end&&t>end-7*86400000;});
return {date:x.date,value:avg(subset.map(z=>N(z.weight))),count:subset.length,link:true};});}
function bodySection(state,catalog,sessions){const ui=state.ui,{body,weightLog}=measurements(state),metric=ui.bodyMetric||"weight",options=[["weight","Peso corporal"],["arm","Brazo"],["chest","Pecho"],["thigh","Muslo"],["waist","Cintura"]],valid=body.filter(x=>finite(x[metric])).sort((a,b)=>day(a.date).localeCompare(day(b.date)));
const rows=metric==="weight"?rollingWeights(state):valid.map(x=>({date:x.date,value:N(x[metric]),link:true}));
const points=rows.length?rows:ui.insightDemo?samplePoints("body"):[];
const weight7=rollingWeights(state).filter(x=>withinDays(x.date,7)),mean=weight7.length?weight7.at(-1).value:null;
let input='<div class="ins-controls"><label>Medida '+select("bodyMetric",options,metric)+'</label><label>Periodo '+select("insightRange",dateRangeOptions(),ui.insightRange||"90")+'</label></div>';
const visible=points.filter(x=>withinDays(x.date,ui.insightRange||"90")),sample=!rows.length&&ui.insightDemo;
let bodyGraph=frameHTML(metric==="weight"?"Peso medio móvil de 7 días":"Evolución de "+options.find(([k])=>k===metric)?.[1],svgChart(visible,{unit:metric==="weight"?"kg":"cm",sample}),metric==="weight"?"El promedio usa los pesajes de los siete días anteriores; con pocos pesajes es una referencia parcial, no un promedio diario completo.":"Registra perímetros con el mismo método y condiciones cada 4 semanas.");
const form=frameHTML("Registrar peso rápidamente",'<div class="ins-controls"><label>Fecha <input id="weight-date" class="ins-select" type="date" value="'+iso(new Date())+'"></label><label>Kg <input id="weight-value" class="ins-select" type="number" inputmode="decimal" step="0.1" min="1" max="400" placeholder="Ej. 65.4"></label><button class="primary" data-act="save-weight">Guardar peso</button></div><p class="ins-note">Último promedio de 7 días: <strong>'+H(mean==null?"Sin pesajes recientes":round(mean,1)+" kg")+'</strong></p>',"Las medidas de pecho, brazos, cintura y muslo se guardan desde «Registrar medidas».");
const testChoice=defaultExercise(sessions,catalog,state),sid=ui.bodyCompareSkill||testChoice,withSkill=sessions.filter(s=>(s.lines||[]).some(l=>l.skillId===sid&&l.series?.length)).map(s=>{const line=s.lines.find(l=>l.skillId===sid&&l.series?.length);return {date:day(s.date),value:N(line?.unit==="s"?line.series[0].seconds:line.series[0].reps),link:true};}).sort((a,b)=>a.date.localeCompare(b.date));
const bodyCompare=(metric==="weight"?rows:valid.map(x=>({date:x.date,value:N(x[metric]),link:true}))), enough=bodyCompare.length>=2&&withSkill.length>=2;
const comparisons=frameHTML("Físico y rendimiento: dos tendencias, sin confundir unidades",
'<div class="ins-controls"><label>Movimiento '+select("bodyCompareSkill",catalog.map(x=>[x.id,x.name]),sid)+'</label></div>'+
(enough?'<div class="ins-grid"><div><p class="ins-note">'+H(options.find(([k])=>k===metric)?.[1]||"Medida")+'</p>'+svgChart(bodyCompare.slice(-10),{unit:metric==="weight"?"kg":"cm"})+'</div><div><p class="ins-note">Primera serie de '+H(catalog.find(x=>x.id===sid)?.name||sid)+'</p>'+svgChart(withSkill.slice(-10),{unit:"reps / segundos"})+'</div></div>':'<div class="ins-empty">Necesitas al menos dos medidas y dos sesiones de este ejercicio para explorar ambas tendencias.</div>'),
"Las escalas son diferentes. Dos tendencias simultáneas no demuestran que una cause la otra.");
const form2=frameHTML("Registrar medidas corporales",'<div class="ins-controls ins-measure">'+[["chest","Pecho"],["arm","Brazo"],["thigh","Muslo"],["waist","Cintura"]].map(([k,n])=>'<label>'+n+' (cm)<input class="ins-select" id="measure-'+k+'" type="number" step="0.1" min="0" max="300" placeholder="—"></label>').join("")+'<label>Peso (kg)<input class="ins-select" id="measure-weight" type="number" step="0.1" min="0" max="400" placeholder="—"></label></div><div class="ins-controls"><label>Fecha <input class="ins-select" id="measure-date" type="date" value="'+iso(new Date())+'"></label><label class="ins-grow">Notas o referencia de fotos <input class="ins-select" id="measure-notes" placeholder="Fotos privadas, mismo lugar y postura"></label><button class="primary" data-act="save-body">Guardar medidas</button></div>');
return input+(!rows.length&&ui.insightDemo?sampleFlag():"")+'<div class="ins-grid">'+bodyGraph+form+'</div>'+comparisons+form2+samplePrompt(ui);}
function skillsSection(state,catalog,sessions){const progress=state.progress||{},mastered=Object.entries(progress).filter(([id,p])=>p.status==="dominado"),practice=Object.entries(progress).filter(([id,p])=>p.status==="practica"),total=mastered.length+practice.length;
let lastTitles=mastered.slice(-12).map(([id])=>catalog.find(s=>s.id===id)?.name||id),top=catalog.filter(x=>mastered.some(([id])=>id===x.id)).slice(-8);
let achievements=[["Primera sesión",sessions.length>=1],["10 sesiones",sessions.length>=10],["Primera prueba",state.tests?.length>=1],["Primera habilidad dominada",mastered.length>=1]];
let boxes=frameHTML("Dominio del catálogo",'<div class="ins-kpis"><div><strong>'+mastered.length+'</strong><span>Dominadas</span></div><div><strong>'+practice.length+'</strong><span>En práctica</span></div><div><strong>'+catalog.length+'</strong><span>Ejercicios disponibles</span></div></div><p class="ins-note">Estos estados provienen de tus registros y de las marcas manuales del catálogo; no sustituyen una evaluación técnica.</p>');
const steps=frameHTML("Progresiones disponibles",'<div class="ins-progressions">'+(top.length?top.map(s=>'<div class="ins-row"><span>'+H(s.name)+'</span><span>'+H((s.siguientes||[]).map(id=>catalog.find(x=>x.id===id)?.name||id).join(" · ")||"Sin siguiente definida")+'</span></div>').join(""):'<div class="ins-empty">Marca habilidades dominadas o regístralas mientras entrenas para ver rutas de progresión.</div>')+'</div>',"El árbol propone direcciones posibles; avanzar depende de técnica, movilidad, síntomas y control, no solo de repeticiones.");
const log=frameHTML("Hitos automáticos",achievements.map(([title,done])=>'<div class="ins-row"><span>'+H(title)+'</span><strong>'+ (done?"◆ Completado":"Pendiente")+'</strong></div>').join("")+(lastTitles.length?'<p class="ins-note">Tus últimos dominios: '+H(lastTitles.join(" · "))+'</p>':""));
return boxes+'<div class="ins-grid">'+steps+log+'</div>';}

function report(state,catalog,sessions){const ui=state.ui||{},m=/^\d{4}-\d{2}$/.test(ui.activityMonth||"")?ui.activityMonth:iso(new Date()).slice(0,7),month=sessions.filter(x=>day(x.date).startsWith(m)),prior=sessions.filter(x=>day(x.date)<m+"-01").sort((a,b)=>day(a.date).localeCompare(day(b.date))),goal=N(ui.weeklyGoal,4);
const title=new Date(m+"-15T12:00:00").toLocaleDateString("es-CO",{month:"long",year:"numeric"});
let metrics=[],notes=[];
const activeDays=new Set(month.map(s=>day(s.date))).size,workoutSeries=month.reduce((n,s)=>n+(s.lines||[]).reduce((q,l)=>q+(l.series||[]).length,0),0);
const allKnown=month.flatMap(s=>(s.lines||[]).flatMap(l=>(l.series||[]).filter(z=>finite(z.pain)).map(z=>N(z.pain))));
const peakPain=allKnown.length?Math.max(...allKnown):null,lowEnergy=month.filter(s=>finite(s.energy)&&N(s.energy)<=2).length;
for(const s of month)for(const l of s.lines||[]){if(!l.series?.length)continue;const first=l.series[0];const prev=prior.slice().reverse().flatMap(p=>(p.lines||[]).filter(x=>x.skillId===l.skillId&&x.series?.length).map(x=>({l:x,s:p}))).find(x=>contextComparison(l,x.l,s,x.s).ok);
if(!prev)continue;const cur=N(l.unit==="s"?first.seconds:first.reps),old=N(l.unit==="s"?prev.l.series[0].seconds:prev.l.series[0].reps);if(cur>old){metrics.push({name:catalog.find(x=>x.id===l.skillId)?.name||l.skillId,delta:cur-old,unit:l.unit==="s"?" segundos":" repeticiones",date:day(s.date)});}}
metrics.sort((a,b)=>b.delta-a.delta);
if(!month.length)notes.push("No hay sesiones registradas este mes. Empieza por completar tu rutina programada.");
else if(month.length<4)notes.push("Todavía hay pocos entrenamientos. Mantén ejercicios, descansos y RIR similares para obtener comparaciones fiables.");
else notes.push("Revisa primero las tendencias por ejercicio, no únicamente las repeticiones totales.");
if(lowEnergy>=2)notes.push("Registraste "+lowEnergy+" sesiones con energía baja. Interpreta esas marcas con más contexto.");
if(peakPain!=null&&peakPain>=5)notes.push("Se reportó molestia de "+peakPain+"/10. Prioriza variantes toleradas y consulta a un profesional si persiste o empeora.");
if(month.length>=goal*4&&goal>0)notes.push("Tu constancia mensual supera la referencia de cuatro semanas de tu meta actual. La recuperación también forma parte del progreso.");
const bd=(state.body||[]).filter(x=>day(x.date).startsWith(m)).sort((a,b)=>day(a.date).localeCompare(day(b.date)));
let measures="Sin dos mediciones del mismo periodo para calcular cambios.",first=bd[0],last=bd.at(-1);
if(bd.length>=2){const parts=[["weight","Peso"," kg"],["arm","Brazo"," cm"],["chest","Pecho"," cm"],["waist","Cintura"," cm"],["thigh","Muslo"," cm"]].filter(([k])=>finite(first[k])&&finite(last[k])).map(([k,name,unit])=>name+": "+((N(last[k])-N(first[k]))>=0?"+":"")+round(N(last[k])-N(first[k]),1)+unit);if(parts.length)measures=parts.join(" · ");}
return '<article id="monthly-report" class="ins-report">'+
'<div class="ins-report-tools"><button class="ghost" data-act="close-report">← Volver a Progreso</button><button class="primary" data-act="print-report">Imprimir / Guardar PDF</button></div>'+
'<span class="label">CALISTENIA // SKILL LAB · REPORTE MENSUAL</span><h2>Resumen de '+H(title)+'</h2>'+
'<div class="ins-kpis"><div><strong>'+month.length+'</strong><span>Sesiones</span></div><div><strong>'+activeDays+'</strong><span>Días de entrenamiento</span></div><div><strong>'+workoutSeries+'</strong><span>Series registradas</span></div><div><strong>'+H(metrics.length)+'</strong><span>Marcas comparables mejoradas</span></div></div>'+
frameHTML("Mejoras registradas",metrics.length?metrics.slice(0,6).map(x=>'<div class="ins-row"><span>'+H(x.name)+'</span><strong>+'+H(round(x.delta,1))+H(x.unit)+'</strong></div>').join(""):'<p class="ins-note">Todavía no hay dos sesiones comparables de un mismo ejercicio con mejora documentada. Esto no significa que no hayas progresado.</p>',"Las mejoras de primera serie se evalúan frente a una sesión comparable previa. No son una medición directa de fuerza máxima.")+
frameHTML("Cambios en medidas corporales",'<p>'+H(measures)+'</p>',"Dos mediciones aisladas no permiten distinguir con certeza músculo, agua o grasa.")+
frameHTML("Observaciones y próximo paso",notes.map((x,i)=>'<p>'+(i+1)+'. '+H(x)+'</p>').join(""),"Recomendaciones orientativas basadas en los datos disponibles; no sustituyen evaluación profesional.")+
'<footer class="ins-report-foot">Exportado desde Calistenia 3.1 · '+H(iso(new Date()))+' · Respaldo original conservado en el navegador.</footer></article>';}
function render(state,catalog){const {sessions,suspects}=uniqueSessions(state),ui=state.ui||{},tab=ui.insightView||"fuerza",stats=summary(state,sessions);
if(ui.reportOpen)return report(state,catalog,sessions);
const tabs=[["fuerza","Fuerza"],["constancia","Constancia"],["cuerpo","Mi cuerpo"],["habilidades","Habilidades"]];
let html='<div class="ins-overview"><div><span class="label">ANÁLISIS PERSONAL</span><h2>Tu evolución</h2><p>Compara movimientos, entrenamiento y medidas sin mezclar datos incompatibles.</p></div><div class="ins-kpis"><div><strong>'+stats.monthly+'</strong><span>Sesiones este mes</span></div><div><strong>'+round(stats.weekly,1)+'</strong><span>Media semanal (28 d)</span></div><div><strong>'+H(stats.latest?dateHuman(stats.latest.date):"—")+'</strong><span>Última sesión</span></div><div><strong>'+suspects.length+'</strong><span>Posibles duplicados filtrados</span></div></div></div>';
if(suspects.length)html+='<div class="ins-warning"><strong>Revisión de migración:</strong> se detectaron '+suspects.length+' sesiones con mismo día y series idénticas procedentes de distintos sistemas. Se excluyen solo de estadísticas agregadas para evitar doble conteo; los registros originales no se borran.</div>';
html+='<div class="ins-tabs" role="group" aria-label="Tipo de progreso">'+tabs.map(([id,name])=>'<button class="'+(id===tab?"active":"")+'" data-act="insight-view" data-value="'+id+'" aria-pressed="'+(id===tab?'true':'false')+'">'+name+'</button>').join("")+'</div>';
html+=tab==="constancia"?activitySection(state,sessions):tab==="cuerpo"?bodySection(state,catalog,sessions):tab==="habilidades"?skillsSection(state,catalog,sessions):strengthSection(state,catalog,sessions);
html+='<p class="ins-note">Las comparaciones no son diagnósticos ni mediciones directas de crecimiento muscular. Si faltan datos relevantes, la app los señala en vez de inventar resultados.</p>';
return html;}
window.CaliInsights={render,uniqueSessions,contextComparison,compareTests,rollingWeights,svgChart,fingerprint};
})();