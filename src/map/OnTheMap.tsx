// "On the map": opens the knowledge map spreading out from this thing.

import { Icon } from '../app/icons';
import { href } from '../app/router';
import './map.css';

export function OnTheMap({ id, compact = false }: { id: string; compact?: boolean }) {
  if (compact)
    return (
      <a class="btn icon-btn" href={href({ name: 'map', id })} aria-label="On the knowledge map" title="On the knowledge map">
        <Icon name="map" size={18} />
      </a>
    );
  return (
    <div class="on-the-map">
      <a class="btn" href={href({ name: 'map', id })}>
        <Icon name="map" size={18} />
        On the map
      </a>
    </div>
  );
}
