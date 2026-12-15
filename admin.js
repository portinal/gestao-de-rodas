const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];
const SPEC_PRESETS = {
  pcd: ['3x98','4x95.25','4x98','4x100','4x101.6','4x108','4x110','4x114.3','5x98','5x100','5x105','5x108','5x110','5x112','5x114.3','5x115','5x118','5x120','5x120.65','5x127','5x130','5x139.7','5x150','5x160','5x165.1','6x114.3','6x120','6x127','6x132','6x135','6x139.7','6x165.1','6x180','8x165.1','8x170','8x180'],
  rim: Array.from({ length: 17 }, (_, index) => String(index + 10)),
  width: Array.from({ length: 19 }, (_, index) => (4 + index * 0.5).toFixed(1).replace(/\.0$/, '')),
  offset: Array.from({ length: 41 }, (_, index) => String(-100 + index * 5))
};
const state = { items: [], history: [], batches: [], brands: [] };
let client;
let currentSession;
let entryPhoto;
let exitPhoto;
let aiMatches = [];
let didAnalyzePhoto = false;
let activeEntryModelId = '';
let historyFilter = 'all';

function escapeHtml(value) {
  return window.RodaCerta.escape(value);
}

function specs(item) {
  return `${[item.pcd,item.pcd2].filter(Boolean).join(' / ')} · Aro ${item.rim} · Tala ${item.width} · ET ${item.offset}`;
}

function money(value) {
  return Number(value) >= 0 && value !== null && value !== undefined
    ? Number(value).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
    : 'Preço não cadastrado';
}

function localDateInput(date = new Date()) {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

function showToast(message, success = true) {
  const element = document.createElement('div');
  element.className = `toast${success ? ' ok' : ''}`;
  element.textContent = message;
  $('#toast-root').appendChild(element);
  window.setTimeout(() => element.remove(), 3800);
}

function wheelSvg(style = 0) {
  const sets = [
    ['#202a37','#bdc6ce',10], ['#242a33','#b3bdc7',8], ['#202934','#d2d6db',10],
    ['#1f2730','#d7dbe0',12], ['#252d36','#bbc3cd',6], ['#222a35','#c4cbd3',7]
  ];
  const [dark, metal, spokes] = sets[style % sets.length];
  let lines = '';
  for (let index = 0; index < spokes; index++) {
    const angle = Math.PI * 2 * index / spokes - Math.PI / 2;
    const a = angle + 0.13;
    const b = angle - 0.13;
    lines += `<path d="M ${70+Math.cos(angle)*26} ${70+Math.sin(angle)*26} L ${70+Math.cos(a)*56} ${70+Math.sin(a)*56} L ${70+Math.cos(b)*56} ${70+Math.sin(b)*56} Z" fill="${metal}"/>`;
  }
  return `<svg viewBox="0 0 140 140" aria-hidden="true"><circle cx="70" cy="70" r="63" fill="${dark}"/><circle cx="70" cy="70" r="57" fill="#111720" stroke="#687482" stroke-width="2"/><circle cx="70" cy="70" r="48" fill="${dark}" stroke="#d1d6da" stroke-width="1.5"/>${lines}<circle cx="70" cy="70" r="24" fill="#161e28" stroke="${metal}" stroke-width="2"/><circle cx="70" cy="70" r="13" fill="${metal}"/><circle cx="70" cy="70" r="7" fill="#65717e"/></svg>`;
}

function wheelImage(item, className = '') {
  return item.photo
    ? `<img class="${className}" src="${item.photo}" alt="Foto de ${escapeHtml(item.name)}">`
    : wheelSvg(item.style || 0);
}

function normalizeWheel(row) {
  return {
    id: row.id,
    name: row.name,
    pcd: row.pcd,
    pcd2: row.pcd2,
    brandId: row.brand_id,
    brand: row.brand?.name || '',
    condition: row.condition || '',
    rim: row.rim,
    width: row.width,
    offset: row.offset,
    salePrice: row.sale_price,
    discountPrice: row.discount_price,
    costPrice: row.cost_price,
    weightKg: row.weight_kg,
    lowStockThreshold: row.low_stock_threshold || 3,
    qty: row.quantity,
    photoPath: row.photo_path,
    photo: window.RodaCerta.publicPhoto(client, row.photo_path),
    created: row.created_at,
    style: 0
  };
}

async function loadData() {
  const [{ data: wheels, error: wheelsError }, { data: movements, error: movementsError }, { data: batches, error: batchesError }, { data: brands, error: brandsError }] = await Promise.all([
    client.from('wheels').select('*, brand:brands(id,name)').order('created_at', { ascending: false }),
    client.from('movements').select('*, wheel:wheels(name,brand_id,pcd,pcd2,rim,width,offset,brand:brands(name))').order('created_at', { ascending: false }),
    client.from('stock_batches').select('*, wheel:wheels(name,condition,rim)').order('received_at', { ascending: true }),
    client.from('brands').select('id,name').order('name')
  ]);
  if (wheelsError) throw wheelsError;
  if (movementsError) throw movementsError;
  if (batchesError) throw batchesError;
  if (brandsError) throw brandsError;
  state.brands = brands || [];
  state.items = (wheels || []).map(normalizeWheel);
  state.batches = (batches || []).map(row => ({
    id: row.id, itemId: row.wheel_id, received: row.received_at,
    receivedQty: row.quantity_received, remaining: row.quantity_remaining,
    cost: Number(row.unit_cost || 0), photoPath: row.photo_path,
    photo: window.RodaCerta.publicPhoto(client, row.photo_path)
  }));
  const batchDates = new Map(state.batches.map(batch => [batch.id, batch.received]));
  state.history = (movements || []).map(row => ({
    id: row.id,
    itemId: row.wheel_id,
    name: row.product_snapshot?.name || row.wheel?.name || 'Roda removida',
    brand: row.product_snapshot?.brand || row.wheel?.brand?.name || '',
    pcd: row.product_snapshot?.pcd || row.wheel?.pcd || '',
    pcd2: row.product_snapshot?.pcd2 || row.wheel?.pcd2 || '',
    rim: row.product_snapshot?.rim || row.wheel?.rim || '',
    width: row.product_snapshot?.width || row.wheel?.width || '',
    offset: row.product_snapshot?.offset || row.wheel?.offset || '',
    type: ({ entry: 'Entrada', exit: 'Saída', restore: 'Estorno' })[row.kind],
    kind: row.kind,
    qty: row.quantity,
    unitCost: Number(row.unit_cost || 0),
    unitSalePrice: Number(row.unit_sale_price || 0),
    date: row.kind === 'entry' ? (batchDates.get(row.stock_batch_id) || row.created_at) : row.created_at,
    undone: row.kind === 'exit' && Boolean(row.reversed_at),
    reversedAt: row.reversed_at
  }));
  renderAll();
}

function fillEntrySelects() {
  for (const field of Object.keys(SPEC_PRESETS)) {
    const select = $(`#entry-${field}`);
    const selected = select.value;
    const labels = { pcd: 'Selecione a furação', rim: 'Selecione o aro', width: 'Selecione a tala', offset: 'Selecione o offset' };
    const values = [...new Set([...SPEC_PRESETS[field], ...state.items.map(item => String(item[field] || ''))].filter(Boolean))]
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    select.innerHTML = `<option value="">${labels[field]}</option>` +
      values.map(value => `<option value="${escapeHtml(value)}">${field === 'rim' ? 'Aro ' : field === 'width' ? 'Tala ' : field === 'offset' ? 'ET ' : ''}${escapeHtml(value)}</option>`).join('') +
      '<option value="__other">Outro valor…</option>';
    if (values.includes(selected) || selected === '__other') select.value = selected;
  }
  fillMeasureSelect($('#entry-pcd2'), 'pcd', 'Sem segunda furação', true);
  fillBrands($('#entry-brand'), 'Selecione a marca');
  const existing = $('#entry-existing').value;
  $('#entry-existing').innerHTML = '<option value="">＋ Criar cadastro de um novo modelo</option>' + state.items
    .map(item => `<option value="${item.id}">${escapeHtml(item.name)} · ${escapeHtml(item.brand || 'Marca não informada')} · ${item.qty ? `${item.qty} em estoque` : 'sem estoque'}</option>`).join('');
  if (state.items.some(item => item.id === existing)) $('#entry-existing').value = existing;
  fillExitFilters();
  setEntryMode();
}

function fillBrands(select, label = 'Todas as marcas') {
  if (!select) return;
  const selected = select.value;
  select.innerHTML = `<option value="">${label}</option>` + state.brands.map(brand =>
    `<option value="${escapeHtml(brand.id)}">${escapeHtml(brand.name)}</option>`).join('');
  if (state.brands.some(brand => brand.id === selected)) select.value = selected;
}

function fillMeasureSelect(select, field, label, optional = false) {
  if (!select) return;
  const selected = select.value;
  const base = field === 'pcd' ? SPEC_PRESETS.pcd : SPEC_PRESETS[field];
  const values = [...new Set([...(base || []), ...state.items.flatMap(item => [item[field], field === 'pcd' ? item.pcd2 : null])].filter(Boolean).map(String))]
    .sort((a,b) => a.localeCompare(b, undefined, {numeric:true}));
  select.innerHTML = `<option value="">${label}</option>` + values.map(value => `<option value="${escapeHtml(value)}">${escapeHtml(value)}</option>`).join('') +
    (optional ? '<option value="__other">Outro valor…</option>' : '');
  if (values.includes(selected) || selected === '__other') select.value = selected;
}

function fillExitFilters() {
  fillBrands($('#exit-brand'));
  fillMeasureSelect($('#exit-pcd'), 'pcd', 'Todas as furações');
  fillMeasureSelect($('#exit-rim'), 'rim', 'Todos os aros');
  fillMeasureSelect($('#exit-width'), 'width', 'Todas as talas');
  fillMeasureSelect($('#exit-offset'), 'offset', 'Todos os offsets');
}

function readSpec(field) {
  const select = $(`#entry-${field}`);
  return select.value === '__other' ? $(`#entry-${field}-custom`).value.trim() : select.value;
}

function setEntryMode() {
  const selected = state.items.find(item => item.id === $('#entry-existing').value);
  const previousModelId = activeEntryModelId;
  activeEntryModelId = selected?.id || '';
  const lockedIds = ['entry-name','entry-brand','entry-condition','entry-pcd','entry-pcd2','entry-rim','entry-width','entry-offset','entry-weight','entry-price','entry-discount'];
  if (selected) {
    $('#entry-name').value = selected.name;
    $('#entry-brand').value = selected.brandId || '';
    $('#entry-condition').value = selected.condition;
    $('#entry-rim').value = selected.rim;
    $('#entry-width').value = selected.width;
    $('#entry-offset').value = selected.offset;
    $('#entry-weight').value = selected.weightKg ?? '';
    $('#entry-price').value = selected.salePrice ?? '';
    $('#entry-discount').value = selected.discountPrice ?? '';
    $('#entry-pcd').value = selected.pcd;
    $('#entry-pcd2').value = selected.pcd2 || '';
    for (const field of [...Object.keys(SPEC_PRESETS),'pcd2']) {
      const custom = $(`#entry-${field}-custom`);
      custom.hidden = true;
      custom.required = false;
    }
  } else if (previousModelId) {
    lockedIds.forEach(id => { $(`#${id}`).value = ''; });
    $('#entry-cost').value = '';
    for (const field of [...Object.keys(SPEC_PRESETS),'pcd2']) {
      const custom = $(`#entry-${field}-custom`);
      custom.value = '';
      custom.hidden = true;
      custom.required = false;
      custom.disabled = false;
    }
  }
  lockedIds.forEach(id => { $(`#${id}`).disabled = Boolean(selected); });
  for (const field of [...Object.keys(SPEC_PRESETS),'pcd2']) $(`#entry-${field}-custom`).disabled = Boolean(selected);
  $('#entry-photo').required = !selected;
  $('#entry-upload-copy').querySelector('strong').textContent = selected ? 'Foto opcional: atualizar foto principal' : 'Toque para fotografar ou escolher uma imagem';
  updateEntryMargin();
}

function updateEntryMargin() {
  const cost = Number($('#entry-cost').value || 0);
  const sale = Number($('#entry-discount').value || $('#entry-price').value || 0);
  const profit = sale-cost;
  const margin = sale > 0 ? profit/sale*100 : 0;
  $('#entry-margin').innerHTML = `Lucro bruto por roda: <strong>${money(profit)}</strong> · Margem sobre venda: <strong>${margin.toLocaleString('pt-BR',{maximumFractionDigits:1})}%</strong>`;
}

function updateEditMargin() {
  const cost = Number($('#edit-cost').value || 0);
  const sale = Number($('#edit-discount').value || $('#edit-price').value || 0);
  const profit = sale - cost;
  const margin = sale > 0 ? profit / sale * 100 : 0;
  $('#edit-margin').innerHTML = `Lucro bruto por roda: <strong>${money(profit)}</strong> · Margem sobre venda: <strong>${margin.toLocaleString('pt-BR',{maximumFractionDigits:1})}%</strong>`;
}

function populateFilter(select, field) {
  const selected = select.value;
  const title = { pcd: 'Furação', rim: 'Aro', width: 'Tala', offset: 'Offset' }[field];
  const values = [...new Set(state.items.flatMap(item => field === 'pcd' ? [item.pcd,item.pcd2] : [item[field]]).filter(Boolean))]
    .sort((a, b) => String(a).localeCompare(String(b), undefined, { numeric: true }));
  select.innerHTML = `<option value="">${title}</option>` + values.map(value => `<option value="${escapeHtml(value)}">${field === 'rim' ? 'Aro ' : field === 'width' ? 'Tala ' : field === 'offset' ? 'ET ' : ''}${escapeHtml(value)}</option>`).join('');
  if (values.includes(selected)) select.value = selected;
}

function effectivePrice(item) {
  return Number(item.discountPrice || item.salePrice || 0);
}

function modelBatches(item) {
  return state.batches.filter(batch => batch.itemId === item.id && batch.remaining > 0)
    .sort((a,b) => new Date(a.received) - new Date(b.received));
}

function ageText(date) {
  const years = Math.floor((Date.now() - new Date(date).getTime()) / (365.25 * 24 * 60 * 60 * 1000));
  return years >= 1 ? `${years} ${years === 1 ? 'ano' : 'anos'} em estoque` : '';
}

function stockAgeMarkup(item) {
  const batches = modelBatches(item);
  if (!batches.length) return '';
  const byDate = new Map();
  batches.forEach(batch => byDate.set(batch.received, (byDate.get(batch.received) || 0) + batch.remaining));
  const labels = [...byDate.entries()].map(([date, quantity]) => {
    const age = ageText(date);
    return `${quantity} un. desde ${new Intl.DateTimeFormat('pt-BR',{dateStyle:'short'}).format(new Date(date))}${age ? ` · ${age}` : ''}`;
  });
  return `<div class="stock-age" title="${escapeHtml(labels.join(' | '))}">${escapeHtml(labels.join(' · '))}</div>`;
}

function matchesPcd(item, value) {
  return !value || [item.pcd,item.pcd2].filter(Boolean).some(pcd => String(pcd) === String(value));
}

function modelSearchText(item) {
  return `${item.name} ${item.brand} ${item.condition} ${specs(item)}`.toLowerCase();
}

function card(item) {
  const scarce = item.qty > 0 && item.qty <= Number(item.lowStockThreshold || 1);
  const aged = modelBatches(item).some(batch => ageText(batch.received));
  return `<article class="wheel-card"><div class="wheel-art">${wheelImage(item)}<span class="stock-pill ${item.qty === 0 ? 'out' : scarce ? 'low' : ''}">${item.qty ? (scarce ? `Atenção · ${item.qty} un.` : `${item.qty} em estoque`) : 'Sem estoque'}</span>${aged ? `<span class="stock-pill age">${escapeHtml(ageText(modelBatches(item)[0].received))}</span>` : ''}</div><div class="card-body"><div class="card-title"><h3>${escapeHtml(item.name)}</h3><span class="sku">${escapeHtml(item.id.slice(0, 8))}</span></div><div class="spec-chips"><span class="spec-chip">${escapeHtml(item.brand || 'Marca não informada')}</span><span class="spec-chip">${item.condition === 'new' ? 'Nova' : item.condition === 'used' ? 'Usada' : 'Condição pendente'}</span><span class="spec-chip">${escapeHtml([item.pcd,item.pcd2].filter(Boolean).join(' / '))}</span><span class="spec-chip">Aro ${escapeHtml(item.rim)}</span><span class="spec-chip">Tala ${escapeHtml(item.width)}</span><span class="spec-chip">ET ${escapeHtml(item.offset)}</span></div>${stockAgeMarkup(item)}<div class="card-foot"><span>Preço de venda</span><strong>${money(item.discountPrice || item.salePrice)}</strong></div></div><div class="wheel-card-actions"><button class="btn" onclick="openEditWheel('${item.id}')">Editar cadastro</button><button class="btn" onclick="addEntryForWheel('${item.id}')">＋ Entrada</button></div></article>`;
}

function renderCatalog() {
  const query = ($('#catalog-search').value || '').toLowerCase();
  const filters = { pcd: $('#filter-pcd').value, rim: $('#filter-rim').value, width: $('#filter-width').value, offset: $('#filter-offset').value };
  const brandId = $('#filter-brand')?.value || '';
  const condition = $('#filter-condition')?.value || '';
  const items = state.items.filter(item => item.qty > 0 && (!query || modelSearchText(item).includes(query)) &&
    (!brandId || item.brandId === brandId) && (!condition || item.condition === condition) &&
    Object.entries(filters).every(([key,value]) => key === 'pcd' ? matchesPcd(item,value) : (!value || String(item[key]) === value)));
  $('#catalog-grid').innerHTML = items.length ? items.map(card).join('') : '<div class="empty" style="grid-column:1/-1"><b>Nenhuma roda encontrada</b>Ajuste os filtros ou registre uma nova entrada.</div>';
  $('#result-count').textContent = `${items.length} rodas`;
  ['pcd','rim','width','offset'].forEach((field, index) => populateFilter([$('#filter-pcd'), $('#filter-rim'), $('#filter-width'), $('#filter-offset')][index], field));
  fillBrands($('#filter-brand'));
}

function renderStock() {
  const query = ($('#stock-search').value || '').toLowerCase();
  const status = $('#stock-status').value;
  const items = state.items.filter(item => (!query || modelSearchText(item).includes(query)) && (status === 'all' || (status === 'available' ? item.qty > 0 : status === 'low' ? item.qty > 0 && item.qty <= Number(item.lowStockThreshold || 1) : item.qty === 0)));
  $('#stock-grid').innerHTML = items.length ? items.map(card).join('') : '<div class="empty" style="grid-column:1/-1"><b>Nenhum item encontrado</b>Cadastre uma roda para começar.</div>';
  $('#stock-count').textContent = `${items.length} itens`;
  const low = state.items.filter(item => item.qty > 0 && item.qty <= Number(item.lowStockThreshold || 1));
  $('#stock-alert').textContent = low.length ? `Ponto de atenção: ${low.length} modelo(s) no limite mínimo de estoque configurado.` : '';
}

function renderExit() {
  const query = ($('#exit-search').value || '').toLowerCase();
  const filters = {brand:$('#exit-brand').value, condition:$('#exit-condition').value, pcd:$('#exit-pcd').value, rim:$('#exit-rim').value, width:$('#exit-width').value, offset:$('#exit-offset').value};
  const available = state.items.filter(item => item.qty > 0 && (!query || modelSearchText(item).includes(query)) &&
    (!filters.brand || item.brandId === filters.brand) && (!filters.condition || item.condition === filters.condition) &&
    matchesPcd(item,filters.pcd) && (!filters.rim || String(item.rim) === filters.rim) && (!filters.width || String(item.width) === filters.width) && (!filters.offset || String(item.offset) === filters.offset));
  const matchIds = new Set(aiMatches.map(match => match.id));
  const availableIds = new Set(available.map(item => item.id));
  const suggested = aiMatches.map(match => ({ ...state.items.find(item => item.id === match.id), matchReason: match.reason })).filter(item => item.id && availableIds.has(item.id));
  const others = available.filter(item => !matchIds.has(item.id));
  const itemMarkup = item => `<div class="output-item"><div class="output-thumb">${wheelImage(item)}</div><div class="output-info"><b>${escapeHtml(item.name)}</b><small>${escapeHtml(item.brand || '')} · ${item.condition === 'new' ? 'Nova' : 'Usada'} · ${escapeHtml(specs(item))} · ${item.qty} un.</small>${item.matchReason ? `<div class="ai-reason">${escapeHtml(item.matchReason)}</div>` : ''}</div><button class="btn btn-danger" onclick="registerExit('${item.id}')">Dar saída</button></div>`;
  $('#exit-available-count').textContent = `${available.length} disponíveis`;
  let html = '';
  if (suggested.length) html += `<div class="suggestion-head">✦ SUGESTÕES DA IA</div>${suggested.map(itemMarkup).join('')}`;
  if (didAnalyzePhoto && !suggested.length) html += '<div class="note ai-note" style="margin:0 0 10px">Não encontrei uma correspondência visual clara. Confira as opções pela busca manual.</div>';
  if (others.length) html += `${suggested.length ? '<div class="suggestion-head" style="color:#7a8798;margin-top:14px">OUTRAS RODAS DISPONÍVEIS</div>' : ''}${others.map(itemMarkup).join('')}`;
  $('#exit-list').innerHTML = html || '<div class="empty"><b>Nenhuma roda disponível</b>Este filtro não encontrou itens em estoque.</div>';
}

function dateFmt(value) {
  return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(value));
}

function renderHistory() {
  const query = ($('#history-search').value || '').toLowerCase();
  const rows = state.history.filter(item => (historyFilter === 'all' || item.type === historyFilter) && (!query || `${item.name} ${item.pcd} ${item.rim} ${item.width} ${item.offset}`.toLowerCase().includes(query)));
  $('#history-body').innerHTML = rows.length ? rows.map(item => {
    const tag = item.undone ? 'Saída estornada' : item.type;
    const tagClass = item.undone || item.type === 'Estorno' ? 'type-restore' : item.type === 'Entrada' ? 'type-in' : 'type-out';
    const action = item.type === 'Saída' && !item.undone ? `<button class="row-action" onclick="restoreExit('${item.id}')">↶ Restaurar</button>` : item.undone ? '<span style="color:#9ba5b2">Restaurado</span>' : '';
    return `<tr><td>${escapeHtml(item.name)}<br><span style="color:#98a2b1;font-weight:400">${escapeHtml(item.itemId.slice(0, 8))} · ${escapeHtml(item.pcd)} aro ${escapeHtml(item.rim)}</span></td><td><span class="type-pill ${tagClass}">${tag}</span></td><td>${item.qty} un.</td><td>${dateFmt(item.date)}</td><td>Equipe</td><td>${action}</td></tr>`;
  }).join('') : '<tr><td colspan="6"><div class="empty"><b>Sem movimentações</b>As entradas e saídas aparecerão aqui.</div></td></tr>';
}

function renderStats() {
  const units = state.items.reduce((sum, item) => sum + item.qty, 0);
  const now = new Date();
  const monthly = state.history.filter(item => {
    const date = new Date(item.date);
    return date.getMonth() === now.getMonth() && date.getFullYear() === now.getFullYear();
  });
  $('#stat-units').textContent = units;
  $('#stat-models').textContent = state.items.length;
  $('#stat-in').textContent = monthly.filter(item => item.type === 'Entrada').reduce((sum, item) => sum + item.qty, 0);
  $('#stat-out').textContent = monthly.filter(item => item.type === 'Saída' && !item.undone).reduce((sum, item) => sum + item.qty, 0);
  $('#stat-low').textContent = state.items.filter(item => item.qty > 0 && item.qty <= Number(item.lowStockThreshold || 1)).length;
  $('#nav-stock').textContent = units;
}

function renderCosts() {
  const period = $('#cost-period').value || 'month';
  const picked = new Date(`${$('#cost-date').value || localDateInput()}T12:00:00`);
  let start, end, bucketCount, bucketLabel;
  if (period === 'day') {
    start = new Date(picked.getFullYear(),picked.getMonth(),picked.getDate()); end = new Date(start.getTime()+86400000); bucketCount = 24; bucketLabel = hour => `${String(hour).padStart(2,'0')}h`;
  } else if (period === 'year') {
    start = new Date(picked.getFullYear(),0,1); end = new Date(picked.getFullYear()+1,0,1); bucketCount = 12; bucketLabel = index => new Intl.DateTimeFormat('pt-BR',{month:'short'}).format(new Date(picked.getFullYear(),index,1));
  } else {
    start = new Date(picked.getFullYear(),picked.getMonth(),1); end = new Date(picked.getFullYear(),picked.getMonth()+1,1); bucketCount = new Date(picked.getFullYear(),picked.getMonth()+1,0).getDate(); bucketLabel = index => String(index+1);
  }

  const costByItem = new Map();
  let totalCost = 0, newCost = 0, usedCost = 0;
  for (const batch of state.batches) {
    const item = state.items.find(row => row.id === batch.itemId);
    if (!item || !batch.remaining) continue;
    const value = batch.cost * batch.remaining;
    totalCost += value;
    if (item.condition === 'new') newCost += value;
    if (item.condition === 'used') usedCost += value;
    costByItem.set(item.rim,(costByItem.get(item.rim)||0)+value);
  }

  const buckets = Array.from({length:bucketCount},(_,index)=>({label:bucketLabel(index),entry:0,sales:0,margin:0}));
  for (const movement of state.history) {
    const date = new Date(movement.date);
    if (date < start || date >= end) continue;
    const index = period === 'day' ? date.getHours() : period === 'year' ? date.getMonth() : date.getDate()-1;
    const bucket = buckets[index];
    if (!bucket) continue;
    const qty = movement.qty;
    const cost = movement.unitCost*qty;
    const sale = movement.unitSalePrice*qty;
    if (movement.kind === 'entry') bucket.entry += cost;
    if (movement.kind === 'exit') { bucket.sales += sale; bucket.margin += sale-cost; }
    if (movement.kind === 'restore') { bucket.sales -= sale; bucket.margin -= sale-cost; }
  }
  const periodMargin = buckets.reduce((sum,bucket)=>sum+bucket.margin,0);
  $('#cost-total').textContent = money(totalCost);
  $('#cost-new').textContent = money(newCost);
  $('#cost-used').textContent = money(usedCost);
  $('#cost-margin').textContent = money(periodMargin);
  const unknownCostUnits = state.batches.filter(batch => batch.remaining > 0 && batch.cost === 0).reduce((sum,batch)=>sum+batch.remaining,0);
  $('#cost-unknown-note').hidden = !unknownCostUnits;
  $('#cost-unknown-note').textContent = unknownCostUnits
    ? `${unknownCostUnits} unidade(s) ainda têm custo zero ou não informado. Edite o cadastro do modelo e preencha “Custo padrão” para completar a estimativa do estoque antigo.`
    : '';
  $('#cost-period-label').textContent = period === 'day' ? dateFmt(start) : period === 'month' ? new Intl.DateTimeFormat('pt-BR',{month:'long',year:'numeric'}).format(start) : String(picked.getFullYear());
  const max = Math.max(1,...buckets.flatMap(bucket=>[bucket.entry,bucket.sales,Math.abs(bucket.margin)]));
  $('#cost-chart').innerHTML = buckets.map(bucket => {
    const height = value => `${Math.max(value ? 2 : 0,Math.round(Math.abs(value)/max*145))}px`;
    return `<div class="cost-bar"><div class="cost-bar-stack"><span class="cost-bar-fill entry" style="height:${height(bucket.entry)}" title="Entradas ${money(bucket.entry)}"></span><span class="cost-bar-fill" style="height:${height(bucket.sales)}" title="Vendas ${money(bucket.sales)}"></span><span class="cost-bar-fill margin" style="height:${height(bucket.margin)}" title="Margem ${money(bucket.margin)}"></span></div>${escapeHtml(bucket.label)}</div>`;
  }).join('');
  const rims = [...costByItem.entries()].sort((a,b)=>String(a[0]).localeCompare(String(b[0]),undefined,{numeric:true}));
  $('#rim-cost-list').innerHTML = rims.length ? rims.map(([rim,value])=>`<div class="rim-cost">Aro ${escapeHtml(rim)}<strong>${money(value)}</strong></div>`).join('') : '<div class="empty" style="grid-column:1/-1">Ainda não há lotes com valor de custo cadastrado.</div>';
}

function renderAll() {
  fillEntrySelects();
  renderCatalog();
  renderStock();
  renderExit();
  renderHistory();
  renderStats();
  renderCosts();
}

const viewNames = { catalog: 'Estoque interno', stock: 'Estoque', entry: 'Entrada de rodas', exit: 'Saída', history: 'Histórico', costs: 'Custos e margens' };
function showView(name) {
  $$('.view').forEach(view => view.classList.toggle('active', view.id === `view-${name}`));
  $$('.nav-btn').forEach(button => button.classList.toggle('active', button.dataset.view === name));
  $('#crumb-label').textContent = viewNames[name];
  window.scrollTo(0, 0);
  if (name === 'exit') renderExit();
}
window.showView = showView;

function compressImage(file) {
  return new Promise((resolve, reject) => {
    const source = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      const scale = Math.min(1, 1200 / Math.max(image.width, image.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
      canvas.toBlob(blob => {
        URL.revokeObjectURL(source);
        if (!blob) return reject(new Error('Não consegui preparar esta foto.'));
        const reader = new FileReader();
        reader.onload = () => resolve({ blob, dataUrl: reader.result });
        reader.onerror = () => reject(new Error('Não consegui ler esta foto.'));
        reader.readAsDataURL(blob);
      }, 'image/jpeg', 0.82);
    };
    image.onerror = () => { URL.revokeObjectURL(source); reject(new Error('Formato de imagem não suportado.')) };
    image.src = source;
  });
}

async function setPhoto(input, preview, copy, target) {
  const file = input.files?.[0];
  if (!file) return;
  try {
    const image = await compressImage(file);
    preview.src = image.dataUrl;
    preview.hidden = false;
    copy.hidden = true;
    if (target === 'entry') entryPhoto = image;
    if (target === 'exit') {
      exitPhoto = image;
      aiMatches = [];
      didAnalyzePhoto = false;
      $('#ai-analyze-btn').disabled = !window.RodaCerta.aiEnabled;
      renderExit();
    }
  } catch (error) {
    showToast(error.message, false);
  }
}

async function registerEntry(event) {
  event.preventDefault();
  const existingId = $('#entry-existing').value || null;
  const values = Object.fromEntries(['pcd','pcd2','rim','width','offset'].map(field => [field, readSpec(field)]));
  if (!existingId && Object.entries(values).some(([field,value]) => field !== 'pcd2' && !value)) return showToast('Preencha todas as medidas, inclusive os valores em “Outro”.', false);
  if (!existingId && !entryPhoto) return showToast('Adicione uma foto ao criar o cadastro do modelo.', false);
  if (!existingId && !$('#entry-brand').value) return showToast('Selecione ou cadastre a marca da roda.', false);

  const button = $('#entry-form button[type="submit"]');
  button.disabled = true;
  let path = null;
  try {
    if (entryPhoto) {
      path = `${currentSession.user.id}/${crypto.randomUUID()}.jpg`;
      const { error: uploadError } = await client.storage.from('wheel-photos').upload(path, entryPhoto.blob, { contentType: 'image/jpeg', upsert: false });
      if (uploadError) throw uploadError;
    }
    const receivedAt = new Date(`${$('#entry-date').value}T12:00:00`).toISOString();
    const { error } = await client.rpc('register_wheel_entry', {
      p_wheel_id: existingId,
      p_name: existingId ? null : $('#entry-name').value.trim(),
      p_brand_id: existingId ? null : $('#entry-brand').value,
      p_condition: existingId ? null : $('#entry-condition').value,
      p_pcd: existingId ? null : values.pcd,
      p_pcd2: existingId ? null : values.pcd2,
      p_rim: existingId ? null : values.rim,
      p_width: existingId ? null : values.width,
      p_offset: existingId ? null : values.offset,
      p_weight_kg: existingId ? null : ($('#entry-weight').value ? Number($('#entry-weight').value) : null),
      p_cost_price: Number($('#entry-cost').value),
      p_sale_price: existingId ? null : Number($('#entry-price').value),
      p_discount_price: existingId ? null : ($('#entry-discount').value ? Number($('#entry-discount').value) : null),
      p_quantity: Math.max(1, Number($('#entry-quantity').value) || 1),
      p_photo_path: path,
      p_received_at: receivedAt
    });
    if (error) {
      if (path) await client.storage.from('wheel-photos').remove([path]);
      throw error;
    }
    $('#entry-form').reset();
    entryPhoto = null;
    $('#entry-preview').hidden = true;
    $('#entry-upload-copy').hidden = false;
    $('#entry-existing').value = '';
    $('#entry-date').value = localDateInput();
    $('#entry-cost').value = '';
    $('#entry-quantity').value = '1';
    setEntryMode();
    for (const field of Object.keys(SPEC_PRESETS)) {
      $(`#entry-${field}-custom`).hidden = true;
      $(`#entry-${field}-custom`).required = false;
    }
    await loadData();
    showView('stock');
    showToast('Entrada registrada no lote do modelo. A data e o custo ficaram salvos.');
  } catch (error) {
    showToast(error.message || 'Não consegui registrar a entrada.', false);
  } finally {
    button.disabled = false;
  }
}

function addEntryForWheel(id) {
  $('#entry-existing').value = id;
  setEntryMode();
  showView('entry');
}
window.addEntryForWheel = addEntryForWheel;

function editSelectOptions(select, field, value, optional = false) {
  const values = [...new Set([...(SPEC_PRESETS[field] || []), value, ...state.items.map(item => item[field])].filter(Boolean).map(String))]
    .sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
  const label = field === 'pcd' ? (optional ? 'Sem segunda furação' : 'Selecione a furação') : field === 'rim' ? 'Selecione o aro' : field === 'width' ? 'Selecione a tala' : 'Selecione o offset';
  select.innerHTML = `<option value="">${label}</option>` + values.map(entry=>`<option value="${escapeHtml(entry)}">${escapeHtml(entry)}</option>`).join('');
  select.value = value || '';
}

function openEditWheel(id) {
  const item = state.items.find(row=>row.id===id);
  if (!item) return;
  $('#edit-id').value = item.id;
  $('#edit-name').value = item.name;
  fillBrands($('#edit-brand'),'Selecione a marca');
  $('#edit-brand').value = item.brandId || '';
  $('#edit-condition').value = item.condition || '';
  editSelectOptions($('#edit-pcd'),'pcd',item.pcd);
  editSelectOptions($('#edit-pcd2'),'pcd',item.pcd2,true);
  editSelectOptions($('#edit-rim'),'rim',item.rim);
  editSelectOptions($('#edit-width'),'width',item.width);
  editSelectOptions($('#edit-offset'),'offset',item.offset);
  $('#edit-weight').value = item.weightKg ?? '';
  $('#edit-cost').value = item.costPrice ?? '';
  $('#edit-price').value = item.salePrice ?? '';
  $('#edit-discount').value = item.discountPrice ?? '';
  $('#edit-alert').value = item.lowStockThreshold || 3;
  updateEditMargin();
  $('#edit-preview').hidden = true;
  $('#edit-upload-copy').hidden = false;
  $('#edit-photo').value = '';
  $('#edit-modal').classList.add('open');
}
window.openEditWheel = openEditWheel;

async function createBrand() {
  const raw = window.prompt('Nome da nova marca de roda:');
  if (!raw?.trim()) return;
  try {
    const { error } = await client.rpc('register_brand',{p_name:raw.trim()});
    if (error) throw error;
    const { data, error:loadError } = await client.from('brands').select('id,name').order('name');
    if (loadError) throw loadError;
    state.brands=data||[];
    fillEntrySelects();
    const match=state.brands.find(brand=>brand.name.trim().toLowerCase()===raw.trim().replace(/\s+/g,' ').toLowerCase());
    if (match) $('#entry-brand').value=match.id;
    showToast(match?.name.toLowerCase()===raw.trim().replace(/\s+/g,' ').toLowerCase() ? 'Marca cadastrada ou já existente.' : 'Marca registrada.');
  } catch(error) { showToast(error.message||'Não consegui cadastrar a marca.',false); }
}

async function saveWheelEdit(event) {
  event.preventDefault();
  const id=$('#edit-id').value;
  const item=state.items.find(row=>row.id===id);
  if (!item) return showToast('Roda não encontrada.',false);
  const button=$('#edit-form button[type="submit"]');
  button.disabled=true;
  let path=null;
  try {
    const file=$('#edit-photo').files?.[0];
    if (file) {
      const image=await compressImage(file);
      path=`${currentSession.user.id}/${crypto.randomUUID()}.jpg`;
      const {error:uploadError}=await client.storage.from('wheel-photos').upload(path,image.blob,{contentType:'image/jpeg',upsert:false});
      if (uploadError) throw uploadError;
    }
    const {error}=await client.rpc('update_wheel_details',{
      p_wheel_id:id,p_name:$('#edit-name').value.trim(),p_brand_id:$('#edit-brand').value,
      p_condition:$('#edit-condition').value,p_pcd:$('#edit-pcd').value,p_pcd2:$('#edit-pcd2').value||null,
      p_rim:$('#edit-rim').value,p_width:$('#edit-width').value,p_offset:$('#edit-offset').value,
      p_weight_kg:$('#edit-weight').value?Number($('#edit-weight').value):null,
      p_cost_price:$('#edit-cost').value?Number($('#edit-cost').value):null,
      p_sale_price:Number($('#edit-price').value),p_discount_price:$('#edit-discount').value?Number($('#edit-discount').value):null,
      p_low_stock_threshold:Math.max(1,Number($('#edit-alert').value)||3),p_photo_path:path
    });
    if(error) { if(path) await client.storage.from('wheel-photos').remove([path]); throw error; }
    $('#edit-modal').classList.remove('open');
    await loadData();
    showToast('Cadastro da roda atualizado.');
  } catch(error) { showToast(error.message||'Não consegui atualizar o cadastro.',false); }
  finally { button.disabled=false; }
}

async function registerExit(id) {
  const item = state.items.find(wheel => wheel.id === id);
  if (!item || item.qty < 1) return showToast('Esta roda não tem unidades disponíveis.', false);
  const { error } = await client.rpc('record_wheel_exit', { p_wheel_id: id });
  if (error) return showToast(error.message, false);
  aiMatches = [];
  didAnalyzePhoto = false;
  await loadData();
  showToast(`Saída registrada: ${item.name}.`);
}
window.registerExit = registerExit;

async function restoreExit(id) {
  const { error } = await client.rpc('restore_wheel_exit', { p_movement_id: id });
  if (error) return showToast(error.message, false);
  await loadData();
  showToast('Saída restaurada e estoque atualizado.');
}
window.restoreExit = restoreExit;

async function analyzeExitPhoto() {
  if (!exitPhoto || !currentSession) return;
  const button = $('#ai-analyze-btn');
  button.disabled = true;
  button.textContent = 'Analisando foto…';
  try {
    const { data: { session } } = await client.auth.getSession();
    currentSession = session;
    const response = await fetch('/api/identify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
      body: JSON.stringify({
        imageData: exitPhoto.dataUrl,
        filters: {
          query: $('#exit-search').value.trim(), brandId: $('#exit-brand').value,
          condition: $('#exit-condition').value, pcd: $('#exit-pcd').value,
          rim: $('#exit-rim').value, width: $('#exit-width').value, offset: $('#exit-offset').value
        }
      })
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'A análise por IA falhou.');
    aiMatches = result.matches || [];
    didAnalyzePhoto = true;
    renderExit();
    showToast(aiMatches.length ? `${aiMatches.length} sugestão(ões) encontradas. Confirme o modelo antes da baixa.` : result.message || 'Sem correspondência clara; use a busca manual.', Boolean(aiMatches.length));
  } catch (error) {
    showToast(error.message || 'Não consegui analisar a foto.', false);
  } finally {
    button.disabled = false;
    button.textContent = '✦ Analisar foto com IA';
  }
}

function exportHistory() {
  const rows = [
    ['Roda','Movimentação','Quantidade','Furação','Aro','Tala','Offset','Data','Estornada'],
    ...state.history.map(item => [item.name, item.undone ? 'Saída estornada' : item.type, item.qty, item.pcd, item.rim, item.width, item.offset, dateFmt(item.date), item.undone ? 'Sim' : 'Não'])
  ];
  const csv = '\ufeff' + rows.map(row => row.map(value => `"${String(value ?? '').replaceAll('"', '""')}"`).join(';')).join('\n');
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  link.download = 'historico-rodacerta.csv';
  link.click();
  URL.revokeObjectURL(link.href);
}
window.exportHistory = exportHistory;

async function openManager(session) {
  currentSession = session;
  await loadData();
  document.body.classList.add('authenticated');
  $('#login-gate').classList.add('hidden');
}

$('#login-form').addEventListener('submit', async event => {
  event.preventDefault();
  $('#login-error').textContent = '';
  const button = $('#login-button');
  button.disabled = true;
  try {
    client = client || await window.RodaCerta.connect();
    const { data, error } = await client.auth.signInWithPassword({ email: $('#login-email').value.trim(), password: $('#login-password').value });
    if (error) throw error;
    await openManager(data.session);
  } catch (error) {
    $('#login-error').textContent = error.message || 'Não consegui entrar. Confira suas credenciais.';
  } finally {
    button.disabled = false;
  }
});

$('#logout-btn').addEventListener('click', async () => {
  if (client) await client.auth.signOut();
  currentSession = null;
  state.items = [];
  state.batches = [];
  state.brands = [];
  state.history = [];
  document.body.classList.remove('authenticated');
  $('#login-gate').classList.remove('hidden');
});

$('#entry-photo').addEventListener('change', event => setPhoto(event.target, $('#entry-preview'), $('#entry-upload-copy'), 'entry'));
$('#exit-photo').addEventListener('change', event => setPhoto(event.target, $('#exit-preview'), $('#exit-upload-copy'), 'exit'));
$('#entry-form').addEventListener('submit', registerEntry);
$('#entry-form').addEventListener('reset', () => window.setTimeout(() => {
  entryPhoto = null;
  $('#entry-preview').hidden = true;
  $('#entry-upload-copy').hidden = false;
  for (const field of [...Object.keys(SPEC_PRESETS),'pcd2']) {
    $(`#entry-${field}-custom`).hidden = true;
    $(`#entry-${field}-custom`).required = false;
  }
  $('#entry-date').value = localDateInput();
  $('#entry-existing').value = '';
  setEntryMode();
}, 0));

for (const field of Object.keys(SPEC_PRESETS)) {
  $(`#entry-${field}`).addEventListener('change', event => {
    const custom = $(`#entry-${field}-custom`);
    const show = event.target.value === '__other';
    custom.hidden = !show;
    custom.required = show;
    if (!show) custom.value = '';
  });
}

$('#entry-pcd2').addEventListener('change', event => {
  const custom=$('#entry-pcd2-custom');
  const show=event.target.value==='__other';
  custom.hidden=!show; custom.required=show;
  if(!show) custom.value='';
});
$('#entry-existing').addEventListener('change',setEntryMode);
$('#create-brand').addEventListener('click',createBrand);
['entry-cost','entry-price','entry-discount'].forEach(id=>$(`#${id}`).addEventListener('input',updateEntryMargin));
$('#entry-date').value=localDateInput();
$('#edit-form').addEventListener('submit',saveWheelEdit);
['edit-cost','edit-price','edit-discount'].forEach(id=>$(`#${id}`).addEventListener('input',updateEditMargin));
$('#edit-close').addEventListener('click',()=>$('#edit-modal').classList.remove('open'));
$('#edit-cancel').addEventListener('click',()=>$('#edit-modal').classList.remove('open'));
$('#edit-modal').addEventListener('click',event=>{if(event.target.id==='edit-modal') $('#edit-modal').classList.remove('open');});
$('#edit-photo').addEventListener('change',async event=>{
  const file=event.target.files?.[0]; if(!file)return;
  try{const image=await compressImage(file);$('#edit-preview').src=image.dataUrl;$('#edit-preview').hidden=false;$('#edit-upload-copy').hidden=true;}
  catch(error){showToast(error.message,false);}
});
$('#cost-date').value=localDateInput();

$$('.nav-btn').forEach(button => button.addEventListener('click', () => showView(button.dataset.view)));
['catalog-search','filter-brand','filter-condition','filter-pcd','filter-rim','filter-width','filter-offset'].forEach(id => $(`#${id}`).addEventListener(id.startsWith('filter') ? 'change' : 'input', renderCatalog));
$('#clear-filters').addEventListener('click', () => {
  $('#catalog-search').value = '';
  ['filter-brand','filter-condition','filter-pcd','filter-rim','filter-width','filter-offset'].forEach(id => { $(`#${id}`).value = ''; });
  renderCatalog();
});
$('#stock-search').addEventListener('input', renderStock);
$('#stock-status').addEventListener('change', renderStock);
$('#exit-search').addEventListener('input', renderExit);
['exit-brand','exit-condition','exit-pcd','exit-rim','exit-width','exit-offset'].forEach(id=>$(`#${id}`).addEventListener('change',renderExit));
$('#ai-analyze-btn').addEventListener('click', analyzeExitPhoto);
$('#history-search').addEventListener('input', renderHistory);
$$('.history-tab').forEach(button => button.addEventListener('click', () => {
  $$('.history-tab').forEach(tab => tab.classList.remove('active'));
  button.classList.add('active');
  historyFilter = button.dataset.filter;
  renderHistory();
}));
$('#cost-period').addEventListener('change',renderCosts);
$('#cost-date').addEventListener('change',renderCosts);

(async function initialize() {
  try {
    client = await window.RodaCerta.connect();
    if (!window.RodaCerta.aiEnabled) {
      $('#ai-analyze-btn').disabled = true;
      $('#ai-analyze-btn').textContent = 'IA aguardando chave da API';
    }
    const { data: { session } } = await client.auth.getSession();
    if (session) await openManager(session);
  } catch (error) {
    $('#login-error').textContent = 'A gestão será liberada quando a hospedagem estiver configurada.';
  }
})();
