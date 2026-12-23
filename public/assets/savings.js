/* The calculator runs locally. Values are never sent to the server. */
(function () {
  var ids = ['out', 'price', 'hours'];
  var limits = {out: 20000, price: 200, hours: 8760};
  var names = {out: '挤出量', price: '原料单价', hours: '年运行小时'};
  function field(id) { return document.getElementById('c-' + id); }
  function positive(id) {
    var n = field(id).valueAsNumber;
    return Number.isFinite(n) && n > 0 ? n : 0;
  }
  // Only the Chinese page has an explanatory status line.
  function updateState() {
    var el = field('state');
    if (!el) return;
    var empty = ids.filter(function (id) { return field(id).value === ''; });
    var bad = ids.filter(function (id) { return field(id).value !== '' && !positive(id); });
    var over = ids.filter(function (id) { return positive(id) > limits[id]; });
    function titles(items) { return '「' + items.map(function (id) { return names[id]; }).join('、') + '」'; }
    el.classList.toggle('calc-state--warn', !!(bad.length || (!empty.length && over.length)));
    if (bad.length) el.textContent = titles(bad) + '请填大于 0 的数字。';
    else if (empty.length) el.textContent = '还差' + titles(empty) + '没填。';
    else if (over.length) el.textContent = titles(over) + '看起来偏离常见区间，结果仍按你填的数字算。';
    else el.textContent = '按 2% 与 5% 两档估算，只算主料，不含安装、培训与停机损失。';
  }
  function calculate() {
    var kg = positive('out') * positive('hours');
    var cost = kg * positive('price');
    function result(id, rate) {
      var value = cost * rate;
      field(id).textContent = value && Number.isFinite(value) ?
        (value >= 10000 ? Math.round(value).toLocaleString() : value.toFixed(0)) : '—';
      field(id + 't').textContent = kg && Number.isFinite(kg) ? (kg * rate / 1000).toFixed(1) : '—';
    }
    result('lo', 0.02);
    result('hi', 0.05);
    updateState();
  }
  ids.forEach(function (id) {
    field(id).addEventListener('input', calculate);
    field(id).addEventListener('change', calculate);
  });
  calculate();
})();
