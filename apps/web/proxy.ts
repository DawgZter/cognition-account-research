import { NextResponse, type NextRequest } from 'next/server';
import { legacyPath } from './lib/model.ts';

// Bookmarks from the first preview, such as /index.html?account=halden-freight&tab=intent&id=staffing
// and /org-chart.html?account=halden-freight&id=marcus, land on the matching route.
export function proxy(request: NextRequest) {
  const chart = request.nextUrl.pathname === '/org-chart.html';
  return NextResponse.redirect(new URL(legacyPath(request.nextUrl.searchParams, chart), request.url), 308);
}

export const config = { matcher: ['/index.html', '/org-chart.html'] };
