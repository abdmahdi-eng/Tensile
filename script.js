// خواص مواد (تقریبی برای نمایش شماتیک)
const materials = {
  steel:     { E: 210e9, sigmaY: 350e6, n: 0.22, L0: 0.05, A0: 50e-6 },
  castiron: { E: 170e9, sigmaY: 220e6, n: 0.05, L0: 0.05, A0: 50e-6 },
  aluminum: { E: 70e9,  sigmaY: 95e6,  n: 0.25, L0: 0.05, A0: 50e-6 },
  copper:   { E: 120e9, sigmaY: 75e6,  n: 0.30, L0: 0.05, A0: 50e-6 },
  brass:    { E: 100e9, sigmaY: 85e6,  n: 0.25, L0: 0.05, A0: 50e-6 },
  polymer:  { E: 3e9,   sigmaY: 45e6,  n: 0.40, L0: 0.05, A0: 50e-6 }
};

let engChart = null;
let forceChart = null;
let rafId = null;

window.onload = () => {
  document.getElementById('startBtn').addEventListener('click', startExperiment);
};

function startExperiment() {
  const matKey = document.getElementById('material').value;
  const mat = materials[matKey];

  if (engChart) engChart.destroy();
  if (forceChart) forceChart.destroy();

  // نمودار تنش-کرنش با رنگ‌بندی مراحل + مارکرها
  engChart = new Chart(document.getElementById('engChart'), {
    type: 'line',
    data: {
      datasets: [
        { label: 'الاستیک', data: [], borderColor: '#2563eb', fill: false, pointRadius: 0 },
        { label: 'تسلیم', data: [], borderColor: '#f59e0b', fill: false, pointRadius: 0 },
        { label: 'پلاستیک همگن', data: [], borderColor: '#10b981', fill: false, pointRadius: 0 },
        { label: 'گردن‌گی', data: [], borderColor: '#ef4444', fill: false, pointRadius: 0 },
        { label: 'شکست', data: [], borderColor: '#6b7280', fill: false, pointRadius: 0 },
        { label: 'نقطه تسلیم', data: [], borderColor: '#f59e0b', backgroundColor: '#f59e0b', pointRadius: 6, showLine: false },
        { label: 'پایان الاستیک', data: [], borderColor: '#2563eb', backgroundColor: '#2563eb', pointRadius: 6, showLine: false }
      ]
    },
    options: {
      animation: false,
      parsing: true,
      scales: {
        x: { type: 'linear', title: { display: true, text: 'کرنش' } },
        y: { type: 'linear', title: { display: true, text: 'تنش (MPa)' } }
      },
      plugins: { legend: { position: 'top' } }
    }
  });

  // نمودار نیرو-جابجایی
  forceChart = new Chart(document.getElementById('forceDispChart'), {
    type: 'line',
    data: {
      datasets: [{ label: 'نیرو–جابجایی', data: [], borderColor: '#ef4444', fill: false, pointRadius: 0 }]
    },
    options: {
      animation: false,
      parsing: true,
      scales: {
        x: { type: 'linear', title: { display: true, text: 'جابجایی (mm)' } },
        y: { type: 'linear', title: { display: true, text: 'نیرو (N)' } }
      },
      plugins: { legend: { position: 'top' } }
    }
  });

  simulateAndAnimate(mat);
}

function simulateAndAnimate(mat) {
  if (rafId) cancelAnimationFrame(rafId);

  const E = mat.E, sigmaY = mat.sigmaY, n = mat.n, L0 = mat.L0, A0 = mat.A0;
  const phaseLabel = document.getElementById('phaseLabel');

  // عناصر SVG
  const upperJaw = document.getElementById('upperJaw');
  const lowerJaw = document.getElementById('lowerJaw');
  const gauge = document.getElementById('gauge');
  const neck = document.getElementById('neck');

  // زمان و پارامترها
  let t = 0;
  const dt = 1 / 60;        // ~60 FPS
  const totalTime = 10;     // کل زمان آزمایش
  const maxStrain = 0.35;   // کرنش هدف برای شکست
  const rate = maxStrain / totalTime; // نرخ کرنش مهندسی
  const epsY = sigmaY / E;  // کرنش تسلیم مهندسی
  const yieldWindow = 0.002;
  const neckStartTrue = 0.18;

  // نشانگرها و وضعیت
  let broken = false;
  let yieldMarked = false;
  let elasticEndMarked = false;

  // هندسه گیج
  const gX0 = 125, gW0 = 30, gY0 = 124, gH0 = 232;
  let gW = gW0, gH = gH0, gY = gY0;

  // فک‌ها
  const ujY0 = 60, ljY0 = 396;

  function step() {
    if (broken) return;

    t += dt;
    const epsEng = rate * t;                 // کرنش مهندسی
    const epsTrue = Math.log(1 + epsEng);    // کرنش حقیقی

    // تنش مهندسی و مرحله
    let sigma;
    let phaseIndex; // 0: elastic, 1: yield, 2: plastic, 3: necking, 4: fracture

    if (epsEng < epsY - yieldWindow) {
      sigma = E * epsEng;
      phaseIndex = 0;
      phaseLabel.textContent = 'مرحله: الاستیک';
    } else if (epsEng >= epsY - yieldWindow && epsEng <= epsY + yieldWindow) {
      sigma = sigmaY;
      phaseIndex = 1;
      phaseLabel.textContent = 'مرحله: تسلیم';
    } else {
      const plasticPart = Math.max(0, epsEng - epsY);
      sigma = sigmaY * (1 + Math.pow(plasticPart, n)); // سخت‌شوندگی توان‌دار
      phaseIndex = 2;
      phaseLabel.textContent = 'مرحله: پلاستیک همگن';

      // آغاز گردن‌گی بر اساس کرنش حقیقی
      if (epsTrue > neckStartTrue) {
        phaseIndex = 3;
        phaseLabel.textContent = 'مرحله: گردن‌گی';
        // افت مهندسی تنش با کاهش سطح موثر (شماتیک)
        const neckFactor = Math.max(0.35, 1 - 0.5 * (epsTrue - neckStartTrue));
        sigma *= neckFactor;
      }
    }

    // معیار شکست (پایان کرنش یا باریکی شدید در گردن‌گی)
    const fracture = epsEng >= maxStrain || (phaseIndex === 3 && gW <= 7);

    // تبدیل‌ها
    const stressMPa = sigma / 1e6;
    const dispMm = epsEng * L0 * 1000;
    const forceN = sigma * A0;

    // افزودن به نمودار تنش-کرنش
    const pointEK = { x: epsEng, y: stressMPa };
    if (fracture) {
      phaseIndex = 4;
      phaseLabel.textContent = 'مرحله: شکست';
    }
    engChart.data.datasets[phaseIndex].data.push(pointEK);

    // افزودن به نمودار نیرو-جابجایی
    forceChart.data.datasets[0].data.push({ x: dispMm, y: forceN });

    // بروزرسانی نمودارها
    engChart.update();
    forceChart.update();

    // مارکرهای شاخص (یک‌بار اضافه شوند)
    if (!elasticEndMarked && epsEng >= epsY) {
      engChart.data.datasets[6].data.push({ x: epsY, y: (E * epsY) / 1e6 }); // پایان الاستیک
      elasticEndMarked = true;
    }
    if (!yieldMarked && epsEng >= epsY) {
      engChart.data.datasets[5].data.push({ x: epsY, y: sigmaY / 1e6 });     // نقطه تسلیم
      yieldMarked = true;
    }

    // انیمیشن فک‌ها (دور شدن از هم)
    const jawDelta = dispMm * 0.15;
    upperJaw.setAttribute('y', ujY0 - jawDelta);
    lowerJaw.setAttribute('y', ljY0 + jawDelta);

    // انیمیشن گیج (طول + جابجایی)
    gH = gH0 + dispMm * 0.30;
    gY = gY0 - dispMm * 0.15;
    gauge.setAttribute('y', gY);
    gauge.setAttribute('height', gH);

    // عرض: قبل از گردن‌گی یکنواخت، پس از آن تمرکزی در وسط
    const gX = gX0 + (gW0 - gW) / 2;
    if (phaseIndex < 3) {
      gW = Math.max(12, gW0 - epsEng * 28);
      gauge.setAttribute('x', gX0 + (gW0 - gW) / 2);
      gauge.setAttribute('width', gW);
      neck.setAttribute('opacity', '0');
      neck.setAttribute('d', '');
    } else {
      const neckAmount = Math.min(12, (epsTrue - neckStartTrue) * 60);
      gW = Math.max(6, gW0 - epsEng * 28 - neckAmount);
      gauge.setAttribute('x', gX0 + (gW0 - gW) / 2);
      gauge.setAttribute('width', gW);

      // مسیر گردن‌گی در مرکز گیج
      const midY = gY + gH / 2;
      const leftX = gX;
      const rightX = gX + gW;
      const squeeze = Math.max(2, Math.min(gW / 3, neckAmount));
      const neckPath = `
        M ${leftX}, ${midY}
        C ${leftX + squeeze}, ${midY - 8} ${rightX - squeeze}, ${midY - 8} ${rightX}, ${midY}
        C ${rightX - squeeze}, ${midY + 8} ${leftX + squeeze}, ${midY + 8} ${leftX}, ${midY}
        Z
      `;
      neck.setAttribute('d', neckPath);
      neck.setAttribute('opacity', '0.45');
    }

    // شکست: جداسازی و توقف
    if (fracture && !broken) {
      broken = true;

      // تقویت نمایش گردن‌گی
      neck.setAttribute('opacity', '0.85');

      // قطع گیج در نیمه
      const breakY = gY + gH / 2;
      const topHeight = Math.max(0, breakY - gY - 3);
      gauge.setAttribute('height', topHeight);

      // افزودن نقطه‌ی نهایی «شکست» برای تاکید
      engChart.data.datasets[4].data.push({ x: epsEng, y: Math.max(0, stressMPa * 0.6) });
      engChart.update();

      // ایجاد قطعه‌ی پایینی و افکت سقوط
      createBrokenLowerPiece(gauge, gX0, gW, breakY, gY + gH);
      return; // توقف حلقه
    }

    // ادامه تا پایان 10 ثانیه
    rafId = requestAnimationFrame(step);
  }

  rafId = requestAnimationFrame(step);
}

// ایجاد قطعه‌ی پایینی پس از شکست و انیمیشن سقوط جزئی
function createBrokenLowerPiece(gaugeRect, gX0, gW, breakY, bottomY) {
  const rig = document.getElementById('rig');

  // موقعیت فعلی گیج
  const gX = parseFloat(gaugeRect.getAttribute('x')) || gX0;
  const width = parseFloat(gaugeRect.getAttribute('width')) || gW;

  const lowerPiece = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
  lowerPiece.setAttribute('x', gX);
  lowerPiece.setAttribute('y', breakY + 3);
  lowerPiece.setAttribute('width', width);
  lowerPiece.setAttribute('height', Math.max(0, bottomY - breakY - 6));
  lowerPiece.setAttribute('fill', 'silver');
  lowerPiece.setAttribute('opacity', '1');
  rig.appendChild(lowerPiece);

  // افکت سقوط سبک
  let dy = 0;
  function drop() {
    dy += 0.9;
    lowerPiece.setAttribute('y', breakY + 3 + dy);
    if (dy < 18) requestAnimationFrame(drop);
  }
  requestAnimationFrame(drop);
}
