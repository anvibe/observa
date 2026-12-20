export const vertex = /* glsl */ `
varying vec2 vUv; varying vec3 vN; varying vec3 vP; varying vec3 vO;
void main() {
  vUv = uv; vO = position;
  vN = normalize(mat3(modelMatrix) * normal);
  vec4 w = modelMatrix * vec4(position, 1.);
  vP = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`

const head = /* glsl */ `
varying vec2 vUv; varying vec3 vN; varying vec3 vP; varying vec3 vO;
uniform vec3 uSun; uniform float uTime, uReady, uSurface;
uniform mat3 uBody;
float lum(vec3 c) { return dot(c, vec3(.2126, .7152, .0722)); }
float hash(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
float noise(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm(vec3 p) { float a = .5, s = 0.; for (int i = 0; i < 5; i++) { s += a * noise(p); p = p * 2.03 + 7.1; a *= .5; } return s; }
`
const tail = /* glsl */ `
  gl_FragColor = vec4(clamp(col, 0., 1.) * uReady, 1.);
  #include <colorspace_fragment>
}`
const setup = /* glsl */ `
void main() {
  vec3 N = normalize(vN), V = normalize(cameraPosition - vP), L = uSun;
  float nl = dot(N, L), nv = max(dot(N, V), 0.);
`

export const moon = head + /* glsl */ `
uniform sampler2D uMap, uNormal, uClose; uniform vec3 uWindow;
` + setup + /* glsl */ `
  // Crater relief from laser altimetry, in east / north / up axes
  vec3 up = normalize(uBody * vec3(0., 1., 0.));
  vec3 E = normalize(cross(up, N) + 1e-5), Nn = cross(N, E);
  vec3 t = texture2D(uNormal, vUv).xyz * 2. - 1.;
  t.xy *= 2.1;
  vec3 R = normalize(E * t.x + Nn * t.y + N * max(t.z, .2));
  float rl = max(dot(R, L), 0.);
  // Lunar dust scatters light back, so the disc stays bright to its edge
  float ls = rl / (rl + max(dot(R, V), .12)) * 2.;
  float light = mix(rl, ls, .55) * smoothstep(-.035, .09, nl);
  vec3 a = texture2D(uMap, vUv).rgb;
  // The sharper window over the part in view, faded at its edges
  vec2 w = vec2(fract(vUv.x - uWindow.x) * 4., (vUv.y - uWindow.y) * 2.), e = min(w, 1. - w);
  a = mix(a, texture2D(uClose, clamp(w, 0., 1.)).rgb, uWindow.z * smoothstep(0., .08, e.x) * smoothstep(0., .04, e.y));
  a = pow(a, vec3(1.55)) * 1.75;
  float fill = .006 + uSurface * .10 * (.35 + .65 * nv);
  vec3 col = a * (light * 1.12 + fill * (.6 + .4 * dot(R, V)) * vec3(.85, .93, 1.1));
` + tail

export const mars = head + /* glsl */ `
uniform sampler2D uMap;
` + setup + /* glsl */ `
  vec3 a = texture2D(uMap, vUv).rgb;
  float g = lum(a);
  a = mix(a * vec3(1.42, 1.02, .70), vec3(g) * vec3(1.5, 1.42, 1.35), smoothstep(.42, .75, g));
  a = pow(a, vec3(1.12)) * 1.35;
  float day = smoothstep(-.06, .12, nl) * pow(max(nl, 0.) + .02, .8);
  vec3 col = a * (day + .004 + uSurface * .12 * nv);
  col += vec3(.75, .42, .26) * pow(1. - nv, 3.5) * .28 * smoothstep(-.1, .5, nl);
` + tail

export const earth = head + /* glsl */ `
uniform sampler2D uMap, uNight, uClouds;
` + setup + /* glsl */ `
  vec3 a = texture2D(uMap, vUv).rgb;
  float sea = smoothstep(.0, .05, a.b - a.r * 1.15) * (1. - smoothstep(.25, .5, a.r));
  a = mix(a * 1.25, mix(a, vec3(.006, .03, .085), .62), sea);
  vec2 drift = vec2(uTime * .00006, 0.);
  float cl = texture2D(uClouds, vUv - drift).r * (1. - uSurface * .85);
  vec3 up = normalize(uBody * vec3(0., 1., 0.));
  vec3 E = normalize(cross(up, N) + 1e-5), Nn = cross(N, E);
  float sh = texture2D(uClouds, vUv - drift + vec2(dot(L, E), dot(L, Nn)) * .0016).r * (1. - uSurface * .85);
  float day = smoothstep(-.08, .16, nl) * pow(max(nl, 0.) + .03, .85);
  vec3 H = normalize(L + V);
  float gl = pow(max(dot(N, H), 0.), 70.) * .32 * sea * (1. - cl);
  vec3 col = a * day * (1. - .45 * sh) + vec3(1., .9, .72) * gl * day;
  col = mix(col, vec3(.95, .97, 1.) * (day * 1.02 + .002), cl * .94);
  float night = 1. - smoothstep(-.16, .04, nl);
  vec3 city = texture2D(uNight, vUv).rgb;
  col += vec3(1., .72, .38) * pow(max(city.r - .03, 0.), 1.25) * 2.2 * night * (1. - cl * .75);
  col += a * uSurface * .10 * nv;
  col += vec3(.22, .48, 1.) * pow(1. - nv, 3.2) * .75 * smoothstep(-.18, .45, nl);
` + tail

export const venus = head + /* glsl */ `
uniform sampler2D uMap;
` + setup + /* glsl */ `
  // Cloud tops: stretched along latitude, swept back towards the poles
  float lat = vO.y, w = uTime * .004 + 1.6 * lat * lat;
  vec3 q = vec3(vO.x * cos(w) - vO.z * sin(w), vO.y * 4.5, vO.x * sin(w) + vO.z * cos(w));
  float warp = fbm(q * 1.4 + 3.);
  float n = fbm(vec3(q.x, q.y + warp * 1.6, q.z) * 1.7);
  float f = fbm(vec3(q.x * 3., q.y * 2.6 + n * 3., q.z * 3.));
  vec3 clouds = mix(vec3(.50, .29, .12), vec3(.95, .80, .56), smoothstep(.25, .68, n * .75 + f * .25));
  clouds = mix(clouds, vec3(.97, .88, .70), smoothstep(.6, .95, abs(lat)) * .55);
  vec3 radar = pow(texture2D(uMap, vUv).rgb, vec3(1.1)) * vec3(1., .95, .9);
  // Clouds clear in patches as the radar view comes in
  float k = smoothstep(0., .35, uSurface * 1.35 - fbm(vO * 3.2));
  vec3 a = mix(clouds, radar, k);
  float day = smoothstep(-.14, .2, nl) * pow(max(nl, 0.) + .04, .75);
  vec3 col = a * (mix(day, max(day, .30 + .55 * nv), k) + .003);
  col += vec3(1., .78, .45) * pow(1. - nv, 3.) * .3 * smoothstep(-.15, .5, nl);
` + tail

export const sun = head + setup + /* glsl */ `
  float t = uTime * .035;
  vec3 p = vO;
  float big = fbm(p * 2.6 + vec3(0., t * .4, t * .3));
  float flow = fbm(p * 7. + big * 3. + vec3(t, 0., -t));
  float grain = fbm(p * 34. + flow * 2.5 + vec3(0., t * 2., 0.));
  float fil = 1. - abs(2. * fbm(p * 5. + flow * 1.4 - t * .5) - 1.);
  float belt = exp(-pow((abs(p.y) - .32) * 4.2, 2.));
  float active_ = smoothstep(.54, .74, fbm(p * 3.4 + 11.)) * belt;
  float h = -.06 + big * .34 + flow * .36 + (grain - .45) * .42 + pow(fil, 9.) * .16 + active_ * .55;
  h *= mix(.50, 1.06, pow(nv, .55));
  vec3 col = mix(vec3(.10, .008, 0.), vec3(.86, .20, .012), smoothstep(.08, .46, h));
  col = mix(col, vec3(1., .56, .10), smoothstep(.40, .72, h));
  col = mix(col, vec3(1., .93, .68), smoothstep(.70, 1.1, h));
  col += vec3(1., .34, .05) * pow(1. - nv, 2.6) * .55;
` + tail

// Thin shell seen edge-on
export const airFragment = /* glsl */ `
varying vec3 vN; varying vec3 vP; varying vec2 vUv; varying vec3 vO;
uniform vec3 uSun, uColor; uniform float uReady, uEdge, uPower;
void main() {
  vec3 N = normalize(vN), V = normalize(cameraPosition - vP);
  float d = clamp(-dot(N, V) / uEdge, 0., 1.);
  float a = pow(d, uPower) * smoothstep(-.25, .5, dot(N, uSun));
  gl_FragColor = vec4(uColor * a * uReady, 1.);
  #include <colorspace_fragment>
}`

export const coronaFragment = /* glsl */ `
varying vec2 vUv; uniform float uTime, uReady;
void main() {
  vec2 p = (vUv - .5) * 7.; float r = length(p);
  if (r < .96) discard;
  float g = exp(-(r - 1.) * 8.) * .34 + exp(-(r - 1.) * 2.8) * .035;
  g *= smoothstep(3.5, 2., r);
  gl_FragColor = vec4(vec3(1., .42, .09) * g * uReady, 1.);
  #include <colorspace_fragment>
}`
