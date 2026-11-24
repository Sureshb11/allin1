// Image shapes, remembered — so a photo has its height before it scrolls into view.
//
// Posts don't store their dimensions, so the feed used to draw every photo as a
// square and resize it when Image.getSize answered: a jump under your thumb as
// you scrolled. Now the feed warms this cache as soon as its data arrives
// (prefetchRatios), and a photo that mounts later reads its shape straight away.
//
//   prefetchRatios(posts.map((p) => p.media));
//   const ratio = useImageRatio(uri, 1);        // width / height
import { useEffect, useState } from 'react';
import { Image } from 'react-native';

const cache = new Map();      // uri → width/height
const pending = new Map();    // uri → Promise<ratio|null>

function measure(uri) {
  if (!uri || typeof uri !== 'string') return Promise.resolve(null);
  if (cache.has(uri)) return Promise.resolve(cache.get(uri));
  if (pending.has(uri)) return pending.get(uri);
  const p = new Promise((resolve) => {
    Image.getSize(uri, (w, h) => {
      const r = w > 0 && h > 0 ? w / h : null;
      if (r) cache.set(uri, r);
      pending.delete(uri);
      resolve(r);
    }, () => { pending.delete(uri); resolve(null); });
  });
  pending.set(uri, p);
  return p;
}

/** Start measuring now; cheap to call with uris already known. */
export function prefetchRatios(uris = []) {
  uris.forEach((u) => { if (u && !cache.has(u)) measure(u); });
}

export const cachedRatio = (uri) => cache.get(uri);

/** The image's width/height — from the cache if it's there, else `fallback` until measured. */
export function useImageRatio(uri, fallback = 1) {
  const [ratio, setRatio] = useState(() => cache.get(uri) ?? fallback);
  useEffect(() => {
    let live = true;
    const known = cache.get(uri);
    if (known) { setRatio(known); return undefined; }
    measure(uri).then((r) => { if (live && r) setRatio(r); });
    return () => { live = false; };
  }, [uri]);
  return ratio;
}
