// The map with the stations and the list next to it. The same for visitors, customers and owners
const FUELS = { 1: 'Αμόλυβδη 95', 2: 'Αμόλυβδη 100', 3: 'Σούπερ', 4: 'Diesel κίνησης', 6: 'Υγραέριο', 5: 'Πετρέλαιο θέρμανσης', 7: 'Θέρμανσης 500-1000 lt' };
const LOGOS = { 'A.Π.': 1, JETOIL: 2, SHELL: 3, SILKOIL: 4, ETEKA: 5, AVIN: 6, AEGEAN: 7, EKO: 8, REVOIL: 9, BP: 10, 'EΛIN': 11, CYCLON: 13, 'APΓΩ': 16, KAOIL: 17, TPIAINA: 19 };

// Greek and Latin letters that look the same are mixed in the names of the companies
const LOOKALIKE = { Α: 'A', Β: 'B', Ε: 'E', Ζ: 'Z', Η: 'H', Ι: 'I', Κ: 'K', Μ: 'M', Ν: 'N', Ο: 'O', Ρ: 'P', Τ: 'T', Υ: 'Y', Χ: 'X' };
function logo(company) {
  const name = company.toUpperCase().replace(/[Α-Ω]/g, (letter) => LOOKALIKE[letter] ?? letter);
  const found = Object.keys(LOGOS).find((part) => name.includes(part));
  return `logos/${found ? LOGOS[found] : 'default'}.png`;
}

const escapeHtml = (text) => String(text ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const euro = (price) => Number(price).toFixed(3);

const map = L.map('map-canvas').setView([39.7576, 22.3838], 9);
L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '© OpenStreetMap contributors', maxZoom: 19 }).addTo(map);

// A group shows how many stations it has, and the lowest price among them
const groups = L.markerClusterGroup({
  maxClusterRadius: 60,
  showCoverageOnHover: false,
  iconCreateFunction(group) {
    const lowest = Math.min(...group.getAllChildMarkers().map((marker) => marker.options.price));
    return L.divIcon({ className: 'group', iconSize: [58, 58], html: `${group.getChildCount()}<small>${euro(lowest)}</small>` });
  },
});
map.addLayer(groups);

let latest = 0;
async function showFuel(id) {
  const turn = ++latest;
  document.querySelectorAll('.fuels button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.fuel === String(id)));
  const list = document.getElementById('stations');
  let prices, summary;
  try {
    [prices, summary] = await Promise.all([$.getJSON(`${API}/gasstations/prices/${id}`), $.getJSON(`${API}/prices-summary/${id}`)]);
  } catch (xhr) {
    if (turn === latest) list.innerHTML = `<li class="message">${escapeHtml(errorMessage(xhr))}</li>`;
    return;
  }
  if (turn !== latest) return; // another fuel was chosen in the meantime

  $('#gasStationsCount').text(summary.gasStationsCount);
  $('#minPrice').text(euro(summary.minPrice));
  $('#avgPrice').text(euro(summary.avgPrice));
  $('#maxPrice').text(euro(summary.maxPrice));

  // Some stations sell two kinds of the same fuel. The cheaper one counts here, and the popup has them all
  const cheapest = new Map();
  for (const row of prices.sort((a, b) => a.fuelPrice - b.fuelPrice)) if (!cheapest.has(row.gasStationID)) cheapest.set(row.gasStationID, row);
  const stations = [...cheapest.values()];
  const level = (price) => {
    const place = stations.filter((station) => Number(station.fuelPrice) < Number(price)).length / stations.length;
    return place < 1 / 3 ? 'low' : place < 2 / 3 ? 'mid' : 'high';
  };

  groups.clearLayers();
  list.replaceChildren(...stations.map((station) => {
    const color = level(station.fuelPrice), image = logo(station.fuelCompNormalName);
    const marker = L.marker([station.gasStationLat, station.gasStationLong], {
      title: station.gasStationOwner,
      price: Number(station.fuelPrice),
      icon: L.divIcon({ className: `pin ${color}`, iconSize: null, popupAnchor: [0, -30], html: `<img src="${image}" alt="">${euro(station.fuelPrice)}` }),
    }).bindPopup(`<h2>${escapeHtml(station.gasStationOwner)}</h2><p>${escapeHtml(station.gasStationAddress)}</p><div>Φόρτωση…</div>`);
    const item = document.createElement('li'), button = document.createElement('button');
    button.innerHTML = `<img src="${image}" alt=""><b>${escapeHtml(station.gasStationOwner)}</b><small>${escapeHtml(station.gasStationAddress)}</small><strong class="${color}">${euro(station.fuelPrice)}</strong>`;
    button.onclick = () => {
      if (matchMedia('(max-width: 760px)').matches) document.getElementById('map-canvas').scrollIntoView({ block: 'center' });
      groups.zoomToShowLayer(marker, () => marker.openPopup());
    };
    marker.on('popupopen', () => { button.classList.add('on'); showPrices(marker, station); });
    marker.on('popupclose', () => button.classList.remove('on'));
    groups.addLayer(marker);
    item.append(button);
    return item;
  }));
  list.scrollTop = 0;
}

async function showPrices(marker, station) {
  let table;
  try {
    const all = await $.getJSON(`${API}/gasstations/${station.gasStationID}/prices`);
    table = `<table>${all.map((p) => `<tr><td>${escapeHtml(p.fuelName)}</td><td>${euro(p.fuelPrice)} €</td></tr>`).join('')}</table>`;
  } catch (xhr) {
    table = escapeHtml(errorMessage(xhr));
  }
  const date = new Date(station.dateUpdated.replace(' ', 'T')).toLocaleDateString('el-GR');
  marker.setPopupContent(`<h2>${escapeHtml(station.gasStationOwner)}</h2><p>${escapeHtml(station.gasStationAddress)}<br>Ενημερώθηκε: ${date}</p>${table}`);
}

for (const [id, name] of Object.entries(FUELS).sort(([a], [b]) => (a === '6' ? 4.5 : a) - (b === '6' ? 4.5 : b))) {
  const button = document.createElement('button');
  button.textContent = name;
  button.dataset.fuel = id;
  button.onclick = () => showFuel(id);
  document.querySelector('.fuels').append(button);
}
showFuel(1);

// Customers and owners: who is logged in, and the links to their own pages
const username = new URLSearchParams(location.search).get('username');
$('#loggedInUsername').text(username);
document.querySelectorAll('[data-page]').forEach((link) => { link.href = `${link.dataset.page}?username=${encodeURIComponent(username)}`; });
function logOut() {
  localStorage.removeItem('token');
  location.href = 'index.html';
}
