// The sheet with the results: who is the best, who paid for it, and how pedestrians did.
import { CONTROLLERS, GUARDS, ORDER, PAYERS, change, many, minutes, percent } from "./words.js";

const SAME = 0.05; // an interval inside ±5 % of the plan is called the same, a wider one uncertain
const PAYER_OF = { tram_mean: "tram", side_mean: "side", ped_mean: "ped" }; // a guard and the group whose interval tells if it is proven
const cs = (x, d = 0) => (x == null ? "–" : x.toLocaleString("cs-CZ", { maximumFractionDigits: d, minimumFractionDigits: d }));

const proven = (d) => d && !d.one_run && (d.lo > 0 || d.hi < 0); // `one_run`: without one of the runs the difference is gone
const tight = (d, ref) => d && ref > 0 && Math.max(Math.abs(d.lo), Math.abs(d.hi)) / ref <= SAME;
const enough = (c) => c?.diff && c.verdict !== "málo platných běhů";

function word(c) {
  if (!enough(c)) return ["nejde určit", "unsure"];
  if (c.won) return ["lepší", "good"];
  if (proven(c.diff)) return c.diff.mean > 0 ? ["horší", "bad"] : ["rychlejší, ale nefér", "unsure"];
  return tight(c.diff, c.diff.mean / c.diff.rel || 0) || c.diff.mean === 0 ? ["stejné", "same"] : ["neprokázáno", "unsure"];
}

function headline(s) {
  const all = s.controllers, others = ORDER.filter((c) => c !== "C1" && all[c]);
  if (!others.some((c) => enough(all[c]))) return ["Tady se nedá říct, kdo je nejlepší.", "Síť se skoro ve všech opakováních zablokovala, ať řídil kdokoli."];
  const won = others.filter((c) => all[c].won).sort((a, b) => all[a].per_person - all[b].per_person);
  if (won.length) return [`Nejlepší je ${CONTROLLERS[won[0]].name}.`, `Proti pevnému plánu ušetří každému v průměru ${change(-all[won[0]].diff.mean).replace("+", "")}.`];
  const ai = all.C6, [w] = ai ? word(ai) : [""];
  const about = { "stejné": "Umělá inteligence čekání nezkrátila, vyšla stejně.", "horší": `AI je o ${percent(ai?.diff?.rel ?? 0, 1)} horší.`, "neprokázáno": "Rozdíl mezi AI a pevným plánem se neprokázal.", "nejde určit": "U AI je málo platných opakování." }[w] ?? "";
  const rest = others.filter((c) => c !== "C6" && enough(all[c]) && proven(all[c].diff)).map((c) => all[c].diff.rel);
  const times = rest.length ? ` U ostatních řízení je zdržení ${cs(1 + Math.min(...rest), 1)}× až ${cs(1 + Math.max(...rest), 1)}× delší než s plánem.` : "";
  return [w === "neprokázáno" || w === "nejde určit" ? "Pevný plán nikdo nepřekonal." : "Nejlépe vyšel pevný plán.", about + times];
}

function ranking(s) {
  const all = s.controllers, ids = ORDER.filter((c) => all[c]).sort((a, b) => (all[a].per_person ?? 1e9) - (all[b].per_person ?? 1e9) || ORDER.indexOf(a) - ORDER.indexOf(b));
  ids.sort((a, b) => (a === "C1" ? -1 : b === "C1" ? 1 : 0)); // the plan is what the others are measured by
  const most = Math.max(...ids.map((c) => all[c].per_person ?? 0));
  const row = (c) => {
    const x = all[c], d = x.diff, failed = (x.guards ?? []).filter((g) => !g.ok), [w, tone] = c === "C1" ? ["základ", "plan"] : word(x);
    const interval = enough(x) ? `<small>rozmezí ${change(d.lo)} až ${change(d.hi)}</small>` : "";
    const certain = (g) => { const p = x.payers?.find((y) => y.key === (PAYER_OF[g.name] ?? g.name)); return !p || proven(p); }, sure = failed.filter(certain).length;
    const fair = c === "C1" ? "" : !enough(x) ? "–" : failed.length === 0 ? "nikdo výrazně" : `<details><summary>${sure ? `${many(sure, "věc se zhoršila", "věci se zhoršily", "věcí se zhoršilo")} z ${x.guards.length} hlídaných` : "nikdo prokazatelně"}</summary><ul>${failed.map((g) => `<li>${GUARDS[g.name]}${certain(g) ? "" : " (může to být náhoda)"}</li>`).join("")}</ul></details>`;
    return `<tr><th scope="row"><b>${CONTROLLERS[c].name}</b><small>${CONTROLLERS[c].how}</small></th>
      <td class="bar"><span style="width:${((100 * (x.per_person ?? 0)) / most).toFixed(1)}%"></span><b>${minutes(x.per_person)}</b></td>
      <td class="num">${c === "C1" ? "" : enough(x) ? `${change(d.mean)}${interval}` : "–"}</td>
      <td><span class="tag ${tone}">${w}</span></td><td class="fair">${fair}</td></tr>`;
  };
  return `<table class="rank"><thead><tr><th scope="col">Kdo řídí semafory</th><th scope="col">O kolik se člověk zdrží</th><th scope="col">Rozdíl proti plánu</th><th scope="col">Výsledek</th><th scope="col">Kdo na to doplatil</th></tr></thead><tbody>${ids.map(row).join("")}</tbody></table>`;
}

function tone(p) { // how much a group gained or lost, relative to the plan
  if (!proven(p) || !p.ref) return "z";
  const r = p.mean / p.ref, a = Math.abs(r), step = a < 0.1 ? 1 : a < 0.5 ? 2 : a < 2 ? 3 : 4;
  return (r > 0 ? "w" : "b") + step;
}

function paid(s) {
  const all = s.controllers, ids = ORDER.filter((c) => c !== "C1" && enough(all[c]));
  if (!ids.length) return "";
  const of = (c, k) => all[c].payers.find((p) => p.key === k);
  const line = (k) => {
    const first = ids.map((c) => of(c, k)).find(Boolean);
    if (!first) return "";
    const cells = ids.map((c) => {
      const p = of(c, k);
      if (!p) return "<td>–</td>";
      const text = proven(p) ? change(p.mean) : tight(p, p.ref) || Math.abs(p.mean) < 1 ? "stejné" : "nejisté";
      return `<td class="${tone(p)}" title="${PAYERS[k]}, ${CONTROLLERS[c].name}: ${minutes(p.ref)} s pevným plánem, ${minutes(p.ref + p.mean)} teď. 95% interval rozdílu ${change(p.lo)} až ${change(p.hi)}">${text}</td>`;
    });
    return `<tr><th scope="row">${PAYERS[k]}</th><td class="num">${minutes(first.ref)}</td>${cells.join("")}</tr>`;
  };
  const groups = ["main", "side", "tram", "bus", "ped"], arms = Object.keys(PAYERS).filter((k) => k.startsWith("arm"));
  const say = [];
  if (all.C6 && enough(all.C6)) {
    const hit = groups.map((k) => of("C6", k)).filter((p) => p && proven(p) && Math.abs(p.mean) >= 0.5);
    say.push(hit.length ? `S AI se prokazatelně změnilo zdržení: ${hit.map((p) => `${PAYERS[p.key].toLowerCase()} ${change(p.mean)}`).join(", ")}.` : "S AI si nikdo prokazatelně nepohoršil ani nepolepšil.");
  }
  const worst = ids.filter((c) => c !== "C6").flatMap((c) => groups.map((k) => ({ c, p: of(c, k) }))).filter(({ p }) => p && proven(p) && p.mean > 0).sort((a, b) => b.p.mean - a.p.mean)[0];
  if (worst) say.push(`Nejvíc to odnesou ${PAYERS[worst.p.key].toLowerCase()} při řízení ${CONTROLLERS[worst.c].name}, zdrží se o ${change(worst.p.mean).replace("+", "")} déle.`);
  return `<section><h3>Kdo na tom prodělal</h3><p>${say.join(" ")}</p>
    <div class="wide"><table class="paid"><thead><tr><th scope="col">Průměrné zdržení</th><th scope="col">Pevný plán</th>${ids.map((c) => `<th scope="col">${CONTROLLERS[c].name}</th>`).join("")}</tr></thead>
    <tbody>${groups.map(line).join("")}<tr class="sub"><th colspan="${ids.length + 2}" scope="colgroup">Nejhůř postižení řidiči podle ulice, odkud přijeli (95. percentil)</th></tr>${arms.map(line).join("")}</tbody></table></div>
    <p class="key" aria-hidden="true"><span><i class="b3"></i><i class="b2"></i><i class="b1"></i> polepšil si</span><span><i class="z"></i> beze změny nebo nejisté</span><span><i class="w1"></i><i class="w2"></i><i class="w3"></i><i class="w4"></i> pohoršil si</span></p></section>`;
}

function walking(s) {
  const all = s.controllers, ids = ORDER.filter((c) => all[c]?.valid);
  if (!ids.length) return "";
  const rows = [
    ["Průměrné čekání u přechodu", (p) => minutes(p.ped)], ["5 % lidí čeká déle než", (p) => minutes(p.ped_p95)], ["Déle než minutu čeká", (p) => (p.ped_over60 == null ? "–" : percent(p.ped_over60))],
    ["Kolikrát se dostal těsně k autu, za hodinu", (p) => cs(p.conflicts)], ["Vešlo na červenou", (p) => (p.ped_red_share == null ? "–" : percent(p.ped_red_share, 1))], ["Nejvíc lidí na jednom čekacím místě", (p) => cs(p.crowd_max)],
  ];
  return `<section><h3>Jak to vidí chodec</h3><div class="wide"><table class="walk"><thead><tr><th></th>${ids.map((c) => `<th scope="col">${CONTROLLERS[c].name}</th>`).join("")}</tr></thead>
    <tbody>${rows.map(([name, f]) => `<tr><th scope="row">${name}</th>${ids.map((c) => `<td>${f(all[c].pedestrians)}</td>`).join("")}</tr>`).join("")}</tbody></table></div></section>`;
}

export class Results {
  constructor(root, data, onWatch) {
    Object.assign(this, { root, data, onWatch });
    const hours = data.scenarios.filter((s) => s.kind === "hour"), events = data.scenarios.filter((s) => s.kind === "event");
    root.innerHTML = `<header><h2 tabindex="-1" autofocus></h2><p class="lead"></p></header>
      <nav aria-label="Situace"><div class="group" role="radiogroup" aria-label="Část dne">${hours.map((s) => `<button role="radio" data-name="${s.name}">${s.title}</button>`).join("")}</div>
      <label class="pick"><span>Mimořádná situace</span><select><option value="">vybrat</option>${events.map((s) => `<option value="${s.name}">${s.title}</option>`).join("")}</select></label></nav>
      <p class="note"></p><div class="body"></div>
      <footer><button class="watch">Přehrát v mapě</button><button class="close">Zavřít</button></footer>`;
    root.querySelector("nav").onclick = (e) => { const n = e.target.dataset?.name; if (n) this.show(n); };
    root.querySelector("select").onchange = (e) => this.show(e.target.value || "midday");
    root.querySelector(".close").onclick = () => root.close();
    root.querySelector(".watch").onclick = () => { root.close(); onWatch(this.name); };
    root.addEventListener("click", (e) => { if (e.target === root) root.close(); });
  }

  open(name) { this.show(name); this.root.showModal(); this.root.scrollTop = 0; }

  show(name) {
    const s = this.data.scenarios.find((x) => x.name === name), q = (x) => this.root.querySelector(x);
    this.name = name;
    const [title, lead] = headline(s), n = s.controllers;
    q("h2").textContent = title; q(".lead").textContent = lead;
    q(".note").textContent = `${s.note}.`;
    for (const b of this.root.querySelectorAll("nav [role=radio]")) b.setAttribute("aria-checked", String(b.dataset.name === name));
    q("select").value = s.kind === "event" ? name : "";
    const runs = [...new Set(ORDER.filter((c) => n[c]).map((c) => n[c].seeds))], stuck = ORDER.filter((c) => n[c] && n[c].valid < n[c].seeds).map((c) => `${CONTROLLERS[c].name} ${n[c].seeds - n[c].valid} z ${n[c].seeds}`);
    q(".body").innerHTML = `<div class="wide">${ranking(s)}</div>${paid(s)}${walking(s)}
      <section class="small"><h3>Jak to číst</h3><p>Zdržení je čas navíc proti jízdě bez čekání, počítaný na osobu ve voze i pěšky. Každé řízení dostalo stejná auta a stejné chodce, ${runs.length === 1 ? `${runs[0]} opakování` : `pevný plán a AI ${Math.max(...runs)} opakování, ostatní ${Math.min(...runs)}`}. Pod rozdílem je rozmezí, ve kterém skutečný rozdíl s 95% jistotou leží. „Stejné“ znamená, že celý leží do 5 % od pevného plánu, „neprokázáno“, že rozdíl může být i nula.${Math.max(...runs) <= 5 ? " Pět opakování je málo, malé rozdíly u jednotlivých skupin tu mohou být náhoda." : ""}${ORDER.some((c) => n[c]?.diff?.one_run) ? " U některého řízení o rozdílu rozhodl jediný běh, ve kterém se provoz skoro zastavil. Takový rozdíl bereme jako neprokázaný." : ""}</p>
      <p>Hlídáme deset věcí, aby kratší průměr nezaplatil někdo jiný, třeba chodci nebo vedlejší ulice. Řízení vyhraje, jen když je prokazatelně rychlejší a žádnou z nich nezhorší.${stuck.length ? ` Síť se zablokovala: ${stuck.join(", ")}. Tato opakování se do průměrů nepočítají.` : ""}</p>
      <p>Jde o simulaci. Plány semaforů jsme si navrhli sami, nejsou to skutečné pražské. O tom, jak semafory řídí Praha dnes, to nic neříká.</p></section>`;
  }
}
