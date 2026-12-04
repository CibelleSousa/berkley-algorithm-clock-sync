'use client';

import { useEffect, useState } from 'react';
import type { SimulationConfig } from '@/types/berkeley';
import './OptionsModal.css';

interface OptionsModalProps {
  /** Configuração atual da simulação para preencher o formulário. */
  readonly initialConfig: SimulationConfig;
  /** Fecha o modal sem alterar a simulação em andamento. */
  readonly onClose: () => void;
  /** Aplica os novos parâmetros e dispara uma nova rodada real no Open MPI. */
  readonly onApply: (nextConfig: SimulationConfig) => void;
}

const MIN_NODES = 1;
const MAX_NODES = 32;

/**
 * Tela 4 (`04 / Simulation Options Modal`): painel retrô aberto sobre a simulação
 * para ajustar `N`, modo (Hora Real vs. Manual), desvio máximo, semente e modo de auditoria.
 */
export function OptionsModal({ initialConfig, onClose, onApply }: OptionsModalProps) {
  const [nodes, setNodes] = useState(initialConfig.nodes);
  const [mode, setMode] = useState<'automatic' | 'manual'>(initialConfig.mode);
  const [manualClocksText, setManualClocksText] = useState(initialConfig.manualClocks.join(', '));
  const [maxDrift, setMaxDrift] = useState(initialConfig.maxDrift);
  const [seed, setSeed] = useState(initialConfig.seed);
  const [playbackMode, setPlaybackMode] = useState<'manual' | 'auto'>(initialConfig.playbackMode);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  function handleNodeStep(delta: number): void {
    setNodes((prev) => Math.min(MAX_NODES, Math.max(MIN_NODES, prev + delta)));
  }

  function handleSubmit(): void {
    const parsedClocks = manualClocksText
      .split(',')
      .map((item) => item.trim())
      .filter((item) => item.length > 0);

    if (mode === 'manual' && parsedClocks.length !== nodes) {
      setErrorMessage(
        `No modo manual, informe exatamente ${nodes} horário(s) separados por vírgula (atual: ${parsedClocks.length}).`
      );
      return;
    }

    setErrorMessage(null);
    onApply({
      nodes,
      mode,
      manualClocks: parsedClocks,
      maxDrift,
      seed: seed.trim(),
      playbackMode,
    });
  }

  return (
    <div className="options-backdrop" role="dialog" aria-modal="true" aria-labelledby="options-title">
      <div className="options-modal">
        <div className="options-modal__header">
          <h2 id="options-title" className="options-modal__title">
            // SIMULATION OPTIONS [OPEN MPI]
          </h2>
          <button
            type="button"
            className="options-modal__close"
            onClick={onClose}
            aria-label="Fechar opções"
          >
            [ X ]
          </button>
        </div>

        <hr className="options-modal__rule" />

        <div className="options-field">
          <div className="options-field__row">
            <span className="options-field__label">NODE COUNT (N)</span>
            <div className="options-stepper">
              <button
                type="button"
                className="options-stepper__btn"
                onClick={() => handleNodeStep(-1)}
                aria-label="Diminuir quantidade de nós"
              >
                [ - ]
              </button>
              <span className="options-stepper__value">{String(nodes).padStart(2, '0')}</span>
              <button
                type="button"
                className="options-stepper__btn"
                onClick={() => handleNodeStep(1)}
                aria-label="Aumentar quantidade de nós"
              >
                [ + ]
              </button>
            </div>
          </div>
          <span className="options-field__helper">
            Suporta qualquer N &gt;= 1 (--oversubscribe automático acima de 16 núcleos)
          </span>
        </div>

        <div className="options-field">
          <div className="options-field__row">
            <span className="options-field__label">CLOCK SOURCE</span>
            <div className="options-radio-group" role="radiogroup" aria-label="Fonte dos relógios">
              <button
                type="button"
                role="radio"
                aria-checked={mode === 'automatic'}
                className={`options-radio-btn ${mode === 'automatic' ? 'options-radio-btn--active' : ''}`}
                onClick={() => setMode('automatic')}
              >
                ({mode === 'automatic' ? '●' : ' '}) REAL PC CLOCK
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={mode === 'manual'}
                className={`options-radio-btn ${mode === 'manual' ? 'options-radio-btn--active' : ''}`}
                onClick={() => setMode('manual')}
              >
                ({mode === 'manual' ? '●' : ' '}) MANUAL --CLOCKS
              </button>
            </div>
          </div>
          <span className="options-field__helper">
            Daemon inicia na hora exata do computador; N-1 nós recebem desvios inteiros
          </span>
        </div>

        {mode === 'manual' ? (
          <div className="options-field">
            <label htmlFor="manual-clocks-input" className="options-field__label">
              MANUAL CLOCKS ({nodes} VALUES, HH:MM OR HH:MM:SS)
            </label>
            <input
              id="manual-clocks-input"
              type="text"
              className="options-input"
              value={manualClocksText}
              onChange={(event) => setManualClocksText(event.target.value)}
              placeholder="Ex.: 03:00, 02:50, 03:25"
            />
          </div>
        ) : (
          <>
            <div className="options-field">
              <div className="options-field__row">
                <label htmlFor="max-drift-range" className="options-field__label">
                  MAX RANDOM DRIFT
                </label>
                <div className="options-stepper">
                  <input
                    id="max-drift-range"
                    type="range"
                    min={0}
                    max={120}
                    step={5}
                    value={maxDrift}
                    onChange={(event) => setMaxDrift(Number(event.target.value))}
                    className="options-range"
                  />
                  <span className="options-stepper__value">± {maxDrift} MIN</span>
                </div>
              </div>
              <span className="options-field__helper">
                Amplitude máxima dos atrasos/adiantamentos sorteados em minutos inteiros
              </span>
            </div>

            <div className="options-field">
              <div className="options-field__row">
                <label htmlFor="seed-input" className="options-field__label">
                  RANDOM SEED (OPTIONAL)
                </label>
                <input
                  id="seed-input"
                  type="text"
                  className="options-input options-input--short"
                  value={seed}
                  onChange={(event) => setSeed(event.target.value)}
                  placeholder="LIVRE"
                />
              </div>
              <span className="options-field__helper">
                Deixe vazio para sorteio livre ou informe um inteiro para repetir/auditar
              </span>
            </div>
          </>
        )}

        <div className="options-field">
          <div className="options-field__row">
            <span className="options-field__label">AUDIT &amp; PHASE CONTROL</span>
            <div className="options-radio-group" role="radiogroup" aria-label="Controle de fases">
              <button
                type="button"
                role="radio"
                aria-checked={playbackMode === 'manual'}
                className={`options-radio-btn ${playbackMode === 'manual' ? 'options-radio-btn--active' : ''}`}
                onClick={() => setPlaybackMode('manual')}
              >
                ({playbackMode === 'manual' ? '●' : ' '}) MANUAL CLICK
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={playbackMode === 'auto'}
                className={`options-radio-btn ${playbackMode === 'auto' ? 'options-radio-btn--active' : ''}`}
                onClick={() => setPlaybackMode('auto')}
              >
                ({playbackMode === 'auto' ? '●' : ' '}) AUTO PLAY
              </button>
            </div>
          </div>
          <span className="options-field__helper">
            Escolha avançar fase por fase clicando ou executar animação automática contínua
          </span>
        </div>

        {errorMessage ? <div className="options-modal__error">{errorMessage}</div> : null}

        <hr className="options-modal__rule" />

        <div className="options-modal__actions">
          <button type="button" className="options-btn options-btn--secondary" onClick={onClose}>
            CANCEL
          </button>
          <button type="button" className="options-btn options-btn--primary" onClick={handleSubmit}>
            APPLY &amp; RUN OPEN MPI &gt;
          </button>
        </div>
      </div>
    </div>
  );
}
