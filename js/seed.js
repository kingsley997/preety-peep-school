// js/seed.js - class shells only. The school adds its own students.
console.log("✅ seed.js loaded successfully!");

const Seed = {
    generate() {
        const classes = [
            { id: 'class_creche',   name: 'Creche',    fee: 250, students: [] },
            { id: 'class_nursery1', name: 'Nursery 1', fee: 300, students: [] },
            { id: 'class_nursery2', name: 'Nursery 2', fee: 300, students: [] },
            { id: 'class_kg1',      name: 'KG 1',      fee: 300, students: [] },
            { id: 'class_kg2',      name: 'KG 2',      fee: 300, students: [] },
            { id: 'class_basic1',   name: 'Basic 1',   fee: 350, students: [] },
            { id: 'class_basic2',   name: 'Basic 2',   fee: 350, students: [] },
            { id: 'class_basic3',   name: 'Basic 3',   fee: 350, students: [] },
            { id: 'class_basic4',   name: 'Basic 4',   fee: 400, students: [] },
            { id: 'class_basic5',   name: 'Basic 5',   fee: 400, students: [] },
            { id: 'class_basic6',   name: 'Basic 6',   fee: 400, students: [] },
            { id: 'class_jhs1',     name: 'JHS 1',     fee: 450, students: [] },
            { id: 'class_jhs2',     name: 'JHS 2',     fee: 450, students: [] },
            { id: 'class_jhs3',     name: 'JHS 3',     fee: 450, students: [] }
        ];
        Store.set('classes', classes);
    }
};