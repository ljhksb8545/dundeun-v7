// 사진 인식(선택 기능): 잔고 화면 캡처 → AI가 표를 읽음 → 직접 입력 목록으로 넘겨 확인·고친 뒤 저장.
// 사진은 이 기기에서 Anthropic으로만 보내고 저장하지 않는다.
import { useState } from "react";
import type { ImageType } from "../data/ai";
import type { ImportRow } from "../importers/table";
import { readAiKey } from "./AiKeyCard";

const MAX_EDGE = 2000;
const TYPES: string[] = ["image/png", "image/jpeg", "image/webp", "image/gif"];

/** 큰 사진은 긴 변 2000px JPEG로 줄인다(전송량·비용 줄이기). 줄일 수 없는 환경이면 원본 그대로. */
async function toBase64(file: File): Promise<{ data: string; type: ImageType }> {
  let blob: Blob = file;
  let type: ImageType = TYPES.includes(file.type) ? (file.type as ImageType) : "image/jpeg";
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, MAX_EDGE / Math.max(bmp.width, bmp.height));
    if (scale < 1 || file.size > 3_500_000 || !TYPES.includes(file.type)) {
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(bmp.width * scale);
      canvas.height = Math.round(bmp.height * scale);
      canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
      blob = await new Promise<Blob>((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error("canvas"))), "image/jpeg", 0.9));
      type = "image/jpeg";
    }
  } catch { /* 줄이기 실패 → 원본 */ }
  const buf = new Uint8Array(await blob.arrayBuffer());
  let bin = "";
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return { data: btoa(bin), type };
}

export default function PhotoImport({ onRows }: { onRows: (rows: ImportRow[]) => void }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  async function onFile(file: File | undefined) {
    if (!file) return;
    const key = readAiKey();
    if (!key) { setMsg("설정에서 Anthropic 키를 먼저 넣어 주세요."); return; }
    setBusy(true); setMsg("");
    try {
      const img = await toBase64(file);
      const { makeClient, readHoldingsFromImage } = await import("../data/ai"); // 키가 있을 때만 불러온다
      const { rows, note } = await readHoldingsFromImage(makeClient(key), img.data, img.type);
      if (!rows.length) { setMsg("종목을 찾지 못했어요. 잔고 화면이 잘 보이게 다시 찍어 주세요."); return; }
      if (note) setMsg(note);
      onRows(rows);
    } catch (e) {
      setMsg(e instanceof Error && e.name === "AiError" ? e.message : "사진을 읽지 못했어요. 엑셀·붙여넣기·직접 입력을 써 주세요.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack" data-testid="photo-import">
      <p className="lead">증권사 앱의 잔고 화면을 캡처해서 올리면 종목·수량·평균단가를 읽어요. 읽은 뒤 목록에서 꼭 확인해 주세요.</p>
      <label className="btn primary big" aria-disabled={busy}>
        {busy ? "읽는 중이에요…" : "잔고 사진 고르기"}
        <input type="file" accept="image/*" hidden disabled={busy} data-testid="photo-file"
          onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = ""; }} />
      </label>
      {msg && <p className="small warn-text" role="status">{msg}</p>}
      <p className="small muted">사진은 저장하지 않고, 읽을 때만 이 기기에서 Anthropic으로 보내요.</p>
    </div>
  );
}
