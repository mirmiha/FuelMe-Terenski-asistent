// Run from erp after npm run build. Only uses a fresh portable MariaDB in a private temp folder.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { randomBytes, scryptSync } from 'node:crypto';
import { mkdtempSync, writeFileSync, readFileSync, readdirSync, unlinkSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createServer } from 'node:net';
import { setTimeout as sleep } from 'node:timers/promises';
import { parse } from 'devalue';

const bin=resolve(process.argv[2]);
const exe=name=>join(bin,name+'.exe');
const run=(file,args,input)=>execFileSync(file,args,{input,windowsHide:true,encoding:'utf8',stdio:'pipe'}).trim();
assert.match(run(exe('mariadbd'),['--no-defaults','--version']),/10\.11\./);
const host='127.0.0.1';
async function freePort(){
  const s=createServer();
  await new Promise(ok=>s.listen(0,host,ok));
  const port=s.address().port;
  await new Promise(ok=>s.close(ok));
  return port;
}
const dir=mkdtempSync(join(resolve(process.argv[3]),'qa-'));
const datadir=join(dir,'data'),port=await freePort(),webPort=await freePort();
const hex=n=>randomBytes(n).toString('hex');
const root=hex(24),password=hex(24),login=hex(18),salt=hex(16);
const schema='fuelme_local_picklist_catalog',origin='http://'+host+':'+webPort;
const base=origin+'/erp-picklist-test';
const cnf=join(dir,'client.cnf'),auth=join(dir,'auth.local'),pw=join(dir,'pw.local');
const client=exe('mariadb');
const env={...process.env,FUELME_DB_USER:'qa_app',FUELME_DB_PASSWORD:password,FUELME_DB_NAME:schema,
  FUELME_DB_HOST:host,FUELME_DB_PORT:String(port),FUELME_ADMIN_AUTH_FILE:auth,FUELME_BASE_PATH:'/erp-picklist-test',
  FUELME_QA_PASSWORD_FILE:pw,FUELME_QA_INSTALLER:cnf,FUELME_QA_CLIENT:client,HOST:host,PORT:String(webPort),ORIGIN:origin};
function sql(query,db=true){
  return run(client,['--defaults-file='+cnf,'--host='+host,'--port='+port,'--protocol=TCP','-BN',...(db?[schema]:[])],query);
}
async function ready(fn,proc){
  for(let i=0;i<80;i++){
    if(proc.exitCode!==null) throw Error('Process exited: '+proc.exitCode);
    try{return await fn()}catch{await sleep(150)}
  }
  return fn();
}
let server,web;
try {
  run(exe('mariadb-install-db'),['--datadir='+datadir,'--password='+root,'--port='+port,'--silent']);
  writeFileSync(cnf,'[client]\nuser=root\npassword='+root+'\n');
  writeFileSync(auth,JSON.stringify({version:1,salt,hash:scryptSync(login,Buffer.from(salt,'hex'),32).toString('hex'),sessionKey:hex(32)}));
  writeFileSync(pw,login);
  server=spawn(exe('mariadbd'),['--no-defaults','--datadir='+datadir,'--bind-address='+host,'--port='+port,
    '--skip-name-resolve','--local-infile=0','--log-error='+join(dir,'db.log')],{windowsHide:true});
  console.log(await ready(()=>sql('SELECT VERSION()',false),server));
  sql('CREATE DATABASE '+schema+' CHARACTER SET utf8mb4',false);
  function migrate(id) {
    const file=readdirSync('db').find(f=>f.startsWith(id+'_'));
    sql(readFileSync(join('db',file),'utf8'));
    console.log(file,'OK');
  }
  for(const id of ['001','002','006','007','008']) migrate(id);
  sql("INSERT INTO dobavitelji(naziv) VALUES ('QA');"+
    "INSERT INTO izdelki(id,naziv,dobavitelj_id,kategorija) VALUES ('P001','Test',1,'QA'),('P002','Test2',1,'QA'),('P003','Test3',1,'QA');"+
    "INSERT INTO excel_katalog(sifra,erp_id,vrstica,naziv,dobavitelj,kategorija,zaloga_excel,vegan) VALUES ('P001','P001',1,'Test','QA','QA',0,1),('P002','P002',2,'Test2','QA','QA',0,0);");
  migrate('009');
  migrate('010');
  assert.equal(sql('SELECT vegan FROM izdelki ORDER BY id').replaceAll('\r',''),'1\n0\nNULL');
  assert.equal(sql("SELECT COUNT(*) FROM information_schema.triggers WHERE trigger_schema=DATABASE() AND event_object_table='premiki_zaloge'"),'3');
  sql("INSERT INTO lokacije(naziv) VALUES ('BinGym QA'); INSERT INTO avtomati(lokacija_id,oznaka) VALUES (1,'BinGym QA');"+
    "INSERT INTO spirale(avtomat_id,oznaka,izdelek_id) VALUES (1,'01','P001'); INSERT INTO pick_spirale VALUES (1,20);"+
    "INSERT INTO mesta_zaloge(oznaka,spirala_id) VALUES ('SKLADISCE',NULL),('QA/01',1);"+
    "INSERT INTO crtne_kode VALUES ('0209990000001','P001',1),('0209990000002','P001',12);"+
    "INSERT INTO serije_zaloge(id,izdelek_id,rok_trajanja,natancnost_roka) VALUES (501,'P001','2030-03-14','DAN'),(502,'P001','2031-05-01','DAN'),(503,'P003',NULL,NULL),(505,'P001','2032-04-04','DAN');"+
    "INSERT INTO premiki_zaloge(idempotencijski_kljuc,tip,serija_id,kosov,do_mesta_id) VALUES ('a','ZACETNO',501,8,1),('b','ZACETNO',501,2,2),('c','ZACETNO',503,4,1),('d','ZACETNO',505,7,1),('e','ZACETNO',502,1,1);");
  const account="'qa_app'@'127.0.0.1'";
  let grants="CREATE USER "+account+" IDENTIFIED BY '"+password+"';";
  const tables=sql('SHOW TABLES').split(/\s+/).filter(t=>!t.startsWith('excel_') || t==='excel_dogodki');
  for(const t of tables){
    const ops=['SELECT'];
    if('izdelki dobavitelji premiki_zaloge serije_zaloge mesta_zaloge polnitve postavke_polnitve pick_dokumenti pick_postavke pick_skeni pick_ean fuelme_popisi_serij fuelme_vnosi_popisa_serij'.split(' ').includes(t)) ops.push('INSERT');
    if('izdelki polnitve postavke_polnitve pick_dokumenti pick_postavke pick_skeni fuelme_popisi_serij fuelme_vnosi_popisa_serij'.split(' ').includes(t)) ops.push('UPDATE');
    grants+='GRANT '+ops.join(',')+' ON '+schema+'.'+t+' TO '+account+';';
  }
  sql(grants);
  web=spawn(process.execPath,['app-staging.cjs'],{windowsHide:true,env,stdio:'inherit'});
  await ready(()=>fetch(base+'/prijava'),web);
  execFileSync(process.execPath,['tests/inventory-http.mjs'],{env,stdio:'inherit',windowsHide:true});
  console.log('inventory OK');
  await flow();
  const version=JSON.parse(readFileSync('build-erp/client/erp-picklist-test/_app/version.json','utf8')).version;
  console.log(run(process.execPath,['tests/release-smoke.mjs',base,version],login));
} catch(e) {
  console.error(String(e.stderr ?? e.message).replaceAll(root,'***').replaceAll(password,'***').slice(-1100),e.stack?.split('\n').filter(l=>l.includes('mariadb-release.mjs')).slice(-3));
  process.exitCode=1;
} finally {
  web?.kill();
  if(server && server.exitCode===null) {
    try{sql('SHUTDOWN',false)}catch{server.kill()}
  }
  for(const f of [auth,cnf,pw]) try{unlinkSync(f)}catch{}
}

async function flow() {
  const post=(path,values,cookie='')=>fetch(base+path,{method:'POST',redirect:'manual',
    headers:{origin,cookie,accept:'application/json','x-sveltekit-action':'true'},body:new URLSearchParams(values)});
  const loginResponse=await post('/prijava',{password:login});
  const cookie=loginResponse.headers.get('set-cookie').split(';')[0];
  const get=async path=>{
    const response=await fetch(base+path,{headers:{cookie}});
    assert.equal(response.status,200);
    return response.text();
  };
  async function action(path,fields,status=303) {
    const response=await post(path,fields,cookie);
    const result=await response.json();
    assert.equal(result.status,status,JSON.stringify({path,result}));
    return result.data?parse(result.data):result;
  }
  const both=fn=>Promise.all([fn(),fn()]);
  const item={naziv:'QA polnjenje',dobavitelj:'QA novi',kategorija:'Test',nabavna:'1,147',prodajna:'2',vegan:'DA'};
  const maxCode=Number(sql('SELECT MAX(CAST(SUBSTRING(id,2) AS UNSIGNED)) FROM izdelki'));
  const expectedCodes=[1,2].map(offset=>'P'+String(maxCode+offset).padStart(3,'0'));
  const [sku]=expectedCodes;
  const created=await both(()=>action('/?/save',item,200));
  assert.deepEqual(created.map(r=>r.saved).sort(),expectedCodes.sort());
  await action('/?/save',{...item,id:sku,naziv:'QA roki'},200);
  console.log('Concurrent codes and edit OK');
  sql(`INSERT INTO spirale(id,avtomat_id,oznaka,izdelek_id) VALUES (2,1,'02','${sku}'); INSERT INTO pick_spirale VALUES (2,10);`+
    "INSERT INTO mesta_zaloge(oznaka,spirala_id) VALUES ('QA/02',2);"+
    `INSERT INTO serije_zaloge(id,izdelek_id,rok_trajanja,natancnost_roka) VALUES (601,'${sku}','2020-01-01','DAN'),(602,'${sku}','2035-01-02','DAN'),(603,'${sku}','2035-01-03','DAN'),(604,'${sku}','2035-01-04','DAN');`+
    "INSERT INTO premiki_zaloge(idempotencijski_kljuc,tip,serija_id,kosov,do_mesta_id) VALUES ('t1','ZACETNO',601,1,1),('t2','ZACETNO',602,10,1),('t3','ZACETNO',603,8,1),('t4','ZACETNO',604,2,1);");
  assert.ok((await get('/?q='+sku)).includes('Dodatni roki za '+sku));
  const document=await action('/polnjenje?/create',{machine:1,key:crypto.randomUUID(),day:'2030-01-01',name:'QA'});
  const doc=new URL(document.location,origin).searchParams.get('picklista');
  const view=()=>get('/polnjenje?avtomat=1&picklista='+doc);
  const pick=(name,fields={},expected=303)=>action('/polnjenje?/'+name,{machine:1,doc,...fields},expected);
  const stamps=async()=>[...(await view()).matchAll(/name="stamp" value="([^"]+)"/g)].map(m=>m[1]);
  const stock=()=>Number(sql('SELECT SUM(kosov) FROM stanje_zaloge WHERE mesto_id=1 AND serija_id BETWEEN 601 AND 604'));
  const snapshot=()=>sql('SELECT * FROM premiki_zaloge ORDER BY id; SELECT * FROM stanje_zaklep ORDER BY 1,2; SELECT * FROM postavke_polnitve; SELECT * FROM pick_postavke; SELECT * FROM pick_dokumenti');
  const initial=stock();
  assert.equal(initial,21);
  await pick('scan',{stamp:(await stamps())[0],code:sku},200);
  const line=sql('SELECT id FROM postavke_polnitve WHERE polnitev_id='+Number(doc));
  await pick('adjust',{line,expected:1,planned:10});
  assert.equal(stock(),initial);
  const stamp=(await stamps()).at(-1);
  await both(()=>pick('prepare',{stamp}));
  assert.equal(stock(),initial-10);
  assert.equal(sql("SELECT serija_id FROM premiki_zaloge WHERE tip='PRIPRAVA'"),'602');
  await pick('start');
  const fields={line,counted:0,batches:1,'lot:602':0,'lot:603':8};
  const before=snapshot();
  await pick('fill',{line,counted:0,'lot:601':1},409);
  sql("CREATE TRIGGER qa_abort BEFORE UPDATE ON pick_postavke FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='qa rollback'");
  await pick('fill',fields,503);
  assert.equal(snapshot(),before);
  sql('DROP TRIGGER qa_abort');
  console.log('Rollback after movements and expired rejection OK');
  await both(()=>pick('fill',fields));
  await pick('fill',{line,counted:0,'lot:602':8},409);
  await both(()=>pick('return'));
  const after=snapshot();
  await pick('fill',fields);
  await pick('return');
  assert.equal(snapshot(),after);
  assert.equal(stock(),initial-8);
  assert.equal(sql("SELECT serija_id,kosov FROM premiki_zaloge WHERE tip='POLNITEV'"),'603\t8');
  assert.equal(sql('SELECT nalozeno,vrnjeno,status FROM postavke_polnitve p JOIN pick_postavke k ON k.postavka_id=p.id JOIN pick_dokumenti d ON d.polnitev_id=p.polnitev_id WHERE p.id='+Number(line)),'8\t2\tZAKLJUCENO');
  const history=await get('/roki');
  for(const key of ['QA roki','Serija 603','03.01.2035','naloženo 8 kos','neprodanih kosov ni potrjeno']) assert.ok(history.includes(key),key);
  assert.ok(!(await get('/?q='+sku)).includes('Serija 603'));
  for(const statement of ['UPDATE premiki_zaloge SET kosov=1 WHERE id=1','DELETE FROM premiki_zaloge WHERE id=1',
    "INSERT INTO premiki_zaloge(idempotencijski_kljuc,tip,serija_id,kosov,od_mesta_id,opomba) VALUES ('tooMuch','ODPIS',602,999,1,'QA')"]){
    assert.throws(()=>sql(statement),/45000/);
  }
  assert.equal(snapshot(),after);
  console.log('Triggers, FEFO, 10 -> 8 + 2, corrected lot, concurrent retries, /roki OK');
}
