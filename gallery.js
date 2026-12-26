// Tambahkan foto hasil pengerjaan ke folder ./gallery/ lalu daftarkan di array ini.
// Contoh:
// const galleryPhotos = [
//   { src: "./gallery/ganti-lcd-samsung.jpg", title: "Penggantian LCD Samsung" },
//   { src: "./gallery/perbaikan-charging.jpg", title: "Perbaikan konektor charging" }
// ];
const galleryPhotos = [];

const grid = document.getElementById("galleryGrid");
const empty = document.getElementById("galleryEmpty");

if (grid && empty) {
  if (galleryPhotos.length === 0) {
    empty.hidden = false;
  } else {
    empty.hidden = true;
    grid.innerHTML = galleryPhotos.map((photo) => `
      <figure class="gallery-card">
        <img src="${photo.src}" alt="${photo.title}" loading="lazy">
        <figcaption>${photo.title}</figcaption>
      </figure>
    `).join("");
  }
}
