import * as THREE from 'three';
import { stage, randomSequence, height, radius, TAU, ease } from '../shared/stage.js';
import { sparks } from '../shared/light.js';
import { postcards } from '../shared/postcards.js';

const palette = ['#f4a7b9', '#ffd6e0', '#fff4f8', '#b37cff'].map(hex => new THREE.Color(hex));
const pink = new THREE.Color('#ff5782');
const gold = new THREE.Color('#ffac76');
const additive = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };
let active;

// All the threads and their individual beads use the same continuous helix.
function helix(f, angle, scale) {
    const a = angle + f * TAU * 5.17;
    const r = radius(f) * scale;
    return [r * Math.cos(a), .32 + f * (height - .68), r * Math.sin(a)];
}

const vertex = `
    uniform float uTime, uScale, uBurst;
    attribute vec3 tint, detail;
    varying vec3 vLight;
    varying float vSeed;
    float cubicOut(float x) {
        float u = 1.0 - clamp(x, 0.0, 1.0);
        return 1.0 - u * u * u;
    }
    void main() {
        float seed = detail.x;
        float f = clamp((position.y - .32) / 10.62, 0., 1.);
        float t = cubicOut((uTime - f * 2.36) / 1.14);
        float wave = uBurst - f * 1.85;
        vec3 p = position;
        float power = detail.z * (.86 + .23 * sin(uTime * (1.7 + seed) + seed * 108.));
        #ifdef THREAD
            power *= smoothstep(.7, 1., t);
        #elif defined(BURST)
            float a = clamp(wave, 0., 1.);
            float radius = length(p.xz) + a * (1.5 + 2.4 * seed);
            float theta = atan(p.z, p.x) - 2.4 * a;
            p.xz = vec2(cos(theta), sin(theta)) * radius;
            p.y += (1.6 + seed * 2.) * a - 1.8 * a * a;
            power *= smoothstep(.0, .12, a) * (1. - smoothstep(.24, 1., a));
        #elif defined(REFLECTION)
            p.y += sin(uTime * 1.8 + length(p.xz) * 6.) * .046;
            power *= smoothstep(0., 1., uTime);
        #else
            float angle = (1. - t) * (seed + 2.8);
            float r = length(p.xz) + (1. - t) * (2. + seed);
            float theta = atan(p.z, p.x) + angle;
            p.xz = vec2(cos(theta), sin(theta)) * r;
            p.y = mix(.16, p.y, t);
            power *= smoothstep(.01, .79, t);
        #endif
        vec4 view = modelViewMatrix * vec4(p, 1.);
        float d = max(1., -view.z);
        float camera = length(cameraPosition - vec3(0., 5.25, 0.));
        float glow = exp(-wave * wave * 15.) * 1.5;
        vLight = tint * power * (1. + glow) * clamp(.84 + (camera - d) * .135, .25, 1.35);
        vSeed = seed;
        gl_PointSize = max(2., detail.y * uScale * clamp(23. / d, .52, 1.6));
        gl_Position = projectionMatrix * view;
    }`;

const fragment = `
    varying vec3 vLight;
    varying float vSeed;
    void main() {
        #ifdef THREAD
            gl_FragColor = vec4(vLight, 1.0);
        #else
            vec2 p = gl_PointCoord * 2. - 1.;
            float r = dot(p, p);
            float rays = exp(-abs(p.x * p.y) * 224. - r * 5.) * step(.83, vSeed);
            float core = exp(-r * 64.);
            vec3 light = vLight * (1.68 * exp(-r * 27.) + .14 * exp(-r * 6.) + rays * .41);
            gl_FragColor = vec4(light + length(vLight) * vec3(.54, .43, .32) * core, 1.0);
        #endif
    }`;

function weave(world) {
    const { tree, density, uniforms } = world;
    const rand = randomSequence(9477);
    const colors = [pink, pink, pink, palette[0], gold, palette[1], palette[2], palette[3]];
    const pick = () => colors[Math.floor(rand() * colors.length)];
    function batch(mode, count, generate) {
        const position = [], detail = [], tint = [];
        const emit = (p, c, size, power, seed = rand()) => {
            position.push(...p);
            detail.push(seed, size, power);
            tint.push(c.r, c.g, c.b);
        };
        for (let i = 0; i < count; i++) generate(i, emit);
        const geo = new THREE.BufferGeometry();
        for (const [name, values] of Object.entries({ position, detail, tint })) {
            geo.setAttribute(name, new THREE.Float32BufferAttribute(values, 3));
        }
        const material = new THREE.ShaderMaterial({
            ...additive, uniforms, defines: { [mode]: 1 }, vertexShader: vertex, fragmentShader: fragment
        });
        const Light = mode === 'THREAD' ? THREE.LineSegments : THREE.Points;
        tree.add(new Light(geo, material));
    }

    batch('BEADS', 2750 * density, (i, emit) => {
        const f = i % 7 ? 1 - Math.sqrt(rand()) : rand();
        const band = (i % 2) * Math.PI;
        const width = i % 3 ? .78 : TAU;
        const size = rand() < .026 ? 44 : rand() < .23 ? 22 : 10;
        const drift = .79 + rand() * .29;
        emit(helix(f, band + width * rand(), drift), pick(), size * (.61 + rand() * .69), .36 + rand() * .62);
    });
    batch('THREAD', 58, (i, emit) => {
        const begin = rand() * .84;
        const span = Math.min(1 - begin, .11 + rand() * .29);
        const start = (i % 2) * Math.PI + rand() * .95;
        const dr = .96 + rand() * .12;
        const color = i % 4 === 0 ? palette[2] : i % 3 ? pink : gold;
        const power = .16 + rand() * .42;
        function point(t) {
            const shift = .023 * Math.sin(t * TAU);
            emit(helix(begin + t * span, start, dr + shift), color, 1, Math.sin(Math.PI * t) * power, t);
        }
        for (let j = 0; j < 145; j++) {
            point(j / 145);
            point((j + 1) / 145);
        }
    });
    batch('REFLECTION', 1830 * density, (_, emit) => {
        const r = rand() * 6.2, a = rand() * TAU;
        const p = [r * Math.cos(a), -.28 - rand() * rand() * 1.12, r * Math.sin(a)];
        emit(p, pick(), 6 + rand() * 8, .03 + rand() * .27);
    });
    batch('BURST', 1700 * density, (i, emit) => {
        emit(helix(rand(), (i % 2) * Math.PI + rand(), 1), i % 3 ? pink : gold,
            9 + rand() * 21, .27 + rand() * .66);
    });
    const snow = [];
    for (let i = 0; i < 1400 * density; i++) {
        snow.push({
            point: [(rand() - .5) * 58, rand() * 26, rand() * 30 - 21],
            color: pick(), power: .08 + rand() * .28, tier: rand() < .10 ? 1 : 0, seed: rand()
        });
    }
    sparks(world, snow, true);
}

function reflection({ scene, uniforms }) {
    const water = new THREE.Mesh(new THREE.PlaneGeometry(24, 24), new THREE.ShaderMaterial({
        ...additive, uniforms,
        vertexShader: `
            varying vec2 xy;
            void main() {
                xy = position.xy;
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
            }`,
        fragmentShader: `
            varying vec2 xy;
            uniform float uTime, uBurst;
            void main() {
                float r = length(xy);
                float rings = sin(6.8 * r - 2.7 * uTime + .45 * sin(2. * xy.y));
                float level = .16 * exp(-r * r * .082) + .16 * exp(-abs(rings) * 11. - abs(r - 4.) * .96);
                level += .13 * exp(-abs(r - uBurst * 4.) * 6.);
                vec3 color = vec3(1., .065, .22) * level * smoothstep(.0, 1.4, uTime);
                gl_FragColor = vec4(color, 1.0);
            }`
    }));
    water.rotation.x = -Math.PI / 2;
    water.position.y = -.49;
    scene.add(water);
}

function crownGeometry() {
    const vertices = [];
    const rim = [];
    for (let i = 0; i < 16; i++) {
        const angle = TAU * i / 16;
        const r = i % 2 ? .217 : i % 4 ? .46 : .84;
        rim.push([r * Math.sin(angle), 1.22 * r * Math.cos(angle), 0]);
    }
    for (let i = 0; i < 16; i++) {
        vertices.push(0, 0, .28, ...rim[(i + 1) % 16], ...rim[i]);
        vertices.push(0, 0, -.28, ...rim[i], ...rim[(i + 1) % 16]);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    geo.computeVertexNormals();
    return geo;
}

function crystals({ tree, uniforms }) {
    const crystals = [];
    const octahedron = new THREE.OctahedronGeometry(1, 0);
    // Two reflected strips of light pass over the flat metallic facets.
    const metal = new THREE.ShaderMaterial({
        uniforms,
        vertexShader: `
            varying vec3 vNormal, vView;
            void main() {
                vNormal = normalMatrix * normal;
                vec4 view = modelViewMatrix * vec4(position, 1.);
                vView = -view.xyz;
                gl_Position = projectionMatrix * view;
            }`,
        fragmentShader: `
            varying vec3 vNormal, vView;
            void main() {
                vec3 N = normalize(vNormal);
                vec3 R = reflect(-normalize(vView), N);
                float key = smoothstep(.13, .74, N.y + N.x * .41 + .26);
                vec3 metal = mix(vec3(.23, .011, .079), vec3(1.27, .54, .43), key);
                float strip = exp(-abs(R.x + .62 * R.y - .3) * 9.);
                float rim = exp(-abs(R.y - .24) * 8.);
                metal += vec3(1.34, 1.01, 1.24) * (strip + rim) + vec3(.08, .02, .19) * abs(R.z);
                gl_FragColor = vec4(metal, 1.);
            }`
    });
    for (let i = 0; i < 24; i++) {
        const gem = new THREE.Mesh(octahedron, metal);
        const f = .06 + i * .0365;
        gem.position.set(...helix(f, (i % 2) * Math.PI + .29 + Math.sin(i * .71) * .51, 1.075));
        crystals.push(gem);
        tree.add(gem);
    }
    const crown = new THREE.Mesh(crownGeometry(), metal);
    crown.position.y = height + .01;
    tree.add(crown);
    const flare = new THREE.Mesh(new THREE.PlaneGeometry(5, 5), new THREE.ShaderMaterial({
        ...additive, uniforms, depthTest: false,
        vertexShader: `
            varying vec2 vUv;
            void main() {
                vUv = uv - .5;
                vec4 view = modelViewMatrix * vec4(0., 0., 0., 1.);
                view.xy += position.xy;
                gl_Position = projectionMatrix * view;
            }`,
        fragmentShader: `
            varying vec2 vUv;
            uniform float uTime, uBurst;
            void main() {
                float r = dot(vUv, vUv);
                float rays = exp(-abs(vUv.x * vUv.y) * 900. - r * 20.);
                float glow = .18 * exp(-r * 23.) + .54 * exp(-r * 217.) + .44 * rays;
                float power = smoothstep(2.8, 3.5, uTime) * (1. + exp(-abs(uBurst - 1.92) * 7.));
                gl_FragColor = vec4(vec3(1., .26, .32) * glow * power, 1.0);
            }`
    }));
    flare.position.copy(crown.position);
    tree.add(flare);
    return time => {
        crown.scale.setScalar(ease((time - 2.81) / .69));
        crown.rotation.y = -tree.rotation.y + .45 * Math.sin(time * .82);
        crystals.forEach((gem, i) => {
            const f = (gem.position.y - .32) / (height - .68);
            const pulse = Math.exp(-Math.abs(uniforms.uBurst.value - f * 1.85) * 7);
            const s = (.113 + .097 * (1 - f)) * ease((time - f * 2.36 - .54) / .6) * (1 + pulse * .65);
            gem.scale.set(s, 1.45 * s, s);
            gem.rotation.set(.24 * Math.cos(time + i), time * .92 + i, .26 * Math.sin(i + time));
        });
    };
}

function photos(world, urls) {
    if (!urls?.length) return () => {};
    const { camera, tree } = world;
    const cards = postcards(world, urls.slice(0, 6));
    return time => cards.forEach((card, i) => {
        const f = cards.length === 1 ? .44 : .17 + i * .58 / (cards.length - 1);
        const a = i * 2.39996 + .61 - tree.rotation.y;
        const r = radius(f) + .37;
        card.position.set(r * Math.cos(a), f * height + .18, r * Math.sin(a));
        card.quaternion.copy(camera.quaternion);
        card.rotateZ(.13 * Math.cos(i * 2.9 + time * .36));
        const open = ease((time - f * 2.36 - .55) / .63);
        card.visible = open > .02;
        card.scale.setScalar(open * 1.36);
    });
}

export function mount(container, giftData = {}, hooks = {}) {
    dispose();
    active = stage(container, hooks, world => {
        world.scene.background = new THREE.Color('#080412');
        const burst = world.uniforms.uBurst = { value: -10 };
        weave(world);
        reflection(world);
        const updateGems = crystals(world);
        const updatePhotos = photos(world, giftData.photos);
        let lastBurst = null;
        return {
            trigger() { lastBurst = world.uniforms.uTime.value; },
            replay() { lastBurst = null; },
            update(time) {
                burst.value = lastBurst == null ? -10 : time - lastBurst;
                world.tree.rotation.y = .115 * time;
                updateGems(time);
                updatePhotos(time);
            }
        };
    });
    return active;
}

export function dispose() {
    active?.dispose();
    active = undefined;
}
