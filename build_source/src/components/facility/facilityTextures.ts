import * as THREE from 'three';
import { CHANNEL_COUNT, CONTROL_CHANNELS, demoTelemetry } from './facilityTour';
import { GAS_LOCATIONS } from './facilityLayout';

export function tankDecal(index: number) {
  const canvas = document.createElement('canvas'); canvas.width = 512; canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#27382f'; ctx.textAlign = 'center';
  ctx.font = '600 78px Arial'; ctx.fillText(`РВС-0${index + 1}`, 256, 105);
  ctx.fillStyle = '#456553'; ctx.font = '26px Arial'; ctx.fillText('РЕЗЕРВУАРНЫЙ ПАРК', 256, 157);
  ctx.fillRect(50, 190, 412, 5);
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function makeContactShadowMap() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, 'rgba(25, 35, 33, .72)');
  gradient.addColorStop(.52, 'rgba(25, 35, 33, .63)');
  gradient.addColorStop(.76, 'rgba(25, 35, 33, .36)');
  gradient.addColorStop(.92, 'rgba(25, 35, 33, .12)');
  gradient.addColorStop(1, 'rgba(25, 35, 33, 0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function makeLiquidNormalMap() {
  const canvas = document.createElement('canvas');
  const size = 128;
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const image = ctx.createImageData(size, size);
  const waves = [[2, 5, .22], [-7, 3, .14], [11, 8, .05]];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let nx = 0, ny = 0;
      for (const [dx, dy, amplitude] of waves) {
        const slope = Math.cos((x * dx + y * dy) * Math.PI * 2 / size) * amplitude / Math.hypot(dx, dy);
        nx += dx * slope;
        ny += dy * slope;
      }
      const normalLength = Math.hypot(nx, ny, 1);
      const offset = (y * size + x) * 4;
      image.data[offset] = (nx / normalLength * .5 + .5) * 255;
      image.data[offset + 1] = (ny / normalLength * .5 + .5) * 255;
      image.data[offset + 2] = (.5 / normalLength + .5) * 255;
      image.data[offset + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(2.35, 2.35);
  return texture;
}

export function makeRoomSign(title: string, subtitle: string, aspect: number) {
  const canvas = document.createElement('canvas'); canvas.width = Math.round(128 * aspect); canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#172526'; ctx.fillRect(0, 0, canvas.width, 128);
  ctx.fillStyle = '#b9dca7'; ctx.fillRect(11, 21, 7, 85);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#e5eee7'; ctx.font = '600 49px Arial'; ctx.fillText(title, canvas.width / 2, 61);
  ctx.fillStyle = '#a6c0b6'; ctx.font = '25px Arial'; ctx.fillText(subtitle, canvas.width / 2, 99);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function makeDeviceDisplay(label: string, digits: number, color: string) {
  const canvas = document.createElement('canvas');
  canvas.width = 192;
  canvas.height = 80;
  const ctx = canvas.getContext('2d')!;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  let previous = '';
  const update = (value: number) => {
    const reading = value.toFixed(digits);
    if (reading === previous) return;
    previous = reading;
    ctx.fillStyle = '#132a29';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = color;
    ctx.font = 'bold 43px monospace';
    ctx.fillText(reading, 13, 54);
    ctx.font = 'bold 19px Arial';
    ctx.fillText(label, 133, 54);
    ctx.fillRect(13, 66, 166, 3);
    texture.needsUpdate = true;
  };
  return { texture, update };
}

export function makeControlScreen(index: number) {
  const canvas = document.createElement('canvas');
  canvas.width = 768; canvas.height = 410;
  const ctx = canvas.getContext('2d')!;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const format = (value: number, digits: number) => value.toFixed(digits).replace('.', ',');
  const label = (value: string, x: number, y: number, size: number, color: string, bold = false) => {
    ctx.fillStyle = color; ctx.font = `${bold ? '600' : '400'} ${size}px Arial`;
    ctx.fillText(value, x, y);
  };
  const panel = (x: number, y: number, w: number, h: number, color: string) => {
    ctx.fillStyle = color; ctx.fillRect(x, y, w, h);
  };
  let previous = '';
  const update = (values: ReturnType<typeof demoTelemetry>, time = 0) => {
    const frame = Math.floor(time * 20);
    const key = [values.levels.join(), values.gases.join(), String(frame), 'static'][index];
    if (previous === key) return;
    previous = key;
    const titles = ['Уровни резервуаров', 'Газовый контроль', 'Передача сигналов', 'Состояние систем'];
    const accent = ['#76ccb9', '#e9bd7a', '#91b5dc', '#b6ce91'][index];
    panel(0, 0, 768, 410, '#0c1c1c');
    panel(0, 0, 768, 5, accent);
    label('СБ+  /  ПОСТ КОНТРОЛЯ', 28, 42, 17, '#9ab5b1', true);
    label(titles[index], 28, 84, 34, '#edf4ec', true);
    panel(28, 103, 712, 1, '#31514b');
    if (index === 0) values.levels.forEach((value, i) => {
      const y = 122 + i * 60;
      panel(28, y, 712, 50, '#142b2a');
      label(`РВС-0${i + 1}`, 48, y + 33, 23, '#d3e5de', true);
      panel(184, y + 19, 365, 12, '#2d4745');
      panel(184, y + 19, 365 * value / 100, 12, accent);
      label(`${format(value, 1)} %`, 594, y + 34, 26, '#f0f5ee', true);
    });
    if (index === 1) values.gases.forEach((value, i) => {
      const y = 122 + i * 78;
      panel(28, y, 712, 65, '#192c2a');
      panel(28, y, 4, 65, accent);
      label(`Г-0${i + 1}`, 48, y + 41, 23, accent, true);
      label(GAS_LOCATIONS[i].label, 132, y + 41, 21, '#d4e1d7');
      label(format(value, 2), 544, y + 42, 29, '#f2dec0', true);
      label('% НКПР', 628, y + 41, 19, '#b7bdb0');
    });
    if (index === 2) {
      CONTROL_CHANNELS.forEach((group, i) => {
        const x = 28 + i * 145;
        panel(x, 129, 132, 77, '#172f2d');
        panel(x, 129, 132, 3, group.color);
        label(group.short, x + 12, 158, 18, '#d4e3da', true);
        const spacing = 18;
        for (let j = 0; j < group.count; j++) {
          const channelX = x + 66 + (j - (group.count - 1) / 2) * spacing;
          panel(channelX, 174, 8, 8, group.color);
          panel(channelX + 3, 182, 1, 68, '#50746d');
          const packet = ((frame + i * 8 + j * 6) % 40) / 40;
          panel(channelX + 1, 190 + packet * 54, 5, 5, group.color);
        }
      });
      panel(93, 250, 581, 2, '#50746d');
      panel(383, 250, 2, 40, '#91b5dc');
      panel(236, 286, 296, 57, '#233d40');
      label('Диспетчерский щит', 263, 323, 23, '#dce9e7', true);
    }
    if (index === 3) {
      panel(28, 122, 148, 230, '#21392f');
      label(String(CHANNEL_COUNT), 49, 226, 73, accent, true);
      label('каналов', 51, 260, 21, '#c5d4bd');
      CONTROL_CHANNELS.forEach((group, i) => {
        const y = 122 + i * 46;
        panel(193, y, 547, 40, '#162d29');
        panel(209, y + 15, 9, 9, group.color);
        label(group.label, 231, y + 27, 22, '#d4e4da');
        label(String(group.count), 696, y + 27, 22, group.color, true);
      });
    }
    panel(28, 371, 712, 1, '#31514b');
    label('Демонстрационные показания', 28, 395, 16, '#a4beb2');
    texture.needsUpdate = true;
  };
  update(demoTelemetry(1));
  return { texture, update };
}
