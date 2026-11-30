import React, { useEffect, useRef, useState } from 'react';
import { Download } from 'lucide-react';
import {
  CurrencyRate,
  PosterConfig,
  STARARZ_LOGO_URL,
  formatPercentFa,
  formatToman,
  getTehranJalaliStamp,
  resolvePosterTheme,
} from '../lib/currencyData';

interface CurrencyPosterCanvasProps {
  currency: CurrencyRate;
  config: PosterConfig;
  compact?: boolean;
  showDownloadButton?: boolean;
  className?: string;
}

const imageCache = new Map<string, HTMLImageElement>();

function loadBackdropImage(url: string): Promise<HTMLImageElement | null> {
  if (imageCache.has(url)) {
    const cached = imageCache.get(url)!;
    if (cached.complete && cached.naturalWidth > 0) {
      return Promise.resolve(cached);
    }
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      imageCache.set(url, img);
      resolve(img);
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export const CurrencyPosterCanvas: React.FC<CurrencyPosterCanvasProps> = ({
  currency,
  config,
  compact = false,
  showDownloadButton = false,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [renderedReady, setRenderedReady] = useState(false);

  const width = Math.max(600, Math.min(2000, compact ? 960 : config.width));
  const height = Math.max(400, Math.min(2000, compact ? 540 : config.height));
  const theme = resolvePosterTheme(currency, config);

  useEffect(() => {
    let cancelled = false;

    async function drawPoster() {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      if (document.fonts && document.fonts.ready) {
        try {
          await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 300))]);
        } catch {
          // ignore font wait errors
        }
      }

      const [backdrop, brandLogo] = await Promise.all([
        loadBackdropImage(theme.imageUrl),
        config.showBrandLogo ? loadBackdropImage(STARARZ_LOGO_URL) : Promise.resolve(null),
      ]);
      if (cancelled) return;

      canvas.width = width;
      canvas.height = height;

      const scale = Math.min(width / 1200, height / 675);
      const padX = Math.round(width * 0.065);
      const padY = Math.round(height * 0.08);
      const isVertical = height >= width;

      // 1. Background (generated architectural poster texture or gradient fallback)
      if (backdrop) {
        const imgRatio = backdrop.naturalWidth / backdrop.naturalHeight;
        const targetRatio = width / height;
        let sx = 0;
        let sy = 0;
        let sw = backdrop.naturalWidth;
        let sh = backdrop.naturalHeight;

        if (imgRatio > targetRatio) {
          sw = backdrop.naturalHeight * targetRatio;
          sx = (backdrop.naturalWidth - sw) / 2;
        } else {
          sh = backdrop.naturalWidth / targetRatio;
          sy = (backdrop.naturalHeight - sh) / 2;
        }
        ctx.drawImage(backdrop, sx, sy, sw, sh, 0, 0, width, height);
      } else {
        const grad = ctx.createLinearGradient(0, 0, width, height);
        grad.addColorStop(0, theme.gradientFallback[0]);
        grad.addColorStop(0.5, theme.gradientFallback[1]);
        grad.addColorStop(1, theme.gradientFallback[2]);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, width, height);
      }

      // 2. Measured contrast scrim for crisp WCAG legibility over photography
      const scrim = ctx.createLinearGradient(0, 0, 0, height);
      scrim.addColorStop(0, 'rgba(7, 11, 20, 0.56)');
      scrim.addColorStop(0.5, 'rgba(7, 11, 20, 0.36)');
      scrim.addColorStop(1, 'rgba(7, 11, 20, 0.78)');
      ctx.fillStyle = scrim;
      ctx.fillRect(0, 0, width, height);

      // 3. Subtle architectural inner hairline frame
      const frameInset = Math.round(24 * scale);
      drawRoundedRectPath(
        ctx,
        frameInset,
        frameInset,
        width - frameInset * 2,
        height - frameInset * 2,
        Math.round(22 * scale),
      );
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
      ctx.lineWidth = Math.max(1, 1.5 * scale);
      ctx.stroke();

      // Thin top accent line inside frame
      ctx.beginPath();
      ctx.moveTo(width - padX, frameInset);
      ctx.lineTo(width - padX - Math.round(140 * scale), frameInset);
      ctx.strokeStyle = theme.accentColor;
      ctx.lineWidth = Math.max(2, 3 * scale);
      ctx.stroke();

      const sansFont = '"Vazirmatn", Tahoma, system-ui, sans-serif';
      const monoFont = '"JetBrains Mono", ui-monospace, monospace';

      // 4. Header row: Persian market kicker (right) + Currency code & English name (left)
      ctx.direction = 'rtl';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'top';
      ctx.fillStyle = 'rgba(226, 232, 240, 0.84)';
      ctx.font = `500 ${Math.max(17, Math.round(23 * scale))}px ${sansFont}`;
      ctx.fillText(config.botTitle, width - padX, padY);

      ctx.direction = 'ltr';
      ctx.textAlign = 'left';
      ctx.fillStyle = 'rgba(148, 163, 184, 0.92)';
      ctx.font = `600 ${Math.max(17, Math.round(24 * scale))}px ${monoFont}`;
      ctx.fillText(`${currency.code} / ${currency.nameEn}`, padX, padY + Math.round(2 * scale));

      // 5. Currency Persian title + 24h directional delta
      const titleY = Math.round(height * (isVertical ? 0.19 : 0.21));
      ctx.direction = 'rtl';
      ctx.textAlign = 'right';
      ctx.fillStyle = '#F8FAFC';
      ctx.font = `800 ${Math.max(30, Math.round(54 * scale))}px ${sansFont}`;
      ctx.fillText(currency.nameFa, width - padX, titleY);

      const isUp = currency.changePercent >= 0;
      const changeColor = isUp ? '#34D399' : '#F87171';
      const arrow = isUp ? '▲' : '▼';
      const changeLabel = `${arrow} ${formatPercentFa(currency.changePercent)}`;

      ctx.direction = 'ltr';
      ctx.textAlign = 'left';
      ctx.fillStyle = changeColor;
      ctx.font = `700 ${Math.max(20, Math.round(30 * scale))}px ${sansFont}`;
      ctx.fillText(changeLabel, padX, titleY + Math.round(12 * scale));

      // 6. Transparent StarArz Brand Logo (mid-left focal area opposite hero price)
      const priceY = Math.round(height * (isVertical ? 0.44 : 0.49));
      let reservedLeftWidth = Math.round(110 * scale);
      if (config.showBrandLogo && brandLogo) {
        const logoAspect = brandLogo.naturalWidth / Math.max(1, brandLogo.naturalHeight);
        const logoW = Math.round((isVertical ? 148 : 196) * scale);
        const logoH = Math.round(logoW / logoAspect);
        const logoX = padX;
        const logoY = Math.round(priceY - logoH / 2 + 8 * scale);
        reservedLeftWidth = logoW + Math.round(36 * scale);

        // Subtle radial lift behind transparent emblem so deep navy ring reads cleanly on dark backdrops
        const radCx = logoX + logoW * 0.54;
        const radCy = logoY + logoH * 0.5;
        const lift = ctx.createRadialGradient(radCx, radCy, logoH * 0.08, radCx, radCy, logoW * 0.68);
        lift.addColorStop(0, 'rgba(255, 255, 255, 0.15)');
        lift.addColorStop(0.55, 'rgba(226, 232, 240, 0.05)');
        lift.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.fillStyle = lift;
        ctx.beginPath();
        ctx.arc(radCx, radCy, logoW * 0.68, 0, Math.PI * 2);
        ctx.fill();

        ctx.save();
        ctx.shadowColor = 'rgba(0, 0, 0, 0.42)';
        ctx.shadowBlur = Math.round(16 * scale);
        ctx.shadowOffsetY = Math.round(5 * scale);
        ctx.drawImage(brandLogo, logoX, logoY, logoW, logoH);
        ctx.restore();
      } else {
        ctx.direction = 'ltr';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
        ctx.font = `700 ${Math.max(36, Math.round(64 * scale))}px ${monoFont}`;
        ctx.fillText(currency.symbol, padX, priceY);
      }

      // 7. Hero Live Price (Massive Tabular Persian Numerals, auto-fit so it never touches logo)
      const priceText = formatToman(currency.priceToman);
      const digitCount = priceText.length;
      const basePriceSize = digitCount >= 12 ? 72 : digitCount >= 10 ? 86 : digitCount >= 8 ? 100 : 116;
      let priceFontSize = Math.max(40, Math.round(basePriceSize * scale));
      const maxPriceWidth = Math.max(220, width - padX * 2 - reservedLeftWidth);

      ctx.font = `800 ${priceFontSize}px ${sansFont}`;
      const measuredPriceWidth = ctx.measureText(priceText).width;
      if (measuredPriceWidth > maxPriceWidth) {
        priceFontSize = Math.max(36, Math.floor(priceFontSize * (maxPriceWidth / measuredPriceWidth)));
      }

      ctx.save();
      ctx.direction = 'rtl';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.font = `800 ${priceFontSize}px ${sansFont}`;
      ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
      ctx.shadowBlur = Math.round(18 * scale);
      ctx.shadowOffsetY = Math.round(4 * scale);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(priceText, width - padX, priceY);
      ctx.restore();

      // Unit label right beneath price
      ctx.direction = 'rtl';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'top';
      ctx.fillStyle = theme.accentColor;
      ctx.font = `700 ${Math.max(20, Math.round(32 * scale))}px ${sansFont}`;
      ctx.fillText(currency.unitLabelFa, width - padX, priceY + Math.round(priceFontSize * 0.56));

      // 8. Divider line above stats footer
      const dividerY = Math.round(height * (isVertical ? 0.72 : 0.74));
      ctx.beginPath();
      ctx.moveTo(padX, dividerY);
      ctx.lineTo(width - padX, dividerY);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.15)';
      ctx.lineWidth = Math.max(1, 1.2 * scale);
      ctx.stroke();

      // 9. Buy / Sell & 24h Range row
      const statsY = Math.round(height * (isVertical ? 0.77 : 0.785));
      if (config.showBuySell) {
        ctx.direction = 'rtl';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'top';
        ctx.fillStyle = '#E2E8F0';
        ctx.font = `600 ${Math.max(16, Math.round(24 * scale))}px ${sansFont}`;
        ctx.fillText(
          `خرید: ${formatToman(currency.buyToman)}   |   فروش: ${formatToman(currency.sellToman)}`,
          width - padX,
          statsY,
        );
      }

      if (config.showHighLow) {
        ctx.direction = 'rtl';
        ctx.textAlign = isVertical ? 'right' : 'left';
        ctx.textBaseline = 'top';
        ctx.fillStyle = 'rgba(148, 163, 184, 0.92)';
        ctx.font = `500 ${Math.max(15, Math.round(22 * scale))}px ${sansFont}`;
        ctx.fillText(
          `بازه روز: ${formatToman(currency.low24h)} تا ${formatToman(currency.high24h)}`,
          isVertical ? width - padX : padX,
          isVertical ? statsY + Math.round(44 * scale) : statsY,
        );
      }

      // 10. Footer: Jalali Timestamp + Brand Handle
      const footerY = height - padY;
      const { dateFa, timeFa } = getTehranJalaliStamp();

      if (config.showJalaliTime) {
        ctx.direction = 'rtl';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'bottom';
        ctx.fillStyle = 'rgba(148, 163, 184, 0.88)';
        ctx.font = `500 ${Math.max(15, Math.round(22 * scale))}px ${sansFont}`;
        ctx.fillText(`بروزرسانی: ${dateFa}  ·  ساعت ${timeFa}`, width - padX, footerY);
      }

      if (config.showBrandWatermark) {
        ctx.direction = 'ltr';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'bottom';
        ctx.fillStyle = theme.accentColor;
        ctx.font = `600 ${Math.max(16, Math.round(24 * scale))}px ${monoFont}`;
        ctx.fillText(config.channelHandle, padX, footerY);
      }

      setRenderedReady(true);
    }

    drawPoster();
    return () => {
      cancelled = true;
    };
  }, [currency, config, width, height, theme]);

  const handleDownloadPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dataUrl = canvas.toDataURL('image/png');
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = `poster-${currency.code.toLowerCase()}-${width}x${height}.png`;
    link.click();
  };

  return (
    <div className={`relative group ${className}`}>
      <canvas
        ref={canvasRef}
        data-testid={`currency-poster-${currency.code}`}
        data-ready={renderedReady ? 'true' : 'false'}
        aria-label={`پوستر قیمت لحظه‌ای ${currency.nameFa} به مبلغ ${formatToman(currency.priceToman)} ${currency.unitLabelFa}`}
        className="w-full h-auto block rounded-lg bg-slate-900"
      />
      {showDownloadButton && (
        <button
          type="button"
          onClick={handleDownloadPng}
          className="mt-3 inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" aria-hidden="true" />
          <span>دانلود پوستر PNG ({width}×{height})</span>
        </button>
      )}
    </div>
  );
};
