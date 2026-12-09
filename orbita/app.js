'use strict';
const KEY='orbita-mobile-v1', OPT='orbita-mobile-cloud-opt-in-v1';
const $=id=>document.getElementById(id);
const empty=()=>({version:4,createdAt:Date.now(),items:[],categories:[{id:'general',name:'General',emoji:'📁',iconType:'emoji',iconValue:'📁'}],settings:{}});
const string=v=>typeof v==='string'?v:'';
const uid=()=>crypto.randomUUID();
const http=v=>{try{const u=new URL(v);return /^https?:$/.test(u.protocol)&&!u.username&&!u.password?u.href:null}catch{return null}};
const say=t=>{$('status').textContent=t};
function validate(obj){if(!obj||!Array.isArray(obj.items)||!Array.isArray(obj.categories))throw Error('El archivo no es una biblioteca ÓRBITA válida.');
if(obj.items.some(x=>!x||typeof x.id!=='string'||typeof x.url!=='string'||!http(x.url))||obj.categories.some(x=>!x||typeof x.id!=='string'||typeof x.name!=='string'))throw Error('El respaldo contiene enlaces o categorías incompatibles. No se modificó la biblioteca.');
return obj}
function load(){const raw=localStorage.getItem(KEY);if(!raw)return empty();return validate(JSON.parse(raw))}
let state, locked=false;
try{state=load()}catch(e){state=empty();locked=true;say('No se pudo leer la biblioteca. No se sobrescribirá. Exporta la copia original antes de continuar.')}
let editId=null,onlyFav=false;
function persist(next){if(locked)throw Error('Biblioteca bloqueada por un error de lectura.');localStorage.setItem(KEY,JSON.stringify(next));state=next;render()}
function change(fn){try{const next=structuredClone(state);fn(next);persist(next);return true}catch(e){say('No se pudo guardar: '+e.message);return false}}
function categoryName(id){return state.categories.find(c=>c.id===id)?.name||'Sin categoría'}
function tagsOf(item){return Array.isArray(item.tags)?item.tags.filter(t=>typeof t==='string'):[]}
function make(tag,txt,cls){const n=document.createElement(tag);if(txt!==undefined)n.textContent=txt;if(cls)n.className=cls;return n}
function options(el,first){const value=el.value;el.replaceChildren();if(first){const o=make('option',first);o.value='';el.append(o)}for(const c of state.categories){const o=make('option',c.name);o.value=c.id;el.append(o)}if([...el.options].some(o=>o.value===value))el.value=value}
function render(){options($('category'),'Sin categoría');options($('filter'),'Todas las categorías');$('count').textContent='('+state.items.length+')';
const query=$('search').value.toLocaleLowerCase('es').trim(),filter=$('filter').value,list=$('list');list.replaceChildren();
const items=state.items.filter(x=>(!onlyFav||x.favorite)&&(!filter||x.category===filter)&&[x.title,x.url,x.notes,categoryName(x.category),...tagsOf(x)].map(string).join(' ').toLocaleLowerCase('es').includes(query));
if(!items.length){list.append(make('p','No hay páginas que mostrar.'));return}
for(const x of items){const card=make('article',undefined,'item'),a=make('a',x.title||x.url);a.href=http(x.url);a.target='_blank';a.rel='noopener noreferrer';card.append(a,make('small',x.url));const chips=make('div',undefined,'tags');for(const t of [categoryName(x.category),...tagsOf(x)])chips.append(make('span',t,'tag'));card.append(chips);if(x.notes)card.append(make('div',string(x.notes),'notes'));
const row=make('div',undefined,'row');for(const [label,action] of [[x.favorite?'★':'☆',()=>change(s=>{const item=s.items.find(i=>i.id===x.id);item.favorite=!item.favorite;item.updatedAt=Date.now()})],['Editar',()=>edit(x)],['Copiar',async()=>{try{await navigator.clipboard.writeText(x.url);say('Enlace copiado.')}catch{say('No se pudo copiar. Mantén pulsado el enlace.')}}],['Eliminar',()=>{if(confirm('¿Eliminar esta página de ÓRBITA móvil?'))change(s=>{s.items=s.items.filter(i=>i.id!==x.id)})}]]){const b=make('button',label);b.type='button';b.onclick=action;row.append(b)}card.append(row);list.append(card)}
}
function reset(){editId=null;$('save-form').reset();$('form-title').textContent='Guardar página';$('cancel').style.display='none'}
function edit(x){editId=x.id;$('form-title').textContent='Editar página';$('url').value=x.url;$('title').value=string(x.title);$('category').value=x.category||'';$('tags').value=tagsOf(x).join(', ');$('notes').value=string(x.notes);$('cancel').style.display='inline-block';$('editor').scrollIntoView({behavior:'smooth'})}
$('cancel').onclick=reset;
$('save-form').onsubmit=e=>{e.preventDefault();const url=http($('url').value.trim());if(!url){say('Ingresa una dirección http o https válida.');return}
const existing=state.items.find(x=>x.id===editId);if(!existing&&state.items.some(x=>x.url===url)&&!confirm('Este enlace ya está guardado. ¿Añadir otra copia?'))return;
const item={...(existing||{id:uid(),createdAt:Date.now(),favorite:false,related:[],favicon:'',previewUrl:'',previewKind:''}),url,title:$('title').value.trim()||new URL(url).hostname,category:$('category').value,notes:$('notes').value,tags:[...new Set($('tags').value.split(',').map(t=>t.trim()).filter(Boolean))],updatedAt:Date.now()};
if(change(s=>{if(existing)s.items=s.items.map(x=>x.id===editId?item:x);else s.items.unshift(item)})){reset();say('Página guardada.')}};
$('add-category').onclick=()=>{const name=$('new-category').value.trim();if(!name)return;const found=state.categories.find(c=>c.name.toLocaleLowerCase('es')===name.toLocaleLowerCase('es'));if(found){$('category').value=found.id;return}const id='custom-'+uid();if(change(s=>s.categories.push({id,name,emoji:'📁',iconType:'emoji',iconValue:'📁'}))){$('new-category').value='';$('category').value=id;say('Categoría creada.')}};
$('search').oninput=render;$('filter').onchange=render;$('favorites').onclick=()=>{onlyFav=!onlyFav;$('favorites').textContent=onlyFav?'★ Favoritos':'☆ Favoritos';render()};
function extract(v){return http(v.trim())||http((v.match(/https?:\/\/[^\s<>"']+/i)||[])[0]||'')}
function prefill(v,title=''){const url=extract(v||'');if(!url){say('No se encontró una dirección web válida.');return}reset();$('url').value=url;$('title').value=title&&title!==url?title:'';$('editor').scrollIntoView({behavior:'smooth'});say('Enlace recibido. Selecciona las etiquetas y pulsa Guardar.')}
$('paste').onclick=async()=>{try{prefill(await navigator.clipboard.readText())}catch{$('url').focus();say('Mantén pulsado el campo de dirección para pegar.')}};
$('import').onclick=()=>$('file').click();
$('file').onchange=async()=>{const file=$('file').files[0];$('file').value='';if(!file)return;try{if(file.size>3000000)throw Error('El respaldo supera 3 MB.');const data=validate(JSON.parse(await file.text()));const ids=new Set(state.items.map(x=>x.id)),cats=new Set(state.categories.map(x=>x.id));const added=data.items.filter(x=>!ids.has(x.id)&&ids.add(x.id));const newCats=data.categories.filter(x=>!cats.has(x.id)&&cats.add(x.id));if(change(s=>{s.items.push(...added);s.categories.push(...newCats);if(!state.items.length){s.settings=data.settings||{};s.version=data.version||4;s.createdAt=data.createdAt||s.createdAt}}))say(added.length+' páginas y '+newCats.length+' categorías importadas. No se eliminaron registros.')}catch(e){say('Importación cancelada: '+e.message)}};
$('export').onclick=()=>{const raw=locked?localStorage.getItem(KEY):JSON.stringify(state,null,2);if(!raw)return;const url=URL.createObjectURL(new Blob([raw],{type:'application/json'}));const a=make('a');a.href=url;a.download='ORBITA_respaldo_'+new Date().toISOString().slice(0,10)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000)};
function receive(){if(!location.hash.startsWith('#share?'))return;const q=new URLSearchParams(location.hash.slice(7));history.replaceState(null,'',location.pathname);prefill(q.get('url')||q.get('text')||'',q.get('title')||'')}
window.addEventListener('hashchange',receive);window.addEventListener('storage',e=>{if(e.key===KEY&&!editId){try{state=load();render()}catch{say('No se pudo leer la actualización local.')}}});
let prompt;window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();prompt=e;$('install').hidden=false});$('install').onclick=async()=>{if(prompt){await prompt.prompt();prompt=null;$('install').hidden=true}};
if('serviceWorker'in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>say('No se pudo activar el modo instalable.'));
let cloudLoaded=false;
function cloud(){if(locked)return;if(cloudLoaded){window.EcosistemaCloud?.open();return}const script=make('script');script.src='../ecosistema-personal/core/private-cloud.js';script.dataset.ecosistemaApp='orbita';script.onload=()=>{cloudLoaded=true;$('cloud').textContent='☁ Mi cuenta';window.EcosistemaCloud?.open()};script.onerror=()=>say('No se pudo cargar la nube. Tus datos siguen locales.');document.head.append(script)}
$('cloud').onclick=()=>{if(localStorage.getItem(OPT)||confirm('¿Activar la sincronización privada de tus enlaces con la cuenta del ecosistema? Se sincronizará esta biblioteca móvil, no las pestañas abiertas del PC.')){localStorage.setItem(OPT,'1');cloud()}};
render();receive();if(localStorage.getItem(OPT)==='1'&&!locked){const script=make('script');script.src='../ecosistema-personal/core/private-cloud.js';script.dataset.ecosistemaApp='orbita';script.onload=()=>{cloudLoaded=true;$('cloud').textContent='☁ Mi cuenta'};document.head.append(script)}
