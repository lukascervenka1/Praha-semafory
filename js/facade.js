// Facades drawn by the shader from the description every house brings along (tools/city/houses.py):
// spacing and size of windows, heads and hoods by storey, brick, joints of ashlar, kind of ground floor.
export const FACADE = {
  textures: ["plaster_n", "stains_c"],
  vertexHead: `attribute vec4 aWall; attribute vec2 aFloors; attribute vec4 aLook; attribute vec4 aGrid; attribute vec4 aTone; attribute float aLift;
    varying vec4 vWall; varying float vUp; flat varying vec2 vFloors; flat varying vec4 vLook; flat varying vec4 vGrid; flat varying vec4 vTone;`,
  vertex: "vWall = aWall; vFloors = aFloors; vLook = aLook; vGrid = aGrid; vTone = aTone; vUp = position.y - aLift;",
  fragmentHead: `
    varying vec4 vWall; varying float vUp; flat varying vec2 vFloors; flat varying vec4 vLook; flat varying vec4 vGrid; flat varying vec4 vTone;
    vec3 inside = vec3(0.0), reflected = vec3(0.0); float smooth_ = 0.0;
    float box2(vec2 p, vec2 lo, vec2 hi, vec2 w) {
      vec2 a = smoothstep(lo - w, lo + w, p) * (1.0 - smoothstep(hi - w, hi + w, p)); return a.x * a.y; }
    float open2(vec2 p, vec2 lo, vec2 hi, vec2 w, float arch) { // an opening, with a round head
      float r = (hi.x - lo.x) * 0.5; vec2 c = vec2((lo.x + hi.x) * 0.5, hi.y - r); float b = box2(p, lo, hi, w);
      return arch > 0.5 && p.y > c.y ? b * (1.0 - smoothstep(r - w.x, r + w.x, length(p - c))) : b; }
    float line_(float x, float half_, float w) { return smoothstep(half_ + w, half_, abs(x)); }
    vec3 calm_(vec3 c) { return mix(vec3(dot(c, vec3(0.3, 0.6, 0.1))), c, 0.68); } // plaster in the sun is paler than its paint chart
    float has(float mask, float fl) { return float((int(mask + 0.5) >> int(fl + 0.5)) & 1); }
    vec3 tone(float packed_) { float v = floor(packed_ + 0.5); vec3 c = vec3(floor(v / 65536.0), mod(floor(v / 256.0), 256.0), mod(v, 256.0)) / 255.0; return calm_(pow(c, vec3(2.2))); }`,
  color: `
    vec3 N = normalize(cross(dFdx(vWP), dFdy(vWP))); if (dot(N, cameraPosition - vWP) < 0.0) N = -N;
    vec3 U = vec3(0.0, 1.0, 0.0), T = normalize(cross(U, N)), V = normalize(vWP - cameraPosition);
    float u = vWall.x, len = vWall.y, eave = vWall.z, seed = vWall.w, floors = vFloors.x;
    vec2 wall = vec2(u + seed * 31.0, vUp);
    float px = max(fwidth(u), fwidth(vUp));               // metres per pixel
    float near_ = 1.0 - smoothstep(0.02, 0.10, px);        // small detail only where it can be seen
    float relief = 0.0, glassy = 0.0, frame = 0.0, lamp = 0.0;
    vec3 base = calm_(diffuseColor.rgb);
    vec3 sun = vec3(dot(sunDir, T), sunDir.y, dot(sunDir, N)); // the sun as the wall sees it
    float slant = sun.z > 0.02 ? sun.y / sun.z : 0.0;

    if (floors > 0.5) {
      float flags = floor(vTone.w + 0.5), groundKind = mod(flags, 8.0), rusticTo = mod(floor(flags / 8.0), 16.0), dark_ = mod(floor(flags / 128.0), 2.0), tiled = mod(floor(flags / 256.0), 2.0), kind = floor(vGrid.w + 0.5);
      bool historic = kind < 0.5, modern = kind > 0.5 && kind < 1.5, glazed = kind > 2.5;
      vec3 groundTone = tone(vTone.x), trim = tone(vTone.y), panelTone = tone(vTone.z);
      float ground = 4.2, h = max(2.8, (eave - ground) / max(1.0, floors - 1.0));
      float n = max(1.0, floor(len / vGrid.x + 0.35)), bay = len / n, cu = u / bay, col = floor(cu);
      bool low = vUp < ground;
      float fl = low ? 0.0 : floor((vUp - ground) / h) + 1.0, high = low ? ground : h, top_ = step(floors - 1.5, fl);
      vec2 p = vec2((fract(cu) - 0.5) * bay, low ? vUp : (vUp - ground) - (fl - 1.0) * h); // metres in the bay
      vec2 w = vec2(px * 0.75);
      float r = hash3(vec3(col + 7.0, fl + 3.0, floor(seed * 4096.0))), r2 = fract(r * 57.0), r3 = fract(r * 97.0);
      float shop = 0.0, arch = has(vLook.x, fl), arcade = 0.0, door = 0.0;
      // the opening
      float hw = min(vGrid.y * 0.5, bay * 0.5 - 0.22), tall = min(vGrid.z, high - 1.30);
      vec2 lo = vec2(-hw, max(0.52, high - 0.80 - tall)), hi = vec2(hw, high - 0.80); // room for the hood
      if (!historic) { lo.y = 0.92; hi.y = min(high - 0.35, 0.92 + tall); }
      if (glazed) { lo = vec2(-bay * 0.5 + 0.035, 0.95); hi = vec2(bay * 0.5 - 0.035, high - 0.06); }
      if (low) {
        float doorAt = floor(n * (0.2 + 0.6 * fract(seed * 91.0)));
        door = len > 7.5 && abs(col - doorAt) < 0.1 && groundKind != 2.0 ? 1.0 : 0.0;
        if (groundKind < 0.5) { lo = vec2(-min(hw, 0.62), 1.25); hi = vec2(min(hw, 0.62), 3.25); }
        else if (groundKind < 1.5) { shop = 1.0; lo = vec2(-bay * 0.5 + 0.24, 0.32); hi = vec2(bay * 0.5 - 0.24, 3.0); }
        else if (groundKind < 2.5) { arcade = 1.0; shop = 1.0; lo = vec2(-bay * 0.5 + 0.36, 0.0); hi = vec2(bay * 0.5 - 0.36, 3.45); }
        else if (groundKind < 3.5) { shop = 1.0; arch = 1.0; float q_ = min(bay * 0.5 - 0.42, 1.25); lo = vec2(-q_, 0.30); hi = vec2(q_, 3.55); }
        else { lo = vec2(-0.45, 2.05); hi = vec2(0.45, 2.95); }
        if (door > 0.5) { float q_ = min(0.80, bay * 0.5 - 0.3); lo = vec2(-q_, 0.0); hi = vec2(q_, 3.05); shop = 0.0; arch = max(arch, step(0.6, fract(seed * 37.0)) * float(historic)); }
      }
      float deep = arcade > 0.5 ? 2.7 : door > 0.5 ? 0.35 : shop > 0.5 ? 0.30 : glazed ? 0.04 : modern ? 0.12 : 0.19;
      vec3 d = vec3(dot(V, T), V.y, max(-dot(V, N), 0.06));
      vec2 q = p + d.xy / d.z * deep;
      float hole = open2(p, lo, hi, w, arch), pane = hole * open2(q, lo, hi, w, arch), reveal = hole - pane;

      // the wall around it
      vec3 clay = panelTone * (0.86 + 0.26 * hash3(vec3(floor(vec2(u / 0.30 + 0.5 * mod(floor(vUp / 0.075), 2.0), vUp / 0.075)), 1.0)) * near_);
      float mortar = near_ * max(line_((fract(vUp / 0.075) - 0.5) * 0.075, 0.004, px * 0.5), 0.0);
      float bricks = has(vLook.w, fl) * (1.0 - smoothstep(high - 0.42, high - 0.40, p.y) * 0.0);
      float ashlar = historic && fl < rusticTo - 0.5 ? 1.0 : 0.0, groove = 0.0;
      if (ashlar > 0.5) {
        float row = vUp / 0.46, joint = u / 0.92 + 0.5 * mod(floor(row), 2.0);
        groove = max(line_((fract(row) - 0.5) * 0.46 + 0.23 * sign(0.5 - fract(row)), 0.018, px), (rusticTo > 3.5 ? 0.0 : 1.0) * line_((fract(joint) - 0.5) * 0.92 + 0.46 * sign(0.5 - fract(joint)), 0.014, px) * 0.8) * (1.0 - shop * step(p.y, 3.0));
      }
      if (tiled > 0.5) groove = max(groove, near_ * 0.6 * max(line_((fract(vUp / 0.22) - 0.5) * 0.22, 0.006, px), line_((fract(u / 0.22) - 0.5) * 0.22, 0.006, px)));
      float old_ = float(historic) * (1.0 - float(low && groundKind > 0.5));
      float band = open2(p, lo - 0.15, hi + 0.15, w, arch) * (1.0 - hole) * old_ * (1.0 - door * 0.4);
      float key_ = arch * old_ * box2(p, vec2(-0.11, hi.y - 0.02), vec2(0.11, hi.y + 0.30), w);
      float sill = box2(p, vec2(lo.x - 0.20, lo.y - 0.13), vec2(hi.x + 0.20, lo.y), w) * (1.0 - shop) * (1.0 - door) * float(!glazed);
      float tri = has(vLook.y, fl) * (1.0 - arch) * old_, seg = has(vLook.z, fl) * (1.0 - tri) * old_;
      float grand = max(max(tri, seg), old_ * (1.0 - arch) * (fl >= 1.0 && fl <= floors - 2.0 ? step(0.35, fract(seed * 13.0 + fl * 0.37)) : 0.0));
      float hood = box2(p, vec2(lo.x - 0.26, hi.y + 0.16), vec2(hi.x + 0.26, hi.y + 0.27), w) * grand * (1.0 - seg);
      float span = (hi.x - lo.x) * 0.5 + 0.26, rise = hi.y + 0.27 + 0.42 * (1.0 - abs(p.x) / span), bow = hi.y + 0.20 + 0.42 * sqrt(max(0.0, 1.0 - p.x * p.x / (span * span)));
      float gable = tri * step(hi.y + 0.27, p.y) * smoothstep(rise + px, rise - px, p.y) + seg * step(hi.y + 0.16, p.y) * smoothstep(bow + px, bow - px, p.y);
      float course = float(historic) * max(line_(vUp - ground, 0.10, px), step(0.4, fract(seed * 29.0)) * line_(low ? 9.0 : p.y - 0.10, 0.07, px) * step(1.5, fl));
      course = max(course, line_(eave - vUp - 0.75, 0.05, px) * float(historic));
      // sunken panels under the windows, quoins at the corners
      float parapet = has(vFloors.y, fl) * old_ * box2(p, vec2(lo.x - 0.12, 0.10), vec2(hi.x + 0.12, lo.y - 0.13), w);
      float posts = parapet * (1.0 - box2(p, vec2(lo.x - 0.02, 0.17), vec2(hi.x + 0.02, lo.y - 0.21), w));
      float side_ = min(u, len - u), stone_ = float(historic) * step(6.0, len) * (low ? 0.0 : 1.0) * step(0.45, fract(seed * 71.0)) * smoothstep(px, -px, side_ - 0.42 - 0.20 * step(0.5, fract(vUp / 0.92)));

      float ornament = min(1.0, band + hood + gable + course + stone_ + key_ + sill);
      if (low && groundKind > -0.5) base = mix(base, groundTone, smoothstep(ground + 0.02, ground - 0.05, vUp));
      base = mix(base, clay * (1.0 - 0.35 * mortar), bricks * (1.0 - max(max(band, stone_), max(hood, gable))));
      base = mix(base, trim * 1.12, 0.9 * ornament * (low && groundKind > 0.5 ? 0.0 : 1.0));
      if (modern && !low) base *= 1.0 - 0.10 * line_(p.y - high + 0.03, 0.03, px);
      relief = 0.05 * stone_ + 0.035 * band + 0.10 * sill + 0.12 * hood + 0.07 * gable + 0.09 * course + 0.05 * key_ - 0.03 * groove - 0.03 * (parapet - posts);
      relief *= 1.0 - smoothstep(0.012, 0.045, px); // far away the slope of a ledge would only flicker
      base *= 1.0 - 0.32 * groove - 0.10 * parapet * (1.0 - posts);
      if (low) base *= mix(1.0, 0.80, smoothstep(0.62, 0.58, vUp)); // plinth
      if (glazed) { // spandrels of coloured glass between thin posts
        float post = max(line_(abs(p.x) - bay * 0.5, 0.045, px), line_(p.y - 0.95, 0.04, px));
        base = mix(base * (0.75 + 0.35 * r2), vec3(0.30, 0.32, 0.33), post); smooth_ = 0.5 * (1.0 - post);
      }
      // soft dark edges where something sticks out, seen in any light
      float edge_ = band * (1.0 - open2(p, lo - 0.12, hi + 0.12, w, arch)) * 0.30 + box2(p, vec2(lo.x - 0.24, hi.y + 0.05), vec2(hi.x + 0.24, hi.y + 0.17), w) * grand * 0.38 + box2(p, vec2(lo.x - 0.18, lo.y - 0.24), vec2(hi.x + 0.18, lo.y - 0.13), w) * (1.0 - shop) * (1.0 - door) * 0.34 * float(historic)
        + float(historic) * line_(vUp - ground + 0.18, 0.08, px) * 0.36 + gable * 0.22 * smoothstep(0.16, 0.0, abs((tri > 0.5 ? rise : bow) - p.y - 0.12)) + (parapet - posts) * 0.12;
      base *= 1.0 - min(0.6, 1.45 * edge_) * (1.0 - hole);
      // shade that falls from whatever sticks out
      float under = max(step(p.y, lo.y - 0.13) * smoothstep(0.09 * slant + 0.02 + px, 0.0, lo.y - 0.13 - p.y) * step(abs(p.x), hi.x + 0.2) * (1.0 - shop) * float(historic),
        step(p.y, hi.y + 0.17) * smoothstep(0.12 * slant + 0.02 + px, 0.0, hi.y + 0.17 - p.y) * step(abs(p.x), hi.x + 0.26) * grand);
      under = max(under, float(historic) * step(vUp, ground - 0.10) * smoothstep(0.10 * slant + 0.02 + px, 0.0, ground - 0.10 - vUp));
      sunIn *= 1.0 - 0.85 * under * (1.0 - hole); skyIn *= 1.0 - 0.25 * under * (1.0 - hole);

      if (reveal > 0.01) { // the sides of the opening
        vec3 side = q.x < lo.x ? T : q.x > hi.x ? -T : q.y < lo.y ? U : -U;
        bent = normalize(mix(N, side, reveal));
        base = mix(base, base * (arcade > 0.5 ? 0.80 : 0.92), reveal);
        skyIn *= 1.0 - 0.45 * reveal;
      }
      if (hole > 0.01) { // what the wall in front hides from the sun
        vec2 s = q + (sun.z > 0.02 ? sun.xy / sun.z * deep : vec2(99.0));
        sunIn *= mix(1.0, open2(s, lo, hi, w + 0.01, arch), hole);
      }
      // frame and glass, both at the depth of the opening
      vec2 size = hi - lo, m = (q - lo) / size;
      float thick = glazed ? 0.03 : 0.055, rim = 1.0 - open2(q, lo + thick, hi - thick, w, arch), bars;
      if (shop > 0.5) {
        float way = step(hash3(vec3(col, 9.0, floor(seed * 77.0))), 0.34), split = mix(0.5, 0.36, way);
        bars = max(line_((m.x - split) * size.x, 0.03, px), line_(q.y - 2.35, 0.03, px));
      } else if (glazed) bars = 0.0;
      else if (!historic) { float parts = max(2.0, floor(size.x / 0.85 + 0.5)); bars = line_((fract(m.x * parts) - 0.5) * size.x / parts - 0.5 * size.x / parts * sign(fract(m.x * parts) - 0.5), 0.035, px); }
      else bars = max(line_(q.x, 0.045, px), line_(q.y - (lo.y + size.y * 0.66), 0.045, px));
      frame = pane * max(rim, bars);
      glassy = pane - frame;
      vec3 wood = shop > 0.5 ? vec3(0.045) : dark_ > 0.5 ? vec3(0.17, 0.085, 0.045) : vec3(0.66, 0.64, 0.60);
      if (door > 0.5) { // panelled leaves, glass above them
        vec2 leaf = vec2(abs(q.x) - size.x * 0.25, q.y); float solid_ = step(q.y, 2.35);
        float field = max(box2(leaf, vec2(-size.x * 0.16, 0.25), vec2(size.x * 0.16, 1.0), w), box2(leaf, vec2(-size.x * 0.16, 1.18), vec2(size.x * 0.16, 2.15), w));
        wood = mix(vec3(0.115, 0.055, 0.030), vec3(0.045, 0.075, 0.055), step(0.7, fract(seed * 53.0))) * (1.0 - 0.28 * field) * (1.0 - 0.6 * line_(q.x, 0.012, px));
        frame = max(frame, pane * solid_); glassy = pane - frame;
      }

      if (glassy > 0.01) {
        // a room behind the glass: where the ray meets its walls
        vec3 half_ = vec3(bay * 0.5 - 0.05, 0.0, shop > 0.5 ? 5.0 : 3.6);
        vec3 t3 = vec3(((d.x > 0.0 ? half_.x : -half_.x) - q.x) / (abs(d.x) < 1e-3 ? 1e-3 : d.x),
                       ((d.y > 0.0 ? high - 0.25 : 0.1) - q.y) / (abs(d.y) < 1e-3 ? 1e-3 : d.y), half_.z / d.z);
        float t = min(max(t3.x, 0.0), min(max(t3.y, 0.0), t3.z));
        vec3 hit = vec3(q, 0.0) + d * t;
        vec3 paint = mix(vec3(0.62, 0.55, 0.45), vec3(0.50, 0.56, 0.55), r2);
        if (t == t3.y) paint = d.y > 0.0 ? vec3(0.75) : vec3(0.24, 0.15, 0.09);
        else if (t == t3.z) { // furniture and pictures as dark blocks against the far wall
          vec2 c2 = vec2(hit.x * 1.3 + r * 9.0, hit.y * 1.1);
          paint *= mix(1.0, 0.35 + 0.5 * hash3(vec3(floor(c2.x), 2.0, floor(r * 99.0))), step(hit.y, 0.9 + 1.2 * hash3(vec3(floor(c2.x), 5.0, floor(r * 71.0)))));
        }
        vec3 bulb = vec3(0.0, high - 0.7, half_.z * 0.5) - hit;
        float bright = 1.3 / (0.55 + dot(bulb, bulb) * 0.42);
        // net curtains and drapes hang just behind the glass
        vec2 c = q + d.xy / d.z * 0.12;
        float fold = 0.72 + 0.28 * sin(c.x * 46.0 + r * 40.0 + 2.0 * sin(c.x * 11.0));
        float home = float(historic) * (1.0 - shop);
        float drape = home * step(0.35, r2) * smoothstep(hw * (0.42 + 0.35 * r3), hw * (0.5 + 0.35 * r3), abs(c.x));
        float net = home * step(0.55, r3) * 0.55, blind = (1.0 - float(historic)) * (1.0 - shop) * step(0.45, r2) * step(lo.y + size.y * (0.25 + 0.6 * r3), c.y) * 0.85;
        float cover = max(max(drape * 0.92, net), blind);
        vec3 cloth = mix(vec3(0.78, 0.75, 0.68), r2 > 0.8 ? vec3(0.45, 0.22, 0.16) : vec3(0.62, 0.58, 0.50), drape) * fold;
        if (blind > 0.0) cloth = vec3(0.66, 0.65, 0.61) * (0.82 + 0.18 * step(0.5, fract(c.y * 22.0)) * near_);
        if (shop > 0.5) { // a low plinth, on it rounded things in quiet colours, a poster here and there
          float place = (q.x + bay) * 1.7, item = hash3(vec3(floor(place), col, floor(seed * 501.0))), wide = 0.20 + 0.20 * fract(item * 5.0);
          float x_ = (fract(place) - 0.5) / 1.7, top = 0.72 + 0.62 * item, body = smoothstep(wide * 0.6 + px, wide * 0.6 - px, abs(x_)) * smoothstep(top + px, top - px, c.y + x_ * x_ * 3.0) * step(0.35, item);
          float poster = step(0.72, fract(item * 11.0)) * box2(vec2(x_, c.y), vec2(-0.21, 1.35), vec2(0.21, 1.95), w);
          float plinth = smoothstep(0.62 + px, 0.62 - px, c.y);
          cover = max(max(plinth, body), poster);
          vec3 quiet = mix(vec3(0.42, 0.36, 0.29), vec3(0.30, 0.31, 0.33), fract(item * 7.0)) * (0.7 + 0.6 * fract(item * 13.0));
          cloth = plinth > 0.5 ? vec3(0.33, 0.30, 0.26) : poster > 0.5 ? vec3(0.62, 0.58, 0.50) * (0.6 + 0.4 * step(0.3, fract(c.y * 5.0))) : quiet;
        }
        float open_ = low ? (shop > 0.5 ? shops : 0.06) : lit * (0.55 + seed * 0.9);
        lamp = step(r, open_);
        float tint = fract(r * 41.0);
        vec3 light = historic && tint < 0.70 ? vec3(1.0, 0.64, 0.33) : tint < 0.92 ? vec3(1.0, 0.82, 0.60) : vec3(0.60, 0.76, 1.0);
        float strong = (shop > 0.5 ? 1.5 : 0.55 + 1.1 * r3) * night;
        vec3 seen = mix(paint * bright, cloth * (0.38 + 0.4 * bright), cover);
        inside = light * seen * lamp * strong * glassy;
        // by day a little sky light reaches the curtain, the room stays dark
        base = mix(base, mix(paint * (arcade > 0.5 ? 0.09 : 0.035), cloth * (arcade > 0.5 ? 0.22 : 0.30), cover), glassy);
        // the glass mirrors the sky above and the houses across the street
        vec3 Ng = normalize(N + T * (hash3(vec3(col, fl, 3.0 + floor(seed * 99.0))) - 0.5) * (glazed ? 0.02 : 0.05) + U * (r3 - 0.5) * 0.035);
        vec3 R = reflect(V, Ng);
        float roofs = 0.26 + 0.14 * n2(vec2(atan(R.x, R.z) * 9.0 + vWP.x * 0.03, vWP.z * 0.03)) - 0.012 * vUp;
        vec3 street_ = (zenith * 0.4 + horizon * 0.5 + sunColor * 0.25) * vec3(0.34, 0.31, 0.27) * (0.8 + 0.4 * step(0.5, fract(R.y * 9.0)));
        vec3 sky_ = airColor(vec3(R.x, max(R.y, 0.02), R.z));
        float fresnel = (glazed ? 0.24 : 0.13) + 0.85 * pow(1.0 - max(dot(-V, Ng), 0.0), 5.0);
        reflected = mix(street_, sky_, smoothstep(roofs - 0.02, roofs + 0.02, R.y)) * fresnel * 1.25 * glassy * (arcade > 0.5 ? 0.25 : 1.0);
        if (glazed) reflected *= mix(vec3(1.0), diffuseColor.rgb / max(0.2, max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b))), 0.6);
        mirror = glassy; skyIn = mix(skyIn, 0.8, glassy);
      }
      if (arcade > 0.5) inside += base * hole * (horizon * 0.55 + zenith * 0.35) * (0.55 + 0.45 * smoothstep(3.4, 0.0, p.y)); // light comes in under the arches
      base = mix(base, wood, frame * float(!glazed));
      smooth_ = max(smooth_, glassy);
    }
    // plaster: photographed grain, stains, rain streaks and splashed dirt at the pavement
    float solid = 1.0 - clamp(glassy + frame, 0.0, 1.0);
    vec3 stain = wear(stains_c, wall * 0.11);
    float streak = n2(vec2(wall.x * 2.3, wall.y * 0.16)) * n2(wall * vec2(0.5, 0.23) + 7.0);
    float dirt = 0.55 * smoothstep(1.4, 0.0, vUp) * (0.4 + 0.8 * n2(wall * 1.7)) + 0.65 * streak * (0.35 + 0.65 * fract(seed * 17.0)) + 0.35 * smoothstep(1.6, 0.0, eave - vUp) * n2(wall * vec2(1.4, 0.4));
    base *= mix(vec3(1.0), stain * (1.08 - 0.42 * dirt), solid * (floors > 0.5 ? 0.62 : 0.85) * (1.0 - 0.8 * smooth_));
    if (solid > 0.5 && dot(bent, bent) < 0.1) {
      vec3 g = texture2D(plaster_n, wall * 0.55).rgb;
      bent = tilt(g.xy, T, U, N, 0.75 * near_ * (1.0 - smooth_));
      vec3 sx = dFdx(vWP), sy = dFdy(vWP), r1 = cross(sy, N), r4 = cross(N, sx); // relief -> slope
      float det = dot(sx, r1);
      vec3 grad = sign(det) * (dFdx(relief) * r1 + dFdy(relief) * r4);
      bent = normalize(abs(det) * bent - clamp(grad, -0.6 * abs(det), 0.6 * abs(det)));
    }
    diffuseColor.rgb = base;`,
  roughness: "roughnessFactor = mix(0.93, 0.07, smooth_);",
  emissive: "totalEmissiveRadiance += inside + reflected;",
};
