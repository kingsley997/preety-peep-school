// js/exams-cloud.js — cloud bridge for exam files.
// Loads AFTER js/exams.js. Migrates legacy local files to Firestore,
// fetches them on every device, and overrides preview/print/download/save/delete.
console.log("☁️ exams-cloud.js bridge active");

(function () {
    if (!window.UI || !UI.exams) { console.warn('exams-cloud: exams.js not loaded yet'); return; }
    const S = UI.exams;
    const CHUNK = 700000;

    const papers = () => Store.get('exam_papers') || [];
    const savePapers = l => Store.set('exam_papers', l);
    const legacyKey = id => 'alpha_tech_examfile_' + id;
    const schoolId = () => (typeof SYNC_SCHOOL_ID !== 'undefined') ? SYNC_SCHOOL_ID : 'school-main';
    const col = () => (window.Sync && Sync.db) ? Sync.db.collection('schools').doc(schoolId()).collection('examfiles') : null;
    const officer = () => (UI.currentSession && UI.currentSession.username) || 'Unknown';
    const guessMime = n => /\.pdf$/i.test(n) ? 'application/pdf' : /\.docx$/i.test(n) ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' : 'application/msword';
    const isFilePaper = p => p && p.fileName && (p.source === 'pdf' || p.source === 'word');

    // ---------- local cache (IndexedDB, localStorage fallback) ----------
    let dbp = null;
    function idb() {
        if (dbp) return dbp;
        dbp = new Promise(res => {
            if (!window.indexedDB) return res(null);
            let r; try { r = indexedDB.open('alpha_exams', 1); } catch (e) { return res(null); }
            r.onupgradeneeded = () => { const d = r.result; if (!d.objectStoreNames.contains('files')) d.createObjectStore('files'); };
            r.onsuccess = () => res(r.result);
            r.onerror = () => res(null);
        });
        return dbp;
    }
    async function cacheGet(id) {
        const db = await idb();
        if (!db) { try { return localStorage.getItem(legacyKey(id)); } catch (e) { return null; } }
        return new Promise(res => {
            try {
                const r = db.transaction('files', 'readonly').objectStore('files').get(id);
                r.onsuccess = () => res(r.result || null); r.onerror = () => res(null);
            } catch (e) { res(null); }
        });
    }
    async function cacheSet(id, url) {
        const db = await idb();
        if (!db) { try { localStorage.setItem(legacyKey(id), url); } catch (e) {} return; }
        await new Promise(res => {
            try {
                const t = db.transaction('files', 'readwrite');
                t.objectStore('files').put(url, id);
                t.oncomplete = res; t.onerror = res; t.onabort = res;
            } catch (e) { res(); }
        });
    }
    async function cacheDel(id) {
        const db = await idb();
        if (!db) { try { localStorage.removeItem(legacyKey(id)); } catch (e) {} return; }
        await new Promise(res => {
            try {
                const t = db.transaction('files', 'readwrite');
                t.objectStore('files').delete(id);
                t.oncomplete = res; t.onerror = res; t.onabort = res;
            } catch (e) { res(); }
        });
    }

    // ---------- cloud chunk store ----------
    async function cloudUpload(id, dataUrl, meta, onp) {
        const c = col(); if (!c) throw new Error('offline');
        const b64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
        const total = Math.ceil(b64.length / CHUNK);
        const ts = Date.now();
        for (let i = 0; i < total; i++) {
            await c.doc(id + '_' + i).set({ v: b64.slice(i * CHUNK, (i + 1) * CHUNK), updatedAt: ts, officer: officer() });
            if (onp) onp(i + 1, total);
        }
        await c.doc(id + '_meta').set({ v: { id, name: meta.name, size: meta.size || 0, mime: meta.mime || guessMime(meta.name), chunks: total }, updatedAt: ts, officer: officer() });
    }
    async function cloudMeta(id) {
        const c = col(); if (!c) return null;
        try { const d = await c.doc(id + '_meta').get(); return d.exists ? d.data().v : null; } catch (e) { return null; }
    }
    async function cloudFetch(id, onp) {
        const c = col(); if (!c) return null;
        const meta = await cloudMeta(id); if (!meta) return null;
        let b64 = '';
        for (let i = 0; i < meta.chunks; i++) {
            const d = await c.doc(id + '_' + i).get();
            if (!d.exists) return null;
            b64 += d.data().v;
            if (onp) onp(i + 1, meta.chunks);
        }
        return 'data:' + (meta.mime || 'application/octet-stream') + ';base64,' + b64;
    }
    async function cloudDelete(id) {
        const c = col(); if (!c) return;
        const meta = await cloudMeta(id);
        const n = meta ? meta.chunks : 0;
        try {
            const batch = Sync.db.batch();
            for (let i = 0; i < n; i++) batch.delete(c.doc(id + '_' + i));
            batch.delete(c.doc(id + '_meta'));
            await batch.commit();
        } catch (e) {}
    }
    async function ensureFile(id, onp) {
        const hit = await cacheGet(id);
        if (hit) return hit;
        const url = await cloudFetch(id, onp);
        if (url) await cacheSet(id, url);
        return url;
    }
    function blobURL(data) {
        const [meta, b64] = data.split(',');
        const mime = (meta.match(/:(.*?);/) || [])[1] || 'application/octet-stream';
        const bin = atob(b64); const arr = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
        return URL.createObjectURL(new Blob([arr], { type: mime }));
    }

    // ---------- upload queue ----------
    const queue = () => Store.get('exam_upload_queue') || [];
    const setQueue = q => Store.set('exam_upload_queue', q);
    function markCloud(id, val) {
        const l = papers(); const p = l.find(x => x.id === id);
        if (p) { p.fileCloud = val; p.updatedAt = Date.now(); savePapers(l); }
    }
    let draining = false;
    async function drain() {
        if (draining || !col()) return;
        const q = queue(); if (!q.length) return;
        draining = true;
        const done = [];
        for (const id of q) {
            const raw = await cacheGet('pending_' + id);
            if (!raw) { done.push(id); continue; }
            let pay; try { pay = JSON.parse(raw); } catch (e) { done.push(id); continue; }
            try {
                await cloudUpload(id, pay.dataUrl, pay.meta);
                await cacheSet(id, pay.dataUrl);
                await cacheDel('pending_' + id);
                markCloud(id, true);
                done.push(id);
                UI.toast(`${pay.meta.name} uploaded to cloud ☁️`, 'success');
            } catch (e) { break; }
        }
        if (done.length) setQueue(queue().filter(x => !done.includes(x)));
        draining = false;
        if (UI.currentScreen === 'exams-screen' && UI.renderExams) UI.renderExams();
    }

    // ---------- one-time migration of legacy local files ----------
    let migrating = false;
    async function migrate() {
        if (migrating) return;
        migrating = true;
        const list = papers();
        let changed = false;
        const jobs = [];
        list.forEach(p => {
            if (isFilePaper(p) && !p.hasFile) { p.hasFile = true; changed = true; }
            if (p.hasFile && !p.fileCloud) {
                let legacy = null;
                try { legacy = localStorage.getItem(legacyKey(p.id)); } catch (e) {}
                if (legacy) jobs.push({ p, data: legacy });
            }
        });
        if (changed) savePapers(list);
        for (const j of jobs) {
            await cacheSet(j.p.id, j.data);
            const meta = { name: j.p.fileName, size: j.p.fileSize || 0, mime: j.p.fileMime || guessMime(j.p.fileName) };
            try {
                if (!col()) throw new Error('offline');
                await cloudUpload(j.p.id, j.data, meta);
                markCloud(j.p.id, true);
                UI.toast(`${j.p.fileName} synced to cloud ☁️`, 'success');
            } catch (e) {
                await cacheSet('pending_' + j.p.id, JSON.stringify({ dataUrl: j.data, meta }));
                const q = queue(); if (!q.includes(j.p.id)) { q.push(j.p.id); setQueue(q); }
            }
            try { localStorage.removeItem(legacyKey(j.p.id)); } catch (e) {}
        }
        migrating = false;
        if (jobs.length && UI.currentScreen === 'exams-screen' && UI.renderExams) UI.renderExams();
    }

    // ---------- preview / print / download overrides ----------
    function ensurePreview() {
        let w = document.getElementById('exm-preview');
        if (!w) { w = document.createElement('div'); w.id = 'exm-preview'; document.body.appendChild(w); }
        return w;
    }
    function bar(p, inner) {
        const w = ensurePreview();
        w.innerHTML = `
        <div class="exm-preview-bar">
            <div><strong>${esc(p.subject)}</strong><span>${esc(p.className)} · ${esc(p.type)} · Term ${p.term} ${p.fileCloud ? '· ☁️ In cloud' : ''}</span></div>
            <div class="exm-preview-actions">
                <button class="btn btn-primary exm-sm" onclick="UI.exmPrint('${p.id}')">🖨️ Print</button>
                <button class="btn exm-ghost exm-sm" onclick="UI.exmDownload('${p.id}')">⬇️ Download</button>
                <button class="btn exm-ghost exm-sm" onclick="UI.exmShare('${p.id}')">📤 Share</button>
                <button class="btn exm-ghost exm-sm" onclick="UI.exmClosePreview()">✕ Close</button>
            </div>
        </div>${inner}`;
        w.classList.add('open');
    }
    const progress = (d, t, label) => `<div class="exm-upbar"><div class="exm-upbar-top"><span>${label}</span><span>${d}/${t}</span></div><div class="exm-bar"><i style="width:${t ? Math.round(d / t * 100) : 0}%"></i></div></div>`;
    function printBlob(url) {
        const f = document.createElement('iframe');
        f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
        f.src = url;
        f.onload = () => setTimeout(() => {
            try { f.contentWindow.focus(); f.contentWindow.print(); }
            catch (e) { window.open(url, '_blank', 'noopener'); }
            setTimeout(() => f.remove(), 6000);
        }, 700);
        document.body.appendChild(f);
    }
    function markPrinted(id) {
        const l = papers(); const p = l.find(x => x.id === id);
        if (p && p.status === 'ready') { p.status = 'printed'; p.updatedAt = Date.now(); savePapers(l); if (UI.renderExams) UI.renderExams(); }
    }

    const origPreview = UI.exmPreview, origPrint = UI.exmPrint, origDownload = UI.exmDownload,
          origDelete = UI.exmDelete, origSave = UI.exmSave, origRemote = UI.onRemoteUpdate, origRender = UI.renderExams;

    UI.exmPreview = async function (id) {
        const p = papers().find(x => x.id === id);
        if (!p || !p.hasFile) return origPreview(id);
        S.previewId = id;
        bar(p, `<div class="exm-loading"><div class="exm-spinner"></div><p>Fetching exam file from cloud…</p><div id="exm-load-bar" style="width:min(320px,80vw)"></div></div>`);
        let url = null;
        try {
            url = await ensureFile(id, (d, t) => {
                const b = document.getElementById('exm-load-bar');
                if (b) b.innerHTML = progress(d, t, 'Downloading');
            });
        } catch (e) { url = null; }
        if (S.previewId !== id) return;
        if (url && p.source === 'pdf') { bar(p, `<iframe class="exm-pdf" src="${blobURL(url)}" title="${esc(p.subject)} PDF"></iframe>`); return; }
        if (url && p.source === 'word') {
            bar(p, `<div class="exm-a4-scroll"><div class="exm-a4"><div class="exm-word-note"><div class="exm-empty-icon">📘</div>
                <h3>${esc(p.fileName)}</h3>
                <p>This Word file is synced to every device. Browsers cannot display .doc/.docx inline — download the original, or paste its text into this subject to print it as an A4 paper.</p>
                <div style="display:flex;gap:.5rem;justify-content:center;flex-wrap:wrap;">
                    <button class="btn btn-primary" onclick="UI.exmDownload('${p.id}')">⬇️ Download original</button>
                    <button class="btn exm-ghost" onclick="UI.exmOpenEditor('${p.id}')">📋 Paste text instead</button>
                </div></div></div></div>`);
            return;
        }
        if (p.html && p.html.trim()) return origPreview(id);
        bar(p, `<div class="exm-loading"><div class="exm-empty-icon">☁️</div>
            <p>The file has not reached the cloud yet. It uploads automatically from <b>${esc(p.uploadedBy || 'the uploader')}</b>'s device once it is online. Open Exams on that device once, then retry here.</p>
            <button class="btn btn-primary exm-sm" onclick="UI.exmPreview('${p.id}')">🔄 Check again</button></div>`);
    };

    UI.exmPrint = async function (id) {
        const p = papers().find(x => x.id === id);
        if (p && p.hasFile && p.source === 'pdf') {
            UI.toast('Preparing PDF for printing…', 'info');
            let url = null; try { url = await ensureFile(id); } catch (e) {}
            if (url) { printBlob(blobURL(url)); markPrinted(id); return; }
            if (p.html && p.html.trim()) return origPrint(id);
            return alert('The PDF has not reached this device yet. Check the connection and try again.');
        }
        return origPrint(id);
    };

    UI.exmDownload = async function (id) {
        const p = papers().find(x => x.id === id);
        if (p && p.hasFile) {
            UI.toast('Preparing download…', 'info');
            let url = null; try { url = await ensureFile(id); } catch (e) {}
            if (url) {
                const a = document.createElement('a');
                a.href = url; a.download = p.fileName;
                document.body.appendChild(a); a.click(); a.remove();
                UI.toast('Original file downloaded', 'success');
                return;
            }
            if (!p.html || !p.html.trim()) return alert('The file has not reached this device yet. Check the connection and try again.');
        }
        return origDownload(id);
    };

    UI.exmDelete = function (id) {
        const p = papers().find(x => x.id === id);
        if (!p) return;
        UI.showConfirm(`Delete the ${p.subject} exam for ${p.className}?\n\nThis removes the paper and its file from every device.`, async () => {
            savePapers(papers().filter(x => x.id !== id));
            await cloudDelete(id);
            await cacheDel(id);
            try { localStorage.removeItem(legacyKey(id)); } catch (e) {}
            if (S.selected) S.selected.delete(id);
            if (UI.renderExams) UI.renderExams();
            UI.toast('Exam deleted', 'danger');
        });
    };

    UI.exmSave = async function () {
        const before = papers();
        const beforeFileIds = before.filter(isFilePaper).map(p => p.id);
        const stamp = before.map(p => p.id + ':' + (p.updatedAt || 0));
        await origSave();
        const after = papers();
        const touched = after.find(p => !stamp.includes(p.id + ':' + (p.updatedAt || 0)));
        const afterFileIds = after.filter(isFilePaper).map(p => p.id);
        for (const id of beforeFileIds) {
            if (!afterFileIds.includes(id)) { await cloudDelete(id); await cacheDel(id); }
        }
        if (touched && isFilePaper(touched)) { await migrate(); await drain(); }
    };

    UI.onRemoteUpdate = function (key) {
        if (origRemote) origRemote(key);
        if (key === 'exam_papers') migrate();
        if (key === 'exam_upload_queue' && UI.currentScreen === 'exams-screen' && UI.renderExams) UI.renderExams();
    };

    UI.renderExams = function () {
        if (origRender) origRender();
        const scr = document.getElementById('exams-screen');
        if (!scr) return;
        const q = queue();
        const old = scr.querySelector('#exm-retry'); if (old) old.remove();
        if (q.length) {
            const hdr = scr.querySelector('.dashboard-header');
            if (hdr) {
                const b = document.createElement('button');
                b.id = 'exm-retry'; b.className = 'btn exm-ghost exm-sm';
                b.textContent = `⏳ ${q.length} upload${q.length > 1 ? 's' : ''} pending — Retry`;
                b.onclick = () => drain();
                hdr.appendChild(b);
            }
        }
        scr.querySelectorAll('.exm-row').forEach(row => {
            const id = row.getAttribute('data-id');
            const p = papers().find(x => x.id === id);
            if (!p || !p.hasFile) return;
            const meta = row.querySelector('.exm-meta');
            if (!meta || meta.querySelector('.exm-cloud')) return;
            const span = document.createElement('span');
            span.className = 'exm-cloud ' + (p.fileCloud ? 'exm-cloud-ok' : 'exm-cloud-wait');
            span.textContent = p.fileCloud ? '☁️ In cloud' : '⏳ Local only';
            meta.appendChild(span);
        });
    };

    UI.exmRetryUploads = drain;
    window.addEventListener('online', drain);
    setInterval(() => { if (queue().length && navigator.onLine) drain(); }, 20000);
    setTimeout(() => { migrate(); drain(); }, 1500);
})();