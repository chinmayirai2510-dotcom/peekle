import { useFrame } from '@react-three/fiber';
import type { MotionValue } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import model from './handModel';
import logoUrl from './logoImage';
import { Bone, CanvasTexture, ExtrudeGeometry, Group, MeshBasicMaterial, MeshPhysicalMaterial, Shape, type Object3D, MathUtils, Matrix4, Quaternion, SkinnedMesh, SRGBColorSpace, Vector3 } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const { lerp, smootherstep } = MathUtils;
// Finger angles solved for this grip: [joint number, axis, degrees].
const POSE: { F: number[]; wrist: number[]; bend: Record<string, [number, number[], number][]> } = {"F":[-0.7933533402912352,0.6087614290087207,0],"wrist":[0.05333333333333334,-0.0833880576,-0.052533431466666676],"bend":{"index-finger":[[1,[-1,0,0],2.2956416000000006],[1,[0,0,-1],29.566805333333328],[2,[0,0,-1],31.956992000000007],[3,[0,0,-1],58.30758400000001]],"middle-finger":[[1,[-1,0,0],-6.1450112],[1,[0,0,-1],31.855871999999998],[2,[0,0,-1],60.15325866666667],[3,[0,0,-1],55.37723733333334]],"ring-finger":[[1,[-1,0,0],-15.0],[1,[0,0,-1],34.0],[2,[0,0,-1],60.90666666666667],[3,[0,0,-1],52.388386133333334]],"pinky-finger":[[1,[-1,0,0],-15.0],[1,[0,0,-1],35.109376],[2,[0,0,-1],52.490624000000004],[3,[0,0,-1],44.04084053333334]],"thumb":[[0,[1,0,0],5.725337600000009],[0,[0,1,0],9.996953600000001],[0,[0,0,1],-9.107251199999995],[1,[0,0,1],-7.550950399999996],[1,[0,1,0],13.543500800000004],[2,[0,0,-1],-10.0]]}};

const chain = (f: string) => ['metacarpal', 'phalanx-proximal', ...(f === 'thumb' ? [] : ['phalanx-intermediate']), 'phalanx-distal', 'tip']
  .map((part) => `${f}-${part}`);

function grip(scene: Object3D) {
    const skin = new MeshPhysicalMaterial({ color: '#bd8a74', roughness: 0.62, sheen: 0.6, sheenColor: '#ffb4a0', sheenRoughness: 0.5, clearcoat: 0.08, clearcoatRoughness: 0.6 });
    scene.traverse((o) => {
      if (o instanceof SkinnedMesh) {
        o.material = skin;
        o.frustumCulled = false;
      }
    });
    const joint = (name: string) => scene.getObjectByName(name) as Bone;
    for (const [finger, bends] of Object.entries(POSE.bend)) {
      for (const [k, axis, degrees] of bends) {
        const turn = new Quaternion().setFromAxisAngle(new Vector3(...axis).normalize(), MathUtils.degToRad(degrees));
        const names = chain(finger).slice(k);
        const origin = joint(names[0]).position.clone();
        for (const name of names) {
          const b = joint(name);
          b.position.sub(origin).applyQuaternion(turn).add(origin);
          b.quaternion.premultiply(turn);
        }
      }
    }
    // Turn the hand so the palm faces you, behind the phone.
    const f = new Vector3(...POSE.F).normalize();
    const palm = new Vector3(0, 0, 1);
    const to = new Matrix4().makeBasis(f, new Vector3().crossVectors(f, palm), palm);
    const from = new Matrix4().makeBasis(new Vector3(0, -1, 0), new Vector3(0, 0, -1), new Vector3(-1, 0, 0));
    const rotation = new Quaternion().setFromRotationMatrix(to.multiply(from.transpose()));
    const position = new Vector3(...POSE.wrist).sub(joint('wrist').position.clone().applyQuaternion(rotation));
    return { scene, rotation, position };
}

/** Reads the hand straight from the bundled bytes, so no request can be blocked. */
function useGrip() {
  const [hand, setHand] = useState<ReturnType<typeof grip> | null>(null);
  useEffect(() => {
    const bytes = Uint8Array.from(atob(model.split(',')[1]), (ch) => ch.charCodeAt(0));
    new GLTFLoader().parse(bytes.buffer, '', (gltf) => {
      setHand(grip(gltf.scene));
      console.info('Peekle: hand ready');
    }, (error) => console.error('Peekle: hand failed to load', error));
  }, []);
  return hand;
}

type Ctx = CanvasRenderingContext2D;

/** Your logo, centred on x with its middle at y. */
function drawLogo(c: Ctx, logo: HTMLImageElement, x: number, y: number, width: number) {
  if (!logo.naturalWidth) return;
  const height = width * (logo.naturalHeight / logo.naturalWidth);
  c.drawImage(logo, x - width / 2, y - height / 2, width, height);
}

function box(c: Ctx, color: string, x: number, y: number, w: number, h: number, r: number) {
  c.fillStyle = color;
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  c.fill();
}

/** The Peekle app, drawn to the phone's screen (330 x 720). */
function drawScreen(c: Ctx, packet: CanvasImageSource, logo: HTMLImageElement, p: number) {
  c.clearRect(0, 0, 330, 720);
  c.save();
  c.beginPath();
  c.roundRect(0, 0, 330, 720, 42);
  c.clip();
  if (p < 0.57) {
    box(c, '#faf6ef', 0, 0, 330, 720, 0);
    drawLogo(c, logo, 165, 160, 270);
  } else {
    // Camera view of the shelf.
    box(c, '#51463c', 0, 0, 330, 720, 0);
    box(c, '#8e1537', -40, 250, 85, 250, 14);
    box(c, '#c9bfae', 288, 270, 85, 230, 14);
    box(c, '#e9e4dc', 0, 500, 330, 30, 0);
    c.drawImage(packet, 62, 196, 206, 309);
    c.strokeStyle = '#fff';
    c.lineWidth = 6;
    c.lineCap = 'round';
    for (const [x, y, dx, dy] of [[40, 172, 1, 1], [290, 172, -1, 1], [40, 532, 1, -1], [290, 532, -1, -1]]) {
      c.beginPath();
      c.moveTo(x, y + 36 * dy);
      c.lineTo(x, y);
      c.lineTo(x + 36 * dx, y);
      c.stroke();
    }
    box(c, '#faf6ef', 40, 56, 250, 70, 35);
    drawLogo(c, logo, 165, 91, 210);
    const found = p >= 0.68;
    if (!found) {
      const wave = Math.abs((((p - 0.57) / 0.11) * 3) % 2 - 1);
      c.shadowColor = '#8b3dff';
      c.shadowBlur = 40;
      box(c, '#b98aff', 46, lerp(505, 215, wave), 238, 6, 3);
      c.shadowBlur = 0;
    }
    box(c, found ? '#23794a' : '#faf6ef', 28, 600, 274, 70, 35);
    c.fillStyle = found ? '#fff' : '#2a1027';
    c.font = '700 24px "Plus Jakarta Sans", sans-serif';
    c.fillText(found ? '✓ Barcode found' : 'Scanning...', 165, 644);
  }
  box(c, '#0c0b10', 115, 12, 100, 28, 14);
  c.restore();
}

/** A slab with rounded corners, like a phone body. */
function phoneBody() {
  const w = 0.036, h = 0.075, r = 0.012;
  const shape = new Shape()
    .moveTo(-w + r, -h).lineTo(w - r, -h).quadraticCurveTo(w, -h, w, -h + r)
    .lineTo(w, h - r).quadraticCurveTo(w, h, w - r, h)
    .lineTo(-w + r, h).quadraticCurveTo(-w, h, -w, h - r)
    .lineTo(-w, -h + r).quadraticCurveTo(-w, -h, -w + r, -h);
  const geometry = new ExtrudeGeometry(shape, { depth: 0.006, bevelThickness: 0.001, bevelSize: 0.001, bevelSegments: 3, curveSegments: 16 });
  return geometry.translate(0, 0, -0.0035);
}

export default function HandPhone({ progress, makePacket }: { progress: MotionValue<number>; makePacket: () => CanvasTexture }) {
  const rig = useRef<Group>(null!);
  const held = useRef<Group>(null!);
  const last = useRef(-1);
  const shade = useRef<MeshBasicMaterial>(null!);
  const body = useMemo(phoneBody, []);
  const hand = useGrip();
  const logo = useMemo(() => new Image(), []);
  useEffect(() => {
    // Redraw the screen as soon as the logo has decoded.
    logo.onload = () => { last.current = -1; };
    logo.src = logoUrl;
    last.current = -1;
  }, [logo]);
  useEffect(() => console.info('Peekle: phone ready'), []);
  const screen = useMemo(() => {
    const el = document.createElement('canvas');
    el.width = 660;
    el.height = 1440;
    el.getContext('2d')!.scale(2, 2);
    el.getContext('2d')!.textAlign = 'center';
    const map = new CanvasTexture(el);
    map.colorSpace = SRGBColorSpace;
    map.anisotropy = 8;
    return { c: el.getContext('2d')!, map, packet: makePacket().image as HTMLCanvasElement };
  }, [makePacket]);
  // The sleeve runs from the wrist down and out of view.
  const sleeve = useMemo(() => {
    const dir = new Vector3(0.6, -0.8, 0.12).normalize();
    return {
      position: new Vector3(...POSE.wrist).addScaledVector(dir, 0.155),
      turn: new Quaternion().setFromUnitVectors(new Vector3(0, -1, 0), dir),
    };
  }, []);

  const cuff = useMemo(() => new Vector3(...POSE.wrist).addScaledVector(new Vector3(0.6, -0.8, 0.12).normalize(), 0.012), []);

  useFrame(({ camera }) => {
    const p = progress.get();
    rig.current.position.copy(camera.position);
    rig.current.quaternion.copy(camera.quaternion);
    const raise = smootherstep(p, 0.44, 0.54);
    const zoom = smootherstep(p, 0.7, 0.8);
    rig.current.visible = raise > 0;
    shade.current.opacity = 0.45 * raise;
    held.current.position.set(0, lerp(lerp(-0.42, -0.012, raise), 0, zoom), lerp(-0.32, -0.11, zoom));
    held.current.rotation.z = (1 - raise) * -0.35;
    if (Math.abs(p - last.current) > 0.002) {
      last.current = p;
      drawScreen(screen.c, screen.packet, logo, p);
      screen.map.needsUpdate = true;
    }
  });

  return (
    <group ref={rig}>
      {/* Dims the shelf, so your eye goes to the phone. */}
      <mesh position-z={-0.55}>
        <planeGeometry args={[3, 2]} />
        <meshBasicMaterial ref={shade} color="#160d14" transparent opacity={0} depthWrite={false} fog={false} />
      </mesh>
      <group ref={held}>
        <pointLight position={[-0.15, 0.12, 0.15]} intensity={0.12} distance={1} color="#fff1e0" />
        <mesh geometry={body}>
          <meshStandardMaterial color="#2b2a33" metalness={0.85} roughness={0.22} />
        </mesh>
        <mesh position-z={0.0042}>
          <planeGeometry args={[0.0675, 0.1455]} />
          <meshBasicMaterial map={screen.map} alphaTest={0.5} toneMapped={false} />
        </mesh>
        {hand && (
          <group position={hand.position} quaternion={hand.rotation}>
            <primitive object={hand.scene} />
          </group>
        )}
        <mesh position={sleeve.position} quaternion={sleeve.turn}>
          <cylinderGeometry args={[0.033, 0.05, 0.3, 32]} />
          <meshStandardMaterial color="#9d4435" roughness={1} />
        </mesh>
        {/* knitted cuff */}
        <mesh position={cuff} quaternion={sleeve.turn}>
          <cylinderGeometry args={[0.035, 0.0355, 0.022, 32]} />
          <meshStandardMaterial color="#7f352a" roughness={1} />
        </mesh>
      </group>
    </group>
  );
}
