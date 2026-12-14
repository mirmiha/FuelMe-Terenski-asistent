<script lang="ts">
  import { tick } from 'svelte';
  type Product = {id:string;naziv:string};
  let {products,value=$bindable(''),input=$bindable<HTMLInputElement>(),onPick,error=''}
   :{products:Product[];value?:string;input?:HTMLInputElement;onPick:(id:string)=>void;error?:string}=$props();
  let query = $state('');
  let opened = $state(false);
  let active = $state(-1);
  let picker:HTMLDivElement;
  const normal=(s:string)=>s.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLocaleLowerCase('sl');
  const selected=$derived(products.find(row=>row.id===value));
  const matches=$derived.by(()=>{
    const terms=normal(query.trim()).split(/\s+/).filter(Boolean);
    return products.filter(p=>terms.every(x=>normal(p.naziv+' '+p.id).includes(x)))
      .sort((a,b)=>Number(normal(b.id)===terms.join(' '))-Number(normal(a.id)===terms.join(' ')));
  });
  const visible=$derived(matches.slice(0,8));
  const show=$derived(opened && (query.trim().length>0 || active>=0));
  const activeOption=$derived(show && visible[active] ? 'inventory-option-'+active : undefined);
  const inputValue=$derived(selected ? selected.naziv : query);
  function type(e:Event) {
    value='';
    query=(e.currentTarget as HTMLInputElement).value;
    opened=true;
    active=-1;
  }
  function choose(row:Product) {
    value=row.id;
    query='';
    opened=false;
    active=-1;
    onPick(row.id);
  }
  async function key(e:KeyboardEvent) {
    if (e.isComposing) return;
    if (e.key==='ArrowDown' || e.key==='ArrowUp') {
      e.preventDefault();
      opened=true;
      const last=visible.length-1;
      active=e.key==='ArrowDown'?Math.min(last,active+1):active<=0?last:active-1;
      await tick();
      if(active>=0) document.getElementById('inventory-option-'+active)?.scrollIntoView?.({block:'nearest'});
      return;
    }
    if(e.key==='Escape'&&show){ e.preventDefault();opened=false;active=-1;return; }
    if(e.key!=='Enter') return;
    e.preventDefault();
    const row=(show?visible[active]:undefined)??matches.find(p=>p.id.toLowerCase()===query.trim().toLowerCase())??(matches.length===1 && query.trim()?matches[0]:undefined);
    if(row) choose(row);
    else if(selected) onPick(selected.id);
    else {opened=true;active=visible.length&&query.trim()?0:-1;}
  }
  function leave(e:FocusEvent) {
    if(!(e.relatedTarget instanceof Node)||!picker.contains(e.relatedTarget)){opened=false;active=-1;}
  }
</script>

<div class="field" bind:this={picker} onfocusout={leave}>
  <label for="product-search">Izdelek iz kataloga</label>
  <input id="product-search" bind:this={input} value={inputValue} oninput={type}
    onfocus={()=>{if(!selected)opened=true;}} onkeydown={key} type="text"
    placeholder="Ime izdelka ali P-šifra" autocomplete="off" spellcheck="false"
    role="combobox" aria-autocomplete="list" aria-expanded={show} aria-controls={show?'inventory-products':undefined}
    aria-activedescendant={activeOption} aria-describedby={error?'product-picker-error':'product-picker-status'}
    aria-invalid={error ? 'true' : undefined}>
  <input type="hidden" name="product" value={value}>
  {#if show}
    <ul class="suggestions" id="inventory-products" role="listbox" aria-label="Ujemajoči se izdelki">
      {#each visible as row,index (row.id)}
        <li role="presentation"><button type="button" id={'inventory-option-'+index} role="option"
          aria-selected={index===active} tabindex="-1" onmousedown={e=>e.preventDefault()} onclick={()=>choose(row)}>
          <span>{row.naziv}</span><small>{row.id}</small>
        </button></li>
      {/each}
    </ul>
  {/if}
  {#if error}<p class="error" id="product-picker-error">{error}</p>{/if}
  <p class="hint" id="product-picker-status" aria-live="polite">
    {#if selected}Izbrano · {selected.id}
    {:else if show && !matches.length}Ni zadetkov. Poskusi z drugim delom naziva.
    {:else if show && matches.length>visible.length}Prikazanih {visible.length} od {matches.length}. Dopiši del naziva.
    {:else if show}{matches.length} zadetkov
    {:else}Vpiši del naziva ali šifro.{/if}
  </p>
</div>

<style>
  .field{display:grid;align-content:start;gap:.24rem;min-width:0;position:relative}
  label{font-weight:700}
  input:not([type=hidden]){width:100%;min-width:0;min-height:44px}
  .suggestions{position:absolute;z-index:3;top:calc(44px + 1.65rem);left:0;right:0;margin:0;padding:.25rem;list-style:none;background:#fff;border:1px solid #d4c4b5;border-radius:.65rem;overflow:auto;max-height:min(18rem,36dvh);overscroll-behavior:contain}
  .suggestions:empty{display:none}
  .suggestions button{display:flex;width:100%;justify-content:space-between;align-items:center;text-align:left;gap:.6rem;min-height:44px;border:0;border-radius:.38rem;background:#fff;color:#241a14;font-weight:650;padding:.55rem .65rem}
  .suggestions button:hover,.suggestions button[aria-selected=true]{background:#ffe9d9}
  .suggestions span{overflow-wrap:anywhere}
  small,.hint{color:#5d4c40;font-size:.81rem}
  small{white-space:nowrap}
  .hint,.error{margin:0;min-height:1.2em;line-height:1.35}
  .error{font-size:.875rem;color:#91210d;font-weight:700}
</style>
