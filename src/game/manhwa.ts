import * as T from 'three';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import type { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { pieceAssets } from './assetLoader';
import type { Arena } from './environments/arena';
import type { WizardMaterials } from './materials';

// Resolve subpixel contrast in the existing HDR output pass. Use a symmetric
// neighbourhood (no quad-derivative checkerboard), protect dark neighbours
// from very bright bloom sources, and leave low-contrast grain alone.
const edgeResolve = `
  vec3 center = gl_FragColor.rgb;
  vec3 north = texture2D(tDiffuse, vUv + vec2(0.,texel.y)).rgb;
  vec3 south = texture2D(tDiffuse, vUv - vec2(0.,texel.y)).rgb;
  vec3 east = texture2D(tDiffuse, vUv + vec2(texel.x,0.)).rgb;
  vec3 west = texture2D(tDiffuse, vUv - vec2(texel.x,0.)).rgb;
  vec3 mean = (north + south + east + west) * .25;
  vec3 luma = vec3(.25,.62,.13);
  float signal = dot(center, luma);
  float contrast = abs(dot(mean, luma) - signal) / (.09 + signal + dot(mean, luma));
  float blend = .36 * smoothstep(.12,.52,contrast);
  gl_FragColor.rgb = mix(center, min(mean, center * 2. + .12), blend);
`;

// Sample the scene depth already produced by RenderPass. A one-sided stroke
// stays outside the nearer shape and leaves the highlights on its lip intact.
export class InkOutput extends OutputPass {
  private readonly classic = this.material.fragmentShader;
  private readonly texel = new T.Vector2();
  private mode = '';

  override setSize(width: number, height: number) {
    this.texel.set(1 / width, 1 / height);
  }

  configure(composer: EffectComposer, enabled: boolean, detail: 'medium' | 'high' = 'high') {
    const buffer = composer.readBuffer;
    const resolve = detail === 'high' && !buffer.samples;
    const next = (enabled ? detail : 'off') + (resolve ? '/aa' : '');
    if (next === this.mode && enabled === !!buffer.depthTexture) return;
    this.mode = next;
    // This is always the final pass to screen. Keep the depth attachment on
    // the same buffer between frames, including when bloom is bypassed.
    this.needsSwap = false;
    if (enabled !== !!buffer.depthTexture) {
      buffer.dispose();
      buffer.depthTexture = enabled ? new T.DepthTexture(buffer.width, buffer.height) : null;
    }
    this.material.uniforms.sceneDepth = { value: buffer.depthTexture };
    this.material.uniforms.texel = { value: this.texel };
    const sampleBlock = detail === 'medium' ? `
        float here = texture2D(sceneDepth,vUv).r;
        float a = texture2D(sceneDepth,vUv+vec2(texel.x,0.)).r;
        float b = texture2D(sceneDepth,vUv+vec2(0.,texel.y)).r;
        float dz = max(abs(here-a), abs(here-b));
        float ink = smoothstep(.007,.034,dz/max(.0001,1.-here));
        ink *= smoothstep(.0015,.004,1.-here);
        float fire = smoothstep(1.1,2.3,max(gl_FragColor.r,gl_FragColor.b));
        gl_FragColor.rgb = mix(gl_FragColor.rgb,vec3(.005,.002,.014),ink*.76*(1.-fire));
      ` : `
        vec2 dx = vec2(texel.x,0.);
        vec2 dy = vec2(0.,texel.y);
        float here = texture2D(sceneDepth,vUv).r;
        float a = min(texture2D(sceneDepth,vUv-dx).r,texture2D(sceneDepth,vUv+dx).r);
        float b = min(texture2D(sceneDepth,vUv-dy).r,texture2D(sceneDepth,vUv+dy).r);
        float dz = here-min(a,b);
        float ink = smoothstep(.006,.031,dz/max(.0001,1.-here));
        ink *= smoothstep(.0015,.004,1.-here);
        float fire = smoothstep(1.1,2.3,max(gl_FragColor.r,gl_FragColor.b));
        gl_FragColor.rgb = mix(gl_FragColor.rgb,vec3(.005,.002,.014),ink*.79*(1.-fire));
      `;
    this.material.fragmentShader = enabled || resolve ? this.classic
      .replace('uniform sampler2D tDiffuse;', 'uniform highp sampler2D tDiffuse, sceneDepth; uniform vec2 texel;')
      .replace('// tone mapping', (resolve ? edgeResolve : '') + (enabled ? sampleBlock : '')) : this.classic;
    this.material.needsUpdate = true;
  }
}

// Work in linear light after the existing maps, light field and shadow evaluation.
// Keep the stock output, fog, bloom and tone-mapping paths for both renderer modes.
const printScreen = `
  vec2 paper = mat2(.8,.6,-.6,.8) * gl_FragCoord.xy;
  float dots = 1.-smoothstep(.09,.28,length(fract(paper/4.5)-.5));
  float hatch = 1.-smoothstep(.03,.17,abs(fract(paper.x/5.)-.5));
`;

const figure = `
  vec3 face = inverseTransformDirection(normal, viewMatrix);
  float keyLight = dot(face,normalize(vec3(-.52,.84,-.26)));
  float eye = max(0.,dot(normal,normalize(vViewPosition)));
  float pen = clamp(.7*fwidth(eye),.035,.14);
  float outline = 1.-smoothstep(.12,.17+pen,eye);
  float edge = smoothstep(.12,.26,eye)*(1.-smoothstep(.28,.49,eye));
  float shade = smoothstep(-.17,-.08,keyLight);
  float lightBand = smoothstep(.43,.53,keyLight);
  float shine = smoothstep(.75,.81,keyLight);
  float fleck = dot(totalSpecular,vec3(.3,.6,.1));
  float band = clamp(.5*fwidth(fleck),.03,.09);
  float flash = smoothstep(.15-band,.15+band,fleck);
  vec3 glint = vec3(.77,.88,1.);
`;

const armor = figure + `
  vec3 enamel = mix(inkShade,inkMid,shade);
  enamel = mix(enamel,inkLight,lightBand);
  enamel += shine*inkLight*.21;
  // Keep the grain of the source stone and let moving lights register on it.
  float grain = dot(diffuseColor.rgb,vec3(.3,.6,.1));
  float direct = dot(totalDiffuse,vec3(.3,.6,.1));
  enamel *= .80 + .28*clamp(grain*inkGain,0.,1.5);
  enamel *= .68 + .42*smoothstep(.16,.62,direct*inkGain);
  if (lightBand < 0.99) {` + printScreen + `
    enamel *= 1. - (.31*hatch+.18*dots)*(1.-lightBand);
  }
  outgoingLight = enamel + min(outgoingLight*.095,vec3(.17)) + glint*flash*.28;
  outgoingLight += edge*mix(inkRim,glint,shade)*(.32+.13*shade);
  outgoingLight = mix(outgoingLight,vec3(.004,.003,.014),outline*.94);
`;

const metal = figure + `
  vec3 foil = mix(inkShade,inkMid,shade);
  foil = mix(foil,inkLight,max(lightBand,flash));
  outgoingLight = foil*.48 + min(outgoingLight*.42,vec3(.29,.19,.12)) + glint*(flash*.24 + edge*.22);
  outgoingLight = mix(outgoingLight,vec3(.009,.004,.015),outline*.87);
`;

const tile = `
  // Hairline frame with clipped corners. Derivative coverage fades at a distance.
  vec2 inset = .5-abs(vMapUv-.5);
  float seam = min(min(inset.x,inset.y),.707*(inset.x+inset.y-.082));
  float pixel = max(fwidth(seam),.002);
  float line = 1.-smoothstep(.002,.003+pixel,abs(seam-.039));
  float relief = dot(totalDiffuse,vec3(.3,.6,.1))*inkGain;
  float lit = smoothstep(.57,.67,relief);
  vec3 marble = mix(inkShade,inkLight,lit);
  marble *= .72+.35*clamp(relief,0.,1.);
  outgoingLight = marble*.78 + outgoingLight*.22;
  if (lit < 0.99) {` + printScreen + `
    outgoingLight *= 1.-(.15*dots+.12*hatch)*(1.-lit);
  }
  outgoingLight = mix(outgoingLight,inkMid,line*.56*(1.-smoothstep(.015,.05,pixel)));
`;

// Parameterized stylized shadow banding & halftone glazing for all 4 playable arenas.
const arenaStone = `
  float washLight = dot(outgoingLight,vec3(.3,.6,.1));
  float facet = smoothstep(.036,.049,washLight);
  float windowLight = smoothstep(.105,.14,washLight);
  vec3 glaze = mix(inkShade,inkMid,facet);
  glaze = mix(glaze,inkLight,windowLight);
  outgoingLight = outgoingLight*vec3(inkGain*.33+.34,.48,.62) + glaze*.52;
  if (windowLight < 0.99) {` + printScreen + `
    outgoingLight *= 1.-(.15*hatch+.11*dots)*(1.-windowLight);
  }
`;

type Palette = [shadow: number, mid: number, light: number, rim?: number, gain?: number];
const pearl: Palette = [0x12265a, 0x617fbb, 0xfce9c4, 0x488cff, 1.7];
const obsidian: Palette = [0x35152f, 0x41335e, 0x555c87, 0xf42459, 25];
const gilt: Palette = [0x712500, 0xc47817, 0xffb331];
const royalGold: Palette = [0x603019, 0xd68c38, 0xffe0a0];
const royalBrass: Palette = [0x49252d, 0xab623e, 0xffc577];
const royalIvory: Palette = [0x1c2d4c, 0x9ab6d3, 0xfff1d0, 0x79c8fe, 1.7];
const royalBasalt: Palette = [0x170e22, 0x34344f, 0x8682a8, 0xec5c64, 25];
const royalBlue: Palette = [0x101c42, 0x2c5194, 0x81b3e4, 0x5997ed, 1.7];
const royalWine: Palette = [0x28101f, 0x762345, 0xc9748b, 0xe94f67, 25];
const steel: Palette = [0x1c1734, 0x585075, 0xa4bde6];

// Arena-specific Manhwa palettes preserving each hall's unique identity.
const ARENA_STONE_PALETTES: Record<Arena['id'], Palette> = {
  A: [0x09061a, 0x390717, 0x5c363e, 0, 1.0],       // Royal Cathedral: deep violet & claret
  B: [0x081331, 0x163161, 0x4679a8, 0, 0.92],      // Celestial Sanctum: starlight indigo-cyan
  C: [0x120a1f, 0x3d1c2f, 0x734935, 0, 1.08],      // Forgotten Chamber: plum-obsidian & amber
  legacy: [0x0b0f1e, 0x2a2538, 0x594d58, 0, 0.95], // Legacy Cathedral: slate-indigo & parchment
};

const ARENA_GLASS_TINTS: Record<Arena['id'], string> = {
  A: 'mix(vec3(1.62,.59,.87),vec3(1.52,1.15,.93),smoothstep(.19,.32,max(outgoingLight.g,outgoingLight.b)))',
  B: 'mix(vec3(.65,1.25,1.72),vec3(1.22,1.42,1.68),smoothstep(.18,.34,max(outgoingLight.g,outgoingLight.b)))',
  C: 'mix(vec3(1.38,.66,1.45),vec3(1.62,1.18,.68),smoothstep(.18,.34,max(outgoingLight.g,outgoingLight.b)))',
  legacy: 'mix(vec3(.88,1.12,1.48),vec3(1.42,1.16,.88),smoothstep(.18,.34,max(outgoingLight.g,outgoingLight.b)))',
};

export class ManhwaFinish {
  private readonly undo = new Map<T.Material, () => void>();

  constructor(m?: WizardMaterials, arena?: Arena) {
    if (!m || !arena) return;
    for (const material of pieceAssets.materials()) this.piece(material, material.name);
    for (const name of ['whiteStone', 'whiteBrick', 'whiteTrim', 'whiteAccentGlow',
      'blackStone', 'blackBrick', 'blackTrim', 'blackAccentGlow'] as const) this.piece(m[name], name);

    this.apply(m.lightTile, 'tile', tile, [0x645576, 0x573448, 0xdeac77, 0, 2]);
    this.apply(m.darkTile, 'tile', tile, [0x15152e, 0xd69b47, 0x25335b, 0, 50]);
    this.apply(m.boardFrame, 'frame', 'outgoingLight = outgoingLight*vec3(.55,.46,.99)+vec3(.01,.003,.018);');

    const stonePalette = ARENA_STONE_PALETTES[arena.id];
    const glassExpr = ARENA_GLASS_TINTS[arena.id];
    const stoneKey = `masonry-${arena.id}`;
    const glassKey = `glass-${arena.id}`;

    arena.group.traverse(node => {
      if (!(node instanceof T.Mesh)) return;
      for (const mat of [node.material].flat()) {
        const name = (mat.name || '').toLowerCase();
        if (name === 'floor' || name === 'limestone' || name === 'wall' || name === 'recess'
          || name === 'cathedral_ashlar' || name === 'cathedral_masonry' || name === 'cathedral_floor'
          || name === 'cathedral_slate' || name === 'cathedral_marbledark' || name === 'cathedral_marblepale') {
          this.apply(mat, stoneKey, arenaStone, stonePalette);
        } else if (name === 'velvet' || name === 'cathedral_banner') {
          this.apply(mat, `velvet-${arena.id}`, arena.id === 'B'
            ? 'outgoingLight *= vec3(.72,1.08,1.58);'
            : 'outgoingLight *= vec3(1.55,.58,.8);');
        } else if (name === 'glass' || name === 'rose' || name === 'cathedral_stainedglass') {
          this.apply(mat, glassKey, `outgoingLight *= ${glassExpr};`);
        } else if (name === 'bronze' || name === 'cathedral_gold') {
          this.apply(mat, `gilt-${arena.id}`, 'outgoingLight *= vec3(1.16,1.04,.82);');
        }
      }
    });
  }

  // A tabletop owns its finish clones. Never mutate the suspended arena's materials.
  tabletop(mat:T.Material,name:string) {
    if (name === 'lightTile') this.apply(mat,'tile',tile,[0x645576,0x573448,0xdeac77,0,2]);
    else if (name === 'darkTile') this.apply(mat,'tile',tile,[0x15152e,0xd69b47,0x25335b,0,50]);
    else if (name === 'boardFrame') this.apply(mat,'frame','outgoingLight = outgoingLight*vec3(.55,.46,.99)+vec3(.01,.003,.018);');
    else this.piece(mat,name);
  }

  private piece(mat: T.Material, name: string) {
    const white = /^white/i.test(name);
    const royal = name.includes('/king');
    if (royal && /Trim/.test(name)) this.apply(mat, 'royal-metal', metal, white ? royalGold : royalBrass);
    else if (royal && /Stone|Brick/.test(name)) {
      const mantle = name.endsWith('/king-mantle');
      const colors = mantle ? (white ? royalBlue : royalWine) : (white ? royalIvory : royalBasalt);
      this.apply(mat, 'royal-armor', armor, colors);
    } else if (royal && /Blade/.test(name)) {
      this.apply(mat, 'royal-blade', metal, white
        ? [0x233352, 0x8bacc9, 0xe7f6ff]
        : [0x211222, 0x7f566a, 0xf5bfab]);
    } else if (royal && /Celestial/.test(name)) {
      this.apply(mat, 'royal-gem', figure + `
        outgoingLight = mix(inkShade,inkLight,max(lightBand,flash)) + inkLight*(.28+.4*edge);
      `, white ? [0x155db0, 0, 0x8aeaff] : [0x971e47, 0, 0xff7b9b]);
    } else if (/Stone|Brick/.test(name)) this.apply(mat, 'armor', armor, white ? pearl : obsidian);
    else if (/Trim|Blade/.test(name)) this.apply(mat, 'metal', metal, white && !name.includes('Blade') ? gilt : steel);
    else if (/Glow|Celestial/.test(name)) this.apply(mat, 'magic', `
      outgoingLight = inkLight * clamp(.7+length(outgoingLight)*.5,1.,3.5);
    `, [0, 0, white ? 0xffb72d : 0xff104a]);
  }

  private apply(mat: T.Material, key: string, body: string, palette?: Palette) {
    if (this.undo.has(mat)) return;
    const compile = mat.onBeforeCompile;
    const cache = mat.customProgramCacheKey;
    const previous = cache.call(mat);
    // r174 keeps a single uniform dictionary per material across cached
    // programs. Constants avoid stale faction colors after a Classic round trip.
    mat.customProgramCacheKey = () => previous + '/manhwa/' + key + '/' + (palette?.join('-') ?? '');
    mat.onBeforeCompile = (shader, renderer) => {
      compile.call(mat, shader, renderer);
      if (palette) {
        const [shadow, mid, light, rim = 0, gain = 1] = palette;
        const rgb = (hex: number) => 'vec3(' + new T.Color(hex).toArray().map(n => n.toFixed(6)).join(',') + ')';
        shader.fragmentShader = `
          const vec3 inkShade = ${rgb(shadow)}, inkMid = ${rgb(mid)};
          const vec3 inkLight = ${rgb(light)}, inkRim = ${rgb(rim)};
          const float inkGain = ${gain.toFixed(2)};
        ` + shader.fragmentShader;
      }
      // Phong (AR Performance) exposes reflectedLight rather than the
      // totalDiffuse/totalSpecular locals of the standard material shader.
      const effect = mat instanceof T.MeshPhongMaterial
        ? body.replace(/\btotalDiffuse\b/g, '(reflectedLight.directDiffuse + reflectedLight.indirectDiffuse)')
          .replace(/\btotalSpecular\b/g, '(reflectedLight.directSpecular + reflectedLight.indirectSpecular)')
        : body;
      shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>',
        '{\n' + effect + '\n}\n#include <opaque_fragment>');
    };
    mat.needsUpdate = true;
    this.undo.set(mat, () => {
      mat.onBeforeCompile = compile;
      mat.customProgramCacheKey = cache;
      mat.needsUpdate = true;
    });
  }

  restore() {
    this.undo.forEach(restore => restore());
    this.undo.clear();
  }
}
