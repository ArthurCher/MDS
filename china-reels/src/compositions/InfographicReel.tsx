import {
  AbsoluteFill,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';

const bg = '#0B0D10';
const cream = '#F4F1EA';
const lime = '#D6FF5C';
const mute = '#9AA3AD';

const cities = [
  {name: 'Лицзян', note: 'старый город'},
  {name: 'Дали', note: 'озеро и горы'},
  {name: 'Чэнду', note: 'еда и чай'},
];

export const InfographicReel: React.FC = () => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();

  if (frame < 90) {
    return <HookScene frame={frame} fps={fps} />;
  }
  if (frame < 180) {
    return <NumbersScene frame={frame - 90} fps={fps} />;
  }
  if (frame < 270) {
    return <RouteScene frame={frame - 180} fps={fps} />;
  }
  return <CloseScene frame={frame - 270} fps={fps} />;
};

const HookScene: React.FC<{frame: number; fps: number}> = ({frame, fps}) => {
  const rise = spring({frame, fps, config: {damping: 16, stiffness: 120}});
  const line = interpolate(frame, [12, 36], [0, 1], {extrapolateRight: 'clamp'});

  return (
    <AbsoluteFill style={{backgroundColor: bg, color: cream, padding: 84}}>
      <div
        style={{
          marginTop: 220,
          fontFamily: 'Oswald',
          letterSpacing: 8,
          fontSize: 34,
          color: lime,
        }}
      >
        КИТАЙ · РИЛС
      </div>
      <div
        style={{
          marginTop: 36,
          fontFamily: 'Unbounded',
          fontWeight: 700,
          fontSize: 118,
          lineHeight: 0.95,
          transform: `translateY(${(1 - rise) * 40}px)`,
          opacity: rise,
        }}
      >
        12 дней.
        <br />
        3 города.
      </div>
      <div
        style={{
          marginTop: 48,
          width: 280 * line,
          height: 8,
          background: lime,
        }}
      />
      <div
        style={{
          marginTop: 36,
          fontFamily: 'Caveat',
          fontSize: 56,
          color: cream,
        }}
      >
        маршрут без суеты
      </div>
    </AbsoluteFill>
  );
};

const NumbersScene: React.FC<{frame: number; fps: number}> = ({frame, fps}) => {
  const days = Math.round(interpolate(frame, [0, 40], [0, 12], {extrapolateRight: 'clamp'}));
  const citiesCount = Math.round(
    interpolate(frame, [10, 46], [0, 3], {extrapolateRight: 'clamp'}),
  );
  const km = Math.round(interpolate(frame, [18, 54], [0, 860], {extrapolateRight: 'clamp'}));
  const pop = spring({frame, fps, config: {damping: 18}});

  return (
    <AbsoluteFill style={{backgroundColor: bg, color: cream, padding: 84}}>
      <div style={{marginTop: 180, fontFamily: 'Manrope', fontSize: 34, color: mute}}>
        цифры, которые держат внимание
      </div>
      <Stat label="дней" value={String(days)} delay={pop} />
      <Stat label="города" value={String(citiesCount)} delay={pop} />
      <Stat label="км между ними" value={String(km)} delay={pop} />
    </AbsoluteFill>
  );
};

const Stat: React.FC<{label: string; value: string; delay: number}> = ({
  label,
  value,
  delay,
}) => (
  <div style={{marginTop: 56, opacity: delay, transform: `translateY(${(1 - delay) * 24}px)`}}>
    <div style={{fontFamily: 'Unbounded', fontWeight: 700, fontSize: 128, color: lime, lineHeight: 1}}>
      {value}
    </div>
    <div style={{fontFamily: 'Manrope', fontSize: 36, color: cream, marginTop: 8}}>{label}</div>
  </div>
);

const RouteScene: React.FC<{frame: number; fps: number}> = ({frame, fps}) => {
  return (
    <AbsoluteFill style={{backgroundColor: bg, color: cream, padding: 84}}>
      <div style={{marginTop: 180, fontFamily: 'Oswald', letterSpacing: 6, fontSize: 32, color: lime}}>
        МАРШРУТ
      </div>
      <div style={{marginTop: 28, fontFamily: 'Unbounded', fontWeight: 700, fontSize: 72}}>
        одна линия
      </div>
      <div style={{marginTop: 80, position: 'relative', height: 980}}>
        <div
          style={{
            position: 'absolute',
            left: 28,
            top: 20,
            width: 4,
            height: interpolate(frame, [0, 50], [0, 760], {extrapolateRight: 'clamp'}),
            background: lime,
          }}
        />
        {cities.map((city, index) => {
          const appear = spring({
            frame: frame - index * 12,
            fps,
            config: {damping: 16},
          });
          return (
            <div
              key={city.name}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 36,
                marginBottom: 120,
                opacity: appear,
                transform: `translateX(${(1 - appear) * 30}px)`,
              }}
            >
              <div
                style={{
                  width: 60,
                  height: 60,
                  borderRadius: 30,
                  background: lime,
                  color: bg,
                  fontFamily: 'Unbounded',
                  fontWeight: 700,
                  fontSize: 28,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {index + 1}
              </div>
              <div>
                <div style={{fontFamily: 'Unbounded', fontWeight: 700, fontSize: 56}}>{city.name}</div>
                <div style={{fontFamily: 'Manrope', fontSize: 32, color: mute}}>{city.note}</div>
              </div>
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};

const CloseScene: React.FC<{frame: number; fps: number}> = ({frame, fps}) => {
  const rise = spring({frame, fps, config: {damping: 14}});
  return (
    <AbsoluteFill
      style={{
        backgroundColor: bg,
        color: cream,
        justifyContent: 'center',
        alignItems: 'center',
        textAlign: 'center',
        padding: 84,
      }}
    >
      <div
        style={{
          fontFamily: 'Unbounded',
          fontWeight: 700,
          fontSize: 78,
          lineHeight: 1.05,
          opacity: rise,
          transform: `scale(${0.92 + rise * 0.08})`,
        }}
      >
        сохрани
        <br />
        маршрут
      </div>
      <div style={{marginTop: 36, fontFamily: 'Caveat', fontSize: 52, color: lime}}>
        Китай, без лишнего шума
      </div>
    </AbsoluteFill>
  );
};
