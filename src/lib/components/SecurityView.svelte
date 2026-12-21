<script lang="ts">
  import { telemetry } from '../stores/telemetry.svelte';

  let sec = $derived(telemetry.activeSecurity);
  let gradeColor = $derived(
    !sec
      ? '#64748b'
      : sec.risk_score <= 20
      ? '#34d399'
      : sec.risk_score <= 45
      ? '#fbbf24'
      : '#fb7185'
  );
</script>

<div class="sec-view">
  {#if sec}
    <div class="risk-hero" style="--gc: {gradeColor}">
      <div class="grade mono">{sec.grade}</div>
      <div class="risk-meta">
        <div class="risk-title">Security Posture</div>
        <div class="risk-sub mono">Risk Score {sec.risk_score}/100 · {sec.open_ports.length} open ports</div>
      </div>
    </div>

    {#if sec.vulnerabilities.length > 0}
      <section>
        <h4>Findings ({sec.vulnerabilities.length})</h4>
        <div class="vuln-list">
          {#each sec.vulnerabilities as v}
            <div class="vuln-card {v.severity.toLowerCase()}">
              <div class="v-head">
                <span class="sev mono">{v.severity}</span>
                <span class="v-title">{v.title}</span>
              </div>
              <p class="v-detail">{v.detail}</p>
              <p class="v-fix"><strong>Fix:</strong> {v.recommendation}</p>
            </div>
          {/each}
        </div>
      </section>
    {/if}

    <section>
      <h4>Open Local Ports ({sec.open_ports.length})</h4>
      {#if sec.open_ports.length === 0}
        <p class="muted-note">No common TCP ports detected listening on 127.0.0.1.</p>
      {:else}
        <div class="port-grid">
          {#each sec.open_ports as p}
            <div class={['port-card', p.is_vulnerable && 'vuln']}>
              <div class="p-top">
                <span class="p-num mono">:{p.port}</span>
                <span class="p-risk mono">{p.risk_level}</span>
              </div>
              <div class="p-svc">{p.service} · {p.latency_ms.toFixed(1)}ms</div>
            </div>
          {/each}
        </div>
      {/if}
    </section>

    <section>
      <h4>Network Interfaces ({sec.network_details.length})</h4>
      <div class="iface-list">
        {#each sec.network_details as iface}
          <div class="iface-card">
            <div class="i-head">
              <span class="i-name">{iface.name}</span>
              <div class="i-tags">
                {#if iface.is_primary}<span class="tag primary">Primary</span>{/if}
                {#if iface.is_vpn}<span class="tag vpn">VPN</span>{/if}
                <span class={['tag', iface.status === 'UP' && 'up']}>{iface.status}</span>
              </div>
            </div>
            <div class="i-ips mono">
              {#if iface.ipv4_addresses.length > 0}
                <div>IPv4: {iface.ipv4_addresses.join(', ')}</div>
              {/if}
              {#if iface.mac_address}
                <div class="muted">MAC: {iface.mac_address}</div>
              {/if}
            </div>
          </div>
        {/each}
      </div>
    </section>
  {:else}
    <p class="muted-note">Run diagnostics to capture full port exposure and security posture.</p>
  {/if}
</div>

<style>
  .sec-view { display: flex; flex-direction: column; gap: 14px; }
  section h4 {
    margin: 0 0 8px;
    font-size: 10.5px;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--text-muted);
  }
  .risk-hero {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 12px;
    border-radius: 12px;
    background: linear-gradient(135deg, color-mix(in srgb, var(--gc) 14%, transparent), rgba(8, 14, 28, 0.72));
    border: 1px solid color-mix(in srgb, var(--gc) 42%, transparent);
  }
  .grade {
    width: 48px;
    height: 48px;
    border-radius: 12px;
    display: grid;
    place-items: center;
    font-size: 20px;
    font-weight: 800;
    color: var(--gc);
    background: color-mix(in srgb, var(--gc) 16%, transparent);
    border: 1px solid color-mix(in srgb, var(--gc) 45%, transparent);
  }
  .risk-title { font-size: 14px; font-weight: 700; }
  .risk-sub { font-size: 11px; color: var(--text-secondary); margin-top: 2px; }

  .vuln-list, .iface-list { display: flex; flex-direction: column; gap: 7px; }
  .vuln-card {
    padding: 9px 10px;
    border-radius: 10px;
    background: rgba(12, 17, 30, 0.72);
    border: 1px solid rgba(148, 163, 184, 0.12);
    border-left: 3px solid #fbbf24;
  }
  .vuln-card.critical, .vuln-card.high { border-left-color: #fb7185; }
  .vuln-card.low { border-left-color: #38bdf8; }
  .v-head { display: flex; align-items: center; gap: 6px; }
  .sev { font-size: 9px; text-transform: uppercase; font-weight: 700; color: #fda4af; }
  .v-title { font-size: 11.5px; font-weight: 600; color: #f1f5f9; }
  .v-detail, .v-fix { margin: 4px 0 0; font-size: 10.5px; color: var(--text-secondary); line-height: 1.4; }
  .v-fix strong { color: #67e8f9; }

  .port-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 7px; }
  .port-card {
    padding: 8px 10px;
    border-radius: 9px;
    background: rgba(8, 14, 26, 0.72);
    border: 1px solid rgba(34, 211, 238, 0.25);
  }
  .port-card.vuln { border-color: rgba(251, 113, 133, 0.45); background: rgba(251, 113, 133, 0.08); }
  .p-top { display: flex; justify-content: space-between; align-items: center; }
  .p-num { font-size: 13px; font-weight: 700; color: #e2e8f0; }
  .p-risk { font-size: 9px; color: var(--text-muted); text-transform: uppercase; }
  .p-svc { font-size: 10.5px; color: var(--text-secondary); margin-top: 3px; }

  .iface-card {
    padding: 8px 10px;
    border-radius: 9px;
    background: rgba(8, 14, 26, 0.65);
    border: 1px solid rgba(148, 163, 184, 0.12);
  }
  .i-head { display: flex; justify-content: space-between; align-items: center; gap: 6px; }
  .i-name { font-size: 11.5px; font-weight: 600; color: #f1f5f9; }
  .i-tags { display: flex; gap: 4px; }
  .tag {
    font-size: 9px;
    padding: 1px 6px;
    border-radius: 99px;
    background: rgba(100, 116, 139, 0.22);
    color: #cbd5e1;
  }
  .tag.up { background: rgba(52, 211, 153, 0.18); color: #6ee7b7; }
  .tag.primary { background: rgba(56, 189, 248, 0.18); color: #7dd3fc; }
  .tag.vpn { background: rgba(167, 139, 250, 0.2); color: #c4b5fd; }
  .i-ips { margin-top: 5px; font-size: 10px; color: var(--text-secondary); line-height: 1.4; }
  .muted { color: var(--text-muted); }
  .muted-note { font-size: 11.5px; color: var(--text-muted); margin: 0; }
</style>
