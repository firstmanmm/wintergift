import { templates } from './templates.js';

export const $ = selector => document.querySelector(selector);

export function icon(name) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const use = document.createElementNS(svg.namespaceURI, 'use');
    use.setAttribute('href', '/assets/icons.svg#' + name);
    svg.classList.add('icon');
    svg.setAttribute('aria-hidden', 'true');
    svg.append(use);
    return svg;
}

export async function api(path, body) {
    const options = { cache: 'no-store' };
    if (body !== undefined) {
        options.method = 'POST';
        if (body instanceof FormData) options.body = body;
        else {
            options.body = JSON.stringify(body);
            options.headers = { 'Content-Type': 'application/json' };
        }
    }
    let response;
    try {
        response = await fetch('/api/' + path, options);
    } catch {
        throw new Error('网络连接失败，请检查网络后重试');
    }
    const data = await response.json().catch(() => null);
    if (!response.ok || !data) {
        const error = new Error(data?.message || '服务暂时不可用，请稍后重试');
        error.status = response.status;
        throw error;
    }
    return data;
}

let timer;
export function toast(message) {
    clearTimeout(timer);
    const node = $('#toast');
    const host = document.querySelector('dialog[open]') || document.body;
    host.append(node);
    node.textContent = message;
    node.classList.add('visible');
    timer = setTimeout(() => node.classList.remove('visible'), 2600);
}

for (const dialog of document.querySelectorAll('dialog')) {
    dialog.querySelector('[data-close]')?.addEventListener('click', () => dialog.close());
    dialog.addEventListener('click', event => {
        if (event.target !== dialog) return;
        const rect = dialog.getBoundingClientRect();
        if (event.clientX < rect.left || event.clientX > rect.right ||
            event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
    });
    dialog.addEventListener('close', () => {
        if (dialog.contains($('#toast'))) {
            $('#toast').classList.remove('visible');
            document.body.append($('#toast'));
        }
    });
}

let offline = false;
async function plugin(id) {
    if (!templates.has(id)) throw new Error('此模板暂不可用');
    if (!offline) {
        let timeout;
        try {
            return await Promise.race([
                import('/templates/' + id + '/scene.js'),
                new Promise((_, reject) => { timeout = setTimeout(reject, 2800); })
            ]);
        } catch {
            offline = true;
        } finally {
            clearTimeout(timeout);
        }
    }
    return import('/local-templates/' + id + '/scene.js');
}

// Each document owns a single renderer. Ignore late imports after switching templates.
let current, revealFrame, generation = 0;
function unmount() {
    cancelAnimationFrame(revealFrame);
    current?.dispose();
    current = null;
    $('#scene').replaceChildren();
}

export function stopScene() {
    generation++;
    unmount();
}

export async function runScene(data, hooks) {
    const token = ++generation;
    const container = $('#scene');
    const template = templates.get(data.templateId);
    const still = new Image();
    still.className = 'still';
    still.src = '/assets/' + template.image + '.jpg';
    still.alt = template.title;
    const switching = hooks.preview && container.hasChildNodes();
    if (switching) {
        container.classList.add('switching');
        // This also waits for an in-progress fade if the user selects a third card.
        await Promise.allSettled(container.getAnimations().map(animation => animation.finished));
        if (token !== generation) return;
    }
    unmount();
    if (hooks.preview && !switching) {
        container.classList.remove('switching');
        container.append(still);
    }
    function onReady() {
        if (token !== generation) return;
        revealFrame = requestAnimationFrame(() => {
            if (token !== generation) return;
            still.remove();
            container.classList.remove('switching');
            hooks.onReady?.();
        });
    }
    const onError = error => {
        if (token !== generation) return;
        console.warn('3D 场景不可用，已显示静态预览。', error);
        unmount();
        container.classList.remove('switching');
        container.replaceChildren(still);
        hooks.onError?.(error);
    };
    try {
        const scene = await plugin(data.templateId);
        if (token !== generation) return;
        current = scene;
        return scene.mount(container, data, { ...hooks, onReady, onError });
    } catch (error) {
        onError(error);
    }
}

window.addEventListener('pagehide', event => {
    if (!event.persisted) stopScene();
});
