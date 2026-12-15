import * as THREE from 'three';
import { stage, randomSequence, TAU, clamp } from '../shared/stage.js';

let active;
const shore = -.47;
const additive = { transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending };
const colors = [0xffb742, 0x398dff, 0xff265b, 0x9649ff].map(hex => new THREE.Color(hex));

// A distant waterfront, generated once. The same lights are sampled in the water.
function skyline() {
    const random = randomSequence(7820);
    const canvas = document.createElement('canvas');
    canvas.width = 4096;
    canvas.height = 384;
    const pen = canvas.getContext('2d');
    function rect(color, x, y, w, h) {
        pen.fillStyle = color;
        pen.fillRect(x, canvas.height - y - h, w, h);
    }
    function tower(x, width, height, layer, spire) {
        const body = ['#263151', '#141d36', '#0b1124'][layer];
        const rim = ['#374263', '#273356', '#161e36'][layer];
        const golden = random() < .38;
        rect(body, x, 0, width, height);
        rect(rim, x, 0, width * .2, height);
        rect(rim, x, height, width, 1.6);
        rect(body, x + width * .3, height, width * .44, 5 + random() * 5);
        const step = 5 + layer;
        for (let floor = 5; floor < height - 3; floor += step) {
            if (random() < .26) continue;
            for (let col = 3; col < width - 2; col += step) {
                if (random() < .51) continue;
                pen.globalAlpha = (.15 + random() * .81) * (layer ? .94 : .5);
                rect(golden ? '#ffc586' : '#a5d7ff', x + col, floor, 2.9, 2);
            }
        }
        pen.globalAlpha = 1;
        if (!spire) return;
        let top = height;
        const trim = golden ? '#ffac51' : '#7fc5ff';
        rect(trim, x, 0, 1.3, height);
        for (let k = 1; k <= 3; k++) {
            const offset = k * width * .12;
            rect(body, x + offset, top, width - 2 * offset, 10);
            rect(trim, x + offset, top + 9, width - 2 * offset, 1.4);
            top += 10;
        }
        rect(rim, x + width / 2, top, 2, 42);
        rect('#ff5c50', x + width / 2 - 1, top + 42, 4, 3);
    }
    for (let layer = 0; layer < 3; layer++) {
        for (let x = 0; x < canvas.width;) {
            const width = 12 + random() * (layer ? 61 : 33);
            const height = (Math.sin(x * .018) * .22 + .82) * (48 + random() * 102) / (1 + .49 * layer);
            tower(x, width, height, layer, false);
            x += width + random() * 5;
        }
        if (layer === 1) {
            for (const center of [474, 1080, 1570, 1890, 2305, 2660, 3120, 3530]) {
                tower(center - 78, 58, 105 + 76 * random(), 1, false);
                tower(center, 53, 163 + 95 * random(), 1, true);
                tower(center + 57, 38, 85 + 69 * random(), 1, false);
            }
        }
    }
    rect('#131b32', 0, 0, canvas.width, 6);
    for (let i = 0; i < 980; i++) {
        const x = random() * canvas.width;
        rect(i % 3 ? '#ffc271' : '#8dd9ff', x, 3 + random() * 3, 1.5 + random() * 5, 1.6);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
}

const screenVertex = `
    varying vec2 vP;
    void main(){
        vP = position.xy;
        gl_Position = vec4(position.xy, .999, 1.);
    }`;

function waterfront({ scene, uniforms, density }) {
    const city = skyline();
    const lights = Array.from({ length: 8 }, () => new THREE.Vector4());
    const sky = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
        uniforms: { ...uniforms, city: { value: city }, lights: { value: lights }, shore: { value: shore } },
        depthWrite: false,
        vertexShader: screenVertex,
        fragmentShader: `
            varying vec2 vP;
            uniform sampler2D city;
            uniform float uTime, uAspect, shore;
            uniform vec4 lights[8];
            float hash(vec2 p) {
                vec3 q = fract(p.xyx * vec3(.1031, .103, .0973));
                q += dot(q, q.yzx + 33.33);
                return fract((q.x + q.y) * q.z);
            }
            void main() {
                float x = vP.x;
                float h = vP.y - shore;
                float y = abs(h);
                float ripple = 1.;
                if (h < 0.) {
                    float wave = floor(y * 470.);
                    float phase = hash(vec2(wave, 7.)) * 6.283;
                    float chop = sin(x * 37. + uTime * 1.8 + phase);
                    float n = hash(vec2(floor(x * 80.), wave));
                    x += (.006 + y * .095) * (chop + sin(phase) + .5 * n);
                    ripple = max(.025, .27 + .24 * chop + .14 * sin(uTime * 1.7 + phase) + .38 * (n - .5));
                    y *= 1.16 + .23 * n;
                }
                float glow = exp(-3.55 * y);
                vec3 night = vec3(.0052, .0072, .0157);
                vec3 horizon = mix(vec3(.031, .084, .24), vec3(.098, .053, .16), smoothstep(-.8, .9, x));
                vec3 sky = night + horizon * glow;
                sky += vec3(.26, .087, .02) * glow * glow * exp(-x * x * 2.);
                vec3 wash = vec3(0.);
                for (int i = 0; i < 8; ++i) {
                    float d = (x - lights[i].w) * uAspect;
                    wash += lights[i].rgb / (1. + d*d * (h < 0. ? 87. : 5.4));
                }
                float u = x * clamp(uAspect, .77, 2.) * .231 + .5;
                vec4 buildings = texture2D(city, vec2(u, y * 2.32));
                vec3 cityLight = buildings.rgb + vec3(.003, .005, .010);
                float edge = 1. - .26 * vP.x * vP.x;
                if (h > 0.) {
                    sky += wash * .12 * exp(-3.3 * (y - .65) * (y - .65));
                    sky = mix(sky, cityLight, buildings.a);
                } else {
                    vec3 reflection = mix(horizon * .43, cityLight, buildings.a);
                    sky = night + (reflection + wash * .54) * ripple * exp(-3.1 * y);
                }
                gl_FragColor = vec4(sky * edge, 1.);
            }`
    }));
    sky.frustumCulled = false;
    sky.renderOrder = -1;
    scene.add(sky);
    const random = randomSequence(1987);
    const stars = [];
    for (let i = 0; i < 1190 * density * density; i++) stars.push(random() * 2 - 1, random() * 1.17 - .17, random());
    const space = new THREE.BufferGeometry();
    space.setAttribute('position', new THREE.Float32BufferAttribute(stars, 3));
    const field = new THREE.Points(space, new THREE.ShaderMaterial({
        ...additive, uniforms,
        vertexShader: `
            varying float vLight;
            uniform float uScale, uTime;
            void main(){
                float a = position.z;
                gl_Position = vec4(position.xy, .99, 1.);
                gl_PointSize = max(2., uScale * (3. + 10. * a*a*a*a));
                vLight = (.08 + a*a*a*a * .32) * (.76 + .24 * sin(3. * uTime + a * 718.));
            }`,
        fragmentShader: `
            varying float vLight;
            void main(){
                vec2 p = gl_PointCoord - .5;
                gl_FragColor = vec4(vec3(.39, .66, 1.) * vLight * exp(-dot(p,p)*62.), 1.);
            }`
    }));
    field.frustumCulled = false;
    scene.add(field);
    return { lights, dispose: () => city.dispose() };
}

const particleFragment = `
    varying vec3 vLight;
    void main(){
        vec2 p = gl_PointCoord * 2. - 1.;
        float d2 = dot(p, p);
        if (d2 > 1.) discard;
        vec3 light = vLight * (1.3 * exp(-d2 * 24.) + .16 * exp(-d2 * 5.));
        light += vec3(.36 * length(vLight) * exp(-d2 * 98.));
        gl_FragColor = vec4(light, 1.);
    }`;

// 'info' encodes trail age, seed, color band and brightness. The shaft and
// detached embers use the same analytical trajectory, even on slow devices.
const shellVertex = `
    uniform float uTime, uAspect, uScale, start, flight, style, automatic;
    uniform vec4 target;
    uniform vec3 primary, secondary;
    attribute vec4 info;
    varying vec3 vLight;
    void main() {
        float seed = info.y, band = info.z;
        float age = uTime - start - flight;
        float depth = projectionMatrix[1][1] + target.z;
        float radius = target.w * min(1., uAspect * 1.38);
        vec3 center = vec3(vec2(target.x * uAspect, target.y) * depth / projectionMatrix[1][1], -depth);
        vec3 p = center;
        float power = info.w;
        float size = 11.;
        vec3 color = mix(primary, secondary, max(0., band));
        if (band < -1.5) {
            // Flash at the apogee, before the first sparks separate.
            power *= step(0., age) * exp(-max(0., age) * 11.);
            size = 173.;
            color = primary + vec3(.15, .117, .08);
        } else if (band < 0.) {
            float t = age + flight - info.x;
            float f = clamp(t / flight, 0., 1.);
            float falloff = exp(-info.x * 7.);
            p.x = mix(center.x * .45, center.x, f) + .052 * sin(3.14159 * f + target.x * 5.) * (1. - f);
            p.y = mix(-.49, center.y, f * (2. - f));
            p.z = mix(-projectionMatrix[1][1], center.z, f);
            p += position * info.x * .077;
            size = info.x == 0. ? 32. : (6. + seed * 7.);
            power *= step(0., t) * (1. - step(flight, t)) * falloff;
            color = mix(vec3(1., .49, .096), primary, .26);
        } else {
            bool willow = style < .5;
            float trail = willow ? 1.07 : .47;
            float lag = info.x * trail * (.57 + .46 * seed);
            float t = max(0., age - lag);
            float lifetime = (willow ? 2.54 : 1.73) * (.71 + seed * .41);
            float drag = willow ? 1.59 : 2.49;
            float gravity = willow ? .41 : .138;
            float speed = 1. - exp(-drag * t);
            // Exact integral of dv/dt = -drag*v + g. The third component
            // carries each star toward or away from the perspective camera.
            vec3 direction = position;
            if (style > 1.5) {
                float a = .4 * target.x + .09 * t;
                direction.xy = mat2(cos(a), sin(a), -sin(a), cos(a)) * direction.xy;
            }
            p += direction * speed * radius;
            p.y -= gravity * (t - speed / drag);
            p.x += t*t * .013;
            float flicker = .87 + .23 * sin(15. * t + seed * 465.);
            power *= smoothstep(.003, .175, t) * (1. - smoothstep(lifetime * .47, lifetime, age));
            power *= (1. - info.x) * (1. - info.x) * flicker;
            #ifdef FILAMENT
                power *= .63;
            #else
                float spread = info.x * .029;
                p.x += spread * sin(info.w * 465.);
                p.y += spread * cos(info.w * 931.);
                size = info.x == 0. ? 11. + 6. * seed : 6. + seed * 5.;
            #endif
        }
        vLight = color * power * clamp(2.75 / -p.z, .69, 1.21) * smoothstep(-.5, -.38, p.y);
        gl_PointSize = max(1., size * uScale * min(1., uAspect * 1.45));
        gl_Position = projectionMatrix * vec4(p, 1.);
        // Dim background trails behind the year without dimming touch launches.
        float cycle = mod(uTime, 10.);
        float focus = smoothstep(2.98, 3.57, cycle) * (1. - smoothstep(5.78, 6.97, cycle));
        vec2 ndc = gl_Position.xy / gl_Position.w;
        vec2 delta = abs(vec2(ndc.x * uAspect, ndc.y - .20));
        vec2 dist = max(vec2(0.), delta - vec2(1.45, .42) * min(.424, .49 * uAspect));
        vLight *= 1. - .962 * automatic * focus * (1. - smoothstep(0., .16, length(dist)));
        #ifndef FILAMENT
            if (power < .001) gl_Position = vec4(2., 2., 2., 1.);
        #endif
    }`;

function geometry(points) {
    const data = new THREE.InterleavedBuffer(new Float32Array(points), 7);
    const shape = new THREE.BufferGeometry();
    shape.setAttribute('position', new THREE.InterleavedBufferAttribute(data, 3, 0));
    shape.setAttribute('info', new THREE.InterleavedBufferAttribute(data, 4, 3));
    return shape;
}

function shellGeometry(style, density) {
    const random = randomSequence(546 + 900 * style);
    const points = [], lines = [];
    const count = Math.round([139, 263, 188][style] * density);
    const steps = [15, 6, 5][style];
    for (let i = 0; i < count; i++) {
        const seed = random();
        const angle = i * 2.39996 + random() * .17;
        const band = style === 2 ? i % 2 : (i % 6 ? 0 : 1);
        const y = style === 0 ? random() * 1.34 - .36 : random() * 2 - 1;
        const radial = Math.sqrt(1 - Math.min(1, y * y));
        const speed = style === 0 ? .62 + .57 * random() : .73 + .31 * random();
        const v = new THREE.Vector3(Math.cos(angle) * radial, y, Math.sin(angle) * radial);
        v.multiplyScalar(speed);
        if (style === 2) {
            const a = i / count * TAU;
            v.set(Math.cos(a), Math.sin(a), .061 * random()).multiplyScalar(band ? .68 : 1);
            v.applyAxisAngle(new THREE.Vector3(1, 0, 0), band ? .68 : -.52);
        }
        const pos = v.toArray();
        const power = .64 + random() * 1.09;
        points.push(...pos, 0, seed, band, power);
        for (let j = 0; j < steps; j++) {
            lines.push(...pos, j / steps, seed, band, power, ...pos, (j + 1) / steps, seed, band, power);
            points.push(...pos, (j + random()) / steps, seed, band, .32 + random() * 1.23);
        }
    }
    points.push(0, 0, 0, 0, 0, -2, .87, 0, 0, 0, 0, 0, -1, 2.1);
    for (let i = 1; i <= 140; i++) {
        points.push(random() * 2 - 1, random() - .5, random(), i / 260, random(), -1, .19 + random() * .38);
    }
    for (let i = 0; i < 20; i++) {
        lines.push(0, 0, 0, i / 67, 0, -1, .77, 0, 0, 0, (i + 1) / 67, 0, -1, .77);
    }
    return { points: geometry(points), lines: geometry(lines) };
}

// Reuse a bounded set of shells. Bursts only update uniforms and choose a shared mesh.
function shell(world, shapes, clock, automatic) {
    const uniforms = {
        ...world.uniforms, uTime: clock,
        automatic: { value: automatic ? 1 : 0 },
        start: { value: 0 }, flight: { value: 0 }, style: { value: 0 },
        primary: { value: colors[0] }, secondary: { value: colors[1] }, target: { value: new THREE.Vector4() }
    };
    const points = new THREE.Points(shapes[0].points, new THREE.ShaderMaterial({
        ...additive, uniforms, vertexShader: shellVertex, fragmentShader: particleFragment
    }));
    const lines = new THREE.LineSegments(shapes[0].lines, new THREE.ShaderMaterial({
        ...additive, uniforms, defines: { FILAMENT: 1 }, vertexShader: shellVertex,
        fragmentShader: 'varying vec3 vLight; void main(){ gl_FragColor = vec4(vLight, 1.); }'
    }));
    points.frustumCulled = lines.frustumCulled = false;
    world.scene.add(lines, points);
    let end = -1;
    return {
        fire(time, x, y, style, tint, radius, travel = 1.04, depth = 0) {
            uniforms.target.value.set(x, y, depth, radius);
            uniforms.start.value = time;
            uniforms.flight.value = travel;
            uniforms.style.value = style;
            uniforms.primary.value = colors[tint];
            uniforms.secondary.value = style === 0 ? colors[0] : colors[(tint + (style === 2 ? 2 : 1)) % 4];
            points.geometry = shapes[style].points;
            lines.geometry = shapes[style].lines;
            end = time + travel + (style === 0 ? 3 : 2);
        },
        update(time, lights, slot) {
            const age = time - uniforms.start.value - uniforms.flight.value;
            points.visible = time >= uniforms.start.value && time < end;
            lines.visible = points.visible;
            if (points.visible && age >= 0 && slot < lights.length) {
                const c = uniforms.primary.value;
                const energy = .66 * Math.exp(-age * 1.43);
                lights[slot++].set(c.r * energy, c.g * energy, c.b * energy, uniforms.target.value.x);
            }
            return slot;
        },
        clear() { end = -1; }
    };
}

function newYear({ scene, uniforms, density }, clock) {
    // Space lights by arc length so that the curves look as crisp as the straights.
    const two = new THREE.Path(), zero = new THREE.Path(), seven = new THREE.Path();
    two.moveTo(0, .27);
    two.bezierCurveTo(.07, .68, .81, .53, .536, .102);
    two.quadraticCurveTo(.46, -.015, .004, -.5);
    two.lineTo(.59, -.5);
    zero.absellipse(.301, 0, .302, .505, 0, TAU);
    seven.moveTo(-.016, .49);
    seven.lineTo(.59, .49);
    seven.lineTo(.123, -.5);
    const random = randomSequence(745);
    const points = [];
    [two, zero, two, seven].forEach((path, index) => {
        const count = Math.round(path.getLength() * 62 * Math.sqrt(density));
        const arc = path.getSpacedPoints(count);
        arc.forEach((p, i) => {
            const tangent = path.getTangentAt(i / count);
            for (let j = 0; j < 5; j++) {
                const core = j < 2;
                const dx = core ? (j - .5) * .032 : (random() - .5) * .115;
                const dy = core ? j * .01 : (random() - .5) * .045;
                points.push((index - 1.5) * .792 + p.x - .3 + tangent.y * dx + tangent.x * dy,
                    p.y - tangent.x * dx + tangent.y * dy, index - 1.5,
                    random(), random(), core ? 1 : .26, random());
            }
        });
    });
    const year = new THREE.Points(geometry(points), new THREE.ShaderMaterial({
        ...additive, uniforms: { ...uniforms, uTime: clock },
        vertexShader: `
            uniform float uTime, uAspect, uScale;
            attribute vec4 info;
            varying vec3 vLight;
            void main() {
                float age = mod(uTime, 10.) - 2.78;
                float f = clamp((age - info.w * .16) * 1.33, 0., 1.);
                float u = 1. - f;
                float rise = 1. - u * u * u;
                float drift = max(0., age - 2.21 - info.y * 1.29);
                float energy = smoothstep(0., .76, f) * (1. - smoothstep(.13, 1.87, drift));
                float scale = min(.357 + smoothstep(1., 1.75, uAspect) * .067, .486 * uAspect);
                vec2 p = mix(vec2(position.z * .11, -.23), position.xy, rise);
                p += vec2(info.x - .5, info.y - .5) * (1. - rise) * .43;
                p.xy *= scale * (1. + .017 * sin(age * 1.5));
                p.y += .20 + .008 * sin(info.y * 83. + age) - .157 * drift * drift;
                p.x += (info.w - .38) * drift * .16;
                p.x /= uAspect;
                gl_Position = vec4(p, 0., 1.);
                float pulse = .84 + .48 * sin(8. * age + info.x * 516.);
                gl_PointSize = max(1., uScale * mix(7., 19., info.x * info.x) * min(1., uAspect * 1.35));
                vLight = vec3(1., .396 + .16 * info.w, .047) * energy * pulse * info.z * 1.22;
            }`,
        fragmentShader: particleFragment
    }));
    year.frustumCulled = false;
    scene.add(year);
    return t => { year.visible = t % 10 >= 2.78 && t % 10 < 8.25; };
}

// The first salvos frame the date. Later volleys leave space for personal launches.
const score = [
    // launch, x, y, style (willow, peony, rings), palette, radius, flight
    [0, -.39, .31, 1, 1, .47, .93],
    [.31, .37, .29, 0, 0, .63, .97],
    [1.28, -.18, .48, 2, 3, .47, .91],
    [1.91, 0, .2, 1, 0, .38, .91],
    [2.36, -.65, .444, 0, 0, .52, .95],
    [2.54, .64, .43, 1, 2, .436, 1.02],
    [3.04, -.492, -.088, 1, 1, .264, .76],
    [3.07, .48, -.094, 2, 3, .292, .81],
    [4.37, .67, .11, 0, 0, .49, .91],
    [5.03, -.64, .34, 1, 2, .49, 1.04],
    [5.94, .29, .39, 2, 1, .44, .82],
    [6.74, -.17, .19, 0, 0, .57, .91],
    [7.38, .52, .12, 1, 3, .42, .79],
    [8.26, -.48, .35, 2, 2, .41, 1.12],
    [8.94, .08, .43, 1, 1, .49, 1.11]
];

function festival(world) {
    const { scene, controls, canvas, signal, preview, camera, density } = world;
    scene.background = new THREE.Color('#030612');
    controls.enabled = false;
    canvas.style.touchAction = preview ? 'pan-y' : 'manipulation';
    canvas.style.cursor = 'crosshair';
    const harbor = waterfront(world);
    const clock = { value: 0 };
    const shapes = [0, 1, 2].map(style => shellGeometry(style, density));
    const automatic = harbor.lights.map(() => shell(world, shapes, clock, true));
    const manual = Array.from({ length: 7 }, () => shell(world, shapes, clock));
    const updateYear = newYear(world, clock);
    let next = 0, index = 0, cycle = 0, sequence = 0;
    let offset = preview ? -2.8 : 0;

    // The shell center is the intersection of the screen ray and a randomly
    // selected depth plane. Using the canvas bounds also handles CSS offsets.
    function launch(x, y, delay = 0) {
        const style = sequence++ % 3;
        const color = style === 0 ? 0 : 1 + Math.floor(Math.random() * 3);
        manual[index++ % manual.length].fire(clock.value + delay, x, y, style, color,
            .39 + Math.random() * .19, .72 + Math.random() * .31, Math.random() * .55 - .28);
    }
    let down;
    canvas.addEventListener('pointerdown', event => {
        if (event.isPrimary && event.button === 0) down = [event.clientX, event.clientY];
    }, { signal });
    canvas.addEventListener('pointercancel', () => { down = null; }, { signal });
    canvas.addEventListener('pointerup', event => {
        if (!down || !event.isPrimary) return;
        const distance = Math.hypot(event.clientX - down[0], event.clientY - down[1]);
        down = null;
        if (distance > 9) return;
        const box = canvas.getBoundingClientRect();
        const x = 2 * (event.clientX - box.left) / box.width - 1;
        const y = 1 - 2 * (event.clientY - box.top) / box.height;
        if (y > shore) launch(x, y);
    }, { signal });

    return {
        trigger() {
            for (let i = 0; i < 5; i++) launch((i - 2) * .31, .53 - Math.abs(i - 2) * .179, i * .19);
        },
        update(time) {
            clock.value = time + offset;
            const now = clock.value;
            const portrait = clamp((.91 - camera.aspect) * 2.6);
            while (cycle * 10 + score[next][0] <= now) {
                const [at, x, y, base, tone, radius, duration] = score[next];
                const start = cycle * 10 + at;
                if (now - start < 4.25) {
                    const style = cycle ? Math.floor(Math.random() * 3) : base;
                    const color = cycle && style !== 0 ? 1 + Math.floor(Math.random() * 3) : tone;
                    const framing = at > 2 && at < 5.5;
                    const height = framing ? y + (y > .12 ? .14 : -.08) * portrait : y;
                    automatic[(score.length * cycle + next) % automatic.length].fire(
                        start, cycle % 2 === 0 ? x : -x, height, style, style === 0 ? 0 : color, radius,
                        duration, .27 * Math.cos(next * 2.4));
                }
                if (++next === score.length) { next = 0; cycle++; }
            }
            let slot = 0;
            for (const burst of manual) slot = burst.update(now, harbor.lights, slot);
            for (const burst of automatic) slot = burst.update(now, harbor.lights, slot);
            for (; slot < harbor.lights.length; slot++) harbor.lights[slot].set(0, 0, 0, 0);
            updateYear(now);
        },
        replay() {
            next = index = cycle = sequence = offset = 0;
            for (const burst of [...automatic, ...manual]) burst.clear();
        },
        dispose() {
            harbor.dispose();
            for (const shape of shapes) {
                shape.lines.dispose();
                shape.points.dispose();
            }
        }
    };
}

export function mount(container, giftData = {}, hooks = {}) {
    dispose();
    active = stage(container, hooks, festival);
    return active;
}

export function dispose() {
    active?.dispose();
    active = undefined;
}
