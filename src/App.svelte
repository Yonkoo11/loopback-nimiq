<script lang="ts">
  import { onMount } from 'svelte'
  import { NimiqPayWallet } from './lib/nimiq/provider'
  import type { ProviderSnapshot } from './lib/nimiq/types'
  import { api, type ApiDeposit, type MerchantProgram } from './lib/api/client'
  import { encodeMemo, nimToLunas } from './lib/protocol/loopback'
  import { sampleDeposit, type DepositView } from './lib/state/deposit'
  import LoopReceipt from './lib/ui/LoopReceipt.svelte'
  import ProviderBanner from './lib/ui/ProviderBanner.svelte'
  import QRCode from 'qrcode'

  type View = 'landing' | 'receipt' | 'return' | 'merchant'
  type MerchantTab = 'issue' | 'returns' | 'liabilities'

  const wallet = new NimiqPayWallet()
  let provider: ProviderSnapshot = $state({ phase: 'initializing', language: 'en', detail: 'Looking for Nimiq Pay…' })
  let view: View = $state('landing')
  let merchantTab: MerchantTab = $state('issue')
  let deposit: DepositView = $state({ ...sampleDeposit })
  let returnCode = $state('')
  let returnMessage = $state('')
  let busy = $state(false)
  let operationMessage = $state('')
  let merchant: MerchantProgram | null = $state(null)
  let merchantAuthenticated = $state(false)
  let merchantDeposits: ApiDeposit[] = $state([])
  let qrDataUrl = $state('')
  let apiAvailable: boolean | null = $state(null)
  let program = $state({ displayName: 'Juniper Coffee', locationName: 'Market counter', itemName: '12 oz return cup', depositLuna: 800_000, returnPolicy: 'Return clean or rinsed at this Loopback counter.' })

  onMount(async () => {
    const params = new URLSearchParams(location.search)
    const requestedView = params.get('view')
    if (requestedView === 'merchant' || requestedView === 'return' || requestedView === 'receipt') view = requestedView
    const receiptCode = params.get('receipt')
    provider = await wallet.connect()
    try { apiAvailable = (await api.health()).api } catch { apiAvailable = false }
    if (receiptCode) {
      await loadReceipt(receiptCode)
      view = 'receipt'
    }
  })

  function mapDeposit(value: ApiDeposit): DepositView {
    const statusMap: Record<ApiDeposit['state'], DepositView['status']> = {
      PAYMENT_PENDING: 'payment-review', VERIFYING: 'verifying', ACTIVE: 'active', RETURN_STARTED: 'return-started',
      REFUND_PENDING: 'refund-pending', REFUNDED: 'refunded', REVIEW_REQUIRED: 'needs-review', REFUND_DUE: 'needs-review',
    }
    return { id: value.shortId, merchant: value.merchantName, location: value.locationName, item: value.itemName, amountNim: value.depositLuna / 100_000, policy: value.policy, status: statusMap[value.state], depositTx: value.depositTxHash, refundTx: value.refundTxHash, version: value.version, merchantAddress: value.merchantAddress, customerAddress: value.customerAddress }
  }

  async function loadReceipt(code: string) {
    busy = true
    try {
      const value = await api.deposit(code.trim().toUpperCase())
      deposit = mapDeposit(value)
      returnCode = value.shortId
      qrDataUrl = await QRCode.toDataURL(`${location.origin}/?receipt=${value.shortId}`, { width: 240, margin: 1, color: { dark: '#102e20', light: '#fffdf6' } })
      returnMessage = ''
    } catch (error) {
      returnMessage = error instanceof Error ? error.message : 'Receipt could not be loaded.'
      throw error
    } finally { busy = false }
  }

  function startReturn() {
    view = 'return'
    returnCode = deposit.id
  }

  async function verifyReturn() {
    if (!apiAvailable) {
      returnMessage = 'Receipt not found. The Loopback verifier is currently unavailable.'
      return
    }
    try {
      await loadReceipt(returnCode)
      returnMessage = deposit.status === 'active' ? 'Receipt verified. Merchant authentication is required to record the physical return.' : `Receipt is ${deposit.status.replaceAll('-', ' ')}.`
    } catch { returnMessage = 'Receipt not found. Check the code and try again.' }
  }

  async function payDeposit() {
    if (provider.phase !== 'ready' || !deposit.merchantAddress) return
    busy = true
    operationMessage = ''
    try {
      const result = await wallet.sendWithData({ recipient: deposit.merchantAddress, valueLunas: nimToLunas(deposit.amountNim), memo: encodeMemo({ version: 'LB1', kind: 'D', depositId: deposit.id }) })
      if (!result.ok) throw new Error(result.message)
      const pending = await api.paymentCandidate(deposit.id, result.serializedTransaction, deposit.version ?? 0)
      deposit = mapDeposit(pending)
      await waitForVerification('deposit')
    } catch (error) { operationMessage = error instanceof Error ? error.message : 'Deposit payment failed.' }
    finally { busy = false }
  }

  async function authenticateMerchant() {
    if (provider.phase !== 'ready' || !provider.account || !provider.blockNumber) return
    busy = true
    operationMessage = ''
    try {
      const challenge = await api.challenge(provider.account, provider.blockNumber)
      const signed = await wallet.sign(challenge.message)
      await api.session(challenge.id, signed.publicKey, signed.signature)
      merchantAuthenticated = true
      merchant = await api.merchant()
      merchantDeposits = await api.merchantDeposits()
      operationMessage = 'Merchant wallet verified.'
    } catch (error) { operationMessage = error instanceof Error ? error.message : 'Merchant authentication failed.' }
    finally { busy = false }
  }

  async function saveProgram() {
    busy = true
    try {
      merchant = await api.setupMerchant(program)
      operationMessage = 'Return program saved. The policy will be snapshotted on every issue.'
    } catch (error) { operationMessage = error instanceof Error ? error.message : 'Program setup failed.' }
    finally { busy = false }
  }

  async function issueRealDeposit() {
    busy = true
    try {
      const value = await api.issueDeposit()
      deposit = mapDeposit(value)
      qrDataUrl = await QRCode.toDataURL(`${location.origin}/?receipt=${value.shortId}`, { width: 240, margin: 1 })
      merchantDeposits = await api.merchantDeposits()
      view = 'receipt'
      operationMessage = 'Customer receipt created. Have the customer open or scan it in Nimiq Pay.'
    } catch (error) { operationMessage = error instanceof Error ? error.message : 'Deposit issue failed.' }
    finally { busy = false }
  }

  async function recordGoodReturn() {
    busy = true
    try {
      const value = await api.recordReturn(deposit.id, deposit.version ?? 0, 'GOOD')
      deposit = mapDeposit(value)
      returnMessage = 'Return recorded. Review the exact wallet and amount before approving the refund.'
    } catch (error) { returnMessage = error instanceof Error ? error.message : 'Return could not be recorded.' }
    finally { busy = false }
  }

  async function approveRefund() {
    if (provider.phase !== 'ready' || !deposit.customerAddress) return
    busy = true
    try {
      const result = await wallet.sendWithData({ recipient: deposit.customerAddress, valueLunas: nimToLunas(deposit.amountNim), memo: encodeMemo({ version: 'LB1', kind: 'R', depositId: deposit.id }) })
      if (!result.ok) throw new Error(result.message)
      const pending = await api.refundCandidate(deposit.id, result.serializedTransaction, deposit.version ?? 0)
      deposit = mapDeposit(pending)
      await waitForVerification('refund')
    } catch (error) { returnMessage = error instanceof Error ? error.message : 'Refund failed.' }
    finally { busy = false }
  }

  async function waitForVerification(kind: 'deposit' | 'refund') {
    for (let attempt = 0; attempt < 12; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, attempt === 0 ? 1000 : 2500))
      try {
        const value = kind === 'deposit' ? await api.verifyDeposit(deposit.id) : await api.verifyRefund(deposit.id)
        deposit = mapDeposit(value)
        operationMessage = kind === 'deposit' ? 'Deposit independently verified on Nimiq.' : 'Refund independently verified. The loop is closed.'
        return
      } catch (error) {
        if (error instanceof Error && !/NOT_FOUND|NOT_INCLUDED/.test(error.message)) throw error
      }
    }
    operationMessage = 'Transaction broadcast. Verification is still pending; refresh this receipt shortly.'
  }


  async function scanQrFile(event: Event) {
    const input = event.currentTarget as HTMLInputElement
    const file = input.files?.[0]
    if (!file || !('BarcodeDetector' in window)) { returnMessage = 'Camera decoding is unavailable here. Enter the receipt code manually.'; return }
    try {
      const detector = new (window as unknown as { BarcodeDetector: new (options: { formats: string[] }) => { detect(source: ImageBitmap): Promise<Array<{ rawValue: string }>> } }).BarcodeDetector({ formats: ['qr_code'] })
      const results = await detector.detect(await createImageBitmap(file))
      const raw = results[0]?.rawValue ?? ''
      returnCode = new URL(raw, location.origin).searchParams.get('receipt') ?? raw
      await verifyReturn()
    } catch { returnMessage = 'QR could not be read. Enter the receipt code manually.' }
  }
</script>

<svelte:head><title>Loopback · Refundable NIM deposits</title></svelte:head>
<a class="skip-link" href="#main">Skip to content</a>

<div class:landing-shell={view === 'landing'} class="app-shell">
  <header class:landing-header={view === 'landing'} class="app-header">
    <a class="brand" href="/" aria-label="Loopback home"><img class="brand-loop" src="/logo-mark.svg" alt="" />Loopback</a>
    {#if view === 'landing'}
      <nav class="site-nav" aria-label="Site navigation"><a href="#how">How it works</a><a href="#roles">For merchants</a><a href="#nimiq">Why Nimiq</a></nav>
      <button class="header-action" onclick={() => view = 'receipt'}>Try the demo</button>
    {:else}
      <button class="role-label back-home" onclick={() => view = 'landing'}>← Back to overview</button>
    {/if}
  </header>

  {#if view !== 'landing'}<ProviderBanner {provider} />{/if}
  {#if view !== 'landing' && apiAvailable === false}<div class="inline-message" role="alert">Loopback API is unavailable. Financial actions are disabled until the verifier and database are reachable.</div>{/if}
  {#if operationMessage}<div class="operation-message" aria-live="polite">{operationMessage}</div>{/if}

  <main id="main">
    {#if view === 'landing'}
      <section class="landing-hero">
        <div class="hero-copy">
          <span class="eyebrow">Refundable deposits in NIM</span>
          <h1>One cup out.<br />One deposit back.</h1>
          <p class="hero-lede">Loopback gives reusable items a portable receipt. Customers pay a refundable NIM deposit, return the item, and receive NIM back after verification.</p>
          <div class="hero-actions"><button class="primary" onclick={() => view = 'receipt'}>Explore the customer flow</button><button class="text-action" onclick={() => view = 'merchant'}>Open merchant workspace <span aria-hidden="true">→</span></button></div>
          <dl class="hero-proof"><div><dt>Paid in</dt><dd>NIM</dd></div><div><dt>Returned to</dt><dd>Paying wallet</dd></div><div><dt>Proof</dt><dd>Deposit + refund</dd></div></dl>
        </div>
        <div class="hero-demo" aria-label="Interactive Loop Receipt preview">
          <div class="preview-bar"><span><i aria-hidden="true"></i>Interactive preview</span><button onclick={() => view = 'receipt'}>Open full demo</button></div>
          <LoopReceipt {deposit} />
        </div>
      </section>

      <section id="how" class="story-section loop-story">
        <header class="section-heading"><span class="eyebrow">The whole loop</span><h2>Three moments. One receipt.</h2><p>The money and the physical item stay understandable from counter handoff to verified refund.</p></header>
        <ol class="story-steps"><li><span>01</span><div><h3>Pay the deposit</h3><p>Nimiq Pay shows the merchant, amount, and Loopback reference before the customer approves.</p></div><strong>8 NIM →</strong></li><li><span>02</span><div><h3>Return the item</h3><p>Staff scan the Loop Receipt or enter its short code, then record the item’s condition.</p></div><strong>↺ CUP</strong></li><li><span>03</span><div><h3>Get NIM back</h3><p>The refund returns to the wallet that paid. Loopback closes only after independent verification.</p></div><strong>← 8 NIM</strong></li></ol>
      </section>

      <section id="roles" class="story-section role-section">
        <div class="role-copy"><span class="eyebrow inverse">Two sides, one source of truth</span><h2>Simple for customers.<br />Operational for merchants.</h2><p>Customers see one portable receipt. Merchants see what is still out, what came back, and what must be refunded.</p><button class="lime-action" onclick={() => view = 'merchant'}>Explore the merchant workspace</button></div>
        <div class="role-ledger" aria-label="Example merchant liability ledger"><header><span>Juniper Coffee / Market</span><strong>42 NIM open</strong></header><div><span><b>#7K4M · 12 oz cup</b>Issued today, 14:08</span><strong>8 NIM</strong><em>Active</em></div><div><span><b>#2F9C · Food bowl</b>Return accepted</span><strong>18 NIM</strong><em class="due">Refund due</em></div><div><span><b>#6A1D · 20 oz cup</b>Issued yesterday</span><strong>12 NIM</strong><em>Active</em></div></div>
      </section>

      <section id="nimiq" class="story-section chain-section">
        <header class="section-heading"><span class="eyebrow">Why Nimiq</span><h2>The payment rail is part of the product.</h2><p>Remove Nimiq Pay and the deposit, wallet identity, transaction evidence, and direct refund stop working.</p></header>
        <div class="chain-path"><div><span class="chain-icon" aria-hidden="true">N</span><h3>Native approval</h3><p>Every deposit and refund is confirmed through Nimiq Pay’s wallet interface.</p></div><span class="path-arrow" aria-hidden="true">→</span><div><span class="chain-icon" aria-hidden="true">#</span><h3>Bound receipt</h3><p>An LB1 reference joins the transaction to one immutable deposit policy.</p></div><span class="path-arrow" aria-hidden="true">→</span><div><span class="chain-icon" aria-hidden="true">✓</span><h3>Independent proof</h3><p>Success appears only after recipient, amount, memo, network, and inclusion match.</p></div></div>
      </section>

      <section class="story-section safety-section">
        <div><span class="eyebrow">Designed for the awkward moments</span><h2>No false success.<br />No duplicate refund.</h2></div><ul><li><span aria-hidden="true">✓</span> Wallet rejection keeps a safe retry state.</li><li><span aria-hidden="true">✓</span> Camera denial always has manual-code fallback.</li><li><span aria-hidden="true">✓</span> Repeated returns get one deterministic result.</li><li><span aria-hidden="true">✓</span> Transaction evidence stays attached to the receipt.</li></ul>
      </section>

      <section class="final-cta"><span class="return-ring" aria-hidden="true">↺</span><span class="eyebrow inverse">Bring the deposit back</span><h2>Make reusable packaging<br />easier to trust.</h2><p>Explore the complete customer and merchant experience in browser preview. Real wallet actions require Nimiq Pay.</p><div><button class="lime-action" onclick={() => view = 'receipt'}>Try the customer flow</button><button class="outline-light" onclick={() => view = 'merchant'}>Open merchant workspace</button></div></section>

      <footer class="site-footer"><a class="brand footer-brand" href="/"><img class="brand-loop" src="/logo-mark.svg" alt="" />Loopback</a><p>Refundable deposits in NIM. Built for Nimiq Pay.</p><span>Browser preview · No transaction sent</span></footer>
    {:else if view === 'receipt'}
      <section class="customer-layout">
        <header class="page-intro"><span class="eyebrow">Your open loop</span><h1>One cup out.<br />One deposit back.</h1><p>The receipt keeps the payment, physical return, and verified refund in one place.</p></header>
        <LoopReceipt {deposit} onReturn={startReturn} onPay={provider.phase === 'ready' && apiAvailable ? payDeposit : undefined} {qrDataUrl} {busy} />
      </section>
    {:else if view === 'return'}
      <section class="flow-page narrow">
        <button class="back" onclick={() => view = 'receipt'}>← Back to receipt</button>
        <span class="eyebrow">Return counter</span><h1>Bring the item back into the loop.</h1>
        <div class="return-card">
          <div class="step-count">1 <span>of 2</span></div>
          <h2>Confirm the receipt</h2><p>Scan the receipt QR at the counter or enter its short code.</p>
          <label for="return-code">Receipt code</label>
          <div class="input-action"><input id="return-code" bind:value={returnCode} maxlength="20" autocomplete="off" /><label class="secondary scan-file">Scan QR<input type="file" accept="image/*" capture="environment" onchange={scanQrFile} /></label></div>
          <button class="primary full" onclick={verifyReturn} disabled={busy}>Check receipt</button>
          {#if returnMessage}<div class="inline-message" aria-live="polite">{returnMessage}</div>{/if}
          {#if deposit.status === 'active' && merchantAuthenticated}<button class="primary full" onclick={recordGoodReturn} disabled={busy}>Record good return</button>{/if}
          {#if deposit.status === 'active' && !merchantAuthenticated}<button class="secondary full" onclick={authenticateMerchant} disabled={provider.phase !== 'ready' || busy}>Authenticate merchant to continue</button>{/if}
        </div>
        {#if deposit.status === 'return-started'}
          <div class="return-card review"><div class="step-count">2 <span>of 2</span></div><h2>Merchant refund review</h2><dl class="review-list"><div><dt>Customer receives</dt><dd>{deposit.amountNim} NIM</dd></div><div><dt>Paying wallet</dt><dd>{deposit.customerAddress ? `${deposit.customerAddress.slice(0, 12)}…` : 'Original sender'}</dd></div><div><dt>Receipt</dt><dd>#{deposit.id}</dd></div></dl><button class="primary full" onclick={approveRefund} disabled={!merchantAuthenticated || provider.phase !== 'ready' || busy}>{busy ? 'Waiting for confirmation…' : `Approve ${deposit.amountNim} NIM refund`}</button><p class="safety-note">Nimiq Pay shows the native confirmation. Loopback remains pending until the independent RPC verifier confirms exact transaction semantics.</p></div>
        {/if}
      </section>
    {:else}
      <section class="merchant-layout">
        <aside class="merchant-sidebar"><div><span class="eyebrow inverse">{merchant?.displayName ?? 'Loopback merchant'}</span><h1>{merchant?.locationName ?? 'Return counter'}</h1></div><nav aria-label="Merchant tasks"><button class:active={merchantTab === 'issue'} onclick={() => merchantTab = 'issue'}>Issue deposit</button><button class:active={merchantTab === 'returns'} onclick={() => merchantTab = 'returns'}>Accept return</button><button class:active={merchantTab === 'liabilities'} onclick={() => merchantTab = 'liabilities'}>Liabilities <span>{merchantDeposits.filter((value) => value.state !== 'REFUNDED').reduce((sum, value) => sum + value.depositLuna, 0) / 100_000} NIM</span></button></nav><div class="wallet-id"><span>Shift wallet</span><strong>{provider.account ? `${provider.account.slice(0, 8)}…` : 'Not connected'}</strong></div></aside>
        <div class="merchant-main">
          {#if !merchantAuthenticated}
            <header class="merchant-head"><div><span class="eyebrow">Merchant identity</span><h2>Verify the wallet that receives deposits.</h2></div></header>
            <div class="merchant-empty"><span class="scan-frame" aria-hidden="true">N</span><h3>Sign in with Nimiq Pay</h3><p>Loopback requests account consent, checks consensus and block height, then verifies a single-use signed challenge. No password or private key is stored.</p><button class="primary" onclick={authenticateMerchant} disabled={provider.phase !== 'ready' || busy}>{provider.phase === 'ready' ? 'Verify merchant wallet' : 'Open inside Nimiq Pay'}</button></div>
          {:else if !merchant}
            <header class="merchant-head"><div><span class="eyebrow">One-time setup</span><h2>Create the return program.</h2></div><span class="secure-label">Saved to the merchant wallet</span></header>
            <section class="return-card program-form">
              <label>Merchant name<input bind:value={program.displayName} /></label>
              <label>Location<input bind:value={program.locationName} /></label>
              <label>Reusable item<input bind:value={program.itemName} /></label>
              <label>Deposit in Luna<input type="number" min="1" bind:value={program.depositLuna} /></label>
              <label>Return policy<textarea bind:value={program.returnPolicy}></textarea></label>
              <button class="primary full" onclick={saveProgram} disabled={busy}>Save return program</button>
            </section>
          {:else if merchantTab === 'issue'}
            <header class="merchant-head"><div><span class="eyebrow">Counter mode / Issue</span><h2>What is leaving the counter?</h2></div><span class="secure-label">Policy locked on issue</span></header>
            <div class="merchant-grid"><section class="ledger-panel"><header><h3>Active program</h3><span>Policy snapshots on issue</span></header><div class="item-grid"><button class:selected={true}><strong>{merchant.depositLuna / 100_000} NIM</strong><b>{merchant.itemName}</b><span>{merchant.locationName}</span></button></div></section><aside class="issue-summary"><span class="eyebrow">Issue summary</span><h3>{merchant.itemName}</h3><div class="summary-amount"><span>Refundable deposit</span><strong>{merchant.depositLuna / 100_000} NIM</strong></div><p>{merchant.returnPolicy}</p><button class="primary full" onclick={issueRealDeposit} disabled={provider.phase !== 'ready' || busy}>{busy ? 'Creating receipt…' : 'Create customer receipt'}</button><button class="secondary full" onclick={() => merchantTab = 'returns'}>Scan a return instead</button></aside></div>
          {:else if merchantTab === 'returns'}
            <header class="merchant-head"><div><span class="eyebrow">Counter mode / Return</span><h2>Scan first. Refund second.</h2></div></header><div class="merchant-empty"><span class="scan-frame" aria-hidden="true">⌗</span><h3>Ready for a Loop Receipt</h3><p>Use the camera or enter the short code. Duplicate and completed receipts produce the existing authoritative result.</p><label class="primary scan-file">Scan receipt QR<input type="file" accept="image/*" capture="environment" onchange={scanQrFile} /></label><div class="input-action"><input aria-label="Receipt code" bind:value={returnCode} maxlength="20" /><button class="secondary" onclick={async () => { await verifyReturn(); view = 'return' }}>Enter code</button></div></div>
          {:else}
            <header class="merchant-head"><div><span class="eyebrow">Ledger / Open loops</span><h2>Outstanding deposit liability</h2></div><strong class="total">{merchantDeposits.filter((value) => value.state !== 'REFUNDED').reduce((sum, value) => sum + value.depositLuna, 0) / 100_000} NIM</strong></header><div class="liability-list">{#each merchantDeposits as value}<button class="liability-row" onclick={() => { deposit = mapDeposit(value); view = value.state === 'ACTIVE' ? 'return' : 'receipt'; returnCode = value.shortId }}><div><b>#{value.shortId} · {value.itemName}</b><span>{value.state.replaceAll('_', ' ').toLowerCase()}</span></div><strong>{value.depositLuna / 100_000} NIM</strong><span class:action={['RETURN_STARTED', 'REFUND_DUE'].includes(value.state)} class="tag">{value.state}</span></button>{:else}<div class="merchant-empty"><h3>No receipts yet</h3><p>Issue the first refundable deposit to begin the ledger.</p></div>{/each}</div>
          {/if}
        </div>
      </section>
    {/if}
  </main>

  {#if view !== 'landing'}<nav class="bottom-nav" aria-label="Primary navigation"><button class:active={view === 'receipt'} onclick={() => view = 'receipt'}><span aria-hidden="true">▤</span>Receipt</button><button class:active={view === 'return'} onclick={startReturn}><span aria-hidden="true">⌗</span>Return</button><button class:active={view === 'merchant'} onclick={() => view = 'merchant'}><span aria-hidden="true">▦</span>Merchant</button></nav>{/if}
</div>
