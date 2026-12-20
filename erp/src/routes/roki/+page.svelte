<script lang="ts">
  import AppShell from '$lib/AppShell.svelte';
  import { pickDate } from '$lib/pick-labels';
  import type { PageProps } from './$types';
  let {data}:PageProps=$props();
  const labels={expired:'Pretečeno',soon:'0–7 dni',month:'8–30 dni',later:'Več kot 30 dni',unknown:'Ni podatka'};
</script>
<svelte:head><title>Roki v avtomatih | FuelMe</title></svelte:head>
<AppShell active="expiry">
  <main>
    <h1>Roki v avtomatih</h1>
    <p>Za vsak izdelek je prikazano zadnje evidentirano polnjenje v posameznem avtomatu.
      <strong>Število še neprodanih kosov ni potrjeno.</strong></p>
    {#if !data.rows}<p role="alert">Branje polnitev ni uspelo.</p>
    {:else}
      {#each data.rows as row,index}
        {#if index===0 || data.rows[index-1].machine!==row.machine}
          <h2>{row.location} · {row.machine}</h2>
        {/if}
        <article class="panel">
          <strong>{row.product} · {row.name}</strong>
          <span>{row.filled} · naloženo {row.qty} kos</span>
          <span>Serija {row.lot} · rok {row.expiry ? row.accuracy==='MESEC' ? row.expiry.slice(0,7).split('-').reverse().join('/') : pickDate(row.expiry) : '—'}</span>
          <b class:urgent={row.status==='expired'}>{labels[row.status]}</b>
        </article>
      {:else}<p>Ni evidentiranih polnjenj.</p>{/each}
    {/if}
  </main>
</AppShell>
<style>
  main {max-width:1350px;margin:auto;padding:20px}
  h2 {margin:24px 0 8px;font-size:1.15rem}
  article {display:grid;grid-template-columns:2fr 2fr 2fr 1fr;padding:12px;gap:8px;overflow-wrap:anywhere}
  b {color:#82410b}
  .urgent {color:#a3220a}
  @media(max-width:1000px){article {grid-template-columns:1fr 1fr}}
  @media(max-width:540px){article {grid-template-columns:1fr}}
</style>
