// Direct Nova JSON diagnostics; inspect only public metadata and CORS.
const endpoints=['https://www.nova.fr/api/now-playing','https://www.nova.fr/assets/data/now-playing.json',...['radio-nova','nouvo-nova','nova-lanuit'].map(s=>'https://www.nova.fr/api/what-was-that?radio='+s)];
await Promise.all(endpoints.map(async url=>{
 try{
  const res=await fetch(url,{headers:{Origin:'https://haniadaher21-ops.github.io',Accept:'application/json'},signal:AbortSignal.timeout(10000)});
  const body=await res.text();let data;try{data=JSON.parse(body)}catch{}
  console.log(JSON.stringify({name:'Nova API',url,status:res.status,cors:res.headers.get('access-control-allow-origin'),date:res.headers.get('date'),cache:res.headers.get('cache-control'),data:data?JSON.stringify(data).slice(0,7000):body.slice(0,200)}));
 }catch(e){console.log(JSON.stringify({name:'Nova API',url,error:String(e)}))}
}));
const response=await fetch('https://www.nova.fr/cetait-quoi-ce-titre?radio=nouvo-nova',{signal:AbortSignal.timeout(10000)});
const html=await response.text();
console.log(JSON.stringify({name:'Nova actual endpoints',urls:[...new Set([...html.matchAll(/['"]((?:\/api\/|\/assets\/data\/)[^'"\s]+)['"]/g)].map(m=>m[1]))]}));
