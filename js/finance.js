// js/finance.js — Finance module: per-class fees, class-filtered collection list,
// partial payments + shareable/printable receipts, Daily/Weekly/Monthly chart,
// teacher password gate, and role-locked settings.
console.log("✅ finance.js loaded successfully!");

(function () {
    if (!window.UI) return;

    const S = {
        tab: 'dashboard', page: 1, pageSize: 6,
        search: '', classId: '', status: '', range: 'all', period: 'daily',
        sortKey: 'name', sortDir: 1,
        selected: new Set(), drawerId: null, receipt: null, undo: null
    };
    UI.fin = S;

    const money = p => 'GHS ' + (p / 100).toFixed(2);
    const hue = id => { let h = 0; for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return 'var(--fin-av' + (h % 6 + 1) + ')'; };
    const initials = n => String(n).trim().split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase();
    const dstr = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const payTime = p => new Date(p.date + 'T' + (p.time || '00:00')).getTime();
    const classes = () => Store.get('classes') || [];
    const feeTypes = () => Store.get('school_fee_types') || [];
    const payments = () => Store.get('student_fee_payments') || [];
    const matrix = () => Store.get('class_fees') || {};
    const role = () => (UI.currentSession && UI.currentSession.role) || 'cashier';
    const canMoney = () => role() === 'admin' || role() === 'cashier';

    function feeAmountFor(classId, typeId) {
        const m = matrix();
        if (m[classId] && typeof m[classId][typeId] === 'number') return m[classId][typeId];
        const t = feeTypes().find(x => x.id === typeId);
        return t ? t.amount : 0;
    }
    function setClassFee(classId, typeId, pesewas) {
        const m = matrix();
        m[classId] = m[classId] || {};
        m[classId][typeId] = pesewas;
        Store.set('class_fees', m);
    }

    function ensureFeeTypes() {
        if (!feeTypes().length) {
            Store.set('school_fee_types', [
                { id: 'fee_tuition', name: 'Tuition Fee', amount: 45000 },
                { id: 'fee_activities', name: 'Activities Fee', amount: 12000 },
                { id: 'fee_misc', name: 'Miscellaneous Fee', amount: 8000 }
            ]);
        }
    }

    function windowStart(range) {
        const now = new Date(); const t0 = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        if (range === 'today') return t0.getTime();
        if (range === '7d') return t0.getTime() - 6 * 864e5;
        if (range === '30d') return t0.getTime() - 29 * 864e5;
        return 0;
    }

    function buckets(period) {
        const now = new Date(); const out = [];
        if (period === 'daily') {
            const day = (now.getDay() + 6) % 7;
            const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - day);
            const names = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
            for (let i = 0; i < 7; i++) {
                const d = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
                out.push({ label: names[i], highlight: dstr(d) === dstr(now), test: t => dstr(new Date(t)) === dstr(d) });
            }
        } else if (period === 'weekly') {
            const day = (now.getDay() + 6) % 7;
            const thisMon = new Date(now.getFullYear(), now.getMonth(), now.getDate() - day);
            for (let i = 5; i >= 0; i--) {
                const s = new Date(thisMon.getFullYear(), thisMon.getMonth(), thisMon.getDate() - i * 7);
                const e = new Date(s.getFullYear(), s.getMonth(), s.getDate() + 7);
                out.push({ label: s.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }), highlight: i === 0, test: t => t >= s.getTime() && t < e.getTime() });
            }
        } else {
            const names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
            for (let m = 0; m < 12; m++) {
                out.push({ label: names[m], highlight: m === now.getMonth(), test: t => { const d = new Date(t); return d.getFullYear() === now.getFullYear() && d.getMonth() === m; } });
            }
        }
        return out;
    }

    function classOfPayment(p) {
        for (const c of classes()) if ((c.students || []).some(s => s.id === p.studentId)) return c.id;
        return '';
    }

    function rows() {
        const types = feeTypes(); const pays = payments(); const start = windowStart(S.range);
        const out = [];
        classes().forEach(cls => {
            (cls.students || []).forEach(stu => {
                const mine = pays.filter(p => p.studentId === stu.id);
                const win = mine.filter(p => payTime(p) >= start);
                const per = types.map(t => {
                    const expected = feeAmountFor(cls.id, t.id);
                    const paid = mine.filter(p => p.feeId === t.id).reduce((s, p) => s + p.amount, 0);
                    const paidWin = win.filter(p => p.feeId === t.id).reduce((s, p) => s + p.amount, 0);
                    return { id: t.id, name: t.name, expected, paid, paidWin, balance: Math.max(0, expected - paid) };
                });
                const expected = per.reduce((s, x) => s + x.expected, 0);
                const paid = per.reduce((s, x) => s + x.paid, 0);
                const paidWin = per.reduce((s, x) => s + x.paidWin, 0);
                const status = expected > 0 && paid >= expected ? 'Paid' : paid > 0 ? 'Pending' : 'Overdue';
                const last = mine.slice().sort((a, b) => payTime(b) - payTime(a))[0];
                out.push({ id: stu.id, name: stu.name, classId: cls.id, className: cls.name, per, expected, paid, paidWin, balance: Math.max(0, expected - paid), status, date: last ? last.date : null });
            });
        });
        return out;
    }

    function filtered() {
        let r = rows();
        if (S.classId) r = r.filter(x => x.classId === S.classId);
        if (S.status) r = r.filter(x => x.status === S.status);
        if (S.search) { const q = S.search.toLowerCase(); r = r.filter(x => x.name.toLowerCase().includes(q)); }
        const d = S.sortDir;
        r.sort((a, b) => {
            if (S.sortKey === 'amount') return (a.paidWin - b.paidWin) * d;
            if (S.sortKey === 'balance') return (a.balance - b.balance) * d;
            if (S.sortKey === 'status') return a.status.localeCompare(b.status) * d;
            if (S.sortKey === 'class') return a.className.localeCompare(b.className) * d;
            return a.name.localeCompare(b.name) * d;
        });
        return r;
    }

    function spark(series, color) {
        const w = 96, h = 30, max = Math.max(...series, 1);
        const pts = series.map((v, i) => `${(i / Math.max(series.length - 1, 1)) * w},${h - (v / max) * (h - 4) - 2}`).join(' ');
        return `<svg class="fin-spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pts}" fill="none" style="stroke:${color}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    }
    function trend(cur, prev) {
        if (!prev) return { txt: 'new', up: true };
        const pct = Math.round(((cur - prev) / prev) * 100);
        return { txt: Math.abs(pct) + '%', up: pct >= 0 };
    }
    function chartSVG(series, labels, highlights) {
        const W = 560, H = 220, pad = 30, bw = (W - pad * 2) / series.length;
        const max = Math.max(...series, 1);
        let bars = '';
        series.forEach((v, i) => {
            const h = Math.max((v / max) * (H - 64), 3);
            const x = pad + i * bw + bw * 0.2, y = H - 32 - h;
            bars += `<g class="fin-bar-g">
                <rect x="${x}" y="${y}" width="${bw * 0.6}" height="${h}" rx="6" style="fill:var(--fin-c${(i % 8) + 1})" ${highlights[i] ? 'stroke="var(--fin-ink)" stroke-width="1.6"' : ''}></rect>
                <text x="${x + bw * 0.3}" y="${y - 7}" class="fin-bar-val">${v >= 100000 ? (v / 100000).toFixed(1) + 'k' : (v / 100).toFixed(0)}</text>
                <text x="${x + bw * 0.3}" y="${H - 10}" class="fin-bar-lbl">${esc(labels[i])}</text>
            </g>`;
        });
        return `<svg viewBox="0 0 ${W} ${H}" class="fin-chart" role="img" aria-label="Fees collection chart">
            <line x1="${pad}" y1="${H - 32}" x2="${W - pad}" y2="${H - 32}" class="fin-axis"/>${bars}</svg>`;
    }

    function ensureScreen() {
        let scr = document.getElementById('finance-screen');
        if (!scr) {
            scr = document.getElementById('school-fees-screen');
            if (scr) scr.id = 'finance-screen';
            else {
                scr = document.createElement('div');
                scr.id = 'finance-screen';
                scr.style.display = 'none';
                (document.getElementById('app') || document.body).appendChild(scr);
            }
        }
        if (!scr.querySelector('#finance-tab-bar')) {
            scr.innerHTML = `
                <div class="dashboard-header">
                    <div style="display:flex;align-items:center;gap:1rem;">
                        <button class="hamburger-btn" onclick="UI.openSidebar()" title="Open Menu">☰</button>
                        <div>
                            <h1 style="font-size:1.8rem;color:var(--color-primary);margin-bottom:.25rem;">💳 Finance</h1>
                            <p class="text-muted">Fees Collection · per-class billing</p>
                            <span class="sync-badge is-off"><span class="sync-dot"></span> Offline — saved on this device</span>
                        </div>
                    </div>
                </div>
                <div id="finance-tab-bar" style="display:flex;gap:.5rem;margin-bottom:1.5rem;border-bottom:2px solid var(--color-border);padding-bottom:.5rem;overflow-x:auto;"></div>
                <div id="finance-dashboard-view"></div>
                <div id="finance-setup-view" style="display:none;"></div>
                <div id="finance-payment-view" style="display:none;"></div>
                <div id="finance-ledger-view" style="display:none;"></div>
                <div id="finance-reports-view" style="display:none;"></div>`;
        }
        return scr;
    }

    function renderTabs() {
        const bar = document.getElementById('finance-tab-bar');
        if (!bar) return;
        const tabs = [['dashboard', '📊 Dashboard']];
        if (role() === 'admin') tabs.push(['setup', '💰 Fee Setup']);
        if (canMoney()) tabs.push(['payment', '💵 Record Payment']);
        tabs.push(['ledger', '📋 Student Ledger'], ['reports', '📊 Reports']);
        if (!tabs.some(t => t[0] === S.tab)) S.tab = 'dashboard';
        bar.innerHTML = tabs.map(t => `<button class="tab-btn ${S.tab === t[0] ? 'active' : ''}" onclick="UI.switchFinanceTab('${t[0]}')">${t[1]}</button>`).join('');
    }

    function render() {
        ensureFeeTypes();
        const host = document.getElementById('finance-dashboard-view');
        if (!host) return;
        const types = feeTypes(); const pays = payments();
        const start = windowStart(S.range);
        const prevStart = start ? start - (Date.now() - start) : 0;
        const inClass = p => !S.classId || classOfPayment(p) === S.classId;
        const win = pays.filter(p => payTime(p) >= start && inClass(p));
        const prevWin = start ? pays.filter(p => payTime(p) >= prevStart && payTime(p) < start && inClass(p)) : [];
        const sum = (arr, tid) => arr.reduce((s, p) => s + (tid ? (p.feeId === tid ? p.amount : 0) : p.amount), 0);
        const bks = buckets(S.period);
        const series = bks.map(b => pays.filter(p => inClass(p) && b.test(payTime(p))).reduce((s, p) => s + p.amount, 0));
        const typeSeries = tid => bks.map(b => pays.filter(p => p.feeId === tid && inClass(p) && b.test(payTime(p))).reduce((s, p) => s + p.amount, 0));

        const all = filtered();
        const pages = Math.max(Math.ceil(all.length / S.pageSize), 1);
        if (S.page > pages) S.page = pages;
        const slice = all.slice((S.page - 1) * S.pageSize, S.page * S.pageSize);
        const views = Store.get('finance_views') || [];
        const stat = (label, val, prev, ser, color) => {
            const t = trend(val, prev);
            return `<div class="fin-stat"><div class="fin-stat-top"><span class="fin-trend ${t.up ? 'up' : 'down'}">${t.up ? '↑' : '↓'} ${t.txt}</span>${spark(ser, color)}</div>
                <div class="fin-stat-val">${money(val)}</div><div class="fin-stat-lbl">${label}</div></div>`;
        };
        const arrow = k => S.sortKey === k ? (S.sortDir === 1 ? ' ▲' : ' ▼') : '';

        host.innerHTML = `
        <div class="fin-top">
            <div class="fin-card fin-chart-card">
                <div class="fin-card-head">
                    <h3>Fees Collection</h3>
                    <div class="fin-head-selects">
                        <select class="form-select fin-select" onchange="UI.finSet('classId', this.value)">
                            <option value="">All Classes</option>
                            ${classes().map(c => `<option value="${c.id}" ${S.classId === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
                        </select>
                        <select class="form-select fin-select" onchange="UI.finSet('period', this.value)">
                            <option value="daily" ${S.period === 'daily' ? 'selected' : ''}>Daily</option>
                            <option value="weekly" ${S.period === 'weekly' ? 'selected' : ''}>Weekly</option>
                            <option value="monthly" ${S.period === 'monthly' ? 'selected' : ''}>Monthly</option>
                        </select>
                    </div>
                </div>
                ${chartSVG(series, bks.map(b => b.label), bks.map(b => b.highlight))}
            </div>
            <div class="fin-stats">
                ${stat('Total Amount', sum(win), sum(prevWin), series, 'var(--fin-c1)')}
                ${types.slice(0, 3).map((t, i) => stat('Total ' + t.name, sum(win, t.id), sum(prevWin, t.id), typeSeries(t.id), 'var(--fin-c' + (i + 2) + ')')).join('')}
            </div>
        </div>

        <div class="fin-card fin-list-card">
            <div class="fin-list-head">
                <h3>List of Fees Collection</h3>
                <div class="fin-toolbar">
                    <input class="form-input fin-search" placeholder="🔍 Search Name..." value="${esc(S.search)}" oninput="UI.finSet('search', this.value)">
                    <select class="form-select fin-select" onchange="UI.finSet('classId', this.value)">
                        <option value="">All Classes</option>
                        ${classes().map(c => `<option value="${c.id}" ${S.classId === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
                    </select>
                    <select class="form-select fin-select" onchange="UI.finSet('range', this.value)">
                        <option value="all" ${S.range === 'all' ? 'selected' : ''}>All Time</option>
                        <option value="today" ${S.range === 'today' ? 'selected' : ''}>Today</option>
                        <option value="7d" ${S.range === '7d' ? 'selected' : ''}>Last 7 Days</option>
                        <option value="30d" ${S.range === '30d' ? 'selected' : ''}>Last 30 Days</option>
                    </select>
                    <select class="form-select fin-select" onchange="UI.finApplyView(this.value)">
                        <option value="">Saved Views</option>
                        <option value="v_overdue">Overdue only</option>
                        <option value="v_paidmonth">Paid this month</option>
                        ${views.map(v => `<option value="${v.id}">${esc(v.name)}</option>`).join('')}
                    </select>
                    <button class="btn fin-view-btn" onclick="UI.finSaveView()">💾 Save view</button>
                </div>
            </div>
            <div class="fin-pills">
                ${['', 'Paid', 'Pending', 'Overdue'].map(s => `<button class="fin-pill ${S.status === s ? 'active' : ''}" onclick="UI.finSet('status','${s}')">${s || 'All Status'}</button>`).join('')}
            </div>
            ${S.selected.size ? `<div class="fin-bulk"><strong>${S.selected.size} selected</strong>
                <button class="btn fin-bulk-btn" onclick="UI.finExport()">⬇️ Export CSV</button>
                ${canMoney() ? `<button class="btn fin-bulk-btn danger" onclick="UI.finBulkDelete()">🗑️ Delete payments</button>` : ''}
                <button class="btn fin-bulk-btn" onclick="UI.finClearSel()">Clear</button></div>` : ''}
            <div class="fin-table-wrap">
                <table class="fin-table">
                    <thead><tr>
                        <th class="fin-check"><input type="checkbox" ${slice.length && slice.every(r => S.selected.has(r.id)) ? 'checked' : ''} onchange="UI.finToggleAll(this.checked)"></th>
                        <th class="fin-sortable" onclick="UI.finSort('name')">Student Name${arrow('name')}</th>
                        <th class="fin-sortable" onclick="UI.finSort('class')">Class${arrow('class')}</th>
                        ${types.map(t => `<th>${esc(t.name)}</th>`).join('')}
                        <th class="fin-sortable" onclick="UI.finSort('amount')">Paid${arrow('amount')}</th>
                        <th class="fin-sortable" onclick="UI.finSort('balance')">Balance${arrow('balance')}</th>
                        <th class="fin-sortable" onclick="UI.finSort('status')">Status${arrow('status')}</th>
                        <th>Action</th>
                    </tr></thead>
                    <tbody>
                    ${slice.length ? slice.map(r => `
                        <tr class="${S.selected.has(r.id) ? 'fin-row-sel' : ''}">
                            <td class="fin-check"><input type="checkbox" ${S.selected.has(r.id) ? 'checked' : ''} onchange="UI.finToggle('${r.id}', this.checked)"></td>
                            <td><button class="fin-stu" onclick="UI.finOpenDrawer('${r.id}')">
                                <span class="fin-avatar" style="background:${hue(r.id)}">${initials(r.name)}</span>
                                <span class="fin-stu-txt"><strong>${esc(r.name)}</strong><small>${r.date || 'No payment yet'}</small></span></button></td>
                            <td>${esc(r.className)}</td>
                            ${r.per.map(p => `<td>${money(p.expected)}</td>`).join('')}
                            <td class="fin-amt">${money(r.paidWin)}</td>
                            <td class="fin-bal">${money(r.balance)}</td>
                            <td><span class="fin-status fin-${r.status.toLowerCase()}">${r.status}</span></td>
                            <td class="fin-actions">
                                <button class="fin-icon" title="Open breakdown" onclick="UI.finOpenDrawer('${r.id}')">👁️</button>
                                ${canMoney() ? `<button class="fin-icon danger" title="Delete payments" onclick="UI.finDelete('${r.id}')">🗑️</button>` : ''}
                            </td>
                        </tr>`).join('') : `<tr><td colspan="${6 + types.length}" class="fin-empty">No students match this view. Choose a class above, or add students in the Feeding Fee class portal — the same names appear here.</td></tr>`}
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
        paintDrawer(); paintUndo();
        if (UI.paintSyncBadges) UI.paintSyncBadges();
    }

    function renderSetup() {
        const host = document.getElementById('finance-setup-view');
        if (!host) return;
        if (role() !== 'admin') { host.innerHTML = '<p class="fin-empty">Fee setup is restricted to the Admin.</p>'; return; }
        const cid = S.setupClass || (classes()[0] && classes()[0].id) || '';
        S.setupClass = cid;
        host.innerHTML = `
        <div class="fin-card">
            <div class="fin-card-head"><h3>Per-Class Fee Setup</h3>
                <div class="fin-head-selects">
                    <select class="form-select fin-select" onchange="UI.finSetupClass(this.value)">
                        ${classes().map(c => `<option value="${c.id}" ${cid === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
                    </select>
                    <button class="btn fin-view-btn" onclick="UI.showAddFeeTypeModal()">+ Fee Type</button>
                </div>
            </div>
            <p class="text-muted" style="font-size:.85rem;margin:.25rem 0 1rem;">Each class bills its own amounts. Changes sync to every device instantly.</p>
            <div class="fin-setup-grid">
                ${feeTypes().map(t => `
                    <div class="fin-setup-row">
                        <label>${esc(t.name)}</label>
                        <div class="settings-input-wrapper">
                            <input type="number" step="0.10" min="0" class="settings-input fin-setup-input" data-type="${t.id}" value="${(feeAmountFor(cid, t.id) / 100).toFixed(2)}">
                            <span class="currency-label">GHS</span>
                        </div>
                    </div>`).join('')}
            </div>
            <div style="display:flex;gap:.6rem;flex-wrap:wrap;margin-top:1.2rem;">
                <button class="btn btn-primary" onclick="UI.finSaveClassFees()">💾 Save ${esc((classes().find(c => c.id === cid) || {}).name || '')} Fees</button>
                <select class="form-select fin-select" id="fin-copy-from">
                    <option value="">Copy amounts from…</option>
                    ${classes().filter(c => c.id !== cid).map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}
                </select>
                <button class="btn fin-view-btn" onclick="UI.finCopyFees()">📋 Apply to this class</button>
            </div>
        </div>`;
    }

    function renderPayment() {
        const host = document.getElementById('finance-payment-view');
        if (!host) return;
        const cid = S.payClass || '';
        host.innerHTML = `
        <div class="fin-card">
            <div class="fin-card-head"><h3>Record a Payment</h3></div>
            <div class="form-group"><label>Select Class</label>
                <select class="form-select" onchange="UI.finPayClass(this.value)">
                    <option value="">-- Select a Class --</option>
                    ${classes().map(c => `<option value="${c.id}" ${cid === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
                </select>
            </div>
            <div class="fin-pay-list">
                ${cid ? (classes().find(c => c.id === cid).students || []).slice().sort((a, b) => a.name.localeCompare(b.name)).map(s => `
                    <button class="fin-pay-item" onclick="UI.finOpenDrawer('${s.id}')">
                        <span class="fin-avatar" style="background:${hue(s.id)}">${initials(s.name)}</span>
                        <span>${esc(s.name)}</span><span class="fin-pay-hint">open breakdown →</span>
                    </button>`).join('') || '<p class="fin-empty">No students in this class yet.</p>' : '<p class="fin-empty">Choose a class to list its students.</p>'}
            </div>
        </div>`;
    }

    function renderLedger() {
        const host = document.getElementById('finance-ledger-view');
        if (!host) return;
        const cid = S.ledgerClass || '';
        const list = rows().filter(r => !cid || r.classId === cid);
        host.innerHTML = `
        <div class="fin-card">
            <div class="fin-card-head"><h3>Student Ledger</h3>
                <select class="form-select fin-select" onchange="UI.finLedgerClass(this.value)">
                    <option value="">All Classes</option>
                    ${classes().map(c => `<option value="${c.id}" ${cid === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
                </select>
            </div>
            ${list.length ? list.map(r => `
                <details class="report-accordion" style="margin-bottom:.7rem;">
                    <summary class="report-summary" style="padding:.8rem 1rem;">
                        <div style="display:flex;justify-content:space-between;width:100%;align-items:center;gap:.6rem;">
                            <strong>${esc(r.name)} <span class="text-muted" style="font-weight:400;font-size:.8rem;">· ${esc(r.className)}</span></strong>
                            <span class="fin-status fin-${r.status.toLowerCase()}">${r.status}</span>
                        </div>
                    </summary>
                    <div class="report-body">${breakdownHTML(r)}${historyHTML(r.id)}</div>
                </details>`).join('') : '<p class="fin-empty">No students to show.</p>'}
        </div>`;
    }

    function renderReports() {
        const host = document.getElementById('finance-reports-view');
        if (!host) return;
        const cid = S.repClass || '';
        const list = rows().filter(r => !cid || r.classId === cid);
        const expected = list.reduce((s, r) => s + r.expected, 0);
        const collected = list.reduce((s, r) => s + r.paid, 0);
        const debtors = list.filter(r => r.balance > 0).sort((a, b) => b.balance - a.balance);
        host.innerHTML = `
        <div class="stats-grid" style="margin-bottom:1.2rem;">
            <div class="stat-card"><p class="stat-label">Total Expected</p><h3 class="stat-value">${money(expected)}</h3></div>
            <div class="stat-card highlight"><p class="stat-label">Total Collected</p><h3 class="stat-value">${money(collected)}</h3></div>
            <div class="stat-card"><p class="stat-label">Total Outstanding</p><h3 class="stat-value">${money(expected - collected)}</h3></div>
        </div>
        <div class="fin-card">
            <div class="fin-card-head"><h3>Debtors</h3>
                <select class="form-select fin-select" onchange="UI.finRepClass(this.value)">
                    <option value="">All Classes</option>
                    ${classes().map(c => `<option value="${c.id}" ${cid === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
                </select>
            </div>
            ${debtors.length ? debtors.map(r => `
                <div class="settings-row">
                    <div><strong style="color:var(--color-primary);">${esc(r.name)}</strong><span class="text-muted" style="font-size:.8rem;margin-left:8px;">${esc(r.className)}</span></div>
                    <div style="text-align:right;"><div style="font-size:.8rem;color:var(--color-text-muted);">Paid ${money(r.paid)} of ${money(r.expected)}</div>
                    <div style="font-weight:700;color:var(--color-danger);">Owes ${money(r.balance)}</div></div>
                </div>`).join('') : '<p class="fin-empty">🎉 No outstanding balances in this view.</p>'}
        </div>`;
    }

    function breakdownHTML(r) {
        return `<h4 class="fin-sub">Fee breakdown</h4>` + r.per.map(p => {
            const pct = p.expected ? Math.min(100, Math.round(p.paid / p.expected * 100)) : 0;
            return `<div class="fin-break"><div class="fin-break-top"><span>${esc(p.name)}</span><strong>${money(p.paid)} / ${money(p.expected)}</strong></div>
                <div class="fin-break-bar"><i style="width:${pct}%"></i></div>
                <div class="fin-break-bal">Balance: <strong>${money(p.balance)}</strong></div></div>`;
        }).join('') + `<div class="fin-break-total">Total balance: <strong>${money(r.balance)}</strong></div>`;
    }
    function historyHTML(id) {
        const types = feeTypes();
        const mine = payments().filter(p => p.studentId === id).sort((a, b) => payTime(b) - payTime(a));
        return `<h4 class="fin-sub">Payment history</h4>` + (mine.length ? mine.map(p => {
            const t = types.find(x => x.id === p.feeId);
            return `<div class="fin-hist"><span>📅 ${p.date} ${p.time || ''}</span><strong>${esc(t ? t.name : 'Fee')}</strong><em>${esc(p.method || '')}</em><b>+${money(p.amount)}</b></div>`;
        }).join('') : '<p class="fin-empty">No payments recorded yet.</p>');
    }

    function paintDrawer() {
        const d = document.getElementById('finance-drawer');
        const o = document.getElementById('finance-drawer-overlay');
        if (!d || !o) return;
        if (!S.drawerId) { d.classList.remove('open'); o.classList.remove('show'); return; }
        const r = rows().find(x => x.id === S.drawerId);
        if (!r) { S.drawerId = null; d.classList.remove('open'); o.classList.remove('show'); return; }
        d.innerHTML = `
            <div class="fin-drawer-head">
                <span class="fin-avatar big" style="background:${hue(r.id)}">${initials(r.name)}</span>
                <div><h3>${esc(r.name)}</h3><p>${esc(r.className)} · <span class="fin-status fin-${r.status.toLowerCase()}">${r.status}</span></p></div>
                <button class="fin-icon" onclick="UI.finCloseDrawer()">✕</button>
            </div>
            <div class="fin-drawer-body">
                ${breakdownHTML(r)}
                ${canMoney() ? `
                <h4 class="fin-sub">Record a part-payment</h4>
                <div class="form-group"><label>Amount paid now (GHS)</label>
                    <input type="number" id="fin-pay-amount" class="form-input" min="0" step="0.01" placeholder="0.00"></div>
                <div class="form-group"><label>Payment method</label>
                    <select id="fin-pay-method" class="form-select"><option>Cash</option><option>MoMo</option><option>Bank</option></select></div>
                <div class="form-group"><label>Note (optional)</label>
                    <input type="text" id="fin-pay-note" class="form-input" placeholder="e.g. part payment by parent"></div>
                <button class="btn btn-primary fin-drawer-cta" onclick="UI.finRecordPayment('${r.id}')">💾 Record & Issue Receipt</button>` : `<p class="fin-note">View-only: recording payments is reserved for the cashier and admin.</p>`}
                ${historyHTML(r.id)}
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

    function buildReceipt(r, allocated, total, method, note) {
        const now = new Date();
        const id = 'RCT-' + now.getTime().toString().slice(-6);
        const date = dstr(now), time = now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
        const officer = UI.currentSession ? UI.currentSession.username : 'Unknown';
        const lines = allocated.map(a => `${a.name}: GHS ${(a.amount / 100).toFixed(2)}`);
        const text = `MOUNT ZION ROYAL COMPLEX\nOfficial Fee Receipt ${id}\nDate: ${date} ${time}\nStudent: ${r.name}\nClass: ${r.className}\nMethod: ${method}\n${lines.join('\n')}\nTOTAL PAID: GHS ${(total / 100).toFixed(2)}\nRemaining balance: GHS ${(r.balance / 100).toFixed(2)}\nReceived by: ${officer}\nThank you.`;
        const html = `
        <div id="fin-receipt-content" style="background:#fff;padding:2rem;border-radius:16px;max-width:480px;width:92%;font-family:'Segoe UI',sans-serif;color:#111;">
            <div style="text-align:center;border-bottom:2px solid var(--color-primary,#0f172a);padding-bottom:1rem;margin-bottom:1.2rem;">
                <img src="images/Mount-Zion-Royal-Complex-Crest.png" alt="Logo" style="width:56px;height:56px;object-fit:contain;margin-bottom:.4rem;">
                <h2 style="margin:0;color:var(--color-primary,#0f172a);font-size:1.3rem;">MOUNT ZION ROYAL COMPLEX</h2>
                <p style="margin:4px 0 0;color:#6b7280;font-size:.85rem;">Official Fee Receipt</p>
            </div>
            <div style="display:flex;justify-content:space-between;font-size:.85rem;margin-bottom:1rem;"><span><strong>Receipt #:</strong> ${id}</span><span><strong>Date:</strong> ${date} ${time}</span></div>
            <div style="background:#f8fafc;padding:.9rem;border-radius:10px;margin-bottom:1rem;font-size:.9rem;">
                <div><strong>Student:</strong> ${esc(r.name)}</div><div><strong>Class:</strong> ${esc(r.className)}</div><div><strong>Method:</strong> ${esc(method)}</div>
                ${note ? `<div><strong>Note:</strong> ${esc(note)}</div>` : ''}
            </div>
            <ul style="list-style:none;padding:0;margin:0 0 1rem;">
                ${allocated.map(a => `<li style="display:flex;justify-content:space-between;padding:.45rem 0;border-bottom:1px dashed #e5e7eb;font-size:.9rem;"><span>${esc(a.name)}</span><strong>GHS ${(a.amount / 100).toFixed(2)}</strong></li>`).join('')}
            </ul>
            <div style="background:var(--color-primary,#0f172a);color:#fff;padding:.9rem;border-radius:10px;text-align:center;margin-bottom:.8rem;">
                <div style="font-size:.8rem;opacity:.9;">Total Paid Now</div><div style="font-size:1.4rem;font-weight:800;">GHS ${(total / 100).toFixed(2)}</div>
            </div>
            <div style="text-align:center;font-size:.85rem;color:#6b7280;">Remaining balance: <strong style="color:#dc2626;">GHS ${(r.balance / 100).toFixed(2)}</strong></div>
            <div style="text-align:center;font-size:.8rem;color:#6b7280;border-top:1px solid #e5e7eb;margin-top:.9rem;padding-top:.8rem;">Received by: <strong>${esc(officer)}</strong><br>Computer-generated receipt.</div>
        </div>`;
        return { id, html, text };
    }

    function openReceipt(rec) {
        S.receipt = rec;
        let m = document.getElementById('fin-receipt-modal');
        if (!m) {
            m = document.createElement('div');
            m.id = 'fin-receipt-modal';
            m.style.cssText = 'display:none;position:fixed;inset:0;background:rgba(15,23,42,.6);z-index:12000;justify-content:center;align-items:center;padding:1rem;';
            document.body.appendChild(m);
        }
        m.innerHTML = `<div style="max-height:92vh;overflow-y:auto;border-radius:18px;">${rec.html}
            <div style="display:flex;gap:.6rem;flex-wrap:wrap;justify-content:center;padding:1rem;background:#fff;border-radius:0 0 16px 16px;max-width:480px;width:92%;margin:0 auto;">
                <button class="btn btn-primary" onclick="UI.finShareReceipt()">📤 Share</button>
                <button class="btn btn-accent" onclick="UI.finPrintReceipt()">🖨️ Print</button>
                <button class="btn fin-view-btn" onclick="UI.finDownloadReceipt()">⬇️ PDF</button>
                <button class="btn fin-view-btn" onclick="UI.finCloseReceipt()">Close</button>
            </div></div>`;
        m.style.display = 'flex';
    }

    function restrictSettings() {
        const scr = document.getElementById('admin-settings-screen');
        if (!scr) return;
        const admin = role() === 'admin';
        scr.querySelectorAll('.settings-container').forEach(c => {
            c.style.display = (admin || c.querySelector('#reports-list-container')) ? '' : 'none';
        });
        const pin = document.getElementById('finance-pin-card');
        if (pin) pin.style.display = admin ? '' : 'none';
        const sub = scr.querySelector('.portal-title p');
        if (sub) sub.textContent = admin ? 'Manage Fees, Staff & Reports' : 'Saved Daily Reports (view only)';
    }

    function showFinance() {
        ['dashboard-screen', 'school-fees-screen', 'assessment-screen', 'toiletries-screen', 'class-portal-screen', 'admin-settings-screen', 'finance-screen'].forEach(id => {
            const el = document.getElementById(id); if (el) el.style.display = 'none';
        });
        const scr = ensureScreen();
        scr.style.display = 'block';
        UI.currentScreen = 'finance-screen';
        renderTabs();
        UI.switchFinanceTab(S.tab);
        if (UI.paintSyncBadges) UI.paintSyncBadges();
    }

    const origNavModule = UI.navigateToModule.bind(UI);
    UI.navigateToModule = function (m) {
        if (m === 'finance' || m === 'school-fees') { UI.openFinance(); return; }
        origNavModule(m);
    };
    const origOpenSettings = UI.openAdminSettings.bind(UI);
    UI.openAdminSettings = function () { origOpenSettings(); restrictSettings(); };
    const origNavigateTo = UI.navigateTo.bind(UI);
    UI.navigateTo = function (id, push) { origNavigateTo(id, push); if (id === 'admin-settings-screen') restrictSettings(); };
    const origRemote = UI.onRemoteUpdate ? UI.onRemoteUpdate.bind(UI) : null;
    UI.onRemoteUpdate = function (key) {
        if (origRemote) origRemote(key);
        if (UI.currentScreen === 'finance-screen') { render(); if (S.tab === 'setup') renderSetup(); if (S.tab === 'ledger') renderLedger(); if (S.tab === 'reports') renderReports(); }
        if (UI.currentScreen === 'admin-settings-screen') restrictSettings();
    };

    Object.assign(UI, {
        renderFinanceDashboard: render,
        openFinance() {
            if (role() === 'admin' || role() === 'cashier' || sessionStorage.getItem('fin_unlocked') === '1') { showFinance(); return; }
            let m = document.getElementById('finance-gate-modal');
            if (!m) {
                m = document.createElement('div');
                m.id = 'finance-gate-modal';
                m.style.cssText = 'display:none;position:fixed;inset:0;background:rgba(15,23,42,.65);z-index:12000;justify-content:center;align-items:center;padding:1rem;';
                m.innerHTML = `<div style="background:#fff;border-radius:18px;padding:1.6rem;max-width:400px;width:100%;box-shadow:0 20px 50px rgba(15,23,42,.3);">
                    <h3 style="margin:0 0 .4rem;color:var(--color-primary,#0f172a);">🔒 Finance is restricted</h3>
                    <p style="margin:0 0 1rem;font-size:.88rem;color:#6b7280;">Teachers must enter the Finance password (cashier or admin password, or the Finance PIN set by the Admin) to view money records.</p>
                    <input type="password" id="finance-gate-input" class="form-input" placeholder="Finance password" style="margin-bottom:.6rem;">
                    <p id="finance-gate-error" style="display:none;color:#dc2626;font-size:.82rem;margin:0 0 .6rem;">Incorrect password.</p>
                    <div style="display:flex;gap:.6rem;">
                        <button class="btn fin-view-btn" style="flex:1;" onclick="UI.finGateCancel()">Cancel</button>
                        <button class="btn btn-primary" style="flex:1;" onclick="UI.finGateSubmit()">Unlock</button>
                    </div></div>`;
                document.body.appendChild(m);
            }
            m.style.display = 'flex';
            const inp = document.getElementById('finance-gate-input');
            if (inp) { inp.value = ''; setTimeout(() => inp.focus(), 50); }
            const err = document.getElementById('finance-gate-error'); if (err) err.style.display = 'none';
        },
        async finGateSubmit() {
            const val = (document.getElementById('finance-gate-input') || {}).value || '';
            const hash = await Auth.hashString(val);
            const pin = Store.get('finance_pin');
            const cashier = Store.get('cashier_user');
            const admin = Store.get('admin_user');
            const ok = (pin && pin.passwordHash === hash) || (cashier && cashier.passwordHash === hash) || (admin && admin.passwordHash === hash);
            const err = document.getElementById('finance-gate-error');
            if (!ok) { if (err) err.style.display = 'block'; return; }
            sessionStorage.setItem('fin_unlocked', '1');
            const m = document.getElementById('finance-gate-modal'); if (m) m.style.display = 'none';
            showFinance();
            UI.toast('Finance unlocked for this session', 'success');
        },
        finGateCancel() { const m = document.getElementById('finance-gate-modal'); if (m) m.style.display = 'none'; },
        async saveFinancePin() {
            const a = (document.getElementById('finance-pin-input') || {}).value || '';
            const b = (document.getElementById('finance-pin-confirm') || {}).value || '';
            if (!a || a.length < 4) return alert('PIN must be at least 4 characters.');
            if (a !== b) return alert('PINs do not match.');
            Store.set('finance_pin', { passwordHash: await Auth.hashString(a), updatedAt: Date.now() });
            document.getElementById('finance-pin-input').value = '';
            document.getElementById('finance-pin-confirm').value = '';
            UI.toast('Finance PIN saved & synced', 'success');
        },
        switchFinanceTab(tab) {
            S.tab = tab;
            renderTabs();
            ['dashboard', 'setup', 'payment', 'ledger', 'reports'].forEach(t => {
                const el = document.getElementById('finance-' + t + '-view');
                if (el) el.style.display = t === tab ? 'block' : 'none';
            });
            if (tab === 'dashboard') render();
            if (tab === 'setup') renderSetup();
            if (tab === 'payment') renderPayment();
            if (tab === 'ledger') renderLedger();
            if (tab === 'reports') renderReports();
        },
        switchSchoolFeesTab(tab) { UI.switchFinanceTab(tab === 'setup' && role() !== 'admin' ? 'dashboard' : tab); },
        finSet(k, v) { S[k] = v; S.page = 1; render(); },
        finSort(k) { if (S.sortKey === k) S.sortDir *= -1; else { S.sortKey = k; S.sortDir = 1; } render(); },
        finPage(n) { S.page = Math.max(1, n); render(); },
        finToggle(id, on) { on ? S.selected.add(id) : S.selected.delete(id); render(); },
        finToggleAll(on) { filtered().slice((S.page - 1) * S.pageSize, S.page * S.pageSize).forEach(r => on ? S.selected.add(r.id) : S.selected.delete(r.id)); render(); },
        finClearSel() { S.selected.clear(); render(); },
        finOpenDrawer(id) { S.drawerId = id; paintDrawer(); },
        finCloseDrawer() { S.drawerId = null; paintDrawer(); },
        finSetupClass(cid) { S.setupClass = cid; renderSetup(); },
        finPayClass(cid) { S.payClass = cid; renderPayment(); },
        finLedgerClass(cid) { S.ledgerClass = cid; renderLedger(); },
        finRepClass(cid) { S.repClass = cid; renderReports(); },
        finSaveClassFees() {
            const cid = S.setupClass; if (!cid) return;
            document.querySelectorAll('.fin-setup-input').forEach(inp => {
                const v = parseFloat(inp.value);
                if (!isNaN(v) && v >= 0) setClassFee(cid, inp.dataset.type, Math.round(v * 100));
            });
            UI.toast('Class fees saved on every device', 'success');
            renderSetup(); render();
        },
        finCopyFees() {
            const from = (document.getElementById('fin-copy-from') || {}).value;
            const cid = S.setupClass;
            if (!from || !cid) return alert('Choose a class to copy from.');
            feeTypes().forEach(t => setClassFee(cid, t.id, feeAmountFor(from, t.id)));
            UI.toast('Amounts copied to this class', 'success');
            renderSetup(); render();
        },
        finRecordPayment(id) {
            const r = rows().find(x => x.id === id); if (!r) return;
            const amount = Math.round(parseFloat((document.getElementById('fin-pay-amount') || {}).value || '0') * 100);
            if (!amount || amount <= 0) return alert('Enter an amount greater than 0.');
            const method = (document.getElementById('fin-pay-method') || {}).value || 'Cash';
            const note = ((document.getElementById('fin-pay-note') || {}).value || '').trim();
            let remaining = amount; const allocated = [];
            const pays = payments();
            const now = new Date();
            r.per.forEach(p => {
                if (remaining <= 0 || p.balance <= 0) return;
                const take = Math.min(remaining, p.balance);
                pays.push({
                    id: 'pay_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8),
                    studentId: id, feeId: p.id, amount: take,
                    date: dstr(now), time: now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }),
                    method, note, officer: UI.currentSession ? UI.currentSession.username : 'Unknown'
                });
                allocated.push({ name: p.name, amount: take });
                remaining -= take;
            });
            if (!allocated.length) return alert('This student has no outstanding balance.');
            if (remaining > 0) alert('Note: GHS ' + (remaining / 100).toFixed(2) + ' exceeds the outstanding balance and was not recorded.');
            Store.set('student_fee_payments', pays);
            const paidTotal = amount - remaining;
            const after = rows().find(x => x.id === id);
            openReceipt(buildReceipt(after || r, allocated, paidTotal, method, note));
            paintDrawer(); render();
            UI.toast('Part-payment recorded — receipt ready', 'success');
        },
        finShareReceipt() {
            if (!S.receipt) return;
            const text = S.receipt.text;
            if (navigator.share) { navigator.share({ title: 'Fee Receipt', text }).catch(() => {}); return; }
            window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank', 'noopener');
        },
        finPrintReceipt() {
            if (!S.receipt) return;
            const w = window.open('', '_blank', 'width=520,height=720');
            if (!w) return alert('Allow pop-ups to print the receipt.');
            w.document.write('<html><head><title>Receipt</title></head><body style="margin:0;display:flex;justify-content:center;">' + S.receipt.html + '</body></html>');
            w.document.close();
            setTimeout(() => { w.focus(); w.print(); }, 350);
        },
        finDownloadReceipt() {
            const el = document.getElementById('fin-receipt-content');
            if (el && window.generateSecurePDF) generateSecurePDF(el, 'Fee_Receipt_' + (S.receipt ? S.receipt.id : 'copy') + '.pdf');
        },
        finCloseReceipt() { const m = document.getElementById('fin-receipt-modal'); if (m) m.style.display = 'none'; },
        finDelete(id) {
            const r = rows().find(x => x.id === id); if (!r) return;
            const pays = payments();
            const removed = pays.filter(p => p.studentId === id);
            if (!removed.length) { UI.toast('No payments to delete for ' + r.name, 'info'); return; }
            Store.set('student_fee_payments', pays.filter(p => p.studentId !== id));
            S.undo = { label: 'Deleted ' + removed.length + ' payment(s) for ' + r.name, apply: () => Store.set('student_fee_payments', (Store.get('student_fee_payments') || []).concat(removed)) };
            S.selected.delete(id); render(); paintDrawer();
        },
        finBulkDelete() {
            const ids = [...S.selected];
            const pays = payments();
            const removed = pays.filter(p => ids.includes(p.studentId));
            Store.set('student_fee_payments', pays.filter(p => !ids.includes(p.studentId)));
            S.undo = { label: 'Deleted ' + removed.length + ' payment(s)', apply: () => Store.set('student_fee_payments', (Store.get('student_fee_payments') || []).concat(removed)) };
            S.selected.clear(); render();
        },
        finUndo() { if (S.undo) { S.undo.apply(); S.undo = null; render(); paintDrawer(); UI.toast('Restored', 'success'); } },
        finExport() {
            const r = filtered().filter(x => !S.selected.size || S.selected.has(x.id));
            const types = feeTypes();
            const csv = ['Student,Class,' + types.map(t => t.name).join(',') + ',Paid,Balance,Status']
                .concat(r.map(x => `"${x.name}","${x.className}",` + x.per.map(p => (p.expected / 100).toFixed(2)).join(',') + `,${(x.paidWin / 100).toFixed(2)},${(x.balance / 100).toFixed(2)},${x.status}`)).join('\n');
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
            const name = prompt('Name this view:'); if (!name) return;
            const views = Store.get('finance_views') || [];
            views.push({ id: 'fv_' + Date.now(), name, filters: { search: S.search, classId: S.classId, status: S.status, range: S.range, period: S.period } });
            Store.set('finance_views', views);
            UI.toast('View saved & synced', 'success'); render();
        }
    });
})();