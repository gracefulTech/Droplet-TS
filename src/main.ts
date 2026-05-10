import "./style.css";
import { IntersectionSimulation } from "./simulation";
import { Direction, Lane } from "./types";
import { renderScene } from "./render";

const app = document.querySelector<HTMLDivElement>("#app")!;

app.innerHTML = `
  <div class="shell">
    <aside class="panel">
      <header class="brand">
        <h1>Four-way intersection</h1>
        <p class="tag">Droplet take-home · INTERSECTION.md</p>
      </header>
      <section class="section">
        <h2>Simulation</h2>
        <label class="field">
          <span>Spawn intensity</span>
          <input id="spawn" type="range" min="0" max="100" value="55" />
        </label>
        <div class="btn-row">
          <button id="pause" type="button" class="btn">Pause</button>
          <button id="clear" type="button" class="btn secondary">Clear cars</button>
        </div>
        <label class="field inline">
          <input id="smart" type="checkbox" checked />
          <span>Smart signals (skip empty phases)</span>
        </label>
      </section>
      <section class="section">
        <h2>Hints</h2>
        <ul class="hints">
          <li><strong>Protected left</strong>: North &amp; South left arrows go solid green together while all straight approaches hold red.</li>
          <li><strong>Flashing orange</strong>: permissive left during green ball — yields to oncoming straight traffic.</li>
          <li><strong>Sensors</strong>: loops detect waiting cars; unused phases end after minimum green.</li>
          <li><strong>Walk</strong>: press any corner button — the intersection goes all-red for a walk interval.</li>
        </ul>
      </section>
    </aside>
    <main class="stage">
      <div class="canvas-wrap">
        <canvas id="cv" width="960" height="720"></canvas>
        <button type="button" class="walk n" data-corner="n" aria-label="Request walk north side">Walk</button>
        <button type="button" class="walk e" data-corner="e" aria-label="Request walk east side">Walk</button>
        <button type="button" class="walk s" data-corner="s" aria-label="Request walk south side">Walk</button>
        <button type="button" class="walk w" data-corner="w" aria-label="Request walk west side">Walk</button>
      </div>
    </main>
  </div>
`;

const canvas = document.querySelector<HTMLCanvasElement>("#cv")!;
const ctx = canvas.getContext("2d")!;
const spawn = document.querySelector<HTMLInputElement>("#spawn")!;
const pauseBtn = document.querySelector<HTMLButtonElement>("#pause")!;
const clearBtn = document.querySelector<HTMLButtonElement>("#clear")!;
const smart = document.querySelector<HTMLInputElement>("#smart")!;

const sim = new IntersectionSimulation();
sim.spawnRate = Number(spawn.value) / 100;

function viewport() {
  const cx = canvas.width / 2;
  const cy = canvas.height / 2 - 8;
  return { cx, cy, scale: 1 };
}

let last = performance.now();
function frame(now: number) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  sim.tick(dt);
  renderScene(ctx, sim, viewport());
  requestAnimationFrame(frame);
}

spawn.addEventListener("input", () => {
  sim.spawnRate = Number(spawn.value) / 100;
});

pauseBtn.addEventListener("click", () => {
  sim.paused = !sim.paused;
  pauseBtn.textContent = sim.paused ? "Resume" : "Pause";
});

clearBtn.addEventListener("click", () => sim.clearCars());

smart.addEventListener("change", () => {
  sim.controller.setConfig({ smartSignals: smart.checked });
});

for (const btn of document.querySelectorAll<HTMLButtonElement>(".walk")) {
  btn.addEventListener("click", () => {
    sim.controller.requestWalk();
  });
}

/** Seed a few cars so the intersection feels alive on load. */
function seed() {
  const lanes = [Lane.Left, Lane.StraightInner, Lane.Right];
  for (const lane of lanes) {
    sim.spawnCar(Direction.N, lane);
    sim.spawnCar(Direction.E, lane);
  }
}

seed();
requestAnimationFrame(frame);
