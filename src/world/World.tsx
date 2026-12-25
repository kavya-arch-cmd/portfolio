import { PerformanceMonitor } from '@react-three/drei';
import { Canvas, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { DestinationId } from '../content/destinations';
import { ambience } from '../ui/ambience';
import { CameraRig } from './CameraRig';
import { Car, type CarState, type DriveRequest } from './Car';
import { Destinations } from './Destinations';
import { Landscape } from './Landscape';
import { Meadow } from './Meadow';
import { Village } from './Village';
import { PLACEMENTS } from './layout';
import { Birds, LeafBurst, WorldClock } from './life';
import { FrameBudget, wakeShadows } from './perf';
import { Periphery } from './Periphery';
import { Road } from './Road';
import { StaticBatch } from './StaticBatch';
import { WEBGL_LOST_EVENT } from './events';

/** Phones and tablets get a lighter shadow map and pixel ratio so the first frame and every frame after stay quick. */
const LIGHT = window.matchMedia?.('(pointer: coarse)').matches ?? false;
/** Sharpest pixel ratio we render at. Modest GPUs drop to 1 while anything large moves (see useSharpness). */
const MAX_DPR = Math.max(1, Math.min(window.devicePixelRatio || 1, LIGHT ? 1.5 : 2));

/** Laptop graphics built into the processor: fine for a still view, too slow for a moving one at full sharpness. */
const INTEGRATED = /Intel(?!.*\bArc\b)|Radeon\(TM\) (Vega|Graphics)|Basic Render|SwiftShader/i;

function gpuName(gl: WebGLRenderingContext | WebGL2RenderingContext) {
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  return String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
}

/** How long after a drive or drag the camera may still be gliding, in ms. */
const SETTLE = 1700;

/**
 * Pixel ratio for the current moment. On modest GPUs the view is drawn at 1 while the car
 * drives or the visitor moves the camera, where the difference is hard to see, and at full
 * sharpness once it rests. It changes only at the start and end of a movement: resizing the
 * canvas mid-drive is itself a visible hitch.
 */
function useSharpness(driving: boolean) {
  const [modest, setModest] = useState(false);
  const [always, setAlways] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [settling, setSettling] = useState(false);
  const active = driving || dragging;
  useEffect(() => {
    if (active) {
      setSettling(true);
      return;
    }
    const id = window.setTimeout(() => setSettling(false), SETTLE);
    return () => window.clearTimeout(id);
  }, [active]);
  useEffect(() => {
    const up = () => setDragging(false);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => {
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
  }, []);
  const moving = active || settling;
  return {
    dpr: always || (modest && moving) ? 1 : MAX_DPR,
    onDrag: () => setDragging(true),
    /** Frames are running slow: go easier on movement from now on. */
    onSlow: () => setModest(true),
    /** Slow again and again: stay light all the time. */
    onVerySlow: () => setAlways(true),
  };
}

/**
 * Compiles every material once the scene is mounted, then reports ready after the first
 * frames have been drawn, so the loading screen hides only when the world is on screen.
 */
function Ready({ onReady }: { onReady: () => void }) {
  const { gl, scene, camera } = useThree();
  useEffect(() => {
    gl.compile(scene, camera);
    let id = requestAnimationFrame(() => {
      id = requestAnimationFrame(onReady);
    });
    return () => cancelAnimationFrame(id);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

function Lights() {
  const gl = useThree((s) => s.gl);
  // A quarter of the shadow pixels on modest GPUs, with a matching blur so edges look the same.
  const integrated = useMemo(() => INTEGRATED.test(gpuName(gl.getContext())), [gl]);
  return (
    <>
      <hemisphereLight args={['#FFF6E6', '#D2BC9C', 1.45]} />
      <directionalLight
        position={[-20, 32, 18]}
        intensity={2.2}
        color="#FFE6C4"
        castShadow
        shadow-mapSize={LIGHT || integrated ? [2048, 2048] : [4096, 4096]}
        shadow-camera-left={-52}
        shadow-camera-right={52}
        shadow-camera-top={42}
        shadow-camera-bottom={-42}
        shadow-camera-near={1}
        shadow-camera-far={130}
        shadow-bias={-0.0004}
        shadow-normalBias={0.03}
        shadow-radius={integrated && !LIGHT ? 2 : 4}
      />
    </>
  );
}

export function World({
  request,
  reducedMotion,
  driving,
  onSelect,
  onArrive,
  onReady,
  focusId,
  paused,
}: {
  focusId: { id: DestinationId; nonce: number } | null;
  request: DriveRequest | null;
  reducedMotion: boolean;
  driving: boolean;
  onSelect: (id: DestinationId) => void;
  onArrive: (id: DestinationId) => void;
  onReady: () => void;
  /** True while a full-screen page covers the world: stop rendering to save battery and GPU. */
  paused: boolean;
}) {
  const car = useRef<CarState>({ pos: new THREE.Vector3(), heading: 0 }).current;
  const drivingRef = useRef(false);
  // Arrival burst rises from the destination's signboard.
  const burstOrigin = useMemo(() => {
    if (!focusId) return null;
    const s = PLACEMENTS[focusId.id].sign;
    return new THREE.Vector3(s.x, s.y + 2.6, s.z);
  }, [focusId]);
  // Arrival hop and leaf burst move shadow casters: keep shadows live while they play.
  useEffect(() => {
    if (focusId) wakeShadows(3.2);
  }, [focusId]);
  // A page opened mid-drive freezes the car: don't leave its engine running.
  useEffect(() => {
    if (paused) ambience.park();
  }, [paused]);
  const { dpr, onDrag, onSlow, onVerySlow } = useSharpness(driving);
  return (
    <Canvas
      shadows="percentage"
      dpr={dpr}
      frameloop={paused ? 'never' : 'always'}
      camera={{ position: [0, 40, 50], fov: 28, near: 0.5, far: 500 }}
      onPointerDown={onDrag}
      onCreated={(state) => {
        if (INTEGRATED.test(gpuName(state.gl.getContext()))) onSlow();
        state.gl.toneMapping = THREE.NeutralToneMapping;
        state.gl.toneMappingExposure = 1.12;
        // Soft studio reflections (no network fetch) so paint and gold read as real materials.
        const pmrem = new THREE.PMREMGenerator(state.gl);
        state.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
        state.scene.environmentIntensity = 0.35;
        state.gl.domElement.addEventListener('webglcontextlost', (e) => {
          e.preventDefault();
          window.dispatchEvent(new Event(WEBGL_LOST_EVENT));
        });
        if (import.meta.env.DEV) (window as unknown as { __r3f: unknown }).__r3f = state;
      }}
      onPointerMissed={() => (document.body.style.cursor = '')}
    >
      <color attach="background" args={['#F3E6D5']} />
      {/* Catches slow GPUs we could not recognise by name. */}
      <PerformanceMonitor flipflops={3} onDecline={onSlow} onFallback={onVerySlow} />
      <FrameBudget drivingRef={drivingRef} />
      <Lights />
      <Meadow />
      <Periphery />
      <WorldClock reducedMotion={reducedMotion} />
      <Birds />
      <StaticBatch>
        <Village />
        <Road />
        <Landscape />
        <Destinations onSelect={onSelect} disabled={driving} arrival={focusId} />
      </StaticBatch>
      <LeafBurst origin={burstOrigin} trigger={focusId?.nonce ?? 0} />
      <Car request={request} reducedMotion={reducedMotion} onArrive={onArrive} car={car} drivingRef={drivingRef} />
      <CameraRig car={car} drivingRef={drivingRef} focusId={focusId} reducedMotion={reducedMotion} />
      <Ready onReady={onReady} />
    </Canvas>
  );
}

export default World;
