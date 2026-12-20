import { randomUUID } from 'node:crypto';
import { fail, redirect } from '@sveltejs/kit';
import { base } from '$app/paths';
import { asInventoryInt, decodeInventoryCode, inventoryExpiry, inventoryMax, productId, type CountDraft } from '$lib/inventory-code';
import { activeProduct, counts, editInventory, inventoryDb, InventoryError, recordCount, sessions, startInventory } from '$lib/server/inventory';
import { finishInventory, inspectWarehousePosting, type Posting } from '$lib/server/inventory-posting';
import { CatalogError } from '$lib/server/catalog';
import type { Actions, PageServerLoad } from './$types';

const idOf = (value: unknown) => asInventoryInt(value,1,4_294_967_295);
const str = (value: unknown,max:number) => typeof value==='string' && value.length<=max ? value : '';
const tokenOf = (value: unknown) => typeof value==='string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value) ? value : null;
const message = 'Inventura trenutno ni dosegljiva. Preveri nastavitve testne baze.';

export const load: PageServerLoad = async ({ url }) => {
  const selected = idOf(url.searchParams.get('popis'));
  try {
    return await inventoryDb().$transaction(async tx => {
      const summaries = await sessions(tx);
      const current = selected ? (await sessions(tx,selected))[0] ?? null : null;
      const lines = current ? await counts(tx,current.id) : [];
      const machines = await tx.avtomat.findMany({select:{id:true,oznaka:true},orderBy:{oznaka:'asc'}});
      const products = current && !current.closed
        ? await tx.izdelek.findMany({where:{aktiven:true},select:{id:true,naziv:true},orderBy:{naziv:'asc'}}) : [];
      const posting: Posting|null = current && !current.closed && !current.machine && url.searchParams.get('potrdi')==='1'
        ? await inspectWarehousePosting(tx,current.id,lines) : null;
      return { summaries,current,lines,machines,products,posting,unavailable:false,missing:selected!==null&&!current };
    }, {isolationLevel:'RepeatableRead'});
  } catch {
    return { summaries:[],current:null,lines:[],machines:[],products:[],posting:null,unavailable:true,missing:false };
  }
};

const report = (error: unknown, draft?: CountDraft) => {
  if (error instanceof InventoryError) return fail(error.status,{message:error.message,draft});
  if (error instanceof CatalogError) return fail(400,{message:error.message,draft});
  console.error('[FuelMe ERP] Operacija inventure ni uspela.');
  return fail(503,{message,draft});
};

export const actions: Actions = {
  start: async ({ request }) => {
    const form = await request.formData();
    const place = form.get('place');
    const machine = place === 'warehouse' ? null : idOf(place);
    if (place !== 'warehouse' && !machine) return fail(400,{message:'Izberi skladišče ali avtomat.'});
    let id: number;
    try { id = await startInventory(machine); }
    catch (error) { return report(error); }
    redirect(303,`${base}/inventura?popis=${id}`);
  },
  scan: async ({ request }) => {
    const form = await request.formData();
    const id = idOf(form.get('id'));
    const parsed = decodeInventoryCode(form.get('code'));
    const newProduct = form.get('mode') === 'new';
    if (!id || (!parsed && !newProduct)) return fail(400,{message:'Skeniraj EAN ali QR s P-šifro (npr. P001).'});
    try {
      const [current] = await sessions(inventoryDb(),id);
      if (!current) throw new InventoryError(404,'Inventura ne obstaja.');
      if (current.closed) throw new InventoryError(409,'Inventura je že zaključena.');
      const draft: CountDraft = {token:randomUUID(),code:parsed?.code ?? '',product:'',expiry:'',quantity:''};
      if (newProduct) {
        draft.code = parsed?.kind === 'barcode' ? parsed.code : '';
        draft.expiry = str(form.get('expiry'), 10);
        draft.quantity = str(form.get('quantity'), 10);
        draft.newProduct = { name: '', category: '', supplier: '' };
      } else if (parsed?.kind === 'product') {
        draft.product = (await activeProduct(inventoryDb(),parsed.code)).id;
      } else if (parsed?.kind === 'barcode') {
        const match = await inventoryDb().crtnaKoda.findUnique({
          where: { koda: parsed.code },
          select: { kosov_v_pakiranju: true, izdelek_rel: { select: { id:true, naziv:true, aktiven:true } } }
        });
        if (match?.izdelek_rel.aktiven) {
          draft.suggestion = {
            product: match.izdelek_rel.id, name: match.izdelek_rel.naziv, pack: match.kosov_v_pakiranju
          };
        }
      }
      return {draft};
    } catch (error) { return report(error); }
  },
  record: async ({ request }) => {
    const form = await request.formData();
    const id = idOf(form.get('id')), token = tokenOf(form.get('token'));
    const rawCode = form.get('code');
    const parsed = decodeInventoryCode(rawCode);
    const newProduct = form.get('mode') === 'new' ? {
      name: str(form.get('name'), 200).trim(),
      category: str(form.get('category'), 80).trim(),
      supplier: str(form.get('supplier'), 160).trim()
    } : undefined;
    if (!id || !token || (!parsed && !newProduct)) return fail(400,{message:'Obrazec ni več veljaven. Odpri nov vnos.'});
    const draft: CountDraft = {
      token, code: parsed?.code ?? str(rawCode, 128).trim(), product: str(form.get('product'),16),
      expiry: str(form.get('expiry'),10), quantity: str(form.get('quantity'),10), newProduct
    };
    if (newProduct) {
      if (!newProduct.name || !newProduct.category || !newProduct.supplier) {
        return fail(400,{message:'Vnesi naziv, kategorijo in dobavitelja.',draft});
      }
      const hasCode = typeof rawCode === 'string' ? !!rawCode.trim() : rawCode !== null;
      if (hasCode && parsed?.kind !== 'barcode') return fail(400,{message:'Vnesi veljaven EAN ali pusti polje prazno.',draft});
    } else {
      if (!productId.test(draft.product)) return fail(400,{message:'Izberi obstoječi izdelek po nazivu.',draft});
      if (parsed?.kind==='product' && draft.product!==parsed.code) {
        return fail(400,{message:'Pri QR vnosu mora izdelek ustrezati skenirani P-šifri.',draft:{...draft,product:parsed.code}});
      }
    }
    const expiry = inventoryExpiry(draft.expiry), pieces=asInventoryInt(draft.quantity,1,inventoryMax);
    if (expiry===null) return fail(400,{message:'Vnesi veljaven datum roka trajanja.',draft});
    if (pieces===null) return fail(400,{message:'Vnesi pozitivno celo število kosov.',draft});
    try {
      const saved = await editInventory(id,tx=>recordCount(tx,id,{
        token, product: newProduct ?? draft.product, ean: parsed?.kind === 'barcode' ? parsed.code : null, expiry, pieces
      }));
      const label = newProduct ? `${saved.productName} (${saved.productId})` : saved.productName;
      return {recorded:true,message:saved.repeat?`Vnos za ${label} je že shranjen.`:`${label}: shranjeno ${saved.pieces} kosov.`};
    } catch (error) { return report(error,draft); }
  },
  quantity: async ({ request }) => {
    const form = await request.formData();
    const id = idOf(form.get('id')), entry = idOf(form.get('entry'));
    const amount = asInventoryInt(form.get('amount'),1,inventoryMax);
    const expected = asInventoryInt(form.get('expected'),1,inventoryMax);
    if (!id || !entry || amount===null || expected===null) return fail(400,{message:'Vnesi veljavno pozitivno število kosov.'});
    try {
      await editInventory(id,async tx => {
        const [before] = await tx.$queryRaw<{pieces:number|bigint}[]>`SELECT kosov AS pieces FROM fuelme_vnosi_popisa_serij WHERE inventura_id=${id} AND id=${entry} AND odstranjen_ob IS NULL`;
        if (!before || Number(before.pieces)!==expected) throw new InventoryError(409,'Vnos se je vmes spremenil. Osveži popis.');
        await tx.$executeRaw`UPDATE fuelme_vnosi_popisa_serij SET kosov=${amount} WHERE inventura_id=${id} AND id=${entry} AND odstranjen_ob IS NULL`;
      });
      return {message:'Količina je shranjena.'};
    } catch (error) { return report(error); }
  },
  remove: async ({ request }) => {
    const form = await request.formData();
    const id = idOf(form.get('id')), entry = idOf(form.get('entry'));
    const expected = asInventoryInt(form.get('expected'),1,inventoryMax);
    if (!id || !entry || expected===null) return fail(400,{message:'Vnos ni veljaven.'});
    try {
      await editInventory(id,async tx => {
        const changed = await tx.$executeRaw`UPDATE fuelme_vnosi_popisa_serij SET odstranjen_ob=CURRENT_TIMESTAMP(3) WHERE inventura_id=${id} AND id=${entry} AND kosov=${expected} AND odstranjen_ob IS NULL`;
        if (changed!==1) throw new InventoryError(409,'Vnos se je vmes spremenil. Osveži popis.');
      });
      return {message:'Vnos je odstranjen.'};
    } catch (error) { return report(error); }
  },
  finish: async ({ request }) => {
    const form = await request.formData();
    const id = idOf(form.get('id'));
    if (!id || form.get('confirmed')!=='yes') return fail(400,{message:'Potrdi, da želiš zaključiti popis.'});
    try {
      await finishInventory(id,str(form.get('stamp'),64)||null);
    } catch (error) { return report(error); }
    redirect(303,`${base}/inventura?popis=${id}`);
  }
};
