<script lang="ts">
  import { base } from '$app/paths';
  let { children } = $props();
</script>
<svelte:head><link rel="stylesheet" href={base+'/fuelme/fonts.css'} /></svelte:head>
{@render children()}
<style>
  :global(*) { box-sizing:border-box }
  :global(body) { margin:0;background:#f7f2eb;color:#1a1714;font:1rem/1.5 Barlow,system-ui,sans-serif }
  :global(input),:global(select),:global(button) { font:inherit }
  :global(input),:global(select) { background:white;color:#1a1714;border:1px solid #a59a8e;border-radius:.55rem;padding:.6rem .8rem }
  :global(button),:global(.button) { display:inline-flex;align-items:center;justify-content:center;min-height:44px;color:#0c0b0a;background:#e8621a;border:1px solid transparent;border-radius:999px;padding:.55rem 1rem;font-weight:700;cursor:pointer;text-decoration:none }
  :global(button:hover),:global(.button:hover) { background:#ff7a2e }
  :global(.button.secondary),:global(button.secondary) { background:#fff;color:#1a1714;border-color:#ddd4ca }
  :global(:focus-visible) { outline:3px solid #a3410d;outline-offset:3px }
  :global(h1),:global(h2) { margin:0;font-family:"Barlow Condensed","Arial Narrow",sans-serif;font-weight:900;line-height:1.02;text-transform:uppercase }
  :global(h1) { font-size:clamp(2.3rem,5vw,3rem) }
  :global(h2) { font-size:1.7rem }
  :global(.eyebrow) { margin:0 0 .45rem;color:#81360e;font-weight:700 }
  :global(.panel) { background:#fff;border:1px solid #ddd4ca;border-radius:1rem }
  :global(a) { color:#823707 }
</style>

