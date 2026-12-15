import { createBus, MAX_GAIN } from './synth.js';
import { volumeControl } from './volume.js';
import { scores } from './scores.js';
import { audioPath, trackPicker } from './music-library.js';
import { orchestra, recording, mediaElement, prepareMedia } from './music-sources.js';
import { $, toast } from './shared.js';

const FADE = .15;
function ramp(ctx, param, value, duration) {
    const now = ctx.currentTime;
    if (param.cancelAndHoldAtTime) param.cancelAndHoldAtTime(now);
    else {
        const current = param.value;
        param.cancelScheduledValues(now);
        param.setValueAtTime(current, now);
    }
    param.linearRampToValueAtTime(value, now + duration);
}

export function musicBox({ pendingGift = false } = {}) {
    const giftPage = pendingGift;
    const listen = $('#listen');
    const audition = $('#audition');
    const picker = trackPicker(choose, unavailable);
    let ctx, bus, current, volume, suspendTimer, primedAudio;
    let requested = false, active = false;
    let recommendation, selected, offset = 0;

    volumeControl(level => {
        volume = level;
        if (bus) ramp(ctx, bus.masterGain.gain, MAX_GAIN * level, .035);
    });

    function state(playing) {
        active = playing;
        document.body.classList.toggle('music-playing', playing);
        for (const control of [listen, audition]) {
            if (!control) continue;
            control.setAttribute('aria-pressed', String(playing));
            control.title = playing ? '暂停音乐' : '播放音乐';
            control.setAttribute('aria-label', control.title);
        }
        if (listen) {
            $('#listen span').textContent = playing ? '暂停试听' : '音乐试听';
            $('#listen use').setAttribute('href', '/assets/icons.svg#' + (playing ? 'sound' : 'music'));
            $('#audition span').textContent = playing ? '暂停' : '试听';
        }
        $('#audition use').setAttribute('href', '/assets/icons.svg#' + (playing ? 'pause' : 'play'));
    }

    function retire() {
        if (!current) return;
        const { source, gain } = current;
        current = null;
        offset = source.position();
        source.stop();
        ramp(ctx, gain.gain, 0, FADE);
        setTimeout(() => {
            source.dispose();
            gain.disconnect();
        }, FADE * 1000 + 30);
        state(false);
    }

    function sync() {
        if (!requested || document.hidden || !ctx) return;
        if (ctx.state !== 'running') {
            if (active) retire();
            return;
        }
        if (!current) {
            start();
            current.source.resume?.();
        }
        if (current?.ready && !active) {
            ramp(ctx, current.gain.gain, 1, FADE);
            state(true);
        }
    }

    function start() {
        const gain = ctx.createGain();
        gain.gain.value = 0;
        gain.connect(bus.input);
        const score = scores.get(selected);
        const session = { gain, ready: !!score };
        if (score) {
            session.source = orchestra(ctx, gain, score, offset);
        } else {
            const audio = primedAudio || mediaElement();
            primedAudio = null;
            session.source = recording(ctx, gain, audio, audioPath(selected), offset, () => {
                if (session !== current) return;
                session.ready = true;
                sync();
            }, () => {
                if (session === current) unavailable();
            }, () => {
                if (session === current && active) retire();
            });
        }
        current = session;
    }

    // Resume the context and start HTML playback within the same user gesture.
    // A pending/rejected autoplay request keeps its intent until a tap or pause.
    function prime() {
        if (document.hidden || (!requested && !pendingGift)) return;
        clearTimeout(suspendTimer);
        try {
            if (!ctx || ctx.state === 'closed') {
                ctx = new (window.AudioContext || window.webkitAudioContext)();
                bus = createBus(ctx);
                bus.masterGain.gain.value = MAX_GAIN * volume;
                ctx.onstatechange = sync;
            }
            if (ctx.state !== 'running') ctx.resume()?.then(sync, sync);
            if (pendingGift) {
                primedAudio ??= prepareMedia();
                return;
            }
            if (audioPath(selected)) {
                if (!current) start();
                current.source.resume();
            }
            sync();
        } catch {
            if (requested && !scores.has(selected)) unavailable();
            else state(false);
        }
    }

    function quiet() {
        retire();
        clearTimeout(suspendTimer);
        suspendTimer = setTimeout(() => {
            if (ctx?.state === 'running' && (!requested || document.hidden)) {
                ctx.suspend().catch(() => {});
            }
        }, FADE * 1000 + 60);
    }
    function play() {
        pendingGift = false;
        requested = true;
        prime();
    }
    function pause() {
        requested = pendingGift = false;
        quiet();
    }
    function change(id) {
        if (selected === id) return;
        retire();
        offset = 0;
        selected = id;
        picker.set(id);
        if (requested) prime();
    }
    function unavailable() {
        if (!recommendation) return;
        change(recommendation);
        toast('这首音乐暂时无法播放，已切换为模板推荐曲目。');
    }
    function choose(id) {
        change(id);
        if (giftPage && !requested) play();
    }
    function select(defaultId, savedId) {
        recommendation = scores.has(defaultId) ? defaultId : 'builtin:carol-bells';
        change(savedId && picker.has(savedId) ? savedId : recommendation);
    }

    const toggle = () => active ? pause() : play();
    listen?.addEventListener('click', toggle);
    audition.addEventListener('click', toggle);
    function onGesture(event) {
        if (!active && !listen?.contains(event.target) && !audition.contains(event.target)) prime();
    }
    for (const type of ['pointerdown', 'touchend', 'click', 'keydown', 'WeixinJSBridgeReady']) {
        document.addEventListener(type, onGesture, { capture: true, passive: true });
    }
    document.addEventListener('visibilitychange', () => {
        if (document.hidden) quiet();
        else if (requested) prime();
    });
    window.addEventListener('pagehide', event => {
        if (event.persisted) quiet();
        else {
            pause();
            clearTimeout(suspendTimer);
            if (ctx) {
                ctx.onstatechange = null;
                ctx.close().catch(() => {});
            }
        }
    });
    window.addEventListener('pageshow', event => {
        if (event.persisted && requested) prime();
    });
    state(false);
    return { pause, play, prime, select, get track() { return selected; } };
}
