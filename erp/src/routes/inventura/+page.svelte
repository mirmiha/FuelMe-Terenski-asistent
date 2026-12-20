<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { base } from '$app/paths';
  import { enhance } from '$app/forms';
  import { afterNavigate, invalidateAll } from '$app/navigation';
  import AppShell from '$lib/AppShell.svelte';
  import InventoryProductPicker from '$lib/InventoryProductPicker.svelte';
  import { autoScan } from '$lib/auto-scan';
  import { decodeInventoryCode, inventoryMax, type CountDraft } from '$lib/inventory-code';
  import type { SubmitFunction } from '@sveltejs/kit';
  import type { PageProps } from './$types';
  let { data, form }: PageProps = $props();
  let scanField = $state<HTMLInputElement>();
  let countDialog = $state<HTMLDialogElement>();
  let recordNotice = $state<HTMLParagraphElement>();
  let productSearch = $state<HTMLInputElement>();
  let newProductName = $state<HTMLInputElement>();
  let expiryField = $state<HTMLInputElement>();
  let quantityField = $state<HTMLInputElement>();
  let suggestionButton = $state<HTMLButtonElement>();
  let busy = $state(false);
  let cancelled = $state('');
  let hydrated = $state(false);
  let productId = $state('');
  let productError = $state('');
  let quantityError = $state('');
  let reviewHeading = $state<HTMLHeadingElement>();
  const target = `${base}/inventura`;
  const review = $derived(data.posting);
  const isWarehouse = $derived(data.current?.machine===false);
  const reviewUrl = $derived(`${target}?popis=${data.current?.id}&potrdi=1#inventory-review`);
  const countUrl = $derived(`${target}?popis=${data.current?.id}`);
  const actionFor = (action: string) => `?/${action}&popis=${data.current?.id ?? ''}`;
  const actionDraft = $derived(form && 'draft' in form ? form.draft : undefined);
  const draft = $derived(actionDraft?.token!==cancelled ? actionDraft : undefined);
  // Ob neuspešnem shranjevanju strežnik vrne le vpisane vrednosti.
  let scanned = $state<CountDraft>();
  const suggestion = $derived(draft?.suggestion ?? (draft && draft.token === scanned?.token ? scanned.suggestion : undefined));
  const qrProduct = $derived(draft && decodeInventoryCode(draft.code)?.kind==='product' ? data.products.find(row=>row.id===draft.code) : undefined);
  const message = $derived(actionDraft?.token!==cancelled && form && 'message' in form ? form.message : '');
  const total = $derived(data.lines.reduce((sum,line)=>sum+line.pieces,0));
  function dateLabel(iso:string) { const [y,m,d]=iso.split('-'); return `${Number(d)}. ${Number(m)}. ${y}`; }
  const deltaLabel = (n:number) => n>0 ? `+${n}` : String(n);
  async function focusStep() {
    await tick();
    if (data.current?.closed) return;
    if (review) {
      reviewHeading?.focus({preventScroll:true});
    } else if (draft) {
      if (countDialog && !countDialog.open) countDialog.showModal();
      if (recordNotice) recordNotice.focus();
      else if (draft.newProduct) newProductName?.focus();
      else if (qrProduct || productId) expiryField?.focus();
      else if (suggestionButton) suggestionButton.focus();
      else productSearch?.focus();
    } else {
      scanField?.focus();
    }
  }
  onMount(() => {
    hydrated=true;
    productId=draft?.product??'';
    void focusStep();
  });
  afterNavigate(({from,to}) => {
    if (from && from.url.searchParams.get('popis') !== to?.url.searchParams.get('popis')) {
      productId=''; productError=''; quantityError=''; cancelled='';
    }
    void focusStep();
  });
  async function picked() {
    productError='';
    await tick();
    expiryField?.focus();
  }
  function addPack(pack: number) {
    if (!quantityField) return;
    const quantity = quantityField.valueAsNumber || 0;
    if (quantityField.validity.badInput || quantity < 0 || !Number.isInteger(quantity) || quantity + pack > inventoryMax) {
      quantityError = 'Preveri število kosov pred dodajanjem pakiranja.';
    } else {
      quantityError = '';
      quantityField.value = String(quantity + pack);
    }
    quantityField.focus();
  }
  const enhanced: SubmitFunction = ({cancel,action,formData}) => {
    if (busy) { cancel(); return; }
    const type=[...action.searchParams.keys()].find(key=>key.startsWith('/'));
    if(type==='/record' && formData.get('mode')!=='new' && !formData.get('product')) {
      cancel(); productError='Izberi izdelek s seznama zadetkov.'; productSearch?.focus(); return;
    }
    if (type==='/record' && draft?.suggestion) scanned=draft;
    busy=true;
    return async ({update,result}) => {
      try {
        if (result.type==='success' && type==='/scan') {
          productError=''; quantityError=''; productId='';
        }
        await update({reset:result.type==='success',invalidateAll:result.type==='success' && type!=='/scan'});
        if (result.type==='failure' && result.status===409) await invalidateAll();
      } finally { busy=false; }
      if (type==='/scan' || type==='/record' || (result.type==='success' && type!=='/start')) {
        await focusStep();
        if (type==='/scan' && result.type==='failure') scanField?.select();
      }
    };
  };
  async function cancelEntry() {
    if (busy) return;
    countDialog?.close();
    if (draft) cancelled=draft.token;
    productId=''; productError=''; quantityError='';
    await focusStep();
  }
</script>

<svelte:head><title>Inventura · FuelMe</title></svelte:head>
<AppShell active="inventory">
<main>
  <div class="top">
    <h1>Inventura</h1>
    {#if data.current}{#if busy}<button class="secondary" disabled>Vsi popisi</button>{:else}<a class="button secondary" href={target}>Vsi popisi</a>{/if}{/if}
  </div>
  {#if data.unavailable}
    <p class="panel notice" role="alert">Inventura še ni dosegljiva. Preveri, ali je bila v testni bazi nameščena nadgradnja za inventuro.</p>
  {:else}
    {#if data.missing}<p role="alert">Ta popis ne obstaja.</p>{/if}
    {#if !data.current}
      <section class="panel block">
        <h2>Začni ali nadaljuj popis</h2>
        <p>Izberi skladišče ali avtomat. Če tam že poteka popis z roki trajanja, se odpre isti popis.</p>
        <form method="POST" action="?/start" class="inline" use:enhance={enhanced}>
          <div class="field"><label for="place">Mesto popisa</label><select name="place" id="place">
            <option value="warehouse">Skladišče</option>
            {#each data.machines as machine}<option value={machine.id}>{machine.oznaka}</option>{/each}
          </select></div>
          <button disabled={busy}>Odpri popis</button>
        </form>
        {#if message}<p role="alert">{message}</p>{/if}
      </section>
      <section class="panel block">
        <h2>Zadnji popisi</h2>
        {#if !data.summaries.length}<p>Še ni popisov.</p>{/if}
        <ul class="sessions">
          {#each data.summaries as session (session.id)}
            <li><a href={`${target}?popis=${session.id}`}>{session.place} · #{session.id}</a><span>{session.closed ? (session.booked ? 'Knjiženo ' : 'Zaključeno ') + session.closed : 'Odprto ' + session.opened}</span></li>
          {/each}
        </ul>
      </section>
    {:else}
      <section class="panel block">
        <h2>{data.current.place} · popis #{data.current.id}</h2>
        <p class="session-state">{data.current.closed ? (data.current.booked ? 'Knjiženo ' : 'Zaključeno ') + data.current.closed : 'Odprto ' + data.current.opened}
          {#if !data.current.closed && !isWarehouse} · Popis avtomata ne spremeni zaloge, ker ta sledi posameznim spiralam.{:else if data.current.closed && !data.current.booked} · Brez knjiženja zaloge.{/if}
        </p>
        {#if !data.current.closed && !review}
          {#if hydrated || !draft}
            <form method="POST" action={actionFor('scan')} class="inline" use:enhance={enhanced}>
              <input type="hidden" name="id" value={data.current.id}>
              <div class="field scan">
                <label for="inventory-scan">Skeniraj EAN ali QR</label>
                <input id="inventory-scan" name="code" bind:this={scanField} use:autoScan maxlength="128" required autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Čakam na sken…" aria-describedby="scan-help" readonly={busy || !!draft}>
              </div>
              <button disabled={busy || !!draft}>{busy && !draft ? 'Odpiram…' : 'Odpri vnos'}</button>
              <button class="secondary" name="mode" value="new" formnovalidate disabled={busy || !!draft}>Dodaj nov izdelek</button>
            </form>
            <p class="help" id="scan-help">Sken samodejno odpre vnos. Ročno vpisano kodo potrdi z Enter.</p>
          {/if}
          {#if draft}
            {#snippet countForm(sessionId: number)}
              <form method="POST" action={actionFor('record')} class="count-box" use:enhance={enhanced}>
                <div class="top">
                  <h3 id="inventory-count-title">{draft.newProduct ? 'Nov izdelek' : 'Vnos izdelka'}</h3>
                  {#if !draft.newProduct}<span class="scanned-code">{qrProduct ? 'P-šifra' : 'EAN'} <strong>{draft.code}</strong></span>{/if}
                </div>
                {#if message}
                  <p class="notice" role="alert" tabindex="-1" bind:this={recordNotice}>{message}</p>
                {/if}
                <input type="hidden" name="id" value={sessionId}>
                <input type="hidden" name="token" value={draft.token}>
                {#if draft.newProduct}
                  <input type="hidden" name="mode" value="new">
                  <p class="help">P koda se dodeli samodejno ob shranjevanju.</p>
                  <div class="record-grid new-product-grid">
                    <div class="field"><label for="new-name">Naziv izdelka</label>
                      <input id="new-name" name="name" bind:this={newProductName} required maxlength="200" value={draft.newProduct.name}>
                    </div>
                    <div class="field"><label for="new-category">Kategorija</label>
                      <input id="new-category" name="category" required maxlength="80" value={draft.newProduct.category}>
                    </div>
                    <div class="field"><label for="new-supplier">Dobavitelj</label>
                      <input id="new-supplier" name="supplier" required maxlength="160" value={draft.newProduct.supplier}>
                    </div>
                    <div class="field"><label for="new-ean">EAN (neobvezno)</label>
                      <input id="new-ean" name="code" inputmode="numeric" autocomplete="off" maxlength="128" value={draft.code}>
                    </div>
                  </div>
                {:else}
                  <input type="hidden" name="code" value={draft.code}>
                {/if}
                {#if !draft.newProduct && hydrated && suggestion}
                  {@const hint = suggestion}
                  {#if !productId}
                    <button class="secondary suggestion" type="button" bind:this={suggestionButton} disabled={busy}
                      onclick={() => { productId = hint.product; void picked(); }}>
                      Izberi {hint.product} · {hint.name} ({hint.pack} kos v pakiranju)
                    </button>
                  {:else if productId !== hint.product}
                    <p class="notice" role="alert">Ta EAN je v katalogu povezan z izdelkom {hint.product} · {hint.name}. Preveri izbiro.</p>
                  {/if}
                {/if}
                <div class="record-grid" class:new-product-grid={draft.newProduct}>
                  {#if qrProduct}
                    <div class="field"><label for="fixed-product">Izdelek</label><input id="fixed-product" readonly value={qrProduct.id+' · '+qrProduct.naziv}>
                      <input type="hidden" name="product" value={qrProduct.id}></div>
                  {:else if !draft.newProduct && hydrated}
                    <InventoryProductPicker products={data.products} bind:value={productId} bind:input={productSearch}
                      onPick={picked} error={productError} />
                  {:else if !draft.newProduct}
                    <div class="field">
                      <label for="count-product">Izdelek iz kataloga</label>
                      <select id="count-product" name="product" required>
                        <option value="">Izberi izdelek …</option>
                        {#each data.products as product (product.id)}
                          <option value={product.id} selected={product.id===draft.product}>{product.naziv} · {product.id}</option>
                        {/each}
                      </select>
                    </div>
                  {/if}
                  <div class="field"><label for="count-expiry">Rok trajanja</label><input id="count-expiry" name="expiry" bind:this={expiryField} type="date" required value={draft.expiry}></div>
                  <div class="field">
                    <label for="count-quantity">Število kosov</label>
                    <input id="count-quantity" bind:this={quantityField} name="quantity" type="number" inputmode="numeric" min="1" max={inventoryMax} step="1" required value={draft.quantity}
                      aria-describedby={quantityError ? 'count-quantity-error' : undefined} oninput={() => { quantityError=''; }}>
                    {#if suggestion && suggestion.product === productId}
                      {@const pack = suggestion.pack}
                      <button class="secondary" type="button" disabled={busy} onclick={() => addPack(pack)}>+ {pack} kos</button>
                    {/if}
                    {#if quantityError}<p class="notice" id="count-quantity-error" role="alert">{quantityError}</p>{/if}
                  </div>
                </div>
                <div class="inline count-buttons">
                  <button disabled={busy}>{busy ? 'Shranjujem…' : draft.newProduct ? 'Shrani izdelek in popis' : 'Shrani in skeniraj naprej'}</button>
                  {#if !draft.newProduct && !qrProduct && !suggestion}
                    <button class="secondary" name="mode" value="new" formaction={actionFor('scan')} formnovalidate disabled={busy}>Dodaj nov izdelek</button>
                  {/if}
                  {#if hydrated}
                    <button class="secondary" type="button" disabled={busy} onclick={cancelEntry}>Prekliči vnos</button>
                  {:else}
                    <a class="button secondary" href={countUrl}>Prekliči vnos</a>
                  {/if}
                </div>
              </form>
            {/snippet}
            {#if hydrated}
              <dialog class="count-dialog" bind:this={countDialog} aria-labelledby="inventory-count-title"
                oncancel={(event) => { event.preventDefault(); void cancelEntry(); }}>
                {@render countForm(data.current.id)}
              </dialog>
            {:else}
              {@render countForm(data.current.id)}
            {/if}
          {/if}
          <div class="status" aria-live="polite">{#if message && !draft}<p class="notice">{message}</p>{/if}</div>
        {/if}
      </section>
      {#if review && !data.current.closed}
        <section class="panel block posting" id="inventory-review" aria-labelledby="inventory-review-title">
          <div class="top">
            <h2 id="inventory-review-title" tabindex="-1" bind:this={reviewHeading}>Pregled sprememb zaloge</h2>
            <a href={countUrl}>Nazaj na skeniranje</a>
          </div>
          {#if message}<p class="notice" role="status">{message}</p>{/if}
          {#if review.state==='ready'}
            <p>Potrditev uskladi zalogo za popisane izdelke in roke. Drugih vnosov ne spremeni.</p>
            <ul class="posting-lines">
              {#each review.lines as line (`${line.productId}:${line.expiry}`)}
                <li>
                  <div class="item"><strong>{line.productName}</strong><span>{line.productId} · rok {dateLabel(line.expiry)}</span></div>
                  <dl>
                    <div><dt>V zalogi</dt><dd>{line.before ?? 'Ni evidentirano'}</dd></div>
                    <div><dt>Popisano</dt><dd>{line.counted}</dd></div>
                    <div><dt>Razlika</dt><dd>{deltaLabel(line.delta)}</dd></div>
                  </dl>
                </li>
              {/each}
            </ul>
            <form method="POST" action={actionFor('finish')+'&potrdi=1'} use:enhance={enhanced}>
              <input type="hidden" name="id" value={data.current.id}>
              <input type="hidden" name="stamp" value={review.stamp}>
              <input type="hidden" name="confirmed" value="yes">
              <button disabled={busy}>{busy ? 'Knjižim…' : 'Potrdi popis in posodobi zalogo'}</button>
            </form>
          {:else}
            <p class="notice" role="status">{review.message ?? 'Popisa trenutno ni mogoče knjižiti.'}</p>
          {/if}
        </section>
      {/if}
      <section class="panel block">
        <div class="top results-head">
          <div><h2>Popisani izdelki</h2><p>{data.lines.length} vnosov · {total} kosov</p></div>
          {#if !data.current.closed && data.lines.length && !draft && !review && isWarehouse}
            <a class="button secondary" href={reviewUrl}>Preglej in potrdi</a>
          {/if}
        </div>
        {#if !data.lines.length}<p>{data.current.closed ? 'Ni postavk.' : 'Skeniraj ali dodaj prvi izdelek.'}</p>{/if}
        <ul class="lines">
          {#each data.lines as line (line.id)}
            <li><div class="item"><strong>{line.productName}</strong><span>{line.productId} · rok {dateLabel(line.expiry)}{line.ean ? ' · EAN '+line.ean : ''}</span></div>
              {#if data.current.closed || review}
                <strong>{line.pieces} kos</strong>
              {:else}
                <form method="POST" action={actionFor('quantity')} class="row-actions" use:enhance={enhanced}>
                  <input type="hidden" name="id" value={data.current.id}>
                  <input type="hidden" name="entry" value={line.id}>
                  <input type="hidden" name="expected" value={line.pieces}>
                  <input class="qty" name="amount" type="number" min="1" max={inventoryMax} step="1" value={line.pieces} required aria-label={`Število kosov: ${line.productId}`}>
                  <button disabled={busy || !!draft} class="secondary">Shrani</button>
                  <button disabled={busy || !!draft} class="secondary" formaction={actionFor('remove')} formnovalidate aria-label={`Odstrani ${line.productId}`}>Odstrani</button>
                </form>
              {/if}
            </li>
          {/each}
        </ul>
        {#if !data.current.closed && data.lines.length && !draft && !review && !isWarehouse}
          <form method="POST" action={actionFor('finish')} class="finish" use:enhance={enhanced}>
            <input type="hidden" name="id" value={data.current.id}>
            <label><input type="checkbox" name="confirmed" value="yes" required> Zaključi popis brez knjiženja zaloge.</label>
            <button disabled={busy}>Zaključi popis</button>
          </form>
        {/if}
      </section>
    {/if}
  {/if}
</main>
</AppShell>

<style>
  main{max-width:70rem;margin:auto;padding:clamp(1rem,3vw,2rem)}
  .top{display:flex;align-items:center;justify-content:space-between;gap:.75rem;flex-wrap:wrap}
  .block{margin-top:1rem;padding:clamp(1rem,3vw,1.5rem)}
  .inline,.finish,.row-actions{display:flex;align-items:flex-end;flex-wrap:wrap;gap:.6rem}
  .field{display:grid;gap:.2rem;min-width:0}
  .field label,.finish label{font-weight:700}
  .scan{flex:1 1 16rem}
  .field input,.field select{width:100%;min-width:0;min-height:44px}
  .help,.item span{color:#5f5349;font-size:.95rem}
  .notice{background:#fff4ea;padding:.75rem;border-radius:4px;overflow-wrap:anywhere}
  .sessions,.lines{padding:0;list-style:none}
  .sessions li,.lines li{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:.6rem;padding:.65rem 0;border-bottom:1px solid #d6dde4}
  .item{display:grid;flex:1 1 15rem}
  .qty{width:6.25rem;min-height:44px}
  .finish{margin-top:1.25rem;align-items:center}
  .finish input{accent-color:#e8621a}
  .count-box{margin-top:1rem;padding-top:1rem;border-top:1px solid #d6dde4}
  .count-dialog{width:min(42rem,calc(100% - 2rem));max-height:calc(100dvh - 2rem);padding:clamp(1rem,3vw,1.5rem);border:1px solid #d6dde4;border-radius:4px;color:inherit;background:#fff;box-shadow:0 1rem 2.5rem #241a1433;overflow:auto}
  .count-dialog::backdrop{background:#241a1466}
  .count-dialog .count-box{margin:0;padding:0;border:0}
  .count-box h3{margin:0}
  .suggestion{margin-top:.75rem;overflow-wrap:anywhere}
  .record-grid{display:grid;grid-template-columns:minmax(0,2fr) minmax(8.5rem,1fr) minmax(7rem,1fr);align-items:start;gap:.75rem;margin-top:.85rem}
  .new-product-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
  .count-buttons{margin-top:1rem}
  .results-head p{margin:.2rem 0 0;color:#5f5349}
  .session-state{margin:.35rem 0 1rem;color:#5f5349}
  .scanned-code{font-variant-numeric:tabular-nums;color:#5f5349;font-size:.9rem;overflow-wrap:anywhere}
  .posting{scroll-margin-top:1rem}
  .posting-lines{list-style:none;padding:0}
  .posting-lines li{display:flex;flex-wrap:wrap;align-items:center;gap:.55rem 1rem;border-bottom:1px solid #d6dde4;padding:.65rem 0}
  .posting-lines dl{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:.65rem;margin:0;flex:0 1 19rem;max-width:100%}
  .posting-lines dt{font-size:.83rem;color:#5f5349}.posting-lines dd{margin:0;font-variant-numeric:tabular-nums;font-weight:700}
  .posting h2:focus{outline:none}
  @media(max-width:630px){.record-grid{grid-template-columns:minmax(0,1fr)}}

  button:disabled{opacity:.55;cursor:not-allowed}
  @media(max-width:390px){.row-actions{gap:.35rem}.row-actions button{padding-inline:.65rem}.qty{width:5.25rem}}
</style>
