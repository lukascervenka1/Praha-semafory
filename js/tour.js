// Help: shows the parts of the page one after another, each with a sentence or two.
const STEPS = [
  ["#clock", "Čas a situace", "Vlevo nahoře vidíte hodinu, kterou právě sledujete. V nabídce pod ní si místo běžného dne vyberete mimořádnou situaci, třeba porouchané auto nebo sanitku."],
  ["#numbers", "Tři čísla, na kterých záleží", "Kolik tudy projede aut, o kolik se kvůli čekání zdrží průměrný člověk a jak dlouho čeká chodec na zelenou. Čím kratší čas, tím lépe."],
  ["#who", "Kdo řídí semafory", "Tady to hlavní: přepněte, kdo semafory ovládá. Auta, tramvaje i chodci zůstanou stejní, takže rozdíl je jen v řízení. „Vedle sebe“ ukáže dvě řízení najednou."],
  ["#look", "Odkud se díváte", "Film vás provede celým dnem. Můžete se ale svézt v kabině tramvaje, stoupnout si na chodník jako chodec, nebo se po městě volně pohybovat. Obraz chytíte myší nebo prstem a táhnete, kolečkem nebo dvěma prsty přiblížíte."],
  ["#timeline", "Celý den", "Sloupce ukazují, kolik jede aut, čára, jak dlouho se lidé zdrží. Kliknutím přeskočíte na jinou hodinu."],
  ["#why-toggle", "Proč se rozsvítila zelená", "U každé křižovatky zjistíte, proč se semafor zrovna přepnul a kolik lidí v tu chvíli čekalo."],
  ["#results-open", "Jak to dopadlo", "Přehledný výsledek: které řízení je nejlepší a kdo na něm prodělá."],
];

export class Tour {
  constructor(root, drawer) {
    this.root = root; this.drawer = drawer; this.at = 0; this.steps = STEPS;
    root.innerHTML = '<div class="spot"></div><div class="card" role="dialog" aria-modal="true" aria-labelledby="tour-title"><p class="count"></p><h2 id="tour-title" tabindex="-1"></h2><p class="text"></p><div class="row"><button class="skip">Zavřít</button><button class="back">Zpět</button><button class="next">Dál</button></div></div>';
    root.querySelector(".next").onclick = () => (this.at + 1 < this.steps.length ? this.show(this.at + 1) : this.close());
    root.querySelector(".back").onclick = () => this.show(this.at - 1);
    root.querySelector(".skip").onclick = () => this.close();
    root.addEventListener("keydown", (e) => { if (e.key === "Escape") this.close(); if (e.key === "ArrowRight") root.querySelector(".next").click(); if (e.key === "ArrowLeft" && this.at) this.show(this.at - 1); });
    addEventListener("resize", () => { if (!root.hidden) this.show(this.at); });
  }

  open(done) {
    this.steps = STEPS.filter(([where]) => !document.querySelector(where).hidden); // the wider area has no results yet
    this.done = done; this.root.hidden = false; this.show(0);
  }
  close() { this.root.hidden = true; this.drawer.open(false); this.done?.(); }

  show(i) {
    this.at = i;
    const [where, title, words] = this.steps[i], q = (s) => this.root.querySelector(s), target = document.querySelector(where);
    const text = where === "#clock" && document.getElementById("situation").hidden ? "Vlevo nahoře vidíte hodinu, kterou právě sledujete, a kdo řídí semafory." : words;
    this.drawer.open(Boolean(target.closest("#drawer")));
    target.scrollIntoView({ block: "nearest", inline: "center" });
    const r = target.getBoundingClientRect(), spot = q(".spot"), card = q(".card"), pad = 8;
    Object.assign(spot.style, { left: `${r.left - pad}px`, top: `${r.top - pad}px`, width: `${r.width + 2 * pad}px`, height: `${r.height + 2 * pad}px` });
    q(".count").textContent = `${i + 1} z ${this.steps.length}`; q("h2").textContent = title; q(".text").textContent = text;
    q(".back").hidden = i === 0; q(".next").textContent = i + 1 < this.steps.length ? "Dál" : "Hotovo"; q(".skip").hidden = i + 1 === this.steps.length;
    const w = card.offsetWidth, h = card.offsetHeight, below = r.top + r.height / 2 < innerHeight / 2;
    card.style.left = `${Math.max(12, Math.min(innerWidth - w - 12, r.left + r.width / 2 - w / 2))}px`;
    card.style.top = `${Math.max(12, Math.min(innerHeight - h - 12, below ? r.bottom + 22 : r.top - h - 22))}px`;
    q("h2").focus({ preventScroll: true });
  }
}
