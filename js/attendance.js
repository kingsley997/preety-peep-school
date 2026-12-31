// js/attendance.js — Attendance module: overview, charts, class cards, mark register,
// history, reports, student term view. Reads classes/students/teachers from the shared
// SchoolData source of truth (canonical 14 classes). Loads AFTER navigation.js, BEFORE app.js.
console.log("✅ attendance.js loaded successfully!");

(function () {
    if (!window.UI) { console.warn('attendance: UI missing'); return; }

    const S = {
        view: 'overview', tab: 'today',
        date: '', year: '', term: 0, level: 'All', search: '',
        markClass: '', draft: {}, markSearch: '', markFilter: 'all',
        histClass: '', histFrom: '', histTo: '', histMode: 'table',
        repClass: '', studentClass: '', studentId: '',
        scroll: {}
    };
    UI.att = S;

    const esc = window.esc || (s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'));
    const $ = id => document.getElementById(id);
    const pad = n => String(n).padStart(2, '0');
    const dstr = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12, 0, 0); };
    const todayStr = () => dstr(new Date());
    const fmt = s => parse(s).toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' });
    const fmtShort = s => parse(s).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
    const nowTime = () => new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    const officer = () => (UI.currentSession && UI.currentSession.username) || 'Teacher';
    const role = () => (UI.currentSession && UI.currentSession.role) || 'admin';

    const HOL = new Set(['2026-01-01', '2026-03-06', '2026-04-03', '2026-04-06', '2026-05-01', '2026-07-01', '2026-09-21', '2026-12-04', '2026-12-25', '2026-12-26', '2025-12-25', '2025-12-26', '2025-09-22']);
    const isWeekend = s => { const d = parse(s).getDay(); return d === 0 || d === 6; };
    const isHoliday = s => HOL.has(s);
    const isFuture = s => parse(s) > parse(todayStr());
    const isSchoolDay = s => !isWeekend(s) && !isHoliday(s) && !isFuture(s);

    function lastSchoolDays(n) {
        const out = []; const d = new Date();
        while (out.length < n) { const s = dstr(d); if (isSchoolDay(s)) out.unshift(s); d.setDate(d.getDate() - 1); }
        return out;
    }
    function prevSchoolDay(s) { const d = parse(s); do { d.setDate(d.getDate() - 1); } while (!isSchoolDay(dstr(d))); return dstr(d); }
    function nextDay(s) { const d = parse(s); d.setDate(d.getDate() + 1); return dstr(d); }
    function prevDay(s) { const d = parse(s); d.setDate(d.getDate() - 1); return dstr(d); }
    function termOf(s) { const d = parse(s), m = d.getMonth(), y = d.getFullYear(); if (m >= 8) return { term: 1, year: `${y}/${y + 1}` }; if (m <= 3) return { term: 2, year: `${y - 1}/${y}` }; return { term: 3, year: `${y - 1}/${y}` }; }
    function years() { const y = new Date().getFullYear(); return [`${y - 1}/${y}`, `${y}/${y + 1}`, `${y + 1}/${y + 2}`]; }

    // Canonical 14 classes / 4 levels — same names, teachers and live counts as every other section.
    const CLASSES = (window.SchoolData ? SchoolData.list() : [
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
    ]).map(c => ({ id: c.id, name: c.name, level: c.group || c.level, teacher: c.teacher }));
    const LEVELS = ['Pre-School', 'Lower Primary', 'Upper Primary', 'JHS'];
    const cls = id => CLASSES.find(c => c.id === id);
    // js/attendance.js — REPLACE the existing `const SCHOOL = { ... };` line with:
    const SCHOOL = window.SchoolInfoProxy ? SchoolInfoProxy() : { name: 'MOUNT ZION ROYAL COMPLEX', address: 'P.O. Box 128, Kasoa, Central Region', phone: '+233 24 000 0000', logo: 'images/Mount-Zion-Royal-Complex-Crest.png' };
    const REASONS = ['Sick', 'Family issue', 'Travel', 'No excuse', 'Other'];
    let rngState = 20260101;
    const rnd = () => { rngState = (rngState * 1103515245 + 12345) & 0x7fffffff; return rngState; };

    const records = () => Store.get('att_records') || {};
    const key = (d, c) => d + '|' + c;
    const getRec = (d, c) => records()[key(d, c)] || null;

    // Single source of truth: students come live from the shared classes store.
    function rosterOf(cid) {
        const live = (Store.get('classes') || []).find(c => c.id === cid);
        return ((live && live.students) || []).map(s => ({
            id: s.id, sid: s.sid || ('MZRC-' + String(s.id).slice(-4)),
            name: s.name, gender: s.gender || 'boy', phone: s.phone || '024 000 0000'
        }));
    }

    // Seed realistic history ONLY for classes that already have real students.
    // No mock students are created; if the school is empty we wait until students exist.
    function seed() {
        if (Store.get('att_seeded')) return;
        const withStudents = CLASSES.filter(c => rosterOf(c.id).length > 0);
        if (!withStudents.length) return;
        rngState = 20260101;
        const REC = {};
        const days = lastSchoolDays(22);
        withStudents.forEach((c, ci) => {
            const roster = rosterOf(c.id);
            days.forEach((d, di) => {
                const isLast = di === days.length - 1;
                if (isLast && (c.id === 'class_basic2' || c.id === 'class_jhs2' || c.id === 'class_kg2')) return;
                const entries = {};
                roster.forEach(s => {
                    let status = 'present', reason = '', arrival = '';
                    const r = rnd();
                    if (r % 19 === 0) { status = 'absent'; reason = REASONS[rnd() % 4]; }
                    else if (r % 23 === 0) { status = 'late'; arrival = '08:' + pad(5 + rnd() % 40); }
                    else if (r % 41 === 0) { status = 'excused'; reason = 'Sick'; }
                    entries[s.id] = { status, reason, arrival };
                });
                if (isLast && c.id === 'class_basic4' && roster.length >= 4) {
                    const n = roster.length;
                    roster.forEach((s, si) => {
                        entries[s.id] = {
                            status: si < n - 4 ? 'present' : si < n - 2 ? 'absent' : si < n - 1 ? 'late' : 'excused',
                            reason: si >= n - 4 && si < n - 2 ? 'Sick' : si === n - 1 ? 'Travel' : '',
                            arrival: si === n - 2 ? '08:20' : ''
                        };
                    });
                }
                REC[key(d, c.id)] = { date: d, classId: c.id, className: c.name, teacher: c.teacher, entries, markedBy: c.teacher, markedAt: '08:' + pad(5 + ci) };
            });
        });
        Store.set('att_records', REC);
        Store.set('att_seeded', true);
    }

    // ---------- stats ----------
    function countsFor(d, cid) {
        const rec = getRec(d, cid);
        const roster = rosterOf(cid);
        const out = { present: 0, absent: 0, late: 0, excused: 0, marked: !!rec, total: roster.length, markedBy: rec ? rec.markedBy : '', markedAt: rec ? rec.markedAt : '', editedBy: rec ? rec.editedBy : '', editedAt: rec ? rec.editedAt : '' };
        if (rec) roster.forEach(s => { const e = rec.entries[s.id] || { status: 'present' }; out[e.status] = (out[e.status] || 0) + 1; });
        out.rate = rate(out.present, out.absent, out.late);
        return out;
    }
    function rate(p, a, l) { const den = p + a + l; return den ? Math.round(p / den * 1000) / 10 : 0; }
    function filteredClasses() {
        let list = CLASSES.filter(c => S.level === 'All' || c.level === S.level);
        if (S.search) { const q = S.search.toLowerCase(); list = list.filter(c => c.name.toLowerCase().includes(q) || c.teacher.toLowerCase().includes(q)); }
        if (role() === 'teacher') { const u = officer().toLowerCase(); list = list.slice().sort((a, b) => (b.teacher.toLowerCase().includes(u) ? 1 : 0) - (a.teacher.toLowerCase().includes(u) ? 1 : 0)); }
        return list;
    }
    function overviewStats(d, list) {
        const t = { total: 0, present: 0, absent: 0, late: 0, excused: 0, markedClasses: 0 };
        list.forEach(c => { const s = countsFor(d, c.id); t.total += s.total; t.present += s.present; t.absent += s.absent; t.late += s.late; t.excused += s.excused; if (s.marked) t.markedClasses++; });
        t.rate = rate(t.present, t.absent, t.late);
        return t;
    }
    function studentTermStats(cid, sid) {
        const recs = records(); const out = { present: 0, absent: 0, late: 0, excused: 0, total: 0, absentDates: [], byDate: {} };
        Object.values(recs).forEach(r => {
            if (r.classId !== cid) return;
            const t = termOf(r.date); if (t.term !== S.term || t.year !== S.year) return;
            const e = r.entries[sid]; if (!e) return;
            out[e.status]++; out.total++; out.byDate[r.date] = e.status;
            if (e.status === 'absent') out.absentDates.push(r.date);
        });
        out.rate = rate(out.present, out.absent, out.late);
        out.absentDates.sort();
        return out;
    }

    // ---------- chrome / sidebar ----------
    function ensureChrome() {
        if (!$('attendance-screen')) {
            const scr = document.createElement('div');
            scr.id = 'attendance-screen'; scr.style.display = 'none';
            ($('app') || document.body).appendChild(scr);
        }
        if (!$('att-tip')) { const t = document.createElement('div'); t.id = 'att-tip'; document.body.appendChild(t); }
    }
    function ensureSidebar() {
        const nav = document.querySelector('.sidebar-nav');
        if (!nav || nav.querySelector('[data-module="attendance"]')) return;
        const a = document.createElement('a');
        a.href = '#'; a.className = 'sidebar-link'; a.setAttribute('data-module', 'attendance');
        a.setAttribute('onclick', 'UI.openAttendance(); return false;');
        a.innerHTML = '<span class="sidebar-icon">🗓️</span><span class="sidebar-text">Attendance</span>';
        const links = [...nav.querySelectorAll('.sidebar-link')];
        const assess = links.find(l => (l.getAttribute('onclick') || '').includes('assessment'));
        const fin = links.find(l => (l.getAttribute('onclick') || '').includes('finance'));
        if (assess) assess.after(a); else if (fin) nav.insertBefore(a, fin); else nav.appendChild(a);
    }
    function syncActive() {
        const on = UI.currentScreen === 'attendance-screen';
        document.querySelectorAll('.sidebar-link').forEach(l => { if (l.getAttribute('data-module') === 'attendance') l.classList.toggle('active', on); });
    }
    function hideOthers() {
        ['dashboard-screen', 'school-fees-screen', 'finance-screen', 'assessment-screen', 'exams-screen', 'toiletries-screen', 'class-portal-screen', 'admin-settings-screen', 'setup-screen', 'login-screen', 'forgot-password-screen'].forEach(id => { const el = $(id); if (el) el.style.display = 'none'; });
    }

    // ---------- tooltip ----------
    let tipBound = false;
    function bindTip() {
        if (tipBound) return; tipBound = true;
        const tip = $('att-tip');
        document.addEventListener('mouseover', e => { const t = e.target.closest && e.target.closest('[data-tip]'); if (t) { tip.textContent = t.getAttribute('data-tip'); tip.classList.add('show'); } });
        document.addEventListener('mousemove', e => { if (tip.classList.contains('show')) { tip.style.left = Math.min(e.clientX + 14, innerWidth - 180) + 'px'; tip.style.top = (e.clientY + 16) + 'px'; } });
        document.addEventListener('mouseout', e => { const t = e.target.closest && e.target.closest('[data-tip]'); if (t) tip.classList.remove('show'); });
    }

    // ---------- charts ----------
    function donut(st) {
        const segs = [['Present', st.present, 'var(--color-success,#059669)'], ['Absent', st.absent, 'var(--color-danger,#dc2626)'], ['Late', st.late, 'var(--color-warning,#d97706)'], ['Excused', st.excused, 'var(--color-info,#2563eb)']];
        const total = segs.reduce((s, x) => s + x[1], 0) || 1;
        const r = 52, C = 2 * Math.PI * r; let off = 0; let circles = '';
        segs.forEach(([label, val, color]) => {
            if (!val) return; const len = val / total * C;
            circles += `<circle cx="70" cy="70" r="${r}" fill="none" stroke="${color}" stroke-width="20" stroke-dasharray="${len.toFixed(2)} ${(C - len).toFixed(2)}" stroke-dashoffset="${(-off).toFixed(2)}" transform="rotate(-90 70 70)" data-tip="${label}: ${val} (${Math.round(val / total * 100)}%)"></circle>`;
            off += len;
        });
        const legend = segs.map(([l, v, c]) => `<span class="att-leg"><i style="background:${c}"></i>${l} <b>${v}</b></span>`).join('');
        return `<div class="att-chart-card"><h3>Today's Breakdown</h3><div class="att-donut-wrap">
            <svg viewBox="0 0 140 140" class="att-donut"><circle cx="70" cy="70" r="${r}" fill="none" stroke="var(--color-bg,#f6f1e7)" stroke-width="20"></circle>${circles}
            <text x="70" y="66" class="att-donut-pct">${st.rate}%</text><text x="70" y="84" class="att-donut-lbl">Present</text></svg>
            <div class="att-legend">${legend}</div></div></div>`;
    }
    function lineChart(days) {
        const W = 480, H = 200, pad = 34;
        const vals = days.map(d => overviewStats(d, filteredClasses()).rate);
        const max = 100, bw = (W - pad * 2) / Math.max(days.length - 1, 1);
        const pts = vals.map((v, i) => [pad + i * bw, H - 28 - (v / max) * (H - 60)]);
        const poly = pts.map(p => p.join(',')).join(' ');
        const area = `M ${pts[0][0]} ${H - 28} ` + pts.map(p => 'L ' + p.join(' ')).join(' ') + ` L ${pts[pts.length - 1][0]} ${H - 28} Z`;
        const dots = pts.map((p, i) => `<circle cx="${p[0]}" cy="${p[1]}" r="4.5" style="fill:var(--color-primary,#0f172a)" data-tip="${fmtShort(days[i])}: ${vals[i]}%"></circle><text x="${p[0]}" y="${H - 10}" class="att-axis-lbl">${parse(days[i]).toLocaleDateString('en-GB', { weekday: 'short' })}</text>`).join('');
        const grid = [0, 25, 50, 75, 100].map(g => { const y = H - 28 - (g / max) * (H - 60); return `<line x1="${pad}" y1="${y}" x2="${W - pad}" y2="${y}" class="att-grid"/><text x="${pad - 6}" y="${y + 3}" class="att-axis-y">${g}</text>`; }).join('');
        return `<div class="att-chart-card"><h3>Attendance Rate — Last 7 School Days</h3>
            <svg viewBox="0 0 ${W} ${H}" class="att-line">${grid}<path d="${area}" style="fill:var(--color-primary,#0f172a);opacity:.10"/><polyline points="${poly}" fill="none" style="stroke:var(--color-primary,#0f172a)" stroke-width="2.5" stroke-linejoin="round"/>${dots}</svg></div>`;
    }
    function hbar(d) {
        const list = filteredClasses().map(c => ({ c, s: countsFor(d, c.id) })).filter(x => x.s.marked).sort((a, b) => b.s.rate - a.s.rate);
        if (!list.length) return `<div class="att-chart-card"><h3>Attendance % by Class</h3><p class="att-empty">No classes marked for this date yet.</p></div>`;
        const rows = list.map(({ c, s }) => {
            const low = s.rate < 85; const color = s.rate < 70 ? 'var(--color-danger,#dc2626)' : low ? 'var(--color-warning,#d97706)' : 'var(--color-primary,#0f172a)';
            return `<div class="att-hrow" data-tip="${esc(c.name)}: ${s.rate}% (${s.present}/${s.present + s.absent + s.late})"><span class="att-hname">${esc(c.name)}</span><div class="att-htrack"><i style="width:${s.rate}%;background:${color}"></i></div><span class="att-hval" style="color:${color}">${s.rate}%</span></div>`;
        }).join('');
        return `<div class="att-chart-card"><h3>Attendance % by Class (Today)</h3><div class="att-hbars">${rows}</div><p class="att-note">Classes below 85% are highlighted amber / red.</p></div>`;
    }
    function heatmap(d) {
        const base = parse(d); const y = base.getFullYear(), m = base.getMonth();
        const first = new Date(y, m, 1); const startDow = (first.getDay() + 6) % 7;
        const dim = new Date(y, m + 1, 0).getDate();
        let cells = '';
        for (let i = 0; i < startDow; i++) cells += '<span class="att-hm-cell empty"></span>';
        for (let day = 1; day <= dim; day++) {
            const s = `${y}-${pad(m + 1)}-${pad(day)}`;
            if (!isSchoolDay(s)) { cells += `<span class="att-hm-cell off" data-tip="${fmtShort(s)} · ${isFuture(s) ? 'Upcoming' : isHoliday(s) ? 'Holiday' : 'Weekend'}">${day}</span>`; continue; }
            const st = overviewStats(s, CLASSES); const r = st.rate;
            const op = st.markedClasses ? (0.18 + r / 100 * 0.82).toFixed(2) : 0.06;
            const sel = s === d ? ' sel' : '';
            cells += `<button class="att-hm-cell${sel}" style="background:var(--color-primary,#0f172a);opacity:${op}" data-tip="${fmtShort(s)} · ${st.markedClasses ? r + '%' : 'Not marked'}" onclick="UI.attSetDate('${s}')">${day}</button>`;
        }
        const dow = ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map(x => `<span class="att-hm-dow">${x}</span>`).join('');
        return `<div class="att-chart-card"><h3>${base.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })} — Heatmap</h3>
            <div class="att-hm">${dow}${cells}</div><p class="att-note">Darker = higher attendance. Tap a day to view it.</p></div>`;
    }

    // ---------- overview ----------
    function statCard(icon, label, value, delta, tone) {
        const dir = delta > 0 ? 'up' : delta < 0 ? 'down' : 'flat';
        const arrow = delta > 0 ? '▲' : delta < 0 ? '▼' : '▬';
        const dtxt = delta === 0 ? 'no change' : `${arrow} ${Math.abs(delta)}${label.includes('Rate') ? '%' : ''} vs yesterday`;
        return `<div class="att-stat"><div class="att-stat-top"><span class="att-stat-ic" style="color:${tone}">${icon}</span><span class="att-delta ${dir}">${dtxt}</span></div>
            <div class="att-stat-val">${value}</div><div class="att-stat-lbl">${label}</div></div>`;
    }
    function renderOverview() {
        const list = filteredClasses();
        const school = isSchoolDay(S.date);
        const st = overviewStats(S.date, list);
        const prev = overviewStats(prevSchoolDay(S.date), list);
        const days = lastSchoolDays(7);
        const controls = `
        <div class="att-controls">
            <div class="att-field"><label>Date</label><input type="date" class="form-input" value="${S.date}" max="${todayStr()}" onchange="UI.attSetDate(this.value)"></div>
            <div class="att-field"><label>Academic Year</label><select class="form-select" onchange="UI.attSet('year',this.value)">${years().map(y => `<option ${S.year === y ? 'selected' : ''}>${y}</option>`).join('')}</select></div>
            <div class="att-field"><label>Term</label><select class="form-select" onchange="UI.attSet('term',parseInt(this.value,10))">${[1, 2, 3].map(t => `<option value="${t}" ${S.term === t ? 'selected' : ''}>Term ${t}</option>`).join('')}</select></div>
            <div class="att-field"><label>Level</label><select class="form-select" onchange="UI.attSet('level',this.value)">${['All', ...LEVELS].map(l => `<option ${S.level === l ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
            <div class="att-field att-grow"><label>Search class</label><input id="att-search" class="form-input" placeholder="🔍 Class or teacher…" value="${esc(S.search)}" oninput="UI.attSet('search',this.value)"></div>
            <div class="att-daynav">
                <button class="btn att-ghost att-sm" onclick="UI.attSetDate('${prevDay(S.date)}')">‹ Prev</button>
                <button class="btn att-ghost att-sm" onclick="UI.attSetDate('${todayStr()}')">Today</button>
                <button class="btn att-ghost att-sm" ${isFuture(nextDay(S.date)) ? 'disabled' : ''} onclick="UI.attSetDate('${nextDay(S.date)}')">Next ›</button>
            </div>
        </div>`;
        const tabs = `<div class="att-tabs">${[['today', 'Today'], ['history', 'History'], ['reports', 'Reports']].map(t => `<button class="att-tab ${S.tab === t[0] ? 'active' : ''}" onclick="UI.attTab('${t[0]}')">${t[1]}</button>`).join('')}</div>`;

        let body = '';
        if (S.tab === 'today') {
            const stats = `<div class="att-stats-row">
                ${statCard('👥', 'Total Students', st.total, st.total - prev.total, 'var(--color-primary,#0f172a)')}
                ${statCard('✅', 'Present Today', st.present, st.present - prev.present, 'var(--color-success,#059669)')}
                ${statCard('❌', 'Absent Today', st.absent, st.absent - prev.absent, 'var(--color-danger,#dc2626)')}
                ${statCard('⏰', 'Late Today', st.late, st.late - prev.late, 'var(--color-warning,#d97706)')}
                ${statCard('📊', 'Attendance Rate', st.rate + '%', Math.round((st.rate - prev.rate) * 10) / 10, 'var(--color-info,#2563eb)')}
            </div>`;
            const charts = `<div class="att-charts">${donut(st)}${lineChart(days)}${hbar(S.date)}${heatmap(S.date)}</div>`;
            let grid;
            if (!school) {
                const why = isFuture(S.date) ? 'This date is in the future.' : isHoliday(S.date) ? 'This date is a public holiday.' : 'This date falls on a weekend.';
                grid = `<div class="att-noschool"><div class="att-noschool-ic">🗓️</div><h3>No school day</h3><p>${why} Attendance cannot be marked for ${fmt(S.date)}.</p><button class="btn btn-primary" onclick="UI.attSetDate('${lastSchoolDays(1)[0]}')">Go to last school day</button></div>`;
            } else {
                grid = LEVELS.map(lv => {
                    const group = list.filter(c => c.level === lv);
                    if (!group.length) return '';
                    return `<div class="att-group"><h2 class="att-group-title">${lv}</h2><div class="att-grid">${group.map(c => classCard(c, S.date)).join('')}</div></div>`;
                }).join('') || `<div class="att-empty">No classes match your filters.</div>`;
            }
            body = stats + charts + grid;
        } else if (S.tab === 'history') body = renderHistory();
        else body = renderReports();

        $('att-body').innerHTML = controls + tabs + body;
        if (document.activeElement && document.activeElement.id === 'att-search') { const i = $('att-search'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }
    }
    function ring(pct, color) {
        const r = 20, C = 2 * Math.PI * r, len = pct / 100 * C;
        return `<svg viewBox="0 0 50 50" class="att-ring"><circle cx="25" cy="25" r="${r}" fill="none" stroke="var(--color-bg,#f6f1e7)" stroke-width="6"/><circle cx="25" cy="25" r="${r}" fill="none" stroke="${color}" stroke-width="6" stroke-dasharray="${len.toFixed(1)} ${(C - len).toFixed(1)}" transform="rotate(-90 25 25)"/><text x="25" y="29" class="att-ring-txt">${pct}%</text></svg>`;
    }
    function classCard(c, d) {
        const s = countsFor(d, c.id);
        const color = !s.marked ? 'var(--color-text-muted,#6b7280)' : s.rate < 70 ? 'var(--color-danger,#dc2626)' : s.rate < 85 ? 'var(--color-warning,#d97706)' : 'var(--color-success,#059669)';
        const badge = s.marked ? `<span class="att-badge att-b-marked">Marked · ${s.markedAt} · ${esc(s.markedBy)}</span>` : `<span class="att-badge att-b-unmarked">Not Marked</span>`;
        const mine = role() === 'teacher' && c.teacher.toLowerCase().includes(officer().toLowerCase());
        return `<article class="att-card${mine ? ' mine' : ''}" tabindex="0" onclick="UI.attOpenMark('${c.id}')" onkeydown="if(event.key==='Enter')UI.attOpenMark('${c.id}')">
            <div class="att-card-top"><div><h3>${esc(c.name)}</h3><p class="att-teacher">${esc(c.teacher)}</p></div>${ring(s.marked ? s.rate : 0, color)}</div>
            <div class="att-card-counts"><span>👥 ${s.total}</span><span style="color:var(--color-success,#059669)">✅ ${s.present}</span><span style="color:var(--color-danger,#dc2626)">❌ ${s.absent}</span><span style="color:var(--color-warning,#d97706)">⏰ ${s.late}</span></div>
            ${badge}
            <button class="btn ${s.marked ? 'att-ghost' : 'btn-primary'} att-card-btn" onclick="event.stopPropagation();UI.attOpenMark('${c.id}')">${s.marked ? 'View / Edit' : 'Mark Attendance'}</button>
        </article>`;
    }

    // ---------- mark page ----------
    function draftCounts() { const t = { present: 0, absent: 0, late: 0, excused: 0 }; Object.values(S.draft).forEach(e => t[e.status]++); t.rate = rate(t.present, t.absent, t.late); return t; }
    function renderMark() {
        const c = cls(S.markClass); const roster = rosterOf(S.markClass).slice().sort((a, b) => a.name.localeCompare(b.name));
        const rec = getRec(S.date, S.markClass);
        const t = draftCounts();
        const pills = `<div class="att-pills" id="att-pills">${pillHtml(t)}</div>`;
        const edited = rec && rec.editedBy ? `<p class="att-edited">Last edited by ${esc(rec.editedBy)} at ${rec.editedAt}${rec.editReason ? ' · ' + esc(rec.editReason) : ''}</p>` : rec ? `<p class="att-edited">Marked by ${esc(rec.markedBy)} at ${rec.markedAt}</p>` : '';
        $('att-body').innerHTML = `
        <nav class="att-crumb"><a href="#" onclick="UI.attBack();return false;">Attendance</a> <span>›</span> <a href="#" onclick="UI.attBack();return false;">${esc(c.name)}</a> <span>›</span> <strong>${fmt(S.date)}</strong></nav>
        <div class="att-mark-head">
            <div><h2>${esc(c.name)}</h2><p class="text-muted">${esc(c.teacher)} · ${fmt(S.date)}</p>${edited}</div>
            ${pills}
            <button class="btn btn-primary att-save-top" onclick="UI.attSave()">💾 Save Attendance</button>
        </div>
        <div class="att-mark-tools">
            <input id="att-msearch" class="form-input att-grow" placeholder="🔍 Search student by name or ID…" value="${esc(S.markSearch)}" oninput="UI.attMarkSearch(this.value)">
            <div class="att-pills-filter">${['all', 'present', 'absent', 'late'].map(f => `<button class="att-pill ${S.markFilter === f ? 'active' : ''}" onclick="UI.attMarkFilter('${f}')">${f[0].toUpperCase() + f.slice(1)}</button>`).join('')}</div>
            <button class="btn att-ghost att-sm" onclick="UI.attAllPresent()">✅ Mark All Present</button>
            <button class="btn att-ghost att-sm" onclick="UI.attReset()">↺ Reset</button>
        </div>
        <div class="att-students" id="att-students">${roster.length ? roster.map(s => studentRow(s)).join('') : '<div class="att-empty">No students in this class yet. Add students in the Feeding Fee class portal — they appear here automatically.</div>'}</div>
        <div class="att-savebar" id="att-savebar"><span id="att-savebar-sum">${savebarText(t)}</span><button class="btn btn-primary" onclick="UI.attSave()">💾 Save Attendance</button></div>`;
        applyMarkFilter();
        if (document.activeElement && document.activeElement.id === 'att-msearch') { const i = $('att-msearch'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }
    }
    function pillHtml(t) { return `<span class="att-pill-sum p">Present ${t.present}</span><span class="att-pill-sum a">Absent ${t.absent}</span><span class="att-pill-sum l">Late ${t.late}</span><span class="att-pill-sum e">Excused ${t.excused}</span><span class="att-pill-sum r">Rate ${t.rate}%</span>`; }
    function savebarText(t) { return `Present ${t.present} · Absent ${t.absent} · Late ${t.late} · Excused ${t.excused} · ${t.rate}%`; }
    function studentRow(s) {
        const e = S.draft[s.id] || { status: 'present' };
        const term = studentTermStats(S.markClass, s.id);
        const seg = [['present', 'P', 'Present'], ['absent', 'A', 'Absent'], ['late', 'L', 'Late'], ['excused', 'E', 'Excused']].map(([st, ab, full]) => `<button class="att-seg att-seg-${st} ${e.status === st ? 'on' : ''}" onclick="UI.attSet('${s.id}','${st}')" title="${full}">${ab}</button>`).join('');
        let extra = '';
        if (e.status === 'absent' || e.status === 'excused') {
            extra = `<div class="att-extra"><select class="form-select att-mini" onchange="UI.attReason('${s.id}',this.value)"><option value="">Reason…</option>${REASONS.map(r => `<option ${e.reason === r ? 'selected' : ''}>${r}</option>`).join('')}</select><input class="form-input att-mini" placeholder="Note (optional)" value="${esc(e.note || '')}" oninput="UI.attNote('${s.id}',this.value)"></div>`;
        } else if (e.status === 'late') {
            extra = `<div class="att-extra"><label class="att-mini-lbl">Arrival time</label><input type="time" class="form-input att-mini" value="${e.arrival || ''}" onchange="UI.attArrival('${s.id}',this.value)"></div>`;
        }
        const init = s.name.split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase();
        return `<div class="att-stu" data-sid="${s.id}" data-status="${e.status}" data-name="${esc(s.name.toLowerCase())}" data-id="${esc(s.sid.toLowerCase())}">
            <div class="att-stu-id"><span class="att-avatar" style="background:${avatarColor(s.id)}">${init}</span><div><button class="att-stu-name" onclick="UI.attOpenStudent('${S.markClass}','${s.id}')">${esc(s.name)}</button><span class="att-stu-meta">${esc(s.sid)} · ${s.gender === 'girl' ? '👧' : '👦'} · Term ${term.rate}%</span></div></div>
            <div class="att-seg-wrap">${seg}</div>${extra}</div>`;
    }
    function avatarColor(id) { let h = 0; for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0; const c = ['var(--color-primary,#0f172a)', 'var(--color-info,#2563eb)', 'var(--color-success,#059669)', 'var(--color-warning,#d97706)', 'var(--color-accent,#f59e0b)']; return c[h % c.length]; }
    function updateRow(sid) { const row = document.querySelector(`.att-stu[data-sid="${sid}"]`); if (!row) return; const s = rosterOf(S.markClass).find(x => x.id === sid); if (!s) return; row.outerHTML = studentRow(s); applyMarkFilter(); }
    function updateSummary() { const t = draftCounts(); const p = $('att-pills'); if (p) p.innerHTML = pillHtml(t); const b = $('att-savebar-sum'); if (b) b.textContent = savebarText(t); }
    function applyMarkFilter() {
        const q = S.markSearch.toLowerCase();
        document.querySelectorAll('.att-stu').forEach(row => {
            const okF = S.markFilter === 'all' || row.getAttribute('data-status') === S.markFilter;
            const okQ = !q || row.getAttribute('data-name').includes(q) || row.getAttribute('data-id').includes(q);
            row.style.display = okF && okQ ? '' : 'none';
        });
    }

    // ---------- history ----------
    function renderHistory() {
        const cid = S.histClass || CLASSES[0].id;
        const from = S.histFrom || lastSchoolDays(14)[0];
        const to = S.histTo || todayStr();
        const days = []; const d = parse(from);
        while (dstr(d) <= to) { const s = dstr(d); if (isSchoolDay(s)) days.push(s); d.setDate(d.getDate() + 1); }
        const classSel = `<select class="form-select" onchange="UI.attHist('histClass',this.value)">${CLASSES.map(c => `<option value="${c.id}" ${cid === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>`;
        let view;
        if (S.histMode === 'calendar') {
            view = heatmapFor(cid, to);
        } else {
            const rows = days.slice().reverse().map(s => {
                const st = countsFor(s, cid);
                const badge = st.marked ? `<span class="att-badge att-b-marked">Marked</span>` : `<span class="att-badge att-b-unmarked">Not Marked</span>`;
                return `<tr onclick="UI.attHistOpen('${cid}','${s}')"><td>${fmt(s)}</td><td style="color:var(--color-success,#059669)">${st.present}</td><td style="color:var(--color-danger,#dc2626)">${st.absent}</td><td style="color:var(--color-warning,#d97706)">${st.late}</td><td>${st.excused}</td><td><b>${st.marked ? st.rate + '%' : '—'}</b></td><td>${badge}</td></tr>`;
            }).join('');
            view = `<div class="att-table-wrap"><table class="att-table"><thead><tr><th>Date</th><th>P</th><th>A</th><th>L</th><th>E</th><th>Rate</th><th>Status</th></tr></thead><tbody>${rows || '<tr><td colspan="7" class="att-empty">No school days in range.</td></tr>'}</tbody></table></div>`;
        }
        return `<div class="att-card-plain"><div class="att-hist-tools">
            <div class="att-field"><label>Class</label>${classSel}</div>
            <div class="att-field"><label>From</label><input type="date" class="form-input" value="${from}" max="${todayStr()}" onchange="UI.attHist('histFrom',this.value)"></div>
            <div class="att-field"><label>To</label><input type="date" class="form-input" value="${to}" max="${todayStr()}" onchange="UI.attHist('histTo',this.value)"></div>
            <div class="att-field"><label>View</label><select class="form-select" onchange="UI.attHist('histMode',this.value)"><option value="table" ${S.histMode === 'table' ? 'selected' : ''}>Table</option><option value="calendar" ${S.histMode === 'calendar' ? 'selected' : ''}>Calendar</option></select></div>
        </div>${view}</div>`;
    }
    function heatmapFor(cid, d) {
        const base = parse(d), y = base.getFullYear(), m = base.getMonth();
        const startDow = (new Date(y, m, 1).getDay() + 6) % 7, dim = new Date(y, m + 1, 0).getDate();
        let cells = '';
        for (let i = 0; i < startDow; i++) cells += '<span class="att-hm-cell empty"></span>';
        for (let day = 1; day <= dim; day++) {
            const s = `${y}-${pad(m + 1)}-${pad(day)}`;
            if (!isSchoolDay(s)) { cells += `<span class="att-hm-cell off">${day}</span>`; continue; }
            const st = countsFor(s, cid); const op = st.marked ? (0.18 + st.rate / 100 * 0.82).toFixed(2) : 0.06;
            cells += `<button class="att-hm-cell" style="background:var(--color-primary,#0f172a);opacity:${op}" data-tip="${fmtShort(s)} · ${st.marked ? st.rate + '%' : 'Not marked'}" onclick="UI.attHistOpen('${cid}','${s}')">${day}</button>`;
        }
        return `<div class="att-hm">${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map(x => `<span class="att-hm-dow">${x}</span>`).join('')}${cells}</div>`;
    }

    // ---------- reports ----------
    function renderReports() {
        const list = CLASSES;
        const summary = list.map(c => { const s = countsFor(S.date, c.id); return `<tr><td>${esc(c.name)}</td><td>${s.total}</td><td style="color:var(--color-success,#059669)">${s.present}</td><td style="color:var(--color-danger,#dc2626)">${s.absent}</td><td style="color:var(--color-warning,#d97706)">${s.late}</td><td>${s.excused}</td><td><b>${s.marked ? s.rate + '%' : '—'}</b></td></tr>`; }).join('');
        const absent = [];
        list.forEach(c => { const rec = getRec(S.date, c.id); if (!rec) return; rosterOf(c.id).forEach(s => { const e = rec.entries[s.id]; if (e && e.status === 'absent') absent.push({ c, s, e }); }); });
        const absentRows = absent.length ? absent.map(({ c, s, e }) => `<div class="att-absent"><div><strong>${esc(s.name)}</strong><span class="att-stu-meta">${esc(c.name)} · ${esc(s.sid)} · ${esc(e.reason || 'No excuse')}</span></div><div class="att-absent-actions"><span class="att-phone">${esc(s.phone)}</span><a class="btn att-ghost att-sm" href="tel:${s.phone.replace(/\s/g, '')}">📞 Call</a><a class="btn att-ghost att-sm" target="_blank" rel="noopener" href="https://wa.me/233${s.phone.replace(/\D/g, '').replace(/^0/, '')}?text=${encodeURIComponent('Dear parent, ' + s.name + ' was absent from school today (' + fmt(S.date) + '). Kindly contact the school. — ' + SCHOOL.name)}">💬 WhatsApp</a></div></div>`).join('') : '<p class="att-empty">No absentees recorded today. 🎉</p>';
        const chronic = [];
        list.forEach(c => rosterOf(c.id).forEach(s => { const t = studentTermStats(c.id, s.id); if (t.total && (t.rate < 80 || consecAbsent(t) >= 3)) chronic.push({ c, s, t }); }));
        chronic.sort((a, b) => a.t.rate - b.t.rate);
        const chronicRows = chronic.length ? chronic.map(({ c, s, t }) => `<div class="att-chronic"><button class="att-stu-name" onclick="UI.attOpenStudent('${c.id}','${s.id}')">${esc(s.name)}</button><span class="att-stu-meta">${esc(c.name)} · ${t.rate}% · ${t.absent} absences${consecAbsent(t) >= 3 ? ' · ' + consecAbsent(t) + ' in a row' : ''}</span></div>`).join('') : '<p class="att-empty">No chronic absentees. 🎉</p>';
        const rc = S.repClass || (CLASSES.find(c => c.id === 'class_basic4') || CLASSES[0]).id;
        return `
        <div class="att-report-actions">
            <select class="form-select" onchange="UI.attSet('repClass',this.value)">${CLASSES.map(c => `<option value="${c.id}" ${rc === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>
            <button class="btn btn-primary att-sm" onclick="UI.attPrintRegister('${rc}')">🖨️ Print Daily Register</button>
            <button class="btn att-ghost att-sm" onclick="UI.attExportCSV()">⬇️ Download Excel</button>
            <button class="btn att-ghost att-sm" onclick="UI.attExportPDF('${rc}')">⬇️ Download PDF</button>
            <button class="btn att-ghost att-sm" onclick="UI.attShareAbsent()">📤 Share Absent List</button>
        </div>
        <div class="att-card-plain"><h3>Class Summary — ${fmt(S.date)}</h3><div class="att-table-wrap"><table class="att-table"><thead><tr><th>Class</th><th>Total</th><th>P</th><th>A</th><th>L</th><th>E</th><th>Rate</th></tr></thead><tbody>${summary}</tbody></table></div></div>
        <div class="att-report-cols">
            <div class="att-card-plain"><h3>Absent Today (${absent.length})</h3>${absentRows}</div>
            <div class="att-card-plain"><h3>Chronic Absentees (&lt;80% or 3+ in a row)</h3>${chronicRows}</div>
        </div>`;
    }
    function consecAbsent(t) { let max = 0, cur = 0; lastSchoolDays(22).forEach(d => { if (t.byDate[d] === 'absent') { cur++; max = Math.max(max, cur); } else if (t.byDate[d]) cur = 0; }); return max; }

    // ---------- student view ----------
    function renderStudent() {
        const c = cls(S.studentClass); const s = rosterOf(S.studentClass).find(x => x.id === S.studentId);
        if (!s) { S.view = 'overview'; renderOverview(); return; }
        const t = studentTermStats(S.studentClass, S.studentId);
        const base = parse(S.date), y = base.getFullYear(), m = base.getMonth();
        const startDow = (new Date(y, m, 1).getDay() + 6) % 7, dim = new Date(y, m + 1, 0).getDate();
        let cells = '';
        for (let i = 0; i < startDow; i++) cells += '<span class="att-hm-cell empty"></span>';
        const col = { present: 'var(--color-success,#059669)', absent: 'var(--color-danger,#dc2626)', late: 'var(--color-warning,#d97706)', excused: 'var(--color-info,#2563eb)' };
        for (let day = 1; day <= dim; day++) {
            const ds = `${y}-${pad(m + 1)}-${pad(day)}`; const st = t.byDate[ds];
            if (!isSchoolDay(ds)) { cells += `<span class="att-hm-cell off">${day}</span>`; continue; }
            cells += st ? `<span class="att-hm-cell" style="background:${col[st]};color:#fff" data-tip="${fmtShort(ds)} · ${st}">${day}</span>` : `<span class="att-hm-cell" style="opacity:.15;background:var(--color-primary,#0f172a)">${day}</span>`;
        }
        const absentList = t.absentDates.length ? t.absentDates.map(d => `<li>${fmt(d)}</li>`).join('') : '<li class="att-empty">No absences this term. 🎉</li>';
        $('att-body').innerHTML = `
        <nav class="att-crumb"><a href="#" onclick="UI.attBack();return false;">Attendance</a> <span>›</span> <strong>${esc(s.name)}</strong></nav>
        <div class="att-card-plain"><div class="att-student-head"><span class="att-avatar big" style="background:${avatarColor(s.id)}">${s.name.split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase()}</span>
            <div><h2>${esc(s.name)}</h2><p class="text-muted">${esc(s.sid)} · ${esc(c.name)} · Term ${S.term}, ${S.year}</p></div></div>
            <div class="att-stats-row att-mini-stats">
                <div class="att-stat"><div class="att-stat-val" style="color:var(--color-success,#059669)">${t.present}</div><div class="att-stat-lbl">Present</div></div>
                <div class="att-stat"><div class="att-stat-val" style="color:var(--color-danger,#dc2626)">${t.absent}</div><div class="att-stat-lbl">Absent</div></div>
                <div class="att-stat"><div class="att-stat-val" style="color:var(--color-warning,#d97706)">${t.late}</div><div class="att-stat-lbl">Late</div></div>
                <div class="att-stat"><div class="att-stat-val" style="color:var(--color-info,#2563eb)">${t.excused}</div><div class="att-stat-lbl">Excused</div></div>
                <div class="att-stat"><div class="att-stat-val">${t.rate}%</div><div class="att-stat-lbl">Attendance</div></div>
            </div>
            <h3>${base.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</h3>
            <div class="att-hm">${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map(x => `<span class="att-hm-dow">${x}</span>`).join('')}${cells}</div>
            <h3>Absent Dates (${t.absentDates.length})</h3><ul class="att-absent-dates">${absentList}</ul>
        </div>`;
    }

    // ---------- print / export / share ----------
    function registerHTML(cid, d) {
        const c = cls(cid); const roster = rosterOf(cid).slice().sort((a, b) => a.name.localeCompare(b.name)); const rec = getRec(d, cid);
        const mark = st => ({ present: 'P', absent: 'A', late: 'L', excused: 'E' }[st] || 'P');
        const rows = roster.map((s, i) => { const e = rec ? (rec.entries[s.id] || { status: 'present' }) : { status: 'present' }; return `<tr><td>${i + 1}</td><td style="text-align:left">${esc(s.name)}</td><td>${esc(s.sid)}</td><td>${s.gender === 'girl' ? 'F' : 'M'}</td><td><b>${mark(e.status)}</b></td><td style="text-align:left">${esc(e.reason || e.arrival || '')}</td></tr>`; }).join('');
        return `<div style="font-family:'Segoe UI',Arial,sans-serif;color:#111;max-width:720px;margin:0 auto;padding:16px;">
            <div style="text-align:center;border-bottom:2px solid #0f172a;padding-bottom:8px;margin-bottom:10px;">
                <div style="font-size:18px;font-weight:800;color:#0f172a">${SCHOOL.name}</div>
                <div style="font-size:11px;color:#6b7280">${SCHOOL.address} · ${SCHOOL.phone}</div>
                <div style="font-size:14px;font-weight:800;letter-spacing:1px;margin-top:6px">DAILY ATTENDANCE REGISTER</div>
            </div>
            <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:8px"><span><b>Class:</b> ${esc(c.name)}</span><span><b>Date:</b> ${fmt(d)}</span><span><b>Teacher:</b> ${esc(c.teacher)}</span></div>
            <table style="width:100%;border-collapse:collapse;font-size:12px"><thead><tr style="background:#f6f1e7"><th style="border:1px solid #111;padding:5px">#</th><th style="border:1px solid #111;padding:5px;text-align:left">Student</th><th style="border:1px solid #111;padding:5px">ID</th><th style="border:1px solid #111;padding:5px">Sex</th><th style="border:1px solid #111;padding:5px">P/A/L/E</th><th style="border:1px solid #111;padding:5px;text-align:left">Reason / Arrival</th></tr></thead><tbody>${rows || '<tr><td colspan="6" style="border:1px solid #111;padding:8px;text-align:center">No students in this class.</td></tr>'}</tbody></table>
            <div style="display:flex;justify-content:space-between;margin-top:28px;font-size:12px"><div>_______________________<br>Class Teacher</div><div>_______________________<br>Headteacher</div></div>
            <div style="text-align:center;font-size:10px;color:#6b7280;margin-top:14px">P = Present · A = Absent · L = Late · E = Excused · Generated by Alpha Tech</div>
        </div>`;
    }
    function printHTML(html) { const f = document.createElement('iframe'); f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0'; document.body.appendChild(f); const d = f.contentWindow.document; d.open(); d.write('<html><head><title>Attendance Register</title><style>@page{size:A4;margin:14mm}body{margin:0}</style></head><body>' + html + '</body></html>'); d.close(); setTimeout(() => { try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) {} setTimeout(() => f.remove(), 1500); }, 400); }

    // ---------- navigation / back / scroll ----------
    function saveScroll() { S.scroll[S.view] = window.scrollY; }
    function show(view, push) {
        saveScroll();
        S.view = view;
        render();
        const y = S.scroll[view] || 0;
        requestAnimationFrame(() => requestAnimationFrame(() => window.scrollTo(0, y)));
        if (push) { try { history.pushState({ att: view }, '', '#attendance-' + view); } catch (e) {} }
    }
    function render() {
        const scr = $('attendance-screen');
        scr.innerHTML = `<div class="dashboard-header"><div style="display:flex;align-items:center;gap:1rem;"><button class="hamburger-btn" onclick="UI.openSidebar()" title="Open Menu">☰</button><div><h1 style="font-size:1.8rem;color:var(--color-primary);margin-bottom:.25rem;">🗓️ Attendance</h1><p class="text-muted">Daily student attendance by class</p><span class="sync-badge is-off"><span class="sync-dot"></span> Offline — saved on this device</span></div></div></div><div id="att-body"></div>`;
        if (S.view === 'mark') renderMark();
        else if (S.view === 'student') renderStudent();
        else renderOverview();
        if (UI.paintSyncBadges) UI.paintSyncBadges();
        bindTip();
    }
    function openAttendance() {
        UI.closeSidebar();
        ensureChrome(); ensureSidebar(); seed();
        if (!S.date) { const t = termOf(todayStr()); S.year = t.year; S.term = t.term; S.date = isSchoolDay(todayStr()) ? todayStr() : lastSchoolDays(1)[0]; }
        hideOthers();
        $('attendance-screen').style.display = 'block';
        UI.currentScreen = 'attendance-screen';
        S.view = 'overview';
        render(); syncActive();
        try { history.pushState({ att: 'overview' }, '', '#attendance-overview'); } catch (e) {}
        window.scrollTo(0, 0);
    }

    const origModule = UI.navigateToModule ? UI.navigateToModule.bind(UI) : null;
    if (origModule) UI.navigateToModule = function (m) { const a = $('attendance-screen'); if (a) a.style.display = 'none'; origModule(m); syncActive(); };
    ['openFinance', 'openExams', 'openAdminSettings'].forEach(n => { if (typeof UI[n] === 'function') { const o = UI[n].bind(UI); UI[n] = function (...a) { const el = $('attendance-screen'); if (el) el.style.display = 'none'; const r = o(...a); syncActive(); return r; }; } });
    window.addEventListener('popstate', e => {
        const st = e.state || {};
        if (st.att) {
            const a = $('attendance-screen'); if (a) a.style.display = 'block';
            UI.currentScreen = 'attendance-screen';
            S.view = st.att === 'mark' ? 'mark' : st.att === 'student' ? 'student' : 'overview';
            render(); syncActive();
            const y = S.scroll[S.view] || 0;
            requestAnimationFrame(() => requestAnimationFrame(() => window.scrollTo(0, y)));
        } else {
            const a = $('attendance-screen'); if (a && UI.currentScreen === 'attendance-screen') { a.style.display = 'none'; }
        }
    });

    // ---------- public API ----------
    Object.assign(UI, {
        openAttendance,
        attSet(k, v) { S[k] = v; if (k === 'search') { renderOverview(); const i = $('att-search'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } } else renderOverview(); },
        attSetDate(d) { if (isFuture(d)) return; S.date = d; const t = termOf(d); S.year = t.year; S.term = t.term; if (S.view !== 'overview') { S.view = 'overview'; } renderOverview(); window.scrollTo(0, 0); },
        attTab(t) { S.tab = t; renderOverview(); },
        attOpenMark(cid) {
            if (!isSchoolDay(S.date)) { UI.toast('No school day — cannot mark attendance', 'info'); return; }
            S.markClass = cid; const rec = getRec(S.date, cid); S.draft = {};
            rosterOf(cid).forEach(s => { S.draft[s.id] = rec && rec.entries[s.id] ? { ...rec.entries[s.id] } : { status: 'present', reason: '', note: '', arrival: '' }; });
            S.markSearch = ''; S.markFilter = 'all'; S.scroll.mark = 0;
            show('mark', true);
        },
        attBack() { if (history.state && history.state.att && history.state.att !== 'overview') history.back(); else { S.view = 'overview'; render(); const y = S.scroll.overview || 0; requestAnimationFrame(() => window.scrollTo(0, y)); } },
        attMarkSearch(v) { S.markSearch = v; applyMarkFilter(); },
        attMarkFilter(f) { S.markFilter = f; document.querySelectorAll('.att-pills-filter .att-pill').forEach(b => b.classList.toggle('active', b.textContent.toLowerCase() === f)); applyMarkFilter(); },
        attSet(sid, status) { const e = S.draft[sid]; if (!e) return; e.status = status; if (status === 'present') { e.reason = ''; e.note = ''; e.arrival = ''; } if (status === 'late' && !e.arrival) e.arrival = '08:15'; updateRow(sid); updateSummary(); },
        attReason(sid, v) { if (S.draft[sid]) S.draft[sid].reason = v; },
        attNote(sid, v) { if (S.draft[sid]) S.draft[sid].note = v; },
        attArrival(sid, v) { if (S.draft[sid]) S.draft[sid].arrival = v; },
        attAllPresent() { Object.keys(S.draft).forEach(id => S.draft[id] = { status: 'present', reason: '', note: '', arrival: '' }); renderMark(); UI.toast('All students marked present', 'info'); },
        attReset() { const rec = getRec(S.date, S.markClass); Object.keys(S.draft).forEach(id => S.draft[id] = rec && rec.entries[id] ? { ...rec.entries[id] } : { status: 'present', reason: '', note: '', arrival: '' }); renderMark(); UI.toast('Register reset', 'info'); },
        attSave() {
            const cid = S.markClass, c = cls(cid); const recs = records(); const k = key(S.date, cid); const existing = recs[k];
            const commit = (reason) => {
                const entries = {}; Object.keys(S.draft).forEach(id => { const e = S.draft[id]; entries[id] = { status: e.status, reason: e.reason || '', note: e.note || '', arrival: e.arrival || '' }; });
                const rec = { date: S.date, classId: cid, className: c.name, teacher: c.teacher, entries, markedBy: existing ? existing.markedBy : officer(), markedAt: existing ? existing.markedAt : nowTime() };
                if (existing) { rec.editedBy = officer(); rec.editedAt = nowTime(); rec.editReason = reason || 'Updated'; }
                recs[k] = rec; Store.set('att_records', recs);
                renderMark();
                UI.toast(`${c.name} attendance saved`, 'success');
            };
            if (existing) { const reason = prompt('Reason for editing this register (optional):', 'Correction'); if (reason === null) return; commit(reason); }
            else commit('');
        },
        attHist(k, v) { S[k] = v; renderOverview(); },
        attHistOpen(cid, d) { S.date = d; const t = termOf(d); S.year = t.year; S.term = t.term; S.tab = 'today'; S.histClass = cid; UI.attOpenMark(cid); },
        attOpenStudent(cid, sid) { S.studentClass = cid; S.studentId = sid; S.scroll.student = 0; show('student', true); },
        attPrintRegister(cid) { printHTML(registerHTML(cid, S.date)); UI.toast('Preparing register…', 'info'); },
        attExportCSV() {
            const rows = [['Class', 'Student', 'ID', 'Status', 'Reason', 'Date']];
            CLASSES.forEach(c => { const rec = getRec(S.date, c.id); if (!rec) return; rosterOf(c.id).forEach(s => { const e = rec.entries[s.id] || { status: 'present' }; rows.push([c.name, s.name, s.sid, e.status, e.reason || e.arrival || '', S.date]); }); });
            const csv = rows.map(r => r.map(x => `"${String(x).replace(/"/g, '""')}"`).join(',')).join('\n');
            const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = `Attendance_${S.date}.csv`; a.click(); URL.revokeObjectURL(a.href);
            UI.toast('Excel/CSV downloaded', 'success');
        },
        attExportPDF(cid) {
            const html = registerHTML(cid, S.date);
            if (window.renderToPdf) { const host = document.createElement('div'); host.style.cssText = 'position:absolute;left:-10000px;top:0;width:794px;background:#fff'; host.innerHTML = html; document.body.appendChild(host); window.renderToPdf(host.firstElementChild, `Register_${cls(cid).name.replace(/\s+/g, '-')}_${S.date}.pdf`, 794, true).catch(() => printHTML(html)).finally(() => setTimeout(() => host.remove(), 600)); UI.toast('Generating PDF…', 'info'); }
            else printHTML(html);
        },
        attShareAbsent() {
            const lines = []; CLASSES.forEach(c => { const rec = getRec(S.date, c.id); if (!rec) return; rosterOf(c.id).forEach(s => { const e = rec.entries[s.id]; if (e && e.status === 'absent') lines.push(`• ${s.name} (${c.name}) — ${e.reason || 'No excuse'}`); }); });
            const text = `${SCHOOL.name}\nAbsentees — ${fmt(S.date)}\n\n${lines.length ? lines.join('\n') : 'No absentees today.'}`;
            if (navigator.share) navigator.share({ title: 'Absent List', text }).catch(() => {});
            else window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank', 'noopener');
        },
        attendanceStudentStats(sid) { for (const c of CLASSES) { if (rosterOf(c.id).some(s => s.id === sid)) return studentTermStats(c.id, sid); } return null; }
    });

    // feed report card attendance field
    if (typeof UI.generateReportCard === 'function') {
        const orig = UI.generateReportCard.bind(UI);
        UI.generateReportCard = function (studentId, classId) {
            orig(studentId, classId);
            try {
                const t = studentTermStats(classId, studentId);
                const node = document.querySelector('#assess-report-card-preview .report-remarks-text');
                if (node && t.total) node.textContent = `Days Present: ${t.present + t.late} / ${t.total}`;
            } catch (e) {}
        };
    }

    // Live cross-device refresh: re-render when classes or attendance change anywhere.
    const origRemoteAtt = UI.onRemoteUpdate ? UI.onRemoteUpdate.bind(UI) : null;
    UI.onRemoteUpdate = function (key) {
        if (origRemoteAtt) origRemoteAtt(key);
        if (UI.currentScreen === 'attendance-screen' && (key === 'classes' || key === 'att_records')) render();
    };

    ensureSidebar();
})();