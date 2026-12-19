import { BackgroundSection } from "./appearance/Background";
import { ColorSection } from "./appearance/Color";
import { FontsSection } from "./appearance/Fonts";
import { LayoutSection } from "./appearance/Layout";

/** 个性化：四块独立设置，各自只消费外观状态的一个切片。 */
export function Appearance() {
  return (
    <>
      <ColorSection />
      <BackgroundSection />
      <FontsSection />
      <LayoutSection />
    </>
  );
}
