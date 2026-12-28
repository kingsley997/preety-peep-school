// js/sync.js - Offline-first cloud sync engine (Fixed for initial data pull)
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
        if (!window.firebase || String(config.apiKey).includes('PASTE_')) {
            console.warn('Sync disabled: Firebase SDK or config missing. Running local-only.');
            this._setReady();
            return;
        }
        
        const tryInit = () => {
            if (!window.firebase) {
                setTimeout(tryInit, 200);
                return;
            }
            
            try {
                if (!firebase.apps.length) firebase.initializeApp(config);
                this.db = firebase.firestore();
                firebase.auth().signInAnonymously()
                    .then(() => {
                        console.log("✅ Firebase authenticated. Starting sync...");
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
            setTimeout(() => this._setReady(), 5000);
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
            console.log(`📥 Received ${snap.docChanges().length} document changes from cloud`);
            
            let updatedKeys = [];
            
            snap.docChanges().forEach(ch => {
                const key = ch.doc.id;
                const remote = ch.doc.data();
                
                if (!remote || typeof remote.updatedAt !== 'number') return;
                
                // Skip our own recent pushes (echo prevention)
                if (this.lastPush[key] && remote.updatedAt <= this.lastPush[key]) {
                    console.log(`⏭️ Skipping ${key} (own echo)`);
                    return;
                }
                
                // Skip if we already have newer data
                if (this.lastRemote[key] && remote.updatedAt <= this.lastRemote[key]) {
                    console.log(`⏭️ Skipping ${key} (already have newer)`);
                    return;
                }
                
                console.log(`✅ Syncing ${key} from cloud (updatedAt: ${new Date(remote.updatedAt).toISOString()})`);
                this.lastRemote[key] = remote.updatedAt;
                this.suppress = true;
                Store.set(key, remote.v);
                this.suppress = false;
                updatedKeys.push(key);
            });
            
            // Mark initial sync as complete after first snapshot
            if (!this.initialSyncComplete) {
                this.initialSyncComplete = true;
                console.log("✅ Initial sync complete. Cloud data loaded.");
            }
            
            // Trigger UI refresh for updated keys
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
            
            console.log(`📤 Pushing ${key} to cloud (updatedAt: ${new Date(ts).toISOString()})`);
            
            this.col().doc(key).set({ v: value, updatedAt: ts, officer }, { merge: true })
                .then(() => console.log(`✅ ${key} pushed successfully`))
                .catch(e => console.error(`❌ Sync push failed for ${key}:`, e));
        }, 400);
    },

    wipeAll() {
        if (!this.db) return;
        this.col().get().then(snap => {
            const batch = this.db.batch();
            snap.forEach(d => batch.delete(d.ref));
            return batch.commit();
        }).catch(e => console.error('Sync wipe failed:', e));
    },

    // Force refresh from cloud (useful for login scenarios)
    forceRefresh() {
        if (!this.db) return Promise.resolve();
        
        return this.col().get().then(snap => {
            snap.forEach(doc => {
                const key = doc.id;
                const remote = doc.data();
                if (!remote || typeof remote.updatedAt !== 'number') return;
                
                this.suppress = true;
                Store.set(key, remote.v);
                this.suppress = false;
            });
            console.log("🔄 Force refresh complete");
        }).catch(err => console.error('Force refresh failed:', err));
    }
};

Sync.init(FIREBASE_CONFIG);