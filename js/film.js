// The cut of the day: one shot per hour. Metres east and north of I. P. Pavlova.
import * as THREE from "three";
import { AREA } from "./data.js";
import { surface } from "./ground.js";

const P = [57, 31];
// [seconds of film, kind, ...]; orbit: [centre], from [azimuth, elevation, distance], to [...]; follow: tram
// azimuth in degrees: where the camera stands seen from the centre, 0 = east, 90 = north
const FIRST = [
  [5.0, "orbit", P, 4, [256, 27, 250], [240, 20, 165]], // midnight, the whole crossing
  [3.4, "orbit", [101, 0], 3, [267, 11, 130], [268, 10, 100]], // up empty Legerova
  [3.4, "orbit", [18, 20], 3, [88, 13, 120], [89, 11, 92]], // down Sokolska
  [3.4, "orbit", [70, 235], 3, [262, 26, 190], [250, 23, 160]], // Zitna and the way to the museum
  [3.6, "orbit", P, 3, [184, 12, 125], [176, 13, 100]], // first trams
  [4.8, "orbit", [80, 40], 5, [186, 9, 260], [180, 11, 190]], // dawn behind the roofs
  [6.5, "follow", -17, 2.5, -4.2], // in front of a tram, from the pavement
  [8.0, "orbit", P, 4, [300, 30, 190], [262, 24, 125]], // morning peak
  [7.0, "orbit", [18, 40], 1.5, [88.5, 9, 88], [90, 5.5, 58]], // the closed lane of Sokolska, along the barriers
  [6.0, "orbit", [8, 56], 7.5, [331, -6.6, 46], [327, -6.4, 41]], // Sokolska x Jecna from the street, as in the client's photograph
  [6.0, "orbit", [120, 38.5], 5.4, [186, -1.9, 52], [184, -2.1, 44]], // along Jugoslavska to St Ludmila, the other photograph
  [4.8, "orbit", P, 1.5, [20, 13, 62], [55, 14, 56]], // people at the crossings
  [5.5, "orbit", P, 0, [270, 74, 330], [292, 60, 210]], // noon from above
  [5.6, "follow", -15, 2.4, -3.8],
  [5.0, "orbit", [114, 214], 3, [266, 17, 150], [269, 13, 95]],
  [6.5, "orbit", [106, -100], 3, [268, 26, 190], [270, 15, 110]],
  [8.0, "orbit", P, 4, [120, 28, 200], [82, 21, 130]], // afternoon peak
  [8.0, "orbit", [18, 0], 2, [90, 17, 170], [89, 10, 88]], // in the queue on Sokolska
  [7.0, "orbit", [70, 38], 14, [357, 6, 240], [359, 5, 200]], // the sun sets into Jecna
  [6.0, "follow", -18, 2.6, -4.4],
  [6.0, "follow", -15, 1.7, -3.8], // a tram in the rain
  [6.5, "orbit", [16, 48], 2.2, [84, 2.6, 62], [92, 1.6, 44]], // red lamps in the puddles of Sokolska
  [4.5, "orbit", [70, 200], 5, [250, 30, 230], [262, 25, 180]],
  [6.0, "orbit", P, 8, [262, 20, 200], [250, 31, 470]], // farewell
];
// the wider area: the bridge, the museum, both streets from end to end
const BRIDGE = [105, -1010], MUSEUM = [135.4, 440.4];
const WIDE = {
  1: [4.4, "orbit", [105, -790], 3, [268, 7, 150], [269, 6, 95]], // from the empty bridge into Legerova
  5: [6.5, "orbit", BRIDGE, -6, [205, 5, 330], [188, 8, 215]], // the sun rises behind the bridge
  12: [7.0, "orbit", [85, -330], 0, [268, 62, 1250], [276, 50, 820]], // the whole of it at noon
  15: [7.0, "orbit", [105, -900], 2, [266, 5, 150], [262, 13, 240]], // cars on the bridge
  14: [6.5, "orbit", BRIDGE, -14, [330, 9, 330], [312, 6, 240]], // the bridge above the houses
  17: [8.5, "orbit", MUSEUM, 19, [96, 7, 128], [124, 3, 96]], // low sun on the front of the museum
  21: [5.5, "orbit", BRIDGE, -10, [338, 8, 330], [322, 11, 280]], // and its lights
  22: [8.5, "orbit", MUSEUM, 21, [139, 2, 112], [131, 6, 92]], // floodlights on the museum
  23: [7.5, "orbit", P, 8, [262, 20, 220], [256, 33, 1150]], // farewell
};
export const SHOTS = FIRST.map((s, i) => (AREA && WIDE[i]) || s).map(([seconds, kind, ...rest]) => kind === "follow"
  ? { seconds, kind, back: rest[0], up: rest[1], side: rest[2] ?? 0 } // back < 0: ahead of the tram, looking at it
  : { seconds, kind, centre: rest[0], z: rest[1], from: rest[2], to: rest[3] });

// weather and exposure of the film, by hours: a wet evening, long exposures at night
export const RAINY = new Set(AREA ? [20, 21, 22] : [20, 21]), TRAILS = new Set(AREA ? [0, 1, 23] : [0, 1, 22, 23]);

// one sentence for the shots that need it; numbers come from the simulation of that hour
const FIRST_WORDS = {
  0: (n) => `Půlnoc na I. P. Pavlova. Za hodinu tudy projede ${n.cars} aut.`,
  2: () => "V noci se nečeká na auta, ale na zelenou.",
  5: () => "Město se probouzí, vyjíždějí tramvaje a z metra přicházejí lidé.",
  6: () => "Tramvaje jezdí podle skutečného jízdního řádu.",
  7: (n) => (n.delay ? `Ranní špička: ${n.cars} aut za hodinu a každý se zdrží průměrně ${n.delay}.` : `Ranní špička: ${n.cars} aut za hodinu. Ulice se ucpaly.`),
  8: () => "Na Sokolské je zavřený jeden pruh. Auta se musí vejít do tří.",
  10: () => "Pohled Jugoslávskou. Na konci stojí kostel svaté Ludmily.",
  11: (n) => (n.ped ? `Chodec tu na zelenou čeká průměrně ${n.ped}.` : null),
  12: () => "Poledne shora. Sokolskou se jede na jih, Legerovou na sever.",
  15: () => "Odpoledne aut přibývá a fronty se prodlužují.",
  16: (n) => (n.delay ? `Odpolední špička. Zdržení na člověka: ${n.delay}.` : "Odpolední špička. Ulice se ucpaly."),
  18: () => "Slunce zapadá nad Ječnou.",
  20: (n) => (n.delay ? `Večer se ulice uvolní, zdržení klesne na ${n.delay}.` : null),
  21: () => "Déšť je jen pro oko, na výpočet nemá vliv.",
  22: () => "Dlaždice, okna i auta jsou dokreslené. Provoz je spočítaný.",
  23: () => "To byl jeden den. Teď zkuste semafory předat umělé inteligenci.",
};

const WIDE_WORDS = {
  5: () => "Svítá nad Nuselským mostem.",
  12: () => "Celý model shora: od Nuselského mostu až k muzeu.",
  15: () => "Nuselský most přivádí auta do Legerovy a odvádí je ze Sokolské.",
  17: () => "Národní muzeum. Kolem něj přijíždějí auta od severu.",
  21: () => "Domy, okna i déšť jsou dokreslené. Provoz je spočítaný.",
  22: () => "Muzeum večer. Model je postavený podle map a fotografií.",
};
export const SUBTITLES = AREA ? { ...FIRST_WORDS, ...WIDE_WORDS } : FIRST_WORDS;

export const LENGTH = SHOTS.reduce((s, x) => s + x.seconds, 0);
export const STARTS = SHOTS.map((_, i) => SHOTS.slice(0, i).reduce((s, x) => s + x.seconds, 0));

const ease = (k) => k + 0.35 * (THREE.MathUtils.smootherstep(k, 0, 1) - k);
const rad = THREE.MathUtils.degToRad;

export function place(shot, k, position, target) {
  const e = ease(THREE.MathUtils.clamp(k, 0, 1)), [az, el, dist] = shot.from.map((v, i) => v + (shot.to[i] - v) * e);
  target.set(shot.centre[0], shot.z + surface(...shot.centre), -shot.centre[1]);
  position.set(Math.cos(rad(az)) * Math.cos(rad(el)), Math.sin(rad(el)), -Math.sin(rad(az)) * Math.cos(rad(el))).multiplyScalar(dist).add(target);
}
