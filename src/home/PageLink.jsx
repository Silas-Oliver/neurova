import { goTo } from './neurova.js';

export default function PageLink({ to, ...rest }) {
  return <a href={`#${to}`} onClick={goTo(to)} {...rest} />;
}
