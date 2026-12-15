const KEY = 'wintergift.volume';
const DEFAULT_VOLUME = 75;

function savedVolume() {
    try {
        const raw = localStorage.getItem(KEY);
        if (raw !== null && raw.trim() && Number.isFinite(Number(raw))) {
            return Math.max(0, Math.min(100, Math.round(Number(raw))));
        }
    } catch { /* Private browsing can disable storage. */ }
    return DEFAULT_VOLUME;
}

export function volumeControl(onLevel, onOpen) {
    const player = document.querySelector('.music-player');
    // A cached page from the previous release may still have just the play button.
    if (!player) return onLevel(savedVolume() / 100);
    const toggle = player.querySelector('.volume-toggle');
    const tracks = player.querySelector('#music-track');
    const slider = player.querySelector('input[type=range]');
    const readout = player.querySelector('output');
    function update(level) {
        slider.value = String(level);
        slider.style.setProperty('--level', level + '%');
        slider.setAttribute('aria-valuetext', level + '%');
        readout.value = level + '%';
        toggle.setAttribute('aria-label', (tracks ? '选曲和音量' : '调节音量') + '，当前 ' + level + '%');
        onLevel(level / 100);
    }
    update(savedVolume());
    slider.addEventListener('input', () => {
        update(slider.valueAsNumber);
        try { localStorage.setItem(KEY, slider.value); } catch { /* Keep this session's volume. */ }
    });
    window.addEventListener('storage', event => {
        if (event.key === KEY || event.key === null) update(savedVolume());
    });
    window.addEventListener('pageshow', event => {
        if (event.persisted) update(savedVolume());
    });

    const bar = player.closest('.site-bar') || player.closest('nav');
    let hideTimer;
    const isOpen = () => toggle.getAttribute('aria-expanded') === 'true';
    function close() {
        clearTimeout(hideTimer);
        toggle.setAttribute('aria-expanded', 'false');
        bar.classList.remove('volume-open');
    }
    function autoHide() {
        clearTimeout(hideTimer);
        if (!tracks && isOpen()) hideTimer = setTimeout(close, 3500);
    }
    toggle.addEventListener('click', event => {
        if (isOpen()) close();
        else {
            toggle.setAttribute('aria-expanded', 'true');
            bar.classList.add('volume-open');
            (tracks || slider).focus({ preventScroll: true });
            onOpen?.();
            if (event.detail) autoHide();
        }
    });
    slider.addEventListener('pointerdown', () => clearTimeout(hideTimer));
    slider.addEventListener('pointerup', autoHide);
    slider.addEventListener('pointercancel', autoHide);
    document.addEventListener('pointerdown', event => {
        if (isOpen() && !player.contains(event.target)) close();
    }, true);
    player.addEventListener('focusout', event => {
        if (event.relatedTarget && !player.contains(event.relatedTarget)) close();
    });
    player.addEventListener('keydown', event => {
        clearTimeout(hideTimer);
        if (event.key !== 'Escape' || !isOpen()) return;
        event.stopPropagation();
        close();
        toggle.focus();
    });
}
