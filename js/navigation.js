// js/navigation.js — back-stack state & scroll restoration.
// Loads AFTER logic.js, finance.js, exams.js, exams-cloud.js and BEFORE app.js.
// Guarantees: list → detail → Back returns to the exact previous view with the
// same filters, search, class/term/year, tab, selections and scroll position.
console.log("🧭 navigation.js active — state & scroll restoration");

(function () {
    if (!window.UI) { console.warn('navigation: UI missing'); return; }

    const KEY = 'alpha_nav_stack_v1';
    let stack = [];          // [{key, screen, state, scroll}]
    let idx = -1;
    let restoring = false;
    let inPerform = false;
    let booted = false;
    let scrollToken = 0;

    const orig = {};
    const $ = id => document.getElementById(id);
    const screenEl = () => $(UI.currentScreen);

    // ---------- view identity ----------
    function currentKey() {
        const s = UI.currentScreen;
        if (s === 'exams-screen' && UI.exams) return 'exams:' + (UI.exams.view === 'class' ? 'class:' + UI.exams.classId : 'classes');
        if (s === 'finance-screen' && UI.fin) return 'finance:' + (UI.fin.tab || 'classlist');
        if (s === 'class-portal-screen') return 'portal:' + (UI.currentClassId || '');
        if (s === 'assessment-screen') return 'assessment:' + activeTab('tab-assess-');
        if (s === 'toiletries-screen') return 'toiletries:' + activeTab('tab-');
        if (s === 'school-fees-screen') return 'fees:' + activeTab('tab-fees-');
        return s || 'login-screen';
    }
    function activeTab(prefix) {
        const b = [...document.querySelectorAll('.tab-btn.active')].find(x => (x.id || '').startsWith(prefix));
        return b ? b.id.slice(prefix.length) : '';
    }

    // ---------- state capture ----------
    function snapFin(f) {
        if (!f) return null;
        return {
            tab: f.tab, year: f.year, term: f.term, classId: f.classId, search: f.search,
            status: f.status || '', sort: f.sort || '', repClass: f.repClass || '', setupClass: f.setupClass || '',
            selected: [...(f.selected || [])]
        };
    }
    function snapExams(x) {
        if (!x) return null;
        return {
            view: x.view, classId: x.classId, search: x.search, year: x.year, term: x.term, type: x.type,
            subSearch: x.subSearch, sort: x.sort, status: x.status, setupClass: x.setupClass || '',
            selected: [...(x.selected || [])]
        };
    }
    function captureState() {
        const st = { classId: UI.currentClassId || null, inputs: {}, checks: {}, tabs: [] };
        st.fin = snapFin(UI.fin);
        st.exams = snapExams(UI.exams);
        const scr = screenEl();
        if (scr) {
            scr.querySelectorAll('input[id], select[id], textarea[id]').forEach(el => {
                if (el.type === 'checkbox' || el.type === 'radio') st.checks[el.id] = el.checked;
                else st.inputs[el.id] = el.value;
            });
        }
        st.tabs = [...document.querySelectorAll('.tab-btn.active')].map(b => b.id).filter(Boolean);
        return st;
    }

    // ---------- scroll capture ----------
    function keyFor(el, root) {
        if (el.id) return '#' + el.id;
        const path = [];
        let n = el;
        while (n && n !== root && n.parentElement) {
            const p = n.parentElement;
            const cls = (typeof n.className === 'string' && n.className.trim())
                ? '.' + n.className.trim().split(/\s+/).join('.')
                : n.tagName.toLowerCase();
            path.unshift(cls + '@' + [...p.children].indexOf(n));
            n = p;
        }
        return path.join('>');
    }
    function resolveKey(k, root) {
        if (k.startsWith('#')) return $(k.slice(1));
        let n = root;
        for (const seg of k.split('>')) {
            const i = parseInt(seg.slice(seg.lastIndexOf('@') + 1), 10);
            if (!n || !n.children[i]) return null;
            n = n.children[i];
        }
        return n;
    }
    function captureScroll() {
        const list = [{ k: '@win', top: window.scrollY, left: window.scrollX }];
        const scr = screenEl();
        if (scr) {
            scr.querySelectorAll('*').forEach(el => {
                if (el.scrollTop > 0 || el.scrollLeft > 0) {
                    const cs = getComputedStyle(el);
                    if (/(auto|scroll)/.test(cs.overflowY + ' ' + cs.overflowX)) {
                        list.push({ k: keyFor(el, scr), top: el.scrollTop, left: el.scrollLeft });
                    }
                }
            });
        }
        return list;
    }
    function scheduleScroll(list) {
        if (!list) return;
        const token = ++scrollToken;
        const apply = () => {
            if (token !== scrollToken) return;
            const scr = screenEl();
            list.forEach(s => {
                if (s.k === '@win') window.scrollTo(s.left || 0, s.top || 0);
                else if (scr) {
                    const el = resolveKey(s.k, scr);
                    if (el) { el.scrollTop = s.top || 0; el.scrollLeft = s.left || 0; }
                }
            });
        };
        requestAnimationFrame(() => requestAnimationFrame(apply));
        setTimeout(apply, 140);
        setTimeout(apply, 420);
    }

    // ---------- stack ----------
    function makeEntry() { return { key: currentKey(), screen: UI.currentScreen, state: captureState(), scroll: captureScroll() }; }
    function snapshotCurrent() {
        if (idx >= 0 && stack[idx]) { stack[idx].state = captureState(); stack[idx].scroll = captureScroll(); persist(); }
    }
    function persist() {
        try { sessionStorage.setItem(KEY, JSON.stringify({ stack: stack.slice(-25), idx: Math.min(idx, 24) })); } catch (e) {}
    }
    function loadPersisted() {
        try { const d = JSON.parse(sessionStorage.getItem(KEY) || 'null'); if (d && Array.isArray(d.stack)) { stack = d.stack; idx = d.idx; } } catch (e) {}
    }

    // ---------- forward navigation ----------
    function perform(fn, args) {
        if (restoring || inPerform) return fn.apply(UI, args);
        inPerform = true;
        snapshotCurrent();
        const beforeLen = history.length;
        let r;
        try { r = fn.apply(UI, args); } finally { inPerform = false; }
        const entry = makeEntry();
        stack = stack.slice(0, idx + 1);
        stack.push(entry);
        idx = stack.length - 1;
        const pushed = history.length > beforeLen;
        try {
            if (pushed) history.replaceState({ navIdx: idx }, '', '#' + entry.key);
            else history.pushState({ navIdx: idx }, '', '#' + entry.key);
        } catch (e) {}
        persist();
        return r;
    }

    // ---------- restore ----------
    function setActiveSidebar(mod) {
        document.querySelectorAll('.sidebar-link').forEach(l => {
            const oc = l.getAttribute('onclick') || '';
            const dm = l.getAttribute('data-module') ||
                (oc.includes('finance') ? 'finance' : oc.includes('exams') ? 'exams' : oc.includes('feeding-fee') ? 'feeding-fee' :
                 oc.includes('assessment') ? 'assessment' : oc.includes('toiletries') ? 'toiletries' : oc.includes('openAdminSettings') ? 'admin-settings' : '');
            l.classList.toggle('active', dm === mod);
        });
    }
    function reviveFin(s) {
        if (!s) return {};
        const o = { ...s }; o.selected = new Set(s.selected || []); return o;
    }
    function reviveExams(s) {
        if (!s) return {};
        const o = { ...s }; o.selected = new Set(s.selected || []); return o;
    }
    function restoreInputs(st) {
        if (!st) return;
        Object.entries(st.inputs || {}).forEach(([id, v]) => { const el = $(id); if (el) el.value = v; });
        Object.entries(st.checks || {}).forEach(([id, v]) => { const el = $(id); if (el) el.checked = !!v; });
    }
    function fire(id, fn) { const el = $(id); if (el && typeof UI[fn] === 'function') UI[fn](); }

    function rehydrateAssessment(st) {
        const tab = (st.tabs || []).find(t => t.startsWith('tab-assess-'));
        const name = tab ? tab.slice('tab-assess-'.length) : 'setup';
        UI.switchAssessmentTab(name);
        restoreInputs(st);
        if (name === 'scores') { fire('assess-class-select', 'onAssessClassChange'); restoreInputs(st); fire('assess-subject-select', 'onAssessSubjectChange'); }
        if (name === 'reports') { fire('assess-report-class-select', 'onAssessReportClassChange'); restoreInputs(st); fire('assess-report-student-select', 'onReportStudentChange'); }
        restoreInputs(st);
    }
    function rehydrateToiletries(st) {
        const tab = (st.tabs || []).find(t => ['tab-required', 'tab-checklist', 'tab-compliance'].includes(t));
        const name = tab ? tab.slice(4) : 'required';
        UI.switchToiletriesTab(name);
        restoreInputs(st);
        if (name === 'checklist') { UI.renderToiletriesChecklist(); restoreInputs(st); if (st.inputs['toiletry-checklist-search']) UI.filterToiletriesChecklist(); }
    }
    function rehydrateFees(st) {
        const tab = (st.tabs || []).find(t => t.startsWith('tab-fees-'));
        const name = tab ? tab.slice('tab-fees-'.length) : 'setup';
        UI.switchSchoolFeesTab(name);
        restoreInputs(st);
        if (name === 'payment') { fire('payment-class-select', 'onPaymentClassChange'); restoreInputs(st); UI.filterPaymentStudents(); }
        if (name === 'ledger') { fire('ledger-class-select', 'onLedgerClassChange'); restoreInputs(st); UI.filterLedgerStudents(); }
        if (name === 'reports') { fire('report-class-select', 'onReportClassChange'); restoreInputs(st); }
    }

    function applyEntry(en) {
        if (!en) return;
        restoring = true;
        const st = en.state || {};
        const scr = en.screen;
        try {
            if (scr === 'exams-screen' && UI.exams) {
                if (orig.openExams) orig.openExams.call(UI);
                Object.assign(UI.exams, reviveExams(st.exams));
                if (UI.renderExams) UI.renderExams();
                setActiveSidebar('exams');
            } else if (scr === 'finance-screen' && UI.fin) {
                if (orig.openFinance) orig.openFinance.call(UI); else UI.navigateToModule('finance');
                Object.assign(UI.fin, reviveFin(st.fin));
                if (UI.switchFinanceTab) UI.switchFinanceTab(UI.fin.tab || 'classlist');
                else if (UI.renderFinanceDashboard) UI.renderFinanceDashboard();
                setActiveSidebar('finance');
            } else if (scr === 'class-portal-screen') {
                UI.currentClassId = st.classId || UI.currentClassId;
                try { sessionStorage.setItem('currentClassId', UI.currentClassId); } catch (e) {}
                orig.navigateTo.call(UI, 'class-portal-screen', false);
                const q = (st.inputs && st.inputs['student-search']) || '';
                const el = $('student-search'); if (el) el.value = q;
                UI.renderClassPortal(UI.currentClassId, q);
                setActiveSidebar('feeding-fee');
            } else if (scr === 'dashboard-screen') {
                orig.navigateTo.call(UI, 'dashboard-screen', false);
                UI.renderDashboard();
                setActiveSidebar('feeding-fee');
            } else if (scr === 'admin-settings-screen') {
                orig.navigateTo.call(UI, 'admin-settings-screen', false);
                UI.renderAdminSettings(); UI.renderReportsList();
                setActiveSidebar('admin-settings');
            } else if (scr === 'assessment-screen') {
                orig.navigateToModule.call(UI, 'assessment');
                rehydrateAssessment(st);
                setActiveSidebar('assessment');
            } else if (scr === 'toiletries-screen') {
                orig.navigateToModule.call(UI, 'toiletries');
                rehydrateToiletries(st);
                setActiveSidebar('toiletries');
            } else if (scr === 'school-fees-screen') {
                orig.navigateToModule.call(UI, 'school-fees');
                rehydrateFees(st);
                setActiveSidebar('finance');
            } else {
                orig.navigateTo.call(UI, scr, false);
            }
            restoreInputs(st);
            scheduleScroll(en.scroll);
        } catch (e) {
            console.warn('navigation restore fallback:', e);
        } finally {
            restoring = false;
        }
    }

    // ---------- popstate (replaces default reset-to-dashboard) ----------
    UI.handlePopState = function (e) {
        const s = e && e.state;
        let target = (s && typeof s.navIdx === 'number') ? s.navIdx : -1;
        if (target < 0 || !stack[target]) {
            const hashKey = (location.hash || '').replace('#', '');
            target = stack.findIndex(x => x.key === hashKey);
        }
        if (target < 0 || !stack[target]) {
            // Unknown history entry: stay put instead of resetting to home.
            if (idx >= 0 && stack[idx]) { try { history.replaceState({ navIdx: idx }, '', '#' + stack[idx].key); } catch (err) {} }
            return;
        }
        snapshotCurrent();
        idx = target;
        applyEntry(stack[idx]);
        persist();
    };

    // ---------- in-app Back buttons ----------
    function backTo(fallbackKey, fallbackFn) {
        if (idx > 0) { history.back(); return; }
        const saved = [...stack].reverse().find(x => x.key === fallbackKey);
        perform(fallbackFn, []);
        if (saved) { stack[idx].state = saved.state; stack[idx].scroll = saved.scroll; applyEntry(stack[idx]); persist(); }
    }

    // ---------- wrap navigation entry points ----------
    ['navigateTo', 'navigateToModule', 'openAdminSettings', 'openClassPortal', 'openExams', 'exmOpenClass', 'openFinance']
        .forEach(name => {
            if (typeof UI[name] !== 'function') return;
            orig[name] = UI[name];
            UI[name] = function (...a) { return perform(orig[name], a); };
        });

    if (typeof UI.goBackToDashboard === 'function') {
        orig.goBackToDashboard = UI.goBackToDashboard;
        UI.goBackToDashboard = function () {
            try { sessionStorage.removeItem('currentClassId'); } catch (e) {}
            backTo('dashboard-screen', () => { orig.navigateTo.call(UI, 'dashboard-screen', false); UI.renderDashboard(); setActiveSidebar('feeding-fee'); UI.currentScreen = 'dashboard-screen'; });
        };
    }
    if (typeof UI.goBackFromSettings === 'function') {
        orig.goBackFromSettings = UI.goBackFromSettings;
        UI.goBackFromSettings = function () {
            const dest = (UI.fin ? 'finance:classlist' : 'dashboard-screen');
            backTo(dest, () => orig.goBackFromSettings.call(UI));
        };
    }
    if (typeof UI.exmBack === 'function') {
        orig.exmBack = UI.exmBack;
        UI.exmBack = function () {
            if (idx > 0 && stack[idx - 1] && stack[idx - 1].key.startsWith('exams:')) { history.back(); return; }
            backTo('exams:classes', () => orig.exmBack.call(UI));
        };
    }

    // ---------- preserve scroll across same-view re-renders ----------
    function preserveRender(name) {
        if (typeof UI[name] !== 'function') return;
        const o = UI[name];
        orig[name] = o;
        UI[name] = function (...a) {
            if (restoring) return o.apply(this, a);
            const sc = captureScroll();
            const r = o.apply(this, a);
            scheduleScroll(sc);
            return r;
        };
    }
    ['renderDashboard', 'renderClassPortal', 'renderFinanceDashboard', 'renderExams',
     'renderToiletriesChecklist', 'renderComplianceReport',
     'finSet', 'finRepClass', 'finSetupClass', 'exmSet', 'exmSubSet', 'exmToggle', 'exmClearSel', 'exmPage']
        .forEach(preserveRender);

    if (typeof UI.finSubmitPayment === 'function') {
        const o = UI.finSubmitPayment;
        UI.finSubmitPayment = async function (...a) {
            const sc = captureScroll();
            const r = await o.apply(this, a);
            scheduleScroll(sc);
            return r;
        };
    }

    // ---------- session boundaries ----------
    if (typeof UI.handleLogin === 'function') {
        const o = UI.handleLogin;
        UI.handleLogin = async function (...a) {
            stack = []; idx = -1;
            try { sessionStorage.removeItem(KEY); } catch (e) {}
            return o.apply(this, a);
        };
    }
    if (typeof UI.logout === 'function') {
        const o = UI.logout;
        UI.logout = function (...a) {
            try { sessionStorage.removeItem(KEY); } catch (e) {}
            return o.apply(this, a);
        };
    }

    // ---------- boot: seed initial history entry & restore after refresh ----------
    function boot() {
        if (booted) return;
        const scr = screenEl();
        if (!scr || scr.style.display === 'none') return;
        booted = true;
        loadPersisted();
        const key = currentKey();
        const top = stack[idx];
        if (top && top.key === key) {
            try { history.replaceState({ navIdx: idx }, '', '#' + key); } catch (e) {}
            applyEntry(top);
        } else {
            stack = [makeEntry()]; idx = 0;
            try { history.replaceState({ navIdx: 0 }, '', '#' + key); } catch (e) {}
            persist();
        }
    }
    if (typeof UI.init === 'function') {
        const o = UI.init;
        UI.init = function (...a) { const r = o.apply(this, a); boot(); return r; };
    }
    window.addEventListener('load', () => setTimeout(boot, 600));
})();