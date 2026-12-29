import { initializeApp } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js";
import { getAuth, signInAnonymously } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js";
import { getDatabase, ref, get, push, update, set, onValue, query, orderByChild, limitToLast } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-database.js";
import { firebaseConfig } from "./firebase-config.js";

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getDatabase(app);
const authReady = signInAnonymously(auth);

const STATUS_LIST = [
  "Menunggu Konfirmasi",
  "Pengecekan",
  "Menunggu Persetujuan",
  "Dalam Pengerjaan",
  "Selesai",
  "Sudah Diambil"
];
const $ = (id) => document.getElementById(id);
const bookingForm = $("bookingForm");
const bookingMessage = $("bookingMessage");
const trackingForm = $("trackingForm");
const trackingResult = $("trackingResult");

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, c => ({
    "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#039;"
  })[c]);
}
function bookingCode() {
  const bytes = new Uint8Array(5);
  crypto.getRandomValues(bytes);
  return "CC-" + [...bytes].map(x => x.toString(16).padStart(2,"0")).join("").toUpperCase();
}
function showToast(message) {
  const toast = $("toast");
  if (!toast) return;
  toast.textContent = message;
  toast.classList.add("show");
  setTimeout(() => toast.classList.remove("show"), 3000);
}

// Navigasi mobile
$("menuToggle")?.addEventListener("click", () => $("navMenu")?.classList.toggle("show"));
document.querySelectorAll("#navMenu a").forEach(a => a.addEventListener("click", () => $("navMenu")?.classList.remove("show")));

bookingForm?.addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = bookingForm.querySelector('button[type="submit"]');
  button.disabled = true;
  bookingMessage.textContent = "Mengirim booking...";
  try {
    const credential = await authReady;
    const data = new FormData(bookingForm);
    const name = String(data.get("name") || "").trim();
    const phone = String(data.get("phone") || "").trim();
    const device = String(data.get("device") || "").trim();
    const problem = String(data.get("problem") || "").trim();
    const description = String(data.get("description") || "").trim();
    if (!name || !phone || !device || !problem) throw new Error("Mohon lengkapi semua data wajib.");

    const code = bookingCode();
    const bookingId = push(ref(db, "bookings")).key;
    const now = Date.now();
    const booking = {
      code, name, phone, device, problem, description,
      status: STATUS_LIST[0], ownerUid: credential.user.uid,
      createdAt: now, updatedAt: now
    };
    // Data pribadi hanya di /bookings; trackingIndex hanya berisi data minimum.
    const publicTracking = {
      code, device, problem, status: STATUS_LIST[0],
      createdAt: now, updatedAt: now
    };
    const changes = {};
    changes[`bookings/${bookingId}`] = booking;
    changes[`trackingIndex/${code}`] = publicTracking;
    await update(ref(db), changes);

    bookingMessage.className = "message success";
    bookingMessage.innerHTML = `Booking berhasil dikirim!<br>Kode booking: <strong>${escapeHTML(code)}</strong><br>Simpan kode ini untuk tracking.`;
    bookingForm.reset();
    showToast("Booking berhasil disimpan.");
  } catch (error) {
    console.error(error);
    bookingMessage.className = "message error";
    bookingMessage.textContent = error.message || "Booking gagal. Silakan coba kembali.";
  } finally {
    button.disabled = false;
  }
});

trackingForm?.addEventListener("submit", async (event) => {
  event.preventDefault();
  const code = $("trackingCode").value.trim().toUpperCase();
  trackingResult.textContent = "Memeriksa status service...";
  try {
    await authReady;
    const snap = await get(ref(db, `trackingIndex/${code}`));
    if (!snap.exists()) throw new Error("Kode booking tidak ditemukan.");
    const item = snap.val();
    const current = STATUS_LIST.indexOf(item.status);
    trackingResult.innerHTML = `
      <div class="tracking-result">
        <h3>${escapeHTML(item.code)}</h3>
        <p><strong>Perangkat:</strong> ${escapeHTML(item.device)}</p>
        <p><strong>Kerusakan:</strong> ${escapeHTML(item.problem)}</p>
        <p><strong>Status:</strong> <span class="tracking-status">${escapeHTML(item.status)}</span></p>
        <ol class="tracking-steps">
          ${STATUS_LIST.map((s, i) => {
            const state = i < current ? "done" : i === current ? "now" : "next";
            const mark = i < current ? '<i class="bi bi-check-lg"></i>' : String(i + 1);
            const tag = i === current ? ' <em>● status saat ini</em>' : "";
            return `<li class="tstep ${state}"><span class="tstep-dot">${mark}</span><span class="tstep-label">${escapeHTML(s)}${tag}</span></li>`;
          }).join("")}
        </ol>
        <small>Update: ${new Date(item.updatedAt || item.createdAt).toLocaleString("id-ID")}</small>
      </div>`;
  } catch (error) {
    trackingResult.innerHTML = `<p class="message error">${escapeHTML(error.message || "Tracking gagal.")}</p>`;
  }
});

// Tombol bagikan aplikasi + popup pilihan (WhatsApp / Salin Link / aplikasi lainnya).
const shareModal = $("shareModal");
const SHARE_TEXT = "CampCell Service HP — solusi service HP profesional, terpercaya dan berkualitas 🔧📱 Yuk booking service di sini!";
// URL situs yang rapi untuk dibagikan: "index.html" di ujung alamat SELALU
// dibuang, jadi link yang dibagikan/dihasilkan selalu bentuk .../CampCell-Service-HP/
function siteShareUrl() {
  try {
    const u = new URL(location.href);
    u.pathname = u.pathname.replace(/index\.html$/i, "");
    u.search = "";
    u.hash = "";
    return u.toString();
  } catch (err) {
    return location.href.replace(/index\.html$/i, "");
  }
}
function openShare() {
  if (!shareModal) return;
  shareModal.hidden = false;
  requestAnimationFrame(() => shareModal.classList.add("open"));
}
function closeShare() {
  if (!shareModal || shareModal.hidden) return;
  shareModal.classList.remove("open");
  setTimeout(() => { shareModal.hidden = true; }, 180);
}
$("shareAppBtn")?.addEventListener("click", openShare);
$("shareClose")?.addEventListener("click", closeShare);
shareModal?.addEventListener("click", e => { if (e.target === shareModal) closeShare(); });
document.addEventListener("keydown", e => { if (e.key === "Escape") closeShare(); });
$("shareWhatsapp")?.addEventListener("click", () => {
  window.open("https://wa.me/?text=" + encodeURIComponent(`${SHARE_TEXT} ${siteShareUrl()}`), "_blank", "noopener");
  closeShare();
});
// Salin Link: menyalin alamat situs tanpa "index.html" di ujungnya.
$("shareCopy")?.addEventListener("click", async () => {
  const ok = await copyText(siteShareUrl());
  showToast(ok ? "Link berhasil disalin (tanpa index.html)." : "Gagal menyalin link. Coba lagi, atau salin dari bilah alamat browser.");
  if (ok) closeShare();
});
// Salin teks ke papan klip dengan dua cara: Clipboard API lalu cara lama
// (textarea + execCommand) untuk browser/keadaan yang memblokir API baru.
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch (err) { /* coba cara lama */ }
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.style.position = "fixed";
  ta.style.opacity = "0";
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try { ok = document.execCommand("copy"); } catch (err) { ok = false; }
  ta.remove();
  return ok;
}
$("shareOther")?.addEventListener("click", async () => {
  const data = { title: "CampCell Service HP", text: SHARE_TEXT, url: siteShareUrl() };
  try {
    if (navigator.share) {
      await navigator.share(data);
      closeShare();
      return;
    }
    const ok = await copyText(`${SHARE_TEXT} ${siteShareUrl()}`);
    showToast(ok ? "Link disalin. Tempel di aplikasi mana pun untuk membagikan." : "Gagal menyalin. Salin alamat situs dari bilah alamat browser Anda.");
    closeShare();
  } catch (err) {
    // Pengguna membatalkan lembar bagikan bawaan — tutup tanpa pesan.
    if (err && err.name !== "AbortError") closeShare();
  }
});

// Tombol install aplikasi mengambang: posisinya tetap (fixed) di tengah
// bawah layar sehingga tidak bergerak saat halaman digulir, dan hilang
// permanen setelah aplikasi terinstal.
const installFab = document.createElement("button");
installFab.type = "button";
installFab.className = "install-fab";
installFab.hidden = true;
installFab.setAttribute("aria-label", "Install aplikasi CampCell");
installFab.innerHTML = '<span class="install-title"><i class="bi bi-download"></i> Install</span><small>Aplikasi hanya bisa diinstal via browser Chrome</small>';
document.body.appendChild(installFab);
let deferredInstall = null;
const isStandalone = () => window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent);
// Penanda "aplikasi sudah diinstal" disimpan sebagai WAKTU (bukan angka "1"
// yang berlaku selamanya) dan otomatis kedaluwarsa setelah 14 hari.
// PENTING: saat aplikasi di-uninstall dari HP, Chrome TIDAK menghapus data
// situs (localStorage), jadi penanda permanen versi lama membuat tombol
// tidak pernah muncul lagi hanya di Chrome (browser lain tidak punya
// penanda karena tidak pernah menginstal). Penanda lama berisi "1" otomatis
// dianggap tidak sah, dan penanda juga dihapus saat Chrome membuktikan
// aplikasi TIDAK terinstal (beforeinstallprompt hanya dikirim bila belum
// terinstal), sehingga tombol selalu kembali muncul setelah uninstall.
const INSTALL_FLAG = "campcellAppInstalled";
const INSTALL_FLAG_TTL = 14 * 24 * 60 * 60 * 1000; // 14 hari
function markInstalled() {
  try { localStorage.setItem(INSTALL_FLAG, String(Date.now())); } catch (err) { /* mode privat */ }
}
function isFlaggedInstalled() {
  try {
    const saved = Number(localStorage.getItem(INSTALL_FLAG) || 0);
    if (saved && Date.now() - saved < INSTALL_FLAG_TTL) return true; // penanda masih valid
    localStorage.removeItem(INSTALL_FLAG); // penanda lama ("1") atau sudah kedaluwarsa
  } catch (err) { /* mode privat */ }
  return false;
}
function hideInstallFab(permanent) {
  installFab.hidden = true;
  if (permanent) markInstalled();
}
function maybeShowInstallFab() {
  if (isStandalone()) return;
  if (isFlaggedInstalled()) return;
  installFab.hidden = false;
}
window.addEventListener("beforeinstallprompt", e => {
  e.preventDefault();
  deferredInstall = e;
  try { localStorage.removeItem(INSTALL_FLAG); } catch (err) { /* mode privat */ }
  maybeShowInstallFab();
});
window.addEventListener("appinstalled", () => hideInstallFab(true));
installFab.addEventListener("click", async () => {
  if (deferredInstall) {
    installFab.disabled = true;
    deferredInstall.prompt();
    try {
      const choice = await deferredInstall.userChoice;
      if (choice && choice.outcome === "accepted") hideInstallFab(true);
    } catch (err) { console.error(err); }
    deferredInstall = null;
    installFab.disabled = false;
    return;
  }
  if (isIOS()) showToast('Di iPhone: tekan tombol Bagikan (kotak dengan panah) lalu pilih "Add to Home Screen".');
  else showToast('Jika aplikasi sudah terinstal, buka dari layar utama. Jika belum: buka menu browser (titik tiga) lalu pilih "Install app" / "Tambahkan ke layar utama".');
});
if (!isStandalone()) setTimeout(maybeShowInstallFab, 1800);

// Testimoni pelanggan: disimpan dan ditampilkan melalui Firebase Realtime Database.
const testimonialToggle = $("testimonialToggle");
const testimonialPanel = $("testimonialPanel");
const testimonialForm = $("testimonialForm");
const testimonialList = $("testimonialList");
const testimonialFormMessage = $("testimonialFormMessage");

testimonialToggle?.addEventListener("click", () => {
  const isOpening = testimonialPanel.hidden;
  testimonialPanel.hidden = !isOpening;
  testimonialToggle.setAttribute("aria-expanded", String(isOpening));
  $("testimonialToggleText").textContent = isOpening ? "Sembunyikan Form Testimoni" : "Lihat Form Testimoni";
  $("testimonialToggleIcon").className = isOpening ? "bi bi-chevron-up" : "bi bi-chevron-down";
  if (isOpening) refreshTestimonials?.();
});

// Bintang penilaian interaktif (pengganti dropdown bintang hitam).
const starRating = $("starRating");
const ratingInput = $("testimonialRating");
function setRatingValue(value) {
  if (ratingInput) ratingInput.value = String(value);
  starRating?.querySelectorAll(".star-btn").forEach(btn => {
    const active = Number(btn.dataset.value) <= value;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-pressed", String(active));
  });
}
starRating?.querySelectorAll(".star-btn").forEach(btn => {
  btn.addEventListener("click", () => setRatingValue(Number(btn.dataset.value)));
});

// Tombol panah: geser daftar testimoni satu kartu ke kiri/kanan.
function slideTestimonials(direction) {
  if (!testimonialList) return;
  const card = testimonialList.querySelector(".testimonial-card");
  const step = card ? card.getBoundingClientRect().width + 14 : 320;
  testimonialList.scrollBy({ left: direction * step, behavior: "smooth" });
}
$("testiPrev")?.addEventListener("click", () => slideTestimonials(-1));
$("testiNext")?.addEventListener("click", () => slideTestimonials(1));

// Avatar inisial dengan warna tetap untuk nama yang sama.
const AVATAR_COLORS = ["#f2b705","#0ea5e9","#10b981","#f97316","#8b5cf6","#ec4899","#14b8a6","#ef4444"];
function avatarColor(name) {
  let h = 0;
  for (const ch of String(name || "")) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return AVATAR_COLORS[h % AVATAR_COLORS.length];
}
function avatarInitial(name) {
  const s = String(name || "").trim();
  return s ? s[0].toUpperCase() : "?";
}

function renderTestimonials(items) {
  if (!testimonialList) return;
  if (!items.length) {
    testimonialList.innerHTML = '<div class="testimonial-empty">Belum ada testimoni. Jadilah pelanggan pertama yang berbagi pengalaman!</div>';
    return;
  }
  testimonialList.innerHTML = items.map(item => {
    const rating = Math.max(1, Math.min(5, Number(item.rating) || 5));
    const stars = "★".repeat(rating) + "☆".repeat(5 - rating);
    const date = item.createdAt ? new Date(item.createdAt).toLocaleDateString("id-ID", {day:"numeric",month:"short",year:"numeric"}) : "";
    const reply = (item.reply && String(item.reply.message || "").trim()) ? item.reply : null;
    const replyDate = reply && reply.repliedAt ? new Date(reply.repliedAt).toLocaleDateString("id-ID", {day:"numeric",month:"short",year:"numeric"}) : "";
    return `<article class="testimonial-card">
      <div class="testimonial-author">
        <div class="testimonial-avatar" style="background-color:${avatarColor(item.name)}" aria-hidden="true">${escapeHTML(avatarInitial(item.name))}</div>
        <div class="testimonial-author-info"><strong>${escapeHTML(item.name)}</strong><small>${escapeHTML(date)}</small></div>
      </div>
      <div class="testimonial-stars" aria-label="Penilaian ${rating} dari 5">${stars}</div>
      <p class="testimonial-quote">“${escapeHTML(item.message)}”</p>
      ${reply ? `
      <div class="testimonial-reply">
        <div class="testimonial-reply-head"><i class="bi bi-shop"></i> Balasan CampCell Service HP</div>
        <p>${escapeHTML(reply.message)}</p>
        ${replyDate ? `<small>${escapeHTML(replyDate)}</small>` : ""}
      </div>` : ""}
    </article>`;
  }).join("");
}

// Daftar testimoni dibaca lewat REST HTTPS langsung + penyegaran otomatis.
// CATATAN PENTING: jalur baca SDK (websocket/long-poll) pada database ini
// terbukti sering mengembalikan salinan usang (hanya 1 testimoni) di awal
// sesi dan tidak pernah memperbarui, sementara baca REST (fetch HTTPS biasa
// dengan token autentikasi, diuji langsung di situs) selalu mengembalikan
// data lengkap. Penulisan (kirim testimoni) tetap memakai SDK karena selalu
// berhasil, dan listener realtime (onValue) tidak dipakai sama sekali.
let refreshTestimonials = null;

if (testimonialList) {
  authReady.then(() => {
    const loadTestimonials = async () => {
      try {
        const user = auth.currentUser;
        if (!user) return;
        const token = await user.getIdToken();
        const url = `${firebaseConfig.databaseURL}/testimonials.json?auth=${encodeURIComponent(token)}&t=${Date.now()}`;
        const res = await fetch(url, { cache: "no-store" });
        if (!res.ok) throw new Error("HTTP " + res.status);
        const raw = await res.json();
        const items = [];
        Object.keys(raw || {}).forEach(key => {
          const val = raw[key];
          if (val && val.message) items.push({ id: key, ...val });
        });
        items.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        renderTestimonials(items.slice(0, 20));
      } catch (error) {
        console.error("Gagal memuat testimoni:", error);
        // Bila sesaat gagal, jangan menimpa daftar yang sudah tampil.
        if (!testimonialList.querySelector(".testimonial-card")) {
          testimonialList.innerHTML = '<div class="testimonial-empty">Testimoni belum dapat dimuat. Silakan coba lagi nanti.</div>';
        }
      }
    };
    refreshTestimonials = loadTestimonials;
    loadTestimonials();
    // Segarkan berkala dan saat tab kembali aktif.
    setInterval(loadTestimonials, 30000);
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) loadTestimonials();
    });
  }).catch(error => {
    console.error("Autentikasi testimoni gagal:", error);
    testimonialList.innerHTML = '<div class="testimonial-empty">Testimoni belum dapat dimuat saat ini.</div>';
  });
}

testimonialForm?.addEventListener("submit", async event => {
  event.preventDefault();
  const submit = $("testimonialSubmit");
  submit.disabled = true;
  testimonialFormMessage.className = "message";
  testimonialFormMessage.textContent = "Mengirim testimoni...";
  try {
    const credential = await authReady;
    const formData = new FormData(testimonialForm);
    const name = String(formData.get("name") || "").trim().slice(0, 50);
    const rating = Number(formData.get("rating"));
    const message = String(formData.get("message") || "").trim().slice(0, 500);
    if (!name || !message || !Number.isInteger(rating) || rating < 1 || rating > 5) {
      throw new Error("Mohon isi nama, penilaian, dan testimoni dengan benar.");
    }
    const itemRef = push(ref(db, "testimonials"));
    await set(itemRef, { name, rating, message, createdAt: Date.now(), ownerUid: credential.user.uid });
    testimonialForm.reset();
    setRatingValue(5);
    testimonialFormMessage.className = "message success";
    testimonialFormMessage.textContent = "Terima kasih! Testimoni Anda berhasil dikirim.";
    showToast("Testimoni berhasil dikirim.");
    refreshTestimonials?.();
  } catch (error) {
    console.error(error);
    testimonialFormMessage.className = "message error";
    testimonialFormMessage.textContent = error.message || "Testimoni gagal dikirim. Silakan coba kembali.";
  } finally {
    submit.disabled = false;
  }
});

if ($("year")) $("year").textContent = new Date().getFullYear();

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch(console.error));
}

// --- Logo Mas Gondrong---
  const canvas = document.getElementById('fireCanvas');
  const ctx = canvas.getContext('2d');
  const width = canvas.width;
  const height = canvas.height;
  const centerX = width / 2;
  const centerY = height / 2;
  const radius = 40;

  class FlameParticle {
    constructor(angle) {
      this.angle = angle;
      this.radius = radius + (Math.random() * 7 - 3);
      this.size = Math.random() * 4 + 3;
      this.speedAngle = 0.004 + Math.random() * 0.004;
      this.flameLength = 10 + Math.random() * 10;
      this.offset = Math.random() * 1000;
    }

    update(time) {
      this.angle += this.speedAngle;
      this.x = centerX + this.radius * Math.cos(this.angle);
      this.y = centerY + this.radius * Math.sin(this.angle);
      this.flameProgress = (Math.sin(time / 300 + this.offset) + 1) / 2;
    }

    draw(ctx) {
      const grad = ctx.createRadialGradient(this.x, this.y, 0, this.x, this.y, this.size * 2);
      grad.addColorStop(0, `rgba(255, 200, 0, ${0.8 * this.flameProgress})`);
      grad.addColorStop(0.5, `rgba(255, 100, 0, ${0.6 * this.flameProgress})`);
      grad.addColorStop(1, 'rgba(0,0,0,0)');

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(this.x, this.y);
      const tipX = centerX + (this.radius - this.flameLength * this.flameProgress) * Math.cos(this.angle);
      const tipY = centerY + (this.radius - this.flameLength * this.flameProgress) * Math.sin(this.angle);
      ctx.lineTo(tipX, tipY);
      ctx.lineWidth = this.size / 3;
      ctx.strokeStyle = `rgba(255, 140, 0, ${0.7 * this.flameProgress})`;
      ctx.shadowColor = `rgba(255, 140, 0, ${0.9 * this.flameProgress})`;
      ctx.shadowBlur = 5;
      ctx.stroke();
      ctx.shadowBlur = 0;
    }
  }

  const particles = [];
  const particleCount = 20;
  for (let i = 0; i < particleCount; i++) {
    particles.push(new FlameParticle((i / particleCount) * Math.PI * 2));
  }

  function animate(time = 0) {
    ctx.clearRect(0, 0, width, height);
    particles.forEach(p => {
      p.update(time);
      p.draw(ctx);
    });
    requestAnimationFrame(animate);
  }
  animate();

  // Kontrol muncul/hilang animasi saat scroll
  const anim = document.getElementById('masGondrongAnimation');
  let scrollTimeout;

  window.addEventListener('scroll', () => {
    anim.style.opacity = '0';
    if (scrollTimeout) clearTimeout(scrollTimeout);
    scrollTimeout = setTimeout(() => {
      anim.style.opacity = '1';
    }, 2000);
  });
