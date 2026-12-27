import { initializeApp } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js";
import { getAuth, signInWithEmailAndPassword, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js";
import { getDatabase, ref, update } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-database.js";
import { firebaseConfig } from "./firebase-config.js";

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getDatabase(app);
const STATUS = ["Menunggu Konfirmasi","Pengecekan","Menunggu Persetujuan","Dalam Pengerjaan","Selesai","Sudah Diambil"];
const $ = id => document.getElementById(id);
const loginPanel = $("loginPanel"), dashboard = $("dashboard");
const list = $("bookingList"), message = $("adminMessage");
const testiList = $("testiList"), testiMessage = $("testiMessage");
const esc = v => String(v ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"}[c]));

// Pembacaan data lewat REST HTTPS langsung. Jalur baca SDK pada database ini
// terbukti sering mengembalikan salinan usang (perbaikan yang sama dengan
// app.js di beranda), sedangkan REST selalu mengembalikan data lengkap.
// Penulisan (simpan status / balasan) tetap memakai SDK karena selalu berhasil.
async function restRead(path) {
  const user = auth.currentUser;
  if (!user) throw new Error("Belum login");
  const token = await user.getIdToken();
  const res = await fetch(`${firebaseConfig.databaseURL}/${path}.json?auth=${encodeURIComponent(token)}&t=${Date.now()}`, { cache: "no-store" });
  if (!res.ok) throw new Error("HTTP " + res.status);
  return await res.json();
}

$("loginForm").addEventListener("submit", async e => {
  e.preventDefault();
  $("loginMessage").textContent = "Memeriksa akun...";
  try {
    await signInWithEmailAndPassword(auth, $("email").value.trim(), $("password").value);
    $("loginMessage").textContent = "";
  } catch (err) {
    $("loginMessage").textContent = "Login gagal. Periksa email/password dan pastikan akun admin sudah dibuat.";
  }
});
onAuthStateChanged(auth, async user => {
  // Rules database tetap menjadi otoritas. User biasa tidak akan bisa membaca bookings.
  if (!user || user.isAnonymous) {
    loginPanel.hidden = false; dashboard.hidden = true;
    return;
  }
  loginPanel.hidden = true; dashboard.hidden = false;
  await Promise.all([loadBookings(), loadTestimonials()]);
});
$("logoutBtn").addEventListener("click", () => signOut(auth));
$("refreshBtn").addEventListener("click", loadBookings);
$("refreshTestiBtn").addEventListener("click", loadTestimonials);

async function loadBookings() {
  message.textContent = "Memuat data booking...";
  list.innerHTML = "";
  try {
    const raw = await restRead("bookings");
    const rows = [];
    Object.keys(raw || {}).forEach(k => { if (raw[k]) rows.push({ id: k, ...raw[k] }); });
    rows.sort((a,b)=>(b.createdAt||0)-(a.createdAt||0));
    if (!rows.length) {
      message.textContent = "Belum ada booking.";
      return;
    }
    message.textContent = `${rows.length} booking ditemukan.`;
    list.innerHTML = rows.map(b => `
      <article class="booking-card admin-booking">
        <div class="admin-booking-head"><strong>${esc(b.code)}</strong><small>${new Date(b.createdAt||Date.now()).toLocaleString("id-ID")}</small></div>
        <p><b>Nama:</b> ${esc(b.name)}</p><p><b>WhatsApp:</b> ${esc(b.phone)}</p>
        <p><b>Perangkat:</b> ${esc(b.device)}</p><p><b>Kerusakan:</b> ${esc(b.problem)}</p>
        <p><b>Keluhan:</b> ${esc(b.description || "-")}</p>
        <label for="status-${esc(b.id)}">Status service</label>
        <select id="status-${esc(b.id)}">${STATUS.map(s=>`<option ${s===b.status?"selected":""}>${esc(s)}</option>`).join("")}</select>
        <button class="btn btn-primary btn-full" data-id="${esc(b.id)}" data-code="${esc(b.code)}">Simpan Status</button>
      </article>`).join("");
    list.querySelectorAll("button[data-id]").forEach(btn => btn.addEventListener("click", () => saveStatus(btn)));
  } catch (err) {
    console.error(err);
    message.textContent = "Gagal membaca booking. Pastikan UID admin pada Realtime Database Rules sudah benar.";
  }
}
async function saveStatus(button) {
  const id = button.dataset.id, code = button.dataset.code;
  const status = $(`status-${id}`).value;
  button.disabled = true;
  try {
    const now = Date.now();
    const patch = {};
    patch[`bookings/${id}/status`] = status;
    patch[`bookings/${id}/updatedAt`] = now;
    patch[`trackingIndex/${code}/status`] = status;
    patch[`trackingIndex/${code}/updatedAt`] = now;
    await update(ref(db), patch);
    message.textContent = `Status ${code} berhasil diperbarui.`;
  } catch (err) {
    console.error(err);
    message.textContent = "Gagal menyimpan status. Pastikan akun ini adalah UID admin yang diizinkan Rules.";
  } finally {
    button.disabled = false;
  }
}

// ===== Testimoni pelanggan: daftar + balasan admin (tampil di beranda) =====
async function loadTestimonials() {
  if (!testiList) return;
  testiMessage.textContent = "Memuat testimoni...";
  testiList.innerHTML = "";
  try {
    const raw = await restRead("testimonials");
    const rows = [];
    Object.keys(raw || {}).forEach(k => { if (raw[k]) rows.push({ id: k, ...raw[k] }); });
    rows.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    if (!rows.length) {
      testiMessage.textContent = "Belum ada testimoni.";
      return;
    }
    testiMessage.textContent = `${rows.length} testimoni ditemukan.`;
    testiList.innerHTML = rows.map(t => {
      const rating = Math.max(1, Math.min(5, Number(t.rating) || 5));
      const stars = "★".repeat(rating) + "☆".repeat(5 - rating);
      const date = t.createdAt ? new Date(t.createdAt).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" }) : "";
      const reply = (t.reply && String(t.reply.message || "").trim()) ? t.reply : null;
      return `
      <article class="booking-card admin-booking admin-testi">
        <div class="admin-booking-head"><strong>${esc(t.name)}</strong><small>${esc(date)}</small></div>
        <div class="admin-testi-stars" aria-label="Penilaian ${rating} dari 5">${stars}</div>
        <p class="admin-testi-text">${esc(t.message)}</p>
        ${reply ? `<div class="admin-reply-preview"><b>Balasan saat ini (${reply.repliedAt ? esc(new Date(reply.repliedAt).toLocaleDateString("id-ID")) : "-"}):</b><br>${esc(reply.message)}</div>` : ""}
        <label for="reply-${esc(t.id)}">Balasan admin (langsung tampil di beranda)</label>
        <textarea id="reply-${esc(t.id)}" rows="3" maxlength="500" placeholder="Tulis balasan Anda untuk testimoni ini...">${reply ? esc(reply.message) : ""}</textarea>
        <div class="admin-reply-actions">
          <button class="btn btn-primary" data-reply-id="${esc(t.id)}">Kirim Balasan</button>
          <button class="btn btn-outline" data-del-id="${esc(t.id)}"${reply ? "" : " hidden"}>Hapus Balasan</button>
        </div>
      </article>`;
    }).join("");
    testiList.querySelectorAll("button[data-reply-id]").forEach(btn => btn.addEventListener("click", () => saveReply(btn)));
    testiList.querySelectorAll("button[data-del-id]").forEach(btn => btn.addEventListener("click", () => deleteReply(btn)));
  } catch (err) {
    console.error(err);
    testiMessage.textContent = "Gagal memuat testimoni. Periksa Rules Realtime Database.";
  }
}
async function saveReply(button) {
  const id = button.dataset.replyId;
  const text = String($(`reply-${id}`).value || "").trim().slice(0, 500);
  if (!text) {
    testiMessage.textContent = "Balasan masih kosong.";
    return;
  }
  button.disabled = true;
  try {
    await update(ref(db, `testimonials/${id}`), { reply: { message: text, repliedAt: Date.now() } });
    testiMessage.textContent = "Balasan berhasil dikirim dan langsung tampil di beranda.";
    await loadTestimonials();
  } catch (err) {
    console.error(err);
    testiMessage.textContent = "Gagal menyimpan balasan. Periksa Rules Realtime Database.";
  } finally {
    button.disabled = false;
  }
}
async function deleteReply(button) {
  const id = button.dataset.delId;
  button.disabled = true;
  try {
    await update(ref(db, `testimonials/${id}`), { reply: null });
    testiMessage.textContent = "Balasan dihapus.";
    await loadTestimonials();
  } catch (err) {
    console.error(err);
    testiMessage.textContent = "Gagal menghapus balasan.";
  } finally {
    button.disabled = false;
  }
}
