<script lang="ts">
  import { base } from '$app/paths';
  import PickLocations from '$lib/PickLocations.svelte';
  import AppShell from '$lib/AppShell.svelte';
  import { pickDate, pickStatus } from '$lib/pick-labels';
  import { page } from '$app/state';
  import type { PageProps } from './$types';

  let { data }: PageProps = $props();
  const detail = $derived(data.overview?.detail);
  const machines = $derived(data.overview?.machines ?? []);
  const selected = $derived(detail?.doc.machine ?? Number(page.url.searchParams.get('avtomat')));
  const machine = $derived(machines.find(m => m.id === selected) ?? machines[0]);
  const path = base + '/pickliste';
</script>

<svelte:head><title>Pickliste · FuelMe</title></svelte:head>
<AppShell active="pick">
  <main>
    <h1>Pickliste</h1>
    {#if !data.overview}
      <p role="alert">Picklist trenutno ni mogoče prikazati. Poskusi znova.</p>
    {:else}
      {#if data.missing}<p role="alert">Izbrana picklista ne obstaja.</p>{/if}
      {#if machine}
        <PickLocations {machines} active={machine} route="pickliste">
        <section class="panel" aria-labelledby={'machine-'+machine.id}>
          <h3>Pickliste <span>({machine.docs.length})</span></h3>
          {#each machine.docs as doc (doc.id)}
            {@const open = detail?.doc.id === doc.id}
            <a class="document" id={'pick-'+doc.id} aria-expanded={open}
              href={path+(open ? '?avtomat='+machine.id : '?picklista='+doc.id)+'#pick-'+doc.id}>
              <strong>{doc.name} <span>#{doc.id}</span></strong>
              <time datetime={doc.day}>{pickDate(doc.day)}</time>
              <span class="status" class:closed={doc.status === 'ZAKLJUCENO'}>{pickStatus[doc.status]}</span>
              <span class="toggle" aria-hidden="true">{open ? '−' : '+'}</span>
            </a>
            {#if open && detail}
              <div class="detail">
                <a class="edit" href={base+'/polnjenje?avtomat='+machine.id+'&picklista='+doc.id}>Odpri v Polnjenju</a>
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
        </PickLocations>
      {:else}
        <p>Ni evidentiranih avtomatov.</p>
      {/if}
    {/if}
  </main>
</AppShell>

<style>
  main {max-width:1660px;margin:auto;padding:22px clamp(12px,3vw,38px) 60px;overflow-wrap:anywhere}
  p {color:#526172;margin:.6rem 0 1rem}
  .panel {padding:0 clamp(14px,3vw,26px) 6px;margin-top:16px}
  h3 {margin:0;padding:16px 0;font-size:1.05rem}
  h3 span {color:#526172;font-weight:500}
  .edit {display:inline-flex;align-items:center;min-height:44px;font-weight:650}
  .document strong {overflow-wrap:anywhere}
  .document strong span,.item span {color:#526172;font:500 .94rem/1.3 system-ui,sans-serif}
  .document {display:grid;grid-template-columns:minmax(0,1fr) 6rem 8rem 24px;align-items:center;
    gap:10px;padding:14px 0;border-top:1px solid #d6dde4;color:inherit;text-decoration:none;scroll-margin-top:12px}
  .document:hover strong,.document[aria-expanded=true] strong,.toggle {color:#973b08}
  .toggle {font-size:1.55rem;text-align:center;line-height:1}
  time,.item {font-variant-numeric:tabular-nums}
  .status {justify-self:start;border-radius:4px;padding:3px 10px;background:#f8dfcf;color:#712f0b;font-size:.9rem;font-weight:700}
  .closed {background:#e8edf2;color:#435362}
  .detail {padding:6px 16px;background:#f3f5f7;border-radius:4px;margin-bottom:10px}
  .item {display:flex;gap:6px 14px;justify-content:space-between;flex-wrap:wrap;padding:10px 0;border-bottom:1px solid #d6dde4}
  .total {display:block;text-align:right;padding:10px 0}
  @media(max-width:1060px) {
    .document {grid-template-columns:minmax(0,1fr) auto 22px;gap:6px}
    .document strong {grid-column:1/3}
    .toggle {grid-column:3;grid-row:1/3}
    .item {display:grid}
  }
</style>
