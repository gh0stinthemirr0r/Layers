<script lang="ts">
  import { onMount } from 'svelte';
  import { telemetry } from '../stores/telemetry.svelte';
  import { theme } from '../stores/theme.svelte';
  import { StackStage } from '../three/stackStage';

  interface Props {
    /** Vertical centre of each table row in pixels, layer 7 first. */
    rows: number[];
    onunavailable: () => void;
  }
  let { rows, onunavailable }: Props = $props();

  let host: HTMLDivElement;
  let stage = $state.raw<StackStage | null>(null);
  let width = $state(0);
  let turned = $state(false);
  let leaders = $state.raw<{ id: number; path: string }[]>([]);
  let tags = $state.raw<{ index: number; x: number; y: number }[]>([]);

  function onFrame() {
    if (!stage) return;
    if (telemetry.focusedLayerId === null && rows.length === 7) {
      tags = [];
      leaders = rows.map((y, i) => {
        const id = 7 - i;
        const from = stage!.leaderAnchor(id);
        const elbow = Math.min(width, from.x + 14);
        return { id, path: `M${from.x.toFixed(1)} ${from.y.toFixed(1)}L${elbow.toFixed(1)} ${y.toFixed(1)}H${width}` };
      });
    } else {
      leaders = [];
      tags = stage.moduleAnchors();
    }
  }

  onMount(() => {
    try {
      stage = new StackStage(host, {
        onHoverLayer: (id, check) => {
          telemetry.hoveredLayerId = id;
          telemetry.hoveredCheck = check;
        },
        onPickLayer: (id) => {
          if (id !== null) telemetry.focusLayer(id);
        },
        onFrame,
        onTurned: (value) => (turned = value),
      });
    } catch (err) {
      console.warn('3D diagram unavailable', err);
      onunavailable();
    }
    return () => stage?.dispose();
  });

  $effect(() => {
    stage?.setPlates(
      telemetry.layers.map((layer) => ({
        id: layer.id,
        name: layer.short_name,
        status: telemetry.liveResults[layer.id]?.status,
        running: telemetry.runningLayerIds.includes(layer.id),
        included: telemetry.selectedLayerIds.includes(layer.id),
        checks: telemetry.liveResults[layer.id]?.sub_results.map((r) => r.status) ?? [],
      }))
    );
  });
  $effect(() => {
    if (rows.length === 7) stage?.setRows(rows);
  });
  $effect(() => stage?.setFocus(telemetry.focusedLayerId));
  $effect(() => stage?.setHover(telemetry.hoveredLayerId, telemetry.hoveredCheck));
  $effect(() => {
    void theme.resolved;
    stage?.refreshPalette();
  });
</script>

<div class="diagram" bind:clientWidth={width}>
  <div class="canvas" bind:this={host} role="img" aria-label="The seven network layers drawn as a stack of plates. Select a plate to open that layer. The table beside it holds the same information."></div>

  <svg class="leaders" aria-hidden="true">
    {#each leaders as leader (leader.id)}
      <path d={leader.path} class={{ active: telemetry.hoveredLayerId === leader.id }} />
    {/each}
  </svg>

  {#each tags as tag (tag.index)}
    <span class={['tag', telemetry.hoveredCheck === tag.index && 'active']} style:transform="translate({tag.x}px, {tag.y}px)" aria-hidden="true">
      {tag.index + 1}
    </span>
  {/each}

  {#if turned}
    <button type="button" class="btn reset" onclick={() => stage?.resetView()}>Reset view</button>
  {/if}
</div>

<style>
  .diagram {
    position: relative;
    overflow: hidden;
    min-width: 0;
  }

  .canvas,
  .leaders {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }

  .leaders {
    pointer-events: none;
  }

  path {
    fill: none;
    stroke: var(--line-strong);
    stroke-width: 1;
  }

  path.active {
    stroke: var(--data);
    stroke-width: 1.5;
  }

  .tag {
    position: absolute;
    top: -22px;
    left: -9px;
    width: 18px;
    height: 18px;
    border-radius: 50%;
    background: var(--ink);
    color: var(--surface);
    font: 600 12px/18px var(--font-display);
    text-align: center;
    pointer-events: none;
  }

  .tag.active {
    background: var(--data);
  }

  .reset {
    position: absolute;
    bottom: 12px;
    left: 24px;
  }
</style>
