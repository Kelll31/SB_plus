import * as THREE from 'three';
import { pipeCurve } from './facilityGeometry';
import { CONTROL_FRONT, CONTROL_POST, CONTROL_SCREEN_Z } from './facilityLayout';
import { CHANNEL_COUNT, CONTROL_CHANNELS } from './facilityTour';

const packetsPerRoute = 2;
const up = new THREE.Vector3(0, 1, 0);

export function createCameraCoverage() {
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    uniforms: {
      strength: { value: 0 },
      time: { value: 0 },
      sweepStrength: { value: 0 },
      tint: { value: new THREE.Color(CONTROL_CHANNELS[2].color) },
    },
    vertexShader: `
      attribute float sweepOffset;
      varying vec2 footprint;
      varying float phase;
      void main() {
        footprint = uv;
        phase = sweepOffset;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 tint;
      uniform float strength;
      uniform float time;
      uniform float sweepStrength;
      varying vec2 footprint;
      varying float phase;
      void main() {
        vec2 fromCamera = vec2(footprint.x - 0.36, -footprint.y);
        float angle = atan(fromCamera.x, max(fromCamera.y, 0.001));
        float ridge = 0.41 * sin(time * 0.90 + phase);
        float band = 1.0 - smoothstep(0.012, 0.105, abs(angle - ridge));
        float range = length(fromCamera);
        float visibleRange = smoothstep(0.16, 0.7, range) * (1.0 - smoothstep(3.3, 4.4, range));
        gl_FragColor = vec4(tint, strength * visibleRange * (0.23 + band * 0.77 * sweepStrength));
        #include <colorspace_fragment>
      }`,
  });
  const shape = new THREE.Shape();
  shape.moveTo(.36, 0);
  shape.lineTo(-1.8, -3.7);
  shape.quadraticCurveTo(.36, -4.8, 2.5, -3.7);
  shape.closePath();
  const field = (index: number) => {
    const geometry = new THREE.ShapeGeometry(shape, 20);
    geometry.setAttribute('sweepOffset', new THREE.BufferAttribute(new Float32Array(geometry.attributes.position.count).fill(index * 1.48), 1));
    const mesh = new THREE.Mesh(geometry, material);
    mesh.rotation.x = Math.PI / 2;
    mesh.position.y = .027;
    return mesh;
  };
  const update = (strength: number, reveal: number, time: number) => {
    material.uniforms.strength.value = strength;
    material.uniforms.sweepStrength.value = reveal;
    material.uniforms.time.value = time;
  };
  return { field, update };
}

export function createSignalFlow(sources: readonly THREE.Vector3[]) {
  if (sources.length !== CHANNEL_COUNT) throw new Error('Control wall channel count must match the model');
  const group = new THREE.Group();
  const palette = CONTROL_CHANNELS.flatMap(channel => Array.from({ length: channel.count }, () => new THREE.Color(channel.color)));
  const vertices: number[] = [], colors: number[] = [];
  const inletZ = CONTROL_POST.z - CONTROL_FRONT - .064;
  const routes = sources.map((source, index) => {
    const y = Math.max(3.8, source.y + .38) + index * .06;
    const route = pipeCurve([
      source.toArray(), [source.x, y, source.z], [1.4, y, source.z],
      [2.8, y, inletZ], [CONTROL_POST.x, y, inletZ],
      [CONTROL_POST.x, .13, inletZ], [CONTROL_POST.x, .13, CONTROL_POST.z + CONTROL_SCREEN_Z + .09],
    ], .2);
    const points = route.getPoints(10);
    const color = palette[index];
    for (let i = 1; i < points.length; i++) {
      const start = points[i - 1], end = points[i];
      vertices.push(start.x, start.y, start.z, end.x, end.y, end.z);
      colors.push(color.r, color.g, color.b, color.r, color.g, color.b);
    }
    return { route, length: route.getLength(), color };
  });
  const lineGeometry = new THREE.BufferGeometry();
  lineGeometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  lineGeometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const lineMaterial = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false });
  group.add(new THREE.LineSegments(lineGeometry, lineMaterial));

  const count = routes.length * packetsPerRoute;
  const pulseMaterial = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false });
  const pulses = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6), pulseMaterial, count);
  pulses.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  pulses.frustumCulled = false;
  pulses.renderOrder = 2;
  group.add(pulses);

  const positions = new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const glowColors = new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const glowGeometry = new THREE.BufferGeometry().setAttribute('position', positions).setAttribute('color', glowColors);
  const glowMaterial = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexColors: true,
    uniforms: { intensity: { value: 0 }, pixelScale: { value: 1 } },
    vertexShader: `
      uniform float pixelScale;
      varying vec3 vColor;
      void main() {
        vec4 center = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * center;
        gl_PointSize = clamp(pixelScale / max(1.0, -center.z), 1.0, 48.0);
        vColor = color;
      }`,
    fragmentShader: `
      uniform float intensity;
      varying vec3 vColor;
      void main() {
        float radius = length(gl_PointCoord * 2.0 - 1.0);
        float falloff = 1.0 - smoothstep(0.0, 1.0, radius);
        gl_FragColor = vec4(vColor, falloff * falloff * intensity);
        #include <colorspace_fragment>
      }`,
  });
  const glows = new THREE.Points(glowGeometry, glowMaterial);
  glows.frustumCulled = false;
  glows.renderOrder = 3;
  group.add(glows);

  const white = new THREE.Color(0xffffff);
  routes.forEach(({ color }, routeIndex) => {
    const bright = color.clone().lerp(white, .43);
    for (let j = 0; j < packetsPerRoute; j++) pulses.setColorAt(routeIndex * packetsPerRoute + j, bright);
  });
  const head = new THREE.Vector3(), tail = new THREE.Vector3(), direction = new THREE.Vector3(), center = new THREE.Vector3();
  const scale = new THREE.Vector3(), rotation = new THREE.Quaternion(), matrix = new THREE.Matrix4();
  function update(reveal: number, fade: number, time: number, bufferHeight: number) {
    group.visible = reveal > .005 && fade > .005;
    if (!group.visible) return;
    lineMaterial.opacity = reveal * fade * .42;
    pulseMaterial.opacity = reveal * fade;
    glowMaterial.uniforms.intensity.value = reveal * fade * .52;
    glowMaterial.uniforms.pixelScale.value = bufferHeight * .46;
    routes.forEach(({ route, length, color }, index) => {
      for (let j = 0; j < packetsPerRoute; j++) {
        const instance = index * packetsPerRoute + j;
        const cycle = (time * (3.45 / length) + index / routes.length + j / packetsPerRoute) % 1;
        const envelope = THREE.MathUtils.smoothstep(cycle, 0, .055) * (1 - THREE.MathUtils.smoothstep(cycle, .94, 1));
        route.getPoint(cycle, head);
        route.getPoint(Math.max(0, cycle - .27 / length), tail);
        direction.subVectors(head, tail);
        const distance = direction.length();
        rotation.identity();
        if (distance > .001) rotation.setFromUnitVectors(up, direction.multiplyScalar(1 / distance));
        center.copy(head).lerp(tail, .48);
        scale.set(.044 * envelope, (.044 + distance * .55) * envelope, .044 * envelope);
        pulses.setMatrixAt(instance, matrix.compose(center, rotation, scale));
        positions.setXYZ(instance, head.x, head.y, head.z);
        glowColors.setXYZ(instance, color.r * envelope, color.g * envelope, color.b * envelope);
      }
    });
    pulses.instanceMatrix.needsUpdate = positions.needsUpdate = glowColors.needsUpdate = true;
  }
  return { group, update };
}
