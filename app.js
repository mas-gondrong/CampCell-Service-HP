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
  $("testimonialToggleText").textContent = isOpening ? "Sembunyikan Testimoni" : "Lihat Testimoni";
  $("testimonialToggleIcon").className = isOpening ? "bi bi-chevron-up" : "bi bi-chevron-down";
});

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
    return `<article class="testimonial-card">
      <div class="testimonial-stars" aria-label="Penilaian ${rating} dari 5">${stars}</div>
      <p class="testimonial-quote">“${escapeHTML(item.message)}”</p>
      <div class="testimonial-author"><strong>${escapeHTML(item.name)}</strong><small>${escapeHTML(date)}</small></div>
    </article>`;
  }).join("");
}

if (testimonialList) {
  authReady.then(() => {
    const recentTestimonials = query(ref(db, "testimonials"), orderByChild("createdAt"), limitToLast(20));
    onValue(recentTestimonials, snapshot => {
      const items = [];
      snapshot.forEach(child => items.push(child.val()));
      renderTestimonials(items.reverse());
    }, error => {
      console.error("Gagal memuat testimoni:", error);
      testimonialList.innerHTML = '<div class="testimonial-empty">Testimoni belum dapat dimuat. Silakan coba lagi nanti.</div>';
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
    $("testimonialRating").value = "5";
    testimonialFormMessage.className = "message success";
    testimonialFormMessage.textContent = "Terima kasih! Testimoni Anda berhasil dikirim.";
    showToast("Testimoni berhasil dikirim.");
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
