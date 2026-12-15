export const MAX_GAIN = 1.92;

// The compressor has a finite attack. Leave normal notes unchanged and
// gently round off transients that reach the last few dB of headroom.
// WaveShaper clamps its index at ±1, so scale the input down first. The
// transfer curve below then covers even a simultaneous six-note attack.
const RANGE = 4;
const ceiling = Float32Array.from({ length: 8193 }, (_, i) => {
    const x = RANGE * (i / 4096 - 1);
    const excess = Math.abs(x) - .68;
    if (excess <= 0) return x;
    return Math.sign(x) * (.68 + excess / Math.sqrt(1 + (excess / .20) ** 2));
});

export function createBus(ctx) {
    // Decoded music and the synthesizer share the same volume and peak guard.
    const input = ctx.createGain();
    const masterGain = ctx.createGain();
    masterGain.gain.value = 0;
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -12;
    compressor.knee.value = 18;
    compressor.ratio.value = 6;
    compressor.attack.value = .003;
    compressor.release.value = .2;
    const headroom = ctx.createGain();
    headroom.gain.value = 1 / RANGE;
    const guard = ctx.createWaveShaper();
    guard.curve = ceiling;
    input.connect(masterGain).connect(compressor).connect(headroom).connect(guard).connect(ctx.destination);
    return { input, masterGain };
}

const WET = .27;
const banks = new WeakMap();

// Short, distinct early reflections followed by a diffuse stereo tail. The
// high frequencies disappear faster than the low ones as the hall decays.
function hallImpulse(ctx) {
    const rate = ctx.sampleRate;
    const impulse = ctx.createBuffer(2, Math.ceil(rate * 1.95), rate);
    let seed = 202612;
    for (let side = 0; side < 2; side++) {
        const channel = impulse.getChannelData(side);
        let energy = 0, low = 0;
        for (let i = Math.floor(.034 * rate); i < channel.length; i++) {
            const t = i / rate - .034;
            seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
            const noise = seed / 2147483648 - 1;
            low += .42 * (noise - low);
            const tail = low + (noise - low) * Math.exp(-4.8 * t);
            channel[i] = tail * Math.exp(-3.7 * t) * Math.min(1, t / .052);
            energy += channel[i] ** 2;
        }
        const scale = .82 / Math.sqrt(energy);
        for (let i = 0; i < channel.length; i++) channel[i] *= scale;
        const taps = side ? [21, 33, 48, 59, 79] : [17, 29, 41, 66, 87];
        taps.forEach((ms, i) => {
            channel[Math.round(rate * ms / 1000)] += [.34, -.27, .21, .16, -.11][i];
        });
    }
    return impulse;
}

// One bank per AudioContext, including during track changes and crossfades.
function bank(ctx) {
    if (!banks.has(ctx)) {
        const wave = (...levels) => ctx.createPeriodicWave(
            new Float32Array(levels.length + 1), new Float32Array([0, ...levels]),
            { disableNormalization: true }
        );
        banks.set(ctx, {
            bell: wave(1, .074, .042, .012),
            piano: wave(1, .235, .085, .045, .022),
            pad: wave(1, .29, .18, .082, .04, .019),
            hall: hallImpulse(ctx)
        });
    }
    return banks.get(ctx);
}

export function createInstrument(ctx, output) {
    const sounds = bank(ctx);
    const sources = new Set();
    let disposed = false;
    const mix = ctx.createGain();
    const dry = ctx.createGain();
    const wet = ctx.createGain();
    dry.gain.value = 1 - WET;
    wet.gain.value = WET;
    const hall = ctx.createConvolver();
    hall.normalize = false;
    hall.buffer = sounds.hall;
    const rumble = ctx.createBiquadFilter();
    rumble.type = 'highpass';
    rumble.frequency.value = 155;
    rumble.Q.value = -4;
    mix.connect(dry).connect(output);
    mix.connect(rumble).connect(hall).connect(wet).connect(output);

    // Fixed seats keep the counterpoint audible without a panner per note.
    function seat(position, cutoff) {
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = cutoff;
        filter.Q.value = -3;
        const pan = ctx.createStereoPanner?.() || ctx.createGain();
        if (pan.pan) pan.pan.value = position;
        else pan.gain.value = Math.SQRT1_2;
        filter.connect(pan).connect(mix);
        return filter;
    }
    const lead = seat(.095, 5900);
    const arp = seat(-.25, 2300);
    const strings = [seat(-.46, 980), seat(.46, 980)];

    function tone(destination, shape, hz, start, level, attack, duration, decay, release) {
        const osc = ctx.createOscillator();
        if (shape) osc.setPeriodicWave(shape);
        osc.frequency.value = hz;
        const amp = ctx.createGain();
        const lift = start + Math.max(duration, attack + .01);
        const end = lift + release;
        amp.gain.setValueAtTime(0, start);
        amp.gain.linearRampToValueAtTime(level, start + attack);
        amp.gain.exponentialRampToValueAtTime(level * Math.exp(-decay * (lift - start - attack)), lift);
        amp.gain.exponentialRampToValueAtTime(.00001, end);
        amp.gain.linearRampToValueAtTime(0, end + .01);
        osc.connect(amp).connect(destination);
        sources.add(osc);
        osc.onended = () => {
            sources.delete(osc);
            osc.disconnect();
            amp.disconnect();
        };
        osc.start(start);
        osc.stop(end + .015);
    }

    function play({ voice, midi, duration, velocity = 1 }, time) {
        if (disposed || !midi || velocity <= 0) return;
        const hz = 440 * 2 ** ((midi - 69) / 12);
        if (voice === 'lead') {
            // The tine and inharmonic bell strike decay before the warm body.
            const v = velocity * 2 ** ((69 - midi) / 58);
            tone(lead, sounds.bell, hz, time, .206 * v, .010, duration, 1.64, 1.03);
            tone(lead, null, hz * 2.005, time, .071 * v * velocity, .007, Math.min(.69, duration), 4.7, .54);
            tone(lead, null, hz * 5.38, time, .021 * v * velocity, .004, Math.min(.21, duration), 15, .17);
        } else if (voice === 'arp') {
            tone(arp, sounds.piano, hz, time, .132 * velocity, .016, duration, 2.55, .8);
        } else if (voice === 'pad') {
            // Slow stereo beating from a pair of softly detuned oscillators.
            const attack = Math.min(.43, duration * .39);
            strings.forEach((lane, side) => {
                tone(lane, sounds.pad, hz * (side ? 1.0027 : .9973), time,
                    .041 * velocity, attack, duration, .105, 1.72);
            });
        }
    }

    function dispose() {
        disposed = true;
        for (const osc of sources) osc.stop();
        sources.clear();
        mix.disconnect();
        dry.disconnect();
        wet.disconnect();
        hall.disconnect();
    }
    return { play, dispose };
}
