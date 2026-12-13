import { registerRoot, Composition } from 'remotion';
import { Pitch } from './Pitch.jsx';
import { Pitch2 } from './Pitch2.jsx';
import T from './timings.json';
import T2 from './timings2.json';
import { Pitch3 } from './Pitch3.jsx';
import T3 from './timings3.json';

const Root = () => (
  <>
    <Composition id="Pitch" component={Pitch} durationInFrames={T.total} fps={T.fps} width={1280} height={720} defaultProps={{}} />
    <Composition id="Pitch2" component={Pitch2} durationInFrames={T2.total} fps={T2.fps} width={1280} height={720} defaultProps={{}} />
    <Composition id="Pitch3" component={Pitch3} durationInFrames={T3.total} fps={T3.fps} width={1920} height={1080} defaultProps={{}} />
  </>
);
registerRoot(Root);
