import './assets'; // first: the preview's cast is set before anything loads people
import { createRoot } from 'react-dom/client';
import '../../../styles.css';
import '../../cine.css';
import '../story.css';
import { DreamApp } from './DreamApp';

/** preview/opening-dream/ (dev server only; vite builds index.html alone): the opening cinematic, by itself */
const root = createRoot(document.getElementById('root')!);
void Promise.all([
  document.fonts.load('500 32px "IBM Plex Mono"'),
  document.fonts.load('400 32px "IBM Plex Sans"'),
  document.fonts.load('500 32px "Cormorant Garamond"'),
]).then(() => root.render(<DreamApp />));
