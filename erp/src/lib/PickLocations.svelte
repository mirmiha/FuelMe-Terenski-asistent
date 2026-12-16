<script lang="ts">
  import type { Snippet } from 'svelte';
  import { base } from '$app/paths';
  import { filterMachines } from '$lib/pick-locations';

  type Machine = { id:number; code:string; name:string; address:string; openCount:number };
  let { machines, active, route, children }: {
    machines:Machine[]; active:Machine; route:'pickliste'|'polnjenje'; children:Snippet
  } = $props();
  let query = $state('');
  let onlyOpen = $state(false);
  const visible = $derived(filterMachines(machines, query, onlyOpen));
  let list: HTMLDivElement;
  $effect(() => {
    const index = visible.findIndex(machine => machine.id === active.id);
    const row = list.children[index];
    if (query || onlyOpen || !row) {
      list.scrollTop = 0;
      return;
    }
    const offset = row.getBoundingClientRect().top - list.getBoundingClientRect().top;
    if (offset < 0 || offset + row.clientHeight > list.clientHeight) list.scrollTop += offset;
  });
</script>

<div class="workspace">
  <nav class="panel" aria-label="Izberi avtomat" id="lokacije">
    <div class="filters">
      <div class="heading">
        <h2>Lokacije</h2>
        <span aria-live="polite">{visible.length} od {machines.length}</span>
      </div>
      <input type="search" aria-label="Išči po lokaciji, naslovu ali oznaki avtomata"
        placeholder="Lokacija, naslov ali oznaka" bind:value={query}>
      <label><input type="checkbox" bind:checked={onlyOpen}> Samo z odprtimi picklistami</label>
    </div>
    <div class="list" bind:this={list}>
      {#each visible as machine (machine.id)}
        <a class="location" aria-current={machine.id === active.id ? 'page' : undefined}
          href={base+'/'+route+'?avtomat='+machine.id+'#avtomat'}>
          <strong>{machine.name}</strong>
          {#if machine.address}<span>{machine.address}</span>{/if}
          <div class="meta">
            {#if machine.code !== machine.name}<b>{machine.code}</b>{/if}
            <span class:pending={machine.openCount > 0}>Odprte pickliste · {machine.openCount}</span>
          </div>
        </a>
      {:else}
        <div class="empty">
          Ni zadetkov.
          <button class="secondary" onclick={() => { query=''; onlyOpen=false; }}>Počisti filtre</button>
        </div>
      {/each}
    </div>
  </nav>
  <div id="avtomat">
    <a class="back" href="#lokacije">Nazaj na lokacije</a>
    <div class="panel selected">
      <div>
        <h2 id={'machine-'+active.id}>{active.name}</h2>
        {#if active.code !== active.name}<b>{active.code}</b>{/if}
        {active.address}
      </div>
      {#if route === 'pickliste'}
        <a class="button" href={base+'/polnjenje?avtomat='+active.id}>Nova picklista</a>
      {:else}
        <a class="button secondary" href={base+'/pickliste?avtomat='+active.id}>Pregled picklist</a>
      {/if}
    </div>
    {@render children()}
  </div>
</div>

<style>
  .workspace {display:grid;grid-template-columns:clamp(300px,27vw,390px) minmax(0,1fr);gap:20px;align-items:start;margin-top:18px;overflow-wrap:anywhere}
  nav {position:sticky;top:16px;display:flex;flex-direction:column;max-height:max(350px,calc(100dvh - 40px));min-width:0}
  .filters {padding:16px 16px 0}
  .heading,.selected,.meta {display:flex;align-items:center;justify-content:space-between;gap:6px 12px;flex-wrap:wrap}
  .heading span,.location,.selected {font-size:.875rem;color:#526172;font-variant-numeric:tabular-nums}
  input[type=search] {width:100%;margin-top:12px;min-height:44px}
  label {display:flex;align-items:center;gap:8px;min-height:46px;font-size:.875rem;cursor:pointer}
  input[type=checkbox] {margin:0;width:17px;height:17px;accent-color:#ac420b}
  .list {overflow-y:auto;border-top:1px solid #c9d2db}
  .location {display:grid;gap:3px;padding:12px 16px;text-decoration:none}
  .location + .location {border-top:1px solid #d6dde4}
  .location:hover {background:#f3f5f7}
  .location[aria-current] {background:#fff3e9;box-shadow:inset 4px 0 #e8621a}
  .location:focus-visible {outline-offset:-3px}
  .meta {margin-top:3px;font-size:.82rem}
  strong,h2,b {color:#202832}
  strong {font-size:1rem}
  .pending {color:#923807;font-weight:650}
  .empty {display:grid;gap:12px;padding:18px}
  #avtomat,#lokacije {scroll-margin-top:16px}
  .selected {padding:16px 20px;gap:12px}
  .selected b {margin-right:8px}
  .selected h2 {margin-bottom:4px}
  .selected .button {font-size:.95rem}
  .back {display:none}
  @media(max-width:850px) {
    .workspace {grid-template-columns:minmax(0,1fr);gap:8px}
    nav {position:static;max-height:none}
    .list {max-height:32dvh}
    .back {display:inline-flex;align-items:center;min-height:44px}
    .selected {padding:14px}
  }
</style>
