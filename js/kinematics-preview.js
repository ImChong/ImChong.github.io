/* ─── Interactive 3D Kinematics Preview (Three.js + GMR Unitree G1 + LAFAN1 BVH) ─── */
(function initKinematicsPreview() {
  'use strict';

  const TV = window.ThreeViewport;
  const stages = [...document.querySelectorAll('[data-kin-stage]')];
  if (!TV || !stages.length) return;

  const root = document.documentElement;
  const reduceMq = window.matchMedia('(prefers-reduced-motion: reduce)');
  const mobileMq = window.matchMedia('(max-width: 639px)');

  const SIDE_OFFSET_X = 0.56;
  const DEFAULT_TARGET_Z = 0.76;
  const DEFAULT_CAM_OFFSET = [0.95, -2.65, 0.88];
  const BONE_UP = new TV.Vector3(0, 1, 0);
  // Three.js r177 physical lights omit r151's legacy Math.PI irradiance multiplier; scale studio lights to match Robot_Retarget_Online & Sim2Sim Online
  const LEGACY_LIGHT_SCALE = Math.PI;

  const STUDIO_THEMES = {
    light: {
      horizon: '#eceae4',
      fogDensity: 0.044,
      toneMappingExposure: 1.0,
      floor: {
        base: '#a7a399',
        grid: '#959086',
        dotMinor: '#7f7a70',
        dotMajor: '#5c574e',
        roughness: 0.84,
        metalness: 0.0,
        reflectivity: 0.1,
        envMapIntensity: 0.08,
        fadeNear: 1.0,
        fadeFar: 12.0,
        spotlight: null,
      },
      robot: {
        shell: { color: '#c4c9d1', metalness: 0.38, roughness: 0.3, envMapIntensity: 0.92 },
        frame: { color: '#191c22', metalness: 0.22, roughness: 0.46, envMapIntensity: 0.65 },
        visor: { color: '#14171c', metalness: 0.26, roughness: 0.28, envMapIntensity: 0.85 },
        chromatic: { metalness: 0.22, roughness: 0.36, envMapIntensity: 0.85 },
        translucent: { metalness: 0.1, roughness: 0.25, envMapIntensity: 0.6 },
      },
      skeleton: {
        bone: {
          color: '#464d59',
          emissive: '#000000',
          metalness: 0.05,
          roughness: 0.8,
          envMapIntensity: 0.22,
          bumpScale: 0.0024,
        },
        joint: {
          color: '#1e50b5',
          emissive: '#000000',
          metalness: 0.06,
          roughness: 0.74,
          envMapIntensity: 0.24,
          bumpScale: 0.0024,
        },
      },
      lights: {
        key: { color: '#fffdf8', intensity: 1.38 },
        fill: { color: '#e4ecf8', intensity: 0.44 },
        rim: { color: '#ffffff', intensity: 0.56 },
        hemi: { sky: '#ffffff', ground: '#c2beb4', intensity: 0.64 },
      },
      ibl: {
        room: '#c9c5bc',
        ceiling: '#ffffff',
        key: '#fffdf8',
        fill: '#e4ecf8',
        rim: '#ffffff',
      },
    },
    dark: {
      horizon: '#1b1b1b',
      fogDensity: 0.05,
      toneMappingExposure: 1.04,
      floor: {
        base: '#171717',
        grid: '#232322',
        dotMinor: '#42423f',
        dotMajor: '#696864',
        roughness: 0.78,
        metalness: 0.0,
        reflectivity: 0.13,
        envMapIntensity: 0.08,
        fadeNear: 1.0,
        fadeFar: 12.0,
        spotlight: { color: '#8ab8fa', opacity: 0.026 },
      },
      robot: {
        shell: { color: '#e6e5e0', metalness: 0.24, roughness: 0.34, envMapIntensity: 0.88 },
        frame: { color: '#1f1f1f', metalness: 0.16, roughness: 0.52, envMapIntensity: 0.65 },
        visor: { color: '#181818', metalness: 0.24, roughness: 0.28, envMapIntensity: 0.85 },
        chromatic: { metalness: 0.22, roughness: 0.36, envMapIntensity: 0.85 },
        translucent: { metalness: 0.1, roughness: 0.25, envMapIntensity: 0.6 },
      },
      skeleton: {
        bone: {
          color: '#4e5664',
          emissive: '#000000',
          metalness: 0.06,
          roughness: 0.78,
          envMapIntensity: 0.28,
          bumpScale: 0.0024,
        },
        joint: {
          color: '#2e68c9',
          emissive: '#000000',
          metalness: 0.08,
          roughness: 0.72,
          envMapIntensity: 0.3,
          bumpScale: 0.0024,
        },
      },
      lights: {
        key: { color: '#fffcf7', intensity: 1.85 },
        fill: { color: '#dce4ef', intensity: 0.48 },
        rim: { color: '#f4f6fa', intensity: 0.92 },
        hemi: { sky: '#d4d6d8', ground: '#1f1f1f', intensity: 0.38 },
      },
      ibl: {
        room: '#161616',
        ceiling: '#dcddd9',
        key: '#fffbf4',
        fill: '#b8c4d4',
        rim: '#eef2f8',
      },
    },
  };

  function getActiveLangMode() {
    return root.getAttribute('data-lang-mode') === 'zh' ? 'zh' : 'en';
  }

  function findActiveStage() {
    const mode = getActiveLangMode();
    const container = document.getElementById(mode === 'zh' ? 'lang-zh' : 'lang-en');
    if (container) {
      const s = container.querySelector('[data-kin-stage]');
      if (s) return s;
    }
    return stages[0];
  }

  function getThemeSpec() {
    return root.getAttribute('data-theme') === 'light' ? STUDIO_THEMES.light : STUDIO_THEMES.dark;
  }

  function classifyRobotPart(origRgba, meshName) {
    const [r = 0.7, g = 0.7, b = 0.7, alpha = 1] = Array.isArray(origRgba) ? origRgba : [];
    if (alpha < 0.99) return 'translucent';

    const name = String(meshName || '').toLowerCase();
    if (
      name.includes('rubber_hand') ||
      /(?:^|_)hand(?:_|$)/.test(name) ||
      name.includes('ankle_pitch_link')
    ) {
      return 'frame';
    }

    const maxRgb = Math.max(r, g, b);
    const minRgb = Math.min(r, g, b);
    if (maxRgb - minRgb >= 0.15) return 'chromatic';
    if (maxRgb >= 0.45) return 'shell';

    if (name === 'logo_link' || name.includes('logo')) return 'frame';
    if (name === 'head_link' || name.includes('visor')) return 'visor';
    return 'frame';
  }

  function createStudioEnvMap(renderer, iblSpec) {
    const envScene = new TV.Scene();
    const disposables = [];

    // Z-up studio room + 4 softboxes matching Robot_Retarget_Online
    const roomGeo = new TV.BoxGeometry(20, 20, 12);
    const roomMat = new TV.MeshBasicMaterial({
      color: new TV.Color(iblSpec.room),
      side: TV.BackSide,
    });
    disposables.push(roomGeo, roomMat);
    envScene.add(new TV.Mesh(roomGeo, roomMat));

    const addSoftbox = (w, h, pos, look, colorHex, mul, upVec) => {
      const color = new TV.Color(colorHex).multiplyScalar(mul);
      const geo = new TV.PlaneGeometry(w, h);
      const mat = new TV.MeshBasicMaterial({ color, side: TV.DoubleSide });
      disposables.push(geo, mat);
      const mesh = new TV.Mesh(geo, mat);
      if (upVec) {
        mesh.up.set(upVec[0], upVec[1], upVec[2]);
      }
      mesh.position.set(pos[0], pos[1], pos[2]);
      mesh.lookAt(look[0], look[1], look[2]);
      envScene.add(mesh);
    };

    addSoftbox(12, 12, [0, 0, 5.9], [0, 0, 0], iblSpec.ceiling, 1.35);
    addSoftbox(5, 6, [5.5, -5.0, 4.2], [0, 0, 0.8], iblSpec.key, 2.6, [0, 0, 1]);
    addSoftbox(5, 5, [-6.0, -3.0, 2.5], [0, 0, 0.8], iblSpec.fill, 1.45, [0, 0, 1]);
    addSoftbox(7, 2.2, [-2.0, 6.5, 3.2], [0, 0, 0.8], iblSpec.rim, 2.2, [0, 0, 1]);

    const pmrem = new TV.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const renderTarget = pmrem.fromScene(envScene, 0.04);
    pmrem.dispose();

    for (const item of disposables) {
      item.dispose();
    }

    return renderTarget;
  }

  function applyRobotMaterialSpec(entry, robotSpec, envMap) {
    const { role, origRgba, material } = entry;
    const spec = robotSpec[role];
    if (role === 'chromatic' || role === 'translucent') {
      material.color.setRGB(origRgba[0], origRgba[1], origRgba[2], TV.SRGBColorSpace);
    } else if (spec.color) {
      material.color.set(spec.color);
    }
    if (role === 'translucent') {
      material.transparent = true;
      material.opacity = origRgba[3] ?? 1;
      material.depthWrite = material.opacity >= 0.999;
    } else {
      material.transparent = false;
      material.opacity = 1;
      material.depthWrite = true;
    }
    material.metalness = spec.metalness;
    material.roughness = spec.roughness;
    material.envMapIntensity = spec.envMapIntensity;
    material.envMap = envMap;
    material.needsUpdate = true;
  }

  function createDotMatrixFloorTexture(floorSpec, maxAnisotropy) {
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 1024;
    const ctx = canvas.getContext('2d');

    if (ctx) {
      ctx.fillStyle = floorSpec.base;
      ctx.fillRect(0, 0, 1024, 1024);

      // Deterministic subtle surface micro-grain.
      let seed = 1337;
      const rand = () => {
        seed = (seed * 16807) % 2147483647;
        return (seed - 1) / 2147483646;
      };
      for (let i = 0; i < 6000; i++) {
        const x = rand() * 1024;
        const y = rand() * 1024;
        const v = rand() > 0.5 ? 255 : 0;
        ctx.fillStyle = `rgba(${v},${v},${v},0.02)`;
        ctx.fillRect(x, y, 2, 2);
      }

      // Subtle 1.0m hairline grid across the 2.0m tile.
      ctx.strokeStyle = floorSpec.grid;
      ctx.globalAlpha = 0.7;
      ctx.lineWidth = 2;
      for (const p0 of [0, 512]) {
        ctx.beginPath();
        ctx.moveTo(p0, 0);
        ctx.lineTo(p0, 1024);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, p0);
        ctx.lineTo(1024, p0);
        ctx.stroke();
      }
      ctx.globalAlpha = 1.0;

      // Dot-matrix calibration markers every 0.25m (128px).
      for (let ix = 0; ix < 1024; ix += 128) {
        for (let iy = 0; iy < 1024; iy += 128) {
          const isMajor = ix % 512 === 0 && iy % 512 === 0;
          ctx.fillStyle = isMajor ? floorSpec.dotMajor : floorSpec.dotMinor;
          const radius = isMajor ? 4.4 : 2.6;
          ctx.beginPath();
          ctx.arc(ix, iy, radius, 0, Math.PI * 2);
          ctx.fill();
          if (isMajor) {
            if (ix === 0) {
              ctx.beginPath();
              ctx.arc(1024, iy, radius, 0, Math.PI * 2);
              ctx.fill();
            }
            if (iy === 0) {
              ctx.beginPath();
              ctx.arc(ix, 1024, radius, 0, Math.PI * 2);
              ctx.fill();
            }
            if (ix === 0 && iy === 0) {
              ctx.beginPath();
              ctx.arc(1024, 1024, radius, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        }
      }
    }

    const texture = new TV.CanvasTexture(canvas);
    texture.colorSpace = TV.SRGBColorSpace;
    texture.wrapS = TV.RepeatWrapping;
    texture.wrapT = TV.RepeatWrapping;
    texture.anisotropy = Math.max(1, Math.min(8, maxAnisotropy || 1));
    texture.needsUpdate = true;
    return texture;
  }

  function createSpotlightTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const grad = ctx.createRadialGradient(128, 128, 4, 128, 128, 128);
      grad.addColorStop(0, 'rgba(255,255,255,1)');
      grad.addColorStop(0.45, 'rgba(255,255,255,0.38)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 256, 256);
    }
    const tex = new TV.CanvasTexture(canvas);
    tex.needsUpdate = true;
    return tex;
  }

  function createFrostedGrainTexture(size = 128) {
    const data = new Uint8Array(size * size * 4);
    let seed = 1337;
    const nextRand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < size * size; i++) {
      const grain = Math.max(
        0,
        Math.min(255, Math.round(128 + (nextRand() + nextRand() - 1) * 55))
      );
      const idx = i * 4;
      data[idx] = grain;
      data[idx + 1] = grain;
      data[idx + 2] = grain;
      data[idx + 3] = 255;
    }
    const tex = new TV.DataTexture(data, size, size, TV.RGBAFormat);
    tex.wrapS = TV.RepeatWrapping;
    tex.wrapT = TV.RepeatWrapping;
    tex.repeat.set(4, 4);
    tex.needsUpdate = true;
    return tex;
  }

  class StudioReflector extends TV.Mesh {
    constructor(geometry, options = {}) {
      const textureWidth = options.textureWidth ?? 512;
      const textureHeight = options.textureHeight ?? 512;
      const clipBias = options.clipBias ?? 0.003;
      const multisample = options.multisample ?? 0;
      const useHalfFloat = options.useHalfFloat ?? true;
      const reflectivity = options.reflectivity ?? 0.13;
      const fadeNear = options.fadeNear ?? 1.0;
      const fadeFar = options.fadeFar ?? 12.0;
      const roughness = options.roughness ?? 0.78;
      const metalness = options.metalness ?? 0.0;
      const envMapIntensity = options.envMapIntensity ?? 0.08;
      const fogEnabled = options.fog ?? true;

      const initialType = useHalfFloat ? TV.HalfFloatType : TV.UnsignedByteType;
      const renderTarget = new TV.WebGLRenderTarget(textureWidth, textureHeight, {
        ...(multisample > 0 ? { samples: multisample } : {}),
        type: initialType,
      });

      const textureMatrix = new TV.Matrix4();
      const sharedUniforms = {
        tDiffuse: { value: renderTarget.texture },
        textureMatrix: { value: textureMatrix },
        uReflectivity: { value: reflectivity },
        uFadeNear: { value: fadeNear },
        uFadeFar: { value: fadeFar },
        uAnchorXY: { value: new TV.Vector2(0, 0) },
      };

      const material = new TV.MeshPhysicalMaterial({
        map: options.texture ?? null,
        roughness,
        metalness,
        envMapIntensity,
        fog: fogEnabled,
        depthWrite: false,
      });

      super(geometry, material);

      this.type = 'Reflector';
      this.isReflector = true;
      this.virtualCamera = new TV.PerspectiveCamera();
      this.castShadow = false;
      this.receiveShadow = true;

      this.useHalfFloat = useHalfFloat;
      this.textureSize = textureWidth;
      this.multisample = multisample;
      this.targetType = initialType;
      this.renderTarget = renderTarget;
      this.reflectorUniforms = sharedUniforms;
      this.compiledUniforms = null;
      this.isRendering = false;

      material.customProgramCacheKey = () => 'hero-studio-reflector-v1';
      material.onBeforeCompile = (shader) => {
        let bodyStart = shader.vertexShader.indexOf('void main() {');
        shader.vertexShader =
          shader.vertexShader.slice(0, bodyStart) +
          '\nuniform mat4 textureMatrix;\nvarying vec4 vUv3;\nvarying vec3 vFloorWorldPos;\n' +
          shader.vertexShader
            .slice(bodyStart)
            .replace(
              /}\s*$/,
              '\n\tvUv3 = textureMatrix * vec4( position, 1.0 );\n\tvFloorWorldPos = ( modelMatrix * vec4( position, 1.0 ) ).xyz;\n}'
            );

        bodyStart = shader.fragmentShader.indexOf('void main() {');
        const prefix =
          '\nuniform sampler2D tDiffuse;\nuniform float uReflectivity;\nuniform float uFadeNear;\nuniform float uFadeFar;\nuniform vec2 uAnchorXY;\nvarying vec4 vUv3;\nvarying vec3 vFloorWorldPos;\n';
        const mainBody = shader.fragmentShader.slice(bodyStart).replace(
          '#include <tonemapping_fragment>',
          `vec4 reflSample = texture2DProj( tDiffuse, vUv3 );
        float distXY = length( vFloorWorldPos.xy - uAnchorXY );
        float reflFade = smoothstep( uFadeFar, uFadeNear, distXY );
        float reflMask = clamp( uReflectivity * reflFade, 0.0, 0.5 );
        gl_FragColor.rgb = mix( gl_FragColor.rgb, reflSample.rgb, reflMask );
        #include <tonemapping_fragment>`
        );
        shader.fragmentShader = shader.fragmentShader.slice(0, bodyStart) + prefix + mainBody;

        shader.uniforms.tDiffuse = sharedUniforms.tDiffuse;
        shader.uniforms.textureMatrix = sharedUniforms.textureMatrix;
        shader.uniforms.uReflectivity = sharedUniforms.uReflectivity;
        shader.uniforms.uFadeNear = sharedUniforms.uFadeNear;
        shader.uniforms.uFadeFar = sharedUniforms.uFadeFar;
        shader.uniforms.uAnchorXY = sharedUniforms.uAnchorXY;
        this.compiledUniforms = shader.uniforms;
      };

      // Scratch state for oblique reflection camera calculation (allocated once).
      const reflectorPlane = new TV.Plane();
      const normal = new TV.Vector3();
      const reflectorWorldPosition = new TV.Vector3();
      const cameraWorldPosition = new TV.Vector3();
      const rotationMatrix = new TV.Matrix4();
      const lookAtPosition = new TV.Vector3(0, 0, -1);
      const clipPlane = new TV.Vector4();
      const view = new TV.Vector3();
      const target = new TV.Vector3();
      const q = new TV.Vector4();
      const viewport = new TV.Vector4();
      const virtualCamera = this.virtualCamera;

      this.onBeforeRender = (activeRenderer, activeScene, activeCamera) => {
        if (this.isRendering) return;
        this.isRendering = true;

        try {
          this.ensureCompatibleRenderTarget(activeRenderer);

          reflectorWorldPosition.setFromMatrixPosition(this.matrixWorld);
          cameraWorldPosition.setFromMatrixPosition(activeCamera.matrixWorld);

          rotationMatrix.extractRotation(this.matrixWorld);
          normal.set(0, 0, 1).applyMatrix4(rotationMatrix);

          view.subVectors(reflectorWorldPosition, cameraWorldPosition);
          if (view.dot(normal) > 0) return;

          view.reflect(normal).negate().add(reflectorWorldPosition);

          rotationMatrix.extractRotation(activeCamera.matrixWorld);
          lookAtPosition.set(0, 0, -1).applyMatrix4(rotationMatrix).add(cameraWorldPosition);

          target.subVectors(reflectorWorldPosition, lookAtPosition);
          target.reflect(normal).negate().add(reflectorWorldPosition);

          virtualCamera.position.copy(view);
          virtualCamera.up.set(0, 1, 0).applyMatrix4(rotationMatrix).reflect(normal);
          virtualCamera.lookAt(target);
          if ('far' in activeCamera && typeof activeCamera.far === 'number') {
            virtualCamera.far = activeCamera.far;
          }
          virtualCamera.layers.mask = activeCamera.layers.mask;
          virtualCamera.updateMatrixWorld();
          virtualCamera.projectionMatrix.copy(activeCamera.projectionMatrix);

          textureMatrix.set(
            0.5,
            0.0,
            0.0,
            0.5,
            0.0,
            0.5,
            0.0,
            0.5,
            0.0,
            0.0,
            0.5,
            0.5,
            0.0,
            0.0,
            0.0,
            1.0
          );
          textureMatrix.multiply(virtualCamera.projectionMatrix);
          textureMatrix.multiply(virtualCamera.matrixWorldInverse);
          textureMatrix.multiply(this.matrixWorld);

          // Oblique near-plane clipping (Lengyel 2007) so below-floor geometry is clipped cleanly.
          reflectorPlane.setFromNormalAndCoplanarPoint(normal, reflectorWorldPosition);
          reflectorPlane.applyMatrix4(virtualCamera.matrixWorldInverse);
          clipPlane.set(
            reflectorPlane.normal.x,
            reflectorPlane.normal.y,
            reflectorPlane.normal.z,
            reflectorPlane.constant
          );

          const projectionMatrix = virtualCamera.projectionMatrix;
          q.x =
            (Math.sign(clipPlane.x) + projectionMatrix.elements[8]) / projectionMatrix.elements[0];
          q.y =
            (Math.sign(clipPlane.y) + projectionMatrix.elements[9]) / projectionMatrix.elements[5];
          q.z = -1.0;
          q.w = (1.0 + projectionMatrix.elements[10]) / projectionMatrix.elements[14];

          clipPlane.multiplyScalar(2.0 / clipPlane.dot(q));
          projectionMatrix.elements[2] = clipPlane.x;
          projectionMatrix.elements[6] = clipPlane.y;
          projectionMatrix.elements[10] = clipPlane.z + 1.0 - clipBias;
          projectionMatrix.elements[14] = clipPlane.w;

          this.visible = false;

          const currentRenderTarget = activeRenderer.getRenderTarget();
          const currentXrEnabled = activeRenderer.xr.enabled;
          const currentShadowAutoUpdate = activeRenderer.shadowMap.autoUpdate;
          const currentToneMapping = activeRenderer.toneMapping;
          const currentAutoClear = activeRenderer.autoClear;
          activeRenderer.getViewport(viewport);

          try {
            activeRenderer.xr.enabled = false;
            activeRenderer.shadowMap.autoUpdate = false;
            activeRenderer.toneMapping = TV.NoToneMapping;
            activeRenderer.autoClear = true;

            activeRenderer.setRenderTarget(this.renderTarget);
            activeRenderer.state.buffers.depth.setMask(true);
            activeRenderer.render(activeScene, virtualCamera);
          } finally {
            activeRenderer.xr.enabled = currentXrEnabled;
            activeRenderer.shadowMap.autoUpdate = currentShadowAutoUpdate;
            activeRenderer.toneMapping = currentToneMapping;
            activeRenderer.autoClear = currentAutoClear;
            activeRenderer.setRenderTarget(currentRenderTarget);
            activeRenderer.setViewport(viewport);
            this.visible = true;
          }
        } finally {
          this.isRendering = false;
        }
      };
    }

    ensureCompatibleRenderTarget(activeRenderer) {
      const supportsHalfFloat =
        this.useHalfFloat &&
        activeRenderer.capabilities.isWebGL2 &&
        (activeRenderer.extensions.has('EXT_color_buffer_half_float') ||
          activeRenderer.extensions.has('EXT_color_buffer_float'));
      const desiredType = supportsHalfFloat ? TV.HalfFloatType : TV.UnsignedByteType;
      const desiredSamples = activeRenderer.capabilities.isWebGL2 ? this.multisample : 0;

      if (desiredType === this.targetType && desiredSamples === this.multisample) return;

      this.multisample = desiredSamples;
      this.targetType = desiredType;
      this.rebuildRenderTarget();
    }

    rebuildRenderTarget() {
      this.renderTarget.dispose();
      this.renderTarget = new TV.WebGLRenderTarget(this.textureSize, this.textureSize, {
        ...(this.multisample > 0 ? { samples: this.multisample } : {}),
        type: this.targetType,
      });
      this.reflectorUniforms.tDiffuse.value = this.renderTarget.texture;
      if (this.compiledUniforms && this.compiledUniforms.tDiffuse) {
        this.compiledUniforms.tDiffuse.value = this.renderTarget.texture;
      }
    }

    setReflectivity(value) {
      this.reflectorUniforms.uReflectivity.value = Number.isFinite(value) ? value : 0.13;
    }

    setFadeRange(nearDist, farDist) {
      if (nearDist !== undefined && Number.isFinite(nearDist)) {
        this.reflectorUniforms.uFadeNear.value = nearDist;
      }
      if (farDist !== undefined && Number.isFinite(farDist)) {
        this.reflectorUniforms.uFadeFar.value = farDist;
      }
    }

    setAnchorXY(x, y) {
      this.reflectorUniforms.uAnchorXY.value.set(
        Number.isFinite(x) ? x : 0,
        Number.isFinite(y) ? y : 0
      );
    }

    setFloorAppearance(options = {}) {
      if (options.texture !== undefined) {
        this.material.map = options.texture;
      }
      if (options.envMap !== undefined) {
        this.material.envMap = options.envMap;
      }
      if (options.roughness !== undefined && Number.isFinite(options.roughness)) {
        this.material.roughness = options.roughness;
      }
      if (options.metalness !== undefined && Number.isFinite(options.metalness)) {
        this.material.metalness = options.metalness;
      }
      if (options.envMapIntensity !== undefined && Number.isFinite(options.envMapIntensity)) {
        this.material.envMapIntensity = options.envMapIntensity;
      }
      if (typeof options.fog === 'boolean') {
        this.material.fog = options.fog;
      }
      if (options.reflectivity !== undefined && Number.isFinite(options.reflectivity)) {
        this.setReflectivity(options.reflectivity);
      }
      this.setFadeRange(options.fadeNear, options.fadeFar);
      this.material.color.setRGB(1, 1, 1);
      this.material.needsUpdate = true;
    }

    dispose() {
      this.renderTarget.dispose();
      this.material.dispose();
    }
  }

  function attachViewportTouchGuard(container, canvas) {
    for (const el of [container, canvas]) {
      el.style.touchAction = 'none';
      el.style.overscrollBehavior = 'none';
      el.style.setProperty('-webkit-user-select', 'none');
      el.style.userSelect = 'none';
    }
    const onTouchMove = (e) => {
      if (e.cancelable) e.preventDefault();
    };
    canvas.addEventListener('touchmove', onTouchMove, { passive: false });
    return () => {
      canvas.removeEventListener('touchmove', onTouchMove);
    };
  }

  function dequantize(i16Val, min, max) {
    return min + (i16Val / 32767 + 1) * 0.5 * (max - min);
  }

  function buildG1Rig(modelMeta, meshBuffer, initialRobotSpec, initialEnvMap) {
    const geometries = modelMeta.meshes.map((m) => {
      const i16 = new Int16Array(meshBuffer, m.posByteOffset, m.vertexCount * 3);
      const i8 = new Int8Array(meshBuffer, m.normByteOffset, m.vertexCount * 3);
      const idx = new Uint16Array(meshBuffer, m.idxByteOffset, m.indexCount);

      const pos = new Float32Array(m.vertexCount * 3);
      const norm = new Float32Array(m.vertexCount * 3);
      const spanX = m.max[0] - m.min[0];
      const spanY = m.max[1] - m.min[1];
      const spanZ = m.max[2] - m.min[2];

      for (let i = 0; i < m.vertexCount; i++) {
        const o = i * 3;
        pos[o] = m.min[0] + (i16[o] / 32767 + 1) * 0.5 * spanX;
        pos[o + 1] = m.min[1] + (i16[o + 1] / 32767 + 1) * 0.5 * spanY;
        pos[o + 2] = m.min[2] + (i16[o + 2] / 32767 + 1) * 0.5 * spanZ;
        let nx = i8[o] / 127;
        let ny = i8[o + 1] / 127;
        let nz = i8[o + 2] / 127;
        const nLen = Math.hypot(nx, ny, nz);
        if (nLen > 1e-5) {
          nx /= nLen;
          ny /= nLen;
          nz /= nLen;
        }
        norm[o] = nx;
        norm[o + 1] = ny;
        norm[o + 2] = nz;
      }

      const geo = new TV.BufferGeometry();
      geo.setAttribute('position', new TV.BufferAttribute(pos, 3));
      geo.setAttribute('normal', new TV.BufferAttribute(norm, 3));
      geo.setIndex(new TV.BufferAttribute(idx, 1));
      return geo;
    });

    const materialCache = new Map();
    const materialEntries = [];

    function getMat(rgba, meshName) {
      const role = classifyRobotPart(rgba, meshName);
      const key =
        role === 'chromatic' || role === 'translucent'
          ? `${role}:${rgba.map((v) => v.toFixed(2)).join(',')}`
          : role;
      let mat = materialCache.get(key);
      if (!mat) {
        mat = new TV.MeshStandardMaterial();
        const entry = { role, origRgba: rgba, material: mat };
        applyRobotMaterialSpec(entry, initialRobotSpec, initialEnvMap);
        materialCache.set(key, mat);
        materialEntries.push(entry);
      }
      return mat;
    }

    const rootGroup = new TV.Group();
    rootGroup.name = 'g1-robot';
    const bodyGroups = new Array(modelMeta.bodies.length);
    const bodyBaseQuats = new Array(modelMeta.bodies.length);
    const bodyAxisVecs = new Array(modelMeta.bodies.length);

    for (let b = 1; b < modelMeta.bodies.length; b++) {
      const bMeta = modelMeta.bodies[b];
      const group = new TV.Group();
      group.position.set(bMeta.pos[0], bMeta.pos[1], bMeta.pos[2]);
      const baseQ = new TV.Quaternion(bMeta.quat[1], bMeta.quat[2], bMeta.quat[3], bMeta.quat[0]);
      group.quaternion.copy(baseQ);
      bodyGroups[b] = group;
      bodyBaseQuats[b] = baseQ;
      bodyAxisVecs[b] = bMeta.joint
        ? new TV.Vector3(bMeta.joint.axis[0], bMeta.joint.axis[1], bMeta.joint.axis[2]).normalize()
        : null;

      if (bMeta.parent === 0) {
        rootGroup.add(group);
      } else {
        bodyGroups[bMeta.parent].add(group);
      }

      for (const g of bMeta.geoms) {
        const mat = getMat(g.rgba, modelMeta.meshes[g.meshIndex].name);
        const mesh = new TV.Mesh(geometries[g.meshIndex], mat);
        mesh.position.set(g.pos[0], g.pos[1], g.pos[2]);
        mesh.quaternion.set(g.quat[1], g.quat[2], g.quat[3], g.quat[0]);
        mesh.castShadow = true;
        mesh.receiveShadow = false;
        group.add(mesh);
      }
    }

    const hingeQuat = new TV.Quaternion();
    function applyQpos(qpos) {
      const pelvis = bodyGroups[1];
      pelvis.position.set(qpos[0], qpos[1], qpos[2]);
      pelvis.quaternion.set(qpos[4], qpos[5], qpos[6], qpos[3]).normalize();

      for (let b = 2; b < modelMeta.bodies.length; b++) {
        const bMeta = modelMeta.bodies[b];
        const group = bodyGroups[b];
        if (bMeta.joint) {
          hingeQuat.setFromAxisAngle(bodyAxisVecs[b], qpos[bMeta.joint.qadr]);
          group.quaternion.copy(bodyBaseQuats[b]).multiply(hingeQuat);
        } else {
          group.quaternion.copy(bodyBaseQuats[b]);
        }
      }
    }

    function applyTheme(robotSpec, envMap) {
      for (let i = 0; i < materialEntries.length; i++) {
        applyRobotMaterialSpec(materialEntries[i], robotSpec, envMap);
      }
    }

    return { rootGroup, applyQpos, applyTheme };
  }

  function applySkeletonMaterialSpec(mat, spec, envMap, bumpMap) {
    mat.color.set(spec.color);
    mat.emissive.set(spec.emissive ?? '#000000');
    mat.metalness = spec.metalness;
    mat.roughness = spec.roughness;
    mat.envMapIntensity = spec.envMapIntensity;
    mat.envMap = envMap;
    const bumpScale = spec.bumpScale ?? 0;
    mat.bumpMap = bumpScale > 0 ? bumpMap : null;
    mat.bumpScale = bumpScale;
    mat.needsUpdate = true;
  }

  function buildBvhRig(jointCount, edges, initialSkeletonSpec, initialEnvMap) {
    const rootGroup = new TV.Group();
    rootGroup.name = 'bvh-skeleton';

    const frostedBumpMap = createFrostedGrainTexture();
    const jointMat = new TV.MeshStandardMaterial();
    const boneMat = new TV.MeshStandardMaterial();

    function applyTheme(skeletonSpec, envMap) {
      applySkeletonMaterialSpec(boneMat, skeletonSpec.bone, envMap, frostedBumpMap);
      applySkeletonMaterialSpec(jointMat, skeletonSpec.joint, envMap, frostedBumpMap);
    }
    applyTheme(initialSkeletonSpec, initialEnvMap);

    // Keep 0.025m sphere radius so BVH feet (bvhMinZ = 0.025) touch z=0 and meet mirror reflection cleanly.
    const sphereGeo = new TV.SphereGeometry(0.025, 16, 12);
    const cylGeo = new TV.CylinderGeometry(0.016, 0.016, 1, 14);

    const joints = [];
    for (let j = 0; j < jointCount; j++) {
      const m = new TV.Mesh(sphereGeo, jointMat);
      m.castShadow = true;
      m.receiveShadow = false;
      rootGroup.add(m);
      joints.push(m);
    }

    const bones = [];
    for (let e = 0; e < edges.length; e++) {
      const m = new TV.Mesh(cylGeo, boneMat);
      m.castShadow = true;
      m.receiveShadow = false;
      rootGroup.add(m);
      bones.push(m);
    }

    const pA = new TV.Vector3();
    const pB = new TV.Vector3();
    const dir = new TV.Vector3();

    function applyPositions(jointArr) {
      for (let j = 0; j < jointCount; j++) {
        joints[j].position.set(jointArr[j * 3], jointArr[j * 3 + 1], jointArr[j * 3 + 2]);
      }
      for (let e = 0; e < edges.length; e++) {
        const [a, b] = edges[e];
        pA.copy(joints[a].position);
        pB.copy(joints[b].position);
        dir.subVectors(pB, pA);
        const len = dir.length();
        const bone = bones[e];
        bone.position.addVectors(pA, pB).multiplyScalar(0.5);
        if (len > 1e-4) {
          bone.visible = true;
          bone.scale.set(1, len, 1);
          dir.divideScalar(len);
          bone.quaternion.setFromUnitVectors(BONE_UP, dir);
        } else {
          bone.visible = false;
        }
      }
    }

    return { rootGroup, applyPositions, applyTheme };
  }

  function decodeFrameBuffers(clipsMeta, clipsBuffer) {
    const nq = clipsMeta.nq;
    const J = clipsMeta.bvhJointCount;
    const stride = nq + J * 3;
    return clipsMeta.clips.map((c) => {
      const i16 = new Int16Array(clipsBuffer, c.byteOffset, c.byteLength / 2);
      const qpos = new Float32Array(c.frameCount * nq);
      const bvh = new Float32Array(c.frameCount * J * 3);
      for (let f = 0; f < c.frameCount; f++) {
        const src = f * stride;
        const dstQ = f * nq;
        for (let k = 0; k < nq; k++) {
          qpos[dstQ + k] = dequantize(i16[src + k], c.qposMin[k], c.qposMax[k]);
        }
        const dstB = f * J * 3;
        for (let j = 0; j < J; j++) {
          for (let comp = 0; comp < 3; comp++) {
            bvh[dstB + j * 3 + comp] = dequantize(
              i16[src + nq + j * 3 + comp],
              c.bvhMin[comp],
              c.bvhMax[comp]
            );
          }
        }
      }
      return { meta: c, qpos, bvh };
    });
  }

  function showFallback(msg) {
    stages.forEach((stage) => {
      stage.textContent = '';
      const note = document.createElement('div');
      note.className = 'kin-fallback';
      note.textContent = msg;
      stage.appendChild(note);
    });
  }

  async function boot() {
    let renderer;
    try {
      renderer = new TV.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    } catch {
      showFallback('3D WebGL preview unavailable on this device.');
      return;
    }

    const activeStage0 = findActiveStage();
    const initialSpec = getThemeSpec();

    const scene = new TV.Scene();
    let horizonColor = new TV.Color(initialSpec.horizon);
    scene.background = horizonColor.clone();
    scene.fog = new TV.FogExp2(horizonColor.getHex(), initialSpec.fogDensity);
    scene.fog.color.copy(horizonColor);

    // Raise far plane >= 280 so radius-220 SkyDome never clips at the horizon.
    const camera = new TV.PerspectiveCamera(40, 1.5, 0.05, 280);
    camera.up.set(0, 0, 1);

    const isMobile = mobileMq.matches;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = TV.PCFSoftShadowMap;
    renderer.outputColorSpace = TV.SRGBColorSpace;
    renderer.toneMapping = TV.ACESFilmicToneMapping;
    renderer.toneMappingExposure = initialSpec.toneMappingExposure;

    const canvasEl = renderer.domElement;
    canvasEl.className = 'kin-webgl-canvas';
    canvasEl.style.display = 'block';
    canvasEl.style.position = 'absolute';
    canvasEl.style.inset = '0';
    canvasEl.style.width = '100%';
    canvasEl.style.height = '100%';
    canvasEl.style.zIndex = '0';

    // Seamless SkyDome matching FogExp2 horizon
    const skyDome = new TV.Mesh(
      new TV.SphereGeometry(220, 24, 16),
      new TV.MeshBasicMaterial({
        color: horizonColor.clone(),
        side: TV.BackSide,
        fog: true,
        depthWrite: false,
      })
    );
    skyDome.name = 'StudioSkyDome';
    skyDome.castShadow = false;
    skyDome.receiveShadow = false;
    skyDome.frustumCulled = false;
    skyDome.renderOrder = -2;
    scene.add(skyDome);

    // Unified Z-up 3-point studio lighting rig centered at (0, 0)
    const studioHemi = new TV.HemisphereLight(
      initialSpec.lights.hemi.sky,
      initialSpec.lights.hemi.ground,
      initialSpec.lights.hemi.intensity * LEGACY_LIGHT_SCALE
    );
    studioHemi.position.set(0, 0, 1);
    scene.add(studioHemi);

    const shadowRes = isMobile ? 1024 : 2048;
    const makeStudioDir = (spec, pos, target, castShadow) => {
      const light = new TV.DirectionalLight(spec.color, spec.intensity * LEGACY_LIGHT_SCALE);
      light.position.set(pos[0], pos[1], pos[2]);
      light.target.position.set(target[0], target[1], target[2]);
      light.castShadow = castShadow;
      if (castShadow) {
        light.shadow.mapSize.set(shadowRes, shadowRes);
        light.shadow.camera.near = 0.5;
        light.shadow.camera.far = 16;
        light.shadow.camera.left = -4.2;
        light.shadow.camera.right = 4.2;
        light.shadow.camera.top = 4.2;
        light.shadow.camera.bottom = -4.2;
        light.shadow.bias = -0.0004;
        light.shadow.normalBias = 0.02;
        light.shadow.radius = 3;
      }
      scene.add(light);
      scene.add(light.target);
      light.target.updateMatrixWorld();
      return light;
    };

    const studioKeyLight = makeStudioDir(
      initialSpec.lights.key,
      [3.4, -3.2, 5.0],
      [0, 0, 0.65],
      true
    );
    const studioFillLight = makeStudioDir(
      initialSpec.lights.fill,
      [-3.6, -1.8, 2.8],
      [0, 0, 0.7],
      false
    );
    const studioRimLight = makeStudioDir(
      initialSpec.lights.rim,
      [-2.2, 3.5, 3.1],
      [0, 0, 0.85],
      false
    );

    function applyStudioLights(lightsSpec) {
      studioHemi.color.set(lightsSpec.hemi.sky);
      studioHemi.groundColor.set(lightsSpec.hemi.ground);
      studioHemi.intensity = lightsSpec.hemi.intensity * LEGACY_LIGHT_SCALE;

      studioKeyLight.color.set(lightsSpec.key.color);
      studioKeyLight.intensity = lightsSpec.key.intensity * LEGACY_LIGHT_SCALE;

      studioFillLight.color.set(lightsSpec.fill.color);
      studioFillLight.intensity = lightsSpec.fill.intensity * LEGACY_LIGHT_SCALE;

      studioRimLight.color.set(lightsSpec.rim.color);
      studioRimLight.intensity = lightsSpec.rim.intensity * LEGACY_LIGHT_SCALE;
    }

    // Distance-faded planar dot-matrix Reflector floor (300m x 300m, 2.0m tile period)
    const maxAniso = renderer.capabilities?.getMaxAnisotropy?.() ?? 4;
    let floorTex = createDotMatrixFloorTexture(initialSpec.floor, maxAniso);
    const planeGeo = new TV.PlaneGeometry(100, 100);
    const uv = planeGeo.attributes.uv;
    if (uv && uv.count === 4) {
      uv.setXY(0, 0, 150);
      uv.setXY(1, 150, 150);
      uv.setXY(2, 0, 0);
      uv.setXY(3, 150, 0);
      uv.needsUpdate = true;
    }

    const reflectionSize = isMobile ? 256 : 512;
    const floor = new StudioReflector(planeGeo, {
      textureWidth: reflectionSize,
      textureHeight: reflectionSize,
      clipBias: 0.003,
      multisample: 0,
      fog: true,
    });
    floor.name = 'StudioReflectorFloor';
    floor.scale.set(3, 3, 1);
    floor.position.set(0, 0, 0);
    floor.setAnchorXY(0, 0);
    floor.renderOrder = -1;
    scene.add(floor);

    const spotlightTex = createSpotlightTexture();
    const spotlightMesh = new TV.Mesh(
      new TV.PlaneGeometry(7.2, 7.2),
      new TV.MeshBasicMaterial({
        map: spotlightTex,
        color: initialSpec.floor.spotlight ? initialSpec.floor.spotlight.color : '#8ab8fa',
        transparent: true,
        opacity: initialSpec.floor.spotlight ? initialSpec.floor.spotlight.opacity : 0.026,
        blending: TV.AdditiveBlending,
        depthWrite: false,
      })
    );
    spotlightMesh.name = 'StudioFloorSpotlight';
    spotlightMesh.position.set(0, 0, 0.0012);
    spotlightMesh.renderOrder = 0;
    spotlightMesh.visible = Boolean(initialSpec.floor.spotlight);
    scene.add(spotlightMesh);

    let studioEnvTarget = createStudioEnvMap(renderer, initialSpec.ibl);
    scene.environment = studioEnvTarget.texture;
    floor.setFloorAppearance({
      texture: floorTex,
      envMap: studioEnvTarget.texture,
      roughness: initialSpec.floor.roughness,
      metalness: initialSpec.floor.metalness,
      reflectivity: initialSpec.floor.reflectivity,
      envMapIntensity: initialSpec.floor.envMapIntensity,
      fog: true,
      fadeNear: initialSpec.floor.fadeNear,
      fadeFar: initialSpec.floor.fadeFar,
    });

    activeStage0.appendChild(canvasEl);
    for (const s of stages) {
      s.style.touchAction = 'none';
      s.style.overscrollBehavior = 'none';
      s.style.setProperty('-webkit-user-select', 'none');
      s.style.userSelect = 'none';
    }
    attachViewportTouchGuard(activeStage0, canvasEl);

    const controls = new TV.OrbitControls(camera, canvasEl);
    controls.enableDamping = true;
    controls.dampingFactor = 0.12;
    controls.enablePan = false;
    controls.enableZoom = false;
    controls.maxPolarAngle = Math.PI * 0.51;
    controls.minPolarAngle = 0.25;
    controls.minDistance = 1.6;
    controls.maxDistance = 5.2;

    let currentStage = activeStage0;
    let needsRender = true;
    let userOrbited = false;
    controls.addEventListener('change', () => {
      needsRender = true;
    });
    controls.addEventListener('start', () => {
      userOrbited = true;
    });

    function resetCameraView() {
      const aspectScale = camera.aspect < 1.25 ? 1.25 / Math.max(0.8, camera.aspect) : 1.0;
      controls.target.set(0, 0, DEFAULT_TARGET_Z);
      camera.position.set(
        DEFAULT_CAM_OFFSET[0] * aspectScale,
        DEFAULT_CAM_OFFSET[1] * aspectScale,
        DEFAULT_TARGET_Z + DEFAULT_CAM_OFFSET[2] * aspectScale
      );
      controls.update();
      needsRender = true;
    }

    function resizeToStage(stage) {
      if (!stage) return;
      const w = stage.clientWidth;
      const h = stage.clientHeight;
      if (w < 4 || h < 4) return;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
      if (!userOrbited) resetCameraView();
      needsRender = true;
    }

    function mountToActiveStage() {
      const next = findActiveStage();
      if (next && next !== currentStage) {
        next.appendChild(canvasEl);
        currentStage = next;
        inView = true;
      }
      resizeToStage(currentStage);
      startLoop();
    }

    resizeToStage(currentStage);

    const [modelMeta, meshBuffer, clipsMeta, clipsBuffer] = await Promise.all([
      fetch('assets/kinematics/g1-model.json').then((r) => {
        if (!r.ok) throw new Error('g1-model.json fetch failed');
        return r.json();
      }),
      fetch('assets/kinematics/g1-meshes.bin').then((r) => {
        if (!r.ok) throw new Error('g1-meshes.bin fetch failed');
        return r.arrayBuffer();
      }),
      fetch('assets/kinematics/clips.json').then((r) => {
        if (!r.ok) throw new Error('clips.json fetch failed');
        return r.json();
      }),
      fetch('assets/kinematics/clips.bin').then((r) => {
        if (!r.ok) throw new Error('clips.bin fetch failed');
        return r.arrayBuffer();
      }),
    ]);

    const g1Rig = buildG1Rig(modelMeta, meshBuffer, initialSpec.robot, studioEnvTarget.texture);
    g1Rig.rootGroup.position.set(SIDE_OFFSET_X, 0, 0);
    scene.add(g1Rig.rootGroup);

    const bvhRig = buildBvhRig(
      clipsMeta.bvhJointCount,
      clipsMeta.bvhEdges,
      initialSpec.skeleton,
      studioEnvTarget.texture
    );
    scene.add(bvhRig.rootGroup);

    const clips = decodeFrameBuffers(clipsMeta, clipsBuffer);
    const nq = clipsMeta.nq;
    const J = clipsMeta.bvhJointCount;
    const bvhCoordsCount = J * 3;
    const frameQpos = new Float32Array(nq);
    const frameBvh = new Float32Array(bvhCoordsCount);
    const qA = new TV.Quaternion();
    const qB = new TV.Quaternion();

    const clipBtns = [...document.querySelectorAll('[data-kin-clip]')];
    const pauseBtns = [...document.querySelectorAll('[data-kin-pause]')];
    const resetBtns = [...document.querySelectorAll('[data-kin-reset]')];
    const progressBars = [...document.querySelectorAll('[data-kin-progress]')];
    const zRootEls = [...document.querySelectorAll('[data-kin-zroot]')];
    const qKneeEls = [...document.querySelectorAll('[data-kin-qknee]')];
    const vxEls = [...document.querySelectorAll('[data-kin-vx]')];

    let clipIdx = 0;
    let frameFloat = 0;
    let userPaused = reduceMq.matches;
    let inView = true;
    let rafId = 0;
    let lastTs = 0;
    let lastUiTs = 0;
    let smoothSpeed = 0.85;
    let floorOffsetX = 0;
    let floorOffsetY = 0;

    function syncControlsUI() {
      const activeId = clips[clipIdx].meta.id;
      clipBtns.forEach((btn) => {
        const match = btn.getAttribute('data-kin-clip') === activeId;
        btn.classList.toggle('is-active', match);
        btn.setAttribute('aria-pressed', String(match));
      });
      pauseBtns.forEach((btn) => {
        btn.setAttribute('aria-pressed', String(userPaused));
        btn.textContent = userPaused ? '▶' : '‖';
      });
    }

    function poseAt(clip, fFloat, nowTs) {
      const total = clip.meta.frameCount;
      const wrapped = ((fFloat % total) + total) % total;
      const f0 = Math.floor(wrapped);
      const f1 = Math.min(total - 1, f0 + 1);
      const alpha = f0 === f1 ? 0 : wrapped - f0;

      const o0 = f0 * nq;
      const o1 = f1 * nq;
      for (let k = 0; k < 3; k++) {
        frameQpos[k] = clip.qpos[o0 + k] * (1 - alpha) + clip.qpos[o1 + k] * alpha;
      }
      qA.set(clip.qpos[o0 + 4], clip.qpos[o0 + 5], clip.qpos[o0 + 6], clip.qpos[o0 + 3]);
      qB.set(clip.qpos[o1 + 4], clip.qpos[o1 + 5], clip.qpos[o1 + 6], clip.qpos[o1 + 3]);
      qA.slerp(qB, alpha).normalize();
      frameQpos[3] = qA.w;
      frameQpos[4] = qA.x;
      frameQpos[5] = qA.y;
      frameQpos[6] = qA.z;
      for (let k = 7; k < nq; k++) {
        frameQpos[k] = clip.qpos[o0 + k] * (1 - alpha) + clip.qpos[o1 + k] * alpha;
      }

      const b0 = f0 * bvhCoordsCount;
      const b1 = f1 * bvhCoordsCount;
      for (let i = 0; i < bvhCoordsCount; i++) {
        frameBvh[i] = clip.bvh[b0 + i] * (1 - alpha) + clip.bvh[b1 + i] * alpha;
      }

      g1Rig.applyQpos(frameQpos);
      bvhRig.applyPositions(frameBvh);

      // Pin both figures symmetrically around (0, 0) on a virtual treadmill so neither drifts out of view
      g1Rig.rootGroup.position.set(SIDE_OFFSET_X - frameQpos[0], -frameQpos[1], 0);
      bvhRig.rootGroup.position.set(-SIDE_OFFSET_X - frameBvh[0], -frameBvh[1], 0);

      // Scroll dot-matrix floor UVs in sync with true world motion (2.0m tile period)
      floorOffsetX = (((frameQpos[0] / 2) % 1) + 1) % 1;
      floorOffsetY = (((frameQpos[1] / 2) % 1) + 1) % 1;
      floorTex.offset.set(floorOffsetX, floorOffsetY);

      // Update UI progress bar & telemetry at ~12Hz
      const ratio = total > 1 ? wrapped / (total - 1) : 0;
      progressBars.forEach((bar) => {
        bar.style.transform = `scaleX(${Math.max(0.02, Math.min(1, ratio)).toFixed(3)})`;
      });

      if (!nowTs || nowTs - lastUiTs >= 85) {
        lastUiTs = nowTs || 0;
        const zRootTxt = `${frameQpos[2].toFixed(2)} m`;
        zRootEls.forEach((el) => {
          el.textContent = zRootTxt;
        });

        const qKnee = frameQpos[modelMeta.kneeQposIndex];
        const kneeTxt = `${qKnee >= 0 ? '+' : ''}${qKnee.toFixed(2)} rad`;
        qKneeEls.forEach((el) => {
          el.textContent = kneeTxt;
        });

        const fPrev = Math.max(0, f0 - 1);
        const fNext = Math.min(total - 1, f0 + 1);
        const spanFrames = Math.max(1, fNext - fPrev);
        const vxInstant =
          (Math.hypot(
            clip.qpos[fNext * nq] - clip.qpos[fPrev * nq],
            clip.qpos[fNext * nq + 1] - clip.qpos[fPrev * nq + 1]
          ) *
            clip.meta.fps) /
          spanFrames;
        smoothSpeed += (vxInstant - smoothSpeed) * 0.35;
        const vxTxt = `${smoothSpeed.toFixed(2)} m/s`;
        vxEls.forEach((el) => {
          el.textContent = vxTxt;
        });
      }

      needsRender = true;
    }

    function selectClip(nextIdx) {
      clipIdx = ((nextIdx % clips.length) + clips.length) % clips.length;
      frameFloat = 0;
      smoothSpeed = 0;
      syncControlsUI();
      poseAt(clips[clipIdx], 0, 0);
    }

    // Initial frame + camera framing
    syncControlsUI();
    poseAt(clips[0], 0, 0);
    resetCameraView();

    function step(ts) {
      rafId = 0;
      if (!inView || document.hidden) {
        lastTs = 0;
        return;
      }
      const dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0.016;
      lastTs = ts;

      if (!userPaused) {
        const clip = clips[clipIdx];
        frameFloat += dt * clip.meta.fps;
        if (frameFloat >= clip.meta.frameCount - 1) {
          clipIdx = (clipIdx + 1) % clips.length;
          frameFloat = 0;
          syncControlsUI();
          poseAt(clips[clipIdx], 0, ts);
        } else {
          poseAt(clip, frameFloat, ts);
        }
      }

      controls.update();
      if (needsRender) {
        renderer.render(scene, camera);
        needsRender = false;
      }

      rafId = window.requestAnimationFrame(step);
    }

    function startLoop() {
      if (!rafId && inView && !document.hidden) {
        lastTs = 0;
        rafId = window.requestAnimationFrame(step);
      }
    }

    function stopLoop() {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      lastTs = 0;
    }

    // Event bindings
    clipBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-kin-clip');
        const idx = clips.findIndex((c) => c.meta.id === id);
        if (idx >= 0) {
          userPaused = false;
          selectClip(idx);
          startLoop();
        }
      });
    });

    pauseBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        userPaused = !userPaused;
        syncControlsUI();
        needsRender = true;
        startLoop();
      });
    });

    resetBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        userOrbited = false;
        resetCameraView();
      });
    });

    stages.forEach((stage) => {
      stage.addEventListener('dblclick', () => {
        userOrbited = false;
        resetCameraView();
      });
    });

    const themeObserver = new MutationObserver((mutations) => {
      let themeChanged = false;
      mutations.forEach((m) => {
        if (m.attributeName === 'data-theme') themeChanged = true;
      });
      if (themeChanged) {
        const nextSpec = getThemeSpec();
        horizonColor = new TV.Color(nextSpec.horizon);
        scene.background = horizonColor.clone();
        scene.fog = new TV.FogExp2(nextSpec.horizon, nextSpec.fogDensity);
        scene.fog.color.copy(horizonColor);
        skyDome.material.color.copy(horizonColor);

        renderer.toneMappingExposure = nextSpec.toneMappingExposure;

        floor.material.envMap = null;
        const oldEnv = studioEnvTarget;
        studioEnvTarget = createStudioEnvMap(renderer, nextSpec.ibl);
        oldEnv.dispose();
        scene.environment = studioEnvTarget.texture;

        applyStudioLights(nextSpec.lights);

        const oldTex = floorTex;
        floorTex = createDotMatrixFloorTexture(nextSpec.floor, maxAniso);
        floorTex.offset.set(floorOffsetX, floorOffsetY);
        floor.setFloorAppearance({
          texture: floorTex,
          envMap: studioEnvTarget.texture,
          roughness: nextSpec.floor.roughness,
          metalness: nextSpec.floor.metalness,
          reflectivity: nextSpec.floor.reflectivity,
          envMapIntensity: nextSpec.floor.envMapIntensity,
          fog: true,
          fadeNear: nextSpec.floor.fadeNear,
          fadeFar: nextSpec.floor.fadeFar,
        });
        oldTex.dispose();

        if (nextSpec.floor.spotlight) {
          spotlightMesh.material.color.set(nextSpec.floor.spotlight.color);
          spotlightMesh.material.opacity = nextSpec.floor.spotlight.opacity;
          spotlightMesh.visible = true;
        } else {
          spotlightMesh.visible = false;
        }

        g1Rig.applyTheme(nextSpec.robot, studioEnvTarget.texture);
        bvhRig.applyTheme(nextSpec.skeleton, studioEnvTarget.texture);
        needsRender = true;
      }
    });
    themeObserver.observe(root, { attributes: true, attributeFilter: ['data-theme'] });

    window.addEventListener('cl:langchange', () => {
      window.requestAnimationFrame(() => {
        mountToActiveStage();
        syncControlsUI();
      });
    });

    const resizeObserver = new ResizeObserver(() => {
      resizeToStage(currentStage);
    });
    stages.forEach((s) => resizeObserver.observe(s));

    const visObserver = new IntersectionObserver(
      (entries) => {
        const activeEntry = entries.find((entry) => entry.target === currentStage);
        if (!activeEntry) return;
        inView = activeEntry.isIntersecting;
        if (inView) {
          needsRender = true;
          startLoop();
        } else {
          stopLoop();
        }
      },
      { threshold: 0.05 }
    );
    stages.forEach((s) => visObserver.observe(s));

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) stopLoop();
      else {
        needsRender = true;
        startLoop();
      }
    });

    startLoop();
  }

  boot().catch(() => {
    showFallback('Unable to load 3D kinematics data.');
  });
})();
