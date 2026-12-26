import { initializeApp } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js";
import { getAuth, signInAnonymously } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js";
import { getDatabase, ref, get, push, update } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-database.js";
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

const wa = $("whatsappLink");
wa?.addEventListener("click", (event) => {
  event.preventDefault();
  const number = "62XXXXXXXXXX"; // Ganti dengan nomor WhatsApp toko, format 62...
  if (!/^62\d{8,15}$/.test(number)) return showToast("Nomor WhatsApp toko belum dikonfigurasi.");
  const msg = encodeURIComponent("Halo CampCell Service HP, saya ingin bertanya mengenai layanan service.");
  window.open(`https://wa.me/${number}?text=${msg}`, "_blank", "noopener,noreferrer");
});
if ($("year")) $("year").textContent = new Date().getFullYear();

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch(console.error));
}
