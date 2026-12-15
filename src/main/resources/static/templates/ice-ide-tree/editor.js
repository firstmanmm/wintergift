const scripts = {
    'sparks.py': `from math import tau
from winter import Sky, Light
from ring import ring, gather


def christmas(sky):
    # A little light for you
    ice = Light(hue=208, glow=0.44)
    dust = sky.sparks(count=2100)
    dust.color = ice

    for p in dust:
        p.twinkle(tau)
        p.drift(speed=0.08)

    ring(dust, seconds=1.9)
    gather(dust, layers=12)
    sky.crown("starlight")


if __name__ == "__main__":
    sky = Sky("#030712")
    christmas(sky)
    sky.play(loop=True)`,
    'ring.py': `from math import sin, cos, tau


def ring(dust, seconds):
    for p in dust:
        a = tau * p.seed
        p.move(
            x=4.35 * cos(a),
            y=0.35,
            z=4.35 * sin(a),
            duration=seconds,
        )


def gather(dust, layers):
    for i in range(layers):
        f = i / layers
        r = 4.35 * (1 - f) ** 0.88
        dust.layer(i).rise(
            height=11.3 * f,
            radius=r,
            ease="cubicOut",
        )`
};

export function editor(container, count, { replay, signal }) {
    const css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = new URL('./editor.css', import.meta.url);
    document.head.append(css);
    const ide = document.createElement('aside');
    ide.className = 'winter-ide';
    ide.innerHTML = `
        <div class="ide-files">
            <button type="button">sparks.py</button><button type="button">ring.py</button>
            <button type="button" class="ide-run" aria-label="重新运行" title="重新运行">▶</button>
            <span>RUNNING</span>
        </div>
        <ol aria-hidden="true"></ol>
        <div class="ide-log" aria-hidden="true"><pre></pre></div>`;
    container.append(ide);
    const list = ide.querySelector('ol');
    const tabs = ide.querySelectorAll('button:not(.ide-run)');
    function display(tab) {
        for (const t of tabs) t.setAttribute('aria-pressed', t === tab);
        const lines = scripts[tab.textContent].split('\n').map(line => {
            const item = document.createElement('li');
            item.textContent = line || ' ';
            if (line.trimStart().startsWith('#')) item.className = 'comment';
            if (/^(from|if|def)/.test(line)) item.className = 'keyword';
            return item;
        });
        list.replaceChildren(...lines);
    }
    display(tabs[0]);
    tabs.forEach(tab => tab.addEventListener('click', () => display(tab), { signal }));
    ide.querySelector('.ide-run').addEventListener('click', replay, { signal });
    const log = ide.querySelector('pre');
    const sequence = [
        [0, '~/winter $ python sparks.py'],
        [.21, '载入光点 · ' + count],
        [1.9, 'ring() - 光环成形 ◆'],
        [2.02, 'gather() - 逐层升起'],
        [6.4, '✓ done in 6.4s']
    ];
    let logged = 0;
    return {
        update(time) {
            const next = sequence.filter(([at]) => time + .0001 >= at);
            if (logged === next.length) return;
            logged = next.length;
            log.textContent = next.map(([, text]) => text).join('\n');
        },
        dispose() {
            css.remove();
            ide.remove();
        }
    };
}
