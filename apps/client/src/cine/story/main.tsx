import { createRoot } from 'react-dom/client';
import '../../styles.css';
import { getTextures } from '../../three/textures';
import '../cine.css';
import './story.css';
import { StoryApp } from './StoryApp';

/**
 * The story preview (story.html, dev server only; vite builds index.html alone). It shares the game's
 * renderer, materials, textures and audio engine, and nothing else: no game state, no saves.
 */
const root = createRoot(document.getElementById('root')!);
root.render(<div className="cine-loading kicker">Loading the story preview…</div>);
const coarse = matchMedia('(pointer: coarse)').matches;
// the textures take seconds to paint: the menu shows at once and they finish while it is read
const textures = getTextures(coarse ? 512 : 1024, () => {});
void Promise.all([
  document.fonts.load('500 32px "IBM Plex Mono"'),
  document.fonts.load('600 32px "IBM Plex Mono"'),
  document.fonts.load('400 32px "IBM Plex Sans"'),
  document.fonts.load('italic 500 32px "Cormorant Garamond"'),
]).then(() => root.render(<StoryApp textures={textures} />));
