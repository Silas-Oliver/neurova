import SpotlightCard from '../reactbits/SpotlightCard.jsx';

const PLAIN = { '--spotlight-card-border': 'transparent', '--spotlight-card-shadow': 'none' };

/** A white card whose outline lights up green near the pointer. The inside stays as it is. */
export default function OutlineCard(props) {
  return (
    <SpotlightCard spotlightColor="#2f6e63" intensity={0} borderGlow={0.42} spotlightSize={260} proximity={90} style={PLAIN} {...props} />
  );
}
