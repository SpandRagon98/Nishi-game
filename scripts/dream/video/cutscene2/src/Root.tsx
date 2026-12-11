import { Composition } from "remotion";
import { Cutscene2 } from "./Composition";
import { DURATION, FPS } from "./cues";

export const RemotionRoot: React.FC = () => {
  return <Composition id="Cutscene2" component={Cutscene2} durationInFrames={DURATION} fps={FPS} width={1920} height={1080} />;
};
