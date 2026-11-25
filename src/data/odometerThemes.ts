import type { OdometerThemeId } from '../types/ride';

export interface OdometerThemeMeta {
  id: OdometerThemeId;
  name: string;
  tagline: string;
  badge: string;
}

export const ODOMETER_THEMES: OdometerThemeMeta[] = [
  {
    id: 'classic',
    name: 'Clásico Pro',
    tagline: 'Limpio, alto contraste y adaptado automáticamente al modo Día/Noche.',
    badge: 'Predeterminado',
  },
  {
    id: 'casio',
    name: 'Casio Retro LCD',
    tagline: 'Pantalla digital de cristal líquido estilo reloj ochentoso con retroiluminación nocturna.',
    badge: 'Retro 80s',
  },
  {
    id: 'neon',
    name: 'Cyber Neón',
    tagline: 'Tablero nocturno negro profundo con dígitos luminosos cian y magenta.',
    badge: 'Neón',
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
  },
];

export function getOdometerThemeName(id: OdometerThemeId): string {
  return ODOMETER_THEMES.find((t) => t.id === id)?.name || 'Clásico Pro';
}
