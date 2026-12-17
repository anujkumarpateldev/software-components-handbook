/** Line illustrations for topic banners, one per category. White strokes on the gradient. */
export default function TopicArt({ category }: { category: string }) {
  const common = { fill: 'none', stroke: 'currentColor', strokeWidth: 2.2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  const art: Record<string, React.ReactNode> = {
    security: (
      <g {...common}>
        <rect x="38" y="62" width="74" height="58" rx="10" />
        <path d="M54 62V46a21 21 0 0 1 42 0v16" />
        <circle cx="75" cy="86" r="7" />
        <path d="M75 93v11" />
        <path d="M124 40l14-6M128 56h16M124 72l14 6" opacity=".7" />
        <path d="M16 40l12 4M12 60h14M16 80l12-4" opacity=".7" />
      </g>
    ),
    'networking-fundamentals': (
      <g {...common}>
        <circle cx="30" cy="40" r="10" /><circle cx="120" cy="36" r="10" /><circle cx="75" cy="80" r="12" />
        <circle cx="34" cy="116" r="10" /><circle cx="124" cy="112" r="10" />
        <path d="M38 46l28 26M112 42l-28 30M42 110l24-20M116 106l-31-18M40 40h70" />
      </g>
    ),
    'traffic-servers': (
      <g {...common}>
        <rect x="40" y="24" width="72" height="26" rx="6" /><rect x="40" y="60" width="72" height="26" rx="6" /><rect x="40" y="96" width="72" height="26" rx="6" />
        <circle cx="54" cy="37" r="3" /><circle cx="54" cy="73" r="3" /><circle cx="54" cy="109" r="3" />
        <path d="M70 37h28M70 73h28M70 109h28" opacity=".7" />
        <path d="M10 73h22M120 37h22M120 109h22" opacity=".7" />
      </g>
    ),
    'caching-data': (
      <g {...common}>
        <ellipse cx="75" cy="34" rx="40" ry="12" /><path d="M35 34v70c0 7 18 12 40 12s40-5 40-12V34" />
        <path d="M35 70c0 7 18 12 40 12s40-5 40-12" />
        <path d="M80 50l-12 20h14l-10 20" />
      </g>
    ),
    'messaging-streaming': (
      <g {...common}>
        <rect x="20" y="58" width="22" height="30" rx="4" /><rect x="50" y="58" width="22" height="30" rx="4" /><rect x="80" y="58" width="22" height="30" rx="4" opacity=".7" /><rect x="110" y="58" width="22" height="30" rx="4" opacity=".45" />
        <path d="M20 40h112M118 32l14 8-14 8" /><path d="M20 106h112" opacity=".6" />
      </g>
    ),
    'cloud-infrastructure': (
      <g {...common}>
        <path d="M44 100h66a22 22 0 0 0 0-44 32 32 0 0 0-61-6 24 24 0 0 0-5 50z" />
        <path d="M60 116v14M75 116v14M90 116v14" opacity=".7" />
      </g>
    ),
    concepts: (
      <g {...common}>
        <path d="M75 30a42 42 0 1 1-38 24" /><path d="M30 44l7 10 11-5" />
        <circle cx="75" cy="72" r="6" />
        <path d="M75 40v10M75 94v10M43 72h10M97 72h10" opacity=".7" />
      </g>
    ),
  };
  return (
    <svg className="topic-art" viewBox="0 0 150 140" aria-hidden="true">
      {art[category] ?? art.security}
    </svg>
  );
}
