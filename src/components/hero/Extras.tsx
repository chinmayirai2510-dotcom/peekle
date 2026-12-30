import { useFrame, useThree } from '@react-three/fiber';
import type { MotionValue } from 'motion/react';
import { useMemo, useRef } from 'react';
import { BufferAttribute, BufferGeometry, Color, ConeGeometry, CylinderGeometry, InstancedMesh, LatheGeometry, MathUtils, Object3D, SphereGeometry, Vector2 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const ease = (p: number, a: number, b: number) => MathUtils.smootherstep(p, a, b);
const { lerp } = MathUtils;

function paint(g: BufferGeometry, hex: string) {
  const c = new Color(hex);
  const n = g.attributes.position.count;
  const data = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(data, i * 3);
  g.setAttribute('color', new BufferAttribute(data, 3));
  return g;
}

function wheatEar() {
  const parts = [paint(new CylinderGeometry(0.035, 0.045, 1.5, 6).translate(0, -0.65, 0), '#c8922e')];
  for (let i = 0; i < 11; i++) {
    const side = i === 10 ? 0 : i % 2 ? 1 : -1;
    const y = i === 10 ? 1.05 : i * 0.095;
    parts.push(paint(new SphereGeometry(0.12, 10, 8).scale(1, 2, 0.9).rotateZ(-side * 0.5).translate(side * 0.13, y, 0), '#e5a632'));
    parts.push(paint(new ConeGeometry(0.012, 0.65, 4).rotateZ(-side * 0.28).translate(side * 0.3, y + 0.45, 0), '#d6a345'));
  }
  return mergeGeometries(parts);
}

function milkDrops() {
  // Teardrop profile, from the round bottom up to the tip.
  const profile = Array.from({ length: 33 }, (_, i) => {
    const a = Math.PI * (1 - i / 32);
    return new Vector2(0.8 * Math.sin(a) * Math.sin(a / 2), Math.cos(a));
  });
  return mergeGeometries([[0, 0, 0.85], [0.75, -0.55, 0.4], [-0.6, 0.65, 0.28]].map(([x, y, k]) =>
    paint(new LatheGeometry(profile, 32).scale(k, k, k).translate(x, y, 0), '#f4f8ff')));
}

function soybeans() {
  return mergeGeometries([[-0.45, 0, 0], [0.4, 0.25, 1], [0.1, -0.5, 2]].flatMap(([x, y, r]) => [
    paint(new SphereGeometry(0.42, 18, 14).scale(1.2, 0.9, 0.9).rotateZ(r).translate(x, y, 0), '#d9bd62'),
    paint(new SphereGeometry(0.09, 8, 6).scale(2, 0.55, 0.5).rotateZ(r).translate(x, y, 0.37), '#6b4a1d'),
  ]));
}

export default function Extras({ progress }: { progress: MotionValue<number> }) {
  const meshes = useRef<(InstancedMesh | null)[]>([]);
  const sparks = useRef<InstancedMesh>(null!);
  const o = useMemo(() => new Object3D(), []);
  const kinds = useMemo(() => [wheatEar(), milkDrops(), soybeans()], []);
  const size = useThree((s) => s.size);
  const phone = window.innerWidth < 900;
  const each = phone ? 1 : 2;
  const sparkCount = phone ? 20 : 60;

  useFrame(({ clock, camera }) => {
    const p = progress.get();
    const time = clock.elapsedTime;
    const viewH = 0.6306 * (camera.position.z - 2.4);
    const viewW = (viewH * size.width) / size.height;
    const s = Math.min(1, viewW / 2.2);
    const peel = ease(p, 0.52, 0.63);
    const burst = ease(p, 0.84, 0.93);

    meshes.current.forEach((mesh, k) => {
      if (!mesh) return;
      const t = ease(p, 0.69 + k * 0.025, 0.78 + k * 0.025);
      for (let i = 0; i < each; i++) {
        const a = [2.5, 0.6, 4.3][k] + i * Math.PI + p * 2.5;
        const orbit = time * 1.2 + i * Math.PI + k;
        let x = lerp(Math.cos(a) * (1.45 + 0.5 * peel) * s, (k - 1) * 0.66 * s + Math.cos(orbit) * 0.28 * s, t);
        let y = lerp(Math.sin(a) * 1.5 + Math.sin(time + k) * 0.1, -0.32 * viewH + Math.sin(orbit) * 0.24, t);
        // Clear of the card: flank it on the left and right.
        x = lerp(x, ((k + i) % 2 ? 1 : -1) * viewW * 0.46, burst);
        y = lerp(y, (k - 1) * viewH * 0.3, burst);
        o.position.set(x, y, lerp(lerp(i ? -2 : 0.3, 2.2, t), 1.2, burst));
        o.rotation.set(0.35 + Math.sin(time * 0.6 + k) * 0.3, time * 0.4 + k, Math.sin(k * 2 + p * 6) * 0.5);
        o.scale.setScalar(lerp(0.34, 0.13, t) * s);
        if (k === 1) {
          // Droplets stay upright, and stretch and settle like liquid.
          const wobble = Math.sin(time * 3 + i * 2) * 0.08;
          const size = o.scale.x;
          o.rotation.set(0, time * 0.5, Math.sin(time * 1.3 + i) * 0.12);
          o.scale.set(size * (1 - wobble / 2), size * (1 + wobble), size * (1 - wobble / 2));
          o.position.y += Math.sin(time * 1.6 + i * 2) * 0.08 * (1 - t);
        }
        o.updateMatrix();
        mesh.setMatrixAt(i, o.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    });

    const sweep = ease(p, 0.33, 0.49);
    for (let i = 0; i < sparkCount; i++) {
      const born = i / sparkCount;
      const age = sweep - born;
      const life = age > 0 ? Math.max(0, 1 - age * 2.5) * (1 - peel) : 0;
      o.position.set(Math.sin(i * 12.9) * (0.65 + age), lerp(-0.35, -1, born) + Math.sin(i * 7.3) * age * 0.9, 0.5 + age * (i % 3));
      o.scale.setScalar(0.03 * life);
      o.updateMatrix();
      sparks.current.setMatrixAt(i, o.matrix);
    }
    sparks.current.instanceMatrix.needsUpdate = true;
  });

  return (
    <>
      {kinds.map((geometry, k) => (
        <instancedMesh key={`${k}-${each}`} ref={(m) => { meshes.current[k] = m; }} args={[geometry, undefined, each]} frustumCulled={false}>
          <meshStandardMaterial vertexColors roughness={k === 1 ? 0.08 : 0.55} />
        </instancedMesh>
      ))}
      <instancedMesh key={sparkCount} ref={sparks} args={[undefined, undefined, sparkCount]} frustumCulled={false}>
        <octahedronGeometry args={[1, 0]} />
        <meshBasicMaterial color="#8b5cf6" toneMapped={false} />
      </instancedMesh>
    </>
  );
}
