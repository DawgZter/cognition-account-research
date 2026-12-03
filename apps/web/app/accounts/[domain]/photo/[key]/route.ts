// Serves a saved portrait, for a published person or an org chart row, from the account store. The image was copied once by the agent,
// so the browser never loads anything from LinkedIn and the picture outlives the provider's link.
import { readPhoto } from '../../../../../lib/live.ts';

export const dynamic = 'force-dynamic';

export async function GET(_request: Request, { params }: { params: Promise<{ domain: string; key: string }> }) {
  const { domain, key } = await params;
  const photo = /^[a-z0-9-]+$/.test(key) ? await readPhoto(decodeURIComponent(domain), key) : null;
  if (!photo) return new Response('Not found', { status: 404 });
  return new Response(new Uint8Array(photo.bytes), {
    headers: {
      'content-type': photo.type,
      'content-length': String(photo.bytes.length),
      // The address carries the time the portrait was saved, so a new one gets a new address.
      'cache-control': 'private, max-age=604800, immutable',
      'x-content-type-options': 'nosniff',
    },
  });
}
