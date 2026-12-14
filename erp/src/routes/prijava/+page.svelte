<script lang="ts">import AppShell from '$lib/AppShell.svelte'; let { data, form } = $props();</script>
<svelte:head><title>Prijava | FuelMe ERP</title></svelte:head>
<AppShell>
<main class="panel">
  <p class="eyebrow">FuelMe ERP · Testno okolje</p>
  <h1>Prijava</h1>
  {#if data.ready}
    <p>Za dostop do zaloge in picklist vnesi skrbniško geslo.</p>
    <form method="POST">
      <label for="password">Geslo</label>
      <input id="password" name="password" type="password" autocomplete="current-password" maxlength="256" required />
      {#if form?.message}<p role="alert">{form.message}</p>{/if}
      <button>Prijavi se</button>
    </form>
  {:else}
    <p>Prijava še ni nastavljena. Seznam izdelkov je zaklenjen.</p>
  {/if}
</main>
</AppShell>
<style>
  main { width: min(91%, 29rem); margin: clamp(2rem, 10vh, 8rem) auto; padding: clamp(1.25rem, 5vw, 2.5rem); }
  form { display: grid; gap: .65rem; }
  label { font-weight: 650; }
  button { margin-top: .5rem; }
</style>
