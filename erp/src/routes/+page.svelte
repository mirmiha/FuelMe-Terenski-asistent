<script lang="ts">
  import { base } from '$app/paths';
  import { tick } from 'svelte';
  import AppShell from '$lib/AppShell.svelte';
  import { enhance } from '$app/forms';
  import type { PageProps } from './$types';
  let { data, form }: PageProps = $props();
  let editor: HTMLDialogElement;
  let session = $state(0);
  let saving = $state(false);
  let error = $state('');
  async function edit(row: Product | null) {
    session++;
    selected = row;
    error = '';
    await tick();
    editor.showModal();
  }
  const vegan = (row:Product) => row.vegan === null ? 'Ni podatka' : row.vegan ? 'DA' : 'NE';
  type Product = (typeof data.products)[number];
  let selected = $state<Product | null>(null);
  let dialog: HTMLDialogElement;
  const money=new Intl.NumberFormat('sl-SI',{style:'currency',currency:'EUR',maximumFractionDigits:4});
  const whole=new Intl.NumberFormat('sl-SI');
  const units=(value:string|null) => value===null ? 'Ni evidentirano' : whole.format(BigInt(value))+' kos';
  const price=(value:number|null) => value===null?'—':money.format(value);
  async function openProduct(row:Product) {
    selected=row;
    await tick();
    dialog.showModal();
  }
  const labels = {expired:'Pretečeno',soon:'0–7 dni',month:'8–30 dni',unknown:'Brez roka'};
  function expiry(lot:{expiry:string|null;precision:string|null}) {
    if (!lot.expiry) return 'Rok ni znan';
    const [y,m,d]=lot.expiry.split('-');
    if(lot.precision==='MESEC')return m+'/'+y+' (mesec)';
    if(lot.precision==='DAN')return d+'.'+m+'.'+y;
    return 'Rok ni znan';
  }
</script>
<svelte:head><title>Zaloga | FuelMe Terenski center</title></svelte:head>

{#snippet warnings(row:Product)}
  <div class="warnings">
    {#if row.shortage}<span class="low">Pod minimumom · manjka {whole.format(row.shortage)} kos</span>{/if}
    {#if row.alerts.unknown}<span>Brez roka · {units(String(row.alerts.unknown))}</span>{/if}
  </div>
{/snippet}

{#snippet dates(row:Product)}
  <div class="dates">
    {#each row.dates.slice(0,3) as lot}
      <span class:expired={lot.status==='expired'} class:near={lot.status==='soon'||lot.status==='month'}>
        {expiry(lot)}<br><b>{units(lot.pieces)}</b>
        {#if lot.status!=='later'}<br>{labels[lot.status]}{/if}
      </span>
    {:else}<span>{data.lotsUnavailable?'Ni podatka':'—'}</span>{/each}
    {#if row.dates.length>3}
      <button class="secondary" aria-label={'Dodatni roki za '+row.id+' ('+(row.dates.length-3)+')'} onclick={()=>openProduct(row)}>+{row.dates.length-3}</button>
    {/if}
  </div>
{/snippet}

{#snippet detailsFor(row:Product)}
  <dl class="facts">
    <div><dt>Dobavitelj</dt><dd>{row.supplier}</dd></div>
    <div><dt>Kategorija</dt><dd>{row.category}</dd></div>
    <div><dt>Min. zaloga</dt><dd>{whole.format(row.min)} kos</dd></div>
    <div><dt>Nabavna cena</dt><dd>{price(row.buy)}</dd></div>
    <div><dt>Cena v avtomatu</dt><dd>{price(row.sell)}</dd></div>
    {#if row.note}<div class="note"><dt>Opomba</dt><dd>{row.note}</dd></div>{/if}
  </dl>
  {#if row.machines.length}
    <h3>Knjiženo po avtomatih · neprodana količina ni potrjena</h3>
    <ul class="entries">
      {#each row.machines as machine}
        <li><span>{machine.location && machine.location!==machine.machine ? machine.location+' · ' : ''}{machine.machine}</span><strong>{units(machine.pieces)}</strong></li>
      {/each}
    </ul>
  {/if}
  <h3>Roki po serijah v skladišču</h3>
  {#if data.lotsUnavailable}
    <p class="muted">Branje rokov trenutno ni uspelo.</p>
  {:else if row.lots.some(l=>l.warehouse)}
    <ul class="entries">
      {#each row.lots.filter(l=>l.warehouse) as lot (lot.id+':'+lot.place)}
        <li><div><strong>Serija {lot.id} · {lot.place}</strong><br><span class:expired={lot.status==='expired'}>{expiry(lot)}{lot.precision==='DAN'?' (dan)':''}{lot.status==='expired'?' · pretečeno':lot.status==='soon'?' · rok v 30 dneh':''}</span></div><strong>{units(lot.pieces)}</strong></li>
      {/each}
    </ul>
  {:else}
    <p class="muted">Ni evidentiranih serij na zalogi.</p>
  {/if}
{/snippet}

<AppShell active="stock">
  <main>
    <header class="page-heading"><h1>Zaloga</h1><button onclick={()=>edit(null)}>Dodaj izdelek</button></header>
    {#if form?.saved}<p role="status">Izdelek {form.saved} je shranjen.</p>{/if}
    <form class="filters panel" method="GET" action={base+'/'}>
      <label class="search">Iskanje<input type="search" name="q" value={data.filters.query} maxlength="100" placeholder="Naziv, P-šifra ali črtna koda"></label>
      <label>Kategorija<select name="kategorija">
        <option value="">Vse</option>
        {#each data.categories as value}<option {value} selected={data.filters.category===value}>{value}</option>{/each}
      </select></label>
      <label>Dobavitelj<select name="dobavitelj">
        <option value="">Vsi</option>
        {#each data.suppliers as value}<option {value} selected={data.filters.supplier===value}>{value}</option>{/each}
      </select></label>
      <label>Stanje skladišča<select name="stanje">
        <option value="">Vsa stanja</option>
        <option value="low" selected={data.filters.mode==='low'}>Manj kot 5 kosov</option>
        <option value="positive" selected={data.filters.mode==='positive'}>Na zalogi</option>
        <option value="zero" selected={data.filters.mode==='zero'}>0 kosov</option>
        <option value="unknown" selected={data.filters.mode==='unknown'}>Ni evidentirano</option>
      </select></label>
      <div class="filter-actions"><button name="rok" value={data.filters.expiry}>Poišči</button>{#if Object.values(data.filters).some(Boolean)}<a class="clear" href={base+'/'}>Počisti</a>{/if}</div>
      {#if !data.lotsUnavailable}
        <div class="windows">
          {#each Object.entries(labels) as [key,label]}
            <button class:secondary={data.filters.expiry!==key} aria-pressed={data.filters.expiry===key}
              name="rok" value={data.filters.expiry===key?'':key}>{label} · {data.counts[key as keyof typeof labels]}</button>
          {/each}
        </div>
      {/if}
    </form>

    {#if data.unavailable}
      <p class="notice panel" role="status">Kataloga trenutno ni mogoče prebrati.</p>
    {:else}
      <div class="results-heading">
        <strong role="status">Izdelki · {data.total}</strong>
        {#if !data.stockUnavailable}<span>Za pripravo štejejo samo kosi z veljavnim rokom v skladišču.</span>{/if}
      </div>
      {#if data.stockUnavailable}
        <p class="notice panel" role="status">Branje zaloge trenutno ni uspelo.</p>
      {/if}
      {#if data.lotsUnavailable}
        <p class="notice panel" role="alert">Rokov trenutno ni mogoče preveriti. Osveži stran.</p>
      {:else if !data.total && !data.stockUnavailable}
        <p class="notice panel" role="status">Ni izdelkov, ki ustrezajo iskanju in filtrom.</p>
      {/if}
      {#if data.total}
        <!-- svelte-ignore a11y_no_noninteractive_tabindex (Scrollable inventory table needs keyboard focus) -->
        <div class="table-wrap panel" tabindex="0" role="region" aria-label="Namizni pregled zaloge">
          <table aria-label="Zaloga izdelkov">
            <thead><tr>
              <th scope="col">Izdelek</th><th scope="col">Dobavitelj / kategorija</th>
              <th scope="col" class="num">Skladišče</th><th scope="col">Roki v skladišču</th>
              <th scope="col" class="num">Nabavna</th><th scope="col" class="num">Cena v<br>avtomatu</th>
              <th scope="col">RVC</th><th scope="col">Vegan</th>
            </tr></thead>
            <tbody>{#each data.products as row (row.id)}
              <tr>
                <th scope="row"><button class="name" onclick={()=>openProduct(row)}>{row.name}</button><br>
                  <button class="secondary" onclick={()=>edit(row)}>Uredi {row.id}</button></th>
                <td>{row.supplier}<br><span class="muted">{row.category}</span></td>
                <td class="num" class:unrecorded={row.warehouse===null}>
                  {data.stockUnavailable?'Ni podatka':units(row.warehouse)}
                  {#if row.usable !== null && row.usable !== row.warehouse}<br><strong>Za pripravo {units(row.usable)}</strong>{/if}
                  {@render warnings(row)}
                </td>
                <td>{@render dates(row)}</td>
                <td class="num">{price(row.buy)}</td><td class="num">{price(row.sell)}</td>
                <td class="num">{@render marginValue(row)}</td><td>{vegan(row)}</td>
              </tr>
            {/each}</tbody>
          </table>
        </div>

        <div class="mobile-list">
          {#each data.products as row (row.id)}
            <article class="product panel">
              <h2>{row.name}</h2><button class="secondary" onclick={()=>edit(row)}>Uredi {row.id}</button>
              <p>RVC {@render marginValue(row)} · Vegan {vegan(row)}</p>
              <dl class="mobile-stock">
                <div><dt>Skladišče</dt><dd class:unrecorded={row.warehouse===null}>{data.stockUnavailable?'Ni podatka':units(row.warehouse)}</dd></div>
                {#if row.usable !== null && row.usable !== row.warehouse}
                  <div><dt>Za pripravo</dt><dd>{units(row.usable)}</dd></div>
                {/if}
              </dl>
              {@render warnings(row)}
              {@render dates(row)}
              <details><summary>Podrobnosti <span class="visually-hidden">{row.id}</span></summary>{@render detailsFor(row)}</details>
            </article>
          {/each}
        </div>

      {/if}
    {/if}
  </main>
</AppShell>
<dialog bind:this={dialog} aria-labelledby="product-title">
  {#if selected}
    <header class="dialog-title"><div><span class="code">{selected.id}</span><h2 id="product-title">{selected.name}</h2></div><form method="dialog"><button class="secondary">Zapri</button></form></header>
    {@render detailsFor(selected)}
  {/if}
</dialog>

{#snippet marginValue(row:Product)}
  <strong class:good={row.rvc!==null && row.rvc>=0.55} class:expired={row.rvc!==null && row.rvc<0.55}>{price(row.rvc)}</strong>
{/snippet}
<dialog bind:this={editor} aria-labelledby="edit-title">
  {#key session}
    <form method="POST" action="?/save" use:enhance={({cancel})=>{
      if(saving) return cancel();
      saving=true;
      return async ({result,update})=>{
        saving=false;
        if(result.type==='failure') {error=String(result.data?.error);return;}
        editor.close();
        await update();
      };
    }}>
      <h2 id="edit-title">{selected ? 'Uredi '+selected.id : 'Nov izdelek'}</h2>
      <input type="hidden" name="id" value={selected?.id ?? ''}>
      <div class="facts">
        <label class="note">Naziv<input name="naziv" required maxlength="200" value={selected?.name ?? ''}></label>
        <label>Dobavitelj<input name="dobavitelj" list="suppliers" required maxlength="160" value={selected?.supplier ?? ''}></label>
        <datalist id="suppliers">{#each data.suppliers as value}<option {value}></option>{/each}</datalist>
        <label>Kategorija<input name="kategorija" list="categories" required maxlength="80" value={selected?.category ?? ''}></label>
        <datalist id="categories">{#each data.categories as value}<option {value}></option>{/each}</datalist>
        <label class="note">Opomba<textarea name="opomba" maxlength="4000" value={selected?.note ?? ''}></textarea></label>
        <label>Nabavna cena (€)<input name="nabavna" inputmode="decimal" required={!selected} value={selected?.buy ?? ''}></label>
        <label>Cena v avtomatu (€)<input name="prodajna" inputmode="decimal" required={!selected} value={selected?.sell ?? ''}></label>
        <label>Vegan<select name="vegan" required={!selected}>
          <option value="">{selected?'Ni podatka':'Izberi'}</option>
          <option selected={selected?.vegan===true}>DA</option><option selected={selected?.vegan===false}>NE</option>
        </select></label>
      </div>
      {#if error}<p class="expired" role="alert">{error}</p>{/if}
      <button disabled={saving}>Shrani izdelek</button>
      <button class="secondary" type="button" onclick={()=>editor.close()}>Prekliči</button>
    </form>
  {/key}
</dialog>
<style>
  .dates,.windows {display:flex;align-items:center;gap:12px;flex-wrap:wrap;font-variant-numeric:tabular-nums}
  .windows {grid-column:1/-1;border-top:1px solid #ddd4ca;padding-top:10px}
  .dates span {white-space:nowrap;font-size:.86rem}
  td .dates {flex-wrap:nowrap}
  .near {color:#92400e}
  .name:hover {background:#ffe5cf}
  .name {background:transparent;color:#202832;border:0;text-align:left;padding:0;text-decoration:underline;overflow-wrap:anywhere}
  .good {color:#11643b}
  .facts label {display:grid;min-width:0;font-weight:700}
  .facts :is(input,textarea,select) {min-width:0;width:100%;min-height:44px;font:inherit}
  main {width:min(100%,1660px);margin:auto;padding:18px clamp(12px,2.5vw,38px) 42px;min-width:0}
  .page-heading,.results-heading {display:flex;justify-content:space-between;align-items:baseline;gap:10px;flex-wrap:wrap}
  .page-heading {margin-bottom:14px}
  .muted,.results-heading span,dt {color:#5f564e}
  .panel {border-radius:4px}
  .filters {display:grid;grid-template-columns:minmax(190px,1.4fr) repeat(3,minmax(132px,1fr)) auto;align-items:end;gap:12px;padding:12px 14px}
  .filters label {display:grid;gap:2px;font-size:.94rem;font-weight:700;min-width:0}
  .filters input,.filters select {width:100%;min-height:44px;font-size:1rem}
  .filter-actions {display:flex;gap:10px;align-items:center}
  .clear {font-weight:700;line-height:44px}
  .results-heading {margin:15px 0 7px}
  .results-heading span {font-size:.9rem}
  .table-wrap {overflow:auto;max-height:65vh;scrollbar-color:#a79485 #eee7dd}
  table {border-collapse:separate;border-spacing:0;width:100%;min-width:1040px;font-size:.91rem;line-height:1.25}
  th,td {padding:7px 8px;border-bottom:1px solid #e1e6eb;text-align:left;vertical-align:middle}
  thead th {position:sticky;top:0;z-index:1;background:#202832;color:#fff4eb;font-weight:700}
  thead th:first-child {border-top-left-radius:4px}
  thead th:last-child {border-top-right-radius:4px}
  tbody th {width:20%;font-weight:700}
  tbody tr:nth-child(even) {background:#f8fafb}
  tbody tr:hover,tbody tr:focus-within {background:#f0f3f5}
  .num {text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
  .unrecorded {color:#665b50;font-weight:400;font-size:.85rem}
  .code {color:#893708;font-weight:700;font-variant-numeric:tabular-nums}
  .warnings {white-space:normal;display:grid;gap:4px;color:#80330d;font-weight:700;font-variant-numeric:tabular-nums}
  .expired {color:#992510;font-weight:700}
  .warnings .low {color:#80330d}
  .mobile-list {display:none}
  .notice {padding:12px 16px}
  dialog {width:min(560px,calc(100% - 26px));max-height:85dvh;padding:20px;border:1px solid #ddd4ca;border-radius:4px;color:#202832;box-shadow:0 14px 45px #0c0b0a45}
  dialog::backdrop {background:#0c0b0a9e}
  .dialog-title {display:flex;align-items:start;justify-content:space-between;gap:12px}
  .facts {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px 14px;margin:12px 0}
  .facts .note {grid-column:1/-1;overflow-wrap:anywhere}
  dd {margin:0;font-weight:700}
  h3 {font-size:1rem;margin:15px 0 4px}
  .entries {list-style:none;margin:0;padding:0}
  .entries li {display:flex;justify-content:space-between;align-items:center;gap:7px;border-top:1px solid #e1e6eb;padding:6px 0;overflow-wrap:anywhere}
  .entries li > strong {flex:none}
  .visually-hidden {position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
  @media(max-width:1130px) {
    .filters {grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
    .filters .search {grid-column:1/-1}
    .filters select {min-width:0}
    .filter-actions {grid-column:1/-1}
    .filter-actions button {flex:1}
    .table-wrap {display:none}
    .mobile-list {display:grid;gap:9px}
    .product {padding:11px 13px;min-width:0}
    .product h2 {font-family:inherit;text-transform:none;font-size:1.05rem;line-height:1.23;overflow-wrap:anywhere}
    .mobile-stock {display:grid;grid-template-columns:1fr 1fr;gap:8px;border-block:1px solid #eadfd2;padding:6px 0;margin:6px 0}
    .mobile-stock dt {font-size:.86rem}
    summary {cursor:pointer;min-height:44px;padding:9px 0;color:#823707;font-weight:700}
  }
</style>
