import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { Tone } from '../format';

export interface ScenePalette {
  surface: THREE.Color;
  plate: THREE.Color;
  plateLine: THREE.Color;
  plateInk: string;
  plateModule: THREE.Color;
  post: THREE.Color;
  zone: THREE.Color;
  accent: THREE.Color;
  seam: Record<Tone, THREE.Color>;
}

function readPalette(): ScenePalette {
  const css = getComputedStyle(document.documentElement);
  const text = (name: string) => css.getPropertyValue(name).trim();
  const color = (name: string) => new THREE.Color(text(name));
  return {
    surface: color('--surface'),
    plate: color('--plate'),
    plateLine: color('--plate-line'),
    plateInk: text('--plate-ink'),
    plateModule: color('--plate-module'),
    post: color('--post'),
    zone: color('--zone'),
    accent: color('--data'),
    seam: {
      ok: color('--seam-ok'),
      warn: color('--seam-warn'),
      bad: color('--seam-bad'),
      idle: color('--seam-idle'),
    },
  };
}

export interface StageOptions {
  yaw: number;
  pitch: number;
  yawRange: number;
  pitchRange: [number, number];
  onFrame?: () => void;
  onTurned?: (turned: boolean) => void;
}

export interface ScreenPoint {
  x: number;
  y: number;
}

export const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

/** Eases `from` toward `to`, independent of frame rate. Snaps once it is close. */
export function ease(from: number, to: number, dt: number, rate = 9): number {
  const next = from + (to - from) * (1 - Math.exp(-dt * rate));
  return Math.abs(to - next) < 0.002 ? to : next;
}

/** Outline of a rounded rectangle centred on the origin. */
export function roundedRect(width: number, depth: number, radius: number): THREE.Shape {
  const x = width / 2;
  const y = depth / 2;
  const shape = new THREE.Shape();
  shape.moveTo(-x + radius, -y);
  shape.lineTo(x - radius, -y);
  shape.absarc(x - radius, -y + radius, radius, -Math.PI / 2, 0, false);
  shape.lineTo(x, y - radius);
  shape.absarc(x - radius, y - radius, radius, 0, Math.PI / 2, false);
  shape.lineTo(-x + radius, y);
  shape.absarc(-x + radius, y - radius, radius, Math.PI / 2, Math.PI, false);
  shape.lineTo(-x, -y + radius);
  shape.absarc(-x + radius, -y + radius, radius, Math.PI, Math.PI * 1.5, false);
  return shape;
}

/** A flat slab with rounded corners, lying in the xz plane and centred on the origin. */
export function slabGeometry(width: number, depth: number, height: number, radius: number): THREE.ExtrudeGeometry {
  const geometry = new THREE.ExtrudeGeometry(roundedRect(width, depth, radius), {
    depth: height,
    bevelEnabled: false,
    curveSegments: 10,
  });
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(0, -height / 2, 0);
  return geometry;
}

/**
 * Orthographic drawing surface shared by both diagrams.
 *
 * One world unit is one CSS pixel, so models can be lined up with HTML. Frames
 * are drawn only when something changed; an idle diagram costs nothing.
 */
export abstract class Stage {
  protected readonly renderer: THREE.WebGLRenderer;
  protected readonly scene = new THREE.Scene();
  protected readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 8000);
  protected palette = readPalette();
  protected width = 1;
  protected height = 1;
  protected yaw: number;
  protected pitch: number;
  private yawGoal: number;
  private pitchGoal: number;

  private readonly environment: THREE.WebGLRenderTarget;
  private readonly raycaster = new THREE.Raycaster();
  private readonly observer: ResizeObserver;
  private raf = 0;
  private lastTime = 0;
  private drag: { x: number; y: number; yaw: number; pitch: number; moved: boolean } | null = null;

  constructor(
    protected readonly host: HTMLElement,
    protected readonly options: StageOptions
  ) {
    this.yaw = this.yawGoal = options.yaw;
    this.pitch = this.pitchGoal = options.pitch;

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.VSMShadowMap;

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.environment = pmrem.fromScene(new RoomEnvironment(), 0.04);
    pmrem.dispose();
    this.scene.environment = this.environment.texture;
    this.scene.environmentIntensity = 0.6;

    const key = new THREE.DirectionalLight(0xffffff, 0.9);
    key.position.set(-420, 1600, 520);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.left = key.shadow.camera.bottom = -760;
    key.shadow.camera.right = key.shadow.camera.top = 760;
    key.shadow.camera.far = 4000;
    key.shadow.radius = 9;
    key.shadow.blurSamples = 20;
    this.scene.add(key);

    const canvas = this.renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.touchAction = 'none';
    host.appendChild(canvas);
    canvas.addEventListener('pointerdown', this.onPointerDown);
    canvas.addEventListener('pointermove', this.onPointerMove);
    canvas.addEventListener('pointerup', this.onPointerUp);
    canvas.addEventListener('pointercancel', this.onPointerUp);
    canvas.addEventListener('pointerleave', this.onPointerLeave);

    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(host);
  }

  /** Advances animation. Returns true while more frames are needed. */
  protected abstract step(dt: number): boolean;
  protected abstract pickables(): THREE.Object3D[];
  protected abstract onHover(hit: THREE.Object3D | null): void;
  protected abstract onPick(hit: THREE.Object3D | null): void;
  protected abstract onPalette(): void;
  protected onResize(): void {}

  invalidate = (): void => {
    if (this.raf === 0) this.raf = requestAnimationFrame(this.frame);
  };

  refreshPalette(): void {
    this.palette = readPalette();
    this.onPalette();
    this.invalidate();
  }

  resetView(): void {
    this.yawGoal = this.options.yaw;
    this.pitchGoal = this.options.pitch;
    this.options.onTurned?.(false);
    this.invalidate();
  }

  /** Position of a world point in CSS pixels, measured from the top left of the host. */
  toScreen(point: THREE.Vector3): ScreenPoint {
    const p = point.clone().project(this.camera);
    return { x: ((p.x + 1) / 2) * this.width, y: ((1 - p.y) / 2) * this.height };
  }

  /** Unit vector on the floor that points to the right of the screen. */
  protected screenRight(): THREE.Vector3 {
    return new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
  }

  protected resize(): void {
    this.width = Math.max(1, this.host.clientWidth);
    this.height = Math.max(1, this.host.clientHeight);
    this.renderer.setSize(this.width, this.height);
    this.camera.left = -this.width / 2;
    this.camera.right = this.width / 2;
    this.camera.top = this.height / 2;
    this.camera.bottom = -this.height / 2;
    this.camera.updateProjectionMatrix();
    this.onResize();
    // Resizing clears the canvas, so draw now rather than a frame later.
    this.draw();
    this.invalidate();
  }

  private frame = (time: number): void => {
    this.raf = 0;
    const dt = this.lastTime === 0 ? 0.016 : Math.min((time - this.lastTime) / 1000, 0.05);
    const instant = reducedMotion.matches;

    this.yaw = instant ? this.yawGoal : ease(this.yaw, this.yawGoal, dt, 14);
    this.pitch = instant ? this.pitchGoal : ease(this.pitch, this.pitchGoal, dt, 14);
    const turning = this.yaw !== this.yawGoal || this.pitch !== this.pitchGoal;
    const animating = this.step(instant ? 10 : dt);

    this.draw();
    if (turning || animating) {
      this.lastTime = time;
      this.invalidate();
    } else {
      this.lastTime = 0;
    }
  };

  private draw(): void {
    const reach = 3000;
    this.camera.position.set(
      Math.sin(this.yaw) * Math.cos(this.pitch) * reach,
      Math.sin(this.pitch) * reach,
      Math.cos(this.yaw) * Math.cos(this.pitch) * reach
    );
    this.camera.lookAt(0, 0, 0);
    this.camera.updateMatrixWorld();
    this.scene.updateMatrixWorld();
    this.renderer.render(this.scene, this.camera);
    this.options.onFrame?.();
  }

  private hitTest(e: PointerEvent): THREE.Object3D | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const pointer = new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      1 - ((e.clientY - rect.top) / rect.height) * 2
    );
    this.raycaster.setFromCamera(pointer, this.camera);
    return this.raycaster.intersectObjects(this.pickables(), false)[0]?.object ?? null;
  }

  private onPointerDown = (e: PointerEvent): void => {
    if (e.button !== 0) return;
    this.renderer.domElement.setPointerCapture(e.pointerId);
    this.drag = { x: e.clientX, y: e.clientY, yaw: this.yawGoal, pitch: this.pitchGoal, moved: false };
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (!this.drag) {
      const hit = this.hitTest(e);
      this.renderer.domElement.style.cursor = hit ? 'pointer' : 'grab';
      this.onHover(hit);
      return;
    }
    const dx = e.clientX - this.drag.x;
    const dy = e.clientY - this.drag.y;
    if (!this.drag.moved && Math.hypot(dx, dy) < 4) return;
    if (!this.drag.moved) {
      this.drag.moved = true;
      this.onHover(null);
      this.options.onTurned?.(true);
    }
    this.renderer.domElement.style.cursor = 'grabbing';
    const { yaw, yawRange, pitchRange } = this.options;
    this.yawGoal = THREE.MathUtils.clamp(this.drag.yaw - dx * 0.006, yaw - yawRange, yaw + yawRange);
    this.pitchGoal = THREE.MathUtils.clamp(this.drag.pitch + dy * 0.004, ...pitchRange);
    this.invalidate();
  };

  private onPointerUp = (e: PointerEvent): void => {
    const wasDrag = this.drag?.moved;
    const started = this.drag !== null;
    this.drag = null;
    this.renderer.domElement.style.cursor = 'grab';
    if (started && !wasDrag && e.type === 'pointerup') this.onPick(this.hitTest(e));
  };

  private onPointerLeave = (): void => {
    if (!this.drag) this.onHover(null);
  };

  dispose(): void {
    cancelAnimationFrame(this.raf);
    this.observer.disconnect();
    this.scene.traverse((object) => {
      if (!(object instanceof THREE.Mesh || object instanceof THREE.Line)) return;
      object.geometry.dispose();
      for (const material of [object.material].flat()) {
        (material as THREE.MeshBasicMaterial).map?.dispose();
        material.dispose();
      }
    });
    this.environment.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
