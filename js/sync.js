// js/sync.js — offline-first cloud sync engine (status-safe, single authority per key)
console.log("✅ sync.js loaded successfully!");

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
    connected: false,
    db: null,
    suppress: false,
    lastPush: {},
    lastRemote: {},
    pending: {},
    readyResolvers: [],
    initialSyncComplete: false,

    init(config) {
        if (String(config.apiKey).includes('PASTE_')) {
            console.warn('Sync disabled: config missing.');
            this._setReady();
            return;
        }
        setTimeout(() => this._setReady(), 8000);
        const tryInit = () => {
            if (!window.firebase || !window.firebase.auth || !window.firebase.firestore) {
                setTimeout(tryInit, 200);
                return;
            }
            try {
                if (!firebase.apps.length) firebase.initializeApp(config);
                this.db = firebase.firestore();
                firebase.auth().signInAnonymously()
                    .then(() => {
                        this.connected = true;
                        console.log("✅ Firebase connected. Sync active.");
                        this._notifyStatus();
                        this._subscribe();
                    })
                    .catch(err => {
                        console.error('Sync auth error (enable Anonymous in Firebase Console):', err);
                        this.connected = false;
                        this._notifyStatus();
                        this._setReady();
                    });
            } catch (e) {
                console.error('Sync init failed:', e);
                this.connected = false;
                this._notifyStatus();
                this._setReady();
            }
        };
        tryInit();
    },

    _notifyStatus() {
        if (window.UI && typeof UI.onSyncStatus === 'function') UI.onSyncStatus(this.connected);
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
            const updatedKeys = [];
            snap.docChanges().forEach(ch => {
                if (ch.type === 'removed') return;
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
            if (updatedKeys.length && window.UI && typeof UI.onRemoteUpdate === 'function') {
                updatedKeys.forEach(key => UI.onRemoteUpdate(key));
            }
            this.connected = true;
            this._notifyStatus();
            this._setReady();
        }, err => {
            console.error('Sync listener error (check Firestore Rules):', err);
            this.connected = false;
            this._notifyStatus();
            this._setReady();
        });
    },

    push(key, value) {
        if (!this.db || this.suppress) return;
        clearTimeout(this.pending[key]);
        this.pending[key] = setTimeout(() => {
            const ts = Date.now();
            this.lastPush[key] = ts;
            const officer = (window.UI && UI.currentSession && UI.currentSession.username) || 'system';
            this.col().doc(key).set({ v: value, updatedAt: ts, officer }, { merge: true })
                .then(() => { this.connected = true; this._notifyStatus(); })
                .catch(e => {
                    console.error(`❌ Sync push failed for "${key}":`, e);
                    this.connected = false;
                    this._notifyStatus();
                });
        }, 350);
    },

    forceRefresh() {
        if (!this.db) return Promise.resolve();
        return this.col().get().then(snap => {
            snap.forEach(doc => {
                const remote = doc.data();
                if (!remote || typeof remote.updatedAt !== 'number') return;
                if (this.lastPush[doc.id] && remote.updatedAt <= this.lastPush[doc.id]) return;
                if (this.lastRemote[doc.id] && remote.updatedAt <= this.lastRemote[doc.id]) return;
                this.lastRemote[doc.id] = remote.updatedAt;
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

window.Sync = Sync;
Sync.init(FIREBASE_CONFIG);