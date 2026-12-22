<script lang="ts">
  import { onMount } from 'svelte';
  import { formatBytes, formatMs, plural, remoteTargets, severityTone, statusLabel, statusTone, type Tone } from '../format';
  import { telemetry } from '../stores/telemetry.svelte';
  import { theme } from '../stores/theme.svelte';
  import { NetworkStage, type MapLabel, type MapNode } from '../three/networkStage';

  const MAX_ADAPTERS = 6;
  const MAX_TARGETS = 7;
  const MAX_PORTS = 6;
  const MAX_NEIGHBORS = 10;

  interface Item extends MapNode {
    title: string;
    detail: string;
  }

  let host = $state<HTMLDivElement>();
  let stage = $state.raw<NetworkStage | null>(null);
  let labels = $state.raw<MapLabel[]>([]);
  let hostLabel = $state.raw({ x: 0, y: 0 });
  let hovered = $state<string | null>(null);
  let turned = $state(false);
  let available = $state(true);
  let allNeighbors = $state(false);
  /** Rows are too close for two-line labels, for example when the map is tilted flat. */
  let tight = $state(false);

  let security = $derived(telemetry.activeSecurity);
  let adapters = $derived(
    [...(security?.network_details ?? [])].sort(
      (a, b) => Number(b.is_primary) - Number(a.is_primary) || Number(b.status === 'UP') - Number(a.status === 'UP')
    )
  );
  let neighbors = $derived(security?.arp_neighbors ?? []);
  let targets = $derived(remoteTargets(telemetry.currentRun));
  let ports = $derived(
    [...(security?.open_ports ?? [])].sort((a, b) => rank(severityTone(b.risk_level)) - rank(severityTone(a.risk_level)))
  );

  function rank(tone: Tone): number {
    return { bad: 2, warn: 1, ok: 0, idle: 0 }[tone];
  }

  let items = $derived.by<Item[]>(() => [
    ...adapters.slice(0, MAX_ADAPTERS).map((a) => ({
      id: `if:${a.name}`,
      kind: 'interface' as const,
      tone: a.status === 'UP' ? ('ok' as const) : ('idle' as const),
      active: a.status === 'UP',
      title: a.name,
      detail: a.status === 'UP' ? (a.ipv4_addresses[0] ?? 'No IPv4 address') : 'Down',
    })),
    ...targets.slice(0, MAX_TARGETS).map((t) => ({
      id: `to:${t.host}`,
      kind: 'target' as const,
      tone: statusTone(t.status),
      active: statusTone(t.status) !== 'bad',
      title: t.host,
      detail: [t.status === 'Passed' ? '' : statusLabel(t.status), t.latency ? formatMs(t.latency) : '', plural(t.checks, 'check')]
        .filter(Boolean)
        .join(', '),
    })),
    ...ports.slice(0, MAX_PORTS).map((p) => {
      const tone = severityTone(p.risk_level);
      return {
        id: `port:${p.port}`,
        kind: 'port' as const,
        tone: tone === 'idle' ? ('ok' as const) : tone,
        active: true,
        title: String(p.port),
        detail: p.service,
      };
    }),
  ]);

  let hidden = $derived(
    [
      adapters.length > MAX_ADAPTERS && plural(adapters.length - MAX_ADAPTERS, 'more adapter'),
      targets.length > MAX_TARGETS && plural(targets.length - MAX_TARGETS, 'more remote host'),
      ports.length > MAX_PORTS && plural(ports.length - MAX_PORTS, 'more port'),
    ].filter(Boolean)
  );

  function neighborCount(addresses: string[]): number {
    return neighbors.filter((n) => addresses.includes(n.interface)).length;
  }

  onMount(() => {
    try {
      stage = new NetworkStage(host!, {
        onHoverNode: (id) => (hovered = id),
        onFrame: () => {
          if (!stage) return;
          labels = stage.labels();
          tight = (['interface', 'target'] as const).some((kind) => {
            const ys = labels.filter((l) => l.id.startsWith(kind === 'target' ? 'to:' : 'if:')).map((l) => l.y);
            return ys.some((y, i) => i > 0 && Math.abs(y - ys[i - 1]) < 32);
          });
          hostLabel = stage.hostLabel();
        },
        onTurned: (value) => (turned = value),
      });
    } catch (err) {
      console.warn('3D map unavailable', err);
      available = false;
    }
    return () => stage?.dispose();
  });

  $effect(() => stage?.setNodes(items));
  $effect(() => stage?.setHover(hovered));
  $effect(() => {
    void theme.resolved;
    stage?.refreshPalette();
  });
</script>

<div class="page scroll">
  {#if available}
    <section class="map" aria-label="Network map">
      <div class="canvas" bind:this={host} role="img" aria-label="Map of this computer, its network adapters, the remote hosts it contacted and its listening ports. The tables below hold the adapter and neighbor details."></div>

      <span class="label host" style:transform="translate({hostLabel.x}px, {hostLabel.y}px)">
        <span><strong>{telemetry.hostname || 'This computer'}</strong></span>
      </span>
      {#each labels as label (label.id)}
        {const item = $derived(items.find((i) => i.id === label.id))}
        {#if item}
          <span class={['label', item.kind, hovered === item.id && 'active', tight && item.kind !== 'port' && 'tight']} style:transform="translate({label.x}px, {label.y}px)">
            <span>
              <strong>{item.title}</strong>
              <small class={item.tone === 'bad' || item.tone === 'warn' ? item.tone : ''}>{item.detail}</small>
            </span>
          </span>
        {/if}
      {/each}

      <ul class="key">
        <li>Left: network adapters</li>
        <li>Front: listening ports</li>
        <li>Right: hosts contacted in the last run</li>
      </ul>
      {#if telemetry.currentRun === null}
        <p class="hint">Run diagnostics to add the remote hosts.</p>
      {:else if hidden.length > 0}
        <p class="hint">Not drawn: {hidden.join(', ')}.</p>
      {/if}
      {#if turned}
        <button type="button" class="btn reset" onclick={() => stage?.resetView()}>Reset view</button>
      {/if}
    </section>
  {/if}

  <div class="tables">
    <section>
      <h2>Adapters</h2>
      {#if security}
        <table class="data">
          <thead>
            <tr>
              <th>Name</th>
              <th>State</th>
              <th>IPv4 address</th>
              <th>MAC address</th>
              <th class="r">Sent</th>
              <th class="r">Received</th>
              <th class="r">Errors</th>
              <th class="r">Neighbors</th>
            </tr>
          </thead>
          <tbody>
            {#each adapters as a (a.name)}
              <tr
                class={{ active: hovered === `if:${a.name}` }}
                onpointerenter={() => (hovered = `if:${a.name}`)}
                onpointerleave={() => (hovered = null)}
              >
                <td>
                  <strong>{a.name}</strong>
                  <div class="muted">
                    {[a.interface_type, a.is_primary && 'primary', a.ssid && `on ${a.ssid}`, a.signal_strength !== null && `${a.signal_strength}% signal`]
                      .filter(Boolean)
                      .join(', ')}
                  </div>
                </td>
                <td class={a.status === 'UP' ? '' : 'muted'}>{a.status === 'UP' ? 'Up' : 'Down'}</td>
                <td class="mono">{a.ipv4_addresses.join(', ') || '–'}</td>
                <td class="mono">{a.mac_address || '–'}</td>
                <td class="r">{formatBytes(a.tx_bytes)}</td>
                <td class="r">{formatBytes(a.rx_bytes)}</td>
                <td class="r">{a.tx_errors + a.rx_errors}</td>
                <td class="r">{neighborCount(a.ipv4_addresses)}</td>
              </tr>
            {:else}
              <tr><td colspan="8" class="muted">No network adapters found.</td></tr>
            {/each}
          </tbody>
        </table>
      {:else}
        <p class="muted">Reading network adapters…</p>
      {/if}
    </section>

    {#if security}
      <section>
        <h2>Neighbors</h2>
        <p class="about">Devices this computer has recently talked to on the local network.</p>
        <table class="data">
          <thead>
            <tr>
              <th>IP address</th>
              <th>MAC address</th>
              <th>Entry</th>
              <th>Seen from</th>
            </tr>
          </thead>
          <tbody>
            {#each allNeighbors ? neighbors : neighbors.slice(0, MAX_NEIGHBORS) as n, i (i)}
              <tr>
                <td class="mono">{n.ip}</td>
                <td class="mono">{n.mac}</td>
                <td class="entry">{n.entry_type}</td>
                <td>{adapters.find((a) => a.ipv4_addresses.includes(n.interface))?.name ?? n.interface}</td>
              </tr>
            {:else}
              <tr><td colspan="4" class="muted">No neighbors in the ARP table.</td></tr>
            {/each}
          </tbody>
        </table>
        {#if neighbors.length > MAX_NEIGHBORS}
          <button type="button" class="link more" onclick={() => (allNeighbors = !allNeighbors)}>
            {allNeighbors ? `Show first ${MAX_NEIGHBORS}` : `Show all ${neighbors.length} neighbors`}
          </button>
        {/if}
      </section>
    {/if}
  </div>
</div>

<style>
  .entry {
    text-transform: capitalize;
  }

  .more {
    margin-top: 12px;
  }

  .page {
    height: 100%;
  }

  .map {
    position: relative;
    overflow: hidden;
    height: clamp(340px, 56vh, 560px);
    border-bottom: 1px solid var(--line);
  }

  .canvas {
    position: absolute;
    inset: 0;
  }

  /* Labels are positioned from the scene, then offset by the inner span. */
  .label {
    position: absolute;
    top: 0;
    left: 0;
    width: 0;
    height: 0;
    pointer-events: none;
  }

  .label > span {
    position: absolute;
    width: max-content;
    max-width: 210px;
    line-height: 1.3;
  }

  .label strong,
  .label small {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .label strong {
    font-weight: 600;
  }

  .label small {
    color: var(--ink-3);
    font-size: 12px;
  }

  .label small.bad {
    color: var(--bad);
  }

  .label small.warn {
    color: var(--warn);
  }

  .label.tight:not(.active) small {
    display: none;
  }

  .label.active strong {
    color: var(--accent);
  }

  .target > span {
    transform: translateY(-50%);
  }

  .interface > span {
    right: 0;
    text-align: right;
    transform: translateY(-50%);
  }

  .port > span {
    text-align: center;
    transform: translateX(-50%);
  }

  .host > span {
    transform: translate(-50%, -100%);
  }

  .key {
    position: absolute;
    top: 14px;
    left: 24px;
    display: flex;
    gap: 20px;
    color: var(--ink-3);
    font-size: 12px;
  }

  .hint {
    position: absolute;
    top: 14px;
    right: 24px;
    color: var(--ink-3);
    font-size: 12px;
  }

  .reset {
    position: absolute;
    bottom: 12px;
    left: 24px;
  }

  .tables {
    display: grid;
    gap: 32px;
    padding: 24px;
  }

  h2 {
    margin-bottom: 12px;
    font-size: 17px;
  }

  .about {
    margin: -8px 0 12px;
    color: var(--ink-2);
  }

  td strong {
    font-weight: 600;
  }

  tr.active {
    background: var(--surface-2);
  }
</style>
