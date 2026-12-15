import * as THREE from 'three';
import { stage, randomSequence, height, radius, TAU, clamp, ease } from '../shared/stage.js';
import { atmosphere, crown, sparks, strands } from '../shared/light.js';
import { postcards } from '../shared/postcards.js';

let active;

function starlight(world) {
    const random = randomSequence(4563);
    const lights = [0xf7c96e, 0xffac45, 0xffb650, 0xff940e, 0xfff1d6, 0x5bb8ff]
        .map(hex => new THREE.Color(hex));
    const points = [], arcs = [];
    function spiral(f, offset, drift) {
        const a = f * TAU * 5.67 + offset;
        const r = radius(f) * drift;
        return [r * Math.cos(a), f * (height - .36) + .16, r * Math.sin(a)];
    }
    for (let i = 0; i < 3430 * world.density; i++) {
        const f = random();
        const offset = i % 2 * Math.PI + random() * (i % 3 ? .79 : TAU);
        const dr = .85 + random() * .28;
        const angle = random() * TAU;
        const radial = 3 + random() * 22;
        const n = random();
        points.push({
            point: spiral(f, offset, dr),
            target: [Math.cos(angle) * radial, height / 2 + (random() - .5) * 28, Math.sin(angle) * radial],
            color: lights[Math.floor(random() * lights.length)],
            seed: random(), tier: n > .983 ? 2 : n > .786 ? 1 : 0,
            power: .31 + random() * .61
        });
    }
    for (let i = 0; i < 52; i++) {
        const begin = random() * .91;
        const span = Math.min(1 - begin, .11 + random() * .28);
        const offset = i % 2 * Math.PI + random() * .82;
        const drift = .95 + random() * .15;
        arcs.push({
            path: t => spiral(begin + t * span, offset, drift),
            count: 94, color: lights[i % 5], power: .17 + random() * .52
        });
    }
    sparks(world, points);
    strands(world, arcs);
    atmosphere(world, true);
    crown(world, true);
}

function star({ tree }) {
    const vertices = [], colors = [];
    const rim = [];
    for (let i = 0; i < 10; i++) {
        const a = TAU * i / 10;
        const r = i % 2 === 0 ? .76 : .344;
        rim.push([r * Math.sin(a), r * Math.cos(a), 0]);
    }
    for (const side of [-1, 1]) {
        for (let i = 0; i < 10; i++) {
            vertices.push(0, 0, side * .235, ...rim[i], ...rim[(i + 1) % 10]);
            const dark = (1 - Math.cos(i * TAU / 10)) * .13;
        const value = i % 2 ? [1.78, 1.01, .29] : [.81 - dark, .31 - dark, .016];
            colors.push(...value.map(c => c * 1.43), ...value, ...value);
        }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    const gem = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
        vertexColors: true, side: THREE.DoubleSide
    }));
    gem.position.y = height + .09;
    tree.add(gem);
    return gem;
}

function gallery(world, photos) {
    const { camera } = world;
    const cards = postcards(world, photos?.length ? photos.slice(0, 6) : Array(6).fill(null));

    const local = new THREE.Vector3();
    const total = cards.length;
    return (time, mix) => {
        const portrait = camera.aspect < .93;
        const cols = Math.min(total, portrait ? 2 : 3);
        const rows = Math.ceil(total / cols);
        const goldenAngle = Math.PI * (3 - Math.sqrt(5));
        const tanHalfFov = Math.tan(camera.fov * Math.PI / 360) / camera.zoom;
        cards.forEach((card, i) => {
            // Hang each print on a spiral, with its emulsion facing the viewer.
            const f = total === 1 ? .48 : .135 + .621 * i / (total - 1);
            const a = i * goldenAngle + .12 - world.tree.rotation.y;
            const r = radius(f) + (portrait ? .25 : .68);
            card.position.set(r * Math.cos(a), f * height + .14, r * Math.sin(a));
            const open = Math.max(mix, ease((time - 2.81 - f * 2.59) / 1.01));
            card.visible = open > .02;

            // Place the memory gallery on a shallow spherical cap about the
            // camera. Real depth, perspective and a little orbital drift keep
            // the prints clear of each other when the viewer rotates the sky.
            const row = Math.floor(i / cols);
            const rowCount = Math.min(cols, total - row * cols);
            const column = i % cols - (rowCount - 1) / 2;
            const dx = column * (portrait ? .84 : .54);
            const dy = (row - (rows - 1) / 2) * (portrait ? -.38 : -.55) + .055;
            const distance = 17.7 - 3 * Math.abs(dx) + Math.sin(i * 4 + time * .45) * 1.15;
            const half = tanHalfFov * distance;
            local.set(half * camera.aspect * (dx + .024 * Math.sin(i + time * .63)),
                half * (dy + .027 * Math.cos(time * .57 + i)), -distance);
            local.applyQuaternion(camera.quaternion).add(camera.position);
            card.position.lerp(local, mix);
            const depth = Math.sin(a) * r;
            card.material.color.setScalar(THREE.MathUtils.lerp(.76 + .074 * depth, 1, mix));
            const gallerySize = Math.min((portrait ? .59 : .418) * camera.aspect, portrait ? .266 : .36) * half;
            const scale = THREE.MathUtils.lerp(1.47, gallerySize, mix);
            card.scale.setScalar(open * scale);
            card.quaternion.copy(camera.quaternion);
            card.rotateY(-mix * dx * .27);
            card.rotateZ(.12 * Math.sin(i * 5 + .57 * time) + .05 * (i % 2 ? 1 : -1));
        });
    };
}

export function mount(container, giftData = {}, hooks = {}) {
    dispose();
    active = stage(container, hooks, world => {
        starlight(world);
        const gem = star(world);
        const updateCards = gallery(world, giftData.photos);
        let isGalaxy = false, progress = 0;
        function setGalaxy(open) {
            isGalaxy = open;
            hooks.onGalaxyChange?.(open);
        }
        return {
            update(time, delta) {
                progress = clamp(progress + delta * (isGalaxy ? 1 : -1) / 1.95);
                const mix = ease(progress);
                world.uniforms.uGalaxy.value = mix;
                world.tree.rotation.y = .077 * time;
                gem.scale.setScalar(ease((time - 5.16) / 1.24) * (1 - mix));
                gem.rotation.y = .48 * Math.sin(time * .74) - world.tree.rotation.y;
                updateCards(time, mix);
            },
            replay() {
                setGalaxy(false);
                progress = 0;
            },
            toggleGalaxy() {
                setGalaxy(!isGalaxy);
                return isGalaxy;
            }
        };
    });
    return active;
}

export function dispose() {
    active?.dispose();
    active = undefined;
}
