import 'maplibre-gl/dist/maplibre-gl.css';
import './styles/main.css';
import { TimelineStudio } from './ui/studio';

const root = document.querySelector<HTMLElement>('#app');
if (root) {
  new TimelineStudio(root);
}
