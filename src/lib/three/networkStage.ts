import * as THREE from 'three';
import type { Tone } from '../format';
import { ease, slabGeometry, Stage, type ScreenPoint } from './stage';

export interface MapNode {
  id: string;
  kind: 'interface' | 'port' | 'target';
  tone: Tone;
  /** False draws the link muted, for adapters that are down. */
  active: boolean;
}

export interface MapLabel extends ScreenPoint {
  id: string;
}

const LINK = 2;
const SIDE = 390;
/** How far out the side trunks run, as a share of SIDE. Clears the port row. */
const TRUNK = 0.66;
const PORT_ROW = 128;
const PORT_GAP = 72;
const ROW_GAP = 64;
/** Screen pixels a row needs for its two-line label. */
const LABEL_HEIGHT = 37;

interface NodeView {
  node: MapNode;
  group: THREE.Group;
  body: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  outline: THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicMaterial>;
  seam: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  links: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[];
  size: { width: number; depth: number; height: number };
  lift: number;
}

/**
 * Floor plan of this computer: adapters on the left, hosts it contacted on the
 * right, listening ports in front. Links run at right angles, like cable trays.
 */
export class NetworkStage extends Stage {
  private readonly root = new THREE.Group();
  private readonly content = new THREE.Group();
  private readonly hostPlates: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[] = [];
  private readonly hostOutlines: THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicMaterial>[] = [];
  private views: NodeView[] = [];
  private hover: string | null = null;
  private fit = 1;
  private nodes: MapNode[] = [];
  /** Distance between the rows of a column, in scene units. */
  private gap = ROW_GAP;

  constructor(
    host: HTMLElement,
    private readonly callbacks: {
      onHoverNode: (id: string | null) => void;
      onFrame: () => void;
      onTurned: (turned: boolean) => void;
    }
  ) {
    super(host, {
      yaw: 0.24,
      pitch: 0.72,
      yawRange: 0.7,
      pitchRange: [0.42, 1.25],
      onFrame: callbacks.onFrame,
      onTurned: callbacks.onTurned,
    });
    this.scene.add(this.root);
    this.root.add(this.content);

    const floor = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: 0.16 }));
    floor.receiveShadow = true;
    this.scene.add(floor);

    const plate = slabGeometry(88, 88, 9, 7);
    const outline = new THREE.EdgesGeometry(plate, 40);
    for (let i = 0; i < 3; i++) {
      const mesh = new THREE.Mesh(plate, new THREE.MeshStandardMaterial({ roughness: 0.7, metalness: 0.08 }));
      mesh.position.y = 6 + i * 17;
      mesh.castShadow = mesh.receiveShadow = true;
      const lines = new THREE.LineSegments(outline, new THREE.LineBasicMaterial());
      lines.position.copy(mesh.position);
      this.root.add(mesh, lines);
      this.hostPlates.push(mesh);
      this.hostOutlines.push(lines);
    }
    this.onPalette();
  }

  setNodes(nodes: MapNode[]): void {
    this.nodes = nodes;
    this.build();
    this.onResize();
  }

  private build(): void {
    const { nodes } = this;
    for (const view of this.views) {
      for (const object of [view.body, view.outline, view.seam, ...view.links]) {
        object.geometry.dispose();
        object.material.dispose();
      }
    }
    this.content.clear();

    const of = (kind: MapNode['kind']) => nodes.filter((n) => n.kind === kind);
    this.views = [
      ...this.column(of('interface'), -SIDE),
      ...this.column(of('target'), SIDE),
      ...this.portRow(of('port')),
    ];
    this.onPalette();
    this.invalidate();
  }

  setHover(id: string | null): void {
    this.hover = id;
    this.invalidate();
  }

  labels(): MapLabel[] {
    const right = this.screenRight();
    return this.views.map((view) => {
      const { width, depth, height } = view.size;
      const { kind, id } = view.node;
      const anchor = new THREE.Vector3(0, 0, 0);
      if (kind === 'port') {
        anchor.set(0, -height / 2, depth / 2 + 6);
      } else {
        const reach = (Math.abs(right.x) * width + Math.abs(right.z) * depth) / 2 + 9;
        anchor.copy(right).multiplyScalar(kind === 'target' ? reach : -reach);
      }
      return { id, ...this.toScreen(view.group.localToWorld(anchor)) };
    });
  }

  hostLabel(): ScreenPoint {
    return this.toScreen(this.root.localToWorld(new THREE.Vector3(0, 60, -44)));
  }

  private column(nodes: MapNode[], x: number): NodeView[] {
    const trunkX = x * TRUNK;
    return nodes.map((node, i) => {
      const z = (i - (nodes.length - 1) / 2) * this.gap;
      const view = this.makeNode(node, { width: 54, depth: 32, height: 13 });
      view.group.position.set(x, 6.5, z);
      const edge = x - Math.sign(x) * 27;
      view.links = [
        this.makeLink(edge, z, trunkX, z),
        this.makeLink(trunkX, z, trunkX, 0),
        this.makeLink(trunkX, 0, Math.sign(x) * 44, 0),
      ].filter((link) => link !== null);
      this.content.add(view.group, ...view.links);
      return view;
    });
  }

  private portRow(nodes: MapNode[]): NodeView[] {
    return nodes.map((node, i) => {
      const x = (i - (nodes.length - 1) / 2) * PORT_GAP;
      const view = this.makeNode(node, { width: 24, depth: 24, height: 13 });
      view.group.position.set(x, 6.5, PORT_ROW);
      const trunkZ = 84;
      view.links = [
        this.makeLink(x, PORT_ROW - 12, x, trunkZ),
        this.makeLink(x, trunkZ, 0, trunkZ),
        this.makeLink(0, trunkZ, 0, 44),
      ].filter((link) => link !== null);
      this.content.add(view.group, ...view.links);
      return view;
    });
  }

  private makeNode(node: MapNode, size: NodeView['size']): NodeView {
    const geometry = slabGeometry(size.width, size.depth, size.height, 4);
    const body = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ roughness: 0.7, metalness: 0.08 }));
    body.castShadow = body.receiveShadow = true;
    body.userData = { id: node.id };
    const outline = new THREE.LineSegments(new THREE.EdgesGeometry(geometry, 40), new THREE.LineBasicMaterial());
    const seam = new THREE.Mesh(slabGeometry(size.width + 1.4, size.depth + 1.4, 3.6, 4.7), new THREE.MeshBasicMaterial());
    const group = new THREE.Group();
    group.add(body, outline, seam);
    return { node, group, body, outline, seam, links: [], size, lift: 0 };
  }

  private makeLink(x1: number, z1: number, x2: number, z2: number) {
    const length = Math.abs(x2 - x1) + Math.abs(z2 - z1);
    if (length < 1) return null;
    const alongX = z1 === z2;
    const geometry = new THREE.BoxGeometry(alongX ? length + LINK : LINK, 1, alongX ? LINK : length + LINK);
    const link = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());
    link.position.set((x1 + x2) / 2, 0.5, (z1 + z2) / 2);
    return link;
  }

  protected pickables(): THREE.Object3D[] {
    return this.views.map((v) => v.body);
  }

  protected onHover(hit: THREE.Object3D | null): void {
    this.callbacks.onHoverNode(hit?.userData.id ?? null);
  }

  protected onPick(): void {}

  protected onPalette(): void {
    for (const mesh of this.hostPlates) mesh.material.color.copy(this.palette.plate);
    for (const lines of this.hostOutlines) lines.material.color.copy(this.palette.plateLine);
  }

  /**
   * Scales the plan to the space between the labels on either side. When it has
   * to shrink, rows move apart so their two-line labels still clear each other.
   */
  protected onResize(): void {
    const labelSpace = 330;
    const foreshorten = Math.sin(this.options.pitch);
    const count = (kind: MapNode['kind']) => this.nodes.filter((n) => n.kind === kind).length;
    const rows = Math.max(count('interface'), count('target'), 1);
    const fitFor = (gap: number) => {
      const half = ((rows - 1) * gap) / 2;
      const byWidth = (this.width - labelSpace) / (SIDE * 2 + 54);
      const byHeight = (this.height - 90) / ((Math.max(half, PORT_ROW) + half + 90) * foreshorten);
      return THREE.MathUtils.clamp(Math.min(byWidth, byHeight), 0.45, 1.15);
    };
    const gap = Math.max(ROW_GAP, LABEL_HEIGHT / (fitFor(ROW_GAP) * foreshorten));
    this.fit = fitFor(gap);
    if (Math.abs(gap - this.gap) > 0.5) {
      this.gap = gap;
      this.build();
    }
  }

  protected step(dt: number): boolean {
    let moving = false;
    this.root.scale.setScalar(this.fit);
    this.root.position.set(0, 0, -20 * this.fit);

    const { plate, plateLine, surface, seam, accent, post } = this.palette;
    const chosen = this.views.find((v) => v.node.id === this.hover);
    for (const view of this.views) {
      const hovered = view === chosen;
      const next = ease(view.lift, hovered ? 7 : 0, dt, 14);
      if (next !== (hovered ? 7 : 0)) moving = true;
      view.lift = next;
      view.group.position.y = view.size.height / 2 + view.lift;

      const muted = view.node.active ? 0 : 0.5;
      view.body.material.color.copy(plate).lerp(surface, muted);
      view.outline.material.color.copy(hovered ? accent : plateLine).lerp(surface, hovered ? 0 : muted);
      view.seam.material.color.copy(seam[view.node.tone]);
      for (const link of view.links) {
        link.material.color.copy(hovered ? accent : post).lerp(surface, hovered ? 0 : muted);
        link.position.y = hovered ? 1.1 : 0.5;
      }
    }
    return moving;
  }
}
