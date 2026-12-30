import { motion, useReducedMotion, useScroll, useSpring, useTransform, type MotionValue } from 'motion/react';
import { Component, lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import StoryIntro from './StoryIntro';
import './hero.css';

const Scene = lazy(() => import('./Scene'));

const LINES = [
  { text: 'What’s really in your packet?', at: [0, 0.14], sub: 'The answer is on the label.' },
  { text: 'Flip it over.', at: [0.14, 0.3], sub: 'Ingredients are on the back.' },
  { text: 'Scan it.', at: [0.3, 0.52], sub: 'The barcode finds the product.' },
  { text: 'Read the small print.', at: [0.52, 0.68], sub: 'Every ingredient, large enough to read.' },
  { text: 'Spot the allergens.', at: [0.68, 0.84], sub: 'Wheat, milk and soy stand out.' },
  { text: 'Know before you eat.', at: [0.84, 1.01], sub: 'Check your own product next.' },
];
const STAGES = [0, 0.14, 0.3, 0.52, 0.68, 0.84, 1.01];

function hasWebGL() {
  try {
    return !!document.createElement('canvas').getContext('webgl2');
  } catch {
    return false;
  }
}

class Boundary extends Component<{ onFail: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onFail(); }
  render() { return this.state.failed ? null : this.props.children; }
}

function Line({ progress, text, sub, at: [a, b] }: { progress: MotionValue<number>; text: string; sub: string; at: number[] }) {
  const opacity = useTransform(progress, [a, a + 0.015, b - 0.015, b], [a ? 0 : 1, 1, 1, 0]);
  const y = useTransform(progress, [a, a + 0.015, b - 0.015, b], [a ? 36 : 0, 0, 0, -36]);
  return (
    <motion.div style={{ opacity, y }}>
      <h2 className="hero-line">{text}</h2>
      <p className="hero-subline">{sub}</p>
    </motion.div>
  );
}

function Dot({ progress, i }: { progress: MotionValue<number>; i: number }) {
  const scale = useTransform(progress, (p) => (p >= STAGES[i] && p < STAGES[i + 1] ? 1.8 : 1));
  return <motion.span style={{ scale }} />;
}

function Static({ onCheck }: { onCheck: () => void }) {
  return (
    <div className="hero-static">
      {LINES.slice(0, 3).map((l) => <h2 key={l.text} className="hero-line">{l.text}</h2>)}
      <svg viewBox="0 0 120 170" width="150" role="img" aria-label="Snack pouch">
        <path d="M12 8h96l-5 20q14 55 0 115l5 19H12l5-19Q3 83 17 28z" fill="#5d1f52" />
        <rect x="30" y="60" width="60" height="42" rx="4" fill="#fffdf8" />
        <path d="M38 72h44M38 82h44M38 92h28" stroke="#3d1238" strokeWidth="3" />
      </svg>
      <p>Wheat flour, sugar, milk solids, soy lecithin</p>
      <p className="hero-alert">Example: contains selected allergens</p>
      <button type="button" className="hero-cta" onClick={onCheck}>Check a product</button>
    </div>
  );
}

function Animated({ active, onCheck, onFail }: { active: boolean; onCheck: () => void; onFail: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end end'] });
  const progress = useSpring(scrollYProgress, { stiffness: 120, damping: 26, mass: 0.4, restDelta: 0.0001 });
  const opacity = useTransform(progress, [0.89, 0.94], [0, 1]);
  const visibility = useTransform(progress, (p) => (p > 0.9 ? 'visible' : 'hidden'));

  const alarm = useTransform(progress, [0.83, 0.9], [0, 1]);

  const tint = useTransform(progress, [0, 0.3, 0.8, 0.92], ['#faf6ef', '#e9defd', '#e4d8fb', '#f8d9da']);
  const scanning = useTransform(progress, [0.31, 0.34, 0.49, 0.52], [0, 1, 1, 0]);
  const percent = useTransform(progress, (p) => `${Math.round(Math.min(1, Math.max(0, (p - 0.33) / 0.16)) * 100)}%`);

  return (
    <section className="hero" aria-label="How Peekle works">
      <div ref={ref} className="hero-track" />
      <motion.div className="hero-stage" style={{ backgroundColor: tint }}>
        <div className="hero-aurora" aria-hidden>
          <i /><i /><i />
          <motion.b style={{ opacity: alarm }} />
        </div>
        <button type="button" className="hero-skip" onClick={onCheck}>Skip to checker</button>
        <div className="hero-copy">
          {LINES.map((l) => <Line key={l.text} progress={progress} {...l} />)}
        </div>
        <p className="hero-sr">
          Example label: wheat flour, sugar, milk solids, soy lecithin. Example: contains selected allergens.
        </p>
        <div className="hero-canvas">
          <Boundary onFail={onFail}>
            <Suspense fallback={null}>
              <Scene progress={progress} active={active} onFail={onFail} />
            </Suspense>
          </Boundary>
        </div>
        <div className="hero-foot">
          <motion.button type="button" className="hero-cta" style={{ opacity, visibility }} onClick={onCheck}>
            Check a product
          </motion.button>
          <div className="hero-dots" aria-hidden>
            {STAGES.slice(0, -1).map((s, i) => <Dot key={s} i={i} progress={progress} />)}
          </div>
        </div>
        <motion.div className="hero-scan" style={{ opacity: scanning }} aria-hidden>
          Scanning... <motion.span>{percent}</motion.span>
        </motion.div>
      </motion.div>
    </section>
  );
}

/** Wrap the checker: <Hero><Checker /></Hero> */
export default function Hero({
  children,
  onVisibilityChange,
}: {
  children?: ReactNode;
  onVisibilityChange?: (onScreen: boolean) => void;
}) {
  const reduce = useReducedMotion();
  const [failed, setFailed] = useState(() => !hasWebGL());
  const [covered, setCovered] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const onCheck = () => end.current?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });

  useEffect(() => {
    const el = end.current;
    if (!el) return;

    const update = () => {
      const rect = el.getBoundingClientRect();
      // Stop 3D rendering once the checker sheet fully covers the viewport.
      setCovered(rect.top <= 0);
      // Hide mobile bottom tab bar while the hero occupies most of the screen.
      onVisibilityChange?.(rect.top > window.innerHeight * 0.45);
    };

    update();
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update, { passive: true });
    return () => {
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
      onVisibilityChange?.(false);
    };
  }, [onVisibilityChange]);

  return (
    <>
      {reduce || failed
        ? <Static onCheck={onCheck} />
        : (
          <>
            <StoryIntro onSkip={onCheck} />
            <Animated active={!covered} onCheck={onCheck} onFail={() => setFailed(true)} />
          </>
        )}
      <div ref={end} className={reduce || failed ? undefined : 'hero-sheet'}>{children}</div>
    </>
  );
}
