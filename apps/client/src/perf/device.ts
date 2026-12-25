/**
 * Device capability probe. Runs once, before the first canvas, and classifies the machine into a
 * rendering tier so 'Auto' graphics can pick a profile that holds 40–60 fps. Phones and tablets get
 * their own tier so the same build can be hosted for mobile later.
 */
export type DeviceTier = 'mobile' | 'low' | 'medium' | 'high' | 'ultra';
/** what the player sees in Settings: a phone is graded like any other machine */
export type DeviceGrade = Exclude<DeviceTier, 'mobile'>;

export interface DeviceInfo {
  tier: DeviceTier;
  /** low to ultra, phones included (the story pages and the Settings label use this) */
  grade: DeviceGrade;
  mobile: boolean;
  gpu: string;
  cores: number;
  memory: number;
}

let cached: DeviceInfo | null = null;

function gpuName(): string {
  try {
    const c = document.createElement('canvas');
    const gl = (c.getContext('webgl2') ?? c.getContext('webgl')) as WebGLRenderingContext | null;
    if (!gl) return 'none';
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const name = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return name;
  } catch {
    return 'unknown';
  }
}

export function classify(p: { ua: string; touch: number; gpu: string; cores: number; memory: number }): DeviceTier {
  const mobile = /Android|iPhone|iPad|iPod|Mobile|Silk/i.test(p.ua) || (/Macintosh/.test(p.ua) && p.touch > 1);
  if (mobile) return 'mobile';
  const g = p.gpu;
  if (/SwiftShader|llvmpipe|Software|Basic Render|none/i.test(g)) return 'low';
  const discrete = /NVIDIA|GeForce|RTX|GTX|Quadro|Radeon (RX|Pro|R9)|Arc\(?TM\)? A|Arc A/i.test(g);
  const apple = /Apple M\d|Apple GPU/i.test(g);
  const integrated = /Intel|UHD|Iris|HD Graphics|Radeon\(TM\) Graphics|Radeon Graphics|Vega \d|Mali|Adreno|PowerVR/i.test(g);
  // the big desktop cards (RTX 3070 / 4060 Ti / RX 6800 and up)
  const big = /RTX (30[789]0|40[6789]0 Ti|40[789]0|50[6789]0)|RX (6[89]\d0|7[789]\d0|90\d0)/i.test(g) && !/Laptop/i.test(g);
  if (big && p.cores >= 8 && p.memory >= 8) return 'ultra';
  if (discrete && p.cores >= 6 && p.memory >= 8) return 'high';
  if (discrete || apple) return 'medium';
  if (integrated) return p.cores >= 8 && p.memory >= 8 ? 'medium' : 'low';
  return p.cores >= 8 ? 'medium' : 'low';
}

/**
 * A phone's grade by its GPU. iPhones hide theirs ('Apple GPU'), so they go by screen: the 14 Pro and later are at
 * least 393 points wide at 3x, the 12 to 14 are 390.
 */
export function gradePhone(p: { gpu: string; memory: number; w: number; dpr: number }): DeviceGrade {
  const g = p.gpu;
  let grade: DeviceGrade = 'low';
  const adreno = Number(/Adreno\D*(\d{3})/i.exec(g)?.[1] ?? 0);
  if (/Apple/i.test(g)) grade = p.dpr >= 3 && p.w >= 393 && p.w !== 414 ? 'high' : p.dpr >= 3 || p.w >= 744 ? 'medium' : 'low';
  else if (adreno) grade = adreno >= 830 ? 'ultra' : adreno >= 730 ? 'high' : adreno >= 640 ? 'medium' : 'low';
  else if (/Immortalis|Mali-G(71[5-9]|72\d|925)/i.test(g)) grade = 'high';
  else if (/Mali-G(7[6-9]|710|61\d)(\D|$)|Xclipse/i.test(g)) grade = 'medium';
  // little memory: whatever the GPU, one step down is the most it can hold
  return p.memory <= 4 && !/Apple/i.test(g) && grade !== 'low' ? 'medium' : grade;
}

export function detectDevice(): DeviceInfo {
  if (cached) return cached;
  if (typeof navigator === 'undefined') return (cached = { tier: 'medium', grade: 'medium', mobile: false, gpu: 'n/a', cores: 4, memory: 4 });
  const nav = navigator as Navigator & { deviceMemory?: number };
  const info = {
    ua: nav.userAgent,
    touch: nav.maxTouchPoints ?? 0,
    gpu: gpuName(),
    cores: nav.hardwareConcurrency ?? 4,
    memory: nav.deviceMemory ?? 8,
  };
  const tier = classify(info);
  const grade = tier === 'mobile' ? gradePhone({ gpu: info.gpu, memory: info.memory, w: Math.min(screen.width, screen.height), dpr: devicePixelRatio }) : tier;
  cached = { tier, grade, mobile: tier === 'mobile', gpu: info.gpu, cores: info.cores, memory: info.memory };
  return cached;
}
