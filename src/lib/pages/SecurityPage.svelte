<script lang="ts">
  import { formatDateTime, formatMs, plural, severityTone } from '../format';
  import Icon from '../components/Icon.svelte';
  import { telemetry } from '../stores/telemetry.svelte';

  const ORDER = ['critical', 'high', 'medium', 'low'];

  let security = $derived(telemetry.activeSecurity);
  let findings = $derived(
    [...(security?.vulnerabilities ?? [])].sort(
      (a, b) => ORDER.indexOf(a.severity.toLowerCase()) - ORDER.indexOf(b.severity.toLowerCase())
    )
  );
  let serious = $derived(findings.filter((f) => severityTone(f.severity) === 'bad').length);

  let headline = $derived(
    serious > 0
      ? `${plural(serious, 'finding')} to act on`
      : findings.length > 0
        ? plural(findings.length, 'minor finding')
        : 'No findings'
  );
</script>

<div class="page scroll">
  {#if security}
    <section class="verdict">
      <div class="grade">
        <span class="sr-only">Security grade</span>
        {security.grade}
      </div>
      <div>
        <h2>{headline}</h2>
        <p>
          Risk score {security.risk_score} out of 100, where lower is better.
          {plural(security.open_ports.length, 'port')} listening. Scanned {formatDateTime(security.scanned_at)}.
        </p>
      </div>
    </section>

    <section class="block">
      <h3>Findings</h3>
      {#if findings.length === 0}
        <p class="muted">The scan found nothing to fix.</p>
      {:else}
        <ul class="findings">
          {#each findings as finding, i (i)}
            <li>
              <span class={['severity', severityTone(finding.severity)]}>
                <Icon name={severityTone(finding.severity)} size={14} />
                {finding.severity}
              </span>
              <div>
                <strong>{finding.title}</strong>
                <p>{finding.detail}</p>
              </div>
              <p class="fix"><span>What to do</span>{finding.recommendation}</p>
            </li>
          {/each}
        </ul>
      {/if}
    </section>

    <section class="block">
      <h3>Listening ports</h3>
      <p class="about">
        These ports accepted a connection from this computer itself. Your firewall may still block them from the network.
      </p>
      <table class="data">
        <thead>
          <tr>
            <th>Port</th>
            <th>Service</th>
            <th>Risk if exposed</th>
            <th class="r">Response</th>
            <th>Advice</th>
          </tr>
        </thead>
        <tbody>
          {#each security.open_ports as port (port.port)}
            <tr>
              <td class="port">{port.port}<span class="muted">/{port.protocol.toLowerCase()}</span></td>
              <td>{port.service}</td>
              <td><span class={['risk', severityTone(port.risk_level)]}>{port.risk_level}</span></td>
              <td class="r">{formatMs(port.latency_ms)}</td>
              <td>{port.recommendation}</td>
            </tr>
          {:else}
            <tr><td colspan="5" class="muted">None of the common service ports accepted a connection.</td></tr>
          {/each}
        </tbody>
      </table>
    </section>
  {:else}
    <p class="loading muted">Scanning ports and adapters on this computer…</p>
  {/if}
</div>

<style>
  .page {
    height: 100%;
  }

  .verdict {
    display: flex;
    align-items: center;
    gap: 20px;
    min-height: 92px;
    padding: 12px 24px;
    border-bottom: 1px solid var(--line);
  }

  .grade {
    display: grid;
    place-items: center;
    width: 60px;
    height: 60px;
    border: 1px solid var(--line-strong);
    border-radius: var(--r-panel);
    font: 600 28px/1 var(--font-display);
  }

  .bad {
    color: var(--bad);
  }

  .warn {
    color: var(--warn);
  }

  h2 {
    font-size: 26px;
  }

  .verdict p {
    margin-top: 4px;
    color: var(--ink-2);
    font-size: 14px;
  }

  .block {
    padding: 24px 24px 8px;
  }

  h3 {
    margin-bottom: 10px;
    font-size: 17px;
  }

  .about {
    margin: -4px 0 14px;
    color: var(--ink-2);
  }

  .findings {
    border-top: 1px solid var(--line-strong);
  }

  .findings li {
    display: grid;
    grid-template-columns: 96px minmax(0, 1fr) minmax(0, 1fr);
    gap: 20px;
    padding: 14px 0;
    border-bottom: 1px solid var(--line);
  }

  .severity {
    display: flex;
    align-items: center;
    gap: 6px;
    height: 20px;
    font-weight: 600;
  }

  .severity.idle {
    color: var(--ink-2);
  }

  .findings strong {
    font-weight: 600;
  }

  .findings p {
    color: var(--ink-2);
  }

  .fix span {
    display: block;
    color: var(--ink);
    font-weight: 600;
  }

  .port {
    font-family: var(--font-display);
    font-size: 15px;
    font-weight: 600;
  }

  .port .muted {
    font-size: 13px;
    font-weight: 400;
  }

  .risk.bad,
  .risk.warn {
    font-weight: 600;
  }

  .data td:nth-child(5) {
    color: var(--ink-2);
  }

  .loading {
    padding: 24px;
  }
</style>
