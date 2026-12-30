// Hands out the picture at the top of the README. GitHub's own copy may be kept by browsers,
// and Zen, Firefox and Safari keep it with its animation already played, so a refresh shows
// only the end. This copy may not be kept, so it plays every time.
import banner from '../../design/brand/banner.svg';

export default {
  fetch(request) {
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response(null, { status: 405 });
    return new Response(request.method === 'HEAD' ? null : banner, {
      headers: {
        'Content-Type': 'image/svg+xml; charset=utf-8',
        'Cache-Control': 'no-store, no-cache, max-age=0, must-revalidate',
        'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
        'X-Content-Type-Options': 'nosniff'
      }
    });
  }
};
