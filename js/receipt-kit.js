// js/receipt-kit.js — ONE receipt component for Print, Download and Share.
// A5 portrait, 10mm margins, centered, ALWAYS one page (mobile & desktop).
// Loads AFTER logic.js and finance.js, BEFORE app.js.
console.log("🧾 receipt-kit.js loaded — one-page A5 receipts");

(function () {
    if (!window.UI) { console.warn('receipt-kit: UI missing'); return; }

    const SCHOOL = {
        name: 'MOUNT ZION ROYAL COMPLEX',
        address: 'P.O. Box 128, Kasoa, Central Region, Ghana',
        phone: '+233 24 000 0000',
        logo: 'images/Mount-Zion-Royal-Complex-Crest.png'
    };
    const CAPTURE_W = 484; // fixed off-screen width — phone viewport never affects layout
    const money = p => 'GH₵ ' + (p / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const esc = window.esc || (s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'));
    const toast = (msg, tone) => { if (typeof UI.toast === 'function') UI.toast(msg, tone); };

    function words(n) {
        const a = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
        const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
        if (n === 0) return 'Zero';
        if (n < 20) return a[n];
        if (n < 100) return b[Math.floor(n / 10)] + (n % 10 ? ' ' + a[n % 10] : '');
        if (n < 1000) return a[Math.floor(n / 100)] + ' Hundred' + (n % 100 ? ' and ' + words(n % 100) : '');
        if (n < 1000000) return words(Math.floor(n / 1000)) + ' Thousand' + (n % 1000 ? ' ' + words(n % 1000) : '');
        return words(Math.floor(n / 1000000)) + ' Million' + (n % 1000000 ? ' ' + words(n % 1000000) : '');
    }
    const amountWords = p => words(Math.floor(p / 100)) + ' Ghana Cedis' + (p % 100 ? ' and ' + words(p % 100) + ' Pesewas' : '') + ' only';

    // ---- THE single receipt component (same design, compact enough for one A5 page) ----
    function buildHTML(m) {
        const balColor = m.balance == null ? '#111827' : m.balance > 0 ? '#dc2626' : m.balance < 0 ? '#7c3aed' : '#059669';
        const lines = (m.lines || []).map(l => `<tr><td style="padding:3px 0;border-bottom:1px dashed #e5dcc9;">${esc(l.name)}</td><td style="padding:3px 0;border-bottom:1px dashed #e5dcc9;text-align:right;white-space:nowrap;"><strong>${money(l.amount)}</strong></td></tr>`).join('');
        const totals = [];
        if (m.expected != null) totals.push(`<tr><td style="padding:3px 0;border-bottom:1px dashed #e5dcc9;">Total Fees</td><td style="padding:3px 0;border-bottom:1px dashed #e5dcc9;text-align:right;"><strong>${money(m.expected)}</strong></td></tr>`);
        if (m.paid != null) totals.push(`<tr><td style="padding:3px 0;border-bottom:1px dashed #e5dcc9;">Total Paid So Far</td><td style="padding:3px 0;border-bottom:1px dashed #e5dcc9;text-align:right;"><strong>${money(m.paid)}</strong></td></tr>`);
        if (m.balance != null) totals.push(`<tr><td style="padding:3px 0;">Balance Remaining</td><td style="padding:3px 0;text-align:right;color:${balColor};font-weight:800;">${money(m.balance)}</td></tr>`);
        return `
        <div class="receipt-doc" style="width:100%;max-width:${CAPTURE_W}px;margin:0 auto;box-sizing:border-box;background:#ffffff;color:#111827;font-family:'Segoe UI',Arial,sans-serif;padding:16px 18px;position:static;">
            <div style="text-align:center;border-bottom:2px solid #0f172a;padding-bottom:8px;margin-bottom:8px;">
                <img src="${SCHOOL.logo}" alt="logo" style="max-height:56px;width:auto;object-fit:contain;display:block;margin:0 auto 4px;">
                <div style="font-size:16px;font-weight:800;letter-spacing:.4px;color:#0f172a;">${SCHOOL.name}</div>
                <div style="font-size:9.5px;color:#6b7280;">${SCHOOL.address} · Tel: ${SCHOOL.phone}</div>
                <div style="margin-top:5px;font-size:12px;font-weight:800;letter-spacing:2px;color:#0f172a;">OFFICIAL RECEIPT</div>
            </div>
            <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;font-size:10.5px;margin-bottom:6px;">
                <span><b>No:</b> ${esc(m.no)}</span><span><b>Date:</b> ${esc(m.date)}${m.time ? ' ' + esc(m.time) : ''}</span>
            </div>
            <div style="background:#f6f1e7;border:1px solid #e5dcc9;border-radius:6px;padding:6px 9px;font-size:10.5px;margin-bottom:7px;">
                <div style="margin:1px 0;"><b>Student:</b> ${esc(m.student)}${m.sid ? ' <span style="color:#6b7280;">(' + esc(m.sid) + ')</span>' : ''}</div>
                <div style="margin:1px 0;"><b>Class:</b> ${esc(m.className)}${m.term ? ' · <b>Term:</b> ' + esc(m.term) + ', ' + esc(m.year || '') : ''}</div>
                <div style="margin:1px 0;"><b>Method:</b> ${esc(m.method || 'Cash')}${m.ref ? ' · Ref: ' + esc(m.ref) : ''}</div>
            </div>
            ${lines ? `<table style="width:100%;border-collapse:collapse;font-size:10.5px;margin-bottom:7px;">${lines}</table>` : ''}
            <div style="text-align:center;background:#0f172a;color:#fff;border-radius:6px;padding:9px;margin-bottom:5px;">
                <div style="font-size:9.5px;opacity:.85;">AMOUNT PAID</div>
                <div style="font-size:21px;font-weight:800;">${money(m.amount)}</div>
            </div>
            <div style="text-align:center;font-size:10px;font-style:italic;color:#374151;margin-bottom:7px;">${esc(amountWords(m.amount))}</div>
            ${totals.length ? `<table style="width:100%;border-collapse:collapse;font-size:10.5px;margin-bottom:7px;">${totals.join('')}</table>` : ''}
            ${m.balance === 0 ? '<div style="text-align:center;margin:4px 0 7px;"><span style="display:inline-block;border:3px double #059669;color:#059669;font-weight:800;letter-spacing:2px;padding:3px 14px;border-radius:5px;transform:rotate(-4deg);font-size:12px;">FULLY PAID</span></div>' : ''}
            <div style="display:flex;justify-content:space-between;align-items:flex-end;gap:10px;margin-top:10px;font-size:10px;">
                <div>Received by: <b>${esc(m.officer || '—')}</b></div>
                <div style="text-align:center;"><div style="width:140px;border-bottom:1.5px solid #111827;height:20px;"></div><div>Cashier Signature</div></div>
            </div>
            <div style="text-align:center;margin-top:8px;font-size:9px;color:#6b7280;border-top:1px solid #e5dcc9;padding-top:6px;">
                Thank you for your payment. · Computer-generated receipt, valid without alteration.
            </div>
        </div>`;
    }

    const fileName = m => `Receipt_${String(m.student || 'Student').replace(/\s+/g, '_')}_${m.no || 'copy'}.pdf`;

    // ---- Off-screen render at FIXED width (never the phone viewport) ----
    async function renderCanvas(m) {
        const host = document.createElement('div');
        host.style.cssText = `position:fixed;left:-10000px;top:0;width:${CAPTURE_W}px;background:#ffffff;z-index:-1;pointer-events:none;`;
        host.innerHTML = buildHTML(m);
        document.body.appendChild(host);
        const node = host.firstElementChild;
        const imgs = [...node.querySelectorAll('img')];
        await Promise.race([
            Promise.all(imgs.map(img => img.complete ? Promise.resolve() : new Promise(r => { img.onload = img.onerror = r; }))),
            new Promise(r => setTimeout(r, 1500))
        ]);
        await new Promise(r => setTimeout(r, 60));
        const canvas = await html2canvas(node, {
            scale: 2, backgroundColor: '#ffffff',
            width: CAPTURE_W, windowWidth: CAPTURE_W,
            scrollX: 0, scrollY: 0, logging: false, useCORS: true
        });
        host.remove();
        return canvas;
    }

    // ---- ONE A5 page, contain-fit, centered both axes. No page loop exists. ----
    function pdfFromCanvas(canvas) {
        const JsPDF = window.jspdf && window.jspdf.jsPDF;
        const pdf = new JsPDF({ unit: 'mm', format: 'a5', orientation: 'portrait', compress: true });
        const PW = 148, PH = 210, M = 10, CW = PW - M * 2, CH = PH - M * 2;
        let iw = CW, ih = canvas.height * iw / canvas.width;
        if (ih > CH) { const f = CH / ih; iw *= f; ih = CH; }
        const x = (PW - iw) / 2, y = (PH - ih) / 2;
        pdf.addImage(canvas.toDataURL('image/jpeg', 0.95), 'JPEG', x, y, iw, ih);
        return pdf;
    }

    async function download(m) {
        if (!window.html2canvas || !(window.jspdf && window.jspdf.jsPDF)) { print(m); return; }
        toast('Generating one-page A5 PDF…', 'info');
        try {
            const canvas = await renderCanvas(m);
            pdfFromCanvas(canvas).save(fileName(m));
            toast('Receipt downloaded — 1 page, centered', 'success');
        } catch (e) {
            console.error('Receipt PDF failed, falling back to print:', e);
            print(m);
        }
    }

    // ---- PRINT: same component, everything else hidden, A5 @page 10mm ----
    function print(m) {
        let root = document.getElementById('receipt-print-root');
        if (root) root.remove();
        root = document.createElement('div');
        root.id = 'receipt-print-root';
        root.innerHTML = buildHTML(m);
        document.body.appendChild(root);
        document.body.classList.add('receipt-printing');
        let cleaned = false;
        const cleanup = () => {
            if (cleaned) return; cleaned = true;
            document.body.classList.remove('receipt-printing');
            root.remove();
            window.removeEventListener('afterprint', cleanup);
        };
        window.addEventListener('afterprint', cleanup);
        setTimeout(() => {
            try { window.print(); } catch (e) {}
            setTimeout(cleanup, 2500);
        }, 120);
    }

    async function share(m) {
        const text = `${SCHOOL.name}\nOFFICIAL RECEIPT ${m.no}\n${m.student} · ${m.className}\nAmount: ${money(m.amount)}\n${m.balance != null ? 'Balance: ' + money(m.balance) + '\n' : ''}Received by: ${m.officer || '—'}`;
        try {
            if (window.html2canvas && window.jspdf && navigator.canShare) {
                const canvas = await renderCanvas(m);
                const blob = pdfFromCanvas(canvas).output('blob');
                const file = new File([blob], fileName(m), { type: 'application/pdf' });
                if (navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: 'Receipt ' + m.no, text }); return; }
            }
            if (navigator.share) { await navigator.share({ title: 'Receipt ' + m.no, text }); return; }
        } catch (e) { /* cancelled or unsupported */ }
        window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank', 'noopener');
    }

    window.ReceiptKit = { buildHTML, print, download, share };

    // ---- Models ----
    const finModel = () => {
        const r = UI.fin && UI.fin.receipt;
        if (!r) return null;
        return {
            no: r.no, date: r.date, time: r.time,
            student: r.name || r.student, sid: r.sid,
            className: r.className, term: r.term, year: r.year,
            method: r.method, ref: r.ref,
            amount: r.amount, expected: r.expected, paid: r.paid, balance: r.balance,
            officer: r.officer
        };
    };

    // ---- Install overrides (idempotent; re-asserted on load so the old A4 slicer can never run) ----
    function install() {
        UI.finPrintReceipt = function () { const m = finModel(); if (m) print(m); };
        UI.finDownloadReceipt = function () { const m = finModel(); if (m) download(m); };
        UI.finShareReceipt = function () { const m = finModel(); if (m) share(m); };

        if (typeof UI.showPaymentReceipt === 'function' && !UI.showPaymentReceipt.__kitWrapped) {
            const orig = UI.showPaymentReceipt.bind(UI);
            const wrapped = function (studentId, classId, total, details, method, note, dateStr, timeStr) {
                orig(studentId, classId, total, details, method, note, dateStr, timeStr);
                try {
                    const cls = (Store.get('classes') || []).find(c => c.id === classId);
                    const stu = cls && (cls.students || []).find(s => s.id === studentId);
                    const node = document.getElementById('fee-receipt-content');
                    const noMatch = node ? (node.textContent.match(/Receipt #:\s*(\S+)/) || []) : [];
                    UI._legacyReceipt = {
                        no: noMatch[1] || ('RCT-' + Date.now().toString().slice(-6)),
                        date: dateStr, time: timeStr,
                        student: stu ? stu.name : 'Student', sid: stu && stu.sid ? stu.sid : '',
                        className: cls ? cls.name : '', method,
                        amount: total,
                        lines: (details || []).map(d => {
                            const i = d.lastIndexOf(':');
                            return { name: d.slice(0, i).trim(), amount: Math.round(parseFloat(d.slice(i + 1).replace(/[^\d.]/g, '')) * 100) || 0 };
                        }),
                        officer: (UI.currentSession && UI.currentSession.username) || 'Unknown'
                    };
                } catch (e) { console.warn('legacy receipt capture skipped:', e); }
            };
            wrapped.__kitWrapped = true;
            UI.showPaymentReceipt = wrapped;
        }
        UI.downloadFeeReceipt = function () {
            const m = UI._legacyReceipt || finModel();
            if (m) download(m);
        };
    }

    install();
    window.addEventListener('load', install);
})();