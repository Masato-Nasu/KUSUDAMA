import {normalizeMessage,messageError} from './message-layout.js';
const json=(body,status=200,headers={})=>Response.json(body,{status,headers:{'Cache-Control':'no-store','Referrer-Policy':'no-referrer',...headers}});
const token=()=>Array.from(crypto.getRandomValues(new Uint8Array(24)),x=>x.toString(16).padStart(2,'0')).join('');
const hash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),x=>x.toString(16).padStart(2,'0')).join('');
// Atomic admission limits on successfully created gifts. The global cap is a
// backstop against cookie resets; edge IP limiting is still recommended.
const OWNER_HOURLY_CAP=30, GLOBAL_HOURLY_CAP=300;
async function limitedText(request,limit){
 if(Number(request.headers.get('content-length')||0)>limit)return null;
 const reader=request.body?.getReader();if(!reader)return '';
 const buf=new Uint8Array(limit);let size=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;
 if(size+value.byteLength>limit){await reader.cancel();return null;}
 buf.set(value,size);size+=value.byteLength;
 }}finally{reader.releaseLock();}
 return new TextDecoder().decode(buf.subarray(0,size));
}
export async function handleGift(request,db){
 try{
 const url=new URL(request.url),parts=url.pathname.split('/').filter(Boolean),id=parts[2],action=parts[3];
 const cookie=request.headers.get('cookie')?.match(/(?:^|;\s*)kusudama_owner=([a-f0-9]{48})/)?.[1];
 if(request.method==='POST' && request.headers.get('origin') && request.headers.get('origin')!==url.origin)return json({error:'この画面からもう一度お試しください。'},403);
 if(request.method==='GET'&&id==='sent'){
 if(!cookie)return json({gifts:[]});
 const result=await db.prepare('SELECT id,message,sender_label AS label,opened_at AS openedAt,created_at AS createdAt FROM gifts WHERE owner=? ORDER BY created_at DESC,id DESC').bind(await hash(cookie)).all();
 return json({gifts:result.results||[]});
 }
 if(request.method==='POST'&&!id){
 const body=await limitedText(request,4096);if(body===null)return json({error:'メッセージが長すぎます。'},413);
 let input;try{input=JSON.parse(body);}catch{return json({error:'送信内容を確認してください。'},400);}
 if(!input||typeof input!=='object'||Array.isArray(input))return json({error:'送信内容を確認してください。'},400);
 const message=normalizeMessage(input.message),validation=messageError(message),label=String(input.label||'').trim();
 if(Array.from(label).length>40)return json({error:'名前・メモは40文字以内で入力してください。'},400);
 if(validation)return json({error:validation},400);
 const owner=cookie||token(),ownerHash=await hash(owner);
 const giftId=token(),key=token(),statusKey=token(),now=Date.now(),cutoff=now-3600000;
 const created=await db.prepare(`INSERT INTO gifts(id,message,recipient,status_key,owner,created_at,sender_label)
 SELECT ?,?,?,?,?,?,?
 WHERE (SELECT COUNT(*) FROM (SELECT 1 FROM gifts WHERE owner=? AND created_at>? LIMIT ?)) < ?
 AND (SELECT COUNT(*) FROM (SELECT 1 FROM gifts WHERE created_at>? LIMIT ?)) < ?
 RETURNING id`).bind(giftId,message,await hash(key),await hash(statusKey),ownerHash,now,label,
 ownerHash,cutoff,OWNER_HOURLY_CAP,OWNER_HOURLY_CAP,cutoff,GLOBAL_HOURLY_CAP,GLOBAL_HOURLY_CAP).first();
 if(!created)return json({error:'少し時間をおいてからお作りください。'},429,{'Retry-After':'60'});
 return json({id:giftId,key,statusKey},201,{'Set-Cookie':`kusudama_owner=${owner}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=31536000`});
 }
 if(!id||!/^[a-f0-9]{48}$/.test(id))return json({error:'くす玉が見つかりません。'},404);
 const key=request.headers.get('authorization')?.replace(/^Bearer /,'')||'';
 const row=await db.prepare('SELECT * FROM gifts WHERE id=?').bind(id).first();
 if(!row)return json({error:'くす玉が見つかりません。'},404);
 const digest=await hash(key);
 const ownerMatch=!!cookie&&await hash(cookie)===row.owner;
 if(action==='label'&&request.method==='POST'){
 if(!ownerMatch)return json({error:'このくす玉を作成したブラウザで開いてください。'},403);
 const body=await limitedText(request,1024);if(body===null)return json({error:'名前・メモが長すぎます。'},413);
 let input;try{input=JSON.parse(body);}catch{return json({error:'送信内容を確認してください。'},400);}
 if(!input||typeof input!=='object'||Array.isArray(input))return json({error:'送信内容を確認してください。'},400);
 const label=String(input.label||'').trim();
 if(Array.from(label).length>40)return json({error:'名前・メモは40文字以内で入力してください。'},400);
 await db.prepare('UPDATE gifts SET sender_label=? WHERE id=? AND owner=?').bind(label,id,row.owner).run();
 return json({ok:true});
 }
 if(action==='status'&&request.method==='GET'){
 if(digest!==row.status_key&&!ownerMatch)return json({error:'確認用URLをお確かめください。'},403);
 return json({opened:!!row.opened_at});
 }
 if(digest!==row.recipient)return json({error:'贈られたURLをお確かめください。'},403);
 const receipt=request.headers.get('x-open-receipt')||'';
 const validReceipt=/^[a-f0-9]{48}$/.test(receipt),receiptHash=validReceipt?await hash(receipt):'';
 if(request.method==='GET'){
 if(row.opened_at){if(validReceipt&&row.receipt===receiptHash)return json({state:'opened',message:row.message});return json({state:'used'});}
 return json({state:ownerMatch?'sender':'closed'});
 }
 if(request.method==='POST'&&action==='open'){
 if(ownerMatch)return json({error:'このくす玉は、受け取った方だけが開けられます。'},403);
 if(!validReceipt)return json({error:'もう一度紐を引いてください。'},400);
 const opened=await db.prepare('UPDATE gifts SET opened_at=?,receipt=? WHERE id=? AND opened_at IS NULL RETURNING message').bind(Date.now(),receiptHash,id).first();
 if(opened)return json({state:'opened',message:opened.message});
 const latest=await db.prepare('SELECT receipt,message FROM gifts WHERE id=?').bind(id).first();
 if(latest.receipt===receiptHash)return json({state:'opened',message:latest.message});
 return json({state:'used'},409);
 }
 return json({error:'この操作はできません。'},405);
 }catch{return json({error:'通信できませんでした。少し待って、もう一度お試しください。'},500);}
}
