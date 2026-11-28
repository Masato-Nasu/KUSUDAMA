import {handleGift} from '../../lib/gifts.js';
export async function onRequest({request, env}) {
  const ready = await env.DB.prepare("SELECT ready FROM migration_state WHERE id = 'legacy'").first();
  if (!ready?.ready) return Response.json({error:'移行中です。少し待ってからお試しください。'}, {status:503,headers:{'Retry-After':'15','Cache-Control':'no-store'}});
  const url = new URL(request.url);
  url.pathname = url.pathname.replace(/^\/legacy-gifts/, '/api/gifts');
  return handleGift(new Request(url, request), env.DB);
}
