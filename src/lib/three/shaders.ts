import * as THREE from 'three';

export function createHoloFloorMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uPulseTime: { value: -10 },
      uColor: { value: new THREE.Color('#22d3ee') },
      uPulseColor: { value: new THREE.Color('#a78bfa') },
    },
    vertexShader: /* glsl */ `
      varying vec2 vWorldXZ;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldXZ = worldPos.xz;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uPulseTime;
      uniform vec3 uColor;
      uniform vec3 uPulseColor;
      varying vec2 vWorldXZ;

      void main() {
        float dist = length(vWorldXZ);
        float fade = smoothstep(22.0, 2.5, dist);

        // Fine & major coordinate grid
        vec2 grid1 = abs(fract(vWorldXZ * 1.0 - 0.5) - 0.5) / fwidth(vWorldXZ * 1.0);
        float line1 = 1.0 - min(min(grid1.x, grid1.y), 1.0);

        vec2 grid2 = abs(fract(vWorldXZ * 0.25 - 0.5) - 0.5) / fwidth(vWorldXZ * 0.25);
        float line2 = 1.0 - min(min(grid2.x, grid2.y), 1.0);

        // Concentric radar rings
        float rings = smoothstep(0.94, 0.99, sin(dist * 1.4 - uTime * 0.35) * 0.5 + 0.5) * 0.28;

        // Expanding sonar wave triggered by telemetry pulses
        float dt = uTime - uPulseTime;
        float sonar = 0.0;
        if (dt > 0.0 && dt < 2.6) {
          float radius = dt * 7.5;
          float wave = exp(-pow((dist - radius) * 0.75, 2.0));
          sonar = wave * (1.0 - dt / 2.6) * 0.9;
        }

        // Core ambient pool
        float core = exp(-dist * dist * 0.06) * 0.22;

        float alpha = (line1 * 0.09 + line2 * 0.24 + rings + core) * fade + sonar * fade;
        vec3 col = mix(uColor, uPulseColor, clamp(sonar * 1.2 + (dist / 20.0) * 0.35, 0.0, 1.0));
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.85));
      }
    `,
  });
}

export function createScanRingMaterial(colorHex: string): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 0 },
      uColor: { value: new THREE.Color(colorHex) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uIntensity;
      uniform vec3 uColor;
      varying vec2 vUv;

      void main() {
        float angle = vUv.x * 6.2831853;
        float sweep = pow(0.5 + 0.5 * sin(angle * 2.0 - uTime * 5.0), 3.0);
        float edge = sin(vUv.y * 3.14159265);
        float alpha = (0.25 + 0.75 * sweep) * edge * uIntensity;
        gl_FragColor = vec4(uColor * 1.6, clamp(alpha, 0.0, 0.95));
      }
    `,
  });
}

export function createAmbientDustField(count = 420): THREE.Points {
  const geo = new THREE.BufferGeometry();
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const palette = [
    new THREE.Color('#22d3ee'),
    new THREE.Color('#a78bfa'),
    new THREE.Color('#34d399'),
    new THREE.Color('#60a5fa'),
    new THREE.Color('#ff4d94'),
  ];

  for (let i = 0; i < count; i++) {
    const r = 6 + Math.random() * 18;
    const theta = Math.random() * Math.PI * 2;
    const y = -4 + Math.random() * 18;
    positions[i * 3] = Math.cos(theta) * r;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = Math.sin(theta) * r;

    const c = palette[i % palette.length];
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }

  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const mat = new THREE.PointsMaterial({
    size: 0.09,
    vertexColors: true,
    transparent: true,
    opacity: 0.55,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const pts = new THREE.Points(geo, mat);
  pts.userData.isAmbient = true;
  return pts;
}
