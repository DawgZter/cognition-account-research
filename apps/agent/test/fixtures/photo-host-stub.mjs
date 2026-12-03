// Preloaded into a test server with NODE_OPTIONS=--import. Stands in for the photo hosts, so a server
// under test copies a few bytes of image and never reaches LinkedIn, Crustdata or Context.dev.
const real = globalThis.fetch;
const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
globalThis.fetch = async (input, init) => {
  let host = '';
  try {
    host = new URL(typeof input === 'string' || input instanceof URL ? input : input.url).host;
  } catch {
    /* Not a URL this stub knows. */
  }
  if (host.endsWith('.licdn.com') || host.endsWith('.amazonaws.com') || host === 'media.brand.dev') return new Response(jpeg, { headers: { 'content-type': 'image/jpeg' } });
  return real(input, init);
};
