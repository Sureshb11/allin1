import { useMemo } from 'react';
import Supercluster from 'supercluster';

// Clusters for the visible part of the map.
//
// Computed, not stored. This used to keep the clusters in state and refresh
// them from an effect keyed on `bounds` and `options` — an array and an object
// the map builds fresh on every render. So every render set state, which
// rendered again, forever ("Maximum update depth exceeded"), and the map froze
// the moment it opened. Keyed on their VALUES here, so a render with the same
// view and the same points reuses the same clusters.
export function useSupercluster({ points, bounds, zoom, options }) {
  const optionsKey = JSON.stringify(options || {});
  const supercluster = useMemo(() => {
    const sc = new Supercluster(options);
    sc.load(points);
    return sc;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [points, optionsKey]);

  const boundsKey = bounds ? bounds.join(',') : '';
  const clusters = useMemo(
    () => (bounds && zoom ? supercluster.getClusters(bounds, zoom) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [supercluster, boundsKey, zoom],
  );

  return { clusters, supercluster };
}
