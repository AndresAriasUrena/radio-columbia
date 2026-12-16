import {
  AD_CAMPAIGNS,
  PLACEMENT_FORMATS,
  type AdCampaign,
  type AdFormat,
  type AdPlacement,
} from '@/config/ads';

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

const UTM_SOURCE = 'columbia.co.cr';
const UTM_MEDIUM = 'display';

/** Milisegundos de una fecha de la config; `null` = extremo abierto. */
function toMs(date: string | null): number | null {
  return date === null ? null : Date.parse(date);
}

// Una fecha mal escrita da NaN y las comparaciones con NaN son falsas, así que
// la campaña queda fuera de rango: falla cerrado en lugar de correr sin límite.
function hasStarted(c: AdCampaign, now: number): boolean {
  const start = toMs(c.start);
  return start === null || now >= start;
}

function hasNotEnded(c: AdCampaign, now: number): boolean {
  const end = toMs(c.end);
  return end === null || now <= end;
}

export function isCampaignActive(c: AdCampaign, now: number): boolean {
  return hasStarted(c, now) && hasNotEnded(c, now);
}

function campaignsFor(placement: AdPlacement): AdCampaign[] {
  const formats = PLACEMENT_FORMATS[placement];
  return AD_CAMPAIGNS.filter((c) => formats.every((f) => c.creatives[f]));
}

/** Primera campaña activa en `now` con todos los creativos del espacio. */
export function pickCampaign(placement: AdPlacement, now: number): AdCampaign | null {
  return campaignsFor(placement).find((c) => isCampaignActive(c, now)) ?? null;
}

/**
 * Campaña del primer render (servidor e hidratación). No depende de la hora a
 * propósito: el HTML de las páginas estáticas se genera en el build y, si el
 * render dependiera de Date.now(), no coincidiría al hidratar. Las fechas las
 * aplica buildAdGateScript antes del primer pintado y AdSlot al montar.
 */
export function initialCampaign(placement: AdPlacement): AdCampaign | null {
  return campaignsFor(placement)[0] ?? null;
}

export function adHref(c: AdCampaign, format: AdFormat): string {
  const url = new URL(c.url);
  url.searchParams.set('utm_source', UTM_SOURCE);
  url.searchParams.set('utm_medium', UTM_MEDIUM);
  url.searchParams.set('utm_campaign', c.id);
  url.searchParams.set('utm_content', format);
  return url.toString();
}

/**
 * Envía el evento directo a GA4 con gtag, igual que el resto de la medición
 * del sitio (ver layout.js): el contenedor de GTM no tiene etiquetas.
 * `ad_campaign` y `ad_format` están registrados en GA4 como dimensiones
 * personalizadas de evento. No usar `campaign`: gtag lo reserva para los
 * datos de origen del tráfico (UTM).
 */
export function pushAdEvent(
  event: 'ad_impression' | 'ad_click',
  data: { ad_campaign: string; ad_format: AdFormat },
): void {
  if (typeof window.gtag === 'function') {
    window.gtag('event', event, data);
    return;
  }
  // gtag todavía no se definió: se encola como lo haría gtag. gtag.js solo
  // procesa objetos `arguments`, no arrays, por eso la función intermedia.
  window.dataLayer = window.dataLayer || [];
  (function queue(..._args: unknown[]) {
    window.dataLayer!.push(arguments);
  })('event', event, data);
}

/**
 * Script inline para el <head>. Corre mientras se parsea el HTML, antes del
 * primer pintado, con la hora real del visitante:
 * - un espacio sin campaña activa se oculta (display:none): no se pinta ni
 *   reserva lugar, y no hay salto cuando React lo retira al hidratar;
 * - si la activa no es la del HTML (campañas consecutivas), se oculta solo el
 *   creativo y la caja queda reservada hasta que React lo reemplaza.
 */
export function buildAdGateScript(): string {
  const windows: Record<string, [string, number | null, number | null][]> = {};
  for (const placement of Object.keys(PLACEMENT_FORMATS) as AdPlacement[]) {
    windows[placement] = campaignsFor(placement).map((c) => [c.id, toMs(c.start), toMs(c.end)]);
  }
  // JSON.stringify convierte NaN en null; se reemplaza por -1 para que una
  // fecha inválida siga fallando cerrado también en el script.
  const json = JSON.stringify(windows, (_k, v) => (typeof v === 'number' && Number.isNaN(v) ? -1 : v));
  return `(function(){try{var W=${json},n=Date.now(),css=[];for(var p in W){var sel='[data-ad-placement="'+p+'"]',a=null;for(var i=0;i<W[p].length&&!a;i++){var r=W[p][i];if((r[1]===null||(r[1]>=0&&n>=r[1]))&&(r[2]===null||n<=r[2]))a=r[0]}css.push(a?sel+':not([data-ad-campaign="'+a+'"]) [data-ad-creative]{visibility:hidden}':sel+'{display:none!important}')}var s=document.createElement('style');s.textContent=css.join('');document.head.appendChild(s)}catch(e){}})();`;
}
