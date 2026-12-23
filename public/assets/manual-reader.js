/* Shared by the Chinese and English readers. Only page numbers select assets. */
(function () {
  var reader = document.querySelector('.rd[data-total]');
  if (!reader) return;
  var total = Number(reader.dataset.total);
  if (!Number.isSafeInteger(total) || total < 1) return;
  var current = 1;
  var image = reader.querySelector('#rd-img');
  var label = reader.querySelector('#rd-cur');
  var range = reader.querySelector('.rd-range');
  var alt = image.alt.replace(/\d+$/, '');

  function source(page) {
    return '/assets/manual/pages/p' + String(page - 1).padStart(2, '0') + '.jpg';
  }
  function preload(page) {
    if (page >= 1 && page <= total) new Image().src = source(page);
  }
  function show(page) {
    current = Number.isSafeInteger(page) ? Math.min(total, Math.max(1, page)) : 1;
    image.src = source(current);
    image.alt = alt + current;
    label.textContent = current;
    range.value = current;
    var url = new URL(location.href);
    url.searchParams.set('p', current);
    history.replaceState(null, '', url);
    preload(current + 1);
    preload(current - 1);
  }
  reader.querySelector('.rd-prev').addEventListener('click', function () { show(current - 1); });
  reader.querySelector('.rd-next').addEventListener('click', function () { show(current + 1); });
  range.addEventListener('input', function () { show(range.valueAsNumber); });
  document.addEventListener('keydown', function (event) {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.target === range) return;
    if (event.key === 'ArrowLeft') show(current - 1);
    if (event.key === 'ArrowRight') show(current + 1);
  });
  reader.querySelectorAll('[data-go]').forEach(function (button) {
    button.addEventListener('click', function () { show(Number(button.dataset.go)); });
  });
  show(Number(new URL(location.href).searchParams.get('p')));
})();
