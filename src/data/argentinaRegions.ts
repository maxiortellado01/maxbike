import type { ArgentinaRegionDef } from '../types/ride';

export const ARGENTINA_NATIONAL_CENTER: [number, number] = [-38.4161, -63.6167];
export const ARGENTINA_DEFAULT_ZOOM = 5;

export const ARGENTINA_REGIONS: ArgentinaRegionDef[] = [
  {
    id: 'argentina-base',
    name: 'Argentina — Mapa Base Nacional',
    category: 'national',
    subtitle: 'Todo el país y corredores troncales (zoom 4–8)',
    bbox: [-55.2, -73.6, -21.7, -53.6],
    minZoom: 4,
    maxZoom: 8,
  },
  {
    id: 'caba',
    name: 'Ciudad Autónoma de Buenos Aires',
    category: 'province',
    subtitle: 'Calles principales, barrios y avenidas (zoom 10–15)',
    bbox: [-34.71, -58.54, -34.52, -58.33],
    minZoom: 10,
    maxZoom: 15,
  },
  {
    id: 'buenos-aires',
    name: 'Buenos Aires (Provincia)',
    category: 'province',
    subtitle: 'Conurbano, rutas pampeanas, sierras y costa (zoom 7–10)',
    bbox: [-41.05, -63.4, -33.25, -56.65],
    minZoom: 7,
    maxZoom: 10,
  },
  {
    id: 'cordoba',
    name: 'Córdoba',
    category: 'province',
    subtitle: 'Sierras Chicas, Traslasierra, Calamuchita y valles (zoom 7–11)',
    bbox: [-35.0, -65.8, -29.45, -61.75],
    minZoom: 7,
    maxZoom: 11,
  },
  {
    id: 'mendoza',
    name: 'Mendoza',
    category: 'province',
    subtitle: 'Precodillera, Alta Montaña y Valle de Uco (zoom 7–11)',
    bbox: [-37.6, -70.6, -32.0, -66.5],
    minZoom: 7,
    maxZoom: 11,
  },
  {
    id: 'rio-negro',
    name: 'Río Negro',
    category: 'province',
    subtitle: 'Bariloche, Circuito Chico, Línea Sur y costa (zoom 7–10)',
    bbox: [-42.05, -71.95, -37.55, -62.75],
    minZoom: 7,
    maxZoom: 10,
  },
  {
    id: 'neuquen',
    name: 'Neuquén',
    category: 'province',
    subtitle: 'Siete Lagos, San Martín, Villa La Angostura y norte (zoom 7–11)',
    bbox: [-41.1, -71.95, -36.1, -68.0],
    minZoom: 7,
    maxZoom: 11,
  },
  {
    id: 'chubut',
    name: 'Chubut',
    category: 'province',
    subtitle: 'Esquel, Trevelin, Península Valdés y meseta (zoom 7–10)',
    bbox: [-46.0, -72.2, -42.0, -63.5],
    minZoom: 7,
    maxZoom: 10,
  },
  {
    id: 'santa-cruz',
    name: 'Santa Cruz',
    category: 'province',
    subtitle: 'El Chaltén, El Calafate y Ruta 40 austral (zoom 7–10)',
    bbox: [-52.4, -73.6, -46.0, -65.6],
    minZoom: 7,
    maxZoom: 10,
  },
  {
    id: 'tierra-del-fuego',
    name: 'Tierra del Fuego',
    category: 'province',
    subtitle: 'Ushuaia, Paso Garibaldi, Tolhuin y Río Grande (zoom 8–11)',
    bbox: [-55.1, -68.65, -52.65, -65.1],
    minZoom: 8,
    maxZoom: 11,
  },
  {
    id: 'salta',
    name: 'Salta',
    category: 'province',
    subtitle: 'Valles Calchaquíes, Cuesta del Obispo y Puna (zoom 7–11)',
    bbox: [-26.4, -68.55, -22.0, -62.3],
    minZoom: 7,
    maxZoom: 11,
  },
  {
    id: 'jujuy',
    name: 'Jujuy',
    category: 'province',
    subtitle: 'Quebrada de Humahuaca, Purmamarca y Yungas (zoom 8–11)',
    bbox: [-24.65, -67.25, -21.75, -64.15],
    minZoom: 8,
    maxZoom: 11,
  },
  {
    id: 'tucuman',
    name: 'Tucumán',
    category: 'province',
    subtitle: 'Tafí del Valle, San Javier y El Cadillal (zoom 8–12)',
    bbox: [-28.05, -66.2, -26.05, -64.45],
    minZoom: 8,
    maxZoom: 12,
  },
  {
    id: 'catamarca',
    name: 'Catamarca',
    category: 'province',
    subtitle: 'Paso San Francisco, Fiambalá y cuestas andinas (zoom 7–11)',
    bbox: [-30.15, -69.1, -25.15, -64.8],
    minZoom: 7,
    maxZoom: 11,
  },
  {
    id: 'la-rioja',
    name: 'La Rioja',
    category: 'province',
    subtitle: 'Cuesta de Miranda, Talampaya y Chilecito (zoom 7–11)',
    bbox: [-31.95, -69.65, -27.7, -65.4],
    minZoom: 7,
    maxZoom: 11,
  },
  {
    id: 'san-juan',
    name: 'San Juan',
    category: 'province',
    subtitle: 'Valles cordilleranos, Ischigualasto y Ullum (zoom 7–11)',
    bbox: [-32.65, -70.6, -28.35, -66.7],
    minZoom: 7,
    maxZoom: 11,
  },
  {
    id: 'san-luis',
    name: 'San Luis',
    category: 'province',
    subtitle: 'Merlo, Comechingones y circuitos serranos (zoom 8–11)',
    bbox: [-36.0, -67.35, -31.85, -64.9],
    minZoom: 8,
    maxZoom: 11,
  },
  {
    id: 'santa-fe',
    name: 'Santa Fe',
    category: 'province',
    subtitle: 'Rosario, corredor Paraná y llanura santafesina (zoom 7–11)',
    bbox: [-34.4, -62.9, -28.0, -58.9],
    minZoom: 7,
    maxZoom: 11,
  },
  {
    id: 'entre-rios',
    name: 'Entre Ríos',
    category: 'province',
    subtitle: 'Cuchillas entrerrianas, Delta y costa del Uruguay (zoom 8–11)',
    bbox: [-34.05, -60.75, -30.15, -57.8],
    minZoom: 8,
    maxZoom: 11,
  },
  {
    id: 'corrientes',
    name: 'Corrientes',
    category: 'province',
    subtitle: 'Esteros del Iberá y rutas litoraleñas (zoom 7–11)',
    bbox: [-30.75, -59.7, -27.25, -55.6],
    minZoom: 7,
    maxZoom: 11,
  },
  {
    id: 'misiones',
    name: 'Misiones',
    category: 'province',
    subtitle: 'Selva paranaense, Ruta 14 e Iguazú (zoom 8–11)',
    bbox: [-28.15, -56.1, -25.45, -53.6],
    minZoom: 8,
    maxZoom: 11,
  },
  {
    id: 'chaco',
    name: 'Chaco',
    category: 'province',
    subtitle: 'Impenetrable, Resistencia y corredores rurales (zoom 7–11)',
    bbox: [-28.0, -63.45, -24.1, -58.35],
    minZoom: 7,
    maxZoom: 11,
  },
  {
    id: 'formosa',
    name: 'Formosa',
    category: 'province',
    subtitle: 'Bañado La Estrella y rutas nacionales 11 y 81 (zoom 7–11)',
    bbox: [-26.9, -62.35, -22.45, -57.6],
    minZoom: 7,
    maxZoom: 11,
  },
  {
    id: 'santiago-del-estero',
    name: 'Santiago del Estero',
    category: 'province',
    subtitle: 'Termas de Río Hondo, Guasayán y llanura (zoom 7–11)',
    bbox: [-30.45, -65.2, -25.65, -61.7],
    minZoom: 7,
    maxZoom: 11,
  },
  {
    id: 'la-pampa',
    name: 'La Pampa',
    category: 'province',
    subtitle: 'Parque Luro, caldenal y travesías pampeanas (zoom 7–11)',
    bbox: [-39.35, -68.3, -35.0, -63.35],
    minZoom: 7,
    maxZoom: 11,
  },
];

export function buildLocalGpsRegion(lat: number, lng: number): ArgentinaRegionDef {
  return buildMapAreaHdRegion(lat, lng, 10, true, 'local-gps-hd', 'Mi Zona GPS (Calles y alturas)');
}

export function buildMapAreaHdRegion(
  lat: number,
  lng: number,
  radiusKm: 10 | 18 | 30,
  includeAlturasZ16: boolean,
  customId?: string,
  customName?: string
): ArgentinaRegionDef {
  const dLat = radiusKm / 111;
  const cosLat = Math.max(0.35, Math.cos((lat * Math.PI) / 180));
  const dLng = radiusKm / (111 * cosLat);
  const maxZoom = includeAlturasZ16 && radiusKm <= 18 ? 16 : 15;
  const areaLabel = `Radio ${radiusKm} km`;
  const detailLabel = maxZoom === 16 ? 'calles, barrios, pueblos y alturas (zoom 11–16)' : 'calles, barrios y pueblos (zoom 11–15)';
  return {
    id: customId || `hd-area-${radiusKm}km-${lat.toFixed(2)}_${lng.toFixed(2)}`,
    name: customName || `Zona Mapa HD (${areaLabel})`,
    category: 'local',
    subtitle: `Incluye ${detailLabel}`,
    bbox: [lat - dLat, lng - dLng, lat + dLat, lng + dLng],
    minZoom: 11,
    maxZoom,
  };
}

export function detectProvinceFromCoords(lat: number, lng: number): string {
  const provinceCandidates = ARGENTINA_REGIONS.filter((r) => r.category === 'province');
  // Check smaller boxes first (e.g. CABA before Buenos Aires)
  const sorted = [...provinceCandidates].sort((a, b) => {
    const areaA = (a.bbox[2] - a.bbox[0]) * (a.bbox[3] - a.bbox[1]);
    const areaB = (b.bbox[2] - b.bbox[0]) * (b.bbox[3] - b.bbox[1]);
    return areaA - areaB;
  });
  for (const prov of sorted) {
    const [south, west, north, east] = prov.bbox;
    if (lat >= south && lat <= north && lng >= west && lng <= east) {
      return prov.name;
    }
  }
  return 'Argentina';
}
