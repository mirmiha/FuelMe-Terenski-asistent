<script lang="ts">
  import { base } from '$app/paths';
  import AppShell from '$lib/AppShell.svelte';
  import { pickDate, pickStatus } from '$lib/pick-labels';
  import type { PageProps } from './$types';

  let { data }: PageProps = $props();
  const detail = $derived(data.overview?.detail);
  const path = base + '/pickliste';
</script>

<svelte:head><title>Pickliste · FuelMe</title></svelte:head>
<AppShell active="pick">
  <main>
    <h1>Pickliste</h1>
    <p>Pickliste urejaš v zavihku <a href={base+'/polnjenje'}>Polnjenje</a>.</p>
    {#if !data.overview}
      <p role="alert">Picklist trenutno ni mogoče prikazati. Poskusi znova.</p>
    {:else}
      {#if data.missing}<p role="alert">Izbrana picklista ne obstaja.</p>{/if}
      {#each data.overview.machines as machine (machine.id)}
        <section class="panel" aria-labelledby={'machine-'+machine.id}>
          <h2 id={'machine-'+machine.id}>
            {machine.name}
            {#if machine.code !== machine.name}<small>{machine.code}</small>{/if}
          </h2>
          {#each machine.docs as doc (doc.id)}
            {@const open = detail?.doc.id === doc.id}
            <a class="document" id={'pick-'+doc.id} aria-expanded={open}
              href={path+(open ? '' : '?picklista='+doc.id)+'#pick-'+doc.id}>
              <strong>{doc.name} <span>#{doc.id}</span></strong>
              <time datetime={doc.day}>{pickDate(doc.day)}</time>
              <span class="status">{pickStatus[doc.status]}</span>
              <span class="toggle" aria-hidden="true">{open ? '−' : '+'}</span>
            </a>
            {#if open && detail}
              <div class="detail">
                {#each detail.lines as line (line.id)}
                  <div class="item">
                    <div><strong>{line.label} · {line.name}</strong> <span>{line.product}</span></div>
                    <div>Načrt {line.planned}&nbsp;kos
                      {#if line.loaded !== null} · dodano {line.loaded}&nbsp;kos{/if}
                      {#if line.returned !== null} · vrnjeno {line.returned}&nbsp;kos{/if}
                    </div>
                  </div>
                {/each}
                {#each detail.pending as scan (scan.code)}
                  <div class="item">
                    <div><strong>{scan.name ?? 'Neznan EAN'}</strong> <span>{scan.code}</span></div>
                    <div>Nerazporejeno {scan.qty} kos</div>
                  </div>
                {/each}
                {#if !detail.lines.length && !detail.pending.length}
                  <p>Picklista je prazna.</p>
                {:else}
                  <strong class="total">Skupaj na picklisti · {detail.lines.reduce((sum,l)=>sum+l.planned,0)
                    + detail.pending.reduce((sum,s)=>sum+s.qty,0)} kos</strong>
                {/if}
              </div>
            {/if}
          {:else}
            <p>Ta avtomat še nima picklist.</p>
          {/each}
        </section>
      {:else}
        <p>Ni evidentiranih avtomatov.</p>
      {/each}
    {/if}
  </main>
</AppShell>

<style>
  main {max-width:1150px;margin:auto;padding:25px clamp(12px,4vw,48px) 60px;overflow-wrap:anywhere}
  p {color:#5f564e;margin:.6rem 0 1rem}
  .panel {padding:0 clamp(14px,3vw,26px) 6px;margin-top:16px}
  h2 {display:flex;align-items:baseline;gap:12px;flex-wrap:wrap;padding:20px 0 16px}
  small,.document strong span,.item span {color:#67594f;font:500 .94rem/1.3 Barlow,system-ui,sans-serif}
  .document {display:grid;grid-template-columns:minmax(0,1fr) 8rem 9rem 24px;align-items:center;
    gap:10px;padding:14px 0;border-top:1px solid #e6ddd4;color:inherit;text-decoration:none;scroll-margin-top:12px}
  .document:hover strong,.document[aria-expanded=true] strong,.toggle {color:#973b08}
  .toggle {font-size:1.55rem;text-align:center;line-height:1}
  time,.item {font-variant-numeric:tabular-nums}
  .status {justify-self:start;border-radius:999px;padding:3px 10px;background:#f8dfcf;color:#712f0b;font-size:.9rem;font-weight:700}
  .detail {padding:6px 16px;background:#faf6f1;border-radius:10px;margin-bottom:10px}
  .item {display:flex;gap:6px 14px;justify-content:space-between;flex-wrap:wrap;padding:10px 0;border-bottom:1px solid #e6ddd4}
  .total {display:block;text-align:right;padding:10px 0}
  @media(max-width:650px) {
    .document {grid-template-columns:minmax(0,1fr) auto 22px;gap:6px}
    .document strong {grid-column:1/3}
    .toggle {grid-column:3;grid-row:1/3}
    .item {display:grid}
  }
</style>
