// Two small charts under each other over the 24 hours: how many cars, and how long people wait.
const NS = "http://www.w3.org/2000/svg";
const el = (name, attributes, parent) => { const e = document.createElementNS(NS, name); for (const [k, v] of Object.entries(attributes)) e.setAttribute(k, v); parent?.append(e); return e; };

export class Timeline {
  constructor(root, hours, onPick) {
    Object.assign(this, { root, hours, onPick, at: 0, active: [] });
    this.svg = el("svg", { "aria-hidden": "true" }, root);
    const pick = (e) => { const r = root.getBoundingClientRect(); onPick(Math.max(0, Math.min(23.999, ((e.clientX - r.left) / r.width) * 24))); };
    root.addEventListener("pointerdown", (e) => { root.setPointerCapture(e.pointerId); this.drag = true; pick(e); });
    root.addEventListener("pointermove", (e) => { if (this.drag) pick(e); });
    for (const n of ["pointerup", "pointercancel"]) root.addEventListener(n, () => { this.drag = false; });
    root.addEventListener("keydown", (e) => { const step = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]; if (step) { e.preventDefault(); onPick((Math.floor(this.at) + step + 24) % 24); } });
    new ResizeObserver(() => this.draw()).observe(root);
  }

  draw(active = this.active) {
    this.active = active;
    const { svg, hours } = this, w = this.root.clientWidth, h = this.root.clientHeight;
    svg.replaceChildren(); svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
    const slim = h < 60; // on a phone only the bars
    const mid = slim ? h - 12 : h * 0.52, room = Math.max(4, mid - (slim ? 6 : 20)), foot = h - 16, step = w / 24, base = Object.values(hours)[0] ?? {};
    const value = (c, i, k) => hours[c]?.[String(i).padStart(2, "0")]?.[k];
    const cars = Array.from({ length: 24 }, (_, i) => value(Object.keys(hours)[0], i, "veh_n") ?? 0), top = Math.max(1, ...cars);
    this.bars = cars.map((v, i) => el("rect", { x: i * step + 1, width: Math.max(1, step - 2), y: mid - 4 - (v / top) * room, height: (v / top) * room + 1, rx: 1.5, fill: "#8fa0b8" }, svg));
    if (!slim) el("text", { x: 0, y: 10 }, svg).textContent = "Kolik jede aut (klikněte na hodinu)";
    const all = active.flatMap((c) => Array.from({ length: 24 }, (_, i) => value(c.id, i, "per_person") ?? 0)), most = Math.max(1, ...all);
    for (const c of slim ? [] : active) {
      let path = "";
      for (let i = 0; i < 24; i++) { const v = value(c.id, i, "per_person"); if (v != null) path += `${path ? "L" : "M"}${((i + 0.5) * step).toFixed(1)} ${(foot - 2 - (v / most) * (foot - mid - 6)).toFixed(1)}`; }
      el("path", { d: path, fill: "none", stroke: c.color, "stroke-width": 2, "stroke-linejoin": "round" }, svg);
    }
    if (!slim) el("text", { x: 0, y: mid + 11 }, svg).textContent = "Jak dlouho se lidé zdrží";
    for (let i = 0; i <= 24; i += w < 600 ? 6 : 3) el("text", { x: Math.min(w, i * step), y: h - 2, "text-anchor": i === 0 ? "start" : i === 24 ? "end" : "middle" }, svg).textContent = `${i}:00`;
    this.head = el("line", { y1: 0, y2: foot, stroke: "#ffb224", "stroke-width": 2 }, svg);
    this.set(this.at);
    void base;
  }

  set(at) {
    this.at = at;
    if (!this.head) return;
    const x = (at / 24) * this.root.clientWidth;
    this.head.setAttribute("x1", x); this.head.setAttribute("x2", x);
    this.head.setAttribute("visibility", at < 0 ? "hidden" : "visible"); // an event belongs to no hour
    if (at < 0) { this.bars.forEach((b) => b.setAttribute("fill", "#8fa0b8")); return; }
    this.bars.forEach((b, i) => b.setAttribute("fill", i === Math.floor(at) ? "#f2efe6" : "#8fa0b8"));
    this.root.setAttribute("aria-valuenow", Math.floor(at));
    this.root.setAttribute("aria-valuetext", `${Math.floor(at)} hodin`);
  }
}
