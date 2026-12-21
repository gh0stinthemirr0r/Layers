import type { TestStatus } from '../types';

export const LAYER_PALETTE: Record<number, { hex: string; num: number; glow: string; label: string }> = {
  1: { hex: '#ff4d94', num: 0xff4d94, glow: '#ff85b7', label: 'PHYSICAL' },
  2: { hex: '#ff8a3d', num: 0xff8a3d, glow: '#ffb380', label: 'DATA LINK' },
  3: { hex: '#facc15', num: 0xfacc15, glow: '#fde047', label: 'NETWORK' },
  4: { hex: '#34d399', num: 0x34d399, glow: '#6ee7b7', label: 'TRANSPORT' },
  5: { hex: '#22d3ee', num: 0x22d3ee, glow: '#67e8f9', label: 'SESSION' },
  6: { hex: '#60a5fa', num: 0x60a5fa, glow: '#93c5fd', label: 'PRESENTATION' },
  7: { hex: '#a78bfa', num: 0xa78bfa, glow: '#c4b5fd', label: 'APPLICATION' },
};

export const STATUS_COLORS: Record<TestStatus, { hex: string; num: number }> = {
  Passed: { hex: '#34d399', num: 0x34d399 },
  Warning: { hex: '#fbbf24', num: 0xfbbf24 },
  Failed: { hex: '#fb7185', num: 0xfb7185 },
  Mixed: { hex: '#fb923c', num: 0xfb923c },
  Skipped: { hex: '#64748b', num: 0x64748b },
};

export function getLayerColor(layerId: number): number {
  return LAYER_PALETTE[layerId]?.num ?? 0x38bdf8;
}

export function getLayerHex(layerId: number): string {
  return LAYER_PALETTE[layerId]?.hex ?? '#38bdf8';
}

export function getStatusColor(status: TestStatus | undefined): number {
  return status ? STATUS_COLORS[status].num : 0x38bdf8;
}
