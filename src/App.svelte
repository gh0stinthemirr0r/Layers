<script lang="ts">
  import { onMount } from 'svelte';
  import { LayersScene } from './lib/three/LayersScene';
  import { telemetry } from './lib/stores/telemetry.svelte';
  import TopBar from './lib/components/TopBar.svelte';
  import LayerRail from './lib/components/LayerRail.svelte';
  import InspectorDrawer from './lib/components/InspectorDrawer.svelte';
  import TelemetryTicker from './lib/components/TelemetryTicker.svelte';
  import HoverCallout from './lib/components/HoverCallout.svelte';

  let canvasHost: HTMLDivElement | null = null;
  let sceneCtrl: LayersScene | null = null;

  onMount(() => {
    let unlisten: (() => void) | null = null;

    if (canvasHost) {
      sceneCtrl = new LayersScene(canvasHost, {
        onHover: (entity) => {
          telemetry.hoveredEntity = entity;
        },
        onSelectLayer: (layerId) => {
          telemetry.focusLayer(telemetry.focusedLayerId === layerId ? null : layerId);
        },
      });
      telemetry.setSceneHooks(
        (layer, ok) => sceneCtrl?.triggerProbePulse(layer, ok),
        () => sceneCtrl?.triggerSonar()
      );
    }

    telemetry.init().then((fn) => {
      unlisten = fn;
    });

    return () => {
      unlisten?.();
      sceneCtrl?.dispose();
      sceneCtrl = null;
    };
  });

  // Reactive sync between Svelte 5 runes store and imperative Three.js controller
  $effect(() => {
    sceneCtrl?.setViewMode(telemetry.viewMode);
  });
  $effect(() => {
    sceneCtrl?.setSelection(telemetry.selectedLayerIds);
  });
  $effect(() => {
    sceneCtrl?.setFocusedLayer(telemetry.focusedLayerId);
  });
  $effect(() => {
    sceneCtrl?.setHoveredLayerFromUI(telemetry.hoveredLayerFromUI);
  });
  $effect(() => {
    sceneCtrl?.setRunningLayers(new Set(telemetry.runningLayerIds));
  });
  $effect(() => {
    sceneCtrl?.applyResults(telemetry.allResultsList);
  });
  $effect(() => {
    sceneCtrl?.updateTopology(telemetry.activeSecurity, telemetry.currentRun);
  });
  $effect(() => {
    sceneCtrl?.setBloomEnabled(telemetry.bloomEnabled);
  });
  $effect(() => {
    sceneCtrl?.setAutoOrbit(telemetry.autoOrbit);
  });
</script>

<div class="viewport">
  <div class="canvas-stage" bind:this={canvasHost}></div>
  <div class="vignette" aria-hidden="true"></div>

  <TopBar onResetCamera={() => sceneCtrl?.resetCamera()} />
  <LayerRail />
  <InspectorDrawer />
  <TelemetryTicker />
  <HoverCallout />
</div>

<style>
  .viewport {
    position: relative;
    width: 100vw;
    height: 100vh;
    overflow: hidden;
    background: #060911;
  }

  .canvas-stage {
    position: absolute;
    inset: 0;
    z-index: 1;
  }

  .vignette {
    position: absolute;
    inset: 0;
    pointer-events: none;
    z-index: 2;
    background: radial-gradient(circle at 50% 48%, transparent 50%, rgba(2, 4, 10, 0.72) 100%);
  }
</style>
