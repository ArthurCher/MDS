import {Composition} from 'remotion';
import {InfographicReel} from './compositions/InfographicReel';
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
