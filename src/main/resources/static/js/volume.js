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

export function volumeControl(onLevel) {
    const player = document.querySelector('.music-player');
    const toggle = player?.querySelector('.volume-toggle');
    const slider = document.querySelector('#volume');
    const readout = document.querySelector('output[for=volume]');
    function update(level) {
        slider.value = String(level);
        slider.style.setProperty('--level', level + '%');
        slider.setAttribute('aria-valuetext', level + '%');
        readout.value = level + '%';
        toggle?.setAttribute('aria-label', '调节音量，当前 ' + level + '%');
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

    // Only the compact workshop header has an independent volume disclosure.
    if (!toggle) return;
    const bar = player.closest('.site-bar');
    let hideTimer;
    const isOpen = () => toggle.getAttribute('aria-expanded') === 'true';
    function close() {
        clearTimeout(hideTimer);
        toggle.setAttribute('aria-expanded', 'false');
        bar.classList.remove('volume-open');
    }
    function autoHide() {
        clearTimeout(hideTimer);
        if (isOpen()) hideTimer = setTimeout(close, 3500);
    }
    toggle.addEventListener('click', event => {
        if (isOpen()) close();
        else {
            toggle.setAttribute('aria-expanded', 'true');
            bar.classList.add('volume-open');
            slider.focus({ preventScroll: true });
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
