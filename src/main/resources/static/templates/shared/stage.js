import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

export const TAU = 2 * Math.PI;
export const height = 11.3;
export const radius = (f) => 4.35 * Math.pow(1 - f, .88);
export const clamp = (t) => Math.max(0, Math.min(1, t));
export const ease = (t) => {
    const u = clamp(t);
    return u * u * (3 - 2 * u);
};

// Deterministic layouts keep the same ornaments in place across replays.
export function randomSequence(seed) {
    return () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 4294967296;
    };
}

export function stage(container, hooks, build) {
    const preview = !!hooks.preview;
    const mobile = window.innerWidth < 768;
    const scene = new THREE.Scene();
    const prints = new THREE.Scene();
    const tree = new THREE.Group();
    const camera = new THREE.PerspectiveCamera(40, 1, .1, 140);
    scene.background = new THREE.Color('#030712');
    scene.add(tree);
    const renderer = new THREE.WebGLRenderer({ powerPreference: 'high-performance' });
    renderer.debug.onShaderError = (gl, program) => {
        throw new Error(gl.getProgramInfoLog(program) || 'WebGL shader compilation failed');
    };
    const canvas = renderer.domElement;
    canvas.style.cssText = 'display:block;width:100%;height:100%;';
    container.append(canvas);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.03;
    const controls = new OrbitControls(camera, canvas);
    controls.enableDamping = true;
    controls.dampingFactor = .074;
    controls.enablePan = false;
    controls.minPolarAngle = 1.08;
    controls.maxPolarAngle = 1.56;
    controls.minDistance = 11;
    controls.maxDistance = 55;
    controls.enabled = !preview;
    if (preview) canvas.style.touchAction = 'auto';

    const composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    composer.addPass(new UnrealBloomPass(new THREE.Vector2(1, 1), .44, .49, .61));
    // White paper and people's faces should never seed the HDR glow.
    const photoPass = new RenderPass(prints, camera);
    photoPass.clear = false;
    photoPass.clearDepth = true;
    photoPass.enabled = false;
    composer.addPass(photoPass);
    composer.addPass(new OutputPass());

    const uniforms = {
        uTime: { value: 0 },
        uGalaxy: { value: 0 },
        uScale: { value: 1 },
        uAspect: { value: 1 }
    };
    let elapsed = preview ? 7 : 0;
    let last = 0, frameId, show, ready = false, disposed = false;
    let visible = true;
    let distance = 23.2;
    let quality = 1;
    let frameTime = 0, samples = 0;
    function resetView() {
        controls.target.set(0, 5.25, 0);
        camera.position.set(0, 10.6, distance);
        controls.update();
    }
    function resize() {
        const w = Math.max(1, container.clientWidth);
        const h = Math.max(1, container.clientHeight);
        camera.aspect = w / h;
        const narrow = window.innerWidth < 768;
        // Allow extra horizontal clearance on long portrait displays.
        const nextDistance = Math.max(narrow ? 26.5 : 23.2, 13.45 / camera.aspect);
        camera.zoom = preview && camera.aspect > .8 ? (narrow ? 1.17 : 1.045) : 1;
        camera.updateProjectionMatrix();
        if (!ready || distance !== nextDistance) {
            distance = nextDistance;
            controls.maxDistance = Math.max(55, distance * 1.5);
            resetView();
        }
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        // Bound the cost of the five bloom levels on high-density screens.
        const ratio = Math.min(dpr, Math.sqrt((narrow ? 1100000 : 2850000) / (w * h))) * quality;
        renderer.setPixelRatio(ratio);
        renderer.setSize(w, h, false);
        composer.setSize(canvas.width, canvas.height);
        uniforms.uAspect.value = camera.aspect;
        uniforms.uScale.value = canvas.height / 800;
    }
    function replay() {
        elapsed = 0;
        last = 0;
        show.replay?.();
    }
    function tick(now) {
        if (disposed || document.hidden || !visible) {
            last = 0;
            return;
        }
        try {
            const delta = last ? (now - last) / 1000 : 0;
            last = now;
            // On slower phones prefer a smaller post-processing buffer over
            // skipping frames. Ignore startup stalls and suspended tabs.
            if (mobile && delta > 0 && delta < .2 && renderer.getPixelRatio() > 1.16) {
                frameTime += delta;
                if (++samples === 60) {
                    if (frameTime > 1.48) {
                        quality *= .85;
                        resize();
                    }
                    frameTime = samples = 0;
                }
            }
            elapsed += delta;
            uniforms.uTime.value = elapsed;
            controls.update();
            show.update(elapsed, delta);
            composer.render();
            if (!ready) {
                ready = true;
                hooks.onReady?.();
            }
            if (!disposed) frameId = requestAnimationFrame(tick);
        } catch (error) {
            dispose();
            hooks.onError?.(error);
        }
    }
    function resume() {
        cancelAnimationFrame(frameId);
        last = 0;
        if (visible && !document.hidden && !disposed) frameId = requestAnimationFrame(tick);
    }
    const viewport = new IntersectionObserver(([entry]) => {
        visible = entry.isIntersecting;
        resume();
    });
    const sizeObserver = new ResizeObserver(resize);
    const events = new AbortController();
    function dispose() {
        if (disposed) return;
        disposed = true;
        cancelAnimationFrame(frameId);
        events.abort();
        viewport.disconnect();
        sizeObserver.disconnect();
        controls.dispose();
        show?.dispose?.();
        const resources = new Set();
        for (const layer of [scene, prints]) layer.traverse(node => {
            if (node.isInstancedMesh) resources.add(node);
            if (node.geometry) resources.add(node.geometry);
            const materials = Array.isArray(node.material) ? node.material : [node.material];
            for (const material of materials) {
                if (!material || resources.has(material)) continue;
                resources.add(material);
                for (const value of Object.values(material)) if (value?.isTexture) resources.add(value);
                for (const { value } of Object.values(material.uniforms ?? {})) {
                    if (value?.isTexture) resources.add(value);
                }
            }
        });
        resources.forEach(resource => resource.dispose());
        composer.passes.forEach(pass => pass.dispose());
        composer.dispose();
        renderer.dispose();
        renderer.forceContextLoss();
        canvas.remove();
    }
    try {
        resize();
        show = build({
            scene, prints, tree, camera, canvas, controls, uniforms, preview, hooks, signal: events.signal,
            density: mobile ? .7 : 1, replay
        });
        photoPass.enabled = prints.children.length > 0;
        viewport.observe(container);
        sizeObserver.observe(container);
        document.addEventListener('visibilitychange', resume, { signal: events.signal });
        canvas.addEventListener('webglcontextlost', () => {
            dispose();
            hooks.onError?.(new Error('WebGL context lost'));
        }, { signal: events.signal });
        resume();
        return { replay, resetView, dispose, toggleGalaxy: show.toggleGalaxy, trigger: show.trigger };
    } catch (error) {
        dispose();
        throw error;
    }
}
