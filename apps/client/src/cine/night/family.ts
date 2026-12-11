import * as THREE from 'three';
import photoUrl from './assets/family_photo.jpg?url';

/**
 * The photograph in her bedroom's small cupboard (Ma's Room): her mother standing behind her at six, a
 * studio print, and under it, in her mother's ballpoint, her name and the day she was born.
 */
export const BORN = '14031993'; // the briefcase's code: 14 March 1993 (14.03 → 3:14)

export async function familyPhoto(_renderer: THREE.WebGLRenderer, paint: (w: number, h: number, fn: (c: CanvasRenderingContext2D, w: number, h: number) => void) => THREE.Texture) {
  const img = new Image();
  img.src = photoUrl;
  await img.decode();
  // the print, and a wide margin under it where she wrote
  const CAP = 330;
  return paint(img.width, img.height + CAP, (c, CW, CH) => {
    c.fillStyle = '#ecebe6';
    c.fillRect(0, 0, CW, CH);
    c.drawImage(img, 0, 0);
    // the margin yellows and foxes like the print's own border
    const g = c.createLinearGradient(0, img.height, 0, CH);
    g.addColorStop(0, 'rgba(150,140,120,0.05)');
    g.addColorStop(1, 'rgba(120,100,70,0.22)');
    c.fillStyle = g;
    c.fillRect(0, img.height - 4, CW, CAP + 4);
    for (let i = 0; i < 120; i++) {
      c.fillStyle = `rgba(120,95,60,${Math.random() * 0.12})`;
      c.beginPath();
      c.arc(Math.random() * CW, img.height + Math.random() * CAP, Math.random() * 6, 0, Math.PI * 2);
      c.fill();
    }
    // her hand: the name in Bangla, the date in numerals, slanting
    c.save();
    c.translate(70, img.height + 130);
    c.rotate(-0.03);
    c.transform(1, 0, -0.18, 1, 0, 0);
    c.fillStyle = 'rgba(22,34,112,0.88)';
    c.font = '500 104px "Vrinda", "Nirmala UI", "Shonar Bangla", "Noto Sans Bengali", sans-serif';
    c.fillText('অদিতি — জন্ম', 0, 0);
    c.font = 'italic 500 98px "Segoe Print", "Bradley Hand", "Comic Sans MS", cursive';
    c.fillText('14 · 03 · 1993', 80, 150);
    c.restore();
  });
}
