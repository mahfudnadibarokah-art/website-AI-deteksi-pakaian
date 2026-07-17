/* =====================================================================
   VISIONAI — CUSTOM SCRIPT (ES6)
   Menghubungkan website dengan model Google Teachable Machine
   menggunakan TensorFlow.js + Teachable Machine Image Library
===================================================================== */

/* ---------------------------------------------------------------
   1. KONFIGURASI MODEL
   Ganti URL di bawah ini jika Anda ingin menggunakan model lain.
   Catatan: window.URLApi disiapkan sebelum "URL" ditimpa, agar
   fitur unduh file (createObjectURL) tetap berfungsi normal.
--------------------------------------------------------------- */
const NativeURLApi = window.URL;

const URL = "https://teachablemachine.withgoogle.com/models/K4pCoTIwe/";
const modelURL = URL + "model.json";
const metadataURL = URL + "metadata.json";

/* Variabel global untuk menyimpan model, webcam, dan status */
let model = null;
let webcam = null;
let isWebcamActive = false;
let currentImageSource = null; // menyimpan elemen gambar/video aktif untuk diprediksi
let currentImageDataUrl = null; // menyimpan gambar (base64) untuk riwayat & unduhan
let predictionHistory = [];
let maxPredictions = 0;

/* ---------------------------------------------------------------
   2. REFERENSI ELEMEN DOM
--------------------------------------------------------------- */
const modelLoadingWrapper = document.getElementById("modelLoadingWrapper");
const modelLoadingBar = document.getElementById("modelLoadingBar");
const loadingPercentText = document.getElementById("loadingPercentText");
const detectPanel = document.getElementById("detectPanel");

const dropZone = document.getElementById("dropZone");
const imageInput = document.getElementById("imageInput");
const previewImage = document.getElementById("previewImage");

const startWebcamBtn = document.getElementById("startWebcamBtn");
const stopWebcamBtn = document.getElementById("stopWebcamBtn");
const webcamContainer = document.getElementById("webcamContainer");

const predictBtn = document.getElementById("predictBtn");
const predictBtnText = document.getElementById("predictBtnText");
const predictSpinner = document.getElementById("predictSpinner");
const resetBtn = document.getElementById("resetBtn");

const resultEmptyState = document.getElementById("resultEmptyState");
const resultContent = document.getElementById("resultContent");
const topLabel = document.getElementById("topLabel");
const topConfidence = document.getElementById("topConfidence");
const allPredictions = document.getElementById("allPredictions");
const downloadBtn = document.getElementById("downloadBtn");

const historyList = document.getElementById("historyList");
const historyEmptyState = document.getElementById("historyEmptyState");
const clearHistoryBtn = document.getElementById("clearHistoryBtn");

const darkModeToggle = document.getElementById("darkModeToggle");
const currentYearEl = document.getElementById("currentYear");

/* ---------------------------------------------------------------
   3. INISIALISASI AOS ANIMATION
--------------------------------------------------------------- */
AOS.init({
  once: true,
  easing: "ease-out-cubic",
});

/* Set tahun berjalan di footer */
currentYearEl.textContent = new Date().getFullYear();

/* ---------------------------------------------------------------
   4. LOAD MODEL TEACHABLE MACHINE
   Karena tmImage.load() tidak menyediakan callback progres asli,
   progres disimulasikan secara halus lalu disempurnakan ke 100%
   ketika model benar-benar selesai dimuat.
--------------------------------------------------------------- */
async function initModel() {
  let simulatedProgress = 0;

  // Simulasi progres bertahap agar UX terasa hidup
  const progressInterval = setInterval(() => {
    if (simulatedProgress < 90) {
      simulatedProgress += Math.random() * 8;
      updateLoadingUI(Math.min(simulatedProgress, 90));
    }
  }, 200);

  try {
    model = await tmImage.load(modelURL, metadataURL);
    maxPredictions = model.getTotalClasses();

    clearInterval(progressInterval);
    updateLoadingUI(100);

    // Beri jeda sejenak agar transisi 100% terlihat oleh pengguna
    setTimeout(() => {
      modelLoadingWrapper.style.display = "none";
      detectPanel.style.display = "flex";
      predictBtn.disabled = false;
    }, 400);
  } catch (error) {
    clearInterval(progressInterval);
    modelLoadingWrapper.innerHTML = `
      <div class="text-center text-danger">
        <i class="bi bi-exclamation-triangle-fill fs-2 mb-2 d-block"></i>
        Gagal memuat model AI. Periksa URL model atau koneksi internet Anda.
      </div>`;
    console.error("Gagal memuat model Teachable Machine:", error);
  }
}

/* Memperbarui tampilan progress bar loading model */
function updateLoadingUI(percent) {
  const rounded = Math.round(percent);
  modelLoadingBar.style.width = rounded + "%";
  loadingPercentText.textContent = rounded + "%";
}

/* Jalankan proses load model saat halaman siap */
initModel();

/* ---------------------------------------------------------------
   5. UPLOAD GAMBAR (Drag & Drop + Pilih File)
--------------------------------------------------------------- */
dropZone.addEventListener("click", () => imageInput.click());

dropZone.addEventListener("dragover", (e) => {
  e.preventDefault();
  dropZone.classList.add("dragover");
});

dropZone.addEventListener("dragleave", () => {
  dropZone.classList.remove("dragover");
});

dropZone.addEventListener("drop", (e) => {
  e.preventDefault();
  dropZone.classList.remove("dragover");
  if (e.dataTransfer.files.length > 0) {
    handleImageFile(e.dataTransfer.files[0]);
  }
});

imageInput.addEventListener("change", (e) => {
  if (e.target.files.length > 0) {
    handleImageFile(e.target.files[0]);
  }
});

/* Memproses file gambar yang diunggah pengguna */
function handleImageFile(file) {
  if (!file.type.startsWith("image/")) {
    alert("Mohon unggah file bertipe gambar (JPG, PNG, dll).");
    return;
  }

  // Matikan webcam jika sedang aktif agar tidak bentrok sumber gambar
  if (isWebcamActive) stopWebcam();

  const reader = new FileReader();
  reader.onload = (e) => {
    previewImage.src = e.target.result;
    previewImage.classList.remove("d-none");
    currentImageDataUrl = e.target.result;

    // Setelah gambar termuat penuh, jadikan elemen <img> sebagai sumber prediksi
    previewImage.onload = () => {
      currentImageSource = previewImage;
      predictBtn.disabled = false;
    };
  };
  reader.readAsDataURL(file);
}

/* ---------------------------------------------------------------
   6. WEBCAM DETECTION
--------------------------------------------------------------- */
startWebcamBtn.addEventListener("click", async () => {
  try {
    const flip = true; // mirror kamera agar terasa natural
    webcam = new tmImage.Webcam(300, 300, flip);
    await webcam.setup();
    await webcam.play();

    webcamContainer.innerHTML = "";
    webcamContainer.appendChild(webcam.canvas);

    isWebcamActive = true;
    currentImageSource = webcam.canvas;
    predictBtn.disabled = false;

    startWebcamBtn.classList.add("d-none");
    stopWebcamBtn.classList.remove("d-none");

    // Loop update frame webcam agar tampilan tetap live
    webcamLoop();
  } catch (error) {
    alert("Tidak dapat mengakses webcam. Pastikan izin kamera telah diberikan.");
    console.error("Webcam error:", error);
  }
});

/* Loop animasi untuk memperbarui frame webcam secara terus-menerus */
function webcamLoop() {
  if (!isWebcamActive) return;
  webcam.update();
  window.requestAnimationFrame(webcamLoop);
}

stopWebcamBtn.addEventListener("click", stopWebcam);

/* Menghentikan webcam dan membersihkan tampilan */
function stopWebcam() {
  if (webcam) {
    webcam.stop();
  }
  isWebcamActive = false;
  webcamContainer.innerHTML = "";
  startWebcamBtn.classList.remove("d-none");
  stopWebcamBtn.classList.add("d-none");

  if (currentImageSource === webcam?.canvas) {
    currentImageSource = null;
    predictBtn.disabled = true;
  }
}

/* ---------------------------------------------------------------
   7. PREDIKSI GAMBAR
--------------------------------------------------------------- */
predictBtn.addEventListener("click", async () => {
  if (!model || !currentImageSource) return;

  // Tampilkan loading spinner pada tombol prediksi
  setPredictLoading(true);

  try {
    // Beri jeda sedikit agar spinner sempat terlihat (UX)
    await new Promise((resolve) => setTimeout(resolve, 300));

    const predictions = await model.predict(currentImageSource);

    // Urutkan hasil prediksi dari probabilitas tertinggi ke terendah
    predictions.sort((a, b) => b.probability - a.probability);

    renderPredictions(predictions);
    saveToHistory(predictions);
  } catch (error) {
    alert("Terjadi kesalahan saat melakukan prediksi.");
    console.error("Predict error:", error);
  } finally {
    setPredictLoading(false);
  }
});

/* Mengatur tampilan tombol prediksi saat loading */
function setPredictLoading(isLoading) {
  predictBtn.disabled = isLoading;
  predictSpinner.classList.toggle("d-none", !isLoading);
  predictBtnText.classList.toggle("d-none", isLoading);
}

/* Menampilkan hasil prediksi (label utama + seluruh probabilitas kelas) */
function renderPredictions(predictions) {
  resultEmptyState.classList.add("d-none");
  resultContent.classList.remove("d-none");

  const top = predictions[0];
  topLabel.textContent = top.className;
  topConfidence.textContent = (top.probability * 100).toFixed(1) + "%";

  // Bangun daftar seluruh probabilitas kelas dengan progress bar
  allPredictions.innerHTML = predictions
    .map((p) => {
      const percent = (p.probability * 100).toFixed(1);
      return `
        <div class="prediction-row">
          <div class="label-row">
            <span>${p.className}</span>
            <span>${percent}%</span>
          </div>
          <div class="prediction-bar-bg">
            <div class="prediction-bar-fill" style="width:${percent}%;"></div>
          </div>
        </div>`;
    })
    .join("");
}

/* ---------------------------------------------------------------
   8. RIWAYAT PREDIKSI
--------------------------------------------------------------- */
function saveToHistory(predictions) {
  const top = predictions[0];

  // Ambil snapshot gambar dari sumber prediksi saat ini (gambar/webcam)
  let snapshot = currentImageDataUrl;
  if (isWebcamActive && currentImageSource) {
    const tempCanvas = document.createElement("canvas");
    tempCanvas.width = currentImageSource.width;
    tempCanvas.height = currentImageSource.height;
    tempCanvas.getContext("2d").drawImage(currentImageSource, 0, 0);
    snapshot = tempCanvas.toDataURL("image/png");
  }

  const entry = {
    id: Date.now(),
    label: top.className,
    confidence: (top.probability * 100).toFixed(1),
    predictions: predictions.map((p) => ({
      className: p.className,
      probability: (p.probability * 100).toFixed(1),
    })),
    image: snapshot,
    time: new Date().toLocaleString("id-ID"),
  };

  predictionHistory.unshift(entry);
  renderHistory();
}

/* Merender daftar kartu riwayat prediksi */
function renderHistory() {
  if (predictionHistory.length === 0) {
    historyEmptyState.classList.remove("d-none");
    historyList.innerHTML = "";
    return;
  }

  historyEmptyState.classList.add("d-none");

  historyList.innerHTML = predictionHistory
    .map(
      (entry) => `
      <div class="col-md-4 col-sm-6" data-aos="fade-up">
        <div class="history-card">
          ${entry.image ? `<img src="${entry.image}" alt="${entry.label}" />` : ""}
          <div class="history-label">${entry.label}</div>
          <div class="mb-1">${entry.confidence}% keyakinan</div>
          <div class="history-time"><i class="bi bi-clock-history me-1"></i>${entry.time}</div>
        </div>
      </div>`
    )
    .join("");

  AOS.refreshHard();
}

/* Membersihkan seluruh riwayat prediksi */
clearHistoryBtn.addEventListener("click", () => {
  if (predictionHistory.length === 0) return;
  if (confirm("Yakin ingin menghapus seluruh riwayat prediksi?")) {
    predictionHistory = [];
    renderHistory();
  }
});

/* ---------------------------------------------------------------
   9. UNDUH HASIL PREDIKSI (.TXT)
--------------------------------------------------------------- */
downloadBtn.addEventListener("click", () => {
  if (predictionHistory.length === 0) return;

  const latest = predictionHistory[0];

  let content = `=== HASIL PREDIKSI VISIONAI ===\n`;
  content += `Waktu: ${latest.time}\n`;
  content += `Prediksi Teratas: ${latest.label} (${latest.confidence}%)\n\n`;
  content += `Seluruh Probabilitas Kelas:\n`;
  latest.predictions.forEach((p) => {
    content += `- ${p.className}: ${p.probability}%\n`;
  });
  content += `\nDihasilkan oleh VisionAI (TensorFlow.js & Teachable Machine)`;

  const blob = new Blob([content], { type: "text/plain" });
  const link = document.createElement("a");
  link.href = NativeURLApi.createObjectURL(blob);
  link.download = `prediksi-visionai-${latest.id}.txt`;
  link.click();
  NativeURLApi.revokeObjectURL(link.href);
});

/* ---------------------------------------------------------------
   10. TOMBOL RESET
--------------------------------------------------------------- */
resetBtn.addEventListener("click", () => {
  // Reset gambar upload
  previewImage.src = "";
  previewImage.classList.add("d-none");
  imageInput.value = "";
  currentImageDataUrl = null;

  // Reset webcam jika aktif
  if (isWebcamActive) stopWebcam();

  // Reset sumber gambar & tombol prediksi
  currentImageSource = null;
  predictBtn.disabled = true;

  // Reset tampilan hasil prediksi
  resultContent.classList.add("d-none");
  resultEmptyState.classList.remove("d-none");
  topLabel.textContent = "-";
  topConfidence.textContent = "0%";
  allPredictions.innerHTML = "";
});

/* ---------------------------------------------------------------
   11. DARK MODE TOGGLE
--------------------------------------------------------------- */
function applyDarkModePreference() {
  const saved = localStorage.getItem("visionai-theme");
  if (saved === "dark") {
    document.body.classList.add("dark-mode");
    darkModeToggle.innerHTML = '<i class="bi bi-sun-fill"></i>';
  }
}

darkModeToggle.addEventListener("click", () => {
  const isDark = document.body.classList.toggle("dark-mode");
  darkModeToggle.innerHTML = isDark
    ? '<i class="bi bi-sun-fill"></i>'
    : '<i class="bi bi-moon-stars-fill"></i>';
  localStorage.setItem("visionai-theme", isDark ? "dark" : "light");
});

applyDarkModePreference();

/* ---------------------------------------------------------------
   12. NAVBAR SHADOW SAAT SCROLL (efek tambahan UX)
--------------------------------------------------------------- */
const mainNavbar = document.getElementById("mainNavbar");
window.addEventListener("scroll", () => {
  if (window.scrollY > 20) {
    mainNavbar.style.boxShadow = "0 8px 24px rgba(37, 99, 235, 0.12)";
  } else {
    mainNavbar.style.boxShadow = "none";
  }
});