<script lang="ts">
  import type { DepositView, DepositStatus } from '../state/deposit'
  let { deposit, onReturn, onPay, qrDataUrl, busy = false }: { deposit: DepositView; onReturn?: () => void; onPay?: () => void; qrDataUrl?: string; busy?: boolean } = $props()

  const labels: Record<DepositStatus, string> = {
    'payment-review': 'Review deposit',
    'payment-pending': 'Approval pending',
    verifying: 'Checking Nimiq payment',
    active: 'Ready to return',
    'return-started': 'Return recorded',
    'refund-pending': 'Refund awaiting verification',
    refunded: 'Deposit refunded',
    'needs-review': 'Needs review',
  }
  const depositVerified = $derived(['active', 'return-started', 'refund-pending', 'refunded'].includes(deposit.status))
  const returnRecorded = $derived(['return-started', 'refund-pending', 'refunded'].includes(deposit.status))
  const refundVerified = $derived(deposit.status === 'refunded')
</script>

<article class="receipt" aria-labelledby="receipt-title">
  <header class="receipt-head">
    <div><span class="eyebrow">Loop Receipt</span><h2 id="receipt-title">{deposit.merchant}</h2><p>{deposit.location} · Receipt #{deposit.id}</p></div>
    <div class="amount"><strong>{deposit.amountNim} NIM</strong><span>refundable</span></div>
  </header>

  <div class="item-line"><span class="cup-mark" aria-hidden="true"></span><div><strong>{deposit.item}</strong><span>{deposit.policy}</span></div></div>

  <ol class="timeline">
    <li class:complete={depositVerified}><span class="node" aria-hidden="true"></span><div><strong>{depositVerified ? 'Deposit verified' : 'Deposit not verified'}</strong><small>{deposit.depositTx ? `Transaction ${deposit.depositTx}` : 'Waiting for independent verification'}</small></div></li>
    <li class:complete={returnRecorded}><span class="node" aria-hidden="true"></span><div><strong>{returnRecorded ? 'Return recorded' : 'Return this item'}</strong><small>{returnRecorded ? 'Condition accepted by return staff' : 'Show this receipt at a participating counter'}</small></div></li>
    <li class:complete={refundVerified}><span class="node" aria-hidden="true"></span><div><strong>{refundVerified ? 'Refund verified' : 'Refund follows the return'}</strong><small>{deposit.refundTx ? `Transaction ${deposit.refundTx}` : `${deposit.amountNim} NIM returns to the wallet that paid`}</small></div></li>
  </ol>

  <div class="receipt-status" aria-live="polite"><div><span>Status</span><strong>{labels[deposit.status]}</strong></div><span class:closed={refundVerified} class="stamp">{refundVerified ? 'LOOP\nCLOSED' : 'LOOP\nOPEN'}</span></div>

  {#if deposit.status === 'payment-review' && onPay}
    <button class="primary full" onclick={onPay} disabled={busy}>{busy ? 'Waiting for Nimiq Pay…' : `Pay ${deposit.amountNim} NIM deposit`}</button>
  {/if}
  {#if deposit.status === 'active' && onReturn}
    <button class="primary full" onclick={onReturn}>Start item return</button>
  {/if}
  {#if qrDataUrl}<div class="receipt-qr"><img src={qrDataUrl} alt={`QR code for Loop Receipt ${deposit.id}`} /><span>Scan or enter <strong>{deposit.id}</strong></span></div>{/if}
  <details><summary>Transaction evidence</summary><dl><div><dt>Deposit</dt><dd>{deposit.depositTx ?? 'Not verified'}</dd></div><div><dt>Refund</dt><dd>{deposit.refundTx ?? 'Not verified'}</dd></div></dl></details>
</article>
