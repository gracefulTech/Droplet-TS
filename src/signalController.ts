import {
  ApproachLights,
  Bulb,
  Direction,
  Lane,
  LightsSnapshot,
  Phase,
} from "./types";

export type LaneQueues = {
  /** True if at least one car is waiting on the sensor for that lane. */
  waiting: (dir: Direction, lane: Lane) => boolean;
};

export type ControllerConfig = {
  /** When true, empty phases end early after minimum green. */
  smartSignals: boolean;
  minGreenThrough: number;
  minGreenLeftProtected: number;
  yellow: number;
  pedWalkTime: number;
  maxGreenThrough: number;
  /** After this wait (seconds) while unserved, force the relevant phase. */
  maxWaitBeforeForce: number;
};

const defaultConfig: ControllerConfig = {
  smartSignals: true,
  minGreenThrough: 5,
  minGreenLeftProtected: 4,
  yellow: 3,
  pedWalkTime: 12,
  maxGreenThrough: 16,
  maxWaitBeforeForce: 28,
};

/** Movements served by each phase (for sensor skipping / forced demand). */
function phaseServes(
  phase: Phase,
): { dirs: Direction[]; lanes: Lane[] } | null {
  switch (phase) {
    case Phase.NsThroughGreen:
    case Phase.NsThroughYellow:
      return {
        dirs: [Direction.N, Direction.S],
        lanes: [Lane.StraightInner, Lane.StraightOuter, Lane.Right],
      };
    case Phase.NsLeftProtectedGreen:
    case Phase.NsLeftProtectedYellow:
      return { dirs: [Direction.N, Direction.S], lanes: [Lane.Left] };
    case Phase.EwThroughGreen:
    case Phase.EwThroughYellow:
      return {
        dirs: [Direction.E, Direction.W],
        lanes: [Lane.StraightInner, Lane.StraightOuter, Lane.Right],
      };
    case Phase.EwLeftProtectedGreen:
    case Phase.EwLeftProtectedYellow:
      return { dirs: [Direction.E, Direction.W], lanes: [Lane.Left] };
    case Phase.PedWalk:
      return null;
    default:
      return null;
  }
}

function hasDemandForPhase(
  phase: Phase,
  q: LaneQueues,
  waitExceeded: (dir: Direction, lane: Lane) => boolean,
): boolean {
  const spec = phaseServes(phase);
  if (!spec) return false;
  for (const d of spec.dirs) {
    for (const lane of spec.lanes) {
      if (q.waiting(d, lane) || waitExceeded(d, lane)) return true;
    }
  }
  return false;
}

function buildLights(phase: Phase): LightsSnapshot {
  const allRed = (): ApproachLights => ({
    through: Bulb.Red,
    left: Bulb.Red,
  });

  const base: LightsSnapshot = {
    [Direction.N]: allRed(),
    [Direction.E]: allRed(),
    [Direction.S]: allRed(),
    [Direction.W]: allRed(),
  };

  const set = (d: Direction, through: Bulb, left: Bulb) => {
    base[d] = { through, left };
  };

  switch (phase) {
    case Phase.NsThroughGreen:
      set(Direction.N, Bulb.Green, Bulb.FlashingOrange);
      set(Direction.S, Bulb.Green, Bulb.FlashingOrange);
      set(Direction.E, Bulb.Red, Bulb.Red);
      set(Direction.W, Bulb.Red, Bulb.Red);
      break;
    case Phase.NsThroughYellow:
      set(Direction.N, Bulb.Yellow, Bulb.Yellow);
      set(Direction.S, Bulb.Yellow, Bulb.Yellow);
      break;
    case Phase.NsLeftProtectedGreen:
      set(Direction.N, Bulb.Red, Bulb.Green);
      set(Direction.S, Bulb.Red, Bulb.Green);
      break;
    case Phase.NsLeftProtectedYellow:
      set(Direction.N, Bulb.Red, Bulb.Yellow);
      set(Direction.S, Bulb.Red, Bulb.Yellow);
      break;
    case Phase.EwThroughGreen:
      set(Direction.E, Bulb.Green, Bulb.FlashingOrange);
      set(Direction.W, Bulb.Green, Bulb.FlashingOrange);
      set(Direction.N, Bulb.Red, Bulb.Red);
      set(Direction.S, Bulb.Red, Bulb.Red);
      break;
    case Phase.EwThroughYellow:
      set(Direction.E, Bulb.Yellow, Bulb.Yellow);
      set(Direction.W, Bulb.Yellow, Bulb.Yellow);
      break;
    case Phase.EwLeftProtectedGreen:
      set(Direction.E, Bulb.Red, Bulb.Green);
      set(Direction.W, Bulb.Red, Bulb.Green);
      break;
    case Phase.EwLeftProtectedYellow:
      set(Direction.E, Bulb.Red, Bulb.Yellow);
      set(Direction.W, Bulb.Red, Bulb.Yellow);
      break;
    case Phase.PedWalk:
      break;
    default:
      break;
  }
  return base;
}

export class SignalController {
  phase: Phase = Phase.NsThroughGreen;
  /** Seconds spent in the current phase. */
  phaseElapsed = 0;
  /** Accumulated wait time while a movement is blocked (per dir/lane). */
  private waitSec: number[][] = Array.from({ length: 4 }, () =>
    Array.from({ length: 4 }, () => 0),
  );
  config: ControllerConfig = { ...defaultConfig };
  /** Pending walk requests from any corner — serviced after current vehicle phase can yield. */
  pedPending = false;

  /** Used to alternate flashing orange visibility frame. */
  flashFrame = 0;

  setConfig(partial: Partial<ControllerConfig>) {
    this.config = { ...this.config, ...partial };
  }

  private targetDuration(): number {
    const c = this.config;
    switch (this.phase) {
      case Phase.NsThroughGreen:
      case Phase.EwThroughGreen:
        return c.maxGreenThrough;
      case Phase.NsLeftProtectedGreen:
      case Phase.EwLeftProtectedGreen:
        return c.minGreenLeftProtected + 8;
      case Phase.NsThroughYellow:
      case Phase.EwThroughYellow:
      case Phase.NsLeftProtectedYellow:
      case Phase.EwLeftProtectedYellow:
        return c.yellow;
      case Phase.PedWalk:
        return c.pedWalkTime;
      default:
        return c.maxGreenThrough;
    }
  }

  private minGreen(): number {
    const c = this.config;
    switch (this.phase) {
      case Phase.NsThroughGreen:
      case Phase.EwThroughGreen:
        return c.minGreenThrough;
      case Phase.NsLeftProtectedGreen:
      case Phase.EwLeftProtectedGreen:
        return c.minGreenLeftProtected;
      default:
        return 0;
    }
  }

  tick(dt: number, queues: LaneQueues) {
    this.phaseElapsed += dt;
    this.flashFrame += dt * 4;

    // Track waiting time for cars blocked by red / conflicting green.
    const lights = this.lights();
    for (let d = 0; d < 4; d++) {
      for (let lane = 0; lane < 4; lane++) {
        const blocked = !this.canEnterIntersection(
          d as Direction,
          lane as Lane,
          lights,
        );
        if (blocked && queues.waiting(d as Direction, lane as Lane)) {
          this.waitSec[d][lane] += dt;
        } else if (!queues.waiting(d as Direction, lane as Lane)) {
          this.waitSec[d][lane] = 0;
        }
      }
    }

    const waitExceeded = (dir: Direction, lane: Lane): boolean =>
      this.waitSec[dir][lane] >= this.config.maxWaitBeforeForce;

    const demand = (p: Phase) =>
      hasDemandForPhase(p, queues, waitExceeded);

    const minG = this.minGreen();
    const maxDur = this.targetDuration();

    const tryAdvance = () => {
      switch (this.phase) {
        case Phase.NsThroughGreen: {
          const pedSoon = this.pedPending && this.phaseElapsed >= minG;
          if (pedSoon) {
            this.phase = Phase.NsThroughYellow;
            this.phaseElapsed = 0;
            return;
          }
          const earlyEnd =
            this.config.smartSignals &&
            this.phaseElapsed >= minG &&
            !demand(Phase.NsThroughGreen);
          const maxEnd = this.phaseElapsed >= maxDur;
          if (earlyEnd || maxEnd) {
            this.phase = Phase.NsThroughYellow;
            this.phaseElapsed = 0;
          }
          break;
        }
        case Phase.NsThroughYellow:
          if (this.phaseElapsed >= this.config.yellow) {
            if (demand(Phase.NsLeftProtectedGreen)) {
              this.phase = Phase.NsLeftProtectedGreen;
            } else if (demand(Phase.EwThroughGreen)) {
              this.phase = Phase.EwThroughGreen;
            } else if (this.pedPending) {
              this.phase = Phase.PedWalk;
            } else {
              this.phase = Phase.NsThroughGreen;
            }
            this.phaseElapsed = 0;
          }
          break;
        case Phase.NsLeftProtectedGreen: {
          const earlyEnd =
            this.config.smartSignals &&
            this.phaseElapsed >= this.config.minGreenLeftProtected &&
            !demand(Phase.NsLeftProtectedGreen);
          const maxEnd = this.phaseElapsed >= maxDur;
          if (earlyEnd || maxEnd) {
            this.phase = Phase.NsLeftProtectedYellow;
            this.phaseElapsed = 0;
          }
          break;
        }
        case Phase.NsLeftProtectedYellow:
          if (this.phaseElapsed >= this.config.yellow) {
            if (demand(Phase.EwThroughGreen)) {
              this.phase = Phase.EwThroughGreen;
            } else if (this.pedPending) {
              this.phase = Phase.PedWalk;
            } else if (demand(Phase.NsThroughGreen)) {
              this.phase = Phase.NsThroughGreen;
            } else {
              this.phase = Phase.EwThroughGreen;
            }
            this.phaseElapsed = 0;
          }
          break;
        case Phase.EwThroughGreen: {
          const pedSoon = this.pedPending && this.phaseElapsed >= minG;
          if (pedSoon) {
            this.phase = Phase.EwThroughYellow;
            this.phaseElapsed = 0;
            return;
          }
          const earlyEnd =
            this.config.smartSignals &&
            this.phaseElapsed >= minG &&
            !demand(Phase.EwThroughGreen);
          const maxEnd = this.phaseElapsed >= maxDur;
          if (earlyEnd || maxEnd) {
            this.phase = Phase.EwThroughYellow;
            this.phaseElapsed = 0;
          }
          break;
        }
        case Phase.EwThroughYellow:
          if (this.phaseElapsed >= this.config.yellow) {
            if (demand(Phase.EwLeftProtectedGreen)) {
              this.phase = Phase.EwLeftProtectedGreen;
            } else if (demand(Phase.NsThroughGreen)) {
              this.phase = Phase.NsThroughGreen;
            } else if (this.pedPending) {
              this.phase = Phase.PedWalk;
            } else {
              this.phase = Phase.EwThroughGreen;
            }
            this.phaseElapsed = 0;
          }
          break;
        case Phase.EwLeftProtectedGreen: {
          const earlyEnd =
            this.config.smartSignals &&
            this.phaseElapsed >= this.config.minGreenLeftProtected &&
            !demand(Phase.EwLeftProtectedGreen);
          const maxEnd = this.phaseElapsed >= maxDur;
          if (earlyEnd || maxEnd) {
            this.phase = Phase.EwLeftProtectedYellow;
            this.phaseElapsed = 0;
          }
          break;
        }
        case Phase.EwLeftProtectedYellow:
          if (this.phaseElapsed >= this.config.yellow) {
            if (demand(Phase.NsThroughGreen)) {
              this.phase = Phase.NsThroughGreen;
            } else if (this.pedPending) {
              this.phase = Phase.PedWalk;
            } else if (demand(Phase.EwThroughGreen)) {
              this.phase = Phase.EwThroughGreen;
            } else {
              this.phase = Phase.NsThroughGreen;
            }
            this.phaseElapsed = 0;
          }
          break;
        case Phase.PedWalk:
          if (this.phaseElapsed >= this.config.pedWalkTime) {
            this.pedPending = false;
            this.phase = Phase.NsThroughGreen;
            this.phaseElapsed = 0;
          }
          break;
        default:
          break;
      }
    };

    tryAdvance();
  }

  requestWalk() {
    this.pedPending = true;
  }

  lights(): LightsSnapshot {
    return buildLights(this.phase);
  }

  /** Whether a car at the stop line may enter the intersection for its movement. */
  canEnterIntersection(
    dir: Direction,
    lane: Lane,
    lights: LightsSnapshot,
  ): boolean {
    const { through, left } = lights[dir];

    if (lane === Lane.Left) {
      if (left === Bulb.Green) return true;
      if (left === Bulb.Yellow) return true;
      if (left === Bulb.FlashingOrange) {
        // Yield to oncoming straight traffic in the same road pair.
        return !this.opposingStraightOccupied(dir);
      }
      return false;
    }

    if (lane === Lane.StraightInner || lane === Lane.StraightOuter) {
      return through === Bulb.Green || through === Bulb.Yellow;
    }

    // Right lane: same as through when through is green/yellow; permissive right-on-red after stop (handled in simulation).
    return through === Bulb.Green || through === Bulb.Yellow;
  }

  /**
   * Set by the simulation each tick: true when opposing straight traffic still
   * occupies the conflict area (permissive left must yield).
   */
  opposingStraightOccupied: (dir: Direction) => boolean = () => false;
}
