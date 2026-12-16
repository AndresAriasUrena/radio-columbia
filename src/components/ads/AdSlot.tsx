'use client';

import { useEffect, useRef, useState } from 'react';
import { AD_FORMAT_SIZES, PLACEMENT_FORMATS, type AdCampaign, type AdCreative, type AdFormat, type AdPlacement } from '@/config/ads';
import { adHref, initialCampaign, pickCampaign, pushAdEvent } from '@/lib/ads';

// Los creativos se sirven tal cual desde /public con <img>: next/image los
// recomprimiría y las PNG @2x ya vienen optimizadas por el anunciante.
/* eslint-disable @next/next/no-img-element */

const DESKTOP_QUERY = '(min-width: 768px)'; // breakpoint `md` de Tailwind

// Caja con el tamaño exacto del formato, para reservar el espacio mientras
// carga y no generar saltos de layout.
const BOX_CLASSES: Record<AdPlacement, string> = {
  header: 'w-full max-w-[320px] aspect-[320/100] md:max-w-[728px] md:aspect-[728/90]',
  'article-inline': 'w-[300px] max-w-full aspect-[300/250]',
  'article-rail': 'w-[300px] h-[600px]',
};

interface AdSlotProps {
  placement: AdPlacement;
  className?: string;
}

export default function AdSlot({ placement, className = '' }: AdSlotProps) {
  const [campaign, setCampaign] = useState<AdCampaign | null>(() => initialCampaign(placement));
  const [isDesktop, setIsDesktop] = useState(true);
  const boxRef = useRef<HTMLAnchorElement>(null);

  const format: AdFormat =
    placement === 'header'
      ? isDesktop ? '728x90' : '320x100'
      : PLACEMENT_FORMATS[placement][0];

  // El render inicial no depende de la hora (ver initialCampaign); la campaña
  // vigente se decide aquí, con la hora del visitante.
  useEffect(() => {
    setCampaign(pickCampaign(placement, Date.now()));
  }, [placement]);

  // El header cambia de formato con el ancho; utm_content y ad_format lo siguen.
  useEffect(() => {
    if (placement !== 'header') return;
    const mq = window.matchMedia(DESKTOP_QUERY);
    const update = () => setIsDesktop(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, [placement]);

  // Impresión: al menos 50 % visible durante 1 s, una vez por montaje (cada
  // vista de página monta el espacio de nuevo).
  const eventData = useRef({ ad_campaign: '', ad_format: format });
  eventData.current = { ad_campaign: campaign?.id ?? '', ad_format: format };
  const hasCampaign = campaign !== null;

  useEffect(() => {
    const el = boxRef.current;
    if (!hasCampaign || !el) return;
    let timer: number | undefined;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.intersectionRatio >= 0.5) {
          timer ??= window.setTimeout(() => {
            observer.disconnect();
            pushAdEvent('ad_impression', eventData.current);
          }, 1000);
        } else if (timer !== undefined) {
          window.clearTimeout(timer);
          timer = undefined;
        }
      },
      { threshold: [0, 0.5] },
    );
    observer.observe(el);
    return () => {
      observer.disconnect();
      window.clearTimeout(timer);
    };
  }, [hasCampaign]);

  if (!campaign) return null;

  return (
    <div
      data-ad-placement={placement}
      data-ad-campaign={campaign.id}
      className={`flex flex-col items-center ${className}`}
    >
      <span className="mb-1 text-[10px] leading-none uppercase tracking-wider text-[#2F3037]/50">
        Publicidad
      </span>
      <a
        ref={boxRef}
        href={adHref(campaign, format)}
        target="_blank"
        rel="sponsored noopener noreferrer"
        onClick={() => pushAdEvent('ad_click', eventData.current)}
        data-ad-creative
        className={`block overflow-hidden rounded-2xl bg-[#1E305F]/5 ${BOX_CLASSES[placement]}`}
      >
        {placement === 'header' ? (
          <HeaderCreative campaign={campaign} />
        ) : placement === 'article-rail' ? (
          <VideoCreative creative={campaign.creatives['300x600']!} alt={campaign.alt} />
        ) : (
          <img
            src={campaign.creatives['300x250']!.src}
            alt={campaign.alt}
            width={300}
            height={250}
            loading="lazy"
            decoding="async"
            className="block w-full h-full"
          />
        )}
      </a>
    </div>
  );
}

function HeaderCreative({ campaign }: { campaign: AdCampaign }) {
  const desktop = AD_FORMAT_SIZES['728x90'];
  const mobile = AD_FORMAT_SIZES['320x100'];
  return (
    <picture className="block w-full h-full">
      <source
        media={DESKTOP_QUERY}
        srcSet={campaign.creatives['728x90']!.src}
        width={desktop.width}
        height={desktop.height}
      />
      <img
        src={campaign.creatives['320x100']!.src}
        alt={campaign.alt}
        width={mobile.width}
        height={mobile.height}
        className="block w-full h-full"
      />
    </picture>
  );
}

// El primer render es el poster como imagen (igual en servidor e hidratación).
// Al montar se cambia por el video si el usuario no pidió menos movimiento; el
// video solo se descarga cuando se acerca a la pantalla, así que en móvil,
// donde el espacio está oculto, nunca se pide.
function VideoCreative({ creative, alt }: { creative: AdCreative; alt: string }) {
  const [playVideo, setPlayVideo] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setPlayVideo(!mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    if (!playVideo || !video) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          if (video.getAttribute('src') !== creative.src) {
            video.src = creative.src;
            video.preload = 'auto';
          }
          video.muted = true;
          video.play().catch(() => {});
        } else {
          video.pause();
        }
      },
      { rootMargin: '200px 0px' },
    );
    observer.observe(video);
    return () => observer.disconnect();
  }, [playVideo, creative.src]);

  const { width, height } = AD_FORMAT_SIZES['300x600'];

  if (!playVideo && creative.poster) {
    return (
      <img
        src={creative.poster}
        alt={alt}
        width={width}
        height={height}
        loading="lazy"
        decoding="async"
        className="block w-full h-full object-cover"
      />
    );
  }

  // rounded-2xl también acá: Safari no siempre recorta un video en
  // reproducción con el border-radius del contenedor.
  return (
    <video
      ref={videoRef}
      poster={creative.poster}
      width={width}
      height={height}
      autoPlay
      muted
      loop
      playsInline
      preload="none"
      role="img"
      aria-label={alt}
      className="block w-full h-full object-cover rounded-2xl"
    />
  );
}
