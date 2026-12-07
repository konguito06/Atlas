import type { AssistantStatus } from "@atlas/core";
import { ParticleSphere } from "./particle-sphere";

interface AtlasSphereProps {
  /** What the assistant is doing; the sphere moves differently for each. */
  status?: AssistantStatus;
  /** Diameter in pixels. */
  size?: number;
  /** How far it has come apart, for Atlas mode: 0 to 1. */
  open?: number;
  /** How large it is drawn, as a share of its full size: 0 to 1. */
  grow?: number;
  /** Each change sends a burst of energy through it. */
  pulse?: number;
  /** Turns towards the cursor and quickens under it. */
  interactive?: boolean;
  className?: string;
}

/**
 * The face of the assistant: a sphere of particles. It is only a picture.
 * Whatever contains it says what it means.
 */
export function AtlasSphere({
  status = "idle",
  size = 96,
  open = 0,
  grow = 1,
  pulse = 0,
  interactive = false,
  className,
}: AtlasSphereProps) {
  return (
    <ParticleSphere
      status={status}
      size={size}
      open={open}
      grow={grow}
      pulse={pulse}
      interactive={interactive}
      className={className}
    />
  );
}
