// Each row is one bar: melody, harmony, left hand. One unit is an eighth.
// C4:3 is a dotted quarter, '-' is a rest. Two chords divide the bar in
// half unless a change position follows them. Digits pick the strings below,
// from bass to treble. '_' lets the previous string ring for another eighth.
const strings = {
    C:   [48, 55, 60, 64, 67], C6:  [48, 55, 57, 64, 67],
    Cm:  [48, 55, 60, 63, 67], CE:  [40, 48, 52, 55, 60],
    CG:  [43, 48, 52, 55, 60], CEb: [39, 48, 51, 55, 60],
    D:   [50, 57, 62, 66, 69], D7:  [50, 57, 60, 66, 69],
    DM7: [50, 57, 61, 66, 69], Dm7: [50, 57, 60, 65, 69],
    DFs: [42, 50, 54, 57, 62], DA:  [45, 50, 54, 57, 62],
    Eb:  [51, 55, 58, 63, 67], Em:  [40, 47, 52, 55, 59],
    Em7: [40, 47, 50, 55, 59], F:   [41, 48, 53, 57, 60],
    F6:  [41, 48, 50, 57, 60], FM7: [41, 48, 52, 57, 60],
    Fs7: [42, 49, 52, 58, 61], Fsm: [42, 49, 54, 57, 61],
    G:   [43, 50, 55, 59, 62], G7:  [43, 50, 53, 59, 62],
    GM7: [43, 50, 54, 59, 62], G6:  [43, 50, 52, 59, 62],
    Gm:  [43, 50, 55, 58, 62], GB:  [47, 50, 55, 59, 62],
    GD:  [50, 55, 59, 62, 67], GmF: [41, 50, 55, 58, 62],
    GmD: [50, 55, 58, 62, 67], GmB: [46, 50, 55, 58, 62],
    A:   [45, 52, 57, 61, 64], A7:  [45, 52, 55, 61, 64],
    Am:  [45, 52, 57, 60, 64], Am7: [45, 52, 55, 60, 64],
    Bb:  [46, 53, 58, 62, 65], Bm:  [47, 54, 59, 62, 66],
    Bm7: [47, 54, 57, 62, 66]
};

const pitches = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
function pitch(note) {
    const accidental = note[1] === 'b' ? -1 : note[1] === '#' ? 1 : 0;
    return 12 * (Number(note[note.length - 1]) + 1) + pitches[note[0]] + accidental;
}

function arrange(name, bpm, rows, dynamics, pickup = 0) {
    const meter = rows[0][2].length;
    const events = [];
    let cursor = 0, pickupLength = 0;
    rows.forEach(([melody, harmony, arpeggio], bar) => {
        // Follow the same rubato in all three parts. Ease into cadences and
        // lean slightly forward in the middle of a four-bar phrase.
        const breath = [1, .989, .981, 1.024][bar % 4] + (bar % 8 === 7 ? .034 : 0);
        const eighth = 30 * breath / bpm;
        const level = dynamics[Math.floor(bar / 4)];
        const [first, second, change] = harmony.split(' ');
        const split = second ? Number(change ?? meter / 2) : meter;
        if (bar === rows.length - 1) pickupLength = eighth * pickup;

        function play(voice, midi, start, length, velocity, delay = 0) {
            const time = cursor + start * eighth + delay;
            const gate = voice === 'pad' ? .985 : voice === 'lead' ? .955 : .917;
            const duration = length * eighth * gate - delay;
            events.push({ voice, midi, time, duration, velocity: Math.max(.75, Math.min(1.05, velocity)) });
        }

        let start = 0;
        for (const token of melody.split(' ')) {
            const [note, beats] = token.split(':');
            const length = Number(beats ?? 1);
            const accent = start === 0 ? .055 : start % 2 === 0 ? .014 : -.022;
            if (note !== '-') play('lead', pitch(note), start, length, .92 + level + accent);
            start += length;
        }
        if (start !== meter || arpeggio.length !== meter) throw new Error(name + ' 小节时值错误 ' + (bar + 1));

        for (let i = 0; i < meter; i++) {
            const chord = strings[i < split ? first : second];
            if (i === 0 || i === split) {
                // A spread three-note pad leaves space below the melody.
                const span = i === 0 ? split : meter - split;
                for (let n = 1; n <= 3; n++) {
                    play('pad', chord[n], i, span, .815 + level * .55 - n * .008, .009 * n);
                }
            }
            if (arpeggio[i] === '-' || arpeggio[i] === '_') continue;
            let length = 1;
            while (arpeggio[i + length] === '_') length++;
            const weight = i === 0 || i === split ? .084 : i % 2 === 0 ? .021 : -.023;
            const delay = .006 + .005 * Math.sin(bar * 3.12 + i * 1.71);
            play('arp', chord[Number(arpeggio[i])], i, length, .821 + level * .62 + weight, delay);
        }
        cursor += meter * eighth;
    });
    // Rotate the last upbeat to the head of the first pass, preserving the
    // downbeats and the exact bar count when the scheduler loops the piece.
    if (pickup) {
        const boundary = cursor - pickupLength;
        for (const event of events) {
            event.time = event.time >= boundary - 1e-8
                ? Math.max(0, event.time - boundary) : event.time + pickupLength;
        }
    }
    events.sort((a, b) => a.time - b.time);
    return { name, bars: rows.length, duration: cursor, events };
}

const silentNight = arrange('平安夜', 76, [
    // A · Two quiet calls, then the answer in the dominant.
    ['G4:3 A4 G4:2',      'C',     '012343'],
    ['E4:5 -',            'C6',    '0_312_'],
    ['G4:3 A4 G4:2',      'CE',    '013423'],
    ['E4:5 -',            'C',     '014321'],
    ['D5:4 D5:2',         'G',     '012343'],
    ['B4:5 -',            'G7',    '0_2143'],
    ['C5:4 C5:2',         'C',     '013424'],
    ['G4:5 -',            'CE',    '0_312_'],
    // B · Reharmonize the second pastoral answer over a descending bass.
    ['A4:4 A4:2',         'F',     '012343'],
    ['C5:3 B4 A4:2',      'FM7',   '013421'],
    ['G4:3 A4 G4:2',      'C',     '012432'],
    ['E4:5 -',            'Am7',   '0_3121'],
    ['A4:4 A4:2',         'F',     '012434'],
    ['C5:3 B4 A4:2',      'F6',    '014321'],
    ['G4:3 A4 G4:2',      'CG',    '013243'],
    ['E4:4 -:2',          'C',     '0_32_1'],
    // C · The high F resolves in a long, falling phrase.
    ['D5:4 D5:2',         'G',     '012343'],
    ['F5:3 D5 B4:2',      'G7',    '013424'],
    ['C5:6',              'C',     '012434'],
    ['E5:5 -',            'Am7',   '014321'],
    ['C5:3 G4 E4:2',      'CG',    '013243'],
    ['G4:3 F4 D4:2',      'G7',    '0_3121'],
    ['C4:6',              'C',     '0123__'],
    ['-:6',               'C6 C',  '0_13__']
], [-.025, .004, .015, .001, .061, -.031]);

const weWish = arrange('We Wish You a Merry Christmas', 116, [
    // A · Three ascending greetings and a cadence.
    ['C5:2 C5 D5 C5 B4',  'C',       '0_1323'],
    ['A4:2 A4:2 A4:2',   'F',       '012_31'],
    ['D5:2 D5 E5 D5 C5',  'D7',      '0_1323'],
    ['B4:2 G4:2 G4:2',   'G',       '014321'],
    ['E5:2 E5 F5 E5 D5',  'C',       '0_2313'],
    ['C5:2 A4:2 G4 G4',  'F C 4',   '013201'],
    ['A4:2 D5:2 B4:2',   'Dm7 G7 2','020132'],
    ['C5:4 G4:2',         'C G7 4',  '014301'],
    // B · The refrain answers in longer, more resonant strokes.
    ['C5:2 C5:2 C5:2',    'C',       '023_13'],
    ['B4:4 B4:2',         'G',       '014231'],
    ['C5:2 B4:2 A4:2',    'Am7',     '0_3143'],
    ['G4:4 D5:2',         'G',       '012343'],
    ['E5:2 D5:2 C5:2',    'C',       '014321'],
    ['G5:2 G4:2 G4 G4',   'CE',      '0_4132'],
    ['A4:2 D5:2 B4:2',    'Dm7 G7 2','010324'],
    ['C5:4 G4:2',         'C G 4',   '02_101'],
    // A' · Inversions keep the reprise moving under the familiar tune.
    ['C5:2 C5 D5 C5 B4',  'CE',      '012343'],
    ['A4:2 A4:2 A4:2',    'F6',      '0_3213'],
    ['D5:2 D5 E5 D5 C5',  'DFs',     '012432'],
    ['B4:2 G4:2 G4:2',    'G',       '0_3143'],
    ['E5:2 E5 F5 E5 D5',  'C',       '023421'],
    ['C5:2 A4:2 G4 G4',   'F CG 4',  '012301'],
    ['A4:2 D5:2 B4:2',    'Dm7 G7 2','030124'],
    ['C5:4 G4:2',         'C G7 4',  '023_0_']
], [.017, .038, .009, .057, .035, .058], 2);

const bells = arrange('钟声颂歌', 148, [
    // A · A four-note bell over an increasingly active minor pedal.
    ['Bb4:2 A4 Bb4 G4:2', 'Gm',      '0_1_2_'],
    ['Bb4:2 A4 Bb4 G4:2', 'Gm',      '0-2-1-'],
    ['Bb4:2 A4 Bb4 G4:2', 'GmB',     '0_1321'],
    ['Bb4:2 A4 Bb4 G4:2', 'GmD',     '0-1321'],
    ['Bb4:2 A4 Bb4 G4:2', 'Gm',      '012321'],
    ['Bb4:2 A4 Bb4 G4:2', 'GmF',     '013231'],
    ['Bb4:2 A4 Bb4 G4:2', 'Eb',      '012421'],
    ['Bb4:2 A4 Bb4 G4:2', 'GmD',     '0_3212'],
    // B · Upper bells call across the moving bass.
    ['D5:2 C5 D5 Bb4:2',  'Gm',      '013232'],
    ['D5:2 C5 D5 Bb4:2',  'Bb',      '014323'],
    ['Eb5:2 D5 Eb5 C5:2', 'Cm',      '012321'],
    ['D5:2 C5 D5 Bb4:2',  'GmD',     '021323'],
    ['G5:2 G5:2 G5:2',    'Gm',      '0-3212'],
    ['G5 F5 Eb5 D5 C5 Bb4','Eb',     '0_2132'],
    ['A4:2 A4:2 A4:2',    'D7',      '0-1321'],
    ['A4 G4 F#4 G4 A4 Bb4','D Gm 3', '012012'],
    // C · Cascading scales, then a high chime against the lower bells.
    ['G4 A4 Bb4 C5 D5 Eb5','Gm',     '012_31'],
    ['D5 C5 Bb4 A4 G4:2', 'GmF',     '0-3212'],
    ['G4 A4 Bb4 C5 D5 Eb5','CEb',    '013214'],
    ['D5 C5 Bb4 A4 G4:2', 'GmD',     '0_2312'],
    ['D5:2 C5 D5 Bb4:2',  'Bb',      '012343'],
    ['Eb5:2 D5 Eb5 C5:2', 'Cm',      '013421'],
    ['F#5:2 E5 F#5 D5:2', 'D7',      '012434'],
    ['G5:4 D5:2',         'Gm',      '0_4321'],
    // A' · The echo thins back to a single bell.
    ['Bb4:2 A4 Bb4 G4:2', 'Gm',      '013421'],
    ['Bb4:2 A4 Bb4 G4:2', 'GmF',     '013231'],
    ['Bb4:2 A4 Bb4 G4:2', 'Eb',      '012421'],
    ['A4:2 G4 A4 F#4:2',  'D7',      '0_3212'],
    ['Bb4:2 A4 Bb4 G4:2', 'Gm',      '01232_'],
    ['D5:2 C5 D5 Bb4:2',  'GmB',     '0-312_'],
    ['A4:2 G4 A4 F#4:2',  'D7',      '0_1_2_'],
    ['G4:5 -',            'Gm',      '0_2___']
], [-.037, .011, .037, .061, .055, .068, .018, -.038]);

const auldLangSyne = arrange('友谊地久天长', 74, [
    // A · Dotted Scottish pulse. The bass answers in the space after each lift.
    ['G4:3 G4 G4:2 B4:2', 'G',       '01234321'],
    ['A4:3 G4 A4:2 B4:2', 'D7 G',    '0_130132'],
    ['G4:3 G4 B4:2 D5:2', 'G GB',    '01230134'],
    ['E5:6 E5:2',         'C',       '01234312'],
    ['D5:3 B4 B4:2 G4:2', 'G Em',    '01430124'],
    ['A4:3 G4 A4:2 B4:2', 'Am7 GD',  '01230132'],
    ['G4:3 E4 E4:2 D4:2', 'C D7',    '0_320_31'],
    ['G4:6 E5:2',         'G C 6',   '01342102'],
    // B · The chorus starts high, relaxing into a final ii–V–I.
    ['D5:3 B4 B4:2 G4:2', 'G',       '01234324'],
    ['A4:3 G4 A4:2 E5:2', 'Am7',     '01342314'],
    ['D5:3 B4 B4:2 D5:2', 'GB G',    '02340134'],
    ['E5:6 E5:2',         'C Am',    '01430124'],
    ['D5:3 B4 B4:2 G4:2', 'G Em7',   '01340132'],
    ['A4:3 G4 A4:2 B4:2', 'C GD',    '01230321'],
    ['G4:3 E4 E4:2 D4:2', 'Am7 D7',  '01320132'],
    ['G4:6 D4:2',         'G D7 6',  '0123__0_']
], [-.004, .014, .063, .036], 2);

const starlightWaltz = arrange('星空圆舞曲', 89, [
    // A · A falling third and a rising sixth over a light left-hand waltz.
    ['F#5:2 D5:2 A4:2',   'D',       '0_3213'],
    ['B4 D5 F#5:3 E5',    'Bm7',     '0_3123'],
    ['D5:2 B4:2 G4:2',    'G',       '0_3213'],
    ['A4 C#5 E5:3 D5',    'A7',      '0_3123'],
    ['C#5:2 A4:2 F#4:2',  'Fsm',     '0_4321'],
    ['G4 B4 E5:2 D5:2',   'Em7',     '0_3214'],
    ['C#5:3 B4 A4:2',     'A',       '0_2312'],
    ['D5:4 - A4',         'D',       '0_3_21'],
    // B · A secondary dominant colours the relative minor before the lift.
    ['B4:2 D5 G5 F#5 E5', 'GM7',     '013424'],
    ['F#5:3 D5 A4:2',     'DFs',     '0_4312'],
    ['A#4:2 C#5 E5 D5 C#5','Fs7',    '012343'],
    ['D5:4 B4 F#4',       'Bm',      '0_3213'],
    ['G4 B4 D5:2 E5:2',   'Em7',     '012434'],
    ['F#5 E5 D5:2 A4:2',  'DA',      '0_4312'],
    ['B4 D5 G5:2 F#5 E5', 'G6',      '014323'],
    ['E5:3 C#5 A4:2',     'A7',      '0_4321'],
    // A' · The opening contour returns with a higher countermotion below.
    ['F#5:2 D5:2 A4:2',   'DM7',     '0_4323'],
    ['B4 D5 F#5:2 E5 D5', 'Bm',      '0_3214'],
    ['E5:2 B4:2 G4:2',    'Em',      '0_4323'],
    ['A4 C#5 E5:2 D5 C#5','A7',      '0_3214'],
    ['B4:2 D5:2 G5:2',    'G',       '012343'],
    ['F#5:3 E5 D5:2',     'DFs',     '0_4312'],
    ['E5:2 C#5:2 A4:2',   'Em7 A7 2','010324'],
    ['D5:5 -',            'D',       '0132__']
], [-.009, .003, .026, .062, .037, .005]);

export const scores = new Map([
    ['builtin:silent-night', silentNight],
    ['builtin:we-wish', weWish],
    ['builtin:carol-bells', bells],
    ['builtin:auld-lang-syne', auldLangSyne],
    ['builtin:starlight-waltz', starlightWaltz]
]);
