// js/school-profile.js — Editable school identity for every printed document.
// Everything is editable EXCEPT the school logo, which is permanently locked to the crest.
// Loads AFTER logic.js, BEFORE finance.js / exams.js / attendance.js / receipt-kit.js.
console.log("🏫 school-profile.js loaded — identity editor active (logo locked)");

(function () {
    const KEY = 'school_profile';
    const LOGO = 'images/Mount-Zion-Royal-Complex-Crest.png';
    const DEFAULTS = {
        name: 'MOUNT ZION ROYAL COMPLEX',
        motto: '',
        address: 'P.O. Box 128, Kasoa, Central Region, Ghana',
        phone: '+233 24 000 0000',
        email: '',
        receiptTitle: 'OFFICIAL RECEIPT',
        signatureLabel: 'Cashier Signature',
        footer: 'Thank you for your payment. · Computer-generated receipt, valid without alteration.'
    };

    function get() {
        const saved = (window.Store && Store.get(KEY)) || {};
        const p = Object.assign({}, DEFAULTS, saved);
        p.logo = LOGO;                       // logo can never be overridden
        return p;
    }
    function save(patch) {
        const next = Object.assign({}, get(), patch);
        delete next.logo;                    // never persist a logo override
        Store.set(KEY, next);
        return get();
    }
    function contact(p) {
        const parts = [];
        if (p.address) parts.push(p.address);
        if (p.phone) parts.push('Tel: ' + p.phone);
        if (p.email) parts.push(p.email);
        return parts.join(' · ');
    }

    window.SchoolProfile = { get, save, contact, DEFAULTS, LOGO, KEY };
    window.SchoolInfoProxy = function () {
        return new Proxy({}, { get: (_, k) => (k === 'contact' ? contact(get()) : get()[k]) });
    };

    if (!window.UI) return;

    const esc = s => String(s == null ? '' : s)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

    let activeTab = 'receipt';

    const FIELDS = [
        { id: 'sp-name', key: 'name', label: 'School Name', required: true, hint: 'Appears on every receipt, exam paper, register and report card.' },
        { id: 'sp-motto', key: 'motto', label: 'Motto / Tagline', hint: 'Optional. Printed under the school name.' },
        { id: 'sp-address', key: 'address', label: 'Address', hint: 'Replaces the P.O. Box line on all documents.' },
        { id: 'sp-phone', key: 'phone', label: 'Phone', hint: 'Shown as “Tel: …” beside the address.' },
        { id: 'sp-email', key: 'email', label: 'Email', hint: 'Optional. Added to the contact line when set.' },
        { id: 'sp-title', key: 'receiptTitle', label: 'Receipt Title', hint: 'Default: OFFICIAL RECEIPT.' },
        { id: 'sp-sign', key: 'signatureLabel', label: 'Signature Label', hint: 'Default: Cashier Signature.' },
        { id: 'sp-footer', key: 'footer', label: 'Receipt Footer Note', area: true, hint: 'The thank-you line at the bottom of every receipt.' }
    ];

    function collect() {
        const out = {};
        FIELDS.forEach(f => {
            const el = document.getElementById(f.id);
            out[f.key] = el ? el.value.trim() : get()[f.key];
        });
        return out;
    }

    function isDirty() {
        const p = get(), c = collect();
        return FIELDS.some(f => (c[f.key] || '') !== (p[f.key] || ''));
    }

    // ---------- live document previews ----------
    function paperReceipt(p) {
        return `
        <div class="sp-doc">
            <div class="sp-doc-head">
                <img src="${LOGO}" alt="crest">
                <div class="sp-doc-name">${esc(p.name)}</div>
                ${p.motto ? `<div class="sp-doc-motto">${esc(p.motto)}</div>` : ''}
                <div class="sp-doc-contact">${esc(contact(p))}</div>
                <div class="sp-doc-title">${esc(p.receiptTitle)}</div>
            </div>
            <div class="sp-doc-meta"><span><b>No:</b> RCP-2026-0045</span><span><b>Date:</b> ${new Date().toLocaleDateString('en-GB')}</span></div>
            <div class="sp-doc-box"><b>Student:</b> Abena Owusu (MZRC-26-014)<br><b>Class:</b> Basic 4 · <b>Term:</b> 1, 2026/2027<br><b>Method:</b> Cash</div>
            <div class="sp-doc-amount"><span>AMOUNT PAID</span><strong>GH₵ 100.00</strong></div>
            <div class="sp-doc-words">One Hundred Ghana Cedis only</div>
            <table class="sp-doc-table">
                <tr><td>Total Fees</td><td>GH₵ 1,000.00</td></tr>
                <tr><td>Total Paid So Far</td><td>GH₵ 200.00</td></tr>
                <tr><td>Balance Remaining</td><td class="sp-owed">GH₵ 800.00</td></tr>
            </table>
            <div class="sp-doc-sig"><span>Received by: <b>saka</b></span><span class="sp-sig-line"><i></i>${esc(p.signatureLabel)}</span></div>
            <div class="sp-doc-foot">${esc(p.footer)}</div>
        </div>`;
    }
    function paperExam(p) {
        return `
        <div class="sp-doc">
            <div class="sp-doc-head sp-row-head">
                <img src="${LOGO}" alt="crest">
                <div>
                    <div class="sp-doc-name">${esc(p.name)}</div>
                    ${p.motto ? `<div class="sp-doc-motto">${esc(p.motto)}</div>` : ''}
                    <div class="sp-doc-contact">${esc(contact(p))}</div>
                    <div class="sp-doc-title sm">END OF TERM EXAMINATION — TERM 1, 2026/2027</div>
                </div>
            </div>
            <table class="sp-doc-table bordered">
                <tr><td><b>Class:</b> Basic 4</td><td><b>Subject:</b> Mathematics</td></tr>
                <tr><td><b>Duration:</b> 1 hour 30 mins</td><td><b>Total Marks:</b> 100</td></tr>
            </table>
            <div class="sp-doc-line">Name: ____________________________________</div>
            <div class="sp-doc-instr"><b>INSTRUCTIONS:</b> Answer ALL questions. Write neatly.</div>
            <div class="sp-doc-body"><b>SECTION A — OBJECTIVES (40 marks)</b><ol><li>Evaluate 4,508 + 2,976.</li><li>Express 0.75 as a fraction.</li></ol></div>
        </div>`;
    }
    function paperRegister(p) {
        return `
        <div class="sp-doc">
            <div class="sp-doc-head">
                <img src="${LOGO}" alt="crest">
                <div class="sp-doc-name">${esc(p.name)}</div>
                ${p.motto ? `<div class="sp-doc-motto">${esc(p.motto)}</div>` : ''}
                <div class="sp-doc-contact">${esc(contact(p))}</div>
                <div class="sp-doc-title sm">DAILY ATTENDANCE REGISTER</div>
            </div>
            <div class="sp-doc-meta"><span><b>Class:</b> Basic 4</span><span><b>Date:</b> ${new Date().toLocaleDateString('en-GB')}</span></div>
            <table class="sp-doc-table bordered">
                <tr><th align="left">Student</th><th>ID</th><th>Mark</th></tr>
                <tr><td>Abena Owusu</td><td>014</td><td><b>P</b></td></tr>
                <tr><td>Kofi Adjei</td><td>015</td><td><b>A</b></td></tr>
                <tr><td>Esi Nyarko</td><td>016</td><td><b>L</b></td></tr>
            </table>
            <div class="sp-doc-sig"><span class="sp-sig-line"><i></i>Class Teacher</span><span class="sp-sig-line"><i></i>Headteacher</span></div>
        </div>`;
    }
    function paperReport(p) {
        return `
        <div class="sp-doc">
            <div class="sp-doc-head">
                <img src="${LOGO}" alt="crest">
                <div class="sp-doc-name">${esc(p.name)}</div>
                ${p.motto ? `<div class="sp-doc-motto">${esc(p.motto)}</div>` : ''}
                <div class="sp-doc-contact">${esc(contact(p))}</div>
                <div class="sp-doc-title sm">LEARNER'S ASSESSMENT REPORT</div>
            </div>
            <div class="sp-doc-meta"><span>DISTRICT: ____________</span><span>REGION: ____________</span></div>
            <table class="sp-doc-table bordered">
                <tr><td><b>Name:</b> Abena Owusu</td><td><b>Class:</b> Basic 4</td></tr>
                <tr><td><b>Term:</b> 1st Term</td><td><b>Position:</b> 3rd</td></tr>
            </table>
            <table class="sp-doc-table bordered">
                <tr><th align="left">SUBJECT</th><th>TOTAL</th><th>GRADE</th></tr>
                <tr><td>Mathematics</td><td>82.5</td><td>1</td></tr>
                <tr><td>English Language</td><td>76.0</td><td>2</td></tr>
            </table>
        </div>`;
    }
    const PAPERS = { receipt: paperReceipt, exam: paperExam, register: paperRegister, report: paperReport };

    // ---------- admin card ----------
    function cardHTML() {
        const p = get();
        return `
        <div class="settings-container sp-card" id="school-profile-card" style="margin-bottom:2rem;">
            <div class="sp-head">
                <div>
                    <h3 style="color:var(--color-primary);margin:0;">🏫 School Identity</h3>
                    <p style="color:var(--color-text-muted);font-size:.85rem;margin:.3rem 0 0;">
                        Edit the details printed on receipts, exam papers, registers and report cards. Changes sync to every device.
                    </p>
                </div>
                <span class="sp-dirty" id="sp-dirty" hidden>● Unsaved changes</span>
            </div>

            <div class="sp-layout">
                <div class="sp-form">
                    <div class="sp-logo-tile">
                        <img src="${LOGO}" alt="School crest">
                        <div>
                            <strong>School Crest</strong>
                            <span class="sp-lock">🔒 Locked</span>
                            <p>The logo is fixed and cannot be changed. It appears on every document.</p>
                        </div>
                    </div>
                    ${FIELDS.map(f => `
                        <div class="form-group sp-field">
                            <label>${esc(f.label)}${f.required ? ' *' : ''}</label>
                            ${f.area
                                ? `<textarea id="${f.id}" class="form-input" rows="2" oninput="UI.spPreview()">${esc(p[f.key])}</textarea>`
                                : `<input id="${f.id}" class="form-input" value="${esc(p[f.key])}" oninput="UI.spPreview()">`}
                            <small>${esc(f.hint || '')}</small>
                        </div>`).join('')}
                    <div class="sp-actions">
                        <button class="btn btn-primary" onclick="UI.saveSchoolProfile()">💾 Save School Identity</button>
                        <button class="btn sp-ghost" onclick="UI.spReset()">↺ Reset to defaults</button>
                    </div>
                </div>

                <div class="sp-side">
                    <div class="sp-tabs">
                        ${[['receipt', '🧾 Receipt'], ['exam', '📄 Exam'], ['register', '🗓️ Register'], ['report', '🎓 Report']].map(t =>
                            `<button class="sp-tab ${activeTab === t[0] ? 'active' : ''}" data-tab="${t[0]}" onclick="UI.spTab('${t[0]}')">${t[1]}</button>`).join('')}
                    </div>
                    <div class="sp-preview-scroll"><div id="sp-preview"></div></div>
                    <p class="sp-preview-note">Live preview — updates as you type. Sample student data shown.</p>
                </div>
            </div>
        </div>`;
    }

    function fill() {
        const p = get();
        FIELDS.forEach(f => { const el = document.getElementById(f.id); if (el) el.value = p[f.key]; });
        UI.spPreview();
    }

    function inject() {
        const scr = document.getElementById('admin-settings-screen');
        if (!scr) return;
        const role = (UI.currentSession && UI.currentSession.role) || 'admin';
        const existing = document.getElementById('school-profile-card');
        if (role !== 'admin') { if (existing) existing.remove(); return; }
        if (existing) { fill(); return; }
        const wrap = document.createElement('div');
        wrap.innerHTML = cardHTML();
        const card = wrap.firstElementChild;
        const reports = document.getElementById('reports-list-container');
        const anchor = reports ? reports.closest('.settings-container') : null;
        if (anchor) scr.insertBefore(card, anchor); else scr.appendChild(card);
        fill();
    }

    // ---------- keep every document in sync with the profile ----------
    function decorateReportHtml(html) {
        const p = get();
        const extra = `<div class="pdf-school-contact">${esc(contact(p))}</div>` +
            (p.motto ? `<div class="pdf-school-motto">${esc(p.motto)}</div>` : '');
        return html
            .replace(/<div class="pdf-school-name">[\s\S]*?<\/div>/, `<div class="pdf-school-name">${esc(p.name)}</div>${extra}`)
            .replace(/src="images\/Mount-Zion-Royal-Complex-Crest\.png"/g, `src="${LOGO}"`)
            .replace('</style>', '.pdf-school-contact{font-size:11px;color:#374151;margin-bottom:2px}.pdf-school-motto{font-size:11px;font-style:italic;color:#6b7280;margin-bottom:6px}</style>');
    }

    function normalizeSummary() {
        const p = get();
        if (typeof UI.currentReportText === 'string' && UI.currentReportText.includes('MOUNT ZION ROYAL COMPLEX')) {
            UI.currentReportText = UI.currentReportText.replace(/MOUNT ZION ROYAL COMPLEX/g, p.name);
            const node = document.getElementById('report-content');
            if (node && node.textContent.includes('MOUNT ZION ROYAL COMPLEX')) node.textContent = UI.currentReportText;
        }
    }

    if (typeof window.buildReportCardPDFHtml === 'function') {
        const origPdf = window.buildReportCardPDFHtml;
        window.buildReportCardPDFHtml = d => decorateReportHtml(origPdf(d));
    }
    if (typeof UI.generateReportCard === 'function') {
        const origCard = UI.generateReportCard.bind(UI);
        UI.generateReportCard = function (...a) {
            origCard(...a);
            const p = get();
            const nameNode = document.querySelector('#assess-report-card-preview .report-school-name');
            if (nameNode) {
                nameNode.textContent = p.name;
                let c = document.querySelector('#assess-report-card-preview .report-school-contact');
                if (!c) { c = document.createElement('div'); c.className = 'report-school-contact'; nameNode.after(c); }
                c.textContent = contact(p);
                c.style.cssText = 'font-size:11px;color:#374151;margin-bottom:4px;';
            }
        };
    }
    if (typeof UI.viewReport === 'function') {
        const origView = UI.viewReport.bind(UI);
        UI.viewReport = function (...a) { origView(...a); normalizeSummary(); };
    }
    if (typeof UI.showConfirm === 'function') {
        const origConfirm = UI.showConfirm.bind(UI);
        UI.showConfirm = function (msg, cb) {
            origConfirm(msg, function () { if (typeof cb === 'function') cb.apply(this, arguments); normalizeSummary(); });
        };
    }

    const origRender = UI.renderAdminSettings ? UI.renderAdminSettings.bind(UI) : null;
    UI.renderAdminSettings = function (...a) { if (origRender) origRender(...a); inject(); };

    const origRemote = UI.onRemoteUpdate ? UI.onRemoteUpdate.bind(UI) : null;
    UI.onRemoteUpdate = function (key) {
        if (origRemote) origRemote(key);
        if (key === KEY && document.getElementById('school-profile-card')) fill();
    };

    Object.assign(UI, {
        spTab(t) {
            activeTab = t;
            document.querySelectorAll('#school-profile-card .sp-tab').forEach(b => b.classList.toggle('active', b.dataset.tab === t));
            UI.spPreview();
        },
        spPreview() {
            const box = document.getElementById('sp-preview');
            if (!box) return;
            const p = Object.assign({}, get(), collect());
            box.innerHTML = (PAPERS[activeTab] || paperReceipt)(p);
            const dirty = document.getElementById('sp-dirty');
            if (dirty) dirty.hidden = !isDirty();
        },
        saveSchoolProfile() {
            const c = collect();
            if (!c.name) return alert('School name cannot be empty.');
            save(c);
            fill();
            UI.toast('School identity saved — every document updated on all devices', 'success');
        },
        spReset() {
            UI.showConfirm('Reset the school identity to the original defaults on every device?\n\nThe crest stays unchanged.', () => {
                save(Object.assign({}, DEFAULTS));
                fill();
                UI.toast('School identity reset to defaults', 'info');
            });
        }
    });
})();