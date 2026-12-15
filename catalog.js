const $ = id => document.getElementById(id);
const fields = ['pcd','rim','width'];
let client;
let wheels = [];
let visibleWheels = [];

function escapeHtml(value) { return window.RodaCerta.escape(value); }

function wheelSvg(style = 0) {
  const sets = [
    ['#26313d','#bdc6ce',10], ['#242a33','#b3bdc7',8], ['#202934','#d2d6db',10],
    ['#1f2730','#d7dbe0',12], ['#252d36','#bbc3cd',6], ['#222a35','#c4cbd3',7]
  ];
  const [dark, metal, spokes] = sets[style % sets.length];
  let paths = '';
  for (let index = 0; index < spokes; index++) {
    const angle = Math.PI * 2 * index / spokes - Math.PI / 2;
    const a = angle + 0.13, b = angle - 0.13;
    paths += `<path d="M ${70+Math.cos(angle)*23} ${70+Math.sin(angle)*23} L ${70+Math.cos(a)*53} ${70+Math.sin(a)*53} L ${70+Math.cos(b)*53} ${70+Math.sin(b)*53} Z" fill="${metal}"/>`;
  }
  return `<svg viewBox="0 0 140 140"><circle cx="70" cy="70" r="63" fill="${dark}"/><circle cx="70" cy="70" r="56" fill="#141b23" stroke="#687482" stroke-width="2"/><circle cx="70" cy="70" r="47" fill="${dark}" stroke="#d1d6da" stroke-width="1.5"/>${paths}<circle cx="70" cy="70" r="22" fill="#161e28" stroke="${metal}" stroke-width="2"/><circle cx="70" cy="70" r="12" fill="${metal}"/><circle cx="70" cy="70" r="6" fill="#65717e"/></svg>`;
}

function price(value) {
  return Number(value) >= 0 && value !== null && value !== undefined
    ? Number(value).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
    : 'Preço sob consulta';
}
function conditionName(value) { return value === 'new' ? 'Nova' : value === 'used' ? 'Usada' : 'Condição não informada'; }
function effectivePrice(wheel) { return Number(wheel.discount_price || wheel.sale_price || 0); }
function wheelPhoto(wheel) { return wheel.photo ? `<img src="${wheel.photo}" alt="Foto da roda ${escapeHtml(wheel.name)}">` : wheelSvg(wheel.style || 0); }

function addOptions(select, label, values, prefix = '') {
  const previous = select.value;
  const unique = [...new Set(values.map(value => String(value || '')).filter(Boolean))]
    .sort((a,b) => a.localeCompare(b, undefined, {numeric:true}));
  select.innerHTML = `<option value="">${label}</option>` + unique.map(value =>
    `<option value="${escapeHtml(value)}">${prefix}${escapeHtml(value)}</option>`).join('');
  if (unique.includes(previous)) select.value = previous;
}

function fillOptions() {
  addOptions($('brand'), 'Todas as marcas', wheels.map(wheel => wheel.brand));
  addOptions($('pcd'), 'Todas as furações', wheels.flatMap(wheel => [wheel.pcd,wheel.pcd2]));
  addOptions($('rim'), 'Todos os aros', wheels.map(wheel => wheel.rim), 'Aro ');
  addOptions($('width'), 'Todas as talas', wheels.map(wheel => wheel.width), 'Tala ');
  const prices = wheels.map(effectivePrice);
  const minimum = prices.length ? Math.floor(Math.min(...prices)) : 0;
  const maximum = prices.length ? Math.ceil(Math.max(...prices)) : 0;
  const minControl = $('price-min'), maxControl = $('price-max');
  const ready = minControl.dataset.ready === '1';
  minControl.min = maxControl.min = String(minimum);
  minControl.max = maxControl.max = String(maximum);
  if (!ready) {
    minControl.value = String(minimum);
    maxControl.value = String(maximum);
    minControl.dataset.ready = '1';
  } else {
    minControl.value = String(Math.max(minimum, Math.min(maximum, Number(minControl.value))));
    maxControl.value = String(Math.max(Number(minControl.value), Math.min(maximum, Number(maxControl.value))));
  }
  $('price-min-label').textContent = price(minControl.value);
  $('price-max-label').textContent = price(maxControl.value);
}

function render() {
  const selected = Object.fromEntries(fields.map(field => [field, $(field).value]));
  const brand = $('brand').value;
  const condition = $('condition').value;
  const minimum = Number($('price-min').value || 0);
  const maximum = Number($('price-max').value || Infinity);
  visibleWheels = wheels.filter(wheel => (!brand || wheel.brand === brand) && (!condition || wheel.condition === condition) &&
    fields.every(field => !selected[field] || (field === 'pcd'
      ? [wheel.pcd, wheel.pcd2].filter(Boolean).includes(selected[field])
      : String(wheel[field]) === selected[field])) &&
    effectivePrice(wheel) >= minimum && effectivePrice(wheel) <= maximum);
  if ($('price-sort').value === 'asc') visibleWheels.sort((a,b) => effectivePrice(a)-effectivePrice(b));
  if ($('price-sort').value === 'desc') visibleWheels.sort((a,b) => effectivePrice(b)-effectivePrice(a));
  $('count').textContent = `${visibleWheels.length} ${visibleWheels.length === 1 ? 'resultado' : 'resultados'}`;
  $('products').innerHTML = visibleWheels.length ? visibleWheels.map((wheel, index) => `
    <article class="card" data-item-index="${index}" tabindex="0" role="button" aria-label="Ampliar foto de ${escapeHtml(wheel.name)}">
      <div class="wheel">${wheelPhoto(wheel)}<span class="available">Disponível</span>${wheel.discount_price ? '<span class="discount-badge">OFERTA</span>' : ''}</div>
      <div class="details"><h3>${escapeHtml(wheel.name)}</h3>
        <div class="specs"><span>Marca:</span> ${escapeHtml(wheel.brand || '—')}<br><span>Condição:</span> ${conditionName(wheel.condition)}<br><span>Furação:</span> ${escapeHtml([wheel.pcd,wheel.pcd2].filter(Boolean).join(' / '))}<br><span>Aro:</span> ${escapeHtml(wheel.rim)} &nbsp; <span>Tala:</span> ${escapeHtml(wheel.width)}</div>
        <span class="price">${wheel.discount_price ? `<span class="price-old">${price(wheel.sale_price)}</span><span class="price-sale">${price(wheel.discount_price)}</span>` : price(wheel.sale_price)}</span>
      </div>
      <div class="card-actions"><button class="wheel-contact" type="button" data-contact-index="${index}">Entrar em contato pelo WhatsApp</button></div>
    </article>`).join('') : '<div class="empty"><strong>Nenhuma roda encontrada</strong>Tente remover um filtro ou escolher outras medidas.</div>';
}

function wheelMessage(wheel) {
  const sale = wheel.discount_price || wheel.sale_price;
  return `Olá! Tenho interesse nesta roda:\n${wheel.name}${wheel.brand ? ` — ${wheel.brand}` : ''}\nCondição: ${conditionName(wheel.condition)}\nFuração: ${[wheel.pcd,wheel.pcd2].filter(Boolean).join(' / ')}\nAro ${wheel.rim} · Tala ${wheel.width} · Offset ET ${wheel.offset}${wheel.weight_kg ? `\nPeso: ${wheel.weight_kg} kg` : ''}\nPreço: ${price(sale)}${wheel.photo ? `\nFoto: ${wheel.photo}` : ''}`;
}

async function contactWheel(wheel) {
  if (!wheel) return;
  const message = wheelMessage(wheel);
  if (wheel.photo && navigator.share && navigator.canShare) {
    try {
      const response = await fetch(wheel.photo);
      const blob = await response.blob();
      const file = new File([blob], `${wheel.name.replace(/[^\w-]+/g,'-')}.jpg`, {type: blob.type || 'image/jpeg'});
      const shareData = {title:`Roda ${wheel.name}`, text:message, files:[file]};
      if (navigator.canShare(shareData)) { await navigator.share(shareData); return; }
    } catch (error) { if (error.name === 'AbortError') return; }
  }
  window.open(window.RodaCerta.whatsappUrl(message), '_blank', 'noopener,noreferrer');
}

function openImage(index) {
  const wheel = visibleWheels[index];
  if (!wheel) return;
  $('lightbox-media').innerHTML = wheelPhoto(wheel);
  $('lightbox-media').querySelector('img')?.setAttribute('alt', `Foto ampliada da roda ${wheel.name}`);
  $('lightbox-title').textContent = wheel.name;
  $('lightbox-specs').textContent = `Marca ${wheel.brand || '—'} · ${conditionName(wheel.condition)} · Furação ${[wheel.pcd,wheel.pcd2].filter(Boolean).join(' / ')} · Aro ${wheel.rim} · Tala ${wheel.width} · Offset ET ${wheel.offset}`;
  $('lightbox-extra').textContent = wheel.weight_kg ? `Peso: ${Number(wheel.weight_kg).toLocaleString('pt-BR')} kg` : '';
  $('lightbox-price').innerHTML = wheel.discount_price ? `<span class="price-old">${price(wheel.sale_price)}</span><span class="price-sale">${price(wheel.discount_price)}</span>` : price(wheel.sale_price);
  $('lightbox-actions').innerHTML = '<button class="wheel-contact" type="button" id="lightbox-contact">Entrar em contato pelo WhatsApp</button>';
  $('lightbox-contact').addEventListener('click', () => contactWheel(wheel));
  $('lightbox').classList.add('open');
  document.body.style.overflow = 'hidden';
  $('lightbox-close').focus();
}

function closeImage() {
  $('lightbox').classList.remove('open');
  document.body.style.overflow = '';
}

function setSocialLinks() {
  const links = window.RodaCerta.socialLinks || {};
  const instagram = $('social-instagram'), youtube = $('social-youtube');
  instagram.hidden = !links.instagram;
  youtube.hidden = !links.youtube;
  if (links.instagram) instagram.href = links.instagram;
  if (links.youtube) youtube.href = links.youtube;
  $('social-whatsapp').href = window.RodaCerta.whatsappUrl('Olá! Gostaria de saber mais sobre as rodas disponíveis.');
}

async function loadCatalog() {
  try {
    if (!client) client = await window.RodaCerta.connect();
    const { data, error } = await client.rpc('get_public_catalog');
    if (error) throw error;
    wheels = (data || []).map(wheel => ({ ...wheel, photo: window.RodaCerta.publicPhoto(client, wheel.photo_path) }));
    fillOptions();
    setSocialLinks();
    render();
  } catch (error) {
    console.error('Catalog load failed:', error.message);
    $('products').innerHTML = '<div class="empty"><strong>Catálogo indisponível no momento</strong>Volte em alguns instantes ou fale com a loja.</div>';
    $('count').textContent = '—';
  }
}

fields.forEach(field => $(field).addEventListener('change', render));
['brand','condition','price-sort'].forEach(field => $(field).addEventListener('change', render));
['price-min','price-max'].forEach(id => $(id).addEventListener('input', () => {
  if (Number($('price-min').value) > Number($('price-max').value)) {
    if (id === 'price-min') $('price-max').value = $('price-min').value;
    else $('price-min').value = $('price-max').value;
  }
  $('price-min-label').textContent = price($('price-min').value);
  $('price-max-label').textContent = price($('price-max').value);
  render();
}));
$('menu-btn').addEventListener('click', () => $('menu-panel').classList.toggle('open'));
$('products').addEventListener('click', event => {
  const contact = event.target.closest('[data-contact-index]');
  if (contact) { event.stopPropagation(); contactWheel(visibleWheels[Number(contact.dataset.contactIndex)]); return; }
  const card = event.target.closest('[data-item-index]');
  if (card) openImage(Number(card.dataset.itemIndex));
});
$('products').addEventListener('keydown', event => {
  const card = event.target.closest('[data-item-index]');
  if (card && (event.key === 'Enter' || event.key === ' ')) {
    event.preventDefault();
    openImage(Number(card.dataset.itemIndex));
  }
});
$('lightbox-close').addEventListener('click', closeImage);
$('lightbox').addEventListener('click', event => { if (event.target.id === 'lightbox') closeImage(); });
document.addEventListener('keydown', event => { if (event.key === 'Escape') closeImage(); });
window.addEventListener('focus', loadCatalog);
window.setInterval(loadCatalog, 60000);
loadCatalog();
