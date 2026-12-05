import type { AssistantStatus } from "@atlas/core";
import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

/**
 * The assistant's sphere, drawn as a few hundred to a couple of thousand
 * particles on a turning sphere. `open` (0 to 1) lets some of them come
 * away and orbit the core, as they do in Atlas AI mode; the sphere draws
 * itself smaller then, to leave room for the orbits.
 *
 * Its colours come from the theme (--sphere-particle, --sphere-glow,
 * --sphere-accent). With reduced motion it is drawn once and holds still.
 */
export function ParticleSphere({
  status = "idle",
  size,
  open = 0,
  grow = 1,
  className,
}: {
  status?: AssistantStatus;
  /** Width and height of the drawing, in pixels. */
  size: number;
  /** How far the sphere has come apart: 0 whole, 1 fully open. */
  open?: number;
  /**
   * How large the sphere is drawn, as a share of its full size. Changing it
   * spreads the particles out (or draws them in) without changing their
   * size, so a small sphere can open up into a large one.
   */
  grow?: number;
  className?: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  // The latest props, read by the running animation without restarting it.
  const live = useRef({ status, open, grow });
  live.current = { status, open, grow };

  useEffect(() => {
    const element = canvas.current;
    // The simulated browser in tests has no canvas.
    if (!element || navigator.userAgent.includes("jsdom")) return;
    const context = element.getContext("2d");
    if (!context) return;
    return animate(element, context, size);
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

  function animate(
    element: HTMLCanvasElement,
    context: CanvasRenderingContext2D,
    px: number,
  ): () => void {
    const ratio = window.devicePixelRatio || 1;
    element.width = Math.round(px * ratio);
    element.height = Math.round(px * ratio);
    context.scale(ratio, ratio);

    // A large sphere has fewer, bigger particles, so each one reads as a
    // fragment; a small one is a fine dust.
    const large = px >= 240;
    const particles = makeParticles(large ? 1100 : 620);
    const dot = large ? 2.1 : Math.max(0.7, px / 260);
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let colours = readColours();
    let frame = 0;
    let request = 0;
    let last = performance.now();
    let turn = 0;
    let shown = live.current.open;
    let size = live.current.grow;

    function draw(now: number) {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const t = now / 1000;
      const { status: mood, open: target, grow: aim } = live.current;
      if (frame++ % 45 === 0) colours = readColours();
      // Opening, closing and growing ease towards where they are going.
      shown += (target - shown) * Math.min(1, dt * 3.4);
      size += (aim - size) * Math.min(1, dt * 3.6);
      turn += dt * SPEED[mood];
      render(context, px, particles, colours, t, turn, shown, size, dot, mood);
      request = requestAnimationFrame(draw);
    }

    if (still) {
      render(
        context,
        px,
        particles,
        colours,
        0,
        0.6,
        live.current.open,
        live.current.grow,
        dot,
        "idle",
      );
      return () => {};
    }
    request = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(request);
  }
}

/** How fast the sphere turns, in radians a second, for each state. */
const SPEED: Record<AssistantStatus, number> = {
  idle: 0.16,
  listening: 0.24,
  thinking: 0.7,
  responding: 0.32,
};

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
function makeParticles(count: number): Particle[] {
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
    return {
      x: Math.cos(angle) * ring,
      y,
      z: Math.sin(angle) * ring,
      lat: y,
      seed: random(),
      accent: random() < 0.008,
      fragment: random() < 0.07,
      orbitRadius: 1.55 + random() * 0.85,
      orbitTilt: (random() - 0.5) * 1.4,
      orbitTurn: random() * Math.PI * 2,
      orbitSpeed: (0.12 + random() * 0.22) * (random() < 0.5 ? -1 : 1),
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

function render(
  context: CanvasRenderingContext2D,
  px: number,
  particles: Particle[],
  colours: Colours,
  t: number,
  turn: number,
  open: number,
  grow: number,
  dot: number,
  mood: AssistantStatus,
) {
  const centre = px / 2;
  const opened = ease(Math.max(0, Math.min(1, open)));
  // Whole, the sphere fills the drawing; open, it shrinks to make room for
  // the orbits around it.
  const radius = px * (0.44 - 0.19 * opened) * grow;
  const breathe =
    1 +
    0.018 * Math.sin(t * 0.9) +
    (mood === "responding" ? 0.035 * Math.sin(t * 6.2) : 0);
  const tilt = 0.38;
  const cosT = Math.cos(tilt);
  const sinT = Math.sin(tilt);
  const cosY = Math.cos(turn);
  const sinY = Math.sin(turn);

  context.clearRect(0, 0, px, px);

  // A soft light behind the core.
  const reach = Math.min(radius * 1.6, centre);
  const glow = context.createRadialGradient(
    centre,
    centre,
    radius * 0.15,
    centre,
    centre,
    reach,
  );
  const glowStrength = mood === "thinking" ? 0.26 : 0.16;
  glow.addColorStop(0, `rgb(${colours.glow} / ${glowStrength})`);
  glow.addColorStop(0.55, `rgb(${colours.glow} / ${glowStrength * 0.35})`);
  glow.addColorStop(1, `rgb(${colours.glow} / 0)`);
  context.fillStyle = glow;
  context.beginPath();
  context.arc(centre, centre, reach, 0, Math.PI * 2);
  context.fill();

  for (const particle of particles) {
    let { x, y, z } = particle;
    let r = breathe;
    if (mood === "listening") {
      // Rings travel down the surface, like sound being taken in.
      r += 0.045 * Math.sin(t * 3.4 - particle.lat * 7);
    } else if (mood === "thinking") {
      r += 0.03 * Math.sin(t * 9 + particle.seed * 40);
    }
    x *= r;
    y *= r;
    z *= r;

    let shard = false;
    if (particle.fragment && opened > 0) {
      // On its own orbit: a circle in a tilted plane, turning slowly.
      const angle = particle.orbitPhase + t * particle.orbitSpeed;
      const ox = Math.cos(angle) * particle.orbitRadius;
      const oz = Math.sin(angle) * particle.orbitRadius;
      const oy = oz * Math.sin(particle.orbitTilt);
      const ozTilted = oz * Math.cos(particle.orbitTilt);
      const cosO = Math.cos(particle.orbitTurn);
      const sinO = Math.sin(particle.orbitTurn);
      const fx = ox * cosO - ozTilted * sinO;
      const fz = ox * sinO + ozTilted * cosO;
      x += (fx - x) * opened;
      y += (oy - y) * opened;
      z += (fz - z) * opened;
      shard = opened > 0.25;
    }

    // Turn about the vertical axis, then tip towards the viewer.
    const rx = x * cosY - z * sinY;
    const rz = x * sinY + z * cosY;
    const ry = y * cosT - rz * sinT;
    const depth = y * sinT + rz * cosT;
    const near = (depth + 2.4) / 4.8;
    const scale = 1 / (1.6 - near * 0.6);
    const sx = centre + rx * radius * scale;
    const sy = centre + ry * radius * scale;
    const alpha = Math.max(0.06, Math.min(1, 0.12 + near * 0.95));
    const colour = particle.accent ? colours.accent : colours.particle;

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
      const size = dot * (0.55 + near * 0.9) * (particle.accent ? 1.6 : 1);
      context.fillStyle = `rgb(${colour} / ${alpha})`;
      context.beginPath();
      context.arc(sx, sy, size, 0, Math.PI * 2);
      context.fill();
    }
  }
}
