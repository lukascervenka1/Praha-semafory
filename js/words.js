// Everything the page says about controllers, groups of people, phases and reasons.
export const CONTROLLERS = {
  C1: { name: "Pevný plán", long: "Semafory řídí pevný plán", color: "#dfe4ec", how: "Zelená se střídá podle hodin, stále stejně. Sousední křižovatky na sebe navazují." },
  C6: { name: "AI", long: "Semafory řídí umělá inteligence", color: "#ffb224", ai: true, how: "Vychází z pevného plánu, ale podle provozu smí zelenou o pár sekund prodloužit nebo zkrátit.",
    wide: "Při učení nenašla nic lepšího než pevný plán, proto do něj nezasahuje a auta jedou stejně." },
  C2: { name: "Senzory", long: "Semafory řídí senzory v silnici", color: "#6fd6c0", how: "Zelená trvá, dokud přijíždějí auta. Každá křižovatka rozhoduje sama za sebe." },
  C3: { name: "Nejdelší fronta", long: "Zelenou má nejdelší fronta", color: "#e58ab4", how: "Zelenou dostane směr s nejdelší frontou. Každá křižovatka rozhoduje sama za sebe." },
  C4: { name: "Vyrovnávání", long: "Semafory vyrovnávají fronty", color: "#7fc4ff", how: "Zelenou dostane směr, kde je hodně aut před křižovatkou a málo za ní. Odborně „max pressure“." },
};
export const ORDER = ["C1", "C6", "C2", "C3", "C4"];

export const pad = (n) => String(n).padStart(2, "0");
export const clock = (s) => `${Math.floor(Math.round(s) / 60)}:${pad(Math.round(s) % 60)}`;
export const minutes = (s) => (s == null ? "–" : `${clock(s)} min`);
export const change = (s) => { const a = Math.round(Math.abs(s)), sign = a === 0 ? "" : s > 0 ? "+" : "−"; return a < 60 ? `${sign}${a} s` : `${sign}${clock(a)} min`; };
export const percent = (x, digits = 0) => `${(100 * x).toLocaleString("cs-CZ", { maximumFractionDigits: digits })} %`;
export const many = (n, one, few, more) => `${n} ${n === 1 ? one : n > 1 && n < 5 ? few : more}`;

export const PAYERS = {
  main: "Auta na hlavním tahu", side: "Auta z vedlejších ulic", tram: "Tramvaje", bus: "Autobusy", ped: "Chodci",
  "arm_p95:mezibranska": "Mezibranská", "arm_p95:legerova": "Legerova", "arm_p95:anglicka": "Anglická", "arm_p95:jecna": "Ječná",
};
export const GUARDS = {
  valid_runs: "ulice se častěji úplně ucpaly", side_mean: "vedlejší ulice čekají o víc než 15 % déle", ped_mean: "chodci čekají o víc než 10 % déle",
  ped_p95: "nejdéle čekající chodci si pohoršili o víc než 10 %", conflicts: "auta a chodci se častěji dostali těsně k sobě", tram_mean: "tramvaje se zdrží déle",
  "arm_p95:mezibranska": "Mezibranská: nejhorší zdržení o víc než 15 % delší", "arm_p95:legerova": "Legerova: nejhorší zdržení o víc než 15 % delší",
  "arm_p95:anglicka": "Anglická: nejhorší zdržení o víc než 15 % delší", "arm_p95:jecna": "Ječná: nejhorší zdržení o víc než 15 % delší",
};

export const JUNCTIONS = {
  J1: "Sokolská × Ječná", J2: "Legerova × I. P. Pavlova", J3: "Sokolská × Žitná", J4: "Legerova × Anglická", J5: "Legerova × Rumunská", J6: "Žitná × V Tůních", J7: "Ječná, zastávka Štěpánská",
  J8: "Ječná × Štěpánská × Lípová", J9: "Žitná × Štěpánská", J10: "Sokolská × Wenzigova", J11: "Legerova × Wenzigova", J12: "Mezibranská u Národního muzea", J13: "Legerova × Vinohradská",
};
const PHASES = {
  sokolska: "Sokolská", jecna: "Ječná", tram_ped: "Tramvaje a chodci", legerova: "Legerova", pavlova: "Auta z náměstí", mezibranska: "Mezibranská",
  zitna: "Žitná", ped: "Chodci", anglicka: "Anglická", rumunska: "Rumunská", tunich: "V Tůních", stepanska: "Štěpánská", lipova: "Lípová", wenzigova: "Wenzigova", vinohradska: "Vinohradská",
};
// `*_tail`: the same green goes on, but a part of the crossings is already red
export const base = (phase) => phase.replace(/_tail$/, "");
export const phaseName = (phase) => PHASES[base(phase)] ?? phase;

export function because([code, a, b]) {
  switch (code) {
    case "plan": return "Přišel na to čas podle pevného plánu.";
    case "safety": return "Vynutila to bezpečnostní pojistka: zelená trvala nejdéle, jak smí, nebo někdo čekal příliš dlouho.";
    case "tram": return "Zelená skončila dřív kvůli tramvaji.";
    case "tram_held": return "Zelená se protáhla kvůli tramvaji.";
    case "gap": return `Mezi auty vznikla mezera ${a} s, zelená už nebyla potřeba.`;
    case "max": return `Zelená trvala ${a} s, déle ji toto řízení nedrží.`;
    case "pressure": return `Jinde byl větší tlak aut: ${b.toLocaleString("cs-CZ")} proti ${a.toLocaleString("cs-CZ")}.`;
    case "outage": return "Senzory nefungují, řídí záložní pevný plán.";
    case "later": return a.tram ? "AI zelenou prodloužila, protože jela tramvaj." : "AI zelenou prodloužila, protože auta ještě jela.";
    case "earlier": return a.next_tram ? "AI přepnula dřív, protože čekala tramvaj." : a.next_people > 0.2 ? "AI přepnula dřív, protože čekali chodci." : "AI přepnula dřív, protože směr byl prázdný.";
    default: return "";
  }
}
// the same in a few words, for a label in the picture
export function shortly([code, a]) {
  if (code === "later") return a.tram ? "Delší zelená: jede tramvaj" : "Delší zelená: auta ještě jedou";
  return a.next_tram ? "Dřív přepnuto: čeká tramvaj" : a.next_people > 0.2 ? "Dřív přepnuto: čekají chodci" : "Dřív přepnuto: směr je prázdný";
}
// what the AI looked at; the scales are those of controllers/shift.py
export const seenByAI = (s) => [
  ["Jedoucí auta v zelené, na pruh", (10 * s.moving).toLocaleString("cs-CZ", { maximumFractionDigits: 1 })],
  ["Stojící auta v zelené, na pruh", (10 * s.queued).toLocaleString("cs-CZ", { maximumFractionDigits: 1 })],
  ["Tramvaj v zelené", s.tram ? "ano" : "ne"],
  ["Auta před další zelenou, na pruh", (10 * s.next_cars).toLocaleString("cs-CZ", { maximumFractionDigits: 1 })],
  ["Tramvaj čeká na další zelenou", s.next_tram ? "ano" : "ne"],
  ["Chodci čekající na další zelenou", Math.round(20 * s.next_people)],
  ["Nejdelší čekání na další zelenou", `${Math.round(120 * s.next_wait)} s`],
];
