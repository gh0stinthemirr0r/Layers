import * as THREE from 'three';
import type { TestResult, TestStatus } from '../types';
import { getLayerColor, getLayerHex, getStatusColor } from './palette';
import { createScanRingMaterial } from './shaders';
import { createLayerFaceTexture } from './textures';

export interface SatelliteNode {
  mesh: THREE.Mesh;
  link: THREE.Line;
  angle: number;
  radius: number;
  speed: number;
  verticalOffset: number;
  layerId: number;
  result: TestResult;
}

export interface LayerSlabObj {
  id: number;
  group: THREE.Group;
  coreMesh: THREE.Mesh;
  topPlate: THREE.Mesh;
  wireframe: THREE.LineSegments;
  scanRing: THREE.Mesh;
  scanMat: THREE.ShaderMaterial;
  coreMat: THREE.MeshPhysicalMaterial;
  wireMat: THREE.LineBasicMaterial;
  baseColor: THREE.Color;
  targetColor: THREE.Color;
  targetY: number;
  targetScale: number;
  isSelected: boolean;
  isFocused: boolean;
  isHovered: boolean;
  isRunning: boolean;
  status?: TestStatus;
  satellites: SatelliteNode[];
}

function createRoundedSlabShape(w: number, d: number, r: number): THREE.Shape {
  const hw = w / 2;
  const hd = d / 2;
  const s = new THREE.Shape();
  s.moveTo(-hw + r, -hd);
  s.lineTo(hw - r, -hd);
  s.quadraticCurveTo(hw, -hd, hw, -hd + r);
  s.lineTo(hw, hd - r);
  s.quadraticCurveTo(hw, hd, hw - r, hd);
  s.lineTo(-hw + r, hd);
  s.quadraticCurveTo(-hw, hd, -hw, hd - r);
  s.lineTo(-hw, -hd + r);
  s.quadraticCurveTo(-hw, -hd, -hw + r, -hd);
  return s;
}

export class OsiStackGroup {
  public readonly root = new THREE.Group();
  public readonly slabs: LayerSlabObj[] = [];
  public readonly interactiveMeshes: THREE.Object3D[] = [];
  private readonly conduits: THREE.Mesh[] = [];
  private readonly satGeo = new THREE.OctahedronGeometry(0.18, 0);
  private exploded = false;

  constructor() {
    const slabShape = createRoundedSlabShape(5.2, 5.2, 0.55);
    const extrudeGeo = new THREE.ExtrudeGeometry(slabShape, {
      depth: 0.28,
      bevelEnabled: true,
      bevelThickness: 0.06,
      bevelSize: 0.06,
      bevelSegments: 3,
    });
    extrudeGeo.rotateX(-Math.PI / 2);
    extrudeGeo.center();

    const edgesGeo = new THREE.EdgesGeometry(extrudeGeo, 24);
    const plateGeo = new THREE.PlaneGeometry(4.85, 4.85);
    plateGeo.rotateX(-Math.PI / 2);

    const scanGeo = new THREE.CylinderGeometry(3.85, 3.85, 0.52, 64, 1, true);

    for (let id = 1; id <= 7; id++) {
      const hex = getLayerHex(id);
      const color = new THREE.Color(hex);
      const group = new THREE.Group();
      const baseY = (id - 4) * 1.15;
      group.position.y = baseY;

      const coreMat = new THREE.MeshPhysicalMaterial({
        color: new THREE.Color('#0c1426'),
        emissive: color.clone(),
        emissiveIntensity: 0.22,
        metalness: 0.35,
        roughness: 0.18,
        transmission: 0.15,
        transparent: true,
        opacity: 0.84,
        clearcoat: 1.0,
        clearcoatRoughness: 0.12,
      });

      const coreMesh = new THREE.Mesh(extrudeGeo, coreMat);
      coreMesh.userData = { kind: 'layer', layerId: id };
      group.add(coreMesh);

      const faceTex = createLayerFaceTexture(id);
      const plateMat = new THREE.MeshBasicMaterial({
        map: faceTex,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
      });
      const topPlate = new THREE.Mesh(plateGeo, plateMat);
      topPlate.position.y = 0.205;
      topPlate.userData = { kind: 'layer', layerId: id };
      group.add(topPlate);

      const wireMat = new THREE.LineBasicMaterial({
        color: color.clone().offsetHSL(0, 0.1, 0.15),
        transparent: true,
        opacity: 0.72,
      });
      const wireframe = new THREE.LineSegments(edgesGeo, wireMat);
      wireframe.scale.setScalar(1.005);
      group.add(wireframe);

      const scanMat = createScanRingMaterial(hex);
      const scanRing = new THREE.Mesh(scanGeo, scanMat);
      group.add(scanRing);

      // Subtle glowing side anchor node pips on all 4 corners
      const pipGeo = new THREE.SphereGeometry(0.085, 12, 12);
      const pipMat = new THREE.MeshBasicMaterial({ color: color.clone().multiplyScalar(1.4) });
      for (const [cx, cz] of [
        [-2.42, -2.42],
        [2.42, -2.42],
        [2.42, 2.42],
        [-2.42, 2.42],
      ]) {
        const pip = new THREE.Mesh(pipGeo, pipMat);
        pip.position.set(cx, 0, cz);
        group.add(pip);
      }

      this.root.add(group);
      this.interactiveMeshes.push(coreMesh, topPlate);

      this.slabs.push({
        id,
        group,
        coreMesh,
        topPlate,
        wireframe,
        scanRing,
        scanMat,
        coreMat,
        wireMat,
        baseColor: color.clone(),
        targetColor: color.clone(),
        targetY: baseY,
        targetScale: 1,
        isSelected: true,
        isFocused: false,
        isHovered: false,
        isRunning: false,
        satellites: [],
      });
    }

    // 4 vertical photonic glass-fiber conduits piercing the corners of the stack
    const conduitGeo = new THREE.CylinderGeometry(0.045, 0.045, 12.6, 16);
    const conduitMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.28,
      blending: THREE.AdditiveBlending,
    });
    for (const [cx, cz] of [
      [-2.42, -2.42],
      [2.42, -2.42],
      [2.42, 2.42],
      [-2.42, 2.42],
    ]) {
      const c = new THREE.Mesh(conduitGeo, conduitMat);
      c.position.set(cx, 0, cz);
      this.root.add(c);
      this.conduits.push(c);
    }
  }

  public setExploded(exploded: boolean): void {
    this.exploded = exploded;
    this.recomputeTargets();
  }

  public setSelection(selectedIds: number[]): void {
    const set = new Set(selectedIds);
    for (const slab of this.slabs) {
      slab.isSelected = set.has(slab.id);
    }
    this.recomputeTargets();
  }

  public setFocused(layerId: number | null): void {
    for (const slab of this.slabs) {
      slab.isFocused = slab.id === layerId;
    }
    this.recomputeTargets();
  }

  public setHoveredLayer(layerId: number | null): void {
    for (const slab of this.slabs) {
      slab.isHovered = slab.id === layerId;
    }
  }

  public setRunningLayers(runningIds: Set<number>): void {
    for (const slab of this.slabs) {
      slab.isRunning = runningIds.has(slab.id);
    }
  }

  public applyResults(results: TestResult[]): void {
    const byLayer = new Map<number, TestResult>();
    for (const r of results) byLayer.set(r.layer, r);

    for (const slab of this.slabs) {
      const res = byLayer.get(slab.id);
      if (!res) {
        slab.status = undefined;
        slab.targetColor.copy(slab.baseColor);
        this.clearSatellites(slab);
        continue;
      }
      slab.status = res.status;
      slab.targetColor.setHex(
        res.status === 'Passed'
          ? getLayerColor(slab.id)
          : getStatusColor(res.status)
      );
      this.rebuildSatellites(slab, res.sub_results ?? []);
    }
  }

  public getSlabY(layerId: number): number {
    const slab = this.slabs.find((s) => s.id === layerId);
    return slab ? slab.group.position.y : 0;
  }

  private recomputeTargets(): void {
    const spacing = this.exploded ? 2.15 : 1.15;
    for (const slab of this.slabs) {
      slab.targetY = (slab.id - 4) * spacing;
      slab.targetScale = slab.isFocused ? 1.1 : slab.isSelected ? 1.0 : 0.94;
    }
  }

  private clearSatellites(slab: LayerSlabObj): void {
    for (const sat of slab.satellites) {
      slab.group.remove(sat.mesh);
      slab.group.remove(sat.link);
      (sat.mesh.material as THREE.Material).dispose();
      sat.link.geometry.dispose();
      (sat.link.material as THREE.Material).dispose();
      const idx = this.interactiveMeshes.indexOf(sat.mesh);
      if (idx !== -1) this.interactiveMeshes.splice(idx, 1);
    }
    slab.satellites = [];
  }

  private rebuildSatellites(slab: LayerSlabObj, subResults: TestResult[]): void {
    this.clearSatellites(slab);
    const limited = subResults.slice(0, 10);
    limited.forEach((sub, i) => {
      const angle = (i / Math.max(1, limited.length)) * Math.PI * 2;
      const radius = 3.95 + (i % 2) * 0.35;
      const colHex = getStatusColor(sub.status);
      const col = new THREE.Color(colHex);

      const mat = new THREE.MeshStandardMaterial({
        color: col,
        emissive: col,
        emissiveIntensity: sub.status === 'Failed' ? 1.6 : 0.85,
        roughness: 0.2,
        metalness: 0.5,
      });
      const mesh = new THREE.Mesh(this.satGeo, mat);
      mesh.userData = {
        kind: 'satellite',
        layerId: slab.id,
        result: sub,
      };

      const linkGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(Math.cos(angle) * radius, 0, Math.sin(angle) * radius),
      ]);
      const linkMat = new THREE.LineBasicMaterial({
        color: col,
        transparent: true,
        opacity: 0.38,
      });
      const link = new THREE.Line(linkGeo, linkMat);

      slab.group.add(link);
      slab.group.add(mesh);
      this.interactiveMeshes.push(mesh);

      slab.satellites.push({
        mesh,
        link,
        angle,
        radius,
        speed: 0.16 + (i % 3) * 0.04,
        verticalOffset: (i % 2 === 0 ? 1 : -1) * 0.16,
        layerId: slab.id,
        result: sub,
      });
    });
  }

  public update(elapsed: number, dt: number): void {
    const smooth = 1 - Math.exp(-dt * 5.5);

    const conduitHeight = this.exploded ? 18.5 : 10.6;
    for (const c of this.conduits) {
      c.scale.y += ((conduitHeight / 12.6) - c.scale.y) * smooth;
    }

    for (const slab of this.slabs) {
      const levitate = Math.sin(elapsed * 1.1 + slab.id * 0.72) * 0.055;
      slab.group.position.y += (slab.targetY + levitate - slab.group.position.y) * smooth;

      const hoverBoost = slab.isHovered ? 0.045 : 0;
      const desiredScale = slab.targetScale + hoverBoost;
      slab.group.scale.x += (desiredScale - slab.group.scale.x) * smooth;
      slab.group.scale.z += (desiredScale - slab.group.scale.z) * smooth;

      slab.coreMat.emissive.lerp(slab.targetColor, smooth);
      slab.wireMat.color.lerp(slab.targetColor, smooth);

      const targetEmissive = slab.isRunning
        ? 0.95 + Math.sin(elapsed * 8.0) * 0.35
        : slab.isFocused
        ? 0.68
        : slab.isHovered
        ? 0.54
        : slab.status === 'Failed'
        ? 0.62 + Math.sin(elapsed * 5.0) * 0.22
        : slab.isSelected
        ? 0.28
        : 0.08;
      slab.coreMat.emissiveIntensity +=
        (targetEmissive - slab.coreMat.emissiveIntensity) * smooth;

      const targetOpacity = slab.isSelected || slab.isFocused || slab.isRunning ? 0.86 : 0.36;
      slab.coreMat.opacity += (targetOpacity - slab.coreMat.opacity) * smooth;

      slab.wireMat.opacity +=
        ((slab.isFocused || slab.isHovered || slab.isRunning ? 0.98 : slab.isSelected ? 0.72 : 0.25) -
          slab.wireMat.opacity) *
        smooth;

      // Scan ring uniform update
      slab.scanMat.uniforms.uTime.value = elapsed;
      const ringTarget = slab.isRunning ? 0.92 : slab.isFocused ? 0.32 : slab.isHovered ? 0.18 : 0.0;
      slab.scanMat.uniforms.uIntensity.value +=
        (ringTarget - slab.scanMat.uniforms.uIntensity.value) * smooth;
      slab.scanMat.uniforms.uColor.value.lerp(slab.targetColor, smooth);
      slab.scanRing.rotation.y += dt * (slab.isRunning ? 2.2 : 0.3);

      // Update orbiting sub-test satellites
      for (const sat of slab.satellites) {
        sat.angle += dt * sat.speed;
        const sx = Math.cos(sat.angle) * sat.radius;
        const sz = Math.sin(sat.angle) * sat.radius;
        const sy = sat.verticalOffset + Math.sin(elapsed * 2.1 + sat.angle) * 0.08;
        sat.mesh.position.set(sx, sy, sz);
        sat.mesh.rotation.y += dt * 1.4;
        sat.mesh.rotation.x += dt * 0.8;

        const pos = sat.link.geometry.attributes.position as THREE.BufferAttribute;
        pos.setXYZ(0, Math.cos(sat.angle) * 2.55, 0, Math.sin(sat.angle) * 2.55);
        pos.setXYZ(1, sx, sy, sz);
        pos.needsUpdate = true;
      }
    }
  }

  public dispose(): void {
    this.satGeo.dispose();
    for (const slab of this.slabs) {
      this.clearSatellites(slab);
      slab.coreMat.dispose();
      slab.wireMat.dispose();
      slab.scanMat.dispose();
      const plateMat = slab.topPlate.material as THREE.MeshBasicMaterial;
      plateMat.map?.dispose();
      plateMat.dispose();
    }
  }
}
