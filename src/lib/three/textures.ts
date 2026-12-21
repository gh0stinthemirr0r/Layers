import * as THREE from 'three';
import { LAYER_PALETTE } from './palette';

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export function createLayerFaceTexture(layerId: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const pal = LAYER_PALETTE[layerId] ?? LAYER_PALETTE[5];

  // Deep translucent glass base
  const bg = ctx.createRadialGradient(size / 2, size / 2, 24, size / 2, size / 2, size * 0.6);
  bg.addColorStop(0, `${pal.hex}2a`);
  bg.addColorStop(0.6, '#09101ecc');
  bg.addColorStop(1, '#04070fee');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  // Subtle architectural grid
  ctx.strokeStyle = `${pal.hex}26`;
  ctx.lineWidth = 1;
  const step = 32;
  for (let i = step; i < size; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 16);
    ctx.lineTo(i, size - 16);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(16, i);
    ctx.lineTo(size - 16, i);
    ctx.stroke();
  }

  // Unique motif per OSI layer
  ctx.save();
  ctx.strokeStyle = pal.hex;
  ctx.fillStyle = pal.hex;
  ctx.globalAlpha = 0.65;
  ctx.lineWidth = 2.2;

  switch (layerId) {
    case 1: {
      // Physical: sinusoidal signal waves & carrier bars
      for (let w = 0; w < 3; w++) {
        ctx.beginPath();
        const yOff = 175 + w * 80;
        for (let x = 52; x <= size - 52; x += 6) {
          const y = yOff + Math.sin(x * 0.045 + w * 1.4) * (18 + w * 4);
          if (x === 52) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      // Carrier pulse dots
      for (let i = 0; i < 8; i++) {
        const bx = 90 + i * 48;
        ctx.fillRect(bx, 110, 6, 26);
        ctx.fillRect(bx, 380, 6, 26);
      }
      break;
    }
    case 2: {
      // Data Link: Ethernet frame blocks & MAC hex bus
      for (let row = 0; row < 4; row++) {
        const y = 128 + row * 72;
        drawRoundedRect(ctx, 72, y, 368, 42, 8);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(148, y);
        ctx.lineTo(148, y + 42);
        ctx.moveTo(232, y);
        ctx.lineTo(232, y + 42);
        ctx.moveTo(378, y);
        ctx.lineTo(378, y + 42);
        ctx.stroke();
      }
      break;
    }
    case 3: {
      // Network: Routing mesh constellation
      const pts: [number, number][] = [
        [256, 256],
        [130, 150],
        [382, 148],
        [120, 355],
        [390, 360],
        [256, 108],
        [256, 405],
      ];
      ctx.globalAlpha = 0.5;
      for (let i = 0; i < pts.length; i++) {
        for (let j = i + 1; j < pts.length; j++) {
          const dist = Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1]);
          if (dist < 240) {
            ctx.beginPath();
            ctx.moveTo(pts[i][0], pts[i][1]);
            ctx.lineTo(pts[j][0], pts[j][1]);
            ctx.stroke();
          }
        }
      }
      ctx.globalAlpha = 0.9;
      for (const [px, py] of pts) {
        ctx.beginPath();
        ctx.arc(px, py, px === 256 && py === 256 ? 14 : 8, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 4: {
      // Transport: Dual parallel TCP/UDP conduit lanes with directional chevrons
      for (let lane = 0; lane < 3; lane++) {
        const y = 152 + lane * 104;
        ctx.beginPath();
        ctx.moveTo(64, y);
        ctx.lineTo(size - 64, y);
        ctx.stroke();
        for (let c = 0; c < 5; c++) {
          const cx = 110 + c * 74;
          ctx.beginPath();
          ctx.moveTo(cx - 10, y - 12);
          ctx.lineTo(cx + 8, y);
          ctx.lineTo(cx - 10, y + 12);
          ctx.stroke();
        }
      }
      break;
    }
    case 5: {
      // Session: Concentric handshake rings & lock ticks
      for (const r of [72, 118, 164]) {
        ctx.beginPath();
        ctx.arc(size / 2, size / 2, r, 0.2, Math.PI * 1.8);
        ctx.stroke();
      }
      for (let a = 0; a < 12; a++) {
        const ang = (a / 12) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(256 + Math.cos(ang) * 148, 256 + Math.sin(ang) * 148);
        ctx.lineTo(256 + Math.cos(ang) * 174, 256 + Math.sin(ang) * 174);
        ctx.stroke();
      }
      break;
    }
    case 6: {
      // Presentation: Cryptographic hex lattice
      const r = 36;
      const dx = r * 1.5;
      const dy = r * Math.sqrt(3);
      for (let row = -2; row <= 2; row++) {
        for (let col = -2; col <= 2; col++) {
          const cx = size / 2 + col * dx;
          const cy = size / 2 + row * dy + (col % 2 === 0 ? 0 : dy / 2);
          if (Math.hypot(cx - 256, cy - 256) < 180) {
            ctx.beginPath();
            for (let k = 0; k < 6; k++) {
              const ang = (Math.PI / 3) * k;
              const px = cx + Math.cos(ang) * (r * 0.85);
              const py = cy + Math.sin(ang) * (r * 0.85);
              if (k === 0) ctx.moveTo(px, py);
              else ctx.lineTo(px, py);
            }
            ctx.closePath();
            ctx.stroke();
          }
        }
      }
      break;
    }
    default: {
      // Application: Modular API dashboard matrix
      const cells = [
        [72, 92, 176, 98],
        [264, 92, 176, 98],
        [72, 206, 368, 120],
        [72, 342, 112, 82],
        [200, 342, 112, 82],
        [328, 342, 112, 82],
      ];
      for (const [x, y, w, h] of cells) {
        drawRoundedRect(ctx, x, y, w, h, 10);
        ctx.fillStyle = `${pal.hex}18`;
        ctx.fill();
        ctx.stroke();
      }
      break;
    }
  }
  ctx.restore();

  // Outer luminous border frame
  drawRoundedRect(ctx, 18, 18, size - 36, size - 36, 26);
  ctx.strokeStyle = pal.glow;
  ctx.lineWidth = 4;
  ctx.globalAlpha = 0.85;
  ctx.stroke();

  // Corner L-brackets
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 3;
  ctx.globalAlpha = 0.55;
  const corner = 44;
  const inset = 30;
  // TL
  ctx.beginPath();
  ctx.moveTo(inset, inset + corner);
  ctx.lineTo(inset, inset);
  ctx.lineTo(inset + corner, inset);
  // TR
  ctx.moveTo(size - inset - corner, inset);
  ctx.lineTo(size - inset, inset);
  ctx.lineTo(size - inset, inset + corner);
  // BL
  ctx.moveTo(inset, size - inset - corner);
  ctx.lineTo(inset, size - inset);
  ctx.lineTo(inset + corner, size - inset);
  // BR
  ctx.moveTo(size - inset - corner, size - inset);
  ctx.lineTo(size - inset, size - inset);
  ctx.lineTo(size - inset, size - inset - corner);
  ctx.stroke();

  // Subtle top label watermark
  ctx.globalAlpha = 0.92;
  ctx.fillStyle = '#e2e8f0';
  ctx.font = '700 44px "JetBrains Mono", "Cascadia Code", monospace';
  ctx.textAlign = 'left';
  ctx.fillText(`L${layerId}`, 48, 80);

  ctx.fillStyle = pal.glow;
  ctx.font = '600 22px "Inter", "Segoe UI", sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(pal.label, size - 48, size - 48);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function createGlowSpriteTexture(hex: string): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(0.25, hex);
  grad.addColorStop(0.55, `${hex}55`);
  grad.addColorStop(1, `${hex}00`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
