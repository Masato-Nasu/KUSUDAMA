const upstream = 'https://masato-kusudama.pages.dev';
export default {
 async fetch(request) {
  const source = new URL(request.url);
  const api = /^\/api\/gifts(?:\/|$)/.test(source.pathname);
  const target = new URL(upstream);
  target.pathname = api ? source.pathname.replace('/api/gifts','/legacy-gifts') : source.pathname;
  target.search = source.search;
  if (request.method !== 'GET' && request.method !== 'HEAD' && (!api || request.method !== 'POST')) return new Response(null,{status:405});
  const headers = new Headers();
  if (api) {
   const origin = request.headers.get('Origin');
   if (origin && origin !== source.origin) return new Response(null,{status:403});
   if (origin) headers.set('Origin',target.origin);
   for (const name of ['Content-Type','Authorization','X-Open-Receipt']) {
    const value = request.headers.get(name);
    if (value) headers.set(name,value);
   }
   const owner = request.headers.get('cookie')?.match(/(?:^|;\s*)(kusudama_owner=[a-f0-9]{48})(?:;|$)/);
   if (owner) headers.set('Cookie',owner[1]);
  }
  const response = await fetch(target,{method:request.method,headers,body:request.method==='POST'?request.body:undefined,redirect:'manual'});
  const out = new Response(response.body,response);
  out.headers.set('X-Kusudama-Migration','cloudflare');
  if (api) out.headers.set('Cache-Control','no-store');
  return out;
 }
};
