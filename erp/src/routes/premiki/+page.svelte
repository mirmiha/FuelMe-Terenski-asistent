<script lang="ts">
  import AppShell from '$lib/AppShell.svelte';
  import { base } from '$app/paths';
  import type { PageData } from './$types';
  let {data}:{data:PageData}=$props();
  const f=$derived(data.filters);
  const result=$derived(data.result);
  const path=base+'/premiki';
  const reset=$derived(f.erp ? path+'?vir=erp' : path);
  const label=(s:string)=>({VRACILO:'Vračilo',POLNITEV:'Polnitev',PRIPRAVA:'Priprava'} as Record<string,string>)[s]
    ?? s.slice(0,1)+s.slice(1).toLowerCase().replaceAll('_',' ');
  function link(page:number){
    return path+'?'+new URLSearchParams({vir:f.erp?'erp':'excel',q:f.query,avtomat:f.machine,
      tip:f.kind,od:f.from,do:f.to,stran:String(page)});
  }
</script>
<svelte:head><title>Premiki | FuelMe ERP</title></svelte:head>
<AppShell active="history">
  <main>
    <h1>Premiki</h1>
    <nav aria-label="Vir premikov">
      <a href={path} aria-current={!f.erp?'page':undefined}>Zgodovina iz Excela</a>
      <a href={path+'?vir=erp'} aria-current={f.erp?'page':undefined}>Knjiženo v ERP</a>
    </nav>
    <p>{f.erp ? 'Količina prikazuje število kosov, prenesenih v smeri puščice.' :
      'Nabave povečajo zalogo, prodaja in odpisi jo zmanjšajo. Uvožena zgodovina ne spreminja knjižene zaloge ERP.'}</p>
    {#key f}
      <form method="GET" action={path}>
        <input type="hidden" name="vir" value={f.erp?'erp':'excel'}>
        <label>Izdelek<input type="search" name="q" value={f.query} placeholder="Naziv ali šifra" maxlength="100"></label>
        <label>Avtomat<select name="avtomat">
          <option value="">Vsi</option>
          {#each new Set([...(result?.machines??[]),...(f.machine?[f.machine]:[])]) as m}
            <option value={m} selected={m===f.machine}>{m}</option>
          {/each}
        </select></label>
        <label>Vrsta<select name="tip">
          <option value="">Vse</option>
          {#each new Set([...(result?.kinds??[]),...(f.kind?[f.kind]:[])]) as k}
            <option value={k} selected={k===f.kind}>{label(k)}</option>
          {/each}
        </select></label>
        <label>Od<input type="date" name="od" value={f.from}></label>
        <label>Do<input type="date" name="do" value={f.to}></label>
        <button>Filtriraj</button><a href={reset}>Počisti</a>
      </form>
    {/key}
    {#if data.error}
      <p role="alert">{data.error}</p>
    {:else if result}
      <div class="summary">
        <strong>Število premikov {result.total.toLocaleString('sl-SI')}</strong>
        <span>Stran {result.page} od {result.pages}</span>
      </div>
      {#if result.rows.length}
        <div class="panel">
          <table>
            <thead><tr><th>Datum</th><th>Izdelek</th><th>Vrsta</th><th>Avtomat</th><th>{f.erp?'Od → do':'List · vrstica'}</th><th>Kosi</th></tr></thead>
            <tbody>
              {#each result.rows as row}
                <tr>
                  <td>{row.dayText}</td>
                  <td><strong>{row.title || 'Brez naziva'}</strong><small>{row.sku || 'Brez šifre'}{row.review?' · Preveri šifro in naziv':''}</small></td>
                  <td>{label(row.kind)}</td><td>{row.machine || '—'}</td><td>{row.origin}</td>
                  <td class:positive={!f.erp && row.qty>0}>{!f.erp && row.qty>0?'+':''}{row.qty}</td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
        <footer>
          {#if result.page>1}<a class="button secondary" href={link(result.page-1)}>← Prejšnja</a>{/if}
          {#if result.page<result.pages}<a class="button" href={link(result.page+1)}>Naslednja →</a>{/if}
        </footer>
      {:else}
        <p>Za izbrane pogoje ni premikov. <a href={reset}>Počisti filtre</a></p>
      {/if}
    {/if}
  </main>
</AppShell>
<style>
  main{max-width:1460px;margin:auto;padding:2rem clamp(12px,3vw,38px)}
  nav,form,footer,.summary{display:flex;align-items:center;gap:1rem;flex-wrap:wrap;margin:1.3rem 0}
  nav{border-bottom:1px solid #d5c9bb}
  nav a{padding:.6rem 0;text-decoration:none;color:#64574e;font-weight:700}
  nav a[aria-current]{color:#1a1714;box-shadow:0 3px #e8621a}
  form{align-items:flex-end;gap:.7rem}
  form a{padding:.6rem}
  label{display:grid;gap:.25rem;font-weight:600;flex:1 1 145px;min-width:0}
  label:first-of-type{flex-basis:220px}
  input,select{min-width:0;width:100%;height:46px;font-weight:400}
  .summary{justify-content:space-between;margin-bottom:.6rem}
  .panel{overflow:auto}
  table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}
  th,td{text-align:left;padding:.8rem 1rem}
  th{background:#211c18;color:white}
  td{border-top:1px solid #eee6de}
  tr:hover{background:#fff8f1}
  small{display:block;color:#65584e}
  td:last-child,th:last-child{text-align:right;font-weight:700}
  .positive{color:#17643e}
  footer{justify-content:flex-end}
  @media(max-width:680px){
    nav{gap:.7rem;font-size:.95rem}
    thead{position:absolute;clip-path:inset(50%);width:1px;height:1px;overflow:hidden}
    table,tbody{display:block}
    tr{display:grid;grid-template-columns:1fr auto;gap:.25rem;padding:1rem;border-bottom:1px solid #ddd4ca}
    td{padding:0;border:none;font-size:.9rem;overflow-wrap:anywhere}
    td:nth-child(2){grid-area:1/1/2/2;font-size:1rem}
    td:last-child{grid-area:1/2/2/3;font-size:1.2rem}
    td:last-child::after{content:' kos';font-size:.85rem}
    td:nth-child(3),td:nth-child(5){text-align:right}
  }
</style>
