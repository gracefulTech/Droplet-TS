/** Cardinal approaches to the intersection (screen: N=top, E=right, S=bottom, W=left). */
export const enum Direction {
  N = 0,
  E = 1,
  S = 2,
  W = 3,
}

/** Four lanes per approach per INTERSECTION.md */
export const enum Lane {
  Left = 0,
  StraightInner = 1,
  StraightOuter = 2,
  Right = 3,
}

export const enum Bulb {
  Red = "red",
  Yellow = "yellow",
  Green = "green",
  /** Flashing orange — permissive left (yield to oncoming). */
  FlashingOrange = "flashingOrange",
}

/** One row per direction: through (shared by both straight lanes + right), dedicated left. */
export type ApproachLights = {
  through: Bulb;
  left: Bulb;
};

export type LightsSnapshot = Record<Direction, ApproachLights>;

export enum Phase {
  NsThroughGreen = "nsThroughGreen",
  NsThroughYellow = "nsThroughYellow",
  NsLeftProtectedGreen = "nsLeftProtectedGreen",
  NsLeftProtectedYellow = "nsLeftProtectedYellow",
  EwThroughGreen = "ewThroughGreen",
  EwThroughYellow = "ewThroughYellow",
  EwLeftProtectedGreen = "ewLeftProtectedGreen",
  EwLeftProtectedYellow = "ewLeftProtectedYellow",
  /** All vehicle movements held — pedestrians cross. */
  PedWalk = "pedWalk",
}
