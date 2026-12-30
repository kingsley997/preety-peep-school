// js/logic.js
console.log("✅ logic.js loaded successfully!");

const Auth = {
    async hashString(str) {
        if (!window.crypto || !window.crypto.subtle) {
            let hash = 0;
            for (let i = 0; i < str.length; i++) {
                const char = str.charCodeAt(i);
                hash = ((hash << 5) - hash) + char;
                hash = hash & hash;
            }
            return Math.abs(hash).toString(16).padStart(8, '0');
        }
        const encoder = new TextEncoder();
        const data = encoder.encode(str);
        const hashBuffer = await crypto.subtle.digest('SHA-256', data);
        const hashArray = Array.from(new Uint8Array(hashBuffer));
        return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
    },
    generateRecoveryPhrase() {
        const wordList = ["apple", "river", "mountain", "clock", "window", "tree", "bridge", "ocean", "stone", "paper", "lamp", "door", "garden", "cloud", "fire", "water", "earth", "wind", "star", "moon", "sun", "bird", "fish", "bear", "wolf", "fox", "deer", "horse", "lion", "tiger", "eagle", "owl", "snake", "frog", "whale", "shark", "crab", "ant", "bee", "fly", "rose", "lily", "pine", "oak", "maple", "cedar", "grass", "leaf", "root", "seed"];
        let phrase = [];
        for (let i = 0; i < 6; i++) phrase.push(wordList[Math.floor(Math.random() * wordList.length)]);
        return phrase;
    },
    isAdminSetup() { return Store.get('admin_user') !== null; },
    async createAdmin(username, password, recoveryPhrase) {
        const hashedPassword = await this.hashString(password);
        const hashedRecovery = await this.hashString(recoveryPhrase.join(' '));
        Store.set('admin_user', { username, passwordHash: hashedPassword, recoveryHash: hashedRecovery, role: 'admin' });
    },
    async login(username, password, role) {
        if (window.Sync && Sync.db && typeof Sync.forceRefresh === 'function') {
            try {
                await Promise.race([
                    Sync.forceRefresh(),
                    new Promise(resolve => setTimeout(resolve, 2500))
                ]);
            } catch (err) {
                console.warn("⚠️ Cloud refresh skipped, using local data:", err);
            }
        }
        const hashedInput = await this.hashString(password);
        if (role === 'admin') {
            const adminData = Store.get('admin_user');
            if (adminData && adminData.username === username && hashedInput === adminData.passwordHash) return true;
        }
        if (role === 'cashier') {
            const cashierData = Store.get('cashier_user');
            if (cashierData && cashierData.username === username && hashedInput === cashierData.passwordHash) return true;
        }
        const users = Store.get('users') || [];
        const user = users.find(u => u.username === username && u.role === role && !u.disabled);
        if (user && hashedInput === user.passwordHash) return true;
        return false;
    }
};

function getDepartment(className) {
    const name = className.toLowerCase();
    if (name.includes('kg') || name.includes('nursery') || name.includes('creche') || name.includes('pre')) return 'Pre-School';
    if (name.includes('basic 1') || name.includes('basic 2') || name.includes('basic 3') || name.includes('lower')) return 'Lower Primary';
    if (name.includes('basic 4') || name.includes('basic 5') || name.includes('basic 6') || name.includes('upper')) return 'Upper Primary';
    if (name.includes('jhs') || name.includes('basic 7') || name.includes('basic 8') || name.includes('basic 9')) return 'JHS';
    return 'General';
}

function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// ==========================================
// DETERMINISTIC PDF PIPELINE
// ==========================================
function renderToPdf(el, filename, cssWidthPx, ignoreButtons) {
    const w = cssWidthPx || el.offsetWidth || 794;
    const h = el.scrollHeight || el.offsetHeight || 1123;
    return html2canvas(el, {
        scale: 2, useCORS: true, allowTaint: true, logging: false,
        backgroundColor: '#ffffff', scrollX: 0, scrollY: 0, x: 0, y: 0,
        width: w, height: h, windowWidth: w, windowHeight: Math.max(h + 100, 1200),
        ignoreElements: (node) => !!ignoreButtons && node.tagName === 'BUTTON'
    }).then(canvas => {
        const JsPDFCtor = (window.jspdf && window.jspdf.jsPDF) ? window.jspdf.jsPDF : null;
        if (!JsPDFCtor) throw new Error('jsPDF library not loaded');
        const pdf = new JsPDFCtor({ unit: 'mm', format: 'a4', orientation: 'portrait' });
        const pageW = 210, pageH = 297;
        const imgW = pageW;
        const imgH = (canvas.height * imgW) / canvas.width;
        const imgData = canvas.toDataURL('image/jpeg', 0.95);
        let heightLeft = imgH;
        let position = 0;
        pdf.addImage(imgData, 'JPEG', 0, position, imgW, imgH);
        heightLeft -= pageH;
        while (heightLeft > 0.5) {
            position = heightLeft - imgH;
            pdf.addPage();
            pdf.addImage(imgData, 'JPEG', 0, position, imgW, imgH);
            heightLeft -= pageH;
        }
        pdf.save(filename);
    });
}

function generatePDFFromHtml(htmlString, filename) {
    window.scrollTo(0, 0);
    const host = document.createElement('div');
    host.setAttribute('data-pdf-host', 'true');
    host.style.cssText = 'position:absolute;left:0;top:0;width:794px;background:#ffffff;z-index:-1;opacity:0;pointer-events:none;';
    host.innerHTML = htmlString;
    document.body.appendChild(host);
    const target = host.firstElementChild;
    setTimeout(() => {
        renderToPdf(target, filename, 794, false).then(() => {
            if (host.parentNode) document.body.removeChild(host);
        }).catch(err => {
            console.error('PDF Generation Error:', err);
            if (host.parentNode) document.body.removeChild(host);
            alert('Error generating PDF. Please try again.');
        });
    }, 400);
}

function generateSecurePDF(element, filename) {
    window.scrollTo(0, 0);
    renderToPdf(element, filename, element.offsetWidth || 500, true).catch(err => {
        console.error('PDF Generation Error:', err);
        alert('Error generating PDF. Please try again.');
    });
}

// ==========================================
// LOCKED A4 REPORT CARD TEMPLATE
// ==========================================
function buildReportCardPDFHtml(d) {
    return `
<div class="pdfdoc" style="width:794px; min-height:1115px; box-sizing:border-box; padding:40px; background:#ffffff; font-family:'Segoe UI',Tahoma,Geneva,Verdana,sans-serif; color:#000000; position:relative;">
<style>
  .pdfdoc * { box-sizing: border-box; }
  .pdf-header { text-align: center; margin-bottom: 20px; }
  .pdf-logo { width: 70px; height: 70px; object-fit: contain; display: block; margin: 0 auto 10px auto; }
  .pdf-school-name { font-size: 22px; font-weight: 800; letter-spacing: 1px; margin: 0 0 5px 0; text-transform: uppercase; }
  .pdf-loc-row { display: flex; justify-content: center; gap: 20px; margin-bottom: 15px; }
  .pdf-loc-item { font-size: 12px; font-weight: 600; border-bottom: 1px dotted #777; padding-bottom: 2px; min-width: 150px; text-align: center; }
  .pdf-title { font-size: 16px; font-weight: 800; letter-spacing: 1px; text-transform: uppercase; border-bottom: 2px solid #000; padding-bottom: 5px; margin-top: 10px; display: inline-block; }
  .pdf-info-grid { display: grid; grid-template-columns: 33% 33% 34%; gap: 10px 15px; margin-bottom: 20px; font-size: 13px; line-height: 1.6; width: 100%; }
  .pdf-info-item { display: flex; align-items: baseline; width: 100%; }
  .pdf-lbl { font-weight: 700; margin-right: 5px; white-space: nowrap; flex-shrink: 0; }
  .pdf-val { border-bottom: 1px dotted #777; flex-grow: 1; padding-left: 5px; min-width: 0; word-break: break-word; }
  .pdf-subjects { width: 100%; border-collapse: collapse; margin-bottom: 20px; font-size: 12px; table-layout: fixed; }
  .pdf-subjects th, .pdf-subjects td { border: 1px solid #000; padding: 6px 4px; text-align: center; vertical-align: middle; overflow: hidden; word-wrap: break-word; }
  .pdf-subjects th { background: #f0f0f0; font-weight: 800; font-size: 11px; text-transform: uppercase; }
  .col-subj { width: 25%; } .col-sba { width: 12%; } .col-exam { width: 12%; } .col-tot { width: 13%; } .col-grad { width: 10%; } .col-rem { width: 18%; } .col-pos { width: 10%; }
  .pdf-subjects td:first-child { text-align: left; padding-left: 8px; font-weight: 600; }
  .pdf-remarks-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 15px; margin-bottom: 30px; font-size: 12px; width: 100%; }
  .pdf-remark-box { display: flex; flex-direction: column; width: 100%; }
  .pdf-remark-full { grid-column: span 2; }
  .pdf-r-lbl { font-weight: 800; font-size: 10px; text-transform: uppercase; margin-bottom: 4px; color: #333; }
  .pdf-r-val { border-bottom: 1px dotted #777; min-height: 20px; padding: 2px 0; width: 100%; }
  .pdf-sig-area { position: absolute; bottom: 40px; right: 40px; text-align: center; }
  .pdf-sig-line { width: 220px; border-bottom: 2px solid #000; margin-bottom: 5px; height: 40px; }
  .pdf-sig-cap { font-size: 11px; font-weight: 700; text-transform: uppercase; }
</style>
  <div class="pdf-header">
    <img src="images/Mount-Zion-Royal-Complex-Crest.png" alt="logo" class="pdf-logo">
    <div class="pdf-school-name">MOUNT ZION ROYAL COMPLEX</div>
    <div class="pdf-loc-row">
        <div class="pdf-loc-item">${esc(d.district)}</div>
        <div class="pdf-loc-item">${esc(d.region)}</div>
    </div>
    <div class="pdf-title">LEARNER'S ASSESSMENT REPORT</div>
  </div>
  <div class="pdf-info-grid">
    <div class="pdf-info-item"><span class="pdf-lbl">Name:</span> <span class="pdf-val">${esc(d.name)}</span></div>
    <div class="pdf-info-item"><span class="pdf-lbl">Class:</span> <span class="pdf-val">${esc(d.cls)}</span></div>
    <div class="pdf-info-item"><span class="pdf-lbl">Position:</span> <span class="pdf-val">${esc(d.position)}</span></div>
    <div class="pdf-info-item"><span class="pdf-lbl">Dept:</span> <span class="pdf-val">${esc(d.department)}</span></div>
    <div class="pdf-info-item"><span class="pdf-lbl">Roll:</span> <span class="pdf-val">${esc(d.roll)}</span></div>
    <div class="pdf-info-item"><span class="pdf-lbl">Year:</span> <span class="pdf-val">2026</span></div>
    <div class="pdf-info-item"><span class="pdf-lbl">Term:</span> <span class="pdf-val">1st Term</span></div>
    <div class="pdf-info-item"><span class="pdf-lbl">Date:</span> <span class="pdf-val">${esc(d.date)}</span></div>
    <div class="pdf-info-item"><span class="pdf-lbl">Next Term:</span> <span class="pdf-val">${esc(d.nextTerm)}</span></div>
  </div>
  <table class="pdf-subjects">
    <colgroup><col class="col-subj"><col class="col-sba"><col class="col-exam"><col class="col-tot"><col class="col-grad"><col class="col-rem"><col class="col-pos"></colgroup>
    <thead><tr><th>SUBJECT</th><th>SBA (50%)</th><th>EXAM (50%)</th><th>TOTAL (100)</th><th>GRADE</th><th>REMARK</th><th>POS</th></tr></thead>
    <tbody>${d.subjectRows}</tbody>
  </table>
  <div class="pdf-remarks-grid">
    <div class="pdf-remark-box"><div class="pdf-r-lbl">ATTENDANCE</div><div class="pdf-r-val">${esc(d.attendance)}</div></div>
    <div class="pdf-remark-box"><div class="pdf-r-lbl">TALENTS & INTEREST</div><div class="pdf-r-val">${esc(d.talents)}</div></div>
    <div class="pdf-remark-box"><div class="pdf-r-lbl">CONDUCT</div><div class="pdf-r-val">${esc(d.conduct)}</div></div>
    <div class="pdf-remark-box"><div class="pdf-r-lbl">NEXT TERM'S FEES</div><div class="pdf-r-val">${esc(d.nextFees)}</div></div>
    <div class="pdf-remark-box pdf-remark-full"><div class="pdf-r-lbl">CLASS TEACHER'S REMARK</div><div class="pdf-r-val">${esc(d.teacherRemark)}</div></div>
    <div class="pdf-remark-box pdf-remark-full"><div class="pdf-r-lbl">HEADTEACHER'S REMARK</div><div class="pdf-r-val">${esc(d.headRemark)}</div></div>
    <div class="pdf-remark-box"><div class="pdf-r-lbl">ARREARS</div><div class="pdf-r-val">${esc(d.arrears)}</div></div>
    <div class="pdf-remark-box"><div class="pdf-r-lbl">TOTAL</div><div class="pdf-r-val">${esc(d.total)}</div></div>
  </div>
  <div class="pdf-sig-area"><div class="pdf-sig-line"></div><div class="pdf-sig-cap">HEADTEACHER'S SIGNATURE & STAMP</div></div>
</div>`;
}

const UI = {
    currentRecoveryPhrase: [],
    currentClassId: null,
    currentSession: null,
    currentReportText: "",
    currentScreen: 'login',
    pendingConfirmCallback: null,
    lastReportPDF: null,
    _popstateBound: false,
    _syncConnected: false,

    getLocalDateStr() {
        const d = new Date();
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    },

    // ==========================================
    // SHARED FEEDING BOARD — one synced key for every device
    // ==========================================
    getBoard() {
        let board = Store.get('feeding_board');
        if (!board || !Array.isArray(board.roster)) {
            const legacy = Store.get(`roster_${this.getLocalDateStr()}`);
            const classes = Store.get('classes') || [];
            const roster = Array.isArray(legacy) ? legacy : classes.map(cls => ({
                classId: cls.id, className: cls.name, fee: cls.fee,
                students: (cls.students || []).map(s => ({ ...s, status: 'unpaid', time: null }))
            }));
            board = { day: this.getLocalDateStr(), roster };
            Store.set('feeding_board', board);
        }
        return board;
    },

    setBoardRoster(roster) {
        const board = this.getBoard();
        board.roster = roster;
        Store.set('feeding_board', board);
    },

    reconcileBoardWithClasses() {
        const board = this.getBoard();
        const classes = Store.get('classes') || [];
        let changed = board.roster.length !== classes.length;
        const next = classes.map(cls => {
            const prev = board.roster.find(r => r.classId === cls.id);
            const prevStudents = prev ? prev.students : [];
            const students = (cls.students || []).map(s => {
                const old = prevStudents.find(p => p.id === s.id);
                return old ? { ...s, status: old.status, time: old.time } : { ...s, status: 'unpaid', time: null };
            });
            if (!prev || prev.fee !== cls.fee || prev.className !== cls.name ||
                students.length !== prevStudents.length ||
                students.some((s, i) => !prevStudents[i] || prevStudents[i].id !== s.id)) changed = true;
            return { classId: cls.id, className: cls.name, fee: cls.fee, students };
        });
        if (changed) {
            board.roster = next;
            Store.set('feeding_board', board);
        }
        return board.roster;
    },

    // ==========================================
    // LIVE SYNC FEEDBACK
    // ==========================================
    onSyncStatus(connected) {
        this._syncConnected = !!connected;
        this.paintSyncBadges();
    },

    paintSyncBadges() {
        const live = this._syncConnected;
        document.querySelectorAll('.sync-badge').forEach(badge => {
            badge.classList.toggle('is-live', live);
            badge.classList.toggle('is-off', !live);
            badge.innerHTML = live
                ? '<span class="sync-dot"></span> Live sync'
                : '<span class="sync-dot"></span> Offline — saved on this device';
        });
    },

    toast(message, tone) {
        let stack = document.getElementById('toast-stack');
        if (!stack) {
            stack = document.createElement('div');
            stack.id = 'toast-stack';
            document.body.appendChild(stack);
        }
        const el = document.createElement('div');
        el.className = 'toast toast-' + (tone || 'info');
        el.textContent = message;
        stack.appendChild(el);
        requestAnimationFrame(() => el.classList.add('show'));
        setTimeout(() => {
            el.classList.remove('show');
            setTimeout(() => el.remove(), 350);
        }, 2600);
    },

    flashPortal() {
        const list = document.getElementById('student-list-container');
        if (!list) return;
        list.classList.remove('remote-flash');
        void list.offsetWidth;
        list.classList.add('remote-flash');
    },

    togglePassword(inputId, btn) {
        const input = document.getElementById(inputId);
        if (input.type === "password") { input.type = "text"; btn.textContent = "🙈"; }
        else { input.type = "password"; btn.textContent = "👁️"; }
    },

    showConfirm(message, callback) {
        document.getElementById('confirm-message').textContent = message;
        this.pendingConfirmCallback = callback;
        document.getElementById('confirm-modal').style.display = 'flex';
    },
    handleConfirmOk() {
        document.getElementById('confirm-modal').style.display = 'none';
        if (this.pendingConfirmCallback) { this.pendingConfirmCallback(); this.pendingConfirmCallback = null; }
    },
    handleConfirmCancel() {
        document.getElementById('confirm-modal').style.display = 'none';
        this.pendingConfirmCallback = null;
    },

    showFactoryResetModal() {
        document.getElementById('factory-reset-input').value = '';
        document.getElementById('factory-reset-modal').style.display = 'flex';
    },
    closeFactoryResetModal() { document.getElementById('factory-reset-modal').style.display = 'none'; },
    // js/logic.js — REPLACE the entire existing confirmFactoryReset() function with this:
    async confirmFactoryReset() {
        const input = document.getElementById('factory-reset-input').value.trim().toUpperCase();
        if (input !== 'RESET') {
            alert("⚠️ You must type exactly RESET to confirm.");
            document.getElementById('factory-reset-input').value = '';
            document.getElementById('factory-reset-input').focus();
            return;
        }
        // Freeze sync so nothing re-populates storage mid-reset.
        if (window.Sync) Sync.halted = true;
        localStorage.clear();
        sessionStorage.clear();
        this.currentSession = null;
        try {
            if (window.Sync && Sync.db) await Sync.wipeAll();
        } catch (e) {
            console.warn('Cloud wipe incomplete (offline?):', e);
        }
        alert("System has been factory reset. Reloading...");
        location.reload();
    },

    openSidebar() {
        document.getElementById('sidebar').classList.add('active');
        document.getElementById('sidebar-overlay').classList.add('active');
    },
    closeSidebar() {
        document.getElementById('sidebar').classList.remove('active');
        document.getElementById('sidebar-overlay').classList.remove('active');
    },

    // ==========================================
    // NAVIGATION — Finance is the landing dashboard
    // ==========================================
    navigateToModule(moduleName) {
        this.closeSidebar();
        const screens = ['dashboard-screen', 'finance-screen', 'assessment-screen', 'toiletries-screen', 'class-portal-screen', 'admin-settings-screen'];
        screens.forEach(id => { const el = document.getElementById(id); if (el) el.style.display = 'none'; });
        const links = document.querySelectorAll('.sidebar-link');
        links.forEach(link => link.classList.remove('active'));
        if (moduleName === 'finance' || moduleName === 'school-fees') {
            document.getElementById('finance-screen').style.display = 'block';
            this.switchFinanceTab(this.fin ? this.fin.tab : 'dashboard');
            if (links[0]) links[0].classList.add('active');
            this.currentScreen = 'finance-screen';
        } else if (moduleName === 'feeding-fee') {
            document.getElementById('dashboard-screen').style.display = 'block';
            this.renderDashboard();
            if (links[1]) links[1].classList.add('active');
            this.currentScreen = 'dashboard-screen';
        } else if (moduleName === 'assessment') {
            document.getElementById('assessment-screen').style.display = 'block';
            this.renderAssessmentSubjects();
            if (links[2]) links[2].classList.add('active');
            this.currentScreen = 'assessment-screen';
        } else if (moduleName === 'toiletries') {
            document.getElementById('toiletries-screen').style.display = 'block';
            this.renderRequiredItems();
            if (links[4]) links[4].classList.add('active');
            this.currentScreen = 'toiletries-screen';
        } else if (moduleName === 'admin-settings') {
            document.getElementById('admin-settings-screen').style.display = 'block';
            this.renderAdminSettings();
            this.renderReportsList();
            if (links[5]) links[5].classList.add('active');
            this.currentScreen = 'admin-settings-screen';
        }
        this.paintSyncBadges();
    },

    navigateTo(screenId, pushHistory = true) {
        const screens = ['setup-screen', 'login-screen', 'dashboard-screen', 'finance-screen', 'class-portal-screen', 'admin-settings-screen', 'forgot-password-screen'];
        screens.forEach(id => { const el = document.getElementById(id); if (el) el.style.display = 'none'; });
        const target = document.getElementById(screenId);
        if (target) target.style.display = 'block';
        if (pushHistory && screenId !== this.currentScreen) {
            const stateData = { screen: screenId };
            if (screenId === 'class-portal-screen' && this.currentClassId) stateData.classId = this.currentClassId;
            history.pushState(stateData, '', `#${screenId}`);
        }
        this.currentScreen = screenId;
        this.paintSyncBadges();
    },

    handlePopState(event) {
        const state = event.state || {};
        let screenId = state.screen || 'finance-screen';
        if (screenId === 'login-screen' && Store.get('current_session')) {
            screenId = 'finance-screen';
            history.replaceState({ screen: 'finance-screen' }, '', '#finance-screen');
        }
        if (state.classId) this.currentClassId = state.classId;
        this.navigateTo(screenId, false);
        if (screenId === 'finance-screen') this.switchFinanceTab(this.fin ? this.fin.tab : 'dashboard');
        else if (screenId === 'dashboard-screen') this.renderDashboard();
        else if (screenId === 'class-portal-screen') {
            const query = document.getElementById('student-search') ? document.getElementById('student-search').value : '';
            this.renderClassPortal(this.currentClassId, query);
        } else if (screenId === 'admin-settings-screen') {
            this.renderAdminSettings();
            this.renderReportsList();
        }
    },

    init() {
        if (window.Sync && !Sync.ready && !Sync.waited) {
            Sync.waited = true;
            Sync.whenReady().then(() => this.init());
            return;
        }
        if (!this._popstateBound) {
            this._popstateBound = true;
            window.addEventListener('popstate', (e) => this.handlePopState(e));
        }
        this._syncConnected = !!(window.Sync && Sync.connected);
        const session = Store.get('current_session');
        if (!Auth.isAdminSetup()) {
            this.navigateTo('setup-screen');
        } else if (session && session.username) {
            this.currentSession = session;
            document.getElementById('user-display-name').textContent = session.username;
            document.getElementById('admin-settings-btn').style.display = session.role === 'admin' ? 'inline-flex' : 'none';
            const hash = window.location.hash.replace('#', '');
            let targetScreen = 'finance-screen';
            if (hash === 'admin-settings-screen') targetScreen = 'admin-settings-screen';
            else if (hash === 'dashboard-screen') targetScreen = 'dashboard-screen';
            else if (hash === 'class-portal-screen') {
                const savedClassId = sessionStorage.getItem('currentClassId');
                if (savedClassId) { this.currentClassId = savedClassId; targetScreen = 'class-portal-screen'; }
            }
            this.navigateTo(targetScreen, false);
            const links = document.querySelectorAll('.sidebar-link');
            if (targetScreen === 'finance-screen') { this.switchFinanceTab(this.fin ? this.fin.tab : 'dashboard'); if (links[0]) links[0].classList.add('active'); }
            else if (targetScreen === 'dashboard-screen') { this.renderDashboard(); if (links[1]) links[1].classList.add('active'); }
            else if (targetScreen === 'class-portal-screen') { this.renderClassPortal(this.currentClassId, ''); }
            else if (targetScreen === 'admin-settings-screen') { this.renderAdminSettings(); this.renderReportsList(); if (links[5]) links[5].classList.add('active'); }
        } else {
            this.navigateTo('login-screen');
            this.toggleForgotPasswordLink();
        }
        this.paintSyncBadges();
    },

    async showRecoveryPhrase() {
        const username = document.getElementById('setup-username').value.trim();
        const password = document.getElementById('setup-password').value;
        const confirmPassword = document.getElementById('setup-confirm-password').value;
        if (!username || !password || !confirmPassword) { alert("Please fill in all fields."); return; }
        if (password !== confirmPassword) { alert("Passwords do not match! Please try again."); return; }
        this.currentRecoveryPhrase = Auth.generateRecoveryPhrase();
        const container = document.getElementById('recovery-words-display');
        container.innerHTML = '';
        this.currentRecoveryPhrase.forEach((word, index) => { container.innerHTML += `<div class="word-pill">${index + 1}. ${word}</div>`; });
        document.getElementById('setup-step-1').style.display = 'none';
        document.getElementById('setup-step-2').style.display = 'block';
    },

    async completeSetup() {
        if (!document.getElementById('recovery-confirm').checked) { alert("You must confirm that you have written down the recovery phrase."); return; }
        if (window.Sync && Sync.db) {
            try {
                const cloudAdmin = await Sync.col().doc('admin_user').get();
                if (cloudAdmin.exists) {
                    alert("⚠️ This school already has an Admin account in the cloud.\n\nPlease log in instead of creating a new account.");
                    return;
                }
            } catch (e) { console.warn('Cloud admin check skipped:', e); }
        }
        const username = document.getElementById('setup-username').value.trim();
        const password = document.getElementById('setup-password').value;
        await Auth.createAdmin(username, password, this.currentRecoveryPhrase);
        alert("Admin account created! Please log in and go to Admin Settings to create staff accounts.");
        location.reload();
    },

    async handleLogin() {
        const role = document.getElementById('login-role').value;
        const username = document.getElementById('login-username').value.trim();
        const password = document.getElementById('login-password').value;
        const errorMsg = document.getElementById('login-error');
        const success = await Auth.login(username, password, role);
        if (success) {
            errorMsg.style.display = 'none';
            this.currentSession = { username, role };
            Store.set('current_session', this.currentSession);
            document.getElementById('user-display-name').textContent = username;
            document.getElementById('admin-settings-btn').style.display = role === 'admin' ? 'inline-flex' : 'none';
            this.navigateTo('finance-screen', true);
            this.switchFinanceTab('dashboard');
            const links = document.querySelectorAll('.sidebar-link');
            links.forEach(l => l.classList.remove('active'));
            if (links[0]) links[0].classList.add('active');
            this.toast(`Welcome, ${username} — Finance is live`, 'success');
        } else { errorMsg.style.display = 'block'; }
    },

    // js/logic.js — REPLACE the entire existing logout() function with this:
    logout() {
        this.closeSidebar();
        // Remove the session locally WITHOUT pushing, so no cloud echo can restore it.
        localStorage.removeItem('alpha_tech_current_session');
        sessionStorage.removeItem('currentClassId');
        sessionStorage.removeItem('fin_unlocked');
        this.currentSession = null;
        if (window.Sync && Sync.db) {
            try { Sync.col().doc('current_session').delete().catch(() => {}); } catch (e) {}
        }
        location.reload();
    },
    showForgotPassword() {
        const role = document.getElementById('login-role').value;
        if (role !== 'admin') {
            alert("⚠️ The Forgot Password feature is only available for the Master Admin.\n\nIf you are a Cashier who forgot their password, please contact the School Owner/Admin to reset it.");
            return;
        }
        const adminData = Store.get('admin_user');
        if (!adminData || !adminData.recoveryHash) {
            alert("⚠️ No recovery phrase found for this account.\n\nPlease contact technical support.");
            return;
        }
        this.navigateTo('forgot-password-screen');
        document.getElementById('recovery-step-1').style.display = 'block';
        document.getElementById('recovery-step-2').style.display = 'none';
        document.getElementById('recovery-phrase-input').value = '';
        document.getElementById('recovery-error').style.display = 'none';
    },

    backToLogin() { history.back(); },
    toggleForgotPasswordLink() {
        const role = document.getElementById('login-role').value;
        const link = document.getElementById('forgot-password-link');
        link.style.display = role === 'admin' ? 'flex' : 'none';
    },

    async verifyRecoveryPhrase() {
        const input = document.getElementById('recovery-phrase-input').value.trim();
        const errorMsg = document.getElementById('recovery-error');
        if (!input) { errorMsg.textContent = "Please enter your recovery phrase."; errorMsg.style.display = 'block'; return; }
        const cleanedPhrase = input.toLowerCase().replace(/\d+\./g, '').replace(/\s+/g, ' ').trim();
        const words = cleanedPhrase.split(' ').filter(w => w.length > 0);
        if (words.length !== 6) { errorMsg.textContent = `Please enter exactly 6 words. You entered ${words.length}.`; errorMsg.style.display = 'block'; return; }
        const hashedInput = await Auth.hashString(words.join(' '));
        const adminData = Store.get('admin_user');
        if (hashedInput !== adminData.recoveryHash) {
            errorMsg.textContent = "Invalid recovery phrase. Please check your words and try again.";
            errorMsg.style.display = 'block';
            return;
        }
        errorMsg.style.display = 'none';
        document.getElementById('recovery-step-1').style.display = 'none';
        document.getElementById('recovery-step-2').style.display = 'block';
        document.getElementById('new-admin-username').value = adminData.username;
    },

    async resetAdminPassword() {
        const newUsername = document.getElementById('new-admin-username').value.trim();
        const newPassword = document.getElementById('new-admin-password').value;
        const newConfirm = document.getElementById('new-admin-confirm').value;
        if (!newUsername) { alert("Please enter a new username."); return; }
        if (!newPassword) { alert("Please enter a new password."); return; }
        if (newPassword !== newConfirm) { alert("Passwords do not match!"); return; }
        if (newPassword.length < 6) { alert("Password must be at least 6 characters long."); return; }
        const adminData = Store.get('admin_user');
        const hashedPassword = await Auth.hashString(newPassword);
        Store.set('admin_user', { username: newUsername, passwordHash: hashedPassword, recoveryHash: adminData.recoveryHash, role: 'admin' });
        alert(`✅ Admin account reset successfully!\n\nNew Username: ${newUsername}\n\nPlease log in with your new credentials.`);
        location.reload();
    },

    // ==========================================
    // FEEDING FEE DASHBOARD
    // ==========================================
    renderDashboard() {
        const today = new Date();
        const board = this.getBoard();
        const options = { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' };
        document.getElementById('current-date').textContent = `Board day: ${board.day} · ${today.toLocaleDateString('en-GB', options)}`;
        const roster = board.roster;
        let totalExpected = 0, totalCollected = 0, totalStudents = 0;
        const gridContainer = document.getElementById('class-grid-container');
        let gridHtml = '';
        roster.forEach(cls => {
            let classCollected = 0, paidCount = 0, absentCount = 0, notPayingCount = 0;
            cls.students.forEach(student => {
                if (student.status === 'absent') absentCount++;
                if (student.status === 'exempt') notPayingCount++;
                if (student.status === 'paid') { classCollected += cls.fee; paidCount++; }
            });
            totalStudents += cls.students.length;
            const billableStudents = cls.students.length - absentCount - notPayingCount;
            const classExpected = billableStudents * cls.fee;
            totalExpected += classExpected;
            totalCollected += classCollected;
            const percentage = classExpected > 0 ? Math.round((classCollected / classExpected) * 100) : 0;
            gridHtml += `
                <div class="class-card" onclick="UI.openClassPortal('${cls.classId}')">
                    <div class="class-card-header">
                        <span class="class-name">${esc(cls.className)}</span>
                        <span class="class-fee">GHS ${(cls.fee / 100).toFixed(2)}</span>
                    </div>
                    <div class="progress-container">
                        <div class="progress-bar-bg"><div class="progress-bar-fill" style="width: ${percentage}%"></div></div>
                        <div class="progress-text">
                            <span>${paidCount} / ${billableStudents} Paid</span>
                            <span>GHS ${(classCollected / 100).toFixed(2)}</span>
                        </div>
                    </div>
                </div>`;
        });
        if (totalStudents === 0) {
            gridHtml = `<div style="grid-column: 1 / -1; background: #fff7e8; border: 1px solid var(--color-accent, #f59e0b); border-radius: var(--radius-lg, 16px); padding: 1.25rem 1.5rem; color: var(--color-text-main, #1e293b); font-weight: 600;">
                📋 No students yet. Open any class below and use "+ Add Student" to build your own list — it syncs to every device instantly.
            </div>` + gridHtml;
        }
        gridContainer.innerHTML = gridHtml;
        const totalOutstanding = totalExpected - totalCollected;
        document.getElementById('stat-expected').textContent = `GHS ${(totalExpected / 100).toFixed(2)}`;
        document.getElementById('stat-collected').textContent = `GHS ${(totalCollected / 100).toFixed(2)}`;
        document.getElementById('stat-outstanding').textContent = `GHS ${(totalOutstanding / 100).toFixed(2)}`;
        this.paintSyncBadges();
    },

    openClassPortal(classId) {
        this.currentClassId = classId;
        sessionStorage.setItem('currentClassId', classId);
        this.navigateTo('class-portal-screen');
        document.getElementById('student-search').value = '';
        this.renderClassPortal(classId, '');
    },

    goBackToDashboard() {
        sessionStorage.removeItem('currentClassId');
        history.back();
    },

    renderClassPortal(classId, filterQuery = '') {
        this.currentClassId = classId;
        const roster = this.getBoard().roster;
        const cls = roster.find(c => c.classId === classId);
        if (!cls) return;
        document.getElementById('portal-class-name').textContent = cls.className;
        document.getElementById('portal-class-fee').textContent = `Daily Fee: GHS ${(cls.fee / 100).toFixed(2)}`;
        let studentsToShow = [...cls.students].sort((a, b) => a.name.localeCompare(b.name));
        if (filterQuery) {
            const q = filterQuery.toLowerCase();
            studentsToShow = studentsToShow.filter(s => s.name.toLowerCase().includes(q));
        }
        let paidCount = 0, collectedTotal = 0, absentCount = 0, notPayingCount = 0;
        const container = document.getElementById('student-list-container');
        let htmlContent = '';
        if (studentsToShow.length === 0) {
            htmlContent = filterQuery
                ? '<div style="padding: 2rem; text-align: center; color: var(--color-text-muted);">No students found matching that name.</div>'
                : '<div style="padding: 2rem; text-align: center; color: var(--color-text-muted);">No students in this class yet.<br>Use the "+ Add Student" box above to add your first student — they appear on every device.</div>';
        } else {
            studentsToShow.forEach(student => {
                if (student.status === 'paid') { paidCount++; collectedTotal += cls.fee; }
                if (student.status === 'absent') absentCount++;
                if (student.status === 'exempt') notPayingCount++;
                let badgeHTML = '', actionHTML = '';
                if (student.status === 'unpaid') {
                    badgeHTML = `<span class="status-badge status-unpaid">Unpaid</span>`;
                    actionHTML = `<button class="btn-collect" onclick="UI.collectFee('${classId}', '${student.id}')">Collect GHS ${(cls.fee / 100).toFixed(2)}</button>
                                  <button class="btn-icon btn-absent" onclick="UI.markAbsent('${classId}', '${student.id}')" title="Mark Absent">🚫</button>
                                  <button class="btn-icon btn-exempt" onclick="UI.markNotPaying('${classId}', '${student.id}')" title="Mark Not Paying">🆓</button>`;
                } else if (student.status === 'paid') {
                    badgeHTML = `<span class="status-badge status-paid">Paid ${student.time || ''}</span>`;
                    actionHTML = `<button class="btn-icon btn-undo" onclick="UI.undoPayment('${classId}', '${student.id}')" title="Undo Payment">↩️</button>`;
                } else if (student.status === 'absent') {
                    badgeHTML = `<span class="status-badge status-absent">Absent</span>`;
                    actionHTML = `<button class="btn-icon btn-undo" onclick="UI.resetStatus('${classId}', '${student.id}')" title="Reset to Unpaid">↩️</button>`;
                } else if (student.status === 'exempt') {
                    badgeHTML = `<span class="status-badge status-exempt">Not Paying</span>`;
                    actionHTML = `<button class="btn-icon btn-undo" onclick="UI.resetStatus('${classId}', '${student.id}')" title="Reset to Unpaid">↩️</button>`;
                }
                htmlContent += `
                    <div class="student-row" data-student-id="${student.id}">
                        <div class="student-info"><span class="student-name">${esc(student.name)}</span>${badgeHTML}</div>
                        <div class="student-actions">${actionHTML}
                            <button class="btn-icon" onclick="UI.deleteStudentPermanently('${classId}', '${student.id}')" title="Delete Permanently from All Portals" style="color: #dc2626;">🗑️</button>
                        </div>
                    </div>`;
            });
        }
        container.innerHTML = htmlContent;
        document.getElementById('portal-paid-count').textContent = `${paidCount} / ${cls.students.length - absentCount - notPayingCount}`;
        document.getElementById('portal-collected-total').textContent = `GHS ${(collectedTotal / 100).toFixed(2)}`;
        this.paintSyncBadges();
    },

    filterStudents() {
        const query = document.getElementById('student-search').value;
        this.renderClassPortal(this.currentClassId, query);
    },

    updateStudentStatus(classId, studentId, status) {
        const board = this.getBoard();
        const cls = board.roster.find(c => c.classId === classId);
        if (!cls) return;
        const student = cls.students.find(s => s.id === studentId);
        if (!student) return;
        student.status = status;
        student.time = status === 'paid'
            ? new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
            : null;
        this.setBoardRoster(board.roster);
        const currentQuery = document.getElementById('student-search') ? document.getElementById('student-search').value : '';
        this.renderClassPortal(classId, currentQuery);
        const label = status === 'paid' ? 'Payment recorded' : status === 'absent' ? 'Marked absent' : status === 'exempt' ? 'Marked not paying' : 'Reset to unpaid';
        this.toast(`${label}: ${student.name}`, status === 'paid' ? 'success' : 'info');
    },

    collectFee(classId, studentId) { this.updateStudentStatus(classId, studentId, 'paid'); },
    undoPayment(classId, studentId) { this.showConfirm("Undo this payment?", () => { this.updateStudentStatus(classId, studentId, 'unpaid'); }); },
    markAbsent(classId, studentId) { this.updateStudentStatus(classId, studentId, 'absent'); },
    markNotPaying(classId, studentId) { this.updateStudentStatus(classId, studentId, 'exempt'); },
    resetStatus(classId, studentId) { this.showConfirm("Reset this student to Unpaid?", () => { this.updateStudentStatus(classId, studentId, 'unpaid'); }); },

    deleteStudentPermanently(classId, studentId) {
        this.showConfirm("⚠️ PERMANENTLY DELETE this student?\n\nThey will be instantly removed from the Feeding Fee, Toiletries, Finance and Assessment portals on every device.", () => {
            const classes = Store.get('classes') || [];
            const masterCls = classes.find(c => c.id === classId);
            if (masterCls) {
                masterCls.students = masterCls.students.filter(s => s.id !== studentId);
                Store.set('classes', classes);
            }
            const board = this.getBoard();
            const rosterCls = board.roster.find(c => c.classId === classId);
            if (rosterCls) {
                rosterCls.students = rosterCls.students.filter(s => s.id !== studentId);
                this.setBoardRoster(board.roster);
            }
            const searchVal = document.getElementById('student-search') ? document.getElementById('student-search').value : '';
            this.renderClassPortal(classId, searchVal);
            this.toast('Student removed on every device', 'danger');
        });
    },

    addStudentForToday() {
        const nameInput = document.getElementById('new-student-name');
        const genderInput = document.getElementById('new-student-gender');
        const name = nameInput.value.trim();
        const gender = genderInput ? genderInput.value : 'boy';
        if (!name) return alert("Please enter a student name.");
        const board = this.getBoard();
        const cls = board.roster.find(c => c.classId === this.currentClassId);
        if (!cls) return alert("Class not found. Please go back and open the class again.");
        const masterClasses = Store.get('classes') || [];
        const masterClass = masterClasses.find(c => c.id === this.currentClassId);
        const newStudent = {
            id: `student_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            name, gender, fee: cls.fee, status: 'unpaid', time: null
        };
        cls.students.push(newStudent);
        this.setBoardRoster(board.roster);
        if (masterClass) {
            masterClass.students.push({ id: newStudent.id, name: newStudent.name, gender: newStudent.gender, fee: newStudent.fee });
            Store.set('classes', masterClasses);
        }
        nameInput.value = '';
        document.getElementById('student-search').value = '';
        this.renderClassPortal(this.currentClassId, '');
        this.toast(`${name} added — visible on every device`, 'success');
    },

    openAdminSettings() {
        this.closeSidebar();
        const screens = ['dashboard-screen', 'finance-screen', 'assessment-screen', 'toiletries-screen', 'class-portal-screen', 'admin-settings-screen'];
        screens.forEach(id => { const el = document.getElementById(id); if (el) el.style.display = 'none'; });
        document.getElementById('admin-settings-screen').style.display = 'block';
        this.renderAdminSettings();
        this.renderReportsList();
        const links = document.querySelectorAll('.sidebar-link');
        links.forEach(link => link.classList.remove('active'));
        if (links[5]) links[5].classList.add('active');
        this.currentScreen = 'admin-settings-screen';
        history.pushState({ screen: 'admin-settings-screen' }, '', '#admin-settings-screen');
        this.paintSyncBadges();
    },

    goBackFromSettings() {
        this.closeSidebar();
        this.navigateToModule('finance');
    },

    renderAdminSettings() {
        const cashierData = Store.get('cashier_user');
        if (cashierData) document.getElementById('cashier-username').value = cashierData.username;
        else document.getElementById('cashier-username').value = '';
        document.getElementById('cashier-password').value = '';
        const classes = Store.get('classes') || [];
        const container = document.getElementById('settings-list-container');
        let settingsHtml = '';
        classes.forEach(cls => {
            const feeInGhs = (cls.fee / 100).toFixed(2);
            settingsHtml += `<div class="settings-row">
                <span class="settings-class-name">${esc(cls.name)}</span>
                <div class="settings-input-wrapper">
                    <input type="number" step="0.10" min="0" class="settings-input" id="fee-${cls.id}" value="${feeInGhs}">
                    <span class="currency-label">GHS</span>
                </div>
            </div>`;
        });
        container.innerHTML = settingsHtml;
        this.renderUsersList();
    },

    async saveCashierAccount() {
        const username = document.getElementById('cashier-username').value.trim();
        const password = document.getElementById('cashier-password').value;
        if (!username) return alert("Please enter a username.");
        if (!password) return alert("Please enter a password.");
        if (password.length < 4) return alert("Password must be at least 4 characters.");
        const hashedPassword = await Auth.hashString(password);
        Store.set('cashier_user', { username, passwordHash: hashedPassword, role: 'cashier' });
        this.toast(`Cashier "${username}" active on every device`, 'success');
        document.getElementById('cashier-password').value = '';
    },

    async saveUserAccount() {
        const username = document.getElementById('user-username').value.trim();
        const password = document.getElementById('user-password').value;
        const role = document.getElementById('user-role').value;
        if (!username || !password) return alert("Please enter a username and password.");
        if (password.length < 4) return alert("Password must be at least 4 characters.");
        const users = Store.get('users') || [];
        if (users.some(u => u.username === username)) return alert("That username already exists.");
        const hashed = await Auth.hashString(password);
        users.push({ id: 'user_' + Date.now(), username, passwordHash: hashed, role, disabled: false, createdAt: this.getLocalDateStr() });
        Store.set('users', users);
        document.getElementById('user-username').value = '';
        document.getElementById('user-password').value = '';
        this.renderUsersList();
        this.toast(`Access created for ${username} (${role})`, 'success');
    },

    renderUsersList() {
        const container = document.getElementById('users-list-container');
        if (!container) return;
        const users = Store.get('users') || [];
        if (!users.length) {
            container.innerHTML = '<p style="color: var(--color-text-muted); font-size: 0.9rem;">No staff accounts yet. Create one above — it will work on every device instantly.</p>';
            return;
        }
        container.innerHTML = users.map((u, i) => `
            <div class="settings-row">
                <div>
                    <strong style="color: var(--color-primary);">${esc(u.username)}</strong>
                    <span class="status-badge ${u.disabled ? 'status-absent' : (u.role === 'admin' ? 'status-exempt' : 'status-paid')}" style="margin-left:8px;">${u.disabled ? 'Disabled' : u.role}</span>
                </div>
                <div style="display:flex; gap:0.5rem;">
                    <button class="btn" style="padding:0.4rem 0.8rem; font-size:0.8rem; background:#f1f5f9; color:var(--color-text-main);" onclick="UI.toggleUserDisabled(${i})">${u.disabled ? 'Enable' : 'Disable'}</button>
                    <button class="btn" style="padding:0.4rem 0.8rem; font-size:0.8rem; background:var(--color-danger-light); color:var(--color-danger);" onclick="UI.deleteUser(${i})">Delete</button>
                </div>
            </div>`).join('');
    },

    toggleUserDisabled(i) {
        const users = Store.get('users') || [];
        if (!users[i]) return;
        users[i].disabled = !users[i].disabled;
        Store.set('users', users);
        this.renderUsersList();
        this.toast(users[i].disabled ? 'Access disabled everywhere' : 'Access re-enabled', 'info');
    },

    deleteUser(i) {
        this.showConfirm("Remove this person's access on every device?", () => {
            const users = Store.get('users') || [];
            users.splice(i, 1);
            Store.set('users', users);
            this.renderUsersList();
            this.toast('Access removed on every device', 'danger');
        });
    },

    pushAllDataToCloud() {
        const self = this;
        const start = Date.now();
        const tryPush = () => {
            if (window.Sync && Sync.db) { self._doPushAll(); return; }
            if (Date.now() - start > 10000) {
                let reason;
                if (!window.Sync) reason = "sync.js is not loaded (check index.html script tags / clear browser cache).";
                else if (typeof window.firebase === 'undefined') reason = "Firebase SDK scripts did not load (check internet, ad-blocker, or clear cache).";
                else reason = "Firebase loaded but initialization failed (open F12 Console and look for the red error).";
                return alert("⚠️ Sync still not connected after 10 seconds.\n\nLikely cause: " + reason);
            }
            setTimeout(tryPush, 500);
        };
        tryPush();
    },

    _doPushAll() {
        this.showConfirm("Upload ALL local data to the cloud?\n\nThis will push your classes, students, board, users and settings so they work on every device.", () => {
            const keysToSync = [
                'classes', 'feeding_board', 'admin_user', 'cashier_user', 'users',
                'school_fee_types', 'student_fee_payments',
                'assessment_subjects', 'assessment_scores',
                'toiletries_required', 'toiletries_checklist',
                'daily_reports', 'finance_views', 'initialized'
            ];
            let pushedCount = 0;
            keysToSync.forEach(key => {
                const value = Store.get(key);
                if (value !== null && value !== undefined) { Sync.push(key, value); pushedCount++; }
            });
            this.toast(`Pushed ${pushedCount} data sets to the cloud`, 'success');
        });
    },

    forceSyncFromCloud() {
        if (!window.Sync || !Sync.db || typeof Sync.forceRefresh !== 'function') {
            return alert("⚠️ Sync is not connected to the cloud yet. Please wait a few seconds and try again.");
        }
        Sync.forceRefresh().then(() => {
            this.reconcileBoardWithClasses();
            this.toast('Latest cloud data downloaded', 'success');
            if (this.currentScreen === 'finance-screen') {
                if (this.renderFinanceDashboard) this.renderFinanceDashboard();
            } else if (this.currentScreen === 'admin-settings-screen') {
                this.renderAdminSettings(); this.renderReportsList();
            } else if (this.currentScreen === 'dashboard-screen') {
                this.renderDashboard();
            } else if (this.currentScreen === 'class-portal-screen') {
                const q = document.getElementById('student-search');
                this.renderClassPortal(this.currentClassId, q ? q.value : '');
            }
        }).catch(err => {
            console.error('Force sync failed:', err);
            alert("⚠️ Failed to sync from cloud. Please check your internet connection and try again.");
        });
    },

    onRemoteUpdate(key) {
        if (key === 'current_session') return;
        if (key === 'admin_user' && this.currentScreen === 'setup-screen') {
            this.navigateTo('login-screen');
            this.toggleForgotPasswordLink();
            return;
        }
        if (key === 'classes') this.reconcileBoardWithClasses();
        try {
            if (this.currentScreen === 'finance-screen') {
                if (this.renderFinanceDashboard) this.renderFinanceDashboard();
                if (this.fin && this.fin.tab === 'ledger') this.onLedgerClassChange();
                if (this.fin && this.fin.tab === 'reports') this.initializeReportsView();
                if (this.fin && this.fin.tab === 'setup') this.renderFeeTypesSetup();
            } else if (this.currentScreen === 'dashboard-screen') {
                this.renderDashboard();
            } else if (this.currentScreen === 'class-portal-screen') {
                const q = document.getElementById('student-search');
                this.renderClassPortal(this.currentClassId, q ? q.value : '');
                if (key === 'feeding_board') this.flashPortal();
            } else if (this.currentScreen === 'admin-settings-screen') {
                this.renderAdminSettings();
                this.renderReportsList();
            } else if (this.currentScreen === 'toiletries-screen') {
                this.renderToiletriesChecklist();
            }
        } catch (e) {
            console.warn('Remote UI refresh skipped:', e);
        }
    },

    clearAllStudentLists() {
        this.showConfirm("⚠️ Remove ALL students from every class on every device?\n\nFees, staff accounts and saved reports are kept. You will add your own students afterwards.", () => {
            const classes = Store.get('classes') || [];
            classes.forEach(cls => { cls.students = []; });
            Store.set('classes', classes);
            const board = this.getBoard();
            board.roster.forEach(cls => { cls.students = []; });
            this.setBoardRoster(board.roster);
            this.renderAdminSettings();
            this.toast('All class lists emptied on every device', 'danger');
        });
    },

    saveAdminFees() {
        const classes = Store.get('classes') || [];
        let updated = false;
        classes.forEach(cls => {
            const input = document.getElementById(`fee-${cls.id}`);
            if (!input) return;
            const newFeeGhs = parseFloat(input.value);
            if (!isNaN(newFeeGhs) && newFeeGhs >= 0) {
                const newFeePesewas = Math.round(newFeeGhs * 100);
                if (cls.fee !== newFeePesewas) { cls.fee = newFeePesewas; updated = true; }
            }
        });
        if (updated) {
            Store.set('classes', classes);
            const board = this.getBoard();
            board.roster.forEach(cls => {
                const master = classes.find(m => m.id === cls.classId);
                if (master) cls.fee = master.fee;
            });
            this.setBoardRoster(board.roster);
            this.toast('Fees updated on every device', 'success');
        } else { this.toast('No fee changes were made', 'info'); }
    },

    finishDayAndSave() {
        this.showConfirm("Are you sure you want to FINISH the day? This saves a report and resets the board for the new day on every device.", () => {
            try {
                const now = new Date();
                const board = this.getBoard();
                const timeStr = now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
                const roster = board.roster;
                if (!roster.length) return alert("No data to save for today.");
                let totalExpected = 0, totalCollected = 0, totalPresent = 0, totalPaidStudents = 0, totalAbsent = 0, totalNotPaying = 0;
                const classSummaries = [];
                roster.forEach(cls => {
                    let classColl = 0, present = 0, paid = 0, absent = 0, notPaying = 0;
                    cls.students.forEach(s => {
                        if (s.status === 'absent') { absent++; totalAbsent++; } else { present++; }
                        if (s.status === 'exempt') { notPaying++; totalNotPaying++; }
                        if (s.status === 'paid') { paid++; classColl += cls.fee; totalPaidStudents++; }
                        if (s.status !== 'absent' && s.status !== 'exempt') { totalExpected += cls.fee; }
                    });
                    totalCollected += classColl; totalPresent += present;
                    classSummaries.push(`${cls.className}: ${paid} Paid | ${absent} Absent | ${notPaying} Free`);
                });
                const report = {
                    id: Date.now(), date: board.day, timeFinished: timeStr,
                    officer: this.currentSession ? this.currentSession.username : 'Unknown',
                    totalExpected, totalCollected, totalOutstanding: totalExpected - totalCollected,
                    totalPresent, totalPaidStudents, totalAbsent, totalNotPaying, classDetails: classSummaries
                };
                const reports = Store.get('daily_reports') || [];
                reports.unshift(report);
                Store.set('daily_reports', reports);
                board.roster = roster.map(cls => ({ ...cls, students: cls.students.map(s => ({ ...s, status: 'unpaid', time: null })) }));
                board.day = this.getLocalDateStr();
                Store.set('feeding_board', board);
                const summary = `MOUNT ZION ROYAL COMPLEX - DAILY FEEDING SUMMARY\n----------------------------------\nDate: ${report.date} | Time: ${report.timeFinished}\nOfficer: ${report.officer}\n\nFINANCIAL BREAKDOWN:\nTotal Expected: GHS ${(report.totalExpected / 100).toFixed(2)}\nTotal Collected: GHS ${(report.totalCollected / 100).toFixed(2)}\nTotal Outstanding: GHS ${(report.totalOutstanding / 100).toFixed(2)}\n\nATTENDANCE & STATUS:\nStudents Present: ${report.totalPresent}\nStudents Absent: ${report.totalAbsent}\nStudents Not Paying: ${report.totalNotPaying}\nStudents Who Paid: ${report.totalPaidStudents}\n\nCLASS BREAKDOWN:\n${report.classDetails.join('\n')}\n----------------------------------\nGenerated by Alpha Tech System`.trim();
                this.currentReportText = summary;
                document.getElementById('report-content').textContent = summary;
                document.getElementById('report-modal').style.display = 'flex';
                this.renderClassPortal(this.currentClassId, '');
                this.toast('Day saved — board reset on every device', 'success');
            } catch (error) {
                console.error("Error finishing day:", error);
                alert("An unexpected error occurred. Please try again.");
            }
        });
    },

    renderReportsList() {
        const reports = Store.get('daily_reports') || [];
        const container = document.getElementById('reports-list-container');
        if (reports.length === 0) {
            container.innerHTML = '<p style="color: var(--color-text-muted); text-align: center;">No saved reports yet.</p>';
            return;
        }
        let reportsHtml = '';
        reports.forEach(rep => {
            reportsHtml += `<div class="settings-row" style="cursor: pointer;" onclick="UI.viewReport(${rep.id})">
                <div><strong style="color: var(--color-primary);">${rep.date}</strong><span style="color: var(--color-text-muted); font-size: 0.85rem; margin-left: 10px;">at ${rep.timeFinished}</span></div>
                <div style="text-align: right;"><span style="font-weight: 700; color: var(--color-accent);">GHS ${(rep.totalCollected / 100).toFixed(2)}</span><span style="font-size: 0.8rem; color: var(--color-text-muted); display: block;">By ${esc(rep.officer)}</span></div>
            </div>`;
        });
        container.innerHTML = reportsHtml;
    },

    viewReport(reportId) {
        const reports = Store.get('daily_reports') || [];
        const rep = reports.find(r => r.id === reportId);
        if (!rep) return;
        const summary = `MOUNT ZION ROYAL COMPLEX - DAILY FEEDING SUMMARY\n----------------------------------\nDate: ${rep.date} | Time Finished: ${rep.timeFinished}\nOfficer: ${rep.officer}\n\nFINANCIAL BREAKDOWN:\nTotal Expected: GHS ${(rep.totalExpected / 100).toFixed(2)}\nTotal Collected: GHS ${(rep.totalCollected / 100).toFixed(2)}\nTotal Outstanding: GHS ${(rep.totalOutstanding / 100).toFixed(2)}\n\nATTENDANCE & STATUS:\nStudents Present: ${rep.totalPresent}\nStudents Absent: ${rep.totalAbsent || 0}\nStudents Not Paying: ${rep.totalNotPaying || 0}\nStudents Who Paid: ${rep.totalPaidStudents}\n\nCLASS BREAKDOWN:\n${rep.classDetails.join('\n')}\n----------------------------------\nGenerated by Alpha Tech System`.trim();
        this.currentReportText = summary;
        document.getElementById('report-content').textContent = summary;
        document.getElementById('report-modal').style.display = 'flex';
    },

    closeReportModal() { document.getElementById('report-modal').style.display = 'none'; },

    copyReportText() {
        const textArea = document.createElement("textarea");
        textArea.value = this.currentReportText;
        textArea.style.position = "fixed"; textArea.style.left = "-9999px";
        document.body.appendChild(textArea); textArea.focus(); textArea.select();
        try {
            const successful = document.execCommand('copy');
            if (successful) this.toast('Summary copied — paste into WhatsApp', 'success');
            else alert("⚠️ Copy failed. Please select the text manually and copy.");
        } catch (err) { alert("⚠️ Your browser doesn't support auto-copy. Please select the text manually."); }
        document.body.removeChild(textArea);
    },

    downloadReport() {
        const blob = new Blob([this.currentReportText], { type: 'text/plain' });
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        const dateStr = this.currentReportText.match(/Date: (.*) \|/)?.[1] || 'Report';
        a.href = url; a.download = `MountZion_Summary_${dateStr}.txt`;
        document.body.appendChild(a); a.click();
        window.URL.revokeObjectURL(url); document.body.removeChild(a);
        this.toast('Report downloaded', 'success');
    },

    // ==========================================
    // TOILETRIES
    // ==========================================
    switchToiletriesTab(tabName) {
        document.querySelectorAll('.tab-btn').forEach(btn => btn.classList.remove('active'));
        document.getElementById(`tab-${tabName}`).classList.add('active');
        document.getElementById('toiletries-required-view').style.display = tabName === 'required' ? 'block' : 'none';
        document.getElementById('toiletries-checklist-view').style.display = tabName === 'checklist' ? 'block' : 'none';
        document.getElementById('toiletries-compliance-view').style.display = tabName === 'compliance' ? 'block' : 'none';
        if (tabName === 'required') this.renderRequiredItems();
        if (tabName === 'checklist') this.populateToiletryClassDropdown();
        if (tabName === 'compliance') this.renderComplianceReport();
    },

    renderRequiredItems() {
        const required = Store.get('toiletries_required') || [];
        const container = document.getElementById('toiletries-required-list');
        if (required.length === 0) {
            container.innerHTML = '<p style="color: var(--color-text-muted); text-align: center; padding: 2rem;">No required items set yet. Click "+ Add Required Item" to start.</p>';
            return;
        }
        let html = '';
        required.forEach(item => {
            html += `<div class="toiletry-card">
                <div class="toiletry-header">
                    <span class="toiletry-name">${esc(item.name)}</span>
                    <span class="required-badge">${item.requiredQty} ${esc(item.unit)}</span>
                </div>
                <p style="color: var(--color-text-muted); font-size: 0.85rem; margin: 0;">Required per student</p>
                <div class="toiletry-actions">
                    <button class="btn-delete-item" onclick="UI.deleteToiletryItem('${item.id}')">🗑️ Remove Item</button>
                </div>
            </div>`;
        });
        container.innerHTML = html;
    },

    showAddToiletryModal() {
        document.getElementById('toiletry-modal-title').textContent = 'Add Required Item';
        document.getElementById('toiletry-name').value = '';
        document.getElementById('toiletry-unit').value = '';
        document.getElementById('toiletry-required').value = '1';
        document.getElementById('toiletry-modal').style.display = 'flex';
    },
    closeToiletryModal() { document.getElementById('toiletry-modal').style.display = 'none'; },

    saveToiletryItem() {
        const name = document.getElementById('toiletry-name').value.trim();
        const unit = document.getElementById('toiletry-unit').value.trim();
        const requiredQty = parseInt(document.getElementById('toiletry-required').value) || 1;
        if (!name || !unit) return alert("Please enter item name and unit.");
        const required = Store.get('toiletries_required') || [];
        required.push({ id: 'item_' + Date.now(), name, unit, requiredQty });
        Store.set('toiletries_required', required);
        this.closeToiletryModal();
        this.renderRequiredItems();
        this.toast('Required item added', 'success');
    },

    deleteToiletryItem(itemId) {
        this.showConfirm("Remove this required item? This cannot be undone.", () => {
            let required = Store.get('toiletries_required') || [];
            required = required.filter(i => i.id !== itemId);
            Store.set('toiletries_required', required);
            this.renderRequiredItems();
            this.toast('Required item removed', 'danger');
        });
    },

    populateToiletryClassDropdown() {
        const classes = Store.get('classes') || [];
        const select = document.getElementById('toiletry-checklist-class');
        select.innerHTML = '<option value="">-- Select a Class --</option>';
        classes.forEach(cls => { select.innerHTML += `<option value="${cls.id}">${esc(cls.name)}</option>`; });
        document.getElementById('toiletries-checklist-list').style.display = 'none';
        document.getElementById('save-checklist-btn').style.display = 'none';
    },

    renderToiletriesChecklist() {
        const classId = document.getElementById('toiletry-checklist-class').value;
        const listContainer = document.getElementById('toiletries-checklist-list');
        const saveBtn = document.getElementById('save-checklist-btn');
        const searchContainer = document.getElementById('toiletry-search-container');
        const searchInput = document.getElementById('toiletry-checklist-search');
        if (searchInput) searchInput.value = '';
        if (!classId) {
            listContainer.style.display = 'none';
            saveBtn.style.display = 'none';
            if (searchContainer) searchContainer.style.display = 'none';
            return;
        }
        const required = Store.get('toiletries_required') || [];
        if (required.length === 0) {
            listContainer.innerHTML = '<div style="padding: 2rem; text-align: center; color: var(--color-text-muted);">Please add required items first.</div>';
            listContainer.style.display = 'block';
            saveBtn.style.display = 'none';
            if (searchContainer) searchContainer.style.display = 'none';
            return;
        }
        const board = this.getBoard();
        const cls = board.roster.find(c => c.classId === classId);
        if (!cls || cls.students.length === 0) {
            listContainer.innerHTML = '<div style="padding: 2rem; text-align: center; color: var(--color-text-muted);">No students in this class today.</div>';
            listContainer.style.display = 'block';
            saveBtn.style.display = 'none';
            if (searchContainer) searchContainer.style.display = 'none';
            return;
        }
        const sortedStudents = [...cls.students].sort((a, b) => a.name.localeCompare(b.name));
        const existingRecords = Store.get('toiletries_checklist') || [];
        const todayRecord = existingRecords.find(rec => rec.date === board.day && rec.classId === classId);
        let html = '';
        sortedStudents.forEach(student => {
            let itemsHtml = '';
            const safeStudentNameAttr = student.name.toLowerCase().replace(/"/g, '&quot;').replace(/'/g, '&#39;');
            required.forEach(item => {
                let isSelected = false;
                if (todayRecord) {
                    const savedStudent = todayRecord.students.find(s => s.id === student.id);
                    if (savedStudent && savedStudent.items.includes(item.id)) isSelected = true;
                }
                itemsHtml += `<button class="item-toggle ${isSelected ? 'selected' : ''}" onclick="UI.toggleToiletryItem(this, '${student.id}', '${item.id}')" data-student="${student.id}" data-item="${item.id}">${esc(item.name)}</button>`;
            });
            let statusBadge = '';
            if (todayRecord) {
                const savedStudent = todayRecord.students.find(s => s.id === student.id);
                if (savedStudent && savedStudent.items.length === required.length) {
                    statusBadge = `<span style="color: var(--color-accent); font-size: 0.8rem; font-weight: 700; margin-left: 0.5rem;">✅ Complete</span>`;
                } else if (savedStudent && savedStudent.items.length > 0) {
                    statusBadge = `<span style="color: #f59e0b; font-size: 0.8rem; font-weight: 700; margin-left: 0.5rem;">⚠️ Partial</span>`;
                }
            }
            html += `<div class="checklist-row" data-student-name="${safeStudentNameAttr}">
                <span class="checklist-student">${esc(student.name)} ${statusBadge}</span>
                <div class="checklist-items">${itemsHtml}</div>
            </div>`;
        });
        listContainer.innerHTML = html;
        listContainer.style.display = 'block';
        saveBtn.style.display = 'block';
        if (searchContainer) searchContainer.style.display = 'block';
    },

    filterToiletriesChecklist() {
        const query = document.getElementById('toiletry-checklist-search').value.toLowerCase();
        const rows = document.querySelectorAll('.checklist-row');
        rows.forEach(row => {
            const name = row.getAttribute('data-student-name');
            row.style.display = (name && name.includes(query)) ? 'flex' : 'none';
        });
    },

    toggleToiletryItem(btn) { btn.classList.toggle('selected'); },

    saveToiletriesChecklist() {
        const classId = document.getElementById('toiletry-checklist-class').value;
        if (!classId) return;
        const board = this.getBoard();
        const cls = board.roster.find(c => c.classId === classId);
        if (!cls) return alert("No roster found for this class today.");
        const studentRecords = [];
        let totalCheckedCount = 0;
        cls.students.forEach(student => {
            const studentItems = [];
            const toggles = document.querySelectorAll(`.item-toggle[data-student="${student.id}"].selected`);
            toggles.forEach(toggle => { studentItems.push(toggle.dataset.item); totalCheckedCount++; });
            studentRecords.push({ id: student.id, name: student.name, items: studentItems });
        });
        if (totalCheckedCount === 0) {
            return this.showConfirm("No items have been checked. Save an empty checklist?", () => {
                this._saveChecklistRecord(classId, studentRecords);
            });
        }
        this._saveChecklistRecord(classId, studentRecords);
    },

    _saveChecklistRecord(classId, studentRecords) {
        const records = Store.get('toiletries_checklist') || [];
        const board = this.getBoard();
        const timeStr = new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
        const select = document.getElementById('toiletry-checklist-class');
        const className = select.options[select.selectedIndex].text;
        const filteredRecords = records.filter(rec => !(rec.date === board.day && rec.classId === classId));
        filteredRecords.unshift({ id: Date.now(), date: board.day, time: timeStr, classId, className, students: studentRecords });
        Store.set('toiletries_checklist', filteredRecords);
        this.toast('Checklist saved on every device', 'success');
        this.switchToiletriesTab('compliance');
    },

    renderComplianceReport() {
        const records = Store.get('toiletries_checklist') || [];
        const container = document.getElementById('toiletries-compliance-list');
        if (records.length === 0) {
            container.innerHTML = '<p style="color: var(--color-text-muted); text-align: center; padding: 2rem;">No checklists recorded yet.</p>';
            return;
        }
        const required = Store.get('toiletries_required') || [];
        let html = '';
        records.forEach((rec, recIndex) => {
            const students = rec.students || [];
            let completeCount = 0, missingCount = 0;
            const missingList = [];
            students.forEach(student => {
                const broughtItems = student.items || [];
                const missingItems = [];
                required.forEach(reqItem => {
                    if (!broughtItems.includes(reqItem.id)) missingItems.push(`${reqItem.name} (${reqItem.requiredQty} ${reqItem.unit})`);
                });
                if (missingItems.length === 0) completeCount++;
                else { missingCount++; missingList.push({ name: student.name, missing: missingItems }); }
            });
            let tableRows = '';
            students.forEach(student => {
                const broughtItems = student.items || [];
                const missingItems = [];
                required.forEach(reqItem => {
                    if (!broughtItems.includes(reqItem.id)) missingItems.push(`${reqItem.name} (${reqItem.requiredQty} ${reqItem.unit})`);
                });
                const statusHTML = missingItems.length === 0 ? '<span class="status-complete">✅ Complete</span>' : `<span class="status-missing">⚠️ Missing: ${esc(missingItems.join(', '))}</span>`;
                tableRows += `<tr><td style="font-weight: 500; white-space: nowrap;">${esc(student.name)}</td><td>${statusHTML}</td></tr>`;
            });
            html += `<details class="report-accordion">
                <summary class="report-summary">
                    <span>📅 ${rec.date} - ${esc(rec.className)}</span>
                    <span style="font-size: 0.85rem; color: var(--color-text-muted); font-weight: normal;">${completeCount} ✅ | ${missingCount} ⚠️</span>
                </summary>
                <div class="report-body">
                    <table class="compliance-table">
                        <thead><tr><th>Student</th><th>Status</th></tr></thead>
                        <tbody>${tableRows}</tbody>
                    </table>
                    ${missingList.length > 0 ? `<button class="btn-copy-missing" onclick="UI.copyMissingList(${recIndex})">📋 Copy Missing List for WhatsApp</button>` : ''}
                </div>
            </details>`;
        });
        container.innerHTML = html;
    },

    _generateMissingListText(record, missingList) {
        if (missingList.length === 0) return '';
        let text = `🧴 TOILETRIES REMINDER - ${record.className}\nDate: ${record.date}\n\nDear Parents,\n\nThe following students are missing required toiletry items. Please send them to school as soon as possible:\n\n`;
        missingList.forEach(s => { text += `• ${s.name} - Missing: ${s.missing.join(', ')}\n`; });
        text += `\nThank you for your cooperation.\nMount Zion Royal Complex`;
        return text;
    },

    copyMissingList(recordIndex) {
        const records = Store.get('toiletries_checklist') || [];
        const rec = records[recordIndex];
        if (!rec) return;
        const required = Store.get('toiletries_required') || [];
        const missingList = [];
        rec.students.forEach(student => {
            const broughtItems = student.items || [];
            const missingItems = [];
            required.forEach(reqItem => {
                if (!broughtItems.includes(reqItem.id)) missingItems.push(`${reqItem.name} (${reqItem.requiredQty} ${reqItem.unit})`);
            });
            if (missingItems.length > 0) missingList.push({ name: student.name, missing: missingItems });
        });
        const text = this._generateMissingListText(rec, missingList);
        const textArea = document.createElement("textarea");
        textArea.value = text; textArea.style.position = "fixed"; textArea.style.left = "-9999px";
        document.body.appendChild(textArea); textArea.focus(); textArea.select();
        try {
            const successful = document.execCommand('copy');
            if (successful) this.toast('Missing list copied — paste into WhatsApp', 'success');
            else alert("⚠️ Copy failed. Please select the text manually.");
        } catch (err) { alert("⚠️ Your browser doesn't support auto-copy."); }
        document.body.removeChild(textArea);
    },

    // ==========================================
    // FINANCE (legacy tabs + dashboard hook)
    // ==========================================
    switchFinanceTab(tabName) {
        if (this.fin) this.fin.tab = tabName;
        document.querySelectorAll('#finance-screen .tab-btn').forEach(btn => btn.classList.remove('active'));
        const btn = document.getElementById(`tab-fees-${tabName}`);
        if (btn) btn.classList.add('active');
        const dash = document.getElementById('finance-dashboard-view');
        if (dash) dash.style.display = tabName === 'dashboard' ? 'block' : 'none';
        const setup = document.getElementById('school-fees-setup-view');
        const payment = document.getElementById('school-fees-payment-view');
        const ledger = document.getElementById('school-fees-ledger-view');
        const reports = document.getElementById('school-fees-reports-view');
        if (setup) setup.style.display = tabName === 'setup' ? 'block' : 'none';
        if (payment) payment.style.display = tabName === 'payment' ? 'block' : 'none';
        if (ledger) ledger.style.display = tabName === 'ledger' ? 'block' : 'none';
        if (reports) reports.style.display = tabName === 'reports' ? 'block' : 'none';
        if (tabName === 'dashboard' && this.renderFinanceDashboard) this.renderFinanceDashboard();
        if (tabName === 'setup') this.renderFeeTypesSetup();
        if (tabName === 'payment') this.initializePaymentView();
        if (tabName === 'ledger') this.initializeLedgerView();
        if (tabName === 'reports') this.initializeReportsView();
    },
    switchSchoolFeesTab(tabName) { this.switchFinanceTab(tabName); },

    renderFeeTypesSetup() {
        const feeTypes = Store.get('school_fee_types') || [];
        const container = document.getElementById('school-fees-setup-list');
        if (feeTypes.length === 0) {
            container.innerHTML = '<p style="color: var(--color-text-muted); text-align: center; padding: 2rem;">No fee types set yet. Click "+ Add Fee Type" to start.</p>';
            return;
        }
        let html = '';
        feeTypes.forEach(fee => {
            html += `<div class="fee-card">
                <div class="fee-header">
                    <span class="fee-name">${esc(fee.name)}</span>
                    <span class="fee-amount">GHS ${(fee.amount / 100).toFixed(2)}</span>
                </div>
                <div class="fee-actions">
                    <button class="btn-edit-fee" onclick="UI.editFeeType('${fee.id}')">✏️ Edit</button>
                    <button class="btn-delete-fee" onclick="UI.deleteFeeType('${fee.id}')">🗑️ Delete</button>
                </div>
            </div>`;
        });
        container.innerHTML = html;
    },

    showAddFeeTypeModal() {
        document.getElementById('fee-type-modal-title').textContent = 'Add Fee Type';
        document.getElementById('fee-type-name').value = '';
        document.getElementById('fee-type-amount').value = '';
        document.getElementById('fee-type-modal').dataset.editId = '';
        document.getElementById('fee-type-modal').style.display = 'flex';
    },

    editFeeType(feeId) {
        const feeTypes = Store.get('school_fee_types') || [];
        const fee = feeTypes.find(f => f.id === feeId);
        if (!fee) return;
        document.getElementById('fee-type-modal-title').textContent = 'Edit Fee Type';
        document.getElementById('fee-type-name').value = fee.name;
        document.getElementById('fee-type-amount').value = (fee.amount / 100).toFixed(2);
        document.getElementById('fee-type-modal').dataset.editId = feeId;
        document.getElementById('fee-type-modal').style.display = 'flex';
    },

    closeFeeTypeModal() { document.getElementById('fee-type-modal').style.display = 'none'; },

    saveFeeType() {
        const name = document.getElementById('fee-type-name').value.trim();
        const amountGhs = parseFloat(document.getElementById('fee-type-amount').value);
        const editId = document.getElementById('fee-type-modal').dataset.editId;
        if (!name) return alert("Please enter a fee name.");
        if (isNaN(amountGhs) || amountGhs < 0) return alert("Please enter a valid amount.");
        const amountPesewas = Math.round(amountGhs * 100);
        const feeTypes = Store.get('school_fee_types') || [];
        if (editId) {
            const index = feeTypes.findIndex(f => f.id === editId);
            if (index !== -1) { feeTypes[index].name = name; feeTypes[index].amount = amountPesewas; }
        } else {
            feeTypes.push({ id: 'fee_' + Date.now(), name, amount: amountPesewas });
        }
        Store.set('school_fee_types', feeTypes);
        this.closeFeeTypeModal();
        this.renderFeeTypesSetup();
        this.toast('Fee type saved on every device', 'success');
    },

    deleteFeeType(feeId) {
        this.showConfirm("Delete this fee type? This cannot be undone.", () => {
            let feeTypes = Store.get('school_fee_types') || [];
            feeTypes = feeTypes.filter(f => f.id !== feeId);
            Store.set('school_fee_types', feeTypes);
            this.renderFeeTypesSetup();
            this.toast('Fee type deleted', 'danger');
        });
    },

    initializePaymentView() {
        document.getElementById('payment-class-select').value = '';
        document.getElementById('payment-student-list-container').style.display = 'none';
        document.getElementById('school-fees-student-search').value = '';
        document.getElementById('school-fees-student-list').innerHTML = '';
        document.getElementById('school-fees-payment-details').style.display = 'none';
        const classes = Store.get('classes') || [];
        const select = document.getElementById('payment-class-select');
        select.innerHTML = '<option value="">-- Select a Class First --</option>';
        classes.forEach(cls => { select.innerHTML += `<option value="${cls.id}">${esc(cls.name)}</option>`; });
    },

    onPaymentClassChange() {
        const classId = document.getElementById('payment-class-select').value;
        if (classId) {
            document.getElementById('payment-student-list-container').style.display = 'block';
            document.getElementById('school-fees-student-search').value = '';
            this.renderPaymentStudentList(classId);
            document.getElementById('school-fees-payment-details').style.display = 'none';
        } else {
            document.getElementById('payment-student-list-container').style.display = 'none';
            document.getElementById('school-fees-payment-details').style.display = 'none';
        }
    },

    renderPaymentStudentList(classId) {
        const classes = Store.get('classes') || [];
        const cls = classes.find(c => c.id === classId);
        if (!cls) return;
        const sortedStudents = [...(cls.students || [])].sort((a, b) => a.name.localeCompare(b.name));
        const listContainer = document.getElementById('school-fees-student-list');
        if (sortedStudents.length === 0) {
            listContainer.innerHTML = '<div style="padding: 1rem; text-align: center; color: var(--color-text-muted);">No students in this class.</div>';
            return;
        }
        let html = '';
        sortedStudents.forEach(student => {
            html += `<div class="student-search-result" data-name="${student.name.toLowerCase()}" onclick="UI.selectStudentForPayment('${student.id}', '${classId}')">
                <div class="student-search-name">${esc(student.name)}</div>
            </div>`;
        });
        listContainer.innerHTML = html;
    },

    filterPaymentStudents() {
        const query = document.getElementById('school-fees-student-search').value.trim().toLowerCase();
        const results = document.querySelectorAll('#school-fees-student-list .student-search-result');
        results.forEach(el => {
            const name = el.getAttribute('data-name');
            el.style.display = name.includes(query) ? 'block' : 'none';
        });
    },

    selectStudentForPayment(studentId, classId) {
        const classes = Store.get('classes') || [];
        const cls = classes.find(c => c.id === classId);
        if (!cls) return;
        const student = cls.students.find(s => s.id === studentId);
        if (!student) return;
        document.getElementById('school-fees-student-list').style.display = 'none';
        this.renderPaymentDetails(student, cls);
    },

    renderPaymentDetails(student, cls) {
        const feeTypes = Store.get('school_fee_types') || [];
        const payments = Store.get('student_fee_payments') || [];
        let totalExpected = 0, totalPaid = 0;
        feeTypes.forEach(fee => {
            totalExpected += fee.amount;
            payments.filter(p => p.studentId === student.id && p.feeId === fee.id).forEach(p => { totalPaid += p.amount; });
        });
        const totalOutstanding = totalExpected - totalPaid;
        const html = `
            <div class="payment-student-card">
                <div class="payment-student-header">
                    <div>
                        <div class="payment-student-name">${esc(student.name)}</div>
                        <div class="payment-student-class">${esc(cls.name)} (${getDepartment(cls.name)})</div>
                    </div>
                    <button class="btn" style="background: #f1f5f9; color: var(--color-text-main);" onclick="UI.resetPaymentView('${cls.id}')">↩️ Change Student</button>
                </div>
                <div class="payment-summary">
                    <div class="payment-summary-item"><div class="payment-summary-label">Total Expected</div><div class="payment-summary-value">GHS ${(totalExpected / 100).toFixed(2)}</div></div>
                    <div class="payment-summary-item"><div class="payment-summary-label">Total Paid</div><div class="payment-summary-value paid">GHS ${(totalPaid / 100).toFixed(2)}</div></div>
                    <div class="payment-summary-item"><div class="payment-summary-label">Outstanding</div><div class="payment-summary-value outstanding">GHS ${(totalOutstanding / 100).toFixed(2)}</div></div>
                </div>
                <button class="btn-record-payment" onclick="UI.showRecordPaymentModal('${student.id}', '${cls.id}')">💵 Record Payment</button>
            </div>`;
        document.getElementById('school-fees-payment-details').innerHTML = html;
        document.getElementById('school-fees-payment-details').style.display = 'block';
    },

    resetPaymentView(classId) {
        document.getElementById('school-fees-payment-details').style.display = 'none';
        document.getElementById('school-fees-student-list').style.display = 'block';
        document.getElementById('school-fees-student-search').value = '';
        this.filterPaymentStudents();
    },

    showRecordPaymentModal(studentId, classId) {
        const classes = Store.get('classes') || [];
        const cls = classes.find(c => c.id === classId);
        if (!cls) return;
        const student = cls.students.find(s => s.id === studentId);
        if (!student) return;
        const feeTypes = Store.get('school_fee_types') || [];
        const payments = Store.get('student_fee_payments') || [];
        let feesHtml = '', totalOutstanding = 0;
        feeTypes.forEach(fee => {
            const totalPaidForFee = payments.filter(p => p.studentId === studentId && p.feeId === fee.id).reduce((sum, p) => sum + p.amount, 0);
            const outstanding = Math.max(0, fee.amount - totalPaidForFee);
            totalOutstanding += outstanding;
            if (outstanding > 0) {
                feesHtml += `<label class="fee-checkbox-item" style="cursor: pointer;" onclick="UI.updatePaymentAmount('${studentId}')">
                    <div class="fee-checkbox-left">
                        <input type="checkbox" class="fee-checkbox-input" value="${fee.id}" data-amount="${outstanding}" onchange="UI.updatePaymentAmount('${studentId}')">
                        <div class="fee-checkbox-name">${esc(fee.name)}</div>
                    </div>
                    <div class="fee-checkbox-amount">Outstanding: GHS ${(outstanding / 100).toFixed(2)}</div>
                </label>`;
            }
        });
        if (feesHtml === '') feesHtml = '<p style="text-align: center; color: var(--color-accent); font-weight: 700;">✅ This student has fully paid all fees!</p>';
        const modal = document.getElementById('record-payment-modal');
        modal.innerHTML = `
            <div style="background: white; padding: 2rem; border-radius: var(--radius-lg); max-width: 500px; width: 90%; box-shadow: var(--shadow-lg); max-height: 90vh; overflow-y: auto;">
                <h3 style="color: var(--color-primary); margin-bottom: 1rem;">Record Payment for ${esc(student.name)}</h3>
                <div style="background: var(--color-bg); padding: 1rem; border-radius: var(--radius-md); margin-bottom: 1.5rem;">
                    <strong>Class:</strong> ${esc(cls.name)} <br>
                    <strong>Department:</strong> ${getDepartment(cls.name)} <br>
                    <strong>Total Outstanding:</strong> <span style="color: var(--color-danger); font-weight: 700;">GHS ${(totalOutstanding / 100).toFixed(2)}</span>
                </div>
                <div style="margin-bottom: 1.5rem;">
                    <label style="font-weight: 600; margin-bottom: 0.5rem; display: block;">Select Fees to Pay:</label>
                    <div id="payment-fees-list" style="display: flex; flex-direction: column; gap: 0.75rem;">${feesHtml}</div>
                </div>
                <div class="form-group">
                    <label style="display: flex; align-items: center; gap: 0.5rem; cursor: pointer; font-weight: 600;">
                        <input type="checkbox" id="pay-full-balance" onchange="UI.toggleFullPayment('${studentId}', ${totalOutstanding})">
                        Pay Full Outstanding Balance for Selected Fees
                    </label>
                </div>
                <div class="form-group"><label>Amount Paid (GHS)</label><input type="number" id="payment-amount-input" class="form-input" placeholder="0.00" step="0.01" min="0"></div>
                <div class="form-group">
                    <label>Payment Method</label>
                    <select id="payment-method" class="form-select">
                        <option value="Cash">Cash</option><option value="MoMo">Mobile Money (MoMo)</option><option value="Bank">Bank Transfer</option>
                    </select>
                </div>
                <div class="form-group"><label>Note (Optional)</label><input type="text" id="payment-note" class="form-input" placeholder="e.g., Paid by parent in person"></div>
                <div style="display: flex; gap: 1rem; margin-top: 1.5rem;">
                    <button onclick="UI.closeRecordPaymentModal()" class="btn" style="background: #f1f5f9; color: var(--color-text-main); flex: 1;">Cancel</button>
                    <button onclick="UI.confirmRecordPayment('${studentId}', '${classId}')" class="btn btn-primary" style="flex: 1;">💾 Save & Issue Receipt</button>
                </div>
            </div>`;
        modal.style.display = 'flex';
    },

    toggleFullPayment(studentId, totalOutstanding) {
        const isFull = document.getElementById('pay-full-balance').checked;
        const amountInput = document.getElementById('payment-amount-input');
        if (isFull) {
            let selectedOutstanding = 0;
            document.querySelectorAll('.fee-checkbox-input:checked').forEach(cb => { selectedOutstanding += parseInt(cb.dataset.amount); });
            amountInput.value = (selectedOutstanding / 100).toFixed(2);
            amountInput.readOnly = true;
        } else {
            amountInput.readOnly = false;
            amountInput.value = '';
        }
    },

    updatePaymentAmount(studentId) {
        if (document.getElementById('pay-full-balance').checked) {
            let selectedOutstanding = 0;
            document.querySelectorAll('.fee-checkbox-input:checked').forEach(cb => { selectedOutstanding += parseInt(cb.dataset.amount); });
            document.getElementById('payment-amount-input').value = (selectedOutstanding / 100).toFixed(2);
        }
    },

    closeRecordPaymentModal() { document.getElementById('record-payment-modal').style.display = 'none'; },

    confirmRecordPayment(studentId, classId) {
        const checkboxes = document.querySelectorAll('.fee-checkbox-input:checked');
        if (checkboxes.length === 0) return alert("Please select at least one fee to pay.");
        const amountGhs = parseFloat(document.getElementById('payment-amount-input').value);
        if (isNaN(amountGhs) || amountGhs <= 0) return alert("Please enter a valid payment amount greater than 0.");
        const method = document.getElementById('payment-method').value;
        const note = document.getElementById('payment-note').value.trim();
        const dateStr = this.getLocalDateStr();
        const timeStr = new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
        const payments = Store.get('student_fee_payments') || [];
        const feeTypes = Store.get('school_fee_types') || [];
        let remainingAmount = Math.round(amountGhs * 100);
        const paymentDetails = [];
        checkboxes.forEach(cb => {
            const feeId = cb.value;
            const fee = feeTypes.find(f => f.id === feeId);
            if (!fee) return;
            const totalPaidForFee = payments.filter(p => p.studentId === studentId && p.feeId === feeId).reduce((sum, p) => sum + p.amount, 0);
            const outstanding = Math.max(0, fee.amount - totalPaidForFee);
            if (outstanding > 0 && remainingAmount > 0) {
                const amountToPay = Math.min(remainingAmount, outstanding);
                payments.push({
                    id: 'pay_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9),
                    studentId, feeId, amount: amountToPay,
                    date: dateStr, time: timeStr, method, note,
                    officer: this.currentSession ? this.currentSession.username : 'Unknown'
                });
                remainingAmount -= amountToPay;
                paymentDetails.push(`${fee.name}: GHS ${(amountToPay / 100).toFixed(2)}`);
            }
        });
        if (remainingAmount > 0) alert(`⚠️ Warning: The amount entered (GHS ${amountGhs.toFixed(2)}) is greater than the outstanding balance of the selected fees. The excess will not be recorded.`);
        Store.set('student_fee_payments', payments);
        this.closeRecordPaymentModal();
        this.showPaymentReceipt(studentId, classId, Math.round(amountGhs * 100) - remainingAmount, paymentDetails, method, note, dateStr, timeStr);
        this.initializePaymentView();
        this.toast('Payment recorded on every device', 'success');
    },

    showPaymentReceipt(studentId, classId, totalAmountPesewas, paymentDetails, method, note, dateStr, timeStr) {
        const classes = Store.get('classes') || [];
        const cls = classes.find(c => c.id === classId);
        if (!cls) return;
        const student = cls.students.find(s => s.id === studentId);
        if (!student) return;
        const department = getDepartment(cls.name);
        const officer = this.currentSession ? this.currentSession.username : 'Unknown';
        const receiptId = 'RCT-' + Date.now().toString().slice(-6);
        const html = `
            <div id="fee-receipt-content" style="background: white; padding: 2rem; border-radius: var(--radius-lg); max-width: 500px; width: 90%; box-shadow: var(--shadow-lg); font-family: 'Segoe UI', sans-serif;">
                <div style="text-align: center; border-bottom: 2px solid var(--color-primary); padding-bottom: 1rem; margin-bottom: 1.5rem;">
                    <img src="images/Mount-Zion-Royal-Complex-Crest.png" alt="Logo" style="width: 60px; height: 60px; object-fit: contain; margin-bottom: 0.5rem;">
                    <h2 style="color: var(--color-primary); margin: 0; font-size: 1.5rem;">MOUNT ZION ROYAL COMPLEX</h2>
                    <p style="color: var(--color-text-muted); margin: 5px 0 0 0; font-size: 0.9rem;">Official Fee Receipt</p>
                </div>
                <div style="display: flex; justify-content: space-between; margin-bottom: 1.5rem; font-size: 0.9rem;">
                    <div><strong>Receipt #:</strong> ${receiptId}</div>
                    <div><strong>Date:</strong> ${dateStr}</div>
                </div>
                <div style="background: var(--color-bg); padding: 1rem; border-radius: var(--radius-md); margin-bottom: 1.5rem;">
                    <div style="margin-bottom: 0.5rem;"><strong>Student:</strong> ${esc(student.name)}</div>
                    <div style="margin-bottom: 0.5rem;"><strong>Class:</strong> ${esc(cls.name)}</div>
                    <div style="margin-bottom: 0.5rem;"><strong>Department:</strong> ${department}</div>
                    <div><strong>Payment Method:</strong> ${esc(method)}</div>
                </div>
                <div style="margin-bottom: 1.5rem;">
                    <strong style="display: block; margin-bottom: 0.5rem;">Fees Paid:</strong>
                    <ul style="list-style: none; padding: 0; margin: 0;">
                        ${paymentDetails.map(d => `<li style="padding: 0.5rem 0; border-bottom: 1px dashed var(--color-border); display: flex; justify-content: space-between;"><span>${esc(d.split(':')[0])}</span><span style="font-weight: 700;">${esc(d.split(':')[1])}</span></li>`).join('')}
                    </ul>
                </div>
                <div style="background: var(--color-primary); color: white; padding: 1rem; border-radius: var(--radius-md); text-align: center; margin-bottom: 1.5rem;">
                    <div style="font-size: 0.9rem; opacity: 0.9;">Total Amount Paid</div>
                    <div style="font-size: 1.5rem; font-weight: 800;">GHS ${(totalAmountPesewas / 100).toFixed(2)}</div>
                </div>
                <div style="text-align: center; font-size: 0.85rem; color: var(--color-text-muted); border-top: 1px solid var(--color-border); padding-top: 1rem;">
                    <p>Received by: <strong>${esc(officer)}</strong></p>
                    <p style="margin-top: 0.5rem;">This is a computer-generated receipt and cannot be altered.</p>
                </div>
                <div style="display: flex; gap: 1rem; margin-top: 1.5rem;">
                    <button onclick="UI.closeReportModal()" class="btn" style="background: #f1f5f9; color: var(--color-text-main); flex: 1;">Close</button>
                    <button onclick="UI.downloadFeeReceipt('${receiptId}')" class="btn btn-primary" style="flex: 1;">📄 Download PDF</button>
                </div>
            </div>`;
        document.getElementById('report-content').innerHTML = html;
        document.getElementById('report-modal').style.display = 'flex';
    },

    downloadFeeReceipt(receiptId) {
        const element = document.getElementById('fee-receipt-content');
        if (!element) return;
        generateSecurePDF(element, `Fee_Receipt_${receiptId}.pdf`);
    },

    initializeLedgerView() {
        document.getElementById('ledger-class-select').value = '';
        document.getElementById('school-fees-ledger-list').style.display = 'none';
        document.getElementById('school-fees-ledger-list').innerHTML = '';
        document.getElementById('ledger-search-container').style.display = 'none';
        document.getElementById('ledger-student-search').value = '';
        const classes = Store.get('classes') || [];
        const select = document.getElementById('ledger-class-select');
        select.innerHTML = '<option value="">-- Select a Class --</option>';
        classes.forEach(cls => { select.innerHTML += `<option value="${cls.id}">${esc(cls.name)} (${getDepartment(cls.name)})</option>`; });
    },

    onLedgerClassChange() {
        const classId = document.getElementById('ledger-class-select').value;
        const listContainer = document.getElementById('school-fees-ledger-list');
        const searchContainer = document.getElementById('ledger-search-container');
        const searchInput = document.getElementById('ledger-student-search');
        if (!classId) {
            listContainer.style.display = 'none';
            searchContainer.style.display = 'none';
            searchInput.value = '';
            return;
        }
        searchContainer.style.display = 'block';
        searchInput.value = '';
        const classes = Store.get('classes') || [];
        const cls = classes.find(c => c.id === classId);
        if (!cls) return;
        const feeTypes = Store.get('school_fee_types') || [];
        const payments = Store.get('student_fee_payments') || [];
        const sortedStudents = [...(cls.students || [])].sort((a, b) => a.name.localeCompare(b.name));
        let html = '';
        sortedStudents.forEach(student => {
            let totalExpected = 0, totalPaid = 0, totalOutstanding = 0;
            let feeBreakdownHtml = '';
            feeTypes.forEach(fee => {
                totalExpected += fee.amount;
                const paidForFee = payments.filter(p => p.studentId === student.id && p.feeId === fee.id).reduce((sum, p) => sum + p.amount, 0);
                const outstanding = Math.max(0, fee.amount - paidForFee);
                totalPaid += paidForFee;
                totalOutstanding += outstanding;
                const status = outstanding === 0 && paidForFee > 0 ? '✅' : (paidForFee > 0 ? '⚠️' : '❌');
                feeBreakdownHtml += `<div style="display: flex; justify-content: space-between; padding: 0.5rem 0; border-bottom: 1px solid var(--color-border); font-size: 0.9rem;">
                    <span>${status} ${esc(fee.name)}</span>
                    <span style="font-weight: 600;">GHS ${(paidForFee / 100).toFixed(2)} / GHS ${(fee.amount / 100).toFixed(2)}</span>
                </div>`;
            });
            const studentPayments = payments.filter(p => p.studentId === student.id).sort((a, b) => new Date(b.date + 'T' + b.time) - new Date(a.date + 'T' + a.time));
            let historyHtml = '';
            if (studentPayments.length > 0) {
                historyHtml = '<div style="margin-top: 1rem; padding-top: 1rem; border-top: 2px solid var(--color-border);"><strong style="font-size: 0.85rem; color: var(--color-text-muted);">PAYMENT HISTORY:</strong>';
                studentPayments.forEach(p => {
                    const feeType = feeTypes.find(f => f.id === p.feeId);
                    historyHtml += `<div style="font-size: 0.85rem; padding: 0.5rem 0; color: var(--color-text-main);">📅 ${p.date} ${p.time} | <strong>${feeType ? esc(feeType.name) : 'Fee'}</strong> via ${esc(p.method)} | <span style="color: var(--color-accent); font-weight: 700;">+GHS ${(p.amount / 100).toFixed(2)}</span></div>`;
                });
                historyHtml += '</div>';
            }
            const outstandingColor = totalOutstanding > 0 ? 'var(--color-danger)' : 'var(--color-accent)';
            html += `<details class="report-accordion ledger-student-row" data-student-name="${student.name.toLowerCase()}" style="margin-bottom: 1rem;">
                <summary class="report-summary" style="padding: 1rem;">
                    <div style="display: flex; justify-content: space-between; width: 100%; align-items: center;">
                        <strong>${esc(student.name)}</strong>
                        <span style="font-size: 0.9rem; color: ${outstandingColor}; font-weight: 700;">Outstanding: GHS ${(totalOutstanding / 100).toFixed(2)}</span>
                    </div>
                </summary>
                <div class="report-body">
                    <div style="margin-bottom: 1rem;"><strong style="font-size: 0.85rem; color: var(--color-text-muted);">FEE BREAKDOWN (Paid / Expected):</strong>${feeBreakdownHtml}</div>
                    ${historyHtml || '<p style="font-size: 0.85rem; color: var(--color-text-muted);">No payments recorded yet.</p>'}
                </div>
            </details>`;
        });
        listContainer.innerHTML = html;
        listContainer.style.display = 'block';
    },

    filterLedgerStudents() {
        const query = document.getElementById('ledger-student-search').value.trim().toLowerCase();
        document.querySelectorAll('.ledger-student-row').forEach(row => {
            const name = row.getAttribute('data-student-name');
            row.style.display = (name && name.includes(query)) ? 'block' : 'none';
        });
    },

    initializeReportsView() {
        document.getElementById('report-class-select').value = '';
        document.getElementById('school-fees-reports-list').innerHTML = '<p style="color: var(--color-text-muted); text-align: center;">Select a class above to view students with outstanding balances.</p>';
        const classes = Store.get('classes') || [];
        const select = document.getElementById('report-class-select');
        select.innerHTML = '<option value="">-- Select a Class to View Debtors --</option>';
        classes.forEach(cls => { select.innerHTML += `<option value="${cls.id}">${esc(cls.name)}</option>`; });
        const feeTypes = Store.get('school_fee_types') || [];
        const payments = Store.get('student_fee_payments') || [];
        let totalExpected = 0, totalCollected = 0;
        classes.forEach(cls => {
            (cls.students || []).forEach(student => {
                feeTypes.forEach(fee => {
                    totalExpected += fee.amount;
                    payments.filter(p => p.studentId === student.id && p.feeId === fee.id).forEach(p => { totalCollected += p.amount; });
                });
            });
        });
        document.getElementById('fees-stat-expected').textContent = `GHS ${(totalExpected / 100).toFixed(2)}`;
        document.getElementById('fees-stat-collected').textContent = `GHS ${(totalCollected / 100).toFixed(2)}`;
        document.getElementById('fees-stat-outstanding').textContent = `GHS ${((totalExpected - totalCollected) / 100).toFixed(2)}`;
    },

    onReportClassChange() {
        const classId = document.getElementById('report-class-select').value;
        const container = document.getElementById('school-fees-reports-list');
        if (!classId) {
            container.innerHTML = '<p style="color: var(--color-text-muted); text-align: center;">Select a class above to view students with outstanding balances.</p>';
            return;
        }
        const classes = Store.get('classes') || [];
        const cls = classes.find(c => c.id === classId);
        if (!cls) return;
        const feeTypes = Store.get('school_fee_types') || [];
        const payments = Store.get('student_fee_payments') || [];
        const debtors = (cls.students || []).map(student => {
            let studentExpected = 0, studentPaid = 0;
            feeTypes.forEach(fee => {
                studentExpected += fee.amount;
                payments.filter(p => p.studentId === student.id && p.feeId === fee.id).forEach(p => { studentPaid += p.amount; });
            });
            return { ...student, expected: studentExpected, paid: studentPaid, outstanding: studentExpected - studentPaid };
        }).filter(s => s.outstanding > 0).sort((a, b) => a.name.localeCompare(b.name));
        if (debtors.length === 0) {
            container.innerHTML = '<p style="color: var(--color-accent); text-align: center; font-weight: 700; padding: 2rem;">🎉 Excellent! All students in this class have fully paid.</p>';
            return;
        }
        let html = '';
        debtors.forEach(s => {
            html += `<div class="settings-row">
                <div><strong style="color: var(--color-primary);">${esc(s.name)}</strong></div>
                <div style="text-align: right;">
                    <div style="font-size: 0.85rem; color: var(--color-text-muted);">Expected: GHS ${(s.expected / 100).toFixed(2)} | Paid: GHS ${(s.paid / 100).toFixed(2)}</div>
                    <div style="font-weight: 700; color: var(--color-danger); font-size: 1.1rem;">Owes: GHS ${(s.outstanding / 100).toFixed(2)}</div>
                </div>
            </div>`;
        });
        container.innerHTML = html;
    },

    // ==========================================
    // ASSESSMENT
    // ==========================================
    switchAssessmentTab(tabName) {
        document.querySelectorAll('.tab-btn').forEach(btn => btn.classList.remove('active'));
        document.getElementById(`tab-assess-${tabName}`).classList.add('active');
        document.getElementById('assessment-setup-view').style.display = tabName === 'setup' ? 'block' : 'none';
        document.getElementById('assessment-scores-view').style.display = tabName === 'scores' ? 'block' : 'none';
        document.getElementById('assessment-reports-view').style.display = tabName === 'reports' ? 'block' : 'none';
        if (tabName === 'setup') this.renderAssessmentSubjects();
        if (tabName === 'scores') this.initializeScoreEntry();
        if (tabName === 'reports') this.initializeReportCards();
    },

    renderAssessmentSubjects() {
        const subjects = Store.get('assessment_subjects') || [];
        const container = document.getElementById('assessment-subjects-list');
        if (subjects.length === 0) {
            container.innerHTML = '<p style="color: var(--color-text-muted); text-align: center; padding: 2rem;">No subjects added yet. Click "+ Add Subject" to start.</p>';
            return;
        }
        let html = '';
        subjects.forEach(subject => {
            html += `
                <div class="subject-card">
                    <div class="subject-header">
                        <span class="subject-name">${esc(subject.name)}</span>
                        <span class="subject-class">${esc(subject.className)}</span>
                    </div>
                    <div class="subject-actions">
                        <button class="btn-edit-subject" onclick="UI.editSubject('${subject.id}')">✏️ Edit</button>
                        <button class="btn-delete-subject" onclick="UI.deleteSubject('${subject.id}')">🗑️ Delete</button>
                    </div>
                </div>`;
        });
        container.innerHTML = html;
    },

    showAddSubjectModal() {
        document.getElementById('subject-modal-title').textContent = 'Add Subject';
        document.getElementById('subject-name').value = '';
        document.getElementById('subject-modal').dataset.editId = '';
        const classes = Store.get('classes') || [];
        const select = document.getElementById('subject-class-select');
        select.innerHTML = '<option value="">-- Select Class --</option>';
        classes.forEach(cls => { select.innerHTML += `<option value="${cls.id}">${esc(cls.name)}</option>`; });
        document.getElementById('subject-modal').style.display = 'flex';
    },

    editSubject(subjectId) {
        const subjects = Store.get('assessment_subjects') || [];
        const subject = subjects.find(s => s.id === subjectId);
        if (!subject) return;
        document.getElementById('subject-modal-title').textContent = 'Edit Subject';
        document.getElementById('subject-name').value = subject.name;
        document.getElementById('subject-modal').dataset.editId = subjectId;
        const classes = Store.get('classes') || [];
        const select = document.getElementById('subject-class-select');
        select.innerHTML = '<option value="">-- Select Class --</option>';
        classes.forEach(cls => {
            const selected = cls.id === subject.classId ? 'selected' : '';
            select.innerHTML += `<option value="${cls.id}" ${selected}>${esc(cls.name)}</option>`;
        });
        document.getElementById('subject-modal').style.display = 'flex';
    },

    closeSubjectModal() { document.getElementById('subject-modal').style.display = 'none'; },

    saveSubject() {
        const name = document.getElementById('subject-name').value.trim();
        const classId = document.getElementById('subject-class-select').value;
        const editId = document.getElementById('subject-modal').dataset.editId;
        if (!name) return alert("Please enter a subject name.");
        if (!classId) return alert("Please select a class.");
        const classes = Store.get('classes') || [];
        const cls = classes.find(c => c.id === classId);
        if (!cls) return;
        const subjects = Store.get('assessment_subjects') || [];
        const sbaComponents = [
            { name: 'Class Test 1', maxScore: 20 },
            { name: 'Group Work', maxScore: 10 },
            { name: 'Class Test 2', maxScore: 20 },
            { name: 'Project Work', maxScore: 10 }
        ];
        const examMaxScore = 100;
        if (editId) {
            const index = subjects.findIndex(s => s.id === editId);
            if (index !== -1) subjects[index] = { ...subjects[index], name, classId, className: cls.name, sbaComponents, examMaxScore };
        } else {
            subjects.push({ id: 'subj_' + Date.now(), name, classId, className: cls.name, sbaComponents, examMaxScore });
        }
        Store.set('assessment_subjects', subjects);
        this.closeSubjectModal();
        this.renderAssessmentSubjects();
        this.toast('Subject saved on every device', 'success');
    },

    deleteSubject(subjectId) {
        this.showConfirm("Delete this subject? This cannot be undone.", () => {
            let subjects = Store.get('assessment_subjects') || [];
            subjects = subjects.filter(s => s.id !== subjectId);
            Store.set('assessment_subjects', subjects);
            this.renderAssessmentSubjects();
            this.toast('Subject deleted', 'danger');
        });
    },

    initializeScoreEntry() {
        document.getElementById('assess-class-select').value = '';
        document.getElementById('assess-subject-select').value = '';
        document.getElementById('assess-cumulative-record-container').style.display = 'none';
        document.getElementById('cumulative-record-table-wrapper').innerHTML = '';
        const classes = Store.get('classes') || [];
        const select = document.getElementById('assess-class-select');
        select.innerHTML = '<option value="">-- Select Class --</option>';
        classes.forEach(cls => { select.innerHTML += `<option value="${cls.id}">${esc(cls.name)}</option>`; });
    },

    onAssessClassChange() {
        const classId = document.getElementById('assess-class-select').value;
        const subjectSelect = document.getElementById('assess-subject-select');
        subjectSelect.innerHTML = '<option value="">-- Select Subject --</option>';
        document.getElementById('assess-cumulative-record-container').style.display = 'none';
        if (!classId) return;
        const subjects = Store.get('assessment_subjects') || [];
        subjects.filter(s => s.classId === classId).forEach(subj => {
            subjectSelect.innerHTML += `<option value="${subj.id}">${esc(subj.name)}</option>`;
        });
    },

    onAssessSubjectChange() {
        const subjectId = document.getElementById('assess-subject-select').value;
        const classId = document.getElementById('assess-class-select').value;
        if (subjectId && classId) this.renderCumulativeRecord(classId, subjectId);
        else document.getElementById('assess-cumulative-record-container').style.display = 'none';
    },

    renderCumulativeRecord(classId, subjectId) {
        const classes = Store.get('classes') || [];
        const cls = classes.find(c => c.id === classId);
        if (!cls) return;
        const subjects = Store.get('assessment_subjects') || [];
        const subject = subjects.find(s => s.id === subjectId);
        if (!subject) return;
        const scores = Store.get('assessment_scores') || [];
        const boys = (cls.students || []).filter(s => !s.gender || s.gender === 'boy').sort((a, b) => a.name.localeCompare(b.name));
        const girls = (cls.students || []).filter(s => s.gender === 'girl').sort((a, b) => a.name.localeCompare(b.name));
        const sortedStudents = [...boys, ...girls];
        if (sortedStudents.length === 0) {
            document.getElementById('cumulative-record-table-wrapper').innerHTML = '<p style="padding: 1rem; text-align: center;">No students in this class.</p>';
            document.getElementById('assess-cumulative-record-container').style.display = 'block';
            return;
        }
        let html = `<table class="cumulative-table"><thead><tr><th>Assessment Component</th><th>Max</th>`;
        sortedStudents.forEach(student => {
            html += `<th>${esc(student.name)}<br><span style="font-size:0.7rem; font-weight:normal;">${!student.gender || student.gender === 'boy' ? '👦' : '👧'}</span></th>`;
        });
        html += `</tr></thead><tbody>`;
        const getScore = (studentId, component) => {
            const s = scores.find(sc => sc.studentId === studentId && sc.subjectId === subjectId && sc.component === component);
            return s ? s.score : '';
        };
        html += `<tr><td>Class Test 1</td><td>20</td>`;
        sortedStudents.forEach(s => { html += `<td><input type="number" class="score-raw-input" id="ct1-${s.id}" data-student="${s.id}" data-comp="ct1" max="20" value="${getScore(s.id, 'ct1')}" oninput="UI.calculateStudentRow('${subjectId}')"></td>`; });
        html += `</tr>`;
        html += `<tr><td>Group Work</td><td>10</td>`;
        sortedStudents.forEach(s => { html += `<td><input type="number" class="score-raw-input" id="gw-${s.id}" data-student="${s.id}" data-comp="gw" max="10" value="${getScore(s.id, 'gw')}" oninput="UI.calculateStudentRow('${subjectId}')"></td>`; });
        html += `</tr>`;
        html += `<tr><td>Class Test 2</td><td>20</td>`;
        sortedStudents.forEach(s => { html += `<td><input type="number" class="score-raw-input" id="ct2-${s.id}" data-student="${s.id}" data-comp="ct2" max="20" value="${getScore(s.id, 'ct2')}" oninput="UI.calculateStudentRow('${subjectId}')"></td>`; });
        html += `</tr>`;
        html += `<tr><td>Project Work</td><td>10</td>`;
        sortedStudents.forEach(s => { html += `<td><input type="number" class="score-raw-input" id="pw-${s.id}" data-student="${s.id}" data-comp="pw" max="10" value="${getScore(s.id, 'pw')}" oninput="UI.calculateStudentRow('${subjectId}')"></td>`; });
        html += `</tr>`;
        html += `<tr class="row-total-sba"><td>Total SBA</td><td>60</td>`;
        sortedStudents.forEach(s => { html += `<td id="cell-total-sba-${s.id}" class="cell-calculated">0</td>`; });
        html += `</tr>`;
        html += `<tr class="row-sba-50"><td>SBA (50%)</td><td>50</td>`;
        sortedStudents.forEach(s => { html += `<td id="cell-sba50-${s.id}" class="cell-calculated">0</td>`; });
        html += `</tr>`;
        html += `<tr><td>Exam Score</td><td>100</td>`;
        sortedStudents.forEach(s => { html += `<td><input type="number" class="score-raw-input" id="exam-${s.id}" data-student="${s.id}" data-comp="exam" max="100" value="${getScore(s.id, 'exam')}" oninput="UI.calculateStudentRow('${subjectId}')"></td>`; });
        html += `</tr>`;
        html += `<tr class="row-exam-50"><td>Exam (50%)</td><td>50</td>`;
        sortedStudents.forEach(s => { html += `<td id="cell-exam50-${s.id}" class="cell-calculated">0</td>`; });
        html += `</tr>`;
        html += `<tr class="row-overall"><td>Overall Score</td><td>100</td>`;
        sortedStudents.forEach(s => { html += `<td id="cell-overall-${s.id}" class="cell-calculated">0</td>`; });
        html += `</tr>`;
        html += `<tr class="row-position"><td>Position</td><td>-</td>`;
        sortedStudents.forEach(s => { html += `<td id="cell-position-${s.id}" class="cell-position">-</td>`; });
        html += `</tr>`;
        html += `</tbody></table>`;
        document.getElementById('cumulative-record-table-wrapper').innerHTML = html;
        document.getElementById('assess-cumulative-record-container').style.display = 'block';
        this.calculateStudentRow(subjectId);
    },

    calculateStudentRow(subjectId) {
        const inputs = document.querySelectorAll('.score-raw-input');
        const studentScores = {};
        inputs.forEach(input => {
            const studentId = input.dataset.student;
            const comp = input.dataset.comp;
            let val = parseFloat(input.value);
            if (isNaN(val) || val < 0) val = 0;
            const max = parseInt(input.getAttribute('max'));
            if (val > max) { val = max; input.value = max; }
            if (!studentScores[studentId]) studentScores[studentId] = { ct1: 0, gw: 0, ct2: 0, pw: 0, exam: 0 };
            studentScores[studentId][comp] = val;
        });
        const studentOverallScores = [];
        for (const [studentId, scores] of Object.entries(studentScores)) {
            const totalSBA = scores.ct1 + scores.gw + scores.ct2 + scores.pw;
            const sba50 = (totalSBA / 60) * 50;
            const exam50 = (scores.exam / 100) * 50;
            const overall = sba50 + exam50;
            document.getElementById(`cell-total-sba-${studentId}`).textContent = totalSBA;
            document.getElementById(`cell-sba50-${studentId}`).textContent = sba50.toFixed(1);
            document.getElementById(`cell-exam50-${studentId}`).textContent = exam50.toFixed(1);
            document.getElementById(`cell-overall-${studentId}`).textContent = overall.toFixed(1);
            studentOverallScores.push({ studentId, overall });
        }
        studentOverallScores.sort((a, b) => b.overall - a.overall);
        let currentRank = 1;
        for (let i = 0; i < studentOverallScores.length; i++) {
            if (i > 0 && studentOverallScores[i].overall < studentOverallScores[i - 1].overall) currentRank = i + 1;
            const suffix = currentRank === 1 ? 'st' : currentRank === 2 ? 'nd' : currentRank === 3 ? 'rd' : 'th';
            document.getElementById(`cell-position-${studentOverallScores[i].studentId}`).textContent = `${currentRank}${suffix}`;
        }
    },

    saveCumulativeScores() {
        const inputs = document.querySelectorAll('.score-raw-input');
        const scores = Store.get('assessment_scores') || [];
        const subjectId = document.getElementById('assess-subject-select').value;
        let savedCount = 0;
        const filteredScores = scores.filter(s => s.subjectId !== subjectId);
        inputs.forEach(input => {
            const studentId = input.dataset.student;
            const comp = input.dataset.comp;
            const score = parseFloat(input.value);
            if (!isNaN(score) && score >= 0) {
                filteredScores.push({
                    id: 'score_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5),
                    studentId, subjectId, component: comp, score
                });
                savedCount++;
            }
        });
        Store.set('assessment_scores', filteredScores);
        this.toast(`Saved ${savedCount} score entries on every device`, 'success');
    },

    initializeReportCards() {
        document.getElementById('assess-report-class-select').value = '';
        document.getElementById('assess-report-student-select-group').style.display = 'none';
        document.getElementById('assess-report-student-select').innerHTML = '<option value="">-- Select Student --</option>';
        document.getElementById('assess-report-card-preview').style.display = 'none';
        const classes = Store.get('classes') || [];
        const select = document.getElementById('assess-report-class-select');
        select.innerHTML = '<option value="">-- Select Class --</option>';
        classes.forEach(cls => { select.innerHTML += `<option value="${cls.id}">${esc(cls.name)}</option>`; });
    },

    onAssessReportClassChange() {
        const classId = document.getElementById('assess-report-class-select').value;
        const studentSelect = document.getElementById('assess-report-student-select');
        const studentGroup = document.getElementById('assess-report-student-select-group');
        const preview = document.getElementById('assess-report-card-preview');
        preview.style.display = 'none';
        studentSelect.innerHTML = '<option value="">-- Select Student --</option>';
        if (!classId) { studentGroup.style.display = 'none'; return; }
        studentGroup.style.display = 'block';
        const classes = Store.get('classes') || [];
        const cls = classes.find(c => c.id === classId);
        if (!cls) return;
        [...(cls.students || [])].sort((a, b) => a.name.localeCompare(b.name)).forEach(student => {
            studentSelect.innerHTML += `<option value="${student.id}">${esc(student.name)}</option>`;
        });
    },

    onReportStudentChange() {
        const studentId = document.getElementById('assess-report-student-select').value;
        const classId = document.getElementById('assess-report-class-select').value;
        if (!studentId || !classId) { document.getElementById('assess-report-card-preview').style.display = 'none'; return; }
        this.generateReportCard(studentId, classId);
    },

    generateReportCard(studentId, classId) {
        const classes = Store.get('classes') || [];
        const cls = classes.find(c => c.id === classId);
        if (!cls) return;
        const student = (cls.students || []).find(s => s.id === studentId);
        if (!student) return;
        const subjects = Store.get('assessment_subjects') || [];
        const scores = Store.get('assessment_scores') || [];
        const classSubjects = subjects.filter(s => s.classId === classId);
        const studentTotals = cls.students.map(s => {
            let studentTotalScore = 0;
            classSubjects.forEach(subject => {
                const sScores = scores.filter(sc => sc.studentId === s.id && sc.subjectId === subject.id);
                const ct1 = sScores.find(x => x.component === 'ct1')?.score || 0;
                const gw = sScores.find(x => x.component === 'gw')?.score || 0;
                const ct2 = sScores.find(x => x.component === 'ct2')?.score || 0;
                const pw = sScores.find(x => x.component === 'pw')?.score || 0;
                const exam = sScores.find(x => x.component === 'exam')?.score || 0;
                studentTotalScore += ((ct1 + gw + ct2 + pw) / 60) * 50 + (exam / 100) * 50;
            });
            return { id: s.id, name: s.name, totalScore: studentTotalScore };
        });
        studentTotals.sort((a, b) => b.totalScore - a.totalScore);
        let overallPosition = 1;
        for (let i = 0; i < studentTotals.length; i++) {
            if (studentTotals[i].id === studentId) { overallPosition = i + 1; break; }
        }
        const suffix = overallPosition === 1 ? 'st' : overallPosition === 2 ? 'nd' : overallPosition === 3 ? 'rd' : 'th';
        const positionString = `${overallPosition}${suffix}`;
        let subjectRows = '';
        classSubjects.forEach(subject => {
            const studentScores = scores.filter(s => s.studentId === studentId && s.subjectId === subject.id);
            const ct1 = studentScores.find(s => s.component === 'ct1')?.score || 0;
            const gw = studentScores.find(s => s.component === 'gw')?.score || 0;
            const ct2 = studentScores.find(s => s.component === 'ct2')?.score || 0;
            const pw = studentScores.find(s => s.component === 'pw')?.score || 0;
            const exam = studentScores.find(s => s.component === 'exam')?.score || 0;
            const sba50 = ((ct1 + gw + ct2 + pw) / 60) * 50;
            const exam50 = (exam / 100) * 50;
            const overall = sba50 + exam50;
            const grade = this.calculateGrade(overall);
            const remark = this.getRemark(grade);
            const allStudentOveralls = cls.students.map(s => {
                const sScores = scores.filter(sc => sc.studentId === s.id && sc.subjectId === subject.id);
                const sTotalSBA = (sScores.find(x => x.component === 'ct1')?.score || 0) + (sScores.find(x => x.component === 'gw')?.score || 0) + (sScores.find(x => x.component === 'ct2')?.score || 0) + (sScores.find(x => x.component === 'pw')?.score || 0);
                const sExam = sScores.find(x => x.component === 'exam')?.score || 0;
                return ((sTotalSBA / 60) * 50) + ((sExam / 100) * 50);
            }).sort((a, b) => b - a);
            const pos = allStudentOveralls.indexOf(overall) + 1;
            const posSuffix = pos === 1 ? 'st' : pos === 2 ? 'nd' : pos === 3 ? 'rd' : 'th';
            subjectRows += `
                <tr>
                    <td>${esc(subject.name)}</td>
                    <td>${sba50.toFixed(1)}</td>
                    <td>${exam50.toFixed(1)}</td>
                    <td>${overall.toFixed(1)}</td>
                    <td>${grade}</td>
                    <td>${esc(remark)}</td>
                    <td>${pos}${posSuffix}</td>
                </tr>`;
        });
        this.lastReportPDF = { subjectRows, positionString };
        const html = `
            <div class="report-card">
                <div class="report-card-header">
                    <img src="images/Mount-Zion-Royal-Complex-Crest.png" alt="School Logo" class="report-logo">
                    <div class="report-school-name">MOUNT ZION ROYAL COMPLEX</div>
                    <div class="report-school-info" contenteditable="true">DISTRICT: [Enter District]</div>
                    <div class="report-school-info" contenteditable="true">REGION: [Enter Region]</div>
                    <div class="report-title" style="border-bottom: 1px solid #000000; margin: 3px 0; padding-bottom: 2px;">LEARNER'S ASSESSMENT REPORT</div>
                </div>
                <table class="report-info-table">
                    <tr>
                        <td><span class="report-info-label">Name:</span> <span class="report-info-value" contenteditable="true">${esc(student.name)}</span></td>
                        <td><span class="report-info-label">Class:</span> <span class="report-info-value" contenteditable="true">${esc(cls.name)}</span></td>
                        <td><span class="report-info-label">Position:</span> <span class="report-info-value" contenteditable="true">${positionString}</span></td>
                    </tr>
                    <tr>
                        <td><span class="report-info-label">Dept:</span> <span class="report-info-value" contenteditable="true">${esc(getDepartment(cls.name))}</span></td>
                        <td><span class="report-info-label">Roll:</span> <span class="report-info-value" contenteditable="true">${cls.students.length}</span></td>
                        <td><span class="report-info-label">Year:</span> <span class="report-info-value" contenteditable="true">2026</span></td>
                    </tr>
                    <tr>
                        <td><span class="report-info-label">Term:</span> <span class="report-info-value" contenteditable="true">1st Term</span></td>
                        <td><span class="report-info-label">Date:</span> <span class="report-info-value" contenteditable="true">${this.getLocalDateStr()}</span></td>
                        <td><span class="report-info-label">Next Term:</span> <span class="report-info-value" contenteditable="true">[Enter Date]</span></td>
                    </tr>
                </table>
                <table class="report-subjects-table">
                    <thead>
                        <tr>
                            <th style="font-weight: 800; color: #000000;">SUBJECT</th>
                            <th style="font-weight: 800; color: #000000;">SBA (50%)</th>
                            <th style="font-weight: 800; color: #000000;">EXAM (50%)</th>
                            <th style="font-weight: 800; color: #000000;">TOTAL (100)</th>
                            <th style="font-weight: 800; color: #000000;">GRADE</th>
                            <th style="font-weight: 800; color: #000000;">REMARK</th>
                            <th style="font-weight: 800; color: #000000;">POS</th>
                        </tr>
                    </thead>
                    <tbody>${subjectRows}</tbody>
                </table>
                <div class="report-bottom-section" style="margin-top: 5px;">
                    <div class="report-remarks-grid" style="display: grid; grid-template-columns: 1fr 1fr; gap: 0.4rem;">
                        <div class="report-remarks-item"><div class="report-remarks-label">ATTENDANCE</div><div class="report-remarks-text" contenteditable="true">Days Present: ___ / ___</div></div>
                        <div class="report-remarks-item"><div class="report-remarks-label">TALENTS & INTEREST</div><div class="report-remarks-text" contenteditable="true">[Enter talents]</div></div>
                        <div class="report-remarks-item"><div class="report-remarks-label">CONDUCT</div>
                            <select class="report-select"><option>Excellent</option><option>Very Good</option><option selected>Good</option><option>Fair</option><option>Needs Improvement</option></select>
                        </div>
                        <div class="report-remarks-item"><div class="report-remarks-label">NEXT TERM'S FEES</div><div class="report-remarks-text" contenteditable="true">GHS [Enter Amount]</div></div>
                        <div class="report-remarks-item" style="grid-column: span 2;"><div class="report-remarks-label">CLASS TEACHER'S REMARK</div><div class="report-remarks-text" contenteditable="true">[Enter class teacher's remark]</div></div>
                        <div class="report-remarks-item" style="grid-column: span 2;"><div class="report-remarks-label">HEADTEACHER'S REMARK</div><div class="report-remarks-text" contenteditable="true">[Enter headteacher's remark]</div></div>
                        <div class="report-remarks-item"><div class="report-remarks-label">ARREARS</div><div class="report-remarks-text" contenteditable="true">GHS [Enter Arrears]</div></div>
                        <div class="report-remarks-item"><div class="report-remarks-label">TOTAL</div><div class="report-remarks-text" contenteditable="true">GHS [Enter Total]</div></div>
                    </div>
                    <div class="report-signature-section">
                        <div class="report-signature-box"><div class="signature-line"></div><div class="report-info-label">HEADTEACHER'S SIGNATURE & STAMP</div></div>
                    </div>
                </div>
                <div style="display: flex; gap: 0.75rem; margin-top: 10px;">
                    <button class="btn-print-report" style="flex: 1;" onclick="UI.downloadReportCard('${student.id}', '${classId}')">⬇️ Download Report</button>
                    <button class="btn-print-report" style="flex: 1;" onclick="window.print()">🖨️ Print Report Card</button>
                </div>
            </div>`;
        document.getElementById('assess-report-card-preview').innerHTML = html;
        document.getElementById('assess-report-card-preview').style.display = 'block';
    },

    downloadReportCard(studentId, classId) {
        const classes = Store.get('classes') || [];
        const cls = classes.find(c => c.id === classId);
        if (!cls) return;
        const student = (cls.students || []).find(s => s.id === studentId);
        if (!student) return;
        const card = document.querySelector('#assess-report-card-preview .report-card');
        if (!card || !this.lastReportPDF) { alert("Please generate the report card first before downloading."); return; }
        const infoNodes = card.querySelectorAll('.report-school-info');
        const rt = card.querySelectorAll('.report-remarks-text');
        const conductSel = card.querySelector('.report-select');
        const data = {
            name: student.name,
            cls: cls.name,
            position: this.lastReportPDF.positionString,
            department: getDepartment(cls.name),
            roll: cls.students.length,
            date: this.getLocalDateStr(),
            nextTerm: '[Enter Date]',
            district: infoNodes[0] ? infoNodes[0].textContent.trim() : 'DISTRICT: [Enter District]',
            region: infoNodes[1] ? infoNodes[1].textContent.trim() : 'REGION: [Enter Region]',
            attendance: rt[0] ? rt[0].textContent.trim() : '',
            talents: rt[1] ? rt[1].textContent.trim() : '',
            nextFees: rt[2] ? rt[2].textContent.trim() : '',
            teacherRemark: rt[3] ? rt[3].textContent.trim() : '',
            headRemark: rt[4] ? rt[4].textContent.trim() : '',
            arrears: rt[5] ? rt[5].textContent.trim() : '',
            total: rt[6] ? rt[6].textContent.trim() : '',
            conduct: conductSel ? conductSel.value : 'Good',
            subjectRows: this.lastReportPDF.subjectRows
        };
        generatePDFFromHtml(buildReportCardPDFHtml(data), `Report_Card_${student.name.replace(/\s+/g, '_')}.pdf`);
    },

    calculateGrade(score) {
        if (score >= 80) return 1;
        if (score >= 70) return 2;
        if (score >= 60) return 3;
        if (score >= 50) return 4;
        if (score >= 45) return 5;
        if (score >= 40) return 6;
        if (score >= 35) return 7;
        if (score >= 30) return 8;
        return 9;
    },

    getRemark(grade) {
        const remarks = { 1: 'Excellent', 2: 'Very Good', 3: 'Good', 4: 'Credit', 5: 'Pass', 6: 'Pass', 7: 'Weak Pass', 8: 'Weak', 9: 'Very Weak' };
        return remarks[grade] || 'N/A';
    }
};

window.UI = UI;