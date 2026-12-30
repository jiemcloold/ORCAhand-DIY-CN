import { localize } from '../../i18n/localize'
import { GuideText } from './GuideEditing'
import { useEffect, useLayoutEffect, useMemo, useState } from 'react'
import { Canvas, useThree, type ThreeEvent } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import { loadBundle, type Bundle } from './cadAssets'
import type { Build } from './buildContent'
import { touchScrewScene, TOUCH_FINGERS, SCREW_COLORS, type TouchFinger } from './touchScrewScene'
import { mediaImage } from './media'
function ScrewModel({
  bundle,
  build,
  finger,
  length,
  exploded,
  seeThrough,
  onSelect,
}: {
  bundle: Bundle
  build: Build
  finger: TouchFinger
  length: number
  exploded: number
  seeThrough: boolean
  onSelect: (length: number) => void
}) {
  const model = useMemo(() => touchScrewScene(bundle, build, finger), [bundle, build, finger]),
    { size, invalidate } = useThree()
  useEffect(() => () => model.dispose(), [model])
  useLayoutEffect(() => {
    model.update(length, exploded, seeThrough)
    model.view.scale.setScalar(
      Math.min((size.width - 48) / model.size.x, (size.height - 48) / model.size.y),
    )
    invalidate()
  }, [model, length, exploded, seeThrough, size, invalidate])
  const select = (event: ThreeEvent<MouseEvent>) => {
    let object = event.object
    while (object.parent && !object.userData.screwLength) object = object.parent
    if (object.userData.screwLength) {
      event.stopPropagation()
      onSelect(object.userData.screwLength)
    }
  }
  return <primitive object={model.view} onClick={select} />
}
export function TouchScrewGuide({ build }: { build: Build }) {
  const [finger, setFinger] = useState<TouchFinger>('Index'),
    [length, setLength] = useState(0),
    [exploded, setExploded] = useState(0),
    [seeThrough, setSeeThrough] = useState(false)
  const [loaded, setLoaded] = useState<{ key: string; bundle: Bundle } | null>(null),
    [failed, setFailed] = useState(false)
  const key = `touch-${build.side}-dynamixel`,
    tip = finger === 'Thumb' ? 4 : 3,
    lower = finger === 'Thumb' ? 6 : 4
  useEffect(() => {
    let active = true
    setFailed(false)
    loadBundle(key)
      .then((bundle) => {
        if (active) setLoaded({ key, bundle })
      })
      .catch(() => {
        if (active) setFailed(true)
      })
    return () => {
      active = false
    }
  }, [key])
  return (
    <section className="assembly-touch-screws" aria-label={localize("Touch sensor screw positions")}>
      <div className="assembly-row">
        <div></div>
        <span>{build.side === 'left' ? '左手' : '右手'}</span>
      </div>
      <div className="assembly-clip-tabs assembly-touch-fingers" aria-label={localize("Choose finger")}>
        {localize(TOUCH_FINGERS.map((name) => (
          <button
            key={name}
            aria-pressed={finger === name}
            onClick={() => {
              setFinger(name)
              setLength(0)
            }}
          >
            {localize(name)}
          </button>
        )))}
      </div>
      <div className="assembly-screw-key" aria-label={localize("Highlight screw length")}>
        <button aria-pressed={length === 0} onClick={() => setLength(0)}>
          
          全部四颗螺丝
        </button>
        {localize([
          { length: tip, location: "Tip pair" },
          { length: lower, location: "Lower pair" },
        ].map((item) => (
          <button
            key={item.location}
            aria-pressed={length === item.length}
            onClick={() => setLength(item.length)}
          >
            <i style={{ background: SCREW_COLORS[item.length] }} />
            {localize(item.location)}{localize(" · 2 × M1.4×")}{localize(item.length)}
          </button>
        )))}
      </div>
      <div
        className="assembly-screw-model"
        aria-label={localize(`${finger} sensor with four color-coded screw locations`)}
      >
        {localize(loaded?.key === key ? (
          <Canvas
            key={`${key}-${finger}`}
            orthographic
            frameloop="demand"
            camera={{ position: [0, 0, 1000], near: 0.1, far: 4000 }}
            dpr={[1, 2]}
          >
            <color attach="background" args={['#e8edef']} />
            <ambientLight intensity={1.4} />
            <hemisphereLight intensity={1.5} />
            <directionalLight position={[250, 400, 600]} intensity={3} />
            <directionalLight position={[-300, 0, -600]} intensity={2} />
            <ScrewModel
              bundle={loaded.bundle}
              build={build}
              finger={finger}
              length={length}
              exploded={exploded}
              seeThrough={seeThrough}
              onSelect={setLength}
            />
            <OrbitControls enablePan={false} minZoom={0.6} maxZoom={3} />
          </Canvas>
        ) : (
          <p>
            {localize(failed
              ? "The model could not load. Use the reference screw diagrams below."
              : "Loading the sensor screw positions…")}
          </p>
        ))}
      </div>
      <div className="assembly-screw-controls">
        <label>
          <input
            type="checkbox"
            checked={seeThrough}
            onChange={(e) => setSeeThrough(e.target.checked)}
          />{localize(' ')}
          
          透视零件，查看螺丝杆
        </label>
        <label className="assembly-motion-scrubber">
          <span>分离螺丝</span>
          <input
            aria-label={localize("Separate sensor screws")}
            type="range"
            min="0"
            max="100"
            value={exploded * 100}
            onChange={(e) => setExploded(Number(e.target.value) / 100)}
          />
        </label>
      </div>
      <p aria-live="polite">
        <GuideText
          variant
          field="prose/TouchScrewGuide.tsx/7f8f34db31"
          text={[
            String(finger),
            ': ',
            'two M1.4×',
            String(tip),
            ' at the tip',
            ' and ',
            'two M1.4×',
            String(lower),
            ' in the lower holes',
            '. Tighten gently with a hand screwdriver.',
          ]
            .join('')
            .trim()}
          label="Guide text"
        />
      </p>
      <details className="assembly-screw-reference" open={failed}>
        <summary>原始螺丝示意图</summary>
        <div>
          {localize(['fingers', 'thumb'].map((kind) => (
            <figure key={kind}>
              <img
                {...mediaImage(`./assembly/touch/screws-${kind}.png`)}
                alt={
                  localize(kind === 'thumb'
                    ? "Thumb: blue M1.4×4 screws at the tip, orange M1.4×6 below"
                    : "Fingers: green M1.4×3 screws at the tips, blue M1.4×4 below")
                }
              />
              <figcaption>
                <GuideText
                  variant
                  field="prose/TouchScrewGuide.tsx/dc5e3893bd"
                  text={[
                    String(kind === 'thumb' ? 'Thumb' : 'Index, middle, ring and pinky'),
                    ' · reference orientation',
                  ]
                    .join('')
                    .trim()}
                  label="Guide text"
                />
              </figcaption>
            </figure>
          )))}
        </div>
      </details>
    </section>
  )
}
