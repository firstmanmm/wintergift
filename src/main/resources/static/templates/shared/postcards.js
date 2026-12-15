import * as THREE from 'three';
import { randomSequence, TAU } from './stage.js';

// Six miniature winter landscapes. Each is drawn at display resolution once,
// then used both as the gallery image and as the photograph in a 3D print.
const palettes = [
    ['#142453', '#6384c1', '#ffc59e', '#343966', '#253462', '#14284d'],
    ['#01253f', '#047485', '#b1fcd5', '#218c88', '#10596d', '#11344b'],
    ['#6f336f', '#e67384', '#ffd089', '#a65571', '#66345e', '#432856'],
    ['#17214f', '#355697', '#d398e4', '#465797', '#2b3271', '#141839'],
    ['#6d8dbe', '#febd94', '#fff0c3', '#b37475', '#775369', '#472b44'],
    ['#012248', '#17488b', '#77e9fa', '#185aaa', '#17377d', '#0a2048']
];

function landscape(index) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 800;
    const pen = canvas.getContext('2d');
    const random = randomSequence(153 + index);
    const colors = palettes[index];
    function disk(x, y, r, color) {
        pen.fillStyle = color;
        pen.beginPath();
        pen.arc(x, y, r, 0, TAU);
        pen.fill();
    }
    function polygon(vertices, color) {
        pen.fillStyle = color;
        pen.beginPath();
        for (const p of vertices) pen.lineTo(...p);
        pen.closePath();
        pen.fill();
    }
    function fir(x, y, h, color) {
        for (let i = 0; i < 6; i++) {
            const w = h * (.067 + .022 * i);
            const base = y - h * (.69 - .133 * i);
            const triangle = [[x - w, base], [x, base - h * .34], [x + w, base]];
            polygon(triangle, color);
            polygon([triangle[0], triangle[1], [x - w * .48, base - .05 * h]], '#c8efff70');
        }
    }
    const sky = pen.createLinearGradient(0, 0, 0, 590);
    colors.slice(0, 3).forEach((color, i) => sky.addColorStop(i / 2, color));
    pen.fillStyle = sky;
    pen.fillRect(0, 0, 800, 800);
    if (index === 1 || index === 5) {
        for (let i = 0; i < 800; i++) {
            const y = 170 + 80 * Math.sin(.007 * i) + 35 * Math.cos(.014 * i);
            const light = pen.createLinearGradient(0, y - 270, 0, y + 80);
            light.addColorStop(0, '#45fdde00');
            light.addColorStop(.77, '#8dffce85');
            light.addColorStop(1, '#b8ff9900');
            pen.fillStyle = light;
            pen.fillRect(i, y - 270, 1, 360);
        }
    }
    for (let i = 0; i < 300; i++) disk(random() * 800, random() * 490, 2 * random(), '#fff8efb8');
    const x = index % 2 ? 217 : 579;
    const y = index === 4 ? 345 : 226;
    const sun = pen.createRadialGradient(x, y, 32, x, y, 192);
    sun.addColorStop(0, '#fff9c482');
    sun.addColorStop(1, '#ffdb8e00');
    disk(x, y, 192, sun);
    disk(x, y, index % 3 === 1 ? 79 : 56, '#fff9de');

    for (let i = -1; i < 6; i++) {
        const cx = 172 * i;
        const top = 272 + random() * 169;
        polygon([[cx - 244, 610], [cx, top], [cx + 270, 610]], colors[3]);
        polygon([[cx, top], [cx - 120, top + (610 - top) * .495],
            [cx - 25, top + 48], [cx - 19, top + 84], [cx + 8, top + 54],
            [cx + 87, top + (610 - top) * .325]], '#f8effb');
    }
    for (let i = 0; i < 3; i++) {
        const base = 505 + 92 * i;
        const hill = x => base + Math.cos(x * .006 + i * 2 + index) * 44;
        const ridge = [[0, 800]];
        for (let x = 0; x <= 800; x += 5) ridge.push([x, hill(x)]);
        ridge.push([800, 800]);
        polygon(ridge, i % 2 === 0 ? '#bbd4ed' : '#f5f7ff');
        if (i === 2) continue;
        for (let j = 0; j < 65; j++) {
            const x = random() * 800;
            fir(x, hill(x), 33 + random() * (72 + 55 * i), colors[i + 4]);
        }
    }
    if (index % 2 === 0) {
        const x = 290 + index * 57;
        pen.fillStyle = colors[5];
        pen.fillRect(x - 109, 527, 218, 130);
        polygon([[x - 134, 545], [x, 413], [x + 135, 545]], colors[4]);
        polygon([[x - 151, 552], [x, 392], [x + 152, 552], [x, 443]], '#fff4ef');
        pen.fillStyle = '#ffce6f';
        for (let i = 0; i < 2; i++) {
            for (let j = 0; j < 2; j++) pen.fillRect(x - 81 + i * 24, 562 + j * 24, 20, 20);
        }
        pen.fillRect(x + 23, 569, 48, 88);
        disk(x, 495, 19, '#ffe2a0');
    } else {
        fir(416, 724, 428, colors[5]);
        for (let i = 0; i < 44; i++) {
            const xx = 416 + Math.sin(i * .64) * i * 1.38;
            disk(xx, 325 + i * 8.4, 6, '#ffcf71');
        }
    }
    fir(81, 824, 349, colors[5]);
    fir(756, 827, 246, colors[4]);
    for (let i = 0; i < 176; i++) disk(random() * 800, random() * 800, random() * 4.2, '#fffeefbb');
    return canvas;
}

export function print(index, source, signal) {
    const canvas = document.createElement('canvas');
    canvas.width = 896;
    canvas.height = 1030;
    const pen = canvas.getContext('2d');
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const photo = { texture, url: source };
    function frame(image) {
        const side = Math.min(image.width, image.height);
        const cream = pen.createLinearGradient(0, 0, 896, 1030);
        cream.addColorStop(0, '#fffdf3');
        cream.addColorStop(1, '#f7dfbf');
        pen.fillStyle = cream;
        pen.fillRect(0, 0, 896, 1030);
        pen.drawImage(image, (image.width - side) / 2, (image.height - side) / 2,
            side, side, 48, 48, 800, 800);
        pen.fillStyle = '#a8794b';
        pen.textAlign = 'center';
        pen.font = 'italic 64px Georgia, serif';
        pen.fillText('Winter  ·  0' + (index + 1), 448, 964);
        texture.needsUpdate = true;
    }
    function fallback() {
        const illustration = landscape(index);
        frame(illustration);
        photo.url = illustration.toDataURL('image/jpeg', .95);
    }
    if (source) {
        const image = new Image();
        image.addEventListener('load', () => frame(image), { signal });
        image.addEventListener('error', fallback, { signal });
        image.src = source;
    } else {
        fallback();
    }
    return photo;
}

// Keep the flat prints in the post-bloom layer in both photo templates.
export function postcards({ prints, camera, signal, canvas, hooks, preview }, slots) {
    const cards = slots.map((src, index) => {
        const photo = print(index, src, signal);
        const card = new THREE.Mesh(
            new THREE.PlaneGeometry(1, 1.15),
            new THREE.MeshBasicMaterial({ map: photo.texture })
        );
        card.userData.photo = photo;
        prints.add(card);
        return card;
    });

    if (!preview) {
        const caster = new THREE.Raycaster();
        const pointer = new THREE.Vector2();
        let down;
        function pick(event) {
            const bounds = canvas.getBoundingClientRect();
            pointer.set(2 * (event.clientX - bounds.left) / bounds.width - 1,
                1 - 2 * (event.clientY - bounds.top) / bounds.height);
            caster.setFromCamera(pointer, camera);
            const [hit] = caster.intersectObjects(cards, false);
            if (hit?.object.visible) return hit.object.userData.photo;
        }
        canvas.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; }, { signal });
        canvas.addEventListener('pointercancel', () => { down = null; }, { signal });
        canvas.addEventListener('pointermove', e => {
            if (e.pointerType === 'mouse') canvas.style.cursor = pick(e) ? 'zoom-in' : 'grab';
        }, { signal });
        canvas.addEventListener('pointerup', e => {
            if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 7) return;
            const photo = pick(e);
            down = null;
            if (photo) hooks.onPhoto?.(photo.url);
        }, { signal });
    }
    return cards;
}
