import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { SERVICE_TRUCK } from './facilityLayout';

type Point = [number, number, number];
type Material = THREE.Material;
type InstrumentKit = {
  mesh: (geometry: THREE.BufferGeometry, material: Material, parent: THREE.Object3D, x?: number, y?: number, z?: number) => THREE.Mesh;
  box: (parent: THREE.Object3D, size: Point, at: Point, material: THREE.MeshStandardMaterial) => THREE.Mesh;
  rod: (parent: THREE.Object3D, start: number[], end: number[], radius: number, material: THREE.MeshStandardMaterial) => THREE.Mesh;
  pipe: (parent: THREE.Object3D, points: number[][], radius: number, material: THREE.MeshStandardMaterial) => THREE.Mesh;
  materials: Record<'galvanized' | 'steel' | 'signalBlue' | 'glass' | 'white' | 'rubber' | 'indicator', THREE.MeshStandardMaterial>;
};

export function buildRadarTransmitter(parent: THREE.Object3D, roofY: number, kit: InstrumentKit, display?: THREE.Texture) {
  const { mesh, box, rod, pipe, materials: { galvanized, steel, signalBlue, glass, indicator } } = kit;
  const x = -.38, z = .3, y = roofY + .37;
  mesh(new THREE.CylinderGeometry(.14, .15, .055, 24), galvanized, parent, x, roofY + .018, z);
  for (let i = 0; i < 6; i++) {
    const angle = i * Math.PI / 3;
    mesh(new THREE.CylinderGeometry(.016, .016, .024, 6), steel, parent, x + Math.cos(angle) * .11, roofY + .052, z + Math.sin(angle) * .11);
  }
  rod(parent, [x, roofY + .035, z], [x, y - .1, z], .049, galvanized);
  const profile = [[0, -.133], [.091, -.133], [.123, -.108], [.143, -.075], [.143, .084], [.126, .115], [.101, .128], [0, .128]];
  mesh(new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(r, h)), 28), signalBlue, parent, x, y, z);
  mesh(new THREE.CylinderGeometry(.12, .133, .022, 28), galvanized, parent, x, y + .106, z);
  box(parent, [.168, .104, .039], [x, y + .012, z + .134], steel);
  box(parent, [.119, .053, .008], [x, y + .026, z + .156], glass);
  if (display) {
    const face = mesh(new THREE.PlaneGeometry(.113, .051), new THREE.MeshBasicMaterial({ map: display, toneMapped: false }), parent, x, y + .026, z + .161);
    face.castShadow = false;
  } else {
    box(parent, [.057, .011, .004], [x, y + .019, z + .161], indicator);
  }
  for (const offset of [-.037, 0, .037]) box(parent, [.016, .012, .004], [x + offset, y - .022, z + .157], galvanized);
  rod(parent, [x + .13, y - .028, z], [x + .235, y - .028, z], .025, galvanized);
  pipe(parent, [[x + .22, y - .028, z], [x + .33, y - .028, z], [x + .33, roofY + .035, z], [x + .54, roofY + .035, z]], .013, steel);
  box(parent, [.07, .026, .064], [x + .52, roofY + .035, z], galvanized);
  return new THREE.Vector3(x, y, z);
}

export function buildGasDetector(parent: THREE.Object3D, kit: InstrumentKit, display?: THREE.Texture) {
  const { mesh, box, rod, pipe, materials: { galvanized, steel, signalBlue, glass, rubber, indicator } } = kit;
  const x = .05, y = 1.28, z = .12;
  const face = (geometry: THREE.BufferGeometry, material: Material, depth: number) => {
    const part = mesh(geometry, material, parent, x, y, z + depth);
    part.rotation.x = Math.PI / 2;
    return part;
  };
  rod(parent, [0, .08, 0], [0, 1.27, 0], .035, galvanized);
  box(parent, [.17, .24, .065], [0, 1.2, .045], steel);
  for (const at of [1.14, 1.24]) mesh(new THREE.TorusGeometry(.042, .008, 5, 14), galvanized, parent, 0, at, 0).rotation.x = Math.PI / 2;
  face(new THREE.CylinderGeometry(.155, .17, .155, 32), signalBlue, -.01);
  face(new THREE.CylinderGeometry(.152, .163, .035, 32), galvanized, .077);
  face(new THREE.CylinderGeometry(.125, .125, .014, 24), rubber, .094);
  const window = mesh(new THREE.CircleGeometry(.113, 24), glass, parent, x, y, z + .103);
  window.castShadow = false;
  box(parent, [.131, .051, .009], [x, y + .019, z + .105], rubber);
  if (display) {
    const panel = mesh(new THREE.PlaneGeometry(.118, .047), new THREE.MeshBasicMaterial({ map: display, toneMapped: false }), parent, x, y + .019, z + .112);
    panel.castShadow = false;
  } else {
    box(parent, [.071, .009, .004], [x, y + .023, z + .112], indicator);
  }
  for (const offset of [-.033, 0, .033]) {
    const key = mesh(new THREE.CircleGeometry(.01, 10), galvanized, parent, x + offset, y - .04, z + .112);
    key.castShadow = false;
  }
  mesh(new THREE.CylinderGeometry(.069, .075, .226, 18), galvanized, parent, x, 1.055, z);
  for (let i = 0; i < 4; i++) {
    mesh(new THREE.TorusGeometry(.074, .008, 4, 16), steel, parent, x, .965 + i * .031, z).rotation.x = Math.PI / 2;
  }
  rod(parent, [.19, y, z], [.29, y, z], .034, galvanized);
  pipe(parent, [[.28, y, z], [.31, y, z], [.31, 1.10, z], [.13, .92, 0], [.043, .8, 0], [.043, .12, 0]], .009, rubber);
}

export function buildSecurityCamera(parent: THREE.Object3D, kit: InstrumentKit) {
  const { mesh, box, rod, pipe, materials: { galvanized, steel, glass, white, rubber, indicator } } = kit;
  const x = .36, y = 2.63, z = -.14;
  rod(parent, [0, 0, 0], [0, 2.65, 0], .055, galvanized);
  rod(parent, [0, 2.53, 0], [x, 2.53, 0], .038, galvanized);
  rod(parent, [x, 2.53, 0], [x, y, 0], .042, steel);
  box(parent, [.22, .046, .12], [x, 2.553, -.036], steel);
  mesh(new RoundedBoxGeometry(.28, .19, .51, 1, .033), white, parent, x, y, z);
  mesh(new RoundedBoxGeometry(.326, .047, .56, 1, .014), white, parent, x, y + .104, z - .04);
  mesh(new RoundedBoxGeometry(.235, .137, .025, 1, .011), rubber, parent, x, y, z - .256);
  const lens = mesh(new THREE.CylinderGeometry(.057, .067, .036, 20), steel, parent, x, y, z - .275);
  lens.rotation.x = -Math.PI / 2;
  const optic = mesh(new THREE.SphereGeometry(.043, 16, 8), glass, parent, x, y, z - .292);
  optic.scale.z = .28;
  optic.castShadow = false;
  for (const side of [-1, 1]) {
    const led = mesh(new THREE.SphereGeometry(.013, 8, 5), indicator, parent, x + side * .085, y, z - .271);
    led.castShadow = false;
  }
  pipe(parent, [[x, y, z + .25], [x, y, z + .31], [x, 2.52, z + .31], [.053, 2.5, .034], [.053, .18, .034]], .009, rubber);
}

export function buildServiceTruck(parent: THREE.Object3D, kit: InstrumentKit) {
  const { mesh, box, materials: { galvanized, steel, signalBlue, glass, white, rubber, indicator } } = kit;
  const wheels: THREE.Group[] = [];
  mesh(new RoundedBoxGeometry(.64, .35, .55, 1, .07), white, parent, 0, .43, -.36);
  mesh(new RoundedBoxGeometry(.65, .43, .83, 1, .038), white, parent, 0, .436, .356);
  box(parent, [.59, .11, 1.41], [0, .208, .045], steel);
  box(parent, [.69, .07, .071], [0, .208, -.67], rubber);
  box(parent, [.68, .058, .08], [0, .209, .799], rubber);
  const windshield = box(parent, [.505, .146, .022], [0, .496, -.626], glass);
  windshield.rotation.x = .18;
  box(parent, [.32, .054, .017], [0, .32, -.645], steel);
  box(parent, [.28, .028, .118], [0, .62, -.315], galvanized);
  box(parent, [.115, .032, .071], [0, .644, -.319], indicator);
  for (const side of [-1, 1]) {
    const x = side * .33;
    box(parent, [.017, .117, .241], [side * .313, .508, -.374], glass);
    box(parent, [.065, .064, .044], [side * .373, .481, -.53], steel);
    box(parent, [.026, .033, .052], [side * .329, .396, -.301], galvanized);
    for (const z of [.095, .37, .641]) {
      box(parent, [.013, .244, .225], [x, .443, z], galvanized);
      box(parent, [.014, .02, .071], [x + side * .007, .462, z + .045], steel);
    }
    box(parent, [.02, .038, .7], [x, .555, .361], signalBlue);
    box(parent, [.092, .054, .015], [side * .24, .324, -.644], indicator);
    box(parent, [.058, .046, .009], [side * .246, .266, .777], indicator);
    for (const z of [-.433, .525]) {
      const wheel = new THREE.Group();
      wheel.position.set(side * .298, .141, z);
      parent.add(wheel);
      const radius = SERVICE_TRUCK.wheelRadius;
      mesh(new THREE.CylinderGeometry(radius, radius, .086, 24), rubber, wheel).rotation.z = Math.PI / 2;
      mesh(new THREE.CylinderGeometry(.074, .074, .014, 18), galvanized, wheel, side * .045).rotation.z = Math.PI / 2;
      mesh(new THREE.CylinderGeometry(.027, .027, .018, 12), steel, wheel, side * .052).rotation.z = Math.PI / 2;
      for (let i = 0; i < 5; i++) {
        const angle = i * Math.PI * 2 / 5;
        mesh(new THREE.CylinderGeometry(.009, .009, .011, 8), steel, wheel, side * .054, Math.cos(angle) * .051, Math.sin(angle) * .051).rotation.z = Math.PI / 2;
      }
      wheels.push(wheel);
    }
  }
  parent.traverse(object => { if (object instanceof THREE.Mesh) object.castShadow = false; });
  return wheels;
}
