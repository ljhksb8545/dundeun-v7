// 안드로이드 앱(Capacitor 8) 설정. 화면은 웹과 같은 빌드(dist)를 앱 안에 넣는다.
import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "kr.dundeun.pension",
  appName: "든든연금",
  webDir: "dist",
  android: { allowMixedContent: false },
};

export default config;
