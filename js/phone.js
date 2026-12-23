// On a phone the map comes first: numbers, the choice of controller and the rest wait in a drawer.
export const PHONE = matchMedia("(max-width: 760px), (max-height: 500px) and (pointer: coarse)");
const PARTS = ["#numbers", "#who", "#mode-how", "#situation", "#situation-note", "#results-open", "#effects", "#why-toggle", "#names", "#help"];

export class Drawer {
  constructor() {
    const $ = (id) => document.getElementById(id);
    Object.assign(this, { root: $("drawer"), inside: $("drawer-in"), button: $("drawer-open"), places: [] });
    this.button.onclick = () => this.open(this.root.hidden);
    $("drawer-shade").onclick = $("drawer-close").onclick = () => this.open(false);
    this.root.addEventListener("keydown", (e) => { if (e.key === "Escape") this.open(false); });
    // these lead somewhere else
    this.inside.addEventListener("click", (e) => { if (e.target.closest("#results-open, #why-toggle, #help")) this.open(false); });
    this.inside.addEventListener("change", (e) => { if (e.target.id === "situation") this.open(false); });
    PHONE.addEventListener("change", () => this.arrange());
    this.arrange();
  }

  /** the same buttons serve both layouts, only their place differs */
  arrange() {
    if (PHONE.matches && !this.places.length) {
      for (const q of PARTS) {
        const e = document.querySelector(q), mark = document.createComment(q);
        e.replaceWith(mark); this.inside.append(e); this.places.push([mark, e]);
      }
    } else if (!PHONE.matches) {
      this.open(false);
      for (const [mark, e] of this.places) mark.replaceWith(e);
      this.places = [];
    }
  }

  open(on) {
    if (this.root.hidden !== on) return;
    this.root.hidden = !on; this.button.setAttribute("aria-expanded", String(on)); document.body.classList.toggle("drawer", on);
    if (on) document.getElementById("drawer-close").focus({ preventScroll: true }); else if (this.root.contains(document.activeElement)) this.button.focus({ preventScroll: true });
  }
}
