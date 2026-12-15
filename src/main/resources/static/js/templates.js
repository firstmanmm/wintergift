export const ICE = 'ice-ide-tree';
export const GALAXY = 'galaxy-photo-tree';
export const NEW_YEAR = 'newyear-fireworks';

const christmas = 'Merry Christmas';
export const templates = new Map([
    [ICE, {
        title: '冰蓝全息树', detail: '代码点亮冰晶', theme: 'ice', image: 'ice',
        greeting: christmas, mood: 'christmas', track: 'builtin:carol-bells'
    }],
    [GALAXY, {
        title: '星海回忆树', detail: '照片漫游星海', theme: 'gold', image: 'galaxy',
        greeting: christmas, mood: 'christmas', track: 'builtin:we-wish', photos: true, action: '散作漫天星海'
    }],
    ['rose-crystal-tree', {
        title: '玫瑰粉金树', detail: '晶钻映照合影', theme: 'rose', image: 'rose',
        greeting: christmas, mood: 'romance', track: 'builtin:silent-night',
        categories: ['christmas', 'romance'], photos: true, action: '绽放星钻'
    }],
    [NEW_YEAR, {
        title: '跨年烟花', detail: '倒数迎接 2027', theme: 'fireworks', image: 'fireworks',
        greeting: 'Happy New Year 2027', mood: 'newyear', track: 'builtin:auld-lang-syne', action: '齐放跨年烟花'
    }],
    ['winter-snowglobe', {
        title: '雪花水晶球', detail: '摇落一场初雪', theme: 'globe', image: 'globe',
        greeting: christmas, mood: 'christmas', track: 'builtin:silent-night', action: '摇一摇水晶球'
    }],
    ['aurora-heart', {
        title: '极光之心', detail: '流星划过心跳', theme: 'heart', image: 'heart',
        greeting: 'Stars Align For You', mood: 'romance', track: 'builtin:starlight-waltz', action: '许愿流星'
    }]
]);

export const wishes = {
    christmas: [
        '圣诞快乐！愿所有美好，如期而至。',
        '想把今年的第一场雪装进信封。拆开的时候，愿你也刚好抬头，遇见漫天星光。',
        '平安夜的钟声响起时，我许了一个很小的愿望。明年冬天，我们还在一起数窗外的雪花。',
        '愿你的冬天有热气腾腾的晚饭，有人等你回家，也有说走就走、去看一场雪的勇气。',
        '圣诞快乐。愿你在每一个普通的日子里，都能遇到一件忍不住想和我分享的小事。'
    ],
    newyear: [
        '2027，新年快乐！愿你有新的远方，也有熟悉的灯火等你回家。',
        '十、九、八……倒数到一的时候，我想先叫你的名字。2027，也请多多关照。',
        '把去年的遗憾留给最后一朵烟花。2027 年的第一束光，送给准备重新出发的你。',
        '新年的第一行日历，我用铅笔写下想和你去的地方。2027，我们一站一站地把它们走完。'
    ],
    romance: [
        '这一年有很多值得记住的瞬间。最喜欢的那几个，恰好都有你。',
        '如果流星只给我一秒许愿，念一遍你的名字，时间刚好够用。',
        '想和你一起看极光。也想在回来的路上，和你去熟悉的那家小店吃一碗热面。',
        '和你并肩走路时，我总会偷偷放慢一点。到家之前，就能多听你说几句话。'
    ]
};

// Count down to midnight in the recipient's time zone, including after tab suspension.
let countdown;
export function showCountdown(enabled) {
    const clock = document.querySelector('#countdown');
    clearTimeout(countdown);
    clock.hidden = !enabled;
    if (!enabled) return;
    const midnight = new Date(2027, 0, 1).getTime();
    function tick() {
        const remaining = midnight - Date.now();
        if (remaining <= 0) {
            clock.textContent = templates.get(NEW_YEAR).greeting;
            return;
        }
        const seconds = Math.ceil(remaining / 1000);
        const values = [Math.floor(seconds / 86400), Math.floor(seconds / 3600) % 24,
            Math.floor(seconds / 60) % 60, seconds % 60];
        clock.replaceChildren(...values.map((value, i) => {
            const unit = document.createElement('small');
            unit.textContent = '天时分秒'[i];
            const number = document.createElement('span');
            number.textContent = String(value).padStart(2, '0');
            number.append(unit);
            return number;
        }));
        countdown = setTimeout(tick, remaining % 1000 || 1000);
    }
    tick();
}
window.addEventListener('pagehide', () => clearTimeout(countdown));
window.addEventListener('pageshow', e => {
    if (e.persisted && !document.querySelector('#countdown').hidden) showCountdown(true);
});
