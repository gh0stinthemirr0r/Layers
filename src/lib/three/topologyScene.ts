import * as THREE from 'three';
import type { DiagnosticRun, SecurityFindings } from '../types';
import { getStatusColor } from './palette';

export class TopologyConstellation {
  public readonly root = new THREE.Group();
  public readonly interactiveMeshes: THREE.Object3D[] = [];
  private coreMesh: THREE.Mesh;
  private gyroA: THREE.Mesh;
  private gyroB: THREE.Mesh;
  private dynamicGroup = new THREE.Group();
  private pulseMeshes: { mesh: THREE.Mesh; phase: number; curve: THREE.QuadraticBezierCurve3; speed: number }[] = [];

  constructor() {
    this.root.visible = false;

    // Central Local Host Crystal Core
    const coreGeo = new THREE.IcosahedronGeometry(1.15, 1);
    const coreMat = new THREE.MeshPhysicalMaterial({
      color: 0x0c1a30,
      emissive: 0x22d3ee,
      emissiveIntensity: 0.72,
      metalness: 0.5,
      roughness: 0.12,
      wireframe: false,
      clearcoat: 1.0,
    });
    this.coreMesh = new THREE.Mesh(coreGeo, coreMat);
    this.root.add(this.coreMesh);

    const coreWire = new THREE.LineSegments(
      new THREE.EdgesGeometry(coreGeo, 10),
      new THREE.LineBasicMaterial({ color: 0x67e8f9, transparent: true, opacity: 0.85 })
    );
    coreWire.scale.setScalar(1.06);
    this.coreMesh.add(coreWire);

    // Gyroscopic orbital rings
    const ringGeoA = new THREE.TorusGeometry(2.15, 0.028, 12, 96);
    const ringMatA = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.52,
    });
    this.gyroA = new THREE.Mesh(ringGeoA, ringMatA);
    this.gyroA.rotation.x = Math.PI / 2.2;
    this.root.add(this.gyroA);

    const ringGeoB = new THREE.TorusGeometry(2.65, 0.02, 12, 96);
    const ringMatB = new THREE.MeshBasicMaterial({
      color: 0xa78bfa,
      transparent: true,
      opacity: 0.36,
    });
    this.gyroB = new THREE.Mesh(ringGeoB, ringMatB);
    this.gyroB.rotation.y = Math.PI / 4;
    this.gyroB.rotation.x = Math.PI / 3;
    this.root.add(this.gyroB);

    // Ground orbital reference rings
    for (const [r, c] of [
      [4.4, 0x34d399],
      [7.1, 0xfbbf24],
      [10.2, 0x60a5fa],
    ]) {
      const refRing = new THREE.Mesh(
        new THREE.RingGeometry(r - 0.03, r + 0.03, 96),
        new THREE.MeshBasicMaterial({
          color: c,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.22,
        })
      );
      refRing.rotation.x = -Math.PI / 2;
      refRing.position.y = -0.1;
      this.root.add(refRing);
    }

    this.root.add(this.dynamicGroup);
  }

  public rebuild(security: SecurityFindings | null, run: DiagnosticRun | null): void {
    // Clean old dynamic nodes
    this.interactiveMeshes.length = 0;
    this.pulseMeshes = [];
    while (this.dynamicGroup.children.length > 0) {
      const child = this.dynamicGroup.children.pop()!;
      if (child instanceof THREE.Mesh || child instanceof THREE.Line) {
        child.geometry.dispose();
        const m = child.material;
        if (Array.isArray(m)) m.forEach((x) => x.dispose());
        else m.dispose();
      }
    }

    const pulseGeo = new THREE.SphereGeometry(0.11, 8, 8);

    // Inner Ring: Network Interfaces
    const ifaces = security?.network_details ?? [];
    ifaces.slice(0, 10).forEach((iface, i) => {
      const ang = (i / Math.max(1, ifaces.slice(0, 10).length)) * Math.PI * 2;
      const r = 4.4;
      const pos = new THREE.Vector3(Math.cos(ang) * r, 0.35 + (i % 2) * 0.4, Math.sin(ang) * r);
      const col = iface.is_vpn
        ? 0xa78bfa
        : iface.status === 'UP'
        ? 0x34d399
        : 0x64748b;

      const geo = iface.is_vpn
        ? new THREE.OctahedronGeometry(0.42, 0)
        : new THREE.BoxGeometry(0.62, 0.4, 0.62);
      const mat = new THREE.MeshStandardMaterial({
        color: col,
        emissive: col,
        emissiveIntensity: iface.status === 'UP' ? 0.9 : 0.25,
        metalness: 0.45,
        roughness: 0.2,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.copy(pos);
      mesh.userData = {
        kind: 'interface',
        title: iface.name,
        subtitle: `${iface.interface_type} · ${iface.ipv4_addresses[0] ?? 'No IPv4'}`,
        status: iface.status,
        color: `#${col.toString(16).padStart(6, '0')}`,
        metric: iface.signal_strength != null ? `${iface.signal_strength}% signal` : iface.mac_address,
      };
      this.dynamicGroup.add(mesh);
      this.interactiveMeshes.push(mesh);

      this.addArc(new THREE.Vector3(0, 0, 0), pos, col, 1.35, pulseGeo, iface.status === 'UP');
    });

    // Middle Ring: Open Local Ports (Hazard beacons for vulnerable ports!)
    const ports = security?.open_ports ?? [];
    ports.slice(0, 14).forEach((p, i) => {
      const ang = (i / Math.max(1, ports.slice(0, 14).length)) * Math.PI * 2 + 0.4;
      const r = 7.1;
      const pos = new THREE.Vector3(Math.cos(ang) * r, p.is_vulnerable ? 0.9 : 0.2, Math.sin(ang) * r);
      const col = p.is_vulnerable ? 0xfb7185 : 0x22d3ee;

      const geo = p.is_vulnerable
        ? new THREE.ConeGeometry(0.36, 0.88, 6)
        : new THREE.CylinderGeometry(0.28, 0.28, 0.46, 8);
      const mat = new THREE.MeshStandardMaterial({
        color: col,
        emissive: col,
        emissiveIntensity: p.is_vulnerable ? 1.65 : 0.7,
        roughness: 0.2,
        metalness: 0.5,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.copy(pos);
      mesh.userData = {
        kind: 'port',
        title: `TCP :${p.port} (${p.service})`,
        subtitle: p.is_vulnerable ? `${p.risk_level} risk exposure` : 'Standard service port',
        status: p.is_vulnerable ? 'Warning' : 'Passed',
        color: `#${col.toString(16).padStart(6, '0')}`,
        metric: `${p.latency_ms.toFixed(1)} ms`,
      };
      this.dynamicGroup.add(mesh);
      this.interactiveMeshes.push(mesh);

      this.addArc(new THREE.Vector3(0, 0, 0), pos, col, 2.0, pulseGeo, true);
    });

    // Outer Ring: Tested Remote Endpoints (from Layers 3, 4, 5, 6, 7)
    const remoteSubs: { name: string; status: 'Passed' | 'Warning' | 'Failed' | 'Skipped' | 'Mixed'; latency: number; layer: number }[] = [];
    if (run) {
      for (const res of run.results) {
        if (res.layer >= 3) {
          for (const sub of res.sub_results.slice(0, 4)) {
            remoteSubs.push({
              name: sub.name,
              status: sub.status,
              latency: sub.metrics.latency_ms || sub.metrics.response_time_ms,
              layer: res.layer,
            });
          }
        }
      }
    }

    remoteSubs.slice(0, 18).forEach((ep, i) => {
      const ang = (i / Math.max(1, remoteSubs.slice(0, 18).length)) * Math.PI * 2 + 0.15;
      const r = 10.2;
      const pos = new THREE.Vector3(
        Math.cos(ang) * r,
        1.1 + (ep.layer - 3) * 0.45,
        Math.sin(ang) * r
      );
      const col = getStatusColor(ep.status);
      const geo = new THREE.DodecahedronGeometry(0.42, 0);
      const mat = new THREE.MeshStandardMaterial({
        color: col,
        emissive: col,
        emissiveIntensity: 0.9,
        roughness: 0.18,
        metalness: 0.4,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.copy(pos);
      mesh.userData = {
        kind: 'endpoint',
        title: ep.name,
        subtitle: `Layer ${ep.layer} remote endpoint`,
        status: ep.status,
        color: `#${col.toString(16).padStart(6, '0')}`,
        metric: ep.latency > 0 ? `${ep.latency.toFixed(1)} ms` : undefined,
        layerId: ep.layer,
      };
      this.dynamicGroup.add(mesh);
      this.interactiveMeshes.push(mesh);

      this.addArc(new THREE.Vector3(0, 0.2, 0), pos, col, 3.2 + (ep.layer - 3) * 0.3, pulseGeo, ep.status !== 'Failed');
    });
  }

  private addArc(
    from: THREE.Vector3,
    to: THREE.Vector3,
    colHex: number,
    arcHeight: number,
    pulseGeo: THREE.BufferGeometry,
    animatePulse: boolean
  ): void {
    const mid = from.clone().lerp(to, 0.5);
    mid.y += arcHeight;
    const curve = new THREE.QuadraticBezierCurve3(from, mid, to);
    const pts = curve.getPoints(32);
    const lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
    const lineMat = new THREE.LineBasicMaterial({
      color: colHex,
      transparent: true,
      opacity: 0.42,
    });
    this.dynamicGroup.add(new THREE.Line(lineGeo, lineMat));

    if (animatePulse) {
      const pMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(colHex).multiplyScalar(1.5),
        transparent: true,
        opacity: 0.95,
      });
      const pMesh = new THREE.Mesh(pulseGeo, pMat);
      this.dynamicGroup.add(pMesh);
      this.pulseMeshes.push({
        mesh: pMesh,
        phase: Math.random(),
        curve,
        speed: 0.22 + Math.random() * 0.28,
      });
    }
  }

  public update(elapsed: number, dt: number): void {
    if (!this.root.visible) return;
    this.coreMesh.rotation.y += dt * 0.35;
    this.coreMesh.rotation.x = Math.sin(elapsed * 0.6) * 0.14;
    this.gyroA.rotation.z += dt * 0.45;
    this.gyroB.rotation.x += dt * 0.32;
    this.gyroB.rotation.z -= dt * 0.22;

    for (const pm of this.pulseMeshes) {
      pm.phase = (pm.phase + dt * pm.speed) % 1;
      pm.curve.getPoint(pm.phase, pm.mesh.position);
    }
  }

  public dispose(): void {
    this.coreMesh.geometry.dispose();
    (this.coreMesh.material as THREE.Material).dispose();
  }
}
