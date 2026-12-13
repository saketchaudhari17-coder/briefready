import { registerRoot, Composition } from 'remotion';
import { Pitch } from './Pitch.jsx';
import T from './timings.json';

const Root = () => (
  <Composition id="Pitch" component={Pitch} durationInFrames={T.total} fps={T.fps} width={1280} height={720} defaultProps={{}} />
);
registerRoot(Root);
