// Hands out the built files, and sends anybody who came without https to the same address
// with it, so nobody signs in over an open connection.
export default {
  fetch(request, env) {
    const url = new URL(request.url);
    if (url.protocol === 'http:' && url.hostname !== 'localhost') {
      url.protocol = 'https:';
      return Response.redirect(url, 301);
    }
    return env.FILES.fetch(request);
  }
};
