<script lang="ts">
  import { base } from '$app/paths';
  import PickLocations from '$lib/PickLocations.svelte';
  import AppShell from '$lib/AppShell.svelte';
  import { tick } from 'svelte';
  import { deserialize, enhance } from '$app/forms';
  import { scanQueue } from '$lib/pick-queue';
  import { autoScan } from '$lib/auto-scan';
  import { pickStatus as status, pickDate as date } from '$lib/pick-labels';
  import { expiryDay, expiryStatus } from '$lib/expiry';
  import { afterNavigate, beforeNavigate, invalidateAll } from '$app/navigation';
  import type { PageProps } from './$types';
  import type { SubmitFunction } from '@sveltejs/kit';
  let { data, form }: PageProps = $props();
  let saving = $state(false);
  let editing = $state<{ id:number; value:string } | null>(null);
  let scanner = $state<HTMLInputElement>();
  let waiting = $state(0);
  let feedback = $state('');
  let scanError = $state('');
  let halted = $state(false);
  const busy = $derived(saving || waiting > 0 || halted);
  beforeNavigate(({cancel})=>{ if (waiting) cancel(); });
  const enqueue = scanQueue(async (code,stamp)=>{
    const v = data.view!;
    const machine = v.active!.id, doc = v.doc!.id;
    const response = await fetch(action('scan',machine,doc), {
      method:'POST', headers:{accept:'application/json','x-sveltekit-action':'true'},
      body:new URLSearchParams({machine:String(machine),doc:String(doc),code,stamp})
    });
    const result = deserialize(await response.text());
    if (result.type==='failure' && result.status===409) {
      scanError += ` ${code} · ${result.data?.message}`;
      return stamp;
    }
    if (result.type!=='success' || typeof result.data?.stamp!=='string') throw new Error();
    feedback = String(result.data.message);
    return result.data.stamp;
  }, invalidateAll);
  const scan: SubmitFunction = async ({cancel,formData})=>{
    cancel();
    const code = String(formData.get('code') ?? '').trim();
    const stamp = data.view?.scanStamp;
    if (!code || !stamp || saving || editing || halted) return;
    if (scanner) { scanner.value=''; scanner.focus(); }
    waiting++;
    try { await enqueue(code,stamp); }
    catch (error) {
      halted = true;
      scanError += error instanceof Error ? error.message : 'Preveri zapis skena.';
    } finally { waiting--; }
  };
  afterNavigate(() => {
    editing = null;
    feedback = scanError = '';
    halted = false;
    scanner?.focus();
  });
  const submit: SubmitFunction = ({ cancel }) => {
    if (busy) { cancel(); return; }
    saving = true;
    return async ({ update }) => {
      try { await update(); }
      finally {
        saving = false;
        await tick();
        scanner?.focus();
      }
    };
  };
  const plan = $derived(data.view?.plan);
  const blocked = $derived(plan?.allocations.some(item => item.missing || item.invalid));

  const movements: Record<string,string> = {PRIPRAVA:'Priprava',POLNITEV:'Polnjenje',VRACILO:'Vračilo'};
  const path = (m:number,d?:number) => base+'/polnjenje?avtomat='+m+(d?'&picklista='+d:'');
  const action = (name:string,machine:number,doc?:number) =>
    '?/'+name+'&avtomat='+machine+(doc?'&picklista='+doc:'');
  function expiryLabel(lot: { expiry:string|null; precision:string|null }) {
    if (!lot.expiry) return 'brez roka';
    if (lot.precision === 'MESEC') return 'rok ' + lot.expiry.slice(0,7).split('-').reverse().join('/');
    return 'rok ' + date(lot.expiry);
  }
</script>
<svelte:head><title>Polnjenje · FuelMe</title></svelte:head>
<AppShell active="fill">
    <main>
      <h1>Polnjenje</h1>
      {#if form?.message && !form.recorded}<p class="notice" role="alert">{form.message} <a href={path(data.view?.active?.id ?? 0,data.view?.doc?.id)} data-sveltekit-reload>Osveži</a></p>{/if}
      {#if !data.view}
        <p class="notice" role="status">Branje testne baze ni uspelo.</p>
      {:else if data.view.active}
        {@const v = data.view}
        {@const m = data.view.active}
        <PickLocations machines={v.machines} active={m} route="polnjenje">
        <details class="stage">
          <summary>Stanje spiral ({v.slots.length})</summary>
          <div class="slots">{#each v.slots as slot (slot.id)}
            <div><strong>{slot.label} · {slot.qty}/{slot.capacity}</strong><span>{slot.name}</span></div>
          {:else}<p class="empty-slots">Razporeditev spiral še ni vnesena.</p>{/each}</div>
        </details>
        {#if !v.doc}
          <section class="panel">
            <h2>Nova picklista</h2>
            <form method="POST" action={action('create',m.id)} class="fields" use:enhance={submit}>
              <input type="hidden" name="machine" value={m.id}>
              <input type="hidden" name="key" value={data.requestKey}>
              <label>Ime pickliste<input name="name" maxlength="80" placeholder={'Picklista '+m.id}></label>
              <label>Datum<input type="date" name="day" required value={data.today}></label>
              <button disabled={saving}>Grem polnit</button>
            </form>
            <p class="muted">Odpri prazen osnutek za {m.code} in skeniraj izdelke.</p>
          </section>
        {/if}
        {#if v.doc}
          {@const d = v.doc}
          {@const remainder = v.lines.reduce((n,l)=>n+(l.loaded===null?0:l.planned-l.loaded-(l.returned??0)),0)}
          <section class="panel" aria-labelledby="document">
            <div class="heading"><div><h2 id="document">{d.name}</h2><p class="muted">{m.code} · {date(d.day)}</p></div><span class="chip">{status[d.status]}</span></div>
            {#if plan}
              {#key d.id}
              <form class="fields" method="POST" action={action('scan',m.id,d.id)} use:enhance={scan}>
                <input type="hidden" name="machine" value={m.id}>
                <input type="hidden" name="doc" value={d.id}>
                <input type="hidden" name="stamp" value={v.scanStamp}>
                <label class="scan">Skeniraj EAN ali P-šifro
                  <input name="code" bind:this={scanner} use:autoScan required maxlength="128" autocomplete="off" autocapitalize="off" spellcheck="false"
                    placeholder="Čakam na sken…" readonly={saving || halted || editing !== null}>
                </label>
                <button disabled={saving || halted || editing !== null}>Dodaj 1 kos</button>
              </form>
              {/key}
              <p role="status">{feedback || (form?.recorded ? form.message : 'Vsak sken samodejno doda 1 kos. Ročni vnos potrdi z Enter.')} {waiting ? 'Shranjujem…' : ''}</p>
              {#if scanError}<p class="notice" role="alert">{scanError} <a href={path(m.id,d.id)} data-sveltekit-reload>Osveži</a></p>{/if}
              <h3>Skupaj na picklisti · {v.lines.reduce((n,l)=>n+l.planned,0)+v.pending.reduce((n,p)=>n+p.qty,0)} kos</h3>
              {#each v.pending as p (p.code)}
                <article class="line">
                  <strong>{p.name ?? 'Neznan EAN'} · {p.code} · {p.qty} kos</strong>
                  <form method="POST" class="fields" action={action('resolve',m.id,d.id)} use:enhance={submit}>
                    <input type="hidden" name="machine" value={m.id}>
                    <input type="hidden" name="doc" value={d.id}>
                    <input type="hidden" name="stamp" value={v.scanStamp}>
                    <input type="hidden" name="pending" value={p.code}>
                    {#if !p.product}
                      <label>Izdelek za ta EAN na vseh picklistah
                        <select name="product" required>
                          <option value="">Izberi izdelek</option>
                          {#each v.catalog as item}<option value={item.id}>{item.id} · {item.naziv}</option>{/each}
                        </select>
                      </label>
                      <button disabled={busy || !!editing}>Poveži EAN</button>
                    {:else if v.slots.some(s=>s.active && s.product===p.product)}
                      <button disabled={busy || !!editing}>Razporedi v spirale</button>
                    {:else}
                      <span class="warning">Pred pripravo nastavi spiralo za {p.product}.</span>
                    {/if}
                    <button class="secondary" formaction={action('remove',m.id,d.id)} formnovalidate disabled={busy || !!editing}>Odstrani 1 kos</button>
                  </form>
                </article>
              {/each}
              {#if v.lines.length}
                <h3>Priprava po serijah · {v.lines.reduce((sum,line)=>sum+line.planned,0)} kos</h3>
                <p class="muted">Najprej vzemi serije z najbližjim veljavnim rokom. Za odstranitev postavke shrani 0 kosov.</p>
              {/if}
            {:else}
              <p class="muted">Za polnjenje odprtih {v.lines.filter(l=>l.loaded===null).length} od {v.lines.length} · za vračilo {remainder} kos</p>
            {/if}
            {#each v.lines as line, index (line.id)}
              {@const allocation = plan?.allocations[index]}
              <article class="line" class:draft={!!allocation}>
                <div class="heading"><div><strong>{line.label} · {line.name}</strong><p class="muted">{line.product} · načrt {line.planned} kos</p></div>
                  {#if line.loaded!==null}<span class="chip">{line.loaded===0?'Brez dodajanja':line.loaded<line.planned?'Delno napolnjeno':'Napolnjeno'}</span>{/if}
                </div>
                {#if allocation}
                  <div class="allocation">
                    <div>
                      {#each allocation.batches as lot}
                        <div class="batch">
                          <strong>{lot.qty} kos</strong>
                          <span>Serija {lot.id} · {expiryLabel(lot)}</span>
                        </div>
                      {/each}
                      {#if allocation.invalid}<strong class="warning">Preveri nastavitve spirale.</strong>
                      {:else if allocation.missing}<strong class="warning">Manjka {allocation.missing} kos z veljavnim rokom.</strong>{/if}
                    </div>
                    <form class="row-actions" method="POST" action={action('adjust',m.id,d.id)} use:enhance={submit}>
                      <input type="hidden" name="machine" value={m.id}>
                      <input type="hidden" name="doc" value={d.id}>
                      <input type="hidden" name="line" value={line.id}>
                      <input type="hidden" name="expected" value={line.planned}>
                      <input aria-label={'Načrt za spiralo '+line.label} name="planned" type="number" min="0" max={line.capacity}
                        value={editing?.id === line.id ? editing.value : line.planned} required inputmode="numeric"
                        disabled={busy || (editing !== null && editing.id !== line.id)}
                        oninput={({currentTarget}) => editing = currentTarget.valueAsNumber === line.planned
                          ? null : { id:line.id, value:currentTarget.value }}>
                      <button class="secondary" disabled={busy || (editing !== null && editing.id !== line.id)}>Shrani</button>
                    </form>
                  </div>
                {:else}
                  {#each v.staged.filter(lot => lot.stage === line.stage) as lot}
                    {@const state = expiryStatus(expiryDay(lot.expiry,lot.precision),data.today)}
                    <div class="batch" class:warning={state==='expired' || state==='unknown'}>
                      <strong>{lot.qty} kos</strong><span>Serija {lot.id} · {expiryLabel(lot)}{state==='expired'?' · pretečeno':''}</span>
                    </div>
                  {/each}
                {/if}
                {#if d.status==='POLNJENJE' && line.loaded===null}
                  {@const prepared = v.staged.filter(l=>l.stage===line.stage)}
                  <form method="POST" action={action('fill',m.id,d.id)} use:enhance={submit} class="fields">
                    <input type="hidden" name="machine" value={m.id}><input type="hidden" name="doc" value={d.id}><input type="hidden" name="line" value={line.id}>
                    <label>Prešteti ostanek<input name="counted" type="number" min="0" max={line.capacity} step="1" required inputmode="numeric"></label>
                    <input type="hidden" name="batches" value="1">
                    {#each prepared as lot}
                      {#if (expiryDay(lot.expiry,lot.precision) ?? '')>=data.today}
                        {@const more = v.alternatives.find(l=>l.id===lot.id)?.qty ?? 0}
                        <label>Naloženo · {expiryLabel(lot)} · serija {lot.id}
                          <input name={'lot:'+lot.id} type="number" min="0" max={Math.min(line.planned,lot.qty+more)} value={lot.qty} required inputmode="numeric">
                        </label>
                      {/if}
                    {/each}
                    <details class="other">
                      <summary>Popravi serijo iz skladišča</summary>
                      <p>Zmanjšaj količino pripravljene serije in vpiši dejansko naložene kose. Zamenjani kosi se knjižijo nazaj v skladišče.</p>
                      {#each v.alternatives.filter(l=>l.product===line.product && !prepared.some(p=>p.id===l.id)) as lot}
                        <label>{expiryLabel(lot)} · serija {lot.id} · na voljo {lot.qty}
                          <input name={'lot:'+lot.id} type="number" min="0" max={Math.min(line.planned,lot.qty)} value="0" required inputmode="numeric">
                        </label>
                      {:else}<p>Ni drugih veljavnih serij.</p>{/each}
                    </details>
                    <button>Potrdi polnjenje {line.label}</button>
                  </form>
                  <p class="muted">Z vnosom 0 zaključiš postavko brez dodajanja. Preostanek ostane pripravljen do potrditve vračila.</p>
                {:else if line.loaded!==null}
                  <p>Prešteto {line.counted} · dodano {line.loaded} · vrnjeno {line.returned??0} · za vračilo {line.planned-line.loaded-(line.returned??0)}</p>
                {/if}
              </article>
            {/each}
            {#if plan && v.lines.length}
              <p class="hint">Potrditev zaklene načrt in pripravljene kose umakne iz razpoložljive zaloge.</p>
              <form method="POST" action={action('prepare',m.id,d.id)} use:enhance={submit}>
                <input type="hidden" name="machine" value={m.id}><input type="hidden" name="doc" value={d.id}><input type="hidden" name="stamp" value={plan.stamp}>
                <button disabled={blocked || busy || editing !== null || v.pending.length>0}>Potrdi pripravo</button>
                {#if editing !== null}<p class="warning">Najprej shrani spremenjeno količino.</p>
                {:else if blocked}<p class="warning">Pred potrditvijo uskladi označene postavke.</p>{/if}
              </form>
            {:else if d.status==='PRIPRAVLJENO' || d.status==='VRACILO'}
              <form method="POST" action={action(d.status==='PRIPRAVLJENO'?'start':'return',m.id,d.id)} use:enhance={submit}>
                <input type="hidden" name="machine" value={m.id}><input type="hidden" name="doc" value={d.id}>
                <button>{d.status==='PRIPRAVLJENO'?'Odpri za polnjenje':'Potrdi vračilo v skladišče ('+remainder+' kos)'}</button>
              </form>
            {/if}
          </section>
        {/if}
        <section class="panel">
          <h2>Pickliste za {m.code}</h2>
          {#each v.docs as doc (doc.id)}
            <div class="line heading"><div><strong>{doc.name}</strong><p class="muted">{date(doc.day)}</p></div>
              <div class="row-actions"><span class="chip">{status[doc.status]}</span><a class="button secondary" aria-label={'Odpri '+doc.name} href={path(m.id,doc.id)+'#document'}>Odpri picklisto</a></div>
            </div>
          {:else}<p class="muted">Ta avtomat še nima picklist.</p>{/each}
          {#if v.doc}<a class="button secondary" href={path(m.id)}>Nova picklista</a>{/if}
        </section>
        <section class="panel">
          <h2>Dnevnik premikov · {m.code}</h2>
          <p>Tu so zadnji potrjeni premiki picklist. <a href={base+'/premiki?avtomat='+encodeURIComponent(m.code)}>Poglej zgodovino iz Excela za ta avtomat</a> · <a href={base+'/premiki'}>Vsi dogodki iz Excela</a></p>
          {#each v.history as item (item.key)}
            <div class="line heading"><div><strong>{movements[item.type]} · {item.product}</strong><p class="muted">{item.source} → {item.destination} · {item.at}</p></div><strong>{item.qty} kos</strong></div>
          {:else}<p class="muted">Za ta avtomat še ni potrjenih premikov picklist v ERP.</p>{/each}
        </section>
        </PickLocations>
      {:else}
        <p class="notice">V testni bazi ni avtomatov.</p>
      {/if}
    </main>
</AppShell>
<style>
  main {max-width:1660px;margin:auto;padding:22px clamp(12px,3vw,38px) 60px}
  .row-actions {display:flex;flex-wrap:wrap;gap:8px;align-items:center}
  .stage {margin-top:12px;background:#283440;border-radius:4px;padding:4px 18px;color:#f7f5f2}
  summary {cursor:pointer;font-weight:700;padding:11px 0}
  .stage summary:focus-visible {outline-color:#ffab76}
  .stage .slots {margin:6px 0 14px}
  .allocation {display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}
  .other {flex-basis:100%}
  .other summary {cursor:pointer;padding:10px 0;font-weight:700}
  .fields label.scan {flex:2 1 240px}
  .batch {display:flex;align-items:baseline;gap:10px;flex-wrap:wrap;font-variant-numeric:tabular-nums}
  .batch strong {min-width:4rem;font-size:1.12rem}
  .warning {color:#94250f}
  h3 {margin:1rem 0 0}
  .row-actions input {width:5rem;min-height:44px}
  button:disabled {opacity:.55;cursor:not-allowed}
  .slots {display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}
  .slots div {min-width:0;display:grid;gap:4px;padding:9px;border-radius:4px;border:1px solid #526172;background:#344454}
  .empty-slots {grid-column:1/-1}
  .slots span {font-size:.86rem;color:#edf1f5;overflow-wrap:anywhere}
  .panel {padding:clamp(16px,3vw,26px);margin-top:16px}
  @media(min-width:950px) {
    .draft {display:grid;grid-template-columns: minmax(0,1fr) minmax(0,2fr);gap:14px;align-items:center}
  }
  .heading {display:flex;justify-content:space-between;gap:10px;align-items:center;flex-wrap:wrap;overflow-wrap:anywhere}
  .line {border-top:1px solid #d6dde4;padding:13px 0;margin-top:8px}
  .fields {display:flex;align-items:end;flex-wrap:wrap;gap:10px;margin:14px 0}
  .fields label {flex:1 1 155px;min-width:0;display:grid;gap:4px;font-weight:700}
  .fields input {width:100%;min-height:44px}
  .fields select {min-width:0;width:100%;min-height:44px;font:inherit}
  .chip {border-radius:4px;padding:3px 10px;background:#f8dfcf;color:#712f0b;font-size:.9rem;font-weight:700}
  .muted,.hint {color:#526172}
  p {margin:.25rem 0 .5rem}
  .notice {padding:10px 14px;background:#fdf1e8;border:1px solid #d4a889;border-radius:4px;margin-top:12px}
  @media(max-width:820px) {
    .slots {grid-template-columns:repeat(2,minmax(0,1fr))}
  }
  @media(max-width:480px) {
    .fields {display:grid;grid-template-columns:minmax(0,1fr)}
    .fields button {justify-self:start}
    .row-actions .button {padding-inline:12px}
  }
</style>
