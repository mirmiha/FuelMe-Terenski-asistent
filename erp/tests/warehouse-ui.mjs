// Run from erp with Playwright available. Vite substitutes the database only in this test process.
import { createServer } from 'vite';
import { sveltekit } from '@sveltejs/kit/vite';
import { createRequire } from 'node:module';
import { randomBytes, scryptSync } from 'node:crypto';
import { writeFileSync, unlinkSync } from 'node:fs';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)('playwright');
const hex=n=>randomBytes(n).toString('hex');
const salt=hex(16), password=hex(12);
const auth=resolve('.svelte-kit',hex(10)+'.local');
process.env.FUELME_ADMIN_AUTH_FILE=auth;
for(const key of Object.keys(process.env)) if(key.startsWith('FUELME_DB_')) delete process.env[key];
writeFileSync(auth,JSON.stringify({version:1,salt,hash:scryptSync(password,Buffer.from(salt,'hex'),32).toString('hex'),sessionKey:hex(32)}),{mode:0o600});
let browser,server;
try {
  browser=await chromium.launch({channel:process.env.QA_BROWSER || undefined});
  for (const [width,height] of [[1440,900],[820,1180]]) {
    server=await createServer({configFile:false,envFile:false,server:{host:'127.0.0.1',port:5187,strictPort:true},
      plugins:[{name:'synthetic-stock',enforce:'pre',load(id){
        if(id.endsWith('/src/lib/server/database.ts')) return "import {createTestDatabase as make} from '/tests/warehouse-fixture.ts'; const db=make(); export const createTestDatabase=()=>db;";
      }},sveltekit()]});
    await server.listen();
    const page=await browser.newPage({viewport:{width,height},hasTouch:width<1000});
    page.setDefaultTimeout(7500);
    page.on('pageerror',e=>console.error(e.message));
    const base='http://127.0.0.1:5187/erp-picklist-test';
    const button=name=>page.getByRole('button',{name}).click();
    const input=(key,value)=>page.locator('input[name="'+key+'"]').fill(value);
    const check=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    try {
      await page.goto(base+'/prijava');
      await input('password',password);
      await button('Prijavi se');
      await page.getByText('Ni podatka',{exact:true}).first().waitFor({state:'attached'});
      const visiblePrice=amount=>page.locator('strong:visible').filter({hasText:amount}).first();
      await visiblePrice('0,55').waitFor();
      assert.equal(await visiblePrice('0,55').evaluate(el=>getComputedStyle(el).color),'rgb(17, 100, 59)');
      await check();
      await button('Dodatni roki za P001');
      await page.locator('dialog[open]').getByText(/Serija 4/).waitFor();
      await button('Zapri');
      await button('0–7 dni · 1');
      await page.waitForURL(/rok=soon/);
      await page.getByText('Počisti').click();
      await button('Dodaj izdelek');
      for(const [key,value] of Object.entries({naziv:'Tablica',dobavitelj:'Demo',kategorija:'Test',nabavna:'1,152',prodajna:'2'})) await input(key,value);
      await page.locator('[name=vegan]').selectOption('NE');
      await button('Shrani izdelek');
      await visiblePrice('0,54').waitFor();
      assert.equal(await visiblePrice('0,54').evaluate(el=>getComputedStyle(el).color),'rgb(153, 37, 16)');
      await button('Uredi P002');
      await input('naziv','Tablica 2');
      await page.locator('[name=vegan]').selectOption('DA');
      await button('Shrani izdelek');
      await page.locator('main').getByText('Tablica 2',{exact:true}).first().waitFor({state:'attached'});
      await page.getByText(/DA$/).filter({visible:true}).first().waitFor();
      await page.goto(base+'/polnjenje?avtomat=1&picklista=7');
      await button('Potrdi pripravo');
      await button('Odpri za polnjenje');
      await input('counted','0');
      await input('lot:2','0');
      await page.getByText('Popravi serijo iz skladišča').click();
      await input('lot:3','8');
      await check();
      await button('Potrdi polnjenje A1');
      await button('Potrdi vračilo v skladišče (2 kos)');
      await page.getByText('Zaključeno',{exact:true}).first().waitFor();
      await page.getByRole('link',{name:'Roki v avtomatih'}).click();
      await page.getByText(/Serija 3 · rok/).waitFor();
      await page.getByText(/naloženo 8 kos/).waitFor();
      await check();
      console.log(width,height,'OK');
    } catch(e) {
      console.error((await page.locator('body').innerText()).slice(0,1200));
      throw e;
    } finally {await page.close();await server.close();server=null;}
  }
} finally {await browser?.close();await server?.close();unlinkSync(auth);}
