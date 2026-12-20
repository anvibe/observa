// Shaders for the flight. Earth, Moon, Sun and air are traced per pixel, so they stay sharp from the launch pad to another planet.
const noise = /* glsl */ `
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { float a = .5, s = 0.; for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = p * 2.07 + 9.3; a *= .5; } return s; }`

export const skyVertex = /* glsl */ `
varying vec3 vD; uniform mat4 uInv; uniform mat3 uCam;
void main() { vec4 p = uInv * vec4(position.xy, 1., 1.); vD = uCam * (p.xyz / p.w); gl_Position = vec4(position.xy, 0., 1.); }`

export const skyFragment = /* glsl */ `
precision highp float;
varying vec3 vD;
uniform vec3 uSun, uEarthUp, uMoonUp, uPadE, uPadN, uPadKm; uniform vec3 uBeacon; uniform float uEarthH, uMoonH, uClear, uSunSize, uSiteOn, uRM, uHeat, uTime;
uniform mat3 uEarthM, uMoonM; uniform vec2 uPad; uniform vec4 uSite;
uniform sampler2D uDay, uNight, uClouds, uNear, uWide, uMoon, uMoonN, uSiteMap;
const float RE = 6371., PI = 3.14159265, TOP = 85.;
${noise}
// Distance to a sphere from height h above it; x < 0 means a miss
vec2 ball(vec3 up, float h, float R, vec3 d, float lift) {
  float b = (R + h) * dot(up, d), q;
  if (h < R) q = b * b - (h - lift) * (2. * R + h + lift);
  else { vec3 side = up * (R + h) - d * b; q = (R + lift) * (R + lift) - dot(side, side); }
  if (q < 0.) return vec2(-1.);
  q = sqrt(q);
  float c = (h - lift) * (2. * R + h + lift), near = b < 0. ? c / (-b + q) : -b - q;
  return vec2(near, -b + q);
}
vec4 globe(sampler2D t, vec2 uv, vec2 dx, vec2 dy) { return textureGrad(t, uv, dx, dy); }
vec2 lonLat(vec3 l) { return vec2(atan(-l.z, l.x), asin(clamp(l.y, -1., 1.))); }
float sunPath(float mu) { float deg = degrees(acos(clamp(mu, -1., 1.))); return 1. / (max(mu, 0.) + .15 * pow(max(93.885 - min(deg, 93.), .6), -1.253)); }

void main() {
  vec3 d = normalize(vD), col = vec3(0.); float alpha = 0.;
  bool near1 = uBeacon.x < 1., near2 = uBeacon.y < 1.;
  vec2 E = near1 ? ball(uEarthUp, uEarthH, RE, d, 0.) : vec2(-1.), M = near2 ? ball(uMoonUp, uMoonH, uRM, d, 0.) : vec2(-1.);
  bool onEarth = E.x > 0., onMoon = M.x > 0. && !(onEarth && E.x < M.x);

  // Values needed for texture sizes are worked out for every pixel, so edges stay clean
  vec3 en = normalize(uEarthUp * (1. + uEarthH / RE) + d * max(E.x, 0.) / RE), el = en * uEarthM;
  vec2 ll = lonLat(el), euv = ll / vec2(2. * PI, PI) + .5, ex = dFdx(euv), ey = dFdy(euv);
  ex.x -= floor(ex.x + .5); ey.x -= floor(ey.x + .5);
  vec3 mn = normalize(uMoonUp * (1. + uMoonH / uRM) + d * max(M.x, 0.) / uRM), ml = mn * uMoonM;
  vec2 mll = lonLat(ml), muv = mll / vec2(2. * PI, PI) + .5, mx = dFdx(muv), my = dFdy(muv);
  mx.x -= floor(mx.x + .5); my.x -= floor(my.x + .5);
  vec3 hit = uPadKm + d * max(E.x, 0.);
  vec2 q = vec2(dot(hit, uPadE), dot(hit, uPadN)), nuv = q / 36. + .5, wuv = vec2((ll.x - uPad.x) * cos(uPad.y), ll.y - uPad.y) * RE / 900. + .5;
  vec2 nx = dFdx(nuv), ny = dFdy(nuv), wx = dFdx(wuv), wy = dFdy(wuv);
  vec2 suv = vec2((mll.x - uSite.x) * cos(uSite.y), mll.y - uSite.y) * (uRM + 3.) / uSite.z + .5, sx = dFdx(suv), sy = dFdy(suv);

  if (onMoon) {
    float nl = dot(mn, uSun);
#ifdef MARS
    vec3 a = pow(globe(uMoon, muv, mx, my).rgb, vec3(1.2)) * 1.15; float fine = exp(-M.x * .006);
    a *= 1. + fine * ((fbm(mll * 900.) - .47) * .7 + (fbm(mll * 5200.) - .47) * .5 * exp(-M.x * .03));
    vec2 s = abs(suv - .5); float k = uSiteOn * (1. - smoothstep(.22, .49, max(s.x, s.y)));
    if (k > 0.) { vec3 b = globe(uSiteMap, suv, sx, sy).rgb; a = mix(a, mix(dot(b, vec3(.3, .55, .15)) * vec3(1.38, .80, .50), b, .2) * .95, k); }
    col = a * (max(nl, 0.) * exp(-vec3(.10, .13, .17) * min(sunPath(nl), 12.)) * 1.75 + vec3(.20, .13, .085) * smoothstep(-.1, .25, nl)); alpha = 1.;
#else
    vec3 north = normalize(uMoonM[1]), e = normalize(cross(north, mn) + 1e-6), n2 = cross(mn, e), t = globe(uMoonN, muv, mx, my).xyz * 2. - 1.;
    vec3 R = normalize(e * t.x * 2.1 + n2 * t.y * 2.1 + mn * max(t.z, .2));
    float rl = max(dot(R, uSun), 0.), ls = rl / (rl + max(-dot(R, d), .12)) * 2.;
    vec3 a = pow(globe(uMoon, muv, mx, my).rgb, vec3(1.55)) * 1.75;
    vec2 s = abs(suv - .5); float k = uSiteOn * (1. - smoothstep(.3, .49, max(s.x, s.y)));
    if (k > 0.) a = mix(a, globe(uSiteMap, suv, sx, sy).rgb * .62, k);
    col = a * (mix(rl, ls, .55) * smoothstep(-.035, .09, nl) * 1.12 + .022); alpha = 1.;
#endif
  } else if (onEarth) {
    float mu = dot(en, uSun), day = smoothstep(-.12, .12, mu);
    vec3 a = globe(uDay, euv, ex, ey).rgb;
    float sea = smoothstep(.0, .05, a.b - a.r * 1.15) * (1. - smoothstep(.25, .5, a.r));
    a = mix(a * 1.1, vec3(.012, .04, .085) + a * .25, sea);
    vec2 w = abs(wuv - .5); float kw = (1. - smoothstep(.36, .49, max(w.x, w.y))) * step(0., dot(en, normalize(-uPadKm + uEarthUp * (RE + uEarthH))));
    if (kw > 0.) { vec3 b = globe(uWide, wuv, wx, wy).rgb; float s2 = smoothstep(.0, .03, b.b - b.r * 1.12) * (1. - smoothstep(.12, .3, b.r)); a = mix(a, b * 1.15, kw); sea = mix(sea, s2, kw); }
    vec2 n = abs(nuv - .5); float kn = (1. - smoothstep(.38, .49, max(n.x, n.y))) * step(0., kw - .5);
    if (kn > 0.) {
      vec3 b = globe(uNear, nuv, nx, ny).rgb; float s2 = smoothstep(.0, .03, b.b - b.r * 1.12) * (1. - smoothstep(.12, .3, b.r));
      float close = exp(-E.x * .55); b *= 1. + (fbm(q * 90.) - .48) * .8 * close * (1. - s2) + (fbm(q * 900.) - .48) * .5 * exp(-E.x * 2.5) * (1. - s2);
      a = mix(a, b * 1.15, kn); sea = mix(sea, s2, kn);
    }
    vec3 sunlight = exp(-vec3(.035, .075, .17) * sunPath(mu));
    float clouds = globe(uClouds, euv, ex, ey).r * (1. - uClear * kw);
    vec3 H = normalize(uSun - d); float rough = mix(90., 400., smoothstep(50., 2000., uEarthH));
    float glint = pow(max(dot(en, H), 0.), rough) * sea * (1. - clouds) * .7;
    vec3 sky = vec3(.10, .17, .28) * day;
    col = a * (max(mu, 0.) * sunlight * 2.1 + sky * .8) + glint * sunlight * 1.6;
    col = mix(col, (max(mu, 0.) * sunlight * 1.35 + sky * .5 + .002), clouds * .9);
    float night = 1. - smoothstep(-.16, .02, mu), city = globe(uNight, euv, ex, ey).r;
    col += vec3(1., .72, .38) * pow(max(city - .03, 0.), 1.25) * 2. * night * (1. - clouds * .75);
    alpha = 1.;
  }

  // Air: light scattered towards the eye along the way
  vec2 A = near1 ? ball(uEarthUp, uEarthH, RE, d, TOP) : vec2(-1.);
  float t0 = uEarthH < TOP ? 0. : A.x, t1 = onEarth ? E.x : A.y;
  if (onMoon) t1 = min(t1, M.x);
  if (A.y > 0. && t1 > t0 && t0 >= 0.) {
    const int N = 14; vec3 sum = vec3(0.); float tau = 0., tauM = 0.;
    vec3 base = uEarthUp * (RE + uEarthH), BR = vec3(.0058, .0135, .0331), BM = vec3(.0035);
    float c = dot(d, uSun), pr = .0597 * (1. + c * c), g = .78, pm = .119 * (1. - g * g) * (1. + c * c) / ((2. + g * g) * pow(1. + g * g - 2. * g * c, 1.5));
    float L = t1 - t0, last = 0.;
    for (int i = 0; i < N; i++) {
      float f = (float(i) + .5) / float(N), e = uEarthH < TOP ? f * f : f, e1 = uEarthH < TOP ? pow(float(i + 1) / float(N), 2.) : float(i + 1) / float(N), dt = (e1 - last) * L; last = e1;
      float t = t0 + e * L;
      // height worked out without subtracting large numbers
      float b = dot(uEarthUp, d) * (RE + uEarthH), h = (2. * RE * uEarthH + uEarthH * uEarthH + 2. * t * b + t * t) / (RE + length(base + d * t));
      h = max(h, 0.); float dr = exp(-h / 8.) * dt, dm = exp(-h / 1.3) * dt; tau += dr * .5; tauM += dm * .5;
      vec3 up = normalize(base + d * t); float mu = dot(up, uSun), path = sunPath(mu), open = smoothstep(-.14 - sqrt(h) * .016, .02 - sqrt(h) * .016, mu);
      vec3 T = exp(-vec3(.012, .034, .002) * path - BR * (tau + 8. * exp(-h / 8.) * path) - BM * 1.1 * (tauM + 1.3 * exp(-h / 1.3) * path));
      sum += T * open * (BR * pr * dr + BM * pm * dm); tau += dr * .5; tauM += dm * .5;
    }
    vec3 through = exp(-BR * tau - BM * tauM);
    col = col * through + sum * vec3(17., 16., 19.); alpha = max(alpha, 1. - through.g);
    alpha = max(alpha, min(1., dot(sum, vec3(40.))));
  }

#ifdef MARS
  // Mars: fine dust, butter-coloured by day and bluish close to the Sun
  vec2 D = near2 ? ball(uMoonUp, uMoonH, uRM, d, 75.) : vec2(-1.);
  float d0 = uMoonH < 75. ? 0. : D.x, d1 = onMoon ? M.x : D.y;
  if (D.y > 0. && d1 > d0 && d0 >= 0.) {
    const int N = 14; vec3 sum = vec3(0.), BD = vec3(.0115, .0135, .0165); float tau = 0., c = dot(d, uSun), L = d1 - d0, last = 0., k = dot(uMoonUp, d) * (uRM + uMoonH);
    float ph = .052 + .0796 * .42 * .51 / pow(1.49 - 1.4 * c, 1.5); vec3 tint = mix(vec3(.96, .70, .46), vec3(.72, .80, .95), pow(max(c, 0.), 14.)), base = uMoonUp * (uRM + uMoonH);
    for (int i = 0; i < N; i++) {
      float f = (float(i) + .5) / float(N), e = uMoonH < 75. ? f * f : f, e1 = uMoonH < 75. ? pow(float(i + 1) / float(N), 2.) : float(i + 1) / float(N), dt = (e1 - last) * L, t = d0 + e * L; last = e1;
      float h = max((2. * uRM * uMoonH + uMoonH * uMoonH + 2. * t * k + t * t) / (uRM + length(base + d * t)), 0.), den = exp(-h / 10.5) * dt; tau += den * .5;
      float mu = dot(normalize(base + d * t), uSun), open = smoothstep(-.13 - sqrt(h) * .016, .03 - sqrt(h) * .016, mu);
      sum += exp(-BD * (tau + 10.5 * exp(-h / 10.5) * min(sunPath(mu), 12.))) * open * BD * ph * den; tau += den * .5;
    }
    vec3 through = exp(-BD * tau); col = col * through + sum * tint * 13.; alpha = max(alpha, max(1. - through.g, min(1., dot(sum, vec3(60.)))));
  }
#endif
  // From far away a planet is only a point of light
  if (uBeacon.x > 0.) { float a = length(cross(d, -uEarthUp)) / uBeacon.z; if (dot(d, uEarthUp) < 0.) col += vec3(.62, .78, 1.) * uBeacon.x * (exp(-a * a) * 2.5 + .12 / (1. + a * a)); }
  if (uBeacon.y > 0.) { float a = length(cross(d, -uMoonUp)) / uBeacon.z; if (dot(d, uMoonUp) < 0.) col += vec3(1., .60, .36) * uBeacon.y * (exp(-a * a) * 2.5 + .12 / (1. + a * a)); }
  // The Sun, hidden by whatever stands in front
  if (!onEarth && !onMoon) {
    float a = acos(clamp(dot(d, uSun), -1., 1.)); vec3 tint = uEarthH < TOP ? exp(-vec3(.04, .09, .2) * sunPath(dot(uEarthUp, uSun)) * exp(-uEarthH / 8.)) : vec3(1.);
    col += tint * (smoothstep(uSunSize * 1.15, uSunSize, a) * 12. + .35 * exp(-a * 22.) + .06 * exp(-a * 5.));
  }
  if (uHeat > 0.) col += vec3(1., .40, .13) * uHeat * (.30 + .55 * fbm(d.xy * 5. + vec2(uTime * 3.1, uTime * 7.)) + .3 * fbm(d.yz * 17. - uTime * 9.)); // glowing air outside the window
  col = 1. - exp(-col * 1.25);
  gl_FragColor = vec4(col, max(alpha, min(uHeat, 1.)));
  #include <colorspace_fragment>
  gl_FragColor.rgb += (hash(gl_FragCoord.xy) - .5) / 255.;
}`

export const starVertex = /* glsl */ `
attribute float mag; attribute vec3 tint; varying vec3 vC; uniform float uDpr;
void main() { gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); float b = pow(10., -.15 * (mag - 1.)); vC = tint * clamp(b * .9, .2, 1.); gl_PointSize = clamp(1.2 + 2.2 * b, 1.6, 5.) * uDpr; }`
export const starFragment = 'varying vec3 vC; void main() { float d = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(vC * smoothstep(1., .3, d), 1.); }'

// Engine exhaust: narrow and orange in thick air, wide and faint blue in space
export const plumeVertex = /* glsl */ `
varying float vL, vOut, vUp; varying vec3 vN, vV, vO; uniform float uLen, uStart, uSpread, uTime, uFloor;
void main() {
  vL = uv.y; float y = vL * vL * .35 + vL * .65, r = uStart + y * uLen * uSpread * (1. - .45 * y); vO = vec3(normal.x, y, normal.z);
  r *= 1. + .03 * sin(uTime * 41. + y * 18.) * y;
  // What would go below the ground turns there and runs out along it
  float over = max(0., y * uLen - uFloor), out1 = over * .62; vOut = over / uStart; vUp = max(0., uFloor - y * uLen); r += out1;
  vec4 w = modelViewMatrix * vec4(normal.x * r, -min(y * uLen, uFloor) + min(out1 * .10, uStart * .5), normal.z * r, 1.);
  vN = normalize(normalMatrix * mix(vec3(normal.x, uSpread, normal.z), vec3(0., 1., 0.), smoothstep(0., 1., vOut))); vV = -w.xyz; gl_Position = projectionMatrix * w;
}`
export const plumeFragment = /* glsl */ `
varying float vL, vOut, vUp; varying vec3 vN, vV, vO; uniform float uFire, uAir, uTime, uCore, uThrough;
${noise}
void main() {
  float edge = pow(abs(dot(normalize(vN), normalize(vV))), mix(3.2, 1.4, uAir)), low = smoothstep(0., 1.5, vOut);
  edge = mix(edge, .5, low);
  float a = atan(vO.x, vO.z), n = fbm(vec2(a * 2.5, vO.y * 14. - uTime * 9.)) * .6 + fbm(vec2(a * 6., vO.y * 40. - uTime * 22.)) * .4;
  float fade = pow(max(0., 1. - vL), mix(3., 1.1, uAir)) * smoothstep(0., .015, vL) * exp(-vOut * .55);
  float dia = 1. + uAir * uCore * .55 * sin(vO.y * 75.) * exp(-vO.y * 5.);
  vec3 sea = mix(vec3(1., .86, .62), vec3(1., .42, .12), smoothstep(.05, .75, vL)), vac = mix(vec3(.75, .84, 1.), vec3(.30, .42, .85), smoothstep(0., .25, vL));
  vec3 c = mix(vac * .42, sea * 1.5, uAir) * (uCore > .5 ? 1.7 : 1.);
  c *= edge * fade * dia * mix(1., .45 + n * 1.2, uAir * .8 + .1) * uFire;
  if (uThrough > 0.) c *= uThrough * (1. - smoothstep(28., 44., vUp)) * exp(-vOut * .8);
  gl_FragColor = vec4(c, min(1., max(c.r, c.b)) * uAir * .9); // in thick air the fire also covers what is behind it, or daylight washes it out
  #include <colorspace_fragment>
}`

// Smoke and dust: soft lit puffs, placed from the mission clock alone so that time can jump
export const puffVertex = /* glsl */ `
attribute vec4 born; attribute vec4 way; varying vec2 vQ; varying float vA, vSeed, vHot, vAge; uniform float uT, uDpr, uKind, uGlow; uniform vec3 uWind;
void main() {
  float age = uT - born.w; vec3 p = born.xyz; float size = 0.; vA = 0.; vHot = 0.; vAge = age;
  if (age > 0.) {
    if (uKind < .5) { // rolling out from the pad
      float s = 1. - exp(-age * .22); p += vec3(way.x, 0., way.z) * s; p.y += way.y * pow(age, .8) * .9; p += uWind * age * .8;
      size = (9. + 36. * s + age * .6) * way.w; p.y = max(p.y, size * .42); vA = smoothstep(0., .35, age) * (1. - smoothstep(14., 48., age)) * .72; vHot = max(exp(-age * 1.9) * .85, uGlow * exp(-dot(p.xz, p.xz) / 2600.) * exp(-p.y * .03)); // lit from inside by the engines
    } else if (uKind < 1.5) { // trail in the sky
      p += way.xyz * (1. - exp(-age * .3)) + uWind * age * .5; size = way.w * (1. + 2.2 * (1. - exp(-age * .12))) ; vA = smoothstep(0., .5, age) * (1. - smoothstep(30., 110., age)) * .42; vHot = exp(-age * 1.6);
    } else { // lunar dust: thrown flat and fast, nothing to slow it
      float life = fract(age * way.w + born.y); p = way.xyz * (6. + life * 150.); p.y = .4 + life * 3.; size = 2. + life * 14.; vA = (1. - life) * smoothstep(0., .1, life) * .20 * born.x;
    }
  }
  vSeed = fract(born.w * 7.31 + way.x * .13); vQ = position.xy * 2.;
  vec4 w = modelViewMatrix * vec4(p, 1.); w.xy += position.xy * size * 2.; gl_Position = projectionMatrix * w;
  vA *= uKind < .5 ? smoothstep(40., 150., -w.z) : smoothstep(2., 30., -w.z);
}`
export const puffFragment = /* glsl */ `
varying vec2 vQ; varying float vA, vSeed, vHot, vAge; uniform vec3 uLight, uSunV; uniform float uKind;
${noise}
void main() {
  float r = length(vQ); if (r > 1. || vA < .003) discard;
  float n = fbm(vQ * 2.1 + vSeed * 40. + vAge * .02), a = smoothstep(1., .15, r + (n - .45) * 1.1) * vA;
  vec3 N = normalize(vec3(vQ + (n - .5) * 1.2, sqrt(max(1. - r * r, 0.)) + .2)); float l = .5 + .5 * dot(N, uSunV);
  vec3 c = uKind > 1.5 ? uLight * (.4 + l * .6) : uLight * (.42 + .66 * l) * (.84 + n * .3);
  c = mix(c, vec3(1.25, .72, .30) * (.75 + n * .6), vHot * .85);
  gl_FragColor = vec4(c, a);
  #include <colorspace_fragment>
}`

// The Moon's real surface around the landing spot
// The launch site: lit with the same sums as the globe around it, so the two meet without an edge
export const siteVertex = /* glsl */ `
#include <common>
#include <shadowmap_pars_vertex>
varying vec2 vUv; varying vec3 vP; void main() { vUv = uv; vP = position; vec4 worldPosition = modelMatrix * vec4(position, 1.), mvPosition = viewMatrix * worldPosition;
  #include <shadowmap_vertex>
  gl_Position = projectionMatrix * mvPosition; }`
export const siteFragment = /* glsl */ `
#include <common>
#include <packing>
#include <lights_pars_begin>
#include <shadowmap_pars_fragment>
varying vec2 vUv; varying vec3 vP; uniform sampler2D uMap, uMask; uniform vec3 uSunL, uEye; uniform vec2 uFire;
${noise}
float sunPath(float mu) { float deg = degrees(acos(clamp(mu, -1., 1.))); return 1. / (max(mu, 0.) + .15 * pow(max(93.885 - min(deg, 93.), .6), -1.253)); }
void main() {
  vec3 b = texture2D(uMap, vUv).rgb, d = vP - uEye; float far = length(d), mu = uSunL.y; d /= far;
  float sea = smoothstep(.0, .03, b.b - b.r * 1.12) * (1. - smoothstep(.12, .3, b.r)), green = smoothstep(.0, .03, b.g - b.b * 1.12) * (1. - sea), fine = exp(-far / 420.), mid = exp(-far / 1600.);
  // Blades, tufts and grit, finer than the photo can see
  b *= 1. + (1. - sea) * ((fbm(vP.xz * .07) - .47) * mix(.25, 1., green) * mid + (fbm(vP.xz * .6) - .47) * mix(.22, .9, green) * fine + (vnoise(vP.xz * 5.) - .5) * mix(.3, .8, green) * exp(-far / 90.) + (vnoise(vP.xz * 1.7) - .5) * .7 * green * exp(-far / 260.));
  float lit = texture2D(uMask, vUv).r;
#if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
  lit = min(lit, getShadow(directionalShadowMap[0], directionalLightShadows[0].shadowMapSize, directionalLightShadows[0].shadowIntensity, directionalLightShadows[0].shadowBias, directionalLightShadows[0].shadowRadius, vDirectionalShadowCoord[0]));
#endif
  vec3 sunlight = exp(-vec3(.035, .075, .17) * sunPath(mu)), sky = vec3(.10, .17, .28) * smoothstep(-.12, .12, mu), a = b * 1.15;
  vec3 col = a * (max(mu, 0.) * sunlight * 2.1 * lit + sky * .8);
  vec3 H = normalize(uSunL - d); vec2 wave = vec2(vnoise(vP.xz * .4), vnoise(vP.zx * .4 + 7.)) - .5; col += pow(max(dot(normalize(vec3(wave.x * .06, 1., wave.y * .06)), H), 0.), 90.) * sea * .7 * sunlight * 1.6 * lit;
  float r = length(vP.xz); col += a * vec3(1., .86, .62) * .5 * exp(-r * r / 26000.) * (1. - smoothstep(-.05, .10, mu)); // floodlights before sunrise
  col += a * vec3(1., .55, .24) * 5. * uFire.x / (1. + (r * r + uFire.y * uFire.y) / 2600.);
  vec2 e = abs(vUv - .5); float edge = 1. - smoothstep(.38, .495, max(e.x, e.y));
  gl_FragColor = vec4(1. - exp(-col * 1.25), edge);
  #include <colorspace_fragment>
}`

export const soilVertex = /* glsl */ `
#include <common>
#include <shadowmap_pars_vertex>
varying vec2 vUv; varying vec3 vP, vW; void main() { vUv = uv; vP = position; vec4 worldPosition = modelMatrix * vec4(position, 1.), mvPosition = viewMatrix * worldPosition; vW = worldPosition.xyz;
  #include <shadowmap_vertex>
  gl_Position = projectionMatrix * mvPosition; }`
export const soilFragment = /* glsl */ `
#include <common>
#include <packing>
#include <lights_pars_begin>
#include <shadowmap_pars_fragment>
varying vec2 vUv; varying vec3 vP, vW; uniform sampler2D uMap, uNormal, uHeight; uniform vec3 uSunL, uEye, uShip, uGlow, uAir; uniform float uTop, uM, uFade, uGain; uniform vec2 uSpot;
${noise}
// Small craters and grain, finer than the survey can see
float relief(vec2 p) {
#ifdef MARS
  vec2 c = floor(p / 2.4), o = p / 2.4 - c - .25 - .5 * vec2(hash(c + 2.), hash(c + 5.)); float rock = hash(c + 9.) > .72 ? smoothstep(.10 + .1 * hash(c + 4.), 0., length(o)) * .5 : 0.; // stones and wind ripples
  return rock + (fbm(p * .05) - .5) * 2.2 + (fbm(p * .5) - .5) * .5 + (fbm(p * 5.) - .5) * .07 + sin(p.x * 1.1 + p.y * .5 + fbm(p * .12) * 9.) * .035;
#endif
  float h = 0., s = 60.;
  for (int k = 0; k < 4; k++) { vec2 g = p / s, i = floor(g); for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 c = i + vec2(x, y); float w = hash(c + float(k) * 17.); if (w < .42) continue;
      float R = .12 + .30 * hash(c + 3.7), r = length(g - c - .2 - .6 * vec2(hash(c + 1.3), hash(c + 8.1))) / R; h += s * R * .17 * (smoothstep(1.35, 1., r) * smoothstep(.3, 1., r) * .55 - (1. - smoothstep(0., 1., r)) * .8) * (w - .2); } s *= .31; }
  return h + (fbm(p * .9) - .5) * .22 + (fbm(p * 6.) - .5) * .05;
}
void main() {
  vec2 q = vec2(vUv.x, 1. - vUv.y); vec3 n = texture2D(uNormal, q).xyz; n = normalize(vec3(n.x * 2. - 1., n.y, n.z * 2. - 1.));
  vec3 V = uEye - vP; float far = length(V) * uM; V = normalize(V);
  float h0 = texture2D(uHeight, q).r + .0007, lit = 1., s = .003;
  for (int i = 0; i < 48; i++) { vec3 r = vec3(q.x * 2. - 1., h0, q.y * 2. - 1.) + uSunL * s; if (r.y > uTop || abs(r.x) > 1. || abs(r.z) > 1.) break;
    lit = min(lit, .5 + (r.y - texture2D(uHeight, r.xz * .5 + .5).r) / s * 22.); if (lit <= 0.) break; s += .0035 + s * .07; }
  lit = smoothstep(0., 1., clamp(lit, 0., 1.));
  vec2 m = (vP.xz - uSpot) * uM; float k = exp(-far / 900.);
  if (k > .01) { float e = clamp(far * .0015, .03, 2.), c = relief(m); n = normalize(n + k * vec3(c - relief(m + vec2(e, 0.)), 0., c - relief(m + vec2(0., e))) / e); }
  // Shadow of the ship: the distance between the ray to the Sun and the hull
  vec3 p = vec3(m.x, (vP.y - uShip.y) * uM, m.y) - vec3(uShip.x, 0., uShip.z); float run = dot(uSunL.xz, uSunL.xz), t = max(-dot(p.xz, uSunL.xz) / max(run, 1e-4), 0.);
  vec2 off = p.xz + uSunL.xz * t; float y = p.y + uSunL.y * t, hull = smoothstep(4.6, 4.1, length(off)) * step(3., y) * smoothstep(53., 46., y) * step(.01, t);
  float shade = 1.;
#if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
  shade = getShadow(directionalShadowMap[0], directionalLightShadows[0].shadowMapSize, directionalLightShadows[0].shadowIntensity, directionalLightShadows[0].shadowBias, directionalLightShadows[0].shadowRadius, vDirectionalShadowCoord[0]);
#endif
  lit *= min(1. - hull * .97, .03 + .97 * shade);
  float nl = max(dot(n, uSunL), 0.), dusty = nl / (nl + max(dot(n, V), .15)) * 1.5; nl = mix(nl, dusty, .45);
  vec3 a = texture2D(uMap, vUv).rgb; a = mix(a, a * (.8 + .4 * fbm(m * .35)), k);
#ifdef MARS
  a = mix(dot(a, vec3(.3, .55, .15)) * vec3(1.38, .80, .50), a, .2) * .95; float sunny = max(dot(n, uSunL), 0.) * lit;
  vec3 col = a * (vec3(1.62, 1.40, 1.16) * sunny + vec3(.34, .22, .145) * (.55 + .45 * n.y)); float g = length(p); col += a * uGlow * 1200. / (g * g + 400.);
  col = mix(col, uAir, 1. - exp(-far * .0000135));
  float edge = max(abs(vP.x), abs(vP.z)); gl_FragColor = vec4(1. - exp(-col * 1.25), uFade * (1. - smoothstep(.72, .99, edge)));
#else
  vec3 col = a * (vec3(1.12, 1.1, 1.05) * nl * lit + .006); float g = length(p) ; col += a * uGlow * 1200. / (g * g + 400.);
  float edge = max(abs(vP.x), abs(vP.z));
  gl_FragColor = vec4(1. - exp(-col * uGain * mix(2.3, 1.25, smoothstep(.12, .6, uSunL.y))), uFade * (1. - smoothstep(.9, .995, edge)));
#endif
  #include <colorspace_fragment>
}`

// Air heated until it glows, wrapped around the side that meets it
export const heatVertex = 'varying vec3 vN, vV, vP; void main() { vP = position; vN = normal; vec4 w = modelViewMatrix * vec4(position, 1.); vV = normalize(-w.xyz); vN = normal; gl_Position = projectionMatrix * w; }'
export const heatFragment = /* glsl */ `
varying vec3 vN, vV, vP; uniform vec3 uWind; uniform mat3 uTurn; uniform float uHeat, uTime;
${noise}
void main() {
  vec3 n = normalize(vN); float f = smoothstep(-.35, .95, dot(n, uWind)), rim = 1. - abs(dot(normalize(uTurn * n), vV));
  float n1 = fbm(vec2(atan(n.x, n.z) * 3., vP.y * .18) + uTime * vec2(.3, 4.)), g = f * f * (.35 + 1.3 * rim * rim) * (.6 + .8 * n1) * uHeat;
  gl_FragColor = vec4(mix(vec3(1., .30, .08), vec3(1., .72, .48), f * f * uHeat) * g * 1.5, 1.);
  #include <colorspace_fragment>
}`
