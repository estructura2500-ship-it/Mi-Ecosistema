import {extractThumbnail} from './metadata.js';

const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, apikey, content-type','Access-Control-Allow-Methods':'POST, OPTIONS','Cache-Control':'no-store'};
const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,'Content-Type':'application/json'}});
function publicIP(ip:string){
  if(ip.includes(':'))return /^[23][0-9a-f]{3}:/i.test(ip) && !/^2001:(?:0:|db8:)/i.test(ip);
  const [a,b]=ip.split('.').map(Number);
  return a>0&&a<224&&a!==10&&a!==127&&!(a===169&&b===254)&&!(a===172&&b>=16&&b<=31)&&!(a===192&&(b===168||b===0))&&!(a===100&&b>=64&&b<=127)&&!(a===198&&(b===18||b===19));
}
async function publicURL(input:string){
  const url=new URL(input);
  if(url.protocol!=='https:' || url.username||url.password||url.port&&url.port!=='443'||url.hostname.length>253||url.href.length>8000)throw Error('URL');
  if(!url.hostname.includes('.') || /[:[\]]/.test(url.hostname))throw Error('Host');
  const addresses=(await Promise.allSettled([Deno.resolveDns(url.hostname,'A'),Deno.resolveDns(url.hostname,'AAAA')])).flatMap(result=>result.status==='fulfilled'?result.value:[]);
  if(!addresses.length||addresses.some(ip=>!publicIP(ip)))throw Error('Address');
  return url;
}
const limits=new Map<string,{at:number,count:number}>();
Deno.serve(async req=>{
  if(req.method==='OPTIONS')return new Response(null,{headers:cors});
  if(req.method!=='POST')return reply({error:'Method'},405);
  const authorization=req.headers.get('authorization')||'';
  if(!authorization.startsWith('Bearer '))return reply({error:'Sign in'},401);
  try{
    const auth=await fetch(Deno.env.get('SUPABASE_URL')+'/auth/v1/user',{headers:{Authorization:authorization,apikey:Deno.env.get('SUPABASE_ANON_KEY')!},signal:AbortSignal.timeout(4000)});
    if(!auth.ok)return reply({error:'Sign in'},401);
    const user=await auth.json();
    const now=Date.now(),prior=limits.get(user.id);
    const rate=prior&&now-prior.at<60000?prior:{at:now,count:0};
    if(++rate.count>90)return reply({error:'Try later'},429);
    if(limits.size>1000)limits.clear();
    limits.set(user.id,rate);
    const text=await req.text();
    if(text.length>10000)return reply({error:'Too large'},413);
    let url=await publicURL(JSON.parse(text).url);
    for(let redirect=0;redirect<4;redirect++){
      const response=await fetch(url,{redirect:'manual',headers:{Accept:'text/html,application/xhtml+xml','User-Agent':'Orbita-Preview/2.0'},signal:AbortSignal.timeout(7000)});
      if([301,302,303,307,308].includes(response.status)){
        await response.body?.cancel();
        url=await publicURL(new URL(response.headers.get('location')||'',url).href);
        continue;
      }
      if(!response.ok || !/html/i.test(response.headers.get('content-type')||'')){
        await response.body?.cancel();return reply({previewUrl:''});
      }
      await publicURL(url.href);
      const reader=response.body?.getReader();
      if(!reader)return reply({previewUrl:''});
      const decoder=new TextDecoder();let html='',size=0;
      try{
        while(size<524288){
          const chunk=await reader.read();
          if(chunk.done)break;
          size+=chunk.value.length;
          html+=decoder.decode(chunk.value,{stream:true});
        }
      }finally{await reader.cancel()}
      return reply({previewUrl:extractThumbnail(html,url.href)});
    }
    return reply({previewUrl:''});
  }catch{return reply({previewUrl:''})}
});
