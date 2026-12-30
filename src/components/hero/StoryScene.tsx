import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { ContactShadows, Environment, Lightformer } from '@react-three/drei';
import type { MotionValue } from 'motion/react';
import { useLayoutEffect, useMemo, useRef } from 'react';
import { CanvasTexture, Color, Group, InstancedMesh, MathUtils, Object3D, PerspectiveCamera, PlaneGeometry, SRGBColorSpace, Vector3 } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

import HandPhone from './HandPhone';

const { lerp, smootherstep } = MathUtils;
const COLORS = ['#c8553d', '#e3a33b', '#4f8a5b', '#3f6fa8', '#8a5a9e', '#d9d2c3', '#b73b5e', '#2f8c8c'];

/** Two rows of rounded boxes and jars on each side, all instanced. */
function Products() {
  const boxes = useRef<InstancedMesh>(null!);
  const jars = useRef<InstancedMesh>(null!);
  const labels = useRef<InstancedMesh>(null!);
  const box = useMemo(() => new RoundedBoxGeometry(0.3, 0.42, 0.24, 3, 0.035), []);
  useLayoutEffect(() => {
    const o = new Object3D();
    const color = new Color();
    let b = 0, j = 0, l = 0;
    for (const side of [-1, 1]) for (let level = 0; level < 4; level++) for (let i = 0; i < 52; i++) {
      const z = 2 - i * 0.34;
      // Leave room for the packet we stop at.
      if (side === 1 && level === 2 && Math.abs(z + 6) < 0.42) continue;
      const n = i * 7 + level * 3 + (side + 1);
      const tall = 0.82 + (n % 5) * 0.07;
      const y = 0.13 + level * 0.56 + 0.21 * tall;
      const jar = Math.floor(i / 4 + level) % 3 === 0;
      color.set(COLORS[(Math.floor(i / 3) + level * 2 + side + 1) % COLORS.length]);
      o.position.set(side * 2.05, y, z);
      o.rotation.set(0, ((n % 7) - 3) * 0.025, 0);
      o.scale.set(1, tall, 1);
      o.updateMatrix();
      const mesh = jar ? jars.current : boxes.current;
      const at = jar ? j++ : b++;
      mesh.setMatrixAt(at, o.matrix);
      mesh.setColorAt(at, color);
      o.position.x = side * (jar ? 1.915 : 1.927);
      o.rotation.y = -side * Math.PI / 2;
      o.scale.set(jar ? 0.14 : 0.19, 0.14 * tall, 1);
      o.updateMatrix();
      labels.current.setMatrixAt(l++, o.matrix);
    }
    for (const [m, count] of [[boxes.current, b], [jars.current, j], [labels.current, l]] as const) {
      m.count = count;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }, []);

  return (
    <>
      <instancedMesh ref={boxes} args={[box, undefined, 416]} frustumCulled={false}>
        <meshStandardMaterial roughness={0.45} />
      </instancedMesh>
      <instancedMesh ref={jars} args={[undefined, undefined, 416]} frustumCulled={false}>
        <cylinderGeometry args={[0.13, 0.13, 0.42, 20]} />
        <meshStandardMaterial roughness={0.15} metalness={0.3} />
      </instancedMesh>
      <instancedMesh ref={labels} args={[undefined, undefined, 416]} frustumCulled={false}>
        <planeGeometry />
        <meshStandardMaterial color="#f7f1e6" roughness={0.7} />
      </instancedMesh>
    </>
  );
}

type P = [number, number, number];
function Bar({ a, b, r = 0.008, color = '#c9ced6' }: { a: P; b: P; r?: number; color?: string }) {
  const { mid, length, turn } = useMemo(() => {
    const from = new Vector3(...a);
    const dir = new Vector3(...b).sub(from);
    const o = new Object3D();
    o.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), dir.clone().normalize());
    return { mid: from.addScaledVector(dir, 0.5), length: dir.length(), turn: o.quaternion };
  }, [a, b]);
  return (
    <mesh position={mid} quaternion={turn}>
      <cylinderGeometry args={[r, r, length, 8]} />
      <meshStandardMaterial color={color} metalness={0.85} roughness={0.22} />
    </mesh>
  );
}

/** A wire basket; z runs from the near edge (0) to the far edge (-0.9). */
function Basket() {
  const top = (t: number, s: number): P => [s * lerp(0.42, 0.32, t), 0.95, -0.9 * t];
  const low = (t: number, s: number): P => [s * lerp(0.32, 0.25, t), 0.55, lerp(-0.08, -0.82, t)];
  const steps = Array.from({ length: 10 }, (_, i) => i / 9);
  return (
    <group>
      {[-1, 1].map((s) => (
        <group key={s}>
          <Bar a={top(0, s)} b={top(1, s)} r={0.018} />
          <Bar a={low(0, s)} b={low(1, s)} r={0.012} />
          <Bar a={low(0, s)} b={[s * 0.3, 0.12, -0.05]} r={0.022} />
          <Bar a={low(1, s)} b={[s * 0.24, 0.12, -0.8]} r={0.022} />
          {steps.map((t) => <Bar key={t} a={top(t, s)} b={low(t, s)} />)}
          {[-0.05, -0.8].map((z) => (
            <mesh key={z} position={[s * 0.28, 0.08, z]} rotation-z={Math.PI / 2}>
              <cylinderGeometry args={[0.08, 0.08, 0.05, 20]} />
              <meshStandardMaterial color="#222026" />
            </mesh>
          ))}
        </group>
      ))}
      {[0, 1].map((t) => <Bar key={t} a={top(t, -1)} b={top(t, 1)} r={0.018} />)}
      {steps.map((t) => {
        const s = t * 2 - 1;
        return (
          <group key={t}>
            <Bar a={[s * 0.32, 0.95, -0.9]} b={[s * 0.25, 0.55, -0.82]} />
            <Bar a={[s * 0.32, 0.55, -0.08]} b={[s * 0.25, 0.55, -0.82]} />
            <Bar a={low(t, -1)} b={low(t, 1)} />
          </group>
        );
      })}
      <Bar a={[-0.47, 1, 0.06]} b={[0.47, 1, 0.06]} r={0.035} color="#4c1843" />
    </group>
  );
}

function packetTexture() {
  const el = document.createElement('canvas');
  el.width = 512;
  el.height = 768;
  const c = el.getContext('2d')!;
  c.fillStyle = '#5d1f52';
  c.fillRect(0, 0, 512, 768);
  c.textAlign = 'center';
  // The last argument caps the text width, so names stay on the packet.
  c.fillStyle = '#faf6ef';
  c.font = '800 70px "Bricolage Grotesque", sans-serif';
  c.fillText('Oat & Honey', 256, 190, 390);
  c.fillStyle = '#f2c36b';
  c.font = '700 44px "Bricolage Grotesque", sans-serif';
  c.fillText('Crunch bites', 256, 255, 390);
  for (const [x, y] of [[200, 370], [305, 340], [320, 440], [215, 460]]) {
    c.beginPath();
    c.arc(x, y, 55, 0, Math.PI * 2);
    c.fill();
  }
  c.fillStyle = '#fff';
  c.fillRect(126, 560, 260, 120);
  c.fillStyle = '#17101a';
  for (let x = 146, i = 0; x < 362; i++) {
    const w = 3 + ((i * 7) % 3) * 3;
    c.fillRect(x, 575, w, 90);
    x += w + 6;
  }
  const t = new CanvasTexture(el);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function Packet() {
  const map = useMemo(packetTexture, []);
  const geometry = useMemo(() => {
    const g = new PlaneGeometry(0.46, 0.68, 30, 40);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i) / 0.23;
      const v = p.getY(i) / 0.34;
      p.setZ(i, 0.08 * Math.sqrt(Math.max(0, 1 - u ** 4) * Math.max(0, 1 - (v / 0.88) ** 6)));
    }
    g.computeVertexNormals();
    return g;
  }, []);
  return (
    <mesh geometry={geometry} position={[1.84, 1.48, -6]} scale={0.68} rotation-y={-Math.PI / 2}>
      <meshPhysicalMaterial map={map} roughness={0.3} clearcoat={1} clearcoatRoughness={0.1} />
    </mesh>
  );
}

function World({ progress }: { progress: MotionValue<number> }) {
  const size = useThree((s) => s.size);
  useFrame(({ camera }) => {
    const p = progress.get();
    const walk = smootherstep(p, 0, 0.32);
    const turn = smootherstep(p, 0.3, 0.46);
    const push = smootherstep(p, 0.68, 0.82);
    const stride = Math.sin(walk * 34) * 0.025 * (1 - turn);
    camera.position.set(
      lerp(0, 0.85, turn) + push * 0.12 + stride * 0.6,
      lerp(1.65, 1.51, turn) + Math.abs(stride),
      lerp(1.6, -6, smootherstep(p, 0, 0.44)),
    );
    camera.rotation.set(lerp(-0.2, -0.03, turn), -turn * Math.PI / 2, 0, 'YXZ');
    // Keep the view wide enough on upright phones.
    const lens = camera as PerspectiveCamera;
    lens.fov = size.width < size.height ? 68 : 52;
    lens.updateProjectionMatrix();
  });

  return (
    <>
      <Products />
      <Packet />
      {[-1, 1].map((s) => (
        <group key={s} position-x={s * 2.1}>
          {[0.1, 0.66, 1.22, 1.78, 2.34].map((y) => (
            <mesh key={y} position={[0, y, -7]}>
              <boxGeometry args={[0.55, 0.05, 19]} />
              <meshStandardMaterial color="#e9e4dc" roughness={0.35} metalness={0.2} />
            </mesh>
          ))}
          <mesh position={[s * 0.3, 1.25, -7]}>
            <boxGeometry args={[0.06, 2.5, 19]} />
            <meshStandardMaterial color="#8d8478" />
          </mesh>
        </group>
      ))}
      <mesh rotation-x={-Math.PI / 2} position-z={-7}>
        <planeGeometry args={[6, 26]} />
        <meshStandardMaterial color="#cfc7ba" roughness={0.22} metalness={0.15} />
      </mesh>
      {Array.from({ length: 7 }, (_, i) => (
        <mesh key={i} position={[0, 3.3, 1 - i * 2.6]}>
          <boxGeometry args={[1.1, 0.04, 0.22]} />
          <meshBasicMaterial color="#fffdf4" />
        </mesh>
      ))}
      {/* The cart stays where you leave it when you turn to the shelf. */}
      <group position={[0, 0, -0.1]}>
        <CartRoll progress={progress} />
      </group>
    </>
  );
}

function CartRoll({ progress }: { progress: MotionValue<number> }) {
  const cart = useRef<Group>(null!);
  useFrame(() => {
    cart.current.position.z = lerp(1.6, -6, smootherstep(progress.get(), 0, 0.44)) - 0.6;
  });
  return (
    <group ref={cart}>
      <Basket />
      <ContactShadows position={[0, 0.02, -0.45]} scale={2} opacity={0.5} blur={2.2} far={1.2} resolution={256} />
    </group>
  );
}

export default function StoryScene({ progress, active }: { progress: MotionValue<number>; active: boolean }) {
  return (
    <Canvas aria-hidden dpr={[1, 1.5]} frameloop={active ? 'always' : 'never'} camera={{ fov: 52, near: 0.05, far: 40 }} style={{ touchAction: 'pan-y' }}>
      <color attach="background" args={['#e8e2d8']} />
      <fog attach="fog" args={['#e8e2d8', 4, 18]} />
      <hemisphereLight args={['#fffaf0', '#8a7f72', 1.3]} />
      <directionalLight position={[1, 4, 2]} intensity={1.4} color="#fff0da" />
      <Environment resolution={64} frames={1}>
        <Lightformer position={[0, 4, 0]} rotation-x={Math.PI / 2} scale={[2, 8, 1]} intensity={2} />
        <Lightformer position={[-3, 1, 2]} scale={[1, 3, 1]} intensity={1} color="#c4b5fd" />
      </Environment>
      <World progress={progress} />
      <HandPhone progress={progress} makePacket={packetTexture} />
    </Canvas>
  );
}
