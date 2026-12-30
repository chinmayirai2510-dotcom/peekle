import { motion, useMotionValueEvent, useScroll, useSpring, useTransform, type MotionValue } from 'motion/react';
import { lazy, Suspense, useRef, useState } from 'react';

const StoryScene = lazy(() => import('./StoryScene'));

const LINES = [
  { at: [0, 0.29], text: 'You’re doing the weekly shop.', sub: 'Down the snack aisle.' },
  { at: [0.3, 0.46], text: 'This one looks tasty.', sub: 'But what’s inside?' },
  { at: [0.47, 0.57], text: 'Open Peekle.', sub: 'Point your phone at the packet.' },
  { at: [0.58, 0.68], text: 'Scan the barcode.', sub: 'Hold it in the frame.' },
  { at: [0.69, 0.76], text: 'Found it.', sub: 'Let’s take a closer look.' },
];

function Caption({ p, at: [a, b], text, sub }: { p: MotionValue<number>; at: number[]; text: string; sub: string }) {
  const range = [a, a + 0.015, b - 0.015, b];
  const opacity = useTransform(p, range, [a ? 0 : 1, 1, 1, 0]);
  const y = useTransform(p, range, [a ? 24 : 0, 0, 0, -24]);
  return (
    <motion.div style={{ opacity, y }}>
      <h2 className="hero-line">{text}</h2>
      <p className="hero-subline">{sub}</p>
    </motion.div>
  );
}

export default function StoryIntro({ onSkip }: { onSkip: () => void }) {
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end end'] });
  const p = useSpring(scrollYProgress, { stiffness: 90, damping: 24, mass: 0.5, restDelta: 0.0001 });
  const [active, setActive] = useState(true);
  useMotionValueEvent(p, 'change', (v) => setActive(v < 0.96));

  const wash = useTransform(p, [0.74, 0.8], [0, 1]);
  const opacity = useTransform(p, [0.8, 0.95], [1, 0]);
  const visibility = useTransform(p, (v) => (v > 0.96 ? 'hidden' : 'visible'));

  return (
    <section ref={ref} className="story" aria-label="Using Peekle while shopping">
      <motion.div className="story-stage" style={{ opacity, visibility }}>
        <div className="story-art">
          <Suspense fallback={null}><StoryScene progress={p} active={active} /></Suspense>
        </div>
        <motion.div className="peekle-wash" style={{ opacity: wash }} />
        <small style={{ position: 'absolute', left: 8, bottom: 6, zIndex: 2, padding: '2px 8px', borderRadius: 6, background: '#000', color: '#fff' }}>story v8</small>
        <button type="button" className="hero-skip" onClick={onSkip}>Skip to checker</button>
        <div className="hero-copy story-copy">
          {LINES.map((l) => <Caption key={l.text} p={p} {...l} />)}
        </div>
      </motion.div>
    </section>
  );
}
