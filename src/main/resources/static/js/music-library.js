import { api } from './shared.js';
import { scores } from './scores.js';
import { trackPanel } from './track-panel.js';

export function audioPath(id) {
    if (!/^file:[^./\\:\x00-\x1f][^/\\:\x00-\x1f]*\.(mp3|ogg|m4a)$/i.test(id)) return null;
    return '/audio/' + encodeURIComponent(id.slice(5));
}

// The embedded scores stay usable if the server list is temporarily unavailable.
// Only the current file list is cached. Never persist a server URL in a gift.
export function trackPicker(onSelect, onRemoved) {
    let files, selected, loading = false;
    const panel = trackPanel(onSelect, refresh);
    function render() {
        const tracks = new Map([...scores].map(([id, score]) => [id, score.name]));
        if (files) files.forEach((name, id) => tracks.set(id, name));
        else if (audioPath(selected)) tracks.set(selected, selected.slice(5, selected.lastIndexOf('.')));
        panel.render(tracks, selected);
    }
    function set(id) {
        selected = id;
        if (!panel.select(id)) render();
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
    return { set, has };
}
