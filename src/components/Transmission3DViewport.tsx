import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Eye, Layers, Pause, Play, RotateCcw } from 'lucide-react';
import { ExperimentId, SimulationOutput } from '../types/lab';

interface Props {
  experimentId: ExperimentId;
  params: Record<string, number | string | boolean>;
  output: SimulationOutput;
}

interface HoveredPart {
  name: string;
  detail: string;
}

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function createInvoluteGearGeometry(
  teeth: number,
  pitchRadius: number,
  thickness: number,
  helixRad = 0,
): THREE.BufferGeometry {
  const safeTeeth = Math.max(10, Math.min(teeth, 64));
  const addendum = (pitchRadius * 2) / safeTeeth * 0.85;
  const dedendum = (pitchRadius * 2) / safeTeeth * 1.05;
  const outerR = pitchRadius + addendum;
  const rootR = Math.max(0.15, pitchRadius - dedendum);

  const shape = new THREE.Shape();
  const step = (Math.PI * 2) / safeTeeth;

  for (let i = 0; i < safeTeeth; i++) {
    const a0 = i * step;
    const a1 = a0 + step * 0.16;
    const a2 = a0 + step * 0.28;
    const a3 = a0 + step * 0.48;
    const a4 = a0 + step * 0.60;

    const p0x = Math.cos(a0) * rootR;
    const p0y = Math.sin(a0) * rootR;
    if (i === 0) shape.moveTo(p0x, p0y);
    else shape.lineTo(p0x, p0y);

    shape.lineTo(Math.cos(a1) * rootR, Math.sin(a1) * rootR);
    shape.lineTo(Math.cos(a2) * outerR, Math.sin(a2) * outerR);
    shape.lineTo(Math.cos(a3) * outerR, Math.sin(a3) * outerR);
    shape.lineTo(Math.cos(a4) * rootR, Math.sin(a4) * rootR);
  }
  shape.closePath();

  const boreR = Math.max(0.1, pitchRadius * 0.24);
  const hole = new THREE.Path();
  hole.absarc(0, 0, boreR, 0, Math.PI * 2, true);
  shape.holes.push(hole);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: Math.min(0.04, thickness * 0.08),
    bevelSize: Math.min(0.03, pitchRadius * 0.03),
    bevelSegments: 2,
    steps: Math.abs(helixRad) > 0.01 ? 8 : 1,
  });

  geo.translate(0, 0, -thickness / 2);

  // Apply helical twist along Z if helixRad !== 0
  if (Math.abs(helixRad) > 0.01) {
    const pos = geo.attributes.position;
    const twistRate = Math.tan(helixRad) / Math.max(pitchRadius, 0.3);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const angle = z * twistRate;
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);
      pos.setX(i, x * cosA - y * sinA);
      pos.setY(i, x * sinA + y * cosA);
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
  }

  return geo;
}

function createPillowBlock(
  matHousing: THREE.Material,
  matBolt: THREE.Material,
  height: number,
  name: string,
): THREE.Group {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.16, 0.48), matHousing);
  base.position.y = 0.08;
  base.castShadow = true;
  base.receiveShadow = true;
  base.userData = { partName: name, partDetail: 'Cast-iron pillow block bearing housing' };

  const stem = new THREE.Mesh(new THREE.BoxGeometry(0.46, height, 0.38), matHousing);
  stem.position.y = height / 2 + 0.1;
  stem.castShadow = true;
  stem.userData = { partName: name, partDetail: 'Bearing pedestal column' };

  const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.42, 24), matBolt);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = height + 0.08;
  ring.userData = { partName: name, partDetail: 'Rolling-element shaft bearing cap' };

  g.add(base, stem, ring);
  return g;
}

function disposeGroup(group: THREE.Group): void {
  group.traverse((obj) => {
    if (obj instanceof THREE.Mesh || obj instanceof THREE.Line) {
      obj.geometry.dispose();
      if (Array.isArray(obj.material)) {
        obj.material.forEach((m) => m.dispose());
      } else {
        obj.material.dispose();
      }
    }
  });
}

export const Transmission3DViewport: React.FC<Props> = ({
  experimentId,
  params,
  output,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(true);
  const [slowMotion, setSlowMotion] = useState(false);
  const [explode, setExplode] = useState(0);
  const [hoveredPart, setHoveredPart] = useState<HoveredPart | null>(null);
  const [cameraPreset, setCameraPreset] = useState<'iso' | 'front' | 'top'>('iso');

  const simRef = useRef({
    isPlaying: true,
    slowMotion: false,
    explode: 0,
    experimentId,
    params,
    output,
  });

  simRef.current = {
    isPlaying,
    slowMotion,
    explode,
    experimentId,
    params,
    output,
  };

  const cameraTargetRef = useRef<{
    pos: THREE.Vector3;
    target: THREE.Vector3;
    active: boolean;
  }>({
    pos: new THREE.Vector3(4.8, 3.3, 5.4),
    target: new THREE.Vector3(0, 0.8, 0),
    active: false,
  });

  const sceneRefs = useRef<{
    rootGroup: THREE.Group | null;
    animatedHandles: {
      driver?: THREE.Object3D;
      driven?: THREE.Object3D;
      secondary?: THREE.Object3D;
      beltMarkers?: THREE.Mesh[];
      beltPath?: THREE.Curve<THREE.Vector3>;
      slidingCluster?: THREE.Object3D;
      pressurePlate?: THREE.Object3D;
      frictionDiscs?: THREE.Object3D[];
      explodeParts?: { obj: THREE.Object3D; basePos: THREE.Vector3; offset: THREE.Vector3 }[];
    };
  }>({
    rootGroup: null,
    animatedHandles: {},
  });

  const applyCameraPreset = (preset: 'iso' | 'front' | 'top') => {
    setCameraPreset(preset);
    if (preset === 'iso') {
      cameraTargetRef.current = {
        pos: new THREE.Vector3(4.8, 3.3, 5.4),
        target: new THREE.Vector3(0, 0.85, 0),
        active: true,
      };
    } else if (preset === 'front') {
      cameraTargetRef.current = {
        pos: new THREE.Vector3(0, 1.35, 6.8),
        target: new THREE.Vector3(0, 0.9, 0),
        active: true,
      };
    } else {
      cameraTargetRef.current = {
        pos: new THREE.Vector3(0.01, 7.2, 0.01),
        target: new THREE.Vector3(0, 0.6, 0),
        active: true,
      };
    }
  };

  // Initialize Three.js WebGL stage once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 300);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xf1f5f9);
    scene.fog = new THREE.Fog(0xf1f5f9, 14, 34);

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 80);
    camera.position.set(4.8, 3.3, 5.4);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmremGenerator.dispose();

    // Balanced studio lighting rig
    const hemi = new THREE.HemisphereLight(0xf8fafc, 0x94a3b8, 0.85);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfffbeb, 1.9);
    keyLight.position.set(6, 9, 6);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.width = 1024;
    keyLight.shadow.mapSize.height = 1024;
    keyLight.shadow.camera.left = -5;
    keyLight.shadow.camera.right = 5;
    keyLight.shadow.camera.top = 5;
    keyLight.shadow.camera.bottom = -5;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xcffafe, 0.85);
    rimLight.position.set(-5, 4, -5);
    scene.add(rimLight);

    // Optical bench base & precision grid
    const benchGeo = new THREE.BoxGeometry(8.2, 0.22, 4.6);
    const benchMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      metalness: 0.35,
      roughness: 0.55,
    });
    const bench = new THREE.Mesh(benchGeo, benchMat);
    bench.position.y = -0.11;
    bench.receiveShadow = true;
    scene.add(bench);

    const grid = new THREE.GridHelper(8, 16, 0x94a3b8, 0xcbd5e1);
    grid.position.y = 0.005;
    scene.add(grid);

    const rootGroup = new THREE.Group();
    scene.add(rootGroup);
    sceneRefs.current.rootGroup = rootGroup;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.07;
    controls.minDistance = 2.6;
    controls.maxDistance = 14;
    controls.maxPolarAngle = Math.PI * 0.48;
    controls.target.set(0, 0.85, 0);
    controls.update();

    controls.addEventListener('start', () => {
      cameraTargetRef.current.active = false;
    });

    // Raycaster for component inspection
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let lastHoverCheck = 0;

    const onPointerMove = (e: PointerEvent) => {
      const now = performance.now();
      if (now - lastHoverCheck < 65) return;
      lastHoverCheck = now;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(rootGroup.children, true);
      if (hits.length > 0) {
        let obj: THREE.Object3D | null = hits[0].object;
        while (obj && !obj.userData?.partName) {
          obj = obj.parent;
        }
        if (obj?.userData?.partName) {
          setHoveredPart({
            name: String(obj.userData.partName),
            detail: String(obj.userData.partDetail ?? ''),
          });
          renderer.domElement.style.cursor = 'pointer';
          return;
        }
      }
      setHoveredPart(null);
      renderer.domElement.style.cursor = 'grab';
    };

    renderer.domElement.addEventListener('pointermove', onPointerMove);

    const onResize = () => {
      if (!container) return;
      const w = Math.max(container.clientWidth, 300);
      const h = Math.max(container.clientHeight, 260);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };

    const resizeObserver = new ResizeObserver(onResize);
    resizeObserver.observe(container);

    // Pre-allocated animation state
    let frameId = 0;
    let disposed = false;
    let beltPhase = 0;
    let explodeCurrent = 0;
    let clusterCurrentX = 0;
    let plateCurrentZ = 0;
    let lastTime = performance.now();

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || !gl.fenceSync) {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 6);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 6);
    }

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min((now - lastTime) / 1000, 0.08);
      lastTime = now;

      const cur = simRef.current;
      const handles = sceneRefs.current.animatedHandles;
      const speedScale = cur.isPlaying ? (cur.slowMotion ? 0.22 : 1.0) : 0;

      // Damped camera preset transitions
      if (cameraTargetRef.current.active) {
        camera.position.lerp(cameraTargetRef.current.pos, 1 - Math.exp(-7 * dt));
        controls.target.lerp(cameraTargetRef.current.target, 1 - Math.exp(-7 * dt));
        if (camera.position.distanceTo(cameraTargetRef.current.pos) < 0.03) {
          cameraTargetRef.current.active = false;
        }
      }
      controls.update();

      // Damped Exploded View
      explodeCurrent = THREE.MathUtils.damp(explodeCurrent, cur.explode, 8, dt);
      if (handles.explodeParts) {
        for (const item of handles.explodeParts) {
          item.obj.position.set(
            item.basePos.x + item.offset.x * explodeCurrent,
            item.basePos.y + item.offset.y * explodeCurrent,
            item.basePos.z + item.offset.z * explodeCurrent,
          );
        }
      }

      // Experiment-specific kinematics
      const kin = cur.output.kinematics;
      const driverRadPerSec = ((kin.driverRpm / 60) * Math.PI * 2) * 0.065 * speedScale;
      const drivenRadPerSec = ((kin.drivenRpm / 60) * Math.PI * 2) * 0.065 * speedScale;

      if (cur.experimentId === 'belt-drives') {
        if (handles.driver) handles.driver.rotation.z -= driverRadPerSec * dt;
        if (handles.driven) handles.driven.rotation.z -= drivenRadPerSec * dt;
        if (handles.beltMarkers && handles.beltPath) {
          beltPhase = (beltPhase + dt * 0.28 * speedScale * (kin.driverRpm / 1440)) % 1;
          const count = handles.beltMarkers.length;
          for (let i = 0; i < count; i++) {
            const u = (beltPhase + i / count) % 1;
            const pt = handles.beltPath.getPointAt(u);
            handles.beltMarkers[i].position.copy(pt);
          }
        }
      } else if (cur.experimentId === 'spur-helical-gear') {
        if (handles.driver) handles.driver.rotation.z -= driverRadPerSec * dt;
        if (handles.driven) handles.driven.rotation.z += drivenRadPerSec * dt;
      } else if (cur.experimentId === 'bevel-worm-gear') {
        const mode = String(cur.params.driveMode ?? 'worm');
        if (mode === 'bevel') {
          if (handles.driver) handles.driver.rotation.x += driverRadPerSec * dt;
          if (handles.driven) handles.driven.rotation.z -= drivenRadPerSec * dt;
        } else {
          if (handles.driver) handles.driver.rotation.x += driverRadPerSec * dt * 1.4;
          if (handles.driven) handles.driven.rotation.z -= drivenRadPerSec * dt;
        }
      } else if (cur.experimentId === 'gear-box') {
        if (handles.driver) handles.driver.rotation.z -= driverRadPerSec * dt;
        if (handles.secondary) handles.secondary.rotation.z += driverRadPerSec * 0.65 * dt;
        if (handles.driven) handles.driven.rotation.z -= drivenRadPerSec * dt;
        if (handles.slidingCluster) {
          const z = Number(cur.params.speedsCount ?? 6);
          const step = Number(cur.params.activeStep ?? 1);
          const norm = (step - 1) / Math.max(z - 1, 1);
          const targetZ = -0.75 + norm * 1.5;
          clusterCurrentX = THREE.MathUtils.damp(clusterCurrentX, targetZ, 9, dt);
          handles.slidingCluster.position.z = clusterCurrentX;
        }
      } else if (cur.experimentId === 'friction-clutch') {
        if (handles.driver) handles.driver.rotation.z -= driverRadPerSec * dt;
        if (handles.driven) handles.driven.rotation.z -= drivenRadPerSec * dt;
        const engageFrac = Number(cur.params.engagementPct ?? 100) / 100;
        const gap = (1 - engageFrac) * 0.42;
        plateCurrentZ = THREE.MathUtils.damp(plateCurrentZ, gap, 9, dt);
        if (handles.pressurePlate) {
          handles.pressurePlate.position.z =
            (handles.pressurePlate.userData.baseZ ?? 0.35) + plateCurrentZ + explodeCurrent * 0.9;
        }
        if (handles.frictionDiscs) {
          handles.frictionDiscs.forEach((d, idx) => {
            d.position.z =
              (d.userData.baseZ ?? 0) + plateCurrentZ * 0.45 + explodeCurrent * (0.28 * (idx + 1));
          });
        }
      }

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }
    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      if (sceneRefs.current.rootGroup) {
        disposeGroup(sceneRefs.current.rootGroup);
      }
      benchGeo.dispose();
      benchMat.dispose();
      envTarget.dispose();
      controls.dispose();
      renderer.dispose();
    };
  }, []);

  // Rebuild apparatus geometry cleanly whenever experimentId or geometry-defining parameters change
  useEffect(() => {
    const root = sceneRefs.current.rootGroup;
    if (!root) return;
    disposeGroup(root);
    root.clear();
    sceneRefs.current.animatedHandles = {};

    const matSteel = new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      metalness: 0.88,
      roughness: 0.22,
    });
    const matDarkSteel = new THREE.MeshStandardMaterial({
      color: 0x334155,
      metalness: 0.72,
      roughness: 0.42,
    });
    const matNavy = new THREE.MeshStandardMaterial({
      color: 0x0f2942,
      metalness: 0.45,
      roughness: 0.45,
    });
    const matTeal = new THREE.MeshStandardMaterial({
      color: 0x0d9488,
      metalness: 0.42,
      roughness: 0.38,
    });
    const matBronze = new THREE.MeshStandardMaterial({
      color: 0xd99b43,
      metalness: 0.84,
      roughness: 0.26,
    });
    const matRubber = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      metalness: 0.08,
      roughness: 0.82,
    });
    const matTightBelt = new THREE.MeshStandardMaterial({
      color: 0x0f2942,
      metalness: 0.15,
      roughness: 0.7,
    });
    const matFrictionLining = new THREE.MeshStandardMaterial({
      color: 0x926239,
      metalness: 0.1,
      roughness: 0.88,
    });

    const explodeParts: { obj: THREE.Object3D; basePos: THREE.Vector3; offset: THREE.Vector3 }[] = [];

    if (experimentId === 'belt-drives') {
      const ratio = Number(params.velocityRatio ?? 2.5);
      const r1 = 0.46;
      const r2 = Math.min(1.18, r1 * Math.min(ratio, 2.6));
      const cDist = Math.min(3.5, Math.max(2.1, Number(params.centerDistance ?? 900) / 420));
      const x1 = -cDist / 2;
      const x2 = cDist / 2;
      const yShaft = 1.32;

      const pb1 = createPillowBlock(matNavy, matSteel, yShaft - 0.08, 'Driver Bearing Pedestal');
      pb1.position.set(x1, 0, -0.52);
      const pb2 = createPillowBlock(matNavy, matSteel, yShaft - 0.08, 'Driven Bearing Pedestal');
      pb2.position.set(x2, 0, -0.52);
      root.add(pb1, pb2);

      // Driver Pulley
      const driverGrp = new THREE.Group();
      driverGrp.position.set(x1, yShaft, 0);
      const p1Body = new THREE.Mesh(new THREE.CylinderGeometry(r1, r1, 0.36, 36), matDarkSteel);
      p1Body.rotation.x = Math.PI / 2;
      p1Body.castShadow = true;
      p1Body.userData = { partName: 'Driver Pulley (d₁)', partDetail: `Pitch diameter ${params.d1} mm at ${params.driverRpm} rpm` };
      const p1Hub = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.65, 20), matSteel);
      p1Hub.rotation.x = Math.PI / 2;
      const p1Mark = new THREE.Mesh(new THREE.BoxGeometry(r1 * 1.6, 0.06, 0.38), matTeal);
      driverGrp.add(p1Body, p1Hub, p1Mark);
      root.add(driverGrp);

      // Driven Pulley
      const drivenGrp = new THREE.Group();
      drivenGrp.position.set(x2, yShaft, 0);
      const p2Body = new THREE.Mesh(new THREE.CylinderGeometry(r2, r2, 0.36, 44), matDarkSteel);
      p2Body.rotation.x = Math.PI / 2;
      p2Body.castShadow = true;
      p2Body.userData = { partName: 'Driven Pulley (d₂)', partDetail: `Velocity ratio ${ratio.toFixed(1)}:1, speed ${output.kinematics.drivenRpm.toFixed(0)} rpm` };
      const p2Hub = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.65, 20), matSteel);
      p2Hub.rotation.x = Math.PI / 2;
      const p2Mark = new THREE.Mesh(new THREE.BoxGeometry(r2 * 1.6, 0.07, 0.38), matNavy);
      drivenGrp.add(p2Body, p2Hub, p2Mark);
      root.add(drivenGrp);

      // Belt Path Curve
      const pts: THREE.Vector3[] = [];
      const segments = 24;
      for (let i = 0; i <= segments; i++) {
        const a = Math.PI * 0.5 + (i / segments) * Math.PI;
        pts.push(new THREE.Vector3(x1 + Math.cos(a) * (r1 + 0.03), yShaft + Math.sin(a) * (r1 + 0.03), 0));
      }
      for (let i = 0; i <= segments; i++) {
        const a = -Math.PI * 0.5 + (i / segments) * Math.PI;
        pts.push(new THREE.Vector3(x2 + Math.cos(a) * (r2 + 0.03), yShaft + Math.sin(a) * (r2 + 0.03), 0));
      }
      const beltCurve = new THREE.CatmullRomCurve3(pts, true);
      const beltMesh = new THREE.Mesh(
        new THREE.TubeGeometry(beltCurve, 80, params.beltType === 'v-belt' ? 0.065 : 0.045, 8, true),
        matRubber,
      );
      beltMesh.castShadow = true;
      beltMesh.userData = {
        partName: params.beltType === 'v-belt' ? '38° V-Belt Strand' : 'Flat Friction Belt',
        partDetail: `Tight T₁ = ${output.derivedRow.tightT1} N | Slack T₂ = ${output.derivedRow.slackT2} N`,
      };
      root.add(beltMesh);

      // Moving belt markers along curve
      const beltMarkers: THREE.Mesh[] = [];
      for (let i = 0; i < 12; i++) {
        const m = new THREE.Mesh(new THREE.SphereGeometry(0.068, 10, 10), i % 2 === 0 ? matTeal : matTightBelt);
        m.userData = { partName: 'Belt Velocity Tracer', partDetail: `Linear belt velocity v = ${output.derivedRow.beltVelocity} m/s` };
        root.add(m);
        beltMarkers.push(m);
      }

      // Idler tensioner on top slack strand
      const idler = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.34, 24), matTeal);
      idler.rotation.x = Math.PI / 2;
      idler.position.set(0, yShaft + (r1 + r2) * 0.5 + 0.24, 0);
      idler.userData = { partName: 'Slack-Side Idler Tensioner', partDetail: 'Maintains initial tension T₀ and increases arc of contact θ₁' };
      root.add(idler);

      explodeParts.push(
        { obj: driverGrp, basePos: driverGrp.position.clone(), offset: new THREE.Vector3(0, 0, 0.7) },
        { obj: drivenGrp, basePos: drivenGrp.position.clone(), offset: new THREE.Vector3(0, 0, 0.7) },
        { obj: idler, basePos: idler.position.clone(), offset: new THREE.Vector3(0, 0.5, 0) },
      );

      sceneRefs.current.animatedHandles = {
        driver: driverGrp,
        driven: drivenGrp,
        beltMarkers,
        beltPath: beltCurve,
        explodeParts,
      };
    } else if (experimentId === 'spur-helical-gear') {
      const z1 = Number(params.z1 ?? 20);
      const ratio = Number(params.gearRatio ?? 3.0);
      const z2 = Math.max(z1 + 2, Math.round(z1 * ratio));
      const isHelical = params.gearType === 'helical';
      const betaRad = isHelical ? (Number(params.helixAngle ?? 20) * Math.PI) / 180 : 0;

      const r1 = 0.62;
      const r2 = Math.min(1.55, r1 * (z2 / z1));
      const cDist = r1 + r2;
      const x1 = -cDist * 0.55;
      const x2 = cDist * 0.45;
      const yAxis = 1.38;

      const pb1 = createPillowBlock(matNavy, matSteel, yAxis - 0.08, 'Pinion Pillow Block');
      pb1.position.set(x1, 0, -0.58);
      const pb2 = createPillowBlock(matNavy, matSteel, yAxis - 0.08, 'Gear Pillow Block');
      pb2.position.set(x2, 0, -0.58);
      root.add(pb1, pb2);

      const pinionGeo = createInvoluteGearGeometry(z1, r1, 0.46, betaRad);
      const pinionMesh = new THREE.Mesh(pinionGeo, matSteel);
      pinionMesh.castShadow = true;
      pinionMesh.userData = {
        partName: isHelical ? `Helical Pinion (z₁=${z1}, β=${params.helixAngle}°)` : `Spur Pinion (z₁=${z1})`,
        partDetail: `Module ${params.moduleMm} mm | Tangential load Ft = ${output.derivedRow.tangentialForceN} N`,
      };
      const pinionGrp = new THREE.Group();
      pinionGrp.position.set(x1, yAxis, 0);
      const shaft1 = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 1.35, 20), matDarkSteel);
      shaft1.rotation.x = Math.PI / 2;
      shaft1.position.z = -0.15;
      pinionGrp.add(pinionMesh, shaft1);
      root.add(pinionGrp);

      const gearGeo = createInvoluteGearGeometry(Math.min(z2, 54), r2, 0.46, -betaRad);
      const gearMesh = new THREE.Mesh(gearGeo, matTeal);
      gearMesh.castShadow = true;
      gearMesh.userData = {
        partName: isHelical ? `Helical Gear (z₂=${z2})` : `Spur Gear (z₂=${z2})`,
        partDetail: `Contact FS = ${output.derivedRow.fsContact} | Bending FS = ${output.derivedRow.fsBending}`,
      };
      const gearGrp = new THREE.Group();
      gearGrp.position.set(x2, yAxis, 0);
      gearGrp.rotation.z = Math.PI / Math.min(z2, 54);
      const shaft2 = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 1.35, 20), matDarkSteel);
      shaft2.rotation.x = Math.PI / 2;
      shaft2.position.z = -0.15;
      gearGrp.add(gearMesh, shaft2);
      root.add(gearGrp);

      explodeParts.push(
        { obj: pinionGrp, basePos: pinionGrp.position.clone(), offset: new THREE.Vector3(-0.35, 0, 0.6) },
        { obj: gearGrp, basePos: gearGrp.position.clone(), offset: new THREE.Vector3(0.35, 0, 0.6) },
      );

      sceneRefs.current.animatedHandles = {
        driver: pinionGrp,
        driven: gearGrp,
        explodeParts,
      };
    } else if (experimentId === 'bevel-worm-gear') {
      const mode = String(params.driveMode ?? 'worm');
      if (mode === 'bevel') {
        const yCenter = 1.35;
        const pbIn = createPillowBlock(matNavy, matSteel, yCenter - 0.08, 'Pinion Input Pedestal');
        pbIn.position.set(-1.35, 0, 0);
        pbIn.rotation.y = Math.PI / 2;
        const pbOut = createPillowBlock(matNavy, matSteel, yCenter - 0.08, 'Bevel Gear Output Pedestal');
        pbOut.position.set(0.55, 0, -0.75);
        root.add(pbIn, pbOut);

        const pinionGrp = new THREE.Group();
        pinionGrp.position.set(-0.52, yCenter, 0);
        const conePinion = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.56, 0.42, 20), matSteel);
        conePinion.rotation.z = -Math.PI / 2;
        conePinion.castShadow = true;
        conePinion.userData = {
          partName: '90° Bevel Pinion',
          partDetail: `Pitch cone angle δ₁ = ${output.derivedRow.pitchOrLeadDeg}°`,
        };
        const pShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 1.4, 18), matDarkSteel);
        pShaft.rotation.z = Math.PI / 2;
        pShaft.position.x = -0.4;
        // Ribbed teeth fins around cone
        for (let i = 0; i < 16; i++) {
          const rib = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.05, 0.07), matDarkSteel);
          const ang = (i / 16) * Math.PI * 2;
          rib.position.set(0, Math.cos(ang) * 0.46, Math.sin(ang) * 0.46);
          rib.rotation.x = ang;
          pinionGrp.add(rib);
        }
        pinionGrp.add(conePinion, pShaft);
        root.add(pinionGrp);

        const gearGrp = new THREE.Group();
        gearGrp.position.set(0.42, yCenter, 0.18);
        const coneGear = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.96, 0.42, 28), matTeal);
        coneGear.rotation.x = Math.PI / 2;
        coneGear.castShadow = true;
        coneGear.userData = {
          partName: 'Crown Straight Bevel Gear',
          partDetail: `Output speed ${output.derivedRow.outputRpm} rpm | Efficiency 97.5%`,
        };
        const gShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 1.35, 18), matDarkSteel);
        gShaft.rotation.x = Math.PI / 2;
        gShaft.position.z = -0.45;
        for (let i = 0; i < 24; i++) {
          const rib = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.08, 0.42), matNavy);
          const ang = (i / 24) * Math.PI * 2;
          rib.position.set(Math.cos(ang) * 0.82, Math.sin(ang) * 0.82, 0);
          rib.rotation.z = ang;
          gearGrp.add(rib);
        }
        gearGrp.add(coneGear, gShaft);
        root.add(gearGrp);

        explodeParts.push(
          { obj: pinionGrp, basePos: pinionGrp.position.clone(), offset: new THREE.Vector3(-0.7, 0, 0) },
          { obj: gearGrp, basePos: gearGrp.position.clone(), offset: new THREE.Vector3(0, 0, 0.7) },
        );

        sceneRefs.current.animatedHandles = {
          driver: pinionGrp,
          driven: gearGrp,
          explodeParts,
        };
      } else {
        // Worm & Phosphor-Bronze Wheel
        const wormGrp = new THREE.Group();
        wormGrp.position.set(0, 0.58, 0.12);
        const wormShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 2.7, 20), matDarkSteel);
        wormShaft.rotation.z = Math.PI / 2;
        wormShaft.userData = {
          partName: `Hardened Steel Worm (z₁=${params.wormStarts})`,
          partDetail: `Lead angle γ = ${output.derivedRow.pitchOrLeadDeg}° | ${output.derivedRow.statusFlag}`,
        };
        wormGrp.add(wormShaft);

        // Helical worm thread via TubeGeometry
        const starts = Math.max(1, Math.min(4, Number(params.wormStarts ?? 2)));
        for (let s = 0; s < starts; s++) {
          const helixPts: THREE.Vector3[] = [];
          const turns = 5;
          const phase = (s / starts) * Math.PI * 2;
          for (let i = 0; i <= 70; i++) {
            const t = i / 70;
            const ang = t * Math.PI * 2 * turns + phase;
            helixPts.push(new THREE.Vector3(-0.75 + t * 1.5, Math.cos(ang) * 0.25, Math.sin(ang) * 0.25));
          }
          const threadCurve = new THREE.CatmullRomCurve3(helixPts);
          const threadMesh = new THREE.Mesh(new THREE.TubeGeometry(threadCurve, 64, 0.055, 8, false), matSteel);
          threadMesh.castShadow = true;
          threadMesh.userData = wormShaft.userData;
          wormGrp.add(threadMesh);
        }
        root.add(wormGrp);

        const pbLeft = createPillowBlock(matNavy, matSteel, 0.50, 'Worm Bearing Left');
        pbLeft.position.set(-1.15, 0, 0.12);
        pbLeft.rotation.y = Math.PI / 2;
        const pbRight = createPillowBlock(matNavy, matSteel, 0.50, 'Worm Bearing Right');
        pbRight.position.set(1.15, 0, 0.12);
        pbRight.rotation.y = Math.PI / 2;
        root.add(pbLeft, pbRight);

        const wheelGrp = new THREE.Group();
        wheelGrp.position.set(0, 1.65, 0.12);
        const wheelGeo = createInvoluteGearGeometry(Math.min(Number(params.wormWheelTeeth ?? 40), 48), 0.88, 0.38, 0.22);
        const wheelMesh = new THREE.Mesh(wheelGeo, matBronze);
        wheelMesh.castShadow = true;
        wheelMesh.userData = {
          partName: 'Phosphor-Bronze Worm Wheel',
          partDetail: `Efficiency η = ${output.derivedRow.efficiencyPct}% | Heat loss ${output.derivedRow.heatLossW} W`,
        };
        const wheelShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 1.25, 20), matDarkSteel);
        wheelShaft.rotation.x = Math.PI / 2;
        wheelGrp.add(wheelMesh, wheelShaft);
        root.add(wheelGrp);

        const pbWheel = createPillowBlock(matNavy, matSteel, 1.57, 'Wheel Output Pedestal');
        pbWheel.position.set(0, 0, -0.58);
        root.add(pbWheel);

        explodeParts.push(
          { obj: wormGrp, basePos: wormGrp.position.clone(), offset: new THREE.Vector3(0, -0.25, 0.7) },
          { obj: wheelGrp, basePos: wheelGrp.position.clone(), offset: new THREE.Vector3(0, 0.55, 0) },
        );

        sceneRefs.current.animatedHandles = {
          driver: wormGrp,
          driven: wheelGrp,
          explodeParts,
        };
      }
    } else if (experimentId === 'gear-box') {
      // Multi-shaft stepped gearbox (Input, Layshaft, Output Spindle with Sliding Cluster)
      const frameLeft = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.75, 0.16), matNavy);
      frameLeft.position.set(0, 0.9, -1.25);
      const frameRight = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.75, 0.16), matNavy);
      frameRight.position.set(0, 0.9, 1.25);
      frameLeft.userData = { partName: 'Cast-Iron Gearbox Housing', partDetail: `Structural formula ${output.metrics[2]?.value}` };
      frameRight.userData = frameLeft.userData;
      root.add(frameLeft, frameRight);

      // Input shaft (left top)
      const inGrp = new THREE.Group();
      inGrp.position.set(-1.05, 1.28, 0);
      const inShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 2.9, 18), matSteel);
      inShaft.rotation.x = Math.PI / 2;
      inGrp.add(inShaft);
      [-0.65, 0, 0.65].forEach((zOff, idx) => {
        const g = new THREE.Mesh(createInvoluteGearGeometry(18 + idx * 4, 0.34 + idx * 0.08, 0.24), matDarkSteel);
        g.position.z = zOff;
        g.userData = { partName: `Input Cluster Gear ${idx + 1}`, partDetail: `Motor input speed ${params.motorRpm} rpm` };
        inGrp.add(g);
      });
      root.add(inGrp);

      // Intermediate layshaft (bottom center)
      const layGrp = new THREE.Group();
      layGrp.position.set(0, 0.68, 0);
      const layShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 2.7, 18), matSteel);
      layShaft.rotation.x = Math.PI / 2;
      layGrp.add(layShaft);
      [-0.65, 0, 0.65].forEach((zOff, idx) => {
        const g = new THREE.Mesh(createInvoluteGearGeometry(28 - idx * 4, 0.56 - idx * 0.08, 0.24), matBronze);
        g.position.z = zOff;
        g.userData = { partName: `Layshaft Fixed Gear ${idx + 1}`, partDetail: 'Transfers stepped intermediate speed to output cluster' };
        layGrp.add(g);
      });
      root.add(layGrp);

      // Output splined spindle + sliding cluster
      const outGrp = new THREE.Group();
      outGrp.position.set(1.05, 1.28, 0);
      const outShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 3.0, 12), matSteel);
      outShaft.rotation.x = Math.PI / 2;
      outShaft.userData = { partName: 'Splined Output Spindle', partDetail: `Active Step ${params.activeStep}: ${output.derivedRow.activeSpeedRpm} rpm` };
      outGrp.add(outShaft);

      const slidingCluster = new THREE.Group();
      const gSlide1 = new THREE.Mesh(createInvoluteGearGeometry(24, 0.48, 0.24), matTeal);
      gSlide1.position.z = -0.22;
      const gSlide2 = new THREE.Mesh(createInvoluteGearGeometry(32, 0.62, 0.24), matTeal);
      gSlide2.position.z = 0.22;
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.72, 18), matNavy);
      collar.rotation.x = Math.PI / 2;
      gSlide1.userData = { partName: 'Sliding Shifter Gear Cluster', partDetail: `Shifts axially to engage Step ${params.activeStep}` };
      gSlide2.userData = gSlide1.userData;
      slidingCluster.add(gSlide1, gSlide2, collar);
      outGrp.add(slidingCluster);
      root.add(outGrp);

      explodeParts.push(
        { obj: frameLeft, basePos: frameLeft.position.clone(), offset: new THREE.Vector3(0, 0, -0.75) },
        { obj: frameRight, basePos: frameRight.position.clone(), offset: new THREE.Vector3(0, 0, 0.75) },
        { obj: inGrp, basePos: inGrp.position.clone(), offset: new THREE.Vector3(-0.55, 0.25, 0) },
        { obj: outGrp, basePos: outGrp.position.clone(), offset: new THREE.Vector3(0.55, 0.25, 0) },
      );

      sceneRefs.current.animatedHandles = {
        driver: inGrp,
        secondary: layGrp,
        driven: outGrp,
        slidingCluster,
        explodeParts,
      };
    } else if (experimentId === 'friction-clutch') {
      const isMulti = params.clutchType === 'multi';
      const yAxis = 1.35;

      const pbLeft = createPillowBlock(matNavy, matSteel, yAxis - 0.08, 'Flywheel Input Bearing');
      pbLeft.position.set(0, 0, -1.25);
      const pbRight = createPillowBlock(matNavy, matSteel, yAxis - 0.08, 'Splined Output Bearing');
      pbRight.position.set(0, 0, 1.35);
      root.add(pbLeft, pbRight);

      // Driver flywheel group
      const driverGrp = new THREE.Group();
      driverGrp.position.set(0, yAxis, -0.6);
      const flywheel = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 0.22, 40), matDarkSteel);
      flywheel.rotation.x = Math.PI / 2;
      flywheel.castShadow = true;
      flywheel.userData = { partName: 'Cast-Iron Drive Flywheel', partDetail: `Engine speed ${params.shaftRpm} rpm | Power ${params.powerKw} kW` };
      const inShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 1.2, 20), matSteel);
      inShaft.rotation.x = Math.PI / 2;
      inShaft.position.z = -0.5;
      driverGrp.add(flywheel, inShaft);
      root.add(driverGrp);

      // Driven clutch stack
      const drivenGrp = new THREE.Group();
      drivenGrp.position.set(0, yAxis, 0);
      const outShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 2.3, 14), matSteel);
      outShaft.rotation.x = Math.PI / 2;
      outShaft.position.z = 0.65;
      outShaft.userData = {
        partName: 'Splined Driven Output Shaft',
        partDetail: `Output speed ${output.metrics.find((m) => m.key === 'Nout')?.value ?? output.metrics[7]?.value} rpm`,
      };
      drivenGrp.add(outShaft);

      const discCount = isMulti ? 3 : 1;
      const frictionDiscs: THREE.Object3D[] = [];
      for (let i = 0; i < discCount; i++) {
        const disc = new THREE.Group();
        const baseZ = -0.38 + i * 0.22;
        disc.position.z = baseZ;
        disc.userData = {
          baseZ,
          partName: isMulti ? `Multi-Plate Friction Disc #${i + 1}` : 'Single-Plate Friction Disc',
          partDetail: `R_o = ${params.outerRadius} mm, R_i = ${params.innerRadius} mm, μ = ${params.mu}`,
        };
        const lining = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 0.92, 0.08, 36), matFrictionLining);
        lining.rotation.x = Math.PI / 2;
        lining.userData = disc.userData;
        const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.12, 20), matBronze);
        hub.rotation.x = Math.PI / 2;
        disc.add(lining, hub);
        drivenGrp.add(disc);
        frictionDiscs.push(disc);
      }

      const pressurePlate = new THREE.Group();
      const ppBaseZ = isMulti ? 0.34 : -0.14;
      pressurePlate.position.z = ppBaseZ;
      pressurePlate.userData = {
        baseZ: ppBaseZ,
        partName: 'Pressure Plate & Release Springs',
        partDetail: `Clamping force W = ${params.clampingForce} N | Engagement ${params.engagementPct}%`,
      };
      const plateMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.98, 0.98, 0.16, 36), matTeal);
      plateMesh.rotation.x = Math.PI / 2;
      plateMesh.userData = pressurePlate.userData;
      pressurePlate.add(plateMesh);

      for (let s = 0; s < 6; s++) {
        const ang = (s / 6) * Math.PI * 2;
        const spring = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.34, 12), matNavy);
        spring.rotation.x = Math.PI / 2;
        spring.position.set(Math.cos(ang) * 0.62, Math.sin(ang) * 0.62, 0.24);
        spring.userData = pressurePlate.userData;
        pressurePlate.add(spring);
      }
      drivenGrp.add(pressurePlate);
      root.add(drivenGrp);

      explodeParts.push({
        obj: driverGrp,
        basePos: driverGrp.position.clone(),
        offset: new THREE.Vector3(0, 0, -0.55),
      });

      sceneRefs.current.animatedHandles = {
        driver: driverGrp,
        driven: drivenGrp,
        pressurePlate,
        frictionDiscs,
        explodeParts,
      };
    }
  }, [
    experimentId,
    params.beltType,
    params.velocityRatio,
    params.centerDistance,
    params.gearType,
    params.helixAngle,
    params.z1,
    params.gearRatio,
    params.driveMode,
    params.wormStarts,
    params.wormWheelTeeth,
    params.clutchType,
    params.speedsCount,
    output.derivedRow.tightT1,
  ]);

  return (
    <div className="relative w-full h-[380px] sm:h-[430px] rounded-xl border border-slate-200 bg-slate-100 overflow-hidden select-none">
      {/* Isolated WebGL mount container */}
      <div ref={mountRef} className="w-full h-full" />

      {/* Top-left minimal orientation label */}
      <div className="pointer-events-none absolute top-3 left-3 bg-white/95 border border-slate-200 rounded-lg px-3 py-1.5 shadow-sm">
        <p className="text-xs font-medium text-slate-700">
          Interactive 3D Apparatus · Drag to Orbit · Scroll to Zoom
        </p>
      </div>

      {/* Top-right hovered component inspector */}
      {hoveredPart && (
        <div className="pointer-events-none absolute top-3 right-3 max-w-xs bg-slate-900 text-white rounded-lg px-3 py-2 shadow-md border border-slate-700">
          <p className="text-xs font-semibold text-teal-300">{hoveredPart.name}</p>
          {hoveredPart.detail && (
            <p className="text-[11px] text-slate-300 mt-0.5 leading-snug">{hoveredPart.detail}</p>
          )}
        </div>
      )}

      {/* Compact bottom control bar (solid/translucent non-backdrop-blur over WebGL) */}
      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 w-[calc(100%-24px)] max-w-2xl bg-white/95 border border-slate-200 rounded-xl px-3.5 py-2 shadow-sm flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setIsPlaying((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-900 text-white hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {isPlaying ? 'Pause' : 'Run'}
          </button>

          <button
            type="button"
            onClick={() => setSlowMotion((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
              slowMotion
                ? 'bg-teal-50 text-teal-800 border-teal-300'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <Eye className="w-3.5 h-3.5" />
            {slowMotion ? '0.22× Slow' : '1.0× Speed'}
          </button>
        </div>

        <label className="flex items-center gap-2 text-xs text-slate-700">
          <Layers className="w-3.5 h-3.5 text-slate-500 shrink-0" />
          <span className="whitespace-nowrap font-medium">Explode</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={explode}
            onChange={(e) => setExplode(Number(e.target.value))}
            className="w-20 sm:w-24 accent-teal-600 cursor-pointer"
          />
        </label>

        <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg">
          {(['iso', 'front', 'top'] as const).map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => applyCameraPreset(preset)}
              className={`px-2 py-1 text-[11px] font-medium rounded-md capitalize transition-colors whitespace-nowrap shrink-0 ${
                cameraPreset === preset
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {preset === 'iso' ? '3D Iso' : preset}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              setExplode(0);
              applyCameraPreset('iso');
            }}
            title="Reset View"
            className="p-1 text-slate-600 hover:text-slate-900 rounded-md"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
