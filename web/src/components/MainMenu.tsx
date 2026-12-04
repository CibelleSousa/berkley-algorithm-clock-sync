'use client';

import { useEffect, useState } from 'react';
import type { SimulationConfig } from '@/types/berkeley';
import { CrtShell } from './CrtShell';
import './MainMenu.css';

interface MenuOptionItem {
  readonly id: string;
  readonly label: string;
  readonly openOptionsOnStart: boolean;
  readonly preset: SimulationConfig;
}

const MENU_OPTIONS: readonly MenuOptionItem[] = [
  {
    id: 'auto-real-pc',
    label: 'AUTO SYNC (REAL PC CLOCK)',
    openOptionsOnStart: false,
    preset: {
      nodes: 4,
      mode: 'automatic',
      manualClocks: ['03:00', '02:50', '03:25', '03:10'],
      maxDrift: 30,
      seed: '',
      playbackMode: 'manual',
    },
  },
  {
    id: 'slide-8',
    label: 'SLIDE 8 — CLASS EXAMPLE (3 NODES)',
    openOptionsOnStart: false,
    preset: {
      nodes: 3,
      mode: 'manual',
      manualClocks: ['03:00', '02:50', '03:25'],
      maxDrift: 30,
      seed: '',
      playbackMode: 'manual',
    },
  },
  {
    id: 'slide-12',
    label: 'SLIDE 12 — EXERCISE 202310768 (4 NODES)',
    openOptionsOnStart: false,
    preset: {
      nodes: 4,
      mode: 'manual',
      manualClocks: ['18:00', '17:12', '19:08', '16:32'],
      maxDrift: 30,
      seed: '',
      playbackMode: 'manual',
    },
  },
  {
    id: 'custom',
    label: 'CUSTOM CLOCKS (--CLOCKS MANUAL)',
    openOptionsOnStart: true,
    preset: {
      nodes: 4,
      mode: 'manual',
      manualClocks: ['18:00', '17:12', '19:08', '16:32'],
      maxDrift: 30,
      seed: '',
      playbackMode: 'manual',
    },
  },
];

interface MainMenuProps {
  /** Callback acionado ao escolher uma das opções da CLI no menu retrô. */
  readonly onSelectOption: (config: SimulationConfig, openOptionsModal: boolean) => void;
}

/**
 * Tela 2 (`02 / Main Menu`): menu retrô inspirado no `NUE 2020`, navegável por teclado
 * (`ArrowUp`, `ArrowDown`, `Enter`) e por mouse, mapeado diretamente às opções da CLI.
 */
export function MainMenu({ onSelectOption }: MainMenuProps) {
  const [selectedIndex, setSelectedIndex] = useState(1);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'ArrowUp') {
        event.preventDefault();
        setSelectedIndex((prev) => (prev - 1 + MENU_OPTIONS.length) % MENU_OPTIONS.length);
      } else if (event.key === 'ArrowDown') {
        event.preventDefault();
        setSelectedIndex((prev) => (prev + 1) % MENU_OPTIONS.length);
      } else if (event.key === 'Enter' || event.key === 'ArrowRight') {
        event.preventDefault();
        const chosen = MENU_OPTIONS[selectedIndex];
        onSelectOption(chosen.preset, chosen.openOptionsOnStart);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedIndex, onSelectOption]);

  return (
    <CrtShell headerRight={<span className="menu-play-hint">PLAY &gt;</span>}>
      <nav className="main-menu" aria-label="Menu principal de modos de sincronização">
        <h1 className="main-menu__title">-------- MENU --------</h1>

        <ul className="main-menu__list">
          {MENU_OPTIONS.map((item, index) => {
            const isActive = index === selectedIndex;
            return (
              <li key={item.id}>
                <button
                  type="button"
                  className={`main-menu__option ${isActive ? 'main-menu__option--active' : ''}`}
                  onMouseEnter={() => setSelectedIndex(index)}
                  onFocus={() => setSelectedIndex(index)}
                  onClick={() => onSelectOption(item.preset, item.openOptionsOnStart)}
                >
                  {item.label}
                </button>
              </li>
            );
          })}
        </ul>

        <hr className="main-menu__divider" />

        <div className="main-menu__legend" aria-label="Atalhos de teclado">
          <span>SELECT  :  ▲ ▼ KEY  /  MOUSE HOVER</span>
          <span>CONFIRM :  &gt;  /  ENTER KEY</span>
          <span>ENGINE  :  OPEN MPI NATIVE C  (MPI_SEND / MPI_RECV)</span>
        </div>
      </nav>
    </CrtShell>
  );
}
