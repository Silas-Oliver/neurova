import { useEffect, useState } from 'react';

// Four places: #/patients, #/patients/<id>, #/account and #/contact.
const read = () => {
  const [, place, id] = location.hash.split('/');
  return place === 'account' || place === 'contact' ? { place } : { place: 'patients', id: id ? decodeURIComponent(id) : '' };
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
