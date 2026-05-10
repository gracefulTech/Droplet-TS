import { SignalController } from "./signalController";
import { Bulb, Direction, Lane, Phase } from "./types";
import { Car, IntersectionSimulation, STOP_DIST } from "./simulation";

const LANE_W = 22;
const ROAD_LANES = 4;
const ROAD_HALF = (LANE_W * ROAD_LANES) / 2;

export type Viewport = {
  cx: number;
  cy: number;
  scale: number;
};

function laneOffset(lane: Lane): number {
  return (lane + 0.5 - ROAD_LANES / 2) * LANE_W;
}

/** Stop-line anchor per direction for inbound cars. */
function stopAnchor(dir: Direction, cx: number, cy: number): { x: number; y: number } {
  switch (dir) {
    case Direction.N:
      return { x: cx, y: cy - ROAD_HALF };
    case Direction.S:
      return { x: cx, y: cy + ROAD_HALF };
    case Direction.E:
      return { x: cx + ROAD_HALF, y: cy };
    case Direction.W:
      return { x: cx - ROAD_HALF, y: cy };
    default:
      return { x: cx, y: cy };
  }
}

function approachPoint(
  dir: Direction,
  car: Car,
  cx: number,
  cy: number,
): { x: number; y: number } {
  const off = laneOffset(car.lane);
  const u = car.dist;
  switch (dir) {
    case Direction.N: {
      const x = cx + off;
      const y = cy - ROAD_HALF - (STOP_DIST - u);
      return { x, y };
    }
    case Direction.S: {
      const x = cx - off;
      const y = cy + ROAD_HALF + (STOP_DIST - u);
      return { x, y };
    }
    case Direction.E: {
      const x = cx + ROAD_HALF + (STOP_DIST - u);
      const y = cy + off;
      return { x, y };
    }
    case Direction.W: {
      const x = cx - ROAD_HALF - (STOP_DIST - u);
      const y = cy - off;
      return { x, y };
    }
    default:
      return { x: cx, y: cy };
  }
}

function ixPoint(
  dir: Direction,
  lane: Lane,
  t: number,
  cx: number,
  cy: number,
): { x: number; y: number } {
  const off = laneOffset(lane);
  const r = ROAD_HALF + 18;
  switch (lane) {
    case Lane.StraightInner:
    case Lane.StraightOuter: {
      const along = t * (2 * ROAD_HALF + 36);
      if (dir === Direction.N)
        return { x: cx + off, y: cy - ROAD_HALF + along };
      if (dir === Direction.S)
        return { x: cx - off, y: cy + ROAD_HALF - along };
      if (dir === Direction.E)
        return { x: cx + ROAD_HALF - along, y: cy + off };
      return { x: cx - ROAD_HALF + along, y: cy - off };
    }
    case Lane.Left: {
      const ang = t * (Math.PI / 2);
      if (dir === Direction.N)
        return {
          x: cx - r + Math.sin(ang) * r,
          y: cy - r + (1 - Math.cos(ang)) * r,
        };
      if (dir === Direction.S)
        return {
          x: cx + r - Math.sin(ang) * r,
          y: cy + r - (1 - Math.cos(ang)) * r,
        };
      if (dir === Direction.E)
        return {
          x: cx + r - (1 - Math.cos(ang)) * r,
          y: cy - r + Math.sin(ang) * r,
        };
      return {
        x: cx - r + (1 - Math.cos(ang)) * r,
        y: cy + r - Math.sin(ang) * r,
      };
    }
    case Lane.Right: {
      const along = t * (ROAD_HALF * 0.65);
      if (dir === Direction.N)
        return { x: cx + ROAD_HALF - along, y: cy - ROAD_HALF + off * 0.2 };
      if (dir === Direction.S)
        return { x: cx - ROAD_HALF + along, y: cy + ROAD_HALF - off * 0.2 };
      if (dir === Direction.E)
        return { x: cx + ROAD_HALF - off * 0.2, y: cy + ROAD_HALF - along };
      return { x: cx - ROAD_HALF + off * 0.2, y: cy - ROAD_HALF + along };
    }
    default:
      return { x: cx, y: cy };
  }
}

function approachHeading(dir: Direction): number {
  switch (dir) {
    case Direction.N:
      return Math.PI / 2;
    case Direction.S:
      return -Math.PI / 2;
    case Direction.E:
      return Math.PI;
    case Direction.W:
      return 0;
    default:
      return 0;
  }
}

function drawRoad(ctx: CanvasRenderingContext2D, cx: number, cy: number) {
  ctx.save();
  ctx.fillStyle = "#1e293b";
  const span = ROAD_HALF + 220;
  ctx.fillRect(cx - span, cy - ROAD_HALF, span * 2, ROAD_HALF * 2);
  ctx.fillRect(cx - ROAD_HALF, cy - span, ROAD_HALF * 2, span * 2);

  ctx.strokeStyle = "rgba(148,163,184,0.35)";
  ctx.lineWidth = 2;
  ctx.setLineDash([10, 14]);
  for (let i = 0; i < ROAD_LANES - 1; i++) {
    const o = (i + 1 - ROAD_LANES / 2) * LANE_W;
    ctx.beginPath();
    ctx.moveTo(cx + o, cy - span);
    ctx.lineTo(cx + o, cy - ROAD_HALF);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx + o, cy + ROAD_HALF);
    ctx.lineTo(cx + o, cy + span);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - span, cy + o);
    ctx.lineTo(cx - ROAD_HALF, cy + o);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx + ROAD_HALF, cy + o);
    ctx.lineTo(cx + span, cy + o);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.strokeStyle = "rgba(248,250,252,0.14)";
  ctx.lineWidth = 3;
  ctx.strokeRect(cx - ROAD_HALF, cy - ROAD_HALF, ROAD_HALF * 2, ROAD_HALF * 2);

  ctx.restore();
}

function drawCrosswalks(ctx: CanvasRenderingContext2D, cx: number, cy: number, walkOn: boolean) {
  ctx.save();
  const stripes = 8;
  const len = ROAD_HALF + 8;
  const w = 10;
  const col = walkOn ? "rgba(34,197,94,0.55)" : "rgba(248,250,252,0.32)";
  for (let i = 0; i < stripes; i++) {
    const t = i / (stripes - 1);
    ctx.fillStyle = col;
    ctx.fillRect(cx - len + t * (len * 2 - w), cy - ROAD_HALF - 16, w, 14);
    ctx.fillRect(cx - len + t * (len * 2 - w), cy + ROAD_HALF + 2, w, 14);
    ctx.fillRect(cx - ROAD_HALF - 16, cy - len + t * (len * 2 - w), 14, w);
    ctx.fillRect(cx + ROAD_HALF + 2, cy - len + t * (len * 2 - w), 14, w);
  }
  ctx.restore();
}

function drawBulb(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  bulb: Bulb,
  flashOn: boolean,
) {
  let fill = "#334155";
  if (bulb === Bulb.Red) fill = "#ef4444";
  if (bulb === Bulb.Yellow) fill = "#eab308";
  if (bulb === Bulb.Green) fill = "#22c55e";
  if (bulb === Bulb.FlashingOrange) fill = flashOn ? "#f97316" : "#422006";

  ctx.beginPath();
  ctx.arc(x, y, 9, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = "rgba(15,23,42,0.55)";
  ctx.lineWidth = 2;
  ctx.stroke();
}

function drawLightsForApproach(
  ctx: CanvasRenderingContext2D,
  dir: Direction,
  lights: ReturnType<SignalController["lights"]>,
  flashOn: boolean,
  cx: number,
  cy: number,
) {
  const anchor = stopAnchor(dir, cx, cy);
  const spread = 26;
  ctx.save();
  ctx.translate(anchor.x, anchor.y);
  switch (dir) {
    case Direction.N:
      ctx.translate(-spread, -14);
      break;
    case Direction.S:
      ctx.translate(spread, 14);
      break;
    case Direction.E:
      ctx.translate(14, -spread);
      break;
    case Direction.W:
      ctx.translate(-14, spread);
      break;
  }
  drawBulb(ctx, 0, 0, lights[dir].through, flashOn);
  drawBulb(ctx, 0, 22, lights[dir].left, flashOn);
  ctx.restore();
}

function drawCar(ctx: CanvasRenderingContext2D, car: Car, cx: number, cy: number, flashOn: boolean) {
  const { x, y } = car.inIntersection
    ? ixPoint(car.dir, car.lane, car.ixProgress, cx, cy)
    : approachPoint(car.dir, car, cx, cy);
  const heading = approachHeading(car.dir);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(car.inIntersection ? heading : heading);
  ctx.fillStyle = `hsla(${car.hue},78%,58%,0.96)`;
  ctx.strokeStyle = "rgba(15,23,42,0.65)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(-18, -8, 36, 16, 5);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#e2e8f0";
  ctx.fillRect(-10, -6, 8, 5);
  ctx.fillRect(2, -6, 8, 5);
  if (car.lane === Lane.Left) {
    ctx.fillStyle = flashOn ? "#f97316" : "rgba(248,250,252,0.35)";
    ctx.font = "700 10px DM Sans,system-ui,sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("L", 12, 4);
  }
  ctx.restore();
}

export function renderScene(
  ctx: CanvasRenderingContext2D,
  sim: IntersectionSimulation,
  vp: Viewport,
) {
  const { cx, cy } = vp;
  const { width, height } = ctx.canvas;
  ctx.clearRect(0, 0, width, height);

  const g = ctx.createLinearGradient(0, 0, width, height);
  g.addColorStop(0, "#0b1224");
  g.addColorStop(1, "#111827");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, width, height);

  drawRoad(ctx, cx, cy);
  const pedWalk = sim.controller.phase === Phase.PedWalk;
  drawCrosswalks(ctx, cx, cy, pedWalk);

  const flashOn = Math.sin(sim.controller.flashFrame * Math.PI * 2) > 0;
  const lights = sim.controller.lights();
  for (let d = 0; d < 4; d++) {
    drawLightsForApproach(ctx, d as Direction, lights, flashOn, cx, cy);
  }

  const sorted = [...sim.cars].sort((a, b) => a.dist - b.dist);
  for (const car of sorted) {
    drawCar(ctx, car, cx, cy, flashOn);
  }

  ctx.save();
  ctx.fillStyle = "rgba(248,250,252,0.08)";
  ctx.font = "600 13px DM Sans,system-ui,sans-serif";
  ctx.textAlign = "left";
  ctx.fillText(`Phase: ${sim.controller.phase}`, 24, 32);
  ctx.fillText(`Ped request: ${sim.controller.pedPending ? "queued" : "none"}`, 24, 52);
  ctx.fillText(`Cars: ${sim.cars.length}`, 24, 72);
  ctx.restore();
}

export const layout = { ROAD_HALF, LANE_W, STOP_DIST };
