import './BlueprintMonitor.css';

interface BlueprintMonitorProps {
  /** Rótulo superior do processo dentro da tela (ex.: `NODE 00 // TIME DAEMON`). */
  readonly roleLabel: string;
  /** Horário formatado `HH:MM:SS` exibido no display central do monitor. */
  readonly clockDisplay: string;
  /** Linha inferior de telemetria em minutos (ex.: `1080 MIN | OFFSET: 0 MIN`). */
  readonly telemetryLine: string;
  /** Destaca visualmente o monitor quando ele representa o Daemon de Tempo. */
  readonly isDaemon?: boolean;
  /** Destaca o display quando o relógio já está sincronizado na Fase (c) / Auditoria. */
  readonly isSynced?: boolean;
  /** Versão reduzida utilizada automaticamente quando há muitos nós (`N > 4`). */
  readonly compact?: boolean;
}

/**
 * Monitor CRT retrô desenhado em linhas técnicas verde-fósforo estilo blueprint,
 * fiel ao componente refinado no Figma (moldura dupla chanfrada, tela curva,
 * 4 botões frontais, LED de energia e base pedestal simétrica).
 */
export function BlueprintMonitor({
  roleLabel,
  clockDisplay,
  telemetryLine,
  isDaemon = false,
  isSynced = false,
  compact = false,
}: BlueprintMonitorProps) {
  const classes = [
    'bp-monitor',
    isDaemon ? 'bp-monitor--daemon' : '',
    isSynced ? 'bp-monitor--synced' : '',
    compact ? 'bp-monitor--compact' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <article className={classes} aria-label={`${roleLabel}: ${clockDisplay}`}>
      <svg
        className="bp-monitor__svg"
        viewBox="0 0 340 292"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        {/* Marcas de registro técnico blueprint */}
        <path d="M10 18H20M15 13V23" stroke="#1C7A45" strokeWidth="1" />
        <path d="M320 18H330M325 13V23" stroke="#1C7A45" strokeWidth="1" />
        <path d="M24 10H316" stroke="#0F4024" strokeWidth="1" strokeDasharray="4 4" />

        {/* Moldura frontal externa e degrau interno */}
        <rect
          x="34"
          y="24"
          width="272"
          height="198"
          rx="6"
          fill="#05180D"
          stroke={isSynced ? '#5CFF3B' : '#38FF88'}
          strokeWidth="2"
        />
        <rect
          x="40"
          y="30"
          width="260"
          height="186"
          rx="4"
          stroke="#1C7A45"
          strokeWidth="1"
        />

        {/* Linhas diagonais de profundidade do chanfro interno */}
        <path d="M48 38 L62 50" stroke="#38FF88" strokeWidth="1.2" />
        <path d="M292 38 L278 50" stroke="#38FF88" strokeWidth="1.2" />
        <path d="M48 192 L62 180" stroke="#38FF88" strokeWidth="1.2" />
        <path d="M292 192 L278 180" stroke="#38FF88" strokeWidth="1.2" />
        <rect
          x="48"
          y="38"
          width="244"
          height="154"
          rx="5"
          fill="#031008"
          stroke="#1C7A45"
          strokeWidth="1.2"
        />

        {/* Vidro curvo interno do tubo CRT */}
        <path
          d="M62 50 Q170 43 278 50 Q284 115 278 180 Q170 187 62 180 Q56 115 62 50 Z"
          fill="#020D06"
          stroke={isSynced ? '#5CFF3B' : '#2EFFC0'}
          strokeWidth="1.8"
        />
        <path
          d="M72 58 Q170 53 268 58"
          stroke="#2EFFC0"
          strokeOpacity="0.28"
          strokeWidth="1"
        />
        <path
          d="M66 84 H274 M66 115 H274 M66 146 H274"
          stroke="#38FF88"
          strokeOpacity="0.09"
          strokeWidth="1"
        />

        {/* Detalhes inferiores da moldura: etiqueta, 4 botões circulares, chave e LED */}
        <rect x="52" y="202" width="44" height="9" rx="1.5" stroke="#1C7A45" strokeWidth="1" />
        <line
          x1="58"
          y1="206.5"
          x2="90"
          y2="206.5"
          stroke="#38FF88"
          strokeWidth="1"
          strokeDasharray="6 3"
        />
        <circle cx="216" cy="206" r="3.5" stroke="#38FF88" strokeWidth="1.2" />
        <circle cx="230" cy="206" r="3.5" stroke="#38FF88" strokeWidth="1.2" />
        <circle cx="244" cy="206" r="3.5" stroke="#38FF88" strokeWidth="1.2" />
        <circle cx="258" cy="206" r="3.5" stroke="#38FF88" strokeWidth="1.2" />
        <rect x="272" y="202" width="12" height="8" rx="1" stroke="#38FF88" strokeWidth="1.2" />
        <circle cx="291" cy="206" r="2.5" fill={isSynced ? '#5CFF3B' : '#2EFFC0'} />

        {/* Pescoço e base pedestal limpa e simétrica (conforme refinamento no Figma) */}
        <path
          d="M126 222 L138 250 H202 L214 222 Z"
          fill="#04150B"
          stroke="#38FF88"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <path
          d="M96 262 L114 250 H226 L244 262 V276 H96 Z"
          fill="#05180D"
          stroke="#38FF88"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <line x1="96" y1="264" x2="244" y2="264" stroke="#1C7A45" strokeWidth="1" />
        <line
          x1="68"
          y1="284"
          x2="272"
          y2="284"
          stroke="#1C7A45"
          strokeWidth="1"
          strokeDasharray="6 4"
        />
      </svg>

      <div className="bp-monitor__screen-overlay">
        <span className="bp-monitor__role">{roleLabel}</span>
        <span className="bp-monitor__clock">{clockDisplay}</span>
        <span className="bp-monitor__telemetry">{telemetryLine}</span>
      </div>
    </article>
  );
}
