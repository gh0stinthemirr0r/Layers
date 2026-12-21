import * as THREE from 'three';
import { getLayerColor } from './palette';

interface PacketState {
  conduitIdx: number;
  t: number; // 0..1 vertical progress
  dir: number; // 1 up, -1 down
  speed: number;
  scale: number;
  color: THREE.Color;
  jitter: number;
}

const CONDUITS: [number, number][] = [
  [-2.42, -2.42],
  [2.42, -2.42],
  [2.42, 2.42],
  [-2.42, 2.42],
];

export class PacketFlowSystem {
  public readonly mesh: THREE.InstancedMesh;
  private readonly packets: PacketState[] = [];
  private readonly dummy = new THREE.Object3D();
  private height = 10.6;
  private targetHeight = 10.6;
  private intensityBoost = 0;

  constructor(count = 200) {
    const geo = new THREE.SphereGeometry(0.065, 8, 8);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    this.mesh = new THREE.InstancedMesh(geo, mat, count);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    for (let i = 0; i < count; i++) {
      const layer = (i % 7) + 1;
      this.packets.push({
        conduitIdx: i % 4,
        t: Math.random(),
        dir: i % 2 === 0 ? 1 : -1,
        speed: 0.14 + Math.random() * 0.24,
        scale: 0.75 + Math.random() * 0.65,
        color: new THREE.Color(getLayerColor(layer)).multiplyScalar(1.35),
        jitter: 0,
      });
      this.mesh.setColorAt(i, this.packets[i].color);
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  public setExploded(exploded: boolean): void {
    this.targetHeight = exploded ? 18.2 : 10.6;
  }

  public triggerBurst(layerId: number, ok: boolean): void {
    this.intensityBoost = Math.min(1.8, this.intensityBoost + 0.5);
    const col = new THREE.Color(ok ? getLayerColor(layerId) : 0xfb7185).multiplyScalar(1.65);
    const startIdx = Math.floor(Math.random() * (this.packets.length - 12));
    for (let i = startIdx; i < startIdx + 12; i++) {
      this.packets[i].color.copy(col);
      this.packets[i].speed = ok ? 0.55 + Math.random() * 0.25 : 0.72;
      this.packets[i].jitter = ok ? 0.02 : 0.22;
      this.mesh.setColorAt(i, col);
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  public update(elapsed: number, dt: number): void {
    this.height += (this.targetHeight - this.height) * (1 - Math.exp(-dt * 5.0));
    this.intensityBoost *= Math.exp(-dt * 2.2);

    const half = this.height * 0.5;
    for (let i = 0; i < this.packets.length; i++) {
      const p = this.packets[i];
      p.t += dt * p.speed * p.dir * (1 + this.intensityBoost * 0.9);
      if (p.t > 1) p.t -= 1;
      if (p.t < 0) p.t += 1;

      p.jitter *= Math.exp(-dt * 1.5);
      const [cx, cz] = CONDUITS[p.conduitIdx];
      const wobbleX = Math.sin(elapsed * 18 + i) * p.jitter;
      const wobbleZ = Math.cos(elapsed * 16 + i) * p.jitter;
      const y = -half + p.t * this.height;

      this.dummy.position.set(cx + wobbleX, y, cz + wobbleZ);
      const stretch = 1.0 + p.speed * 2.8;
      this.dummy.scale.set(p.scale, p.scale * stretch, p.scale);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  public dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
