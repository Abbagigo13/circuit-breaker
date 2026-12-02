# UI/UX Design Guidelines (`DESIGN.md`): Circuit Breaker

## 1. UI Design Direction
Circuit Breaker uses a clean, developer-native **Cool Zinc & Deep Cobalt** design system supporting both **Light Mode** (`#FFFFFF` / `#FAFAFA`) and **Dark Mode** (`#09090B` / `#18181B`). Instead of decorative stock photography or neon Web3 tropes, every card embeds real interactive UI previews, live JSON-RPC network nodes, and live Recharts gas telemetry.

---

## 2. Visual Identity

### Color System (60-30-10 Distribution)
* **60% Dominant Neutral Canvas:** `#FFFFFF` (Light) / `#09090B` (Dark) primary canvas; `#FAFAFA` / `#18181B` secondary bands.
* **30% Structural Surfaces & Ink:** `#FFFFFF` / `#18181B` cards with `1px` `#E4E4E7` / `#27272A` hairline borders (single-elevation depth, no nested card shadows); `#09090B` / `#FAFAFA` primary ink; `#52525B` / `#A1A1AA` secondary prose.
* **10% Accent Budget:** `#1D4ED8` (Deep Cobalt) strictly reserved for primary actions (`Open Console`, `Register Guard`, active chart series, focus rings).
* **Semantic State Colors (Always Paired with Explicit Text Labels):**
  * **Nominal / Armed:** `#047857` / `#34D399` + text `Nominal`
  * **Low Fuel / Warning:** `#B45309` / `#FBBF24` + text `Low Fuel`
  * **Tripped / Fault:** `#B91C1C` / `#F87171` + text `Tripped`

### Typography (2+1 Font Rule)
* **Display & Headings:** `Plus Jakarta Sans` (Weights 600, 700), tight tracking (`-0.02em`), `text-wrap: balance` to prevent single-word headline orphans.
* **Body Prose:** `DM Sans` (Weights 400, 500), 15px–16px base size, `1.6` line-height, `65ch–75ch` measure for documentation.
* **Data, Hashes & Code:** `JetBrains Mono` with `font-variant-numeric: tabular-nums` enforced on every balance, chain ID, block height, Gwei value, and timestamp.

### Icons, Charts & Interactive Diagrams
* **Icons:** `lucide-react` functional affordances only (theme toggle, search, copy, explorer links, shield/fuel controls).
* **Dynamic Gas Chart (`Recharts`):** Multi-series `AreaChart` displaying live Gwei fluctuations across Reactive Lasna (`5318007`), Base Sepolia (`84532`), and Unichain Sepolia (`1301`) with series toggles and 8-second auto-polling.
* **UI-Inside-Card Previews:** Each workflow card displays miniature contract fuel bars, 3-hop signal graphs, or proxy verification states directly inside the component.

---

## 3. Layout Architecture
* **Top Bar Contract (3 Zones, `gap-8`, Single-Line):**
  * **Zone 1 (Brand):** Single text element `Circuit Breaker` (`whitespace-nowrap shrink-0`), zero subtitle badges or status pills.
  * **Zone 2 (Navigation):** 5 concise text links (`Overview`, `Architecture`, `Console`, `Docs`, `API & FAQ`) with subtle underline hover states.
  * **Zone 3 (Action):** 1 primary CTA button (`Open Console` / `Jump to Console`).
* **Landing & Product Narrative Flow:**
  1. **Overview Hero (2-column `items-stretch` split):** Crisp headline + concrete value prop + primary CTA on left; `16:9` relay vault visual on right; full-width 4-column live network strip directly below.
  2. **How It Works:** 3-step sequential pipeline (Origin Monitor → Reactive Omni `react()` → Destination Callback) paired with the Auto-Fuel and Circuit Breaker studio visuals.
  3. **Features Bento Grid:** Asymmetric `col-span-2` + `col-span-1` layout using hairline borders and whitespace rather than nested boxes.
  4. **Interactive Control Plane (Console):** Compact workspace toolbar (Search, Status Filter, Wallet Connect, Add Guard), Live Balance Checker, Monitored Guards Table, and 3-Hop Trace Inspector.
  5. **Architecture, Docs & Getting Started, API Reference & FAQ:** Clean editorial sections with copyable code blocks, interactive endpoint cards, and accessible accordions.

---

## 4. Interaction Design
* **Latency Budget:** All hover transitions, tab switches, and button presses settle in `120ms–180ms` (`cubic-bezier(0.16, 1, 0.3, 1)`).
* **Compositor-Only Motion:** Animate exclusively `transform` and `opacity` (never layout properties like `width`/`height`). Respect `prefers-reduced-motion`.
* **Immediate Content Availability:** Critical controls and telemetry are rendered immediately in the DOM with zero blocking scroll-reveal delays.

---

## 5. Component Design
* **Cards:** Flat white surfaces with `1px solid #E2E8F0`, `rounded-xl` (`12px`), `24px` outer padding. Zero thick left accent borders (`border-l-4` banned).
* **Metadata:** Unboxed text separated by typographic middots (`·`) — zero pill badge sandwiches.
* **Tables:** High-density `44px` rows, left-aligned text/addresses, right-aligned numeric balances (`tabular-nums`), subtle `#F8FAFC` row hover.
* **Buttons & Forms:** Horizontal padding `2x` vertical (`px-4 py-2`), visible `focus-visible:ring-2 focus-visible:ring-blue-700`, explicit inline validation errors.

---

## 6. Loading, Empty, Error & Success States
* **Loading Skeletons:** Geometry-matched pulse bars (`h-10`) inside table rows and network status strips while RPC probes run.
* **Empty States:** Clear message explaining why no guards match a filter or exist yet, paired with a single primary reset or `Register Guard` action.
* **Error States:** Inline alert banner paired with a semantic icon, human-readable RPC error cause, and one-click `Retry` button.
* **Success Feedback:** Non-blocking inline toast / confirmation banner showing copied status or newly generated 3-hop trace ID.

---

## 7. Mobile Experience (`< 768px`)
* **Top Navigation:** Collapses cleanly into a `< 15%` viewport height header with a `44px × 44px` accessible slide-over menu trigger.
* **Tables → Stacked Telemetry Cards:** On mobile viewports, dense data tables reflow into structured key-value cards with truncated middle-ellipsized addresses (`0x8888...8888`) and full-width touch targets (`>= 44px`).
* **Code & Calldata Blocks:** Constrained `max-w-full overflow-x-auto` containers prevent horizontal page overflow.
