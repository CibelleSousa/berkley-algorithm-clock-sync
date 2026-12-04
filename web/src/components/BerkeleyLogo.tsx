import './BerkeleyLogo.css';

interface BerkeleyLogoProps {
  /** Variante dimensional do logo: `large` (tela de Boot) ou `compact` (rodapé). */
  readonly size: 'large' | 'compact';
}

/**
 * Identidade visual `BERKELEY89` (`アメリカ製1989`) com recorte horizontal de scanlines
 * inspirado em interfaces retrô de 1984/1989.
 */
export function BerkeleyLogo({ size }: BerkeleyLogoProps) {
  return (
    <div className={`berkeley-logo berkeley-logo--${size}`} aria-label="BERKELEY89">
      <div className="berkeley-logo__wordline">
        <span className="berkeley-logo__word">BERKELEY</span>
        <span className="berkeley-logo__year">89</span>
      </div>
      <span className="berkeley-logo__subtitle">アメリカ製1989</span>
    </div>
  );
}
