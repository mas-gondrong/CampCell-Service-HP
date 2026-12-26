import { initializeApp } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js";
import { getAuth, signInWithEmailAndPassword, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js";
import { getDatabase, ref, get, update } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-database.js";
import { firebaseConfig } from "./firebase-config.js";

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getDatabase(app);
const STATUS = ["Menunggu Konfirmasi","Pengecekan","Menunggu Persetujuan","Dalam Pengerjaan","Selesai","Sudah Diambil"];
const $ = id => document.getElementById(id);
const loginPanel = $("loginPanel"), dashboard = $("dashboard");
const list = $("bookingList"), message = $("adminMessage");
const esc = v => String(v ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"}[c]));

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
  await loadBookings();
});
$("logoutBtn").addEventListener("click", () => signOut(auth));
$("refreshBtn").addEventListener("click", loadBookings);

async function loadBookings() {
  message.textContent = "Memuat data booking...";
  list.innerHTML = "";
  try {
    const snap = await get(ref(db, "bookings"));
    if (!snap.exists()) {
      message.textContent = "Belum ada booking.";
      return;
    }
    const rows = [];
    snap.forEach(child => rows.push({id:child.key,...child.val()}));
    rows.sort((a,b)=>(b.createdAt||0)-(a.createdAt||0));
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
