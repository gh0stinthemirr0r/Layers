import * as THREE from 'three';
import { statusTone, type Tone } from '../format';
import type { TestStatus } from '../types';
import { ease, reducedMotion, slabGeometry, Stage, type ScreenPoint } from './stage';

const PLATE = 240;
const THICKNESS = 13;
const CORNER = 16;
const MODULE = 17;
const MODULE_HEIGHT = 11;
const MAX_MODULES = 10;
const POST_INSET = 17;

export interface PlateState {
  id: number;
  name: string;
  status?: TestStatus;
  running: boolean;
  included: boolean;
  checks: TestStatus[];
}

export interface StackCallbacks {
  onHoverLayer: (id: number | null, check: number | null) => void;
  onPickLayer: (id: number | null) => void;
  onFrame: () => void;
  onTurned: (turned: boolean) => void;
}

interface Module {
  index: number;
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  cap: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  tone: Tone;
}

interface Plate {
  id: number;
  state: PlateState | null;
  group: THREE.Group;
  body: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  outline: THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicMaterial>;
  seam: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  face: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  modules: Module[];
  signature: string;
  slide: number;
  dim: number;
  lift: number;
}

/** The seven layers as rack plates, with one module on the plate per check. */
export class StackStage extends Stage {
  private readonly root = new THREE.Group();
  private readonly plates: Plate[] = [];
  private readonly posts: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[] = [];
  private readonly moduleGeometry = slabGeometry(MODULE, MODULE, MODULE_HEIGHT, 2);
  private readonly capGeometry = slabGeometry(MODULE - 5, MODULE - 5, 1.2, 1.5);
  private rows: number[] = [];
  private focus: number | null = null;
  private hover: number | null = null;
  private hoverCheck: number | null = null;
  private fit = 1;
  /** 0 while plates follow the table rows, 1 while a layer is pulled out. */
  private detail = 0;
  private pulse = 0;

  constructor(
    host: HTMLElement,
    private readonly callbacks: StackCallbacks
  ) {
    super(host, {
      yaw: Math.PI / 4,
      pitch: 0.42,
      yawRange: 0.62,
      pitchRange: [0.24, 0.8],
      onFrame: callbacks.onFrame,
      onTurned: callbacks.onTurned,
    });
    this.scene.add(this.root);

    const bodyGeometry = slabGeometry(PLATE, PLATE, THICKNESS, CORNER);
    const outlineGeometry = new THREE.EdgesGeometry(bodyGeometry, 40);
    const seamGeometry = slabGeometry(PLATE + 1.4, PLATE + 1.4, 3.2, CORNER + 0.7);
    const faceGeometry = new THREE.PlaneGeometry(PLATE, PLATE).rotateX(-Math.PI / 2);

    for (let id = 1; id <= 7; id++) {
      const group = new THREE.Group();
      const body = new THREE.Mesh(bodyGeometry, new THREE.MeshStandardMaterial({ roughness: 0.72, metalness: 0.08 }));
      body.castShadow = body.receiveShadow = true;
      body.userData = { layer: id };
      const outline = new THREE.LineSegments(outlineGeometry, new THREE.LineBasicMaterial());
      const seam = new THREE.Mesh(seamGeometry, new THREE.MeshBasicMaterial());
      const face = new THREE.Mesh(faceGeometry, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
      face.position.y = THICKNESS / 2 + 0.3;
      group.add(body, outline, seam, face);
      this.root.add(group);
      this.plates.push({ id, state: null, group, body, outline, seam, face, modules: [], signature: '', slide: 0, dim: 0, lift: 0 });
    }

    const postGeometry = new THREE.CylinderGeometry(2.6, 2.6, 1, 14);
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const post = new THREE.Mesh(postGeometry, new THREE.MeshStandardMaterial({ roughness: 0.6 }));
      post.userData = { sx, sz };
      this.posts.push(post);
      this.root.add(post);
    }
    this.onPalette();
  }

  /** Vertical centre of each table row in CSS pixels, layer 7 first. */
  setRows(rows: number[]): void {
    this.rows = rows;
    this.onResize();
    this.invalidate();
  }

  setPlates(states: PlateState[]): void {
    for (const state of states) {
      const plate = this.plates[state.id - 1];
      if (!plate) continue;
      if (plate.state?.name !== state.name) this.paintFace(plate, state);
      plate.state = state;
      const signature = state.checks.join();
      if (signature !== plate.signature) {
        plate.signature = signature;
        this.buildModules(plate, state.checks);
      }
    }
    this.invalidate();
  }

  setFocus(id: number | null): void {
    this.focus = id;
    this.invalidate();
  }

  setHover(id: number | null, check: number | null): void {
    this.hover = id;
    this.hoverCheck = check;
    this.invalidate();
  }

  /** Where the leader line for a layer starts: the plate corner nearest the table. */
  leaderAnchor(id: number): ScreenPoint {
    const right = this.screenRight();
    const half = PLATE / 2 - CORNER;
    const corner = new THREE.Vector3(Math.sign(right.x) * half, 0, Math.sign(right.z) * half).addScaledVector(right, CORNER);
    return this.toScreen(this.plates[id - 1].group.localToWorld(corner));
  }

  /** Screen positions of the numbered modules on the layer that is pulled out. */
  moduleAnchors(): (ScreenPoint & { index: number })[] {
    const plate = this.focus === null ? null : this.plates[this.focus - 1];
    if (!plate) return [];
    return plate.modules.map((m) => ({
      index: m.index,
      ...this.toScreen(plate.group.localToWorld(m.mesh.position.clone().setY(m.mesh.position.y + MODULE_HEIGHT / 2 + 1))),
    }));
  }

  protected pickables(): THREE.Object3D[] {
    return this.plates.flatMap((p) => [p.body, ...p.modules.map((m) => m.mesh)]);
  }

  protected onHover(hit: THREE.Object3D | null): void {
    this.callbacks.onHoverLayer(hit?.userData.layer ?? null, hit?.userData.check ?? null);
  }

  protected onPick(hit: THREE.Object3D | null): void {
    this.callbacks.onPickLayer(hit?.userData.layer ?? null);
  }

  protected onPalette(): void {
    for (const plate of this.plates) {
      if (plate.state) this.paintFace(plate, plate.state);
    }
    for (const post of this.posts) post.material.color.copy(this.palette.post);
  }

  /** Largest plate that clears the edges of the panel, above, below and beside. */
  protected onResize(): void {
    const byWidth = (this.width - 60) / (PLATE * Math.SQRT2);
    const room = this.rows.length === 7 ? Math.min(this.rows[0], this.height - this.rows[6]) - 8 : 75;
    const byHeight = room / ((PLATE / Math.SQRT2) * Math.sin(this.options.pitch) + THICKNESS / 2);
    this.fit = THREE.MathUtils.clamp(Math.min(byWidth, byHeight), 0.5, 1.15);
  }

  /** Engraves the layer number and name along the front edge of the plate. */
  private paintFace(plate: Plate, state: PlateState): void {
    const size = 1024;
    const unit = size / PLATE;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = this.palette.plateInk;
    ctx.textBaseline = 'alphabetic';
    const baseline = size - 15 * unit;
    ctx.font = `600 ${25 * unit}px Bahnschrift, "DIN Alternate", "Segoe UI", sans-serif`;
    ctx.fillText(String(state.id), 32 * unit, baseline);
    const numberWidth = ctx.measureText(String(state.id)).width;
    ctx.font = `400 ${15 * unit}px Bahnschrift, "DIN Alternate", "Segoe UI", sans-serif`;
    ctx.fillText(state.name, 32 * unit + numberWidth + 8 * unit, baseline);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    plate.face.material.map?.dispose();
    plate.face.material.map = texture;
    plate.face.material.needsUpdate = true;
  }

  private buildModules(plate: Plate, checks: TestStatus[]): void {
    for (const m of plate.modules) {
      plate.group.remove(m.mesh);
      m.mesh.material.dispose();
      m.cap.material.dispose();
    }
    // When a layer has more checks than fit, keep the ones with problems.
    const shown = checks
      .map((status, index) => ({ index, tone: statusTone(status) }))
      .sort((a, b) => Number(a.tone === 'ok') - Number(b.tone === 'ok') || a.index - b.index)
      .slice(0, MAX_MODULES)
      .sort((a, b) => a.index - b.index);
    const first = PLATE / 2 - 48;
    const step = Math.min(29, (PLATE - 78) / Math.max(1, shown.length - 1));
    plate.modules = shown.map(({ index, tone }, i) => {
      const mesh = new THREE.Mesh(this.moduleGeometry, new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0.05 }));
      mesh.position.set(PLATE / 2 - 24, THICKNESS / 2 + MODULE_HEIGHT / 2, first - i * step);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.userData = { layer: plate.id, check: index };
      const cap = new THREE.Mesh(this.capGeometry, new THREE.MeshBasicMaterial());
      cap.position.y = MODULE_HEIGHT / 2 + 0.4;
      mesh.add(cap);
      plate.group.add(mesh);
      return { index, mesh, cap, tone };
    });
  }

  private rowCentre(id: number): number {
    const even = this.height / 2 + (4 - id) * Math.min(82, (this.height - 150) / 6);
    return THREE.MathUtils.lerp(this.rows[7 - id] ?? even, even, this.detail);
  }

  protected step(dt: number): boolean {
    let moving = false;
    const go = (from: number, to: number, rate?: number) => {
      const next = ease(from, to, dt, rate);
      if (next !== to) moving = true;
      return next;
    };

    const anyRunning = this.plates.some((p) => p.state?.running);
    if (anyRunning && !reducedMotion.matches) {
      this.pulse += dt;
      moving = true;
    } else {
      this.pulse = 0;
    }

    // With a layer pulled out the rack shrinks, which leaves room for it to slide.
    this.detail = go(this.detail, this.focus === null ? 0 : 1, 8);
    const scale = this.fit * (1 - this.detail * 0.15);
    this.root.position.copy(this.screenRight()).multiplyScalar(22 - (this.width - PLATE * Math.SQRT2 * scale) / 2);

    const slideDistance = 96;
    let top = -Infinity;
    let bottom = Infinity;
    for (const plate of this.plates) {
      const { state } = plate;
      const focused = plate.id === this.focus;
      const hovered = plate.id === this.hover;

      plate.slide = go(plate.slide, focused ? slideDistance : 0, 8);
      plate.dim = go(plate.dim, this.focus !== null && !focused && !hovered ? 0.62 : state && !state.included && !focused ? 0.55 : 0);
      plate.lift = go(plate.lift, hovered && !focused ? 12 : 0, 12);

      // Undo the camera foreshortening so rows and plates share a y position.
      const y = (this.height / 2 - this.rowCentre(plate.id)) / Math.cos(this.pitch);
      plate.group.position.set((plate.slide + plate.lift) * scale, y, 0);
      plate.group.scale.setScalar(scale);
      top = Math.max(top, y);
      bottom = Math.min(bottom, y);

      const { surface, seam, accent } = this.palette;
      // Status stays readable on plates that step back.
      const statusDim = plate.dim * 0.55;
      plate.body.material.color.copy(this.palette.plate).lerp(surface, plate.dim);
      plate.outline.material.color.copy(hovered || focused ? accent : this.palette.plateLine).lerp(surface, plate.dim);
      plate.face.material.opacity = 1 - plate.dim * 0.7;
      const seamColor = plate.seam.material.color;
      if (state?.running) {
        const wave = reducedMotion.matches ? 1 : 0.5 + 0.5 * Math.sin(this.pulse * 6 + plate.id);
        seamColor.copy(seam.idle).lerp(accent, 0.35 + wave * 0.65);
      } else {
        seamColor.copy(seam[statusTone(state?.status)]).lerp(surface, statusDim);
      }
      for (const m of plate.modules) {
        const lit = hovered && this.hoverCheck === m.index;
        m.mesh.material.color.copy(lit ? accent : this.palette.plateModule).lerp(surface, plate.dim);
        m.cap.material.color.copy(seam[m.tone]).lerp(surface, statusDim);
      }
    }

    const reach = (PLATE / 2 - POST_INSET) * scale;
    for (const post of this.posts) {
      post.position.set(post.userData.sx * reach, (top + bottom) / 2, post.userData.sz * reach);
      post.scale.y = top - bottom + 26;
    }
    return moving;
  }

  override dispose(): void {
    super.dispose();
    this.moduleGeometry.dispose();
    this.capGeometry.dispose();
  }
}
