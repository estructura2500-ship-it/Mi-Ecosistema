export function imageURL(value,base){
  if(!String(value||'').trim())return '';
  try{
    const url=new URL(String(value||'').trim(),base);
    return /^https?:$/.test(url.protocol) && !url.username && !url.password && url.href.length<8000 ? url.href : '';
  }catch{return ''}
}
function decode(text){
  const named={amp:'&',quot:'"',apos:"'",lt:'<',gt:'>'};
  return text.replace(/&(#x[\da-f]+|#\d+|amp|quot|apos|lt|gt);/gi,(_,code)=>{
    if(code[0]!=='#')return named[code.toLowerCase()];
    const n=code[1].toLowerCase()==='x'?parseInt(code.slice(2),16):parseInt(code.slice(1),10);
    return n>0&&n<=0x10ffff?String.fromCodePoint(n):'';
  });
}
function attributes(tag){
  const result={};
  for(const m of tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)){
    result[m[1].toLowerCase()]=decode(m[2]??m[3]??m[4]??'');
  }
  return result;
}
export function extractThumbnail(html,base){
  const metas=new Map();
  let poster='';
  for(const match of html.matchAll(/<(meta|video|link)\b(?:[^"'<>]|"[^"]*"|'[^']*')*>/gi)){
    const a=attributes(match[0]);
    if(match[1].toLowerCase()==='meta' && a.content){
      const name=(a.property||a.name||a.itemprop||'').toLowerCase();
      if(!metas.has(name))metas.set(name,a.content);
    }
    if(match[1].toLowerCase()==='video' && !poster)poster=imageURL(a.poster,base);
    if(match[1].toLowerCase()==='link' && a.rel==='image_src' && !metas.has('image_src'))metas.set('image_src',a.href);
  }
  let structured='';
  for(const tag of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)){
    if(attributes(tag[1]).type?.toLowerCase()!=='application/ld+json')continue;
    try{
      const queue=[JSON.parse(tag[2])];
      for(let count=0;queue.length && count<400;count++){
        const obj=queue.shift();
        if(!obj||typeof obj!=='object')continue;
        if(String(obj['@type']).includes('VideoObject')){
          const value=obj.thumbnailUrl;
          structured=imageURL(Array.isArray(value)?value[0]:value?.url||value,base);
          if(structured)break;
        }
        queue.push(...Object.values(obj).filter(v=>v&&typeof v==='object'));
      }
    }catch{}
    if(structured)break;
  }
  const candidates=[poster,structured,...['og:image:secure_url','og:image','twitter:image','twitter:image:src','thumbnailurl','image_src'].map(k=>metas.get(k))];
  return candidates.map(value=>value?imageURL(value,base):'').find(Boolean)||'';
}
