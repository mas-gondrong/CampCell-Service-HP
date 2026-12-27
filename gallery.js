// Galeri dimuat dari Firebase Realtime Database (/gallery): foto yang
// diunggah lewat admin service otomatis tampil di halaman ini. Setiap foto
// bisa diklik pengunjung untuk diperbesar (lightbox zoom).
// Pembacaan memakai REST HTTPS langsung (pola terbukti di beranda) karena
// jalur baca SDK pada database ini sering mengirim salinan usang.
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js";
import { getAuth, signInAnonymously } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js";
import { firebaseConfig } from "./firebase-config.js";

// Aplikasi bernama sendiri agar tidak tergantung urutan muat app.js.
const gapp = initializeApp(firebaseConfig, "galleryApp");
const gauth = getAuth(gapp);
// Muat galeri HANYA setelah login anonim selesai (authReady), bila tidak
// baca pertama berjalan saat token belum ada dan halaman tampak kosong.
const authReady = signInAnonymously(gauth).catch(err => {
  console.error("Login galeri gagal:", err);
  return null;
});

const grid = document.getElementById("galleryGrid");
const empty = document.getElementById("galleryEmpty");
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" }[c]));

async function restRead(path) {
  const user = gauth.currentUser;
  if (!user) throw new Error("Belum terautentikasi");
  const token = await user.getIdToken();
  const res = await fetch(`${firebaseConfig.databaseURL}/${path}.json?auth=${encodeURIComponent(token)}&t=${Date.now()}`, { cache: "no-store" });
  if (!res.ok) throw new Error("HTTP " + res.status);
  return await res.json();
}

// ==================== Lightbox (zoom foto) ====================
let lbItems = [], lbIndex = 0;
function ensureLightbox() {
  if (document.getElementById("galLightbox")) return;
  const style = document.createElement("style");
  style.textContent = `
.gallery-card{cursor:zoom-in}
.gal-lightbox{position:fixed;inset:0;background:rgba(5,10,22,.93);z-index:400;display:none;align-items:center;justify-content:center;flex-direction:column;gap:14px;padding:18px}
.gal-lightbox.open{display:flex}
.gal-lb-img{max-width:min(94vw,900px);max-height:72vh;border-radius:12px;box-shadow:0 20px 60px rgba(0,0,0,.5)}
.gal-lb-cap{color:#fff;font-size:13px;font-weight:600;text-align:center;max-width:80vw;overflow-wrap:anywhere}
.gal-lb-close{position:absolute;top:14px;right:16px;width:42px;height:42px;border-radius:50%;border:1px solid rgba(255,255,255,.35);background:rgba(255,255,255,.12);color:#fff;font-size:18px;cursor:pointer}
.gal-lb-nav{position:absolute;top:50%;transform:translateY(-50%);width:44px;height:44px;border-radius:50%;border:1px solid rgba(255,255,255,.35);background:rgba(255,255,255,.12);color:#fff;font-size:26px;line-height:1;cursor:pointer}
.gal-lb-prev{left:12px}
.gal-lb-next{right:12px}
@media(max-width:560px){.gal-lb-nav{width:38px;height:38px;font-size:20px}}`;
  document.head.appendChild(style);
  const lb = document.createElement("div");
  lb.id = "galLightbox";
  lb.className = "gal-lightbox";
  lb.innerHTML = `
    <button type="button" class="gal-lb-close" aria-label="Tutup">✕</button>
    <button type="button" class="gal-lb-nav gal-lb-prev" aria-label="Foto sebelumnya">‹</button>
    <img class="gal-lb-img" alt="Foto galeri diperbesar">
    <div class="gal-lb-cap"></div>
    <button type="button" class="gal-lb-nav gal-lb-next" aria-label="Foto berikutnya">›</button>`;
  document.body.appendChild(lb);
  lb.addEventListener("click", e => { if (e.target === lb) closeLb(); });
  lb.querySelector(".gal-lb-close").addEventListener("click", closeLb);
  lb.querySelector(".gal-lb-prev").addEventListener("click", () => stepLb(-1));
  lb.querySelector(".gal-lb-next").addEventListener("click", () => stepLb(1));
  document.addEventListener("keydown", e => {
    if (!lb.classList.contains("open")) return;
    if (e.key === "Escape") closeLb();
    if (e.key === "ArrowLeft") stepLb(-1);
    if (e.key === "ArrowRight") stepLb(1);
  });
}
function openLb(items, index) {
  lbItems = items; lbIndex = index;
  document.getElementById("galLightbox").classList.add("open");
  document.body.style.overflow = "hidden";
  renderLb();
}
function closeLb() {
  const lb = document.getElementById("galLightbox");
  if (lb) lb.classList.remove("open");
  document.body.style.overflow = "";
}
function stepLb(delta) {
  if (!lbItems.length) return;
  lbIndex = (lbIndex + delta + lbItems.length) % lbItems.length;
  renderLb();
}
function renderLb() {
  const it = lbItems[lbIndex];
  const lb = document.getElementById("galLightbox");
  lb.querySelector(".gal-lb-img").src = it.image;
  lb.querySelector(".gal-lb-cap").textContent = it.caption || "(tanpa keterangan)";
}

// ==================== Muat galeri dari database ====================
async function loadGallery() {
  if (!grid || !empty) return;
  try {
    const raw = await restRead("gallery");
    const items = [];
    Object.keys(raw || {}).forEach(k => { if (raw[k] && raw[k].image) items.push({ id: k, ...raw[k] }); });
    items.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    if (!items.length) {
      grid.innerHTML = "";
      empty.hidden = false;
      return;
    }
    empty.hidden = true;
    grid.innerHTML = items.map((p, i) => `
      <figure class="gallery-card" data-index="${i}" role="button" tabindex="0" aria-label="Perbesar foto: ${esc(p.caption || "galeri")}">
        <img src="${esc(p.image)}" alt="${esc(p.caption || "Foto galeri")}" loading="lazy">
        <figcaption>${esc(p.caption || "(tanpa keterangan)")}</figcaption>
      </figure>`).join("");
    grid.querySelectorAll(".gallery-card").forEach(card =>
      card.addEventListener("click", () => openLb(items, Number(card.dataset.index))));
  } catch (err) {
    console.error(err);
    grid.innerHTML = "";
    empty.hidden = false;
    const h = empty.querySelector("h3");
    if (h) h.textContent = "Galeri belum dapat dimuat";
    const p = empty.querySelector("p");
    if (p) p.textContent = "Periksa koneksi internet Anda lalu muat ulang halaman.";
  }
}
ensureLightbox();
authReady.then(() => loadGallery()).catch(err => console.error(err));
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) authReady.then(() => loadGallery()).catch(() => {});
});
