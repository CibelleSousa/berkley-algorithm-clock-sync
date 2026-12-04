import type { Metadata } from 'next';
import {
  IBM_Plex_Mono,
  Noto_Sans_JP,
  Orbitron,
  Share_Tech_Mono,
  VT323,
} from 'next/font/google';
import type { ReactNode } from 'react';
import './globals.css';

const orbitron = Orbitron({
  subsets: ['latin'],
  weight: ['800', '900'],
  variable: '--font-orbitron',
});

const notoSansJp = Noto_Sans_JP({
  subsets: ['latin'],
  weight: ['500', '700'],
  variable: '--font-jp',
});

const shareTechMono = Share_Tech_Mono({
  subsets: ['latin'],
  weight: '400',
  variable: '--font-tech',
});

const vt323 = VT323({
  subsets: ['latin'],
  weight: '400',
  variable: '--font-vt323',
});

const ibmPlexMono = IBM_Plex_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '700'],
  variable: '--font-plex',
});

export const metadata: Metadata = {
  title: 'BERKELEY89 — Open MPI Clock Synchronization',
  description:
    'Interface retrô CRT para visualização e auditoria do Algoritmo de Berkeley em Open MPI.',
};

/**
 * Layout raiz da aplicação Next.js responsável por disponibilizar as fontes retrô e estilos globais.
 */
export default function RootLayout({ children }: { readonly children: ReactNode }) {
  const fontVariables = [
    orbitron.variable,
    notoSansJp.variable,
    shareTechMono.variable,
    vt323.variable,
    ibmPlexMono.variable,
  ].join(' ');

  return (
    <html lang="pt-BR" className={fontVariables}>
      <body>{children}</body>
    </html>
  );
}
