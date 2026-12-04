'use client';

import { useEffect, useState } from 'react';
import { BerkeleyLogo } from './BerkeleyLogo';
import { CrtShell } from './CrtShell';
import './BootScreen.css';

interface BootScreenProps {
  /** Callback acionado ao concluir o carregamento inicial (ou ao pular via clique/tecla). */
  readonly onComplete: () => void;
}

/**
 * Tela 1 (`01 / Boot & Loading`): apresenta a identidade `BERKELEY89` e a barra de boot
 * inspirada em interfaces CRT de 1984 antes de abrir o Menu Principal.
 */
export function BootScreen({ onComplete }: BootScreenProps) {
  const [progress, setProgress] = useState(14);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setProgress((current) => {
        if (current >= 100) {
          window.clearInterval(timer);
          return 100;
        }
        return Math.min(100, current + 14);
      });
    }, 240);

    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (progress < 100) {
      return;
    }
    const timeout = window.setTimeout(onComplete, 260);
    return () => window.clearTimeout(timeout);
  }, [progress, onComplete]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        onComplete();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onComplete]);

  return (
    <CrtShell
      showFooterLogo={false}
      footerLeftText="CIBELLE SOUSA // UESC"
      headerRight={<span className="boot-header-status">OPEN MPI 5.0 // CLOCK SYNC KERNEL</span>}
    >
      <section className="boot-stage" aria-label="Tela de inicialização BERKELEY89">
        <BerkeleyLogo size="large" />

        <div className="boot-loader">
          <span className="boot-loader__label">LOADING...</span>
          <div
            className="boot-loader__track"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress}
            aria-label="Inicializando sistema BERKELEY89"
          >
            <div className="boot-loader__fill" style={{ width: `${progress}%` }} />
          </div>
          <span className="boot-loader__caption">
            INITIALIZING MPI_COMM_WORLD &amp; NODE CLOCKS...
          </span>
          <button type="button" className="boot-skip-button" onClick={onComplete}>
            [ PRESS ENTER TO SKIP ]
          </button>
        </div>
      </section>
    </CrtShell>
  );
}
