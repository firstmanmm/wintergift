import * as THREE from 'three';
import { height, randomSequence, TAU } from './stage.js';

const additive = {
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending
};

// Particles and their filaments share the exact same assembly clock.
const vertex = `
    uniform float uTime, uGalaxy, uScale;
    attribute vec3 pigment, scatter, details;
    varying vec3 vColor;
    varying float vTier, vSeed;
    float cubicOut(float x) {
        float u = 1.0 - clamp(x, 0.0, 1.0);
        return 1.0 - u * u * u;
    }
    mat2 turn(float a) {
        float c = cos(a), s = sin(a);
        return mat2(c, s, -s, c);
    }
    void main() {
        float seed = details.x, tier = details.y;
        float phase = seed * 132.0;
        float fade = 1.0;
        vec3 p = position;
        #ifdef FLURRY
            p.y = mod(p.y - uTime * (.15 + seed * .65) + 5., 26.) - 5.;
            p.x += sin(uTime * .57 + phase) * .52;
        #else
            float layer = clamp(position.y / 11.3, 0., 1.);
            float ring = cubicOut(uTime / 1.9);
            float rise = cubicOut((uTime - 1.9 - layer * 2.28) / 2.22);
            float theta = atan(position.z, position.x);
            #ifdef THREAD
                fade = smoothstep(.56, .98, rise) * (1. - smoothstep(0., .52, uGalaxy));
            #else
                float r = 4.35 + (seed - .5) * .22;
                float h = .35 + sin(phase) * .12;
                float angle = theta + (1. - ring) * 3.3;
                r += (1. - ring) * (4. + 7. * seed);
                h += (1. - ring) * (5.5 + 5.5 * cos(phase));
                angle += (1. - rise) * (1.8 + layer * 2.4 + uTime * 1.24);
                p.xz = mix(r, length(position.xz), rise) * vec2(cos(angle), sin(angle));
                p.y = mix(h, position.y, rise);
                fade = mix(.22, 1., rise) * smoothstep(0., .5, uTime);
            #endif
            p = mix(p, scatter, uGalaxy);
            p.xz = turn(sin(uGalaxy * 3.14159) * (seed + .7)) * p.xz;
        #endif
        vec4 view = modelViewMatrix * vec4(p, 1.);
        float d = max(1., -view.z);
        float focus = length(cameraPosition - vec3(0., 5.25, 0.));
        float depth = clamp(.91 + (focus - d) * .115, .32, 1.46);
        float pulse = .88 + .22 * sin(phase + uTime * (1.45 + seed * 2.));
        #ifdef FLURRY
            depth = 1.;
        #endif
        vColor = pigment * details.z * depth * fade * pulse;
        vTier = tier;
        vSeed = seed;
        float diameter = tier < .5 ? 10. : (tier < 1.5 ? 23. : 54.);
        gl_PointSize = max(2., diameter * (.66 + .68 * seed) * uScale * clamp(23. / d, .52, 1.6));
        gl_Position = projectionMatrix * view;
    }`;

const pointFragment = `
    varying vec3 vColor;
    varying float vTier, vSeed;
    void main() {
        vec2 p = gl_PointCoord * 2. - 1.;
        float r = dot(p, p);
        if (r > 1.) discard;
        float pearl = exp(-r * 29.);
        float core = exp(-r * 106.);
        float glow = exp(-r * 5.6);
        float focal = step(1.5, vTier);
        float rays = exp(-abs(p.x * p.y) * 205.) * glow * focal * step(.52, vSeed);
        vec3 light = vColor * (pearl * 1.55 + glow * (.12 + .06 * focal) + rays * .36);
        light += vec3(1., 1., 1.) * length(vColor) * core * (.16 + vTier * .32);
        gl_FragColor = vec4(light, 1.0);
    }`;

const threadFragment = `
    varying vec3 vColor;
    void main() {
        gl_FragColor = vec4(vColor, 1.0);
    }`;

function geometryFor(points) {
    const geo = new THREE.BufferGeometry();
    const positions = [], pigments = [], details = [], scatter = [];
    for (const { point, color, seed, tier, power, target } of points) {
        positions.push(...point);
        pigments.push(color.r, color.g, color.b);
        details.push(seed, tier, power);
        scatter.push(...(target || point));
    }
    for (const [key, values] of Object.entries({ position: positions, pigment: pigments, details, scatter })) {
        geo.setAttribute(key, new THREE.Float32BufferAttribute(values, 3));
    }
    return geo;
}

export function sparks({ tree, scene, uniforms }, points, snow = false) {
    const system = new THREE.Points(geometryFor(points), new THREE.ShaderMaterial({
        ...additive, uniforms, defines: snow ? { FLURRY: 1 } : {},
        vertexShader: vertex, fragmentShader: pointFragment
    }));
    system.frustumCulled = false;
    (snow ? scene : tree).add(system);
    return system;
}

// One draw call for all trails, with tapered luminance at each end.
export function strands({ tree, uniforms }, arcs) {
    const points = [];
    for (const { count, path, color, power, taper } of arcs) {
        let prev;
        for (let i = 0; i <= count; i++) {
            const t = i / count;
            const brightness = taper ? taper(t) : Math.sin(Math.PI * t);
            const next = { point: path(t), color, tier: 0, seed: t, power: brightness * power };
            if (prev) points.push(prev, next);
            prev = next;
        }
    }
    const trails = new THREE.LineSegments(geometryFor(points), new THREE.ShaderMaterial({
        ...additive, uniforms, defines: { THREAD: 1 },
        vertexShader: vertex, fragmentShader: threadFragment
    }));
    tree.add(trails);
    return trails;
}

// The halo faces the camera at every orbit angle. It is small in world space,
// so it stays a tight point of light even when zooming in.
export function crown({ tree, uniforms }, gold = false) {
    const halo = new THREE.Mesh(new THREE.PlaneGeometry(5, 5), new THREE.ShaderMaterial({
        ...additive, uniforms: { ...uniforms, uGold: { value: gold } },
        vertexShader: `
            varying vec2 vUv;
            void main() {
                vUv = uv;
                vec4 center = modelViewMatrix * vec4(0., 0., 0., 1.);
                center.xy += position.xy;
                gl_Position = projectionMatrix * center;
            }`,
        fragmentShader: `
            varying vec2 vUv;
            uniform float uTime, uGalaxy;
            uniform bool uGold;
            float rays(vec2 p) {
                p = abs(p);
                return exp(-110. * p.x - 4. * p.y) + exp(-136. * p.y - 5. * p.x);
            }
            void main() {
                float strength = smoothstep(5.04, 6.4, uTime) * (1. - smoothstep(0., .45, uGalaxy));
                vec2 p = (vUv - .5) * 2.;
                p *= .98 + .06 * sin(uTime * 2.);
                float r = dot(p, p);
                vec3 tint = uGold ? vec3(1., .44, .07) : vec3(.045, .38, 1.);
                vec3 glow = tint * (.12 * exp(-r * 5.5) + 1.05 * exp(-r * 68.));
                vec3 flare = vec3(3.5) * exp(-r * 620.) + (tint + .35) * rays(p) * 2.8;
                flare += (tint + .22) * rays(vec2(p.x + p.y, p.x - p.y) * 1.4) * .65;
                gl_FragColor = vec4((glow + flare * (uGold ? .31 : 1.)) * strength, 1.0);
            }`
    }));
    halo.position.y = height + .08;
    tree.add(halo);
}

// Sparse distant stars, softly falling foreground snow and a dim floor reflection.
export function atmosphere(stage, gold = false) {
    const rand = randomSequence(39);
    const snow = [];
    const { scene, density, uniforms } = stage;
    const colors = [0x73baff, 0xc1e7ff, gold ? 0xffda8b : 0x5797ff].map(c => new THREE.Color(c));
    for (let i = 0; i < Math.round(1900 * density); i++) {
        const z = rand() * 42 - 30;
        const seed = rand();
        snow.push({
            point: [(rand() - .5) * 65, rand() * 26 - 5, z],
            color: colors[i % 3], seed, tier: rand() > .91 ? 1 : 0,
            power: (.04 + rand() * rand() * .58) * (z > 5 ? .46 : 1)
        });
    }
    sparks(stage, snow, true);

    const haze = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
        ...additive, uniforms,
        vertexShader: `
            varying vec2 vP;
            void main() {
                vP = position.xy;
                gl_Position = vec4(vP, .998, 1.);
            }`,
        fragmentShader: `
            varying vec2 vP;
            uniform float uAspect;
            void main() {
                vec2 p = vP * vec2(uAspect, .72);
                // ACES compresses very low linear values. Lift its black point
                // so the outer sky still measures #030712 after OutputPass.
                vec3 sky = vec3(.00443, .00682, .01239);
                sky += vec3(.002, .012, .044) * exp(-dot(p, p) * 2.8);
                gl_FragColor = vec4(sky, 1.0);
            }`
    }));
    haze.frustumCulled = false;
    scene.add(haze);

    const floor = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), new THREE.ShaderMaterial({
        ...additive, uniforms: { ...uniforms, uTint: { value: colors[2] } },
        vertexShader: `
            varying vec2 vP;
            void main() {
                vP = position.xy;
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
            }`,
        fragmentShader: `
            uniform float uTime, uGalaxy;
            uniform vec3 uTint;
            varying vec2 vP;
            void main() {
                float radius = length(vP);
                float base = exp(-.09 * radius * radius) * .13;
                float rim = exp(-2. * abs(radius - 4.35)) * .06;
                float gain = smoothstep(0., 1.9, uTime) * (1. - uGalaxy);
                gl_FragColor = vec4(uTint * gain * (base + rim), 1.0);
            }`
    }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -.44;
    scene.add(floor);

    const dust = [];
    for (let i = 0; i < 1250 * density; i++) {
        const angle = rand() * TAU;
        const r = rand() * 6.4;
        const x = Math.cos(angle) * r, z = Math.sin(angle) * r;
        dust.push({
            point: [x, -.3 - rand() * .58, z], color: colors[i % 3],
            seed: rand(), tier: rand() > .9 ? 1 : 0, power: rand() * .22,
            target: [x * 3, rand() * -18, z * 3]
        });
    }
    sparks(stage, dust);
}
