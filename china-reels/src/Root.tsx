import {Composition} from 'remotion';
import {InfographicReel} from './compositions/InfographicReel';
import {MapFindReel} from './compositions/MapFindReel';
import {TransitionsReel} from './compositions/TransitionsReel';
import './fonts';

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="InfographicReel"
        component={InfographicReel}
        durationInFrames={360}
        fps={30}
        width={1080}
        height={1920}
      />
      <Composition
        id="MapFindReel"
        component={MapFindReel}
        durationInFrames={330}
        fps={30}
        width={1080}
        height={1920}
      />
      <Composition
        id="TransitionsReel"
        component={TransitionsReel}
        durationInFrames={396}
        fps={30}
        width={1080}
        height={1920}
      />
    </>
  );
};
