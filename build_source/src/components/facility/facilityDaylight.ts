import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CONTROL_APRON, CONTROL_POST, PROCESS_HALL, ROAD, SITE_TANKS, VESSEL_RADIUS, VESSEL_X, VESSEL_Z } from './facilityLayout';

export const PANORAMA_YAW = -1.78;

// Brightest solar texel of the local Kloofendal panorama. The dome, IBL and key light share this rotation.
const solarAzimuth = (.60059 - .5) * Math.PI * 2;
const solarElevation = (.76758 - .5) * Math.PI;
export const daylightDirection = new THREE.Vector3(
  Math.cos(solarAzimuth) * Math.cos(solarElevation),
  Math.sin(solarElevation),
  Math.sin(solarAzimuth) * Math.cos(solarElevation),
).applyAxisAngle(new THREE.Vector3(0, 1, 0), PANORAMA_YAW);

export function makeSkyDome() {
  const geometry = new THREE.SphereGeometry(200, 32, 20);
  const uv = geometry.attributes.uv;
  // SphereGeometry's azimuth runs opposite to Three.js's equirectangular environment sampling.
  for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i));
  const material = new THREE.MeshBasicMaterial({
    side: THREE.BackSide, transparent: true, opacity: 0, depthWrite: false, fog: false, toneMapped: false,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.rotation.y = PANORAMA_YAW;
  mesh.renderOrder = -10;
  return { mesh, material };
}

/** Project simplified static silhouettes onto the site's ground surfaces in one draw. */
export function makeBakedGroundShadows() {
  const bounds = { x: -9.1, z: -6.12, width: 18.2, depth: 14.25 };
  const mask = document.createElement('canvas');
  mask.width = 512;
  mask.height = 400;
  const draw = mask.getContext('2d')!;
  const sx = mask.width / bounds.width, sz = mask.height / bounds.depth;
  draw.setTransform(sx, 0, 0, sz, -bounds.x * sx, -bounds.z * sz);
  draw.fillStyle = draw.strokeStyle = '#263944';
  draw.lineCap = 'round';
  const castX = -daylightDirection.x / daylightDirection.y;
  const castZ = -daylightDirection.z / daylightDirection.y;
  const cylinder = (x: number, z: number, radius: number, height: number) => {
    draw.beginPath();
    draw.moveTo(x, z);
    draw.lineTo(x + castX * height, z + castZ * height);
    draw.lineWidth = radius * 2;
    draw.stroke();
  };
  const rectangle = ({ x, z, width, depth }: { x: number; z: number; width: number; depth: number }, height: number) => {
    const dx = castX * height, dz = castZ * height;
    const corners = [[x - width / 2, z - depth / 2], [x + width / 2, z - depth / 2], [x + width / 2, z + depth / 2], [x - width / 2, z + depth / 2]];
    draw.fillRect(corners[0][0], corners[0][1], width, depth);
    draw.fillRect(corners[0][0] + dx, corners[0][1] + dz, width, depth);
    for (let i = 0; i < corners.length; i++) {
      const [x1, z1] = corners[i], [x2, z2] = corners[(i + 1) % corners.length];
      draw.beginPath();
      draw.moveTo(x1, z1);
      draw.lineTo(x2, z2);
      draw.lineTo(x2 + dx, z2 + dz);
      draw.lineTo(x1 + dx, z1 + dz);
      draw.closePath();
      draw.fill();
    }
  };
  for (const [x, z, radius, height] of SITE_TANKS) cylinder(x, z, radius + .012, height + .28);
  for (const x of VESSEL_X) cylinder(x, VESSEL_Z, VESSEL_RADIUS, 2.95);
  rectangle(PROCESS_HALL, 1.65);
  rectangle(CONTROL_POST, CONTROL_POST.height);

  const canvas = document.createElement('canvas');
  canvas.width = mask.width;
  canvas.height = mask.height;
  const polish = canvas.getContext('2d')!;
  polish.filter = 'blur(6px)';
  polish.globalAlpha = .33;
  polish.drawImage(mask, 0, 0);
  polish.filter = 'blur(2.2px)';
  polish.globalAlpha = .10;
  polish.drawImage(mask, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const surfaces = [
    { x: 0, y: -.017, z: 0, width: 18, depth: 12 },
    { ...CONTROL_APRON, y: -.028 },
    { ...ROAD, y: .0384 },
  ];
  const pieces = surfaces.map(({ x, y, z, width, depth }) => {
    const geometry = new THREE.PlaneGeometry(width, depth).rotateX(-Math.PI / 2).translate(x, y, z);
    const positions = geometry.attributes.position, uv = geometry.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, (positions.getX(i) - bounds.x) / bounds.width, 1 - (positions.getZ(i) - bounds.z) / bounds.depth);
    }
    return geometry;
  });
  const geometry = mergeGeometries(pieces, false)!;
  pieces.forEach(piece => piece.dispose());
  const material = new THREE.MeshBasicMaterial({
    map: texture, transparent: true, depthWrite: false, opacity: 0,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.renderOrder = 1;
  mesh.visible = false;
  return { mesh, material, texture };
}
