import { api } from './shared.js';
import { scores } from './scores.js';

export function audioPath(id) {
    if (!/^file:[^./\\:\x00-\x1f][^/\\:\x00-\x1f]*\.(mp3|ogg|m4a)$/i.test(id)) return null;
    return '/audio/' + encodeURIComponent(id.slice(5));
}

// The embedded scores stay usable if the server list is temporarily unavailable.
// Only the current file list is cached. Never persist a server URL in a gift.
export function trackPicker(select, onSelect, onRemoved) {
    // During a rolling update an old document may still lack the selector.
    if (!select) return { set() {}, has: id => scores.has(id), refresh() {} };
    let files, selected, loading = false;
    const group = (label, entries) => {
        const node = document.createElement('optgroup');
        node.label = label;
        for (const [id, name] of entries) node.append(new Option(name, id));
        return node;
    };
    const builtins = group('内置编曲', [...scores].map(([id, score]) => [id, score.name]));
    function render() {
        select.replaceChildren(builtins);
        if (files?.size) select.append(group('服务器曲库', files));
        if (!files && audioPath(selected)) select.append(new Option(selected.slice(5), selected));
        select.value = selected;
    }
    function set(id) {
        selected = id;
        if (select.value !== id) render();
    }
    function has(id) {
        return scores.has(id) || (!!audioPath(id) && (!files || files.has(id)));
    }
    async function refresh() {
        if (loading || document.hidden) return;
        loading = true;
        try {
            const list = await api('audio/tracks');
            if (!Array.isArray(list)) return;
            const next = new Map(list.filter(item => audioPath(item.id)).map(item => [item.id, item.name]));
            if (files && files.size === next.size && [...next].every(([id, name]) => files.get(id) === name)) return;
            files = next;
            if (selected && !has(selected)) onRemoved();
            render();
        } catch {
            // Keep the last successful list and allow an already selected file to play.
        } finally {
            loading = false;
        }
    }
    select.addEventListener('change', () => onSelect(select.value));
    select.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('focus', refresh);
    let timer = setInterval(refresh, 30000);
    window.addEventListener('pagehide', () => clearInterval(timer));
    window.addEventListener('pageshow', event => {
        if (event.persisted) {
            refresh();
            timer = setInterval(refresh, 30000);
        }
    });
    refresh();
    return { set, has, refresh };
}
