'use strict';
// 1) 광고 사진: 올리기 전에 브라우저에서 1200px 이하 JPG로 줄여 숨은 입력칸에 담습니다.
// 2) data-confirm 이 달린 폼: 제출 전에 한 번 더 묻습니다.
(function () {
  const file = document.getElementById('image-file');
  const data = document.getElementById('image-data');
  const preview = document.getElementById('image-preview');
  if (file && data && preview) {
    file.addEventListener('change', function () {
      const f = file.files && file.files[0];
      if (!f) return;
      if (!/^image\//.test(f.type)) { alert('사진 파일만 올릴 수 있습니다.'); file.value = ''; return; }
      const url = URL.createObjectURL(f);
      const img = new Image();
      img.onload = function () {
        const max = 1200;
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        let out = canvas.toDataURL('image/jpeg', 0.85);
        if (out.length > 1.9e6) out = canvas.toDataURL('image/jpeg', 0.6);
        data.value = out;
        preview.innerHTML = '';
        const shown = new Image();
        shown.src = out;
        preview.appendChild(shown);
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'link';
        remove.textContent = '사진 빼기';
        remove.onclick = function () { data.value = ''; file.value = ''; preview.innerHTML = ''; };
        preview.appendChild(remove);
        URL.revokeObjectURL(url);
      };
      img.onerror = function () { alert('이 사진은 읽을 수 없습니다. JPG나 PNG로 다시 시도해 주세요.'); file.value = ''; };
      img.src = url;
    });
  }

  document.addEventListener('submit', function (ev) {
    const msg = ev.target.getAttribute && ev.target.getAttribute('data-confirm');
    if (msg && !window.confirm(msg)) ev.preventDefault();
  });
})();
