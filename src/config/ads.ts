// Campañas publicitarias del sitio.
//
// Para agregar una campaña nueva solo hay que editar este archivo: sumar una
// entrada a AD_CAMPAIGNS con sus creativos (en /public/ads/<id>/) y sus fechas.
// La lógica que decide qué se muestra vive en src/lib/ads.ts.

/** Formato del creativo, en px a tamaño nominal (las imágenes van @2x). */
export type AdFormat = '728x90' | '320x100' | '300x250' | '300x600';

/** Espacio del sitio donde se muestra un anuncio. */
export type AdPlacement = 'header' | 'article-inline' | 'article-rail';

export interface AdCreative {
  /** Ruta pública. Un `.mp4` se muestra como video. */
  src: string;
  /** Imagen fija para video (se usa también con prefers-reduced-motion). */
  poster?: string;
}

export interface AdCampaign {
  /** Se usa como utm_campaign y en los eventos de GTM. */
  id: string;
  /** URL de destino, sin UTM (se agregan automáticamente). */
  url: string;
  alt: string;
  /**
   * Inicio y fin, en ISO con la zona de Costa Rica:
   * '2027-01-01T00:00:00-06:00'. `null` deja ese extremo abierto.
   */
  start: string | null;
  end: string | null;
  creatives: Partial<Record<AdFormat, AdCreative>>;
}

/**
 * Formatos que necesita cada espacio. El header usa el primero desde `md`
 * (768 px) y el segundo por debajo.
 */
export const PLACEMENT_FORMATS: Record<AdPlacement, AdFormat[]> = {
  header: ['728x90', '320x100'],
  'article-inline': ['300x250'],
  'article-rail': ['300x600'],
};

export const AD_FORMAT_SIZES: Record<AdFormat, { width: number; height: number }> = {
  '728x90': { width: 728, height: 90 },
  '320x100': { width: 320, height: 100 },
  '300x250': { width: 300, height: 250 },
  '300x600': { width: 300, height: 600 },
};

// ─────────────────────────────────────────────────────────────────────────────
// TODO: FECHAS DE LA CAMPAÑA ARi — COMPLETAR ANTES DE PUBLICAR.
// Mientras sean `null` la campaña corre SIN LÍMITE: empieza en cuanto se
// despliega y no termina sola. Formato: '2027-01-01T00:00:00-06:00'.
// ─────────────────────────────────────────────────────────────────────────────
const TODO_INICIO: string | null = null;
const TODO_FIN: string | null = null;

export const AD_CAMPAIGNS: AdCampaign[] = [
  {
    id: 'ari-2026',
    url: 'https://www.ariari.com/es',
    alt: 'ARi × Radio Columbia: ganá hasta $1,000 invertidos en tu cuenta. Unite al waitlist',
    start: TODO_INICIO,
    end: TODO_FIN,
    creatives: {
      '728x90': { src: '/ads/ari-2026/ari-728x90@2x.png' },
      '320x100': { src: '/ads/ari-2026/ari-320x100@2x.png' },
      '300x250': { src: '/ads/ari-2026/ari-300x250@2x.png' },
      '300x600': {
        src: '/ads/ari-2026/ari-300x600.mp4',
        poster: '/ads/ari-2026/ari-300x600-poster.jpg',
      },
    },
  },
];
