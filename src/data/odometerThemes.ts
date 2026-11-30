import type { OdometerThemeId } from '../types/ride';

export interface OdometerThemeMeta {
  id: OdometerThemeId;
  name: string;
  tagline: string;
  badge: string;
  batteryFriendly?: boolean;
}

export const ODOMETER_THEMES: OdometerThemeMeta[] = [
  {
    id: 'classic',
    name: 'Clásico Pro',
    tagline: 'Limpio, alto contraste y adaptado automáticamente al modo Día/Noche.',
    badge: 'Predeterminado',
  },
  {
    id: 'oled_eco',
    name: 'OLED Ahorro Extremo',
    tagline: 'Negro puro (#000000) que apaga píxeles en pantallas AMOLED/OLED para estirar al máximo la batería.',
    badge: 'Ahorro Batería',
    batteryFriendly: true,
  },
  {
    id: 'casio',
    name: 'Casio Retro LCD',
    tagline: 'Pantalla digital de cristal líquido verde clásico estilo reloj ochentoso con luz EL.',
    badge: 'Retro 80s',
  },
  {
    id: 'casio_amber',
    name: 'Casio G-Shock Ámbar',
    tagline: 'Pantalla LCD invertida oscura con dígitos ámbar dorado y luz trasera. Retro y ahorrador.',
    badge: 'Casio Oscuro',
    batteryFriendly: true,
  },
  {
    id: 'night_red',
    name: 'Visión Nocturna Rojo',
    tagline: 'Negro puro OLED con telemetría roja estilo cabina aérea: no encandila de noche y ahorra batería.',
    badge: 'Nocturno OLED',
    batteryFriendly: true,
  },
  {
    id: 'neon',
    name: 'Cyber Neón',
    tagline: 'Tablero nocturno negro profundo con dígitos luminosos cian y magenta.',
    badge: 'Neón',
    batteryFriendly: true,
  },
  {
    id: 'rally',
    name: 'Ciclocomputador Rally',
    tagline: 'Grilla técnica de competición con lectura ultra nítida bajo sol directo y acentos ámbar.',
    badge: 'Deportivo',
  },
  {
    id: 'titanium',
    name: 'Carbono & Titanio',
    tagline: 'Textura deportiva oscura tipo fibra de carbono con telemetría verde lima.',
    badge: 'Racing',
    batteryFriendly: true,
  },
  {
    id: 'garmin_solar',
    name: 'Ciclo Solar Azul',
    tagline: 'Inspirado en ciclocomputadores GPS outdoor con contraste azul cobalto y naranja coral.',
    badge: 'Alto Contraste',
  },
  {
    id: 'sunset_strava',
    name: 'Atardecer Fuego',
    tagline: 'Fondo oscuro volcánico con dígitos en naranja intenso y dorado vibrante.',
    badge: 'Colorido',
    batteryFriendly: true,
  },
];

export const VALID_ODOMETER_THEMES: OdometerThemeId[] = ODOMETER_THEMES.map((t) => t.id);

export function getOdometerThemeName(id: OdometerThemeId): string {
  return ODOMETER_THEMES.find((t) => t.id === id)?.name || 'Clásico Pro';
}
