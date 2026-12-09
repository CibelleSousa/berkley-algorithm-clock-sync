'use client';

import { useCallback, useEffect, useState } from 'react';
import { BootScreen } from '@/components/BootScreen';
import { MainMenu } from '@/components/MainMenu';
import { SimulationScreen } from '@/components/SimulationScreen';
import type {
  AppScreen,
  SimulationConfig,
  SimulationPhase,
  SyncExecutionResponse,
} from '@/types/berkeley';

const INITIAL_CONFIG: SimulationConfig = {
  nodes: 3,
  mode: 'manual',
  manualClocks: ['03:00', '02:50', '03:25'],
  maxDrift: 30,
  seed: '',
  playbackMode: 'manual',
};

const PHASE_SEQUENCE: readonly SimulationPhase[] = ['phaseA', 'phaseB', 'phaseC', 'audit'];

/**
 * Orquestrador principal da aplicação BERKELEY89 controlando a navegação entre
 * Boot, Menu Principal e Simulação conectada ao Open MPI real via `/api/sync`.
 */
export default function HomePage() {
  const [screen, setScreen] = useState<AppScreen>('boot');
  const [config, setConfig] = useState<SimulationConfig>(INITIAL_CONFIG);
  const [data, setData] = useState<SyncExecutionResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activePhase, setActivePhase] = useState<SimulationPhase>('phaseA');
  const [optionsOpen, setOptionsOpen] = useState(false);

  const runOpenMpiSync = useCallback(async (targetConfig: SimulationConfig) => {
    setLoading(true);
    setError(null);
    setActivePhase('phaseA');

    try {
      const response = await fetch('/api/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nodes: targetConfig.nodes,
          mode: targetConfig.mode,
          clocks: targetConfig.mode === 'manual' ? targetConfig.manualClocks : undefined,
          maxDrift: targetConfig.mode === 'automatic' ? targetConfig.maxDrift : undefined,
          seed:
            targetConfig.mode === 'automatic' && targetConfig.seed.length > 0
              ? Number(targetConfig.seed)
              : undefined,
        }),
      });

      const body = (await response.json()) as SyncExecutionResponse & { error?: string };
      if (!response.ok) {
        throw new Error(body.error ?? 'Falha ao executar sincronização Open MPI.');
      }

      setData(body);
    } catch (err) {
      setData(null);
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (screen !== 'simulation' || config.playbackMode !== 'auto' || !data || optionsOpen) {
      return;
    }

    const currentIndex = PHASE_SEQUENCE.indexOf(activePhase);
    if (currentIndex >= PHASE_SEQUENCE.length - 1) {
      return;
    }

    const timer = window.setTimeout(() => {
      setActivePhase(PHASE_SEQUENCE[currentIndex + 1]);
    }, 4200);

    return () => window.clearTimeout(timer);
  }, [screen, config.playbackMode, data, activePhase, optionsOpen]);

  const handleBootComplete = useCallback(() => {
    setScreen('menu');
  }, []);

  const handleSelectMenuOption = useCallback(
    (nextConfig: SimulationConfig, openOptionsModal: boolean) => {
      setConfig(nextConfig);
      setScreen('simulation');

      if (openOptionsModal) {
        setOptionsOpen(true);
      } else {
        setOptionsOpen(false);
        void runOpenMpiSync(nextConfig);
      }
    },
    [runOpenMpiSync]
  );

  const handleApplyOptions = useCallback(
    (nextConfig: SimulationConfig) => {
      setConfig(nextConfig);
      setOptionsOpen(false);
      void runOpenMpiSync(nextConfig);
    },
    [runOpenMpiSync]
  );

  if (screen === 'boot') {
    return <BootScreen onComplete={handleBootComplete} />;
  }

  if (screen === 'menu') {
    return <MainMenu onSelectOption={handleSelectMenuOption} />;
  }

  return (
    <SimulationScreen
      config={config}
      data={data}
      loading={loading}
      error={error}
      activePhase={activePhase}
      optionsOpen={optionsOpen}
      onPhaseChange={setActivePhase}
      onToggleOptions={setOptionsOpen}
      onApplyConfig={handleApplyOptions}
      onBackToMenu={() => setScreen('menu')}
    />
  );
}
