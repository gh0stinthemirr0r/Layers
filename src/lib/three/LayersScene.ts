import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import type { DiagnosticRun, HoveredEntity, SecurityFindings, TestResult, ViewMode } from '../types';
import { getLayerHex, getStatusColor } from './palette';
import { createAmbientDustField, createHoloFloorMaterial } from './shaders';
import { OsiStackGroup } from './osiStack';
import { PacketFlowSystem } from './packetFlow';
import { TopologyConstellation } from './topologyScene';

export interface LayersSceneCallbacks {
  onHover?: (entity: HoveredEntity | null) => void;
  onSelectLayer?: (layerId: number) => void;
}

export class LayersScene {
  private container: HTMLElement;
  private callbacks: LayersSceneCallbacks;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private composer: EffectComposer;
  private bloomPass: UnrealBloomPass;
  private floorMat: THREE.ShaderMaterial;
  private dustField: THREE.Points;
  private osiStack: OsiStackGroup;
  private packets: PacketFlowSystem;
  private topology: TopologyConstellation;
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2(-10, -10);
  private pointerClient = { x: 0, y: 0 };
  private pointerInside = false;
  private rafId = 0;
  private clock = new THREE.Clock();
  private elapsed = 0;
  private mode: ViewMode = 'stack';
  private bloomEnabled = true;
  private autoOrbit = true;
  private userDragging = false;

  // Smooth camera fly-to target
  private camGoalPos: THREE.Vector3 | null = null;
  private camGoalTarget: THREE.Vector3 | null = null;
  private resizeObserver: ResizeObserver;

  constructor(container: HTMLElement, callbacks: LayersSceneCallbacks = {}) {
    this.container = container;
    this.callbacks = callbacks;

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#060911');
    this.scene.fog = new THREE.FogExp2('#060911', 0.022);

    this.camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 160);
    this.camera.position.set(11.5, 6.2, 13.8);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    container.appendChild(this.renderer.domElement);

    // Post-processing bloom pipeline
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.48, 0.55, 0.25);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    // Smooth camera orbit controls
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.minDistance = 4.5;
    this.controls.maxDistance = 38;
    this.controls.maxPolarAngle = Math.PI * 0.56;
    this.controls.target.set(0, 0.2, 0);
    this.controls.addEventListener('start', () => {
      this.userDragging = true;
      this.camGoalPos = null;
      this.camGoalTarget = null;
    });
    this.controls.addEventListener('end', () => {
      this.userDragging = false;
    });

    // Studio photonic lighting rig
    this.scene.add(new THREE.AmbientLight(0x88b4e8, 0.55));
    const keyLight = new THREE.DirectionalLight(0xe0f2fe, 1.35);
    keyLight.position.set(10, 18, 12);
    this.scene.add(keyLight);

    const rimCyan = new THREE.PointLight(0x22d3ee, 18, 36);
    rimCyan.position.set(-9, 6, -8);
    this.scene.add(rimCyan);

    const rimViolet = new THREE.PointLight(0xa78bfa, 16, 36);
    rimViolet.position.set(9, 8, -9);
    this.scene.add(rimViolet);

    const rimRose = new THREE.PointLight(0xff4d94, 10, 24);
    rimRose.position.set(0, -4.5, 6);
    this.scene.add(rimRose);

    // Holographic telemetry floor
    this.floorMat = createHoloFloorMaterial();
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(52, 52), this.floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -4.9;
    this.scene.add(floor);

    // Ambient dust field
    this.dustField = createAmbientDustField(420);
    this.scene.add(this.dustField);

    // Core 3D subsystems
    this.osiStack = new OsiStackGroup();
    this.scene.add(this.osiStack.root);

    this.packets = new PacketFlowSystem(220);
    this.scene.add(this.packets.mesh);

    this.topology = new TopologyConstellation();
    this.scene.add(this.topology.root);

    // Event bindings
    this.renderer.domElement.addEventListener('pointermove', this.handlePointerMove);
    this.renderer.domElement.addEventListener('pointerleave', this.handlePointerLeave);
    this.renderer.domElement.addEventListener('click', this.handleClick);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    this.animate();
  }

  public setViewMode(mode: ViewMode): void {
    if (this.mode === mode) return;
    this.mode = mode;

    const isTopo = mode === 'topology';
    this.osiStack.root.visible = !isTopo;
    this.packets.mesh.visible = !isTopo;
    this.topology.root.visible = isTopo;

    this.osiStack.setExploded(mode === 'exploded');
    this.packets.setExploded(mode === 'exploded');
    this.triggerSonar();

    if (mode === 'stack') {
      this.flyTo(new THREE.Vector3(11.5, 6.2, 13.8), new THREE.Vector3(0, 0.2, 0));
    } else if (mode === 'exploded') {
      this.flyTo(new THREE.Vector3(16.5, 7.6, 19.5), new THREE.Vector3(0, 0.2, 0));
    } else {
      this.flyTo(new THREE.Vector3(15.5, 11.2, 17.5), new THREE.Vector3(0, 0.5, 0));
    }
  }

  public setSelection(selectedIds: number[]): void {
    this.osiStack.setSelection(selectedIds);
  }

  public setFocusedLayer(layerId: number | null): void {
    this.osiStack.setFocused(layerId);
    if (layerId !== null && this.mode !== 'topology') {
      const y = (layerId - 4) * (this.mode === 'exploded' ? 2.15 : 1.15);
      this.flyTo(new THREE.Vector3(8.2, y + 2.6, 8.8), new THREE.Vector3(0, y, 0));
    }
  }

  public setHoveredLayerFromUI(layerId: number | null): void {
    this.osiStack.setHoveredLayer(layerId);
  }

  public setRunningLayers(runningIds: Set<number>): void {
    this.osiStack.setRunningLayers(runningIds);
  }

  public applyResults(results: TestResult[]): void {
    this.osiStack.applyResults(results);
  }

  public updateTopology(security: SecurityFindings | null, run: DiagnosticRun | null): void {
    this.topology.rebuild(security, run);
  }

  public triggerProbePulse(layerId: number, ok: boolean): void {
    this.packets.triggerBurst(layerId, ok);
    this.floorMat.uniforms.uPulseColor.value.set(ok ? getLayerHex(layerId) : '#fb7185');
    this.floorMat.uniforms.uPulseTime.value = this.elapsed;
  }

  public triggerSonar(): void {
    this.floorMat.uniforms.uPulseTime.value = this.elapsed;
  }

  public setBloomEnabled(enabled: boolean): void {
    this.bloomEnabled = enabled;
  }

  public setAutoOrbit(enabled: boolean): void {
    this.autoOrbit = enabled;
  }

  public resetCamera(): void {
    if (this.mode === 'topology') {
      this.flyTo(new THREE.Vector3(15.5, 11.2, 17.5), new THREE.Vector3(0, 0.5, 0));
    } else if (this.mode === 'exploded') {
      this.flyTo(new THREE.Vector3(16.5, 7.6, 19.5), new THREE.Vector3(0, 0.2, 0));
    } else {
      this.flyTo(new THREE.Vector3(11.5, 6.2, 13.8), new THREE.Vector3(0, 0.2, 0));
    }
  }

  private flyTo(pos: THREE.Vector3, target: THREE.Vector3): void {
    this.camGoalPos = pos;
    this.camGoalTarget = target;
  }

  private handlePointerMove = (e: PointerEvent): void => {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.pointerClient.x = e.clientX;
    this.pointerClient.y = e.clientY;
    this.pointerInside = true;
  };

  private handlePointerLeave = (): void => {
    this.pointerInside = false;
    this.osiStack.setHoveredLayer(null);
    this.callbacks.onHover?.(null);
  };

  private handleClick = (): void => {
    if (!this.pointerInside) return;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const targets =
      this.mode === 'topology'
        ? this.topology.interactiveMeshes
        : this.osiStack.interactiveMeshes;
    const hits = this.raycaster.intersectObjects(targets, false);
    if (hits.length > 0) {
      const ud = hits[0].object.userData;
      if (ud.layerId) {
        this.callbacks.onSelectLayer?.(ud.layerId);
      }
    }
  };

  private performRaycast(): void {
    if (!this.pointerInside) return;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const targets =
      this.mode === 'topology'
        ? this.topology.interactiveMeshes
        : this.osiStack.interactiveMeshes;
    const hits = this.raycaster.intersectObjects(targets, false);
    if (hits.length === 0) {
      this.osiStack.setHoveredLayer(null);
      this.renderer.domElement.style.cursor = 'grab';
      this.callbacks.onHover?.(null);
      return;
    }

    const ud = hits[0].object.userData;
    this.renderer.domElement.style.cursor = 'pointer';

    if (ud.kind === 'layer') {
      const id = ud.layerId as number;
      this.osiStack.setHoveredLayer(id);
      const slab = this.osiStack.slabs.find((s) => s.id === id);
      this.callbacks.onHover?.({
        kind: 'layer',
        layerId: id,
        title: `Layer ${id}`,
        subtitle: slab?.status ? `Status: ${slab.status}` : 'Click to inspect & focus',
        status: slab?.status,
        color: getLayerHex(id),
        screenX: this.pointerClient.x,
        screenY: this.pointerClient.y,
      });
    } else if (ud.kind === 'satellite') {
      const r = ud.result as TestResult;
      const col = `#${getStatusColor(r.status).toString(16).padStart(6, '0')}`;
      this.callbacks.onHover?.({
        kind: 'satellite',
        layerId: ud.layerId,
        title: r.name,
        subtitle: r.message,
        status: r.status,
        color: col,
        metric: r.metrics.latency_ms > 0 ? `${r.metrics.latency_ms.toFixed(1)} ms` : undefined,
        screenX: this.pointerClient.x,
        screenY: this.pointerClient.y,
      });
    } else {
      this.callbacks.onHover?.({
        kind: ud.kind,
        title: ud.title,
        subtitle: ud.subtitle,
        status: ud.status,
        color: ud.color,
        metric: ud.metric,
        layerId: ud.layerId,
        screenX: this.pointerClient.x,
        screenY: this.pointerClient.y,
      });
    }
  }

  private handleResize(): void {
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.composer.setSize(width, height);
    this.bloomPass.setSize(width, height);
  }

  private animate = (): void => {
    this.rafId = requestAnimationFrame(this.animate);
    const dt = Math.min(this.clock.getDelta(), 0.05);
    this.elapsed += dt;

    // Gentle auto-orbit when idle
    if (this.autoOrbit && !this.userDragging && !this.camGoalPos) {
      const offset = this.camera.position.clone().sub(this.controls.target);
      const rot = dt * 0.11;
      const cos = Math.cos(rot);
      const sin = Math.sin(rot);
      const nx = offset.x * cos - offset.z * sin;
      const nz = offset.x * sin + offset.z * cos;
      offset.x = nx;
      offset.z = nz;
      this.camera.position.copy(this.controls.target).add(offset);
    }

    // Smooth camera preset transition
    if (this.camGoalPos && this.camGoalTarget) {
      const lerpFactor = 1 - Math.exp(-dt * 4.5);
      this.camera.position.lerp(this.camGoalPos, lerpFactor);
      this.controls.target.lerp(this.camGoalTarget, lerpFactor);
      if (
        this.camera.position.distanceTo(this.camGoalPos) < 0.05 &&
        this.controls.target.distanceTo(this.camGoalTarget) < 0.05
      ) {
        this.camGoalPos = null;
        this.camGoalTarget = null;
      }
    }

    this.controls.update();

    this.floorMat.uniforms.uTime.value = this.elapsed;
    this.dustField.rotation.y += dt * 0.015;

    this.osiStack.update(this.elapsed, dt);
    this.packets.update(this.elapsed, dt);
    this.topology.update(this.elapsed, dt);

    this.performRaycast();

    if (this.bloomEnabled) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  };

  public dispose(): void {
    cancelAnimationFrame(this.rafId);
    this.resizeObserver.disconnect();
    this.renderer.domElement.removeEventListener('pointermove', this.handlePointerMove);
    this.renderer.domElement.removeEventListener('pointerleave', this.handlePointerLeave);
    this.renderer.domElement.removeEventListener('click', this.handleClick);
    this.controls.dispose();
    this.osiStack.dispose();
    this.packets.dispose();
    this.topology.dispose();
    this.floorMat.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
