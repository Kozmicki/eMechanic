const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const state = { clients: [], articles: [], users: [], user: null, records: new Map(), editRecord: null };
const money = (value) => new Intl.NumberFormat('hr-HR', { style: 'currency', currency: 'EUR' }).format(value);
const priceText = (value) => value == null ? '—' : money(value);
const serialText = (value) => Array.isArray(value) ? value.join(', ') : value;
const escapeHtml = (value = '') => String(value).replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[char]);
const dateText = (date) => date.split('-').reverse().join('.');
const detailedServices = {
  majorService: 'Veliki servis', minorService: 'Mali servis', oilAndFilters: 'Ulje i filteri',
  otherFilters: 'Ostali filteri', frontBrakes: 'Kočnice naprijed', rearBrakes: 'Kočnice nazad'
};
const vehicleServices = Object.values(detailedServices);
const ownerText = (owner) => state.user?.role === 'admin'
  ? `Korisnik: ${state.users.find((user) => user._id === owner)?.username || 'obrisani korisnik'}` : '';
const transferButton = (type, id, style = 'action') => state.user?.role === 'admin'
  ? `<button type="button" class="${style}" data-transfer-type="${type}" data-transfer-id="${id}">Promijeni vlasnika</button>` : '';
$('.footer-year').textContent = new Date().getFullYear();

async function api(path, options = {}) {
  const response = await fetch(`/api${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...options.headers }
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    if (response.status === 401) location.replace('/');
    throw new Error(body.message || `Pogreška poslužitelja (${response.status}).`);
  }
  return response.status === 204 ? null : response.json();
}

function notice(message, error = false) {
  const element = $('#notice');
  element.textContent = message;
  element.className = error ? 'error' : '';
  element.hidden = false;
  window.clearTimeout(notice.timer);
  notice.timer = window.setTimeout(() => { element.hidden = true; }, 6000);
}

function run(action, form) {
  return Promise.resolve().then(action).catch((error) => {
    const formError = form && $('.form-error', form);
    if (formError && form.closest('dialog').open) {
      formError.textContent = error.message;
      formError.hidden = false;
    } else {
      notice(error.message, true);
    }
  });
}

function showPage() {
  const id = location.hash.slice(1) || 'klijenti';
  const page = document.getElementById(id);
  const current = page && page.classList.contains('page') && (id !== 'administracija' || state.user?.role === 'admin') ? id : 'klijenti';
  $$('.page').forEach((section) => { section.hidden = section.id !== current; });
  $$('nav a').forEach((link) => link.classList.toggle('active', link.dataset.page === current));
}

function clientRows(clients) {
  return clients.map((client) => `<tr>
    <td><button type="button" class="detail-link" data-view-client="${client._id}">${escapeHtml(client.firstName)} ${escapeHtml(client.lastName)}</button>${ownerText(client.owner) ? `<small>${escapeHtml(ownerText(client.owner))}</small>` : ''}${client.note ? `<small class="article-note">${escapeHtml(client.note)}</small>` : ''}</td><td>${escapeHtml(client.company || '—')}</td>
    <td>${escapeHtml(client.phone)}</td><td>${escapeHtml(client.address)}</td>
    <td>${(client.vehicles || []).map((vehicle) => `${escapeHtml(vehicle.name)} <small>${escapeHtml([
      vehicle.registration, vehicle.vin ? `VIN: ${vehicle.vin}` : null,
      vehicle.powerKw != null ? `${vehicle.powerKw} kW` : null, vehicle.engineCc != null ? `${vehicle.engineCc} cm³` : null,
      vehicle.productionYear != null ? `Godina: ${vehicle.productionYear}` : null
    ].filter((value) => value != null).join(' · '))}</small>`).join('<br>') || '—'}</td>
    <td><div class="actions"><button class="action" data-view-client="${client._id}">Detalji</button><button class="action" data-edit-client="${client._id}">Uredi</button>${transferButton('clients', client._id)}<button class="action delete" data-delete-client="${client._id}">Obriši</button></div></td>
  </tr>`).join('') || '<tr><td class="empty" colspan="6">Nema klijenata za prikaz.</td></tr>';
}

function renderClients() {
  const query = $('#client-filter').value.trim().toLocaleLowerCase('hr');
  const clients = state.clients.filter((client) => [client.firstName, client.lastName, client.company, client.phone, client.address, client.note,
    ...(client.vehicles || []).flatMap((vehicle) => [vehicle.name, vehicle.registration, vehicle.vin, vehicle.powerKw, vehicle.engineCc, vehicle.productionYear,
      ...(vehicle.serviceTypes || []), vehicle.serviceDate, vehicle.serviceDate ? dateText(vehicle.serviceDate) : '',
      ...Object.keys(detailedServices).flatMap((field) => [vehicle[field]?.kilometers, vehicle[field]?.date, vehicle[field]?.date ? dateText(vehicle[field].date) : ''])])].join(' ').toLocaleLowerCase('hr').includes(query));
  $('#clients-list').innerHTML = clientRows(clients);
}

function articleRows(articles) {
  return articles.map((article) => `<tr class="${article.quantity === 0 ? 'out-of-stock' : ''}">
    <td><button type="button" class="detail-link" data-view-article="${article._id}">${escapeHtml(article.name)}</button>${ownerText(article.owner) ? `<small>${escapeHtml(ownerText(article.owner))}</small>` : ''}${article.note ? `<small class="article-note">${escapeHtml(article.note)}</small>` : ''}</td><td>${escapeHtml(serialText(article.serialNumber))}</td><td>${escapeHtml(serialText(article.oeNumbers || []) || '—')}</td>
    <td>${escapeHtml(article.manufacturer)}<small>${escapeHtml(article.model)}</small></td>
    <td>${article.quantity === 0 ? '<span class="stock-empty">0 · Nema na zalihi</span>' : article.quantity}</td><td>${priceText(article.price)}</td>
    <td><div class="actions"><button class="action" data-view-article="${article._id}">Detalji</button><button class="action" data-edit-article="${article._id}">Uredi</button>${transferButton('articles', article._id)}<button class="action delete" data-delete-article="${article._id}">Obriši</button></div></td>
  </tr>`).join('') || '<tr><td class="empty" colspan="7">Nema artikala za prikaz.</td></tr>';
}

function renderArticles() {
  const query = $('#article-filter').value.trim().toLocaleLowerCase('hr');
  const articles = state.articles.filter((article) => [article.name, article.serialNumber, article.oeNumbers, article.manufacturer, article.model, article.note,
    article.quantity, article.price, article.price == null ? '' : priceText(article.price)].join(' ').toLocaleLowerCase('hr').includes(query));
  $('#articles-list').innerHTML = articleRows(articles);
}

function updateSelects() {
  const clientSelect = $('#record-client');
  const clientValue = clientSelect.value;
  clientSelect.innerHTML = '<option value="">Odaberite klijenta</option>' + state.clients.map((client) =>
    `<option value="${client._id}">${escapeHtml(`${client.firstName} ${client.lastName}${client.company ? ` · ${client.company}` : ''}${ownerText(client.owner) ? ` · ${ownerText(client.owner)}` : ''}`)}</option>`).join('');
  clientSelect.value = clientValue;
  const selectedClient = state.clients.find((client) => client._id === clientSelect.value);
  $$('.item-article').forEach((select) => {
    const value = select.value;
    select.innerHTML = '<option value="">Odaberite artikal</option>' + state.articles.filter((article) => !selectedClient || article.owner === selectedClient.owner).map((article) =>
      `<option value="${article._id}" ${article.quantity + previouslyUsed(article._id) === 0 ? 'disabled' : ''}>${escapeHtml(`${article.name} · ${article.manufacturer} ${article.model} · ${serialText(article.serialNumber)}${ownerText(article.owner) ? ` · ${ownerText(article.owner)}` : ''} (${article.quantity + previouslyUsed(article._id)} dostupno)`)}</option>`).join('');
    select.value = value;
  });
  updateItemLimits();
}

function previouslyUsed(id) {
  const record = state.editRecord;
  return record?.stockApplied ? record.items.filter((item) => item.articleId === id)
    .reduce((sum, item) => sum + item.quantity, 0) : 0;
}

function updateItemLimits() {
  const rows = $$('.item-row');
  for (const row of rows) {
    const select = $('.item-article', row);
    const input = $('.item-quantity', row);
    const article = state.articles.find((item) => item._id === select.value);
    const used = rows.filter((other) => other !== row && $('.item-article', other).value === select.value)
      .reduce((sum, other) => sum + (Number($('.item-quantity', other).value) || 0), 0);
    const available = article ? Math.max(0, article.quantity + previouslyUsed(article._id) - used) : null;
    if (available === null) input.removeAttribute('max');
    else input.max = available;
    input.setCustomValidity(available !== null && Number(input.value) > available
      ? `Preostala dostupna količina je ${available}.` : '');
    $('.availability', row).textContent = article ? `Preostalo za ovu stavku: ${available}` : '';
  }
}

async function refresh() {
  [state.clients, state.articles] = await Promise.all([api('/clients'), api('/articles')]);
  renderClients();
  renderArticles();
  updateSelects();
}

function openForm(kind, id) {
  const form = $(`#${kind}-form`);
  const collection = kind === 'client' ? state.clients : state.articles;
  const entry = collection.find((item) => item._id === id);
  form.reset();
  $('.form-error', form).hidden = true;
  form.elements.id.value = id || '';
  const ownerChoice = $('.owner-choice', form);
  const ownerSelect = form.elements.owner;
  ownerChoice.hidden = state.user.role !== 'admin' || Boolean(entry);
  ownerSelect.disabled = ownerChoice.hidden;
  if (!ownerSelect.disabled) {
    ownerSelect.innerHTML = state.users.map((user) => `<option value="${escapeHtml(user._id)}">${escapeHtml(user.username)}</option>`).join('');
    ownerSelect.value = state.user._id;
  }
  if (entry) {
    Object.keys(entry).forEach((key) => {
      if (form.elements[key]) form.elements[key].value = entry[key];
    });
  }
  if (kind === 'client') {
    $('#client-vehicles').replaceChildren();
    (entry?.vehicles || []).forEach(addVehicle);
  } else if (entry) {
    form.elements.serialNumber.value = serialText(entry.serialNumber);
    form.elements.oeNumbers.value = serialText(entry.oeNumbers || []);
  }
  $(`#${kind}-title`).textContent = kind === 'client' ? (entry ? 'Uredi klijenta' : 'Novi klijent') : (entry ? 'Uredi artikal' : 'Novi artikal');
  $(`#${kind}-dialog`).showModal();
}

async function saveForm(form, kind) {
  const data = Object.fromEntries(new FormData(form));
  const id = data.id;
  delete data.id;
  if (kind === 'article') {
    data.quantity = Number(data.quantity);
    data.price = data.price === '' ? null : Number(data.price);
    if (id) data.__v = Number(data.__v);
    else delete data.__v;
  } else {
    data.vehicles = $$('.vehicle-row', form).map((row) => ({
      name: $('.vehicle-name', row).value,
      registration: $('.vehicle-registration', row).value,
      vin: $('.vehicle-vin', row).value,
      powerKw: $('.vehicle-power', row).value === '' ? null : Number($('.vehicle-power', row).value),
      engineCc: $('.vehicle-cc', row).value === '' ? null : Number($('.vehicle-cc', row).value),
      productionYear: $('.vehicle-year', row).value === '' ? null : Number($('.vehicle-year', row).value),
      serviceTypes: $$('.vehicle-service:checked', row).map((checkbox) => checkbox.value),
      serviceDate: row.dataset.legacyServiceDate || '',
      ...Object.fromEntries(Object.keys(detailedServices).map((field) => {
        const group = $(`[data-service-detail="${field}"]`, row);
        const kilometers = $('.service-kilometers', group).value;
        return [field, group.hidden ? null : { kilometers: kilometers === '' ? null : Number(kilometers), date: $('.service-date', group).value }];
      }))
    }));
  }
  await api(`/${kind}s${id ? `/${id}` : ''}`, { method: id ? 'PUT' : 'POST', body: JSON.stringify(data) });
  $(`#${kind}-dialog`).close();
  await refresh();
  refreshSearchResults();
  notice(kind === 'client' ? 'Klijent je spremljen.' : 'Artikal je spremljen.');
}

function addVehicle(vehicle = {}) {
  if ($$('.vehicle-row').length >= 100) {
    const formError = $('#client-form .form-error');
    formError.textContent = 'Možete dodati najviše 100 vozila.';
    formError.hidden = false;
    return;
  }
  const row = document.createElement('div');
  row.className = 'vehicle-row';
  row.innerHTML = `<label>Naziv vozila <span>*</span><input class="vehicle-name" required maxlength="150"></label><label>Registracija <span>*</span><input class="vehicle-registration" required maxlength="40"></label><label>VIN broj <span>*</span><input class="vehicle-vin" required maxlength="100"></label><label>Snaga (kW) <span>*</span><input class="vehicle-power" type="number" min="0" step="any" required></label><label>Obujam (cm³) <span>*</span><input class="vehicle-cc" type="number" min="0" step="1" required></label><label>Godina proizvodnje <span>*</span><input class="vehicle-year" type="number" min="1" max="9999" step="1" required></label><button class="remove-vehicle remove-item" type="button" aria-label="Ukloni vozilo">×</button>
    <fieldset class="vehicle-services"><legend>Servisi i radovi</legend><div class="service-options">${vehicleServices.map((service) => `<label><input type="checkbox" class="vehicle-service" value="${escapeHtml(service)}">${escapeHtml(service)}</label>`).join('')}</div>
    ${Object.entries(detailedServices).map(([field, label]) => `<div class="service-detail form-grid" data-service-detail="${field}" hidden><label>${label} - kilometri <span>*</span><input class="service-kilometers" type="number" min="0" max="9007199254740991" step="1"></label><label>${label} - datum <span>*</span><input class="service-date" type="date"></label></div>`).join('')}</fieldset>`;
  $('.vehicle-name', row).value = vehicle.name || '';
  $('.vehicle-registration', row).value = vehicle.registration || '';
  $('.vehicle-vin', row).value = vehicle.vin || '';
  $('.vehicle-power', row).value = vehicle.powerKw ?? '';
  $('.vehicle-cc', row).value = vehicle.engineCc ?? '';
  $('.vehicle-year', row).value = vehicle.productionYear ?? '';
  $$('.vehicle-service', row).forEach((checkbox) => { checkbox.checked = (vehicle.serviceTypes || []).includes(checkbox.value); });
  row.dataset.legacyServiceDate = vehicle.serviceDate || '';
  for (const [field, type] of Object.entries(detailedServices)) {
    const group = $(`[data-service-detail="${field}"]`, row);
    $('.service-kilometers', group).value = vehicle[field]?.kilometers ?? '';
    $('.service-date', group).value = vehicle[field]?.date || ((vehicle.serviceTypes || []).includes(type) ? vehicle.serviceDate || '' : '');
  }
  const updateServices = () => {
    const selected = $$('.vehicle-service:checked', row).map((checkbox) => checkbox.value);
    for (const [field, type] of Object.entries(detailedServices)) {
      const group = $(`[data-service-detail="${field}"]`, row);
      group.hidden = !selected.includes(type);
      $$('input', group).forEach((input) => {
        input.disabled = group.hidden;
        input.required = !group.hidden;
        if (group.hidden) input.value = '';
      });
    }
  };
  updateServices();
  row.addEventListener('change', (event) => {
    if (event.target.classList.contains('vehicle-service')) updateServices();
  });
  $('#client-vehicles').append(row);
}

function addItem() {
  const row = document.createElement('div');
  row.className = 'item-row';
  row.innerHTML = '<label>Artikal <span>*</span><select class="item-article" required></select><small class="availability"></small></label><label>Količina <span>*</span><input class="item-quantity" type="number" min="1" step="1" value="1" required></label><button class="remove-item" type="button" aria-label="Ukloni stavku">×</button>';
  $('#record-items').append(row);
  updateSelects();
}

function detailField(label, value) {
  return `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value == null || value === '' ? '—' : value)}</dd></div>`;
}

function clientDetails(entry, showOwner) {
  return `<dl class="detail-grid">
      ${detailField('Ime i prezime', [entry.firstName, entry.lastName].filter(Boolean).join(' '))}
      ${detailField('Tvrtka', entry.company)}${detailField('Telefon', entry.phone)}${detailField('Adresa', entry.address)}
      ${showOwner && state.user.role === 'admin' ? detailField('Vlasnik', ownerText(entry.owner).replace('Korisnik: ', '')) : ''}
      ${detailField('Napomena', entry.note)}</dl>
      <h3 class="detail-section-title">Vozila</h3>${(entry.vehicles || []).map((vehicle) => `<section class="detail-vehicle">
        <h3>${escapeHtml(vehicle.name)}</h3><dl class="detail-grid">
        ${detailField('Registracija', vehicle.registration)}${detailField('VIN', vehicle.vin)}
        ${detailField('Snaga', vehicle.powerKw == null ? null : `${vehicle.powerKw} kW`)}
        ${detailField('Obujam motora', vehicle.engineCc == null ? null : `${vehicle.engineCc} cm³`)}
        ${detailField('Godina proizvodnje', vehicle.productionYear)}
        ${detailField('Servisi i radovi', (vehicle.serviceTypes || []).join(', '))}
        ${vehicle.serviceDate ? detailField('Ranije spremljeni zajednički datum', dateText(vehicle.serviceDate)) : ''}
        ${Object.entries(detailedServices).filter(([field]) => vehicle[field]).map(([field, label]) =>
          `${detailField(`${label} - kilometri`, vehicle[field].kilometers)}${detailField(`${label} - datum`, vehicle[field].date ? dateText(vehicle[field].date) : '')}`).join('')}</dl></section>`).join('') || '<p class="detail-empty">Nema vozila.</p>'}`;
}

function articleDetails(entry, snapshot = false) {
  return `<dl class="detail-grid">
      ${detailField('Naziv', entry.name)}${detailField('Serijski brojevi', serialText(entry.serialNumber))}
      ${detailField('OE brojevi', serialText(entry.oeNumbers || []))}${detailField('Proizvođač', entry.manufacturer)}
      ${detailField('Model', entry.model)}${detailField(snapshot ? 'Količina na ispisu' : 'Količina', entry.quantity)}
      ${detailField('Cijena', priceText(entry.price))}${!snapshot && state.user.role === 'admin' ? detailField('Vlasnik', ownerText(entry.owner).replace('Korisnik: ', '')) : ''}
      ${detailField('Napomena', entry.note)}</dl>`;
}

function showEntityDetails(kind, id) {
  const entry = (kind === 'client' ? state.clients : state.articles).find((item) => item._id === id);
  if (!entry) return notice('Podaci nisu pronađeni. Ponovno učitajte stranicu.', true);
  const edit = $('#entity-detail-edit');
  delete edit.dataset.editClient;
  delete edit.dataset.editArticle;
  edit.dataset[kind === 'client' ? 'editClient' : 'editArticle'] = id;
  edit.hidden = false;
  $('#entity-detail-current-client').hidden = true;
  $('#entity-detail-current-article').hidden = true;
  $('#entity-detail-title').textContent = kind === 'client' ? 'Detalji klijenta' : 'Detalji artikla';
  if (kind === 'client') {
    $('#entity-detail').innerHTML = clientDetails(entry, true);
  } else {
    $('#entity-detail').innerHTML = articleDetails(entry);
  }
  $('#entity-detail-dialog').showModal();
}

function showRecordClient(id) {
  const record = state.records.get(id);
  if (!record) return notice('Ispis nije pronađen. Ponovno pretražite ispise.', true);
  $('#entity-detail-title').textContent = 'Klijent u trenutku ispisa';
  $('#entity-detail').innerHTML = clientDetails(record.client, false);
  $('#entity-detail-edit').hidden = true;
  $('#entity-detail-current-article').hidden = true;
  const current = $('#entity-detail-current-client');
  current.hidden = !state.clients.some((client) => client._id === record.clientId);
  current.dataset.clientId = record.clientId || '';
  $('#entity-detail-dialog').showModal();
}

function currentRecordArticle(item, owner) {
  return state.articles.find((entry) => entry._id === item.articleId && entry.owner === owner);
}

function showRecordArticle(id, index) {
  const record = state.records.get(id);
  const item = record?.items[index];
  if (!item) return notice('Artikal na ispisu nije pronađen. Ponovno pretražite ispise.', true);
  const article = currentRecordArticle(item, record.owner);
  $('#entity-detail-title').textContent = 'Artikal na ispisu';
  $('#entity-detail').innerHTML = articleDetails({ ...item, oeNumbers: article ? article.oeNumbers : item.oeNumbers }, true) +
    (article ? '<p class="detail-empty">OE brojevi preuzeti su iz trenutačnih podataka artikla.</p>' : '');
  $('#entity-detail-edit').hidden = true;
  $('#entity-detail-current-client').hidden = true;
  const current = $('#entity-detail-current-article');
  current.hidden = !article;
  current.dataset.recordId = id;
  current.dataset.itemIndex = index;
  $('#entity-detail-dialog').showModal();
}

function recordArticleDetails(item, record, index) {
  const article = currentRecordArticle(item, record.owner);
  const oeNumbers = serialText((article ? article.oeNumbers : item.oeNumbers) || []) || '—';
  return `<button type="button" class="detail-link no-print" data-record-article="${record._id}" data-item-index="${index}">${escapeHtml(item.name)}</button><strong class="print-only">${escapeHtml(item.name)}</strong><small>${escapeHtml(item.manufacturer)} · ${escapeHtml(item.model)}</small>
    <small>Serijski brojevi: ${escapeHtml(serialText(item.serialNumber) || '—')}</small>
    <small>OE brojevi: ${escapeHtml(oeNumbers)}</small>
    <small class="article-note">Napomena artikla: ${escapeHtml(item.note || '—')}</small>`;
}

function showRecord(record) {
  state.records.set(record._id, record);
  $('#record-alert').hidden = true;
  const missingPrice = record.items.some((item) => item.price == null);
  const total = missingPrice ? '— (nedostaje cijena)' : money(record.items.reduce((sum, item) => sum + item.price * item.quantity, 0));
  const client = record.client;
  $('#record-detail').innerHTML = `<div class="document-head"><div><h2>eMechanic</h2><span>Evidencijski ispis</span></div><strong>${dateText(record.date)}</strong></div>
    <div class="document-meta"><div><strong>Klijent</strong><br><button type="button" class="detail-link no-print" data-record-client="${record._id}">${escapeHtml(client.firstName)} ${escapeHtml(client.lastName)}</button><span class="print-only">${escapeHtml(client.firstName)} ${escapeHtml(client.lastName)}</span>${client.company ? `<br>${escapeHtml(client.company)}` : ''}<br>${escapeHtml(client.address)}<br>${escapeHtml(client.phone)}</div><div><strong>Broj evidencije</strong><br>${escapeHtml(record._id)}<br><strong>Datum</strong><br>${dateText(record.date)}</div></div>
    <div class="table-wrap"><table class="document-table"><thead><tr><th>Artikal i podaci</th><th>Količina</th><th>Cijena</th><th>Ukupno</th></tr></thead><tbody>${record.items.map((item, index) =>
      `<tr><td>${recordArticleDetails(item, record, index)}</td><td>${item.quantity}</td><td>${priceText(item.price)}</td><td>${item.price == null ? '—' : money(item.quantity * item.price)}</td></tr>`).join('')}</tbody></table></div>
    <div class="total">Ukupno: ${total}</div>${record.note ? `<div class="document-note"><strong>Napomena:</strong><br>${escapeHtml(record.note)}</div>` : ''}
    <p class="document-disclaimer">Ovaj dokument služi za evidenciju i nije fiskalni račun.</p>`;
  $('#record-admin-actions').innerHTML = state.user?.role === 'admin'
    ? `<button type="button" class="button secondary" data-edit-record="${record._id}">Uredi</button> ${transferButton('records', record._id, 'button secondary')} <button type="button" class="button secondary" data-delete-record="${record._id}">Obriši</button>` : '';
  $('#record-dialog').showModal();
}

function renderResults(target, records, { showHeading = true } = {}) {
  records.forEach((record) => state.records.set(record._id, record));
  target.innerHTML = `${showHeading ? `<section class="search-group search-group-records" aria-labelledby="date-records-heading"><div class="search-group-heading"><h2 id="date-records-heading">Ispisi</h2><span class="search-count">Pronađeno: ${records.length}</span></div>` : ''}<div class="table-wrap"><table><thead><tr><th>Datum</th><th>Klijent</th><th>Artikli</th><th></th></tr></thead><tbody>${records.map((record) =>
    `<tr data-record-row="${record._id}"><td>${dateText(record.date)}</td><td><button type="button" class="detail-link" data-record-client="${record._id}">${escapeHtml(record.client.firstName)} ${escapeHtml(record.client.lastName)}</button>${ownerText(record.owner) ? `<small>${escapeHtml(ownerText(record.owner))}</small>` : ''}${record.client.company ? `<small>${escapeHtml(record.client.company)}</small>` : ''}</td><td>${record.items.map((item, index) => `<button type="button" class="detail-link" data-record-article="${record._id}" data-item-index="${index}">${escapeHtml(item.name)}</button> (${item.quantity})`).join(', ')}</td><td><div class="actions"><button class="action" data-view-record="${record._id}">Pregledaj →</button>${state.user?.role === 'admin' ? `<button class="action" data-edit-record="${record._id}">Uredi</button>${transferButton('records', record._id)}<button class="action delete" data-delete-record="${record._id}">Obriši</button>` : ''}</div></td></tr>`).join('') || '<tr><td class="empty" colspan="4">Nema ispisa za odabrane uvjete.</td></tr>'}</tbody></table></div>${showHeading ? '</section>' : ''}`;
}

function renderGlobalResults(result) {
  const target = $('#search-results');
  target.innerHTML = `<section class="search-group search-group-clients" aria-labelledby="search-clients-heading">
    <div class="search-group-heading"><h2 id="search-clients-heading">Klijenti</h2><span class="search-count">Pronađeno: ${result.clients.length}</span></div>
    <div class="table-wrap"><table><thead><tr><th>Ime i prezime</th><th>Tvrtka</th><th>Telefon</th><th>Adresa</th><th>Vozila</th><th></th></tr></thead><tbody>${clientRows(result.clients)}</tbody></table></div></section>
    <section class="search-group search-group-articles" aria-labelledby="search-articles-heading">
    <div class="search-group-heading"><h2 id="search-articles-heading">Artikli</h2><span class="search-count">Pronađeno: ${result.articles.length}</span></div>
    <div class="table-wrap"><table><thead><tr><th>Artikal</th><th>Serijski brojevi</th><th>OE brojevi</th><th>Proizvođač / model</th><th>Količina</th><th>Cijena</th><th></th></tr></thead><tbody>${articleRows(result.articles)}</tbody></table></div></section>
    <section class="search-group search-group-records" aria-labelledby="search-records-heading">
    <div class="search-group-heading"><h2 id="search-records-heading">Ispisi</h2><span class="search-count">Pronađeno: ${result.records.length}</span></div>
    <div id="search-record-results"></div></section>`;
  renderResults($('#search-record-results'), result.records, { showHeading: false });
}

async function openTransfer(type, id) {
  await refreshUsers();
  const group = await api(`/transfers/${type}/${id}`);
  const form = $('#transfer-form');
  form.reset();
  $('.form-error', form).hidden = true;
  form.dataset.type = type;
  form.dataset.id = id;
  form.dataset.fingerprint = group.fingerprint;
  const describe = (entries, label, name) => `<section><strong>${label}: ${entries.length}</strong><ul>${entries.map((entry) =>
    `<li>${escapeHtml(name(entry))} · ${escapeHtml(ownerText(entry.owner))}</li>`).join('')}</ul></section>`;
  $('#transfer-preview').innerHTML = describe(group.clients, 'Klijenti', (entry) => `${entry.firstName} ${entry.lastName}${entry.company ? ` · ${entry.company}` : ''}`) +
    describe(group.articles, 'Artikli', (entry) => entry.name) +
    describe(group.records, 'Ispisi', (entry) => `${entry.date || 'Bez datuma'} · ${entry.client?.firstName || ''} ${entry.client?.lastName || ''} · ${entry._id}`);
  form.elements.owner.innerHTML = '<option value="">Odaberite korisnika</option>' +
    state.users.map((user) => `<option value="${escapeHtml(user._id)}">${escapeHtml(user.username)}</option>`).join('');
  if ($('#record-dialog').open) $('#record-dialog').close();
  $('#transfer-dialog').showModal();
}

$('#transfer-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const button = $('button[type="submit"]', form);
  button.disabled = true;
  run(async () => {
    try {
      await api(`/transfers/${form.dataset.type}/${form.dataset.id}`, {
        method: 'POST', body: JSON.stringify({ owner: form.elements.owner.value, fingerprint: form.dataset.fingerprint })
      });
      $('#transfer-dialog').close();
      if (state.editRecord) resetRecordForm();
      const hadSearch = Boolean($('#search-results').children.length);
      const hadDates = Boolean($('#date-results').children.length);
      state.records.clear();
      $('#search-results').replaceChildren();
      $('#date-results').replaceChildren();
      try {
        await refresh();
        if (hadSearch) renderGlobalResults(await api(`/search?${new URLSearchParams(new FormData($('#search-form')))}`));
        if (hadDates) renderResults($('#date-results'), await api(`/records?${new URLSearchParams(new FormData($('#date-search-form')))}`));
        notice('Vlasnik povezanih podataka je promijenjen.');
      } catch (error) {
        notice(`Vlasnik je promijenjen, ali osvježavanje nije uspjelo. Ponovno učitajte stranicu. ${error.message}`, true);
      }
    } finally {
      button.disabled = false;
    }
  }, form);
});

function resetRecordForm() {
  state.editRecord = null;
  const form = $('#record-form');
  form.reset();
  $('#record-items').replaceChildren();
  addItem();
  form.elements.date.value = localDate();
  $('#record-title').textContent = 'Novi ispis';
  $('#record-submit').textContent = 'Izradi ispis →';
  $('#cancel-record-edit').hidden = true;
  $('#edit-warning').hidden = true;
}

async function editRecord(record) {
  await refresh();
  state.editRecord = record;
  if ($('#record-dialog').open) $('#record-dialog').close();
  location.hash = 'novi-ispis';
  const form = $('#record-form');
  form.reset();
  $('#record-items').replaceChildren();
  for (const item of record.items) {
    addItem();
    const row = $('#record-items').lastElementChild;
    $('.item-article', row).value = item.articleId || '';
    $('.item-quantity', row).value = item.quantity;
  }
  form.elements.clientId.value = record.clientId || '';
  form.elements.date.value = record.date;
  form.elements.note.value = record.note || '';
  updateSelects();
  $('#record-title').textContent = 'Uredi ispis';
  $('#record-submit').textContent = 'Spremi izmjene →';
  $('#cancel-record-edit').hidden = false;
  const needsSelection = !record.clientId || !state.clients.some((client) => client._id === record.clientId) ||
    record.items.some((item) => !item.articleId || !state.articles.some((article) => article._id === item.articleId));
  const warning = $('#edit-warning');
  warning.textContent = !record.stockApplied
    ? 'Stariji ispis nije automatski smanjio zalihu. Ponovno odaberite klijenta i artikle; pri spremanju će se odabrane količine odbiti.'
    : 'Klijent ili artikal iz ispisa više ne postoji. Prije spremanja odaberite zamjenu.';
  warning.hidden = record.stockApplied && !needsSelection;
}

window.addEventListener('hashchange', () => {
  showPage();
  if (state.user && ['artikli', 'novi-ispis'].includes(location.hash.slice(1))) run(refresh);
});
$('#record-items').addEventListener('change', updateItemLimits);
$('#record-client').addEventListener('change', updateSelects);
$('#record-items').addEventListener('input', updateItemLimits);
$('#new-client').addEventListener('click', () => openForm('client'));
$('#new-article').addEventListener('click', () => openForm('article'));
$('#client-filter').addEventListener('input', renderClients);
$('#article-filter').addEventListener('input', renderArticles);
$('#client-form').addEventListener('submit', (event) => { event.preventDefault(); const form = event.currentTarget; run(() => saveForm(form, 'client'), form); });
$('#article-form').addEventListener('submit', (event) => { event.preventDefault(); const form = event.currentTarget; run(() => saveForm(form, 'article'), form); });
$('#add-item').addEventListener('click', addItem);
$('#add-vehicle').addEventListener('click', () => addVehicle());
$('#cancel-record-edit').addEventListener('click', resetRecordForm);
$('#print-record').addEventListener('click', () => window.print());
$('#entity-detail-current-client').addEventListener('click', (event) => {
  const id = event.currentTarget.dataset.clientId;
  run(async () => {
    await refresh();
    if (!state.clients.some((client) => client._id === id)) {
      return notice('Klijent više nije dostupan. U ispisu su sačuvani njegovi raniji podaci.', true);
    }
    $('#entity-detail-dialog').close();
    showEntityDetails('client', id);
  });
});
$('#entity-detail-current-article').addEventListener('click', (event) => {
  const { recordId, itemIndex } = event.currentTarget.dataset;
  run(async () => {
    await refresh();
    const record = state.records.get(recordId);
    const item = record?.items[itemIndex];
    const article = item && currentRecordArticle(item, record.owner);
    if (!article) {
      return notice('Artikal više nije dostupan. U ispisu su sačuvani njegovi raniji podaci.', true);
    }
    $('#entity-detail-dialog').close();
    showEntityDetails('article', article._id);
  });
});
document.addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (!button) return;
  if (button.dataset.transferType) run(() => openTransfer(button.dataset.transferType, button.dataset.transferId));
  if (button.dataset.close) document.getElementById(button.dataset.close).close();
  if (button.dataset.viewClient) showEntityDetails('client', button.dataset.viewClient);
  if (button.dataset.viewArticle) showEntityDetails('article', button.dataset.viewArticle);
  if (button.dataset.recordClient) showRecordClient(button.dataset.recordClient);
  if (button.dataset.recordArticle) showRecordArticle(button.dataset.recordArticle, button.dataset.itemIndex);
  if (button.dataset.editClient || button.dataset.editArticle) {
    if ($('#entity-detail-dialog').open) $('#entity-detail-dialog').close();
    openForm(button.dataset.editClient ? 'client' : 'article', button.dataset.editClient || button.dataset.editArticle);
  }
  if (button.dataset.viewRecord) showRecord(state.records.get(button.dataset.viewRecord));
  if (button.dataset.editRecord) run(() => editRecord(state.records.get(button.dataset.editRecord)));
  if (button.dataset.deleteRecord) {
    const record = state.records.get(button.dataset.deleteRecord);
    const message = record.stockApplied
      ? 'Obrisati ispis i vratiti njegove količine na zalihu?'
      : 'Obrisati stariji ispis? Njegove količine nisu automatski skinute sa zalihe i neće se vraćati.';
    if (window.confirm(message)) run(async () => {
      const result = await api(`/records/${record._id}`, { method: 'DELETE', body: JSON.stringify({ __v: record.__v }) });
      if ($('#record-dialog').open) $('#record-dialog').close();
      state.records.delete(record._id);
      $$(`[data-record-row="${record._id}"]`).forEach((row) => row.remove());
      if (state.editRecord?._id === record._id) resetRecordForm();
      try {
        await refresh();
        refreshSearchResults();
        notice(result.missingArticles.length ? `Ispis je obrisan. Zaliha nije vraćena za obrisane artikle: ${result.missingArticles.join(', ')}.` : 'Ispis je obrisan, a zalihe usklađene.');
      } catch (error) {
        notice(`Ispis je obrisan, ali osvježavanje nije uspjelo. Ponovno učitajte stranicu. ${error.message}`, true);
      }
    });
  }
  if (button.classList.contains('remove-vehicle')) button.closest('.vehicle-row').remove();
  else if (button.classList.contains('remove-item')) {
    if ($$('.item-row').length === 1) return notice('Ispis mora sadržavati barem jednu stavku.', true);
    button.closest('.item-row').remove();
    updateItemLimits();
  }
  const kind = button.dataset.deleteClient ? 'client' : button.dataset.deleteArticle ? 'article' : null;
  if (kind && window.confirm(`Želite li obrisati ${kind === 'client' ? 'klijenta' : 'artikal'}? Postojeći ispisi ostaju sačuvani.`)) {
    run(async () => {
      await api(`/${kind}s/${button.dataset.deleteClient || button.dataset.deleteArticle}`, { method: 'DELETE' });
      await refresh();
      refreshSearchResults();
      notice(kind === 'client' ? 'Klijent je obrisan.' : 'Artikal je obrisan.');
    });
  }
});

$('#record-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const submitButton = $('#record-submit');
  submitButton.disabled = true;
  run(async () => {
    let requireReload = false;
    try {
      const items = $$('.item-row').map((row) => ({ articleId: $('.item-article', row).value, quantity: Number($('.item-quantity', row).value) }));
      const editing = state.editRecord;
      const result = await api(editing ? `/records/${editing._id}` : '/records', {
        method: editing ? 'PUT' : 'POST',
        body: JSON.stringify({ clientId: form.elements.clientId.value, date: form.elements.date.value, note: form.elements.note.value, items, ...(editing ? { __v: editing.__v } : {}) })
      });
      const record = editing ? result.record : result;
      resetRecordForm();
      try {
        await refresh();
      } catch (error) {
        requireReload = true;
        showRecord(record);
        $('#record-alert').textContent = `Ispis je spremljen, ali stanje artikala nije osvježeno. Ponovno učitajte stranicu. ${error.message}`;
        $('#record-alert').hidden = false;
        return;
      }
      showRecord(record);
      if (editing) refreshSearchResults();
      if (editing && result.missingArticles.length) {
        $('#record-alert').textContent = `Ispis je spremljen. Zaliha nije vraćena za obrisane artikle: ${result.missingArticles.join(', ')}.`;
        $('#record-alert').hidden = false;
      } else {
        notice('Ispis je spremljen.');
      }
    } finally {
      if (!requireReload) submitButton.disabled = false;
    }
  });
});

function localDate() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function refreshSearchResults() {
  if ($('#search-results').children.length) $('#search-form').requestSubmit();
  if ($('#date-results').children.length) $('#date-search-form').requestSubmit();
}

$('#search-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const params = new URLSearchParams(new FormData(event.currentTarget));
  run(async () => {
    await refresh();
    renderGlobalResults(await api(`/search?${params}`));
  });
});
$('#date-search-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const params = new URLSearchParams(new FormData(event.currentTarget));
  run(async () => {
    await refresh();
    renderResults($('#date-results'), await api(`/records?${params}`));
  });
});

showPage();
$('#record-form').elements.date.value = localDate();
addItem();

function renderUsers() {
  $('#users-list').innerHTML = state.users.map((user) => `<tr><td><strong>${escapeHtml(user.username)}</strong></td><td>${user.role === 'admin' ? 'Administrator' : 'Korisnik'}</td><td><div class="actions"><button class="action" data-reset-password="${user._id}">Promijeni lozinku</button>${user.role === 'user' ? `<button class="action delete" data-delete-user="${user._id}">Obriši</button>` : ''}</div></td></tr>`).join('') || '<tr><td class="empty" colspan="3">Nema korisnika.</td></tr>';
}

async function refreshUsers() {
  state.users = await api('/users');
  renderUsers();
}

$('#new-user').addEventListener('click', () => {
  $('#user-form').reset();
  $('#user-form .form-error').hidden = true;
  $('#user-dialog').showModal();
});
$('#user-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  run(async () => {
    await api('/users', { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(form))) });
    $('#user-dialog').close();
    await refreshUsers();
    notice('Korisnik je spremljen.');
  }, form);
});
$('#password-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  run(async () => {
    const user = state.users.find((item) => item._id === form.elements.id.value);
    await api(`/users/${form.elements.id.value}/password`, { method: 'PUT', body: JSON.stringify({ password: form.elements.password.value }) });
    $('#password-dialog').close();
    form.reset();
    if (user.username === state.user.username) return location.replace('/');
    notice('Lozinka je promijenjena. Korisnik se mora ponovno prijaviti.');
  }, form);
});
document.addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (!button) return;
  if (button.dataset.resetPassword) {
    const user = state.users.find((item) => item._id === button.dataset.resetPassword);
    const form = $('#password-form');
    form.reset();
    $('.form-error', form).hidden = true;
    form.elements.id.value = user._id;
    $('#password-username').textContent = user.username;
    $('#password-dialog').showModal();
  }
  if (button.dataset.deleteUser && window.confirm('Želite li obrisati ovog korisnika? Njegovi podaci ostaju dostupni administratorima.')) {
    run(async () => {
      await api(`/users/${button.dataset.deleteUser}`, { method: 'DELETE' });
      await refreshUsers();
      await refresh();
      refreshSearchResults();
      notice('Korisnik je obrisan.');
    });
  }
});
$('#logout').addEventListener('click', () => run(async () => {
  await api('/auth/logout', { method: 'POST', body: '{}' });
  location.replace('/');
}));

run(async () => {
  state.user = await api('/auth/me');
  $('#current-user').textContent = `${state.user.username} · ${state.user.role === 'admin' ? 'administrator' : 'korisnik'}`;
  if (state.user.role === 'admin') {
    $('nav .admin-only').hidden = false;
    await refreshUsers();
  }
  showPage();
  await refresh();
});
