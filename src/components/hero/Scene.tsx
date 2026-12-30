import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { ContactShadows, Environment, Lightformer, RoundedBox } from '@react-three/drei';
import type { MotionValue } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Group, MathUtils, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, PlaneGeometry, Quaternion, Vector3 } from 'three';
import Extras from './Extras';
import * as tex from './textures';

const { lerp, clamp } = MathUtils;
/** Eased 0..1 as progress p moves from a to b. */
const ease = (p: number, a: number, b: number) => MathUtils.smootherstep(p, a, b);
const DEPTH = 0.3;
const WORDS = ['Wheat', 'Milk', 'Soy'];

const puffAt = (x: number, y: number) =>
  DEPTH * Math.sqrt(Math.max(0, 1 - (x / 0.85) ** 4) * Math.max(0, 1 - (y / 1.275 / 0.87) ** 6));
const facing = new Quaternion();
const turned = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI);
const backOut = (t: number) => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2;

/** One puffed face; the other face is the same geometry turned around. */
function pouchFace() {
  const g = new PlaneGeometry(1.7, 2.55, 48, 72);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const v = pos.getY(i) / 1.275;
    const puff = puffAt(x, pos.getY(i));
    const crimp = Math.abs(v) > 0.87 ? 0.022 * Math.asin(Math.sin(x * 75)) : 0;
    const fold = 0.022 * Math.sin(x * 11 + v * 5) * MathUtils.smoothstep(Math.abs(v), 0.6, 0.85) * (1 - MathUtils.smoothstep(Math.abs(v), 0.85, 0.9));
    pos.setX(i, x * (1 - 0.05 * v ** 8));
    pos.setZ(i, puff + crimp + fold);
  }
  g.computeVertexNormals();
  return g;
}

function World({ progress }: { progress: MotionValue<number> }) {
  const pouch = useRef<Group>(null!);
  const label = useRef<Mesh>(null!);
  const shade = useRef<MeshBasicMaterial>(null!);
  const scan = useRef<Mesh>(null!);
  const code = useRef<Mesh>(null!);
  const card = useRef<Group>(null!);
  const wave = useRef<Mesh>(null!);
  const tags = useRef<(Mesh | null)[]>([]);
  const marks = useRef<(Mesh | null)[]>([]);
  const start = useMemo(() => new Vector3(), []);
  const born = useRef<number | null>(null);
  const size = useThree((s) => s.size);
  const face = useMemo(pouchFace, []);
  const sheet = useMemo(() => new PlaneGeometry(1.2, 1, 48, 20), []);
  const flat = useMemo(() => Float32Array.from(sheet.attributes.position.array), [sheet]);
  const maps = useMemo(() => ({
    front: tex.front(), back: tex.back(), label: tex.label(), card: tex.card(),
    glow: tex.glow(), shadow: tex.shadow(), bars: tex.bars(), tags: WORDS.map(tex.tag),
  }), []);
  const rects = useMemo(tex.markRects, []);

  useEffect(() => () => {
    face.dispose();
    sheet.dispose();
    Object.values(maps).flat().forEach((t) => t.dispose());
  }, [face, sheet, maps]);

  useFrame(({ camera, clock, pointer }) => {
    const p = progress.get();
    const time = clock.elapsedTime;
    born.current ??= time;
    const drop = 1 - (1 - clamp((time - born.current) / 1.1, 0, 1)) ** 3;
    const flip = ease(p, 0.14, 0.29);
    const peel = ease(p, 0.52, 0.63);
    const lift = ease(p, 0.68, 0.73);
    const gone = ease(p, 0.84, 0.89);
    const aspect = size.width / size.height;

    // Fit: the pouch is 60% of screen height on desktop, 45% on phones.
    const frac = window.innerWidth < 900 ? 0.45 : 0.6;
    const camZ = Math.max((2.55 * size.height) / (frac * window.innerHeight), 2.3 / aspect) / 0.6306;
    camera.position.set(Math.sin(p * 11) * 0.12, 0, camZ * (1.05 - 0.05 * ease(p, 0, 0.5)));
    camera.lookAt(0, 0, 0);

    const tilt = window.matchMedia('(hover: hover)').matches ? 1 - peel : 0;
    pouch.current.position.set(0, lerp(4, 0, drop) - gone + Math.sin(time * 1.2) * 0.03, -2.2 * peel);
    pouch.current.rotation.set(
      -pointer.y * 0.08 * tilt,
      lerp(-Math.PI / 6, 0, ease(p, 0, 0.11)) + Math.PI * flip + Math.sin(p * 24) * 0.09 * (1 - peel) + pointer.x * 0.14 * tilt,
      Math.sin(time * 0.8) * 0.015,
    );
    pouch.current.scale.setScalar(1 - 0.15 * peel - 0.4 * gone);
    pouch.current.visible = p < 0.9;
    pouch.current.children.forEach((c) => {
      ((c as Mesh).material as MeshPhysicalMaterial).opacity = 1 - 0.65 * peel;
    });
    pouch.current.updateMatrixWorld();

    const viewH = 0.6306 * (camZ - 2.4);
    const viewW = viewH * aspect;
    const big = Math.min(viewH * 0.7, (viewW * 0.94) / 1.2);
    const s = Math.min(1, viewW / 2.2);

    pouch.current.localToWorld(start.set(0, 0.25, -(DEPTH + 0.012)));
    label.current.position.set(
      lerp(start.x, 0, peel),
      lerp(start.y, 0.14 * viewH * lift, peel),
      lerp(start.z, 2.4, peel) - gone,
    );
    label.current.quaternion.copy(pouch.current.quaternion).multiply(turned).slerp(facing, peel);
    label.current.scale.setScalar(lerp(pouch.current.scale.x, big * (1 - 0.3 * lift), peel) * (1 - gone));
    shade.current.opacity = 0.3 * peel;

    // Hugs the pouch while stuck on, then lifts off flat.
    const pos = sheet.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const hug = puffAt(flat[i * 3], flat[i * 3 + 1] + 0.25) - DEPTH;
      pos.setZ(i, hug * (1 - peel));
    }
    pos.needsUpdate = true;

    marks.current.forEach((m, i) => {
      if (!m) return;
      const t = ease(p, 0.63 + i * 0.017, 0.65 + i * 0.017);
      const [x, y, w] = rects[i];
      m.visible = t > 0;
      m.scale.x = w * t;
      m.position.set(x - (w * (1 - t)) / 2, y, 0.004);
    });

    const sweep = ease(p, 0.33, 0.49);
    const beam = ease(p, 0.3, 0.33) * (1 - ease(p, 0.49, 0.52));
    scan.current.visible = code.current.visible = beam > 0;
    scan.current.position.set(0, lerp(-0.35, -1.04, (sweep * 3) % 1), DEPTH + 0.12);
    [scan.current, ...scan.current.children].forEach((m) => {
      ((m as Mesh).material as MeshBasicMaterial).opacity = beam;
    });
    maps.bars.repeat.x = sweep;
    code.current.scale.x = Math.max(0.001, sweep);
    code.current.position.set(-0.372 * (1 - sweep), -0.695, 0.318);

    tags.current.forEach((m, n) => {
      if (!m) return;
      const i = Math.floor(n / 3);
      const lag = n % 3;
      const t = ease(p - lag * 0.008, 0.69 + i * 0.025, 0.77 + i * 0.025);
      const arc = Math.sin(Math.PI * t);
      m.position.set(
        ((i - 1) * 0.66 * s * t + arc * (i - 1 || 0.8) * 0.45) * (1 - gone),
        lerp(lerp(0.1, -0.32 * viewH, t) + arc * 0.4, 0, gone) + Math.sin(time * 2 + i) * 0.025,
        2.5 + 0.4 * arc - lag * 0.01,
      );
      m.scale.setScalar(backOut(t) * (1 - gone) * s * (1 - lag * 0.15));
      m.visible = t > 0;
    });

    // Stamp: arrives large, lands, rebounds once.
    const land = ease(p, 0.86, 0.9);
    const rebound = Math.sin(Math.PI * clamp((p - 0.9) / 0.035, 0, 1)) * 0.08;
    const fit = Math.min((viewW * 0.72) / 1.5, (viewH * 0.52) / 1.28);
    card.current.visible = land > 0;
    card.current.scale.setScalar(fit * (lerp(1.3, 1, land * land) + rebound) * Math.min(1, land * 4));
    card.current.position.set(0, 0.04 * viewH + Math.sin(time * 1.4) * 0.03, 2.4);
    card.current.rotation.set(-pointer.y * 0.15, pointer.x * 0.2 + Math.sin(time * 0.7) * 0.12, 0);
    const shock = clamp((p - 0.9) / 0.07, 0, 1);
    wave.current.scale.setScalar(lerp(0.6, Math.min(viewW, viewH) * 0.48, shock));
    (wave.current.material as MeshBasicMaterial).opacity = shock > 0 ? 0.7 * (1 - shock) : 0;
  });

  return (
    <>
      <group ref={pouch}>
        {[maps.front, maps.back].map((map, i) => (
          <mesh key={i} geometry={face} rotation-y={i * Math.PI}>
            <meshPhysicalMaterial map={map} roughness={0.3} metalness={0.25} clearcoat={1} clearcoatRoughness={0.08} transparent />
          </mesh>
        ))}
      </group>
      <mesh ref={label} geometry={sheet}>
        <meshBasicMaterial map={maps.label} alphaTest={0.5} toneMapped={false} />
        <mesh position={[0.05, -0.07, -0.04]}>
          <planeGeometry args={[1.8, 1.55]} />
          <meshBasicMaterial ref={shade} map={maps.shadow} transparent depthWrite={false} />
        </mesh>
        {WORDS.map((w, i) => (
          <mesh key={w} ref={(m) => { marks.current[i] = m; }}>
            <planeGeometry args={[1, 0.12]} />
            <meshBasicMaterial color="#8b5cf6" transparent opacity={0.3} depthWrite={false} />
          </mesh>
        ))}
      </mesh>
      <mesh ref={code}>
        <planeGeometry args={[0.744, 0.332]} />
        <meshBasicMaterial map={maps.bars} transparent toneMapped={false} />
      </mesh>
      <mesh ref={scan}>
        <planeGeometry args={[1.5, 0.035]} />
        <meshBasicMaterial color="#8b3dff" transparent toneMapped={false} />
        <mesh>
          <planeGeometry args={[1.7, 0.55]} />
          <meshBasicMaterial map={maps.glow} transparent depthWrite={false} toneMapped={false} />
        </mesh>
      </mesh>
      {maps.tags.flatMap((map, i) => [0, 1, 2].map((lag) => (
        <mesh key={`${i}${lag}`} ref={(m) => { tags.current[i * 3 + lag] = m; }} visible={false}>
          <planeGeometry args={[0.55, 0.23]} />
          <meshBasicMaterial map={map} transparent opacity={[1, 0.3, 0.12][lag]} toneMapped={false} />
        </mesh>
      )))}
      <group ref={card} visible={false}>
        <RoundedBox args={[1.5, 1.28, 0.18]} radius={0.085} smoothness={4}>
          <meshPhysicalMaterial color="#c22a22" roughness={0.12} clearcoat={1} />
        </RoundedBox>
        <mesh position-z={0.095}>
          <planeGeometry args={[1.44, 1.2]} />
          <meshBasicMaterial map={maps.card} transparent toneMapped={false} />
        </mesh>
      </group>
      <mesh ref={wave} position-z={2.2}>
        <ringGeometry args={[0.95, 1.05, 64]} />
        <meshBasicMaterial color="#d9362b" transparent opacity={0} depthWrite={false} />
      </mesh>
    </>
  );
}

export default function Scene({ progress, active, onFail }: {
  progress: MotionValue<number>; active: boolean; onFail: () => void;
}) {
  const [fonts, setFonts] = useState(false);
  useEffect(() => {
    Promise.all([
      document.fonts.load('800 40px "Bricolage Grotesque"'),
      document.fonts.load('600 40px "Plus Jakarta Sans"'),
    ]).finally(() => setFonts(true));
  }, []);

  return (
    <Canvas
      aria-hidden
      dpr={[1, 1.5]}
      camera={{ fov: 35, position: [0, 0, 8.2] }}
      frameloop={active ? 'always' : 'never'}
      // Let touches scroll the page.
      style={{ touchAction: 'pan-y' }}
      onCreated={({ gl }) => gl.domElement.addEventListener('webglcontextlost', onFail)}
    >
      <ambientLight intensity={0.5} />
      <directionalLight position={[3, 4, 5]} intensity={2.2} color="#ffdcb0" />
      <directionalLight position={[-4, 1, -2]} intensity={3} color="#8b5cf6" />
      <Environment resolution={64} frames={1}>
        <Lightformer position={[2, 2, 4]} scale={[1, 5, 1]} intensity={2} color="#fff1dd" />
        <Lightformer position={[-4, 0, 1]} scale={[1, 4, 1]} intensity={2} color="#a78bfa" />
      </Environment>
      {fonts && <><World progress={progress} /><Extras progress={progress} /></>}
      <ContactShadows position={[0, -1.55, 0]} opacity={0.35} scale={6} blur={2.6} far={3} resolution={256} color="#3d1238" />
    </Canvas>
  );
}
