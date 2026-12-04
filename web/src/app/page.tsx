'use client';

import { useState } from 'react';

/**
 * Página inicial mínima da Etapa F1 para validar a integração Next.js -> `/api/sync` -> Open MPI real.
 */
export default function HomePage() {
  const [output, setOutput] = useState<string>('Aguardando teste de conexão com Open MPI...');
  const [loading, setLoading] = useState(false);

  async function testOpenMpiBridge(): Promise<void> {
    setLoading(true);
    try {
      const response = await fetch('/api/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nodes: 3,
          mode: 'manual',
          clocks: ['03:00', '02:50', '03:25'],
        }),
      });
      const data = await response.json();
      setOutput(JSON.stringify(data, null, 2));
    } catch (error) {
      setOutput(`Erro ao conectar com o Route Handler /api/sync: ${String(error)}`);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="f1-check-shell">
      <h1>BERKELEY89 // STAGE F1 NEXT.JS + OPEN MPI CHECK</h1>
      <button
        type="button"
        className="f1-check-button"
        onClick={testOpenMpiBridge}
        disabled={loading}
      >
        {loading ? 'EXECUTING MPIRUN...' : 'TEST REAL OPEN MPI (SLIDE 8)'}
      </button>
      <pre className="f1-check-output">{output}</pre>
    </main>
  );
}
