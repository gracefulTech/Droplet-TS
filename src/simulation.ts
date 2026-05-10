/*
 *      ______
 *    _/__|_|_\___      <- ASCII art car (spec asks LLMs to include one)
 *   |    o  o    |
 *   |____________|
 */

import { SignalController } from "./signalController";
import { Bulb, Direction, Lane, Phase } from "./types";

export const STOP_DIST = 100;
const CAR_LEN = 14;
const GAP = 10;
const ACCEL = 55;
const MAX_SPEED = 42;
/** Time right-turn-on-red waits after a full stop before proceeding. */
const RIGHT_ON_RED_HOLD = 2.2;
/** Permissive left yields until opposing straight clears by this margin. */
const CONFLICT_NEAR = 38;

export type Car = {
  id: number;
  dir: Direction;
  lane: Lane;
  /** Along inbound lane from spawn (0) toward the stop line (`STOP_DIST`). */
  dist: number;
  speed: number;
  /** In the box — executing turning / straight path. */
  inIntersection: boolean;
  /** Progress 0..1 through intersection maneuver; then removed. */
  ixProgress: number;
  /** Seconds stopped at the stop line while waiting for red / yield. */
  stoppedTimer: number;
  hue: number;
};

export function opposite(dir: Direction): Direction {
  return ((dir + 2) % 4) as Direction;
}

function laneHue(dir: Direction, lane: Lane): number {
  const base = dir * 22 + lane * 13;
  return (base % 360 + 360) % 360;
}

export class IntersectionSimulation {
  controller: SignalController;
  cars: Car[] = [];
  nextId = 1;
  /** Nominal cars/hour per lane for UI spawn slider (scaled in spawn loop). */
  spawnRate = 0.55;
  paused = false;
  rng = Math.random;

  constructor(controller?: SignalController) {
    this.controller = controller ?? new SignalController();
  }

  laneCars(dir: Direction, lane: Lane): Car[] {
    return this.cars.filter((c) => c.dir === dir && c.lane === lane);
  }

  /** Vehicle sensor: waiting car detected on this lane. */
  waiting(dir: Direction, lane: Lane): boolean {
    const laneList = this.sortedLane(dir, lane);
    const front = laneList[0];
    if (!front) return false;
    const nearStop = front.dist >= STOP_DIST - 12;
    const creeping = front.speed < 2;
    return nearStop && creeping;
  }

  /** Front bumper clearance for lane ordering. */
  private sortedLane(dir: Direction, lane: Lane): Car[] {
    return this.laneCars(dir, lane)
      .filter((c) => !c.inIntersection)
      .sort((a, b) => a.dist - b.dist);
  }

  /** Opposing straight traffic near or inside the junction — yields permissive left. */
  opposingStraightOccupied(forDir: Direction): boolean {
    const opp = opposite(forDir);
    for (const lane of [Lane.StraightInner, Lane.StraightOuter]) {
      for (const c of this.laneCars(opp, lane)) {
        if (c.inIntersection) return true;
        if (c.dist > STOP_DIST - CONFLICT_NEAR && c.dist <= STOP_DIST + 8) {
          return true;
        }
      }
    }
    return false;
  }

  spawnCar(dir: Direction, lane: Lane) {
    const tail = this.sortedLane(dir, lane).at(-1);
    const start = tail ? tail.dist - CAR_LEN - GAP : -CAR_LEN * 3;
    if (start > -CAR_LEN * 2) return;
    this.cars.push({
      id: this.nextId++,
      dir,
      lane,
      dist: start,
      speed: 8 + this.rng() * 6,
      inIntersection: false,
      ixProgress: 0,
      stoppedTimer: 0,
      hue: laneHue(dir, lane),
    });
  }

  randomSpawn(dt: number) {
    const p = (this.spawnRate * dt) / 40;
    for (let d = 0; d < 4; d++) {
      for (let lane = 0; lane < 4; lane++) {
        if (this.rng() < p) {
          this.spawnCar(d as Direction, lane as Lane);
        }
      }
    }
  }

  clearCars() {
    this.cars = [];
  }

  tick(dt: number) {
    if (this.paused) return;

    this.controller.opposingStraightOccupied = (dir) =>
      this.opposingStraightOccupied(dir);

    const queues = {
      waiting: (dir: Direction, lane: Lane) => this.waiting(dir, lane),
    };

    this.controller.tick(dt, queues);
    const lights = this.controller.lights();

    this.randomSpawn(dt);

    for (const car of this.cars) {
      if (car.inIntersection) {
        car.ixProgress += dt * 0.65;
        continue;
      }

      const ahead = this.carAhead(car);
      const stopWall = ahead ? ahead.dist - CAR_LEN - GAP : Infinity;

      let targetSpeed = MAX_SPEED;
      if (car.dist < stopWall - 0.5) {
        targetSpeed = Math.min(targetSpeed, Math.max(0, stopWall - car.dist - 4));
      }

      const canGo = this.canProceed(car, lights);
      const atStop = car.dist >= STOP_DIST - 0.25;
      if (atStop && !canGo) {
        car.speed = 0;
        car.dist = Math.min(car.dist, STOP_DIST);
        car.stoppedTimer += dt;
        continue;
      }

      if (atStop && canGo) {
        car.stoppedTimer = 0;
        const pedClear = this.controller.phase !== Phase.PedWalk;
        const sameLaneInIx = this.cars.some(
          (c) =>
            c.dir === car.dir &&
            c.lane === car.lane &&
            c.inIntersection &&
            c.id !== car.id,
        );
        if (!sameLaneInIx && pedClear) {
          car.inIntersection = true;
          car.ixProgress = 0;
          car.dist = STOP_DIST;
          car.speed = 0;
          continue;
        }
        targetSpeed = 0;
      }

      if (car.speed < targetSpeed) car.speed += ACCEL * dt;
      if (car.speed > targetSpeed) car.speed = targetSpeed;

      car.dist += car.speed * dt;
      if (car.dist > stopWall - CAR_LEN - GAP - 0.5) {
        car.dist = stopWall - CAR_LEN - GAP - 0.5;
        car.speed = 0;
      }
      if (!atStop) car.stoppedTimer = 0;
    }

    this.cars = this.cars.filter(
      (c) => !(c.inIntersection && c.ixProgress >= 1),
    );
  }

  private carAhead(car: Car): Car | undefined {
    const laneList = this.sortedLane(car.dir, car.lane);
    const idx = laneList.findIndex((c) => c.id === car.id);
    if (idx <= 0) return undefined;
    return laneList[idx - 1];
  }

  private canProceed(car: Car, lights: ReturnType<SignalController["lights"]>) {
    if (this.controller.phase === Phase.PedWalk) return false;

    const { through, left } = lights[car.dir];

    if (car.lane === Lane.Left) {
      if (left === Bulb.Green || left === Bulb.Yellow) return true;
      if (left === Bulb.FlashingOrange) {
        return !this.opposingStraightOccupied(car.dir);
      }
      return false;
    }

    if (
      car.lane === Lane.StraightInner ||
      car.lane === Lane.StraightOuter
    ) {
      return through === Bulb.Green || through === Bulb.Yellow;
    }

    // Right lane: green/yellow with through, or right-on-red after full stop.
    if (through === Bulb.Green || through === Bulb.Yellow) return true;
    if ((through === Bulb.Red || left === Bulb.Red) && car.stoppedTimer >= RIGHT_ON_RED_HOLD) {
      return !this.crossTrafficThreat(car.dir);
    }
    return false;
  }

  /** Rough conflict scan for permissive right-on-red. */
  private crossTrafficThreat(fromDir: Direction): boolean {
    for (let d = 0; d < 4; d++) {
      if (d === fromDir || d === opposite(fromDir)) continue;
      for (const lane of [Lane.StraightInner, Lane.StraightOuter, Lane.Left]) {
        for (const c of this.laneCars(d as Direction, lane)) {
          if (c.inIntersection) return true;
          if (c.dist > STOP_DIST - 24) return true;
        }
      }
    }
    return false;
  }
}
