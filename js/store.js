// js/store.js
const Store = {
    get(key) {
        const data = localStorage.getItem(`alpha_tech_${key}`);
        return data ? JSON.parse(data) : null;
    },

    set(key, value) {
        localStorage.setItem(`alpha_tech_${key}`, JSON.stringify(value));
        if (window.Sync) Sync.push(key, value);
    },

    init() {
        if (this.get('initialized')) {
            console.log("Database already exists. Loading data...");
            console.log("Classes:", this.get('classes'));
            return;
        }

        // Fresh device: consult the cloud BEFORE creating anything
        if (window.Sync) {
            Sync.whenReady().then(() => {
                if (this.get('initialized')) {
                    console.log("☁️ Cloud data received. Loading school data...");
                    console.log("Classes:", this.get('classes'));
                    return;
                }
                console.log("First time running (cloud empty). Seeding empty classes...");
                Seed.generate();
                this.set('initialized', true);
            });
        } else {
            console.log("First time running. Seeding empty classes...");
            Seed.generate();
            this.set('initialized', true);
        }
    }
};