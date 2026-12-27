// js/app.js - Bulletproof splash killer
(function () {
    console.log("✅ App.js loaded. Starting splash sequence...");

    // Absolute safety: if splash is still visible after 10 seconds, KILL IT.
    // This runs even if Firebase CDN is blocked, Store throws, or anything else fails.
    const SAFETY_TIMEOUT = 10000;
    let splashKilled = false;

    function killSplash(reason) {
        if (splashKilled) return;
        splashKilled = true;
        console.log("🛑 Killing splash:", reason);

        try {
            const splash = document.getElementById('splash-container');
            if (splash) {
                splash.style.display = 'none';
                splash.style.pointerEvents = 'none';
                splash.style.zIndex = '-1';
            }
            const app = document.getElementById('app');
            if (app) app.style.display = 'block';
        } catch (e) {
            console.error("Error hiding splash:", e);
        }

        // Initialize data + UI (wrapped so errors can't block the app)
        try {
            if (typeof Store !== 'undefined') {
                console.log("📦 Calling Store.init()");
                Store.init();
            } else {
                console.warn("⚠️ Store is not defined!");
            }
        } catch (e) {
            console.error("❌ Store.init() threw:", e);
        }

        try {
            if (typeof UI !== 'undefined') {
                console.log("🎨 Calling UI.init()");
                UI.init();
            } else {
                console.warn("⚠️ UI is not defined!");
            }
        } catch (e) {
            console.error("❌ UI.init() threw:", e);
        }
    }

    // Safety net: fire after 10s no matter what
    setTimeout(() => killSplash("safety timeout (10s)"), SAFETY_TIMEOUT);

    // Normal splash sequence
    document.addEventListener('DOMContentLoaded', () => {
        console.log("✅ DOMContentLoaded fired");
        const splashContainer = document.getElementById('splash-container');
        const SCHOOL_DISPLAY_TIME = 1500;
        const ALPHA_DISPLAY_TIME = 1500;
        const FADE_SPEED = 500;

        setTimeout(() => {
            try {
                if (splashContainer) splashContainer.style.backgroundColor = '#0B1120';
            } catch (e) { console.error("Splash color change failed:", e); }

            setTimeout(() => {
                setTimeout(() => {
                    killSplash("normal sequence complete");
                }, FADE_SPEED);
            }, ALPHA_DISPLAY_TIME);
        }, SCHOOL_DISPLAY_TIME);
    });
})();