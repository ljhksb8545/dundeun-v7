// 파일 저장(백업 내보내기). 웹·PC는 내려받기, 안드로이드 앱은 S9에서 공유 창으로 바꾼다.
export async function saveFile(name: string, text: string, mime: string): Promise<void> {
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
