import { Composition } from "remotion";
import { Cutscene3 } from "./Composition";
import { DURATION, FPS } from "./cues";

export const RemotionRoot: React.FC = () => {
  return <Composition id="Cutscene3" component={Cutscene3} durationInFrames={DURATION} fps={FPS} width={1920} height={1080} />;
};
