// js/finance.js — Finance: class fee list, payment drawer, receipts, per-class fee setup, trends.
// Uses the existing design system, sidebar, header, Store/Sync and role rules. No redesign.
console.log("✅ finance.js loaded successfully!");

(function () {
    if (!window.UI) return;

    const S = {
        tab: 'classlist',
        year: '', term: 1, classId: '', search: '',
        drawerId: null, receipt: null, undo: null,
        setupClass: '', editClass: '', editRows: [],
        period: 'daily'
    };
    UI.fin = S;

    const esc = window.esc || (s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'));
    const money = p => 'GH₵ ' + (p / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const dstr = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const payTime = p => new Date(p.date + 'T' + (p.time || '00:00')).getTime();
    const classes = () => Store.get('classes') || [];
    const payments = () => Store.get('student_fee_payments') || [];
    const role = () => (UI.currentSession && UI.currentSession.role) || 'cashier';
    const canRecord = () => role() === 'admin' || role() === 'cashier';
    const hue = id => { let h = 0; for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return 'var(--fin-av' + (h % 6 + 1) + ')'; };
    const initials = n => String(n).trim().split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase();

    const SCHOOL = {
        name: 'MOUNT ZION ROYAL COMPLEX',
        address: 'P.O. Box 128, Kasoa, Central Region, Ghana',
        phone: '+233 24 000 0000',
        logo: 'images/Mount-Zion-Royal-Complex-Crest.png'
    };

    function finLabel(name) {
        return String(name)
            .replace(/^Creche$/i, 'Preschool 1')
            .replace(/^Nursery 1$/i, 'Preschool 2')
            .replace(/^Nursery 2$/i, 'Preschool 3')
            .replace(/^Basic /i, 'Primary ');
    }
    function groupOf(name) {
        const d = getDepartment(name);
        if (d === 'Pre-School') return 'Preschool';
        if (d === 'JHS') return 'JHS';
        if (d === 'Lower Primary' || d === 'Upper Primary') return 'Primary';
        return 'Other';
    }
    function termOf(dateStr) {
        const d = new Date(dateStr + 'T00:00');
        const m = d.getMonth(), y = d.getFullYear();
        if (m >= 8) return { term: 1, year: y + '/' + (y + 1) };
        if (m <= 3) return { term: 2, year: (y - 1) + '/' + y };
        return { term: 3, year: (y - 1) + '/' + y };
    }
    function currentAcademic() { return termOf(dstr(new Date())); }

    function ensureDefaults() {
        const cur = currentAcademic();
        if (!S.year) S.year = cur.year;
        if (!S.term) S.term = cur.term;
        if (!S.classId) {
            const withStudents = classes().find(c => (c.students || []).length);
            S.classId = (withStudents || classes()[0] || {}).id || '';
        }
    }

    function ensureStudentIds() {
        const list = classes();
        let seq = Store.get('sid_seq') || 0;
        let changed = false;
        const yr = String(new Date().getFullYear()).slice(2);
        list.forEach(c => (c.students || []).forEach(s => {
            if (!s.sid) { seq++; s.sid = `MZRC-${yr}-${String(seq).padStart(3, '0')}`; changed = true; }
        }));
        if (changed) { Store.set('sid_seq', seq); Store.set('classes', list); }
    }

    function itemMap() { return Store.get('class_fee_items') || {}; }
    function getItems(cid) { return itemMap()[cid] || []; }
    function setItems(cid, rows) { const m = itemMap(); m[cid] = rows; Store.set('class_fee_items', m); }
    function ensureItems() {
        if (Store.get('class_fee_items')) return;
        const m = {};
        classes().forEach(c => {
            const g = groupOf(c.name);
            const base = g === 'JHS' ? [70000, 32000, 28000, 18000, 12000]
                : g === 'Primary' ? [60000, 30000, 25000, 15000, 10000]
                : g === 'Preschool' ? [45000, 26000, 20000, 12000, 8000]
                : [50000, 28000, 22000, 14000, 9000];
            m[c.id] = ['Tuition', 'Feeding', 'Transport', 'Books & Levies', 'Other']
                .map((n, i) => ({ id: 'cfi_' + c.id + '_' + i, name: n, amount: base[i] }));
        });
        Store.set('class_fee_items', m);
    }

    function scopedPayments(studentId) {
        return payments().filter(p => {
            if (p.studentId !== studentId) return false;
            const t = p.term && p.year ? { term: p.term, year: p.year } : termOf(p.date);
            return t.term === S.term && t.year === S.year;
        }).sort((a, b) => payTime(a) - payTime(b));
    }
    function rowFor(cls, stu) {
        const items = getItems(cls.id);
        const pays = scopedPayments(stu.id);
        const expected = items.reduce((s, i) => s + i.amount, 0);
        const paid = pays.reduce((s, p) => s + p.amount, 0);
        const balance = expected - paid;
        const status = expected === 0 ? 'Unpaid' : paid === 0 ? 'Unpaid' : balance === 0 ? 'Paid' : balance < 0 ? 'Overpaid' : 'Partial';
        return { id: stu.id, sid: stu.sid || '—', name: stu.name, gender: stu.gender, classId: cls.id, className: finLabel(cls.name), items, pays, expected, paid, balance, status };
    }
    function rowsFor(classId) {
        const cls = classes().find(c => c.id === classId);
        if (!cls) return [];
        let rows = (cls.students || []).map(s => rowFor(cls, s));
        if (S.search) {
            const q = S.search.toLowerCase();
            rows = rows.filter(r => r.name.toLowerCase().includes(q) || r.sid.toLowerCase().includes(q));
        }
        return rows.sort((a, b) => a.name.localeCompare(b.name));
    }
    function statsFor(classId) {
        const rows = rowsFor(classId);
        const expected = rows.reduce((s, r) => s + r.expected, 0);
        const paid = rows.reduce((s, r) => s + r.paid, 0);
        const fully = rows.filter(r => r.expected > 0 && r.balance === 0).length;
        return { expected, paid, outstanding: expected - paid, fully, count: rows.length };
    }

    function ensureChrome() {
        if (!document.getElementById('finance-drawer-overlay')) {
            const o = document.createElement('div');
            o.id = 'finance-drawer-overlay';
            o.onclick = () => UI.finCloseDrawer();
            document.body.appendChild(o);
        }
        if (!document.getElementById('finance-drawer')) {
            const d = document.createElement('aside');
            d.id = 'finance-drawer';
            d.setAttribute('aria-label', 'Student fee details');
            document.body.appendChild(d);
        }
        if (!document.getElementById('fin-receipt-modal')) {
            const m = document.createElement('div');
            m.id = 'fin-receipt-modal';
            m.style.cssText = 'display:none;position:fixed;inset:0;background:rgba(15,23,42,.62);z-index:12500;justify-content:center;align-items:flex-start;padding:1.2rem;overflow-y:auto;';
            document.body.appendChild(m);
        }
        if (!document.getElementById('finance-undo')) {
            const u = document.createElement('div');
            u.id = 'finance-undo';
            u.setAttribute('role', 'status');
            document.body.appendChild(u);
        }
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
                            <p class="text-muted">Manage student fees and payments</p>
                            <span class="sync-badge is-off"><span class="sync-dot"></span> Offline — saved on this device</span>
                        </div>
                    </div>
                </div>
                <div id="finance-tab-bar" style="display:flex;gap:.5rem;margin-bottom:1.2rem;border-bottom:2px solid var(--color-border);padding-bottom:.5rem;overflow-x:auto;"></div>
                <div id="finance-classlist-view"></div>
                <div id="finance-setup-view" style="display:none;"></div>
                <div id="finance-trends-view" style="display:none;"></div>`;
        }
        return scr;
    }
    function renderTabs() {
        const bar = document.getElementById('finance-tab-bar');
        if (!bar) return;
        const tabs = [['classlist', '📋 Class List']];
        if (role() === 'admin') tabs.push(['setup', '💰 Fee Setup']);
        tabs.push(['trends', '📈 Trends']);
        if (!tabs.some(t => t[0] === S.tab)) S.tab = 'classlist';
        bar.innerHTML = tabs.map(t => `<button class="tab-btn ${S.tab === t[0] ? 'active' : ''}" onclick="UI.switchFinanceTab('${t[0]}')">${t[1]}</button>`).join('');
    }

    function yearOptions() {
        const y = new Date().getFullYear();
        return [`${y - 1}/${y}`, `${y}/${y + 1}`, `${y + 1}/${y + 2}`];
    }
    function classOptions() {
        const groups = {};
        classes().forEach(c => { (groups[groupOf(c.name)] = groups[groupOf(c.name)] || []).push(c); });
        return ['Preschool', 'KG', 'Primary', 'JHS', 'Other'].filter(g => groups[g]).map(g =>
            `<optgroup label="${g}">${groups[g].map(c => `<option value="${c.id}" ${S.classId === c.id ? 'selected' : ''}>${esc(finLabel(c.name))}</option>`).join('')}</optgroup>`).join('');
    }

    function renderMain() {
        ensureDefaults(); ensureStudentIds(); ensureItems();
        const host = document.getElementById('finance-classlist-view');
        if (!host) return;
        const st = statsFor(S.classId);
        const rows = rowsFor(S.classId);
        const active = document.activeElement;
        const restoreId = active && active.id && host.contains(active) ? active.id : null;
        const selStart = active && typeof active.selectionStart === 'number' ? active.selectionStart : null;

        host.innerHTML = `
        <div class="fin-filterbar">
            <div class="fin-filter">
                <label>Academic Year</label>
                <select id="fin-year" class="form-select" onchange="UI.finSet('year', this.value)">
                    ${yearOptions().map(y => `<option ${S.year === y ? 'selected' : ''}>${y}</option>`).join('')}
                </select>
            </div>
            <div class="fin-filter">
                <label>Term</label>
                <select id="fin-term" class="form-select" onchange="UI.finSet('term', parseInt(this.value,10))">
                    <option value="1" ${S.term === 1 ? 'selected' : ''}>Term 1 (Sep–Dec)</option>
                    <option value="2" ${S.term === 2 ? 'selected' : ''}>Term 2 (Jan–Apr)</option>
                    <option value="3" ${S.term === 3 ? 'selected' : ''}>Term 3 (May–Aug)</option>
                </select>
            </div>
            <div class="fin-filter">
                <label>Class</label>
                <select id="fin-class" class="form-select" onchange="UI.finSet('classId', this.value)">${classOptions()}</select>
            </div>
            <div class="fin-filter fin-filter-search">
                <label>Search student</label>
                <input id="fin-search" class="form-input" placeholder="🔍 Name or Student ID…" value="${esc(S.search)}" oninput="UI.finSet('search', this.value)">
            </div>
            <div class="fin-filter fin-filter-actions">
                <label>&nbsp;</label>
                <button class="btn fin-view-btn" onclick="UI.finSeedDemo()">🧪 Sample data</button>
            </div>
        </div>

        <div class="stats-grid fin-stats4">
            <div class="stat-card"><p class="stat-label">Total Fees Expected</p><h3 class="stat-value">${money(st.expected)}</h3></div>
            <div class="stat-card highlight"><p class="stat-label">Total Collected</p><h3 class="stat-value">${money(st.paid)}</h3></div>
            <div class="stat-card"><p class="stat-label">Outstanding Balance</p><h3 class="stat-value" style="color:${st.outstanding > 0 ? 'var(--color-danger)' : 'var(--fin-success)'}">${money(st.outstanding)}</h3></div>
            <div class="stat-card"><p class="stat-label">Fully Paid Students</p><h3 class="stat-value">${st.fully}/${st.count}</h3></div>
        </div>

        <div class="fin-card fin-list-card">
            <div class="fin-list-head">
                <h3>${esc(finLabel((classes().find(c => c.id === S.classId) || {}).name || 'Class'))} — Term ${S.term}, ${S.year}</h3>
                <span class="fin-count">${rows.length} student${rows.length === 1 ? '' : 's'}</span>
            </div>
            <div class="fin-table-wrap">
                <table class="fin-table fin-feetable">
                    <thead><tr>
                        <th>Student</th><th>Student ID</th><th>Total Fees</th><th>Amount Paid</th><th>Balance</th><th>Status</th><th>Action</th>
                    </tr></thead>
                    <tbody>
                    ${rows.length ? rows.map(r => `
                        <tr class="fin-row-click" onclick="UI.finOpenDrawer('${r.id}')">
                            <td data-label="Student">
                                <button class="fin-stu" onclick="event.stopPropagation();UI.finOpenDrawer('${r.id}')">
                                    <span class="fin-avatar" style="background:${hue(r.id)}">${initials(r.name)}</span>
                                    <span class="fin-stu-txt"><strong class="fin-name-link">${esc(r.name)}</strong><small>${r.gender === 'girl' ? '👧' : '👦'}</small></span>
                                </button>
                            </td>
                            <td data-label="Student ID" class="fin-sid">${esc(r.sid)}</td>
                            <td data-label="Total Fees">${money(r.expected)}</td>
                            <td data-label="Amount Paid" class="fin-amt">${money(r.paid)}</td>
                            <td data-label="Balance" class="fin-bal" style="color:${r.balance > 0 ? 'var(--color-danger)' : r.balance < 0 ? 'var(--fin-violet)' : 'var(--fin-success)'}">${money(r.balance)}</td>
                            <td data-label="Status"><span class="fin-status fin-st-${r.status.toLowerCase()}">${r.status}</span></td>
                            <td data-label="Action"><button class="btn fin-view-btn" onclick="event.stopPropagation();UI.finOpenDrawer('${r.id}')">${canRecord() ? 'View / Pay' : 'View'}</button></td>
                        </tr>`).join('') : `<tr><td colspan="7" class="fin-empty">No students match this view. Add students in the Feeding Fee class portal, or load sample data to test.</td></tr>`}
                    </tbody>
                    ${rows.length ? `<tfoot><tr>
                        <td data-label="Total"><strong>Class Total</strong></td><td></td>
                        <td data-label="Total Fees"><strong>${money(rows.reduce((s, r) => s + r.expected, 0))}</strong></td>
                        <td data-label="Amount Paid"><strong>${money(rows.reduce((s, r) => s + r.paid, 0))}</strong></td>
                        <td data-label="Balance"><strong>${money(rows.reduce((s, r) => s + r.balance, 0))}</strong></td>
                        <td colspan="2"></td>
                    </tr></tfoot>` : ''}
                </table>
            </div>
        </div>`;
        if (restoreId) {
            const el = document.getElementById(restoreId);
            if (el) { el.focus(); if (el.setSelectionRange && selStart !== null) { try { el.setSelectionRange(selStart, selStart); } catch (e) {} } }
        }
        if (UI.paintSyncBadges) UI.paintSyncBadges();
    }

    function breakdownHTML(r) {
        if (!r.items.length) return '<p class="fin-empty">No fee breakdown set for this class yet.</p>';
        return r.items.map(it => {
            const paid = r.pays.reduce((s, p) => s + ((p.alloc || []).find(a => a.itemId === it.id) || { amount: 0 }).amount, 0);
            return `<div class="fin-break"><div class="fin-break-top"><span>${esc(it.name)}</span><strong>${money(it.amount)}</strong></div>
                <div class="fin-break-bar"><i style="width:${it.amount ? Math.min(100, Math.round(paid / it.amount * 100)) : 0}%"></i></div></div>`;
        }).join('');
    }
    function historyHTML(r) {
        if (!r.pays.length) return '<p class="fin-empty">No payments recorded for this term yet.</p>';
        return r.pays.slice().reverse().map(p => `
            <div class="fin-hist">
                <span>📅 ${p.date}</span>
                <strong>${money(p.amount)}</strong>
                <em>${esc(p.method || 'Cash')}</em>
                <span class="fin-hist-rcp">${esc(p.receiptNo || '—')}</span>
                <span class="fin-hist-by">${esc(p.officer || '—')}</span>
                <button class="fin-icon" title="View receipt" onclick="UI.finViewReceipt('${p.id}')">🧾</button>
                ${canRecord() ? `<button class="fin-icon danger" title="Delete payment" onclick="UI.finDeletePayment('${p.id}')">🗑️</button>` : ''}
            </div>`).join('');
    }

    function paintDrawer() {
        const d = document.getElementById('finance-drawer');
        const o = document.getElementById('finance-drawer-overlay');
        if (!d || !o) return;
        if (!S.drawerId) { d.classList.remove('open'); o.classList.remove('show'); return; }
        const cls = classes().find(c => (c.students || []).some(s => s.id === S.drawerId));
        if (!cls) { S.drawerId = null; d.classList.remove('open'); o.classList.remove('show'); return; }
        const stu = cls.students.find(s => s.id === S.drawerId);
        const r = rowFor(cls, stu);
        const balColor = r.balance > 0 ? 'var(--color-danger)' : r.balance < 0 ? 'var(--fin-violet)' : 'var(--fin-success)';
        d.innerHTML = `
            <div class="fin-drawer-head">
                <span class="fin-avatar big" style="background:${hue(r.id)}">${initials(r.name)}</span>
                <div class="fin-drawer-id">
                    <h3>${esc(r.name)}</h3>
                    <p>${esc(r.sid)} · ${esc(r.className)} · Term ${S.term}, ${S.year}</p>
                    <span class="fin-status fin-st-${r.status.toLowerCase()}">${r.status}</span>
                </div>
                <button class="fin-icon" onclick="UI.finCloseDrawer()">✕</button>
            </div>
            <div class="fin-drawer-body">
                <div class="fin-summary">
                    <div class="fin-summary-row"><span>Total Fees to Pay</span><strong>${money(r.expected)}</strong></div>
                    <div class="fin-summary-row"><span>Amount Already Paid</span><strong>${money(r.paid)}</strong></div>
                    <div class="fin-summary-bal" style="color:${balColor}">
                        <span>Outstanding Balance</span>
                        <strong>${money(r.balance)}</strong>
                    </div>
                </div>
                <h4 class="fin-sub">Fee breakdown</h4>
                ${breakdownHTML(r)}
                ${canRecord() ? `
                <h4 class="fin-sub">Record new payment</h4>
                <div class="form-group">
                    <label>Amount Paid Now *</label>
                    <div class="fin-amount-wrap">
                        <span class="fin-amount-prefix">GH₵</span>
                        <input type="number" id="fin-pay-amount" class="form-input fin-amount-input" min="0" step="0.01" placeholder="0.00" oninput="UI.finLiveBalance()">
                    </div>
                    <p id="fin-newbal" class="fin-newbal">New Balance after this payment: ${money(r.balance)}</p>
                    <p id="fin-overwarn" class="fin-overwarn" style="display:none;"></p>
                </div>
                <div class="form-group">
                    <label>Payment Method *</label>
                    <select id="fin-pay-method" class="form-select" onchange="UI.finMethodChange()">
                        <option>Cash</option><option>Mobile Money</option><option>Bank Transfer</option><option>Cheque</option>
                    </select>
                </div>
                <div id="fin-momo-wrap" style="display:none;">
                    <div class="form-group"><label>MoMo Number *</label><input id="fin-momo-num" class="form-input" placeholder="e.g. 024 123 4567"></div>
                    <div class="form-group"><label>Transaction ID *</label><input id="fin-momo-txn" class="form-input" placeholder="e.g. MP260101.1234.A12345"></div>
                </div>
                <div id="fin-ref-wrap" style="display:none;">
                    <div class="form-group"><label>Reference / Cheque Number *</label><input id="fin-ref" class="form-input" placeholder="e.g. CHQ-000123"></div>
                </div>
                <div class="fin-form-grid">
                    <div class="form-group"><label>Date Paid</label><input type="date" id="fin-pay-date" class="form-input" value="${dstr(new Date())}"></div>
                    <div class="form-group"><label>Received By</label><input id="fin-pay-by" class="form-input" value="${esc((UI.currentSession || {}).username || '')}"></div>
                </div>
                <div class="form-group"><label>Note (optional)</label><input id="fin-pay-note" class="form-input" placeholder="e.g. part payment by parent"></div>
                <button class="btn btn-primary fin-drawer-cta" onclick="UI.finSubmitPayment()">💾 Record Payment &amp; Generate Receipt</button>
                ` : `<p class="fin-note">View-only: recording payments is reserved for the cashier and admin.</p>`}
                <h4 class="fin-sub">Payment history — Term ${S.term}, ${S.year}</h4>
                ${historyHTML(r)}
            </div>`;
        d.classList.add('open'); o.classList.add('show');
    }

    function currentRow() {
        const cls = classes().find(c => (c.students || []).some(s => s.id === S.drawerId));
        if (!cls) return null;
        return rowFor(cls, cls.students.find(s => s.id === S.drawerId));
    }

    function words(n) {
        const a = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
        const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
        if (n === 0) return 'Zero';
        if (n < 20) return a[n];
        if (n < 100) return b[Math.floor(n / 10)] + (n % 10 ? ' ' + a[n % 10] : '');
        if (n < 1000) return a[Math.floor(n / 100)] + ' Hundred' + (n % 100 ? ' and ' + words(n % 100) : '');
        if (n < 1000000) return words(Math.floor(n / 1000)) + ' Thousand' + (n % 1000 ? ' ' + words(n % 1000) : '');
        return words(Math.floor(n / 1000000)) + ' Million' + (n % 1000000 ? ' ' + words(n % 1000000) : '');
    }
    function amountWords(p) {
        const c = Math.floor(p / 100), pe = p % 100;
        return words(c) + ' Ghana Cedis' + (pe ? ' and ' + words(pe) + ' Pesewas' : '') + ' only';
    }

    function receiptHTML(rec) {
        const balColor = rec.balance > 0 ? '#dc2626' : rec.balance < 0 ? '#7c3aed' : '#059669';
        return `
        <div id="fin-receipt-node" style="background:#ffffff;color:#111827;width:560px;max-width:100%;margin:0 auto;padding:28px 30px;font-family:'Segoe UI',Arial,sans-serif;border:1px solid #e5e7eb;border-radius:10px;box-sizing:border-box;">
            <div style="text-align:center;border-bottom:2px solid #0f172a;padding-bottom:12px;margin-bottom:14px;">
                <img src="${SCHOOL.logo}" alt="logo" style="width:54px;height:54px;object-fit:contain;margin-bottom:6px;">
                <div style="font-size:19px;font-weight:800;letter-spacing:.5px;color:#0f172a;">${SCHOOL.name}</div>
                <div style="font-size:11px;color:#6b7280;">${SCHOOL.address} · Tel: ${SCHOOL.phone}</div>
                <div style="margin-top:8px;font-size:14px;font-weight:800;letter-spacing:2px;color:#0f172a;">OFFICIAL RECEIPT</div>
            </div>
            <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:10px;">
                <span><strong>Receipt No:</strong> ${esc(rec.no)}</span>
                <span><strong>Date:</strong> ${esc(rec.date)} ${esc(rec.time || '')}</span>
            </div>
            <div style="background:#f8fafc;border:1px solid #e5e7eb;border-radius:8px;padding:10px 12px;font-size:12.5px;margin-bottom:12px;">
                <div><strong>Student:</strong> ${esc(rec.name)} <span style="color:#6b7280;">(${esc(rec.sid)})</span></div>
                <div><strong>Class:</strong> ${esc(rec.className)} · <strong>Term:</strong> ${rec.term}, ${esc(rec.year)}</div>
                <div><strong>Payment Method:</strong> ${esc(rec.method)}${rec.ref ? ' · Ref: ' + esc(rec.ref) : ''}</div>
            </div>
            <div style="text-align:center;background:#0f172a;color:#fff;border-radius:8px;padding:12px;margin-bottom:8px;">
                <div style="font-size:11px;opacity:.85;">AMOUNT PAID</div>
                <div style="font-size:26px;font-weight:800;">${money(rec.amount)}</div>
            </div>
            <div style="text-align:center;font-size:11.5px;font-style:italic;color:#374151;margin-bottom:12px;">${esc(amountWords(rec.amount))}</div>
            <table style="width:100%;border-collapse:collapse;font-size:12.5px;margin-bottom:12px;">
                <tr><td style="padding:5px 0;border-bottom:1px dashed #e5e7eb;">Total Fees</td><td style="text-align:right;border-bottom:1px dashed #e5e7eb;"><strong>${money(rec.expected)}</strong></td></tr>
                <tr><td style="padding:5px 0;border-bottom:1px dashed #e5e7eb;">Total Paid So Far</td><td style="text-align:right;border-bottom:1px dashed #e5e7eb;"><strong>${money(rec.paid)}</strong></td></tr>
                <tr><td style="padding:5px 0;">Balance Remaining</td><td style="text-align:right;color:${balColor};font-weight:800;font-size:14px;">${money(rec.balance)}</td></tr>
            </table>
            ${rec.balance === 0 ? `<div style="text-align:center;margin:6px 0 12px;"><span style="display:inline-block;border:3px double #059669;color:#059669;font-weight:800;letter-spacing:2px;padding:6px 18px;border-radius:6px;transform:rotate(-4deg);font-size:15px;">FULLY PAID</span></div>` : ''}
            <div style="display:flex;justify-content:space-between;align-items:flex-end;margin-top:18px;font-size:11.5px;">
                <div>Received by: <strong>${esc(rec.officer)}</strong></div>
                <div style="text-align:center;">
                    <div style="width:170px;border-bottom:1.5px solid #111827;height:26px;"></div>
                    <div>Cashier Signature</div>
                </div>
            </div>
            <div style="text-align:center;margin-top:14px;font-size:11px;color:#6b7280;border-top:1px solid #e5e7eb;padding-top:10px;">
                Thank you for your payment. · Computer-generated receipt, valid without alteration.
            </div>
        </div>`;
    }
    function receiptText(rec) {
        return `${SCHOOL.name}\nOFFICIAL RECEIPT ${rec.no}\nDate: ${rec.date} ${rec.time || ''}\nStudent: ${rec.name} (${rec.sid})\nClass: ${rec.className} · Term ${rec.term}, ${rec.year}\nAmount Paid: ${money(rec.amount)}\n${amountWords(rec.amount)}\nMethod: ${rec.method}\nTotal Fees: ${money(rec.expected)}\nTotal Paid: ${money(rec.paid)}\nBalance: ${money(rec.balance)}\nReceived by: ${rec.officer}\nThank you.`;
    }
    function buildReceipt(p, r, paidAfter) {
        return {
            no: p.receiptNo || ('RCP-' + p.date.slice(0, 4) + '-' + String(p.id).slice(-4).toUpperCase()),
            date: p.date, time: p.time || '', name: r.name, sid: r.sid, className: r.className,
            term: p.term || S.term, year: p.year || S.year, method: p.method || 'Cash',
            ref: p.momoTxn || p.reference || '', amount: p.amount, expected: r.expected,
            paid: paidAfter, balance: r.expected - paidAfter, officer: p.officer || '—',
            paymentId: p.id
        };
    }
    function openReceipt(rec) {
        S.receipt = rec;
        const m = document.getElementById('fin-receipt-modal');
        m.innerHTML = `
            <div style="max-width:600px;width:100%;margin:auto;">
                ${receiptHTML(rec)}
                <div class="fin-receipt-actions">
                    <button class="btn btn-primary" onclick="UI.finPrintReceipt()">🖨️ Print Receipt</button>
                    <button class="btn btn-accent" onclick="UI.finDownloadReceipt()">⬇️ Download PDF</button>
                    <button class="btn fin-view-btn" onclick="UI.finShareReceipt()">📤 Share</button>
                    <button class="btn fin-view-btn" onclick="UI.finCloseReceipt()">Close</button>
                </div>
            </div>`;
        m.style.display = 'flex';
    }

    function printOnlyReceipt(html) {
        const f = document.createElement('iframe');
        f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
        document.body.appendChild(f);
        const d = f.contentWindow.document;
        d.open();
        d.write('<html><head><title>Receipt</title><style>@page{size:A5;margin:8mm;}body{margin:0;background:#fff;}</style></head><body>' + html + '</body></html>');
        d.close();
        setTimeout(() => {
            try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) {}
            setTimeout(() => f.remove(), 1500);
        }, 350);
    }

    // js/finance.js — REPLACE the entire existing paintUndo() function with this:
    function paintUndo() {
        const u = document.getElementById('finance-undo');
        if (!u) return;
        if (S.undoTimer) { clearTimeout(S.undoTimer); S.undoTimer = null; }
        if (!S.undo) { u.classList.remove('show'); u.innerHTML = ''; return; }
        const SECS = 8;
        u.innerHTML = `
            <span class="fin-undo-msg">${esc(S.undo.label)}</span>
            <button class="btn fin-undo-btn" onclick="UI.finUndo()">↩️ Undo</button>
            <button class="fin-undo-close" title="Dismiss" aria-label="Dismiss" onclick="UI.finDismissUndo()">✕</button>
            <i class="fin-undo-bar"></i>`;
        u.classList.add('show');
        const bar = u.querySelector('.fin-undo-bar');
        const arm = () => {
            if (S.undoTimer) { clearTimeout(S.undoTimer); S.undoTimer = null; }
            bar.style.animation = 'none';
            void bar.offsetWidth;
            bar.style.animation = `fin-undo-shrink ${SECS}s linear forwards`;
            S.undoTimer = setTimeout(() => UI.finDismissUndo(), SECS * 1000);
        };
        arm();
        u.onmouseenter = () => {
            if (S.undoTimer) { clearTimeout(S.undoTimer); S.undoTimer = null; }
            bar.style.animationPlayState = 'paused';
        };
        u.onmouseleave = () => { bar.style.animationPlayState = 'running'; arm(); };
    }

    function seedDemo(classId) {
        const cid = classId || S.classId;
        const list = classes();
        const cls = list.find(c => c.id === cid);
        if (!cls) return;
        const names = [
            ['Kwame Mensah', 'boy'], ['Ama Serwaa Boateng', 'girl'], ['Yaw Owusu', 'boy'], ['Efua Ansah', 'girl'],
            ['Kojo Antwi', 'boy'], ['Adjoa Larbi', 'girl'], ['Nii Armah Quartey', 'boy'], ['Dede Nyarko', 'girl'],
            ['Kofi Adjei', 'boy'], ['Abena Owusu', 'girl'], ['Yaw Darko', 'boy'], ['Esi Nyarko', 'girl']
        ];
        ensureItems();
        const items = getItems(cid);
        const total = items.reduce((s, i) => s + i.amount, 0);
        let seq = Store.get('receipt_seq') || 0;
        let sidSeq = Store.get('sid_seq') || 0;
        const yr = String(new Date().getFullYear()).slice(2);
        const pays = payments();
        const now = new Date();
        const mk = (stu, fraction, when, method, officer) => {
            const amount = Math.round(total * fraction);
            seq++;
            const no = `RCP-${now.getFullYear()}-${String(seq).padStart(4, '0')}`;
            let remaining = amount; const alloc = [];
            items.forEach(it => {
                if (remaining <= 0) return;
                const take = Math.min(remaining, it.amount);
                alloc.push({ itemId: it.id, name: it.name, amount: take });
                remaining -= take;
            });
            pays.push({
                id: 'pay_demo_' + stu.id + '_' + seq, studentId: stu.id, amount,
                date: dstr(when), time: '09:' + String(10 + seq % 40).padStart(2, '0'),
                method, note: 'Sample payment', officer, receiptNo: no,
                term: S.term, year: S.year, alloc
            });
        };
        names.forEach((n, i) => {
            sidSeq++;
            const stu = {
                id: 'student_demo_' + cid + '_' + i, sid: `MZRC-${yr}-${String(sidSeq).padStart(3, '0')}`,
                name: n[0], gender: n[1], fee: cls.fee, demo: true
            };
            cls.students = cls.students || [];
            cls.students.push(stu);
            const d1 = new Date(now.getFullYear(), now.getMonth(), Math.max(1, now.getDate() - 20));
            const d2 = new Date(now.getFullYear(), now.getMonth(), Math.max(1, now.getDate() - 6));
            if (i < 4) { mk(stu, 0.5, d1, 'Cash', 'cashier1'); mk(stu, 0.5, d2, 'Mobile Money', 'cashier1'); }
            else if (i < 9) { mk(stu, i === 4 ? 0.4 : 0.25, d1, i % 2 ? 'Mobile Money' : 'Cash', 'cashier1'); if (i === 4) mk(stu, 0.2, d2, 'Bank Transfer', 'admin'); }
        });
        Store.set('receipt_seq', seq);
        Store.set('sid_seq', sidSeq);
        Store.set('classes', list);
        Store.set('student_fee_payments', pays);
        if (UI.reconcileBoardWithClasses) UI.reconcileBoardWithClasses();
        renderMain();
        UI.toast('Sample class loaded — 12 students with mixed payment statuses', 'success');
    }

    function renderSetup() {
        const host = document.getElementById('finance-setup-view');
        if (!host) return;
        if (role() !== 'admin') { host.innerHTML = '<p class="fin-empty">Fee setup is restricted to the Admin.</p>'; return; }
        ensureItems();
        const cid = S.setupClass || S.classId || (classes()[0] || {}).id || '';
        S.setupClass = cid;
        if (S.editClass !== cid) { S.editClass = cid; S.editRows = getItems(cid).map(r => ({ ...r })); }
        host.innerHTML = `
        <div class="fin-card">
            <div class="fin-card-head"><h3>Per-Class Fee Setup</h3>
                <select class="form-select fin-select" onchange="UI.finSetupClass(this.value)">
                    ${classes().map(c => `<option value="${c.id}" ${cid === c.id ? 'selected' : ''}>${esc(finLabel(c.name))}</option>`).join('')}
                </select>
            </div>
            <p class="text-muted" style="font-size:.85rem;margin:.25rem 0 1rem;">Label each fee and set the amount per term. Total fees for a student equal the sum of these items.</p>
            <div class="fin-fee-list">
                ${S.editRows.length ? S.editRows.map((r, i) => `
                    <div class="fin-fee-row">
                        <input class="form-input fin-fee-name" placeholder="Fee label e.g. Tuition" value="${esc(r.name)}" oninput="UI.finEditRow(${i},'name',this.value)">
                        <div class="settings-input-wrapper fin-fee-amt-wrap">
                            <input type="number" step="0.10" min="0" class="settings-input fin-fee-amt" value="${(r.amount / 100).toFixed(2)}" oninput="UI.finEditRow(${i},'amount',this.value)">
                            <span class="currency-label">GH₵</span>
                        </div>
                        <button class="fin-icon danger fin-fee-del" onclick="UI.finRemoveFeeRow(${i})">🗑️</button>
                    </div>`).join('') : '<p class="fin-empty">No fee items yet. Add one below.</p>'}
            </div>
            <div style="display:flex;gap:.6rem;flex-wrap:wrap;margin-top:1.2rem;">
                <button class="btn fin-view-btn" onclick="UI.finAddFeeRow()">＋ Add fee item</button>
                <button class="btn btn-primary" onclick="UI.finSaveClassFees()">💾 Save fees</button>
            </div>
        </div>`;
    }

    function buckets(period) {
        const now = new Date(); const out = [];
        if (period === 'daily') {
            const day = (now.getDay() + 6) % 7;
            const mon = new Date(now.getFullYear(), now.getMonth(), now.getDate() - day);
            ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].forEach((n, i) => {
                const d = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + i);
                out.push({ label: n, test: t => dstr(new Date(t)) === dstr(d) });
            });
        } else if (period === 'weekly') {
            const day = (now.getDay() + 6) % 7;
            const mon = new Date(now.getFullYear(), now.getMonth(), now.getDate() - day);
            for (let i = 5; i >= 0; i--) {
                const s = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() - i * 7);
                const e = new Date(s.getFullYear(), s.getMonth(), s.getDate() + 7);
                out.push({ label: s.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }), test: t => t >= s.getTime() && t < e.getTime() });
            }
        } else {
            ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'].forEach((n, m) => {
                out.push({ label: n, test: t => { const d = new Date(t); return d.getFullYear() === now.getFullYear() && d.getMonth() === m; } });
            });
        }
        return out;
    }
    function renderTrends() {
        const host = document.getElementById('finance-trends-view');
        if (!host) return;
        const bks = buckets(S.period);
        const series = bks.map(b => payments().filter(p => (!S.classId || classOfPayment(p) === S.classId) && b.test(payTime(p))).reduce((s, p) => s + p.amount, 0));
        const W = 560, H = 210, pad = 30, bw = (W - pad * 2) / series.length;
        const max = Math.max(...series, 1);
        const bars = series.map((v, i) => {
            const h = Math.max((v / max) * (H - 62), 3);
            const x = pad + i * bw + bw * 0.2, y = H - 32 - h;
            return `<g class="fin-bar-g"><rect x="${x}" y="${y}" width="${bw * 0.6}" height="${h}" rx="6" style="fill:var(--fin-c${(i % 8) + 1})"></rect>
                <text x="${x + bw * 0.3}" y="${y - 7}" class="fin-bar-val">${v >= 100000 ? (v / 100000).toFixed(1) + 'k' : (v / 100).toFixed(0)}</text>
                <text x="${x + bw * 0.3}" y="${H - 10}" class="fin-bar-lbl">${bks[i].label}</text></g>`;
        }).join('');
        host.innerHTML = `
        <div class="fin-card">
            <div class="fin-card-head"><h3>Fees Collection — ${esc(finLabel((classes().find(c => c.id === S.classId) || {}).name || 'All Classes'))}</h3>
                <select class="form-select fin-select" onchange="UI.finSet('period', this.value)">
                    <option value="daily" ${S.period === 'daily' ? 'selected' : ''}>Daily</option>
                    <option value="weekly" ${S.period === 'weekly' ? 'selected' : ''}>Weekly</option>
                    <option value="monthly" ${S.period === 'monthly' ? 'selected' : ''}>Monthly</option>
                </select>
            </div>
            <svg viewBox="0 0 ${W} ${H}" class="fin-chart" role="img" aria-label="Fees collection chart">
                <line x1="${pad}" y1="${H - 32}" x2="${W - pad}" y2="${H - 32}" class="fin-axis"/>${bars}
            </svg>
        </div>`;
    }
    function classOfPayment(p) {
        for (const c of classes()) if ((c.students || []).some(s => s.id === p.studentId)) return c.id;
        return '';
    }

    function showFinance() {
        UI.closeSidebar();
        ['dashboard-screen', 'school-fees-screen', 'assessment-screen', 'toiletries-screen', 'class-portal-screen', 'admin-settings-screen', 'setup-screen', 'login-screen', 'forgot-password-screen'].forEach(id => {
            const el = document.getElementById(id); if (el) el.style.display = 'none';
        });
        const scr = ensureScreen();
        scr.style.display = 'block';
        UI.currentScreen = 'finance-screen';
        const links = document.querySelectorAll('.sidebar-link');
        links.forEach(l => l.classList.remove('active'));
        if (links[0]) links[0].classList.add('active');
        ensureChrome();
        renderTabs();
        UI.switchFinanceTab(S.tab);
        if (UI.paintSyncBadges) UI.paintSyncBadges();
    }

    const origNavModule = UI.navigateToModule.bind(UI);
    UI.navigateToModule = function (m) {
        if (m === 'finance' || m === 'school-fees') { UI.openFinance(); return; }
        const f = document.getElementById('finance-screen'); if (f) f.style.display = 'none';
        origNavModule(m);
    };
    const origOpenSettings = UI.openAdminSettings.bind(UI);
    UI.openAdminSettings = function () {
        const f = document.getElementById('finance-screen'); if (f) f.style.display = 'none';
        origOpenSettings();
        if (UI.finRestrictSettings) UI.finRestrictSettings();
    };
    const origNavigateTo = UI.navigateTo.bind(UI);
    UI.navigateTo = function (id, push) {
        if (id !== 'finance-screen') { const f = document.getElementById('finance-screen'); if (f) f.style.display = 'none'; }
        origNavigateTo(id, push);
        if (id === 'admin-settings-screen' && UI.finRestrictSettings) UI.finRestrictSettings();
    };
    const origRemote = UI.onRemoteUpdate ? UI.onRemoteUpdate.bind(UI) : null;
    UI.onRemoteUpdate = function (key) {
        if (origRemote) origRemote(key);
        if (UI.currentScreen === 'finance-screen') {
            renderMain();
            if (S.tab === 'setup') renderSetup();
            if (S.tab === 'trends') renderTrends();
            if (S.drawerId) paintDrawer();
        }
        if (UI.currentScreen === 'admin-settings-screen' && UI.finRestrictSettings) UI.finRestrictSettings();
    };

    Object.assign(UI, {
        renderFinanceDashboard: renderMain,
        finRestrictSettings() {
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
        },
        openFinance() {
            UI.closeSidebar();
            if (role() === 'admin' || role() === 'cashier' || sessionStorage.getItem('fin_unlocked') === '1') {
                ensureChrome();
                if (!Store.get('finance_demo_seeded') && classes().every(c => !(c.students || []).length)) {
                    Store.set('finance_demo_seeded', true);
                    ensureDefaults();
                    seedDemo(S.classId);
                }
                showFinance();
                return;
            }
            let m = document.getElementById('finance-gate-modal');
            if (!m) {
                m = document.createElement('div');
                m.id = 'finance-gate-modal';
                m.style.cssText = 'display:none;position:fixed;inset:0;background:rgba(15,23,42,.65);z-index:12000;justify-content:center;align-items:center;padding:1rem;';
                m.innerHTML = `<div style="background:#fff;border-radius:18px;padding:1.6rem;max-width:400px;width:100%;box-shadow:0 20px 50px rgba(15,23,42,.3);">
                    <h3 style="margin:0 0 .4rem;color:var(--color-primary);">🔒 Finance is restricted</h3>
                    <p style="margin:0 0 1rem;font-size:.88rem;color:#6b7280;">Teachers must enter the Finance PIN (or the cashier/admin password) to view money records.</p>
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
        switchFinanceTab(tab) {
            if (tab === 'setup' && role() !== 'admin') tab = 'classlist';
            S.tab = tab;
            renderTabs();
            ['classlist', 'setup', 'trends'].forEach(t => {
                const el = document.getElementById('finance-' + t + '-view');
                if (el) el.style.display = t === tab ? 'block' : 'none';
            });
            if (tab === 'classlist') renderMain();
            if (tab === 'setup') renderSetup();
            if (tab === 'trends') renderTrends();
        },
        switchSchoolFeesTab(tab) { UI.switchFinanceTab(tab === 'setup' ? 'setup' : tab === 'reports' || tab === 'payment' || tab === 'ledger' ? 'classlist' : tab); },
        finSet(k, v) { S[k] = v; if (k === 'classId') { S.setupClass = ''; S.editClass = ''; } renderMain(); if (S.tab === 'trends') renderTrends(); },
        finSeedDemo() {
            UI.showConfirm('Load 12 sample Ghanaian students with mixed payment statuses into the selected class?\n\nExisting students are kept. You can remove all students later in Settings.', () => seedDemo(S.classId));
        },
        finOpenDrawer(id) { S.drawerId = id; paintDrawer(); },
        finCloseDrawer() { S.drawerId = null; paintDrawer(); },
        finMethodChange() {
            const m = (document.getElementById('fin-pay-method') || {}).value || 'Cash';
            const momo = document.getElementById('fin-momo-wrap');
            const ref = document.getElementById('fin-ref-wrap');
            if (momo) momo.style.display = m === 'Mobile Money' ? 'block' : 'none';
            if (ref) ref.style.display = (m === 'Bank Transfer' || m === 'Cheque') ? 'block' : 'none';
        },
        finLiveBalance() {
            const r = currentRow(); if (!r) return;
            const amt = Math.round(parseFloat((document.getElementById('fin-pay-amount') || {}).value || '0') * 100);
            const nb = r.balance - (isNaN(amt) ? 0 : amt);
            const el = document.getElementById('fin-newbal');
            const warn = document.getElementById('fin-overwarn');
            if (el) {
                el.textContent = 'New Balance after this payment: ' + money(nb);
                el.style.color = nb > 0 ? 'var(--color-danger)' : nb < 0 ? 'var(--fin-violet)' : 'var(--fin-success)';
            }
            if (warn) {
                if (nb < 0) { warn.style.display = 'block'; warn.textContent = '⚠️ This exceeds balance by ' + money(-nb) + '. You will be asked to confirm the overpayment.'; }
                else warn.style.display = 'none';
            }
        },
        finSubmitPayment() {
            const r = currentRow(); if (!r) return;
            const amtRaw = parseFloat((document.getElementById('fin-pay-amount') || {}).value || '');
            if (isNaN(amtRaw) || amtRaw <= 0) return alert('Enter an amount greater than 0.');
            const amount = Math.round(amtRaw * 100);
            const method = (document.getElementById('fin-pay-method') || {}).value || 'Cash';
            const momoNum = ((document.getElementById('fin-momo-num') || {}).value || '').trim();
            const momoTxn = ((document.getElementById('fin-momo-txn') || {}).value || '').trim();
            const reference = ((document.getElementById('fin-ref') || {}).value || '').trim();
            if (method === 'Mobile Money' && (!momoNum || !momoTxn)) return alert('Enter the MoMo number and transaction ID.');
            if ((method === 'Bank Transfer' || method === 'Cheque') && !reference) return alert('Enter the reference / cheque number.');
            const date = (document.getElementById('fin-pay-date') || {}).value || dstr(new Date());
            const officer = ((document.getElementById('fin-pay-by') || {}).value || '').trim() || (UI.currentSession || {}).username || 'Unknown';
            const note = ((document.getElementById('fin-pay-note') || {}).value || '').trim();
            const over = amount - r.balance;
            const commit = () => {
                const seq = (Store.get('receipt_seq') || 0) + 1;
                const no = `RCP-${new Date().getFullYear()}-${String(seq).padStart(4, '0')}`;
                let remaining = amount; const alloc = [];
                r.items.forEach(it => {
                    const already = r.pays.reduce((s, p) => s + ((p.alloc || []).find(a => a.itemId === it.id) || { amount: 0 }).amount, 0);
                    const due = Math.max(0, it.amount - already);
                    if (remaining <= 0 || due <= 0) return;
                    const take = Math.min(remaining, due);
                    alloc.push({ itemId: it.id, name: it.name, amount: take });
                    remaining -= take;
                });
                if (remaining > 0) alloc.push({ itemId: 'over', name: 'Overpayment / Credit', amount: remaining });
                const p = {
                    id: 'pay_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8),
                    studentId: r.id, amount, date, time: new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }),
                    method, momoNum, momoTxn, reference, note, officer, receiptNo: no,
                    term: S.term, year: S.year, alloc
                };
                const pays = payments(); pays.push(p);
                Store.set('student_fee_payments', pays);
                Store.set('receipt_seq', seq);
                S.undo = { label: 'Payment ' + no + ' recorded', apply: () => { Store.set('student_fee_payments', (Store.get('student_fee_payments') || []).filter(x => x.id !== p.id)); renderMain(); paintDrawer(); } };
                renderMain();
                paintDrawer();
                paintUndo();
                const after = currentRow() || r;
                openReceipt(buildReceipt(p, after, after.paid));
                UI.toast('Payment recorded — receipt ready', 'success');
            };
            if (over > 0) UI.showConfirm('This exceeds balance by ' + money(over) + '.\n\nConfirm overpayment of ' + money(over) + '?', commit);
            else commit();
        },
        finViewReceipt(pid) {
            const p = payments().find(x => x.id === pid); if (!p) return;
            const cls = classes().find(c => (c.students || []).some(s => s.id === p.studentId)); if (!cls) return;
            const r = rowFor(cls, cls.students.find(s => s.id === p.studentId));
            const upto = r.pays.filter(x => payTime(x) <= payTime(p));
            const paidAfter = upto.reduce((s, x) => s + x.amount, 0);
            openReceipt(buildReceipt(p, r, paidAfter));
        },
        finDeletePayment(pid) {
            const p = payments().find(x => x.id === pid); if (!p) return;
            UI.showConfirm('Delete payment ' + (p.receiptNo || p.id) + ' of ' + money(p.amount) + '?', () => {
                Store.set('student_fee_payments', payments().filter(x => x.id !== pid));
                S.undo = { label: 'Payment deleted', apply: () => { const ps = payments(); ps.push(p); Store.set('student_fee_payments', ps); renderMain(); paintDrawer(); } };
                renderMain(); paintDrawer(); paintUndo();
                UI.toast('Payment deleted', 'danger');
            });
        },
        // js/finance.js — inside the Object.assign(UI, { ... }) block, REPLACE the existing
// finUndo() { ... }, line with these two methods:
        finUndo() {
            if (S.undoTimer) { clearTimeout(S.undoTimer); S.undoTimer = null; }
            if (S.undo) { S.undo.apply(); S.undo = null; paintUndo(); UI.toast('Restored', 'success'); }
        },
        finDismissUndo() {
            if (S.undoTimer) { clearTimeout(S.undoTimer); S.undoTimer = null; }
            S.undo = null;
            paintUndo();
        },
        finPrintReceipt() { if (S.receipt) printOnlyReceipt(receiptHTML(S.receipt)); },
        finDownloadReceipt() {
            if (!S.receipt) return;
            const node = document.getElementById('fin-receipt-node');
            const fname = `Receipt_${S.receipt.name.replace(/\s+/g, '_')}_${S.receipt.no}`;
            if (node && window.generateSecurePDF) { generateSecurePDF(node, fname + '.pdf'); return; }
            if (node && window.html2canvas) {
                html2canvas(node, { scale: 2, backgroundColor: '#ffffff' }).then(c => {
                    const a = document.createElement('a');
                    a.href = c.toDataURL('image/png'); a.download = fname + '.png'; a.click();
                });
            }
        },
        finShareReceipt() {
            if (!S.receipt) return;
            const text = receiptText(S.receipt);
            if (navigator.share) { navigator.share({ title: 'Official Receipt ' + S.receipt.no, text }).catch(() => {}); return; }
            window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank', 'noopener');
        },
        finCloseReceipt() { const m = document.getElementById('fin-receipt-modal'); if (m) m.style.display = 'none'; },
        finSetupClass(cid) { S.setupClass = cid; S.editClass = ''; renderSetup(); },
        finEditRow(i, field, val) {
            if (!S.editRows[i]) return;
            if (field === 'amount') { const n = parseFloat(val); S.editRows[i].amount = isNaN(n) || n < 0 ? 0 : Math.round(n * 100); }
            else S.editRows[i][field] = val;
        },
        finAddFeeRow() { S.editRows.push({ id: 'cfi_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6), name: '', amount: 0 }); renderSetup(); },
        finRemoveFeeRow(i) { S.editRows.splice(i, 1); renderSetup(); },
        finSaveClassFees() {
            const cid = S.setupClass; if (!cid) return;
            if (S.editRows.some(r => !r.name.trim())) return alert('Give every fee item a label, or remove empty rows.');
            setItems(cid, S.editRows.map(r => ({ id: r.id, name: r.name.trim(), amount: r.amount })));
            S.editClass = '';
            UI.toast('Class fees saved on every device', 'success');
            renderSetup(); renderMain();
        }
    });
})();
