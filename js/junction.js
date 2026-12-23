// The panel "why it switched": greens of one junction in the recorded window and the reason of each end.
import { CONTROLLERS, JUNCTIONS, base, because, many, phaseName, seenByAI } from "./words.js";

const NS = "http://www.w3.org/2000/svg";
const el = (name, attributes, parent) => { const e = document.createElementNS(NS, name); for (const [k, v] of Object.entries(attributes)) e.setAttribute(k, v); parent?.append(e); return e; };
const ROW = 26, TOP = 18;

export class JunctionPanel {
  constructor(root, onSeek, onPick) {
    Object.assign(this, { root, onSeek, onPick, junction: "J1", chosen: null, sets: [] });
    root.innerHTML = `<header><label><span>Proč semafor přepnul?</span><select>${Object.entries(JUNCTIONS).map(([j, n]) => `<option value="${j}">${n}</option>`).join("")}</select></label><button class="close" aria-label="Zavřít panel">×</button></header><div class="bands"></div>`;
    root.querySelector("select").onchange = (e) => this.pick(e.target.value);
    root.querySelector(".close").onclick = () => this.open(false);
  }

  get shown() { return !this.root.hidden; }
  open(on) { this.root.hidden = !on; document.body.classList.toggle("why-open", on); if (on) this.draw(); }
  pick(j) { this.junction = j; this.chosen = null; this.root.querySelector("select").value = j; this.open(true); this.onPick(j); }

  // sets: [[controller, recorded window], ...]
  set(sets) { this.sets = sets; this.chosen = null; if (this.shown) this.draw(); }

  draw() {
    const box = this.root.querySelector(".bands");
    box.replaceChildren();
    this.heads = [];
    for (const [c, d] of this.sets) {
      const section = document.createElement("section"), list = d.phases?.[this.junction];
      section.innerHTML = `<h3>${CONTROLLERS[c].name}</h3>`;
      box.append(section);
      if (!list) { section.append("K tomuto záznamu chybí fáze."); continue; }
      const rows = [...new Set(list.filter(([, p]) => p).map(([, p]) => base(p)))], w = Math.max(200, box.clientWidth), h = TOP + rows.length * ROW + 16;
      const svg = el("svg", { viewBox: `0 0 ${w} ${h}`, height: h, role: "group", "aria-label": `Zelené na křižovatce ${JUNCTIONS[this.junction]}` }, section), x = (t) => (t / d.seconds) * w;
      rows.forEach((p, i) => {
        el("rect", { x: 0, y: TOP + i * ROW + 14, width: w, height: 7, rx: 2, class: "red" }, svg);
        el("text", { x: 0, y: TOP + i * ROW + 10 }, svg).textContent = phaseName(p);
      });
      const greens = list.map(([t, p], i) => ({ t, p, end: list[i + 1]?.[0] ?? d.seconds })).filter((g) => g.p);
      for (const g of greens) {
        const mark = { x: x(g.t), y: TOP + rows.indexOf(base(g.p)) * ROW + 14, width: Math.max(2, x(g.end) - x(g.t)), height: 7, class: g.p === base(g.p) ? "green" : "green tail" };
        el("rect", mark, svg);
      }
      for (let m = 0; m * 60 <= d.seconds; m++) el("text", { x: Math.min(w, x(m * 60)), y: h - 2, class: "axis", "text-anchor": m === 0 ? "start" : m * 60 >= d.seconds ? "end" : "middle" }, svg).textContent = `${m} min`;
      const head = el("line", { y1: TOP - 6, y2: h - 15, class: "now" }, svg), said = document.createElement("div");
      said.className = "said"; said.setAttribute("aria-live", "polite");
      section.append(said);
      // the end of a green is what can be asked about; `*_tail` is still the same green
      const next = (t) => list.find(([at, p]) => at >= t && p)?.[1];
      const ends = d.why[this.junction].filter(([t, p]) => next(t) && base(next(t)) !== base(p)).map((w_) => ({ w: w_, from: this.#start(greens, w_) }));
      for (const e of ends) {
        const b = el("circle", { cx: x(e.w[0]), cy: TOP + rows.indexOf(base(e.w[1])) * ROW + 17.5, r: 6, class: "end", tabindex: 0, role: "button", "aria-label": `Konec zelené, ${phaseName(e.w[1])}` }, svg);
        const ask = () => { this.chosen = e.w[0]; this.onSeek(Math.max(0, e.w[0] - 3)); };
        b.onclick = (v) => { v.stopPropagation(); ask(); };
        b.onkeydown = (v) => { if (v.key === "Enter" || v.key === " ") { v.preventDefault(); v.stopPropagation(); ask(); } };
      }
      svg.onclick = (v) => { const r = svg.getBoundingClientRect(); this.chosen = null; this.onSeek(((v.clientX - r.left) / r.width) * d.seconds); };
      this.heads.push({ head, said, x, d, greens, ends, last: null, c });
    }
    this.at(this.t ?? 0);
  }

  #start(greens, [t, p]) { // where the whole green began, tails included
    let i = greens.findIndex((g) => g.end === t || (g.t < t && g.end >= t && g.p === p));
    if (i < 0) return null;
    while (i > 0 && base(greens[i - 1].p) === base(p)) i--;
    return greens[i].t;
  }

  at(t) {
    this.t = t;
    if (!this.shown) return;
    for (const k of this.heads ?? []) {
      k.head.setAttribute("x1", k.x(t)); k.head.setAttribute("x2", k.x(t));
      const e = k.ends.filter((q) => q.w[0] <= (this.chosen === null ? t : Math.max(t, this.chosen))).at(-1), key = e ? e.w[0] : -1;
      if (key === k.last) continue;
      k.last = key;
      if (!e) { k.said.innerHTML = "<p>V záznamu zatím nepřeplo.</p>"; continue; }
      const [at, phase, reason, cars, people] = e.w, length = e.from > 0 ? ` po ${many(at - e.from, "sekundě", "sekundách", "sekundách")}` : "";
      const waited = cars || people ? `Na jinou zelenou v tu chvíli čekalo ${[cars ? many(cars, "auto", "auta", "aut") : "", people ? many(people, "chodec", "chodci", "chodců") : ""].filter(Boolean).join(" a ")}.` : "Jinde nikdo nečekal.";
      const seen = reason[0] === "later" || reason[0] === "earlier" ? `<details><summary>Co AI viděla</summary><table>${seenByAI(reason[1]).map(([n, v]) => `<tr><th scope="row">${n}</th><td>${v}</td></tr>`).join("")}</table></details>` : "";
      k.said.innerHTML = `<p><b>${phaseName(phase)}: zelená skončila${length}.</b> ${because(reason)} ${waited}</p>${seen}`;
      for (const [i, c] of [...k.said.parentElement.querySelectorAll(".end")].entries()) c.classList.toggle("on", k.ends[i] === e);
    }
  }
}
