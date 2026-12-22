import {useEffect, useState} from 'react';
import {
  AbsoluteFill,
  continueRender,
  delayRender,
  Img,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';

type MapManifest = {
  place: string;
  region: string;
  lat: number;
  lon: number;
  tileSize: number;
  cols: number;
  rows: number;
  pinX: number;
  pinY: number;
  attribution: string;
  tiles: {file: string; col: number; row: number}[];
};

const bg = '#0B0D10';
const cream = '#F4F1EA';
const lime = '#D6FF5C';

export const MapFindReel: React.FC = () => {
  const frame = useCurrentFrame();
  const manifest = useMapManifest();

  if (!manifest) {
    return <AbsoluteFill style={{backgroundColor: bg}} />;
  }

  if (frame < 210) {
    return <SearchMapScene frame={frame} manifest={manifest} />;
  }
  return <GlobeScene frame={frame - 210} manifest={manifest} />;
};

const useMapManifest = () => {
  const [manifest, setManifest] = useState<MapManifest | null>(null);

  useEffect(() => {
    const handle = delayRender('map-manifest');
    fetch(staticFile('maps/manifest.json'))
      .then((response) => response.json())
      .then((data: MapManifest) => {
        setManifest(data);
        continueRender(handle);
      })
      .catch((error) => {
        continueRender(handle);
        throw error;
      });
  }, []);

  return manifest;
};

const SearchMapScene: React.FC<{frame: number; manifest: MapManifest}> = ({
  frame,
  manifest,
}) => {
  const {fps} = useVideoConfig();
  const typedCount = Math.min(
    manifest.place.length,
    Math.max(0, Math.floor((frame - 10) / 4)),
  );
  const typed = manifest.place.slice(0, typedCount);
  const caretOn = Math.floor(frame / 8) % 2 === 0;
  const suggest = spring({frame: frame - 42, fps, config: {damping: 16}});
  const mapIn = interpolate(frame, [78, 108], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const zoom = interpolate(frame, [108, 170], [1.18, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const pin = spring({frame: frame - 124, fps, config: {damping: 12, stiffness: 140}});
  const cardH = interpolate(mapIn, [0, 1], [420, 1180]);

  const mapW = manifest.cols * manifest.tileSize;
  const mapH = manifest.rows * manifest.tileSize;
  const viewW = 920;
  const viewH = 860;
  const shiftX = viewW / 2 - manifest.pinX * zoom;
  const shiftY = viewH / 2 - manifest.pinY * zoom;

  return (
    <AbsoluteFill style={{backgroundColor: bg, color: cream}}>
      <div
        style={{
          marginTop: 150,
          marginLeft: 84,
          fontFamily: 'Oswald',
          letterSpacing: 6,
          fontSize: 30,
          color: lime,
        }}
      >
        НАЙТИ НА КАРТЕ
      </div>
      <div
        style={{
          position: 'absolute',
          left: 70,
          right: 70,
          top: 230,
          height: cardH,
          borderRadius: 42,
          background: 'rgba(244, 241, 234, 0.96)',
          color: '#1B1E24',
          overflow: 'hidden',
          boxShadow: '0 30px 80px rgba(0,0,0,0.35)',
        }}
      >
        <div
          style={{
            margin: 28,
            height: 92,
            borderRadius: 28,
            background: '#fff',
            display: 'flex',
            alignItems: 'center',
            padding: '0 28px',
            fontFamily: 'Manrope',
            fontSize: 40,
            boxShadow: '0 8px 24px rgba(20, 24, 32, 0.08)',
          }}
        >
          <span
            style={{
              width: 28,
              height: 28,
              border: '3px solid #8A9098',
              borderRadius: 14,
              marginRight: 18,
              position: 'relative',
              flex: '0 0 auto',
            }}
          >
            <span
              style={{
                position: 'absolute',
                width: 12,
                height: 3,
                background: '#8A9098',
                right: -8,
                bottom: -2,
                transform: 'rotate(45deg)',
                borderRadius: 2,
              }}
            />
          </span>
          <span>{typed}</span>
          <span style={{opacity: caretOn && typedCount < manifest.place.length ? 1 : 0}}>|</span>
        </div>

        <div style={{opacity: suggest * (1 - mapIn), padding: '0 28px'}}>
          <Suggestion title={manifest.place} note="город" />
          <Suggestion title={manifest.place} note={manifest.region} />
        </div>

        <div
          style={{
            position: 'absolute',
            left: 28,
            right: 28,
            top: 150,
            height: viewH,
            borderRadius: 28,
            overflow: 'hidden',
            opacity: mapIn,
            background: '#d9e2ea',
          }}
        >
          <div
            style={{
              position: 'absolute',
              width: mapW,
              height: mapH,
              transform: `translate(${shiftX}px, ${shiftY}px) scale(${zoom})`,
              transformOrigin: '0 0',
            }}
          >
            {manifest.tiles.map((tile) => (
              <Img
                key={tile.file}
                src={staticFile(`maps/tiles/${tile.file}`)}
                style={{
                  position: 'absolute',
                  left: tile.col * manifest.tileSize,
                  top: tile.row * manifest.tileSize,
                  width: manifest.tileSize,
                  height: manifest.tileSize,
                }}
              />
            ))}
            <div
              style={{
                position: 'absolute',
                left: manifest.pinX - 18,
                top: manifest.pinY - 46,
                width: 36,
                height: 36,
                borderRadius: 18,
                background: '#E23B3B',
                border: '4px solid white',
                transform: `translateY(${(1 - pin) * -40}px) scale(${0.4 + pin * 0.6})`,
                opacity: pin,
                boxShadow: '0 8px 16px rgba(0,0,0,0.25)',
              }}
            />
          </div>
          <div
            style={{
              position: 'absolute',
              left: 24,
              bottom: 18,
              fontFamily: 'Manrope',
              fontSize: 22,
              color: '#243040',
              background: 'rgba(255,255,255,0.82)',
              padding: '6px 12px',
              borderRadius: 12,
            }}
          >
            {manifest.attribution}
          </div>
        </div>
      </div>
      <div
        style={{
          position: 'absolute',
          left: 84,
          right: 84,
          bottom: 120,
          textAlign: 'center',
          fontFamily: 'Unbounded',
          fontWeight: 700,
          fontSize: 64,
          opacity: pin,
        }}
      >
        {manifest.place}
      </div>
    </AbsoluteFill>
  );
};

const Suggestion: React.FC<{title: string; note: string}> = ({title, note}) => (
  <div
    style={{
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center',
      padding: '22px 8px',
      borderBottom: '1px solid rgba(20,24,32,0.08)',
      fontFamily: 'Manrope',
    }}
  >
    <div>
      <div style={{fontSize: 34}}>{title}</div>
      <div style={{fontSize: 24, opacity: 0.55, marginTop: 4}}>{note}</div>
    </div>
    <div style={{fontSize: 28, opacity: 0.4}}>↗</div>
  </div>
);

const GlobeScene: React.FC<{frame: number; manifest: MapManifest}> = ({
  frame,
  manifest,
}) => {
  const {fps} = useVideoConfig();
  const turn = interpolate(frame, [0, 80], [20, manifest.lon], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const appear = spring({frame, fps, config: {damping: 16}});
  const pin = spring({frame: frame - 78, fps, config: {damping: 12}});
  const radius = 390;
  const point = project(manifest.lat, manifest.lon, turn, radius);

  return (
    <AbsoluteFill
      style={{
        backgroundColor: bg,
        color: cream,
        alignItems: 'center',
      }}
    >
      <div
        style={{
          marginTop: 180,
          fontFamily: 'Oswald',
          letterSpacing: 6,
          fontSize: 30,
          color: lime,
        }}
      >
        ЗЕМЛЯ
      </div>
      <div
        style={{
          marginTop: 28,
          fontFamily: 'Unbounded',
          fontWeight: 700,
          fontSize: 72,
        }}
      >
        {manifest.place}
      </div>
      <div
        style={{
          marginTop: 80,
          width: radius * 2,
          height: radius * 2,
          borderRadius: radius,
          overflow: 'hidden',
          position: 'relative',
          transform: `scale(${0.86 + appear * 0.14})`,
          boxShadow: '0 0 80px rgba(120, 170, 255, 0.28)',
        }}
      >
        <Img
          src={staticFile('maps/earth.png')}
          style={{
            position: 'absolute',
            height: radius * 2,
            width: radius * 4,
            left: radius - ((turn + 180) / 360) * radius * 4,
            top: 0,
          }}
        />
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background:
              'radial-gradient(circle at 32% 28%, rgba(255,255,255,0.28), rgba(0,0,0,0) 36%, rgba(0,0,0,0.55) 100%)',
          }}
        />
        {point.visible ? (
          <div
            style={{
              position: 'absolute',
              left: radius + point.x - 14,
              top: radius + point.y - 14,
              width: 28,
              height: 28,
              borderRadius: 14,
              background: lime,
              border: '4px solid #0B0D10',
              opacity: pin,
              transform: `scale(${0.5 + pin * 0.5})`,
            }}
          />
        ) : null}
      </div>
      <div
        style={{
          marginTop: 48,
          fontFamily: 'Caveat',
          fontSize: 48,
          color: lime,
          opacity: pin,
        }}
      >
        точка на карте
      </div>
    </AbsoluteFill>
  );
};

const project = (lat: number, lon: number, facingLon: number, radius: number) => {
  const latR = (lat * Math.PI) / 180;
  const dLon = ((lon - facingLon) * Math.PI) / 180;
  const x = radius * Math.cos(latR) * Math.sin(dLon);
  const y = -radius * Math.sin(latR);
  const z = Math.cos(latR) * Math.cos(dLon);
  return {x, y, visible: z > 0.15};
};
