import assert from 'node:assert/strict';
import {test} from 'node:test';
import {DatabaseSync} from 'node:sqlite';
import {handleGift} from '../lib/gifts.js';
function fixture(){
 const sql=new DatabaseSync(':memory:');
 sql.exec("CREATE TABLE gifts(id TEXT PRIMARY KEY,message TEXT NOT NULL,recipient TEXT NOT NULL,status_key TEXT NOT NULL,owner TEXT NOT NULL,opened_at INTEGER,receipt TEXT,created_at INTEGER NOT NULL,sender_label TEXT DEFAULT '' NOT NULL);CREATE INDEX gifts_owner_created_idx ON gifts(owner,created_at);CREATE INDEX gifts_created_idx ON gifts(created_at);");
 const db={prepare(q){return{bind(...v){return{first:async()=>sql.prepare(q).get(...v),all:async()=>({results:sql.prepare(q).all(...v)}),run:async()=>sql.prepare(q).run(...v)}}}}};
 const call=(cookie='',body='{"message":"hello"}')=>handleGift(new Request('https://test.local/api/gifts',{method:'POST',headers:{'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},body}),db);
 return {sql,call};
}
test('owner limit is enforced even for parallel creation',async()=>{
 const {sql,call}=fixture();
 try{
 const first=await call();assert.equal(first.status,201);
 const cookie=first.headers.get('set-cookie').split(';')[0];
 const results=await Promise.all(Array.from({length:35},()=>call(cookie)));
 assert.equal(results.filter(r=>r.status===201).length,29);
 assert.equal(results.filter(r=>r.status===429).length,6);
 assert.equal(sql.prepare('SELECT COUNT(*) n FROM gifts').get().n,30);
 }finally{sql.close();}
});
test('global limit rejects new cookies, old records do not count',async()=>{
 const {sql,call}=fixture();
 try{
 const add=sql.prepare("INSERT INTO gifts(id,message,recipient,status_key,owner,created_at) VALUES(?,'a','b','c',?,?)");
 for(let i=0;i<299;i++)add.run(String(i),String(i),Date.now());
 add.run('old','old',Date.now()-7200000);
 const results=await Promise.all([call(),call()]);
 assert.deepEqual(results.map(r=>r.status).sort(),[201,429]);
 assert.equal(sql.prepare('SELECT COUNT(*) n FROM gifts').get().n,301);
 }finally{sql.close();}
});
test('oversized UTF-8 and malformed JSON are rejected',async()=>{
 const {sql,call}=fixture();
 try{
 assert.equal((await call('','あ'.repeat(1500))).status,413);
 assert.equal((await call('','{')).status,400);
 assert.equal((await call('','null')).status,400);
 assert.equal(sql.prepare('SELECT COUNT(*) n FROM gifts').get().n,0);
 }finally{sql.close();}
});
