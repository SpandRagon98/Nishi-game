import './assets'; // first: the preview's cast is set before anything loads people
import { createRoot } from 'react-dom/client';
import '../../../styles.css';
import '../../cine.css';
import '../story.css';
import { RoadApp } from './RoadApp';

/** preview/the-road/ (dev server only; vite builds index.html alone): Scene 1 — The Road, by itself */
const root = createRoot(document.getElementById('root')!);
// (no game texture library: the street, the car and the cast bring their own; generating it cost seconds)
const textures = Promise.resolve();
void Promise.all([
  document.fonts.load('500 32px "IBM Plex Mono"'),
  document.fonts.load('400 32px "IBM Plex Sans"'),
  document.fonts.load('500 32px "Cormorant Garamond"'),
]).then(() => root.render(<RoadApp textures={textures} />));
