
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js";

import {
  getAuth,
  signInAnonymously
} from "https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js";

import {
  getDatabase,
  ref,
  push,
  set,
  get
} from "https://www.gstatic.com/firebasejs/11.0.2/firebase-database.js";

import { firebaseConfig } from "./firebase-config.js";

// ===================================
// FIREBASE INITIALIZATION
// ===================================

const firebaseApp = initializeApp(firebaseConfig);
const auth = getAuth(firebaseApp);
const db = getDatabase(firebaseApp);

let currentUser = null;

const authReady = signInAnonymously(auth)
  .then((credential) => {
    currentUser = credential.user;
    console.log("Firebase connected:", currentUser.uid);
  })
  .catch((error) => {
    console.error("Firebase authentication error:", error);
    throw error;
  });

// ===================================
// CONFIGURATION
// ===================================

// Ganti dengan nomor WhatsApp toko.
// Format: kode negara + nomor, tanpa tanda +.
const WHATSAPP_NUMBER = "62XXXXXXXXXX";

// ===================================
// NAVIGATION
// ===================================

const menuToggle = document.getElementById("menuToggle");
const navMenu = document.getElementById("navMenu");

menuToggle.addEventListener("click", () => {
  navMenu.classList.toggle("show");
});

document.querySelectorAll("#navMenu a").forEach(link => {
  link.addEventListener("click", () => {
    navMenu.classList.remove("show");
  });
});

// ===================================
// GENERAL FUNCTIONS
// ===================================

const toast = document.getElementById("toast");

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("show");

  setTimeout(() => {
    toast.classList.remove("show");
  }, 3000);
}

function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

function generateBookingCode() {
  return "CC-" + Math.random()
    .toString(36)
    .substring(2, 10)
    .toUpperCase();
}

// ===================================
// BOOKING SERVICE
// ===================================

const bookingForm = document.getElementById("bookingForm");
const bookingMessage = document.getElementById("bookingMessage");

bookingForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  const button = bookingForm.querySelector("button[type=submit]");
  button.disabled = true;
  button.textContent = "Mengirim booking...";

  bookingMessage.textContent = "";

  try {
    await authReady;

    const formData = new FormData(bookingForm);

    const name = formData.get("name").trim();
    const phone = formData.get("phone").trim();
    const device = formData.get("device").trim();
    const problem = formData.get("problem");
    const description = formData.get("description").trim();

    if (!name || !phone || !device || !problem) {
      throw new Error("Mohon lengkapi semua data wajib.");
    }

    const code = generateBookingCode();

    const bookingData = {
      code,
      name,
      phone,
      device,
      problem,
      description,
      status: "Menunggu Konfirmasi",
      createdAt: Date.now()
    };

    const bookingRef = push(
      ref(db, `bookings/${currentUser.uid}`)
    );

    await set(bookingRef, bookingData);

    bookingMessage.className = "message success";
    bookingMessage.innerHTML = `
      Booking berhasil dikirim!<br>
      Kode booking Anda: <strong>${escapeHTML(code)}</strong><br>
      Simpan kode tersebut untuk tracking service.
    `;

    bookingForm.reset();

    showToast("Booking berhasil disimpan.");

  } catch (error) {
    console.error(error);

    bookingMessage.className = "message error";
    bookingMessage.textContent =
      error.message || "Booking gagal. Silakan coba kembali.";
  } finally {
    button.disabled = false;
    button.innerHTML =
      'Kirim Booking <i class="bi bi-arrow-right"></i>';
  }
});

// ===================================
// TRACKING SERVICE
// ===================================

const trackingForm = document.getElementById("trackingForm");
const trackingResult = document.getElementById("trackingResult");

trackingForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  const code = document.getElementById("trackingCode")
    .value.trim().toUpperCase();

  trackingResult.innerHTML = "<p>Memeriksa status service...</p>";

  try {
    await authReady;

    const snapshot = await get(
      ref(db, `bookings/${currentUser.uid}`)
    );

    if (!snapshot.exists()) {
      throw new Error("Belum ada data booking.");
    }

    let booking = null;

    snapshot.forEach(child => {
      const item = child.val();

      if (item.code === code) {
        booking = item;
      }
    });

    if (!booking) {
      throw new Error("Kode booking tidak ditemukan pada akun ini.");
    }

    const statusList = [
      "Menunggu Konfirmasi",
      "Pengecekan",
      "Menunggu Persetujuan",
      "Dalam Pengerjaan",
      "Selesai",
      "Sudah Diambil"
    ];

    const currentIndex = statusList.indexOf(booking.status);

    trackingResult.innerHTML = `
      <div class="tracking-result">
        <h3>${escapeHTML(booking.code)}</h3>
        <p><strong>Pelanggan:</strong> ${escapeHTML(booking.name)}</p>
        <p><strong>Perangkat:</strong> ${escapeHTML(booking.device)}</p>
        <p><strong>Kerusakan:</strong> ${escapeHTML(booking.problem)}</p>
        <p><strong>Status:</strong>
          <span class="tracking-status">
            ${escapeHTML(booking.status)}
          </span>
        </p>
        <div class="tracking-steps">
          ${statusList.map((status, index) => `
            <div class="tracking-step ${
              index <= currentIndex ? "completed" : ""
            }">
              <span>${index + 1}</span>
              <small>${escapeHTML(status)}</small>
            </div>
          `).join("")}
        </div>
      </div>
    `;

  } catch (error) {
    trackingResult.innerHTML = `
      <p class="message error">${escapeHTML(error.message)}</p>
    `;
  }
});

// ===================================
// WHATSAPP CONTACT
// ===================================

document.getElementById("whatsappLink").addEventListener("click", (event) => {
  event.preventDefault();

  if (!/^62\d{8,15}$/.test(WHATSAPP_NUMBER)) {
    showToast("Nomor WhatsApp toko belum dikonfigurasi.");
    return;
  }

  const message = encodeURIComponent(
    "Halo CampCell Service HP, saya ingin bertanya mengenai layanan service."
  );

  window.open(
    `https://wa.me/${WHATSAPP_NUMBER}?text=${message}`,
    "_blank",
    "noopener,noreferrer"
  );
});

// ===================================
// FOOTER
// ===================================

document.getElementById("year").textContent =
  new Date().getFullYear();

// ===================================
// PWA SERVICE WORKER
// ===================================

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js")
      .then(() => console.log("PWA Service Worker aktif"))
      .catch(error => console.error("PWA error:", error));
  });
}
