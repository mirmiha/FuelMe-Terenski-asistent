// Node 24. Read password from stdin, never log the session or the response body.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const url=new URL(process.argv[2]);
assert.ok(url.protocol==='https:' || (url.protocol==='http:' && url.hostname==='127.0.0.1'));
assert.equal(url.pathname.replace(/\/$/,''),'/erp-picklist-test');
assert.ok(!url.username && !url.password && !url.search && !url.hash);
const base=url.href.replace(/\/$/,'');
const request=(path,options={})=>fetch(base+path,{redirect:'manual',signal:AbortSignal.timeout(15000),...options});
const guest=await request('/roki');
assert.equal(guest.status,303);
assert.equal(new URL(guest.headers.get('location'),base).href,base+'/prijava');
const loginPage=await request('/prijava');
assert.ok(loginPage.ok && (await loginPage.text()).includes('name="password"'));
const version=await request('/_app/version.json');
assert.equal((await version.json()).version,process.argv[3],'Unexpected build');
const password=readFileSync(0,'utf8').replace(/\r?\n$/,'');
assert.ok(password);
const login=await request('/prijava',{method:'POST',headers:{origin:url.origin,accept:'text/html'},body:new URLSearchParams({password})});
assert.equal(login.status,303,'Login failed');
const cookie=login.headers.getSetCookie().find(s=>s.startsWith('fuelme_erp_session='))?.split(';')[0];
assert.ok(cookie);
for(const [path,marker] of [
  ['/','Dodaj izdelek'],['/roki','Število še neprodanih kosov ni potrjeno'],['/inventura','Začni ali nadaljuj popis'],
  ['/pickliste','Pickliste'],['/polnjenje','Polnjenje'],['/premiki','Število premikov'],['/premiki?vir=erp','Število premikov']
]){
  const r=await request(path,{headers:{cookie}});
  const html=await r.text();
  assert.equal(r.status,200,path);
  assert.ok(html.includes(marker) && !/role="alert"|Kataloga trenutno ni mogoče|Branje [^<]+ni uspelo/.test(html),path);
  if(path==='/') assert.ok(html.includes('0–7 dni') && html.includes('8–30 dni'));
  console.log(path,'OK');
}
