'use client';

import { type ReactNode, useEffect, useState } from 'react';
import { BerkeleyLogo } from './BerkeleyLogo';
import './CrtShell.css';

interface CrtShellProps {
  /** Conteúdo principal central exibido dentro da tela CRT. */
  readonly children: ReactNode;
  /** Elemento opcional exibido no centro do cabeçalho superior. */
  readonly headerCenter?: ReactNode;
  /** Elemento opcional exibido no canto superior direito (ex.: botão `OPTIONS`). */
  readonly headerRight?: ReactNode;
  /** Exibe o logo compacto `BERKELEY89` no centro do rodapé (padrão `true`). */
  readonly showFooterLogo?: boolean;
  /** Texto opcional no canto inferior esquerdo (padrão `CIBELLE SOUSA`). */
  readonly footerLeftText?: string;
}

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

/**
 * Formata a data e hora atual do sistema no formato retrô `HH:MM:SS AM/PM | MON DD YYYY`.
 */
function formatHeaderTimestamp(date: Date): string {
  const hours24 = date.getHours();
  const period = hours24 >= 12 ? 'PM' : 'AM';
  const hours12 = hours24 % 12 || 12;
  const hh = String(hours12).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  const ss = String(date.getSeconds()).padStart(2, '0');
  const month = MONTHS[date.getMonth()];
  const day = String(date.getDate()).padStart(2, '0');
  const year = date.getFullYear();

  return `${hh}:${mm}:${ss} ${period} | ${month} ${day} ${year}`;
}

/**
 * Moldura global de monitor CRT antigo com oclusão oval, matriz sutil de pontinhos ovais,
 * scanlines, relógio ao vivo no cabeçalho e rodapé padronizado.
 */
export function CrtShell({
  children,
  headerCenter,
  headerRight,
  showFooterLogo = true,
  footerLeftText = 'CIBELLE SOUSA',
}: CrtShellProps) {
  const [timestamp, setTimestamp] = useState<string>('--:--:-- -- | --- -- ----');

  useEffect(() => {
    const updateClock = () => setTimestamp(formatHeaderTimestamp(new Date()));
    updateClock();
    const intervalId = window.setInterval(updateClock, 1000);
    return () => window.clearInterval(intervalId);
  }, []);

  return (
    <div className="crt-viewport">
      <div className="crt-screen">
        <div className="crt-screen__dot-matrix" aria-hidden="true" />
        <div className="crt-screen__scanlines" aria-hidden="true" />
        <div className="crt-screen__vignette" aria-hidden="true" />

        {/* Oclusão oval curva em SVG preservando proporção orgânica em qualquer resolução */}
        <svg
          className="crt-screen__occlusion"
          viewBox="0 0 1440 1024"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path
            fillRule="evenodd"
            clipRule="evenodd"
            d="M0 0 H1440 V1024 H0 Z M48 42 Q720 14 1392 42 Q1422 512 1392 982 Q720 1010 48 982 Q18 512 48 42 Z"
            fill="#010402"
          />
          <path
            d="M48 42 Q720 14 1392 42 Q1422 512 1392 982 Q720 1010 48 982 Q18 512 48 42 Z"
            fill="none"
            stroke="#38FF88"
            strokeOpacity="0.48"
            strokeWidth="2"
          />
          <path
            d="M58 52 Q720 26 1382 52 Q1410 512 1382 972 Q720 998 58 972 Q30 512 58 52 Z"
            fill="none"
            stroke="#2EFFC0"
            strokeOpacity="0.16"
            strokeWidth="1"
          />
        </svg>

        <header className="crt-header">
          <div className="crt-header__clock">{timestamp}</div>
          <div className="crt-header__center">{headerCenter}</div>
          <div className="crt-header__right">{headerRight}</div>
        </header>

        <main className="crt-content">{children}</main>

        <footer className="crt-footer">
          <div className="crt-footer__left">{footerLeftText}</div>
          <div className="crt-footer__center">
            {showFooterLogo ? <BerkeleyLogo size="compact" /> : null}
          </div>
          <div className="crt-footer__right">Version 1.1</div>
        </footer>
      </div>
    </div>
  );
}
