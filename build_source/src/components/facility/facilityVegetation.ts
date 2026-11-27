import * as THREE from 'three';

type Plant = { x: number; z: number; height: number; tile: number };

/** Vertical cutouts keep the tree belt detailed with one draw and no foliage shadow pass. */
export function makeWoodland(atlas: THREE.Texture) {
  let seed = 7241;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const plants: Plant[] = [];
  const tree = (x: number, z: number, near: boolean) => {
    const tile = Math.floor(random() * 3);
    const height = (near ? 4.8 : 5.1) + random() * 4.5 + (tile === 2 ? 1 : 0);
    plants.push({ x, z, height, tile });
  };
  for (let i = 0; i < 110; i++) tree(-125 + random() * 250, -67 - random() * 34, false);
  for (let i = 0; i < 48; i++) tree(-120 + random() * 240, 67 + random() * 39, false);
  for (const [centerX, centerZ, count] of [[-41, -34, 14], [-32, -17, 10], [-41, -.5, 12], [-39, 26, 13]]) {
    for (let i = 0; i < count; i++) {
      const angle = random() * Math.PI * 2, radius = 1.8 + random() * 11;
      const z = centerZ + Math.sin(angle) * radius;
      if (z > 6.6 && z < 13.9) continue;
      tree(centerX + Math.cos(angle) * radius, z, true);
    }
  }
  for (let i = 0; i < 24; i++) {
    const x = -23 - random() * 15, z = -28 + random() * 60;
    if (z > 6.6 && z < 13.9) continue;
    plants.push({ x, z, height: 1.0 + random() * 1.5, tile: 3 });
  }
  const geometry = new THREE.PlaneGeometry(1, 1).translate(0, .478, 0);
  const tileOffsets = new Float32Array(plants.length * 3);
  const material = new THREE.MeshBasicMaterial({
    map: atlas, color: 0xf3f1e5, alphaTest: .46, alphaToCoverage: true, side: THREE.DoubleSide, forceSinglePass: true,
  });
  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', 'attribute vec3 atlasTile;\nvoid main() {')
      .replace('#include <uv_vertex>', `
        #include <uv_vertex>
        vMapUv.x = atlasTile.z < 0.0 ? 1.0 - vMapUv.x : vMapUv.x;
        vMapUv = vMapUv * 0.5 + atlasTile.xy;
      `)
      .replace('#include <project_vertex>', `
        vec3 root = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        vec3 towardCamera = cameraPosition - root;
        vec3 right = normalize(vec3(towardCamera.z, 0.0, -towardCamera.x));
        vec3 world = root + right * position.x * length(instanceMatrix[0].xyz);
        world.y += position.y * length(instanceMatrix[1].xyz);
        vec4 mvPosition = viewMatrix * vec4(world, 1.0);
        gl_Position = projectionMatrix * mvPosition;
      `);
    shader.fragmentShader = shader.fragmentShader.replace('#include <alphatest_fragment>', `
      diffuseColor.a /= max(opacity, 0.00001);
      #include <alphatest_fragment>
      diffuseColor.a *= opacity;
    `);
  };
  const woodland = new THREE.InstancedMesh(geometry, material, plants.length);
  woodland.frustumCulled = false;
  const matrix = new THREE.Matrix4();
  const color = new THREE.Color();
  const artworkHeight = [.963, .963, .963, .859];
  plants.forEach(({ x, z, height, tile }, index) => {
    const size = height / artworkHeight[tile];
    matrix.makeScale(size * (.92 + random() * .16), size, 1).setPosition(x, -.25, z);
    woodland.setMatrixAt(index, matrix);
    const brightness = .77 + random() * .27;
    woodland.setColorAt(index, color.setRGB(brightness * .98, brightness, brightness * .95));
    tileOffsets.set([(tile % 2) * .5, tile < 2 ? .5 : 0, random() > .5 ? 1 : -1], index * 3);
  });
  geometry.setAttribute('atlasTile', new THREE.InstancedBufferAttribute(tileOffsets, 3));
  return woodland;
}
