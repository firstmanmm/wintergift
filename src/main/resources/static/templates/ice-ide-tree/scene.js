import * as THREE from 'three';
import { stage, randomSequence, height, radius, TAU } from '../shared/stage.js';
import { atmosphere, crown, sparks, strands } from '../shared/light.js';
import { editor } from './editor.js';

let active;

function iceTree(stage) {
    const rand = randomSequence(2806);
    const { density } = stage;
    const colors = [0x207aff, 0x43bdff, 0x255aff, 0x6dcfff, 0x2772ff].map(c => new THREE.Color(c));
    const points = [], arcs = [];
    const pick = () => colors[Math.floor(rand() * colors.length)];
    const tiers = () => {
        const n = rand();
        return n < .03 ? 2 : n < .255 ? 1 : 0;
    };
    function dust(point, power = 1) {
        const tier = tiers();
        points.push({ point, seed: rand(), color: pick(), tier, power: power * (.52 + rand() * .79) });
    }

    // Twelve tilted annuli. The small amplitude differences prevent a rigid grid.
    for (let i = 0; i < 12; i++) {
        const f = i / 12;
        const r = radius(f);
        const tilt = i * .61 + .69;
        const band = (a, dr = 0, dy = 0) => [
            (r + dr) * Math.cos(a),
            .31 + (height - .41) * f + r * (.09 * Math.sin(a + tilt) + .016 * Math.cos(2 * a + tilt)) + dy,
            (r + dr) * Math.sin(a)
        ];
        const count = Math.round((42 + r * 37) * density);
        for (let j = 0; j < count; j++) {
            const a = rand() * TAU;
            const spread = .17 + .86 * rand() * rand();
            dust(band(a, (rand() - .5) * spread, (rand() - .5) * spread));
        }
        for (let j = 0; j < 5; j++) {
            const start = rand() * TAU;
            const length = .93 + rand() * 3;
            const dr = (rand() - .5) * .25;
            arcs.push({
                count: 90, color: pick(), power: .19 + rand() * .37,
                path: t => band(start + t * length, dr, (t - .5) * .32)
            });
        }
    }

    // Silk trails drift between the rings, their brightest dust along the crests.
    function spiral(f, offset) {
        const a = f * TAU * 4.45 + offset;
        const r = radius(f) * 1.035;
        return [r * Math.cos(a), f * height + .06, r * Math.sin(a)];
    }
    for (let i = 0; i < 24; i++) {
        const offset = (i % 3) * TAU / 3 + rand() * .54;
        const start = rand() * .79;
        const length = Math.min(1 - start, .13 + rand() * .28);
        arcs.push({
            count: 140, path: t => spiral(start + length * t, offset),
            color: pick(), power: .15 + rand() * .38
        });
        for (let j = 0; j < 16 * density; j++) {
            dust(spiral(start + rand() * length, offset + rand() * .19), .81);
        }
    }
    // A sparse outer fringe and an especially fine, tight crown of light.
    for (let i = 0; i < 164 * density; i++) {
        const f = rand(), a = rand() * TAU, r = radius(f) + (rand() - .68) * 3.3;
        dust([r * Math.cos(a), height * f, r * Math.sin(a)], .67);
    }
    for (let i = 0; i < 52 * density; i++) dust(spiral(1 - rand() * .073, rand() * TAU), .64);
    sparks(stage, points);
    strands(stage, arcs);
    atmosphere(stage);
    crown(stage);
    return points.length;
}

function comets(world) {
    const rand = randomSequence(712);
    const points = [], arcs = [];
    const blue = new THREE.Color(0x298dff);
    const ice = new THREE.Color(0x64cfff);
    const orbit = new THREE.Group();
    for (let i = 0; i < 3; i++) {
        const r = (world.density < 1 ? 4.68 : 5.12) - i * 1.19;
        function path(t, spread = 0) {
            const angle = i * 2.78 + t * 4.42;
            return [
                Math.cos(angle) * (r + spread),
                1.68 + i * 2.85 + Math.sin(angle + i * .87) * 1.24 + spread,
                Math.sin(angle) * (r + spread)
            ];
        }
        for (const d of [0, .036, -.066]) {
            arcs.push({
                path: t => path(t, d * Math.sin(Math.PI * t)), count: 168,
                color: d ? blue : ice, power: d ? .44 : .96,
                taper: t => t * t * (1 - Math.max(0, (t - .89) / .11))
            });
        }
        for (let j = 0; j < 114 * world.density; j++) {
            const t = Math.sqrt(rand());
            const head = j === 0;
            points.push({
                point: head ? path(.9) : path(t, (rand() - .5) * .62 * (1.1 - t)),
                color: head ? ice : blue, seed: head ? .89 : rand(), tier: head ? 2 : 0,
                power: head ? 1 : t * t * .77
            });
        }
    }
    for (let i = 0; i < 490 * world.density; i++) {
        const angle = rand() * TAU, r = 3.85 + rand() * 2.36;
        points.push({
            point: [r * Math.cos(angle), -.49 + rand() * rand() * .88, r * Math.sin(angle)],
            color: rand() < .4 ? ice : blue, seed: rand(), tier: rand() < .09 ? 1 : 0,
            power: rand() * .57
        });
    }
    orbit.add(sparks(world, points), strands(world, arcs));
    world.tree.add(orbit);
    return orbit;
}

export function mount(container, giftData = {}, hooks = {}) {
    dispose();
    active = stage(container, hooks, world => {
        const count = iceTree(world);
        const orbit = comets(world);
        const code = !world.preview && giftData.config?.showIdeCode !== false
            ? editor(container, count, world) : null;
        return {
            update(time) {
                world.tree.rotation.y = .083 * time;
                orbit.rotation.y = -.39 * time;
                code?.update(time);
            },
            dispose() {
                code?.dispose();
            }
        };
    });
    return active;
}

export function dispose() {
    active?.dispose();
    active = undefined;
}
