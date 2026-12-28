import { initializeApp } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js";
import { getAuth, signInWithEmailAndPassword, onAuthStateChanged, signOut, setPersistence, browserLocalPersistence } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js";
import { getDatabase, ref, update, push, remove } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-database.js";
import { firebaseConfig } from "./firebase-config.js";

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getDatabase(app);
// Login admin bertahan selamanya (localStorage) meski berpindah ke beranda
// dan kembali. Sesi hanya berakhir lewat tombol "Keluar" (signOut).
setPersistence(auth, browserLocalPersistence).catch(err => console.error(err));

const STATUS = ["Menunggu Konfirmasi","Pengecekan","Menunggu Persetujuan","Dalam Pengerjaan","Selesai","Sudah Diambil"];
const $ = id => document.getElementById(id);
const loginPanel = $("loginPanel"), dashboard = $("dashboard");
const esc = v => String(v ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"}[c]));

// Pembacaan data lewat REST HTTPS langsung. Jalur baca SDK pada database ini
// terbukti sering mengembalikan salinan usang (perbaikan yang sama dengan
// app.js di beranda), sedangkan REST selalu mengembalikan data lengkap.
// Penulisan (simpan/hapus/unggah) tetap memakai SDK karena selalu berhasil.
async function restRead(path) {
  const user = auth.currentUser;
  if (!user) throw new Error("Belum login");
  const token = await user.getIdToken();
  const res = await fetch(`${firebaseConfig.databaseURL}/${path}.json?auth=${encodeURIComponent(token)}&t=${Date.now()}`, { cache: "no-store" });
  if (!res.ok) throw new Error("HTTP " + res.status);
  return await res.json();
}

// ==================== Navigasi tab (Booking / Testimoni / Galery) ====================
const views = { booking: $("view-booking"), testi: $("view-testi"), galery: $("view-galery") };
let currentUser = null;
let currentView = "booking";

function showView(name) {
  if (!views[name]) return;
  currentView = name;
  Object.keys(views).forEach(k => { if (views[k]) views[k].hidden = k !== name; });
  document.querySelectorAll(".admin-bnav [data-view]").forEach(b => b.classList.toggle("aktif", b.dataset.view === name));
  if (currentUser && !currentUser.isAnonymous) {
    loginPanel.hidden = true; dashboard.hidden = false;
    if (name === "booking") loadBookings();
    if (name === "testi") loadTestimonials();
    if (name === "galery") loadGallery();
  } else {
    loginPanel.hidden = false; dashboard.hidden = true;
    const label = { booking: "booking", testi: "testimoni", galery: "galeri" }[name] || "data";
    const hint = rememberedAdminEmail();
    $("loginMessage").textContent = `Login admin untuk mengelola ${label}.${hint ? ` Email terakhir sudah diisi otomatis (${hint}) — masukkan password saja.` : ""}`;
  }
}
document.querySelectorAll(".admin-bnav [data-view]").forEach(b =>
  b.addEventListener("click", () => showView(b.dataset.view)));

$("loginForm").addEventListener("submit", async e => {
  e.preventDefault();
  $("loginMessage").textContent = "Memeriksa akun...";
  try {
    await signInWithEmailAndPassword(auth, $("email").value.trim(), $("password").value);
    rememberAdminEmail($("email").value.trim());
    $("loginMessage").textContent = "";
  } catch (err) {
    $("loginMessage").textContent = "Login gagal. Periksa email/password dan pastikan akun admin sudah dibuat.";
  }
});
// ===== Ingat email admin (localStorage + cookie, tahan pembersihan data) =====
// Sesi login Firebase sendiri tersimpan permanen (browserLocalPersistence)
// sehingga admin tetap login walau berpindah ke beranda dan kembali. Email
// dicatat ganda untuk mengisi otomatis bila data sesi dibersihkan browser.
function rememberedAdminEmail() {
  const cookie = document.cookie.split("; ").find(row => row.startsWith("campcellAdminEmail="));
  if (cookie) return decodeURIComponent(cookie.split("=").slice(1).join("="));
  try { return localStorage.getItem("campcellAdminEmail") || ""; } catch (err) { return ""; }
}
function rememberAdminEmail(email) {
  if (!email) return;
  try { localStorage.setItem("campcellAdminEmail", email); } catch (err) { /* mode privat */ }
  document.cookie = `campcellAdminEmail=${encodeURIComponent(email)}; max-age=31536000; path=/; SameSite=Lax`;
}
const savedAdminEmail = rememberedAdminEmail();
if (savedAdminEmail && !$("email").value) $("email").value = savedAdminEmail;
onAuthStateChanged(auth, user => {
  currentUser = user;
  // Rules database tetap menjadi otoritas. User anonim dianggap belum login.
  showView(user && !user.isAnonymous ? currentView : "booking");
});
$("logoutBtn").addEventListener("click", async () => {
  try { await signOut(auth); } catch (err) { console.error(err); }
});
$("refreshBtn").addEventListener("click", loadBookings);
$("refreshTestiBtn").addEventListener("click", loadTestimonials);
$("refreshGalBtn").addEventListener("click", loadGallery);

// ==================== Booking: daftar + simpan status + edit + hapus ====================
const list = $("bookingList"), message = $("adminMessage");
let bookingRows = [];

async function loadBookings() {
  message.textContent = "Memuat data booking...";
  list.innerHTML = "";
  try {
    const raw = await restRead("bookings");
    bookingRows = [];
    Object.keys(raw || {}).forEach(k => { if (raw[k]) bookingRows.push({ id: k, ...raw[k] }); });
    bookingRows.sort((a,b)=>(b.createdAt||0)-(a.createdAt||0));
    if (!bookingRows.length) {
      message.textContent = "Belum ada booking.";
      return;
    }
    message.textContent = `${bookingRows.length} booking ditemukan.`;
    list.innerHTML = bookingRows.map(b => `
      <article class="booking-card admin-booking" data-card="${esc(b.id)}">
        <div class="admin-booking-head"><strong>${esc(b.code)}</strong><small>${new Date(b.createdAt||Date.now()).toLocaleString("id-ID")}</small></div>
        <p><b>Nama:</b> ${esc(b.name)}</p><p><b>WhatsApp:</b> ${esc(b.phone)}</p>
        <p><b>Perangkat:</b> ${esc(b.device)}</p><p><b>Kerusakan:</b> ${esc(b.problem)}</p>
        <p><b>Keluhan:</b> ${esc(b.description || "-")}</p>
        <label for="status-${esc(b.id)}">Status service</label>
        <select id="status-${esc(b.id)}">${STATUS.map(s=>`<option ${s===b.status?"selected":""}>${esc(s)}</option>`).join("")}</select>
        <div class="admin-reply-actions">
          <button class="btn btn-primary" data-save-id="${esc(b.id)}" data-code="${esc(b.code)}">Simpan Status</button>
          <button class="btn btn-outline" data-bedit="${esc(b.id)}">Edit</button>
          <button class="btn btn-danger" data-bdel="${esc(b.id)}" data-bcode="${esc(b.code)}">Hapus</button>
        </div>
      </article>`).join("");
    list.querySelectorAll("button[data-save-id]").forEach(btn => btn.addEventListener("click", () => saveStatus(btn)));
    list.querySelectorAll("button[data-bedit]").forEach(btn => btn.addEventListener("click", () => editBooking(btn.dataset.bedit)));
    list.querySelectorAll("button[data-bdel]").forEach(btn => btn.addEventListener("click", () => deleteBooking(btn)));
  } catch (err) {
    console.error(err);
    message.textContent = "Gagal membaca booking. Pastikan UID admin pada Realtime Database Rules sudah benar.";
  }
}

function bookingEditorHTML(b) {
  return `
    <div class="admin-booking-head"><strong>${esc(b.code)}</strong><small>Mode edit</small></div>
    <label for="ed-name-${esc(b.id)}">Nama</label>
    <input id="ed-name-${esc(b.id)}" value="${esc(b.name)}">
    <label for="ed-phone-${esc(b.id)}">WhatsApp</label>
    <input id="ed-phone-${esc(b.id)}" value="${esc(b.phone)}">
    <label for="ed-device-${esc(b.id)}">Perangkat</label>
    <input id="ed-device-${esc(b.id)}" value="${esc(b.device)}">
    <label for="ed-problem-${esc(b.id)}">Kerusakan</label>
    <input id="ed-problem-${esc(b.id)}" value="${esc(b.problem)}">
    <label for="ed-desc-${esc(b.id)}">Keluhan</label>
    <textarea id="ed-desc-${esc(b.id)}" rows="2">${esc(b.description || "")}</textarea>
    <label for="ed-status-${esc(b.id)}">Status service</label>
    <select id="ed-status-${esc(b.id)}">${STATUS.map(s=>`<option ${s===b.status?"selected":""}>${esc(s)}</option>`).join("")}</select>
    <div class="admin-reply-actions">
      <button class="btn btn-primary" data-esave="${esc(b.id)}" data-code="${esc(b.code)}">Simpan Perubahan</button>
      <button class="btn btn-outline" data-ecancel="${esc(b.id)}">Batal</button>
    </div>`;
}
function editBooking(id) {
  const b = bookingRows.find(x => x.id === id);
  const card = list.querySelector(`[data-card="${CSS.escape(id)}"]`);
  if (!b || !card) return;
  card.innerHTML = bookingEditorHTML(b);
  card.querySelector(`[data-esave="${CSS.escape(id)}"]`).addEventListener("click", e => saveBookingEdit(e.currentTarget, id));
  card.querySelector(`[data-ecancel="${CSS.escape(id)}"]`).addEventListener("click", () => loadBookings());
}
async function saveBookingEdit(button, id) {
  button.disabled = true;
  try {
    const patch = {};
    patch[`bookings/${id}/name`] = $(`ed-name-${id}`).value.trim();
    patch[`bookings/${id}/phone`] = $(`ed-phone-${id}`).value.trim();
    patch[`bookings/${id}/device`] = $(`ed-device-${id}`).value.trim();
    patch[`bookings/${id}/problem`] = $(`ed-problem-${id}`).value.trim();
    patch[`bookings/${id}/description`] = $(`ed-desc-${id}`).value.trim();
    patch[`bookings/${id}/status`] = $(`ed-status-${id}`).value;
    patch[`bookings/${id}/updatedAt`] = Date.now();
    await update(ref(db), patch);
    message.textContent = "Perubahan booking berhasil disimpan.";
    await loadBookings();
  } catch (err) {
    console.error(err);
    message.textContent = "Gagal menyimpan perubahan. Periksa Rules Realtime Database.";
    button.disabled = false;
  }
}
async function saveStatus(button) {
  const id = button.dataset.saveId, code = button.dataset.code;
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
async function deleteBooking(button) {
  const id = button.dataset.bdel, code = button.dataset.bcode;
  if (!window.confirm(`Hapus booking ${code}? Data juga terhapus dari halaman lacak dan tidak bisa dikembalikan.`)) return;
  button.disabled = true;
  try {
    await update(ref(db), { [`bookings/${id}`]: null, [`trackingIndex/${code}`]: null });
    message.textContent = `Booking ${code} dihapus.`;
    await loadBookings();
  } catch (err) {
    console.error(err);
    message.textContent = "Gagal menghapus booking. Periksa Rules Realtime Database.";
    button.disabled = false;
  }
}

// ==================== Testimoni: daftar + balasan + edit + hapus ====================
const testiList = $("testiList"), testiMessage = $("testiMessage");
let testiRows = [];

async function loadTestimonials() {
  if (!testiList) return;
  testiMessage.textContent = "Memuat testimoni...";
  testiList.innerHTML = "";
  try {
    const raw = await restRead("testimonials");
    testiRows = [];
    Object.keys(raw || {}).forEach(k => { if (raw[k]) testiRows.push({ id: k, ...raw[k] }); });
    testiRows.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    if (!testiRows.length) {
      testiMessage.textContent = "Belum ada testimoni.";
      return;
    }
    testiMessage.textContent = `${testiRows.length} testimoni ditemukan.`;
    testiList.innerHTML = testiRows.map(t => {
      const rating = Math.max(1, Math.min(5, Number(t.rating) || 5));
      const stars = "★".repeat(rating) + "☆".repeat(5 - rating);
      const date = t.createdAt ? new Date(t.createdAt).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" }) : "";
      const reply = (t.reply && String(t.reply.message || "").trim()) ? t.reply : null;
      return `
      <article class="booking-card admin-booking admin-testi" data-tcard="${esc(t.id)}">
        <div class="admin-booking-head"><strong>${esc(t.name)}</strong><small>${esc(date)}</small></div>
        <div class="admin-testi-stars" aria-label="Penilaian ${rating} dari 5">${stars}</div>
        <p class="admin-testi-text">${esc(t.message)}</p>
        ${reply ? `<div class="admin-reply-preview"><b>Balasan saat ini (${reply.repliedAt ? esc(new Date(reply.repliedAt).toLocaleDateString("id-ID")) : "-"}):</b><br>${esc(reply.message)}</div>` : ""}
        <label for="reply-${esc(t.id)}">Balasan admin (langsung tampil di beranda)</label>
        <textarea id="reply-${esc(t.id)}" rows="3" maxlength="500" placeholder="Tulis balasan Anda untuk testimoni ini...">${reply ? esc(reply.message) : ""}</textarea>
        <div class="admin-reply-actions">
          <button class="btn btn-primary" data-reply-id="${esc(t.id)}">Kirim Balasan</button>
          <button class="btn btn-outline" data-del-id="${esc(t.id)}"${reply ? "" : " hidden"}>Hapus Balasan</button>
          <button class="btn btn-outline" data-tedit="${esc(t.id)}">Edit</button>
          <button class="btn btn-danger" data-tdel="${esc(t.id)}" data-tname="${esc(t.name)}">Hapus</button>
        </div>
      </article>`;
    }).join("");
    testiList.querySelectorAll("button[data-reply-id]").forEach(btn => btn.addEventListener("click", () => saveReply(btn)));
    testiList.querySelectorAll("button[data-del-id]").forEach(btn => btn.addEventListener("click", () => deleteReply(btn)));
    testiList.querySelectorAll("button[data-tedit]").forEach(btn => btn.addEventListener("click", () => editTestimonial(btn.dataset.tedit)));
    testiList.querySelectorAll("button[data-tdel]").forEach(btn => btn.addEventListener("click", () => deleteTestimonial(btn)));
  } catch (err) {
    console.error(err);
    testiMessage.textContent = "Gagal memuat testimoni. Periksa Rules Realtime Database.";
  }
}
function testiEditorHTML(t) {
  const rating = Math.max(1, Math.min(5, Number(t.rating) || 5));
  return `
    <div class="admin-booking-head"><strong>${esc(t.name)}</strong><small>Mode edit</small></div>
    <label for="tname-${esc(t.id)}">Nama pelanggan</label>
    <input id="tname-${esc(t.id)}" value="${esc(t.name)}">
    <label for="trating-${esc(t.id)}">Rating (1-5)</label>
    <select id="trating-${esc(t.id)}">${[1,2,3,4,5].map(n=>`<option value="${n}" ${n===rating?"selected":""}>${"★".repeat(n)} (${n})</option>`).join("")}</select>
    <label for="tmsg-${esc(t.id)}">Isi testimoni</label>
    <textarea id="tmsg-${esc(t.id)}" rows="4" maxlength="500">${esc(t.message)}</textarea>
    <div class="admin-reply-actions">
      <button class="btn btn-primary" data-tsave="${esc(t.id)}">Simpan Perubahan</button>
      <button class="btn btn-outline" data-tcancel="${esc(t.id)}">Batal</button>
    </div>`;
}
function editTestimonial(id) {
  const t = testiRows.find(x => x.id === id);
  const card = testiList.querySelector(`[data-tcard="${CSS.escape(id)}"]`);
  if (!t || !card) return;
  card.innerHTML = testiEditorHTML(t);
  card.querySelector(`[data-tsave="${CSS.escape(id)}"]`).addEventListener("click", e => saveTestiEdit(e.currentTarget, id));
  card.querySelector(`[data-tcancel="${CSS.escape(id)}"]`).addEventListener("click", () => loadTestimonials());
}
async function saveTestiEdit(button, id) {
  const name = $(`tname-${id}`).value.trim();
  const msg = $(`tmsg-${id}`).value.trim();
  if (!name || !msg) {
    testiMessage.textContent = "Nama dan isi testimoni tidak boleh kosong.";
    return;
  }
  button.disabled = true;
  try {
    await update(ref(db, `testimonials/${id}`), { name, rating: Number($(`trating-${id}`).value) || 5, message: msg });
    testiMessage.textContent = "Perubahan testimoni berhasil disimpan.";
    await loadTestimonials();
  } catch (err) {
    console.error(err);
    testiMessage.textContent = "Gagal menyimpan perubahan. Periksa Rules Realtime Database.";
    button.disabled = false;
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
async function deleteTestimonial(button) {
  const id = button.dataset.tdel, name = button.dataset.tname;
  if (!window.confirm(`Hapus testimoni dari ${name}? Testimoni juga hilang dari beranda dan tidak bisa dikembalikan.`)) return;
  button.disabled = true;
  try {
    await remove(ref(db, `testimonials/${id}`));
    testiMessage.textContent = "Testimoni dihapus.";
    await loadTestimonials();
  } catch (err) {
    console.error(err);
    testiMessage.textContent = "Gagal menghapus testimoni. Periksa Rules Realtime Database.";
    button.disabled = false;
  }
}

// ==================== Galery: unggah + daftar + edit keterangan + hapus ====================
const galList = $("galList"), galMessage = $("galMessage");
const galFile = $("galFile"), galCaption = $("galCaption"), galPick = $("galPick");
const galUpload = $("galUpload"), galPreview = $("galPreview"), galFileName = $("galFileName");
let galRows = [];
let pendingImage = null; // dataURL foto yang dipilih, siap dikompres & diunggah

galPick.addEventListener("click", () => galFile.click());
galFile.addEventListener("change", async () => {
  const f = galFile.files && galFile.files[0];
  pendingImage = null;
  galPreview.hidden = true;
  if (!f) {
    galFileName.textContent = "Belum ada foto dipilih";
    return;
  }
  if (!f.type || !f.type.startsWith("image/")) {
    galFileName.textContent = "Berkas bukan gambar. Pilih file foto.";
    galFile.value = "";
    return;
  }
  galFileName.textContent = `Memproses ${f.name}...`;
  try {
    pendingImage = await fileToDataURL(f);
    galPreview.src = pendingImage;
    galPreview.hidden = false;
    galFileName.textContent = `${f.name} siap diunggah (${(f.size/1024).toFixed(0)} KB asli, akan dikompres otomatis).`;
  } catch (err) {
    console.error(err);
    galFileName.textContent = "Gagal membaca foto. Coba file lain.";
    galFile.value = "";
  }
});
galUpload.addEventListener("click", async () => {
  const f = galFile.files && galFile.files[0];
  const caption = galCaption.value.trim();
  if (!f || !pendingImage) {
    galMessage.textContent = "Pilih foto dulu lewat tombol Pilih Foto.";
    return;
  }
  if (!caption) {
    galMessage.textContent = "Isi keterangan foto dulu.";
    return;
  }
  galUpload.disabled = true;
  galMessage.textContent = "Mengunggah foto ke galeri...";
  try {
    const image = await shrinkImage(pendingImage, 1000, 0.72);
    await push(ref(db, "gallery"), { caption: caption.slice(0, 140), image, createdAt: Date.now() });
    galMessage.textContent = "Foto berhasil diunggah dan langsung tampil di halaman Galery pengunjung.";
    galFile.value = "";
    pendingImage = null;
    galPreview.hidden = true;
    galPreview.removeAttribute("src");
    galCaption.value = "";
    galFileName.textContent = "Belum ada foto dipilih";
    await loadGallery();
  } catch (err) {
    console.error(err);
    galMessage.textContent = "Gagal mengunggah. Pastikan Rules /gallery mengizinkan tulis dan koneksi aktif.";
  } finally {
    galUpload.disabled = false;
  }
});
function fileToDataURL(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error || new Error("Gagal membaca file"));
    reader.readAsDataURL(file);
  });
}
// Kompres foto di HP: sisi terpanjang dibatasi maxDim, latar putih bila PNG
// transparan, kualitas JPEG diturunkan bila hasil masih terlalu besar
// (database Realtime menyimpan teks, jadi foto diubah menjadi dataURL ringkas).
function shrinkImage(dataUrl, maxDim, quality) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
      const w = Math.max(1, Math.round(img.naturalWidth * scale));
      const h = Math.max(1, Math.round(img.naturalHeight * scale));
      const canvas = document.createElement("canvas");
      canvas.width = w; canvas.height = h;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      let out = canvas.toDataURL("image/jpeg", quality);
      if (out.length > 900000) out = canvas.toDataURL("image/jpeg", 0.5);
      if (out.length > 1200000) {
        const c2 = document.createElement("canvas");
        c2.width = Math.round(w * 0.7); c2.height = Math.round(h * 0.7);
        const ctx2 = c2.getContext("2d");
        ctx2.fillStyle = "#ffffff";
        ctx2.fillRect(0, 0, c2.width, c2.height);
        ctx2.drawImage(img, 0, 0, c2.width, c2.height);
        out = c2.toDataURL("image/jpeg", 0.5);
      }
      resolve(out);
    };
    img.onerror = () => reject(new Error("Gagal memproses gambar"));
    img.src = dataUrl;
  });
}
async function loadGallery() {
  if (!galList) return;
  galMessage.textContent = "Memuat galeri...";
  galList.innerHTML = "";
  try {
    const raw = await restRead("gallery");
    galRows = [];
    Object.keys(raw || {}).forEach(k => { if (raw[k] && raw[k].image) galRows.push({ id: k, ...raw[k] }); });
    galRows.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    if (!galRows.length) {
      galMessage.textContent = "Belum ada foto. Unggah lewat form di atas.";
      return;
    }
    galMessage.textContent = `${galRows.length} foto di galeri (semua tampil di halaman Galery pengunjung).`;
    galList.innerHTML = galRows.map(g => `
      <figure class="gal-card" data-gcard="${esc(g.id)}">
        <img src="${esc(g.image)}" alt="${esc(g.caption || "Foto galeri")}" loading="lazy">
        <figcaption>${esc(g.caption || "(tanpa keterangan)")}</figcaption>
        <div class="gal-actions">
          <button class="btn btn-outline btn-sm" data-gedit="${esc(g.id)}">Edit</button>
          <button class="btn btn-danger btn-sm" data-gdel="${esc(g.id)}">Hapus</button>
        </div>
      </figure>`).join("");
    galList.querySelectorAll("button[data-gedit]").forEach(btn => btn.addEventListener("click", () => editGalleryPhoto(btn.dataset.gedit)));
    galList.querySelectorAll("button[data-gdel]").forEach(btn => btn.addEventListener("click", () => deleteGalleryPhoto(btn)));
  } catch (err) {
    console.error(err);
    galMessage.textContent = "Gagal memuat galeri. Pastikan Rules /gallery mengizinkan baca (lihat panduan).";
  }
}
function galleryEditorHTML(g) {
  return `
    <img src="${esc(g.image)}" alt="${esc(g.caption || "Foto galeri")}">
    <label for="gcap-${esc(g.id)}">Keterangan foto</label>
    <input id="gcap-${esc(g.id)}" value="${esc(g.caption || "")}" maxlength="140">
    <div class="gal-actions">
      <button class="btn btn-primary btn-sm" data-gsave="${esc(g.id)}">Simpan</button>
      <button class="btn btn-outline btn-sm" data-gcancel="${esc(g.id)}">Batal</button>
    </div>`;
}
function editGalleryPhoto(id) {
  const g = galRows.find(x => x.id === id);
  const card = galList.querySelector(`[data-gcard="${CSS.escape(id)}"]`);
  if (!g || !card) return;
  card.classList.add("gal-card-edit");
  card.innerHTML = galleryEditorHTML(g);
  card.querySelector(`[data-gsave="${CSS.escape(id)}"]`).addEventListener("click", e => saveGalleryEdit(e.currentTarget, id));
  card.querySelector(`[data-gcancel="${CSS.escape(id)}"]`).addEventListener("click", () => loadGallery());
}
async function saveGalleryEdit(button, id) {
  const caption = $(`gcap-${id}`).value.trim();
  button.disabled = true;
  try {
    await update(ref(db, `gallery/${id}`), { caption });
    galMessage.textContent = "Keterangan foto berhasil diubah.";
    await loadGallery();
  } catch (err) {
    console.error(err);
    galMessage.textContent = "Gagal menyimpan keterangan. Periksa Rules Realtime Database.";
    button.disabled = false;
  }
}
async function deleteGalleryPhoto(button) {
  const id = button.dataset.gdel;
  if (!window.confirm("Hapus foto ini dari galeri? Foto juga hilang dari halaman Galery pengunjung.")) return;
  button.disabled = true;
  try {
    await remove(ref(db, `gallery/${id}`));
    galMessage.textContent = "Foto dihapus dari galeri.";
    await loadGallery();
  } catch (err) {
    console.error(err);
    galMessage.textContent = "Gagal menghapus foto. Periksa Rules Realtime Database.";
    button.disabled = false;
  }
}
