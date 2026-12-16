<script lang="ts">
  let { children } = $props();
</script>
{@render children()}
<style>
  :global(*) { box-sizing:border-box }
  :global(body) { margin:0;background:#f3f5f7;color:#202832;font:1rem/1.5 system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif }
  :global(input),:global(select),:global(button) { font:inherit }
  :global(input),:global(select) { background:white;color:#202832;border:1px solid #aab4bf;border-radius:4px;padding:.6rem .8rem }
  :global(button),:global(.button) { display:inline-flex;align-items:center;justify-content:center;min-height:44px;color:#0c0b0a;background:#e8621a;border:1px solid transparent;border-radius:4px;padding:.55rem 1rem;font-weight:700;cursor:pointer;text-decoration:none }
  :global(button:hover),:global(.button:hover) { background:#ff7a2e }
  :global(.button.secondary),:global(button.secondary) { background:#fff;color:#202832;border-color:#d6dde4 }
  :global(:focus-visible) { outline:3px solid #a3410d;outline-offset:3px }
  :global(h1),:global(h2) { margin:0;font-family:inherit;font-weight:700;line-height:1.2 }
  :global(h1) { font-size:clamp(1.7rem,3vw,2.25rem) }
  :global(h2) { font-size:1.3rem }
  :global(.eyebrow) { margin:0 0 .45rem;color:#81360e;font-weight:700 }
  :global(.panel) { background:#fff;border:1px solid #d6dde4;border-radius:4px }
  :global(a) { color:#823707 }
</style>

