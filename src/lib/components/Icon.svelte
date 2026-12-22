<script lang="ts" module>
  const PATHS = {
    diagnostics: 'M8 1.8 14.2 5 8 8.2 1.8 5zM1.8 8 8 11.2 14.2 8M1.8 11 8 14.2 14.2 11',
    network: 'M5.75 1.75h4.5v3.5h-4.5zM1.75 10.75h4.5v3.5h-4.5zM9.75 10.75h4.5v3.5h-4.5zM8 5.25V8M4 10.75V8h8v2.75',
    security: 'M8 1.6 13.5 3.7v4c0 3.2-2.2 5.6-5.5 6.7-3.3-1.1-5.5-3.5-5.5-6.7v-4zM5.6 7.9l1.7 1.7 3.2-3.4',
    history: 'M8 14.25a6.25 6.25 0 1 0-6.25-6.25c0 1.7.7 3.3 1.8 4.4M1.75 13.25h2.5v-2.5M8 4.5V8l2.4 1.6',
    settings: 'M1.75 4.5h7M12.25 4.5h2M1.75 11.5h2M7.25 11.5h7M8.75 4.5a1.75 1.75 0 1 0 3.5 0 1.75 1.75 0 1 0-3.5 0M3.75 11.5a1.75 1.75 0 1 0 3.5 0 1.75 1.75 0 1 0-3.5 0',
    play: 'M4.5 2.75 13 8l-8.5 5.25z',
    stop: 'M4 4h8v8H4z',
    chevron: 'M6 3.5 10.5 8 6 12.5',
    chevronDown: 'M3.5 6 8 10.5 12.5 6',
    chevronUp: 'M3.5 10 8 5.5l4.5 4.5',
    back: 'M7 3 2 8l5 5M2 8h12',
    export: 'M8 10.25V1.75M4.75 7 8 10.25 11.25 7M2 10.5v3.75h12V10.5',
    close: 'M3.5 3.5l9 9M12.5 3.5l-9 9',
    ok: 'M3 8.5 6.3 11.8 13 4.6',
    warn: 'M8 2.2 14.6 13.6H1.4zM8 6.4v3.4M8 11.5v.3',
    bad: 'M8 1.75a6.25 6.25 0 1 0 0 12.5 6.25 6.25 0 0 0 0-12.5M5.7 5.7l4.6 4.6M10.3 5.7l-4.6 4.6',
    idle: 'M4 8h8',
    sun: 'M8 5.25a2.75 2.75 0 1 0 0 5.5 2.75 2.75 0 0 0 0-5.5M8 1v1.5M8 13.5V15M1 8h1.5M13.5 8H15M3.05 3.05l1.06 1.06M11.89 11.89l1.06 1.06M3.05 12.95l1.06-1.06M11.89 4.11l1.06-1.06',
    moon: 'M13.5 9.7A6 6 0 0 1 6.3 2.5a6 6 0 1 0 7.2 7.2z',
    log: 'M2 3.5h12M2 8h12M2 12.5h7',
  } as const;
  export type IconName = keyof typeof PATHS;
</script>

<script lang="ts">
  let { name, size = 16 }: { name: IconName; size?: number } = $props();
</script>

<svg
  width={size}
  height={size}
  viewBox="0 0 16 16"
  fill={name === 'play' || name === 'stop' ? 'currentColor' : 'none'}
  stroke="currentColor"
  stroke-width="1.4"
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"
>
  <path d={PATHS[name]} />
</svg>

<style>
  svg {
    display: block;
    flex-shrink: 0;
  }
</style>
