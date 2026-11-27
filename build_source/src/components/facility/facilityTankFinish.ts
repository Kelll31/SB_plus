import * as THREE from 'three';
import { TANK_SHELL_COURSES } from './facilityLayout';

function paintMap(width: number, height: number, colorSpace: THREE.ColorSpace) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d')!;
  const pixels = context.createImageData(width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = colorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  return { context, pixels, texture };
}

/** Staggered welded plates, rain runoff and the finer grain of roller-applied paint. */
export function makeTankCoating(anisotropy: number) {
  const width = 1024, height = 512;
  const albedo = paintMap(width, height, THREE.SRGBColorSpace);
  const roughness = paintMap(width / 2, height / 2, THREE.NoColorSpace);
  const normal = paintMap(width, height, THREE.NoColorSpace);
  const surface = new Float32Array(width * height);
  const panelsPerCourse = 9;
  const courseHeight = height / TANK_SHELL_COURSES;
  const panelWidth = width / panelsPerCourse;
  let seed = 6319;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const panels = Array.from({ length: TANK_SHELL_COURSES }, () =>
    Array.from({ length: panelsPerCourse }, () => (random() - .5) * 13));
  const runoff = Array.from({ length: width }, () => 0);
  for (let i = 0; i < 57; i++) {
    const x = Math.floor(random() * width), strength = 2.5 + random() * 13, spread = 2 + Math.floor(random() * 9);
    for (let n = -spread; n <= spread; n++) {
      runoff[(x + n + width) % width] += strength * Math.max(0, 1 - Math.abs(n) / spread);
    }
  }
  const broadWeathering = runoff.map((_, x) => {
    const angle = x / width * Math.PI * 2;
    return Math.sin(angle * 7 + .3) * 1.5 + Math.cos(angle * 19) * 1.2 + Math.sin(angle * 3) * 2.8;
  });
  const plateRows = [0, .5].map(stagger => runoff.map((_, x) => {
    const position = x / panelWidth + stagger;
    return {
      panel: Math.floor(position) % panelsPerCourse,
      joint: Math.exp(-Math.abs(position - Math.round(position)) * panelWidth * .80) * .72,
    };
  }));
  for (let y = 0; y < height; y++) {
    const course = Math.floor(y / courseHeight);
    const courseY = y - course * courseHeight;
    const weld = course ? Math.exp(-courseY * .77) : 0;
    const foot = THREE.MathUtils.smoothstep(y, height * .81, height - 1);
    const verticalWeather = .52 + .24 * Math.cos((courseY / courseHeight) * Math.PI) + foot * .65;
    const plates = plateRows[course % 2];
    for (let x = 0; x < width; x++) {
      const { panel, joint } = plates[x];
      const grain = (random() - .5) * 2;
      const stain = runoff[x] * verticalWeather + foot * (9 + broadWeathering[x]);
      const tone = 216 + panels[course][panel] + broadWeathering[x]
        - stain - 10 * weld - 7 * joint + grain * 2.6;
      const offset = (y * width + x) * 4;
      albedo.pixels.data[offset] = tone + stain * .12;
      albedo.pixels.data[offset + 1] = tone + 1;
      albedo.pixels.data[offset + 2] = tone - 4 - stain * .20;
      albedo.pixels.data[offset + 3] = 255;
      surface[y * width + x] = .30 * weld + .23 * joint + grain * .031 + broadWeathering[x] * .016;
      if (x % 2 === 0 && y % 2 === 0) {
        const roughnessOffset = ((y / 2) * (width / 2) + x / 2) * 4;
        const value = 148 + stain * 1.7 + weld * 17 + joint * 11 + grain * 3;
        roughness.pixels.data[roughnessOffset] = roughness.pixels.data[roughnessOffset + 1] = roughness.pixels.data[roughnessOffset + 2] = value;
        roughness.pixels.data[roughnessOffset + 3] = 255;
      }
    }
  }
  for (let y = 0; y < height; y++) {
    const previousRow = Math.max(0, y - 1) * width, nextRow = Math.min(height - 1, y + 1) * width;
    for (let x = 0; x < width; x++) {
      const row = y * width;
      const nx = surface[row + (x + width - 1) % width] - surface[row + (x + 1) % width];
      const ny = surface[nextRow + x] - surface[previousRow + x];
      const length = Math.sqrt(1 + nx * nx + ny * ny);
      const offset = (row + x) * 4;
      normal.pixels.data[offset] = (nx / length * .5 + .5) * 255;
      normal.pixels.data[offset + 1] = (ny / length * .5 + .5) * 255;
      normal.pixels.data[offset + 2] = (.5 / length + .5) * 255;
      normal.pixels.data[offset + 3] = 255;
    }
  }
  for (const map of [albedo, roughness, normal]) map.context.putImageData(map.pixels, 0, 0);
  albedo.texture.anisotropy = Math.min(anisotropy, 4);
  normal.texture.anisotropy = Math.min(anisotropy, 2);
  return { map: albedo.texture, roughnessMap: roughness.texture, normalMap: normal.texture };
}
