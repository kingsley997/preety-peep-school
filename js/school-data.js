// js/school-data.js — SINGLE SOURCE OF TRUTH for classes & students.
// Canonical list exactly as the school runs it (14 classes, 4 levels):
//   Pre-School: Creche, Nursery 1, Nursery 2, KG 1, KG 2
//   Lower Primary: Basic 1, Basic 2, Basic 3
//   Upper Primary: Basic 4, Basic 5, Basic 6
//   JHS: JHS 1, JHS 2, JHS 3
// No merging, no renaming. Every section reads names, teachers and live
// student counts from here / the shared store.
console.log("🏫 school-data.js loaded — canonical 14-class list active");

(function () {
    const CANON = [
        { id: 'class_creche',   name: 'Creche',    group: 'Pre-School',    teacher: 'Madam Abena Owusu',     fee: 250 },
        { id: 'class_nursery1', name: 'Nursery 1', group: 'Pre-School',    teacher: 'Madam Abena Owusu',     fee: 300 },
        { id: 'class_nursery2', name: 'Nursery 2', group: 'Pre-School',    teacher: 'Madam Esi Nyarko',      fee: 300 },
        { id: 'class_kg1',      name: 'KG 1',      group: 'Pre-School',    teacher: 'Madam Esi Nyarko',      fee: 300 },
        { id: 'class_kg2',      name: 'KG 2',      group: 'Pre-School',    teacher: 'Madam Adjoa Larbi',     fee: 300 },
        { id: 'class_basic1',   name: 'Basic 1',   group: 'Lower Primary', teacher: 'Madam Ama Serwaa',      fee: 350 },
        { id: 'class_basic2',   name: 'Basic 2',   group: 'Lower Primary', teacher: 'Madam Efua Ansah',      fee: 350 },
        { id: 'class_basic3',   name: 'Basic 3',   group: 'Lower Primary', teacher: 'Mr. Yaw Boateng',       fee: 350 },
        { id: 'class_basic4',   name: 'Basic 4',   group: 'Upper Primary', teacher: 'Mr. Kwame Mensah',      fee: 400 },
        { id: 'class_basic5',   name: 'Basic 5',   group: 'Upper Primary', teacher: 'Mr. Kojo Antwi',        fee: 400 },
        { id: 'class_basic6',   name: 'Basic 6',   group: 'Upper Primary', teacher: 'Madam Dede Nyarko',     fee: 400 },
        { id: 'class_jhs1',     name: 'JHS 1',     group: 'JHS',           teacher: 'Mr. Nii Armah Quartey', fee: 450 },
        { id: 'class_jhs2',     name: 'JHS 2',     group: 'JHS',           teacher: 'Mr. Yaw Darko',         fee: 450 },
        { id: 'class_jhs3',     name: 'JHS 3',     group: 'JHS',           teacher: 'Mr. Kofi Adjei',        fee: 450 }
    ];
    const GROUPS = ['Pre-School', 'Lower Primary', 'Upper Primary', 'JHS'];
    const storeClasses = () => Store.get('classes') || [];
    const canonOf = id => CANON.find(c => c.id === id);

    function mergeStudents(target, source) {
        (source || []).forEach(s => { if (!target.some(t => t.id === s.id)) target.push(s); });
        return target;
    }

    // One-time correction: undo any earlier merge/rename, restore the 14 classes.
    function migrate() {
        if (Store.get('canonical_classes_v2')) return;
        const old = storeClasses();
        const byId = {};
        old.forEach(c => { byId[c.id] = c; });

        const next = CANON.map(c => {
            const live = byId[c.id];
            const students = live ? (live.students || []).slice() : [];
            return {
                id: c.id, name: c.name, level: c.group, group: c.group,
                teacher: (live && live.teacher) || c.teacher,
                fee: live && typeof live.fee === 'number' ? live.fee : c.fee,
                students
            };
        });

        // Preserve any students sitting under non-canonical / merged ids.
        old.forEach(c => {
            if (canonOf(c.id)) return;
            const target = next.find(n => n.id === 'class_nursery1') || next[0];
            mergeStudents(target.students, c.students);
        });

        // Feeding board: keep all 14 entries, correct names, preserve statuses.
        const board = Store.get('feeding_board');
        if (board && Array.isArray(board.roster)) {
            CANON.forEach(c => {
                let entry = board.roster.find(r => r.classId === c.id);
                if (!entry) { entry = { classId: c.id, className: c.name, fee: c.fee, students: [] }; board.roster.push(entry); }
                entry.className = c.name;
                const master = next.find(n => n.id === c.id);
                mergeStudents(entry.students, master.students);
                entry.students = entry.students.filter(s => master.students.some(m => m.id === s.id));
            });
            board.roster = board.roster.filter(r => canonOf(r.classId));
            Store.set('feeding_board', board);
        }

        // Exams + attendance: correct stored class names by id.
        const papers = Store.get('exam_papers') || [];
        papers.forEach(p => { const c = canonOf(p.classId); if (c) p.className = c.name; });
        Store.set('exam_papers', papers);
        const recs = Store.get('att_records') || {};
        Object.values(recs).forEach(r => { const c = canonOf(r.classId); if (c) r.className = c.name; });
        Store.set('att_records', recs);

        Store.set('classes', next);
        Store.set('canonical_classes_v2', true);
        if (window.UI && UI.reconcileBoardWithClasses) UI.reconcileBoardWithClasses();
    }

    // Keep names / groups / teachers canonical whenever classes arrive from cloud.
    function ensure() {
        const list = storeClasses();
        if (!list.length) return;
        let changed = false;
        list.forEach(c => {
            const canon = canonOf(c.id);
            if (!canon) return;
            if (c.name !== canon.name) { c.name = canon.name; changed = true; }
            if (c.group !== canon.group) { c.group = canon.group; changed = true; }
            if (c.level !== canon.group) { c.level = canon.group; changed = true; }
            if (!c.teacher) { c.teacher = canon.teacher; changed = true; }
        });
        const ids = list.map(c => c.id);
        CANON.forEach(c => {
            if (!ids.includes(c.id)) {
                list.push({ id: c.id, name: c.name, group: c.group, level: c.group, teacher: c.teacher, fee: c.fee, students: [] });
                changed = true;
            }
        });
        if (changed) Store.set('classes', list);
    }

    window.SchoolData = {
        CANON, GROUPS,
        migrate, ensure,
        list() {
            const live = storeClasses();
            return CANON.map(c => {
                const lc = live.find(x => x.id === c.id);
                return {
                    id: c.id, name: c.name, group: c.group, level: c.group,
                    teacher: (lc && lc.teacher) || c.teacher,
                    fee: lc ? lc.fee : c.fee
                };
            });
        },
        byId(id) { return this.list().find(c => c.id === id) || null; },
        byName(name) { return this.list().find(c => c.name === name) || null; },
        students(classId) { const lc = storeClasses().find(x => x.id === classId); return (lc && lc.students) || []; },
        count(classId) { return this.students(classId).length; },
        countByName(name) { const c = this.byName(name); return c ? this.count(c.id) : 0; },
        teacher(classId) { const c = this.byId(classId); return c ? c.teacher : ''; },
        levelGroup(name) {
            const c = this.byName(name);
            if (c) return c.group;
            const n = String(name).toLowerCase();
            if (n.includes('jhs')) return 'JHS';
            if (/basic [4-6]/.test(n)) return 'Upper Primary';
            if (/basic [1-3]/.test(n)) return 'Lower Primary';
            return 'Pre-School';
        }
    };

    // Run before any section renders so every module sees the canonical list.
    migrate();
    ensure();

    if (window.UI) {
        const origRemote = UI.onRemoteUpdate ? UI.onRemoteUpdate.bind(UI) : null;
        UI.onRemoteUpdate = function (key) {
            if (key === 'classes') ensure();
            if (origRemote) origRemote(key);
        };
    }
})();