// js/finance.js — Finance dashboard (Fees Collection) built on the live synced store
console.log("✅ finance.js loaded successfully!");

(function () {
    if (!window.UI) return;

    const S = {
        tab: 'dashboard', page: 1, pageSize: 6,
        search: '', classId: '', status: '', period: 'monthly', range: 'all',
        sortKey: 'name', sortDir: 1,
        selected: new Set(),
        preview: false, forcePreview: false, forceLive: false,
        removedPreview: new Set(),
        undo: null, drawerId: null
    };
    UI.fin = S;

    const AV = ['var(--fin-av1)', 'var(--fin-av2)', 'var(--fin-av3)', 'var(--fin-av4)', 'var(--fin-av5)', 'var(--fin-av6)'];
    const money = p => 'GHS ' + (p / 100).toFixed(2);
    const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const hue = id => { let h = 0; for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return AV[h % AV.length]; };
    const initials = n => String(n).trim().split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase();
    const dstr = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

    function ensureSeed() {
        const t = Store.get('school_fee_types');
        if (!t || !t.length) {
            Store.set('school_fee_types', [
                { id: 'fee_tuition', name: 'Tuition Fee', amount: 45000 },
                { id: 'fee_activities', name: 'Activities Fee', amount: 12000 },
                { id: 'fee_misc', name: 'Miscellaneous Fee', amount: 8000 }
            ]);
        }
    }

    function sample() {
        const names = [
            ['Ezra Bergson', 'class_basic1'], ['Hulya Belle', 'class_basic2'], ['Michael Brown', 'class_basic3'],
            ['Angel Veccoro', 'class_basic4'], ['Tobit Calouri', 'class_basic5'], ['Hawra Vittovy', 'class_basic6'],
            ['Kwame Mensah', 'class_basic1'], ['Ama Serwaa', 'class_basic2'], ['Yaw Boateng', 'class_basic3'],
            ['Efua Ansah', 'class_basic4'], ['Kojo Antwi', 'class_basic5'], ['Adjoa Larbi', 'class_basic6'],
            ['Nii Armah', 'class_jhs1'], ['Dede Quartey', 'class_jhs2'], ['Kofi Adjei', 'class_jhs3'],
            ['Abena Owusu', 'class_kg1'], ['Yaw Darko', 'class_kg2'], ['Esi Nyarko', 'class_creche']
        ];
        const classes = (Store.get('classes') || []).map(c => ({ ...c, students: [] }));
        const byId = {}; classes.forEach(c => byId[c.id] = c);
        const payments = [];
        const now = new Date();
        names.forEach((n, i) => {
            const cls = byId[n[1]] || classes[0];
            if (!cls) return;
            const stu = { id: 'sam_' + i, name: n[0], gender: i % 2 ? 'girl' : 'boy', fee: cls.fee };
            cls.students.push(stu);
            const pattern = i % 3; // 0 full, 1 partial, 2 none
            const monthsBack = [5, 4, 3, 2, 1, 0];
            monthsBack.forEach((mb, k) => {
                if (pattern === 2 && k > 1) return;
                if (pattern === 1 && k % 2) return;
                const d = new Date(now.getFullYear(), now.getMonth() - mb, 4 + (i % 20));
                const types = Store.get('school_fee_types') || [];
                types.forEach((t, ti) => {
                    if (pattern === 1 && ti === 2) return;
                    payments.push({
                        id: 'sampay_' + i + '_' + mb + '_' + ti, studentId: stu.id, feeId: t.id,
                        amount: t.amount, date: dstr(d), time: '09:1' + (k % 10),
                        method: ['Cash', 'MoMo', 'Bank'][(i + k) % 3], note: '', officer: 'sample'
                    });
                });
            });
        });
        return { classes, payments };
    }

    function live() {
        return {
            classes: Store.get('classes') || [],
            payments: Store.get('student_fee_payments') || []
        };
    }
    function data() { return S.preview ? sample() : live(); }

    function catOf(name) {
        const n = String(name).toLowerCase();
        if (/tuition|academ|school fee/.test(n)) return 'tuition';
        if (/activit|sport|club|extra/.test(n)) return 'activities';
        return 'misc';
    }

    function windowStart(range) {
        const now = new Date(); const t0 = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        if (range === 'today') return t0.getTime();
        if (range === '7d') return t0.getTime() - 6 * 864e5;
        if (range === '30d') return t0.getTime() - 29 * 864e5;
        if (range === 'term') { const m = now.getMonth(); const startM = m < 4 ? 0 : m < 8 ? 4 : 8; return new Date(now.getFullYear(), startM, 1).getTime(); }
        return 0;
    }
    function payTime(p) { return new Date(p.date + 'T' + (p.time || '00:00')).getTime(); }

    function buckets(period) {
        const now = new Date(); const out = [];
        if (period === 'yearly') {
            for (let i = 2; i >= 0; i--) out.push({ label: String(now.getFullYear() - i), test: d => d.getFullYear() === now.getFullYear() - i });
        } else if (period === 'termly') {
            const y = now.getFullYear();
            out.push({ label: 'Term 1', test: d => d.getFullYear() === y && d.getMonth() < 4 });
            out.push({ label: 'Term 2', test: d => d.getFullYear() === y && d.getMonth() >= 4 && d.getMonth() < 8 });
            out.push({ label: 'Term 3', test: d => d.getFullYear() === y && d.getMonth() >= 8 });
        } else {
            for (let i = 5; i >= 0; i--) {
                const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
                out.push({ label: d.toLocaleDateString('en-GB', { month: 'short' }), test: x => x.getFullYear() === d.getFullYear() && x.getMonth() === d.getMonth() });
            }
        }
        return out;
    }

    function rows() {
        const { classes, payments } = data();
        const types = Store.get('school_fee_types') || [];
        const start = windowStart(S.range);
        const out = [];
        classes.forEach(cls => {
            (cls.students || []).forEach(stu => {
                if (S.preview && S.removedPreview.has(stu.id)) return;
                const mine = payments.filter(p => p.studentId === stu.id);
                const win = mine.filter(p => payTime(p) >= start);
                const exp = { tuition: 0, activities: 0, misc: 0 };
                const paidAll = { tuition: 0, activities: 0, misc: 0 };
                const paidWin = { tuition: 0, activities: 0, misc: 0 };
                types.forEach(t => { exp[catOf(t.name)] += t.amount; });
                mine.forEach(p => { const t = types.find(x => x.id === p.feeId); paidAll[catOf(t ? t.name : 'misc')] += p.amount; });
                win.forEach(p => { const t = types.find(x => x.id === p.feeId); paidWin[catOf(t ? t.name : 'misc')] += p.amount; });
                const expected = exp.tuition + exp.activities + exp.misc;
                const paidTotal = paidAll.tuition + paidAll.activities + paidAll.misc;
                const status = expected > 0 && paidTotal >= expected ? 'Paid' : paidTotal > 0 ? 'Pending' : 'Overdue';
                const last = mine.slice().sort((a, b) => payTime(b) - payTime(a))[0];
                out.push({
                    id: stu.id, name: stu.name, classId: cls.id, className: cls.name,
                    tuition: exp.tuition, activities: exp.activities, misc: exp.misc,
                    paidWin: paidWin.tuition + paidWin.activities + paidWin.misc,
                    paidAll: paidTotal, expected, status,
                    date: last ? last.date : null, gender: stu.gender
                });
            });
        });
        return out;
    }

    function filtered() {
        let r = rows();
        if (S.classId) r = r.filter(x => x.classId === S.classId);
        if (S.status) r = r.filter(x => x.status === S.status);
        if (S.search) { const q = S.search.toLowerCase(); r = r.filter(x => x.name.toLowerCase().includes(q)); }
        const dir = S.sortDir;
        r.sort((a, b) => {
            const k = S.sortKey;
            if (k === 'amount') return (a.paidWin - b.paidWin) * dir;
            if (k === 'status') return a.status.localeCompare(b.status) * dir;
            if (k === 'class') return a.className.localeCompare(b.className) * dir;
            return a.name.localeCompare(b.name) * dir;
        });
        return r;
    }

    function spark(series, color) {
        const w = 96, h = 30;
        const max = Math.max(...series, 1);
        const pts = series.map((v, i) => `${(i / Math.max(series.length - 1, 1)) * w},${h - (v / max) * (h - 4) - 2}`).join(' ');
        return `<svg class="fin-spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pts}" fill="none" style="stroke:${color}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    }

    function trend(cur, prev) {
        if (!prev) return { txt: 'new', up: true };
        const pct = Math.round(((cur - prev) / prev) * 100);
        return { txt: Math.abs(pct) + '%', up: pct >= 0 };
    }

    function chartSVG(series, labels) {
        const W = 520, H = 210, pad = 34, bw = (W - pad * 2) / series.length;
        const max = Math.max(...series, 1);
        let bars = '';
        series.forEach((v, i) => {
            const h = Math.max((v / max) * (H - 60), 3);
            const x = pad + i * bw + bw * 0.22, y = H - 30 - h;
            bars += `<g class="fin-bar-g" onclick="UI.finFocusMonth(${i})">
                <rect x="${x}" y="${y}" width="${bw * 0.56}" height="${h}" rx="7" fill="url(#finBarGrad)"></rect>
                <text x="${x + bw * 0.28}" y="${y - 8}" class="fin-bar-val">${v >= 100000 ? (v / 100000).toFixed(1) + 'k' : (v / 100).toFixed(0)}</text>
                <text x="${x + bw * 0.28}" y="${H - 10}" class="fin-bar-lbl">${esc(labels[i])}</text>
            </g>`;
        });
        return `<svg viewBox="0 0 ${W} ${H}" class="fin-chart" role="img" aria-label="Fees collection chart">
            <defs><linearGradient id="finBarGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" style="stop-color:var(--fin-info)"/><stop offset="1" style="stop-color:var(--fin-primary)"/>
            </linearGradient></defs>
            <line x1="${pad}" y1="${H - 30}" x2="${W - pad}" y2="${H - 30}" class="fin-axis"/>
            ${bars}</svg>`;
    }

    function render() {
        ensureSeed();
        const liveRows = rows.call(null);
        const realEmpty = (Store.get('classes') || []).every(c => !(c.students || []).length);
        if (!S.forcePreview && !realEmpty) S.preview = false;
        if (realEmpty && !S.forceLive) S.preview = true;

        const host = document.getElementById('finance-dashboard-view');
        if (!host) return;
        const { classes, payments } = data();
        const types = Store.get('school_fee_types') || [];
        const start = windowStart(S.range);
        const prevStart = start ? start - (Date.now() - start) : 0;
        const win = payments.filter(p => payTime(p) >= start && (!S.classId || classOfPay(p) === S.classId));
        const prevWin = start ? payments.filter(p => payTime(p) >= prevStart && payTime(p) < start && (!S.classId || classOfPay(p) === S.classId)) : [];
        const sum = (arr, cat) => arr.reduce((s, p) => { const t = types.find(x => x.id === p.feeId); return s + (cat ? (catOf(t ? t.name : 'misc') === cat ? p.amount : 0) : p.amount); }, 0);
        const bks = buckets(S.period);
        const series = bks.map(b => payments.filter(p => (!S.classId || classOfPay(p) === S.classId) && b.test(new Date(p.date + 'T00:00'))).reduce((s, p) => s + p.amount, 0));
        const catSeries = cat => bks.map(b => payments.filter(p => { const t = types.find(x => x.id === p.feeId); return catOf(t ? t.name : 'misc') === cat && (!S.classId || classOfPay(p) === S.classId) && b.test(new Date(p.date + 'T00:00')); }).reduce((s, p) => s + p.amount, 0));

        const all = filtered();
        const pages = Math.max(Math.ceil(all.length / S.pageSize), 1);
        if (S.page > pages) S.page = pages;
        const slice = all.slice((S.page - 1) * S.pageSize, S.page * S.pageSize);
        const views = Store.get('finance_views') || [];

        const stat = (label, val, prev, seriesArr, color) => {
            const t = trend(val, prev);
            return `<div class="fin-stat">
                <div class="fin-stat-top"><span class="fin-trend ${t.up ? 'up' : 'down'}">${t.up ? '↑' : '↓'} ${t.txt}</span>${spark(seriesArr, color)}</div>
                <div class="fin-stat-val">${money(val)}</div>
                <div class="fin-stat-lbl">${label}</div>
            </div>`;
        };

        host.innerHTML = `
        ${S.preview ? `<div class="fin-banner">✨ Sample preview — your live figures appear automatically once you add students.
            <button class="btn fin-banner-btn" onclick="UI.finPreview(false)">Use live data</button></div>` : ''}
        <div class="fin-top">
            <div class="fin-card fin-chart-card">
                <div class="fin-card-head">
                    <h3>Fees Collection</h3>
                    <div class="fin-head-selects">
                        <select class="form-select fin-select" onchange="UI.finSet('classId', this.value)">
                            <option value="">All Classes</option>
                            ${(Store.get('classes') || []).map(c => `<option value="${c.id}" ${S.classId === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
                        </select>
                        <select class="form-select fin-select" onchange="UI.finSet('period', this.value)">
                            <option value="monthly" ${S.period === 'monthly' ? 'selected' : ''}>Monthly</option>
                            <option value="termly" ${S.period === 'termly' ? 'selected' : ''}>Termly</option>
                            <option value="yearly" ${S.period === 'yearly' ? 'selected' : ''}>Yearly</option>
                        </select>
                    </div>
                </div>
                ${chartSVG(series, bks.map(b => b.label))}
            </div>
            <div class="fin-stats">
                ${stat('Total Amount', sum(win), sum(prevWin), series, 'var(--fin-success)')}
                ${stat('Total Tuition', sum(win, 'tuition'), sum(prevWin, 'tuition'), catSeries('tuition'), 'var(--fin-info)')}
                ${stat('Total Activities', sum(win, 'activities'), sum(prevWin, 'activities'), catSeries('activities'), 'var(--fin-warn)')}
                ${stat('Total Miscellaneous', sum(win, 'misc'), sum(prevWin, 'misc'), catSeries('misc'), 'var(--fin-magenta)')}
            </div>
        </div>

        <div class="fin-card fin-list-card">
            <div class="fin-list-head">
                <h3>List of Fees Collection</h3>
                <div class="fin-toolbar">
                    <input class="form-input fin-search" placeholder="🔍 Search Name..." value="${esc(S.search)}" oninput="UI.finSet('search', this.value)">
                    <select class="form-select fin-select" onchange="UI.finSet('range', this.value)">
                        <option value="all" ${S.range === 'all' ? 'selected' : ''}>All Time</option>
                        <option value="today" ${S.range === 'today' ? 'selected' : ''}>Today</option>
                        <option value="7d" ${S.range === '7d' ? 'selected' : ''}>Last 7 Days</option>
                        <option value="30d" ${S.range === '30d' ? 'selected' : ''}>Last 30 Days</option>
                        <option value="term" ${S.range === 'term' ? 'selected' : ''}>This Term</option>
                    </select>
                    <select class="form-select fin-select" onchange="UI.finSet('status', this.value)">
                        <option value="">All Status</option>
                        <option ${S.status === 'Paid' ? 'selected' : ''}>Paid</option>
                        <option ${S.status === 'Pending' ? 'selected' : ''}>Pending</option>
                        <option ${S.status === 'Overdue' ? 'selected' : ''}>Overdue</option>
                    </select>
                    <select class="form-select fin-select" onchange="UI.finApplyView(this.value)">
                        <option value="">Saved Views</option>
                        <option value="v_overdue">Overdue only</option>
                        <option value="v_paidmonth">Paid this month</option>
                        ${views.map(v => `<option value="${v.id}">${esc(v.name)}</option>`).join('')}
                    </select>
                    <button class="btn fin-view-btn" onclick="UI.finSaveView()">💾 Save view</button>
                    ${!S.preview ? `<button class="btn fin-view-btn" onclick="UI.finPreview(true)">✨ Preview</button>` : ''}
                </div>
            </div>

            ${S.selected.size ? `<div class="fin-bulk">
                <strong>${S.selected.size} selected</strong>
                <button class="btn fin-bulk-btn" onclick="UI.finExport()">⬇️ Export CSV</button>
                <button class="btn fin-bulk-btn danger" onclick="UI.finBulkDelete()">🗑️ Delete payments</button>
                <button class="btn fin-bulk-btn" onclick="UI.finClearSel()">Clear</button>
            </div>` : ''}

            <div class="fin-table-wrap">
                <table class="fin-table">
                    <thead><tr>
                        <th class="fin-check"><input type="checkbox" ${slice.length && slice.every(r => S.selected.has(r.id)) ? 'checked' : ''} onchange="UI.finToggleAll(this.checked)"></th>
                        <th class="fin-sortable" onclick="UI.finSort('name')">Student Name ${arrow('name')}</th>
                        <th class="fin-sortable" onclick="UI.finSort('class')">Class ${arrow('class')}</th>
                        <th>Tuition Fee</th><th>Activities Fee</th><th>Miscellaneous</th>
                        <th class="fin-sortable" onclick="UI.finSort('amount')">Amount ${arrow('amount')}</th>
                        <th class="fin-sortable" onclick="UI.finSort('status')">Status ${arrow('status')}</th>
                        <th>Action</th>
                    </tr></thead>
                    <tbody>
                    ${slice.length ? slice.map(r => `
                        <tr class="${S.selected.has(r.id) ? 'fin-row-sel' : ''}">
                            <td class="fin-check"><input type="checkbox" ${S.selected.has(r.id) ? 'checked' : ''} onchange="UI.finToggle('${r.id}', this.checked)"></td>
                            <td><button class="fin-stu" onclick="UI.finOpenDrawer('${r.id}')">
                                <span class="fin-avatar" style="background:${hue(r.id)}">${initials(r.name)}</span>
                                <span class="fin-stu-txt"><strong>${esc(r.name)}</strong><small>${r.date || 'No payment yet'}</small></span>
                            </button></td>
                            <td>${esc(r.className)}</td>
                            <td>${money(r.tuition)}</td><td>${money(r.activities)}</td><td>${money(r.misc)}</td>
                            <td class="fin-amt">${money(r.paidWin)}</td>
                            <td><span class="fin-status fin-${r.status.toLowerCase()}">${r.status}</span></td>
                            <td class="fin-actions">
                                <button class="fin-icon" title="Record / edit payment" onclick="UI.finEdit('${r.id}')">✏️</button>
                                <button class="fin-icon danger" title="Delete payments" onclick="UI.finDelete('${r.id}')">🗑️</button>
                            </td>
                        </tr>`).join('') : `<tr><td colspan="9" class="fin-empty">No students match this view. Add students in a class portal, or widen the filters.</td></tr>`}
                    </tbody>
                </table>
            </div>
            <div class="fin-foot">
                <span class="fin-count">Showing ${all.length ? (S.page - 1) * S.pageSize + 1 : 0}–${Math.min(S.page * S.pageSize, all.length)} of ${all.length}</span>
                <div class="fin-pages">
                    <button class="fin-page" ${S.page === 1 ? 'disabled' : ''} onclick="UI.finPage(${S.page - 1})">‹</button>
                    ${Array.from({ length: pages }, (_, i) => i + 1).slice(Math.max(0, S.page - 3), Math.max(0, S.page - 3) + 5).map(n => `<button class="fin-page ${n === S.page ? 'active' : ''}" onclick="UI.finPage(${n})">${n}</button>`).join('')}
                    <button class="fin-page" ${S.page === pages ? 'disabled' : ''} onclick="UI.finPage(${S.page + 1})">›</button>
                </div>
            </div>
        </div>`;
        paintDrawer();
        paintUndo();
    }

    function classOfPay(p) {
        const { classes } = data();
        for (const c of classes) if ((c.students || []).some(s => s.id === p.studentId)) return c.id;
        return '';
    }
    function arrow(k) { return S.sortKey === k ? (S.sortDir === 1 ? '▲' : '▼') : ''; }

    function paintDrawer() {
        const d = document.getElementById('finance-drawer');
        const o = document.getElementById('finance-drawer-overlay');
        if (!d || !o) return;
        if (!S.drawerId) { d.classList.remove('open'); o.classList.remove('show'); return; }
        const r = rows().find(x => x.id === S.drawerId);
        if (!r) { S.drawerId = null; d.classList.remove('open'); o.classList.remove('show'); return; }
        const { payments } = data();
        const types = Store.get('school_fee_types') || [];
        const mine = payments.filter(p => p.studentId === r.id).sort((a, b) => payTime(b) - payTime(a));
        d.innerHTML = `
            <div class="fin-drawer-head">
                <span class="fin-avatar big" style="background:${hue(r.id)}">${initials(r.name)}</span>
                <div><h3>${esc(r.name)}</h3><p>${esc(r.className)} · <span class="fin-status fin-${r.status.toLowerCase()}">${r.status}</span></p></div>
                <button class="fin-icon" onclick="UI.finCloseDrawer()">✕</button>
            </div>
            <div class="fin-drawer-body">
                <h4>Fee breakdown</h4>
                ${types.map(t => {
                    const paid = mine.filter(p => p.feeId === t.id).reduce((s, p) => s + p.amount, 0);
                    const pct = Math.min(100, Math.round(paid / t.amount * 100));
                    return `<div class="fin-break">
                        <div class="fin-break-top"><span>${esc(t.name)}</span><strong>${money(paid)} / ${money(t.amount)}</strong></div>
                        <div class="fin-break-bar"><i style="width:${pct}%"></i></div>
                    </div>`;
                }).join('')}
                <h4>Payment history</h4>
                ${mine.length ? mine.map(p => {
                    const t = types.find(x => x.id === p.feeId);
                    return `<div class="fin-hist"><span>📅 ${p.date} ${p.time || ''}</span><strong>${esc(t ? t.name : 'Fee')}</strong><em>${esc(p.method || '')}</em><b>+${money(p.amount)}</b></div>`;
                }).join('') : '<p class="fin-empty">No payments recorded yet.</p>'}
                ${S.preview ? '<p class="fin-note">Preview record — switch to live data to edit real payments.</p>' : `<button class="btn btn-primary fin-drawer-cta" onclick="UI.finEdit('${r.id}')">💵 Record Payment</button>`}
            </div>`;
        d.classList.add('open'); o.classList.add('show');
    }

    function paintUndo() {
        const u = document.getElementById('finance-undo');
        if (!u) return;
        if (!S.undo) { u.classList.remove('show'); return; }
        u.innerHTML = `<span>${esc(S.undo.label)}</span><button class="btn fin-undo-btn" onclick="UI.finUndo()">↩️ Undo</button>`;
        u.classList.add('show');
    }

    Object.assign(UI, {
        renderFinanceDashboard: render,
        finSet(k, v) { S[k] = v; S.page = 1; render(); },
        finSort(k) { if (S.sortKey === k) S.sortDir *= -1; else { S.sortKey = k; S.sortDir = 1; } render(); },
        finPage(n) { S.page = Math.max(1, n); render(); },
        finToggle(id, on) { on ? S.selected.add(id) : S.selected.delete(id); render(); },
        finToggleAll(on) { const slice = filtered().slice((S.page - 1) * S.pageSize, S.page * S.pageSize); slice.forEach(r => on ? S.selected.add(r.id) : S.selected.delete(r.id)); render(); },
        finClearSel() { S.selected.clear(); render(); },
        finOpenDrawer(id) { S.drawerId = id; paintDrawer(); },
        finCloseDrawer() { S.drawerId = null; paintDrawer(); },
        finPreview(on) { S.preview = on; S.forcePreview = on; S.forceLive = !on; S.page = 1; S.selected.clear(); render(); },
        finFocusMonth(i) { UI.toast('Chart focus: ' + buckets(S.period)[i].label, 'info'); },
        finEdit(id) {
            if (S.preview) { S.drawerId = id; paintDrawer(); UI.toast('Preview record — use live data to edit', 'info'); return; }
            const r = rows().find(x => x.id === id);
            if (r) UI.showRecordPaymentModal(r.id, r.classId);
        },
        finDelete(id) {
            const r = rows().find(x => x.id === id);
            if (!r) return;
            if (S.preview) {
                S.removedPreview.add(id);
                S.undo = { label: 'Removed ' + r.name + ' from preview', apply: () => S.removedPreview.delete(id) };
            } else {
                const payments = Store.get('student_fee_payments') || [];
                const removed = payments.filter(p => p.studentId === id);
                if (!removed.length) { UI.toast('No payments to delete for ' + r.name, 'info'); return; }
                Store.set('student_fee_payments', payments.filter(p => p.studentId !== id));
                S.undo = { label: 'Deleted ' + removed.length + ' payment(s) for ' + r.name, apply: () => Store.set('student_fee_payments', (Store.get('student_fee_payments') || []).concat(removed)) };
            }
            S.selected.delete(id); render();
        },
        finBulkDelete() {
            const ids = [...S.selected];
            if (S.preview) {
                ids.forEach(id => S.removedPreview.add(id));
                S.undo = { label: 'Removed ' + ids.length + ' preview record(s)', apply: () => ids.forEach(id => S.removedPreview.delete(id)) };
            } else {
                const payments = Store.get('student_fee_payments') || [];
                const removed = payments.filter(p => ids.includes(p.studentId));
                Store.set('student_fee_payments', payments.filter(p => !ids.includes(p.studentId)));
                S.undo = { label: 'Deleted ' + removed.length + ' payment(s)', apply: () => Store.set('student_fee_payments', (Store.get('student_fee_payments') || []).concat(removed)) };
            }
            S.selected.clear(); render();
        },
        finUndo() { if (S.undo) { S.undo.apply(); S.undo = null; render(); UI.toast('Restored', 'success'); } },
        finExport() {
            const r = filtered().filter(x => !S.selected.size || S.selected.has(x.id));
            const csv = ['Student,Class,Tuition,Activities,Miscellaneous,Amount,Status']
                .concat(r.map(x => `"${x.name}","${x.className}",${(x.tuition / 100).toFixed(2)},${(x.activities / 100).toFixed(2)},${(x.misc / 100).toFixed(2)},${(x.paidWin / 100).toFixed(2)},${x.status}`)).join('\n');
            const a = document.createElement('a');
            a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
            a.download = 'Finance_Collection.csv'; a.click(); URL.revokeObjectURL(a.href);
            UI.toast('CSV exported', 'success');
        },
        finApplyView(id) {
            if (!id) return;
            if (id === 'v_overdue') { S.status = 'Overdue'; S.range = 'all'; }
            else if (id === 'v_paidmonth') { S.status = 'Paid'; S.range = '30d'; }
            else { const v = (Store.get('finance_views') || []).find(x => x.id === id); if (v) Object.assign(S, v.filters); }
            S.page = 1; render();
        },
        finSaveView() {
            const name = prompt('Name this view:');
            if (!name) return;
            const views = Store.get('finance_views') || [];
            views.push({ id: 'fv_' + Date.now(), name, filters: { search: S.search, classId: S.classId, status: S.status, range: S.range, period: S.period } });
            Store.set('finance_views', views);
            UI.toast('View saved & synced', 'success'); render();
        }
    });
})();