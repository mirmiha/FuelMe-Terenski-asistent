import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { parse } from 'devalue';
const origin = process.env.ORIGIN;
const base = '/erp-picklist-test';
const route = base+'/inventura';
const picks = base+'/pickliste';
const filling = base+'/polnjenje';
assert.equal(process.env.FUELME_DB_HOST,'127.0.0.1');
assert.equal(process.env.FUELME_DB_NAME,'fuelme_local_picklist_catalog');
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/);
const sql = query => execFileSync(process.env.FUELME_QA_CLIENT,[
  '--defaults-file='+process.env.FUELME_QA_INSTALLER,'--host=127.0.0.1',
  '--port='+process.env.FUELME_DB_PORT,'--database=fuelme_local_picklist_catalog','-BN','-e',query
],{encoding:'utf8'}).replaceAll('\r','').trim();
const snapshot = () => sql(`SELECT id,serija_id,kosov,od_mesta_id,do_mesta_id FROM premiki_zaloge ORDER BY id;
SELECT koda,izdelek_id,kosov_v_pakiranju FROM crtne_kode ORDER BY koda;`);
const totals = () => sql(`SELECT s.izdelek_id,CAST(s.rok_trajanja AS CHAR),m.oznaka,SUM(z.kosov)
FROM stanje_zaloge z JOIN serije_zaloge s ON s.id=z.serija_id JOIN mesta_zaloge m ON m.id=z.mesto_id
GROUP BY s.izdelek_id,s.rok_trajanja,m.oznaka ORDER BY 1,2,3`).split('\n');
const initial=snapshot();
const adjustmentCount=()=>Number(sql("SELECT COUNT(*) FROM premiki_zaloge WHERE tip='POPRAVEK'"));
const initialAdjustments=adjustmentCount();
const catalog=()=>sql('SELECT koda,izdelek_id,kosov_v_pakiranju FROM crtne_kode ORDER BY koda');
const originalCatalog=catalog();
const suppliedPassword = (await readFile(process.env.FUELME_QA_PASSWORD_FILE,'utf8')).trim();
const get = (path,cookie='') => fetch(origin+path,{headers:{cookie},redirect:'manual'});
for (const path of [route,picks,filling]) assert.equal((await get(path)).status,303);
const loginPage = await get(base+'/prijava');
assert.equal(loginPage.headers.get('referrer-policy'),'same-origin');
const login = await fetch(origin+base+'/prijava',{
  headers:{origin,accept:'text/html'},method:'POST',redirect:'manual',body:new URLSearchParams({password:suppliedPassword})
});
assert.equal(login.status,303);
const cookie=login.headers.get('set-cookie').split(';')[0];
async function action(name,fields,expected) {
  const r=await fetch(origin+route+'?/'+name+(fields.id?'&popis='+fields.id:''),{
    method:'POST',redirect:'manual',headers:{cookie,origin,accept:'application/json','x-sveltekit-action':'true'},body:new URLSearchParams(fields)
  });
  const result=await r.json();
  assert.ok([expected].flat().includes(result.status),JSON.stringify({name,expected,result}));
  if (typeof result.data==='string') result.data=parse(result.data);
  return result;
}
const list = await (await get(route,cookie)).text();
assert.match(list,/Začni ali nadaljuj popis/);
assert.match(list,/BinGym/);
assert.doesNotMatch(list,/nadgradnja za inventuro/);
const start = async place => {
  const r=await action('start',{place},303);
  return new URL(r.location,origin).searchParams.get('popis');
};
const ids=await Promise.all([start('warehouse'),start('warehouse')]);
assert.equal(ids[0],ids[1]);
const id=ids[0];
assert.ok(id);
const machine=await start('1');
assert.notEqual(id,machine);
await action('start',{place:'4294967295'},404);
const first=(await action('scan',{id,code:']E00209990000001'},200)).data.draft;
assert.equal(first.product,'','Tudi EAN, ki obstaja v katalogu, mora odpreti prazen obrazec');
assert.equal(first.code,'0209990000001','Začetna ničla se mora ohraniti');
const pack=(await action('scan',{id,code:'0209990000002'},200)).data.draft;
assert.equal(pack.product,'');
assert.equal(pack.suggestion.product,'P001');
assert.equal(pack.suggestion.pack,12);
const unknown=(await action('scan',{id,code:'0000000000012'},200)).data.draft;
assert.equal(unknown.product,'');
assert.equal(unknown.suggestion,undefined);
const native=await fetch(origin+route+'?/scan&popis='+id,{
  method:'POST',headers:{cookie,origin,accept:'text/html'},body:new URLSearchParams({id,code:'0000000000012'})
});
assert.equal(native.status,200);
const formPage=await native.text();
assert.match(formPage,/Izdelek/i);

assert.match(formPage,/Rok trajanja/);
assert.match(formPage,/(Število kosov|Količina|Kosov)/i);

const empty=(await get(route+'?popis='+id,cookie));
assert.doesNotMatch(await empty.text(),/name="entry" value="\d+"/);
await action('scan',{id,code:'https://example.test/QR/P001'},400);
const qr=(await action('scan',{id,code:']Q3fuelme:izdelek:p002'},200)).data.draft;
assert.equal(qr.product,'P002');
await action('record',{id,...qr,product:'P001',expiry:'2030-03-14',quantity:1},400);
await action('record',{id,...first,product:'P001',expiry:'2030-02-31',quantity:4},400);
await action('record',{id,...first,product:'P001',expiry:'2030-03-14',quantity:0},400);
await action('record',{id,...first,product:'P999999',expiry:'2030-03-14',quantity:1},404);
const row={id,...first,product:'P001',expiry:'2030-03-14',quantity:5};
const replay=await Promise.all([action('record',row,200),action('record',row,200)]);
assert.ok(replay.every(x=>x.data.recorded===true));
assert.ok(replay.some(x=>x.data.message.includes('že shranjen')));
await action('record',{...row,quantity:8},409);
const sameCode=(await action('scan',{id,code:first.code},200)).data.draft;
assert.equal(sameCode.product,'','EAN tudi po uspešnem popisu ne predizbere izdelka');
await action('record',{id,...sameCode,product:'P001',expiry:'2030-03-14',quantity:7},200);
await action('record',{id,...qr,expiry:'2032-02-29',quantity:2},200);
const view=await(await get(route+'?popis='+id,cookie)).text();
assert.equal([...view.matchAll(/name="entry" value="(\d+)"/g)].length,3);
assert.match(view,/14\. 3\. 2030/);

assert.match(view,/29\. 2\. 2032/);
assert.equal([...view.matchAll(/EAN 0209990000001/g)].length,2);

const entries=[...view.matchAll(/name="entry" value="(\d+)"/g)].map(x=>x[1]);
assert.equal(entries.length,3);
await action('quantity',{id,entry:entries[0],amount:3,expected:1},409);
await action('quantity',{id,entry:entries[0],amount:3,expected:2},200);
await action('remove',{id,entry:entries[0],expected:3},200);
await action('record',{id,...qr,expiry:'2032-02-29',quantity:2},409);
const newLine=async(target,expiry,quantity,product='P001')=>{
  const draft=(await action('scan',{id:target,code:product},200)).data.draft;
  await action('record',{id:target,...draft,expiry,quantity},200);
};
await newLine(id,'2031-05-01',1);
await newLine(id,'2031-02-10',6);
assert.equal(snapshot(),initial,'Skeniranje in popravki pred potrditvijo ne smejo spreminjati zaloge ali kod.');
assert.ok(totals().includes('P001\t2030-03-14\tSKLADISCE\t8'));
await action('finish',{id,confirmed:'no'},400);
await action('finish',{id,confirmed:'yes'},[400,409]);
const preview=async (target=id) => {
  const view=await(await get(route+'?popis='+target+'&potrdi=1',cookie)).text();
  const stamp=view.match(/name="stamp" value="([^"]+)"/)?.[1];
  assert.ok(stamp,'Pregled mora vsebovati žig stanja: '+(view.match(/id="inventory-review"[\s\S]{0,1500}/)?.[0]??view.slice(0,600)));
  return stamp;
};
const stale=await preview();
sql(`INSERT INTO premiki_zaloge(idempotencijski_kljuc,tip,serija_id,kosov,do_mesta_id) VALUES ('celovita-qa-stale','ZACETNO',502,1,(SELECT id FROM mesta_zaloge WHERE oznaka='SKLADISCE'))`);
const external=snapshot();
await action('finish',{id,stamp:stale,confirmed:'yes'},409);
assert.equal(snapshot(),external,'Zastarel pregled ne sme knjižiti nobenega popravka.');
const fresh=await preview();
assert.notEqual(fresh,stale);
await action('finish',{id,stamp:fresh,confirmed:'yes'},[200,303]);
const after=snapshot();
assert.notEqual(after,external);
assert.equal(adjustmentCount()-initialAdjustments,3);
assert.equal(sql(`SELECT p.kosov FROM premiki_zaloge p JOIN serije_zaloge s ON s.id=p.serija_id
WHERE p.tip='POPRAVEK' AND s.izdelek_id='P001' AND s.rok_trajanja='2030-03-14'`),'4',
'Popis 12 ob knjiženi zalogi 8 mora ustvariti samo premik +4.');
const now = totals();
for(const row of ['P001\t2030-03-14\tSKLADISCE\t12','P001\t2031-05-01\tSKLADISCE\t1','P001\t2031-02-10\tSKLADISCE\t6','P001\t2030-03-14\tQA/01\t2','P003\tNULL\tSKLADISCE\t4','P001\t2032-04-04\tSKLADISCE\t7']) assert.ok(now.includes(row),JSON.stringify(now));
assert.equal(catalog(),originalCatalog);
await action('finish',{id,stamp:fresh,confirmed:'yes'},[200,303,409]);
assert.equal(snapshot(),after,'Ponovno potrjevanje ne sme knjižiti drugič.');
await action('scan',{id,code:'P001'},409);
assert.doesNotMatch(await(await get(route+'?popis='+id,cookie)).text(),/id="inventory-scan"/);
await newLine(machine,'2030-03-14',99);
await action('finish',{id:machine,confirmed:'yes'},[200,303]);
assert.equal(snapshot(),after,'Popis avtomata brez razporeditve po spiralah ne sme spremeniti zaloge.');
const unchanged=await start('warehouse');
assert.notEqual(unchanged,id);
await newLine(unchanged,'2030-03-14',12);
await action('finish',{id:unchanged,stamp:await preview(unchanged),confirmed:'yes'},[200,303]);
assert.equal(snapshot(),after,'Enak popis ne sme ustvariti premika.');
const blocked=await start('warehouse');
await newLine(blocked,'2031-03-11',8,'P003');
const blockedView=await(await get(route+'?popis='+blocked+'&potrdi=1',cookie)).text();
assert.match(blockedView,/brez natančnega roka/i,'Obstoječa količina brez roka ne sme biti knjižena dvakrat.');
assert.doesNotMatch(blockedView,/name="stamp" value="[a-f0-9]{64}"/);
await action('finish',{id:blocked,stamp:'a'.repeat(64),confirmed:'yes'},[409,503]);
assert.equal(snapshot(),after);
const stock=await(await get(base+'/?q=P001',cookie)).text();
assert.match(stock,/Namizni pregled zaloge/);
assert.match(stock,/Skladišče<\/dt><dd[^>]*>26 kos/);
assert.match(stock,/10\.\s*02\.\s*2031 \(dan\)<\/span><\/div><strong[^>]*>6 kos/);

async function page(path) {
  const response = await get(path,cookie);
  assert.equal(response.status,200,path);
  return response.text();
}
const pickSnapshot = () => sql(`SELECT * FROM polnitve ORDER BY id;
SELECT * FROM pick_dokumenti ORDER BY polnitev_id;
SELECT * FROM postavke_polnitve ORDER BY id;
SELECT * FROM pick_skeni ORDER BY polnitev_id,koda;
SELECT * FROM pick_ean ORDER BY koda;`);
const beforePick = pickSnapshot();
const overview = await page(picks);
assert.match(overview,/<h1\b[^>]*>Pickliste<\/h1>/);
assert.match(overview,/BinGym/);
const main = overview.match(/<main\b[^>]*>[\s\S]*?<\/main>/)?.[0];
assert.ok(main);
assert.match(main,/<input\b[^>]*type="search"/i);
assert.match(main,/<input\b[^>]*type="checkbox"/i);
assert.doesNotMatch(main,/<form\b/i);
const selectedOverview = await page(picks+'?avtomat=1');
assert.match(selectedOverview,/href="[^"]*\/polnjenje\?avtomat=1"/);
assert.doesNotMatch(selectedOverview.match(/<main\b[^>]*>[\s\S]*?<\/main>/)?.[0] ?? '',/<form\b/i);
assert.match(await page(picks+'?picklista=neveljavna'),/Izbrana picklista ne obstaja/);

const fillPage = await page(filling+'?avtomat=1');
assert.match(fillPage,/<h1\b[^>]*>Polnjenje<\/h1>/);
assert.match(fillPage,/Grem polnit/);
assert.match(fillPage,/action="\?\/create(?:&amp;|&)avtomat=1"/);
const key = fillPage.match(/name="key" value="([a-f0-9-]{36})"/)?.[1];
assert.ok(key,'Obrazec za ustvarjanje mora vsebovati ključ zahteve.');
const name = 'QA pregled pickliste';
const day = '2030-05-04';
const createAt = path => fetch(origin+path+'?/create&avtomat=1',{
  method:'POST',redirect:'manual',headers:{cookie,origin,accept:'text/html'},
  body:new URLSearchParams({machine:'1',key,name,day})
});
assert.equal((await createAt(picks)).status,405);
assert.equal(pickSnapshot(),beforePick,'Branje pregleda in zavrnjen POST ne smeta zapisati pickliste.');
assert.equal(snapshot(),after);

const created = await createAt(filling);
assert.equal(created.status,303);
const location = created.headers.get('location');
assert.ok(location);
const createdUrl = new URL(location,origin);
const doc = createdUrl.searchParams.get('picklista');
assert.equal(createdUrl.pathname,filling);
assert.equal(createdUrl.searchParams.get('avtomat'),'1');
assert.match(doc ?? '',/^\d+$/);
const afterCreate = pickSnapshot();
assert.notEqual(afterCreate,beforePick);
assert.equal(snapshot(),after,'Ustvarjanje osnutka ne sme premakniti zaloge ali spremeniti kataloga.');

const collapsed = await page(picks+'?avtomat=1');
const machineSection = collapsed.match(/<section\b[^>]*aria-labelledby="machine-1"[^>]*>[\s\S]*?<\/section>/)?.[0];
assert.ok(machineSection?.includes(name),'Osnutek mora biti med picklistami izbranega avtomata.');
assert.ok(machineSection.includes(`id="pick-${doc}" aria-expanded="false"`));
assert.match(machineSection,new RegExp(`/pickliste\\?[^\"]*picklista=${doc}#pick-${doc}\"`));
assert.match(machineSection,/<time datetime="2030-05-04"[^>]*>04\.05\.2030<\/time>/);
assert.match(machineSection,/Osnutek/);
assert.equal(pickSnapshot(),afterCreate,'Branje seznama picklist ne sme spreminjati podatkov.');
assert.equal(snapshot(),after);

const blockedEntry = (await page(route+'?popis='+blocked)).match(/name="entry" value="(\d+)"/)?.[1];
assert.ok(blockedEntry);
await action('remove',{id:blocked,entry:blockedEntry,expected:8},200);
const newForm=await fetch(origin+route+'?/scan&popis='+blocked,{
  method:'POST',headers:{cookie,origin,accept:'text/html'},body:new URLSearchParams({id:blocked,mode:'new'})
});
assert.equal(newForm.status,200);
const newFormPage=await newForm.text();
assert.match(newFormPage,/Naziv izdelka/);
assert.match(newFormPage,/EAN \(neobvezno\)/);
assert.match(newFormPage,/Shrani izdelek in popis/);
const newDraft = (await action('scan',{id:blocked,mode:'new'},200)).data.draft;
assert.equal(newDraft.code,'');
assert.ok(newDraft.newProduct);
const newCount = {
  id:blocked,token:newDraft.token,mode:'new',name:'QA Nov izdelek brez EAN',
  category:'QA',supplier:'QA',expiry:'2032-05-04',quantity:6
};
await action('record',{...newCount,supplier:''},400);
await action('record',{...newCount,code:'1'.repeat(129)},400);
await action('record',{...newCount,code:'0209990000001'},409);
assert.equal(sql("SELECT COUNT(*) FROM izdelki WHERE naziv='QA Nov izdelek brez EAN'"),'0');
const newCounts = await Promise.all([action('record',newCount,200),action('record',newCount,200)]);
assert.ok(newCounts.some(result=>result.data.message.includes('že shranjen')));
const newCode = sql("SELECT id FROM izdelki WHERE naziv='QA Nov izdelek brez EAN'");
assert.match(newCode,/^P\d{3,15}$/);
assert.equal(sql(`SELECT COUNT(*) FROM fuelme_vnosi_popisa_serij WHERE izdelek_id='${newCode}'`),'1');
const unknownEan = (await action('scan',{id:blocked,code:'0000000000012'},200)).data.draft;
const withEan = (await action('scan',{id:blocked,code:unknownEan.code,mode:'new'},200)).data.draft;
assert.equal(withEan.code,unknownEan.code);
await action('record',{...newCount,token:withEan.token,code:withEan.code,name:'QA Nov izdelek z EAN',supplier:'QA Nov dobavitelj'},200);
assert.equal(snapshot(),after,'Vnos novih izdelkov ne sme knjižiti zaloge ali vezati EAN-ov v katalog.');
await action('finish',{id:blocked,stamp:await preview(blocked),confirmed:'yes'},[200,303]);
assert.ok(totals().includes(`${newCode}\t2032-05-04\tSKLADISCE\t6`));
assert.equal(catalog(),originalCatalog);
console.log('HTTP/MariaDB: skeniranje, knjiženje inventure, zaloga, urejanje v Polnjenju in bralni pregled Picklist: OK');
