// 파일 저장(백업 내보내기). 웹·PC는 내려받기, 안드로이드 앱은 앱 캐시에 쓴 뒤 공유 창(드라이브·카톡·파일 앱 등에 저장).
import { Capacitor } from "@capacitor/core";

export async function saveFile(name: string, text: string, mime: string): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    const [{ Filesystem, Directory, Encoding }, { Share }] = await Promise.all([import("@capacitor/filesystem"), import("@capacitor/share")]);
    const written = await Filesystem.writeFile({ path: name, data: text, directory: Directory.Cache, encoding: Encoding.UTF8 });
    await Share.share({ title: name, files: [written.uri], dialogTitle: "백업 파일 저장할 곳 고르기" });
    return;
  }
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
