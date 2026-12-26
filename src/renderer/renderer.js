/* EasyMC Desktop — arayüz mantığı (çerçevesiz, bağımlılıksız) */
'use strict';

const bridge = window.easymc;

/** @type {{name:string, uuid:string, session:string, token:string, redeemedAt:number}[]} */
const accounts = [];

const PANELS = {
    account: ['Hesap', "EasyMC token'ını gir, hesabı ve oturumunu al."],
    session: ['Oturum', 'Aldığın hesapların oturumlarını yönet.'],
    proxy: ['Auth sunucusu', 'Yerel oturum sunucusunu çalıştır ve yönet.'],
    log: ['Günlük', 'Uygulamanın yaptığı her şey burada.'],
    about: ['Hakkında', 'Emeği geçenler, lisans ve sürüm bilgisi.'],
};

const $ = (id) => document.getElementById(id);

/* ------------------------------------------------------------------ */
/* Yardımcılar                                                          */
/* ------------------------------------------------------------------ */

function toast(message, kind = 'info') {
    const el = $('toast');
    el.textContent = message;
    el.className = `toast show ${kind}`;
    clearTimeout(toast._timer);
    toast._timer = setTimeout(() => (el.className = 'toast'), 2600);
}

function setStatus(text, state = '') {
    $('status-text').textContent = text;
    $('status-dot').className = `status-dot ${state}`;
}

/** IPC hataları "Error invoking remote method 'x': Error: mesaj" biçiminde gelir. */
function cleanError(error) {
    const raw = String(error?.message ?? error ?? 'Bilinmeyen hata');
    return raw.replace(/^Error invoking remote method '[^']+':\s*/, '').replace(/^Error:\s*/, '');
}

async function copy(text, label = 'Kopyalandı') {
    try {
        await navigator.clipboard.writeText(text);
        toast(label, 'success');
    } catch {
        toast('Kopyalanamadı', 'error');
    }
}

function textOf(id) {
    return $(id)?.textContent?.trim() ?? '';
}

function fmtTime(iso) {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString('tr-TR');
}

/* ------------------------------------------------------------------ */
/* Gezinme                                                              */
/* ------------------------------------------------------------------ */

function showPanel(name) {
    document.querySelectorAll('.nav-item').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.panel === name);
    });
    document.querySelectorAll('.panel').forEach((panel) => {
        panel.classList.toggle('active', panel.id === `panel-${name}`);
    });
    const [title, subtitle] = PANELS[name] ?? PANELS.account;
    $('panel-title').textContent = title;
    $('panel-subtitle').textContent = subtitle;
}

$('nav').addEventListener('click', (event) => {
    const btn = event.target.closest('.nav-item');
    if (btn) showPanel(btn.dataset.panel);
});

/* ------------------------------------------------------------------ */
/* Hesap                                                                */
/* ------------------------------------------------------------------ */

async function redeem() {
    const input = $('token');
    const token = input.value.trim();
    if (!token) {
        toast('Önce bir token gir', 'error');
        input.focus();
        return;
    }

    const button = $('redeem-btn');
    button.disabled = true;
    button.textContent = 'Alınıyor…';
    setStatus('Token doğrulanıyor…', 'busy');

    try {
        const result = await bridge.easy.redeem(token);

        $('account-card').hidden = false;
        $('account-name').textContent = result.mcName ?? '—';
        $('account-uuid').textContent = result.uuid ?? '—';
        $('account-session').textContent = result.session ?? '—';

        const head = $('account-head');
        head.textContent = (result.mcName ?? '?').slice(0, 1).toUpperCase();
        head.style.backgroundImage = '';

        bridge.easy
            .skin(token)
            .then((dataUrl) => {
                if (dataUrl) head.style.backgroundImage = `url("${dataUrl}")`;
            })
            .catch(() => undefined);

        accounts.push({
            name: result.mcName ?? '—',
            uuid: result.uuid ?? '',
            session: result.session ?? '',
            token,
            redeemedAt: Date.now(),
        });
        renderSessions();

        input.value = '';
        setStatus('Hazır', 'ok');
        toast(`${result.mcName} alındı`, 'success');
        showPanel('account');
    } catch (error) {
        setStatus('Hata', 'err');
        toast(cleanError(error), 'error');
        // Şerit güncellensin ama durum satırındaki hata mesajı korunsun.
        void refreshService({ updateStatus: false });
    } finally {
        button.disabled = false;
        button.textContent = 'Hesabı al';
    }
}

$('redeem-btn').addEventListener('click', redeem);
$('token').addEventListener('keydown', (event) => {
    if (event.key === 'Enter') redeem();
});

document.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-copy]');
    if (!btn) return;
    const value = textOf(btn.dataset.copy);
    if (value && value !== '—') copy(value);
});

$('check-session-btn').addEventListener('click', async () => {
    const session = textOf('account-session');
    if (!session || session === '—') return;
    try {
        const result = await bridge.easy.sessionStatus([session]);
        const status = result?.[session] ?? {};
        const expired = Boolean(status.expired);
        toast(expired ? 'Oturum süresi dolmuş' : 'Oturum geçerli', expired ? 'error' : 'success');
    } catch (error) {
        toast(cleanError(error), 'error');
    }
});

function renderService(state) {
    const banner = $('service-banner');
    if (state?.online) {
        banner.hidden = true;
        $('api-pill').textContent = `API: ${state.version ? 'v' + state.version : 'bağlı'}`;
        return;
    }
    banner.hidden = false;
    $('service-banner-text').textContent =
        state?.message ?? 'easymc.io API adresine ulaşılamıyor.';
    $('api-pill').textContent = 'API: kapalı';
    $('client-version').textContent = '—';
    $('client-auth').textContent = '—';
}

/** Servis durumunu sorar; ayaktaysa istemci bilgilerini de tazeler. */
async function refreshService({ retry = false, notify = false, updateStatus = true } = {}) {
    let state;
    try {
        state = await bridge.easy.service(retry);
    } catch (error) {
        state = { online: false, message: cleanError(error) };
    }
    renderService(state);

    if (state.online) {
        try {
            const settings = await bridge.easy.clientSettings();
            $('client-version').textContent = settings?.version ?? '—';
            $('client-auth').textContent = settings?.authServer ?? '—';
        } catch {
            /* servis yeni düştüyse bilgiler '—' kalır */
        }
        if (updateStatus) setStatus('Hazır', 'ok');
        if (notify) toast('Servis çalışıyor', 'success');
    } else {
        if (updateStatus) setStatus('Servis kapalı', 'err');
        if (notify) toast('Servis hâlâ yanıt vermiyor', 'error');
    }
    return state;
}

$('refresh-client-btn').addEventListener('click', () => refreshService({ retry: true, notify: true }));
$('service-retry').addEventListener('click', () => refreshService({ retry: true, notify: true }));

$('api-save').addEventListener('click', async () => {
    const value = $('api-url').value.trim();
    try {
        const settings = await bridge.settings.set({ apiBaseUrl: value });
        $('api-url').value = settings.apiBaseUrl;
        toast('API adresi kaydedildi', 'success');
        await refreshService({ retry: true });
    } catch (error) {
        toast(cleanError(error), 'error');
    }
});

/* ------------------------------------------------------------------ */
/* Oturumlar                                                            */
/* ------------------------------------------------------------------ */

function renderSessions() {
    const list = $('session-list');
    const select = $('join-session');

    if (!accounts.length) {
        list.innerHTML = '<li class="empty">Henüz bir hesap almadın.</li>';
        select.innerHTML = '<option value="">Hesap yok</option>';
        return;
    }

    list.innerHTML = '';
    select.innerHTML = '';

    accounts.forEach((account, index) => {
        const li = document.createElement('li');

        const left = document.createElement('div');
        const name = document.createElement('div');
        name.className = 'session-name';
        name.textContent = account.name;
        const meta = document.createElement('div');
        meta.className = 'session-meta';
        meta.textContent = `${fmtTime(new Date(account.redeemedAt).toISOString())} · ${account.uuid || 'uuid yok'}`;
        left.append(name, meta);

        const right = document.createElement('div');
        right.className = 'row';

        const check = document.createElement('button');
        check.className = 'btn ghost small-btn';
        check.textContent = 'Sorgula';
        check.addEventListener('click', async () => {
            try {
                const result = await bridge.easy.sessionStatus([account.session]);
                const expired = Boolean(result?.[account.session]?.expired);
                meta.textContent = expired ? 'süresi dolmuş' : 'geçerli';
                meta.style.color = expired ? 'var(--danger)' : 'var(--ok)';
            } catch (error) {
                toast(cleanError(error), 'error');
            }
        });

        const copyBtn = document.createElement('button');
        copyBtn.className = 'btn ghost small-btn';
        copyBtn.textContent = 'Kopyala';
        copyBtn.addEventListener('click', () => copy(account.session, 'Oturum kopyalandı'));

        right.append(check, copyBtn);
        li.append(left, right);
        list.appendChild(li);

        const option = document.createElement('option');
        option.value = String(index);
        option.textContent = account.name;
        select.appendChild(option);
    });
}

$('refresh-sessions-btn').addEventListener('click', async () => {
    if (!accounts.length) return toast('Sorgulanacak oturum yok', 'error');
    try {
        const sessions = accounts.map((a) => a.session);
        const result = await bridge.easy.sessionStatus(sessions);
        const items = [...$('session-list').children];
        sessions.forEach((session, index) => {
            const expired = Boolean(result?.[session]?.expired);
            const meta = items[index]?.querySelector('.session-meta');
            if (meta) {
                meta.textContent = expired ? 'süresi dolmuş' : 'geçerli';
                meta.style.color = expired ? 'var(--danger)' : 'var(--ok)';
            }
        });
        toast('Oturumlar sorgulandı', 'success');
    } catch (error) {
        toast(cleanError(error), 'error');
    }
});

$('join-btn').addEventListener('click', async () => {
    const index = Number($('join-session').value);
    const account = accounts[index];
    const serverId = $('join-server').value.trim();
    if (!account) return toast('Önce bir hesap al', 'error');
    if (!serverId) return toast('serverId gerekli', 'error');

    const button = $('join-btn');
    button.disabled = true;
    try {
        await bridge.easy.join(account.session, serverId);
        toast(`${account.name} → ${serverId} katılma isteği gönderildi`, 'success');
    } catch (error) {
        toast(cleanError(error), 'error');
    } finally {
        button.disabled = false;
    }
});

/* ------------------------------------------------------------------ */
/* Auth sunucusu                                                        */
/* ------------------------------------------------------------------ */

function renderProxy(state) {
    const running = Boolean(state?.running);
    $('proxy-badge').textContent = running ? 'Çalışıyor' : 'Kapalı';
    $('proxy-badge').className = `badge ${running ? 'on' : 'off'}`;
    $('proxy-url').textContent = running ? state.url : '—';
    $('proxy-start-btn').disabled = running;
    $('proxy-stop-btn').disabled = !running;
    $('proxy-copy-btn').disabled = !running;
}

async function refreshProxy() {
    try {
        renderProxy(await bridge.proxy.status());
    } catch {
        renderProxy(null);
    }
}

$('proxy-start-btn').addEventListener('click', async () => {
    const port = Number($('proxy-port').value) || 32123;
    $('proxy-start-btn').disabled = true;
    try {
        const state = await bridge.proxy.start(port);
        renderProxy(state);
        await bridge.settings.set({ proxyPort: port });
        toast(`Sunucu ${state.url} adresinde çalışıyor`, 'success');
    } catch (error) {
        renderProxy(await bridge.proxy.status().catch(() => null));
        toast(cleanError(error), 'error');
    }
});

$('proxy-stop-btn').addEventListener('click', async () => {
    try {
        renderProxy(await bridge.proxy.stop());
        toast('Sunucu durduruldu');
    } catch (error) {
        toast(cleanError(error), 'error');
    }
});

$('proxy-copy-btn').addEventListener('click', () => {
    const url = textOf('proxy-url');
    if (url && url !== '—') copy(url, 'Adres kopyalandı');
});

/* ------------------------------------------------------------------ */
/* Günlük                                                               */
/* ------------------------------------------------------------------ */

let lastLogLine = null;

function paintLogLine(line, entry) {
    line.textContent = '';
    line.className = `l-${entry.level}`;

    const time = document.createElement('span');
    time.className = 'l-time';
    time.textContent = `${fmtTime(entry.time)} `;

    const text = document.createTextNode(entry.message);
    line.append(time, text);

    // Aynı hata tekrarlandıysa tek satırda "×N" olarak gösterilir.
    if ((entry.count ?? 1) > 1) {
        const badge = document.createElement('span');
        badge.className = 'l-count';
        badge.textContent = ` ×${entry.count}`;
        line.appendChild(badge);
    }
}

function appendLog(entry) {
    const logEl = $('log');

    if (entry.replaced && lastLogLine) {
        paintLogLine(lastLogLine, entry);
    } else {
        const line = document.createElement('div');
        paintLogLine(line, entry);
        logEl.appendChild(line);
        lastLogLine = line;
    }

    while (logEl.childElementCount > 600) logEl.firstElementChild.remove();
    if ($('autoscroll').checked) logEl.scrollTop = logEl.scrollHeight;
}

async function loadLogHistory() {
    const logEl = $('log');
    logEl.innerHTML = '';
    const history = await bridge.log.history();
    history.forEach(appendLog);
}

bridge.log.onLine(appendLog);

$('log-clear-btn').addEventListener('click', async () => {
    await bridge.log.clear();
    $('log').innerHTML = '';
    toast('Günlük temizlendi');
});

/* ------------------------------------------------------------------ */
/* Hakkında                                                             */
/* ------------------------------------------------------------------ */

function renderCredits(credits) {
    const list = $('credits');
    list.innerHTML = '';
    (credits ?? []).forEach((credit) => {
        const li = document.createElement('li');

        const who = document.createElement('div');
        who.className = 'who';
        const name = document.createElement('strong');
        name.textContent = credit.name;
        const role = document.createElement('em');
        role.textContent = credit.role;
        who.append(name, role);

        const note = document.createElement('p');
        note.textContent = credit.note;

        li.append(who, note);

        if (credit.url) {
            const link = document.createElement('a');
            link.href = '#';
            link.textContent = credit.url;
            link.addEventListener('click', (event) => {
                event.preventDefault();
                bridge.openExternal(credit.url).catch(() => undefined);
            });
            li.appendChild(link);
        }

        list.appendChild(li);
    });
}

/** Hakkında → "Servis durumu" altındaki bağlantılar. */
function renderServiceLinks(links) {
    const container = $('service-links');
    container.innerHTML = '';
    const entries = [
        ['easymc.org (bilgi sitesi)', links?.infoSite],
        ['Orijinal depo (Cormanz)', links?.originalRepo],
    ].filter(([, url]) => Boolean(url));

    entries.forEach(([label, url]) => {
        const btn = document.createElement('button');
        btn.className = 'btn ghost small-btn';
        btn.textContent = label;
        btn.addEventListener('click', () => bridge.openExternal(url).catch(() => undefined));
        container.appendChild(btn);
    });
}

function renderLinks(links) {
    const container = $('links');
    container.innerHTML = '';
    const labels = {
        originalRepo: 'Orijinal depo (Cormanz)',
        forkRepo: 'Bu çatal (fork)',
        easymcSite: 'easymc.io (kapalı)',
        infoSite: 'easymc.org (bilgi sitesi)',
        issues: 'Hata bildir',
        license: 'Lisans',
    };
    Object.entries(links ?? {}).forEach(([key, url]) => {
        const btn = document.createElement('button');
        btn.className = 'btn ghost small-btn';
        btn.textContent = labels[key] ?? key;
        btn.addEventListener('click', () => bridge.openExternal(url).catch(() => undefined));
        container.appendChild(btn);
    });
}

/* ------------------------------------------------------------------ */
/* Başlangıç                                                            */
/* ------------------------------------------------------------------ */

async function init() {
    try {
        const meta = await bridge.meta();
        $('app-version').textContent = meta.version;
        $('meta-version').textContent = meta.version;
        $('meta-platform').textContent = meta.platform;
        $('meta-electron').textContent = meta.versions.electron;
        $('meta-chrome').textContent = meta.versions.chrome;
        $('meta-node').textContent = meta.versions.node;
        $('meta-api').textContent = meta.api;
        renderCredits(meta.credits);
        renderLinks(meta.links);
        renderServiceLinks(meta.links);
    } catch (error) {
        toast(cleanError(error), 'error');
    }

    try {
        const settings = await bridge.settings.get();
        $('proxy-port').value = settings.proxyPort;
        $('api-url').value = settings.apiBaseUrl ?? '';
        if (settings.theme === 'light') document.body.dataset.theme = 'light';
    } catch {
        /* varsayılanlarla devam */
    }

    await loadLogHistory();
    await refreshProxy();
    await refreshService();

    $('token').focus();
}

renderSessions();
init();
