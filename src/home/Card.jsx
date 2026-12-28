import SpotlightCard from '../reactbits/SpotlightCard.jsx';

// On white, a pale green light disappears, so light cards are lit in the brand green.
const TONES = {
  light: { spotlightColor: '#2f6e63', intensity: 0.075, borderGlow: 0.42 },
  mid: { spotlightColor: '#d6f4e6', intensity: 0.12, borderGlow: 0.4 },
  dark: { spotlightColor: '#8ed8b7', intensity: 0.095, borderGlow: 0.4 }
};
const PLAIN = { '--spotlight-card-border': 'transparent', '--spotlight-card-shadow': 'none' };

/** A card that catches the light of the pointer. Its look comes from className. */
export default function Card({ tone = 'dark', ...rest }) {
  return <SpotlightCard {...TONES[tone]} spotlightSize={260} proximity={90} style={PLAIN} {...rest} />;
}
