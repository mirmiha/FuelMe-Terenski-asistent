<script lang="ts">
  import { base } from '$app/paths';
  import AppShell from '$lib/AppShell.svelte';
  import { enhance } from '$app/forms';
  let { data, form } = $props();
  const status = {OSNUTEK:'Osnutek',PRIPRAVLJENO:'Pripravljeno',POLNJENJE:'V polnjenju',VRACILO:'Čaka vračilo',ZAKLJUCENO:'Zaključeno'};
  const movements: Record<string,string> = {PRIPRAVA:'Priprava',POLNITEV:'Polnjenje',VRACILO:'Vračilo'};
  const path = (m:number,d?:number) => base+'/pickliste?avtomat='+m+(d?'&picklista='+d:'');
  const action = (name:string,machine:number,doc?:number) =>
    '?/'+name+'&avtomat='+machine+(doc?'&picklista='+doc:'');
  const date = (day:string) => day.split('-').reverse().join('.');
</script>
<svelte:head><title>Pickliste | FuelMe Terenski center</title></svelte:head>
<AppShell active="pick">
    <main>
      <h1>Pickliste</h1>
      {#if form?.message}<p class="notice" role="alert">{form.message}</p>{/if}
      {#if !data.view}
        <p class="notice" role="status">Branje testne baze ni uspelo.</p>
      {:else if data.view.active}
        {@const v = data.view}
        {@const m = data.view.active}
        <nav class="machine-links" aria-label="Izberi avtomat">
          {#each v.machines as machine (machine.id)}
            <a class="button secondary" aria-current={machine.id===m.id?'page':undefined} href={path(machine.id)}>{machine.code === machine.name ? machine.name : machine.code+' · '+machine.name}</a>
          {/each}
        </nav>
        <section class="stage">
          <div><h2>{m.name}</h2>{#if m.code!==m.name}<p>{m.code}</p>{/if}</div>
          <div class="slots">{#each v.slots as slot (slot.id)}
            <div><strong>{slot.label} · {slot.qty}/{slot.capacity}</strong><span>{slot.name}</span></div>
          {:else}<p class="empty-slots">Razporeditev spiral še ni vnesena.</p>{/each}</div>
        </section>
        {#if v.doc}
          {@const d = v.doc}
          {@const remainder = v.lines.reduce((n,l)=>n+(l.loaded===null?0:l.planned-l.loaded-(l.returned??0)),0)}
          <section class="panel" aria-labelledby="document">
            <div class="heading"><div><h2 id="document">{d.name}</h2><p class="muted">{m.code} · {date(d.day)}</p></div><span class="chip">{status[d.status]}</span></div>
            {#if d.status==='OSNUTEK' && v.slots.length}
              <form class="fields" method="POST" action={action('line',m.id,d.id)} use:enhance>
                <input type="hidden" name="machine" value={m.id}><input type="hidden" name="doc" value={d.id}>
                <label>Spirala in izdelek<select name="slot" required>
                  <option value="">Izberi spiralo</option>
                  {#each v.slots.filter(slot=>!v.lines.some(l=>l.slot===slot.id)) as slot (slot.id)}
                    <option value={slot.id}>{slot.label} · {slot.name} ({slot.available} v skladišču)</option>
                  {/each}
                </select></label>
                <label>Načrtovano kosov<input name="planned" type="number" min="1" step="1" required inputmode="numeric"></label>
                <button class="secondary">Dodaj postavko</button>
              </form>
            {:else}
              <p class="muted">Za polnjenje odprtih {v.lines.filter(l=>l.loaded===null).length} od {v.lines.length} · za vračilo {remainder} kos</p>
            {/if}
            {#each v.lines as line (line.id)}
              <article class="line">
                <div class="heading"><div><strong>{line.label} · {line.name}</strong><p class="muted">{line.product} · načrt {line.planned} kos</p></div>
                  {#if line.loaded!==null}<span class="chip">{line.loaded===0?'Brez dodajanja':line.loaded<line.planned?'Delno napolnjeno':'Napolnjeno'}</span>{/if}
                </div>
                {#if d.status==='POLNJENJE' && line.loaded===null}
                  <form method="POST" action={action('fill',m.id,d.id)} use:enhance class="fields">
                    <input type="hidden" name="machine" value={m.id}><input type="hidden" name="doc" value={d.id}><input type="hidden" name="line" value={line.id}>
                    <label>Prešteti ostanek<input name="counted" type="number" min="0" max={line.capacity} step="1" required inputmode="numeric"></label>
                    <label>Dejansko dodani kosi<input name="added" type="number" min="0" max={line.planned} step="1" required inputmode="numeric"></label>
                    <button>Potrdi polnjenje {line.label}</button>
                  </form>
                  <p class="muted">Z vnosom 0 zaključiš postavko brez dodajanja. Preostanek ostane pripravljen do potrditve vračila.</p>
                {:else if line.loaded!==null}
                  <p>Prešteto {line.counted} · dodano {line.loaded} · vrnjeno {line.returned??0} · za vračilo {line.planned-line.loaded-(line.returned??0)}</p>
                {/if}
              </article>
            {/each}
            {#if d.status==='OSNUTEK' && v.lines.length}
              <p class="hint">Potrditev zaklene načrt in pripravljene kose umakne iz razpoložljive zaloge.</p>
              <form method="POST" action={action('prepare',m.id,d.id)} use:enhance>
                <input type="hidden" name="machine" value={m.id}><input type="hidden" name="doc" value={d.id}><button>Potrdi pripravo</button>
              </form>
            {:else if d.status==='PRIPRAVLJENO' || d.status==='VRACILO'}
              <form method="POST" action={action(d.status==='PRIPRAVLJENO'?'start':'return',m.id,d.id)} use:enhance>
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
              <div class="row-actions"><span class="chip">{status[doc.status]}</span><a class="button secondary" aria-label={'Odpri '+doc.name} href={path(m.id,doc.id)}>Odpri picklisto</a></div>
            </div>
          {:else}<p class="muted">Ta avtomat še nima picklist.</p>{/each}
          {#if v.slots.length}
          <form method="POST" action={action('create',m.id)} class="fields new" use:enhance>
            <input type="hidden" name="machine" value={m.id}><input type="hidden" name="key" value={data.requestKey}>
            <label>Ime pickliste<input name="name" required maxlength="80"></label>
            <label>Datum<input type="date" name="day" required value={data.today}></label>
            <button>Ustvari osnutek</button>
          </form>
          {:else}<p class="muted">Picklista bo na voljo, ko bodo vnesene spirale, izdelki in kapacitete.</p>{/if}
        </section>
        <section class="panel">
          <h2>Dnevnik premikov · {m.code}</h2>
          {#each v.history as item (item.key)}
            <div class="line heading"><div><strong>{movements[item.type]} · {item.product}</strong><p class="muted">{item.source} → {item.destination} · {item.at}</p></div><strong>{item.qty} kos</strong></div>
          {:else}<p class="muted">Za ta avtomat še ni potrjenih premikov.</p>{/each}
        </section>
      {:else}
        <p class="notice">V testni bazi ni avtomatov.</p>
      {/if}
    </main>
</AppShell>
<style>
  main {max-width:1250px;margin:auto;padding:25px clamp(16px,4vw,48px) 60px}
  .machine-links,.row-actions {display:flex;flex-wrap:wrap;gap:8px;align-items:center}
  .machine-links {margin:16px 0}
  .machine-links a[aria-current] {border-color:#b44b15;color:#87350e;background:#fce6d8}
  .stage {background:#141210;border-radius:16px;padding:22px;display:grid;grid-template-columns:1fr 1.6fr;gap:18px;align-items:center;color:#f7f5f2}
  .stage p {color:#ded4ca}
  .slots {display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}
  .slots div {min-width:0;display:grid;gap:4px;padding:9px;border-radius:6px;border:1px solid #665040;background:#1f1a16}
  .empty-slots {grid-column:1/-1}
  .slots span {font-size:.86rem;color:#ded4ca;overflow-wrap:anywhere}
  .panel {padding:clamp(16px,3vw,26px);margin-top:16px}
  .heading {display:flex;justify-content:space-between;gap:10px;align-items:center;flex-wrap:wrap;overflow-wrap:anywhere}
  .line {border-top:1px solid #ddd4ca;padding:13px 0;margin-top:8px}
  .fields {display:flex;align-items:end;flex-wrap:wrap;gap:10px;margin:14px 0}
  .fields label {flex:1 1 155px;min-width:0;display:grid;gap:4px;font-weight:700}
  .fields input,.fields select {width:100%;min-height:44px}
  .chip {border-radius:999px;padding:3px 10px;background:#f8dfcf;color:#712f0b;font-size:.9rem;font-weight:700}
  .muted,.hint {color:#5f564e}
  p {margin:.25rem 0 .5rem}
  .notice {padding:10px 14px;background:#fdf1e8;border:1px solid #d4a889;border-radius:8px;margin-top:12px}
  @media(max-width:820px) {
    .stage {grid-template-columns:1fr}
  }
  @media(max-width:480px) {
    .fields {display:grid;grid-template-columns:minmax(0,1fr)}
    .fields button {justify-self:start}
    .row-actions .button {padding-inline:12px}
  }
</style>

