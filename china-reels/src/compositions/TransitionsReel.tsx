import {AbsoluteFill} from 'remotion';
import {linearTiming, TransitionSeries} from '@remotion/transitions';
import {blurSlide} from '@remotion/transitions/blur-slide';
import {crossZoom} from '@remotion/transitions/cross-zoom';
import {dreamyZoom} from '@remotion/transitions/dreamy-zoom';
import {filmBurn} from '@remotion/transitions/film-burn';
import {iris} from '@remotion/transitions/iris';
import {pushCut} from '@remotion/transitions/push-cut';
import {ripple} from '@remotion/transitions/ripple';
import {wipe} from '@remotion/transitions/wipe';
import {zoomBlur} from '@remotion/transitions/zoom-blur';

const scenes = [
  {title: 'WHIP PAN', note: 'blur slide', bg: '#11151A', accent: '#D6FF5C'},
  {title: 'ZOOM PUNCH', note: 'zoom blur', bg: '#1A120E', accent: '#FFB86B'},
  {title: 'FILM BURN', note: 'плёнка', bg: '#16110F', accent: '#FF7A59'},
  {title: 'RIPPLE', note: 'волна', bg: '#0F1614', accent: '#7DFFC3'},
  {title: 'DREAM ZOOM', note: 'мягкий зум', bg: '#12100E', accent: '#FFE08A'},
  {title: 'CROSS ZOOM', note: 'сквозь кадр', bg: '#0E1210', accent: '#D6FF5C'},
  {title: 'IRIS', note: 'круг', bg: '#10141C', accent: '#8ED0FF'},
  {title: 'PUSH CUT', note: 'вспышка', bg: '#14110F', accent: '#F4F1EA'},
  {title: 'WIPE', note: 'шторка', bg: '#151018', accent: '#E7B6FF'},
];

const Scene: React.FC<{title: string; note: string; bg: string; accent: string}> = ({
  title,
  note,
  bg,
  accent,
}) => (
  <AbsoluteFill
    style={{
      backgroundColor: bg,
      justifyContent: 'center',
      alignItems: 'center',
      textAlign: 'center',
      padding: 80,
    }}
  >
    <div style={{fontFamily: 'Oswald', letterSpacing: 8, fontSize: 32, color: accent}}>{note}</div>
    <div
      style={{
        marginTop: 24,
        fontFamily: 'Unbounded',
        fontWeight: 700,
        fontSize: 84,
        color: '#F4F1EA',
        lineHeight: 1,
      }}
    >
      {title}
    </div>
  </AbsoluteFill>
);

const timing = linearTiming({durationInFrames: 16});

export const TransitionsReel: React.FC = () => {
  return (
    <TransitionSeries>
      <TransitionSeries.Sequence durationInFrames={54}>
        <Scene {...scenes[0]} />
      </TransitionSeries.Sequence>
      <TransitionSeries.Transition presentation={blurSlide({direction: 'from-right'})} timing={timing} />
      <TransitionSeries.Sequence durationInFrames={54}>
        <Scene {...scenes[1]} />
      </TransitionSeries.Sequence>
      <TransitionSeries.Transition presentation={zoomBlur({})} timing={timing} />
      <TransitionSeries.Sequence durationInFrames={54}>
        <Scene {...scenes[2]} />
      </TransitionSeries.Sequence>
      <TransitionSeries.Transition presentation={filmBurn({})} timing={timing} />
      <TransitionSeries.Sequence durationInFrames={54}>
        <Scene {...scenes[3]} />
      </TransitionSeries.Sequence>
      <TransitionSeries.Transition presentation={ripple({})} timing={timing} />
      <TransitionSeries.Sequence durationInFrames={54}>
        <Scene {...scenes[4]} />
      </TransitionSeries.Sequence>
      <TransitionSeries.Transition presentation={dreamyZoom({})} timing={timing} />
      <TransitionSeries.Sequence durationInFrames={54}>
        <Scene {...scenes[5]} />
      </TransitionSeries.Sequence>
      <TransitionSeries.Transition presentation={crossZoom({})} timing={timing} />
      <TransitionSeries.Sequence durationInFrames={54}>
        <Scene {...scenes[6]} />
      </TransitionSeries.Sequence>
      <TransitionSeries.Transition presentation={iris({width: 1080, height: 1920})} timing={timing} />
      <TransitionSeries.Sequence durationInFrames={54}>
        <Scene {...scenes[7]} />
      </TransitionSeries.Sequence>
      <TransitionSeries.Transition presentation={pushCut()} timing={timing} />
      <TransitionSeries.Sequence durationInFrames={54}>
        <Scene {...scenes[8]} />
      </TransitionSeries.Sequence>
      <TransitionSeries.Transition presentation={wipe()} timing={timing} />
      <TransitionSeries.Sequence durationInFrames={54}>
        <Scene title="ГОТОВО" note="можно монтировать" bg="#0B0D10" accent="#D6FF5C" />
      </TransitionSeries.Sequence>
    </TransitionSeries>
  );
};
