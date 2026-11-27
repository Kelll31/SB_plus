import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { createSurroundings } from './facilitySurroundings';
import { chapterAt, demoTelemetry } from './facilityTour';
import { flightOrientation, sampleFacilityCamera } from './facilityFlightPath';
import { makeContactShadowMap, makeControlScreen, makeDeviceDisplay, makeLiquidNormalMap, makeRoomSign, tankDecal } from './facilityTextures';
import {
  CONTROL_APRON, CONTROL_DOOR, CONTROL_FRONT, CONTROL_FURNITURE, CONTROL_POST, CONTROL_SCREEN_Z, CONTROL_SHELL,
  FEATURED_GAS, GAS_LOCATIONS, HALL_ROOF, HEADERS, HEADER_ROUTES, PROCESS_HALL, PUMP_DISCHARGE_ROUTES,
  PUMP_INTAKE_ROUTES, PUMP_PAD, PUMP_X, RACK_FEET_Z, RACK_X, ROAD, SERVICE_TRUCK, SITE_TANKS,
  SITE_FENCE, TANK_BUND, VESSEL_RADIUS, VESSEL_SUPPLY_ROUTES, VESSEL_X, VESSEL_Z, controlDoorOpening, roofHeightAt, serviceTruckPosition, tankLabelAngle, tankLadderDirection, tankOutletDirection,
} from './facilityLayout';
import { createSitePlan } from './facilityPlan';
import { buildTankAccess } from './facilityTankAccess';
import { buildProcessHall } from './facilityProcessHall';
import { batchStaticParts, pipeGeometry } from './facilityGeometry';
import { buildGasDetector, buildRadarTransmitter, buildSecurityCamera, buildServiceTruck } from './facilityInstrumentModels';
import { createCameraCoverage, createSignalFlow } from './facilitySignalFlow';
import { daylightDirection, makeBakedGroundShadows, makeSkyDome, PANORAMA_YAW } from './facilityDaylight';
import { makeTankCoating } from './facilityTankFinish';

export interface FacilityScene {
  render: (progress: number, still: boolean, time?: number) => void;
  prepare: (onProgress: (fraction: number) => void) => Promise<void>;
  adjustResolution: (scale: number) => void;
  resize: (width: number, height: number) => void;
  dispose: () => void;
}

type GrowingPart = { group: THREE.Group; start: number; end: number };
const up = new THREE.Vector3(0, 1, 0);
const clamp = THREE.MathUtils.clamp;
const ramp = (value: number, start: number, end: number) => {
  const t = clamp((value - start) / (end - start), 0, 1);
  return t * t * (3 - 2 * t);
};
const waveEnvelope = (cycle: number) => Math.sin(Math.PI * cycle) ** 2;

/** Procedural industrial site with locally served CC0 surface and daylight maps. */
export function createFacilityScene(canvas: HTMLCanvasElement, onAssetProgress: (fraction: number) => void): FacilityScene {
  let disposed = false;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, window.innerWidth > 700 ? 1.75 : 1.35));
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.shadowMap.enabled = window.innerWidth > 700;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x10251f);
  const { mesh: skyDome, material: skyMaterial } = makeSkyDome();
  scene.add(skyDome);
  const camera = new THREE.PerspectiveCamera(48, 1, .06, 450);
  const daylightFogDensity = .0108;
  const daylightFogColor = 0xa6b6c2;
  const fog = new THREE.FogExp2(daylightFogColor, daylightFogDensity);
  scene.fog = fog;
  scene.environmentIntensity = .68;
  let sky: THREE.DataTexture | null = null;
  const assetBase = './images/industrial/r2/';
  let assetsLoaded: () => void = () => {};
  const assets = new Promise<void>(resolve => { assetsLoaded = resolve; });
  let assetError = false;
  const manager = new THREE.LoadingManager(assetsLoaded, (_url, loaded, total) => {
    if (!disposed) onAssetProgress(loaded / total);
  }, () => { assetError = true; });
  const loader = new THREE.TextureLoader(manager);
  new HDRLoader(manager).load(assetBase + 'daylight-hdri.hdr', texture => {
    if (disposed) { texture.dispose(); return; }
    texture.mapping = THREE.EquirectangularReflectionMapping;
    sky = texture; scene.environment = texture;
    scene.environmentRotation.y = PANORAMA_YAW;
  });
  const textures: THREE.Texture[] = [];
  const world = new THREE.Group();
  scene.add(world);
  scene.add(new THREE.HemisphereLight(0xc9ddef, 0x746552, .85));
  const sun = new THREE.DirectionalLight(0xfff0db, 2.33);
  sun.position.copy(daylightDirection).multiplyScalar(26);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1536, 1536);
  Object.assign(sun.shadow.camera, { left: -15, right: 15, top: 14, bottom: -14, near: .5, far: 50 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.normalBias = .015; sun.shadow.bias = -.00012; sun.shadow.radius = 1.8;
  scene.add(sun);

  const materials: THREE.MeshStandardMaterial[] = [];
  const material = (color: number, metalness = .15, roughness = .52) => {
    const result = new THREE.MeshStandardMaterial({ color, metalness, roughness, transparent: true });
    materials.push(result);
    return result;
  };
  const concrete = material(0xc0bdb0, .03, .93);
  const silver = material(0xd7ded9, .18, .62);
  const shellPaint = material(0xf0efe7, .055, .98);
  const coating = makeTankCoating(renderer.capabilities.getMaxAnisotropy());
  Object.assign(shellPaint, coating);
  shellPaint.normalScale.set(.48, .51);
  textures.push(...Object.values(coating));
  const roof = material(0xc5ccc9, .40, .74);
  const steel = material(0x344c43, .5, .4);
  const green = material(0x496c5b, .19, .72);
  const pipeMetal = material(0xa69d83, .6, .36);
  const white = material(0xe0e9db, .15, .4);
  const glass = material(0x254d45, .4, .24);
  const asphalt = material(0xa1a7a1, .05, .96);
  const loadMap = (name: string, color = false) => {
    const texture = loader.load(assetBase + name + '.webp', loaded => { if (disposed) loaded.dispose(); });
    texture.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = Math.min(color ? 4 : 2, renderer.capabilities.getMaxAnisotropy());
    textures.push(texture); return texture;
  };
  const skyView = loadMap('daylight-sky', true);
  skyView.wrapT = THREE.ClampToEdgeWrapping;
  skyMaterial.map = skyView;
  concrete.map = loadMap('concrete-diffuse', true);
  concrete.normalMap = loadMap('concrete-nor_gl'); concrete.normalScale.set(.5, .5);
  concrete.roughnessMap = loadMap('concrete-rough'); concrete.color.setHex(0xb5b3a4);
  asphalt.map = loadMap('asphalt-diffuse', true); asphalt.color.setHex(0x999b9a);
  asphalt.normalMap = loadMap('asphalt-nor_gl'); asphalt.normalScale.set(.35, .35);
  asphalt.roughnessMap = loadMap('asphalt-rough');
  const terrain = new THREE.MeshStandardMaterial({ color: 0x8a906e, roughness: 1, vertexColors: true, map: loadMap('terrain-diffuse', true), normalMap: loadMap('terrain-nor_gl') });
  terrain.normalScale.set(.5, .5);
  const cladding = material(0xb3b8af, .12, .78);
  cladding.map = loadMap('wall-diffuse', true); cladding.normalMap = loadMap('wall-nor_gl');
  cladding.normalScale.set(.6, .6); cladding.roughnessMap = loadMap('wall-rough');
  const galvanized = material(0xc5cdca, .8, .65);
  galvanized.map = loadMap('zinc-diffuse', true); galvanized.normalMap = loadMap('zinc-nor_gl');
  galvanized.normalScale.set(.15, .15); galvanized.roughnessMap = loadMap('zinc-rough');
  roof.map = galvanized.map;
  roof.normalMap = galvanized.normalMap;
  roof.normalScale.set(.12, .12);
  roof.roughnessMap = galvanized.roughnessMap;
  pipeMetal.roughnessMap = galvanized.roughnessMap;
  const signalBlue = material(0x508ba1, .5, .33);
  const weatheredRed = material(0x9c4935, .3, .58);
  const rubber = material(0x293334, .04, .87);
  const indicator = material(0xbcdfaf, 0, .6);
  indicator.emissive.setHex(0x698b56);
  indicator.emissiveIntensity = .8;
  const wireMaterial = new THREE.LineBasicMaterial({ color: 0x9ed7c0, transparent: true, opacity: .7 });
  const groundWire = new THREE.LineBasicMaterial({ color: 0x87b7a0, transparent: true, opacity: .55 });
  const model = new THREE.Group();
  const security = new THREE.Group();
  const growing: GrowingPart[] = [];
  world.add(model, security);
  const woodlandAtlas = loadMap('woodland-atlas', true);
  woodlandAtlas.wrapS = woodlandAtlas.wrapT = THREE.ClampToEdgeWrapping;
  woodlandAtlas.anisotropy = Math.min(2, renderer.capabilities.getMaxAnisotropy());
  const surroundings = createSurroundings({
    ground: terrain, road: asphalt.clone(), concrete: concrete.clone(), metal: galvanized.clone(),
    paint: silver.clone(), dark: steel.clone(), green: cladding.clone(),
  }, woodlandAtlas);
  scene.add(surroundings);
  const outsideMaterials = [...new Set(surroundings.children.map(child => (child as THREE.Mesh).material as THREE.Material))];
  outsideMaterials.forEach(mat => { mat.transparent = true; });
  const plan = createSitePlan(); textures.push(plan.texture); world.add(plan.mesh);

  const mesh = (geometry: THREE.BufferGeometry, mat: THREE.Material, parent: THREE.Object3D, x = 0, y = 0, z = 0, outline = false) => {
    const object = new THREE.Mesh(geometry, mat);
    object.position.set(x, y, z);
    object.castShadow = true; object.receiveShadow = true;
    parent.add(object);
    if (outline) object.add(new THREE.LineSegments(new THREE.EdgesGeometry(geometry, 28), wireMaterial));
    return object;
  };
  const box = (parent: THREE.Object3D, size: [number, number, number], at: [number, number, number], mat = steel, outline = false) => {
    const geometry = new THREE.BoxGeometry(...size);
    if (mat === concrete || mat === asphalt || mat === cladding || mat === galvanized) {
      const uv = geometry.attributes.uv, n = geometry.attributes.normal;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (Math.abs(n.getX(i)) > .5 ? size[2] : size[0]) / 2, uv.getY(i) * (Math.abs(n.getY(i)) > .5 ? size[2] : size[1]) / 2);
    }
    return mesh(geometry, mat, parent, ...at, outline);
  };
  const line = (points: number[][], parent: THREE.Object3D, mat = groundWire) => {
    const geometry = new THREE.BufferGeometry().setFromPoints(points.map(p => new THREE.Vector3(...p as [number, number, number])));
    const object = new THREE.Line(geometry, mat); parent.add(object); return object;
  };
  const ring = (parent: THREE.Object3D, radius: number, y: number, tube = .025, mat = steel) => {
    const object = mesh(new THREE.TorusGeometry(radius, tube, 5, 48), mat, parent, 0, y, 0);
    object.rotation.x = Math.PI / 2;
    return object;
  };
  const rod = (parent: THREE.Object3D, a: number[], b: number[], radius = .035, mat = steel) => {
    const start = new THREE.Vector3(...a as [number, number, number]);
    const end = new THREE.Vector3(...b as [number, number, number]);
    const delta = end.clone().sub(start);
    const object = mesh(new THREE.CylinderGeometry(radius, radius, delta.length(), 12), mat, parent);
    object.position.copy(start.add(end).multiplyScalar(.5));
    object.quaternion.setFromUnitVectors(up, delta.normalize());
    return object;
  };
  const pipe = (parent: THREE.Object3D, points: number[][], radius = .075, mat = pipeMetal) => mesh(pipeGeometry(points, radius), mat, parent);
  const instrumentsKit = { mesh, box, rod, pipe, materials: { galvanized, steel, signalBlue, glass, white, rubber, indicator } };
  const flange = (parent: THREE.Object3D, at: number[], direction: number[], radius = .13) => {
    const center = new THREE.Vector3(...at as [number, number, number]);
    const normal = new THREE.Vector3(...direction as [number, number, number]).normalize();
    const body = mesh(new THREE.CylinderGeometry(radius, radius, .055, 24), galvanized, parent, ...at as [number, number, number]);
    body.quaternion.setFromUnitVectors(up, normal);
    const axis = Math.abs(normal.y) > .95 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3().crossVectors(up, normal).normalize();
    const other = new THREE.Vector3().crossVectors(normal, axis).normalize();
    for (let i = 0; i < 6; i++) {
      const angle = i * Math.PI / 3;
      const position = center.clone().addScaledVector(axis, Math.cos(angle) * radius * .78).addScaledVector(other, Math.sin(angle) * radius * .78);
      const bolt = mesh(new THREE.CylinderGeometry(.018, .018, .078, 6), steel, parent, position.x, position.y, position.z);
      bolt.quaternion.copy(body.quaternion);
    }
  };
  const valve = (parent: THREE.Object3D, x: number, y: number, z: number) => {
    rod(parent, [x, y, z - .19], [x, y, z + .19], .115, weatheredRed);
    flange(parent, [x, y, z - .18], [0, 0, 1], .16); flange(parent, [x, y, z + .18], [0, 0, 1], .16);
    mesh(new THREE.SphereGeometry(.135, 16, 10), weatheredRed, parent, x, y, z);
    rod(parent, [x, y, z], [x, y + .2, z], .075, weatheredRed);
    rod(parent, [x, y + .2, z], [x, y + .38, z], .025, galvanized);
    const wheel = mesh(new THREE.TorusGeometry(.14, .018, 6, 24), weatheredRed, parent, x, y + .39, z); wheel.rotation.x = Math.PI / 2;
    for (let i = 0; i < 3; i++) { const a = i * Math.PI * 2 / 3; rod(parent, [x, y + .39, z], [x + Math.cos(a) * .14, y + .39, z + Math.sin(a) * .14], .012, weatheredRed); }
  };
  const part = (x: number, z: number, start: number, end: number) => {
    const group = new THREE.Group(); group.position.set(x, .04, z); model.add(group);
    growing.push({ group, start, end }); return group;
  };

  const slab = box(world, [18, .16, 12], [0, -.1, 0], concrete);
  slab.castShadow = false;
  const apron = box(world, [CONTROL_APRON.width, .15, CONTROL_APRON.depth], [CONTROL_APRON.x, -.106, CONTROL_APRON.z], concrete);
  apron.castShadow = false;
  const bakedShadows = makeBakedGroundShadows();
  world.add(bakedShadows.mesh);
  textures.push(bakedShadows.texture);
  const shadowMap = makeContactShadowMap();
  textures.push(shadowMap);
  const contactMaterial = new THREE.MeshBasicMaterial({ map: shadowMap, transparent: true, depthWrite: false });
  const shadowPlane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const contactSpots = [
    ...SITE_TANKS.map(([x, z, radius]) => ({ x, z, width: 2 * radius + .94, depth: 2 * radius + .94 })),
    { x: PROCESS_HALL.x, z: PROCESS_HALL.z, width: 5.7, depth: 5.7 },
    { x: CONTROL_POST.x, z: CONTROL_POST.z, width: 6.3, depth: 5.5 },
    ...PUMP_X.map(x => ({ x, z: PUMP_PAD.z, width: 1.24, depth: 1.48 })),
  ];
  const contact = new THREE.InstancedMesh(shadowPlane, contactMaterial, contactSpots.length);
  const contactTransform = new THREE.Matrix4();
  contactSpots.forEach(({ x, z, width, depth }, index) => {
    contact.setMatrixAt(index, contactTransform.makeScale(width, 1, depth).setPosition(x, -.016, z));
  });
  contact.renderOrder = 1;
  world.add(contact);
  box(model, [ROAD.width, .035, ROAD.depth], [ROAD.x, .02, ROAD.z], asphalt);
  const marking = material(0xcac5b1, 0, .93);
  for (let z = -4.8; z <= 4.7; z += 1.1) box(model, [.045, .004, .48], [ROAD.x, .04, z], marking).castShadow = false;
  for (const side of [-1, 1]) {
    box(model, [.032, .003, 10.52], [ROAD.x + side * .98, .04, 0], marking).castShadow = false;
  }
  box(model, [2.0, .004, .092], [ROAD.x, .041, 5.02], white).castShadow = false;

  // Four storage tanks: bunds, shell seams, roofs, service rails and ladders.
  const tanks = SITE_TANKS;
  const featuredTank = 3;
  const inspectionShell = shellPaint.clone();
  materials.push(inspectionShell);
  const inspection = new THREE.Group();
  const interiorShell = new THREE.MeshStandardMaterial({ color: 0x536465, metalness: .3, roughness: .72, side: THREE.BackSide });
  const radarDisplay = makeDeviceDisplay('%', 1, '#b2e7cb');
  const gasDisplay = makeDeviceDisplay('%', 2, '#ffd297');
  textures.push(radarDisplay.texture, gasDisplay.texture);
  const levelWaves: THREE.Mesh<THREE.TorusGeometry, THREE.MeshBasicMaterial>[] = [];
  const levelSensorPositions: THREE.Vector3[] = [];
  let inspectionDecal: THREE.MeshStandardMaterial | undefined;
  const fluidMaterial = new THREE.MeshStandardMaterial({ color: 0x288886, emissive: 0x124b45, roughness: .32, transparent: true, depthWrite: false });
  const liquidNormals = makeLiquidNormalMap();
  textures.push(liquidNormals);
  const fluidTopMaterial = new THREE.MeshStandardMaterial({ color: 0x509b94, emissive: 0x0d302c, metalness: .08, roughness: .18, normalMap: liquidNormals, transparent: true, depthWrite: false });
  fluidTopMaterial.normalScale.set(.72, .72);
  const liquid = mesh(new THREE.CylinderGeometry(tanks[featuredTank][2] * .96, tanks[featuredTank][2] * .96, 1, 64, 1, true), fluidMaterial, inspection);
  const liquidTop = mesh(new THREE.CircleGeometry(tanks[featuredTank][2] * .96, 64), fluidTopMaterial, inspection);
  liquidTop.rotation.x = -Math.PI / 2;
  liquid.castShadow = liquidTop.castShadow = false;
  liquid.renderOrder = liquidTop.renderOrder = 2;
  tanks.forEach(([x, z, radius, height], index) => {
    const tank = part(x, z, .1 + index * .035, .34 + index * .035);
    mesh(new THREE.CylinderGeometry(radius + .12, radius + .16, .16, 48), concrete, tank, 0, .08);
    const shellY = height / 2 + .16;
    const turn = 2 * Math.PI;
    const shellGeometry = (segments: number, angle = 0, length = turn) => {
      const geometry = new THREE.CylinderGeometry(radius, radius, height, segments, 1, true, angle, length);
      const uv = geometry.attributes.uv;
      const paintShift = .153 * index;
      for (let i = 0; i < uv.count; i++) uv.setX(i, (angle + length * uv.getX(i)) / turn + paintShift);
      return geometry;
    };
    if (index === featuredTank) {
      // Adjacent panels share a radial grid, so the closed shell has no visible seam.
      const start = -Math.PI / 4;
      const opening = 3 * Math.PI / 4;
      const rearGeometry = shellGeometry(60, start + opening, turn - opening);
      mesh(rearGeometry, shellPaint, tank, 0, shellY, 0, true);
      mesh(rearGeometry, interiorShell, inspection, 0, shellY).castShadow = false;
      const panel = mesh(shellGeometry(36, start, opening), inspectionShell, tank, 0, shellY, 0, true);
      panel.renderOrder = 3;
      tank.add(inspection);
    } else {
      mesh(shellGeometry(96), shellPaint, tank, 0, shellY, 0, true);
    }
    mesh(new THREE.CylinderGeometry(.16, radius + .025, .25, 96), roof, tank, 0, height + .28);
    const labelMap = tankDecal(index); textures.push(labelMap);
    const labelMaterial = new THREE.MeshStandardMaterial({ map: labelMap, transparent: true, depthWrite: false, roughness: .8, polygonOffset: true, polygonOffsetFactor: -1 });
    if (index === featuredTank) inspectionDecal = labelMaterial;
    const labelRadius = radius + .006;
    const labelArc = .95 / labelRadius;
    const labelGeometry = new THREE.CylinderGeometry(labelRadius, labelRadius, .48, 20, 1, true, tankLabelAngle(index) - labelArc / 2, labelArc);
    const label = mesh(labelGeometry, labelMaterial, tank, 0, height * .7);
    label.castShadow = false;
    if (index === featuredTank) label.renderOrder = 4;
    ring(tank, radius + .012, .34, .016, green);
    ring(tank, radius + .041, .172, .029, steel);
    for (let i = 0; i < 12; i++) {
      const angle = (i + .5) * Math.PI / 6;
      const lug = box(tank, [.155, .046, .102], [(radius + .062) * Math.cos(angle), .174, (radius + .062) * Math.sin(angle)], roof);
      lug.rotation.y = -angle;
      mesh(new THREE.CylinderGeometry(.03, .03, .037, 6), steel, tank, (radius + .102) * Math.cos(angle), .216, (radius + .102) * Math.sin(angle)).castShadow = false;
    }
    for (let angle = 0; angle < Math.PI * 2; angle += Math.PI / 8) {
      rod(tank, [Math.cos(angle) * .18, height + .405, Math.sin(angle) * .18], [Math.cos(angle) * radius, height + .17, Math.sin(angle) * radius], .009, roof);
    }
    buildTankAccess(tank, radius, height, tankLadderDirection(index), { box, rod, mesh, materials: { steel, galvanized, silver, roof } });
    const hatchY = roofHeightAt(height, radius, Math.hypot(.45, .15));
    mesh(new THREE.CylinderGeometry(.152, .17, .105, 24), galvanized, tank, .45, hatchY + .044, .15);
    flange(tank, [.45, hatchY + .105, .15], [0, 1, 0], .2);
    pipe(tank, [[.4, hatchY + .13, .15], [.4, hatchY + .19, .15], [.5, hatchY + .19, .15], [.5, hatchY + .13, .15]], .015, steel);
    const ventY = roofHeightAt(height, radius, Math.hypot(.53, .36));
    rod(tank, [-.53, ventY - .012, -.36], [-.53, ventY + .22, -.36], .043, pipeMetal);
    flange(tank, [-.53, ventY + .038, -.36], [0, 1, 0], .088);
    mesh(new THREE.CylinderGeometry(.065, .102, .065, 18), galvanized, tank, -.53, ventY + .233, -.36);
    const manwayAngle = index === featuredTank ? 2.15 : tankLadderDirection(index) > 0 ? -.97 : -2.14;
    const manwayAxis = new THREE.Vector3(Math.sin(manwayAngle), 0, Math.cos(manwayAngle));
    const manway = (offset: number) => [manwayAxis.x * (radius + offset), .64, manwayAxis.z * (radius + offset)];
    rod(tank, manway(-.015), manway(.102), .146, roof);
    flange(tank, manway(.112), manwayAxis.toArray(), .204);
    rod(tank, manway(.13), manway(.159), .136, silver);
    const out = tankOutletDirection(index);
    pipe(tank, [[0, .5, out * (radius - .08)], [0, .5, out * (radius + .46)]], .09);
    flange(tank, [0, .5, out * (radius + .055)], [0, 0, 1], .16);
    valve(tank, 0, .5, out * (radius + .23));
    const sensor = buildRadarTransmitter(tank, roofHeightAt(height, radius, Math.hypot(.38, .3)), instrumentsKit, index === featuredTank ? radarDisplay.texture : undefined);
    levelSensorPositions.push(sensor.add(tank.position));
    if (index === featuredTank) {
      const geometry = new THREE.TorusGeometry(.2, .009, 5, 32);
      for (let i = 0; i < 3; i++) {
        const wave = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: 0xa2f5e6, transparent: true, depthWrite: false }));
        wave.position.set(-.38, height, .3);
        wave.rotation.x = -Math.PI / 2;
        wave.renderOrder = 5;
        inspection.add(wave);
        levelWaves.push(wave);
      }
    }
  });

  // Processing hall and three vertical vessels.
  const hall = part(PROCESS_HALL.x, PROCESS_HALL.z, .21, .46);
  buildProcessHall(hall, { box, pipe, materials: { concrete, cladding, galvanized, steel, glass, silver } });
  for (const x of VESSEL_X) {
    const vessel = part(x, VESSEL_Z, .29, .48);
    mesh(new THREE.CylinderGeometry(VESSEL_RADIUS, VESSEL_RADIUS, 2.3, 32), silver, vessel, 0, 1.6, 0, true);
    mesh(new THREE.SphereGeometry(VESSEL_RADIUS, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), roof, vessel, 0, 2.75);
    for (const dx of [-.25, .25]) {
      rod(vessel, [dx, .02, 0], [dx, .6, 0], .055);
      box(vessel, [.19, .06, .24], [dx, .03, 0], galvanized);
    }
    ring(vessel, .45, 1.3, .026, pipeMetal);
  }
  const utilities = part(0, 0, .33, .52);
  HEADER_ROUTES.forEach(({ points, radius }, index) => {
    pipe(utilities, points, radius);
    const { y, z } = HEADERS[index];
    flange(utilities, [-7, .5, z], [1, 0, 0]);
    flange(utilities, [7.8, y, z], [1, 0, 0]);
  });
  tanks.forEach(([x, z, radius], index) => {
    const out = tankOutletDirection(index);
    pipe(utilities, [[x, .5, z + out * (radius + .44)], [x, .5, HEADERS[index < 2 ? 0 : 1].z]], .09);
  });
  for (const x of [-7, -4, -1]) box(utilities, [.18, .425, .8], [x, .2125, -.45], concrete);
  VESSEL_SUPPLY_ROUTES.forEach(({ points, radius }, index) => {
    pipe(utilities, points, radius);
    flange(utilities, [VESSEL_X[index], .75, .93], [0, 0, 1], .12);
  });

  const controlRoom = part(CONTROL_POST.x, CONTROL_POST.z, .31, .51);
  const roomHeight = CONTROL_POST.height;
  const trim = material(0x34413f, .24, .56);
  const graphite = material(0x1b2829, .18, .65);
  const cabinet = material(0x657472, .12, .67);
  const liner = material(0x8f9a97, .08, .76);
  const screenFrame = material(0x0f1819, .24, .54);
  const desk = material(0xbab8a5, .07, .58);
  const luminaire = material(0xc4d9ce, .0, .5);
  luminaire.emissive.setHex(0xdfefe6);
  luminaire.emissiveIntensity = 1.3;
  CONTROL_SHELL.forEach(({ name, size, at }) => {
    box(controlRoom, size, at, name === 'пол' ? concrete : name === 'кровля' ? galvanized : cladding);
    if (name === 'боковая стена') {
      const x = at[0] - Math.sign(at[0]) * .07;
      box(controlRoom, [.022, 2.4, 3.93], [x, 1.43, 0], liner);
      box(controlRoom, [.04, .19, 3.93], [x, .25, 0], graphite);
      for (const z of [-1.26, -.5, .26, 1.02, 1.78]) box(controlRoom, [.023, 2.23, .012], [x * .995, 1.42, z], trim);
    }
  });
  for (let x = -1.82; x <= 1.82; x += .36) {
    box(controlRoom, [.018, .022, CONTROL_POST.depth + .113], [x, roomHeight + .124, 0], galvanized).castShadow = false;
  }
  for (const z of [-CONTROL_FRONT - .087, CONTROL_FRONT + .087]) {
    box(controlRoom, [CONTROL_POST.width + .155, .092, .052], [0, roomHeight + .072, z], trim);
  }
  box(controlRoom, [4.01, .03, 3.84], [0, .162, 0], graphite);
  for (const x of [-1.48, -.74, 0, .74, 1.48]) box(controlRoom, [.009, .004, 3.82], [x, .179, 0], rubber);
  for (const z of [-1.44, -.72, 0, .72, 1.44]) box(controlRoom, [3.99, .004, .008], [0, .179, z], rubber);
  box(controlRoom, [.58, .008, 1.62], [0, .184, 1.18], rubber);
  box(controlRoom, [1.48, .17, .48], [0, .085, CONTROL_FRONT + .238], concrete);
  box(controlRoom, [1.42, .028, .14], [0, .181, CONTROL_FRONT + .01], galvanized);
  for (const x of [-.646, .646]) box(controlRoom, [.041, 2.1, .072], [x, 1.222, CONTROL_FRONT + .015], trim);
  box(controlRoom, [1.34, .073, .095], [0, 2.301, CONTROL_FRONT + .02], trim);
  box(controlRoom, [.12, .22, .062], [-.834, 1.30, CONTROL_FRONT + .038], graphite);
  box(controlRoom, [.054, .023, .012], [-.834, 1.361, CONTROL_FRONT + .074], indicator);
  const doorLeaf = new THREE.Group();
  controlRoom.add(doorLeaf);
  doorLeaf.position.set(CONTROL_DOOR.hingeX, 0, CONTROL_DOOR.hingeZ);
  const leafWidth = CONTROL_DOOR.width - .023;
  mesh(new RoundedBoxGeometry(leafWidth, 2.08, .048, 1, .012), cabinet, doorLeaf, -leafWidth / 2, 1.227);
  box(doorLeaf, [leafWidth - .042, 2.032, .006], [-leafWidth / 2, 1.227, -.024], rubber);
  box(doorLeaf, [leafWidth - .064, 2.012, .008], [-leafWidth / 2, 1.227, -.027], cabinet);
  box(doorLeaf, [leafWidth - .05, .22, .014], [-leafWidth / 2, .337, .028], galvanized);
  for (const side of [-1, 1]) {
    box(doorLeaf, [.04, .168, .016], [-leafWidth + .13, 1.154, side * .031], trim);
    box(doorLeaf, [.113, .032, .043], [-leafWidth + .174, 1.154, side * .052], galvanized);
  }
  for (const y of [.34, 1.24, 2.105]) {
    box(controlRoom, [.08, .101, .087], [.645, y, CONTROL_DOOR.hingeZ + .037], galvanized);
    rod(controlRoom, [CONTROL_DOOR.hingeX, y - .048, CONTROL_DOOR.hingeZ], [CONTROL_DOOR.hingeX, y + .048, CONTROL_DOOR.hingeZ], .026, galvanized);
  }
  doorLeaf.traverse(object => { if (object instanceof THREE.Mesh) object.castShadow = false; });
  const entrySign = makeRoomSign('ПОСТ КОНТРОЛЯ', 'СБ+  /  ВХОД', 1.02 / .225);
  textures.push(entrySign);
  const entrySignMesh = mesh(new THREE.PlaneGeometry(1.02, .225), new THREE.MeshBasicMaterial({ map: entrySign, toneMapped: false }), controlRoom, -1.337, 1.87, CONTROL_FRONT + .015);
  entrySignMesh.castShadow = false;

  // Кабельный ввод проходит к основанию стены по закрытому каналу под полом.
  pipe(controlRoom, [[0, 2.47, -CONTROL_FRONT - .064], [0, .09, -CONTROL_FRONT - .064], [0, .09, CONTROL_SCREEN_Z + .09]], .038, galvanized);
  box(controlRoom, [.23, .22, .17], [0, 2.4, -CONTROL_FRONT - .09], graphite);
  box(controlRoom, [3.98, 2.38, .19], [0, 1.49, CONTROL_SCREEN_Z - .147], graphite);
  box(controlRoom, [3.91, .145, .153], [0, 2.62, CONTROL_SCREEN_Z - .12], trim);
  const wallSign = makeRoomSign('СБ+  /  ПОСТ КОНТРОЛЯ', 'РЕЗЕРВУАРНЫЙ ПАРК', 2.34 / .16);
  textures.push(wallSign);
  const wallSignMesh = mesh(new THREE.PlaneGeometry(2.34, .16), new THREE.MeshBasicMaterial({ map: wallSign, toneMapped: false }), controlRoom, 0, 2.625, CONTROL_SCREEN_Z - .04);
  wallSignMesh.castShadow = false;
  for (const x of [-1.65, 1.65]) box(controlRoom, [.52, .013, .016], [x, 2.621, CONTROL_SCREEN_Z - .025], indicator);
  const screens = [0, 1, 2, 3].map(makeControlScreen);
  screens.forEach(({ texture }, index) => {
    textures.push(texture);
    const x = index % 2 === 0 ? -.963 : .963;
    const y = index < 2 ? 2.011 : 1.024;
    box(controlRoom, [1.91, .97, .12], [x, y, CONTROL_SCREEN_Z - .062], screenFrame);
    const display = mesh(new THREE.PlaneGeometry(1.867, .93), new THREE.MeshBasicMaterial({ map: texture, toneMapped: false }), controlRoom, x, y, CONTROL_SCREEN_Z + .002);
    display.castShadow = false;
    display.receiveShadow = false;
  });
  const rackZ = CONTROL_SCREEN_Z + .125;
  box(controlRoom, [3.91, .045, .47], [0, .519, rackZ - .17], trim);
  for (const x of [-1.56, -.78, 0, .78, 1.56]) {
    box(controlRoom, [.76, .315, .376], [x, .342, rackZ - .11], cabinet);
    box(controlRoom, [.67, .114, .015], [x, .409, rackZ + .083], screenFrame);
    for (let i = 0; i < 4; i++) box(controlRoom, [.022, .014, .014], [x - .19 + i * .093, .425, rackZ + .094], indicator);
    for (let i = 0; i < 5; i++) box(controlRoom, [.29, .009, .016], [x - .083, .366 - i * .026, rackZ + .085], trim);
    box(controlRoom, [.032, .087, .026], [x + .28, .326, rackZ + .098], galvanized);
  }
  const networkCabinet = CONTROL_FURNITURE[4];
  box(controlRoom, networkCabinet.size, networkCabinet.at, graphite);
  box(controlRoom, [.354, 1.362, .019], [-1.8, .88, .302], trim);
  for (let i = 0; i < 8; i++) {
    box(controlRoom, [.266, .043, .012], [-1.8, 1.39 - i * .092, .318], screenFrame);
    box(controlRoom, [.024, .013, .011], [-1.713, 1.393 - i * .092, .326], indicator);
  }
  const deskZ = CONTROL_FURNITURE[2].at[2];
  mesh(new RoundedBoxGeometry(1.51, .056, .73, 1, .024), desk, controlRoom, 1.23, .818, deskZ);
  box(controlRoom, [1.35, .035, .048], [1.23, .781, deskZ + .332], trim);
  box(controlRoom, [1.47, .11, .058], [1.23, .749, deskZ + .335], graphite);
  for (const x of [.57, 1.88]) {
    box(controlRoom, [.104, .58, .53], [x, .476, deskZ - .02], trim);
    box(controlRoom, [.162, .039, .57], [x, .20, deskZ - .02], cabinet);
  }
  box(controlRoom, [.59, .021, .22], [1.076, .856, deskZ + .09], graphite);
  for (let row = 0; row < 4; row++) for (let column = 0; column < 12; column++) {
    box(controlRoom, [.033, .012, .032], [.833 + column * .044, .869, deskZ + .015 + row * .043], cabinet);
  }
  box(controlRoom, [.188, .005, .224], [1.627, .849, deskZ + .106], rubber);
  const mouse = mesh(new THREE.SphereGeometry(.054, 16, 8), trim, controlRoom, 1.627, .869, deskZ + .11);
  mouse.scale.set(1, .48, 1.41);
  const [chairX, , chairZ] = CONTROL_FURNITURE[3].at;
  rod(controlRoom, [chairX, .206, chairZ], [chairX, .523, chairZ], .041, galvanized);
  mesh(new RoundedBoxGeometry(.48, .102, .461, 1, .045), graphite, controlRoom, chairX, .55, chairZ);
  const chairBack = mesh(new RoundedBoxGeometry(.446, .445, .085, 1, .038), graphite, controlRoom, chairX, .788, chairZ + .199);
  chairBack.rotation.x = .13;
  const lumbar = mesh(new RoundedBoxGeometry(.34, .147, .058, 1, .026), rubber, controlRoom, chairX, .719, chairZ + .149);
  lumbar.rotation.x = .13;
  for (const x of [chairX - .26, chairX + .26]) {
    box(controlRoom, [.037, .16, .045], [x, .645, chairZ + .031], trim);
    box(controlRoom, [.053, .044, .242], [x, .727, chairZ + .02], graphite);
  }
  for (let i = 0; i < 5; i++) {
    const angle = i * Math.PI * 2 / 5;
    const x = chairX + Math.cos(angle) * .252, z = chairZ + Math.sin(angle) * .252;
    rod(controlRoom, [chairX, .252, chairZ], [x, .221, z], .018, trim);
    mesh(new THREE.SphereGeometry(.026, 10, 8), rubber, controlRoom, x, .21, z);
  }
  box(controlRoom, [4.01, .032, 3.91], [0, roomHeight - .018, 0], liner);
  for (const z of [-.94, .8]) {
    box(controlRoom, [3.97, .032, .058], [0, roomHeight - .033, z], trim);
    for (const x of [-1.12, 1.12]) box(controlRoom, [1.47, .017, .108], [x, roomHeight - .055, z], luminaire);
  }
  const interiorLight = new THREE.PointLight(0xe6f4ed, 4.1, 4.1, 2);
  interiorLight.position.set(0, 2.63, .39);
  controlRoom.add(interiorLight);

  // Site details anchor the scale: bunding, pipe racks, pump skids and a service vehicle.
  const details = part(0, 0, .25, .5);
  const { west, east, north, south } = TANK_BUND;
  for (const z of [north, south]) box(details, [east - west, .38, .14], [(west + east) / 2, .19, z], concrete);
  for (const x of [west, east]) box(details, [.14, .38, south - north], [x, .19, (north + south) / 2], concrete);
  for (const wallZ of [north, south]) {
    const z = wallZ + (wallZ < 0 ? .1 : -.1);
    rod(details, [-7.8, .6, z], [.2, .6, z], .045, weatheredRed);
    for (const x of [-7.65, -5.15, -2.65, -.15]) {
      box(details, [.14, .035, .14], [x, .392, wallZ], galvanized);
      rod(details, [x, .41, wallZ], [x, .552, z], .023, galvanized);
    }
  }
  for (const x of RACK_X) {
    const [back, front] = RACK_FEET_Z;
    for (const z of [back, front]) {
      box(utilities, [.22, .12, .22], [x, .06, z], concrete);
      box(utilities, [.152, .028, .149], [x, .132, z], galvanized);
      box(utilities, [.085, 1.895, .087], [x, 1.066, z], steel);
    }
    box(utilities, [.15, .13, front - back + .105], [x, 2.01, (back + front) / 2], steel);
    for (const { y, z } of HEADERS) {
      const shoeHeight = y - .075 - 2.075;
      if (shoeHeight > .01) box(utilities, [.12, shoeHeight, .15], [x, 2.075 + shoeHeight / 2, z], galvanized);
      const clampBand = mesh(new THREE.TorusGeometry(.078, .007, 5, 20), galvanized, utilities, x, y, z);
      clampBand.rotation.y = Math.PI / 2;
    }
  }
  PUMP_X.forEach((x, i) => {
    box(details, [PUMP_PAD.width, .12, PUMP_PAD.depth], [x, .1, PUMP_PAD.z], concrete);
    box(details, [.49, .034, .91], [x, .181, 2.45], steel);
    for (const dx of [-.197, .197]) {
      for (const z of [2.075, 2.83]) mesh(new THREE.CylinderGeometry(.028, .028, .026, 6), galvanized, details, x + dx, .207, z);
    }
    const motor = mesh(new THREE.CylinderGeometry(.18, .18, .5, 24), signalBlue, details, x, .35, 2.55); motor.rotation.x = Math.PI / 2;
    for (const dx of [-.104, .104]) box(details, [.082, .073, .36], [x + dx, .196, 2.56], signalBlue);
    for (let j = 0; j < 13; j++) {
      const angle = j * 2 * Math.PI / 13;
      const fin = box(details, [.023, .04, .37], [x + .176 * Math.sin(angle), .35 + .176 * Math.cos(angle), 2.55], signalBlue);
      fin.rotation.z = -angle;
      fin.castShadow = false;
    }
    rod(details, [x, .35, 2.752], [x, .35, 2.82], .187, signalBlue);
    for (let row = -2; row <= 2; row++) {
      const span = 2 * Math.sqrt(.148 ** 2 - (row * .048) ** 2);
      box(details, [span, .016, .012], [x, .35 + row * .048, 2.823], steel).castShadow = false;
    }
    box(details, [.137, .064, .133], [x, .561, 2.56], signalBlue);
    box(details, [.145, .014, .143], [x, .6, 2.56], galvanized).castShadow = false;
    // Axial suction, bolted casing, tangential discharge and a guarded coupling.
    const casing = [[0, -.116], [.102, -.116], [.164, -.078], [.182, -.034], [.182, .055], [.148, .092], [.072, .119], [0, .119]];
    mesh(new THREE.LatheGeometry(casing.map(([radius, length]) => new THREE.Vector2(radius, length)), 28), signalBlue, details, x, .35, 2.12).rotation.x = Math.PI / 2;
    flange(details, [x, .35, 2.06], [0, 0, 1], .173);
    rod(details, [x, .35, 2.235], [x, .35, 2.367], .077, galvanized);
    mesh(new THREE.CylinderGeometry(.1, .1, .131, 20, 1, true, Math.PI / 2, Math.PI), weatheredRed, details, x, .35, 2.295)
      .rotation.x = Math.PI / 2;
    box(details, [.242, .115, .23], [x, .226, 2.127], signalBlue);
    rod(details, [x + .115, .35, 2.12], [x + .226, .35, 2.12], .10, signalBlue);
    pipe(details, PUMP_INTAKE_ROUTES[i].points, PUMP_INTAKE_ROUTES[i].radius);
    flange(details, [VESSEL_X[i], .65, 1.86], [0, 0, 1]);
    pipe(details, PUMP_DISCHARGE_ROUTES[i].points, PUMP_DISCHARGE_ROUTES[i].radius);
    flange(details, [x + .26, .35, 2.12], [1, 0, 0], .11);
  });
  const truck = new THREE.Group(); truck.position.set(SERVICE_TRUCK.x, 0, SERVICE_TRUCK.startZ); details.add(truck);
  const truckWheels = buildServiceTruck(truck, instrumentsKit);
  const truckShadow = new THREE.Mesh(shadowPlane, contactMaterial);
  truckShadow.position.y = .004;
  truckShadow.scale.set(1.24, 1, 2.08);
  truck.add(truckShadow);
  // Perimeter mesh stays light: lines rather than hundreds of fence meshes.
  const fence = part(0, 0, .39, .57);
  const fencePoints = SITE_FENCE;
  const fenceSegments: number[] = [];
  const fenceMaterial = new THREE.LineBasicMaterial({ color: 0x647471, transparent: true, opacity: .5 });
  for (let side = 0; side < fencePoints.length - 1; side++) {
    const [x1, z1] = fencePoints[side]; const [x2, z2] = fencePoints[side + 1];
    if (x1 === 3.7 && x2 === 1) continue;
    const count = Math.ceil(Math.hypot(x2 - x1, z2 - z1) / .6);
    for (let i = 0; i <= count; i++) {
      const x = THREE.MathUtils.lerp(x1, x2, i / count), z = THREE.MathUtils.lerp(z1, z2, i / count);
      fenceSegments.push(x, 0, z, x, 1, z);
    }
    const supports = Math.ceil(Math.hypot(x2 - x1, z2 - z1) / 2.1);
    for (let i = 0; i < supports; i++) {
      const x = THREE.MathUtils.lerp(x1, x2, i / supports), z = THREE.MathUtils.lerp(z1, z2, i / supports);
      box(fence, [.051, 1.06, .051], [x, .49, z], galvanized);
      box(fence, [.114, .044, .114], [x, -.039, z], concrete);
    }
    for (const h of [.25, .55, .95]) fenceSegments.push(x1, h, z1, x2, h, z2);
  }
  const fenceGeometry = new THREE.BufferGeometry();
  fenceGeometry.setAttribute('position', new THREE.Float32BufferAttribute(fenceSegments, 3));
  fence.add(new THREE.LineSegments(fenceGeometry, fenceMaterial));

  // Camera masts and translucent fields of view appear during commissioning.
  const securityMaterials: THREE.Material[] = [];
  const coverage = createCameraCoverage();
  const networkMat = new THREE.LineBasicMaterial({ color: 0xc6ed9d, transparent: true, opacity: .8 });
  securityMaterials.push(networkMat);
  const cameraLocations = [[-7.8, 4.8, -.5], [7.83, -4.8, Math.PI * .8], [-7.59, -4.54, -Math.PI * .8], [.96, 5.05, .5]];
  cameraLocations.forEach(([x, z, direction], index) => {
    const mast = new THREE.Group(); mast.position.set(x, .05, z); mast.rotation.y = direction; security.add(mast);
    box(mast, [.35, .08, .35], [0, .04, 0], concrete);
    buildSecurityCamera(mast, instrumentsKit);
    mast.add(coverage.field(index));
    line([[.36, .04, 0], [-1.8, .04, -3.7], [.36, .04, -4.25], [2.5, .04, -3.7], [.36, .04, 0]], mast, networkMat);
  });
  const perimeter = line(SITE_FENCE.map(([x, z]) => [x, .1, z]), security, networkMat);
  perimeter.renderOrder = 2;
  box(security, [.31, .09, .32], [3.65, .045, 5.4], concrete);
  mesh(new RoundedBoxGeometry(.23, .78, .23, 1, .031), white, security, 3.65, .477, 5.4);
  box(security, [.145, .208, .032], [3.65, .634, 5.526], rubber);
  box(security, [.073, .046, .014], [3.65, .668, 5.547], indicator).castShadow = false;
  box(security, [2.48, .074, .064], [2.39, .852, 5.4], white);
  for (let x = 1.26; x < 3.6; x += .45) box(security, [.187, .076, .067], [x, .852, 5.4], weatheredRed);
  // Roof-mounted markers identify the two demonstration fire channels.
  const fireMat = new THREE.MeshBasicMaterial({ color: 0xe1b970, transparent: true, opacity: .9 });
  securityMaterials.push(fireMat);
  const fireSources = [[4.8, -2.8], [6.4, -1.8]].map(([x, z]) => {
    const roofY = HALL_ROOF.height + .014 - .049 * Math.abs(x - PROCESS_HALL.x) / (HALL_ROOF.width / 2);
    box(security, [.24, .045, .22], [x, roofY + .017, z], galvanized);
    rod(security, [x, roofY + .029, z], [x, roofY + .172, z], .042, steel);
    mesh(new THREE.CylinderGeometry(.086, .097, .04, 20), weatheredRed, security, x, roofY + .161, z);
    mesh(new THREE.SphereGeometry(.077, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), fireMat, security, x, roofY + .178, z).castShadow = false;
    return new THREE.Vector3(x, roofY + .23, z);
  });

  const instruments = new THREE.Group(); world.add(instruments);
  const gasWaves: THREE.Mesh<THREE.TorusGeometry, THREE.MeshBasicMaterial>[] = [];
  const gasRing = new THREE.TorusGeometry(.18, .006, 4, 32);
  const gasSensorPositions: THREE.Vector3[] = [];
  GAS_LOCATIONS.forEach(location => {
    const { x, z } = location;
    const detector = new THREE.Group(); detector.position.set(x, .05, z); instruments.add(detector);
    detector.rotation.y = location === FEATURED_GAS ? .52 : 0;
    box(detector, [.32, .09, .32], [0, .045, 0], concrete);
    buildGasDetector(detector, instrumentsKit, location === FEATURED_GAS ? gasDisplay.texture : undefined);
    gasSensorPositions.push(detector.localToWorld(new THREE.Vector3(.05, 1.28, .12)));
    for (let i = 0; i < 3; i++) {
      const wave = new THREE.Mesh(gasRing, new THREE.MeshBasicMaterial({ color: 0xffcf86, transparent: true, depthWrite: false }));
      wave.position.set(.05, 1, .12);
      wave.rotation.x = -Math.PI / 2;
      detector.add(wave);
      gasWaves.push(wave);
    }
  });

  const signalFlow = createSignalFlow([
    ...levelSensorPositions,
    ...gasSensorPositions,
    ...cameraLocations.map(([x, z]) => new THREE.Vector3(x, 2.7, z)),
    ...fireSources,
    new THREE.Vector3(3.65, .9, 5.4),
  ]);
  world.add(signalFlow.group);
  const eye = new THREE.Vector3(), focus = new THREE.Vector3();
  const moving = new Set<THREE.Object3D>([liquid, liquidTop, ...levelWaves, ...gasWaves]);
  const meshCount = () => { let count = 0; scene.traverse(object => { if (object instanceof THREE.Mesh) count++; }); return count; };
  canvas.dataset.meshesBefore = String(meshCount());
  // The mounts share the same reveal transform. Batch static hardware across mounts.
  for (const root of [security, instruments]) {
    for (const group of [...root.children]) {
      if (!(group instanceof THREE.Group)) continue;
      for (const child of [...group.children]) if (!moving.has(child)) root.attach(child);
      if (!group.children.length) root.remove(group);
    }
  }
  for (const root of [model, security, instruments]) batchStaticParts(root, moving);
  canvas.dataset.meshesAfter = String(meshCount());
  const animatedTransforms = new Set<THREE.Object3D>([
    ...moving, ...growing.map(({ group }) => group), security, instruments, truck, ...truckWheels, doorLeaf,
  ]);
  scene.traverse(object => {
    if (animatedTransforms.has(object)) return;
    object.updateMatrix();
    object.matrixAutoUpdate = false;
  });
  const planColor = new THREE.Color(0x10251f), daylightColor = new THREE.Color(daylightFogColor);
  let shadowReady = false, indoors = false, lastScreenTime = -1, lastScreenProgress = -1, lastScreenStill = false;
  let width = 0, height = 0, resolution = 1, lastCameraProgress = -1;
  const resizeBuffer = () => {
    const maxPixels = width < 600 ? 580_000 : 1_650_000;
    const dpr = Math.min(window.devicePixelRatio || 1, width < 600 ? 1.3 : 1.4, Math.sqrt(maxPixels / (width * height))) * resolution;
    renderer.setDrawingBufferSize(width, height, dpr);
    renderer.domElement.dataset.renderScale = resolution.toFixed(2);
  };
  let frameNumber = 0;
  let telemetry = demoTelemetry(0), shotProgress = -1, shotStill = false;
  const featuredGas = GAS_LOCATIONS.indexOf(FEATURED_GAS);
  const phases = ['plan', 'flyover', 'levels', 'gas', 'signals', 'control'];
  const render = (input: number, still: boolean, time = 0) => {
    if (disposed || !width || !height) return;
    const p = still ? 1 : clamp(input, 0, 1);
    const build = Math.min(1, p * 2.4);
    const systems = ramp(build, .57, .79);
    const inside = p > .982;
    const levelFocus = still ? 0 : ramp(p, .33, .39) * (1 - ramp(p, .52, .56));
    const gasFocus = still ? 0 : ramp(p, .53, .58) * (1 - ramp(p, .7, .74));
    if (p !== shotProgress || still !== shotStill) {
      telemetry = demoTelemetry(p);
      radarDisplay.update(telemetry.levels[featuredTank]);
      gasDisplay.update(telemetry.gases[featuredGas]);
      if (inside !== indoors) {
        indoors = inside;
        for (const child of model.children) child.visible = child === controlRoom || !inside;
      }
      const solid = ramp(build, .12, .48);
      const daylight = ramp(p, .035, .18);
      skyMaterial.opacity = daylight;
      skyDome.visible = surroundings.visible = daylight > .001 && !inside;
      outsideMaterials.forEach(mat => {
        mat.opacity = daylight; mat.depthWrite = daylight > .98;
        if (mat.transparent !== (daylight < 1)) { mat.transparent = daylight < 1; mat.needsUpdate = true; }
      });
      fog.color.copy(planColor).lerp(daylightColor, daylight);
      fog.density = daylightFogDensity * daylight;
      plan.update(p);
      model.visible = solid > .001;
      materials.forEach(mat => {
        mat.opacity = solid; mat.depthWrite = solid > .98;
        const transparent = solid < 1 || (mat === inspectionShell && levelFocus > .001);
        if (mat.transparent !== transparent) { mat.transparent = transparent; mat.needsUpdate = true; }
      });
      wireMaterial.opacity = .72 * (1 - ramp(build, .28, .6));
      wireMaterial.visible = wireMaterial.opacity > .001;
      groundWire.opacity = .34 * (1 - ramp(build, .15, .6));
      slab.visible = apron.visible = solid > .01 && !inside;
      contactMaterial.opacity = ramp(p, .155, .255) * (renderer.shadowMap.enabled ? .52 : .78);
      contact.visible = slab.visible && contactMaterial.opacity > .001;
      bakedShadows.material.opacity = ramp(p, .195, .29);
      bakedShadows.mesh.visible = slab.visible && !renderer.shadowMap.enabled && bakedShadows.material.opacity > .001;
      growing.forEach(({ group, start, end }) => { group.scale.y = Math.max(.001, ramp(build, start, end)); });
      truck.position.z = serviceTruckPosition(p);
      for (const wheel of truckWheels) wheel.rotation.x = (truck.position.z - SERVICE_TRUCK.startZ) / SERVICE_TRUCK.wheelRadius;
      security.visible = instruments.visible = systems > .01 && !inside;
      security.scale.y = instruments.scale.y = Math.max(.001, systems);
      securityMaterials.forEach(mat => { mat.opacity = systems * (mat === fireMat ? .9 : .57); });
      inspectionShell.opacity = solid * (1 - levelFocus * .9);
      inspectionShell.depthWrite = solid > .98 && levelFocus <= .001;
      if (inspectionDecal) inspectionDecal.opacity = solid * (1 - levelFocus * .4);
      inspection.visible = levelFocus > .001;
      if (inspection.visible) {
        const level = telemetry.levels[featuredTank] / 100 * tanks[featuredTank][3];
        liquid.scale.y = level;
        liquid.position.y = .16 + level / 2;
        liquidTop.position.y = .16 + level;
        fluidMaterial.opacity = levelFocus * .84;
        fluidTopMaterial.opacity = levelFocus * .9;
      }
      gasWaves.forEach(wave => { wave.visible = gasFocus > .001; });
      fenceMaterial.opacity = .50 * (1 - .84 * Math.max(gasFocus, ramp(p, .87, .91)));
      doorLeaf.rotation.y = CONTROL_DOOR.angle * controlDoorOpening(p);
      sun.shadow.intensity = ramp(p, .195, .235);
      if (!shadowReady && sun.shadow.intensity > 0 && !inside && renderer.shadowMap.enabled) {
        renderer.shadowMap.needsUpdate = true;
        shadowReady = true;
      }
      const roomLight = ramp(p, .89, .96);
      interiorLight.visible = roomLight > .001;
      interiorLight.intensity = 4.1 * roomLight;
      canvas.dataset.phase = phases[chapterAt(p)];
      shotProgress = p;
      shotStill = still;
    }
    if (inspection.visible) {
      liquidNormals.offset.set(time * .028 % 1, time * .017 % 1);
      levelWaves.forEach((wave, index) => {
        const cycle = (time * .65 + index / 3) % 1;
        wave.position.y = THREE.MathUtils.lerp(tanks[featuredTank][3] + .13, liquidTop.position.y, cycle);
        wave.scale.setScalar(.55 + cycle * 2.8);
        wave.material.opacity = levelFocus * .85 * waveEnvelope(cycle);
      });
    }
    if (gasFocus > .001) gasWaves.forEach((wave, index) => {
      const cycle = (time * .59 + index / 3 + Math.floor(index / 3) * .11) % 1;
      wave.scale.setScalar(.54 + cycle * 3.2);
      wave.position.y = .99 + cycle * .16;
      wave.material.opacity = gasFocus * .52 * waveEnvelope(cycle);
    });
    const linked = ramp(p, .69, .77);
    coverage.update(systems * (.16 + linked * .26) * (1 - ramp(p, .88, .97)), linked, time);
    signalFlow.update(linked, 1 - ramp(p, .88, .975), time, canvas.height);
    if (p > .87 && (time - lastScreenTime >= .058 || still !== lastScreenStill || ((p === 1 || time === 0) && p !== lastScreenProgress))) {
      screens.forEach(screen => screen.update(telemetry, still ? 0 : time));
      lastScreenProgress = p;
      lastScreenTime = time;
      lastScreenStill = still;
    }
    if (p !== lastCameraProgress) {
      const framing = sampleFacilityCamera(p, camera.aspect, eye, focus);
      camera.position.copy(eye);
      camera.fov = framing.fov;
      flightOrientation(p, eye, focus, camera.quaternion);
      // The CSS size keeps framing independent from the adaptive drawing buffer.
      camera.setViewOffset(width, height, width * framing.viewX, height * framing.viewY, width, height);
      lastCameraProgress = p;
    }
    renderer.render(scene, camera);
    canvas.dataset.frames = String(++frameNumber);
    canvas.dataset.drawCalls = String(renderer.info.render.calls);
    canvas.dataset.triangles = String(renderer.info.render.triangles);
  };
  return {
    render,
    async prepare(onProgress) {
      await assets;
      if (disposed) return;
      if (assetError) throw new Error('Не удалось загрузить материалы сцены');
      await Promise.all(textures.flatMap(texture => texture.image instanceof HTMLImageElement ? [texture.image.decode()] : []));
      // Warm the static shadow map with the full site assembled, then cover the other material states.
      const stages = [.81, .10, .23, .45, .64, .885, .94, 1];
      try {
        for (const [index, stage] of stages.entries()) {
          await new Promise(resolve => setTimeout(resolve, 0));
          if (disposed) return;
          // Компилируем материалы в том же режиме вывода, что и при пролёте.
          renderer.setViewport(0, 0, 80, 80);
          render(stage, false);
          onProgress((index + 1) / stages.length);
        }
      } finally {
        if (!disposed) renderer.setViewport(0, 0, width, height);
      }
    },
    resize(nextWidth, nextHeight) {
      if (disposed || !nextWidth || !nextHeight || (nextWidth === width && nextHeight === height)) return;
      width = nextWidth;
      height = nextHeight;
      const shadows = width >= 600;
      if (renderer.shadowMap.enabled !== shadows) {
        renderer.shadowMap.enabled = shadows;
        shadowReady = false;
        shotProgress = -1;
      }
      resizeBuffer();
      camera.aspect = width / height;
      lastCameraProgress = -1;
    },
    adjustResolution(scale) {
      if (disposed || !width || !height || scale === resolution) return;
      resolution = scale;
      resizeBuffer();
    },
    dispose() {
      disposed = true;
      const geometries = new Set<THREE.BufferGeometry>();
      const allMaterials = new Set<THREE.Material>();
      scene.traverse(object => {
        const drawable = object as THREE.Mesh;
        if (drawable.geometry) geometries.add(drawable.geometry);
        if (drawable.material) (Array.isArray(drawable.material) ? drawable.material : [drawable.material]).forEach(mat => allMaterials.add(mat));
      });
      geometries.forEach(geometry => geometry.dispose()); allMaterials.forEach(mat => mat.dispose());
      textures.forEach(texture => texture.dispose()); sky?.dispose();
      sun.shadow.map?.dispose(); renderer.dispose(); renderer.forceContextLoss();
    },
  };
}
