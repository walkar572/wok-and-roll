import { QRCodeSVG } from 'qrcode.react';
import { useLocation } from 'react-router-dom';
import { useI18n } from '../../i18n';

/**
 * The address of the site for the QR code: VITE_PUBLIC_SITE_URL when the build has it (the public
 * address; on localhost a phone could not open 127.0.0.1), else the address the page is open at.
 */
function siteUrl(): string {
  const configured = import.meta.env.VITE_PUBLIC_SITE_URL?.trim();
  return (configured || window.location.origin).replace(/\/+$/, '');
}

/**
 * "Open on your phone": a QR code of the page that is open now (path and query), in the footer of
 * a tablet or a computer; a phone does not need it, so it is hidden there (CSS). Always dark on
 * white, also in a dark theme: not every camera reads a light code on a dark background.
 */
export function PhoneQr() {
  const { t } = useI18n();
  const { pathname, search } = useLocation();
  const url = siteUrl() + pathname + search;

  return (
    <figure className="phone-qr">
      <QRCodeSVG
        className="phone-qr__code"
        value={url}
        size={104}
        level="M"
        marginSize={2}
        bgColor="#ffffff"
        fgColor="#201f1b"
        role="img"
        aria-label={t('nav.qrLabel', { url })}
      />
      <figcaption className="phone-qr__text">
        <strong>{t('nav.qrTitle')}</strong>
        <span>{t('nav.qrText')}</span>
      </figcaption>
    </figure>
  );
}
