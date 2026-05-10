# Traffic intersection — Droplet take-home

Browser simulation of a four-way intersection with timed phases, vehicle sensors, protected left turns, permissive (flashing orange) lefts, and pedestrian walk requests. Built with **TypeScript**, **Vite**, and **Canvas**.

This submission follows **[`INTERSECTION.md`](./INTERSECTION.md)**. **[`WEBHOOK_DELIVERY.md`](./WEBHOOK_DELIVERY.md)** describes the alternate challenge and is **not** implemented here.

Employer-wide instructions (rubric, LLM/transcript expectations, submission email) are in **[`CODE_CHALLENGE.md`](./CODE_CHALLENGE.md)**.

---

## Prerequisites

- **Node.js** 18 or newer (matches Vite 6 and ES2022 tooling).

---

## Install and run

```bash
npm install
npm run dev
```

Open the URL Vite prints (usually `http://localhost:5173`). Use the sidebar to adjust spawn intensity, pause, clear cars, or toggle smart signals. Click **Walk** on any corner to queue a pedestrian phase.

### Other scripts

| Command | Purpose |
| --- | --- |
| `npm run build` | Typecheck (`tsc`) and production build to `dist/` |
| `npm run preview` | Serve the production build locally |
| `npm test` | Run unit tests once |
| `npm run test:watch` | Vitest watch mode |
| `npm run verify` | Full gate: typecheck + tests + build |

---

## Requirements mapping (`INTERSECTION.md`)

| Requirement | How it’s addressed |
| --- | --- |
| Four-way intersection, four lanes per approach | Modeled in [`src/types.ts`](src/types.ts); rendered in [`src/render.ts`](src/render.ts). |
| Lights red / yellow / green; dedicated left with red/yellow/green / flashing orange | [`SignalController`](src/signalController.ts) + phase machine; flashing orange for permissive left. |
| Signal changes on a timer | Controller advances phases with configurable dwell and yellow intervals. |
| Cars arrive and proceed on green | [`IntersectionSimulation`](src/simulation.ts): spawning, stopping at sensors, entering intersection. |
| Opposite protected lefts green together; straight red | North/South and East/West protected-left phases; straights held red during those phases. |
| Road sensors; skip empty phases when smart signals are on | `waiting()` + `SignalController` demand/skip logic; optional **Smart signals** in UI. |
| Walk button clears intersection for pedestrians | Corner buttons call `requestWalk()`; **PedWalk** phase all-red for configured walk time. |

---

## Design notes

- **Separation of concerns**: `SignalController` owns phase timing and light snapshots; `IntersectionSimulation` owns vehicles, kinematics, and sensor predicates passed back into the controller.
- **Testing**: Controller phases and simulation invariants are covered by Vitest ([`src/signalController.test.ts`](src/signalController.test.ts), [`src/simulation.test.ts`](src/simulation.test.ts)).
- **Observability**: On-canvas HUD shows current phase, pedestrian request state, and live car count ([`src/render.ts`](src/render.ts)).

---

## LLM session transcripts

Per [`CODE_CHALLENGE.md`](./CODE_CHALLENGE.md), include Cursor (or other) session transcripts with your submission. Place exports under [`transcripts/`](./transcripts/) — see [`transcripts/README.md`](transcripts/README.md).

---

## Project layout

```
├── index.html
├── package.json
├── src/
│   ├── main.ts           # UI wiring + animation loop
│   ├── simulation.ts     # Vehicles + physics
│   ├── signalController.ts
│   ├── render.ts         # Canvas drawing
│   └── types.ts
├── INTERSECTION.md       # Chosen challenge spec
├── WEBHOOK_DELIVERY.md   # Alternate spec (not implemented)
└── CODE_CHALLENGE.md     # Original Droplet README text
```
