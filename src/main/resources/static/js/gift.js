import { $, api, runScene, icon, toast } from './shared.js';
import { GALAXY, NEW_YEAR, templates, wishes, showCountdown } from './templates.js';
import { musicBox } from './music.js';

const preview = window.parent !== window && new URLSearchParams(location.search).has('preview');
const code = location.pathname.match(/^\/g\/([A-Za-z0-9]{6})$/)?.[1];
const path = 'gifts/' + code;
const box = musicBox($('#music'), active => {
    $('#music svg').replaceWith(icon(active ? 'sound' : 'music'));
    $('#music span').textContent = active ? '暂停' : '音乐';
}, { pendingGift: true });
let controls, replies = [], refreshing = 0;

function showError(form, message) {
    const node = form.querySelector('.error');
    node.textContent = message;
    node.hidden = !message;
}

function onPhoto(src) {
    $('#viewer img').src = src;
    $('#viewer').showModal();
}
function onGalaxyChange(enabled) {
    document.body.classList.toggle('gallery', enabled);
    $('#transform span').textContent = enabled ? '凝聚圣诞树' : '散作漫天星海';
    $('#transform').setAttribute('aria-pressed', String(enabled));
}
function enter() {
    $('#experience').hidden = false;
    document.body.classList.add('lit');
    $('#gate').classList.add('fade');
    setTimeout(() => { $('#gate').hidden = true; }, 525);
}
function fallback(data) {
    $('#replay').hidden = $('#reset').hidden = $('#transform').hidden = true;
    $('#fallback-photos').replaceChildren(...data.photos.map((src, i) => {
        const button = document.createElement('button');
        const image = new Image();
        image.src = src;
        image.alt = '回忆照片 ' + (i + 1);
        button.append(image);
        button.onclick = () => onPhoto(src);
        return button;
    }));
    enter();
    toast('此设备无法显示 3D 动画，仍可查看祝福信。');
}

async function openGift(data) {
    const template = templates.get(data.templateId);
    const name = data.recipientName || '';
    document.body.dataset.theme = template.theme;
    document.title = (name ? '送给 ' + name + ' 的礼物' : template.greeting) + ' · WinterGift';
    $('#scene').setAttribute('aria-label', data.templateId === NEW_YEAR ? '轻触夜空放烟花' : '可拖动旋转、双指缩放的' + template.title);
    $('#recipient').textContent = name;
    $('#recipient').hidden = !name;
    $('.dedication .signature').textContent = template.greeting;
    $('#salutation').textContent = !name || name === '亲爱的你' ? '亲爱的你，' : '亲爱的 ' + name + '，';
    $('#message').textContent = data.message || wishes[template.mood][0];
    $('#signature').textContent = data.senderName ? '—— ' + data.senderName : '';
    $('#reply').elements.authorName.value = name.slice(0, 48);
    $('#return').hidden = preview;
    $('#replies').hidden = $('#answer').hidden = preview;
    $('#transform').hidden = !template.action;
    $('#transform span').textContent = template.action || '';
    $('#transform').onclick = () => data.templateId === GALAXY ? controls?.toggleGalaxy() : controls?.trigger();
    $('#reset').hidden = data.templateId === NEW_YEAR;
    showCountdown(data.templateId === NEW_YEAR);
    renderReplies(data.replies || []);
    box.select(template.track, data.config.musicTrack);
    if (data.config.bgmEnabled) box.play();
    else box.pause();
    controls = await runScene(data, { onPhoto, onGalaxyChange, onReady: enter, onError: () => fallback(data) });
}

function renderReplies(items) {
    replies = items;
    $('#count').textContent = items.length;
    const messages = $('#messages');
    messages.replaceChildren();
    if (!items.length) {
        const p = document.createElement('p');
        p.textContent = '还没有回信，写下拆礼物时的心情吧。';
        messages.append(p);
    }
    for (const reply of items) {
        const article = document.createElement('article');
        const name = document.createElement('strong');
        const text = document.createElement('p');
        const time = document.createElement('time');
        name.textContent = reply.authorName;
        text.textContent = reply.content;
        time.dateTime = reply.createdAt;
        time.textContent = reply.createdAt.slice(0, 16).replace('T', ' ');
        article.append(name, text, time);
        messages.append(article);
    }
    messages.scrollTop = messages.scrollHeight;
}
async function openDrawer() {
    $('#envelope').close();
    $('#drawer').showModal();
    const seq = ++refreshing;
    showError($('#reply'), '');
    try {
        const items = await api(path + '/replies');
        if (seq === refreshing) renderReplies(items);
    } catch (error) {
        if (seq === refreshing) showError($('#reply'), error.message);
    }
}

$('#reply').onsubmit = async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector('button');
    if (button.disabled || preview) return;
    button.disabled = true;
    showError(form, '');
    const payload = { authorName: form.elements.authorName.value.trim(), content: form.elements.content.value.trim() };
    try {
        const reply = await api(path + '/replies', payload);
        refreshing++;
        renderReplies([...replies, reply]);
        form.elements.content.value = '';
        $('#drawer').close();
        const tip = document.createElement('span');
        tip.textContent = reply.authorName + '  ·  ' + reply.content;
        tip.addEventListener('animationend', () => tip.remove(), { once: true });
        $('#fly').replaceChildren(tip);
    } catch (error) {
        showError(form, error.message);
    } finally {
        button.disabled = false;
    }
};
$('#letter').onclick = () => $('#envelope').showModal();
$('#replies').onclick = $('#answer').onclick = openDrawer;
$('#reset').onclick = () => controls?.resetView();
$('#replay').onclick = () => controls?.replay();

$('#unlock').onsubmit = async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector('button');
    if (button.disabled) return;
    box.prime();
    button.disabled = true;
    showError(form, '');
    try {
        const data = await api(path + '/unlock', { passcode: form.elements.passcode.value });
        form.reset();
        await openGift(data);
    } catch (error) {
        showError(form, error.message);
        button.disabled = false;
        form.elements.passcode.select();
    }
};
async function start() {
    if (preview) {
        window.addEventListener('message', function receive(event) {
            if (event.source !== window.parent || event.origin !== location.origin || !event.data?.gift) return;
            window.removeEventListener('message', receive);
            openGift(event.data.gift);
        });
        window.addEventListener('keydown', event => {
            if (event.key === 'Escape' && !$('dialog[open]')) parent.postMessage('close', location.origin);
        });
        parent.postMessage('ready', location.origin);
        return;
    }
    try {
        if (!code) throw new Error('礼物链接不完整');
        const data = await api(path);
        if (!data.locked) {
            await openGift(data);
            return;
        }
        $('#loading').hidden = true;
        $('#unlock .signature').textContent = templates.get(data.templateId).greeting;
        $('#unlock').hidden = false;
        $('#to').textContent = data.recipientName;
        $('#hint').textContent = data.passcodeHint ? '提示 · ' + data.passcodeHint : '这份礼物需要暗号才能拆开';
    } catch (error) {
        box.pause();
        $('#loading').hidden = true;
        $('#unavailable').hidden = false;
        $('#unavailable h2').textContent = error.message;
    }
}
start();
