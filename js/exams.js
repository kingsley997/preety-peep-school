// js/exams.js — Exams: class cards, subject papers, editor (upload / paste / type),
// A4 preview, print, download, share. ONE editable class teacher per class (shared across
// every section); subjects inherit it automatically — no per-subject teacher entry.
console.log("✅ exams.js loaded successfully!");

(function () {
    if (!window.UI) return;

    const S = {
        view: 'classes', classId: '', search: '', year: '', term: 0, type: 'All',
        subSearch: '', sort: 'manual', status: '', selected: new Set(),
        editId: null, tab: 'upload', previewId: null, undo: null, undoTimer: null,
        dragId: null, file: null, busy: false, cached: new Set(), pending: new Set(),
        teacherEditClass: ''
    };
    UI.exams = S;

    const esc = window.esc || (s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'));
    const dstr = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const today = () => dstr(new Date());
    const TYPES = ['Mid-Term', 'End of Term', 'Mock', 'Class Test'];
    const CHUNK = 700000;
    const MAX_FILE = 10 * 1024 * 1024;

    const CORE = {
        'Pre-School': ['Literacy', 'Numeracy', 'Creative Arts', 'Environmental Studies', 'Ghanaian Language'],
        'Lower Primary': ['English Language', 'Mathematics', 'Science', 'Social Studies', 'RME', 'ICT', 'French', 'Ghanaian Language', 'Creative Arts'],
        'Upper Primary': ['English Language', 'Mathematics', 'Science', 'Social Studies', 'RME', 'ICT', 'French', 'Ghanaian Language', 'Creative Arts'],
        'JHS': ['English Language', 'Mathematics', 'Integrated Science', 'Social Studies', 'RME', 'ICT', 'French', 'Ghanaian Language', 'Career Technology']
    };
    const COMMON = [...new Set([...CORE['Lower Primary'], ...CORE['Upper Primary'], ...CORE.JHS, ...CORE['Pre-School']])].sort();
    const GROUPS = [['Pre-School', 'Pre-School'], ['Lower Primary', 'Lower Primary'], ['Upper Primary', 'Upper Primary'], ['JHS', 'JHS']];

    const FALLBACK = [
        { id: 'class_creche',   name: 'Creche',    group: 'Pre-School',    teacher: 'Madam Abena Owusu' },
        { id: 'class_nursery1', name: 'Nursery 1', group: 'Pre-School',    teacher: 'Madam Abena Owusu' },
        { id: 'class_nursery2', name: 'Nursery 2', group: 'Pre-School',    teacher: 'Madam Esi Nyarko' },
        { id: 'class_kg1',      name: 'KG 1',      group: 'Pre-School',    teacher: 'Madam Esi Nyarko' },
        { id: 'class_kg2',      name: 'KG 2',      group: 'Pre-School',    teacher: 'Madam Adjoa Larbi' },
        { id: 'class_basic1',   name: 'Basic 1',   group: 'Lower Primary', teacher: 'Madam Ama Serwaa' },
        { id: 'class_basic2',   name: 'Basic 2',   group: 'Lower Primary', teacher: 'Madam Efua Ansah' },
        { id: 'class_basic3',   name: 'Basic 3',   group: 'Lower Primary', teacher: 'Mr. Yaw Boateng' },
        { id: 'class_basic4',   name: 'Basic 4',   group: 'Upper Primary', teacher: 'Mr. Kwame Mensah' },
        { id: 'class_basic5',   name: 'Basic 5',   group: 'Upper Primary', teacher: 'Mr. Kojo Antwi' },
        { id: 'class_basic6',   name: 'Basic 6',   group: 'Upper Primary', teacher: 'Madam Dede Nyarko' },
        { id: 'class_jhs1',     name: 'JHS 1',     group: 'JHS',           teacher: 'Mr. Nii Armah Quartey' },
        { id: 'class_jhs2',     name: 'JHS 2',     group: 'JHS',           teacher: 'Mr. Yaw Darko' },
        { id: 'class_jhs3',     name: 'JHS 3',     group: 'JHS',           teacher: 'Mr. Kofi Adjei' }
    ];

    const classes = () => (window.SchoolData ? SchoolData.list() : FALLBACK).map(c => ({
        id: c.id, name: c.name, group: c.group || c.level, level: c.group || c.level, teacher: c.teacher
    }));
    const cls = id => classes().find(c => c.id === id);
    const groupLabel = c => c.group || c.level || (window.SchoolData ? SchoolData.levelGroup(c.name) : 'Lower Primary');
    const coreOf = c => CORE[groupLabel(c)] || CORE['Lower Primary'];
    const iconOf = c => ({ 'Pre-School': '🧸', 'Lower Primary': '📘', 'Upper Primary': '📕', 'JHS': '🎓' }[groupLabel(c)] || '📘');
    const teacherOf = c => (window.SchoolData ? SchoolData.teacher(c.id) : '') || c.teacher || '';
    const rollOf = c => {
        if (window.SchoolData) return SchoolData.count(c.id);
        const live = (Store.get('classes') || []).find(x => x.id === c.id);
        return ((live && live.students) || []).length;
    };

    const SCHOOL = { name: 'MOUNT ZION ROYAL COMPLEX', address: 'P.O. Box 128, Kasoa, Central Region', phone: '+233 24 000 0000', logo: 'images/Mount-Zion-Royal-Complex-Crest.png' };

    const papers = () => Store.get('exam_papers') || [];
    const savePapers = list => Store.set('exam_papers', list);
    const officer = () => (UI.currentSession && UI.currentSession.username) || 'Unknown';

    const EXAM_ID_MAP = {
        nursery: 'class_nursery1', kg1: 'class_kg1', kg2: 'class_kg2',
        primary1: 'class_basic1', primary2: 'class_basic2', primary3: 'class_basic3',
        primary4: 'class_basic4', primary5: 'class_basic5', primary6: 'class_basic6',
        jhs1: 'class_jhs1', jhs2: 'class_jhs2', jhs3: 'class_jhs3'
    };
    function migrateExamClassIds() {
        if (Store.get('exam_classids_v2')) return;
        const list = papers();
        let changed = false;
        list.forEach(p => {
            const mapped = EXAM_ID_MAP[p.classId];
            if (mapped) { p.classId = mapped; changed = true; }
            const c = cls(p.classId);
            if (c && p.className !== c.name) { p.className = c.name; changed = true; }
        });
        if (changed) savePapers(list);
        Store.set('exam_classids_v2', true);
    }

    // ================= CLOUD FILE STORE =================
    function fileCol() {
        if (!window.Sync || !Sync.db) return null;
        const schoolId = (typeof SYNC_SCHOOL_ID !== 'undefined') ? SYNC_SCHOOL_ID : 'school-main';
        return Sync.db.collection('schools').doc(schoolId).collection('examfiles');
    }
    let dbPromise = null;
    function idb() {
        if (dbPromise) return dbPromise;
        dbPromise = new Promise(resolve => {
            if (!window.indexedDB) return resolve(null);
            let req;
            try { req = indexedDB.open('alpha_exams', 1); } catch (e) { return resolve(null); }
            req.onupgradeneeded = () => { const d = req.result; if (!d.objectStoreNames.contains('files')) d.createObjectStore('files'); };
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => resolve(null);
        });
        return dbPromise;
    }
    async function cacheGet(id) {
        const db = await idb();
        if (!db) { try { return localStorage.getItem('alpha_tech_examfile_' + id); } catch (e) { return null; } }
        return new Promise(resolve => {
            try {
                const r = db.transaction('files', 'readonly').objectStore('files').get(id);
                r.onsuccess = () => resolve(r.result || null);
                r.onerror = () => resolve(null);
            } catch (e) { resolve(null); }
        });
    }
    async function cacheSet(id, url) {
        const db = await idb();
        if (!db) { try { localStorage.setItem('alpha_tech_examfile_' + id, url); } catch (e) {} }
        else await new Promise(resolve => {
            try {
                const t = db.transaction('files', 'readwrite');
                t.objectStore('files').put(url, id);
                t.oncomplete = resolve; t.onerror = resolve; t.onabort = resolve;
            } catch (e) { resolve(); }
        });
        S.cached.add(id);
    }
    async function cacheDel(id) {
        const db = await idb();
        if (!db) { try { localStorage.removeItem('alpha_tech_examfile_' + id); } catch (e) {} }
        else await new Promise(resolve => {
            try {
                const t = db.transaction('files', 'readwrite');
                t.objectStore('files').delete(id);
                t.oncomplete = resolve; t.onerror = resolve; t.onabort = resolve;
            } catch (e) { resolve(); }
        });
        S.cached.delete(id);
    }
    async function refreshCacheIndex() {
        const db = await idb();
        if (!db) return;
        await new Promise(resolve => {
            try {
                const r = db.transaction('files', 'readonly').objectStore('files').getAllKeys();
                r.onsuccess = () => { S.cached = new Set(r.result || []); resolve(); };
                r.onerror = () => resolve();
            } catch (e) { resolve(); }
        });
    }
    async function cloudUpload(id, dataUrl, meta, onProgress) {
        const col = fileCol();
        if (!col) throw new Error('offline');
        const b64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
        const total = Math.ceil(b64.length / CHUNK);
        const ts = Date.now();
        for (let i = 0; i < total; i++) {
            await col.doc(id + '_' + i).set({ v: b64.slice(i * CHUNK, (i + 1) * CHUNK), updatedAt: ts, officer: officer() });
            if (onProgress) onProgress(i + 1, total);
        }
        await col.doc(id + '_meta').set({ v: { id, name: meta.name, size: meta.size, mime: meta.mime, chunks: total }, updatedAt: ts, officer: officer() });
    }
    async function cloudMeta(id) {
        const col = fileCol(); if (!col) return null;
        try { const d = await col.doc(id + '_meta').get(); return d.exists ? d.data().v : null; } catch (e) { return null; }
    }
    async function cloudFetch(id, onProgress) {
        const col = fileCol(); if (!col) throw new Error('offline');
        const metaDoc = await col.doc(id + '_meta').get();
        if (!metaDoc.exists) return null;
        const meta = metaDoc.data().v;
        let b64 = '';
        for (let i = 0; i < meta.chunks; i++) {
            const d = await col.doc(id + '_' + i).get();
            if (!d.exists) throw new Error('incomplete');
            b64 += d.data().v;
            if (onProgress) onProgress(i + 1, meta.chunks);
        }
        return 'data:' + (meta.mime || 'application/octet-stream') + ';base64,' + b64;
    }
    async function cloudDelete(id) {
        const col = fileCol(); if (!col) return;
        const meta = await cloudMeta(id);
        const n = meta ? meta.chunks : 0;
        const batch = Sync.db.batch();
        for (let i = 0; i < n; i++) batch.delete(col.doc(id + '_' + i));
        batch.delete(col.doc(id + '_meta'));
        try { await batch.commit(); } catch (e) {}
    }
    const queue = () => Store.get('exam_upload_queue') || [];
    const setQueue = q => Store.set('exam_upload_queue', q);
    async function enqueue(id, dataUrl, meta) {
        await cacheSet('pending_' + id, JSON.stringify({ dataUrl, meta }));
        const q = queue(); if (!q.includes(id)) { q.push(id); setQueue(q); }
        S.pending.add(id);
    }
    async function drainQueue() {
        if (S.busy || !fileCol()) return;
        const q = queue();
        if (!q.length) return;
        S.busy = true;
        const done = [];
        for (const id of q) {
            const raw = await cacheGet('pending_' + id);
            if (!raw) { done.push(id); continue; }
            let payload; try { payload = JSON.parse(raw); } catch (e) { done.push(id); continue; }
            try {
                await cloudUpload(id, payload.dataUrl, payload.meta);
                await cacheSet(id, payload.dataUrl);
                await cacheDel('pending_' + id);
                const list = papers(); const p = list.find(x => x.id === id);
                if (p) { p.fileCloud = true; p.updatedAt = Date.now(); savePapers(list); }
                done.push(id); S.pending.delete(id);
                UI.toast(`${payload.meta.name} uploaded to cloud`, 'success');
            } catch (e) { break; }
        }
        if (done.length) setQueue(queue().filter(x => !done.includes(x)));
        S.busy = false;
        if (UI.currentScreen === 'exams-screen') render();
    }
    async function ensureFile(id, onProgress) {
        const hit = await cacheGet(id);
        if (hit) { S.cached.add(id); return hit; }
        const url = await cloudFetch(id, onProgress);
        if (url) { await cacheSet(id, url); return url; }
        return null;
    }
    function fileBadge(p) {
        if (!p.hasFile) return '';
        if (S.pending.has(p.id) || queue().includes(p.id)) return '<span class="exm-cloud exm-cloud-wait">⏳ Uploading</span>';
        if (p.fileCloud && S.cached.has(p.id)) return '<span class="exm-cloud exm-cloud-ready">☁️ Ready offline</span>';
        if (p.fileCloud) return '<span class="exm-cloud exm-cloud-ok">☁️ In cloud</span>';
        if (S.cached.has(p.id)) return '<span class="exm-cloud exm-cloud-local">📱 This device</span>';
        return '<span class="exm-cloud exm-cloud-wait">⏳ Awaiting upload</span>';
    }

    // ================= ACADEMIC =================
    function academic() {
        const n = new Date(), m = n.getMonth(), y = n.getFullYear();
        if (m >= 8) return { term: 1, year: `${y}/${y + 1}` };
        if (m <= 3) return { term: 2, year: `${y - 1}/${y}` };
        return { term: 3, year: `${y - 1}/${y}` };
    }
    function years() { const y = new Date().getFullYear(); return [`${y - 1}/${y}`, `${y}/${y + 1}`, `${y + 1}/${y + 2}`]; }
    function fmtDate(s) { if (!s) return '—'; const d = new Date(s); return isNaN(d) ? s : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }); }
    function scoped(p) { return p.year === S.year && Number(p.term) === Number(S.term) && (S.type === 'All' || p.type === S.type); }
    function classPapers(id) { return papers().filter(p => p.classId === id && scoped(p)).sort((a, b) => (a.order || 0) - (b.order || 0)); }
    function stats(id) {
        const c = cls(id);
        if (!c) return { uploaded: 0, ready: 0, draft: 0, expected: 0, missing: 0, last: 0, pct: 0 };
        const list = classPapers(id);
        const ready = list.filter(p => p.status === 'ready' || p.status === 'printed').length;
        const draft = list.filter(p => p.status === 'draft').length;
        const expected = coreOf(c).length;
        const last = list.reduce((m, p) => Math.max(m, p.updatedAt || 0), 0);
        return { uploaded: list.length, ready, draft, expected, missing: Math.max(0, expected - list.length), last, pct: expected ? Math.min(100, Math.round(list.length / expected * 100)) : 0 };
    }

    // ================= SEED =================
    function seed() {
        if (Store.get('exam_seeded')) return;
        const a = academic();
        const mk = (classId, subject, type, status, source, html, i, marks, dur) => {
            const c = cls(classId) || { name: classId, teacher: '' };
            return {
                id: 'exm_seed_' + classId + '_' + i, classId, className: c.name, subject,
                teacher: teacherOf(c) || 'Class Teacher', type,
                date: today(), duration: dur || '1 hour 30 mins', marks: marks || 100,
                instructions: 'Answer ALL questions in Section A and any THREE in Section B. Write neatly. Calculators are not allowed.',
                status, source, fileName: '', fileSize: 0, fileMime: '',
                hasFile: false, fileCloud: false, uploadedBy: teacherOf(c) || 'Class Teacher',
                html, year: a.year, term: a.term, order: i, updatedAt: Date.now() - i * 86400000
            };
        };
        const eng = `<h3>SECTION A — OBJECTIVES (20 marks)</h3><ol><li>Choose the correct plural form of <b>child</b>.<ol type="a"><li>childs</li><li>children</li><li>childes</li></ol></li><li>Identify the verb in: <i>The pupils ran quickly to the field.</i></li><li>Fill the gap: She ____ to school every morning. (go / goes / going)</li></ol><h3>SECTION B — COMPOSITION (30 marks)</h3><p>Write a letter to your friend describing <b>your last vacation</b>. Your letter should be at least 120 words.</p><table border="1" cellspacing="0" cellpadding="6"><tr><th>Criteria</th><th>Marks</th></tr><tr><td>Content</td><td>12</td></tr><tr><td>Grammar</td><td>10</td></tr><tr><td>Handwriting</td><td>8</td></tr></table>`;
        const math = `<h3>SECTION A — OBJECTIVES (40 marks)</h3><ol><li>Evaluate: <b>4,508 + 2,976</b></li><li>Express <b>0.75</b> as a fraction in its lowest terms.</li><li>Find the perimeter of a rectangle 12 cm long and 7 cm wide.</li><li>Convert <b>3 hours 25 minutes</b> to minutes.</li></ol><h3>SECTION B — PROBLEM SOLVING (60 marks)</h3><ol><li>A trader bought 45 bags of rice at GH₵ 320 each and sold all at GH₵ 355 each. Calculate her total profit.</li><li>The table shows marks scored by three pupils.<table border="1" cellspacing="0" cellpadding="6"><tr><th>Pupil</th><th>Mark</th></tr><tr><td>Ama</td><td>78</td></tr><tr><td>Kofi</td><td>85</td></tr><tr><td>Esi</td><td>92</td></tr></table>Find the mean mark.</li></ol>`;
        const sci = `<h3>SECTION A (30 marks)</h3><ol><li>State <b>three</b> properties of living things.</li><li>Name the organ used for breathing in fish.</li><li>Explain why it is important to wash fruits before eating.</li></ol><h3>SECTION B (40 marks)</h3><p>Describe the water cycle using the terms <i>evaporation</i>, <i>condensation</i> and <i>precipitation</i>.</p><ul><li>Draw and label a simple diagram.</li><li>State two human activities that pollute water.</li></ul>`;
        const soc = `<h3>SECTION A (25 marks)</h3><ol><li>Name the capital of Ghana.</li><li>State two functions of the District Assembly.</li><li>Mention three natural resources found in the Western Region.</li></ol><h3>SECTION B (35 marks)</h3><p>Explain how the trans-Saharan trade affected the people of Ghana.</p>`;
        const ict = `<h3>SECTION A — OBJECTIVES (20 marks)</h3><ol><li>Which of these is an input device? (Monitor / Keyboard / Printer)</li><li>State the full meaning of <b>CPU</b>.</li></ol><h3>SECTION B — PRACTICAL (30 marks)</h3><ol><li>List the steps for saving a document in Microsoft Word.</li><li>Complete the table.<table border="1" cellspacing="0" cellpadding="6"><tr><th>Device</th><th>Type</th></tr><tr><td>Mouse</td><td>Input</td></tr><tr><td>Speaker</td><td>____</td></tr></table></li></ol>`;
        const rme = `<h3>SECTION A (20 marks)</h3><ol><li>Mention two ways of showing respect to elders.</li><li>State one teaching of the Bible about honesty.</li></ol><h3>SECTION B (30 marks)</h3><p>Explain why hard work is important to the development of a community.</p>`;
        savePapers([
            mk('class_basic4', 'English Language', 'End of Term', 'ready', 'paste', eng, 1),
            mk('class_basic4', 'Mathematics', 'End of Term', 'ready', 'paste', math, 2),
            mk('class_basic4', 'Science', 'End of Term', 'ready', 'paste', sci, 3),
            mk('class_basic4', 'Social Studies', 'End of Term', 'draft', 'paste', soc, 4),
            mk('class_basic4', 'ICT', 'End of Term', 'ready', 'paste', ict, 5, 50, '1 hour'),
            mk('class_basic4', 'RME', 'End of Term', 'draft', 'typed', rme, 6, 50, '1 hour'),
            mk('class_jhs3', 'Mathematics', 'Mock', 'ready', 'paste', math, 1),
            mk('class_jhs3', 'English Language', 'Mock', 'ready', 'paste', eng, 2),
            mk('class_jhs3', 'Integrated Science', 'Mock', 'draft', 'paste', sci, 3),
            mk('class_kg2', 'Numeracy', 'Class Test', 'ready', 'paste', `<h3>Count and write</h3><ol><li>Count the balls: ⚽⚽⚽ = ____</li><li>Write the number that comes after <b>19</b>.</li><li>Draw <b>5</b> stars.</li></ol>`, 1, 20, '30 mins'),
            mk('class_kg2', 'Literacy', 'Class Test', 'ready', 'paste', `<h3>Letter sounds</h3><ol><li>Circle the letter <b>B</b>: &nbsp; A &nbsp; B &nbsp; D &nbsp; P</li><li>Match: <b>cat</b> 🐱 &nbsp; <b>sun</b> ☀️</li><li>Trace: a &nbsp; e &nbsp; i &nbsp; o &nbsp; u</li></ol>`, 2, 20, '30 mins'),
            mk('class_kg2', 'Creative Arts', 'Class Test', 'draft', 'typed', `<h3>Colour and draw</h3><ol><li>Colour the Ghana flag correctly.</li><li>Draw your favourite fruit.</li></ol>`, 3, 20, '40 mins')
        ]);
        Store.set('exam_seeded', true);
    }

    // ================= CHROME =================
    function ensureChrome() {
        if (!document.getElementById('exams-screen')) {
            const scr = document.createElement('div');
            scr.id = 'exams-screen'; scr.style.display = 'none';
            (document.getElementById('app') || document.body).appendChild(scr);
        }
        if (!document.getElementById('exm-overlay')) {
            const o = document.createElement('div'); o.id = 'exm-overlay'; o.onclick = () => UI.exmCloseEditor(); document.body.appendChild(o);
            const d = document.createElement('aside'); d.id = 'exm-drawer'; d.setAttribute('aria-label', 'Exam subject editor'); document.body.appendChild(d);
            const p = document.createElement('div'); p.id = 'exm-preview'; document.body.appendChild(p);
            const u = document.createElement('div'); u.id = 'exams-undo'; u.setAttribute('role', 'status'); document.body.appendChild(u);
        }
        if (!document.getElementById('exm-teacher-modal')) {
            const m = document.createElement('div');
            m.id = 'exm-teacher-modal';
            m.style.cssText = 'display:none;position:fixed;inset:0;background:rgba(15,23,42,.6);z-index:12000;justify-content:center;align-items:center;padding:1rem;';
            m.innerHTML = `
            <div style="background:var(--color-surface,#fff);border-radius:16px;padding:1.4rem;max-width:400px;width:100%;box-shadow:var(--shadow-lg,0 18px 44px rgba(15,23,42,.2));">
                <h3 style="margin:0 0 .3rem;color:var(--color-primary);">👩‍ Class Teacher</h3>
                <p style="margin:0 0 .9rem;font-size:.85rem;color:var(--color-text-muted);">One teacher per class. This name appears on the class card, every subject and every printed paper, and syncs to all devices and sections.</p>
                <input id="exm-teacher-input" class="form-input" placeholder="e.g. Mr. Kwame Mensah" style="margin-bottom:.9rem;"
                    onkeydown="if(event.key==='Enter'){event.preventDefault();UI.exmSaveTeacher();}">
                <div style="display:flex;gap:.6rem;">
                    <button class="btn exm-ghost" style="flex:1;" onclick="UI.exmCloseTeacher()">Cancel</button>
                    <button class="btn btn-primary" style="flex:1;" onclick="UI.exmSaveTeacher()">💾 Save Teacher</button>
                </div>
            </div>`;
            document.body.appendChild(m);
        }
    }
    function ensureSidebar() {
        const nav = document.querySelector('.sidebar-nav');
        if (!nav || nav.querySelector('[data-module="exams"]')) return;
        const a = document.createElement('a');
        a.href = '#'; a.className = 'sidebar-link'; a.setAttribute('data-module', 'exams');
        a.setAttribute('onclick', 'UI.openExams(); return false;');
        a.innerHTML = '<span class="sidebar-icon">📄</span><span class="sidebar-text">Exams</span>';
        const fin = [...nav.querySelectorAll('.sidebar-link')].find(l => (l.getAttribute('onclick') || '').includes('finance'));
        if (fin) nav.insertBefore(a, fin); else nav.appendChild(a);
    }
    function syncActive() {
        const map = { 'dashboard-screen': 'feeding-fee', 'class-portal-screen': 'feeding-fee', 'finance-screen': 'finance', 'school-fees-screen': 'finance', 'assessment-screen': 'assessment', 'exams-screen': 'exams', 'toiletries-screen': 'toiletries', 'admin-settings-screen': 'admin-settings', 'attendance-screen': 'attendance' };
        const mod = map[UI.currentScreen];
        document.querySelectorAll('.sidebar-link').forEach(l => {
            const oc = l.getAttribute('onclick') || '';
            const dm = l.getAttribute('data-module') || (oc.includes('finance') ? 'finance' : oc.includes('feeding-fee') ? 'feeding-fee' : oc.includes('assessment') ? 'assessment' : oc.includes('toiletries') ? 'toiletries' : oc.includes('openAdminSettings') ? 'admin-settings' : '');
            l.classList.toggle('active', !!mod && dm === mod);
        });
    }

    // ================= RENDER =================
    function render() {
        ensureChrome();
        const scr = document.getElementById('exams-screen');
        if (!scr) return;
        if (!S.year) { const a = academic(); S.year = a.year; S.term = a.term; }
        const pendingCount = queue().length;
        scr.innerHTML = `
        <div class="dashboard-header">
            <div style="display:flex;align-items:center;gap:1rem;">
                <button class="hamburger-btn" onclick="UI.openSidebar()" title="Open Menu">☰</button>
                <div>
                    <h1 style="font-size:1.8rem;color:var(--color-primary);margin-bottom:.25rem;">📄 Exams</h1>
                    <p class="text-muted">Upload, manage and print exam papers by class</p>
                    <span class="sync-badge is-off"><span class="sync-dot"></span> Offline — saved on this device</span>
                </div>
            </div>
            ${pendingCount ? `<button class="btn exm-ghost exm-sm" onclick="UI.exmRetryUploads()">⏳ ${pendingCount} upload${pendingCount > 1 ? 's' : ''} pending — Retry</button>` : ''}
        </div>
        <div class="exm-topbar">
            <div class="exm-field exm-grow"><label>Search class or subject</label>
                <input id="exm-search" class="form-input" placeholder="🔍 e.g. Basic 4 or Mathematics" value="${esc(S.search)}" oninput="UI.exmSet('search', this.value)"></div>
            <div class="exm-field"><label>Academic Year</label>
                <select class="form-select" onchange="UI.exmSet('year', this.value)">${years().map(y => `<option ${S.year === y ? 'selected' : ''}>${y}</option>`).join('')}</select></div>
            <div class="exm-field"><label>Term</label>
                <select class="form-select" onchange="UI.exmSet('term', parseInt(this.value,10))">
                    <option value="1" ${S.term === 1 ? 'selected' : ''}>Term 1</option><option value="2" ${S.term === 2 ? 'selected' : ''}>Term 2</option><option value="3" ${S.term === 3 ? 'selected' : ''}>Term 3</option></select></div>
            <div class="exm-field"><label>Exam Type</label>
                <select class="form-select" onchange="UI.exmSet('type', this.value)">
                    ${['All', ...TYPES].map(t => `<option ${S.type === t ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
        </div>
        <div id="exm-body"></div>`;
        if (S.view === 'classes') renderClasses(); else renderClass();
        if (UI.paintSyncBadges) UI.paintSyncBadges();
        const inp = document.getElementById('exm-search');
        if (inp && document.activeElement && document.activeElement.id === 'exm-search') { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
    }

    function renderClasses() {
        const host = document.getElementById('exm-body');
        const q = S.search.trim().toLowerCase();
        const all = classes();
        const match = c => !q || c.name.toLowerCase().includes(q) || groupLabel(c).toLowerCase().includes(q) || teacherOf(c).toLowerCase().includes(q) || classPapers(c.id).some(p => p.subject.toLowerCase().includes(q));
        let html = '';
        GROUPS.forEach(([label]) => {
            const group = all.filter(c => groupLabel(c) === label && match(c));
            if (!group.length) return;
            html += `<div class="exm-group"><h2 class="exm-group-title">${label}</h2><div class="exm-grid">`;
            group.forEach(c => {
                const st = stats(c.id);
                html += `
                <article class="exm-card" tabindex="0" onclick="UI.exmOpenClass('${c.id}')" onkeydown="if(event.key==='Enter')UI.exmOpenClass('${c.id}')">
                    <div class="exm-card-top">
                        <span class="exm-avatar">${iconOf(c)}</span>
                        <div><h3>${esc(c.name)}</h3>
                            <p class="exm-teacher">${esc(teacherOf(c))}
                                <button class="exm-teacher-edit" title="Edit class teacher" onclick="event.stopPropagation();UI.exmEditTeacher('${c.id}')">✏️</button>
                            </p>
                        </div>
                        <span class="exm-roll">${rollOf(c)} pupils</span>
                    </div>
                    <div class="exm-progress-line"><span>${st.uploaded} / ${st.expected} subjects uploaded</span><span>${st.pct}%</span></div>
                    <div class="exm-bar"><i style="width:${st.pct}%"></i></div>
                    <div class="exm-badges">
                        <span class="exm-badge exm-b-ready">Ready ${st.ready}</span>
                        <span class="exm-badge exm-b-draft">Draft ${st.draft}</span>
                        <span class="exm-badge ${st.uploaded === 0 ? 'exm-b-miss-red' : 'exm-b-miss'}">Missing ${st.missing}</span>
                    </div>
                    <div class="exm-card-foot">
                        <span class="exm-updated">Updated ${st.last ? fmtDate(st.last) : '—'}</span>
                        <button class="btn exm-open" onclick="event.stopPropagation();UI.exmOpenClass('${c.id}')">Open Class →</button>
                    </div>
                </article>`;
            });
            html += `</div></div>`;
        });
        host.innerHTML = html || `<div class="exm-empty"><div class="exm-empty-icon">🔍</div><h3>No classes match “${esc(S.search)}”</h3><p>Try a class name like Basic 4, a teacher name, or a subject like Mathematics.</p></div>`;
    }

    function subjectRows(list) {
        let rows = [...list];
        const q = S.subSearch.trim().toLowerCase();
        if (q) rows = rows.filter(p => p.subject.toLowerCase().includes(q));
        if (S.status) rows = rows.filter(p => p.status === S.status);
        if (S.sort === 'name') rows.sort((a, b) => a.subject.localeCompare(b.subject));
        else if (S.sort === 'new') rows.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
        else if (S.sort === 'status') rows.sort((a, b) => a.status.localeCompare(b.status));
        else if (S.sort === 'type') rows.sort((a, b) => a.type.localeCompare(b.type));
        return rows;
    }
    const srcBadge = s => s === 'pdf' ? '<span class="exm-src exm-src-pdf">PDF</span>' : s === 'word' ? '<span class="exm-src exm-src-word">Word</span>' : '<span class="exm-src exm-src-text">Pasted Text</span>';
    const statBadge = s => s === 'ready' ? '<span class="exm-badge exm-b-ready">Ready</span>' : s === 'printed' ? '<span class="exm-badge exm-b-printed">Printed</span>' : '<span class="exm-badge exm-b-draft">Draft</span>';
    const subjIcon = n => /math|numer/i.test(n) ? '🧮' : /eng|liter/i.test(n) ? '📖' : /scien/i.test(n) ? '🔬' : /social/i.test(n) ? '🌍' : /ict|comput/i.test(n) ? '💻' : /french/i.test(n) ? '🇫🇷' : /ghana|language/i.test(n) ? '🗣️' : /art|creat/i.test(n) ? '🎨' : /rme|relig/i.test(n) ? '🕊️' : '📄';

    function renderClass() {
        const c = cls(S.classId); if (!c) { S.view = 'classes'; renderClasses(); return; }
        const host = document.getElementById('exm-body');
        const st = stats(c.id);
        const rows = subjectRows(classPapers(c.id));
        const views = Store.get('exam_views') || [];
        const tName = teacherOf(c);
        host.innerHTML = `
        <nav class="exm-crumb"><a href="#" onclick="UI.exmBack();return false;">Exams</a> <span>›</span> <strong>${esc(c.name)}</strong></nav>
        <div class="exm-class-head">
            <div class="exm-class-id">
                <span class="exm-avatar big">${iconOf(c)}</span>
                <div>
                    <h2>${esc(c.name)}</h2>
                    <p class="text-muted">👩‍🏫 ${esc(tName)}
                        <button class="exm-teacher-edit" title="Edit class teacher" onclick="UI.exmEditTeacher('${c.id}')">✏️</button>
                        · Term ${S.term}, ${S.year} · ${rollOf(c)} pupils</p>
                    <div class="exm-progress-line"><span>${st.uploaded} / ${st.expected} subjects uploaded</span><span>${st.ready} ready</span></div>
                    <div class="exm-bar wide"><i style="width:${st.pct}%"></i></div>
                </div>
            </div>
            <div class="exm-head-actions">
                <button class="btn btn-primary" onclick="UI.exmOpenEditor('')">＋ Add Subject</button>
                <button class="btn exm-ghost" onclick="UI.exmFetchAll()">☁️ Get all files</button>
                <button class="btn exm-ghost" onclick="UI.exmPrintAll()">🖨️ Print All Exams</button>
                <button class="btn exm-ghost" onclick="UI.exmDownloadAll()">⬇️ Download All (PDF)</button>
            </div>
        </div>
        <div class="exm-listbar">
            <input id="exm-subsearch" class="form-input exm-search" placeholder="🔍 Search subjects…" value="${esc(S.subSearch)}" oninput="UI.exmSubSet('subSearch', this.value)">
            <select class="form-select exm-mini" onchange="UI.exmSubSet('sort', this.value)">
                <option value="manual" ${S.sort === 'manual' ? 'selected' : ''}>Custom order (drag)</option>
                <option value="name" ${S.sort === 'name' ? 'selected' : ''}>Subject A–Z</option>
                <option value="new" ${S.sort === 'new' ? 'selected' : ''}>Newest first</option>
                <option value="status" ${S.sort === 'status' ? 'selected' : ''}>Status</option>
                <option value="type" ${S.sort === 'type' ? 'selected' : ''}>Exam type</option>
            </select>
            <div class="exm-pills">
                ${['', 'ready', 'draft', 'printed'].map(s => `<button class="exm-pill ${S.status === s ? 'active' : ''}" onclick="UI.exmSubSet('status','${s}')">${s ? s[0].toUpperCase() + s.slice(1) : 'All'}</button>`).join('')}
            </div>
            <select class="form-select exm-mini" onchange="UI.exmApplyView(this.value)">
                <option value="">Saved views</option>
                <option value="v_ready">Ready this term</option>
                <option value="v_draft">Drafts to finish</option>
                ${views.map(v => `<option value="${v.id}">${esc(v.name)}</option>`).join('')}
            </select>
            <button class="btn exm-ghost exm-sm" onclick="UI.exmSaveView()">💾 Save view</button>
        </div>
        ${S.selected.size ? `<div class="exm-bulk"><strong>${S.selected.size} selected</strong>
            <button class="btn exm-bulk-btn" onclick="UI.exmBulkPrint()">🖨️ Print</button>
            <button class="btn exm-bulk-btn" onclick="UI.exmBulkReady()">✅ Mark Ready</button>
            <button class="btn exm-bulk-btn danger" onclick="UI.exmBulkDelete()">🗑️ Delete</button>
            <button class="btn exm-bulk-btn" onclick="UI.exmClearSel()">Clear</button></div>` : ''}
        ${rows.length ? `<div class="exm-rows">${rows.map(p => `
            <div class="exm-row ${S.selected.has(p.id) ? 'sel' : ''}" draggable="true" data-id="${p.id}"
                 ondragstart="UI.exmDragStart(event,'${p.id}')" ondragover="UI.exmDragOver(event)" ondrop="UI.exmDrop(event,'${p.id}')" ondragend="UI.exmDragEnd()">
                <span class="exm-grip" title="Drag to reorder">⠿</span>
                <input type="checkbox" class="exm-check" ${S.selected.has(p.id) ? 'checked' : ''} onchange="UI.exmToggle('${p.id}', this.checked)">
                <span class="exm-sub-icon">${subjIcon(p.subject)}</span>
                <div class="exm-sub-main">
                    <button class="exm-sub-name" onclick="UI.exmPreview('${p.id}')">${esc(p.subject)}</button>
                    <span class="exm-sub-teacher">👩‍🏫 ${esc(tName)}</span>
                    <div class="exm-meta">
                        <span>${esc(p.type)}</span><span>${fmtDate(p.date)}</span><span>${esc(p.duration || '—')}</span><span>${p.marks || 100} marks</span>
                        ${srcBadge(p.source)}${statBadge(p.status)}${fileBadge(p)}
                        <span class="exm-updated">Updated ${fmtDate(p.updatedAt)}</span>
                    </div>
                </div>
                <div class="exm-row-actions">
                    <button class="exm-icon" title="View / Preview" onclick="UI.exmPreview('${p.id}')">👁️</button>
                    <button class="exm-icon" title="Edit / Replace" onclick="UI.exmOpenEditor('${p.id}')">✏️</button>
                    <button class="exm-icon" title="Print" onclick="UI.exmPrint('${p.id}')">🖨️</button>
                    <button class="exm-icon" title="Download" onclick="UI.exmDownload('${p.id}')">⬇️</button>
                    <button class="exm-icon" title="Share" onclick="UI.exmShare('${p.id}')">📤</button>
                    <button class="exm-icon danger" title="Delete" onclick="UI.exmDelete('${p.id}')">🗑️</button>
                </div>
            </div>`).join('')}</div>`
        : `<div class="exm-empty"><div class="exm-empty-icon">🗂️</div><h3>No exam subjects yet for ${esc(c.name)}</h3><p>Add a subject, then upload a PDF/Word file or paste the paper straight from Microsoft Word. The class teacher (${esc(tName)}) is applied automatically.</p><button class="btn btn-primary" onclick="UI.exmOpenEditor('')">＋ Add First Subject</button></div>`}`;
        const si = document.getElementById('exm-subsearch');
        if (si && document.activeElement && document.activeElement.id === 'exm-subsearch') { si.focus(); si.setSelectionRange(si.value.length, si.value.length); }
    }

    // ================= A4 PAPER =================
    function paperHTML(p) {
        const c = cls(p.classId) || { name: p.className };
        const tName = (c && c.id ? teacherOf(c) : '') || p.teacher || 'Class Teacher';
        const body = p.html && p.html.trim() ? p.html : '<p class="exm-nofile">This paper is stored as an attached file. Use <b>Download original</b> to open it.</p>';
        return `
        <section class="exam-page">
            <header class="exam-head">
                <img src="${SCHOOL.logo}" alt="crest">
                <div>
                    <h1>${SCHOOL.name}</h1>
                    <p>${SCHOOL.address} · Tel: ${SCHOOL.phone}</p>
                    <h2>${esc(p.type).toUpperCase()} EXAMINATION — TERM ${p.term}, ${esc(p.year)}</h2>
                </div>
            </header>
            <table class="exam-meta">
                <tr><td><b>Class:</b> ${esc(c.name)}</td><td><b>Subject:</b> ${esc(p.subject)}</td><td><b>Date:</b> ${fmtDate(p.date)}</td></tr>
                <tr><td><b>Duration:</b> ${esc(p.duration || '—')}</td><td><b>Total Marks:</b> ${p.marks || 100}</td><td><b>Teacher:</b> ${esc(tName)}</td></tr>
            </table>
            <p class="exam-name">Name: ______________________________________ &nbsp;&nbsp; Index No: ______________</p>
            ${p.instructions ? `<div class="exam-instr"><b>INSTRUCTIONS:</b> ${esc(p.instructions)}</div>` : ''}
            <div class="exam-body">${body}</div>
            <footer class="exam-foot">END OF PAPER · ${esc(c.name)} ${esc(p.subject)} · Set by ${esc(tName)}</footer>
        </section>`;
    }
    const A4_CSS = `
    @page { size: A4; margin: 15mm; }
    * { box-sizing: border-box; }
    body { margin:0; background:#fff; font-family:'Segoe UI',Arial,sans-serif; color:#111827; }
    .exam-page { width:180mm; margin:0 auto; page-break-after:always; }
    .exam-page:last-child { page-break-after:auto; }
    .exam-head { display:flex; gap:12px; align-items:center; border-bottom:2px solid #0f172a; padding-bottom:8px; margin-bottom:10px; }
    .exam-head img { width:56px; height:56px; object-fit:contain; }
    .exam-head h1 { margin:0; font-size:17px; letter-spacing:.5px; color:#0f172a; }
    .exam-head p { margin:2px 0 4px; font-size:10.5px; color:#6b7280; }
    .exam-head h2 { margin:0; font-size:12.5px; letter-spacing:1px; color:#0f172a; }
    .exam-meta { width:100%; border-collapse:collapse; font-size:11.5px; margin-bottom:8px; }
    .exam-meta td { border:1px solid #e5dcc9; padding:5px 7px; }
    .exam-name { font-size:12px; margin:8px 0; }
    .exam-instr { font-size:11.5px; background:#f6f1e7; border-left:3px solid #f59e0b; padding:7px 9px; margin-bottom:10px; }
    .exam-body { font-size:12.5px; line-height:1.65; }
    .exam-body h3 { font-size:13px; margin:12px 0 6px; color:#0f172a; }
    .exam-body ol, .exam-body ul { padding-left:20px; margin:6px 0; }
    .exam-body li { margin:4px 0; }
    .exam-body table { border-collapse:collapse; margin:8px 0; width:100%; }
    .exam-body table td, .exam-body table th { border:1px solid #111827; padding:5px 7px; font-size:11.5px; }
    .exam-foot { margin-top:14px; border-top:1px dashed #6b7280; padding-top:6px; font-size:10px; color:#6b7280; text-align:center; }
    .exm-nofile { background:#fef3c7; border:1px solid #f59e0b; padding:8px 10px; font-size:11.5px; }`;
    function printHTML(html) {
        const f = document.createElement('iframe');
        f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
        document.body.appendChild(f);
        const d = f.contentWindow.document;
        d.open(); d.write(`<html><head><title>Exam Paper</title><style>${A4_CSS}</style></head><body>${html}</body></html>`); d.close();
        setTimeout(() => { try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) {} setTimeout(() => f.remove(), 1500); }, 400);
    }
    function blobFromData(data) {
        const [meta, b64] = data.split(',');
        const mime = (meta.match(/:(.*?);/) || [])[1] || 'application/octet-stream';
        const bin = atob(b64); const arr = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
        return URL.createObjectURL(new Blob([arr], { type: mime }));
    }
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
    function fileNameFor(p) {
        const c = cls(p.classId) || { name: p.className };
        return `${c.name.replace(/\s+/g, '-')}_${p.subject.replace(/\s+/g, '-')}_${p.type.replace(/\s+/g, '-')}`;
    }
    function renderPdfFromHTML(html, filename) {
        if (!window.renderToPdf) { printHTML(html); return; }
        const host = document.createElement('div');
        host.style.cssText = 'position:absolute;left:-10000px;top:0;width:794px;background:#fff;';
        host.innerHTML = `<style>${A4_CSS}</style><div style="width:794px;padding:24px;">${html.replace(/class="exam-page"/g, 'class="exam-page" style="width:100%;margin:0 0 24px;"')}</div>`;
        document.body.appendChild(host);
        window.renderToPdf(host.firstElementChild.lastElementChild, filename + '.pdf', 794, true)
            .catch(() => printHTML(html)).finally(() => setTimeout(() => host.remove(), 600));
    }

    // ================= EDITOR =================
    function openEditor(id) {
        ensureChrome();
        const p = id ? papers().find(x => x.id === id) : null;
        S.editId = id || null;
        S.tab = p ? (p.hasFile ? 'upload' : p.source === 'typed' ? 'type' : 'paste') : 'upload';
        S.file = p && p.hasFile ? { name: p.fileName, size: p.fileSize, existing: true, id: p.id, cloud: !!p.fileCloud } : null;
        const c = cls(S.classId);
        const known = p && !COMMON.includes(p.subject);
        const d = document.getElementById('exm-drawer');
        d.innerHTML = `
        <div class="exm-drawer-head">
            <div><h3>${p ? 'Edit Subject' : 'Add Subject'}</h3><p>${esc(c.name)} · Term ${S.term}, ${S.year}</p></div>
            <button class="exm-icon" onclick="UI.exmCloseEditor()">✕</button>
        </div>
        <div class="exm-drawer-body">
            <div class="exm-form-grid">
                <div class="form-group"><label>Subject Name *</label>
                    <select id="exm-subject" class="form-select" onchange="UI.exmSubjectPick(this.value)">
                        <option value="">-- Select subject --</option>
                        ${COMMON.map(s => `<option ${p && p.subject === s ? 'selected' : ''}>${s}</option>`).join('')}
                        <option value="__other" ${known ? 'selected' : ''}>Other (type below)…</option>
                    </select>
                    <input id="exm-subject-other" class="form-input" style="margin-top:.5rem;${known ? '' : 'display:none;'}" placeholder="Type custom subject" value="${known ? esc(p.subject) : ''}">
                </div>
                <div class="form-group"><label>Class Teacher</label>
                    <div class="exm-teacher-tile">
                        <span id="exm-teacher-name">👩‍🏫 ${esc(teacherOf(c))}</span>
                        <button type="button" class="btn exm-ghost exm-sm" onclick="UI.exmEditTeacher('${c.id}')">✏️ Change</button>
                    </div>
                    <small class="exm-hint">One teacher per class — applied to every subject automatically. No per-subject teacher needed.</small>
                </div>
                <div class="form-group"><label>Exam Type *</label><select id="exm-type" class="form-select">${TYPES.map(t => `<option ${p && p.type === t ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
                <div class="form-group"><label>Exam Date</label><input type="date" id="exm-date" class="form-input" value="${p ? p.date : today()}"></div>
                <div class="form-group"><label>Duration</label><input id="exm-duration" class="form-input" placeholder="1 hour 30 mins" value="${esc(p ? p.duration : '1 hour 30 mins')}"></div>
                <div class="form-group"><label>Total Marks</label><input type="number" id="exm-marks" class="form-input" min="1" value="${p ? p.marks : 100}"></div>
                <div class="form-group"><label>Status</label><select id="exm-status" class="form-select">
                    <option value="draft" ${p && p.status === 'draft' ? 'selected' : ''}>Draft</option>
                    <option value="ready" ${!p || p.status !== 'draft' ? 'selected' : ''}>Ready</option></select></div>
                <div class="form-group exm-span"><label>Instructions for students (optional)</label>
                    <textarea id="exm-instructions" class="form-input" rows="2">${esc(p ? p.instructions : 'Answer ALL questions. Write neatly and show all working where necessary.')}</textarea></div>
            </div>
            <div class="exm-tabs">
                <button class="exm-tab ${S.tab === 'upload' ? 'active' : ''}" onclick="UI.exmTab('upload')">📎 Upload File</button>
                <button class="exm-tab ${S.tab === 'paste' ? 'active' : ''}" onclick="UI.exmTab('paste')">📋 Paste from Word</button>
                <button class="exm-tab ${S.tab === 'type' ? 'active' : ''}" onclick="UI.exmTab('type')">⌨️ Type Exam</button>
            </div>
            <div id="exm-panel-upload" class="exm-panel" style="${S.tab === 'upload' ? '' : 'display:none;'}">
                <div id="exm-drop" class="exm-drop" ondragover="event.preventDefault();this.classList.add('over')" ondragleave="this.classList.remove('over')" ondrop="UI.exmDropFile(event)">
                    <div class="exm-drop-icon">📥</div>
                    <p><b>Drag &amp; drop</b> your exam paper here</p>
                    <p class="text-muted">PDF, DOC or DOCX · up to 10 MB · syncs to every device</p>
                    <button class="btn btn-primary exm-sm" onclick="UI.exmBrowse()">Browse files</button>
                    <input type="file" id="exm-file" accept=".pdf,.doc,.docx" style="display:none" onchange="UI.exmFileInput(this)">
                </div>
                <div id="exm-fileinfo">${fileInfoHTML()}</div>
                <div id="exm-upload-progress"></div>
            </div>
            <div id="exm-panel-paste" class="exm-panel" style="${S.tab === 'paste' ? '' : 'display:none;'}">
                ${toolbarHTML('paste')}
                <div id="exm-editor-paste" class="exm-editor" contenteditable="true" data-ph="Paste directly from Microsoft Word — headings, bold, numbering, bullets and tables are kept.">${p && p.source !== 'typed' ? p.html || '' : ''}</div>
            </div>
            <div id="exm-panel-type" class="exm-panel" style="${S.tab === 'type' ? '' : 'display:none;'}">
                ${toolbarHTML('type')}
                <div id="exm-editor-type" class="exm-editor" contenteditable="true" data-ph="Type the exam paper here…">${p && p.source === 'typed' ? p.html || '' : ''}</div>
            </div>
        </div>
        <div class="exm-drawer-foot">
            <button class="btn exm-ghost" onclick="UI.exmCloseEditor()">Cancel</button>
            <button class="btn btn-primary" id="exm-save-btn" onclick="UI.exmSave()">💾 Save Exam</button>
        </div>`;
        d.classList.add('open');
        document.getElementById('exm-overlay').classList.add('show');
        ['paste', 'type'].forEach(k => {
            document.getElementById('exm-editor-' + k).addEventListener('paste', e => {
                const html = e.clipboardData.getData('text/html');
                if (html) { e.preventDefault(); document.execCommand('insertHTML', false, sanitize(html)); }
            });
        });
    }
    function toolbarHTML(k) {
        return `<div class="exm-toolbar">
            <button type="button" onclick="UI.exmCmd('bold')" title="Bold"><b>B</b></button>
            <button type="button" onclick="UI.exmCmd('italic')" title="Italic"><i>I</i></button>
            <button type="button" onclick="UI.exmCmd('underline')" title="Underline"><u>U</u></button>
            <select onchange="UI.exmHeading(this.value,'${k}')" title="Heading">
                <option value="p">Paragraph</option><option value="h2">Heading 1</option><option value="h3">Heading 2</option><option value="h4">Heading 3</option>
            </select>
            <button type="button" onclick="UI.exmCmd('insertOrderedList')" title="Numbered list">1.</button>
            <button type="button" onclick="UI.exmCmd('insertUnorderedList')" title="Bullet list">•</button>
            <button type="button" onclick="UI.exmTable('${k}')" title="Insert table">▦</button>
            <button type="button" onclick="UI.exmCmd('justifyLeft')" title="Align left">⬅</button>
            <button type="button" onclick="UI.exmCmd('justifyCenter')" title="Align center">↔</button>
        </div>`;
    }
    function fileInfoHTML() {
        if (!S.file) return '';
        const kb = S.file.size ? (S.file.size / 1024).toFixed(0) + ' KB' : '';
        const state = S.file.existing ? (S.file.cloud ? '☁️ synced to every device' : '📱 on this device') : 'ready to upload';
        return `<div class="exm-file"><span class="exm-file-icon">${/\.pdf$/i.test(S.file.name) ? '📕' : '📘'}</span>
            <div><b>${esc(S.file.name)}</b><span class="text-muted">${kb} · ${state}</span></div>
            <button class="exm-icon" title="Replace" onclick="UI.exmBrowse()">🔁</button>
            <button class="exm-icon danger" title="Remove" onclick="UI.exmRemoveFile()">🗑️</button></div>`;
    }
    function sanitize(html) {
        const doc = new DOMParser().parseFromString(html, 'text/html');
        const OK = ['P', 'BR', 'B', 'STRONG', 'I', 'EM', 'U', 'H1', 'H2', 'H3', 'H4', 'OL', 'UL', 'LI', 'TABLE', 'THEAD', 'TBODY', 'TR', 'TD', 'TH', 'SPAN', 'DIV', 'SUB', 'SUP'];
        doc.querySelectorAll('script,style,iframe,object,embed,link,meta').forEach(n => n.remove());
        doc.body.querySelectorAll('*').forEach(n => {
            if (!OK.includes(n.tagName)) { n.replaceWith(...n.childNodes); return; }
            [...n.attributes].forEach(a => {
                const keepStyle = a.name === 'style' && /text-align|font-weight|font-style|text-decoration/i.test(a.value);
                const keepSpan = (n.tagName === 'TD' || n.tagName === 'TH') && (a.name === 'colspan' || a.name === 'rowspan');
                const keepType = n.tagName === 'OL' && a.name === 'type';
                if (!keepStyle && !keepSpan && !keepType) n.removeAttribute(a.name);
            });
        });
        return doc.body.innerHTML;
    }
    let mammothLoading = null;
    function loadMammoth() {
        if (window.mammoth) return Promise.resolve(window.mammoth);
        if (mammothLoading) return mammothLoading;
        mammothLoading = new Promise((res, rej) => {
            const s = document.createElement('script');
            s.src = 'https://cdnjs.cloudflare.com/ajax/libs/mammoth/1.6.0/mammoth.browser.min.js';
            s.onload = () => res(window.mammoth); s.onerror = () => rej(new Error('unavailable'));
            document.head.appendChild(s);
        });
        return mammothLoading;
    }
    function handleFile(file) {
        if (!file) return;
        if (!/\.(pdf|docx?)$/i.test(file.name)) return alert('Please choose a PDF, DOC or DOCX file.');
        if (file.size > MAX_FILE) return alert('File is larger than 10 MB. Please compress it, or paste the content instead.');
        const r = new FileReader();
        r.onload = () => {
            S.file = { name: file.name, size: file.size, mime: file.type || (/\.pdf$/i.test(file.name) ? 'application/pdf' : 'application/msword'), data: r.result, existing: false };
            const info = document.getElementById('exm-fileinfo'); if (info) info.innerHTML = fileInfoHTML();
            if (/\.docx$/i.test(file.name)) {
                loadMammoth().then(m => m.convertToHtml({ arrayBuffer: r.result })).then(out => {
                    const ed = document.getElementById('exm-editor-paste');
                    if (ed) { ed.innerHTML = sanitize(out.value); UI.exmTab('paste'); }
                    UI.toast('Word content imported — check formatting, then save', 'success');
                }).catch(() => UI.toast('Word file attached. It will still sync and download on every device.', 'info'));
            } else {
                UI.toast('File attached — it uploads to the cloud when you save', 'success');
            }
        };
        r.readAsDataURL(file);
    }
    function progressHTML(done, total, label) {
        const pct = total ? Math.round(done / total * 100) : 0;
        return `<div class="exm-upbar"><div class="exm-upbar-top"><span>${esc(label)}</span><span>${done}/${total}</span></div>
            <div class="exm-bar"><i style="width:${pct}%"></i></div></div>`;
    }

    async function saveExam() {
        const c = cls(S.classId);
        let subject = document.getElementById('exm-subject').value;
        if (subject === '__other') subject = document.getElementById('exm-subject-other').value.trim();
        const type = document.getElementById('exm-type').value;
        if (!subject) return alert('Choose a subject name (or type a custom one).');
        const teacher = teacherOf(c) || 'Class Teacher';
        const pasteEl = document.getElementById('exm-editor-paste');
        const typeEl = document.getElementById('exm-editor-type');
        const pasteHTMLv = pasteEl ? pasteEl.innerHTML.trim() : '';
        const typeHTMLv = typeEl ? typeEl.innerHTML.trim() : '';
        const html = S.tab === 'type' ? typeHTMLv : S.tab === 'paste' ? pasteHTMLv : (pasteHTMLv || typeHTMLv);
        const hasFile = !!S.file;
        if (!hasFile && (!html || html === '<br>')) return alert('Add the exam content: upload a file, paste from Word, or type the paper.');

        const list = papers();
        const existing = S.editId ? list.find(x => x.id === S.editId) : null;
        const id = existing ? existing.id : 'exm_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
        const source = hasFile ? (/\.pdf$/i.test(S.file.name) ? 'pdf' : 'word') : (S.tab === 'type' ? 'typed' : 'paste');
        const p = {
            id, classId: c.id, className: c.name, subject, teacher, type,
            date: document.getElementById('exm-date').value || today(),
            duration: document.getElementById('exm-duration').value.trim() || '1 hour 30 mins',
            marks: parseInt(document.getElementById('exm-marks').value, 10) || 100,
            instructions: document.getElementById('exm-instructions').value.trim(),
            status: document.getElementById('exm-status').value,
            source, fileName: hasFile ? S.file.name : '', fileSize: hasFile ? S.file.size : 0,
            fileMime: hasFile ? (S.file.mime || '') : '',
            hasFile, fileCloud: existing ? !!existing.fileCloud : false,
            uploadedBy: officer(), html: sanitize(html), year: S.year, term: S.term,
            order: existing ? existing.order : list.filter(x => x.classId === c.id).length + 1,
            updatedAt: Date.now()
        };

        const btn = document.getElementById('exm-save-btn');
        const prog = document.getElementById('exm-upload-progress');
        if (hasFile && S.file.data) {
            if (btn) { btn.disabled = true; btn.textContent = '⏳ Uploading…'; }
            try {
                await cloudUpload(id, S.file.data, { name: p.fileName, size: p.fileSize, mime: p.fileMime },
                    (d, t) => { if (prog) prog.innerHTML = progressHTML(d, t, 'Uploading to cloud'); });
                await cacheSet(id, S.file.data);
                p.fileCloud = true;
                S.pending.delete(id);
            } catch (e) {
                await enqueue(id, S.file.data, { name: p.fileName, size: p.fileSize, mime: p.fileMime });
                p.fileCloud = false;
                if (prog) prog.innerHTML = `<p class="exm-note-warn">📱 Saved on this device. It will upload automatically when the connection returns.</p>`;
            }
            if (btn) { btn.disabled = false; btn.textContent = '💾 Save Exam'; }
        } else if (!hasFile && existing && existing.hasFile) {
            await cloudDelete(id); await cacheDel(id);
            p.fileCloud = false;
        }

        if (existing) list[list.indexOf(existing)] = p; else list.push(p);
        savePapers(list);
        UI.exmCloseEditor();
        render();
        UI.toast(`${subject} exam saved for ${c.name}`, 'success');
        drainQueue();
    }

    // ================= PREVIEW =================
    function previewShell(p, inner) {
        const wrap = document.getElementById('exm-preview');
        wrap.innerHTML = `
        <div class="exm-preview-bar">
            <div><strong>${esc(p.subject)}</strong><span>${esc(p.className)} · ${esc(p.type)} · Term ${p.term} ${fileBadge(p)}</span></div>
            <div class="exm-preview-actions">
                <button class="btn btn-primary exm-sm" onclick="UI.exmPrint('${p.id}')">🖨️ Print</button>
                <button class="btn exm-ghost exm-sm" onclick="UI.exmDownload('${p.id}')">⬇️ Download</button>
                <button class="btn exm-ghost exm-sm" onclick="UI.exmShare('${p.id}')">📤 Share</button>
                <button class="btn exm-ghost exm-sm" onclick="UI.exmCopyLink('${p.id}')">🔗 Copy link</button>
                <button class="btn exm-ghost exm-sm" onclick="UI.exmClosePreview()">✕ Close</button>
            </div>
        </div>${inner}`;
        wrap.classList.add('open');
    }
    async function openPreview(id) {
        ensureChrome();
        const p = papers().find(x => x.id === id); if (!p) return;
        S.previewId = id;
        if (!p.hasFile) {
            previewShell(p, `<div class="exm-a4-scroll"><div class="exm-a4"><style>${A4_CSS}</style>${paperHTML(p)}</div></div>`);
            return;
        }
        previewShell(p, `<div class="exm-loading"><div class="exm-spinner"></div><p id="exm-load-msg">Fetching exam file from cloud…</p><div id="exm-load-bar"></div></div>`);
        let url = null;
        try {
            url = await ensureFile(id, (d, t) => {
                const bar = document.getElementById('exm-load-bar');
                if (bar) bar.innerHTML = progressHTML(d, t, 'Downloading');
            });
        } catch (e) { url = null; }
        if (S.previewId !== id) return;
        if (url && p.source === 'pdf') {
            previewShell(p, `<iframe class="exm-pdf" src="${blobFromData(url)}" title="${esc(p.subject)} PDF"></iframe>`);
            render();
            return;
        }
        if (url && p.source === 'word' && !(p.html && p.html.trim())) {
            previewShell(p, `<div class="exm-a4-scroll"><div class="exm-a4">
                <div class="exm-word-note"><div class="exm-empty-icon">📘</div>
                <h3>${esc(p.fileName)}</h3>
                <p>This Word file is synced and ready. Browsers cannot render <b>.doc/.docx</b> inline — download the original, or paste its text into this subject to print it as an A4 paper.</p>
                <div style="display:flex;gap:.5rem;justify-content:center;flex-wrap:wrap;">
                    <button class="btn btn-primary" onclick="UI.exmDownload('${p.id}')">⬇️ Download original</button>
                    <button class="btn exm-ghost" onclick="UI.exmOpenEditor('${p.id}')">📋 Paste text instead</button>
                </div></div></div></div>`);
            render();
            return;
        }
        if (p.html && p.html.trim()) {
            previewShell(p, `<div class="exm-a4-scroll"><div class="exm-a4"><style>${A4_CSS}</style>${paperHTML(p)}</div></div>`);
            return;
        }
        previewShell(p, `<div class="exm-loading"><div class="exm-empty-icon">☁️</div>
            <p>The file has not reached the cloud yet. It uploads automatically from <b>${esc(p.uploadedBy || 'the uploader')}</b>'s device once it is online.</p>
            <button class="btn btn-primary exm-sm" onclick="UI.exmPreview('${p.id}')">🔄 Check again</button></div>`);
    }

    // ================= UNDO =================
    function paintUndo() {
        const u = document.getElementById('exams-undo'); if (!u) return;
        if (S.undoTimer) { clearTimeout(S.undoTimer); S.undoTimer = null; }
        if (!S.undo) { u.classList.remove('show'); u.innerHTML = ''; return; }
        u.innerHTML = `<span>${esc(S.undo.label)}</span><button class="btn exm-undo-btn" onclick="UI.exmUndo()">↩️ Undo</button>
            <button class="exm-undo-x" onclick="UI.exmDismissUndo()" aria-label="Dismiss">✕</button><i class="exm-undo-bar"></i>`;
        u.classList.add('show');
        const bar = u.querySelector('.exm-undo-bar');
        const arm = () => {
            if (S.undoTimer) clearTimeout(S.undoTimer);
            bar.style.animation = 'none'; void bar.offsetWidth;
            bar.style.animation = 'exm-undo-shrink 8s linear forwards';
            S.undoTimer = setTimeout(() => UI.exmDismissUndo(), 8000);
        };
        arm();
        u.onmouseenter = () => { if (S.undoTimer) clearTimeout(S.undoTimer); bar.style.animationPlayState = 'paused'; };
        u.onmouseleave = () => { bar.style.animationPlayState = 'running'; arm(); };
    }

    function showExams() {
        UI.closeSidebar();
        ['dashboard-screen', 'school-fees-screen', 'finance-screen', 'assessment-screen', 'toiletries-screen', 'class-portal-screen', 'admin-settings-screen', 'attendance-screen', 'setup-screen', 'login-screen', 'forgot-password-screen'].forEach(id => {
            const el = document.getElementById(id); if (el) el.style.display = 'none';
        });
        ensureChrome(); ensureSidebar(); migrateExamClassIds(); seed();
        document.getElementById('exams-screen').style.display = 'block';
        UI.currentScreen = 'exams-screen';
        render(); syncActive();
        refreshCacheIndex().then(() => { if (UI.currentScreen === 'exams-screen') render(); });
        drainQueue();
    }

    // ================= NAV =================
    const origModule = UI.navigateToModule.bind(UI);
    UI.navigateToModule = function (m) {
        if (m === 'exams') { showExams(); return; }
        const e = document.getElementById('exams-screen'); if (e) e.style.display = 'none';
        origModule(m); syncActive();
    };
    const origNav = UI.navigateTo.bind(UI);
    UI.navigateTo = function (id, push) {
        if (id !== 'exams-screen') { const e = document.getElementById('exams-screen'); if (e) e.style.display = 'none'; }
        origNav(id, push); syncActive();
    };
    const origSettings = UI.openAdminSettings.bind(UI);
    UI.openAdminSettings = function () { const e = document.getElementById('exams-screen'); if (e) e.style.display = 'none'; origSettings(); syncActive(); };
    if (UI.openFinance) { const o = UI.openFinance.bind(UI); UI.openFinance = function () { const e = document.getElementById('exams-screen'); if (e) e.style.display = 'none'; o(); syncActive(); }; }
    if (UI.openAttendance) { const o = UI.openAttendance.bind(UI); UI.openAttendance = function () { const e = document.getElementById('exams-screen'); if (e) e.style.display = 'none'; o(); syncActive(); }; }
    const origRemote = UI.onRemoteUpdate ? UI.onRemoteUpdate.bind(UI) : null;
    UI.onRemoteUpdate = function (key) {
        if (origRemote) origRemote(key);
        if (UI.currentScreen === 'exams-screen' && (key === 'exam_papers' || key === 'exam_views' || key === 'exam_upload_queue' || key === 'classes')) render();
    };
    window.addEventListener('online', () => drainQueue());
    setInterval(() => { if (queue().length && navigator.onLine) drainQueue(); }, 20000);

    // ================= PUBLIC API =================
    Object.assign(UI, {
        openExams() { S.view = 'classes'; S.selected.clear(); showExams(); },
        renderExams: render,
        exmSet(k, v) { S[k] = v; render(); if (k === 'search') { const i = document.getElementById('exm-search'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } } },
        exmSubSet(k, v) { S[k] = v; renderClass(); },
        exmOpenClass(id) { S.classId = id; S.view = 'class'; S.selected.clear(); S.subSearch = ''; S.status = ''; render(); },
        exmBack() { S.view = 'classes'; S.selected.clear(); render(); },
        exmToggle(id, on) { on ? S.selected.add(id) : S.selected.delete(id); renderClass(); },
        exmClearSel() { S.selected.clear(); renderClass(); },
        exmDragStart(e, id) { S.dragId = id; e.dataTransfer.effectAllowed = 'move'; e.currentTarget.classList.add('dragging'); },
        exmDragOver(e) { e.preventDefault(); e.currentTarget.classList.add('drag-over'); },
        exmDragEnd() { document.querySelectorAll('.exm-row').forEach(r => r.classList.remove('dragging', 'drag-over')); },
        exmDrop(e, targetId) {
            e.preventDefault();
            if (!S.dragId || S.dragId === targetId) return UI.exmDragEnd();
            const list = papers();
            const mine = list.filter(p => p.classId === S.classId && scoped(p)).sort((a, b) => (a.order || 0) - (b.order || 0));
            const from = mine.findIndex(p => p.id === S.dragId), to = mine.findIndex(p => p.id === targetId);
            if (from < 0 || to < 0) return UI.exmDragEnd();
            const [moved] = mine.splice(from, 1); mine.splice(to, 0, moved);
            mine.forEach((p, i) => { const rec = list.find(x => x.id === p.id); if (rec) rec.order = i + 1; });
            savePapers(list); S.sort = 'manual'; S.dragId = null; renderClass();
            UI.toast('Order updated', 'info');
        },
        exmOpenEditor: openEditor,
        exmCloseEditor() { const d = document.getElementById('exm-drawer'); if (d) d.classList.remove('open'); const o = document.getElementById('exm-overlay'); if (o) o.classList.remove('show'); S.editId = null; S.file = null; },
        exmTab(t) {
            S.tab = t;
            document.querySelectorAll('.exm-tab').forEach((b, i) => b.classList.toggle('active', ['upload', 'paste', 'type'][i] === t));
            ['upload', 'paste', 'type'].forEach(k => { const el = document.getElementById('exm-panel-' + k); if (el) el.style.display = k === t ? 'block' : 'none'; });
        },
        exmCmd(cmd) { document.execCommand(cmd, false, null); },
        exmHeading(tag, k) { const ed = document.getElementById('exm-editor-' + k); if (ed) { ed.focus(); document.execCommand('formatBlock', false, tag); } },
        exmTable(k) {
            const ed = document.getElementById('exm-editor-' + k); if (!ed) return; ed.focus();
            document.execCommand('insertHTML', false, '<table border="1" cellspacing="0" cellpadding="6"><tr><th>Column 1</th><th>Column 2</th></tr><tr><td>&nbsp;</td><td>&nbsp;</td></tr><tr><td>&nbsp;</td><td>&nbsp;</td></tr></table><p><br></p>');
        },
        exmSubjectPick(v) { const o = document.getElementById('exm-subject-other'); if (!o) return; o.style.display = v === '__other' ? 'block' : 'none'; if (v === '__other') o.focus(); },
        exmBrowse() { const i = document.getElementById('exm-file'); if (i) i.click(); },
        exmFileInput(inp) { handleFile(inp.files[0]); inp.value = ''; },
        exmDropFile(e) { e.preventDefault(); e.currentTarget.classList.remove('over'); handleFile(e.dataTransfer.files[0]); },
        exmRemoveFile() { S.file = null; const i = document.getElementById('exm-fileinfo'); if (i) i.innerHTML = ''; },
        exmSave: saveExam,
        exmRetryUploads() { drainQueue(); UI.toast('Retrying pending uploads…', 'info'); },
        async exmFetchAll() {
            const list = classPapers(S.classId).filter(p => p.hasFile && p.fileCloud);
            if (!list.length) return UI.toast('No cloud files to fetch for this class', 'info');
            let ok = 0;
            for (let i = 0; i < list.length; i++) {
                UI.toast(`Fetching ${i + 1}/${list.length}: ${list[i].subject}`, 'info');
                try { if (await ensureFile(list[i].id)) ok++; } catch (e) {}
            }
            render();
            UI.toast(`${ok} exam file(s) ready offline on this device`, 'success');
        },
        exmPreview: openPreview,
        exmClosePreview() { const w = document.getElementById('exm-preview'); if (w) { w.classList.remove('open'); w.innerHTML = ''; } S.previewId = null; },
        async exmPrint(id) {
            const p = papers().find(x => x.id === id); if (!p) return;
            if (p.hasFile && p.source === 'pdf') {
                UI.toast('Preparing PDF for printing…', 'info');
                let url = null; try { url = await ensureFile(id); } catch (e) {}
                if (url) { printBlob(blobFromData(url)); }
                else if (p.html && p.html.trim()) { printHTML(paperHTML(p)); }
                else return alert('The PDF has not reached this device yet. Check the connection and try again.');
            } else {
                printHTML(paperHTML(p));
            }
            const list = papers(); const rec = list.find(x => x.id === id);
            if (rec && rec.status === 'ready') { rec.status = 'printed'; rec.updatedAt = Date.now(); savePapers(list); render(); }
        },
        async exmDownload(id) {
            const p = papers().find(x => x.id === id); if (!p) return;
            if (p.hasFile) {
                UI.toast('Preparing download…', 'info');
                let url = null; try { url = await ensureFile(id); } catch (e) {}
                if (url) {
                    const a = document.createElement('a'); a.href = url; a.download = p.fileName || (fileNameFor(p) + (p.source === 'pdf' ? '.pdf' : '.docx'));
                    document.body.appendChild(a); a.click(); a.remove();
                    render(); UI.toast('Original file downloaded', 'success'); return;
                }
                if (!p.html || !p.html.trim()) return alert('The file has not reached this device yet. Check the connection and try again.');
            }
            renderPdfFromHTML(paperHTML(p), fileNameFor(p));
            UI.toast('Generating PDF…', 'info');
        },
        exmShare(id) {
            const p = papers().find(x => x.id === id); if (!p) return;
            const c = cls(p.classId);
            const text = `${SCHOOL.name}\n${p.className} — ${p.subject}\n${p.type}, Term ${p.term} (${p.year})\nDate: ${fmtDate(p.date)} · Duration: ${p.duration} · Marks: ${p.marks}\nTeacher: ${teacherOf(c) || p.teacher}`;
            if (navigator.share) { navigator.share({ title: `${p.className} ${p.subject}`, text }).catch(() => {}); return; }
            window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank', 'noopener');
        },
        exmCopyLink(id) {
            const p = papers().find(x => x.id === id); if (!p) return;
            const link = `${location.origin}${location.pathname}#exams/${p.classId}/${p.id}`;
            if (navigator.clipboard) navigator.clipboard.writeText(link).then(() => UI.toast('Link copied — paste to share', 'success')).catch(() => prompt('Copy this link:', link));
            else prompt('Copy this link:', link);
        },
        exmDelete(id) {
            const p = papers().find(x => x.id === id); if (!p) return;
            UI.showConfirm(`Delete the ${p.subject} exam for ${p.className}?\n\nThis removes the paper and its file from every device.`, async () => {
                const data = await cacheGet(id);
                savePapers(papers().filter(x => x.id !== id));
                await cloudDelete(id); await cacheDel(id);
                S.selected.delete(id);
                S.undo = { label: `${p.subject} exam deleted`, apply: async () => { const l = papers(); l.push(p); savePapers(l); if (data) await cacheSet(id, data); render(); } };
                render(); paintUndo(); UI.toast('Exam deleted', 'danger');
            });
        },
        exmBulkDelete() {
            const ids = [...S.selected]; if (!ids.length) return;
            UI.showConfirm(`Delete ${ids.length} exam subject(s) from every device?`, async () => {
                const removed = papers().filter(p => ids.includes(p.id));
                savePapers(papers().filter(p => !ids.includes(p.id)));
                for (const id of ids) { await cloudDelete(id); await cacheDel(id); }
                S.selected.clear();
                S.undo = { label: `${removed.length} exam(s) deleted`, apply: () => { const l = papers(); removed.forEach(p => l.push(p)); savePapers(l); render(); } };
                render(); paintUndo();
            });
        },
        exmBulkReady() {
            const list = papers(); let n = 0;
            list.forEach(p => { if (S.selected.has(p.id)) { p.status = 'ready'; p.updatedAt = Date.now(); n++; } });
            savePapers(list); S.selected.clear(); render(); UI.toast(`${n} exam(s) marked Ready`, 'success');
        },
        async exmBulkPrint() {
            const sel = papers().filter(p => S.selected.has(p.id));
            if (!sel.length) return;
            const htmlOnes = sel.filter(p => p.html && p.html.trim());
            const pdfOnes = sel.filter(p => p.hasFile && p.source === 'pdf' && !(p.html && p.html.trim()));
            if (htmlOnes.length) printHTML(htmlOnes.map(p => paperHTML(p)).join(''));
            for (const p of pdfOnes) {
                let url = null; try { url = await ensureFile(p.id); } catch (e) {}
                if (url) printBlob(blobFromData(url));
            }
            UI.toast(`Printing ${sel.length} paper(s)…`, 'info');
        },
        async exmPrintAll() {
            const ready = classPapers(S.classId).filter(p => p.status === 'ready' || p.status === 'printed');
            if (!ready.length) return alert('No Ready exams to print for this class yet. Mark subjects as Ready first.');
            const htmlOnes = ready.filter(p => p.html && p.html.trim());
            const pdfOnes = ready.filter(p => p.hasFile && p.source === 'pdf' && !(p.html && p.html.trim()));
            if (htmlOnes.length) printHTML(htmlOnes.map(p => paperHTML(p)).join(''));
            for (const p of pdfOnes) {
                UI.toast(`Fetching ${p.subject}…`, 'info');
                let url = null; try { url = await ensureFile(p.id); } catch (e) {}
                if (url) printBlob(blobFromData(url));
            }
            UI.toast(`Printing ${ready.length} Ready paper(s) — each starts on a new page`, 'info');
        },
        exmDownloadAll() {
            const ready = classPapers(S.classId).filter(p => (p.status === 'ready' || p.status === 'printed') && p.html && p.html.trim());
            if (!ready.length) return alert('No Ready papers with printable content yet.');
            const c = cls(S.classId);
            renderPdfFromHTML(ready.map(p => paperHTML(p)).join(''), `${c.name.replace(/\s+/g, '-')}_All-Exams_Term-${S.term}`);
            UI.toast('Building combined PDF…', 'info');
        },
        exmUndo() { if (S.undoTimer) clearTimeout(S.undoTimer); if (S.undo) { S.undo.apply(); S.undo = null; paintUndo(); UI.toast('Restored', 'success'); } },
        exmDismissUndo() { if (S.undoTimer) clearTimeout(S.undoTimer); S.undo = null; paintUndo(); },
        exmSaveView() {
            const name = prompt('Name this view:'); if (!name) return;
            const views = Store.get('exam_views') || [];
            views.push({ id: 'ev_' + Date.now(), name, filters: { type: S.type, status: S.status, sort: S.sort, subSearch: S.subSearch } });
            Store.set('exam_views', views); UI.toast('View saved & synced', 'success'); renderClass();
        },
        exmApplyView(id) {
            if (!id) return;
            if (id === 'v_ready') { S.status = 'ready'; S.sort = 'name'; }
            else if (id === 'v_draft') { S.status = 'draft'; S.sort = 'new'; }
            else { const v = (Store.get('exam_views') || []).find(x => x.id === id); if (v) Object.assign(S, v.filters); }
            renderClass();
        },
        // ---- ONE editable class teacher, shared across every section ----
        exmEditTeacher(cid) {
            ensureChrome();
            S.teacherEditClass = cid;
            const c = cls(cid);
            const m = document.getElementById('exm-teacher-modal');
            const inp = document.getElementById('exm-teacher-input');
            if (inp) inp.value = teacherOf(c);
            if (m) m.style.display = 'flex';
            setTimeout(() => { if (inp) { inp.focus(); inp.select(); } }, 60);
        },
        exmCloseTeacher() { const m = document.getElementById('exm-teacher-modal'); if (m) m.style.display = 'none'; S.teacherEditClass = ''; },
        exmSaveTeacher() {
            const cid = S.teacherEditClass;
            const inp = document.getElementById('exm-teacher-input');
            const name = inp ? inp.value.trim() : '';
            if (!name) return alert('Please enter the class teacher’s name.');
            const list = Store.get('classes') || [];
            const target = list.find(c => c.id === cid);
            if (target) { target.teacher = name; Store.set('classes', list); }
            const tile = document.getElementById('exm-teacher-name');
            if (tile) tile.textContent = '👩‍🏫 ' + name;
            UI.exmCloseTeacher();
            render();
            UI.toast(`Class teacher updated to ${name} — synced everywhere`, 'success');
        }
    });

    ensureSidebar();
    migrateExamClassIds();
    seed();
    refreshCacheIndex();
})();