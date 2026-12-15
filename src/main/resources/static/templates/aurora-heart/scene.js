import * as THREE from 'three';
import { stage, randomSequence, TAU, ease } from '../shared/stage.js';
import { sparks } from '../shared/light.js';

const additive = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };
const colors = ['#ff457b', '#ff649c', '#f89abe', '#fff4e1', '#54d7ff'].map(hex => new THREE.Color(hex));
let active;

// A distant curtain of light. The drifts are continuous in screen space so
// even a full orbit never takes the aurora away from the top of the sky.
function sky({ scene, uniforms, density }) {
    const curtain = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
        ...additive, depthTest: false,
        uniforms: {
            ...uniforms,
            green: { value: new THREE.Color('#2de2c5') },
            blue: { value: new THREE.Color('#3a86ff') },
            violet: { value: new THREE.Color('#9d4edd') }
        },
        vertexShader: `
            varying vec2 screen;
            void main() {
                screen = uv;
                gl_Position = vec4(position.xy, 0., 1.);
            }`,
        fragmentShader: `
            varying vec2 screen;
            uniform float uTime, uAge, uAspect;
            uniform vec3 green, blue, violet;
            float fold(float x, float y, float phase) {
                float v = x * 5. + .25 * uTime + phase;
                float foot = .78 + .063 * sin(v) + .042 * sin(v * 2.14) + .015 * sin(v * 4.);
                float warp = v + .38 * sin(1.6 * v + y) + .15 * sin(4.2 * v + uTime * .34);
                float rays = .71 + .17 * sin(31. * warp) + .12 * sin(53. * warp + phase);
                float d = y - foot;
                float glow = exp(-abs(d) * 14.);
                return rays * (glow * .54 + .53 * smoothstep(-.023, .046, d) * exp(-abs(d) * 6.));
            }
            float meteor(vec2 p, float delay, vec2 start) {
                float t = uAge - delay;
                vec2 axis = normalize(vec2(-.94, -.49));
                start.x *= min(1., uAspect);
                vec2 v = p - start - axis * t * max(.68, min(1.3, uAspect));
                float along = dot(v, axis);
                float across = abs(dot(v, vec2(axis.y, -axis.x)));
                float head = 2.2 * exp(-length(v) * 220.);
                float tail = exp(-across * 780. - abs(along) * 12.) * (1. - smoothstep(0., .005, along));
                return (head + tail) * smoothstep(0., .11, t) * (1. - smoothstep(.4, .92, t));
            }
            void main() {
                vec2 p = vec2((screen.x - .5) * uAspect, screen.y);
                float drift = .07 * sin(.31 * uTime);
                vec3 color = mix(green, blue, smoothstep(.19, .66, screen.x + drift));
                color = mix(color, violet, smoothstep(.53, .89, screen.x + drift));
                float a = fold(p.x - p.y * .23, p.y, .0);
                float b = fold(p.x + p.y * .14, p.y - .087, 1.7);
                vec3 sky = color * (.123 * a + .069 * b);
                sky += vec3(.003, .006, .012) + vec3(.003, .008, .019) * smoothstep(.11, .94, p.y);
                float stars = meteor(p, .03, vec2(.46, .95));
                stars += meteor(p, .41, vec2(.18, .91)) + meteor(p, .62, vec2(.72, .76));
                stars += meteor(p, 1.04, vec2(.34, .98)) + meteor(p, 1.65, vec2(.58, .82));
                gl_FragColor = vec4(sky + stars * vec3(.52, .84, 1.), 1.0);
            }`
    }));
    curtain.frustumCulled = false;
    scene.add(curtain);
    const rand = randomSequence(3401);
    const stars = [];
    for (let i = 0; i < 1700 * density; i++) {
        stars.push({
            point: [64 * rand() - 32, rand() * 26, rand() * 27 - 18],
            seed: rand(), tier: rand() > .95 ? 1 : 0, color: colors[i % 2 + 3],
            power: rand() * .29 + .06
        });
    }
    sparks({ scene, uniforms }, stars, true);
}

const cloudVertex = `
    uniform float uTime, uScale, uAge;
    attribute vec3 tint, detail;
    varying vec3 vLight;
    varying float vRay;
    float cubicOut(float x) {
        float u = 1.0 - clamp(x, 0.0, 1.0);
        return 1.0 - u * u * u;
    }
    void main() {
        vec3 p = position;
        float seed = detail.x;
        float gather = cubicOut((uTime - seed * 1.44) / 2.06);
        float a = seed * 163. + gather * 8. + uTime * .3;
        float r = 4. + 8. * fract(seed * 10.);
        vec3 start = vec3(r * cos(a), r * sin(a) * .45 + sin(a * 3.), r * sin(a));
        vec3 fromTip = p + vec3(0., 5.05, 0.);
        float d = length(fromTip);
        float wave = exp(-abs(d - uAge * 7.6) * 1.8);
        p += normalize(fromTip + .001) * wave * .38;
        p = mix(start, p, gather);
        vec4 view = modelViewMatrix * vec4(p, 1.);
        float depth = length(cameraPosition - vec3(0., 5.25, 0.)) + view.z;
        float flash = .91 + .27 * sin(seed * 176. + uTime * (1. + seed * 2.4));
        float power = detail.z * flash * clamp(.81 + depth * .17, .29, 1.48);
        power *= (.45 + .55 * gather) * smoothstep(.0, .32, uTime);
        vLight = tint * power * (1. + 1.66 * wave);
        vRay = step(.9, seed);
        gl_PointSize = max(2., detail.y * (1. + wave * .51) * uScale * clamp(23. / -view.z, .55, 1.48));
        gl_Position = projectionMatrix * view;
    }`;

const pointFragment = `
    varying vec3 vLight;
    varying float vRay;
    void main() {
        vec2 p = 2. * gl_PointCoord - 1.;
        float r = dot(p, p);
        float ray = exp(-abs(p.x * p.y) * 218. - r * 5.) * vRay;
        vec3 bead = vLight * (exp(-r * 30.) * 1.7 + exp(-r * 5.4) * .14 + ray * .58);
        bead += vec3(.62, .48, .52) * length(vLight) * exp(-r * 128.);
        gl_FragColor = vec4(bead, 1.0);
    }`;

function attributes() {
    const position = [], tint = [], detail = [];
    return {
        put(p, c, seed, size, power) {
            position.push(...p);
            tint.push(c.r, c.g, c.b);
            detail.push(seed, size, power);
        },
        geometry() {
            const geo = new THREE.BufferGeometry();
            for (const [name, values] of Object.entries({ position, tint, detail })) {
                geo.setAttribute(name, new THREE.Float32BufferAttribute(values, 3));
            }
            return geo;
        }
    };
}

function core({ uniforms, density }) {
    const rand = randomSequence(489);
    const dust = attributes();
    // Sampling by arclength avoids bright clumps at the two turning points.
    const outline = new THREE.CatmullRomCurve3(Array.from({ length: 300 }, (_, i) => {
        const t = i / 300 * TAU;
        const x = 16 * Math.sin(t) ** 3;
        const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
        return new THREE.Vector3(x * .352, (y + 2.5) * .352, 0);
    }), true);
    const count = Math.round(2400 * density);
    for (let i = 0; i < count; i++) {
        const edge = i % 3 === 0;
        const { x, y } = outline.getPointAt(edge ? (i + rand() * 2) / count : rand());
        // Nested shells, including a fine silver-pink edge and a deep interior.
        const z = 2 * rand() - 1;
        const radial = edge ? .977 + rand() * .048 : Math.sqrt(1 - z * z) * (.49 + .51 * rand());
        const point = [x * radial, y * radial, z * (edge ? .31 : 2.26)];
        const roll = rand();
        const color = roll < .063 ? colors[4] : roll < .16 ? colors[3] : colors[i % 3];
        const size = rand() < .03 ? 49 : rand() < .29 ? 22 : 12;
        dust.put(point, color, rand(), size * (.67 + rand() * .69), (.28 + .81 * rand()) * (edge ? 1.31 : .77));
    }
    const heart = new THREE.Points(dust.geometry(), new THREE.ShaderMaterial({
        ...additive, uniforms, vertexShader: cloudVertex, fragmentShader: pointFragment
    }));
    heart.frustumCulled = false;
    return heart;
}

function orbits({ uniforms, density }) {
    const rand = randomSequence(8701);
    const group = new THREE.Group();
    const light = attributes(), path = attributes();
    const ringVertex = `
        uniform float uTime, uScale, uAge;
        attribute vec3 detail, tint;
        varying vec3 vLight;
        varying float vRay;
        void main() {
            float angle = position.x + uTime * .236;
            float r = position.y;
            float lean = position.z;
            float x = r * cos(angle);
            vec3 p = vec3(x * cos(lean), x * sin(lean), r * sin(angle));
            vec4 view = modelViewMatrix * vec4(p, 1.);
            float depth = length(cameraPosition - vec3(0., 5.25, 0.)) + view.z;
            float pulse = exp(-abs(uAge - 1.23) * 6.);
            float fade = smoothstep(1.16, 3.5, uTime) * (.86 + pulse * 1.1);
            vLight = tint * detail.z * fade * clamp(.74 + depth * .12, .16, 1.24);
            vRay = step(.85, detail.x);
            gl_PointSize = max(1., detail.y * uScale * clamp(22. / -view.z, .5, 1.4));
            gl_Position = projectionMatrix * view;
        }`;
    const threadFragment = `
        varying vec3 vLight;
        void main() {
            gl_FragColor = vec4(vLight, 1.0);
        }`;
    for (let i = 0; i < 2; i++) {
        const r = i ? 6.83 : 7.34;
        const lean = i ? .32 : -.295;
        const tone = colors[i ? 4 : 2];
        for (let j = 0; j < 460 * density; j++) {
            const a = TAU * rand();
            const p = [a, r + (rand() - .5) * .41, lean + (rand() - .5) * .046];
            const size = j < 4 ? 48 : 7 + 7 * rand();
            light.put(p, j % 3 ? tone : colors[3], rand(), size, .22 + rand() * .58);
        }
        for (let j = 0; j < 4; j++) {
            const size = r + j * .032;
            const phase = rand() * TAU;
            const span = TAU * (.54 + .43 * rand());
            const point = t => path.put([phase + span * t, size, lean + j * .005],
                tone, t, 0, .35 * Math.sin(t * Math.PI));
            for (let step = 0; step < 360; step++) {
                point(step / 360);
                point((step + 1) / 360);
            }
        }
    }
    const material = fragmentShader => new THREE.ShaderMaterial({
        ...additive, uniforms, vertexShader: ringVertex, fragmentShader
    });
    const dust = new THREE.Points(light.geometry(), material(pointFragment));
    const bands = new THREE.LineSegments(path.geometry(), material(threadFragment));
    dust.frustumCulled = bands.frustumCulled = false;
    group.add(dust, bands);
    return group;
}

export function mount(container, giftData = {}, hooks = {}) {
    dispose();
    active = stage(container, hooks, world => {
        const { scene, camera, tree, uniforms } = world;
        scene.background = new THREE.Color('#020611');
        const age = uniforms.uAge = { value: -10 };
        sky(world);
        const heart = core(world);
        const rings = orbits(world);
        tree.position.set(0, 5.25, 0);
        tree.add(heart, rings);
        let start = null;
        return {
            trigger() { start = uniforms.uTime.value; },
            replay() { start = null; },
            update(time) {
                age.value = start == null ? -10 : time - start;
                const cycle = time % 1.59;
                const beat = (at, width) => Math.exp(-(((cycle - at) / width) ** 2));
                const pulse = .081 * beat(.31, .11) + .047 * beat(.61, .14);
                const fit = Math.min(1, Math.max(camera.aspect, .58) / .985);
                tree.scale.setScalar(fit);
                heart.scale.setScalar(1 + pulse * ease((time - 2.4) / 1.1));
                heart.rotation.set(-.18, .21 * Math.sin(.41 * time), .035 * Math.sin(.71 * time));
                rings.rotation.z = Math.sin(time * .27) * .12;
            }
        };
    });
    return active;
}

export function dispose() {
    active?.dispose();
    active = undefined;
}
