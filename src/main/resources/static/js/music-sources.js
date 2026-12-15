import { createInstrument } from './synth.js';

// Keep less than one second of notes queued so changes take effect quickly.
// All voices share the context clock, including the tempo changes in the score.
export function orchestra(ctx, output, score, offset) {
    const instrument = createInstrument(ctx, output);
    const { events, duration } = score;
    let origin = ctx.currentTime + .015 - offset;
    let index = 0;
    while (index < events.length && events[index].time < offset) {
        const event = events[index++];
        const remaining = event.time + event.duration - offset;
        if (event.voice === 'pad' && remaining > .2) {
            instrument.play({ ...event, duration: remaining }, origin + offset);
        }
    }
    function schedule() {
        const now = ctx.currentTime;
        // Skip any full loops already missed while the browser was suspended.
        if (now - origin > duration * 2) {
            origin += Math.floor((now - origin) / duration) * duration;
            index = 0;
        }
        for (;;) {
            if (index === events.length) {
                index = 0;
                origin += duration;
            }
            const event = events[index];
            const time = origin + event.time;
            if (time > now + .7) break;
            if (time >= now - .035) instrument.play(event, Math.max(now, time));
            index++;
        }
    }
    schedule();
    const timer = setInterval(schedule, 125);
    return {
        position: () => (ctx.currentTime - origin + duration) % duration,
        stop() { clearInterval(timer); },
        dispose() { instrument.dispose(); }
    };
}

export function mediaElement() {
    const audio = document.createElement('audio');
    audio.loop = true;
    audio.preload = 'auto';
    audio.setAttribute('playsinline', '');
    return audio;
}

// Unlock the same HTMLMediaElement during a gesture before the async gift
// request finishes. The short 8 kHz PCM buffer contains only silence.
export function prepareMedia() {
    const audio = mediaElement();
    audio.loop = false;
    audio.src = 'data:audio/wav;base64,UklGRnQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YVAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==';
    audio.play()?.catch(() => {});
    return audio;
}

export function recording(ctx, output, audio, url, offset, started, failed, interrupted) {
    const source = ctx.createMediaElementSource(audio);
    source.connect(output);
    audio.loop = true;
    audio.src = url;
    let retired = false;
    audio.onloadedmetadata = () => {
        if (offset > 0 && offset < audio.duration) audio.currentTime = offset;
    };
    audio.onerror = () => { if (!retired) failed(); };
    audio.onplaying = () => { if (!retired) started(); };
    audio.onpause = () => { if (!retired && audio.paused) interrupted(); };
    function resume() {
        if (!audio.paused || retired) return;
        audio.play()?.catch(error => {
            // A policy rejection waits for another gesture, a bad file does not.
            if (!retired && error.name !== 'NotAllowedError' && error.name !== 'AbortError') failed();
        });
    }
    return {
        resume,
        position: () => audio.currentTime || 0,
        stop() {
            retired = true;
            audio.onloadedmetadata = audio.onplaying = audio.onerror = audio.onpause = null;
        },
        dispose() {
            audio.pause();
            source.disconnect();
            audio.removeAttribute('src');
            audio.load();
        }
    };
}
