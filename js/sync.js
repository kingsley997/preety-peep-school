// js/sync.js - Offline-first cloud sync engine (FINAL: async-safe polling + forceRefresh)
const SYNC_SCHOOL_ID = 'school-main';

const FIREBASE_CONFIG = {
    apiKey: "AIzaSyBt-BxV55ayGfHBdJCB0z9cAuVJF3ShWw8",
    authDomain: "mount-zion-sync.firebaseapp.com",
    projectId: "mount-zion-sync",
    storageBucket: "mount-zion-sync.firebasestorage.app",
    messagingSenderId: "487520115866",
    appId: "1:487520115866:web:20bb99a8ff15dd46a65323"
};

const Sync = {
    ready: false,
    waited: false,
    db: null,
    suppress: false,
    lastPush: {},
    lastRemote: {},
    pending: {},
    readyResolvers: [],
    initialSyncComplete: false,

    init(config) {
        if (String(config.apiKey).includes('PASTE_')) {
            console.warn('Sync disabled: Config missing.');
            this._setReady();
            return;
        }

        // Global safety: never block the app more than 8 seconds
        setTimeout(() => this._setReady(), 8000);

        // Poll every 200ms until ALL Firebase SDK scripts (app, auth, firestore) finish loading
        const tryInit = () => {
            // Wait until app, auth, AND firestore scripts have ALL loaded
            if (!window.firebase || !window.firebase.auth || !window.firebase.firestore) {
                setTimeout(tryInit, 200);
                return;
            }
            try {
                if (!firebase.apps.length) firebase.initializeApp(config);
                this.db = firebase.firestore();
                firebase.auth().signInAnonymously()
                    .then(() => {
                        console.log("✅ Firebase connected. Sync active.");
                        this._subscribe();
                    })
                    .catch(err => {
                        console.error('Sync auth error (Is Anonymous enabled in Firebase Console?):', err);
                        this._setReady();
                    });
            } catch (e) {
                console.error('Sync init failed:', e);
                this._setReady();
            }
        };

        tryInit();
    },

    whenReady() {
        return new Promise(res => this.ready ? res() : this.readyResolvers.push(res));
    },

    _setReady() {
        if (this.ready) return;
        this.ready = true;
        this.readyResolvers.forEach(f => f());
        this.readyResolvers = [];
    },

    col() {
        if (!this.db) return null;
        return this.db.collection('schools').doc(SYNC_SCHOOL_ID).collection('data');
    },

    _subscribe() {
        if (!this.db) return this._setReady();
        console.log("📡 Subscribing to Firestore changes...");
        this.col().onSnapshot(snap => {
            console.log(`📥 Cloud snapshot: ${snap.size} document(s)`);
            let updatedKeys = [];
            snap.docChanges().forEach(ch => {
                const key = ch.doc.id;
                const remote = ch.doc.data();
                if (!remote || typeof remote.updatedAt !== 'number') return;
                if (this.lastPush[key] && remote.updatedAt <= this.lastPush[key]) return;
                if (this.lastRemote[key] && remote.updatedAt <= this.lastRemote[key]) return;
                this.lastRemote[key] = remote.updatedAt;
                this.suppress = true;
                Store.set(key, remote.v);
                this.suppress = false;
                updatedKeys.push(key);
            });
            if (!this.initialSyncComplete) {
                this.initialSyncComplete = true;
                console.log("✅ Initial cloud sync complete.");
            }
            if (window.UI && UI.onRemoteUpdate && updatedKeys.length > 0) {
                updatedKeys.forEach(key => UI.onRemoteUpdate(key));
            }
            this._setReady();
        }, err => {
            console.error('Sync listener error (Check Firestore Rules):', err);
            this._setReady();
        });
    },

    push(key, value) {
        if (!this.db || this.suppress) return;
        clearTimeout(this.pending[key]);
        this.pending[key] = setTimeout(() => {
            const ts = Date.now();
            this.lastPush[key] = ts;
            this.lastRemote[key] = ts;
            const officer = (window.UI && UI.currentSession && UI.currentSession.username) || 'system';
            console.log(`📤 Pushing "${key}" to cloud...`);
            this.col().doc(key).set({ v: value, updatedAt: ts, officer }, { merge: true })
                .then(() => console.log(`✅ "${key}" pushed successfully`))
                .catch(e => console.error(`❌ Sync push failed for "${key}":`, e));
        }, 400);
    },

    forceRefresh() {
        if (!this.db) return Promise.resolve();
        return this.col().get().then(snap => {
            snap.forEach(doc => {
                const remote = doc.data();
                if (!remote || typeof remote.updatedAt !== 'number') return;
                this.suppress = true;
                Store.set(doc.id, remote.v);
                this.suppress = false;
            });
            console.log("🔄 Force refresh from cloud complete");
        });
    },

    wipeAll() {
        if (!this.db) return;
        this.col().get().then(snap => {
            const batch = this.db.batch();
            snap.forEach(d => batch.delete(d.ref));
            return batch.commit();
        }).catch(e => console.error('Sync wipe failed:', e));
    }
};

window.Sync = Sync;          // expose to window for the guards
Sync.init(FIREBASE_CONFIG);  // must appear EXACTLY ONCE