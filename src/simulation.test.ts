import { describe, expect, it } from "vitest";
import {
  IntersectionSimulation,
  opposite,
  STOP_DIST,
} from "./simulation";
import { Direction, Lane, Phase } from "./types";

describe("opposite", () => {
  it("maps compass opposites", () => {
    expect(opposite(Direction.N)).toBe(Direction.S);
    expect(opposite(Direction.E)).toBe(Direction.W);
  });
});

describe("IntersectionSimulation", () => {
  it("ticks without throwing with no cars", () => {
    const sim = new IntersectionSimulation();
    for (let i = 0; i < 50; i++) sim.tick(0.016);
    expect(sim.cars.length).toBe(0);
  });

  it("spawns a car and advances it toward the stop line", () => {
    const sim = new IntersectionSimulation();
    sim.spawnRate = 0;
    sim.spawnCar(Direction.N, Lane.StraightInner);
    const before = sim.cars[0]!.dist;
    // Stop before the vehicle can cross the intersection (long runs remove finished cars).
    for (let i = 0; i < 25; i++) sim.tick(0.05);
    expect(sim.cars.length).toBeGreaterThan(0);
    expect(sim.cars[0]!.dist).toBeGreaterThan(before);
  });

  it("blocks vehicles during pedestrian walk", () => {
    const sim = new IntersectionSimulation();
    sim.spawnRate = 0;
    sim.spawnCar(Direction.N, Lane.StraightInner);
    const car = sim.cars[0]!;
    car.dist = STOP_DIST - 0.05;
    car.speed = 0;
    sim.controller.phase = Phase.PedWalk;
    const dist = car.dist;
    sim.tick(0.05);
    expect(sim.cars[0]!.dist).toBeCloseTo(dist, 5);
  });

  it("detects sensors when a car idles near the stop line", () => {
    const sim = new IntersectionSimulation();
    sim.spawnRate = 0;
    sim.spawnCar(Direction.E, Lane.Left);
    const car = sim.cars[0]!;
    car.dist = STOP_DIST - 8;
    car.speed = 0;
    expect(sim.waiting(Direction.E, Lane.Left)).toBe(true);
  });

  it("does not random-spawn when rng never fires", () => {
    const sim = new IntersectionSimulation();
    sim.spawnRate = 1;
    sim.rng = () => 1;
    sim.tick(0.1);
    expect(sim.cars.length).toBe(0);
  });

  it("clears cars", () => {
    const sim = new IntersectionSimulation();
    sim.spawnCar(Direction.S, Lane.Right);
    sim.clearCars();
    expect(sim.cars.length).toBe(0);
  });
});
