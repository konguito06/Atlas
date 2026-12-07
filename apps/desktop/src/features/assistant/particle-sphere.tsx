import type { AssistantStatus } from "@atlas/core";
import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

/**
 * The assistant's sphere: several hundred to a thousand particles on a
 * turning sphere, drawn on a canvas outside React (one requestAnimationFrame
 * loop, no re-render per frame).
 *
 * - `status` (idle, listening, thinking, responding) changes how it moves.
 * - `open` (0 to 1) sends fragments out along curved paths onto three
 *   orbital rings, as in Atlas mode; going back to 0 pulls them in,
 *   accelerating, and the sphere closes up again.
 * - `grow` draws it smaller or larger without changing the particles, so a
 *   small sphere can open into a large one.
 * - `pulse`: each change sends a burst of energy through it (activation).
 * - `interactive`: it turns towards the cursor, makes way for it, and
 *   quickens under it.
 *
 * Its colours come from the theme (--sphere-particle, --sphere-glow,
 * --sphere-accent). With reduced motion it is drawn once and holds still.
 */
export function ParticleSphere({
  status = "idle",
  size,
  open = 0,
  grow = 1,
  pulse = 0,
  interactive = false,
  className,
}: {
  status?: AssistantStatus;
  /** Width and height of the drawing, in pixels. */
  size: number;
  /** How far the sphere has come apart: 0 whole, 1 fully open. */
  open?: number;
  /** How large the sphere is drawn, as a share of its full size. */
  grow?: number;
  /** Changing it sends a burst of energy through the sphere. */
  pulse?: number;
  /** Responds to the cursor (on Home). */
  interactive?: boolean;
  className?: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  // The latest props, read by the running animation without restarting it.
  const live = useRef({ status, open, grow, pulse });
  live.current = { status, open, grow, pulse };
  // Where the cursor is, in the drawing's own pixels.
  const pointer = useRef({ x: 0, y: 0, active: false });

  useEffect(() => {
    const element = canvas.current;
    if (!interactive || !element) return;
    function move(event: PointerEvent) {
      const box = element?.getBoundingClientRect();
      if (!box) return;
      pointer.current = {
        x: event.clientX - box.left,
        y: event.clientY - box.top,
        active: true,
      };
    }
    function leave() {
      pointer.current = { ...pointer.current, active: false };
    }
    window.addEventListener("pointermove", move, { passive: true });
    document.documentElement.addEventListener("pointerleave", leave);
    window.addEventListener("blur", leave);
    return () => {
      window.removeEventListener("pointermove", move);
      document.documentElement.removeEventListener("pointerleave", leave);
      window.removeEventListener("blur", leave);
    };
  }, [interactive]);

  useEffect(() => {
    const element = canvas.current;
    // The simulated browser in tests has no canvas.
    if (!element || navigator.userAgent.includes("jsdom")) return;
    const context = element.getContext("2d");
    if (!context) return;
    return animate(element, context, size, live, pointer);
  }, [size]);

  return (
    <span aria-hidden="true" className={cn("block", className)}>
      <canvas
        ref={canvas}
        data-status={status}
        width={size}
        height={size}
        className="block"
        style={{ width: size, height: size }}
      />
    </span>
  );
}

type Live = {
  current: {
    status: AssistantStatus;
    open: number;
    grow: number;
    pulse: number;
  };
};
type Pointer = { current: { x: number; y: number; active: boolean } };

/** How fast the sphere turns, in radians a second, for each state. */
const SPEED: Record<AssistantStatus, number> = {
  idle: 0.16,
  listening: 0.24,
  thinking: 0.55,
  responding: 0.32,
};

/** How fast the orbits run, relative to idle, for each state. */
const ORBIT_SPEED: Record<AssistantStatus, number> = {
  idle: 1,
  listening: 1.3,
  thinking: 2.3,
  responding: 1.6,
};

/**
 * The three orbital rings fragments settle on when the sphere opens, like
 * a gyroscope: each a tilt, a turn about the vertical, a radius (in sphere
 * radii) and a speed.
 */
const RINGS = [
  { tilt: 1.12, turn: 0.35, radius: 1.5, speed: 0.26 },
  { tilt: -0.95, turn: 2.05, radius: 1.78, speed: -0.19 },
  { tilt: 0.18, turn: 4.1, radius: 2.05, speed: 0.14 },
];

interface Particle {
  x: number;
  y: number;
  z: number;
  /** Latitude, -1 to 1, for waves that travel over the surface. */
  lat: number;
  seed: number;
  /** One in a hundred carries the red light. */
  accent: boolean;
  /** Fragments come away and orbit when the sphere opens. */
  fragment: boolean;
  orbitRadius: number;
  orbitTilt: number;
  orbitTurn: number;
  orbitSpeed: number;
  orbitPhase: number;
}

/** Points spread evenly over a sphere (a Fibonacci lattice). */
function makeParticles(count: number, fragmentShare: number): Particle[] {
  const golden = Math.PI * (3 - Math.sqrt(5));
  let state = 7;
  const random = () => {
    state = (state * 16807) % 2147483647;
    return state / 2147483647;
  };
  return Array.from({ length: count }, (_, index) => {
    const y = 1 - (index / (count - 1)) * 2;
    const ring = Math.sqrt(1 - y * y);
    const angle = golden * index;
    const fragment = random() < fragmentShare;
    // Most fragments join one of the rings; the rest drift free.
    const onRing = fragment && random() < 0.78;
    const which = RINGS[Math.floor(random() * RINGS.length)] ?? RINGS[0];
    const orbit =
      onRing && which
        ? {
            orbitRadius: which.radius + (random() - 0.5) * 0.1,
            orbitTilt: which.tilt + (random() - 0.5) * 0.07,
            orbitTurn: which.turn + (random() - 0.5) * 0.07,
            orbitSpeed: which.speed * (0.92 + random() * 0.16),
          }
        : {
            orbitRadius: 1.45 + random() * 0.95,
            orbitTilt: (random() - 0.5) * 1.6,
            orbitTurn: random() * Math.PI * 2,
            orbitSpeed: (0.1 + random() * 0.22) * (random() < 0.5 ? -1 : 1),
          };
    return {
      x: Math.cos(angle) * ring,
      y,
      z: Math.sin(angle) * ring,
      lat: y,
      seed: random(),
      accent: random() < 0.009,
      fragment,
      ...orbit,
      orbitPhase: random() * Math.PI * 2,
    };
  });
}

interface Colours {
  particle: string;
  glow: string;
  accent: string;
}

function readColours(): Colours {
  const style = getComputedStyle(document.documentElement);
  const read = (name: string, fallback: string) =>
    style.getPropertyValue(name).trim() || fallback;
  return {
    particle: read("--sphere-particle", "43 90 140"),
    glow: read("--sphere-glow", "91 141 201"),
    accent: read("--sphere-accent", "215 38 61"),
  };
}

const ease = (value: number) =>
  value < 0.5 ? 2 * value * value : 1 - (-2 * value + 2) ** 2 / 2;
const clamp = (value: number, low = 0, high = 1) =>
  Math.max(low, Math.min(high, value));

/** Everything the drawing carries from one frame to the next. */
interface Scene {
  px: number;
  dot: number;
  large: boolean;
  particles: Particle[];
  colours: Colours;
  t: number;
  turn: number;
  /** How far open, eased: 0 to 1. */
  shown: number;
  /** Drawn size, eased. */
  size: number;
  /** Activation energy, 0 to 1, decaying. */
  energy: number;
  /** Cursor over the sphere, eased: 0 to 1. */
  hover: number;
  /** Extra tilt towards the cursor, eased. */
  lookX: number;
  lookY: number;
  mood: AssistantStatus;
  /** Last frame's place of each fragment, for trails. */
  trailX: Float32Array;
  trailY: Float32Array;
  /** Whether the fragments moved fast enough to leave trails. */
  rushing: number;
  pointer: { x: number; y: number; active: boolean };
}

function animate(
  element: HTMLCanvasElement,
  context: CanvasRenderingContext2D,
  px: number,
  live: Live,
  pointer: Pointer,
): () => void {
  const ratio = window.devicePixelRatio || 1;
  element.width = Math.round(px * ratio);
  element.height = Math.round(px * ratio);
  context.scale(ratio, ratio);

  // A large sphere has fewer, bigger particles, so each reads as a
  // fragment; a small one is a fine dust.
  const large = px >= 240;
  const particles = makeParticles(large ? 1100 : 640, large ? 0.13 : 0.07);
  const scene: Scene = {
    px,
    dot: large ? 2.1 : Math.max(0.8, px / 200),
    large,
    particles,
    colours: readColours(),
    t: 0,
    turn: 0,
    shown: live.current.open,
    size: live.current.grow,
    energy: 0,
    hover: 0,
    lookX: 0,
    lookY: 0,
    mood: live.current.status,
    trailX: new Float32Array(particles.length).fill(Number.NaN),
    trailY: new Float32Array(particles.length).fill(Number.NaN),
    rushing: 0,
    pointer: pointer.current,
  };
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let frame = 0;
  let request = 0;
  let last = performance.now();
  // A pulse already given when the drawing starts still counts once.
  let lastPulse = 0;

  function draw(now: number) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const { status: mood, open: target, grow: aim, pulse } = live.current;
    if (frame++ % 45 === 0) scene.colours = readColours();
    if (pulse !== lastPulse) {
      scene.energy = 1;
      lastPulse = pulse;
    }
    scene.energy *= Math.exp(-dt * 2.4);
    scene.t = now / 1000;
    scene.mood = mood;
    scene.pointer = pointer.current;

    // Opening decelerates into place; closing accelerates inwards, slow at
    // first and faster as the orbits collapse.
    const before = scene.shown;
    if (target > scene.shown) {
      scene.shown += (target - scene.shown) * Math.min(1, dt * 3.2);
    } else if (target < scene.shown) {
      const rate = 0.9 + 6.5 * (1 - scene.shown);
      scene.shown = Math.max(target, scene.shown - dt * rate);
    }
    scene.rushing = clamp(
      Math.abs(scene.shown - before) / Math.max(dt, 0.001) / 1.2,
    );
    scene.size += (aim - scene.size) * Math.min(1, dt * 3.6);

    // The cursor: under the sphere it quickens; near it, it turns to look.
    const { x, y, active } = scene.pointer;
    const centre = px / 2;
    const radius = px * 0.44 * scene.size;
    const distance = Math.hypot(x - centre, y - centre);
    const inside = active && distance < radius;
    const near = active ? clamp(1 - (distance - radius) / (radius * 2.2)) : 0;
    scene.hover += ((inside ? 1 : 0) - scene.hover) * Math.min(1, dt * 6);
    const lookX = near * clamp((y - centre) / (radius * 2), -1, 1) * 0.45;
    const lookY = near * clamp((x - centre) / (radius * 2), -1, 1) * 0.45;
    scene.lookX += (lookX - scene.lookX) * Math.min(1, dt * 4);
    scene.lookY += (lookY - scene.lookY) * Math.min(1, dt * 4);

    scene.turn +=
      dt * (SPEED[mood] * (1 + 1.3 * scene.hover) + scene.energy * 2.6);
    render(context, scene);
    request = requestAnimationFrame(draw);
  }

  if (still) {
    // Held still, but redrawn when what it shows changes (its size, how
    // open it is), so it is always the right picture.
    scene.turn = 0.6;
    scene.mood = "idle";
    let drawn = "";
    const check = () => {
      const { open, grow } = live.current;
      const key = `${open}:${grow}`;
      if (key !== drawn) {
        drawn = key;
        scene.shown = open;
        scene.size = grow;
        scene.colours = readColours();
        render(context, scene);
      }
      request = requestAnimationFrame(check);
    };
    check();
    return () => cancelAnimationFrame(request);
  }
  request = requestAnimationFrame(draw);
  return () => cancelAnimationFrame(request);
}

/** A point on a fragment's orbit, at its angle, before the camera turns. */
function orbitPoint(particle: Particle, angle: number, scale: number) {
  const ox = Math.cos(angle) * particle.orbitRadius * scale;
  const oz = Math.sin(angle) * particle.orbitRadius * scale;
  const oy = oz * Math.sin(particle.orbitTilt);
  const ozTilted = oz * Math.cos(particle.orbitTilt);
  const cosO = Math.cos(particle.orbitTurn);
  const sinO = Math.sin(particle.orbitTurn);
  return {
    x: ox * cosO - ozTilted * sinO,
    y: oy,
    z: ox * sinO + ozTilted * cosO,
  };
}

function render(context: CanvasRenderingContext2D, scene: Scene) {
  const {
    px,
    dot: fullDot,
    large,
    particles,
    colours,
    t,
    shown,
    energy,
    hover,
    mood,
    trailX,
    trailY,
  } = scene;
  const centre = px / 2;
  // A large sphere drawn small (on its way out of, or back into, the one on
  // Home) has particles as fine as that one's, growing with it.
  const dot = large ? fullDot * clamp(scene.size, 0.36, 1) : fullDot;
  const opened = ease(clamp(shown));
  // Whole, the sphere fills the drawing; open, it shrinks to make room for
  // the orbits around it.
  const radius = px * (0.44 - 0.19 * opened) * scene.size;
  const breathe =
    1 +
    0.018 * Math.sin(t * 0.9) +
    0.03 * hover +
    0.06 * energy +
    (mood === "responding" ? 0.035 * Math.sin(t * 6.2) : 0);
  const tilt = 0.38 + scene.lookX;
  const cosT = Math.cos(tilt);
  const sinT = Math.sin(tilt);
  const turn = scene.turn + scene.lookY;
  const cosY = Math.cos(turn);
  const sinY = Math.sin(turn);
  const orbitSpeed = ORBIT_SPEED[mood];
  // Thinking: a band of light scans up and down the core.
  const scan = Math.sin(t * 1.8);
  // Listening: the orbits breathe in time.
  const orbitScale =
    1 + (mood === "listening" ? 0.05 * Math.sin(t * 3.4) : 0) + 0.12 * energy;

  context.clearRect(0, 0, px, px);

  // A soft light behind the core, stronger when it is busy or touched.
  const reach = Math.min(radius * 1.7, centre);
  const glow = context.createRadialGradient(
    centre,
    centre,
    radius * 0.15,
    centre,
    centre,
    reach,
  );
  const glowStrength =
    (mood === "thinking" ? 0.26 : 0.16) + 0.1 * hover + 0.3 * energy;
  glow.addColorStop(0, `rgb(${colours.glow} / ${glowStrength})`);
  glow.addColorStop(0.55, `rgb(${colours.glow} / ${glowStrength * 0.35})`);
  glow.addColorStop(1, `rgb(${colours.glow} / 0)`);
  context.fillStyle = glow;
  context.beginPath();
  context.arc(centre, centre, reach, 0, Math.PI * 2);
  context.fill();

  const project = (x: number, y: number, z: number) => {
    const rx = x * cosY - z * sinY;
    const rz = x * sinY + z * cosY;
    const ry = y * cosT - rz * sinT;
    const depth = y * sinT + rz * cosT;
    const near = (depth + 2.4) / 4.8;
    const scale = 1 / (1.6 - near * 0.6);
    return {
      sx: centre + rx * radius * scale,
      sy: centre + ry * radius * scale,
      near,
      scale,
    };
  };

  // The rings' paths, faint, once the orbits have formed.
  if (large && opened > 0.3) {
    context.lineWidth = 0.6;
    for (const ring of RINGS) {
      const guide = {
        orbitRadius: ring.radius * orbitScale,
        orbitTilt: ring.tilt,
        orbitTurn: ring.turn,
      } as Particle;
      context.strokeStyle = `rgb(${colours.particle} / ${0.07 * (opened - 0.3) * 1.4 + 0.05 * energy})`;
      context.beginPath();
      for (let step = 0; step <= 72; step++) {
        const point = orbitPoint(guide, (step / 72) * Math.PI * 2, 1);
        const { sx, sy } = project(point.x, point.y, point.z);
        if (step === 0) context.moveTo(sx, sy);
        else context.lineTo(sx, sy);
      }
      context.stroke();
    }
  }

  // The cursor pushes the particles nearest it aside, a little.
  const { pointer } = scene;
  const push = pointer.active ? 7 * (0.4 + hover) : 0;
  const reachPush = px * 0.28;

  for (let index = 0; index < particles.length; index++) {
    const particle = particles[index] as Particle;
    let { x, y, z } = particle;
    let r = breathe;
    if (mood === "listening") {
      // Rings travel down the surface, like sound being taken in.
      r += 0.045 * Math.sin(t * 3.4 - particle.lat * 7);
    }
    if (energy > 0.01) {
      r += 0.05 * energy * Math.sin(t * 28 + particle.seed * 60);
    }
    x *= r;
    y *= r;
    z *= r;

    let shard = false;
    if (particle.fragment && opened > 0) {
      // Out along a curve: the start point swings round as it lifts away,
      // arcing past its orbit before settling onto it.
      const swing = opened * (1 - opened) * 2.6;
      const cosS = Math.cos(swing);
      const sinS = Math.sin(swing);
      const sx0 = x * cosS - z * sinS;
      const sz0 = x * sinS + z * cosS;
      const angle = particle.orbitPhase + t * particle.orbitSpeed * orbitSpeed;
      const arc = 1 + 0.35 * Math.sin(Math.PI * opened);
      const orbit = orbitPoint(particle, angle, orbitScale * arc);
      x = sx0 + (orbit.x - sx0) * opened;
      y = y + (orbit.y - y) * opened;
      z = sz0 + (orbit.z - sz0) * opened;
      shard = opened > 0.25;
    }

    const projected = project(x, y, z);
    let { sx, sy } = projected;
    const { near, scale } = projected;

    if (push > 0) {
      const dx = sx - pointer.x;
      const dy = sy - pointer.y;
      const away = Math.hypot(dx, dy);
      if (away < reachPush && away > 0.001) {
        const force = (1 - away / reachPush) ** 2 * push;
        sx += (dx / away) * force;
        sy += (dy / away) * force;
      }
    }

    let alpha = Math.max(0.06, Math.min(1, 0.12 + near * 0.95));
    let sizeBoost = 1;
    if (mood === "thinking" && !particle.fragment) {
      const band = Math.exp(-((particle.lat - scan) ** 2) / 0.02);
      alpha = Math.min(1, alpha + band * 0.5);
      sizeBoost += band * 0.6;
    }
    if (mood === "responding" && particle.accent) {
      alpha = Math.min(
        1,
        alpha * (0.7 + 0.3 * Math.sin(t * 9 + particle.seed * 20)),
      );
    }
    alpha = Math.min(1, alpha * (1 + 0.5 * energy));
    const colour = particle.accent ? colours.accent : colours.particle;

    // Fast-moving fragments leave a short trail, which reads as speed.
    if (particle.fragment && scene.rushing > 0.05) {
      const fromX = trailX[index] as number;
      const fromY = trailY[index] as number;
      if (!Number.isNaN(fromX) && Math.hypot(sx - fromX, sy - fromY) > 1.2) {
        context.strokeStyle = `rgb(${colour} / ${alpha * 0.35 * scene.rushing})`;
        context.lineWidth = dot * scale * 0.9;
        context.beginPath();
        context.moveTo(fromX, fromY);
        context.lineTo(sx, sy);
        context.stroke();
      }
    }
    if (particle.fragment) {
      trailX[index] = sx;
      trailY[index] = sy;
    }

    if (shard) {
      // Fragments read as small slivers of glass, edge-on to their orbit.
      const length = dot * (3 + particle.seed * 4) * scale;
      const angle = Math.atan2(sy - centre, sx - centre) + Math.PI / 2;
      context.save();
      context.translate(sx, sy);
      context.rotate(angle);
      context.fillStyle = `rgb(${colour} / ${alpha * 0.85})`;
      context.beginPath();
      context.ellipse(0, 0, length, dot * 1.1 * scale, 0, 0, Math.PI * 2);
      context.fill();
      context.restore();
    } else {
      const size =
        dot * (0.55 + near * 0.9) * (particle.accent ? 1.6 : 1) * sizeBoost;
      context.fillStyle = `rgb(${colour} / ${alpha})`;
      context.beginPath();
      context.arc(sx, sy, size, 0, Math.PI * 2);
      context.fill();
    }
  }
}
