// js/store.js
const LOCAL_ONLY_KEYS = ['current_session'];

const Store = {
    get(key) {
        const data = localStorage.getItem(`alpha_tech_${key}`);
        return data ? JSON.parse(data) : null;
    },

    set(key, value) {
        localStorage.setItem(`alpha_tech_${key}`, JSON.stringify(value));
        // Device-private keys (like the login session) must NEVER sync,
        // otherwise a reload restores another device's session.
        if (window.Sync && !LOCAL_ONLY_KEYS.includes(key)) Sync.push(key, value);
    },

    init() {
        if (this.get('initialized')) {
            console.log("Database already exists. Loading data...");
            return;
        }
        if (window.Sync) {
            Sync.whenReady().then(() => {
                if (this.get('initialized')) {
                    console.log("☁️ Cloud data received. Loading school data...");
                    return;
                }
                console.log("First run (cloud empty). Seeding empty classes...");
                Seed.generate();
                this.set('initialized', true);
            });
        } else {
            Seed.generate();
            this.set('initialized', true);
        }
    }
};

window.Store = Store;