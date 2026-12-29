import { useEffect, useState } from 'react';

// Three places: #/patients, #/patients/<id> and #/account.
const read = () => {
  const [, place, id] = location.hash.split('/');
  return place === 'account' ? { place } : { place: 'patients', id: id ? decodeURIComponent(id) : '' };
};
export function useRoute() {
  const [route, set] = useState(read);
  useEffect(() => {
    const on = () => { set(read()); scrollTo(0, 0); };
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  }, []);
  return route;
}
export const linkTo = id => '#/patients/' + encodeURIComponent(id);
