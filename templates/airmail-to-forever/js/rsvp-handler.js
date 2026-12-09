/**
 * RSVP & WISHES HANDLER — SCRAPBOOK
 * Menyimpan ucapan di localStorage dan siap dihubungkan ke Google Apps Script.
 */
(function () {
    const STORAGE_KEY = "scrapbook_wedding_wishes_v1";

    // URL Web App Google Apps Script (doGet) untuk membaca ucapan dari Google Sheets
    // Tambahkan ?id=SPREADSHEET_ID di belakang URL untuk setiap klien
    const WISHES_JSON_URL = "https://script.google.com/macros/s/AKfycbzW7UoIHV9yxXau6AfKgTI6AJ5j9uxzpe0Gshd8WS_9MsPfOXcU_E3RGEZt-f1NokGd/exec?id=1KyVNTeHKftLaeasuSsPJtMY__pZeYHzDAmm5iYLH7Jg";

    // Konfigurasi Google Form (ganti entry.XXXXX sesuai field di Google Form Anda)
    //https://docs.google.com/forms/d/e/1FAIpQLSeJhouiBHQpJeAhPCdKJ4zkuM5kBZkjWpcz5UPeRYuCH1MFJQ/viewform?usp=dialog
    // https://docs.google.com/forms/d/e/1FAIpQLSeJhouiBHQpJeAhPCdKJ4zkuM5kBZkjWpcz5UPeRYuCH1MFJQ/viewform?usp=dialog
    const GOOGLE_FORM_URL = "https://docs.google.com/forms/d/e/1FAIpQLSeJhouiBHQpJeAhPCdKJ4zkuM5kBZkjWpcz5UPeRYuCH1MFJQ/formResponse";
    const ENTRY_IDS = {
        nama: "entry.1999571061",
        status: "entry.454328362",
        tamu: "entry.942598086",
        pesan: "entry.1283720030"
    };

    const defaultWishes = [];

    function getWishes() {
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            return raw ? JSON.parse(raw) : defaultWishes;
        } catch {
            return defaultWishes;
        }
    }

    function saveWish(wish) {
        const list = getWishes();
        list.unshift(wish);
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
        } catch {
            // ignore storage quota errors
        }
        return list;
    }

    function renderWishes() {
        const container = document.getElementById("wishes-list");
        if (!container) return;
        const wishes = getWishes();
        container.innerHTML = wishes
            .map(
                (w) => `
                <div class="wish-note">
                    <div class="wish-header">
                        <span class="wish-name">${escapeHtml(toTitleCase(w.nama))}</span>
                        <span class="wish-badge" data-status="${escapeHtml(w.status)}">${escapeHtml(w.status)} (${w.tamu || 1})</span>
                    </div>
                    <p class="wish-text">${escapeHtml(capitalizeFirstLetter(w.pesan))}</p>
                </div>`
            )
            .join("");

        const items = container.querySelectorAll(".wish-note");
        if (items.length > 5) {
            container.style.maxHeight = "440px";
            container.style.overflowY = "auto";
        } else {
            container.style.maxHeight = "none";
            container.style.overflowY = "visible";
        }
    }

    function toTitleCase(str) {
        return String(str)
            .trim()
            .toLowerCase()
            .replace(/\b\w/g, (c) => c.toUpperCase());
    }

    function capitalizeFirstLetter(str) {
        const s = String(str).trim();
        if (!s) return "";
        return s.charAt(0).toUpperCase() + s.slice(1);
    }

    function escapeHtml(str) {
        return String(str)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;");
    }

    document.addEventListener("DOMContentLoaded", async () => {
        renderWishes();

        if (WISHES_JSON_URL) {
            try {
                const res = await fetch(WISHES_JSON_URL, { cache: "no-store" });
                if (res.ok) {
                    const remoteWishes = await res.json();
                    if (Array.isArray(remoteWishes)) {
                        localStorage.setItem(STORAGE_KEY, JSON.stringify(remoteWishes));
                        renderWishes();
                    }
                }
            } catch {
                // fallback ke localStorage jika offline
            }
        }

        const form = document.getElementById("rsvp-form");
        if (!form) return;

        form.addEventListener("submit", async (e) => {
            e.preventDefault();
            const nama = toTitleCase(document.getElementById("rsvp-name").value);
            const status = document.getElementById("rsvp-status").value;
            const tamu = parseInt(document.getElementById("rsvp-guests").value, 10) || 1;
            const pesan = capitalizeFirstLetter(document.getElementById("rsvp-message").value);

            if (!nama || !pesan) return;

            const wish = { nama, status, tamu, pesan };
            saveWish(wish);
            renderWishes();
            form.reset();

            if (typeof window.showToast === "function") {
                window.showToast("Ucapan & RSVP berhasil dikirim!");
            }

            if (GOOGLE_FORM_URL && ENTRY_IDS.nama && ENTRY_IDS.pesan) {
                try {
                    const formData = new FormData();
                    formData.append(ENTRY_IDS.nama, nama);
                    if (ENTRY_IDS.status) formData.append(ENTRY_IDS.status, status);
                    if (ENTRY_IDS.tamu) formData.append(ENTRY_IDS.tamu, String(tamu));
                    formData.append(ENTRY_IDS.pesan, pesan);

                    await fetch(GOOGLE_FORM_URL, {
                        method: "POST",
                        mode: "no-cors",
                        body: formData
                    });
                } catch {
                    // silent fallback
                }
            }
        });
    });
})();
