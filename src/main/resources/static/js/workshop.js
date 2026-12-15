import { $, api, icon, toast, runScene, stopScene } from './shared.js';
import { ICE, GALAXY, NEW_YEAR, templates, wishes, showCountdown } from './templates.js';
import { musicBox } from './music.js';

const form = $('#creator');
const fields = form.elements;
const photos = [];
const music = musicBox($('#listen'), active => {
    $('#listen span').textContent = active ? '暂停试听' : '音乐试听';
    $('#listen svg').replaceWith(icon(active ? 'sound' : 'music'));
    $('#audition span').textContent = active ? '暂停' : '试听';
    $('#audition svg').replaceWith(icon(active ? 'sound' : 'music'));
});
for (const [id, template] of templates) {
    const card = $('#card').content.firstElementChild.cloneNode(true);
    card.classList.add(template.theme);
    const radio = card.querySelector('input');
    radio.value = id;
    radio.checked = id === ICE;
    card.querySelector('img').src = '/assets/' + template.image + '.jpg';
    card.querySelector('b').textContent = template.title;
    card.querySelector('small').textContent = template.detail;
    $('#templates').append(card);
}

const selected = () => templates.get(fields.templateId.value);
const filters = document.querySelectorAll('#filters button');
for (const filter of filters) filter.onclick = () => {
    const category = filter.dataset.category;
    for (const button of filters) button.setAttribute('aria-pressed', String(button === filter));
    for (const radio of fields.templateId) {
        const template = templates.get(radio.value);
        const visible = category === 'all' || (template.categories ?? [template.mood]).includes(category);
        radio.closest('label').hidden = !visible;
        radio.disabled = !visible;
    }
    if ($('#templates :checked').disabled) {
        $('#templates input:enabled').checked = true;
        refresh();
    }
};

function gift() {
    return {
        templateId: fields.templateId.value,
        recipientName: fields.recipientName.value.trim(),
        senderName: fields.senderName.value.trim(),
        message: fields.message.value.trim(),
        photos: selected().photos ? photos.map(p => p.local) : [],
        config: {
            bgmEnabled: fields.bgmEnabled.checked,
            musicTrack: music.track,
            showIdeCode: fields.showIdeCode.checked,
            accentTheme: selected().theme
        }
    };
}

const interact = $('#interact');
let controls, lastTemplate;
interact.onclick = () => controls?.trigger();
async function refresh() {
    const template = selected();
    if (template !== lastTemplate) {
        music.select(template.track);
        lastTemplate = template;
    }
    const data = gift();
    document.body.dataset.theme = template.theme;
    $('#ide').hidden = data.templateId !== ICE;
    $('#photos').hidden = !template.photos;
    $('.signature').textContent = template.greeting;
    showCountdown(data.templateId === NEW_YEAR);
    interact.hidden = !template.action || data.templateId === GALAXY;
    interact.disabled = true;
    $('#interact span').textContent = template.action || '';
    $('#error').hidden = true;
    const next = await runScene(data, {
        preview: true,
        onReady() { interact.disabled = false; },
        onError() { interact.hidden = true; }
    });
    if (next) controls = next;
}
function updateText() {
    $('#length').textContent = fields.message.value.length + ' / 500';
    $('#dedication').textContent = fields.recipientName.value.trim()
        ? '致 ' + fields.recipientName.value.trim() : '愿所有美好，如期而至';
    const locked = !!fields.passcode.value.trim();
    fields.passcodeHint.disabled = !locked;
    $('#lock-state').hidden = !locked;
}
form.addEventListener('input', updateText);
for (const radio of fields.templateId) radio.addEventListener('change', refresh);
$('#random').addEventListener('click', () => {
    const options = wishes[selected().mood].filter(wish => wish !== fields.message.value);
    fields.message.value = options[Math.floor(Math.random() * options.length)];
    updateText();
});
$('#help').onclick = () => $('#guide').showModal();
$('#settings').addEventListener('toggle', () => {
    if ($('#settings').open && form.scrollHeight > form.clientHeight) {
        form.scrollTo({ top: form.scrollHeight });
    }
});

function renderPhotos() {
    $('#thumbnails').replaceChildren(...photos.map((entry, index) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.setAttribute('aria-label', '删除第 ' + (index + 1) + ' 张照片');
        const image = new Image();
        image.alt = entry.file.name;
        image.src = entry.local;
        btn.append(image, icon('close'));
        btn.onclick = () => {
            photos.splice(index, 1);
            URL.revokeObjectURL(entry.local);
            renderPhotos();
        };
        return btn;
    }));
    $('#quantity').textContent = photos.length + ' / 6';
    $('#drop').hidden = photos.length >= 6;
    refresh();
}

function addPhotos(list) {
    for (const file of list) {
        if (photos.length === 6) {
            toast('最多可以挂 6 张照片');
            break;
        }
        const ext = file.name.split('.').pop().toLowerCase();
        const type = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' }[ext];
        if (!type || type !== file.type || !file.size || file.size > 5 * 1024 * 1024) {
            toast('请选择不超过 5 MB 的 JPG、PNG 或 WebP 图片');
            continue;
        }
        photos.push({ file, local: URL.createObjectURL(file) });
    }
    $('#files').value = '';
    renderPhotos();
}
$('#files').onchange = event => addPhotos(event.target.files);
const drop = $('#drop');
drop.ondragover = e => { e.preventDefault(); drop.classList.add('drag'); };
drop.ondragleave = () => drop.classList.remove('drag');
drop.ondrop = e => {
    e.preventDefault();
    drop.classList.remove('drag');
    addPhotos(e.dataTransfer.files);
};

// The preview never creates a gift or transmits a passcode or photo to the server.
const theatre = $('#theatre');
$('#preview').onclick = () => {
    music.pause();
    controls = null;
    showCountdown(false);
    stopScene();
    const frame = document.createElement('iframe');
    frame.title = '礼物预览';
    frame.src = '/gift.html?preview';
    frame.allow = 'autoplay';
    theatre.append(frame);
    theatre.showModal();
};
window.addEventListener('message', event => {
    if (event.origin !== location.origin || event.source !== $('#theatre iframe')?.contentWindow) return;
    if (event.data === 'ready') event.source.postMessage({ gift: gift() }, location.origin);
    if (event.data === 'close') theatre.close();
});
theatre.addEventListener('close', () => {
    $('#theatre iframe')?.remove();
    refresh();
    $('#preview').focus();
});

function qrImage(url) {
    const code = window.qrcode(0, 'M');
    code.addData(url);
    code.make();
    const size = code.getModuleCount();
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = (size + 8) * 14;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#08152c';
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            if (code.isDark(y, x)) ctx.fillRect((x + 4) * 14, (y + 4) * 14, 14, 14);
        }
    }
    return canvas.toDataURL('image/png');
}
function share(created, locked) {
    const url = new URL(created.sharePath, location.origin).href;
    $('#url').value = $('#open').href = url;
    $('#share-note').textContent = locked ? '分享链接或二维码，记得把暗号另行告诉 TA。' : '把链接或二维码发给 TA，等一封回信吧。';
    try {
        $('#save').href = $('#qr').src = qrImage(url);
        $('#save').download = 'WinterGift-' + created.shortCode + '.png';
        $('#qr').hidden = $('#save').hidden = false;
    } catch {
        $('#qr').hidden = $('#save').hidden = true;
        $('#share-note').textContent = '二维码暂不可用，请复制链接分享。';
    }
    $('#share').showModal();
}
$('#copy').onclick = async () => {
    try {
        await navigator.clipboard.writeText($('#url').value);
    } catch {
        $('#url').select();
        if (!document.execCommand('copy')) return toast('链接已选中，请长按或按 Ctrl+C 复制');
    }
    toast('已复制礼物链接');
};

form.addEventListener('submit', async event => {
    event.preventDefault();
    if (form.inert) return;
    const payload = gift();
    if (fields.passcode.value.trim()) {
        payload.passcode = fields.passcode.value;
        payload.passcodeHint = fields.passcodeHint.value.trim();
    }
    const progress = $('#create span');
    form.inert = true;
    $('#preview').disabled = true;
    $('#error').hidden = true;
    try {
        // Defer uploads until submission. Reuse successful uploads on retry.
        payload.photos = [];
        if (selected().photos) {
            for (const photo of photos) {
                if (!photo.url) {
                    progress.textContent = '上传照片 ' + (payload.photos.length + 1) + ' / ' + photos.length;
                    const body = new FormData();
                    body.append('file', photo.file);
                    photo.url = (await api('uploads/photo', body)).url;
                }
                payload.photos.push(photo.url);
            }
        }
        progress.textContent = '正在打包礼物…';
        const result = await api('gifts', payload);
        share(result, !!payload.passcode);
    } catch (error) {
        $('#error').textContent = error.message;
        $('#error').hidden = false;
    } finally {
        form.inert = false;
        $('#preview').disabled = false;
        progress.textContent = '生成专属礼物链接';
    }
});

updateText();
renderPhotos();
