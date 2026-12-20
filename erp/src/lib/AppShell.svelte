<script lang="ts">
  import { base } from '$app/paths';
  import type { Snippet } from 'svelte';
  let { active, children }: {active?:'stock'|'expiry'|'pick'|'fill'|'inventory'|'history';children:Snippet} = $props();
</script>

<header class="fuelme-bar">
  <div class="bar-inner">
    <a class="brand" href={base+'/'} aria-label="FuelMe · domov"><img alt="" width="132" height="46" src={base+'/fuelme/logo.webp'}></a>
    {#if active}
      <nav aria-label="Glavna navigacija">
        <a aria-current={active==='stock'?'page':undefined} href={base+'/'}>Zaloga</a>
        <a aria-current={active==='expiry'?'page':undefined} href={base+'/roki'}>Roki v avtomatih</a>
        <a aria-current={active==='history'?'page':undefined} href={base+'/premiki'}>Premiki</a>
        <a aria-current={active==='pick'?'page':undefined} href={base+'/pickliste'}>Pickliste</a>
        <a aria-current={active==='fill'?'page':undefined} href={base+'/polnjenje'}>Polnjenje</a>
        <a aria-current={active==='inventory'?'page':undefined} href={base+'/inventura'}>Inventura</a>
      </nav>
      <form action={base+'/odjava'} method="POST"><button class="sign-out">Odjava</button></form>
    {/if}
  </div>
</header>
{@render children()}
<style>
  .fuelme-bar {background:#202832;color:#f7f2eb;border-bottom:1px solid #36414d}
  .bar-inner {width:min(100%,1660px);margin:auto;display:flex;align-items:center;gap:18px;padding:8px clamp(12px,3vw,38px)}
  .brand {display:flex;align-items:center;flex:none}
  .brand img {display:block;width:132px;height:auto;object-fit:contain}
  nav {display:flex;gap:5px}
  nav a,.sign-out {min-height:44px;padding:.5rem 1rem;border:1px solid transparent;border-radius:4px;color:#f7f2eb;text-decoration:none;display:inline-flex;align-items:center;font-weight:700}
  nav a[aria-current] {background:#e8621a24;border-color:#e8621a75;color:#ffab76}
  nav a:hover,.sign-out:hover {background:#ffffff16}
  .sign-out {background:none;border-color:#64717e}
  form {margin-left:auto}
  .fuelme-bar :focus-visible {outline-color:#ff7a2e}
  @media (max-width:1140px) {
    .bar-inner {gap:4px 8px;flex-wrap:wrap}
    nav {order:3;flex:0 0 100%;flex-wrap:wrap}
    .brand img {width:91px}
    nav a,.sign-out {padding-inline:.4rem;font-size:.94rem}
  }
  @media (max-width:420px) {
    nav {gap:0;justify-content:space-between}
    nav a {padding-inline:.25rem;font-size:.86rem}
  }
</style>

