import { describe, expect, it } from "vitest";
import { SignalController } from "./signalController";
import { Bulb, Direction, Lane, Phase } from "./types";

const emptyQueues = { waiting: () => false };

describe("SignalController", () => {
  it("shows NS left protected: opposite sides left green together, all straight red", () => {
    const c = new SignalController();
    c.phase = Phase.NsLeftProtectedGreen;
    const L = c.lights();
    expect(L[Direction.N].left).toBe(Bulb.Green);
    expect(L[Direction.S].left).toBe(Bulb.Green);
    expect(L[Direction.N].through).toBe(Bulb.Red);
    expect(L[Direction.S].through).toBe(Bulb.Red);
    expect(L[Direction.E].through).toBe(Bulb.Red);
    expect(L[Direction.E].left).toBe(Bulb.Red);
    expect(L[Direction.W].through).toBe(Bulb.Red);
  });

  it("shows EW left protected with straight held red on those approaches", () => {
    const c = new SignalController();
    c.phase = Phase.EwLeftProtectedGreen;
    const L = c.lights();
    expect(L[Direction.E].left).toBe(Bulb.Green);
    expect(L[Direction.W].left).toBe(Bulb.Green);
    expect(L[Direction.E].through).toBe(Bulb.Red);
    expect(L[Direction.N].through).toBe(Bulb.Red);
  });

  it("uses flashing orange for permissive left during through green", () => {
    const c = new SignalController();
    c.phase = Phase.NsThroughGreen;
    const L = c.lights();
    expect(L[Direction.N].through).toBe(Bulb.Green);
    expect(L[Direction.N].left).toBe(Bulb.FlashingOrange);
  });

  it("enters pedestrian walk from NS through when walk is requested", () => {
    const c = new SignalController();
    c.setConfig({
      minGreenThrough: 0.05,
      yellow: 0.05,
      pedWalkTime: 0.1,
      smartSignals: true,
    });
    c.requestWalk();
    for (let i = 0; i < 400; i++) {
      c.tick(0.02, emptyQueues);
      if (c.phase === Phase.PedWalk) break;
    }
    expect(c.phase).toBe(Phase.PedWalk);
    expect(c.pedPending).toBe(true);
    const L = c.lights();
    for (const d of [Direction.N, Direction.E, Direction.S, Direction.W]) {
      expect(L[d as Direction].through).toBe(Bulb.Red);
    }
  });

  it("allows permissive left only when opposing straight is clear", () => {
    const c = new SignalController();
    c.phase = Phase.NsThroughGreen;
    const lights = c.lights();
    c.opposingStraightOccupied = () => true;
    expect(c.canEnterIntersection(Direction.N, Lane.Left, lights)).toBe(false);
    c.opposingStraightOccupied = () => false;
    expect(c.canEnterIntersection(Direction.N, Lane.Left, lights)).toBe(true);
  });
});
