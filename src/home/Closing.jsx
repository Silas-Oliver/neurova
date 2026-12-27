import VariableProximity from '../reactbits/VariableProximity.jsx';
import { useReducedMotion } from './neurova.js';
import PageLink from './PageLink.jsx';

const WEIGHT = "'wght' 700";

export default function Closing() {
  const reduced = useReducedMotion();
  return (
    <section className="ec-cta">
      <h2>
        Ready To See
        <br />
        What It Reads?
      </h2>
      <PageLink className="btn btn-pill" to="test-menu">
        Open the test menu <span className="btn-arrow">→</span>
      </PageLink>
      <span className="ec-ghost" aria-hidden="true">
        <VariableProximity
          label="NEUROVA"
          fromFontVariationSettings={WEIGHT}
          toFontVariationSettings={WEIGHT}
          fromColor="rgba(255,255,255,0.055)"
          toColor="rgba(142,216,183,0.78)"
          radius={260}
          falloff="linear"
          lift={reduced ? 0 : 0.05}
        />
      </span>
    </section>
  );
}
