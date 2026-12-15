import { $, icon } from './shared.js';

const styles = new Map([
    ['builtin:silent-night', ['温柔抒情', 'moon']],
    ['builtin:we-wish', ['节日欢歌', 'gift']],
    ['builtin:carol-bells', ['神秘灵动', 'bell']],
    ['builtin:auld-lang-syne', ['跨年宏大', 'spark']],
    ['builtin:starlight-waltz', ['浪漫治愈', 'heart']]
]);

function span(className, text) {
    const el = document.createElement('span');
    el.className = className;
    el.textContent = text;
    return el;
}

function option(id, name, index) {
    const [mood, glyph] = styles.get(id) || ['外部音频', 'disc'];
    const row = document.createElement('div');
    row.setAttribute('role', 'option');
    row.setAttribute('aria-selected', 'false');
    row.dataset.id = id;
    row.dataset.glyph = glyph;
    row.id = 'track-' + index;
    row.title = name;
    row.append(icon(glyph), span('track-name', name), span('track-mood', mood), icon('check'));
    return row;
}

// The workshop popup lives outside the scrolling, backdrop-filtered form.
// The gift player reserves the actual space occupied by the greeting.
function position(panel, trigger, gift) {
    const view = window.visualViewport;
    const left = (view?.offsetLeft || 0) + 12;
    const top = (view?.offsetTop || 0) + 12;
    const width = (view?.width || document.documentElement.clientWidth) - 24;
    const bottom = top + (view?.height || window.innerHeight) - 24;
    const rect = trigger.getBoundingClientRect();
    const anchor = trigger.parentElement.getBoundingClientRect();
    const limit = gift ? $('.dedication').getBoundingClientRect().top : $('.submit-bar').getBoundingClientRect().top;
    const floor = Math.min(bottom, limit - 10);
    if (!rect.width || rect.bottom <= top || rect.top >= floor) return false;
    if (!gift && rect.bottom <= $('#creator').getBoundingClientRect().top) return false;

    const size = Math.min(width, gift ? 366 : Math.max(350, Math.min(anchor.width, 414)));
    const x = gift ? Math.min(rect.left, anchor.right - size) : anchor.left + (anchor.width - size) / 2;
    panel.style.width = size + 'px';
    panel.style.left = Math.max(left, Math.min(x, left + width - size)) + 'px';
    const below = floor - rect.bottom - 9;
    const above = rect.top - top - 9;
    const up = !gift && below < 6 * $('#track-list').firstElementChild.offsetHeight + 16 && above > below;
    panel.classList.toggle('above', up);
    panel.style.maxHeight = Math.max(0, up ? above : below) + 'px';
    panel.style.top = (up ? rect.top - 9 - panel.offsetHeight : rect.bottom + 9) + 'px';
    return true;
}

export function trackPanel(onSelect, refresh) {
    const gift = !!$('#music');
    const trigger = gift ? $('#music') : $('#music-track');
    const panel = gift ? $('#volume-panel') : $('#track-panel');
    const list = $('#track-list');
    const options = new Map();
    let selected, cursor, frame;
    const isOpen = () => trigger.getAttribute('aria-expanded') === 'true';

    // Scroll only the song list. scrollIntoView can move the creator or preview iframe.
    function point(row) {
        cursor?.classList.remove('pointed');
        cursor = row;
        if (!row) return;
        row.classList.add('pointed');
        list.setAttribute('aria-activedescendant', row.id);
        const delta = row.getBoundingClientRect().top - list.getBoundingClientRect().top;
        if (delta < 0 || delta + row.offsetHeight > list.clientHeight) {
            const leadingRows = Math.floor(list.clientHeight / row.offsetHeight / 2);
            list.scrollTop += delta - leadingRows * row.offsetHeight;
        }
    }

    function select(id) {
        const next = options.get(id);
        if (!next) return false;
        options.get(selected)?.setAttribute('aria-selected', 'false');
        selected = id;
        next.setAttribute('aria-selected', 'true');
        const type = styles.has(id) ? '内置' : id.slice(id.lastIndexOf('.') + 1).toUpperCase();
        $('.track-title').textContent = next.title;
        $('.track-title').title = next.title;
        $('.track-type').textContent = type;
        trigger.setAttribute('aria-label', (gift ? '音乐设置，' : '背景音乐，') + next.title + '，' + type);
        if (isOpen()) point(next);
        return true;
    }

    function render(tracks, id) {
        const pending = cursor?.dataset.id;
        options.clear();
        for (const [key, title] of tracks) options.set(key, option(key, title, options.size));
        list.replaceChildren(...options.values());
        select(id);
        if (isOpen()) {
            position(panel, trigger, gift);
            point(options.get(pending) || options.get(id));
        }
    }

    function close(restore = false) {
        cancelAnimationFrame(frame);
        trigger.setAttribute('aria-expanded', 'false');
        panel.classList.remove('is-open');
        panel.inert = true;
        if (restore) trigger.focus({ preventScroll: true });
    }
    function open(keyboard = false) {
        if (!options.size || !position(panel, trigger, gift)) return;
        trigger.setAttribute('aria-expanded', 'true');
        panel.inert = false;
        panel.classList.add('is-open');
        point(options.get(selected));
        if (!gift || keyboard) list.focus({ preventScroll: true });
        refresh();
    }
    function choose(row) {
        onSelect(row.dataset.id);
        if (!gift) close(true);
        else point(row);
    }
    trigger.addEventListener('click', event => isOpen() ? close() : open(!event.detail));
    trigger.addEventListener('keydown', event => {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            open(true);
        }
    });
    list.addEventListener('click', event => {
        const row = event.target.closest('[role=option]');
        if (row) choose(row);
    });
    list.addEventListener('keydown', event => {
        if (!cursor) return;
        switch (event.key) {
            case 'ArrowDown': point(cursor.nextElementSibling || cursor); break;
            case 'ArrowUp': point(cursor.previousElementSibling || cursor); break;
            case 'Home': point(list.firstElementChild); break;
            case 'End': point(list.lastElementChild); break;
            case 'Enter':
            case ' ': choose(cursor); break;
            case 'Tab':
                if (gift) return;
                close();
                (event.shiftKey ? trigger : $('#audition')).focus({ preventScroll: true });
                break;
            default: return;
        }
        event.preventDefault();
    });
    document.addEventListener('keydown', event => {
        if (event.key === 'Escape' && isOpen()) {
            event.preventDefault();
            event.stopPropagation();
            close(true);
        }
    }, true);
    const outside = event => {
        if (isOpen() && !panel.contains(event.target) && !trigger.contains(event.target)) close();
    };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('focusin', outside);
    function reposition(event) {
        if (!isOpen() || event.target === list) return;
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => {
            if (!position(panel, trigger, gift)) close();
            else if (event.type === 'resize') point(cursor);
        });
    }
    window.addEventListener('scroll', reposition, true);
    window.addEventListener('resize', reposition);
    window.visualViewport?.addEventListener('resize', reposition);
    window.visualViewport?.addEventListener('scroll', reposition);
    window.addEventListener('pagehide', () => close());
    return { render, select };
}
