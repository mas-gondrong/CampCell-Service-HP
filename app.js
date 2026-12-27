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
        <div class="tracking-steps">
          ${STATUS_LIST.map((s,i)=>`<div class="tracking-step ${i <= current ? "completed" : ""}"><span>${i+1}</span><small>${escapeHTML(s)}</small></div>`).join("")}
        </div>
        <small>Update: ${new Date(item.updatedAt || item.createdAt).toLocaleString("id-ID")}</small>
      </div>`;
  } catch (error) {
    trackingResult.innerHTML = `<p class="message error">${escapeHTML(error.message || "Tracking gagal.")}</p>`;
  }
});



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

// Daftar testimoni dimuat dengan get() + penyegaran otomatis.
// CATATAN PENTING: pada database ini, PERMINTAAN PERTAMA pada koneksi yang
// baru dibuka terbukti kadang menerima salinan usang (hanya 1 testimoni),
// sedangkan permintaan berikutnya selalu lengkap. Karena itu: get pertama
// dipakai sebagai pemanasan (dibuang), get kedua yang dirender, dan daftar
// tetap disegarkan berkala. Listener realtime (onValue) tidak dipakai.
let refreshTestimonials = null;

if (testimonialList) {
  authReady.then(() => {
    const loadTestimonials = async () => {
      try {
        const snap = await get(ref(db, "testimonials"));
        const items = [];
        snap.forEach(child => items.push({ id: child.key, ...child.val() }));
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
    // Pemanasan koneksi: permintaan pertama dibuang, baru muat untuk dirender.
    get(ref(db, "testimonials")).catch(() => {}).then(() => loadTestimonials());
    // Pengaman tambahan: segarkan ulang sebentar setelah halaman terbuka.
    setTimeout(loadTestimonials, 3000);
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
