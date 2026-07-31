<script lang="ts">
  import type { ProviderSnapshot } from '../nimiq/types'
  let { provider }: { provider: ProviderSnapshot } = $props()
  const ready = $derived(provider.phase === 'ready')
</script>

<aside class:ready class="provider-banner" aria-live="polite">
  <span class="provider-dot" aria-hidden="true"></span>
  <div>
    <strong>{ready ? 'Nimiq Pay ready' : 'Browser preview'}</strong>
    <span>{provider.detail}</span>
  </div>
  {#if provider.blockNumber}<small>Block {provider.blockNumber.toLocaleString()}</small>{/if}
</aside>
