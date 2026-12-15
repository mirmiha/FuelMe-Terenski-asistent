<script lang="ts">
  import { base } from '$app/paths';
  import { tick } from 'svelte';
  import AppShell from '$lib/AppShell.svelte';
  let { data } = $props();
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
  function expiry(lot:Product['lots'][number]) {
    if (!lot.expiry) return 'Rok ni znan';
    const [y,m,d]=lot.expiry.split('-');
    if(lot.precision==='MESEC')return m+'/'+y+' (mesec)';
    if(lot.precision==='DAN')return d+'. '+m+'. '+y+' (dan)';
    return 'Rok ni znan';
  }
</script>
<svelte:head><title>Zaloga | FuelMe Terenski center</title></svelte:head>

{#snippet warnings(row:Product)}
  <div class="warnings">
    {#if row.shortage}<span class="low">Pod minimumom · manjka {whole.format(row.shortage)} kos</span>{/if}
    {#if row.alerts.expired}<strong>Pretečeno · {units(String(row.alerts.expired))}</strong>{/if}
    {#if row.alerts.soon}<span>Rok v 30 dneh · {units(String(row.alerts.soon))}</span>{/if}
    {#if row.alerts.unknown}<span>Brez roka · {units(String(row.alerts.unknown))}</span>{/if}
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
    <h3>Po avtomatih</h3>
    <ul class="entries">
      {#each row.machines as machine}
        <li><span>{machine.location && machine.location!==machine.machine ? machine.location+' · ' : ''}{machine.machine}</span><strong>{units(machine.pieces)}</strong></li>
      {/each}
    </ul>
  {/if}
  <h3>Roki po serijah</h3>
  {#if data.lotsUnavailable}
    <p class="muted">Branje rokov trenutno ni uspelo.</p>
  {:else if row.lots.length}
    <ul class="entries">
      {#each row.lots as lot (lot.id+':'+lot.place)}
        <li><div><strong>Serija {lot.id} · {lot.place}</strong><br><span class:expired={lot.status==='expired'}>{expiry(lot)}{lot.status==='expired'?' · pretečeno':lot.status==='soon'?' · rok v 30 dneh':''}</span></div><strong>{units(lot.pieces)}</strong></li>
      {/each}
    </ul>
  {:else}
    <p class="muted">Ni evidentiranih serij na zalogi.</p>
  {/if}
{/snippet}

<AppShell active="stock">
  <main>
    <header class="page-heading"><h1>Zaloga</h1><span>Testna baza FuelMe</span></header>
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
        <option value="low" selected={data.filters.mode==='low'}>Pod minimumom za pripravo</option>
        <option value="positive" selected={data.filters.mode==='positive'}>Na zalogi</option>
        <option value="zero" selected={data.filters.mode==='zero'}>0 kosov</option>
        <option value="unknown" selected={data.filters.mode==='unknown'}>Ni evidentirano</option>
      </select></label>
      <label>Rok v skladišču<select name="rok">
        <option value="">Vsi roki</option>
        <option value="expired" selected={data.filters.expiry==='expired'}>Pretečeno</option>
        <option value="soon" selected={data.filters.expiry==='soon'}>Danes do 30 dni</option>
        <option value="unknown" selected={data.filters.expiry==='unknown'}>Brez roka</option>
      </select></label>
      <div class="filter-actions"><button>Poišči</button>{#if Object.values(data.filters).some(Boolean)}<a class="clear" href={base+'/'}>Počisti</a>{/if}</div>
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
              <th scope="col">Šifra</th><th scope="col">Izdelek</th><th scope="col">Dobavitelj</th>
              <th scope="col">Kategorija</th><th scope="col">Opomba</th><th scope="col" class="num">Min.<br>zaloga</th>
              <th scope="col" class="num">Nabavna<br>cena</th><th scope="col" class="num">Cena v<br>avtomatu</th>
              <th scope="col" class="num">Skladišče</th><th scope="col" class="num">Avtomati</th>
              <th scope="col">Opozorilo</th><th scope="col">Roki</th>
            </tr></thead>
            <tbody>{#each data.products as row (row.id)}
              <tr>
                <td class="code">{row.id}</td><th scope="row">{row.name}</th><td>{row.supplier}</td>
                <td>{row.category}</td><td class="muted note-cell">{row.note ?? '—'}</td><td class="num">{whole.format(row.min)}</td>
                <td class="num">{price(row.buy)}</td><td class="num">{price(row.sell)}</td>
                <td class="num" class:unrecorded={row.warehouse===null}>
                  {data.stockUnavailable?'Ni podatka':units(row.warehouse)}
                  {#if row.usable !== null && row.usable !== row.warehouse}<br><strong>Za pripravo {units(row.usable)}</strong>{/if}
                </td>
                <td class="num" class:unrecorded={row.machineTotal===null}>{data.stockUnavailable?'Ni podatka':units(row.machineTotal)}</td>
                <td>{@render warnings(row)}</td>
                <td><button class="details-button secondary" aria-label={'Podrobnosti '+row.id} onclick={()=>openProduct(row)}>{row.lots.length?'Serije ('+row.lots.length+')':'Odpri'}</button></td>
              </tr>
            {/each}</tbody>
          </table>
        </div>

        <div class="mobile-list">
          {#each data.products as row (row.id)}
            <article class="product panel">
              <h2>{row.name}</h2><span class="code">{row.id}</span>
              <dl class="mobile-stock">
                <div><dt>Skladišče</dt><dd class:unrecorded={row.warehouse===null}>{data.stockUnavailable?'Ni podatka':units(row.warehouse)}</dd></div>
                <div><dt>Avtomati</dt><dd class:unrecorded={row.machineTotal===null}>{data.stockUnavailable?'Ni podatka':units(row.machineTotal)}</dd></div>
                {#if row.usable !== null && row.usable !== row.warehouse}
                  <div><dt>Za pripravo</dt><dd>{units(row.usable)}</dd></div>
                {/if}
              </dl>
              {@render warnings(row)}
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

<style>
  main {width:min(100%,1660px);margin:auto;padding:18px clamp(12px,2.5vw,38px) 42px;min-width:0}
  .page-heading,.results-heading {display:flex;justify-content:space-between;align-items:baseline;gap:10px;flex-wrap:wrap}
  .page-heading {margin-bottom:14px}
  .page-heading span,.muted,.results-heading span,dt {color:#5f564e}
  .panel {border-radius:12px}
  .filters {display:grid;grid-template-columns:minmax(190px,1.4fr) repeat(4,minmax(132px,1fr)) auto;align-items:end;gap:12px;padding:12px 14px}
  .filters label {display:grid;gap:2px;font-size:.94rem;font-weight:700;min-width:0}
  .filters input,.filters select {width:100%;min-height:44px;font-size:1rem}
  .filter-actions {display:flex;gap:10px;align-items:center}
  .clear {font-weight:700;line-height:44px}
  .results-heading {margin:15px 0 7px}
  .results-heading span {font-size:.9rem}
  .table-wrap {overflow:auto;max-height:65vh;scrollbar-color:#a79485 #eee7dd}
  table {border-collapse:separate;border-spacing:0;width:100%;min-width:1040px;font-size:.91rem;line-height:1.25}
  th,td {padding:7px 8px;border-bottom:1px solid #e5dcd2;text-align:left;vertical-align:middle}
  thead th {position:sticky;top:0;z-index:1;background:#1a1714;color:#fff4eb;font-weight:700}
  thead th:first-child {border-top-left-radius:10px}
  thead th:last-child {border-top-right-radius:10px}
  tbody th {width:20%;font-weight:700}
  tbody tr:nth-child(even) {background:#fcf8f2}
  tbody tr:hover,tbody tr:focus-within {background:#f9eee0}
  td.note-cell {max-width:12rem;overflow-wrap:anywhere}
  .num {text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
  .unrecorded {color:#665b50;font-weight:400;font-size:.85rem}
  .code {color:#893708;font-weight:700;font-variant-numeric:tabular-nums}
  .warnings {display:grid;gap:4px;color:#80330d;font-weight:700;font-variant-numeric:tabular-nums}
  .warnings strong,.expired {color:#992510;font-weight:700}
  .warnings .low {color:#80330d}
  .details-button {min-height:34px;padding:3px 10px;white-space:nowrap}
  .mobile-list {display:none}
  .notice {padding:12px 16px}
  dialog {width:min(560px,calc(100% - 26px));max-height:85dvh;padding:20px;border:1px solid #ddd4ca;border-radius:14px;color:#1a1714;box-shadow:0 14px 45px #0c0b0a45}
  dialog::backdrop {background:#0c0b0a9e}
  .dialog-title {display:flex;align-items:start;justify-content:space-between;gap:12px}
  .facts {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px 14px;margin:12px 0}
  .facts .note {grid-column:1/-1;overflow-wrap:anywhere}
  dd {margin:0;font-weight:700}
  h3 {font-size:1rem;margin:15px 0 4px}
  .entries {list-style:none;margin:0;padding:0}
  .entries li {display:flex;justify-content:space-between;align-items:center;gap:7px;border-top:1px solid #e5dcd2;padding:6px 0;overflow-wrap:anywhere}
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
    .product h2 {font-family:Barlow,system-ui,sans-serif;text-transform:none;font-size:1.05rem;line-height:1.23;overflow-wrap:anywhere}
    .mobile-stock {display:grid;grid-template-columns:1fr 1fr;gap:8px;border-block:1px solid #eadfd2;padding:6px 0;margin:6px 0}
    .mobile-stock dt {font-size:.86rem}
    summary {cursor:pointer;min-height:44px;padding:9px 0;color:#823707;font-weight:700}
  }
</style>
